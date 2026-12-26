"use client";

import * as d3 from 'd3';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { InlineMath } from 'react-katex';
import {
  phiFunction, radialFunction, radialMoments, radialNodes, radialQuantile, realSubscript, thetaFunction, thetaNodes,
  type Basis, type QuantumState,
} from '../utils/hydrogenic';
import { RYDBERG_EV, RYDBERG_H_EV } from '../utils/constants';
import { NEGATIVE_COLOR, POSITIVE_COLOR } from '../utils/phase';

type Point = { x: number; y: number };
type Marker = { x: number; label?: string; kind: 'node' | 'mean' | 'turning' };
type Level = { y: number; label?: string };

type ChartSpec = {
  data: Point[];
  xDomain: [number, number];
  // Leave out to fit the data.
  yDomain?: [number, number];
  xTicks?: number[];
  xFormat?: (value: number) => string;
  markers?: Marker[];
  levels?: Level[];
  band?: [number, number];
  area?: boolean;
  readout: (x: number) => string;
};

const SAMPLES = 500;
const compact = d3.format('.4~r');
const tickLabel = (v: number) => (v !== 0 && (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3) ? v.toExponential(0) : compact(v))
  .replace('-', '−');
const sig3 = (v: number) => (v !== 0 && Math.abs(v) < 1e-3 ? v.toExponential(2)
  : Math.abs(v) >= 1000 ? String(Number(v.toPrecision(3))) : v.toPrecision(3))
  .replace('-', '−');

// Charts are drawn at their real pixel size (not a fixed viewBox scaled to fit), so
// tick labels stay legible from a phone-width single column to a wide two-column grid.
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize(prev => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

type Mode = { id: string; tab: string; name: string };

function PlotCard({ modes, mode, onMode, subtitle, children }: {
  modes: Mode[]; mode: string; onMode: (id: string) => void; subtitle: ReactNode; children: ReactNode;
}) {
  return (
    <section className="wavePlotCard">
      <header className="wavePlotHead">
        <div className="segmented" role="group" aria-label="Plot">
          {modes.map(o => (
            <button key={o.id} type="button" aria-pressed={o.id === mode} aria-label={o.name} title={o.name} onClick={() => onMode(o.id)}>
              <InlineMath math={o.tab} />
            </button>
          ))}
        </div>
        <p>{subtitle}</p>
      </header>
      {children}
    </section>
  );
}

function LineChart({ spec, xLabel, yLabel, title }: { spec: ChartSpec; xLabel: string; yLabel: string; title: string }) {
  const [boxRef, size] = useElementSize<HTMLDivElement>();
  const [hoverX, setHoverX] = useState<number | null>(null);
  const clipId = useId();
  const width = Math.max(160, size.width);
  const height = Math.max(110, size.height);
  const margin = { top: 12, right: 14, bottom: 34, left: 54 };

  const chart = useMemo(() => {
    const x = d3.scaleLinear().domain(spec.xDomain).range([margin.left, width - margin.right]);
    const [lo = 0, hi = 1] = d3.extent(spec.data, d => d.y) as [number, number];
    const pad = 0.1 * (hi - lo || 1);
    const y = d3.scaleLinear().range([height - margin.bottom, margin.top]);
    if (spec.yDomain) y.domain(spec.yDomain);
    else y.domain([Math.min(0, lo < 0 ? lo - pad : 0), Math.max(0, hi > 0 ? hi + pad : 0)]);
    const finite = (d: Point) => Number.isFinite(d.y);
    return {
      x, y,
      path: d3.line<Point>().defined(finite).x(d => x(d.x)).y(d => y(d.y))(spec.data) ?? '',
      area: spec.area
        ? d3.area<Point>().defined(finite).x(d => x(d.x)).y0(y(0)).y1(d => y(d.y))(spec.data) ?? '' : '',
      xTicks: spec.xTicks ?? x.ticks(width < 360 ? 4 : 6),
      yTicks: y.ticks(height < 160 ? 3 : 5),
    };
  }, [spec, width, height, margin.left, margin.right, margin.top, margin.bottom]);

  const { x, y } = chart;
  const top = margin.top;
  const bottom = height - margin.bottom;
  const right = width - margin.right;

  return (
    <div ref={boxRef} className="wavePlotSvg">
      {size.width > 0 && (
        <svg width={width} height={height} role="img" aria-label={title}
          onPointerMove={e => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
            setHoverX(px >= margin.left && px <= right ? x.invert(px) : null);
          }}
          onPointerLeave={() => setHoverX(null)}>
          <defs>
            <clipPath id={clipId}><rect x={margin.left} y={top} width={right - margin.left} height={bottom - top} /></clipPath>
          </defs>

          {spec.band && (
            <rect className="waveBand" x={x(spec.band[0])} width={x(spec.band[1]) - x(spec.band[0])} y={top} height={bottom - top} />
          )}
          {chart.yTicks.map(t => (
            <g key={`y${t}`}>
              <line x1={margin.left} x2={right} y1={y(t)} y2={y(t)} className="waveGridLine" />
              <text x={margin.left - 7} y={y(t) + 3.5} textAnchor="end" className="waveTickText">{tickLabel(t)}</text>
            </g>
          ))}
          {chart.xTicks.map(t => (
            <g key={`x${t}`}>
              <line x1={x(t)} x2={x(t)} y1={top} y2={bottom} className="waveGridLine" />
              <text x={x(t)} y={bottom + 14} textAnchor="middle" className="waveTickText">{(spec.xFormat ?? tickLabel)(t)}</text>
            </g>
          ))}
          <line x1={margin.left} x2={right} y1={y(0)} y2={y(0)} className="waveAxisZero" />

          <g clipPath={`url(#${clipId})`}>
            {spec.levels?.map(level => (
              <line key={level.y} x1={margin.left} x2={right} y1={y(level.y)} y2={y(level.y)}
                className={level.label ? 'waveLevel active' : 'waveLevel'} />
            ))}
            {spec.markers?.map(mk => (
              <line key={`${mk.kind}${mk.x}`} x1={x(mk.x)} x2={x(mk.x)} y1={top} y2={bottom} className={`waveMarker ${mk.kind}`} />
            ))}
            {spec.area && <path d={chart.area} className="waveDataArea" />}
            <path d={chart.path} className="waveDataPath" />
          </g>
          {spec.markers?.filter(mk => mk.label).map(mk => (
            <text key={mk.label} x={Math.min(x(mk.x) + 5, right - 60)} y={top + 11} className="waveMarkerLabel">{mk.label}</text>
          ))}
          {spec.levels?.filter(level => level.label).map(level => (
            <text key={level.label} x={right - 4} y={y(level.y) + 13} textAnchor="end" className="waveMarkerLabel">{level.label}</text>
          ))}

          {hoverX !== null && (
            <g pointerEvents="none">
              <line x1={x(hoverX)} x2={x(hoverX)} y1={top} y2={bottom} className="waveCrosshair" />
              <text x={right - 4} y={bottom - 6} textAnchor="end" className="waveReadout">{spec.readout(hoverX)}</text>
            </g>
          )}

          <text x={(margin.left + right) / 2} y={height - 5} textAnchor="middle" className="waveAxisLabel">{xLabel}</text>
          <text textAnchor="middle" transform={`translate(12 ${(top + bottom) / 2}) rotate(-90)`} className="waveAxisLabel">{yLabel}</text>
        </svg>
      )}
    </div>
  );
}

// |Y|² as distance from the origin, in the vertical plane through a lobe (z up).
function PolarPlot({ l, m, basis }: { l: number; m: number; basis: Basis }) {
  const [boxRef, size] = useElementSize<HTMLDivElement>();
  const lobes = useMemo(() => {
    const theta = thetaFunction(l, m, basis).value;
    const phi0 = basis === 'real' && m < 0 ? Math.PI / (2 * -m) : 0;
    const phi = phiFunction(m, basis).value;
    // Opposite half-plane: e^{imπ} = (−1)^m in either basis.
    const sides = [{ dir: 1, s: phi(phi0) }, { dir: -1, s: phi(phi0) * (m % 2 === 0 ? 1 : -1) }];
    const bounds = [0, ...thetaNodes(l, m), Math.PI];
    const out: { sign: number; points: [number, number][] }[] = [];
    let max = 0;
    for (const { dir, s } of sides) {
      for (let i = 1; i < bounds.length; i++) {
        const [a, b] = [bounds[i - 1], bounds[i]];
        const points = d3.range(61).map((k): [number, number] => {
          const t = a + ((b - a) * k) / 60;
          const d = theta(t) ** 2;
          max = Math.max(max, d);
          return [dir * d * Math.sin(t), d * Math.cos(t)];
        });
        out.push({ sign: Math.sign(theta((a + b) / 2) * s), points });
      }
    }
    return out.map(o => ({ ...o, points: o.points.map(([px, pz]): [number, number] => [px / max, pz / max]) }));
  }, [l, m, basis]);

  const width = Math.max(160, size.width);
  const height = Math.max(110, size.height);
  const scale = Math.min(width, height) / 2 - 14;
  const [cx, cy] = [width / 2, height / 2 + 6];
  return (
    <div ref={boxRef} className="wavePlotSvg">
      {size.width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Polar plot of the angular probability density">
          {[0.5, 1].map(r => <circle key={r} cx={cx} cy={cy} r={r * scale} className="waveGridLine" fill="none" />)}
          <line x1={cx - scale} x2={cx + scale} y1={cy} y2={cy} className="waveGridLine" />
          <line x1={cx} x2={cx} y1={cy - scale - 12} y2={cy + scale} className="waveAxisZero" />
          <text x={cx + 5} y={cy - scale - 6} className="waveAxisLabel">z</text>
          {lobes.map((lobe, i) => {
            const color = lobe.sign > 0 ? POSITIVE_COLOR : NEGATIVE_COLOR;
            const outline = d3.line()(lobe.points.map(([px, pz]): [number, number] => [cx + px * scale, cy - pz * scale])) ?? '';
            // The fill closes through the origin; the outline doesn't, so halves meet without a seam.
            return (
              <g key={i}>
                <path d={`${outline}L${cx} ${cy}Z`} fill={color} fillOpacity={0.35} />
                <path d={outline} fill="none" stroke={color} strokeWidth={1.4} />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

const RADIAL_MODES: Mode[] = [
  { id: 'P', tab: 'r^2|R|^2', name: 'Radial probability density' },
  { id: 'R', tab: 'R_{n\\ell}', name: 'Radial wavefunction' },
  { id: 'V', tab: 'V_\\mathrm{eff}', name: 'Effective potential' },
];
const ANGULAR_MODES: Mode[] = [
  { id: 'polar', tab: '|Y|^2', name: 'Polar plot of the angular density' },
  { id: 'theta', tab: '\\Theta(\\theta)', name: 'Polar-angle factor' },
];

const THETA_TICKS = [0, 1, 2, 3, 4].map(k => (k * Math.PI) / 4);
const thetaTickLabel = (t: number) => ['0', 'π/4', 'π/2', '3π/4', 'π'][Math.round((4 * t) / Math.PI)];

type Props = { state: QuantumState; basis: Basis; Z: number; isHydrogen: boolean };

export default function WaveStatePlots({ state, basis, Z, isHydrogen }: Props) {
  const { n, l, m } = state;
  const [radialMode, setRadialMode] = useState('P');
  const [angularMode, setAngularMode] = useState('polar');
  const rydberg = isHydrogen ? RYDBERG_H_EV : RYDBERG_EV;

  const radialSpec = useMemo<ChartSpec>(() => {
    const R = radialFunction(n, l, Z);
    const rMax = radialQuantile(n, l, 0.9995, Z);
    const rs = d3.range(SAMPLES + 1).map(i => (i / SAMPLES) * rMax);
    const nodes = radialNodes(n, l, Z).map((r): Marker => ({ x: r, kind: 'node' }));
    const base = { xDomain: [0, rMax] as [number, number] };
    if (radialMode === 'V') {
      // Hydrogenic units: 1 hartree = 2 Ry, energies in eV.
      const V = (r: number) => 2 * rydberg * (-Z / r + (l * (l + 1)) / (2 * r * r));
      const E = (k: number) => (-rydberg * Z * Z) / (k * k);
      const spread = Math.sqrt(1 - (l * (l + 1)) / (n * n));
      const turning: [number, number] = [(n * n * (1 - spread)) / Z, (n * n * (1 + spread)) / Z];
      const floor = l === 0 ? 4 * E(n) : Math.max(4 * E(n), (-1.25 * rydberg * Z * Z) / (l * (l + 1)));
      return {
        ...base,
        data: rs.map(r => ({ x: r, y: r === 0 ? (l === 0 ? -Infinity : Infinity) : V(r) })),
        yDomain: [floor, 0.9 * -E(n)],
        band: [turning[0], Math.min(turning[1], rMax)],
        markers: turning.filter(r => r > 0 && r < rMax).map(r => ({ x: r, kind: 'turning' })),
        // The other shells only for hydrogen: Z_eff belongs to this one orbital, so its ladder isn't the atom's.
        levels: (isHydrogen ? d3.range(1, 11) : [n]).map(k => ({ y: E(k), label: k === n ? `E = ${sig3(E(n))} eV` : undefined })),
        readout: r => `r = ${sig3(r)} a₀   V = ${sig3(V(r))} eV`,
      };
    }
    if (radialMode === 'R') {
      return {
        ...base, markers: nodes,
        data: rs.map(r => ({ x: r, y: R.value(r) })),
        readout: r => `r = ${sig3(r)} a₀   R = ${sig3(R.value(r))}`,
      };
    }
    const P = (r: number) => (r * R.value(r)) ** 2;
    const mean = radialMoments(n, l, Z).r;
    return {
      ...base, area: true,
      markers: [...nodes, { x: mean, kind: 'mean', label: `⟨r⟩ = ${sig3(mean)} a₀` }],
      data: rs.map(r => ({ x: r, y: P(r) })),
      readout: r => `r = ${sig3(r)} a₀   P = ${sig3(P(r))} a₀⁻¹`,
    };
  }, [n, l, Z, radialMode, rydberg, isHydrogen]);

  const thetaSpec = useMemo<ChartSpec>(() => {
    const T = thetaFunction(l, m, basis).value;
    return {
      data: d3.range(SAMPLES + 1).map(i => ({ x: (i / SAMPLES) * Math.PI, y: T((i / SAMPLES) * Math.PI) })),
      xDomain: [0, Math.PI],
      xTicks: THETA_TICKS,
      xFormat: thetaTickLabel,
      markers: thetaNodes(l, m).map(t => ({ x: t, kind: 'node' })),
      readout: t => `θ = ${((t * 180) / Math.PI).toFixed(0)}°   Θ = ${sig3(T(t))}`,
    };
  }, [l, m, basis]);

  const signedM = m > 0 ? `+${m}` : `${m}`;
  const Rnl = `R_{${n}${n > 9 ? ',' : ''}${l}}`;
  const Y = basis === 'real' && l > 0 ? `Y_{${realSubscript(l, m)}}` : `Y_{${l}}^{${signedM}}`;
  const radialText = {
    P: <><InlineMath math={`P(r)=r^2|${Rnl}|^2,`} /> the chance per unit radius{n - l - 1 > 0 ? '; dashed lines are nodes' : ''}</>,
    R: <><InlineMath math={`${Rnl}(r)`} />{n - l - 1 > 0 ? ', changing sign at each node' : ', no radial nodes'}</>,
    V: <><InlineMath math={`-\\frac{${isHydrogen ? '' : 'Z_\\mathrm{eff}'}e^2}{4\\pi\\epsilon_0 r}+\\frac{\\hbar^2\\ell(\\ell+1)}{2\\mu r^2},`} /> shaded where <InlineMath math="E>V_\mathrm{eff}" /></>,
  }[radialMode];

  return (
    <div className="wavePlotsGrid">
      <PlotCard modes={RADIAL_MODES} mode={radialMode} onMode={setRadialMode} subtitle={radialText}>
        <LineChart spec={radialSpec} title={RADIAL_MODES.find(o => o.id === radialMode)!.name} xLabel="r (a₀)"
          yLabel={{ P: 'P (a₀⁻¹)', R: 'R (a₀⁻³ᐟ²)', V: 'energy (eV)' }[radialMode] ?? ''} />
      </PlotCard>
      <PlotCard modes={ANGULAR_MODES} mode={angularMode} onMode={setAngularMode}
        subtitle={angularMode === 'polar'
          ? <><InlineMath math={`|${Y}|^2`} /> by direction, in a vertical plane; color is the sign of <InlineMath math="Y" /></>
          : <><InlineMath math={`${Y}=\\Theta(\\theta)${m === 0 ? '' : basis === 'complex' ? `\\,e^{${m === 1 ? '' : m === -1 ? '-' : m}i\\phi}` : `\\${m > 0 ? 'cos' : 'sin'} ${Math.abs(m) === 1 ? '' : Math.abs(m)}\\phi`}`} />{thetaNodes(l, m).length > 0 ? '; dashed lines are nodal cones' : ''}</>}>
        {angularMode === 'polar'
          ? <PolarPlot l={l} m={m} basis={basis} />
          : <LineChart spec={thetaSpec} title="Polar-angle factor" xLabel="θ" yLabel="Θ(θ)" />}
      </PlotCard>
    </div>
  );
}
