'use client'
import 'katex/dist/katex.min.css';
import './styles/HydrogenAtom.css';
import dynamic from 'next/dynamic';
import HydrogenText from './components/text/pageText';
import SpectrumMath from './components/text/SpectrumMath';
import HydrogenSpectrum from './components/HydrogenSpectrum';
import OrbitalControls, { type CloudView } from './components/OrbitalControls';
import WaveStatePlots from './components/WaveStatePlots';
import PeriodicTable from './components/PeriodicTable';
import StandardLayout from '@/layouts/standardLayout';
import { useState } from 'react';
import { getElement } from './data/elements';
import { effectiveNuclearCharge, outermostSubshell } from './utils/slater';
import { selectOne, type Basis, type Selection } from './utils/hydrogenic';

const ElectronCloud = dynamic(() => import('./components/ElectronCloud'), {
  ssr: false,
  loading: () => <div className="hydrogenCloudLoading">Loading 3D view…</div>,
});

const TABS = [
  { id: 'wave',     label: 'Orbitals' },
  { id: 'spectrum', label: 'Spectrum' },
] as const;
type Tab = typeof TABS[number]['id'];

// The drawer starts open on desktop and closed on phones, where it overlays the
// visualization. `null` means "not toggled yet" and lets CSS pick per breakpoint
// (keep this query in sync with the mobile media query in HydrogenAtom.css).
const MOBILE_QUERY = '(max-width: 768px)';

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>('wave');
  const [mathOpen, setMathOpen] = useState<boolean | null>(null);
  // `state.m` is the orbital the equations and plots describe; `state.ms` is everything drawn in 3D.
  const [state, setState] = useState<Selection>(() => selectOne(3, 2, 0));
  const [basis, setBasis] = useState<Basis>('complex');
  const [view, setView] = useState<CloudView>({ probability: 0.9, cutaway: null, compare: false, phase: null });
  const [selectedZ, setSelectedZ] = useState(1);
  const [tableOpen, setTableOpen] = useState(false);

  const element = getElement(selectedZ)!;
  // Each subshell of a many-electron atom is drawn as a hydrogenic orbital with this charge.
  const zEff = effectiveNuclearCharge(selectedZ, element.configuration, state.n, state.l);

  const handleElementSelect = (Z: number) => {
    setSelectedZ(Z);
    // Default to the new element's outermost (valence) subshell — the most illustrative
    // orbital to land on when switching elements.
    const outer = outermostSubshell(getElement(Z)!.configuration);
    setState(selectOne(outer.n, outer.l, 0));
    // Whether the pick changed the element or just re-confirmed the current one,
    // the table's job is done — collapse it back down.
    setTableOpen(false);
  };

  const toggleMath = () => setMathOpen(o => !(o ?? !window.matchMedia(MOBILE_QUERY).matches));
  const drawerState = mathOpen === null ? '' : mathOpen ? ' open' : ' closed';

  const main = (
    <div className="hydrogenPage">

      {/* ── Energy-level style tab nav ── */}
      <nav className="energyNav">
        <div className="energyNavSide energyNavSideLeft">
          <button
            className={`elementBadge${tableOpen ? ' open' : ''}`}
            onClick={() => setTableOpen(o => !o)}
            title="Select element"
            aria-expanded={tableOpen}
          >
            <span className="elementBadgeZ">{element.Z}</span>
            <span className="elementBadgeSymbol">{element.symbol}</span>
            <span className="elementBadgeName">{element.name}</span>
            <span className="elementBadgeChevron">{tableOpen ? '▲' : '▼'}</span>
          </button>
        </div>
        <div className="energyTrack">
          <div className="energyLine" />
          {TABS.map((tab, i) => (
            <button
              key={tab.id}
              className={`energyNode${activeTab === tab.id ? ' active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={activeTab === tab.id}
              style={{ left: `${(i / (TABS.length - 1)) * 100}%` }}
            >
              <span className="energyDot" />
              <span className="energyLabel">{tab.label}</span>
            </button>
          ))}
        </div>
        <div className="energyNavSide energyNavSideRight">
          <button
            className={`mathNavToggle${drawerState}`}
            onClick={toggleMath}
            title="Show/hide equations"
            aria-label="Show/hide equations"
          >
            <span className="mathNavToggleIcon">∑</span>
            <span className="mathNavToggleLabel">Math</span>
          </button>
        </div>
      </nav>

      {/* ── Periodic table selector — drives Z/Z_eff for every visualization below ── */}
      <div className={`periodicTableCollapse${tableOpen ? ' open' : ''}`} inert={!tableOpen}>
        <PeriodicTable selectedZ={selectedZ} onSelect={handleElementSelect} />
      </div>

      {/* ── Content row ── */}
      <div className="workArea">

        {/* Collapsible math sidebar */}
        <aside className={`mathDrawer${drawerState}`}>
          <div className="mathDrawerInner">
            {activeTab === 'wave'
              ? <HydrogenText state={state} basis={basis} Z={selectedZ} zEff={zEff} />
              : <SpectrumMath Z={selectedZ} />}
          </div>
        </aside>

        {/* Toggle handle — slides with the drawer */}
        <button
          className={`mathToggle${drawerState}`}
          onClick={toggleMath}
          title="Show/hide equations"
          aria-label="Show/hide equations"
        />

        {/* Visualization */}
        <div className="vizArea">
          {activeTab === 'wave'
            ? (
              <div className="waveLayout">
                <OrbitalControls
                  selection={state}
                  onSelectionChange={setState}
                  basis={basis}
                  onBasisChange={setBasis}
                  view={view}
                  onViewChange={patch => setView(v => ({ ...v, ...patch }))}
                  element={element}
                  zEff={zEff}
                />
                <div className="waveVizStack">
                  <div className="waveCloudPanel">
                    <ElectronCloud
                      selection={state}
                      onPrimary={m => setState(s => ({ ...s, m }))}
                      basis={basis}
                      view={view}
                      element={element}
                      zEff={zEff}
                    />
                  </div>
                  <div className="wavePlotsPanel">
                    <WaveStatePlots state={state} basis={basis} Z={zEff} isHydrogen={selectedZ === 1} />
                  </div>
                </div>
              </div>
            )
            : (
              <div className="hydrogenSpectrumPane">
                <HydrogenSpectrum Z={selectedZ} />
              </div>
            )
          }
        </div>

      </div>
    </div>
  );

  return StandardLayout({ title: "Hydrogen Atom", main });
}
