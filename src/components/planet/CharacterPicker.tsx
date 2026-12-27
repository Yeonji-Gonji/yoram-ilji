'use client';

/**
 * 캐릭터 선택 화면. 동물 인형 여덟 가지를 캔버스 하나에 그리고, 고르는 칸과 단추는 HTML 로 둡니다.
 *
 * 인형의 자리는 HTML 칸의 화면 위치를 재서 정합니다. 카메라가 직교 투영이고 장면의 길이 1 이 화면의 1 픽셀이라
 * 칸의 좌표가 곧 인형의 좌표입니다. 그래서 화면 크기에 따른 배치는 CSS 만으로 정합니다.
 *
 * 형태를 만드는 계산이 종마다 수십 밀리초씩 걸리므로 한꺼번에 만들지 않고 하나씩 만들어 차례로 세웁니다.
 */
import { Environment, Lightformer } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import Plush, { type PlushMotion } from './plush/Plush';
import { PLUSH_CAST, plushCharacter, plushModel, type Species } from './plush/species';

interface Slot {
  /** 칸 가운데의 가로 좌표와 칸 바닥의 세로 좌표(캔버스 가운데가 원점, 위쪽이 양수) */
  x: number;
  y: number;
  width: number;
  height: number;
}

const PREVIEW = 'preview';
/** 인형의 키와 너비. 칸에 맞춰 크기를 정할 때 씁니다 */
const PLUSH_HEIGHT = 1.32;
const PLUSH_WIDTH = 1.05;

function fit(slot: Slot, fill: number): { position: [number, number, number]; scale: number } {
  const scale = Math.min(slot.height / PLUSH_HEIGHT, slot.width / PLUSH_WIDTH) * fill;
  return { position: [slot.x, slot.y + slot.height * 0.08, 0], scale };
}

/**
 * 크게 보이는 인형이 바뀌면 한 번 뛰고 손을 흔들게 합니다.
 * 동작의 시작 시각은 캔버스의 시계로 적어야 해서 캔버스 안에서 넣습니다.
 */
function Greeting({ motion, cue }: { motion: RefObject<PlushMotion>; cue: string }) {
  const seen = useRef('');
  useFrame(({ clock }) => {
    if (seen.current === cue) return;
    seen.current = cue;
    motion.current.hopStart = clock.elapsedTime;
    motion.current.waveStart = clock.elapsedTime + 0.3;
  });
  return null;
}

interface CharacterPickerProps {
  /** 지금 캐릭터. 처음 고를 때는 기본 캐릭터입니다 */
  current: Species;
  /** 방문해서 처음 고르는 화면이면 참 */
  first: boolean;
  onPick: (species: Species) => void;
  /** 바꾸지 않고 닫습니다 */
  onClose: () => void;
}

export default function CharacterPicker({ current, first, onPick, onClose }: CharacterPickerProps) {
  const [chosen, setChosen] = useState<Species>(current);
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  /** 형태를 다 만든 종. 지금 캐릭터부터 만듭니다 */
  const [built, setBuilt] = useState<Species[]>([]);
  const [coarse, setCoarse] = useState(false);
  const content = useRef<HTMLFormElement>(null);
  const motion = useRef<PlushMotion>({ speed: 0, onWater: false, hopStart: -1, waveStart: -1 });
  const titleId = useId();

  // 형태 만들기: 한 번에 한 종씩, 사이사이 화면을 그릴 틈을 둡니다.
  useEffect(() => {
    const order = [current, ...PLUSH_CAST.map((c) => c.species).filter((s) => s !== current)];
    let index = 0;
    let timer = 0;
    const step = () => {
      plushModel(order[index]);
      index += 1;
      setBuilt(order.slice(0, index));
      if (index < order.length) timer = window.setTimeout(step, 24);
    };
    timer = window.setTimeout(step, 0);
    return () => window.clearTimeout(timer);
  }, [current]);

  // 칸의 자리 재기
  const measure = useCallback(() => {
    const root = content.current;
    if (!root) return;
    const box = root.getBoundingClientRect();
    const next: Record<string, Slot> = {};
    root.querySelectorAll<HTMLElement>('[data-slot]').forEach((el) => {
      const r = el.getBoundingClientRect();
      next[el.dataset.slot ?? ''] = {
        x: r.left + r.width / 2 - (box.left + box.width / 2),
        y: box.top + box.height / 2 - r.bottom,
        width: r.width,
        height: r.height,
      };
    });
    setSlots(next);
  }, []);
  useLayoutEffect(() => {
    const root = content.current;
    if (!root) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    root.querySelectorAll('[data-slot]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => {
    setCoarse(window.matchMedia('(pointer: coarse)').matches);
    content.current?.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
  }, []);

  const previewSlot = slots[PREVIEW];
  const picked = plushCharacter(chosen);
  const thumbShells = coarse ? 6 : 8;
  const previewShells = coarse ? 12 : 20;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-character-picker
      className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain text-[#FFF8EE]"
      style={{
        background:
          'linear-gradient(180deg, rgba(27,26,74,0.93) 0%, rgba(52,46,138,0.9) 55%, rgba(103,78,190,0.86) 100%)',
        // 칸의 자리를 화면에서 재므로 나타날 때 크기나 위치를 움직이지 않고 투명도만 바꿉니다.
        animation: 'character-picker-fade 0.3s ease-out',
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <style>{`@keyframes character-picker-fade { 0% { opacity: 0; } 100% { opacity: 1; } }`}</style>
      <form
        ref={content}
        onSubmit={(e) => {
          e.preventDefault();
          onPick(chosen);
        }}
        className="relative mx-auto flex min-h-full w-full max-w-[66rem] flex-col px-4 pb-5 pt-6 md:px-10 md:py-8 landscape:flex-row landscape:items-center landscape:gap-6 md:landscape:gap-10 [@media(max-height:500px)]:py-3"
      >
        <div className="flex min-h-0 flex-1 flex-col landscape:flex-none landscape:basis-[42%]">
          <p className="text-[12.5px] font-bold tracking-[0.14em] text-[#FFD166] [@media(max-height:500px)]:hidden">
            CODALOFT
          </p>
          <h2
            id={titleId}
            className="mt-1.5 text-[23px] font-bold leading-tight md:text-[32px] [@media(max-height:500px)]:mt-0 [@media(max-height:500px)]:text-[19px]"
          >
            함께 걸을 친구를 골라 주세요
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#FFF8EE]/80 md:text-[15px] [@media(max-height:500px)]:hidden">
            고른 친구가 작은 행성을 걷습니다. 나중에 언제든 바꿀 수 있습니다.
          </p>
          {/* 가로로 긴 화면에서는 높이가 모자라므로 화면 높이에 맞춰 줄입니다. */}
          <div
            data-slot={PREVIEW}
            aria-hidden
            className="relative mt-2 min-h-[9.5rem] flex-1 landscape:h-[min(23rem,calc(100svh-11rem))] landscape:min-h-0 landscape:flex-none [@media(max-height:500px)]:h-[calc(100svh-6.5rem)]"
          >
            <span className="absolute bottom-[3%] left-1/2 h-[11%] w-[56%] max-w-[17rem] -translate-x-1/2 rounded-[50%] bg-[#12113A]/45" />
          </div>
          <p aria-live="polite" className="text-center">
            <span className="text-[19px] font-bold md:text-[22px]">{picked.name}</span>
            <span className="ml-2 text-[13px] font-semibold text-[#FFF8EE]/75 md:text-[14.5px]">{picked.animal}</span>
            <span className="mt-0.5 block text-[12.5px] text-[#FFF8EE]/70 md:text-[13.5px] [@media(max-height:500px)]:hidden">
              음악 용어 · {picked.meaning}
            </span>
          </p>
        </div>

        <div className="mt-3 landscape:mt-0 landscape:flex-1">
          <fieldset className="grid grid-cols-4 gap-2 md:gap-3">
            <legend className="sr-only">캐릭터</legend>
            {PLUSH_CAST.map(({ species, name, animal }) => (
              <label
                key={species}
                data-character={species}
                className="relative flex cursor-pointer flex-col items-center rounded-2xl bg-[#FFF8EE]/10 px-1 pt-1 text-[#FFF8EE] transition-colors hover:bg-[#FFF8EE]/20 has-[:checked]:bg-[#FFF8EE] has-[:checked]:text-[#2B2D5B] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#FFD166] md:rounded-3xl"
              >
                <input
                  type="radio"
                  name="character"
                  value={species}
                  checked={chosen === species}
                  onChange={() => setChosen(species)}
                  className="sr-only"
                />
                <span
                  data-slot={species}
                  aria-hidden
                  className="relative block aspect-[5/6] max-h-[calc((100svh-12.5rem)/2)] w-full portrait:max-h-none"
                >
                  {!built.includes(species) && (
                    <span className="absolute inset-[28%] animate-pulse rounded-full bg-current opacity-15" />
                  )}
                </span>
                <span className="pb-1.5 text-[12.5px] font-semibold md:pb-2.5 md:text-[14.5px]">
                  {name}
                  <span className="sr-only">, {animal}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="mt-4 flex gap-2 md:mt-6 [@media(max-height:500px)]:mt-2.5">
            <button
              type="submit"
              className="flex-1 rounded-full bg-[#FFD166] px-5 py-3 text-[15px] font-bold text-[#2B2D5B] shadow-[0_10px_30px_rgba(18,17,58,0.35)] transition-transform hover:-translate-y-0.5 md:py-3.5 md:text-[16px]"
            >
              {first ? '이 친구와 시작하기' : '이 친구로 바꾸기'}
            </button>
            {!first && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#FFF8EE]/15 px-5 py-3 text-[15px] font-semibold text-[#FFF8EE] md:py-3.5"
              >
                닫기
              </button>
            )}
          </div>
        </div>

        <Canvas
          flat
          orthographic
          dpr={[1, 1.75]}
          camera={{ position: [0, 0, 1000], near: 1, far: 3000, zoom: 1 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        >
          <hemisphereLight args={['#DCE6FF', '#F4C99C', 1.45]} />
          <directionalLight position={[-3, 5, 4]} intensity={2.4} color="#FFF1DC" />
          {/* 환경 조명은 빛나는 판 몇 장을 한 번 구워 씁니다. 눈과 코의 윤기가 여기서 나옵니다. */}
          <Environment resolution={128} frames={1} environmentIntensity={0.45}>
            <color attach="background" args={['#bcd9f5']} />
            <Lightformer form="rect" intensity={2.2} color="#dce9ff" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
            <Lightformer form="rect" intensity={4} color="#fff1dc" position={[-6, 4, 4]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
            <Lightformer form="rect" intensity={2} color="#ffd8c2" position={[6, 2, -3]} rotation-y={-Math.PI / 2} scale={[5, 2, 1]} />
          </Environment>
          {PLUSH_CAST.map(({ species }, index) => {
            const slot = slots[species];
            if (!slot || !built.includes(species)) return null;
            const placed = fit(slot, 0.86);
            return (
              <group key={species} position={placed.position} scale={placed.scale} rotation={[0.1, 0.28, 0]}>
                <Plush species={species} shells={thumbShells} walking={species === chosen} offset={index} />
              </group>
            );
          })}
          {previewSlot && built.includes(chosen) && (
            <group {...fit(previewSlot, 0.92)} rotation={[0.1, 0.24, 0]}>
              <Plush key={chosen} species={chosen} shells={previewShells} motion={motion} />
              <Greeting motion={motion} cue={chosen} />
            </group>
          )}
        </Canvas>
      </form>
    </div>
  );
}
