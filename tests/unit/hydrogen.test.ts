import { describe, expect, it } from 'vitest';
import {
  MAX_N, clampState, distinctSurfaces, moveSelection, orbitalLatex, orbitalText, phiFunction, radialFunction, radialMoments, radialNodes, radialQuantile,
  selectOne, thetaFunction, thetaNodes, toggleM, wavefunction, type Basis,
} from '@/app/hydrogen/utils/hydrogenic';
import { buildOrbitalSurface, cutawayWedge, densityThreshold } from '@/app/hydrogen/utils/orbitalMesh';
import katex from 'katex';
import { angularLatex, exactAngular, exactRadial, radialLatex, wavefunctionLatex } from '@/app/hydrogen/utils/exactLatex';
import {
  averageA, dipoleChannels, einsteinA, energyEV, fineStructureShiftEV, radiativeLifetime, rydbergWavelengthNm, vacuumToAirNm,
} from '@/app/hydrogen/utils/transitions';
import {
  approximateOrbitalEnergyEV, effectiveNuclearCharge, slaterIonizationEnergyEV, slaterScreeningConstant,
} from '@/app/hydrogen/utils/slater';
import { elements, getElement } from '@/app/hydrogen/data/elements';
import { nistLines } from '@/app/hydrogen/data/nistSpectralLines';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const BASES: Basis[] = ['complex', 'real'];

function integrate(f: (x: number) => number, a: number, b: number, steps = 4000): number {
  const h = (b - a) / steps;
  let sum = f(a) + f(b);
  for (let i = 1; i < steps; i++) sum += (i % 2 ? 4 : 2) * f(a + i * h);
  return (sum * h) / 3;
}

describe('radial functions', () => {
  it('are orthonormal for every n up to MAX_N', () => {
    for (let l = 0; l < MAX_N; l++) {
      for (let n1 = l + 1; n1 <= MAX_N; n1++) {
        for (let n2 = n1; n2 <= MAX_N; n2++) {
          const a = radialFunction(n1, l), b = radialFunction(n2, l);
          const s = integrate(r => a.value(r) * b.value(r) * r * r, 0, 4 * n2 * n2 + 60, 12000);
          expect(s, `<${n1}|${n2}> l=${l}`).toBeCloseTo(n1 === n2 ? 1 : 0, 6);
        }
      }
    }
  });

  it('match the closed-form moments, node count and derivative', () => {
    for (const n of range(MAX_N).map(i => i + 1)) for (const l of range(n)) {
      const Z = 2;
      const R = radialFunction(n, l, Z);
      const rMax = (4 * n * n + 60) / Z;
      const P = (r: number) => (r * R.value(r)) ** 2;
      const mom = radialMoments(n, l, Z);
      expect(integrate(r => r * P(r), 0, rMax) / mom.r).toBeCloseTo(1, 5);
      expect(integrate(r => r * r * P(r), 0, rMax) / mom.r2).toBeCloseTo(1, 5);
      expect(integrate(r => (r ? P(r) / r : 0), 0, rMax) / mom.inv).toBeCloseTo(1, 5);
      if (l > 0) expect(integrate(r => (r ? P(r) / r ** 3 : 0), 0, rMax, 20000) / mom.inv3!).toBeCloseTo(1, 3);
      const nodes = radialNodes(n, l, Z);
      expect(nodes, `${n},${l}`).toHaveLength(n - l - 1);
      for (const r of nodes) expect(Math.abs(R.value(r))).toBeLessThan(1e-8);
      for (const r of [0.3, 1.7, n * n * 0.6]) {
        expect(R.deriv(r)).toBeCloseTo((R.value(r + 1e-5) - R.value(r - 1e-5)) / 2e-5, 5);
      }
    }
  });

  it('puts 90% of 1s inside 2.66 a0', () => {
    expect(radialQuantile(1, 0, 0.9)).toBeCloseTo(2.6612, 3);
  });
});

describe('angular functions', () => {
  it('are normalized, with l − |m| nodal cones and the right derivative', () => {
    for (const basis of BASES) for (const l of range(MAX_N)) for (let m = -l; m <= l; m++) {
      const T = thetaFunction(l, m, basis), F = phiFunction(m, basis);
      const norm = integrate(t => T.value(t) ** 2 * Math.sin(t), 0, Math.PI) * integrate(p => F.value(p) ** 2, 0, 2 * Math.PI, 400);
      expect(norm, `${basis} ${l},${m}`).toBeCloseTo(1, 6);
      expect(thetaNodes(l, m)).toHaveLength(l - Math.abs(m));
      for (const t of [0.4, 1.3, 2.5]) {
        expect(T.deriv(t)).toBeCloseTo((T.value(t + 1e-6) - T.value(t - 1e-6)) / 2e-6, 4);
        expect(F.deriv(t)).toBeCloseTo((F.value(t + 1e-6) - F.value(t - 1e-6)) / 2e-6, 4);
      }
    }
  });

  it('follow the Condon–Shortley convention', () => {
    // Y_1^{±1} = ∓√(3/8π) sinθ e^{±iφ}
    const c = Math.sqrt(3 / (8 * Math.PI));
    expect(thetaFunction(1, 1).value(Math.PI / 2)).toBeCloseTo(-c, 12);
    expect(thetaFunction(1, -1).value(Math.PI / 2)).toBeCloseTo(c, 12);
    // Y_l^{-m} = (−1)^m conj(Y_l^m)
    for (const l of range(6)) for (let m = 1; m <= l; m++) {
      expect(thetaFunction(l, -m).value(0.9)).toBeCloseTo((-1) ** m * thetaFunction(l, m).value(0.9), 12);
    }
  });

  it('gives real orbitals the shape and sign their names say', () => {
    const shapes: [number, number, (x: number, y: number, z: number) => number][] = [
      [1, 0, (x, y, z) => z], [1, 1, x => x], [1, -1, (x, y) => y],
      [2, 0, (x, y, z) => 3 * z * z - 1], [2, 1, (x, y, z) => x * z], [2, -1, (x, y, z) => y * z],
      [2, 2, (x, y) => x * x - y * y], [2, -2, (x, y) => x * y],
      [3, 0, (x, y, z) => 5 * z ** 3 - 3 * z], [3, 1, (x, y, z) => x * (5 * z * z - 1)], [3, -1, (x, y, z) => y * (5 * z * z - 1)],
      [3, 2, (x, y, z) => z * (x * x - y * y)], [3, -2, (x, y, z) => x * y * z],
      [3, 3, (x, y) => x * (x * x - 3 * y * y)], [3, -3, (x, y) => y * (3 * x * x - y * y)],
      [4, 1, (x, y, z) => x * (7 * z ** 3 - 3 * z)], [4, -1, (x, y, z) => y * (7 * z ** 3 - 3 * z)],
      [4, 2, (x, y, z) => (7 * z * z - 1) * (x * x - y * y)], [4, -2, (x, y, z) => (7 * z * z - 1) * x * y],
      [4, 3, (x, y, z) => z * x * (x * x - 3 * y * y)], [4, -3, (x, y, z) => z * y * (3 * x * x - y * y)],
      [4, 4, (x, y) => x ** 4 - 6 * x * x * y * y + y ** 4], [4, -4, (x, y) => x * y * (x * x - y * y)],
    ];
    for (const [l, m, poly] of shapes) {
      const ratios = [[0.5, 0.4], [1.1, 2.3], [2.2, 4.4], [1.9, 5.9]].map(([t, p]) =>
        thetaFunction(l, m, 'real').value(t) * phiFunction(m, 'real').value(p)
        / poly(Math.sin(t) * Math.cos(p), Math.sin(t) * Math.sin(p), Math.cos(t)));
      expect(ratios[0], `${l},${m}`).toBeGreaterThan(0);
      for (const q of ratios) expect(q / ratios[0]).toBeCloseTo(1, 9);
    }
  });

  it('builds the real basis from ±m of the complex one', () => {
    for (const [n, l, m] of [[2, 1, 1], [3, 2, 1], [3, 2, 2], [4, 3, 3], [5, 4, 2]]) {
      const at = [2.1, 0.8, 1.9] as const;
      const plus = wavefunction(...at, { n, l, m }), minus = wavefunction(...at, { n, l, m: -m });
      const s = (-1) ** m;
      const cos = wavefunction(...at, { n, l, m }, 1, 'real').re, sin = wavefunction(...at, { n, l, m: -m }, 1, 'real').re;
      expect((minus.re + s * plus.re) / Math.SQRT2).toBeCloseTo(cos, 12);
      expect(-(minus.im - s * plus.im) / Math.SQRT2).toBeCloseTo(sin, 12);
    }
  });
});

describe('orbital notation', () => {
  it('keeps complex and real names apart', () => {
    expect(orbitalLatex({ n: 2, l: 1, m: 1 }, 'complex')).toBe('2\\mathrm{p}_{+1}');
    expect(orbitalLatex({ n: 2, l: 1, m: 1 }, 'real')).toBe('2\\mathrm{p}_{x}');
    expect(orbitalText({ n: 3, l: 2, m: 2 }, 'real')).toBe('3d x²−y²');
    expect(orbitalText({ n: 3, l: 2, m: -2 }, 'complex')).toBe('3d (m = −2)');
    expect(orbitalLatex({ n: 8, l: 7, m: 0 }, 'complex')).toContain('{k}');
    expect(orbitalLatex({ n: 4, l: 0, m: 0 }, 'real')).toBe('4\\mathrm{s}');
  });
  it('clamps impossible states', () => {
    expect(clampState(2, 5, -9)).toEqual({ n: 2, l: 1, m: -1 });
    expect(clampState(99, 0, 0).n).toBe(MAX_N);
    expect(clampState(NaN, NaN, NaN)).toEqual({ n: 1, l: 0, m: 0 });
  });
});

describe('orbital surfaces', () => {
  it('threshold encloses the requested probability', () => {
    // 1s: the 90% surface is the sphere at r = 2.6612 a0
    const R = radialFunction(1, 0).value(2.6612);
    expect(densityThreshold({ n: 1, l: 0, m: 0 }, 'complex', 0.9) / (R * R / (4 * Math.PI))).toBeCloseTo(1, 3);
    // any state: integrate |ψ|² over the region above the threshold on an independent grid
    for (const [n, l, m, basis] of [[4, 2, 0, 'complex'], [3, 2, -2, 'real'], [6, 1, 1, 'complex']] as const) {
      const iso = densityThreshold({ n, l, m }, basis, 0.7);
      const Rv = radialFunction(n, l).value, T = thetaFunction(l, m, basis).value, F = phiFunction(m, basis).value;
      let sum = 0;
      const rMax = 4 * n * n + 20, nr = 900, nt = 90, np = basis === 'real' ? 90 : 1;
      for (let i = 0; i < nr; i++) for (let j = 0; j < nt; j++) for (let k = 0; k < np; k++) {
        const r = ((i + 0.5) / nr) * rMax, t = ((j + 0.5) / nt) * Math.PI, p = ((k + 0.5) / np) * 2 * Math.PI;
        const d = (Rv(r) * T(t) * F(p)) ** 2;
        if (d > iso) sum += d * r * r * Math.sin(t) * (rMax / nr) * (Math.PI / nt) * (2 * Math.PI / np);
      }
      expect(sum, `${n},${l},${m}`).toBeCloseTo(0.7, 2);
    }
  });

  const cases: [number, number, number, Basis][] = [
    [1, 0, 0, 'complex'], [2, 1, 0, 'complex'], [4, 2, 0, 'complex'], [4, 3, 2, 'complex'], [3, 2, -2, 'real'],
    [4, 3, 3, 'real'], [7, 3, 1, 'real'], [MAX_N, 0, 0, 'complex'], [MAX_N, 4, 2, 'complex'], [MAX_N, 9, 9, 'real'],
  ];
  it.each(cases)('is closed, exact and outward-facing: n=%i l=%i m=%i %s', (n, l, m, basis) => {
    const iso = densityThreshold({ n, l, m }, basis, 0.9);
    const { positions: p, normals: q, indices } = buildOrbitalSurface({ n, l, m }, basis, iso);
    expect(indices.length).toBeGreaterThan(1000);

    // watertight: each directed edge is matched by exactly one opposite edge
    const edges = new Map<number, number>();
    const count = p.length / 3;
    let inward = 0;
    for (let t = 0; t < indices.length; t += 3) {
      const tri = [indices[t], indices[t + 1], indices[t + 2]];
      tri.forEach((a, i) => {
        const b = tri[(i + 1) % 3];
        const key = Math.min(a, b) * count + Math.max(a, b);
        edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
      });
      const [a, b, c] = tri.map(v => [p[3 * v], p[3 * v + 1], p[3 * v + 2]]);
      const u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]);
      const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const area = Math.hypot(...face);
      const dot = face.reduce((s, x, i) => s + x * (q[3 * tri[0] + i] + q[3 * tri[1] + i] + q[3 * tri[2] + i]), 0);
      if (dot < -1e-3 * area) inward++;
    }
    expect([...edges.values()].filter(v => v !== 0)).toHaveLength(0);
    expect(inward / (indices.length / 3)).toBeLessThan(0.002);

    // every vertex lies on |ψ|² = iso
    let worst = 0;
    for (let v = 0; v < count; v += 7) {
      const [x, y, z] = [p[3 * v], p[3 * v + 1], p[3 * v + 2]];
      const r = Math.hypot(x, y, z);
      const psi = wavefunction(r, Math.acos(z / r), Math.atan2(y, x), { n, l, m }, 1, basis);
      worst = Math.max(worst, Math.abs((psi.re ** 2 + psi.im ** 2) / iso - 1));
    }
    expect(worst).toBeLessThan(2e-3);
  });

  it('cuts through lobes, never along a nodal plane', () => {
    for (const basis of BASES) for (const m of [-5, -3, -2, -1, 0, 1, 2, 3, 4, 7]) {
      const [a, b] = cutawayWedge([m], basis, 0.7);
      for (const phi of [a, b]) expect(Math.abs(phiFunction(m, basis).value(phi))).toBeCloseTo(1, 9);
      expect(b - a).toBeGreaterThan(0.9);
      expect(b - a).toBeLessThanOrEqual(Math.PI + 1e-9);
    }
  });

  it('cuts several orbitals with one wedge, each through the middle of a lobe or not at all', () => {
    for (const ms of [[-1, 0, 1], [-2, -1, 0, 1, 2], [1, -2], [-4, -2], range(19).map(i => i - 9)]) {
      const [a, b] = cutawayWedge(ms, 'real', 0.75);
      expect(b - a).toBeGreaterThan(0.7);
      expect(b - a).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
      expect(a).toBeLessThan(0.75); // the opening includes the direction it should face
      expect(b).toBeGreaterThan(0.75);
      let cut = 0;
      for (const m of ms) for (const phi of [a, b]) {
        const f = Math.abs(phiFunction(m, 'real').value(phi));
        expect(Math.min(f, 1 - f), `m=${m}`).toBeLessThan(1e-9);
        cut += f;
      }
      expect(cut).toBeGreaterThan(0.99);
    }
  });

  // [state, basis, the m values the wedge is chosen for]
  const cuts: [number, number, number, Basis, number[]][] = [
    [3, 2, 0, 'complex', [0]], [2, 1, 0, 'complex', [0]], [MAX_N, 0, 0, 'complex', [0]], [MAX_N, 4, 2, 'complex', [2]],
    [2, 1, 1, 'real', [-1, 0, 1]], [2, 1, 0, 'real', [-1, 0, 1]], [5, 3, -3, 'real', [-3]], [MAX_N, 9, 8, 'real', [8, -7]],
  ];
  it.each(cuts)('closes a cut exactly at the surface: n=%i l=%i m=%i %s, wedge for %j', (n, l, m, basis, ms) => {
    const iso = densityThreshold({ n, l, m }, basis, 0.9);
    const [from, to] = cutawayWedge(ms, basis, 0.75);
    const { positions, indices, caps } = buildOrbitalSurface({ n, l, m }, basis, iso, [to, from + 2 * Math.PI]);
    expect(caps.indices.length).toBeGreaterThan(300);
    // nothing is drawn beyond the surface
    expect(Math.min(...caps.amplitude.map(Math.abs)) ** 2 / iso).toBeGreaterThan(1 - 1e-5);

    // surface and caps together are watertight, matching vertices by position
    const ids = new Map<string, number>();
    const idOf = (p: Float32Array, v: number) => {
      const key = [0, 1, 2].map(i => Math.round(p[3 * v + i] * 2e4)).join();
      return ids.get(key) ?? (ids.set(key, ids.size), ids.size - 1);
    };
    const edges = new Map<string, number>();
    for (const [p, index] of [[positions, indices], [caps.positions, caps.indices]] as const) {
      for (let t = 0; t < index.length; t += 3) {
        const tri = [0, 1, 2].map(i => idOf(p, index[t + i]));
        if (new Set(tri).size < 3) continue;
        tri.forEach((a, i) => {
          const b = tri[(i + 1) % 3];
          const key = a < b ? `${a},${b}` : `${b},${a}`;
          edges.set(key, (edges.get(key) ?? 0) + 1);
        });
      }
    }
    expect([...edges.values()].filter(count => count % 2 !== 0)).toHaveLength(0);
  });
});

describe('selecting several m', () => {
  it('toggles, keeps at least one, and follows the last one picked', () => {
    let s = selectOne(3, 2, 0);
    s = toggleM(s, 0);
    expect(s).toEqual({ n: 3, l: 2, m: 0, ms: [0] });
    s = toggleM(toggleM(s, 2), -1);
    expect(s).toEqual({ n: 3, l: 2, m: -1, ms: [-1, 0, 2] });
    expect(toggleM(s, 0)).toEqual({ n: 3, l: 2, m: -1, ms: [-1, 2] });
    expect(toggleM(s, -1)).toEqual({ n: 3, l: 2, m: 0, ms: [0, 2] });
  });

  it('keeps the m values that exist in the next subshell', () => {
    const s = { n: 4, l: 3, m: 3, ms: [-1, 0, 3] };
    expect(moveSelection(s, 7, 3)).toEqual({ ...s, n: 7 });
    expect(moveSelection(s, 4, 1)).toEqual({ n: 4, l: 1, m: 0, ms: [-1, 0] });
    expect(moveSelection(s, 2, 3)).toEqual({ n: 2, l: 1, m: 0, ms: [-1, 0] });
    expect(moveSelection({ ...s, m: -3, ms: [-3, 3] }, 4, 2)).toEqual({ n: 4, l: 2, m: -2, ms: [-2] });
  });

  it('draws ±m once in the complex basis, where their |ψ|² is the same', () => {
    expect(distinctSurfaces([-2, -1, 0, 1], 'complex', 0)).toEqual([-2, 0, 1]);
    expect(distinctSurfaces([-1, 0, 1], 'complex', -1)).toEqual([-1, 0]);
    expect(distinctSurfaces([-1, 0, 1], 'real', -1)).toEqual([-1, 0, 1]);
  });
});

describe('exact LaTeX forms', () => {
  const evalPoly = (poly: bigint[], x: number) => poly.reduce((s, c, k) => s + Number(c) * x ** k, 0);
  it('equal the numerical wavefunctions for every state', () => {
    for (const n of range(MAX_N).map(i => i + 1)) for (const l of range(n)) {
      for (const variable of ['sigma', 'rho'] as const) for (const sigma of [0.5, 3.1, n * n]) {
        const f = exactRadial(n, l, variable);
        const x = variable === 'sigma' ? sigma : (2 * sigma) / n;
        const exact = Math.sqrt(Number(f.square.num) / Number(f.square.den)) * x ** l * evalPoly(f.poly, x) * Math.exp(-sigma / n);
        expect(exact).toBeCloseTo(radialFunction(n, l).value(sigma), 8);
      }
    }
    for (const basis of BASES) for (const l of range(MAX_N)) for (let m = -l; m <= l; m++) {
      const f = exactAngular(l, m, basis);
      for (const t of [0.6, 1.9]) {
        const exact = f.sign * Math.sqrt(Number(f.square.num) / Number(f.square.den) / Math.PI)
          * Math.sin(t) ** Math.abs(m) * evalPoly(f.poly, Math.cos(t));
        expect(exact).toBeCloseTo(thetaFunction(l, m, basis).value(t), 8);
      }
    }
  });

  it('print the textbook forms', () => {
    expect(radialLatex(1, 0, null)).toBe('2\\,a_0^{-3/2}\\,e^{-\\sigma}');
    expect(radialLatex(2, 0, null)).toContain('\\frac{1}{2\\sqrt{2}}');
    expect(radialLatex(2, 0, null)).toContain('\\left(2-\\sigma\\right)');
    expect(radialLatex(3, 0, null)).toContain('\\left(27-18\\sigma+2\\sigma^{2}\\right)');
    expect(radialLatex(3, 0, null)).toContain('\\frac{2}{81\\sqrt{3}}');
    expect(angularLatex(0, 0, 'complex')).toBe('\\frac{1}{2\\sqrt{\\pi}}');
    expect(angularLatex(1, 1, 'complex')).toBe('-\\frac{1}{2}\\sqrt{\\frac{3}{2\\pi}}\\,\\sin\\theta\\,e^{i\\phi}');
    expect(angularLatex(2, 0, 'complex')).toBe('\\frac{1}{4}\\sqrt{\\frac{5}{\\pi}}\\,\\left(3\\cos^{2}\\theta-1\\right)');
    expect(angularLatex(2, -2, 'real')).toBe('\\frac{1}{4}\\sqrt{\\frac{15}{\\pi}}\\,\\sin^{2}\\theta\\,\\sin 2\\phi');
    expect(wavefunctionLatex({ n: 1, l: 0, m: 0 }, 'complex', null)).toContain('\\frac{1}{\\sqrt{\\pi}}');
  });

  it('are valid KaTeX for every state, with each term kept through the line breaks', () => {
    for (const basis of BASES) for (const n of range(MAX_N).map(i => i + 1)) for (const l of range(n)) for (let m = -l; m <= l; m++) {
      const psi = wavefunctionLatex({ n, l, m }, basis, 'Z_\\mathrm{eff}', '\\psi');
      const radial = radialLatex(n, l, null, 'R(r)');
      for (const tex of [psi, radial, angularLatex(l, m, basis, 'Y')]) {
        expect(() => katex.renderToString(tex, { displayMode: true, throwOnError: true, strict: 'error' })).not.toThrow();
      }
      for (const c of exactRadial(n, l).poly) if (c !== BigInt(1) && c !== BigInt(-1)) {
        expect(radial).toContain(String(c).replace('-', ''));
      }
    }
  });
});

describe('hydrogen spectrum', () => {
  it('reproduces NIST wavelengths', () => {
    expect(rydbergWavelengthNm(1, 2)).toBeCloseTo(121.567, 2);
    expect(rydbergWavelengthNm(1, 3)).toBeCloseTo(102.572, 2);
    expect(vacuumToAirNm(rydbergWavelengthNm(2, 3))).toBeCloseTo(656.28, 1);
    expect(vacuumToAirNm(rydbergWavelengthNm(2, 4))).toBeCloseTo(486.13, 1);
    expect(vacuumToAirNm(rydbergWavelengthNm(3, 5))).toBeCloseTo(1281.81, 1);
    expect(rydbergWavelengthNm(1)).toBeCloseTo(91.18, 2);
    expect(energyEV(1)).toBeCloseTo(-13.598, 3);
  });

  // Aki from NIST's Handbook "Persistent Lines of Neutral Hydrogen" (J-resolved, s⁻¹)
  it.each([
    [2, 1, 1, 0, 6.2649e8], [3, 1, 1, 0, 1.6725e8], [4, 1, 1, 0, 0.6819e8], [5, 1, 1, 0, 0.34375e8],
    [3, 1, 2, 0, 0.2245e8], [3, 2, 2, 1, 0.6465e8], [4, 1, 2, 0, 0.0967e8], [4, 2, 2, 1, 0.2063e8],
  ])('A(%i,%i → %i,%i) matches NIST', (nu, lu, nl, ll, nist) => {
    expect(einsteinA(nu, lu, nl, ll) / nist).toBeCloseTo(1, 2);
  });
  it.each([[5, 2, 0.0253e8], [5, 3, 0.022e8], [4, 3, 0.0899e8]])('averaged A(%i → %i) matches NIST', (nu, nl, nist) => {
    expect(averageA(nu, dipoleChannels(nu, nl)) / nist).toBeCloseTo(1, 2);
  });

  it('obeys the selection rule and knows which states cannot decay', () => {
    expect(dipoleChannels(3, 2).map(c => [c.lUp, c.lLow])).toEqual([[0, 1], [1, 0], [2, 1]]);
    expect(einsteinA(3, 0, 1, 0)).toBe(0);
    expect(radiativeLifetime(1, 0)).toBeNull();
    expect(radiativeLifetime(2, 0)).toBeNull();
    expect(radiativeLifetime(2, 1)! * 1e9).toBeCloseTo(1.596, 2);
  });

  it('gives the 2p fine-structure interval (10.95 GHz)', () => {
    const splitting = fineStructureShiftEV(2, 1.5) - fineStructureShiftEV(2, 0.5);
    expect(splitting / 4.135667696e-15 / 1e9).toBeCloseTo(10.94, 1);
  });
});

describe("Slater's rules", () => {
  const cfg = (Z: number) => getElement(Z)!.configuration;
  it('reproduces the worked values', () => {
    expect(slaterScreeningConstant(cfg(7), 2, 1)).toBeCloseTo(3.1, 10); // N 2p
    expect(effectiveNuclearCharge(30, cfg(30), 4, 0)).toBeCloseTo(4.35, 10); // Zn 4s
    expect(effectiveNuclearCharge(30, cfg(30), 3, 2)).toBeCloseTo(8.85, 10); // Zn 3d
  });
  it('leaves hydrogen unscreened and gives excited electrons Z_eff ≥ 1', () => {
    for (const n of range(MAX_N).map(i => i + 1)) for (const l of range(n)) {
      expect(effectiveNuclearCharge(1, cfg(1), n, l)).toBe(1);
      for (const el of elements) expect(effectiveNuclearCharge(el.Z, el.configuration, n, l)).toBeGreaterThanOrEqual(1 - 1e-9);
    }
    expect(effectiveNuclearCharge(2, cfg(2), 4, 3)).toBeCloseTo(1, 10);
    expect(approximateOrbitalEnergyEV(2, cfg(2), 4, 3)).toBeCloseTo(-0.85, 2);
  });
  it('estimates first ionization energies from total energies', () => {
    expect(slaterIonizationEnergyEV(1, cfg(1))).toBeCloseTo(13.606, 3);
    expect(slaterIonizationEnergyEV(2, cfg(2))).toBeCloseTo(24.2, 1);
    expect(slaterIonizationEnergyEV(6, cfg(6))).toBeCloseTo(11.5, 0);
    for (const el of elements) expect(el.configuration.reduce((s, c) => s + c.electrons, 0)).toBe(el.Z);
  });
});

describe('NIST line data', () => {
  it('has wavelengths consistent with its own energy levels (vacuum < 200 nm < air)', () => {
    for (const stages of Object.values(nistLines)) for (const rows of Object.values(stages!)) for (const row of rows!) {
      const vac = 1e7 / (row.upper.energyCm1 - row.lower.energyCm1);
      expect(Math.abs((vac > 200 ? vacuumToAirNm(vac) : vac) / row.wavelengthNm - 1)).toBeLessThan(2e-4);
    }
  });
});
