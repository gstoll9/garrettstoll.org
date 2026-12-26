'use client'
import { useMemo, useState } from 'react';
import { InlineMath } from 'react-katex';
import { orbitalLetter, phiFunction, radialFunction, radialQuantile, thetaFunction } from '../utils/hydrogenic';
import { averageA, dipoleChannels, energyEV, type Channel } from '../utils/transitions';
import { phaseOf } from '../utils/orbitalMesh';
import { phaseToRgb } from '../utils/phase';

const SLICE_PX = 220;
const name = (n: number, l: number) => `${n}${orbitalLetter(l)}`;

function scientific(v: number) {
  const [mantissa, exponent] = v.toExponential(2).split('e');
  return `${mantissa}\\times10^{${Number(exponent)}}`;
}

// |ψ| (as brightness, colored by sign) of an m = 0 state in the x–z plane, z up.
function crossSection(n: number, l: number): { url: string; width: number } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SLICE_PX;
  const ctx = canvas.getContext('2d');
  const half = radialQuantile(n, l, 0.995);
  if (!ctx) return { url: '', width: 2 * half };
  const R = radialFunction(n, l).value;
  const T = thetaFunction(l, 0).value;
  const F = phiFunction(0).value(0);
  const amp = new Float32Array(SLICE_PX * SLICE_PX);
  let peak = 0;
  for (let j = 0; j < SLICE_PX; j++) {
    for (let i = 0; i < SLICE_PX; i++) {
      const x = ((i + 0.5) / SLICE_PX - 0.5) * 2 * half;
      const z = (0.5 - (j + 0.5) / SLICE_PX) * 2 * half;
      const r = Math.hypot(x, z);
      const a = R(r) * T(Math.acos(z / r)) * F;
      amp[j * SLICE_PX + i] = a;
      peak = Math.max(peak, Math.abs(a));
    }
  }
  const image = ctx.createImageData(SLICE_PX, SLICE_PX);
  const colors = [phaseToRgb(phaseOf(0, 'complex', 0, 1)), phaseToRgb(phaseOf(0, 'complex', 0, -1))];
  amp.forEach((a, i) => {
    const c = colors[a >= 0 ? 0 : 1];
    const b = (Math.abs(a) / peak) ** 0.6;
    image.data.set([c[0] * b * 255, c[1] * b * 255, c[2] * b * 255, 255], 4 * i);
  });
  ctx.putImageData(image, 0, 0);
  return { url: canvas.toDataURL('image/png'), width: 2 * half };
}

function Slice({ n, l, role }: { n: number; l: number; role: string }) {
  const { url, width } = useMemo(() => crossSection(n, l), [n, l]);
  return (
    <figure className="sliceCard">
      {/* A client-generated data URL, so next/image has nothing to optimize. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={`Cross-section of the ${name(n, l)}, m = 0 wavefunction`} width={SLICE_PX} height={SLICE_PX} />
      <figcaption>{role}: <strong>{name(n, l)}</strong><small>{Number(width.toPrecision(2))} a₀ across</small></figcaption>
    </figure>
  );
}

// Grotrian diagram: one column per ℓ. Height goes as 1 − 1/n rather than energy, or every level
// above n = 3 would sit on top of the ionization limit.
function LevelDiagram({ nUp, nLow, channels, selected, onSelect }: {
  nUp: number; nLow: number; channels: Channel[]; selected: number; onSelect: (i: number) => void;
}) {
  const nMax = Math.max(6, nUp);
  const columns = Math.min(nMax, Math.max(4, ...channels.map(c => Math.max(c.lUp, c.lLow) + 1)));
  const W = 440, H = 300, left = 34, right = 92, top = 26, bottom = 12;
  const colW = (W - left - right) / columns;
  const x = (l: number) => left + colW * (l + 0.5);
  const y = (n: number) => H - bottom - (1 - 1 / n) * (H - top - bottom);
  const strongest = Math.max(...channels.map(c => (2 * c.lUp + 1) * c.A));
  // Labels only where there is room for them.
  const labelled = Array.from({ length: nMax }, (_, i) => i + 1).filter(n => n <= 4 || n === nUp || n === nLow)
    .filter((n, i, all) => i === 0 || n === nUp || Math.min(...all.filter(k => k !== n && (k < n || k === nUp)).map(k => Math.abs(y(n) - y(k)))) > 11);
  return (
    <svg className="levelDiagram" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Allowed transitions from n = ${nUp} to n = ${nLow}`}>
      {Array.from({ length: columns }, (_, l) => (
        <text key={l} x={x(l)} y={14} textAnchor="middle" className="levelLetter">{orbitalLetter(l)}</text>
      ))}
      <line x1={left} x2={W - right} y1={top} y2={top} className="levelLimit" />
      <text x={W - right + 8} y={top + 3} className="levelEnergy">n = ∞, 0 eV</text>
      {labelled.map(n => (
        <text key={n} x={W - right + 8} y={y(n) + 3.5} className={`levelEnergy${n === nUp || n === nLow ? ' active' : ''}`}>
          {n}: {energyEV(n).toFixed(n < 4 ? 2 : 3).replace('-', '−')} eV
        </text>
      ))}
      {Array.from({ length: nMax }, (_, i) => i + 1).flatMap(n =>
        Array.from({ length: Math.min(n, columns) }, (_, l) => (
          <line key={`${n}${l}`} x1={x(l) - colW * 0.34} x2={x(l) + colW * 0.34} y1={y(n)} y2={y(n)}
            className={`level${n === nUp || n === nLow ? ' active' : ''}`} />
        )))}
      {channels.map((c, i) => {
        if (c.lUp >= columns || c.lLow >= columns) return null;
        const [x1, y1, x2, y2] = [x(c.lUp), y(nUp), x(c.lLow), y(nLow)];
        const len = Math.hypot(x2 - x1, y2 - y1);
        const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
        const tip = [x2 - ux * 2, y2 - uy * 2];
        const weight = ((2 * c.lUp + 1) * c.A) / strongest;
        return (
          <g key={i} className={`levelArrow${i === selected ? ' active' : ''}`} onClick={() => onSelect(i)}
            opacity={i === selected ? 1 : 0.35 + 0.4 * weight}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} />
            <line x1={x1} y1={y1} x2={tip[0] - ux * 5} y2={tip[1] - uy * 5} strokeWidth={1 + 2 * Math.sqrt(weight)} className="shaft" />
            <path d={`M${tip[0]} ${tip[1]}L${tip[0] - ux * 9 - uy * 4} ${tip[1] - uy * 9 + ux * 4}L${tip[0] - ux * 9 + uy * 4} ${tip[1] - uy * 9 - ux * 4}Z`} />
          </g>
        );
      })}
    </svg>
  );
}

export default function TransitionPanel({ nUp, nLow, title }: { nUp: number; nLow: number; title: string }) {
  const channels = useMemo(() => dipoleChannels(nUp, nLow), [nUp, nLow]);
  // Start on the channel that carries most of the light.
  const strongest = useMemo(() => {
    const weights = channels.map(c => (2 * c.lUp + 1) * c.A);
    return weights.indexOf(Math.max(...weights));
  }, [channels]);
  const [picked, setPicked] = useState<{ line: string; index: number } | null>(null);
  const line = `${nUp}-${nLow}`;
  const selected = picked?.line === line ? picked.index : strongest;
  const channel = channels[selected];
  const pick = (index: number) => setPicked({ line, index });

  return (
    <section className="transitionPanel">
      <h2>{title}: <InlineMath math={`n=${nUp}\\to${nLow}`} /></h2>
      <p>
        Dipole radiation needs <InlineMath math="\Delta\ell=\pm1," /> so this line is {channels.length === 1 ? 'one channel' : `${channels.length} overlapping channels`}.
        Averaged over a statistically populated upper level, <InlineMath math={`A_{${nUp}\\to${nLow}}=${scientific(averageA(nUp, channels))}\\ \\mathrm{s^{-1}}.`} />
      </p>
      <div className="transitionGrid">
        <LevelDiagram nUp={nUp} nLow={nLow} channels={channels} selected={selected} onSelect={pick} />
        <div className="channelTableWrap">
          <table className="channelTable">
            <thead>
              <tr>
                <th scope="col">Channel</th>
                <th scope="col"><InlineMath math="\int\! R'R\,r^3dr" /> <small>(a₀)</small></th>
                <th scope="col"><InlineMath math="A" /> <small>(s⁻¹)</small></th>
              </tr>
            </thead>
            <tbody>
              {channels.map((c, i) => (
                <tr key={`${c.lUp}${c.lLow}`} className={i === selected ? 'active' : ''}>
                  <td><button type="button" aria-pressed={i === selected} onClick={() => pick(i)}>{name(nUp, c.lUp)} → {name(nLow, c.lLow)}</button></td>
                  <td>{Math.abs(c.radial).toPrecision(4)}</td>
                  <td><InlineMath math={scientific(c.A)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="slicePair">
          <Slice n={nUp} l={channel.lUp} role="Upper" />
          <span aria-hidden="true">→</span>
          <Slice n={nLow} l={channel.lLow} role="Lower" />
        </div>
      </div>
      <p className="controlNote">
        Cross-sections show <InlineMath math="m=0" /> in a vertical plane, orange where ψ &gt; 0 and blue where ψ &lt; 0.
        In the diagram, height follows <InlineMath math="1-1/n," /> not energy, and thicker arrows carry more light.
      </p>
    </section>
  );
}
