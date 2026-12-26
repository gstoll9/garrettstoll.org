// Cyclic phase palette (blue ↔ orange, distinguishable with any common colour-vision
// deficiency), shared by the 3D surface, the cross-sections and the legend.
type Rgb = [number, number, number];

// sRGB stops at arg ψ = −π, −π/2, 0, +π/2, +π. Real wavefunctions only use 0 (positive) and
// π (negative).
const STOPS: Rgb[] = [
  [74, 120, 255],
  [155, 228, 255],
  [255, 138, 36],
  [255, 220, 176],
  [74, 120, 255],
];

export const PHASE_GRADIENT = `linear-gradient(to right, ${STOPS.map(c => `rgb(${c.join(',')})`).join(', ')})`;
export const POSITIVE_COLOR = `rgb(${STOPS[2].join(',')})`;
export const NEGATIVE_COLOR = `rgb(${STOPS[0].join(',')})`;

// sRGB components in 0–1.
export function phaseToRgb(phase: number): Rgb {
  const t = Math.max(0, Math.min(1, phase / (2 * Math.PI) + 0.5)) * (STOPS.length - 1);
  const lo = Math.min(STOPS.length - 2, Math.floor(t));
  const f = t - lo;
  return [0, 1, 2].map(i => (STOPS[lo][i] + (STOPS[lo + 1][i] - STOPS[lo][i]) * f) / 255) as Rgb;
}

// One color per orbital, for telling several m values apart when the phase isn't shown. Steps of the
// golden angle keep neighbours distinct for all 19 of n = 10, ℓ = 9, and an orbital keeps its color
// as others come and go. ±m share a surface in the complex basis, so they share a color too.
export function orbitalColor(m: number, basis: 'complex' | 'real'): string {
  const index = basis === 'complex' ? Math.abs(m) : m > 0 ? 2 * m - 1 : -2 * m;
  return `hsl(${((214 + 137.508 * index) % 360).toFixed(1)}, 85%, 72%)`;
}
