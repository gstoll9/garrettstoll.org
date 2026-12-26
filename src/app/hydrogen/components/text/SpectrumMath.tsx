import { BlockMath, InlineMath } from 'react-katex';
import { getElement } from '../../data/elements';

export default function SpectrumMath({ Z = 1 }: { Z?: number }) {
  if (Z !== 1) {
    const name = getElement(Z)?.name ?? 'This element';
    return (
      <>
        <h1>{name} spectrum</h1>
        <p>
          {name} has several electrons. Their mutual repulsion lifts the <InlineMath math="\ell" /> degeneracy, so no
          Rydberg-type formula with one <InlineMath math="n" /> per level predicts these lines. The ones shown are
          measured values from NIST.
        </p>
        <h2>Reading a line</h2>
        <p>
          Hover to see the transition, written upper → lower as <em>configuration (term)</em>. A term symbol
        </p>
        <BlockMath math="{}^{2S+1}L_J" />
        <p>
          gives the total spin <InlineMath math="S," /> orbital <InlineMath math="L" /> and
          total <InlineMath math="J" /> angular momentum in LS coupling. A ° marks odd parity.
        </p>
        <h2>Selection rules (E1)</h2>
        <BlockMath math="\Delta J=0,\pm1\ (0\nrightarrow0),\qquad\text{parity changes}" />
        <p>
          In pure LS coupling also <InlineMath math="\Delta S=0" /> and <InlineMath math="\Delta L=0,\pm1\ (0\nrightarrow0)." />{' '}
          Lines breaking the <InlineMath math="\Delta S" /> rule appear in heavier atoms, where spin–orbit coupling mixes terms.
        </p>
        <h2>Alkali-like series</h2>
        <p>
          A single electron far outside a closed core sees a net charge of one, and its levels are hydrogenic apart
          from a quantum defect <InlineMath math="\delta_\ell," /> largest for penetrating s orbitals:
        </p>
        <BlockMath math="E_{n\ell}\approx-\frac{hcR}{(n-\delta_\ell)^2}" />
      </>
    );
  }
  return (
    <>
      <h1>The hydrogen spectrum</h1>
      <h2>Rydberg formula</h2>
      <p>
        A photon emitted in <InlineMath math="n_2\to n_1" /> carries away <InlineMath math="E_{n_2}-E_{n_1}." />{' '}
        With <InlineMath math="E_n=-hcR_\mathrm{H}/n^2," />
      </p>
      <BlockMath math="\frac1\lambda=R_\mathrm{H}\left(\frac{1}{n_1^2}-\frac{1}{n_2^2}\right)" />
      <BlockMath math="R_\mathrm{H}=\frac{\mu}{m_e}R_\infty=1.096776\times10^{7}\ \mathrm{m^{-1}}" />
      <p>
        These are vacuum wavelengths. Tables usually give air values above 200 nm, about 0.03% shorter:
        Hα is 656.47 nm in vacuum and 656.28 nm in air.
      </p>
      <p>
        The formula is exact for the nonrelativistic Schrödinger equation. Real lines are also split by fine structure,
        by about 0.016 nm for Hα.
      </p>

      <h2>Selection rules (E1)</h2>
      <p>
        The rate depends on <InlineMath math="\langle n'\ell'm'|\mathbf r|n\ell m\rangle." /> The position operator is a
        rank-1 tensor with odd parity, so by the Wigner–Eckart theorem
      </p>
      <BlockMath math="\Delta\ell=\pm1,\qquad\Delta m=0,\pm1" />
      <p>There is no rule for <InlineMath math="\Delta n." /></p>

      <h2>Transition rates</h2>
      <p>
        Fermi’s golden rule, averaged over initial and summed over final <InlineMath math="m," /> gives the
        Einstein coefficient
      </p>
      <BlockMath math="A=\frac{4\alpha\,\omega^3}{3c^2}\,\frac{\max(\ell,\ell')}{2\ell+1}\left|\int_0^\infty\!R_{n'\ell'}R_{n\ell}\,r^3dr\right|^2" />
      <p>
        An excited state decays with lifetime <InlineMath math="\tau=1/\sum A." /> For <InlineMath math="2p" /> that is 1.60 ns.
        The <InlineMath math="2s" /> state has no allowed decay and lives about 0.12 s, emitting two photons.
      </p>

      <h2>Series</h2>
      <p>
        Lines ending on the same <InlineMath math="n_1" /> form a series that converges on its
        limit <InlineMath math="\lambda_\infty=n_1^2/R_\mathrm{H}{:}" /> 91.18 nm for Lyman and 364.7 nm for Balmer. Shorter
        wavelengths ionize the atom from that level.
      </p>
    </>
  );
}
