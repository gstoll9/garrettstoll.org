// Smooth constant-density surfaces |ψ|² = const of hydrogenic orbitals.
//
// ψ separates into R(r)Θ(θ)Φ(φ), so the surface is marched on a grid in (r, θ, φ) rather than
// (x, y, z): every nodal surface (sphere, cone, half-plane) is then a grid surface, each radial
// shell gets its own cells however thin it is, and the grid fits the orbital instead of a box
// around it. Vertices are root-found on the exact function and normals come from its analytic
// gradient, so shading is smooth at any n. The signed amplitude f = RΘΦ is marched at ±√const
// (not |ψ|² at const) so that lobes of opposite sign can never merge across a thin node.
//
// Everything here is for Z = 1: ψ_Z(r) = Z^{3/2} ψ_1(Zr), so a different Z only rescales lengths.

import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';
import {
  phiFunction, radialFunction, radialNodes, thetaFunction,
  type Basis, type QuantumState, type ScalarFn,
} from './hydrogenic';

const TWO_PI = 2 * Math.PI;

function maxAbs(f: (x: number) => number, a: number, b: number, steps: number): number {
  let best = 0;
  for (let i = 0; i <= steps; i++) best = Math.max(best, Math.abs(f(a + ((b - a) * i) / steps)));
  return best;
}

// Density |ψ|² of the surface that encloses probability P, found by quadrature over the
// separated factors and normalized to 1 (not to a sum over a finite box).
export function densityThreshold({ n, l, m }: QuantumState, basis: Basis, P: number): number {
  // Radial samples sorted by R², with the cumulative ∫R²r²dr of everything denser.
  const R = radialFunction(n, l);
  const steps = 3000;
  const rMax = 4 * n * n + 20;
  // r = u² spacing resolves the closely spaced inner nodes.
  const du = Math.sqrt(rMax) / steps;
  const samples = Array.from({ length: steps }, (_, i) => {
    const u = (i + 0.5) * du;
    const r = u * u;
    const d = R.value(r) ** 2;
    return { d, w: d * r * r * 2 * u * du };
  }).sort((a, b) => b.d - a.d);
  const density = new Float64Array(steps);
  const cumulative = new Float64Array(steps); // up to the middle of each sample
  let radialTotal = 0;
  samples.forEach((s, i) => {
    density[i] = s.d;
    cumulative[i] = radialTotal + s.w / 2;
    radialTotal += s.w;
  });
  const radialAbove = (t: number) => {
    let lo = 0;
    let hi = steps;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (density[mid] > t) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) return 0;
    if (lo === steps) return radialTotal;
    const f = (density[lo - 1] - t) / (density[lo - 1] - density[lo]);
    return cumulative[lo - 1] + f * (cumulative[lo] - cumulative[lo - 1]);
  };

  // Angular samples: θ in [0, π/2] (|Θ| is symmetric), φ over a quarter period of cos²(mφ).
  const theta = thetaFunction(l, m, basis).value;
  const oscillates = basis === 'real' && m !== 0;
  const nt = 160;
  const np = oscillates ? 32 : 1;
  const angular: { a: number; w: number }[] = [];
  for (let j = 0; j < nt; j++) {
    const t = ((j + 0.5) / nt) * (Math.PI / 2);
    const solid = 2 * Math.sin(t) * (Math.PI / 2 / nt) * (TWO_PI / np);
    for (let k = 0; k < np; k++) {
      const c = oscillates ? Math.cos(((k + 0.5) / np) * (Math.PI / 2)) : 1;
      const a = (theta(t) * c) ** 2;
      if (a > 0) angular.push({ a, w: a * solid });
    }
  }
  const total = angular.reduce((sum, s) => sum + s.w, 0) * radialTotal;
  const enclosed = (iso: number) => angular.reduce((sum, s) => sum + s.w * radialAbove(iso / s.a), 0) / total;

  let hi = Math.log(density[0] * Math.max(...angular.map(s => s.a)));
  let lo = hi - 80;
  for (let i = 0; i < 44; i++) {
    const mid = (lo + hi) / 2;
    if (enclosed(Math.exp(mid)) > P) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}

export type OrbitalSurface = {
  positions: Float32Array; // a₀ at Z = 1
  normals: Float32Array;
  phases: Float32Array;    // arg ψ at each vertex, radians in (−π, π]
  indices: Uint32Array;
};

const wrapPhase = (p: number) => {
  const w = ((((p + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  return w <= -Math.PI + 1e-9 ? Math.PI : w;
};

// arg ψ given the sign of the real amplitude RΘΦ.
export const phaseOf = (m: number, basis: Basis, phi: number, sign: number): number =>
  wrapPhase((basis === 'complex' ? m * phi : 0) + (sign < 0 ? Math.PI : 0));

function radialGrid(state: QuantumState, R: ScalarFn, cut: number): Float64Array {
  const { n, l } = state;
  // Outer limit: just past the last radius where the lobe maximum still reaches the surface.
  const limit = 4 * n * n + 60;
  let outer = 0;
  for (let i = 4000; i > 0; i--) {
    const r = (limit * i) / 4000;
    if (Math.abs(R.value(r)) >= cut) { outer = r; break; }
  }
  outer = outer * 1.01 + limit / 4000;
  const bounds = [0, ...radialNodes(n, l).filter(r => r < outer), outer];
  const grid: number[] = [0];
  for (let s = 1; s < bounds.length; s++) {
    const cells = s === bounds.length - 1 ? 26 : 10;
    for (let i = 1; i <= cells; i++) grid.push(bounds[s - 1] + ((bounds[s] - bounds[s - 1]) * i) / cells);
  }
  return Float64Array.from(grid);
}

// Cube corners in the order the marching-cubes tables expect, as (r, θ, φ) offsets.
const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
// Each cube edge as [axis, r offset, θ offset, φ offset] of its lower end.
const EDGES = [
  [0, 0, 0, 0], [1, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, 0],
  [0, 0, 0, 1], [1, 1, 0, 1], [0, 0, 1, 1], [1, 0, 0, 1],
  [2, 0, 0, 0], [2, 1, 0, 0], [2, 1, 1, 0], [2, 0, 1, 0],
];

// The surface |ψ|² = iso. `phiRange` limits it to a wedge of azimuth (for the cutaway view);
// by default it is closed all the way round.
export function buildOrbitalSurface(
  state: QuantumState, basis: Basis, iso: number, phiRange?: [number, number],
): OrbitalSurface {
  const { n, l, m } = state;
  const am = Math.abs(m);
  const R = radialFunction(n, l);
  const T = thetaFunction(l, m, basis);
  const F = phiFunction(m, basis);
  const level = Math.sqrt(iso);
  const tMax = maxAbs(T.value, 0, Math.PI, 2000);

  const rs = radialGrid(state, R, level / tMax);
  const nr = rs.length - 1;
  const nt = Math.max(72, 14 * (l - am + 1));
  const [phi0, phi1] = phiRange ?? [0, TWO_PI];
  const np = Math.ceil(Math.max(96, 24 * am) * ((phi1 - phi0) / TWO_PI));
  const closed = !phiRange;
  const thetaAt = (j: number) => (Math.PI * j) / nt;
  const phiAt = (k: number) => phi0 + ((phi1 - phi0) * k) / np;

  const rv = Float64Array.from(rs, r => R.value(r));
  const tv = Float64Array.from({ length: nt + 1 }, (_, j) => T.value(thetaAt(j)));
  const pv = Float64Array.from({ length: np + 1 }, (_, k) => F.value(phiAt(k)));

  const positions: number[] = [];
  const normals: number[] = [];
  const phases: number[] = [];
  const indices: number[] = [];
  const vertexOf = new Int32Array(3 * (nr + 1) * (nt + 1) * (np + 1));
  const corner = new Float64Array(8);
  const ids = new Int32Array(12);

  for (const sign of [1, -1]) {
    vertexOf.fill(-1);

    // Root of sign·scale·g(x) = level between a and b (Illinois method on the exact function).
    const solve = (g: ScalarFn, scale: number, a: number, b: number): number => {
      const h = (x: number) => sign * scale * g.value(x) - level;
      let fa = h(a);
      let fb = h(b);
      let x = a;
      for (let it = 0; it < 12; it++) {
        x = (a * fb - b * fa) / (fb - fa);
        const fx = h(x);
        if (Math.abs(fx) < 1e-7 * level) break;
        if (fx * fb < 0) { a = b; fa = fb; } else { fa /= 2; }
        b = x;
        fb = fx;
      }
      return x;
    };

    const vertex = (axis: number, i: number, j: number, k: number): number => {
      if (closed && k === np) k = 0;
      // Every azimuth meets at the poles, so share one vertex there.
      if (axis === 0 && (j === 0 || j === nt)) k = 0;
      const key = 3 * ((i * (nt + 1) + j) * (np + 1) + k) + axis;
      if (vertexOf[key] >= 0) return vertexOf[key];

      let r = rs[i];
      let t = thetaAt(j);
      let p = phiAt(k);
      if (axis === 0) r = solve(R, tv[j] * pv[k], rs[i], rs[i + 1]);
      else if (axis === 1) t = solve(T, rv[i] * pv[k], t, thetaAt(j + 1));
      else p = solve(F, rv[i] * tv[j], p, phiAt(k + 1));

      const st = Math.sin(t), ct = Math.cos(t), sp = Math.sin(p), cp = Math.cos(p);
      const Rv = R.value(r), Tv = T.value(t), Fv = F.value(p);
      // −∇|f| in spherical components: outward, towards lower density.
      const gr = -sign * R.deriv(r) * Tv * Fv;
      const gt = (-sign * Rv * T.deriv(t) * Fv) / r;
      const gp = st > 1e-9 ? (-sign * Rv * Tv * F.deriv(p)) / (r * st) : 0;
      const len = Math.hypot(gr, gt, gp) || 1;
      positions.push(r * st * cp, r * st * sp, r * ct);
      normals.push(
        (gr * st * cp + gt * ct * cp - gp * sp) / len,
        (gr * st * sp + gt * ct * sp + gp * cp) / len,
        (gr * ct - gt * st) / len,
      );
      phases.push(phaseOf(m, basis, p, sign));
      return (vertexOf[key] = positions.length / 3 - 1);
    };

    for (let i = 0; i < nr; i++) {
      for (let j = 0; j < nt; j++) {
        const a00 = sign * rv[i] * tv[j], a10 = sign * rv[i + 1] * tv[j];
        const a01 = sign * rv[i] * tv[j + 1], a11 = sign * rv[i + 1] * tv[j + 1];
        if (Math.max(Math.abs(a00), Math.abs(a10), Math.abs(a01), Math.abs(a11)) < level) continue;
        const amp = [[a00, a01], [a10, a11]];
        for (let k = 0; k < np; k++) {
          let cube = 0;
          for (let c = 0; c < 8; c++) {
            const [di, dj, dk] = CORNERS[c];
            corner[c] = amp[di][dj] * pv[k + dk];
            if (corner[c] < level) cube |= 1 << c;
          }
          const crossed = edgeTable[cube];
          if (crossed === 0) continue;
          for (let e = 0; e < 12; e++) {
            if (crossed & (1 << e)) {
              const [axis, di, dj, dk] = EDGES[e];
              ids[e] = vertex(axis, i + di, j + dj, k + dk);
            }
          }
          for (let q = cube * 16; triTable[q] !== -1; q += 3) {
            const a = ids[triTable[q]], b = ids[triTable[q + 1]], c = ids[triTable[q + 2]];
            // Triangles touching a pole twice have collapsed to a line.
            if (a !== b && b !== c && a !== c) indices.push(a, b, c);
          }
        }
      }
    }
  }

  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    phases: Float32Array.from(phases),
    indices: Uint32Array.from(indices),
  };
}

// The wedge of azimuth removed by the cutaway: its two faces lie where |Φ| is largest, so they
// slice through lobes and never along a nodal plane, and it opens towards azimuth `facing`.
export function cutawayWedge(m: number, basis: Basis, facing: number): [number, number] {
  const am = Math.abs(m);
  if (basis === 'complex' || am === 0) return [facing - Math.PI / 4, facing + Math.PI / 4];
  const period = Math.PI / am;              // spacing of the maxima of |cos mφ| or |sin mφ|
  const first = m > 0 ? 0 : period / 2;
  const width = Math.max(1, Math.round(Math.PI / 2 / period)) * period;
  const start = first + Math.round((facing - width / 2 - first) / period) * period;
  return [start, start + width];
}

export type OrbitalSlice = {
  positions: Float32Array;
  amplitude: Float32Array; // signed RΘΦ at each vertex
  indices: Uint32Array;
};

// Half-plane at azimuth `phi`, out to `rMax`, carrying the exact amplitude at each vertex.
export function buildOrbitalSlice({ n, l, m }: QuantumState, basis: Basis, phi: number, rMax: number): OrbitalSlice {
  const R = radialFunction(n, l);
  const T = thetaFunction(l, m, basis);
  const F = phiFunction(m, basis).value(phi);
  const nr = 90 + 26 * (n - l);
  const nt = Math.max(120, 30 * (l - Math.abs(m) + 1));
  const positions = new Float32Array(3 * (nr + 1) * (nt + 1));
  const amplitude = new Float32Array((nr + 1) * (nt + 1));
  const indices = new Uint32Array(6 * nr * nt);
  const tv = Float64Array.from({ length: nt + 1 }, (_, j) => T.value((Math.PI * j) / nt));
  let q = 0;
  for (let i = 0; i <= nr; i++) {
    const r = rMax * (i / nr) ** 1.5; // finer towards the nucleus, where shells are thinnest
    const Rv = R.value(r) * F;
    for (let j = 0; j <= nt; j++) {
      const v = i * (nt + 1) + j;
      const t = (Math.PI * j) / nt;
      positions[3 * v] = r * Math.sin(t) * Math.cos(phi);
      positions[3 * v + 1] = r * Math.sin(t) * Math.sin(phi);
      positions[3 * v + 2] = r * Math.cos(t);
      amplitude[v] = Rv * tv[j];
      if (i < nr && j < nt) {
        indices.set([v, v + nt + 1, v + 1, v + 1, v + nt + 1, v + nt + 2], q);
        q += 6;
      }
    }
  }
  return { positions, amplitude, indices };
}
