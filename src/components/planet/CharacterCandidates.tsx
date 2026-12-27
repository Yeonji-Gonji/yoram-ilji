'use client';

/**
 * 캐릭터 후보를 나란히 보는 시안 화면. 털이 있는 봉제 인형 방식으로 만든 동물 여덟 가지입니다.
 *
 * 형태는 거리 함수로 빚고(plush/species.ts) 털은 껍질을 겹쳐 그립니다(plush/fur.ts).
 * 어느 동물로 갈지 고르는 단계라 걷기와 숨쉬기만 넣었고, 행성에 올리는 일은 고른 뒤에 합니다.
 */
import { Environment, Lightformer } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Group } from 'three';
import Plush from './plush/Plush';
import type { Species } from './plush/species';

const CANDIDATES: Array<{ id: string; species: Species; name: string; note: string }> = [
  { id: 'A', species: 'cat', name: '고양이', note: '뾰족한 귀, 이마 줄무늬, 흰 가슴과 양말, 긴 꼬리' },
  { id: 'B', species: 'puppy', name: '강아지', note: '늘어진 갈색 귀, 큰 주둥이, 한쪽 눈의 얼룩' },
  { id: 'C', species: 'fox', name: '여우', note: '끝이 검은 큰 귀, 뾰족한 주둥이, 끝이 흰 큰 꼬리' },
  { id: 'D', species: 'panda', name: '판다', note: '둥근 검은 귀, 눈 둘레 무늬, 검은 팔다리' },
  { id: 'E', species: 'penguin', name: '펭귄', note: '귀 없는 달걀꼴 몸, 주황 부리와 발, 납작한 날개' },
  { id: 'F', species: 'koala', name: '코알라', note: '솜털이 긴 큰 귀, 세로로 긴 큰 코' },
  { id: 'G', species: 'lion', name: '사자', note: '얼굴을 두른 긴 갈기, 끝에 술이 달린 꼬리' },
  { id: 'H', species: 'sheep', name: '양', note: '곱슬한 흰 털, 짙은 얼굴과 다리, 누운 귀' },
];

const FRONT = 0.32;

function Turntable({ spin, children }: { spin: boolean; children: ReactNode }) {
  const ref = useRef<Group>(null);
  const angle = useRef(FRONT);
  useFrame((_, delta) => {
    if (!ref.current) return;
    if (spin) angle.current += Math.min(delta, 0.05) * 0.7;
    else {
      // 살짝 비낀 앞모습으로 돌아옵니다.
      angle.current %= Math.PI * 2;
      angle.current += ((angle.current > Math.PI ? Math.PI * 2 : 0) + FRONT - angle.current) * 0.08;
    }
    ref.current.rotation.y = angle.current;
  });
  return <group ref={ref}>{children}</group>;
}

interface StageProps {
  spin: boolean;
  /** 화면에 보이는 동안에만 그립니다 */
  active: boolean;
  children: ReactNode;
}

function Stage({ spin, active, children }: StageProps) {
  return (
    <Canvas
      flat
      shadows="percentage"
      dpr={[1, 1.75]}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: 26, near: 0.1, far: 30, position: [0, 1.1, 4.9] }}
      onCreated={({ camera }) => camera.lookAt(0, 0.6, 0)}
    >
      <hemisphereLight args={['#DCE6FF', '#F4C99C', 1.45]} />
      <directionalLight
        position={[-3, 5, 4]}
        intensity={2.4}
        color="#FFF1DC"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-1.4}
        shadow-camera-right={1.4}
        shadow-camera-top={1.7}
        shadow-camera-bottom={-1.4}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* 환경 조명은 그림 파일 대신 빛나는 판 몇 장을 한 번 구워 씁니다. 눈과 코의 윤기가 여기서 나옵니다. */}
      <Environment resolution={128} frames={1} environmentIntensity={0.45}>
        <color attach="background" args={['#bcd9f5']} />
        <Lightformer form="rect" intensity={2.2} color="#dce9ff" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
        <Lightformer form="rect" intensity={4} color="#fff1dc" position={[-6, 4, 4]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={2} color="#ffd8c2" position={[6, 2, -3]} rotation-y={-Math.PI / 2} scale={[5, 2, 1]} />
      </Environment>
      <mesh position={[0, -0.06, 0]} receiveShadow>
        <cylinderGeometry args={[0.82, 0.92, 0.12, 10]} />
        <meshLambertMaterial color="#7CCB62" flatShading />
      </mesh>
      <Turntable spin={spin}>{children}</Turntable>
    </Canvas>
  );
}

/** 카드가 화면에 들어와 있는지 봅니다. 보이지 않는 인형은 그리지 않아 기기 부담을 줄입니다. */
function Card({ children, render }: { children: ReactNode; render: (active: boolean) => ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setActive(entry.isIntersecting), {
      rootMargin: '120px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <li ref={ref} className="overflow-hidden rounded-3xl bg-[#FFF8EE] text-[#2B2D5B]">
      <div
        className="h-[13rem] md:h-[18rem]"
        style={{ background: 'linear-gradient(180deg, #7FB8F0 0%, #CFE8FB 70%, #EAF6FF 100%)' }}
      >
        {render(active)}
      </div>
      {children}
    </li>
  );
}

export default function CharacterCandidates() {
  const [spin, setSpin] = useState(true);
  const [walking, setWalking] = useState(false);
  const [shells, setShells] = useState(20);
  useEffect(() => {
    // 터치 기기는 털 겹 수를 줄여 여덟 마리를 한꺼번에 그려도 버티게 합니다.
    if (window.matchMedia('(pointer: coarse)').matches) setShells(12);
  }, []);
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
      <div className="mx-auto max-w-[84rem]">
        <p className="text-[13px] font-bold tracking-[0.14em]">
          CODALOFT <span className="ml-2 rounded-full bg-[#FFF8EE]/20 px-2 py-0.5 text-[11px] tracking-normal">시안</span>
        </p>
        <h1 className="mt-3 text-[26px] font-bold md:text-[32px]">캐릭터 후보: 동물 인형</h1>
        <p className="mt-2 max-w-[46rem] text-[14.5px] leading-relaxed text-[#FFF8EE]/80">
          방탈출 그래픽 데모의 캐릭터를 만든 방식(둥글게 빚은 몸에 털을 겹겹이 입힌 봉제 인형)으로 만든 동물 여덟
          가지입니다. 어느 동물로 갈지 고르는 단계이고, 색과 비율, 표정, 행성 위의 동작은 고른 뒤에 다듬습니다. 여덟 가지가
          모두 아니면 그렇게 알려 주세요.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <div className="flex rounded-full bg-[#1B1A4A]/70 p-1" role="group" aria-label="보는 방향">
            <button type="button" aria-pressed={spin} onClick={() => setSpin(true)} className={toggle}>
              돌려 보기
            </button>
            <button type="button" aria-pressed={!spin} onClick={() => setSpin(false)} className={toggle}>
              앞모습
            </button>
          </div>
          <div className="flex rounded-full bg-[#1B1A4A]/70 p-1" role="group" aria-label="동작">
            <button type="button" aria-pressed={!walking} onClick={() => setWalking(false)} className={toggle}>
              서 있기
            </button>
            <button type="button" aria-pressed={walking} onClick={() => setWalking(true)} className={toggle}>
              걷기
            </button>
          </div>
        </div>
        <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
          {CANDIDATES.map(({ id, species, name, note }, index) => (
            <Card
              key={id}
              render={(active) => (
                <Stage spin={spin} active={active}>
                  <Plush species={species} shells={shells} walking={walking} offset={index} />
                </Stage>
              )}
            >
              <div data-candidate={id} className="px-4 py-3 md:px-5 md:py-4">
                <p className="text-[16px] font-bold md:text-[18px]">
                  <span className="mr-2 text-[#D65B45]">{id}</span>
                  {name}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[#4A4C78] md:text-[13.5px]">{note}</p>
              </div>
            </Card>
          ))}
        </ul>
      </div>
    </div>
  );
}
