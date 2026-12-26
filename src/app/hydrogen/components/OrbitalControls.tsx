'use client'
import { useState } from 'react';
import { InlineMath } from 'react-katex';
import type { ElementData } from '../data/elements';
import { groundTermLatex } from '../data/elements';
import {
  MAX_N, ORBITAL_LETTERS, orbitalLatex, orbitalText, type Basis, type QuantumState,
} from '../utils/hydrogenic';
import { NEGATIVE_COLOR, PHASE_GRADIENT, POSITIVE_COLOR } from '../utils/phase';
import { approximateOrbitalEnergyEV, isOccupied, outermostSubshell, slaterIonizationEnergyEV } from '../utils/slater';
import { energyEV } from '../utils/transitions';

export type CloudView = {
  probability: number;
  // null = automatic: open for s orbitals with radial nodes, which are plain spheres from outside.
  cutaway: boolean | null;
  compare: boolean;
  phase: boolean;
};

export const isCutaway = (view: CloudView, { n, l }: QuantumState): boolean =>
  view.cutaway ?? (l === 0 && n > 1);

// The orbital of the next shell down that the overlay shows. For s orbitals it is the highest ℓ
// of that shell (4s → 3d, 3s → 2p), the one that competes with them in the periodic table;
// otherwise the same ℓ and m where they exist.
export function lowerOrbital({ n, l, m }: QuantumState): QuantumState | null {
  if (n === 1) return null;
  const lowerL = l === 0 ? n - 2 : Math.min(l, n - 2);
  return { n: n - 1, l: lowerL, m: Math.abs(m) <= lowerL ? m : 0 };
}

const SUPERS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (k: number) => String(k).split('').map(d => SUPERS[Number(d)]).join('');

const minus = (text: string) => text.replace('-', '−');
// Slater energies are good to a few percent at best, so inner shells get three figures, not cents.
const roughEV = (e: number) => (Math.abs(e) < 100 ? e.toFixed(2) : String(Number(e.toPrecision(3))));

type Props = {
  state: QuantumState;
  onStateChange: (state: QuantumState) => void;
  basis: Basis;
  onBasisChange: (basis: Basis) => void;
  view: CloudView;
  onViewChange: (patch: Partial<CloudView>) => void;
  element: ElementData;
  zEff: number;
};

export default function OrbitalControls({
  state, onStateChange, basis, onBasisChange, view, onViewChange, element, zEff,
}: Props) {
  const { n, l, m } = state;
  // null = not toggled yet: CSS shows the panel expanded on desktop, collapsed on phones.
  const [open, setOpen] = useState<boolean | null>(null);
  const toggle = () => setOpen(o => !(o ?? !window.matchMedia('(max-width: 768px)').matches));

  const isHydrogen = element.Z === 1;
  const outer = outermostSubshell(element.configuration);
  const occupied = isOccupied(element.configuration, n, l);
  const lower = lowerOrbital(state);
  const mValues = Array.from({ length: 2 * l + 1 }, (_, i) => i - l);
  const signedM = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

  return (
    <section className={`orbitalControls${open === null ? '' : open ? ' open' : ' closed'}`} aria-label="Orbital controls">
      {/* The title is the collapse toggle; the chevron is drawn in CSS so the
          not-yet-toggled default can differ per breakpoint. */}
      <h2 className="orbitalControlsHead">
        <button type="button" onClick={toggle} aria-label="Show or hide the orbital controls">
          <span>{element.symbol} · <InlineMath math={orbitalLatex(state, basis)} /></span>
          <span className="orbitalControlsChevron" aria-hidden="true" />
        </button>
      </h2>

      <div className="orbitalControlsBody">
        <fieldset className="qnGroup">
          <legend><InlineMath math="n" /> <em>principal, shell</em></legend>
          <div className="qnGrid qnGrid5">
            {Array.from({ length: MAX_N }, (_, i) => i + 1).map(v => (
              <button key={v} type="button" aria-pressed={v === n} aria-label={`n = ${v}`}
                onClick={() => onStateChange({ n: v, l, m })}>{v}</button>
            ))}
          </div>
        </fieldset>

        <fieldset className="qnGroup">
          <legend><InlineMath math="\ell" /> <em>orbital, 0 ≤ ℓ ≤ n − 1</em></legend>
          <div className="qnGrid qnGrid5">
            {ORBITAL_LETTERS.slice(0, MAX_N).map((letter, v) => (
              <button key={letter} type="button" aria-pressed={v === l} disabled={v >= n}
                aria-label={`l = ${v} (${letter})`} onClick={() => onStateChange({ n, l: v, m })}>
                {letter}<sub>{v}</sub>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="qnGroup">
          <legend><InlineMath math="m" /> <em>{basis === 'complex' ? 'magnetic, |m| ≤ ℓ' : '+ cos |m|φ, − sin |m|φ'}</em></legend>
          <div className="qnGrid qnGrid7">
            {mValues.map(v => (
              <button key={v} type="button" aria-pressed={v === m} aria-label={orbitalText({ n, l, m: v }, basis)}
                title={orbitalText({ n, l, m: v }, basis)} onClick={() => onStateChange({ n, l, m: v })}>
                {signedM(v)}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="qnGroup">
          <div className="segmented" role="group" aria-label="Angular basis">
            <button type="button" aria-pressed={basis === 'complex'} onClick={() => onBasisChange('complex')}>
              Complex <InlineMath math="Y_\ell^m" />
            </button>
            <button type="button" aria-pressed={basis === 'real'} onClick={() => onBasisChange('real')}>
              Real <InlineMath math="p_x, d_{xy}" />
            </button>
          </div>
          <p className="controlNote">
            {basis === 'complex'
              ? <>Eigenstates of <InlineMath math="L_z;" /> the phase winds <InlineMath math="m" /> times around <InlineMath math="z." /></>
              : <>Combinations of <InlineMath math="\pm m{:}" /> same energy, not eigenstates of <InlineMath math="L_z" /> unless <InlineMath math="m=0." /></>}
          </p>
        </div>

        <div className="qnGroup">
          <label className="rangeLabel" htmlFor="orbital-probability">
            <span>Probability inside</span><strong>{(view.probability * 100).toFixed(0)}%</strong>
          </label>
          <input id="orbital-probability" type="range" min={0.1} max={0.99} step={0.01} value={view.probability}
            onChange={e => onViewChange({ probability: parseFloat(e.target.value) })} />
          <label className="checkRow">
            <input type="checkbox" checked={isCutaway(view, state)} onChange={e => onViewChange({ cutaway: e.target.checked })} />
            Cut away a wedge
          </label>
          <label className={`checkRow${lower ? '' : ' disabled'}`}>
            <input type="checkbox" checked={view.compare && !!lower} disabled={!lower}
              onChange={e => onViewChange({ compare: e.target.checked })} />
            <span>Overlay the shell below{lower && <> (<InlineMath math={orbitalLatex(lower, basis)} />)</>}</span>
          </label>
          <label className="checkRow">
            <input type="checkbox" checked={view.phase} onChange={e => onViewChange({ phase: e.target.checked })} />
            Color by phase
          </label>
          {view.phase && (basis === 'complex' && m !== 0
            ? (
              <div className="phaseLegend">
                <div className="phaseBar" style={{ background: PHASE_GRADIENT }} />
                <div className="phaseTicks"><span>−π</span><span>−π/2</span><span>0</span><span>π/2</span><span>π</span></div>
                <span>arg ψ</span>
              </div>
            ) : (
              <div className="signLegend">
                <span><i style={{ background: POSITIVE_COLOR }} />ψ &gt; 0</span>
                <span><i style={{ background: NEGATIVE_COLOR }} />ψ &lt; 0</span>
              </div>
            ))}
        </div>

        <div className="qnGroup energyBlock">
          {isHydrogen ? (
            <dl>
              <dt><InlineMath math="E_n" /></dt><dd>{minus(energyEV(n).toFixed(3))} eV</dd>
              <dt>Degeneracy</dt><dd>{n * n} (×2 spin)</dd>
            </dl>
          ) : (
            <>
              <div className="configRow" role="group" aria-label="Ground-state configuration">
                {element.configuration.map(sub => (
                  <button key={`${sub.n}${sub.l}`} type="button" aria-pressed={sub.n === n && sub.l === l}
                    onClick={() => onStateChange({ n: sub.n, l: sub.l, m: 0 })}>
                    {sub.n}{ORBITAL_LETTERS[sub.l]}{superscript(sub.electrons)}
                  </button>
                ))}
                <span title="Ground-state term"><InlineMath math={groundTermLatex(element.Z)} /></span>
              </div>
              <dl>
                <dt><InlineMath math="Z_\mathrm{eff}" /> (Slater)</dt><dd>{zEff.toFixed(2)}</dd>
                <dt>Orbital energy</dt>
                <dd>≈ {minus(roughEV(approximateOrbitalEnergyEV(element.Z, element.configuration, n, l)))} eV</dd>
                {outer.n === n && outer.l === l && (
                  <>
                    <dt>Ionization</dt>
                    <dd>≈ {slaterIonizationEnergyEV(element.Z, element.configuration).toFixed(2)} eV
                      <small>measured {element.ionizationEnergyEV.toFixed(3)}</small></dd>
                  </>
                )}
              </dl>
              <p className="controlNote">
                {occupied
                  ? 'Approximation: a hydrogenic orbital with Slater’s screened charge.'
                  : 'Empty in the ground state: shown with the outermost electron promoted into it.'}
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
