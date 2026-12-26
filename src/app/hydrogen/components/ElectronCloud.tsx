'use client'
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { InlineMath } from 'react-katex';
import * as THREE from 'three';
import type { ElementData } from '../data/elements';
import { BOHR_RADIUS_ANGSTROM } from '../utils/constants';
import { orbitalLatex, orbitalText, radialQuantile, type Basis, type QuantumState } from '../utils/hydrogenic';
import {
  buildOrbitalSlice, buildOrbitalSurface, cutawayWedge, densityThreshold, phaseOf,
} from '../utils/orbitalMesh';
import { phaseToRgb } from '../utils/phase';
import { effectiveNuclearCharge } from '../utils/slater';
import { isCutaway, lowerOrbital, type CloudView } from './OrbitalControls';

// Every orbital is scaled to about this radius, so camera, lights and nucleus stay fixed from
// 1s to n = 10 and for any Z; the scale bar carries the real size.
const SCENE_RADIUS = 4;
const FOV = 34;
const AXIS_LENGTH = SCENE_RADIUS * 1.5;
// Azimuth (about the orbital's z axis) the camera starts from, which the cutaway opens towards.
const VIEW_AZIMUTH = 0.75;
const VIEW_ELEVATION = 0.42;
const PLAIN = new THREE.Color('#7db4ff');
const COMPARE = new THREE.Color('#ffc46b');
const BACKGROUND = '#04080f';

const linearColor = (rgb: [number, number, number]) => new THREE.Color().setRGB(...rgb, THREE.SRGBColorSpace);

function surfaceGeometry(
  state: QuantumState, basis: Basis, probability: number, wedge: [number, number] | null, colored: boolean,
): THREE.BufferGeometry {
  const iso = densityThreshold(state, basis, probability);
  const surface = buildOrbitalSurface(state, basis, iso, wedge ? [wedge[1], wedge[0] + 2 * Math.PI] : undefined);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(surface.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(surface.normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(surface.indices, 1));
  if (colored) {
    const colors = new Float32Array(surface.positions.length);
    const color = new THREE.Color();
    surface.phases.forEach((p, i) => color.setRGB(...phaseToRgb(p), THREE.SRGBColorSpace).toArray(colors, 3 * i));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return geometry;
}

// The two cut faces: |ψ| as brightness, solid inside the surface and fading out beyond it.
function sliceGeometry(
  state: QuantumState, basis: Basis, probability: number, phi: number, rMax: number, colored: boolean,
): THREE.BufferGeometry {
  const slice = buildOrbitalSlice(state, basis, phi, rMax);
  const level = Math.sqrt(densityThreshold(state, basis, probability));
  const peak = slice.amplitude.reduce((max, a) => Math.max(max, Math.abs(a)), 0);
  const plus = colored ? linearColor(phaseToRgb(phaseOf(state.m, basis, phi, 1))) : PLAIN;
  const minus = colored ? linearColor(phaseToRgb(phaseOf(state.m, basis, phi, -1))) : PLAIN;
  const colors = new Float32Array(slice.amplitude.length * 4);
  slice.amplitude.forEach((a, i) => {
    const c = a >= 0 ? plus : minus;
    const mag = Math.abs(a);
    const b = 0.24 + 0.76 * (mag / peak) ** 0.5;
    colors.set([c.r * b, c.g * b, c.b * b, Math.min(1, (mag / level) ** 2)], 4 * i);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(slice.positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geometry.setIndex(new THREE.BufferAttribute(slice.indices, 1));
  return geometry;
}

function useDisposable<T extends { dispose: () => void }>(items: T[]) {
  useEffect(() => () => items.forEach(item => item.dispose()), [items]);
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

function OrbitalLabel({ state, basis, view, symbol }: { state: QuantumState; basis: Basis; view: CloudView; symbol: string }) {
  const { n, l, m } = state;
  const radial = n - l - 1;
  const angular = basis === 'complex' ? l - Math.abs(m) : l;
  const alias = basis === 'complex' && m === 0 && l > 0 ? `=${orbitalLatex(state, 'real')}` : '';
  return (
    <div className="orbitalLabel" role="status" aria-label={`${symbol} ${orbitalText(state, basis)} orbital`}>
      <div className="orbitalName"><InlineMath math={orbitalLatex(state, basis) + alias} /></div>
      <div className="orbitalKet"><InlineMath math={ketLatex(state, basis)} /></div>
      <div className="orbitalMeta">
        {radial} radial + {angular} angular node{radial + angular === 1 ? '' : 's'}<br />
        {(view.probability * 100).toFixed(0)}% of |ψ|² inside
      </div>
    </div>
  );
}

type Props = {
  state: QuantumState;
  basis: Basis;
  view: CloudView;
  element: ElementData;
  zEff: number;
};

export default function ElectronCloud({ state, basis, view, element, zEff }: Props) {
  const { n, l, m } = state;
  // Keeps the slider responsive while a heavier surface is rebuilt.
  const probability = useDeferredValue(view.probability);
  const cutaway = isCutaway(view, state);
  const lower = view.compare ? lowerOrbital(state) : null;
  const [pixelsPerUnit, setPixelsPerUnit] = useState(0);

  // Meshes are built for Z = 1; dividing by Z_eff gives a₀.
  const unitsPerBohrAtZ1 = useMemo(() => SCENE_RADIUS / radialQuantile(n, l, 0.95), [n, l]);
  const unitsPerBohr = unitsPerBohrAtZ1 * zEff;

  const geometries = useMemo(() => {
    const s = { n, l, m };
    const wedge = cutaway ? cutawayWedge(m, basis, VIEW_AZIMUTH) : null;
    const rMax = (AXIS_LENGTH * 0.96) / unitsPerBohrAtZ1;
    return {
      surface: surfaceGeometry(s, basis, probability, wedge, view.phase),
      slices: wedge ? wedge.map(phi => sliceGeometry(s, basis, probability, phi, rMax, view.phase)) : [],
    };
  }, [n, l, m, basis, probability, cutaway, view.phase, unitsPerBohrAtZ1]);
  useDisposable(useMemo(() => [geometries.surface, ...geometries.slices], [geometries]));

  const lowerN = lower?.n, lowerL = lower?.l, lowerM = lower?.m;
  const lowerGeometry = useMemo(
    () => (lowerN === undefined || lowerL === undefined || lowerM === undefined ? []
      : [surfaceGeometry({ n: lowerN, l: lowerL, m: lowerM }, basis, probability, null, false)]),
    [lowerN, lowerL, lowerM, basis, probability],
  );
  useDisposable(lowerGeometry);
  // The lower orbital has its own screened charge but shares the scene's scale.
  const lowerScale = lower
    ? unitsPerBohr / effectiveNuclearCharge(element.Z, element.configuration, lower.n, lower.l) : 1;

  return (
    <div className="hydrogenCloudRoot">
      <OrbitalLabel state={state} basis={basis} view={view} symbol={element.symbol} />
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

          <group scale={unitsPerBohrAtZ1}>
            <mesh geometry={geometries.surface} renderOrder={1}>
              {/* The key swaps the material when it switches between opaque and transparent. */}
              <meshStandardMaterial
                key={`${view.phase}-${!!lower}`}
                vertexColors={view.phase}
                color={view.phase ? '#ffffff' : PLAIN}
                roughness={0.42}
                metalness={0}
                side={THREE.DoubleSide}
                transparent={!!lower}
                opacity={lower ? 0.34 : 1}
                depthWrite={!lower}
              />
            </mesh>
            {geometries.slices.map((geometry, i) => (
              <mesh key={i} geometry={geometry} renderOrder={2}>
                <meshBasicMaterial vertexColors transparent side={THREE.DoubleSide} depthWrite={false} />
              </mesh>
            ))}
          </group>

          {lowerGeometry.map(geometry => (
            <mesh key={geometry.uuid} geometry={geometry} scale={lowerScale}>
              <meshStandardMaterial color={COMPARE} roughness={0.5} side={THREE.DoubleSide} />
            </mesh>
          ))}
        </group>
      </Canvas>
    </div>
  );
}
