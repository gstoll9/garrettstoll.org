// Slater's rules: an approximate effective-nuclear-charge model for multi-electron atoms.
// This is what bridges the exact one-electron hydrogenic wavefunction math (in
// hydrogenic.ts, Z-parameterized) to real multi-electron atoms — there's no
// closed-form exact solution once electron-electron repulsion enters, so each orbital is
// instead modeled as *a hydrogenic orbital with an effective charge Z_eff = Z − σ* felt by
// that electron, where σ (the "screening constant") comes from Slater's empirical rules.
//
// Reference: J. C. Slater (1930), "Atomic Shielding Constants", Phys. Rev. 36, 57.

import type { Subshell } from '../data/elements';
import { RYDBERG_EV } from './constants';

// Slater's rules group orbitals as: (1s)(2s,2p)(3s,3p)(3d)(4s,4p)(4d)(4f)(5s,5p)(5d)(5f)(5g)...
// Note this is NOT simply ordered by n — e.g. (3d) is its own group, separate from and
// "more inner" than (4s,4p), which matters for which electrons screen which.
const slaterGroupIndex = (n: number, l: number): number => n * 100 + Math.max(0, l - 1);

// Screening constant (σ) felt by one electron in subshell (targetN, targetL), given the
// full ground-state configuration it belongs to.
export function slaterScreeningConstant(configuration: Subshell[], targetN: number, targetL: number): number {
  const targetGroup = slaterGroupIndex(targetN, targetL);
  const targetIsSOrP = targetL === 0 || targetL === 1;

  let sigma = 0;
  for (const sub of configuration) {
    const isSameSubshell = sub.n === targetN && sub.l === targetL;
    const contributingElectrons = isSameSubshell ? sub.electrons - 1 : sub.electrons;
    if (contributingElectrons <= 0) continue;

    const group = slaterGroupIndex(sub.n, sub.l);
    if (group === targetGroup) {
      sigma += contributingElectrons * (targetN === 1 ? 0.30 : 0.35);
    } else if (group < targetGroup) {
      if (targetIsSOrP) {
        if (sub.n === targetN - 1) {
          sigma += contributingElectrons * 0.85;
        } else if (sub.n <= targetN - 2) {
          sigma += contributingElectrons * 1.00;
        }
      } else {
        // d/f electrons: every electron in a more-inner group screens fully, regardless
        // of shell number (this is why 4s doesn't screen 3d at all: 4s's group index is
        // higher, i.e. written to the right of 3d, even though n=4 > n=3).
        sigma += contributingElectrons * 1.00;
      }
    }
    // group > targetGroup: outer electrons don't screen inner ones — contributes 0.
  }
  return sigma;
}

export const isOccupied = (configuration: Subshell[], n: number, l: number): boolean =>
  configuration.some(sub => sub.n === n && sub.l === l && sub.electrons > 0);

// The configuration left after taking one electron out of a subshell.
function removeElectron(configuration: Subshell[], from: Subshell): Subshell[] {
  return configuration
    .map(sub => (sub === from ? { ...sub, electrons: sub.electrons - 1 } : sub))
    .filter(sub => sub.electrons > 0);
}

// Effective nuclear charge felt by an electron in subshell (targetN, targetL).
//
// For a subshell that is empty in the ground state, the electron has to come from somewhere:
// the outermost electron is promoted into it, and only the Z − 1 others screen it. (Screening
// it with all Z would leave Z_eff ≈ 0 for He 4f, instead of the 1 that a distant electron sees
// outside a singly charged ion.) For hydrogen that leaves nothing to screen: Z_eff = Z exactly.
export function effectiveNuclearCharge(Z: number, configuration: Subshell[], targetN: number, targetL: number): number {
  const config = isOccupied(configuration, targetN, targetL)
    ? configuration
    : [...removeElectron(configuration, outermostSubshell(configuration)), { n: targetN, l: targetL, electrons: 1 }];
  return Z - slaterScreeningConstant(config, targetN, targetL);
}

// Slater's effective quantum number n*, which replaces n in his energy formula from n = 4 up.
const EFFECTIVE_N = [0, 1, 2, 3, 3.7, 4.0, 4.2];

// Approximate orbital energy (eV, negative): −13.6 eV · (Z_eff/n*)². The n* values were fitted to
// ground-state atoms; an electron excited into an empty subshell is close to hydrogenic, so
// plain n is used there.
export function approximateOrbitalEnergyEV(Z: number, configuration: Subshell[], targetN: number, targetL: number): number {
  const nStar = isOccupied(configuration, targetN, targetL) ? EFFECTIVE_N[targetN] ?? targetN : targetN;
  return -RYDBERG_EV * (effectiveNuclearCharge(Z, configuration, targetN, targetL) / nStar) ** 2;
}

// Slater's estimate of the total electronic energy: the sum over all electrons.
const totalEnergyEV = (Z: number, configuration: Subshell[]): number =>
  configuration.reduce((sum, sub) => sum + sub.electrons * approximateOrbitalEnergyEV(Z, configuration, sub.n, sub.l), 0);

// First ionization energy, E(ion) − E(atom). It is not just minus the outer orbital's energy:
// the electrons left behind are screened less and relax (He: 24.2 eV this way, 39.3 eV without).
export function slaterIonizationEnergyEV(Z: number, configuration: Subshell[]): number {
  const ion = removeElectron(configuration, outermostSubshell(configuration));
  return totalEnergyEV(Z, ion) - totalEnergyEV(Z, configuration);
}

// The outermost (highest n, then highest l) occupied subshell — a reasonable proxy for
// "the valence electron" whose binding energy approximates the first ionization energy.
export function outermostSubshell(configuration: Subshell[]): Subshell {
  return configuration.reduce((outer, sub) => {
    if (sub.n > outer.n) return sub;
    if (sub.n === outer.n && sub.l > outer.l) return sub;
    return outer;
  }, configuration[0]);
}
