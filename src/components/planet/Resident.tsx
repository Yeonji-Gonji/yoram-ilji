'use client';

/**
 * 행성 주민. 방문자가 고른 동물 인형(plush/Plush)을 행성에 세우고, 물 위에서는 작은 배를 함께 그립니다.
 *
 * 위치와 방향은 부모(PlanetScene)가 정하고, 인형은 motion 값만 보고 걷고 뛰고 손을 흔듭니다.
 * 원점은 발바닥이고 정면은 +z 입니다.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { MeshStandardMaterial, type Group } from 'three';
import { buildDinghy } from './kit';
import Plush, { type PlushMotion } from './plush/Plush';
import type { Species } from './plush/species';

export type ResidentMotion = PlushMotion;

/** 인형의 키가 1 안팎이라 이 값이 곧 행성 위에서의 키입니다 */
export const RESIDENT_SCALE = 0.25;

/** 행성 위에서는 인형이 작게 보이므로 털 가닥을 굵게 그립니다 */
const RESIDENT_STRAND = 1.6;

interface ResidentProps {
  rootRef: RefObject<Group | null>;
  motion: RefObject<ResidentMotion>;
  species: Species;
  /** 털을 그리는 껍질 수 */
  shells: number;
  onClick?: () => void;
}

export default function Resident({ rootRef, motion, species, shells, onClick }: ResidentProps) {
  const dinghy = useMemo(buildDinghy, []);
  const boatMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), []);
  useEffect(
    () => () => {
      dinghy.dispose();
      boatMaterial.dispose();
    },
    [dinghy, boatMaterial],
  );

  const boat = useRef<Group>(null);
  const water = useRef(0);

  useFrame(({ clock }, delta) => {
    const m = motion.current;
    if (!m || !boat.current) return;
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    water.current += ((m.onWater ? 1 : 0) - water.current) * (1 - Math.exp(-dt * 8));
    const afloat = water.current;
    boat.current.visible = afloat > 0.02;
    boat.current.scale.setScalar(Math.max(0.001, afloat));
    boat.current.rotation.z = Math.sin(t * 1.7) * 0.06;
    boat.current.position.y = Math.sin(t * 2.4) * 0.012;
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
          <mesh geometry={dinghy} material={boatMaterial} scale={3.5} castShadow />
        </group>
        <Plush species={species} shells={shells} motion={motion} strand={RESIDENT_STRAND} />
      </group>
    </group>
  );
}
