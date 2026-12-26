// CODATA 2022 recommended values, https://physics.nist.gov/cuu/Constants/
export const RYDBERG_INF_PER_M = 10973731.568157; // R_∞, m⁻¹ (infinite nuclear mass)
export const RYDBERG_EV = 13.60569312299;         // hc·R_∞, eV
export const BOHR_RADIUS_ANGSTROM = 0.529177210544;
export const ALPHA = 7.2973525643e-3;             // fine-structure constant
export const HC_EV_NM = 1239.841984;              // exact in the 2019 SI, truncated here
export const C_M_PER_S = 299792458;
const PROTON_ELECTRON_MASS_RATIO = 1836.152673426;
export const ATOMIC_TIME_S = 2.4188843265864e-17; // ħ/E_h

// The electron orbits the centre of mass, so hydrogen's own Rydberg constant and energies
// carry the reduced-mass factor μ/m_e = 0.999456 (Hα moves by 0.36 nm without it).
export const MU_OVER_ME = 1 / (1 + 1 / PROTON_ELECTRON_MASS_RATIO);
export const RYDBERG_H_PER_M = RYDBERG_INF_PER_M * MU_OVER_ME; // 1.0967758e7
export const RYDBERG_H_EV = RYDBERG_EV * MU_OVER_ME;           // 13.598287

export const PLANCK_EV_S = 4.135667696e-15;
