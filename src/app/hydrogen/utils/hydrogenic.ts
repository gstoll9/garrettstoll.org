// Exact one-electron (hydrogenic) wavefunctions: the single source of the physics used by the
// 3D view, the plots, the equations panel and the spectrum. Lengths are in Bohr radii a₀.
//
// Conventions (the usual graduate-text ones, stated on the page too):
//  - generalized Laguerre polynomials L_p^q(ρ) with L_p^q(0) = C(p+q, p), ρ = 2Zr/(n a₀)
//  - Condon–Shortley phase (−1)^m inside P_ℓ^m for m > 0, so Y_ℓ^{−m} = (−1)^m (Y_ℓ^m)*
//  - "real" basis: m > 0 is the cos(mφ) combination, m < 0 the sin(|m|φ) one

export type Basis = 'complex' | 'real';
export type QuantumState = { n: number; l: number; m: number };

// Highest n offered by every control on the page.
export const MAX_N = 10;

// Spectroscopic letters skip j.
export const ORBITAL_LETTERS = ['s', 'p', 'd', 'f', 'g', 'h', 'i', 'k', 'l', 'm'];
export const orbitalLetter = (l: number): string => ORBITAL_LETTERS[l] ?? `[ℓ=${l}]`;

export function factorial(k: number): number {
  let out = 1;
  for (let i = 2; i <= k; i++) out *= i;
  return out;
}

// Snap any (n, ℓ, m) to the nearest allowed state.
export function clampState(n: number, l: number, m: number): QuantumState {
  const int = (v: number) => Math.trunc(Number.isFinite(v) ? v : 0);
  const cn = Math.max(1, Math.min(MAX_N, int(n)));
  const cl = Math.max(0, Math.min(cn - 1, int(l)));
  const cm = Math.max(-cl, Math.min(cl, int(m)));
  return { n: cn, l: cl, m: cm + 0 };
}

// ── Several m at once ────────────────────────────────────────────────────────

// One subshell with any of its m values drawn together. `m` is the one picked last, which the
// equations and plots describe; `ms` always contains it and is sorted.
export type Selection = QuantumState & { ms: number[] };

export const selectOne = (n: number, l: number, m: number): Selection => {
  const state = clampState(n, l, m);
  return { ...state, ms: [state.m] };
};

// Move to another subshell, keeping the m values that still exist there.
export function moveSelection({ m, ms }: Selection, n: number, l: number): Selection {
  const state = clampState(n, l, m);
  const kept = ms.filter(v => Math.abs(v) <= state.l);
  if (kept.length === 0) return { ...state, ms: [state.m] };
  const nearest = kept.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
  return { ...state, m: nearest, ms: kept };
}

// Add or remove one m. The last one can't be removed.
export function toggleM(selection: Selection, m: number): Selection {
  const { ms } = selection;
  if (!ms.includes(m)) return { ...selection, m, ms: [...ms, m].sort((a, b) => a - b) };
  if (ms.length === 1) return selection;
  const kept = ms.filter(v => v !== m);
  return moveSelection({ ...selection, ms: kept }, selection.n, selection.l);
}

// The m values that need a surface of their own. In the complex basis |ψ|² is the same for +m and
// −m, so a pair shares one: that of `preferred` if it is in the pair, else of +m.
export function distinctSurfaces(ms: number[], basis: Basis, preferred: number): number[] {
  if (basis === 'real') return ms;
  return ms.filter(m => m === 0 || !ms.includes(-m) || (Math.abs(m) === Math.abs(preferred) ? m === preferred : m > 0));
}

// ── Special functions ────────────────────────────────────────────────────────

function laguerre(p: number, q: number, x: number): number {
  if (p < 0) return 0;
  let prev = 1;
  if (p === 0) return prev;
  let cur = 1 + q - x;
  for (let i = 2; i <= p; i++) {
    const next = ((2 * i - 1 + q - x) * cur - (i - 1 + q) * prev) / i;
    prev = cur;
    cur = next;
  }
  return cur;
}

// P_ℓ^m(cos θ) for m ≥ 0, Condon–Shortley phase included.
function legendre(l: number, m: number, cos: number, sin: number): number {
  if (m > l) return 0;
  let pmm = 1;
  for (let i = 1; i <= m; i++) pmm *= -(2 * i - 1) * sin;
  if (l === m) return pmm;
  let next = cos * (2 * m + 1) * pmm;
  for (let ll = m + 2; ll <= l; ll++) {
    const pll = (cos * (2 * ll - 1) * next - (ll + m - 1) * pmm) / (ll - m);
    pmm = next;
    next = pll;
  }
  return next;
}

// ── Radial part ──────────────────────────────────────────────────────────────

export type ScalarFn = { value: (x: number) => number; deriv: (x: number) => number };

export function radialFunction(n: number, l: number, Z = 1): ScalarFn {
  const k = (2 * Z) / n;
  const p = n - l - 1;
  const q = 2 * l + 1;
  const norm = Math.sqrt((k ** 3 * factorial(p)) / (2 * n * factorial(n + l)));
  return {
    value: r => {
      const rho = k * r;
      return norm * Math.exp(-rho / 2) * rho ** l * laguerre(p, q, rho);
    },
    deriv: r => {
      const rho = k * r;
      const L = laguerre(p, q, rho);
      const dL = -laguerre(p - 1, q + 1, rho);
      const power = l === 0 ? 0 : l * rho ** (l - 1) * L;
      return k * norm * Math.exp(-rho / 2) * (rho ** l * (dL - L / 2) + power);
    },
  };
}

export const radialWavefunction = (n: number, l: number, r: number, Z = 1): number =>
  radialFunction(n, l, Z).value(r);

// ── Angular part ─────────────────────────────────────────────────────────────

// θ factor. Complex basis: Y_ℓ^m = Θ(θ) e^{imφ}. Real basis: Y = Θ(θ)·cos(mφ) or ·sin(|m|φ).
export function thetaFunction(l: number, m: number, basis: Basis = 'complex'): ScalarFn {
  const am = Math.abs(m);
  let norm = Math.sqrt(((2 * l + 1) * factorial(l - am)) / (4 * Math.PI * factorial(l + am)));
  // legendre() carries (−1)^|m|; that is right only for m ≥ 0 in the complex basis. Y_ℓ^{−|m|}
  // and both real combinations are free of it.
  const carriesPhase = basis === 'complex' && m > 0;
  if (!carriesPhase && am % 2 === 1) norm = -norm;
  if (basis === 'real' && am > 0) norm *= Math.SQRT2;
  return {
    value: t => norm * legendre(l, am, Math.cos(t), Math.sin(t)),
    deriv: t => {
      const c = Math.cos(t);
      const s = Math.sin(t);
      if (am === 0) return norm * legendre(l, 1, c, s);
      return -0.5 * norm * ((l + am) * (l - am + 1) * legendre(l, am - 1, c, s) - legendre(l, am + 1, c, s));
    },
  };
}

// φ factor of the *amplitude*: 1 in the complex basis (the phase e^{imφ} has unit modulus).
export function phiFunction(m: number, basis: Basis = 'complex'): ScalarFn {
  const am = Math.abs(m);
  if (basis === 'complex' || m === 0) return { value: () => 1, deriv: () => 0 };
  return m > 0
    ? { value: p => Math.cos(am * p), deriv: p => -am * Math.sin(am * p) }
    : { value: p => Math.sin(am * p), deriv: p => am * Math.cos(am * p) };
}

export function wavefunction(
  r: number, theta: number, phi: number,
  { n, l, m }: QuantumState, Z = 1, basis: Basis = 'complex',
): { re: number; im: number } {
  const amp = radialWavefunction(n, l, r, Z) * thetaFunction(l, m, basis).value(theta) * phiFunction(m, basis).value(phi);
  return basis === 'complex'
    ? { re: amp * Math.cos(m * phi), im: amp * Math.sin(m * phi) }
    : { re: amp, im: 0 };
}

// ── Nodes, radii, expectation values ─────────────────────────────────────────

function bisect(f: (x: number) => number, a: number, b: number): number {
  let fa = f(a);
  for (let i = 0; i < 60; i++) {
    const mid = (a + b) / 2;
    const fm = f(mid);
    if (fa * fm <= 0) b = mid;
    else { a = mid; fa = fm; }
  }
  return (a + b) / 2;
}

// Radii of the n − ℓ − 1 spherical nodes. All Laguerre zeros sit below ρ = 4n.
export function radialNodes(n: number, l: number, Z = 1): number[] {
  const p = n - l - 1;
  const q = 2 * l + 1;
  const f = (u: number) => laguerre(p, q, u * u);
  const uMax = Math.sqrt(4 * n + 4);
  const steps = 1500;
  const nodes: number[] = [];
  for (let i = 0; i < steps && nodes.length < p; i++) {
    // The offset keeps samples off exact zeros such as ρ = 2 for 2s.
    const a = ((i + 0.317) / steps) * uMax;
    const b = ((i + 1.317) / steps) * uMax;
    if (f(a) * f(b) < 0) nodes.push((bisect(f, a, b) ** 2 * n) / (2 * Z));
  }
  return nodes;
}

// Polar angles of the ℓ − |m| nodal cones.
export function thetaNodes(l: number, m: number): number[] {
  const f = thetaFunction(l, m).value;
  const nodes: number[] = [];
  const steps = 720;
  for (let i = 0; i < steps; i++) {
    const a = ((i + 0.317) / steps) * Math.PI;
    const b = Math.min(((i + 1.317) / steps) * Math.PI, Math.PI - 1e-9);
    if (a < b && f(a) * f(b) < 0) nodes.push(bisect(f, a, b));
  }
  return nodes;
}

// Radius of the sphere holding probability P (cumulative ∫ r²R² dr).
export function radialQuantile(n: number, l: number, P: number, Z = 1): number {
  const R = radialFunction(n, l);
  const rMax = 4 * n * n + 20;
  const steps = 6000;
  const h = rMax / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const r = (i + 0.5) * h;
    const dP = (r * R.value(r)) ** 2 * h;
    if (sum + dP >= P) return ((i + (P - sum) / dP) * h) / Z;
    sum += dP;
  }
  return rMax / Z;
}

export type RadialMoments = { r: number; r2: number; inv: number; inv2: number; inv3: number | null };

// Closed forms (Bethe & Salpeter §3), in powers of a₀. ⟨1/r³⟩ diverges for ℓ = 0.
export function radialMoments(n: number, l: number, Z = 1): RadialMoments {
  const L = l * (l + 1);
  return {
    r: (3 * n * n - L) / (2 * Z),
    r2: (n * n * (5 * n * n + 1 - 3 * L)) / (2 * Z * Z),
    inv: Z / (n * n),
    inv2: (Z * Z) / (n ** 3 * (l + 0.5)),
    inv3: l === 0 ? null : Z ** 3 / (n ** 3 * l * (l + 0.5) * (l + 1)),
  };
}

// ── Orbital notation ─────────────────────────────────────────────────────────

// Cartesian names of the real combinations. Only m = 0 is shared with the complex basis;
// p_x, d_xy … are superpositions of ±m, not L_z eigenstates. Long polynomials are abbreviated
// the customary way (z² for 3z² − r², xz² for x(5z² − r²), …).
const REAL_NAMES: Record<number, Record<number, string>> = {
  1: { 0: 'z', 1: 'x', [-1]: 'y' },
  2: { 0: 'z^2', 1: 'xz', [-1]: 'yz', 2: 'x^2-y^2', [-2]: 'xy' },
  3: { 0: 'z^3', 1: 'xz^2', [-1]: 'yz^2', 2: 'z(x^2-y^2)', [-2]: 'xyz', 3: 'x(x^2-3y^2)', [-3]: 'y(3x^2-y^2)' },
  4: {
    0: 'z^4', 1: 'xz^3', [-1]: 'yz^3', 2: 'z^2(x^2-y^2)', [-2]: 'xyz^2',
    3: 'xz(x^2-3y^2)', [-3]: 'yz(3x^2-y^2)', 4: 'x^4-6x^2y^2+y^4', [-4]: 'xy(x^2-y^2)',
  },
};

const signed = (m: number) => (m > 0 ? `+${m}` : m < 0 ? `-${-m}` : '0');

// The subscript of a real orbital, or null for ℓ = 0 (no subscript).
export function realSubscript(l: number, m: number): string | null {
  if (l === 0) return null;
  const name = REAL_NAMES[l]?.[m];
  if (name) return name;
  if (m === 0) return `z^${l}`;
  // No customary Cartesian names from h upward.
  return `${m > 0 ? '\\cos' : '\\sin'} ${Math.abs(m) === 1 ? '' : Math.abs(m)}\\phi`;
}

// e.g. 3d_{+1} (complex) or 3d_{xz} (real); s orbitals carry no subscript.
export function orbitalLatex({ n, l, m }: QuantumState, basis: Basis): string {
  const base = `${n}\\mathrm{${orbitalLetter(l)}}`;
  return l === 0 ? base : `${base}_{${subscriptLatex(l, m, basis)}}`;
}

// What tells the orbitals of one subshell apart: +1 (complex) or xz (real).
export const subscriptLatex = (l: number, m: number, basis: Basis): string =>
  (basis === 'complex' ? signed(m) : realSubscript(l, m) ?? '');

const SUPERSCRIPTS: Record<string, string> = { '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

// Plain-text version for button labels and alt text.
export function orbitalText({ n, l, m }: QuantumState, basis: Basis): string {
  const base = `${n}${orbitalLetter(l)}`;
  if (l === 0) return base;
  if (basis === 'complex') return `${base} (m = ${signed(m).replace('-', '−')})`;
  return `${base} ${subscriptText(l, m)}`;
}

export const subscriptText = (l: number, m: number): string =>
  (realSubscript(l, m) ?? '')
    .replace(/\\cos ?/, 'cos ').replace(/\\sin ?/, 'sin ').replace(/\\phi/, 'φ')
    .replace(/\^(\d)/g, (_, d: string) => SUPERSCRIPTS[d]).replace(/-/g, '−');
