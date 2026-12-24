// utils/probabilityStyle.ts
type Rgb = [number, number, number];

const SAFE: Rgb = [52, 199, 89]; // green
const RISKY: Rgb = [255, 214, 10]; // yellow
const MINED: Rgb = [200, 24, 30]; // red

// Probability where the scale is fully yellow
const YELLOW_AT = 0.3;

const mix = (from: Rgb, to: Rgb, t: number): Rgb => [
  Math.round(from[0] + (to[0] - from[0]) * t),
  Math.round(from[1] + (to[1] - from[1]) * t),
  Math.round(from[2] + (to[2] - from[2]) * t),
];

// WCAG relative luminance
const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map(channel => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Tile colours for a mine probability: green → yellow at 30% → red, with black or
 * white text, whichever has more contrast (always at least 4.5:1).
 * Returns null when there is no probability to show: a wrong flag can leave the
 * nearby numbers with no possible solution, which the solver reports as NaN.
 */
export const getProbabilityStyle = (probability: number): { background: string; color: string } | null => {
  if (!Number.isFinite(probability)) return null;

  const p = Math.min(1, Math.max(0, probability));
  const rgb = p <= YELLOW_AT
    ? mix(SAFE, RISKY, p / YELLOW_AT)
    : mix(RISKY, MINED, (p - YELLOW_AT) / (1 - YELLOW_AT));

  const light = luminance(rgb);
  const contrastWithBlack = (light + 0.05) / 0.05;
  const contrastWithWhite = 1.05 / (light + 0.05);

  return {
    background: `rgb(${rgb.join(", ")})`,
    color: contrastWithBlack >= contrastWithWhite ? "#000000" : "#ffffff",
  };
};
