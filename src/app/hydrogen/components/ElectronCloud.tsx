'use client'
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { InlineMath } from 'react-katex';
import * as THREE from 'three';
import type { ElementData } from '../data/elements';
import { BOHR_RADIUS_ANGSTROM } from '../utils/constants';
import {
  distinctSurfaces, orbitalLatex, orbitalLetter, orbitalText, radialQuantile, subscriptLatex, type Basis,
  type QuantumState, type Selection,
} from '../utils/hydrogenic';
import {
  buildOrbitalSurface, cutawayWedge, densityThreshold, phaseOf, type OrbitalSurface,
} from '../utils/orbitalMesh';
import { orbitalColor, phaseToRgb } from '../utils/phase';
import { effectiveNuclearCharge } from '../utils/slater';
import { isCutaway, isPhaseColored, lowerOrbitals, type CloudView } from './OrbitalControls';

// Every orbital is scaled to about this radius, so camera, lights and nucleus stay fixed from
// 1s to n = 10 and for any Z; the scale bar carries the real size.
const SCENE_RADIUS = 4;
const FOV = 34;
const AXIS_LENGTH = SCENE_RADIUS * 1.5;
// Azimuth (about the orbital's z axis) the camera starts from, which the cutaway opens towards.
const VIEW_AZIMUTH = 0.75;
const VIEW_ELEVATION = 0.42;
// Neutral, so it can't be mistaken for a phase or for one of several m.
const COMPARE_COLOR = '#eef2fa';
const BACKGROUND = '#04080f';

type ColorAt = (phase: number, color: THREE.Color) => THREE.Color;

function bufferGeometry(positions: Float32Array, indices: Uint32Array, colors: Float32Array): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

function surfaceGeometry(surface: OrbitalSurface, colorAt: ColorAt): THREE.BufferGeometry {
  const colors = new Float32Array(surface.positions.length);
  const color = new THREE.Color();
  surface.phases.forEach((p, i) => colorAt(p, color).toArray(colors, 3 * i));
  const geometry = bufferGeometry(surface.positions, surface.indices, colors);
  geometry.setAttribute('normal', new THREE.BufferAttribute(surface.normals, 3));
  return geometry;
}

// The flat cut faces, brighter where |ψ| is larger so the inner structure shows. The scale is
// logarithmic from the surface's level to the peak, or an s orbital's cusp would darken the rest.
function capGeometry({ caps }: OrbitalSurface, m: number, basis: Basis, colorAt: ColorAt): THREE.BufferGeometry {
  const magnitudes = caps.amplitude.map(Math.abs);
  const peak = magnitudes.reduce((max, a) => Math.max(max, a), 0);
  const level = magnitudes.reduce((min, a) => Math.min(min, a), peak);
  const decades = Math.log(peak / level) || 1;
  const colors = new Float32Array(caps.positions.length);
  const color = new THREE.Color();
  caps.amplitude.forEach((a, i) => {
    colorAt(phaseOf(m, basis, caps.azimuths[i], a), color)
      .multiplyScalar(0.45 + 0.55 * (Math.log(magnitudes[i] / level) / decades)).toArray(colors, 3 * i);
  });
  return bufferGeometry(caps.positions, caps.indices, colors);
}

function useDisposable<T extends { dispose: () => void }>(items: T[]) {
  useEffect(() => () => items.forEach(item => item.dispose()), [items]);
}

type OrbitalSolidProps = {
  state: QuantumState;
  basis: Basis;
  probability: number;
  wedge: [number, number] | null;
  // null = color by phase.
  color: string | null;
  translucent?: boolean;
  // All cut faces share the same two half-planes; higher layers are drawn over lower ones.
  layer: number;
  scale?: number;
};

// One orbital: its surface and, when cut, the faces that close it. Each keeps its own mesh, so
// adding or removing an m only builds that one.
function OrbitalSolid({ state, basis, probability, wedge, color, translucent = false, layer, scale = 1 }: OrbitalSolidProps) {
  const { n, l, m } = state;
  const [from, to] = wedge ?? [null, null];
  const surface = useMemo(() => {
    const s = { n, l, m };
    const kept: [number, number] | undefined = from === null || to === null ? undefined : [to, from + 2 * Math.PI];
    return buildOrbitalSurface(s, basis, densityThreshold(s, basis, probability), kept);
  }, [n, l, m, basis, probability, from, to]);
  const geometries = useMemo(() => {
    const plain = color === null ? null : new THREE.Color(color);
    const colorAt: ColorAt = (phase, out) => (plain ? out.copy(plain) : out.setRGB(...phaseToRgb(phase), THREE.SRGBColorSpace));
    return [surfaceGeometry(surface, colorAt), capGeometry(surface, m, basis, colorAt)];
  }, [surface, color, m, basis]);
  useDisposable(geometries);

  return (
    <group scale={scale}>
      <mesh geometry={geometries[0]}>
        {/* The key swaps the material when it switches between opaque and transparent. */}
        <meshStandardMaterial key={String(translucent)} vertexColors roughness={0.42} metalness={0} side={THREE.DoubleSide}
          transparent={translucent} opacity={translucent ? 0.34 : 1} depthWrite={!translucent} />
      </mesh>
      {wedge && (
        <mesh geometry={geometries[1]}>
          <meshBasicMaterial vertexColors side={THREE.DoubleSide}
            polygonOffset polygonOffsetFactor={-layer} polygonOffsetUnits={-4 * layer} />
        </mesh>
      )}
    </group>
  );
}

// Frames the orbital whatever the panel's shape, and keeps a light over the viewer's shoulder
// so the shading reads from every side.
function CameraRig({ onPixelsPerUnit }: { onPixelsPerUnit: (px: number) => void }) {
  const { camera, size, invalidate } = useThree();
  const light = useRef<THREE.DirectionalLight>(null);
  const last = useRef(0);
  const aspect = size.width / Math.max(1, size.height);

  useEffect(() => {
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * Math.min(1, aspect);
    const distance = (SCENE_RADIUS * 1.42) / half;
    // The scene group maps the orbital's z axis to three's y (up).
    camera.position.set(
      distance * Math.cos(VIEW_ELEVATION) * Math.cos(VIEW_AZIMUTH),
      distance * Math.sin(VIEW_ELEVATION),
      -distance * Math.cos(VIEW_ELEVATION) * Math.sin(VIEW_AZIMUTH),
    );
    camera.lookAt(0, 0, 0);
    invalidate();
  }, [camera, aspect, invalidate]);

  useFrame(() => {
    light.current?.position.copy(camera.position)
      .addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), 7)
      .addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), -5);
    const px = size.height / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * camera.position.length());
    if (Math.abs(px - last.current) > 0.05) {
      last.current = px;
      onPixelsPerUnit(px);
    }
  });
  return <directionalLight ref={light} intensity={2.1} />;
}

function Axes() {
  const lines = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const a = AXIS_LENGTH;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-a, 0, 0, a, 0, 0, 0, -a, 0, 0, a, 0, 0, 0, -a, 0, 0, a], 3));
    return [geometry];
  }, []);
  useDisposable(lines);
  const ends: [string, [number, number, number]][] = [
    ['x', [AXIS_LENGTH, 0, 0]], ['y', [0, AXIS_LENGTH, 0]], ['z', [0, 0, AXIS_LENGTH]],
  ];
  return (
    <>
      <lineSegments geometry={lines[0]}>
        <lineBasicMaterial color="#8fa6cc" transparent opacity={0.38} />
      </lineSegments>
      {ends.map(([name, position]) => (
        <Html key={name} position={position} center zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
          <span className="axisLabel">{name}</span>
        </Html>
      ))}
    </>
  );
}

// 1, 2 or 5 × 10^k, the largest that fits in `max`.
function niceLength(max: number): number {
  const mag = 10 ** Math.floor(Math.log10(max));
  return ([5, 2, 1].find(v => v * mag <= max) ?? 1) * mag;
}
const trimmed = (v: number) => Number(v.toPrecision(3)).toString();

function ScaleBar({ pixelsPerBohr }: { pixelsPerBohr: number }) {
  if (!(pixelsPerBohr > 0)) return null;
  const length = niceLength(130 / pixelsPerBohr);
  return (
    <div className="scaleBar">
      <i style={{ width: length * pixelsPerBohr }} />
      <span>{trimmed(length)} a₀ = {trimmed(length * BOHR_RADIUS_ANGSTROM)} Å</span>
    </div>
  );
}

// The state in Dirac notation. Real orbitals are the combinations of |±m⟩ that phiFunction uses.
function ketLatex({ n, l, m }: QuantumState, basis: Basis): string {
  const ket = (v: number) => `|${n},${l},${v > 0 ? `{+}${v}` : v < 0 ? `{-}${-v}` : 0}\\rangle`;
  if (basis === 'complex' || m === 0) return ket(m);
  const am = Math.abs(m);
  const evenPlus = am % 2 === 0;
  return m > 0
    ? `\\tfrac{1}{\\sqrt2}\\left(${ket(-am)}${evenPlus ? '+' : '-'}${ket(am)}\\right)`
    : `\\tfrac{i}{\\sqrt2}\\left(${ket(-am)}${evenPlus ? '-' : '+'}${ket(am)}\\right)`;
}

const signedText = (m: number) => (m > 0 ? `+${m}` : m < 0 ? `−${-m}` : '0');

type LabelProps = {
  selection: Selection;
  onPrimary: (m: number) => void;
  basis: Basis;
  view: CloudView;
  symbol: string;
  lower: QuantumState[];
};

// What is on screen, in orbital notation. With several m, each gets a chip; picking one brings
// its cut faces to the front and points the equations and plots at it.
function OrbitalLabel({ selection, onPrimary, basis, view, symbol, lower }: LabelProps) {
  const { n, l, m, ms } = selection;
  const several = ms.length > 1;
  const phase = isPhaseColored(view, selection);
  const radial = n - l - 1;
  const angular = basis === 'complex' ? l - Math.abs(m) : l;
  const alias = basis === 'complex' && m === 0 && l > 0 ? `=${orbitalLatex(selection, 'real')}` : '';
  const subshell = `${n}\\mathrm{${orbitalLetter(l)}}`;
  // Up to a full f subshell the orbitals' own names fit; beyond that, just m.
  const named = ms.length <= 7;
  const pairs = basis === 'complex' ? ms.filter(v => v > 0 && ms.includes(-v)) : [];
  const names = ms.map(v => orbitalText({ n, l, m: v }, basis)).join(', ');
  return (
    <div className="orbitalLabel">
      <p className="srOnly" role="status">{symbol} {names} orbital{several ? 's' : ''}</p>
      <div className="orbitalName"><InlineMath math={several ? subshell : orbitalLatex(selection, basis) + alias} /></div>
      {several ? (
        <div className="orbitalChips" role="group" aria-label="Orbital described by the equations and plots">
          {ms.map(v => (
            <button key={v} type="button" aria-pressed={v === m} aria-label={`Describe ${orbitalText({ n, l, m: v }, basis)}`}
              title={orbitalText({ n, l, m: v }, basis)}
              onClick={() => onPrimary(v)}>
              {!phase && <i style={{ background: orbitalColor(v, basis) }} />}
              {named ? <InlineMath math={subscriptLatex(l, v, basis)} /> : signedText(v)}
            </button>
          ))}
        </div>
      ) : <div className="orbitalKet"><InlineMath math={ketLatex(selection, basis)} /></div>}
      <div className="orbitalMeta">
        {several && basis === 'complex'
          ? <>{radial} radial + ℓ − |m| angular nodes each</>
          : <>{radial} radial + {angular} angular node{radial + angular === 1 ? '' : 's'}{several ? ' each' : ''}</>}
        <br />{(view.probability * 100).toFixed(0)}% of {several ? 'each ' : ''}|ψ|² inside
        {lower.length > 0 && (
          <><br /><i style={{ background: COMPARE_COLOR }} />
            <InlineMath math={lower.length === 1 ? orbitalLatex(lower[0], basis) : `${lower[0].n}\\mathrm{${orbitalLetter(lower[0].l)}}`} /> below</>
        )}
        {pairs.length > 0 && (
          <><br />{pairs.length > 1
            ? '±m have the same |ψ|²: one surface per pair'
            : `m = ±${pairs[0]}: same |ψ|², one surface${phase ? ` (phase of ${signedText(m === -pairs[0] ? m : pairs[0])})` : ''}`}</>
        )}
      </div>
    </div>
  );
}

type Props = {
  selection: Selection;
  onPrimary: (m: number) => void;
  basis: Basis;
  view: CloudView;
  element: ElementData;
  zEff: number;
};

export default function ElectronCloud({ selection, onPrimary, basis, view, element, zEff }: Props) {
  const { n, l, m, ms } = selection;
  // Keeps the slider responsive while a heavier surface is rebuilt.
  const probability = useDeferredValue(view.probability);
  const surfaces = distinctSurfaces(ms, basis, m);
  const lower = view.compare ? lowerOrbitals(selection, basis) : [];
  const wedge = isCutaway(view, selection) ? cutawayWedge(ms, basis, VIEW_AZIMUTH) : null;
  const [pixelsPerUnit, setPixelsPerUnit] = useState(0);

  // Meshes are built for Z = 1; dividing by Z_eff gives a₀.
  const unitsPerBohrAtZ1 = useMemo(() => SCENE_RADIUS / radialQuantile(n, l, 0.95), [n, l]);
  const unitsPerBohr = unitsPerBohrAtZ1 * zEff;
  // The lower shell has its own screened charge but shares the scene's scale.
  const lowerScale = lower.length > 0
    ? unitsPerBohr / effectiveNuclearCharge(element.Z, element.configuration, lower[0].n, lower[0].l) : 1;
  const plainColor = (v: number) => orbitalColor(ms.length > 1 ? v : 0, basis);

  return (
    <div className="hydrogenCloudRoot">
      <OrbitalLabel selection={selection} onPrimary={onPrimary} basis={basis} view={view} symbol={element.symbol} lower={lower} />
      <ScaleBar pixelsPerBohr={pixelsPerUnit * unitsPerBohr} />

      <Canvas flat frameloop="demand" dpr={[1, 2]} camera={{ fov: FOV, near: 0.1, far: 200, position: [14, 8, -13] }}
        gl={{ antialias: true }} onCreated={({ gl }) => gl.setClearColor(new THREE.Color(BACKGROUND), 1)}>
        <CameraRig onPixelsPerUnit={setPixelsPerUnit} />
        <OrbitControls makeDefault enablePan={false} enableDamping dampingFactor={0.1}
          minDistance={SCENE_RADIUS * 1.2} maxDistance={SCENE_RADIUS * 14} />
        <ambientLight intensity={0.95} />

        {/* Physics convention: the quantization axis z points up. */}
        <group rotation={[-Math.PI / 2, 0, 0]}>
          <Axes />
          <mesh>
            <sphereGeometry args={[0.055, 20, 20]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          {surfaces.map((v, i) => (
            <OrbitalSolid key={v} state={{ n, l, m: v }} basis={basis} probability={probability} wedge={wedge}
              color={isPhaseColored(view, selection) ? null : plainColor(v)} translucent={lower.length > 0}
              layer={v === m ? surfaces.length : i} scale={unitsPerBohrAtZ1} />
          ))}
          {lower.map((state, i) => (
            <OrbitalSolid key={`lower${state.m}`} state={state} basis={basis} probability={probability} wedge={wedge}
              color={COMPARE_COLOR} layer={surfaces.length + 1 + i} scale={lowerScale} />
          ))}
        </group>
      </Canvas>
    </div>
  );
}
