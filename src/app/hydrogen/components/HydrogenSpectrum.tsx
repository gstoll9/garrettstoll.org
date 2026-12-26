"use client"
import { useEffect, useRef, useState, useMemo, useCallback, Fragment } from 'react';
import { C_M_PER_S } from '../utils/constants';
import { photonEnergyEV, rydbergWavelengthNm, vacuumToAirNm } from '../utils/transitions';
import { nistLines, type IonStage, type NistTerm } from '../data/nistSpectralLines';
import { getElement } from '../data/elements';
import TransitionPanel from './TransitionPanel';

// Highest upper level drawn for hydrogen's series.
const N2_MAX = 15;
const EV_PER_CM1 = photonEnergyEV(1e7);

// Boundaries as in ISO 20473 for the infrared.
function emRegion(nm: number): string {
  if (nm < 380)   return 'Ultraviolet';
  if (nm <= 750)  return 'Visible';
  if (nm <= 3000) return 'Near infrared';
  return 'Mid infrared';
}

function wavelengthToHex(wavelength: number): string {
  let r = 0, g = 0, b = 0;
  if (wavelength >= 380 && wavelength < 440) {
    r = -(wavelength - 440) / (440 - 380); g = 0; b = 1;
  } else if (wavelength >= 440 && wavelength < 490) {
    r = 0; g = (wavelength - 440) / (490 - 440); b = 1;
  } else if (wavelength >= 490 && wavelength < 510) {
    r = 0; g = 1; b = -(wavelength - 510) / (510 - 490);
  } else if (wavelength >= 510 && wavelength < 580) {
    r = (wavelength - 510) / (580 - 510); g = 1; b = 0;
  } else if (wavelength >= 580 && wavelength < 645) {
    r = 1; g = -(wavelength - 645) / (645 - 580); b = 0;
  } else if (wavelength >= 645 && wavelength <= 780) {
    r = 1; g = 0; b = 0;
  }
  
  let factor = 1.0;
  if (wavelength >= 380 && wavelength < 420) {
    factor = 0.3 + 0.7 * (wavelength - 380) / (420 - 380);
  } else if (wavelength >= 701 && wavelength <= 780) {
    factor = 0.3 + 0.7 * (780 - wavelength) / (780 - 700);
  }

  const toHex = (c: number) => {
    // using a standard gamma correction of 0.8
    const val = c === 0 ? 0 : Math.max(0, Math.min(255, Math.round(Math.pow(c * factor, 0.8) * 255)));
    return val.toString(16).padStart(2, '0').toUpperCase();
  };
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// ── Hydrogen series ────────────────────────────────────────────────────────────
const SERIES_DEFS = [
  { n1: 1, name: 'Lyman',     labelColor: '#CC88FF' },
  { n1: 2, name: 'Balmer',    labelColor: '#66AAFF' },
  { n1: 3, name: 'Paschen',   labelColor: '#44DDAA' },
  { n1: 4, name: 'Brackett',  labelColor: '#E8C84A' },
  { n1: 5, name: 'Pfund',     labelColor: '#FF4D9E' },
  { n1: 6, name: 'Humphreys', labelColor: '#FF6040' },
];

interface SpectralLine {
  n1?: number; n2?: number;                 // hydrogen (Rydberg) mode only
  transition?: {                            // real-element (NIST) mode only
    lower: NistTerm; upper: NistTerm; ref: string; intensity: number | null;
  };
  series: string;
  wavelength: number;  // nm
  frequency: number;   // Hz
  energy: number;      // eV
  emRegion: string;
  labelColor: string;
}

// Vacuum wavelengths from the Rydberg formula with hydrogen's reduced mass.
function buildLines(): SpectralLine[] {
  return SERIES_DEFS.flatMap(s =>
    Array.from({ length: N2_MAX - s.n1 }, (_, i) => {
      const n2 = s.n1 + 1 + i;
      const wl = rydbergWavelengthNm(s.n1, n2);
      return {
        n1: s.n1, n2,
        series: s.name,
        wavelength: wl,
        frequency: (C_M_PER_S * 1e9) / wl,
        energy: photonEnergyEV(wl),
        emRegion: emRegion(wl),
        labelColor: s.labelColor,
      };
    })
  );
}

// ── Real (NIST) lines for non-hydrogen elements ─────────────────────────────────
// The Rydberg formula above only describes a one-electron system;
// every other element here uses real measured lines instead (see data/nistSpectralLines.ts
// for the full sourcing note). Grouped/colored by ionization stage (I = neutral, II = singly
// ionized) rather than by hydrogen's named series, since that's the real physically
// meaningful grouping for these lines.
const STAGE_COLORS: Record<IonStage, string> = {
  I:  '#5EC8F2',
  II: '#F2A65E',
};

function buildRealLines(Z: number): SpectralLine[] {
  const symbol = getElement(Z)?.symbol ?? '?';
  const stages = nistLines[Z];
  if (!stages) return [];

  return (Object.keys(stages) as IonStage[]).flatMap(stage => {
    const rows = stages[stage];
    if (!rows) return [];
    return rows.map(row => {
      // The listed wavelength is measured in air above 200 nm, so the photon's energy and
      // frequency come from the level difference instead.
      const cm1 = row.upper.energyCm1 - row.lower.energyCm1;
      return {
        series: `${symbol} ${stage}`,
        wavelength: row.wavelengthNm,
        frequency: C_M_PER_S * 100 * cm1,
        energy: EV_PER_CM1 * cm1,
        emRegion: emRegion(row.wavelengthNm),
        labelColor: STAGE_COLORS[stage],
        transition: { lower: row.lower, upper: row.upper, ref: row.ref, intensity: row.intensity },
      };
    });
  });
}

// ── Canvas layout ───────────────────────────────────────────────────────────────
const CW        = 1000;
const CH        = 210;
const MARGIN_L  = 8;
const MARGIN_R  = 8;
const PLOT_W    = CW - MARGIN_L - MARGIN_R;
const STRIP_TOP = 28;
const STRIP_H   = 120;

// The canvas is drawn in fixed 1000-unit logical coordinates and scaled to fit, so on a
// narrow screen everything shrinks with it. `k` (logical units per CSS px, ≥ 1) scales
// text, strokes, label spacing and hit tolerance back up to their desktop on-screen size,
// and the canvas grows taller below the strip to fit the larger labels.
const labelScale = (cssWidth: number) => Math.min(3, Math.max(1, CW / Math.max(1, cssWidth)));
const canvasHeight = (k: number) => Math.round(STRIP_TOP + STRIP_H + (CH - STRIP_TOP - STRIP_H) * k);

// Hydrogen's own lines (Lyman..Humphreys) all fall within 80-20000nm, the plot's original
// range. Real NIST lines run wider on the short end (Li II's 1s²→1s3p line sits at 17.8nm,
// He I's resonance lines around 52-58nm) -- widening NM_MIN only for real-element mode keeps
// hydrogen's plot pixel-identical to before while not clipping real short-wavelength lines.
const NM_MIN_HYDROGEN = 80;
const NM_MIN_REAL     = 15;
const NM_MAX = 20000;

function nmToX(nm: number, nmMin: number): number {
  const t = (Math.log(nm) - Math.log(nmMin)) / (Math.log(NM_MAX) - Math.log(nmMin));
  return MARGIN_L + t * PLOT_W;
}

const GREEK = 'αβγδεζηθικλμνξο';
const lineName = (line: SpectralLine) => `${line.series} ${GREEK[line.n2! - line.n1! - 1] ?? ''}`.trim();

const formatNm = (nm: number) => (nm < 1000 ? `${nm.toFixed(2)} nm` : `${(nm / 1000).toFixed(4)} μm`);

// ── Canvas drawing (pure function, no hooks) ────────────────────────────────────
function drawCanvas(
  canvas: HTMLCanvasElement,
  visible: SpectralLine[],
  hov: SpectralLine | null,
  limits: { nm: number; color: string }[],
  nmMin: number,
  k: number
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const toX = (nm: number) => nmToX(nm, nmMin);
  const H = canvas.height;

  ctx.clearRect(0, 0, CW, H);
  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, CW, H);

  // ── EM gradient strip ─────────────────────────────────────────────────────
  const grad = ctx.createLinearGradient(MARGIN_L, 0, MARGIN_L + PLOT_W, 0);
  const gradStops: [number, string][] = [
    [80,    '#110022'], [200,   '#440088'], [350,  '#7700CC'],
    [380,   '#8800FF'], [440,   '#0000FF'], [490,  '#0088FF'],
    [520,   '#00EE44'], [575,   '#FFFF00'], [620,  '#FF4400'],
    [750,   '#AA0000'], [1200,  '#550000'], [5000, '#220000'],
    [20000, '#0D0000'],
  ];
  gradStops.forEach(([nm, color]) => {
    const t = (Math.log(nm) - Math.log(nmMin)) / (Math.log(NM_MAX) - Math.log(nmMin));
    grad.addColorStop(Math.max(0, Math.min(1, t)), color);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(MARGIN_L, STRIP_TOP, PLOT_W, STRIP_H);

  // ── Region boundary lines ─────────────────────────────────────────────────
  [380, 750, 3000].forEach(nm => {
    const x = toX(nm);
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 0.7 * k;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x, STRIP_TOP);
    ctx.lineTo(x, STRIP_TOP + STRIP_H + 32 * k);
    ctx.stroke();
  });

  // ── EM region labels ──────────────────────────────────────────────────────
  const regionRanges: [number, number, string][] = [
    [nmMin, 380,   'UV'],
    [380,  750,   'Visible'],
    [750,  3000,  'Near-IR'],
    [3000, 20000, 'Mid-IR'],
  ];
  ctx.font = `${11 * k}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  let lastRegionRight = -Infinity;
  regionRanges.forEach(([nm0, nm1, label]) => {
    // Skip a label that would collide with its neighbour (narrow regions on small screens).
    const cx = (toX(nm0) + toX(nm1)) / 2;
    const w = ctx.measureText(label).width;
    if (cx - w / 2 < lastRegionRight + 6 * k) return;
    lastRegionRight = cx + w / 2;
    ctx.fillText(label, cx, STRIP_TOP + STRIP_H + 40 * k);
  });

  // ── Series endpoint wavelength labels (collision-aware 2-row) ─────────────
  const seriesGroups = new Map<string, SpectralLine[]>();
  visible.forEach(l => {
    if (!seriesGroups.has(l.series)) seriesGroups.set(l.series, []);
    seriesGroups.get(l.series)!.push(l);
  });
  const endpointLabels: { x: number; label: string; color: string }[] = [];
  seriesGroups.forEach(lines => {
    const sorted = [...lines].sort((a, b) => a.wavelength - b.wavelength);
    const endpoints = sorted.length === 1 ? [sorted[0]] : [sorted[0], sorted[sorted.length - 1]];
    endpoints.forEach(line => {
      endpointLabels.push({
        x: toX(line.wavelength),
        label: line.wavelength < 1000
          ? `${line.wavelength.toFixed(0)}nm`
          : `${(line.wavelength / 1000).toFixed(2)}µm`,
        color: line.labelColor,
      });
    });
  });
  endpointLabels.sort((a, b) => a.x - b.x);
  const tickY = STRIP_TOP + STRIP_H;
  const labelY = tickY + 14 * k;
  const MIN_GAP = 30 * k;
  let lastLabelRight = -Infinity;
  endpointLabels.forEach(({ x, label, color }, i) => {
    const hasCloseLeft  = i > 0 && x - endpointLabels[i - 1].x < MIN_GAP;
    const hasCloseRight = i < endpointLabels.length - 1 && endpointLabels[i + 1].x - x < MIN_GAP;
    const align: CanvasTextAlign = hasCloseRight ? 'right' : hasCloseLeft ? 'left' : 'center';
    ctx.strokeStyle = color + '88';
    ctx.lineWidth = 0.8 * k;
    ctx.beginPath();
    ctx.moveTo(x, tickY);
    ctx.lineTo(x, tickY + 5 * k);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = `${10 * k}px system-ui, sans-serif`;
    // Keep the label inside the canvas, and skip it (tick only) if it would overlap
    // the previous one -- common on narrow screens with every series shown.
    const w = ctx.measureText(label).width;
    let left = align === 'right' ? x - w : align === 'left' ? x : x - w / 2;
    left = Math.max(MARGIN_L, Math.min(CW - MARGIN_R - w, left));
    if (left < lastLabelRight + 4 * k) return;
    lastLabelRight = left + w;
    ctx.textAlign = 'left';
    ctx.fillText(label, left, labelY);
  });

  // ── Series limits (n₂ → ∞), where the lines pile up ───────────────────────
  limits.forEach(({ nm, color }) => {
    const x = toX(nm);
    ctx.strokeStyle = color;
    ctx.lineWidth = k;
    ctx.setLineDash([4 * k, 3 * k]);
    ctx.beginPath();
    ctx.moveTo(x, STRIP_TOP - 12);
    ctx.lineTo(x, STRIP_TOP + STRIP_H);
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // ── Spectral emission lines ───────────────────────────────────────────────
  visible.forEach(line => {
    const x    = toX(line.wavelength);
    const yTop = STRIP_TOP;
    const yBot = STRIP_TOP + STRIP_H;
    const isHov = hov === line;

    ctx.shadowColor = isHov ? '#ffffff' : line.labelColor;
    ctx.shadowBlur  = (isHov ? 14 : 7) * k;
    ctx.strokeStyle = isHov ? 'rgba(255,255,255,0.95)' : line.labelColor + 'DD';
    ctx.lineWidth   = (isHov ? 3 : 2) * Math.sqrt(k);
    ctx.beginPath();
    ctx.moveTo(x, yBot);
    ctx.lineTo(x, yTop);
    ctx.stroke();
    ctx.shadowBlur = 0;
  });

  
}

// ── Component ─────────────────────────────────────────────────────────────────
interface HydrogenSpectrumProps {
  Z?: number;
}

export default function HydrogenSpectrum({ Z = 1 }: HydrogenSpectrumProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [k, setK] = useState(1);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(([entry]) => setK(labelScale(entry.contentRect.width)));
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);
  const isHydrogen = Z === 1;
  const nmMin = isHydrogen ? NM_MIN_HYDROGEN : NM_MIN_REAL;

  const allLines = useMemo(() => isHydrogen ? buildLines() : buildRealLines(Z), [Z, isHydrogen]);

  // Series buttons (hydrogen) / ionization-stage buttons (real elements) -- same
  // {name, labelColor} shape either way, so the filter UI and activeSeries logic below
  // don't need to know which mode they're in.
  const filterDefs = useMemo(() => {
    if (isHydrogen) return SERIES_DEFS.map(s => ({ name: s.name, labelColor: s.labelColor }));
    const symbol = getElement(Z)?.symbol ?? '?';
    const stages = nistLines[Z] ?? {};
    return (Object.keys(stages) as IonStage[]).map(stage => ({
      name: `${symbol} ${stage}`, labelColor: STAGE_COLORS[stage],
    }));
  }, [Z, isHydrogen]);

  const [activeSeries, setActiveSeries] = useState<Set<string>>(
    () => new Set(filterDefs.map(f => f.name))
  );
  const [n2Min, setN2Min] = useState(2);
  const [n2Max, setN2Max] = useState(N2_MAX);
  const [hovered, setHovered] = useState<SpectralLine | null>(null);
  const [selectedLine, setSelectedLine] = useState<SpectralLine | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  // Reset the stage/series filter whenever the element (and so filterDefs) changes --
  // otherwise switching from e.g. Iron to Sodium leaves "Fe I"/"Fe II" selected, which
  // don't match any of Sodium's lines.
  useEffect(() => {
    setActiveSeries(new Set(filterDefs.map(f => f.name)));
  }, [filterDefs]);

  const visibleLines = useMemo(
    () => allLines.filter(l =>
      activeSeries.has(l.series) && (!isHydrogen || (l.n2! >= n2Min && l.n2! <= n2Max))
    ),
    [allLines, activeSeries, n2Min, n2Max, isHydrogen]
  );

  const limits = useMemo(
    () => (isHydrogen ? SERIES_DEFS.filter(s => activeSeries.has(s.name))
      .map(s => ({ nm: rydbergWavelengthNm(s.n1), color: s.labelColor })) : []),
    [isHydrogen, activeSeries]
  );

  useEffect(() => {
    if (canvasRef.current) drawCanvas(canvasRef.current, visibleLines, hovered ?? selectedLine, limits, nmMin, k);
  }, [visibleLines, hovered, selectedLine, limits, nmMin, k]);

  useEffect(() => {
    if (!visibleLines.length) {
      setSelectedLine(null);
      return;
    }
    if (!selectedLine || !visibleLines.includes(selectedLine)) {
      // Hα is the line everyone knows; otherwise the first one shown.
      setSelectedLine(visibleLines.find(l => l.n1 === 2 && l.n2 === 3) ?? visibleLines[0]);
    }
  }, [visibleLines, selectedLine]);

  const getClosestLine = useCallback((logicalX: number): SpectralLine | null => {
    let closest: SpectralLine | null = null;
    let minDist = 10 * k;
    visibleLines.forEach(line => {
      const dist = Math.abs(nmToX(line.wavelength, nmMin) - logicalX);
      if (dist < minDist) {
        minDist = dist;
        closest = line;
      }
    });
    return closest;
  }, [visibleLines, nmMin, k]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const logicalX = (e.clientX - rect.left) * (CW / rect.width);

    const closest = getClosestLine(logicalX);

    setHovered(closest);
    setTooltipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  }, [getClosestLine]);

  const handleOverlayClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const logicalX = (e.clientX - rect.left) * (CW / rect.width);
    const closest = getClosestLine(logicalX);
    if (closest) setSelectedLine(closest);
  }, [getClosestLine]);

  const toggleSeries = (name: string) => {
    setActiveSeries(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  };

  return (
    <div style={{ width: '100%', background: '#080808', borderRadius: '8px', padding: '12px 12px 8px' }}>

      {/* ── Controls ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px', alignItems: 'center' }}>
        <span style={{ fontSize: '12px', color: '#a9b8d3', marginRight: '2px' }}>
          {isHydrogen ? 'Series:' : 'Stage:'}
        </span>
        {filterDefs.map(s => (
          <button
            key={s.name}
            onClick={() => toggleSeries(s.name)}
            aria-pressed={activeSeries.has(s.name)}
            style={{
              padding: '4px 11px',
              fontSize: '12px',
              border: `1px solid ${activeSeries.has(s.name) ? s.labelColor : '#46536b'}`,
              borderRadius: '4px',
              background: activeSeries.has(s.name) ? `${s.labelColor}20` : 'transparent',
              color: activeSeries.has(s.name) ? s.labelColor : '#8794ad',
              cursor: 'pointer',
              transition: 'all 0.12s',
            }}
          >
            {s.name}
          </button>
        ))}

        {isHydrogen && (
          <div style={{ marginLeft: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '12px', color: '#a9b8d3' }}>Upper level n₂:</span>
            <span style={{ fontSize: '12px', color: '#dce7ff', minWidth: '14px', textAlign: 'right' }}>{n2Min}</span>
            <input
              type="range" min={2} max={N2_MAX} value={n2Min} aria-label="Lowest upper level"
              onChange={e => setN2Min(Math.min(parseInt(e.target.value), n2Max))}
              style={{ width: '80px', accentColor: '#91b6ff' }}
            />
            <span style={{ fontSize: '12px', color: '#a9b8d3' }}>to</span>
            <input
              type="range" min={2} max={N2_MAX} value={n2Max} aria-label="Highest upper level"
              onChange={e => setN2Max(Math.max(parseInt(e.target.value), n2Min))}
              style={{ width: '80px', accentColor: '#91b6ff' }}
            />
            <span style={{ fontSize: '12px', color: '#dce7ff', minWidth: '14px' }}>{n2Max}</span>
          </div>
        )}
      </div>

      <p className="controlNote" style={{ margin: '0 0 10px' }}>
        {isHydrogen
          ? 'Vacuum wavelengths from the Rydberg formula. Dashed lines are the series limits, n₂ → ∞. Click a line to see its transition.'
          : <>Measured emission lines: the persistent lines of {getElement(Z)?.symbol} I and II in NIST&rsquo;s Handbook of Basic
            Atomic Spectroscopic Data. Wavelengths are in vacuum below 200 nm and in air above.</>}
      </p>

      {/* ── Canvas + tooltip overlay ── */}
      <div style={{ position: 'relative', width: '100%' }}>
        <canvas
          ref={canvasRef}
          width={CW}
          height={canvasHeight(k)}
          style={{ width: '100%', height: 'auto', display: 'block' }}
        />
        {/* transparent hit overlay */}
        <div
          onMouseMove={handleMouseMove}
          onClick={handleOverlayClick}
          onMouseLeave={() => setHovered(null)}
          style={{ position: 'absolute', inset: 0, cursor: hovered ? 'crosshair' : 'default' }}
        />

        {/* Info tooltip */}
        {hovered && (() => {
          const rect = canvasRef.current?.getBoundingClientRect();
          const containerW = rect?.width ?? CW;
          const tooltipW = 210;
          // Flip to the cursor's left near the right edge; clamp so it never runs off
          // either side when the spectrum is narrower than ~2 tooltips (phones).
          const left = Math.max(0, Math.min(containerW - tooltipW,
            tooltipPos.x + 16 + tooltipW > containerW
              ? tooltipPos.x - tooltipW - 12
              : tooltipPos.x + 16));
          const rows: [string, React.ReactNode][] = [
            ['Region',     hovered.emRegion],
            [isHydrogen ? 'λ (vacuum)' : hovered.wavelength < 200 ? 'λ (vacuum)' : 'λ (air)', formatNm(hovered.wavelength)],
            // The refractive-index formula, and the textbook habit, only cover this range.
            ...(isHydrogen && hovered.wavelength > 230 && hovered.wavelength < 1690
              ? [['λ (air)', formatNm(vacuumToAirNm(hovered.wavelength))] as [string, React.ReactNode]] : []),
            ['Frequency',  `${(hovered.frequency / 1e12).toFixed(1)} THz`],
            ['Energy',     `${hovered.energy.toFixed(3)} eV`],
          ];
          if (hovered.transition) {
            rows.push(['NIST ref', hovered.transition.ref]);
          }

          if (hovered.wavelength >= 380 && hovered.wavelength <= 750) {
            let colorName = '';
            const wl = hovered.wavelength;
            if (wl < 400) { colorName = 'Deep Violet'; }
            else if (wl < 425) { colorName = 'Violet'; }
            else if (wl < 450) { colorName = 'Indigo'; }
            else if (wl < 480) { colorName = 'Blue'; }
            else if (wl < 495) { colorName = 'Cyan'; }
            else if (wl < 550) { colorName = 'Green'; }
            else if (wl < 570) { colorName = 'Yellow-Green'; }
            else if (wl < 590) { colorName = 'Yellow'; }
            else if (wl < 620) { colorName = 'Orange'; }
            else if (wl < 650) { colorName = 'Red'; }
            else { colorName = 'Deep Red'; }

            const colorHex = wavelengthToHex(hovered.wavelength);

            const colorValue = (
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                {colorName}
                <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '10px' }}>({colorHex})</span>
                <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: colorHex, display: 'inline-block' }} />
              </span>
            );
            rows.push(['Color', colorValue]);
          }

          return (
            <div style={{
              position: 'absolute',
              left,
              top: Math.max(4, tooltipPos.y - 100),
              background: 'rgba(18,18,22,0.96)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderTop: `2px solid ${hovered.labelColor}`,
              borderRadius: '6px',
              padding: '10px 14px 12px',
              pointerEvents: 'none',
              zIndex: 10,
              minWidth: `${tooltipW}px`,
              boxShadow: '0 4px 20px rgba(0,0,0,0.6)',
              fontFamily: 'system-ui, sans-serif',
            }}>
              <div style={{ marginBottom: '8px' }}>
                <div style={{ color: hovered.labelColor, fontWeight: 600, fontSize: '13px', letterSpacing: '0.01em' }}>
                  {hovered.transition ? hovered.series : lineName(hovered)}
                </div>
                <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: '12px', marginTop: '1px' }}>
                  {hovered.transition
                    ? `${hovered.transition.upper.configuration} (${hovered.transition.upper.term}${hovered.transition.upper.j}) → ${hovered.transition.lower.configuration} (${hovered.transition.lower.term}${hovered.transition.lower.j})`
                    : `n = ${hovered.n2} → ${hovered.n1}`}
                </div>
              </div>
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '8px', display: 'grid', gridTemplateColumns: 'auto 1fr', rowGap: '5px', columnGap: '12px' }}>
                {rows.map(([label, value]) => (
                  <Fragment key={label}>
                    <span style={{ color: 'rgba(255,255,255,0.62)', fontSize: '12px', whiteSpace: 'nowrap' }}>{label}</span>
                    <span style={{ color: 'rgba(255,255,255,0.92)', fontSize: '12px', textAlign: 'right' }}>{value}</span>
                  </Fragment>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {isHydrogen && selectedLine?.n1 !== undefined && selectedLine.n2 !== undefined && (
        <TransitionPanel nUp={selectedLine.n2} nLow={selectedLine.n1} title={lineName(selectedLine)} />
      )}
    </div>
  );
}
