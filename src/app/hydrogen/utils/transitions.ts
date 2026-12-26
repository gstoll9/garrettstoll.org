// Hydrogen energies, wavelengths and electric-dipole (E1) transition rates.
import {
  ALPHA, ATOMIC_TIME_S, HC_EV_NM, MU_OVER_ME, RYDBERG_H_EV, RYDBERG_H_PER_M,
} from './constants';
import { radialFunction } from './hydrogenic';

// E_n = −hcR_H/n², eV (nonrelativistic, with the reduced mass).
export const energyEV = (n: number): number => -RYDBERG_H_EV / (n * n);

// Vacuum wavelength (nm) of n₂ → n₁. Leave n₂ out for the series limit.
export const rydbergWavelengthNm = (n1: number, n2 = Infinity): number =>
  1e9 / (RYDBERG_H_PER_M * (1 / (n1 * n1) - 1 / (n2 * n2)));

// Refractive index of standard air (Ciddor 1996), valid 230–1690 nm: textbook values such as
// Hα = 656.28 nm are air wavelengths.
export function vacuumToAirNm(vacNm: number): number {
  const s2 = (1e3 / vacNm) ** 2;
  return vacNm / (1 + 0.05792105 / (238.0185 - s2) + 0.00167917 / (57.362 - s2));
}

// ∫ R_{n'ℓ'} R_{nℓ} r³ dr in a₀ (Simpson's rule; the lower state cuts the integrand off).
export function dipoleRadialIntegral(nUp: number, lUp: number, nLow: number, lLow: number): number {
  const a = radialFunction(nUp, lUp);
  const b = radialFunction(nLow, lLow);
  const steps = 3000;
  const h = (45 * nLow) / steps;
  let sum = 0;
  for (let i = 1; i < steps; i++) {
    const r = i * h;
    sum += (i % 2 ? 4 : 2) * a.value(r) * b.value(r) * r ** 3;
  }
  return (sum * h) / 3;
}

// Einstein A (s⁻¹) for nℓ → n'ℓ', averaged over initial m and summed over final m:
// A = (4/3) α³ ω³ · max(ℓ,ℓ')/(2ℓ+1) · |⟨r⟩|² in atomic units. ω ∝ μ and r ∝ 1/μ, so A ∝ μ.
export function einsteinA(nUp: number, lUp: number, nLow: number, lLow: number): number {
  if (Math.abs(lUp - lLow) !== 1) return 0;
  const omega = 0.5 * (1 / (nLow * nLow) - 1 / (nUp * nUp));
  const radial = dipoleRadialIntegral(nUp, lUp, nLow, lLow);
  return (4 / 3) * ALPHA ** 3 * omega ** 3 * (Math.max(lUp, lLow) / (2 * lUp + 1)) * radial ** 2
    * (MU_OVER_ME / ATOMIC_TIME_S);
}

export type Channel = { lUp: number; lLow: number; radial: number; A: number };

// Every Δℓ = ±1 channel of the line n₂ → n₁.
export function dipoleChannels(nUp: number, nLow: number): Channel[] {
  const out: Channel[] = [];
  for (let lLow = 0; lLow < nLow; lLow++) {
    for (const lUp of [lLow - 1, lLow + 1]) {
      if (lUp < 0 || lUp >= nUp) continue;
      out.push({ lUp, lLow, radial: dipoleRadialIntegral(nUp, lUp, nLow, lLow), A: einsteinA(nUp, lUp, nLow, lLow) });
    }
  }
  return out.sort((x, y) => x.lUp - y.lUp || x.lLow - y.lLow);
}

// Rate of the whole line for a statistically populated upper level (n² degenerate states).
export const averageA = (nUp: number, channels: Channel[]): number =>
  channels.reduce((sum, c) => sum + (2 * c.lUp + 1) * c.A, 0) / (nUp * nUp);

// E1 radiative lifetime in seconds; null when no E1 decay exists (1s stable, 2s metastable).
export function radiativeLifetime(n: number, l: number): number | null {
  let rate = 0;
  for (let nLow = 1; nLow < n; nLow++) {
    for (const lLow of [l - 1, l + 1]) if (lLow >= 0 && lLow < nLow) rate += einsteinA(n, l, nLow, lLow);
  }
  return rate > 0 ? 1 / rate : null;
}

// Fine-structure shift of level (n, j) from E_n to order α², in eV:
// ΔE = −|E_n| (α²/n²) [n/(j+½) − ¾]. It depends on j alone, so 2s₁/₂ and 2p₁/₂ stay degenerate.
export const fineStructureShiftEV = (n: number, j: number): number =>
  energyEV(n) * (ALPHA * ALPHA / (n * n)) * (n / (j + 0.5) - 0.75);

export const photonEnergyEV = (nm: number): number => HC_EV_NM / nm;
