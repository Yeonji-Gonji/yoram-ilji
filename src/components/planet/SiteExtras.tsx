'use client';

/**
 * 구역 건물마다 따로 움직이는 것들: 도는 동전, 크레인, 뜬 전시물, 수영하는 사람, 떠다니는 책, 종이비행기, 갈매기.
 *
 * 건물 기준 좌표(바닥이 y = 0, 정면이 +z)에 놓이고, 지금 보는 구역에서는 조금 더 빨리 움직입니다.
 */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group, Material, Mesh } from 'three';
import {
  buildBook,
  buildCoin,
  buildCraneArm,
  buildCraneCable,
  buildCraneLoad,
  buildDuck,
  buildExhibit,
  buildGem,
  buildGull,
  buildHalo,
  buildPaperPlane,
  buildSwimmer,
  buildSwimmerArms,
  CRANE_PIVOT,
  CRANE_REACH,
  PALETTE,
} from './kit';
import type { SiteKind } from './world';

export interface ExtrasProps {
  active: boolean;
  /** 움직임 줄이기 설정이 켜져 있으면 참 */
  calm: boolean;
  materials: { solid: Material; glow: Material };
}

/** 건물마다 따로 흐르는 시간. 지금 보는 구역에서는 빨라지고 움직임 줄이기에서는 느려집니다. */
function useTempo(active: boolean, calm: boolean) {
  const tempo = useRef({ time: 0, rate: 1 });
  useFrame((_, delta) => {
    const want = calm ? 0.3 : active ? 1.7 : 1;
    const step = Math.min(delta, 0.05);
    tempo.current.rate += (want - tempo.current.rate) * (1 - Math.exp(-step * 4));
    tempo.current.time += step * tempo.current.rate;
  });
  return tempo;
}

function ShopCoin({ active, calm, materials }: ExtrasProps) {
  const geometry = useMemo(buildCoin, []);
  const ref = useRef<Mesh>(null);
  const tempo = useTempo(active, calm);
  useFrame(() => {
    if (!ref.current) return;
    const t = tempo.current.time;
    ref.current.rotation.y = t * 1.6;
    ref.current.position.y = 0.366 + Math.sin(t * 2.2) * 0.008;
  });
  return (
    <mesh ref={ref} geometry={geometry} material={materials.solid} position={[0, 0.366, 0.09]} castShadow />
  );
}

/** 블록을 들어 옮기는 크레인. 블록 더미 위와 바깥을 오갑니다. */
function Crane({ active, calm, materials }: ExtrasProps) {
  const arm = useMemo(buildCraneArm, []);
  const cable = useMemo(buildCraneCable, []);
  const load = useMemo(buildCraneLoad, []);
  const armRef = useRef<Group>(null);
  const cableRef = useRef<Mesh>(null);
  const loadRef = useRef<Mesh>(null);
  const tempo = useTempo(active, calm);
  useFrame(() => {
    if (!armRef.current || !cableRef.current || !loadRef.current) return;
    const u = (tempo.current.time * 0.11) % 1;
    const swing = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
    const drop = 0.5 + 0.5 * Math.cos(u * Math.PI * 4);
    const length = 0.03 + drop * (0.06 + swing * 0.24);
    armRef.current.rotation.y = 0.2126 + swing * 1.05;
    cableRef.current.scale.y = length;
    loadRef.current.position.y = -length;
    loadRef.current.rotation.y = 0.4 + swing * 0.9;
  });
  return (
    <group ref={armRef} position={CRANE_PIVOT}>
      <mesh geometry={arm} material={materials.solid} castShadow />
      <group position={[-CRANE_REACH, -0.02, 0]}>
        <mesh ref={cableRef} geometry={cable} material={materials.solid} />
        <mesh ref={loadRef} geometry={load} material={materials.solid} castShadow />
      </group>
    </group>
  );
}

function DomeExhibits({ active, calm, materials }: ExtrasProps) {
  const gem = useMemo(buildGem, []);
  const halo = useMemo(buildHalo, []);
  const orb = useMemo(() => buildExhibit(0), []);
  const pyramid = useMemo(() => buildExhibit(1), []);
  const gemRef = useRef<Mesh>(null);
  const haloRef = useRef<Mesh>(null);
  const orbRef = useRef<Mesh>(null);
  const pyramidRef = useRef<Mesh>(null);
  const tempo = useTempo(active, calm);
  useFrame(() => {
    const t = tempo.current.time;
    if (gemRef.current) {
      gemRef.current.rotation.y = t * 1.1;
      gemRef.current.position.y = 0.33 + Math.sin(t * 1.7) * 0.012;
    }
    if (haloRef.current) {
      haloRef.current.rotation.set(0.5 + Math.sin(t * 0.6) * 0.25, t * 0.8, 0.3);
      haloRef.current.position.y = 0.33 + Math.sin(t * 1.7) * 0.012;
    }
    if (orbRef.current) {
      orbRef.current.rotation.y = t * 0.9;
      orbRef.current.position.y = 0.108 + Math.sin(t * 2 + 1) * 0.008;
    }
    if (pyramidRef.current) {
      pyramidRef.current.rotation.y = -t * 0.9;
      pyramidRef.current.position.y = 0.098 + Math.sin(t * 2) * 0.008;
    }
  });
  return (
    <>
      <mesh ref={gemRef} geometry={gem} material={materials.glow} position={[0, 0.33, -0.02]} />
      <mesh ref={haloRef} geometry={halo} material={materials.glow} position={[0, 0.33, -0.02]} />
      <mesh ref={orbRef} geometry={orb} material={materials.solid} position={[0.2, 0.108, 0.19]} castShadow />
      <mesh
        ref={pyramidRef}
        geometry={pyramid}
        material={materials.solid}
        position={[-0.2, 0.098, 0.2]}
        castShadow
      />
    </>
  );
}

/** 가운데 레인을 오가는 수영하는 사람과 물에 뜬 오리 장난감 */
function PoolLife({ active, calm, materials }: ExtrasProps) {
  const swimmer = useMemo(buildSwimmer, []);
  const arms = useMemo(buildSwimmerArms, []);
  const duck = useMemo(buildDuck, []);
  const swimmerRef = useRef<Group>(null);
  const armsRef = useRef<Mesh>(null);
  const duckRef = useRef<Mesh>(null);
  const tempo = useTempo(active, calm);
  useFrame(() => {
    const t = tempo.current.time;
    if (swimmerRef.current && armsRef.current) {
      const lap = (t * 0.17) % 2;
      const along = 0.5 - 0.5 * Math.cos(Math.PI * lap);
      swimmerRef.current.position.set(-0.185 + along * 0.275, 0.045 + Math.sin(t * 9) * 0.0015, 0.04);
      swimmerRef.current.rotation.y = lap < 1 ? 0 : Math.PI;
      armsRef.current.rotation.z = -t * 6.5;
    }
    if (duckRef.current) {
      duckRef.current.position.set(
        -0.06 + Math.sin(t * 0.31) * 0.09,
        0.046 + Math.sin(t * 2.1) * 0.002,
        0.112 + Math.cos(t * 0.23) * 0.012,
      );
      duckRef.current.rotation.set(Math.sin(t * 2.1) * 0.08, t * 0.22, 0);
    }
  });
  return (
    <>
      <group ref={swimmerRef} position={[-0.185, 0.045, 0.04]}>
        <mesh geometry={swimmer} material={materials.solid} />
        <mesh ref={armsRef} geometry={arms} material={materials.solid} position={[0.004, 0.003, 0]} />
      </group>
      <mesh ref={duckRef} geometry={duck} material={materials.solid} position={[-0.06, 0.046, 0.112]} />
    </>
  );
}

const BOOK_COLORS = [PALETTE.red, PALETTE.teal, PALETTE.yellow];

function FlyingBooks({ active, calm, materials }: ExtrasProps) {
  const books = useMemo(() => BOOK_COLORS.map(buildBook), []);
  const refs = useRef<Array<Mesh | null>>([]);
  const tempo = useTempo(active, calm);
  useFrame(() => {
    const t = tempo.current.time;
    refs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const a = t * 0.45 + (i / BOOK_COLORS.length) * Math.PI * 2;
      mesh.position.set(Math.sin(a) * 0.17, 0.44 + Math.sin(t * 1.3 + i * 2.1) * 0.03, Math.cos(a) * 0.17);
      mesh.rotation.set(Math.sin(t * 0.9 + i) * 0.5, a + Math.PI / 2, 0.4);
    });
  });
  return (
    <>
      {books.map((geometry, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            refs.current[i] = mesh;
          }}
          geometry={geometry}
          material={materials.solid}
          castShadow
        />
      ))}
    </>
  );
}

function PaperPlane({ active, calm, materials }: ExtrasProps) {
  const geometry = useMemo(buildPaperPlane, []);
  const ref = useRef<Mesh>(null);
  const tempo = useTempo(active, calm);
  useFrame(() => {
    if (!ref.current) return;
    const t = tempo.current.time;
    const a = t * 0.8;
    ref.current.position.set(Math.cos(a) * 0.3, 0.44 + Math.sin(t * 1.5) * 0.045, Math.sin(a) * 0.3);
    ref.current.rotation.set(-Math.cos(t * 1.5) * 0.22, -a, -0.38);
  });
  return (
    <mesh ref={ref} geometry={geometry} material={materials.solid} rotation-order="YXZ" castShadow />
  );
}

const GULLS = [
  { radius: 0.22, height: 0.63, speed: 0.55, phase: 0 },
  { radius: 0.29, height: 0.7, speed: 0.46, phase: 2.2 },
  { radius: 0.17, height: 0.76, speed: -0.6, phase: 4.1 },
];

/** 등대 둘레를 도는 갈매기 */
function Gulls({ active, calm, materials }: ExtrasProps) {
  const geometry = useMemo(buildGull, []);
  const refs = useRef<Array<Mesh | null>>([]);
  const tempo = useTempo(active, calm);
  useFrame(() => {
    const t = tempo.current.time;
    refs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const gull = GULLS[i];
      const a = t * gull.speed + gull.phase;
      mesh.position.set(
        Math.cos(a) * gull.radius,
        gull.height + Math.sin(t * 0.8 + i * 1.7) * 0.02,
        Math.sin(a) * gull.radius,
      );
      mesh.rotation.set(0, gull.speed > 0 ? -a : Math.PI - a, gull.speed > 0 ? -0.3 : 0.3);
      mesh.scale.y = 0.2 + (0.5 + 0.5 * Math.sin(t * 8 + i * 2)) * 1.6;
    });
  });
  return (
    <group>
      {GULLS.map((_, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            refs.current[i] = mesh;
          }}
          geometry={geometry}
          material={materials.solid}
          rotation-order="YXZ"
        />
      ))}
    </group>
  );
}

export default function SiteExtras({ kind, ...props }: ExtrasProps & { kind: SiteKind }) {
  switch (kind) {
    case 'lighthouse':
      return <Gulls {...props} />;
    case 'shop':
      return <ShopCoin {...props} />;
    case 'blocks':
      return <Crane {...props} />;
    case 'dome':
      return <DomeExhibits {...props} />;
    case 'pool':
      return <PoolLife {...props} />;
    case 'library':
      return <FlyingBooks {...props} />;
    case 'post':
      return <PaperPlane {...props} />;
    default:
      return null;
  }
}
