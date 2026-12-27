'use client';

/**
 * 동물 인형의 겉모습과 절차적 동작(숨쉬기, 걷기, 뛰기, 손 흔들기, 귀와 꼬리의 흔들림, 눈 깜빡임, 털의 쏠림).
 * 형태는 species.ts 가 정하고, 이 컴포넌트는 부위를 관절에 걸어 움직입니다. 원점은 두 발 사이 바닥이고 정면은 +z 입니다.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import {
  ConeGeometry,
  MathUtils,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Group,
} from 'three';
import { createFur, type Fur } from './fur';
import { plushModel, type Species } from './species';

const eyeGeometry = new SphereGeometry(1, 20, 14);
const beakGeometry = new ConeGeometry(1, 1, 20);
const eyeMaterial = new MeshPhysicalMaterial({
  color: '#0c0a0b',
  roughness: 0.06,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
});
const glintMaterial = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false });

/** 털 껍질은 클릭 판정에서 뺍니다. 피부 메시 하나로 충분하고, 겹마다 다시 재면 느립니다 */
const skipRaycast = () => null;

function FurPart({ geometry, fur, shells }: { geometry: BufferGeometry; fur: Fur; shells: number }) {
  return (
    <>
      <mesh geometry={geometry} material={fur.skin} castShadow receiveShadow />
      {/* 인스턴스 하나가 털 한 겹입니다. 겹 수가 바뀌면 새로 만듭니다 */}
      <instancedMesh
        key={shells}
        args={[geometry, fur.shell, shells]}
        receiveShadow
        frustumCulled={false}
        raycast={skipRaycast}
      />
    </>
  );
}

/** 감쇠 스프링 한 축. 귀와 꼬리의 출렁임에 씁니다 */
class Spring {
  x = 0;
  v = 0;
  constructor(
    private k: number,
    private c: number,
  ) {}
  step(target: number, dt: number): number {
    // 프레임이 길어져도 발산하지 않도록 잘게 나눠 적분합니다
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.k * (this.x - target) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/** 인형을 부리는 쪽이 매 프레임 고쳐 쓰는 값. React 상태가 아니라 객체 하나로 주고받습니다 */
export interface PlushMotion {
  /** 걷는 빠르기 0 에서 1 */
  speed: number;
  /** 물 위에 있으면 참. 발을 감추고 몸을 낮춥니다(배는 부리는 쪽이 그립니다) */
  onWater: boolean;
  /** 뛰기 시작한 시각(초). 없으면 -1 */
  hopStart: number;
  /** 손을 흔들기 시작한 시각(초). 없으면 -1 */
  waveStart: number;
}

export const HOP_SECONDS = 0.55;
const WAVE_SECONDS = 1.5;

interface PlushProps {
  species: Species;
  /** 털을 그리는 껍질 수. 많을수록 풍성하고 무겁습니다 */
  shells: number;
  /** 참이면 제자리에서 걷습니다. motion 을 주면 쓰지 않습니다 */
  walking?: boolean;
  /** 여러 인형이 같은 박자로 움직이지 않게 하는 어긋남 */
  offset?: number;
  /** 주어지면 이 값을 따라 걷고, 뛰고, 손을 흔듭니다 */
  motion?: RefObject<PlushMotion>;
  /**
   * 털 가닥의 굵기 배율. 화면에 작게 그리는 인형은 가닥이 픽셀보다 가늘어져 털 결이 뭉개지고
   * 껍질의 층이 줄무늬로 보이므로, 작게 그리는 만큼 가닥을 굵게 합니다.
   */
  strand?: number;
}

const worldQuat = new Quaternion();
const worldScale = new Vector3();
const pull = new Vector3();

export default function Plush({ species, shells, walking = false, offset = 0, motion, strand = 1 }: PlushProps) {
  const model = useMemo(() => plushModel(species), [species]);
  const fur = useMemo(() => {
    const made = createFur({
      color: '#ffffff',
      length: model.fur.length,
      density: model.fur.density / strand,
      rootShade: model.fur.rootShade,
      curl: model.fur.curl,
      thickness: model.fur.thickness,
      sheen: 0.5,
    });
    // 환경 조명은 눈과 코의 윤기에만 씁니다. 털은 행성의 다른 물체처럼 하늘빛과 햇빛만 받습니다.
    // 가닥 가장자리를 부드럽게 하는 fur.setCoverage 는 켜지 않습니다. 가장자리에 1 보다 작은 알파를 쓰는데,
    // three 는 화면 버퍼를 늘 알파가 있는 채로 만들어서 캔버스 뒤의 페이지 색이 털 위로 비칩니다.
    made.skin.envMapIntensity = 0;
    made.shell.envMapIntensity = 0;
    return made;
  }, [model, strand]);
  useEffect(() => () => fur.dispose(), [fur]);
  useEffect(() => {
    fur.setShells(shells);
  }, [fur, shells]);

  const noseMaterial = useMemo(
    () =>
      model.nose
        ? new MeshPhysicalMaterial({ color: model.nose.color, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 })
        : null,
    [model],
  );
  const beakMaterial = useMemo(
    () => (model.beak ? new MeshStandardMaterial({ color: model.beak.color, roughness: 0.55 }) : null),
    [model],
  );
  useEffect(
    () => () => {
      noseMaterial?.dispose();
      beakMaterial?.dispose();
    },
    [noseMaterial, beakMaterial],
  );

  const frame = useRef<Group>(null);
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const earL = useRef<Group>(null);
  const earR = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const footL = useRef<Group>(null);
  const footR = useRef<Group>(null);
  const tail = useRef<Group>(null);
  const eyes = useRef<Group>(null);

  const soft = model.ears === 'soft';
  const anim = useMemo(
    () => ({
      phase: offset * 1.7,
      amp: 0,
      afloat: 0,
      blink: 2 + offset * 1.3,
      twitch: 3 + offset * 2.1,
      earPitch: new Spring(soft ? 70 : 150, soft ? 7 : 13),
      earSplay: new Spring(soft ? 60 : 140, soft ? 6.5 : 12),
      tailWag: new Spring(120, 9),
    }),
    [offset, soft],
  );

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const s = anim;
    const t = state.clock.elapsedTime;
    const m = motion?.current;
    const pace = m ? Math.min(1, Math.max(0, m.speed)) : walking ? 1 : 0;

    s.afloat = MathUtils.damp(s.afloat, m?.onWater ? 1 : 0, 8, dt);
    const afloat = s.afloat;
    const was = s.amp;
    s.amp = MathUtils.damp(s.amp, pace * (1 - afloat), 8, dt);
    if (pace > 0) s.phase += 6.9 * (0.7 + 0.45 * pace) * dt;
    const stepSin = Math.sin(s.phase);
    const stepCos = Math.cos(s.phase);
    const breath = Math.sin(t * 2.1 + offset * 2) * 0.008 * (1 - s.amp);

    // 뛰기: 위로 솟는 동안 몸이 조금 길어지고 두 팔을 듭니다
    let lift = 0;
    if (m && m.hopStart >= 0) {
      const k = (t - m.hopStart) / HOP_SECONDS;
      if (k >= 1) m.hopStart = -1;
      else if (k > 0) lift = Math.sin(k * Math.PI);
    }
    // 손 흔들기: 오른팔을 들어 좌우로 흔들고 끝에서 내립니다
    let wave = 0;
    if (m && m.waveStart >= 0) {
      const k = (t - m.waveStart) / WAVE_SECONDS;
      if (k >= 1) m.waveStart = -1;
      else if (k > 0) wave = Math.sin(Math.min(1, k * 4) * Math.PI * 0.5) * (k > 0.8 ? (1 - k) * 5 : 1);
    }

    if (root.current) {
      const idle = m ? Math.sin(t * 0.55 + offset) * 0.14 * (1 - s.amp) * (1 - wave) : 0;
      root.current.rotation.set(
        0.07 * s.amp - lift * 0.06,
        idle,
        stepSin * 0.07 * s.amp + Math.sin(t * 1.7) * 0.05 * afloat,
        'YXZ',
      );
      root.current.scale.set(1 - lift * 0.03, 1 + breath + lift * 0.06, 1 - lift * 0.03);
      root.current.position.y = lift * 0.42 - afloat * 0.1 + Math.sin(t * 2.4) * 0.012 * afloat;
    }
    if (body.current) body.current.position.y = Math.abs(stepCos) * 0.04 * s.amp;

    // 발: 걸을 때 앞뒤로 디딥니다. 물 위에서는 배 안으로 감춥니다
    const placeFoot = (g: Group | null, pivot: readonly number[] | undefined, ph: number) => {
      if (!g || !pivot) return;
      const sn = Math.sin(ph);
      const up = Math.max(0, Math.cos(ph));
      g.position.set(pivot[0], pivot[1] + up * 0.09 * s.amp, pivot[2] + sn * 0.12 * s.amp);
      g.rotation.x = -sn * 0.45 * s.amp + lift * 0.35;
      g.scale.setScalar(Math.max(0.001, 1 - afloat));
    };
    placeFoot(footL.current, model.parts.footL?.pivot, s.phase);
    placeFoot(footR.current, model.parts.footR?.pivot, s.phase + Math.PI);

    // 팔: 걸을 때 발과 엇갈려 흔들고, 서 있을 때는 숨에 맞춰 조금 벌어집니다
    const swing = stepSin * 0.75 * s.amp;
    const spread = 0.06 * Math.sin(t * 2.1 + offset) * (1 - s.amp) + lift * 1.25;
    if (armL.current) armL.current.rotation.set(swing, 0, -spread, 'YXZ');
    if (armR.current) {
      armR.current.rotation.set(-swing * (1 - wave), 0, spread * (1 - wave) + wave * (2.05 + Math.sin(t * 11) * 0.3), 'YXZ');
    }

    // 귀: 움직임을 한 박자 늦게 따라오고 가끔 쫑긋합니다
    s.twitch -= dt;
    if (s.twitch < 0) {
      s.twitch = 2.5 + Math.random() * 4;
      s.earSplay.v += (Math.random() - 0.3) * (soft ? 5 : 3);
    }
    if (Math.abs(s.amp - was) > 0.001) s.earPitch.v += (s.amp - was) * (soft ? -22 : -9);
    const pitch = s.earPitch.step(-(soft ? 0.14 : 0.05) * s.amp + stepCos * 0.05 * s.amp - lift * (soft ? 0.5 : 0.12), dt);
    const splay = s.earSplay.step(soft ? 0.08 : 0, dt);
    if (earL.current) earL.current.rotation.set(pitch, 0, splay, 'YXZ');
    if (earR.current) earR.current.rotation.set(pitch, 0, -splay, 'YXZ');

    if (tail.current) {
      const wag = s.tailWag.step(Math.sin(t * 9 + offset) * (0.22 + 0.2 * wave) * (1 - s.amp * 0.5), dt);
      tail.current.rotation.set(-0.05 * s.amp, wag, 0);
    }

    // 눈 깜빡임
    s.blink -= dt;
    if (s.blink < -0.13) s.blink = 2.2 + Math.random() * 3.5;
    if (eyes.current) eyes.current.scale.y = s.blink < 0 ? 0.12 : 1;

    // 털은 중력과 움직임 반대쪽으로 눕습니다. 힘은 인형 기준으로 정한 뒤 월드 좌표로 옮기고,
    // 인형을 줄여 놓아도 눕는 정도가 같도록 크기 배율을 곱합니다.
    const k = 1 - Math.exp(-9 * dt);
    pull.set(Math.sin(t * 1.3 + offset * 3) * 0.03, -0.24 + lift * 0.1, -0.09 * s.amp);
    if (frame.current) {
      frame.current.getWorldQuaternion(worldQuat);
      frame.current.getWorldScale(worldScale);
      pull.applyQuaternion(worldQuat).multiplyScalar(worldScale.y);
    }
    fur.force.lerp(pull, k);
  });

  const p = model.parts;
  const r = model.eyeRadius;
  return (
    // 형태는 종마다 한 번 만들어 여러 화면이 함께 쓰므로 화면에서 빠질 때 자동으로 지우지 않게 합니다.
    <group ref={frame} dispose={null}>
      <group ref={root}>
        <group ref={body}>
          <FurPart geometry={model.torso} fur={fur} shells={shells} />
          {p.earL && (
            <group ref={earL} position={p.earL.pivot}>
              <FurPart geometry={p.earL.geometry} fur={fur} shells={shells} />
            </group>
          )}
          {p.earR && (
            <group ref={earR} position={p.earR.pivot}>
              <FurPart geometry={p.earR.geometry} fur={fur} shells={shells} />
            </group>
          )}
          {p.armL && (
            <group ref={armL} position={p.armL.pivot}>
              <FurPart geometry={p.armL.geometry} fur={fur} shells={shells} />
            </group>
          )}
          {p.armR && (
            <group ref={armR} position={p.armR.pivot}>
              <FurPart geometry={p.armR.geometry} fur={fur} shells={shells} />
            </group>
          )}
          {p.tail && (
            <group ref={tail} position={p.tail.pivot}>
              <FurPart geometry={p.tail.geometry} fur={fur} shells={shells} />
            </group>
          )}
          <group ref={eyes} position={[0, model.eyes[0][1], 0]}>
            {model.eyes.map((e, i) => (
              <group key={i} position={[e[0], 0, e[2]]}>
                <mesh geometry={eyeGeometry} material={eyeMaterial} scale={[r, r * 1.12, r * 0.8]} />
                <mesh
                  geometry={eyeGeometry}
                  material={glintMaterial}
                  position={[-r * 0.32, r * 0.42, r * 0.62]}
                  scale={r * 0.24}
                />
              </group>
            ))}
          </group>
          {model.nose && noseMaterial && (
            <mesh geometry={eyeGeometry} material={noseMaterial} position={model.nose.position} scale={model.nose.scale} />
          )}
          {model.beak && beakMaterial && (
            <mesh
              geometry={beakGeometry}
              material={beakMaterial}
              position={[model.beak.position[0], model.beak.position[1], model.beak.position[2] + model.beak.length / 2]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={[model.beak.radius, model.beak.length, model.beak.radius * 0.62]}
              castShadow
            />
          )}
        </group>
        {p.footL && (
          <group ref={footL} position={p.footL.pivot}>
            <FurPart geometry={p.footL.geometry} fur={fur} shells={shells} />
          </group>
        )}
        {p.footR && (
          <group ref={footR} position={p.footR.pivot}>
            <FurPart geometry={p.footR.geometry} fur={fur} shells={shells} />
          </group>
        )}
      </group>
    </group>
  );
}
