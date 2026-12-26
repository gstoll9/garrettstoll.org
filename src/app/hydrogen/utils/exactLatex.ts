// Closed-form wavefunctions as LaTeX, built from exact integer arithmetic so the page prints
// the same reduced forms a textbook does (R₂₀ = 1/(2√2) (Z/a₀)^{3/2} (2 − σ) e^{−σ/2}, …).
// tests/unit/hydrogen.test.ts evaluates these against the numerical wavefunctions.
import type { Basis, QuantumState } from './hydrogenic';

const B = (x: number) => BigInt(x);
const ZERO = B(0);
const ONE = B(1);

const abs = (a: bigint) => (a < ZERO ? -a : a);
function gcd(a: bigint, b: bigint): bigint {
  a = abs(a);
  b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
function fact(k: number): bigint {
  let out = ONE;
  for (let i = 2; i <= k; i++) out *= B(i);
  return out;
}
function pow(base: number, e: number): bigint {
  let out = ONE;
  for (let i = 0; i < e; i++) out *= B(base);
  return out;
}
const binom = (n: number, k: number) => fact(n) / (fact(k) * fact(n - k));

type Fraction = { num: bigint; den: bigint };
const frac = (num: bigint, den: bigint): Fraction => {
  const g = gcd(num, den);
  return { num: num / g, den: den / g };
};
const mul = (a: Fraction, b: Fraction) => frac(a.num * b.num, a.den * b.den);

// value = sign · √square · polynomial; `square` leaves out the factor 1/π of angular parts.
export type ExactFactor = {
  square: Fraction;
  sign: 1 | -1;
  poly: bigint[]; // coprime integer coefficients, lowest power first
};

function primitive(coefs: bigint[], den: bigint): { poly: bigint[]; content: Fraction } {
  const g = coefs.reduce((acc, c) => gcd(acc, c), ZERO);
  return { poly: coefs.map(c => c / g), content: frac(g, den) };
}

// Low shells are written in σ = Zr/a₀, as textbooks tabulate them. In σ the coefficients carry powers
// of n and reach 14 digits by n = 10, so from n = 5 up the variable is ρ = 2Zr/(na₀) instead.
export type RadialVariable = 'sigma' | 'rho';
export const radialVariable = (n: number): RadialVariable => (n <= 4 ? 'sigma' : 'rho');

// R_nℓ = (Z/a₀)^{3/2} · √square · x^ℓ · poly(x) · e^{−σ/n}, with x = σ or ρ and e^{−σ/n} = e^{−ρ/2}
export function exactRadial(n: number, l: number, variable = radialVariable(n)): ExactFactor {
  const p = n - l - 1;
  const q = 2 * l + 1;
  // ρ = scale·σ/divisor; L_p^q(ρ) over the common denominator p!·divisor^p
  const [scale, divisor] = variable === 'sigma' ? [2, n] : [1, 1];
  const coefs = Array.from({ length: p + 1 }, (_, k) =>
    (k % 2 ? -ONE : ONE) * binom(p + q, p - k) * pow(scale, k) * pow(divisor, p - k) * (fact(p) / fact(k)));
  const { poly, content } = primitive(coefs, fact(p) * pow(divisor, p));
  const norm = frac(B(4) * fact(p) * pow(scale, 2 * l), pow(n, 4) * pow(divisor, 2 * l) * fact(n + l));
  return { square: mul(norm, mul(content, content)), sign: 1, poly };
}

// Θ_ℓm = sign · √(square/π) · sin^{|m|}θ · poly(cos θ)
export function exactAngular(l: number, m: number, basis: Basis): ExactFactor {
  const am = Math.abs(m);
  const coefs: bigint[] = Array.from({ length: l - am + 1 }, () => ZERO);
  for (let j = 0; l - 2 * j >= am; j++) {
    const power = l - 2 * j;
    coefs[power - am] = (j % 2 ? -ONE : ONE) * binom(l, j) * binom(2 * l - 2 * j, l) * (fact(power) / fact(power - am));
  }
  const { poly, content } = primitive(coefs, pow(2, l));
  const realFactor = basis === 'real' && am > 0 ? 2 : 1;
  const norm = frac(B((2 * l + 1) * realFactor) * fact(l - am), B(4) * fact(l + am));
  return {
    square: mul(norm, mul(content, content)),
    sign: basis === 'complex' && m > 0 && m % 2 === 1 ? -1 : 1,
    poly,
  };
}

// n = outside² · inside, with inside squarefree. Every prime here comes from factorials ≤ 19!.
function squareParts(value: bigint): { outside: bigint; inside: bigint } {
  let outside = ONE;
  let inside = ONE;
  let rest = value;
  for (let p = 2; p < 200 && rest > ONE; p++) {
    const bp = B(p);
    let e = 0;
    while (rest % bp === ZERO) { rest /= bp; e++; }
    for (let i = 0; i < Math.floor(e / 2); i++) outside *= bp;
    if (e % 2) inside *= bp;
  }
  return { outside, inside: inside * rest };
}

// √(num/den), optionally over √π, in textbook form. Empty string for exactly 1.
function sqrtLatex({ num, den }: Fraction, overPi: boolean): string {
  const n = squareParts(num);
  const d = squareParts(den);
  const pi = overPi ? '\\pi' : '';
  const outer = n.outside === ONE && d.outside === ONE ? ''
    : d.outside === ONE ? `${n.outside}` : `\\frac{${n.outside}}{${d.outside}}`;
  if (n.inside === ONE && d.inside === ONE && !overPi) return outer;
  const radicandDen = `${d.inside === ONE ? '' : d.inside}${pi}`;
  if (n.inside === ONE) return `\\frac{${n.outside}}{${d.outside === ONE ? '' : d.outside}\\sqrt{${radicandDen}}}`;
  return radicandDen === '' ? `${outer}\\sqrt{${n.inside}}` : `${outer}\\sqrt{\\frac{${n.inside}}{${radicandDen}}}`;
}

// Polynomial as LaTeX terms, in ascending or descending powers of `x`.
function polyTerms(poly: bigint[], x: string, descending: boolean): string[] {
  const terms = poly.map((c, k) => ({ c, k })).filter(t => t.c !== ZERO);
  if (descending) terms.reverse();
  return terms.map(({ c, k }, i) => {
    const mag = abs(c);
    const sign = c < ZERO ? '-' : i === 0 ? '' : '+';
    const coef = mag === ONE && k > 0 ? '' : `${mag}`;
    return `${sign}${coef}${k === 0 ? '' : k === 1 ? x : `${x}^{${k}}`}`;
  });
}

const power = (x: string, k: number) => (k === 0 ? '' : k === 1 ? x : `${x}^{${k}}`);

// Rough width in em, only to decide where a formula has to break.
function emWidth(latex: string): number {
  const group = (from: number): [string, number] => {
    if (latex[from] !== '{') return [latex[from] ?? '', from + 1];
    let depth = 0;
    let end = from;
    do { depth += latex[end] === '{' ? 1 : latex[end] === '}' ? -1 : 0; end++; } while (depth > 0);
    return [latex.slice(from + 1, end - 1), end];
  };
  let width = 0;
  for (let i = 0; i < latex.length;) {
    const command = /^\\([a-zA-Z]+|.)/.exec(latex.slice(i));
    if (command) {
      i += command[0].length;
      if (command[1] === 'frac') {
        const [top, a] = group(i);
        const [bottom, b] = group(a);
        width += Math.max(emWidth(top), emWidth(bottom)) + 0.25;
        i = b;
      } else if (command[1] === 'sqrt') {
        const [inner, a] = group(i);
        width += emWidth(inner) + 0.9;
        i = a;
      } else width += { cos: 1.4, sin: 1.25, ',': 0.17, left: 0.3, right: 0.3, mathrm: 0 }[command[1]] ?? 0.55;
    } else if (latex[i] === '^' || latex[i] === '_') {
      const [inner, a] = group(i + 1);
      width += 0.7 * emWidth(inner);
      i = a;
    } else {
      width += '+-='.includes(latex[i]) ? 1.15 : '{} '.includes(latex[i]) ? 0 : 0.5;
      i++;
    }
  }
  return width;
}

// What fits the equations drawer on a phone, where it is narrowest.
const MAX_LINE_EM = 20;

type Factor = { head: string[]; terms: string[]; tail: string[] };

// `lhs = head (terms) tail …` on one line if it fits, otherwise broken between factors and between
// the terms of a polynomial.
function typeset(lhs: string, sign: 1 | -1, factors: Factor[]): string {
  const equals = `${lhs}${lhs && '='}${sign < 0 ? '-' : ''}`;
  const single = (terms: string[]) =>
    terms.length > 1 ? `\\left(${terms.join('')}\\right)` : terms[0] === '1' ? '' : terms[0] ?? '';
  const oneLine = equals + (factors.flatMap(f => [...f.head, single(f.terms), ...f.tail]).filter(Boolean).join('\\,') || '1');
  if (emWidth(oneLine) <= MAX_LINE_EM) return oneLine;

  // Each piece knows how it joins the one before it on the same line.
  const pieces: { text: string; glue: string }[] = [];
  for (const { head, terms, tail } of factors) {
    const short = terms.length <= 3;
    // The exponential goes ahead of a long polynomial, where it isn't lost behind the last line.
    const [before, after] = short ? [head, tail] : [[...head, ...tail], []];
    for (const text of before) pieces.push({ text, glue: '\\,' });
    if (short) pieces.push({ text: single(terms), glue: '\\,' });
    else terms.forEach((term, i) => pieces.push({
      text: `${i === 0 ? '\\bigl(' : '{}'}${term}${i === terms.length - 1 ? '\\bigr)' : ''}`, glue: i === 0 ? '\\,' : '',
    }));
    for (const text of after) pieces.push({ text, glue: '\\,' });
  }
  const lines = [equals];
  let room = MAX_LINE_EM - emWidth(equals);
  for (const { text, glue } of pieces.filter(p => p.text)) {
    const width = emWidth(text);
    if (width > room && lines[lines.length - 1] !== equals) {
      lines.push(text);
      room = MAX_LINE_EM - 1 - width;
    } else {
      lines[lines.length - 1] += (lines[lines.length - 1] === equals ? '' : glue) + text;
      room -= width + 0.17;
    }
  }
  return `\\begin{aligned}&${lines.join('\\\\&\\quad ')}\\end{aligned}`;
}

export const radialPrefactor = (zSymbol: string | null): string =>
  zSymbol ? `\\left(\\frac{${zSymbol}}{a_0}\\right)^{3/2}` : 'a_0^{-3/2}';

function radialFactor(n: number, l: number, poly: bigint[]): Factor {
  const x = `\\${radialVariable(n)}`;
  const divisor = radialVariable(n) === 'rho' ? 2 : n;
  return {
    head: [power(x, l)],
    terms: polyTerms(poly, x, false),
    tail: [`e^{-${x}${divisor === 1 ? '' : `/${divisor}`}}`],
  };
}

// sin^{|m|}θ·cos^kθ… with a lone power of cosθ kept outside brackets
function angularFactor(l: number, m: number, basis: Basis, poly: bigint[]): Factor {
  // P_ℓ^m has definite parity, so an odd polynomial always has a factor cosθ to take out.
  const odd = poly.length > 1 && poly[0] === ZERO;
  const am = Math.abs(m);
  const mPhi = `${am === 1 ? '' : am}`;
  return {
    head: [am ? `${power('\\sin', am)}\\theta` : '', odd ? '\\cos\\theta' : ''],
    terms: polyTerms(odd ? poly.slice(1) : poly, '\\cos', true)
      .map(t => t.replace(/\\cos(\^\{\d+\})?/, c => `${c}\\theta`)),
    tail: [m === 0 ? '' : basis === 'complex' ? `e^{${m < 0 ? '-' : ''}${mPhi}i\\phi}` : `${m > 0 ? '\\cos' : '\\sin'} ${mPhi}\\phi`],
  };
}

const constant = (...head: string[]): Factor => ({ head, terms: [], tail: [] });

// Each takes an optional left-hand side, so that the line breaks can account for it.
export function radialLatex(n: number, l: number, zSymbol: string | null, lhs = ''): string {
  const f = exactRadial(n, l);
  return typeset(lhs, 1, [constant(sqrtLatex(f.square, false), radialPrefactor(zSymbol)), radialFactor(n, l, f.poly)]);
}

export function angularLatex(l: number, m: number, basis: Basis, lhs = ''): string {
  const f = exactAngular(l, m, basis);
  return typeset(lhs, f.sign, [constant(sqrtLatex(f.square, true)), angularFactor(l, m, basis, f.poly)]);
}

export function wavefunctionLatex({ n, l, m }: QuantumState, basis: Basis, zSymbol: string | null, lhs = ''): string {
  const r = exactRadial(n, l);
  const a = exactAngular(l, m, basis);
  return typeset(lhs, a.sign, [
    constant(sqrtLatex(mul(r.square, a.square), true), radialPrefactor(zSymbol)),
    radialFactor(n, l, r.poly), angularFactor(l, m, basis, a.poly),
  ]);
}
