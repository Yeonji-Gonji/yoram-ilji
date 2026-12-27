'use client';

/**
 * 캐릭터 후보를 나란히 보는 시안 화면. 생김새의 방향만 고르려고 기본 도형으로 거칠게 조립했습니다.
 *
 * 비율, 색, 표정, 걷기와 손 흔들기 같은 움직임은 방향을 고른 뒤에 만듭니다.
 * 모든 후보는 발바닥이 원점이고 정면이 +z 이며 키는 1 안팎입니다.
 */
import { Canvas, useFrame } from '@react-three/fiber';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ExtrudeGeometry, Shape, type Group } from 'three';
import { PALETTE } from './kit';

type Triple = [number, number, number];

/** 참이면 면이 각져 보이게(행성의 건물과 같은 표현), 거짓이면 둥글게 그립니다. */
const Faceted = createContext(false);

interface PartProps {
  shape: 'ball' | 'box' | 'cyl' | 'cone' | 'capsule' | 'ring';
  /** ball: 반지름 / box: 가로, 세로, 깊이 / cyl: 위 반지름, 아래 반지름, 높이 / cone: 반지름, 높이 / capsule: 반지름, 길이 / ring: 고리 반지름, 굵기, 호의 각 */
  size: number[];
  color: string;
  at?: Triple;
  rot?: Triple;
  scale?: Triple;
  /** 스스로 빛나는 부분(화면, 등) */
  glow?: boolean;
  rough?: number;
}

function Part({ shape, size, color, at, rot, scale, glow = false, rough = 0.8 }: PartProps) {
  const flat = useContext(Faceted);
  return (
    <mesh position={at} rotation={rot} scale={scale} castShadow receiveShadow>
      {shape === 'ball' && <sphereGeometry args={[size[0], flat ? 9 : 28, flat ? 7 : 20]} />}
      {shape === 'box' && <boxGeometry args={[size[0], size[1], size[2]]} />}
      {shape === 'cyl' && <cylinderGeometry args={[size[0], size[1], size[2], flat ? 8 : 26]} />}
      {shape === 'cone' && <coneGeometry args={[size[0], size[1], flat ? 6 : 24]} />}
      {shape === 'capsule' && <capsuleGeometry args={[size[0], size[1], flat ? 2 : 6, flat ? 8 : 18]} />}
      {shape === 'ring' && (
        <torusGeometry args={[size[0], size[1], flat ? 5 : 10, flat ? 12 : 30, size[2] ?? Math.PI * 2]} />
      )}
      <meshStandardMaterial
        color={color}
        roughness={rough}
        flatShading={flat}
        emissive={glow ? color : '#000000'}
        emissiveIntensity={glow ? 0.85 : 0}
      />
    </mesh>
  );
}

const DARK = '#1B1A2E';
const BLUSH = '#F59A8E';
const HALF = Math.PI / 2;

/** 까만 눈 한 쌍과 눈빛 */
function Eyes({ y, z, gap, r = 0.036 }: { y: number; z: number; gap: number; r?: number }) {
  return (
    <>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * gap, y, z]}>
          <Part shape="ball" size={[r]} color={DARK} rough={0.3} />
          <Part shape="ball" size={[r * 0.34]} color="#FFFFFF" at={[r * 0.3, r * 0.4, r * 0.75]} glow />
        </group>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ 후보 */

function Robot() {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part shape="cyl" size={[0.065, 0.065, 0.16]} color={PALETTE.navy} at={[s * 0.12, 0.1, 0]} />
          <Part shape="ball" size={[0.1]} color={PALETTE.navy} at={[s * 0.12, 0.04, 0.03]} scale={[1, 0.5, 1.3]} />
          <Part shape="capsule" size={[0.05, 0.15]} color={PALETTE.white} at={[s * 0.3, 0.37, 0]} rot={[0, 0, s * 0.22]} />
          <Part shape="ball" size={[0.065]} color={PALETTE.coral} at={[s * 0.335, 0.23, 0]} />
          <Part shape="cyl" size={[0.075, 0.075, 0.07]} color={PALETTE.coral} at={[s * 0.335, 0.83, 0]} rot={[0, 0, HALF]} />
          <Part shape="ball" size={[0.048]} color={PALETTE.yellow} at={[s * 0.105, 0.845, 0.25]} scale={[1, 1.35, 0.35]} glow />
        </group>
      ))}
      <Part shape="box" size={[0.46, 0.36, 0.36]} color={PALETTE.teal} at={[0, 0.37, 0]} />
      <Part shape="ball" size={[0.05]} color={PALETTE.yellow} at={[0, 0.41, 0.18]} glow />
      <Part shape="cyl" size={[0.07, 0.07, 0.08]} color={PALETTE.navy} at={[0, 0.58, 0]} />
      <Part shape="box" size={[0.6, 0.42, 0.46]} color={PALETTE.white} at={[0, 0.83, 0]} />
      <Part shape="box" size={[0.46, 0.28, 0.03]} color={PALETTE.navy} at={[0, 0.83, 0.225]} rough={0.35} />
      <Part shape="box" size={[0.1, 0.022, 0.02]} color={PALETTE.yellow} at={[0, 0.745, 0.245]} glow />
      <Part shape="cyl" size={[0.012, 0.012, 0.16]} color={PALETTE.navy} at={[0, 1.12, 0]} />
      <Part shape="ball" size={[0.05]} color={PALETTE.coral} at={[0, 1.22, 0]} glow />
    </>
  );
}

function Astronaut() {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part shape="capsule" size={[0.075, 0.1]} color={PALETTE.white} at={[s * 0.11, 0.15, 0]} />
          <Part shape="ball" size={[0.1]} color={PALETTE.coral} at={[s * 0.11, 0.05, 0.03]} scale={[1, 0.6, 1.3]} />
          <Part shape="capsule" size={[0.06, 0.14]} color={PALETTE.white} at={[s * 0.27, 0.44, 0]} rot={[0, 0, s * 0.35]} />
          <Part shape="ball" size={[0.07]} color={PALETTE.coral} at={[s * 0.33, 0.3, 0]} />
          <Part shape="ball" size={[0.03]} color="#FFFFFF" at={[s * 0.09, 0.93, 0.355]} glow />
        </group>
      ))}
      <Part shape="capsule" size={[0.2, 0.14]} color={PALETTE.white} at={[0, 0.42, 0]} />
      <Part shape="box" size={[0.3, 0.34, 0.14]} color={PALETTE.stone} at={[0, 0.46, -0.22]} />
      <Part shape="box" size={[0.15, 0.1, 0.03]} color={PALETTE.navy} at={[0, 0.46, 0.195]} />
      <Part shape="ball" size={[0.018]} color={PALETTE.yellow} at={[-0.04, 0.46, 0.215]} glow />
      <Part shape="ball" size={[0.018]} color={PALETTE.coral} at={[0, 0.46, 0.215]} glow />
      <Part shape="ball" size={[0.018]} color={PALETTE.teal} at={[0.04, 0.46, 0.215]} glow />
      <Part shape="ring" size={[0.2, 0.035]} color={PALETTE.coral} at={[0, 0.66, 0]} rot={[HALF, 0, 0]} />
      <Part shape="ball" size={[0.32]} color={PALETTE.white} at={[0, 0.92, 0]} />
      {/* 가리개는 헬멧 앞으로 뚜렷이 나와야 둘이 만나는 자리가 깔끔한 타원이 됩니다. */}
      <Part shape="ball" size={[0.25]} color={PALETTE.navy} at={[0, 0.92, 0.13]} scale={[1, 0.78, 1]} rough={0.22} />
      <Part shape="ball" size={[0.04]} color="#FFFFFF" at={[-0.12, 1.01, 0.335]} scale={[1, 0.6, 0.3]} />
      <Part shape="cyl" size={[0.012, 0.012, 0.12]} color={PALETTE.navy} at={[0.2, 1.2, 0]} />
      <Part shape="ball" size={[0.04]} color={PALETTE.yellow} at={[0.2, 1.27, 0]} glow />
    </>
  );
}

function Cat() {
  const fur = PALETTE.cream;
  const patch = '#E9A45C';
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part shape="cyl" size={[0.06, 0.055, 0.2]} color={fur} at={[s * 0.11, 0.11, 0.14]} />
          <Part shape="cyl" size={[0.06, 0.055, 0.2]} color={fur} at={[s * 0.11, 0.11, -0.2]} />
          <Part shape="ball" size={[0.07]} color={PALETTE.white} at={[s * 0.11, 0.03, 0.16]} scale={[1, 0.5, 1.2]} />
          <Part shape="ball" size={[0.07]} color={PALETTE.white} at={[s * 0.11, 0.03, -0.18]} scale={[1, 0.5, 1.2]} />
          <Part shape="cone" size={[0.09, 0.16]} color={patch} at={[s * 0.15, 0.86, 0.25]} rot={[0, 0, -s * 0.28]} />
          <Part shape="cone" size={[0.05, 0.09]} color={PALETTE.pink} at={[s * 0.15, 0.845, 0.28]} rot={[0, 0, -s * 0.28]} />
          <Part shape="ball" size={[0.042]} color={BLUSH} at={[s * 0.18, 0.575, 0.435]} scale={[1, 0.6, 0.4]} />
        </group>
      ))}
      <Part shape="capsule" size={[0.19, 0.26]} color={fur} at={[0, 0.31, -0.02]} rot={[HALF, 0, 0]} />
      <Part shape="ball" size={[0.14]} color={patch} at={[0, 0.47, -0.08]} scale={[1, 0.3, 1.3]} />
      <Part shape="ring" size={[0.17, 0.04]} color={PALETTE.coral} at={[0, 0.44, 0.2]} rot={[HALF - 0.5, 0, 0]} />
      <Part shape="ball" size={[0.25]} color={fur} at={[0, 0.62, 0.26]} scale={[1.08, 0.95, 1]} />
      <Part shape="ball" size={[0.09]} color={PALETTE.white} at={[0, 0.56, 0.46]} scale={[1.2, 0.8, 0.7]} />
      <Part shape="ball" size={[0.025]} color={PALETTE.pink} at={[0, 0.595, 0.52]} />
      <Eyes y={0.66} z={0.475} gap={0.11} />
      <Part shape="capsule" size={[0.045, 0.26]} color={patch} at={[0, 0.5, -0.4]} rot={[-0.5, 0, 0]} />
      <Part shape="ball" size={[0.06]} color={PALETTE.white} at={[0, 0.66, -0.485]} />
    </>
  );
}

function Owl() {
  const feather = '#5B5FA8';
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part shape="ball" size={[0.07]} color={PALETTE.gold} at={[s * 0.11, 0.03, 0.08]} scale={[1.2, 0.4, 1.5]} />
          <Part shape="ball" size={[0.2]} color={PALETTE.navy} at={[s * 0.33, 0.42, 0]} rot={[0, 0, s * 0.2]} scale={[0.35, 1, 0.75]} />
          <Part shape="ball" size={[0.13]} color={PALETTE.white} at={[s * 0.13, 0.64, 0.27]} scale={[1, 1, 0.45]} />
          <Part shape="ring" size={[0.135, 0.014]} color={PALETTE.gold} at={[s * 0.13, 0.64, 0.325]} />
          <Part shape="cone" size={[0.07, 0.16]} color={PALETTE.navy} at={[s * 0.2, 0.88, 0.02]} rot={[0, 0, -s * 0.45]} />
        </group>
      ))}
      <Part shape="ball" size={[0.36]} color={feather} at={[0, 0.45, 0]} scale={[1, 1.18, 0.95]} />
      <Part shape="ball" size={[0.27]} color={PALETTE.cream} at={[0, 0.35, 0.19]} scale={[1, 1.1, 0.6]} />
      <Eyes y={0.64} z={0.33} gap={0.13} r={0.055} />
      <Part shape="cyl" size={[0.012, 0.012, 0.07]} color={PALETTE.gold} at={[0, 0.65, 0.33]} rot={[0, 0, HALF]} />
      <Part shape="cone" size={[0.05, 0.1]} color={PALETTE.gold} at={[0, 0.55, 0.36]} rot={[HALF + 0.6, 0, 0]} />
    </>
  );
}

function Sprout() {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part shape="ball" size={[0.075]} color="#E9D3AA" at={[s * 0.1, 0.04, 0.02]} scale={[1, 0.55, 1.2]} />
          <Part shape="ball" size={[0.07]} color={PALETTE.white} at={[s * 0.33, 0.33, 0.02]} scale={[0.8, 1.2, 0.8]} />
          <Part shape="ball" size={[0.045]} color={BLUSH} at={[s * 0.2, 0.37, 0.255]} scale={[1, 0.6, 0.4]} />
          <Part shape="ball" size={[0.1]} color={PALETTE.leaf} at={[s * 0.13, 0.9, 0]} rot={[0, 0, s * 0.5]} scale={[1.5, 0.22, 0.8]} />
        </group>
      ))}
      <Part shape="ball" size={[0.33]} color={PALETTE.white} at={[0, 0.38, 0]} scale={[1, 1.05, 0.96]} />
      <Eyes y={0.45} z={0.285} gap={0.13} />
      <Part shape="ring" size={[0.03, 0.008, Math.PI]} color={DARK} at={[0, 0.385, 0.315]} rot={[0, 0, Math.PI]} />
      <Part shape="cyl" size={[0.018, 0.022, 0.17]} color={PALETTE.leafDark} at={[0, 0.8, 0]} />
      <Part shape="ball" size={[0.035]} color={PALETTE.leafLight} at={[0, 0.89, 0]} />
    </>
  );
}

function StarKid() {
  const head = useMemo(() => {
    const shape = new Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.36 : 0.2;
      const a = HALF + (i * Math.PI) / 5;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    const g = new ExtrudeGeometry(shape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.07,
      bevelSegments: 4,
      curveSegments: 1,
    });
    g.center();
    return g;
  }, []);
  const flat = useContext(Faceted);
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Part shape="capsule" size={[0.05, 0.08]} color={PALETTE.navy} at={[s * 0.08, 0.11, 0]} />
          <Part shape="ball" size={[0.075]} color={PALETTE.coral} at={[s * 0.08, 0.04, 0.03]} scale={[1, 0.55, 1.3]} />
          <Part shape="capsule" size={[0.04, 0.12]} color={PALETTE.navy} at={[s * 0.2, 0.34, 0]} rot={[0, 0, s * 0.6]} />
          <Part shape="ball" size={[0.05]} color={PALETTE.yellow} at={[s * 0.265, 0.25, 0]} />
          <Part shape="ball" size={[0.045]} color={BLUSH} at={[s * 0.17, 0.78, 0.125]} scale={[1, 0.6, 0.3]} />
        </group>
      ))}
      <Part shape="cyl" size={[0.1, 0.2, 0.3]} color={PALETTE.navy} at={[0, 0.33, 0]} />
      <Part shape="ring" size={[0.12, 0.04]} color={PALETTE.coral} at={[0, 0.48, 0]} rot={[HALF, 0, 0]} />
      <mesh geometry={head} position={[0, 0.84, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.yellow} roughness={0.7} flatShading={flat} />
      </mesh>
      <Eyes y={0.85} z={0.135} gap={0.1} />
      <Part shape="ring" size={[0.03, 0.008, Math.PI]} color={DARK} at={[0, 0.785, 0.135]} rot={[0, 0, Math.PI]} />
    </>
  );
}

const CANDIDATES: Array<{ id: string; name: string; note: string; figure: () => ReactNode }> = [
  { id: 'A', name: '꼬마 로봇', note: '네모난 머리에 화면 얼굴, 안테나, 짧은 팔다리', figure: Robot },
  { id: 'B', name: '우주비행사', note: '둥근 헬멧과 짙은 가리개, 등에 멘 산소통', figure: Astronaut },
  { id: 'C', name: '고양이', note: '네 발로 걷는 동물, 목도리, 세운 꼬리', figure: Cat },
  { id: 'D', name: '부엉이', note: '달걀꼴 몸통, 큰 눈과 안경, 귀깃', figure: Owl },
  { id: 'E', name: '새싹 정령', note: '둥근 몸통에 떡잎 두 장, 점 같은 눈', figure: Sprout },
  { id: 'F', name: '별 아이', note: '별 모양 머리, 망토와 목도리', figure: StarKid },
];

/* ------------------------------------------------------------------ 무대 */

function Turntable({ spin, children }: { spin: boolean; children: ReactNode }) {
  const ref = useRef<Group>(null);
  const angle = useRef(0.32);
  useFrame(({ clock }, delta) => {
    if (!ref.current) return;
    if (spin) angle.current += Math.min(delta, 0.05) * 0.7;
    else {
      // 살짝 비낀 앞모습으로 돌아옵니다.
      angle.current %= Math.PI * 2;
      angle.current += ((angle.current > Math.PI ? Math.PI * 2 : 0) + 0.32 - angle.current) * 0.08;
    }
    ref.current.rotation.y = angle.current;
    ref.current.position.y = Math.abs(Math.sin(clock.elapsedTime * 2.1)) * 0.015;
  });
  return <group ref={ref}>{children}</group>;
}

function Stage({ faceted, spin, children }: { faceted: boolean; spin: boolean; children: ReactNode }) {
  return (
    <Canvas
      flat
      shadows="percentage"
      dpr={[1, 1.75]}
      camera={{ fov: 26, near: 0.1, far: 30, position: [0, 1.05, 4.6] }}
      onCreated={({ camera }) => camera.lookAt(0, 0.56, 0)}
    >
      <hemisphereLight args={['#DCE6FF', '#F4C99C', 1.6]} />
      <directionalLight
        position={[-3, 5, 4]}
        intensity={2.5}
        color="#FFF1DC"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-1.4}
        shadow-camera-right={1.4}
        shadow-camera-top={1.6}
        shadow-camera-bottom={-1.4}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <mesh position={[0, -0.06, 0]} receiveShadow>
        <cylinderGeometry args={[0.82, 0.92, 0.12, 10]} />
        <meshLambertMaterial color="#7CCB62" flatShading />
      </mesh>
      <Faceted.Provider value={faceted}>
        <Turntable spin={spin}>
          <group key={faceted ? 'faceted' : 'round'}>{children}</group>
        </Turntable>
      </Faceted.Provider>
    </Canvas>
  );
}

export default function CharacterCandidates() {
  const [faceted, setFaceted] = useState(false);
  const [spin, setSpin] = useState(true);
  const toggle =
    'rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors aria-pressed:bg-[#FFD166] aria-pressed:text-[#2B2D5B]';
  return (
    <div data-character-lab className="relative z-[200] min-h-screen bg-[#2B2A6B] px-4 pb-16 pt-8 text-[#FFF8EE] md:px-10">
      <style>{`
        body:has([data-character-lab]) header,
        body:has([data-character-lab]) div.fixed.bg-point,
        body:has([data-character-lab]) canvas:not([data-character-lab] canvas) { display: none !important; }
        body:has([data-character-lab]) { background: #2B2A6B; }
      `}</style>
      <div className="mx-auto max-w-[72rem]">
        <p className="text-[13px] font-bold tracking-[0.14em]">
          CODALOFT <span className="ml-2 rounded-full bg-[#FFF8EE]/20 px-2 py-0.5 text-[11px] tracking-normal">시안</span>
        </p>
        <h1 className="mt-3 text-[26px] font-bold md:text-[32px]">캐릭터 후보</h1>
        <p className="mt-2 max-w-[44rem] text-[14.5px] leading-relaxed text-[#FFF8EE]/80">
          생김새의 방향만 고르는 거친 시안입니다. 모두 기본 도형으로 조립했고, 비율과 색, 표정, 걷기 같은 움직임은 고른 뒤에
          만듭니다. 여섯 가지가 모두 아니면 그렇게 알려 주세요.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <div className="flex rounded-full bg-[#1B1A4A]/70 p-1" role="group" aria-label="표면 표현">
            <button type="button" aria-pressed={!faceted} onClick={() => setFaceted(false)} className={toggle}>
              둥글게
            </button>
            <button type="button" aria-pressed={faceted} onClick={() => setFaceted(true)} className={toggle}>
              각지게
            </button>
          </div>
          <div className="flex rounded-full bg-[#1B1A4A]/70 p-1" role="group" aria-label="보는 방향">
            <button type="button" aria-pressed={spin} onClick={() => setSpin(true)} className={toggle}>
              돌려 보기
            </button>
            <button type="button" aria-pressed={!spin} onClick={() => setSpin(false)} className={toggle}>
              앞모습
            </button>
          </div>
        </div>
        <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
          {CANDIDATES.map(({ id, name, note, figure: Figure }) => (
            <li key={id} data-candidate={id} className="overflow-hidden rounded-3xl bg-[#FFF8EE] text-[#2B2D5B]">
              <div
                className="h-[13rem] md:h-[19rem]"
                style={{ background: 'linear-gradient(180deg, #7FB8F0 0%, #CFE8FB 70%, #EAF6FF 100%)' }}
              >
                <Stage faceted={faceted} spin={spin}>
                  <Figure />
                </Stage>
              </div>
              <div className="px-4 py-3 md:px-5 md:py-4">
                <p className="text-[16px] font-bold md:text-[18px]">
                  <span className="mr-2 text-[#D65B45]">{id}</span>
                  {name}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[#4A4C78] md:text-[13.5px]">{note}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
