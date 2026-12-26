'use client'
import { useMemo } from 'react';
import { BlockMath, InlineMath } from 'react-katex';
import { orbitalLatex, orbitalLetter, radialMoments, type Basis, type QuantumState } from '../../utils/hydrogenic';
import { angularLatex, radialLatex, radialVariable, wavefunctionLatex } from '../../utils/exactLatex';
import { energyEV, fineStructureShiftEV, radiativeLifetime } from '../../utils/transitions';
import { PLANCK_EV_S } from '../../utils/constants';

const num = (v: number) => {
  if (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5)) {
    const [mantissa, exponent] = v.toExponential(3).split('e');
    return `${mantissa}\\times10^{${Number(exponent)}}`;
  }
  return Number(v.toPrecision(5)).toString();
};

function lifetimeLatex(seconds: number): string {
  const [scale, unit] = seconds < 1e-6 ? [1e9, 'ns'] : [1e6, '\\mu s'];
  return `${Number((seconds * scale).toPrecision(4))}\\ \\mathrm{${unit}}`;
}

type Props = { state: QuantumState; basis: Basis; Z: number; zEff: number };

export default function StateDetails({ state, basis, Z, zEff }: Props) {
  const { n, l, m } = state;
  const isHydrogen = Z === 1;
  const zSymbol = isHydrogen ? null : 'Z_\\mathrm{eff}';
  const am = Math.abs(m);
  const signedM = m > 0 ? `+${m}` : `${m}`;
  const real = basis === 'real' && m !== 0;
  const angularName = real ? `Y_{${l},\\${m > 0 ? 'cos' : 'sin'}${am > 1 ? ` ${am}` : ''}\\phi}` : `Y_{${l}}^{${signedM}}`;
  const psiName = real ? `\\psi_{${orbitalLatex(state, basis)}}` : `\\psi_{${n},${l},${m}}`;

  const latex = useMemo(() => ({
    psi: wavefunctionLatex({ n, l, m }, basis, zSymbol, psiName),
    radial: radialLatex(n, l, zSymbol, `R_{${n}${n > 9 ? ',' : ''}${l}}(r)`),
    angular: angularLatex(l, m, basis, `${angularName}(\\theta,\\phi)`),
  }), [n, l, m, basis, zSymbol, psiName, angularName]);
  const r = isHydrogen ? 'r' : 'Z_\\mathrm{eff}\\,r';
  const variable = radialVariable(n) === 'rho' ? `\\rho=2${r}/(${n}a_0)` : `\\sigma=${r}/a_0`;
  const lifetime = useMemo(() => (isHydrogen ? radiativeLifetime(n, l) : null), [isHydrogen, n, l]);

  const mom = radialMoments(n, l, zEff);
  const E = energyEV(n);
  const radialCount = n - l - 1;
  const rows: [string, string, string?][] = [
    ...(isHydrogen ? [
      ['E_n', `-\\frac{hcR_\\mathrm{H}}{n^2}=${E.toFixed(4)}\\ \\mathrm{eV}`],
      ['\\text{Degeneracy}', `n^2=${n * n}\\quad(${2 * n * n}\\text{ with spin})`],
      ['\\langle T\\rangle,\\ \\langle V\\rangle', `${(-E).toFixed(4)},\\ ${(2 * E).toFixed(4)}\\ \\mathrm{eV}`],
    ] as [string, string][] : []),
    ['|\\mathbf L|', l === 0 ? '0' : `\\sqrt{${l * (l + 1)}}\\,\\hbar`],
    ['L_z', real ? `\\pm${am}\\hbar\\text{, equally likely}` : m === 0 ? '0' : `${m === 1 ? '' : m === -1 ? '-' : m}\\hbar`],
    ['\\text{Parity}', `(-1)^{${l}}=${l % 2 ? '-1' : '+1'}`],
    ['\\text{Nodes}', `${radialCount}\\text{ radial},\\ ${basis === 'real' ? l : l - am}\\text{ angular}`],
    ['\\langle r\\rangle', `${num(mom.r)}\\,a_0`],
    ['\\sqrt{\\langle r^2\\rangle}', `${num(Math.sqrt(mom.r2))}\\,a_0`],
    ['\\langle 1/r\\rangle', `${num(mom.inv)}\\,a_0^{-1}`],
    ['\\langle 1/r^2\\rangle', `${num(mom.inv2)}\\,a_0^{-2}`],
    ['\\langle 1/r^3\\rangle', mom.inv3 === null ? '\\text{diverges for }\\ell=0' : `${num(mom.inv3)}\\,a_0^{-3}`],
    ...(isHydrogen ? [[
      '\\text{E1 lifetime}',
      lifetime !== null ? lifetimeLatex(lifetime) : n === 1 ? '\\text{stable}' : '\\text{metastable (no E1 decay)}',
    ] as [string, string]] : []),
  ];

  const js = l === 0 ? [0.5] : [l - 0.5, l + 0.5];

  return (
    <>
      <h1><InlineMath math={orbitalLatex(state, basis)} /></h1>
      <BlockMath math={latex.psi} />
      <p>
        with <InlineMath math={variable} />
        {isHydrogen ? '' : <> and <InlineMath math={`Z_\\mathrm{eff}=${zEff.toFixed(2)}`} /> from Slater’s rules</>}.
        It is the product <InlineMath math="\psi=R\,Y" /> of
      </p>
      <BlockMath math={latex.radial} />
      <BlockMath math={latex.angular} />

      <h2>Properties</h2>
      <table className="stateTable">
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}><th scope="row"><InlineMath math={name} /></th><td><InlineMath math={value} /></td></tr>
          ))}
        </tbody>
      </table>

      {isHydrogen && (
        <>
          <h2>Fine structure</h2>
          <p>
            Relativity and spin–orbit coupling shift <InlineMath math="E_n" /> at order <InlineMath math="\alpha^2" /> by an
            amount that depends only on <InlineMath math="n" /> and <InlineMath math="j{:}" />
          </p>
          <table className="stateTable">
            <tbody>
              {js.map(j => {
                const shift = fineStructureShiftEV(n, j);
                return (
                  <tr key={j}>
                    <th scope="row"><InlineMath math={`${n}\\,{}^2\\mathrm{${orbitalLetter(l).toUpperCase()}}_{${2 * j}/2}`} /></th>
                    <td><InlineMath math={`${num(shift * 1e6)}\\ \\mu\\mathrm{eV}\\quad(${num(shift / PLANCK_EV_S / 1e9)}\\ \\mathrm{GHz})`} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
