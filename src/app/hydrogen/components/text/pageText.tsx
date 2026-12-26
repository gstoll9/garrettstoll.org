'use client';
import { useState } from 'react';
import Theory from './Theory';
import StateDetails from './StateDetails';
import type { Basis, QuantumState } from '../../utils/hydrogenic';

type HydrogenTextProps = { state: QuantumState; basis: Basis; Z: number; zEff: number };

export default function HydrogenText(props: HydrogenTextProps) {
  const [tab, setTab] = useState<'state' | 'theory'>('state');
  return (
    <div>
      <div className="segmented textTabs" role="group" aria-label="Equations panel">
        <button type="button" aria-pressed={tab === 'state'} onClick={() => setTab('state')}>This state</button>
        <button type="button" aria-pressed={tab === 'theory'} onClick={() => setTab('theory')}>Theory</button>
      </div>
      {tab === 'state' ? <StateDetails {...props} /> : <Theory />}
    </div>
  );
}
