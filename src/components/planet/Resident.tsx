'use client';

/**
 * 행성 주민 캐릭터. 모델 파일 없이 기본 도형으로 조립하고, 걷기·손 흔들기·깜빡임은 코드로 움직입니다.
 *
 * 위치와 방향은 부모(PlanetScene)가 정하고, 이 컴포넌트는 motion 값만 보고 팔다리를 움직입니다.
 * 원점은 발바닥이고 정면은 +z 입니다.
 */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import {
  CapsuleGeometry,
  CylinderGeometry,
  LatheGeometry,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type Group,
  type Mesh,
} from 'three';
import { buildDinghy, PALETTE } from './kit';

export interface ResidentMotion {
  /** 걷는 빠르기 0 에서 1 */
  speed: number;
  onWater: boolean;
  /** 뛰기 시작한 시각(초). 없으면 -1 */
  hopStart: number;
  /** 손을 흔들기 시작한 시각(초). 없으면 -1 */
  waveStart: number;
}

export const RESIDENT_SCALE = 0.23;
export const HOP_SECONDS = 0.55;

const SKIN = '#FFE6CF';

function useMaterials() {
  return useMemo(() => {
    const make = (color: string, roughness = 0.78) =>
      new MeshStandardMaterial({ color, roughness, metalness: 0 });
    return {
      coat: make(PALETTE.yellow),
      skin: make(SKIN, 0.85),
      hat: make(PALETTE.coral),
      hatBrim: make(PALETTE.coralDark),
      navy: make(PALETTE.navy),
      pack: make(PALETTE.teal),
      white: make(PALETTE.white),
      cheek: make('#F59A8E', 0.9),
      eye: make('#1B1A2E', 0.35),
      boat: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    };
  }, []);
}

function useGeometries() {
  return useMemo(() => {
    // 판초처럼 아래로 퍼지는 몸통 옆모습
    // 아래에서 위로 적어야 면이 바깥을 향합니다.
    const profile = [
      [0, 0.165],
      [0.225, 0.165],
      [0.25, 0.185],
      [0.245, 0.23],
      [0.22, 0.38],
      [0.195, 0.53],
      [0.155, 0.64],
      [0.09, 0.685],
      [0, 0.69],
    ].map(([x, y]) => new Vector2(x, y));
    return {
      body: new LatheGeometry(profile, 22),
      head: new SphereGeometry(0.25, 24, 18),
      cap: new SphereGeometry(0.262, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.46),
      brim: new TorusGeometry(0.252, 0.032, 8, 24),
      pom: new SphereGeometry(0.075, 12, 10),
      eye: new SphereGeometry(0.032, 12, 10),
      cheek: new SphereGeometry(0.042, 12, 8),
      smile: new TorusGeometry(0.03, 0.0075, 6, 10, Math.PI),
      arm: new CapsuleGeometry(0.05, 0.16, 4, 10),
      hand: new SphereGeometry(0.056, 10, 8),
      leg: new CylinderGeometry(0.062, 0.058, 0.15, 10),
      boot: new SphereGeometry(0.085, 12, 8),
      pack: new CapsuleGeometry(0.1, 0.1, 4, 10),
      roll: new CylinderGeometry(0.05, 0.05, 0.24, 10),
      scarf: new TorusGeometry(0.128, 0.04, 8, 18),
      tail: new CapsuleGeometry(0.04, 0.12, 3, 8),
      dinghy: buildDinghy(),
    };
  }, []);
}

interface ResidentProps {
  rootRef: RefObject<Group | null>;
  motion: RefObject<ResidentMotion>;
  onClick?: () => void;
}

export default function Resident({ rootRef, motion, onClick }: ResidentProps) {
  const mat = useMaterials();
  const geo = useGeometries();

  const figure = useRef<Group>(null);
  const body = useRef<Group>(null);
  const head = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const legL = useRef<Group>(null);
  const legR = useRef<Group>(null);
  const eyeL = useRef<Mesh>(null);
  const eyeR = useRef<Mesh>(null);
  const boat = useRef<Group>(null);
  const phase = useRef(0);
  const water = useRef(0);
  const stride = useRef(0);

  useFrame(({ clock }, delta) => {
    const m = motion.current;
    if (!m || !figure.current || !body.current || !head.current) return;
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);

    water.current += ((m.onWater ? 1 : 0) - water.current) * (1 - Math.exp(-dt * 8));
    const afloat = water.current;
    stride.current += (m.speed * (1 - afloat) - stride.current) * (1 - Math.exp(-dt * 10));
    const walk = stride.current;
    phase.current += dt * (6 + 8 * walk) * walk;
    const swing = Math.sin(phase.current);

    // 뛰기
    let hop = 0;
    let hopArms = 0;
    if (m.hopStart >= 0) {
      const p = (t - m.hopStart) / HOP_SECONDS;
      if (p >= 1) m.hopStart = -1;
      else {
        hop = Math.sin(p * Math.PI) * 0.42;
        hopArms = Math.sin(p * Math.PI);
      }
    }

    // 손 흔들기
    let wave = 0;
    if (m.waveStart >= 0) {
      const p = (t - m.waveStart) / 1.5;
      if (p >= 1) m.waveStart = -1;
      else wave = Math.sin(Math.min(1, p * 4) * Math.PI * 0.5) * (p > 0.8 ? (1 - p) * 5 : 1);
    }

    const bob = Math.abs(Math.sin(phase.current)) * 0.035 * walk;
    const breathe = Math.sin(t * 2.2) * 0.008 * (1 - walk);
    figure.current.position.y = hop + bob - afloat * 0.11 + Math.sin(t * 2.4) * 0.012 * afloat;
    figure.current.rotation.z = Math.sin(t * 1.7) * 0.05 * afloat;
    body.current.rotation.x = 0.16 * walk - hopArms * 0.08;
    body.current.scale.set(1 + breathe, 1 - breathe, 1 + breathe);

    head.current.rotation.y = Math.sin(t * 0.55) * 0.28 * (1 - walk);
    head.current.rotation.z = Math.sin(t * 0.8 + 1) * 0.05 * (1 - walk) + swing * 0.03 * walk;
    head.current.rotation.x = -0.22 * (1 - walk) - hopArms * 0.12;

    if (legL.current && legR.current) {
      legL.current.rotation.x = swing * 0.8 * walk;
      legR.current.rotation.x = -swing * 0.8 * walk;
      const hidden = 1 - afloat;
      legL.current.scale.setScalar(Math.max(0.001, hidden));
      legR.current.scale.setScalar(Math.max(0.001, hidden));
    }
    if (armL.current && armR.current) {
      armL.current.rotation.x = -swing * 0.75 * walk;
      armL.current.rotation.z = -0.42 - hopArms * 1.5;
      armR.current.rotation.x = swing * 0.75 * walk * (1 - wave);
      armR.current.rotation.z = 0.42 + hopArms * 1.5 + wave * (2.2 + Math.sin(t * 11) * 0.32);
    }

    // 깜빡임
    const blinkCycle = t % 3.7;
    const lid = blinkCycle < 0.13 ? 0.12 : 1;
    if (eyeL.current && eyeR.current) {
      eyeL.current.scale.y = 1.25 * lid;
      eyeR.current.scale.y = 1.25 * lid;
    }

    if (boat.current) {
      boat.current.visible = afloat > 0.02;
      boat.current.scale.setScalar(Math.max(0.001, afloat));
      boat.current.rotation.z = Math.sin(t * 1.7) * 0.06;
      boat.current.position.y = Math.sin(t * 2.4) * 0.012;
    }
  });

  return (
    <group ref={rootRef}>
      <group
        scale={RESIDENT_SCALE}
        onClick={(e) => {
          e.stopPropagation();
          onClick?.();
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <group ref={boat} visible={false}>
          <mesh geometry={geo.dinghy} material={mat.boat} scale={2.6} castShadow />
        </group>

        <group ref={figure}>
          <group ref={legL} position={[-0.095, 0.2, 0]}>
            <mesh geometry={geo.leg} material={mat.navy} position={[0, -0.085, 0]} castShadow />
            <mesh
              geometry={geo.boot}
              material={mat.hatBrim}
              position={[0, -0.155, 0.025]}
              scale={[1, 0.62, 1.38]}
              castShadow
            />
          </group>
          <group ref={legR} position={[0.095, 0.2, 0]}>
            <mesh geometry={geo.leg} material={mat.navy} position={[0, -0.085, 0]} castShadow />
            <mesh
              geometry={geo.boot}
              material={mat.hatBrim}
              position={[0, -0.155, 0.025]}
              scale={[1, 0.62, 1.38]}
              castShadow
            />
          </group>

          <group ref={body}>
            <mesh geometry={geo.body} material={mat.coat} castShadow />
            {/* 배낭 */}
            <mesh
              geometry={geo.pack}
              material={mat.pack}
              position={[0, 0.42, -0.22]}
              scale={[1.15, 1, 0.8]}
              castShadow
            />
            <mesh
              geometry={geo.roll}
              material={mat.white}
              position={[0, 0.6, -0.23]}
              rotation={[0, 0, Math.PI / 2]}
              castShadow
            />
            {/* 목도리 */}
            <mesh
              geometry={geo.scarf}
              material={mat.hat}
              position={[0, 0.672, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={[1, 1, 0.7]}
              castShadow
            />
            <mesh
              geometry={geo.tail}
              material={mat.hat}
              position={[0.12, 0.56, -0.12]}
              rotation={[0.5, 0, -0.25]}
              castShadow
            />

            <group ref={armL} position={[-0.17, 0.57, 0]}>
              <mesh geometry={geo.arm} material={mat.coat} position={[0, -0.12, 0]} castShadow />
              <mesh geometry={geo.hand} material={mat.skin} position={[0, -0.26, 0]} castShadow />
            </group>
            <group ref={armR} position={[0.17, 0.57, 0]}>
              <mesh geometry={geo.arm} material={mat.coat} position={[0, -0.12, 0]} castShadow />
              <mesh geometry={geo.hand} material={mat.skin} position={[0, -0.26, 0]} castShadow />
            </group>

            <group ref={head} position={[0, 0.94, 0]}>
              <mesh geometry={geo.head} material={mat.skin} scale={[1, 0.95, 0.98]} castShadow />
              <group rotation={[-0.2, 0, 0]} position={[0, 0.018, 0]}>
                <mesh geometry={geo.cap} material={mat.hat} castShadow />
                <mesh
                  geometry={geo.brim}
                  material={mat.hatBrim}
                  position={[0, 0.03, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                />
                <mesh geometry={geo.pom} material={mat.coat} position={[0, 0.275, 0]} castShadow />
              </group>
              <mesh
                ref={eyeL}
                geometry={geo.eye}
                material={mat.eye}
                position={[-0.092, -0.035, 0.222]}
                scale={[1, 1.25, 0.55]}
              />
              <mesh
                ref={eyeR}
                geometry={geo.eye}
                material={mat.eye}
                position={[0.092, -0.035, 0.222]}
                scale={[1, 1.25, 0.55]}
              />
              <mesh
                geometry={geo.cheek}
                material={mat.cheek}
                position={[-0.16, -0.095, 0.175]}
                rotation={[0, -0.75, 0]}
                scale={[1, 0.72, 0.3]}
              />
              <mesh
                geometry={geo.cheek}
                material={mat.cheek}
                position={[0.16, -0.095, 0.175]}
                rotation={[0, 0.75, 0]}
                scale={[1, 0.72, 0.3]}
              />
              <mesh
                geometry={geo.smile}
                material={mat.eye}
                position={[0, -0.092, 0.232]}
                rotation={[0, 0, Math.PI]}
              />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
