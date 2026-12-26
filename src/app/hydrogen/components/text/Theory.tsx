import { BlockMath, InlineMath } from 'react-katex';

export default function Theory() {
  return (
    <>
      <h1>The hydrogen atom</h1>

      <h2>Hamiltonian</h2>
      <p>
        After separating out the center of mass, the relative coordinate obeys the time-independent Schrödinger
        equation with reduced mass <InlineMath math="\mu=m_eM/(m_e+M){:}" />
      </p>
      <BlockMath math="\left[-\frac{\hbar^2}{2\mu}\nabla^2-\frac{Ze^2}{4\pi\epsilon_0 r}\right]\psi=E\,\psi" />
      <p>
        <InlineMath math="H," /> <InlineMath math="L^2" /> and <InlineMath math="L_z" /> commute, so they share
        eigenstates <InlineMath math="|n,\ell,m\rangle." />
      </p>

      <h2>Separation of variables</h2>
      <p>
        In spherical coordinates all the angular dependence of the Laplacian is in <InlineMath math="L^2{:}" />
      </p>
      <BlockMath math="\nabla^2=\frac{1}{r^2}\frac{\partial}{\partial r}\left(r^2\frac{\partial}{\partial r}\right)-\frac{L^2}{\hbar^2r^2}" />
      <BlockMath math="L^2=-\hbar^2\left[\frac{1}{\sin\theta}\frac{\partial}{\partial\theta}\left(\sin\theta\frac{\partial}{\partial\theta}\right)+\frac{1}{\sin^2\theta}\frac{\partial^2}{\partial\phi^2}\right]" />
      <p>
        Put <InlineMath math="\psi=R(r)\,Y(\theta,\phi)" /> in and divide by <InlineMath math="RY." /> One side depends
        only on <InlineMath math="r," /> the other only on angles, so both equal a constant, <InlineMath math="\ell(\ell+1){:}" />
      </p>
      <BlockMath math="\frac{1}{R}\frac{d}{dr}\left(r^2\frac{dR}{dr}\right)-\frac{2\mu r^2}{\hbar^2}\bigl[V(r)-E\bigr]=\frac{L^2Y}{\hbar^2\,Y}=\ell(\ell+1)" />

      <h2>Radial equation</h2>
      <p>With <InlineMath math="u=rR" /> it becomes a one-dimensional problem with a centrifugal barrier:</p>
      <BlockMath math="-\frac{\hbar^2}{2\mu}\frac{d^2u}{dr^2}+\underbrace{\left[-\frac{Ze^2}{4\pi\epsilon_0r}+\frac{\hbar^2\ell(\ell+1)}{2\mu r^2}\right]}_{V_\mathrm{eff}(r)}u=E\,u" />
      <p>
        <InlineMath math="u\sim r^{\ell+1}" /> at the origin and <InlineMath math="u\sim e^{-Zr/na_0}" /> at infinity.
        Taking those out leaves a power series with
      </p>
      <BlockMath math="c_{j+1}=\frac{j+\ell+1-n}{(j+1)(j+2\ell+2)}\,c_j,\qquad\rho=\frac{2Zr}{na_0}" />
      <p>
        It must stop for <InlineMath math="\psi" /> to be normalizable, which happens only for
        integer <InlineMath math="n\ge\ell+1." /> That quantizes the energy:
      </p>
      <BlockMath math="E_n=-\frac{\mu}{2\hbar^2}\left(\frac{Ze^2}{4\pi\epsilon_0}\right)^2\frac{1}{n^2}=-\frac{Z^2}{n^2}\,hcR_\infty\frac{\mu}{m_e}" />
      <p>For hydrogen this is <InlineMath math="-13.598\ \mathrm{eV}/n^2." /> The series are the associated Laguerre polynomials:</p>
      <BlockMath math="R_{n\ell}=\sqrt{\left(\frac{2Z}{na_0}\right)^3\frac{(n-\ell-1)!}{2n\,(n+\ell)!}}\;e^{-\rho/2}\rho^\ell L_{n-\ell-1}^{2\ell+1}(\rho)" />
      <BlockMath math="L_p^q(x)=\sum_{k=0}^{p}\frac{(-1)^k}{k!}\binom{p+q}{p-k}x^k" />
      <p>
        <strong>Check your textbook’s convention.</strong> Some define <InlineMath math="L_p^q" /> larger
        by <InlineMath math="(p+q)!," /> and then <InlineMath math="[(n+\ell)!]^3" /> appears in the normalization.
        The wavefunctions are the same. Strictly, <InlineMath math="a_0" /> here should
        be <InlineMath math="a_0m_e/\mu," /> 0.05% larger for hydrogen.
      </p>

      <h2>Angular equation</h2>
      <BlockMath math="Y_\ell^m=\sqrt{\frac{2\ell+1}{4\pi}\frac{(\ell-m)!}{(\ell+m)!}}\;P_\ell^m(\cos\theta)\,e^{im\phi}" />
      <BlockMath math="P_\ell^m(x)=\frac{(-1)^m}{2^\ell\ell!}(1-x^2)^{m/2}\frac{d^{\ell+m}}{dx^{\ell+m}}(x^2-1)^\ell" />
      <p>
        The factor <InlineMath math="(-1)^m" /> is the Condon–Shortley phase. With it,
      </p>
      <BlockMath math="Y_\ell^{-m}=(-1)^m\,(Y_\ell^m)^*" />

      <h2>Real orbitals</h2>
      <p>
        <InlineMath math="p_x," /> <InlineMath math="d_{xy}" /> and the rest are
        combinations of <InlineMath math="\pm m," /> for <InlineMath math="m>0{:}" />
      </p>
      <BlockMath math="\begin{aligned}Y_{\cos m\phi}&=\tfrac{1}{\sqrt2}\left[Y_\ell^{-m}+(-1)^mY_\ell^m\right]\\Y_{\sin m\phi}&=\tfrac{i}{\sqrt2}\left[Y_\ell^{-m}-(-1)^mY_\ell^m\right]\end{aligned}" />
      <p>
        So <InlineMath math="p_x" /> is not the <InlineMath math="m=1" /> state: it is an equal mixture
        of <InlineMath math="m=\pm1" /> with <InlineMath math="\langle L_z\rangle=0." />
      </p>

      <h2>Degeneracy</h2>
      <p>
        <InlineMath math="E_n" /> does not depend on <InlineMath math="m" /> because of rotational symmetry. That it does
        not depend on <InlineMath math="\ell" /> either is special to <InlineMath math="1/r{:}" /> the Runge–Lenz vector
      </p>
      <BlockMath math="\mathbf A=\frac{1}{2\mu}(\mathbf p\times\mathbf L-\mathbf L\times\mathbf p)-\frac{Ze^2}{4\pi\epsilon_0}\,\hat{\mathbf r}" />
      <p>
        is also conserved, and enlarges the symmetry of the bound states from SO(3) to SO(4). Each level
        holds <InlineMath math="\sum_{\ell=0}^{n-1}(2\ell+1)=n^2" /> states, or <InlineMath math="2n^2" /> with spin.
      </p>

      <h2>Expectation values</h2>
      <BlockMath math="\begin{aligned}\langle r\rangle&=\tfrac{a_0}{2Z}\left[3n^2-\ell(\ell+1)\right]\\\langle r^2\rangle&=\tfrac{a_0^2n^2}{2Z^2}\left[5n^2+1-3\ell(\ell+1)\right]\\\langle r^{-1}\rangle&=\tfrac{Z}{a_0n^2}\\\langle r^{-2}\rangle&=\tfrac{Z^2}{a_0^2n^3(\ell+1/2)}\\\langle r^{-3}\rangle&=\tfrac{Z^3}{a_0^3n^3\ell(\ell+1/2)(\ell+1)}\end{aligned}" />
      <p>The virial theorem gives <InlineMath math="\langle T\rangle=-E_n" /> and <InlineMath math="\langle V\rangle=2E_n." /></p>

      <h2>Beyond this model</h2>
      <p>
        Relativistic kinetic energy, spin–orbit coupling and the Darwin term together give the fine structure,
        with <InlineMath math="j=\ell\pm\tfrac12{:}" />
      </p>
      <BlockMath math="\Delta E_{nj}=E_n\frac{(Z\alpha)^2}{n^2}\left(\frac{n}{j+1/2}-\frac34\right)" />
      <p>
        Levels with equal <InlineMath math="j" /> stay degenerate until quantum electrodynamics splits them. The Lamb shift
        between <InlineMath math="2\,{}^2S_{1/2}" /> and <InlineMath math="2\,{}^2P_{1/2}" /> is about 1058 MHz. Hyperfine
        coupling to the proton spin splits <InlineMath math="1s" /> by 1420 MHz, the 21 cm line.
      </p>

      <h2>Other atoms</h2>
      <p>
        With more than one electron there is no closed-form solution. For elements past hydrogen this page
        draws hydrogenic orbitals with an effective charge <InlineMath math="Z_\mathrm{eff}=Z-\sigma_\mathrm{s}," /> where the
        screening <InlineMath math="\sigma_\mathrm{s}" /> comes from Slater’s rules (J. C. Slater, <em>Phys. Rev.</em> 36, 57, 1930).
        Energies of occupied orbitals use his effective quantum number <InlineMath math="n^*," /> which is 3.7
        for <InlineMath math="n=4;" /> the <InlineMath math="V_\mathrm{eff}" /> plot and orbitals that are empty in
        the ground state use <InlineMath math="n" /> itself. Expect the right trends, not Hartree–Fock accuracy.
      </p>
    </>
  );
}
