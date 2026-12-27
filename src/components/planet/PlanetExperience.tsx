'use client';

/**
 * 작은 행성 시안의 화면 쪽. 스크롤과 클릭을 받아 장면(PlanetScene)에 넘기고, 글과 조작 단추를 그립니다.
 *
 * 글은 3D 와 별개로 항상 HTML 로 나가므로 3D 를 그릴 수 없는 브라우저에서도 읽힙니다.
 */
import { Canvas } from '@react-three/fiber';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import PlanetScene, { type PlanetControl } from './PlanetScene';
import { SITES, STAR_SPOTS } from './world';

export interface ProjectBrief {
  id: string;
  title: string;
  subtitle: string;
  skills: string[];
  metrics: string[];
}

interface Stop {
  site: string;
  nav: string;
  eyebrow: string;
  title: string;
  body?: string;
  project?: ProjectBrief;
  link?: { href: string; label: string };
}

const STORAGE_KEY = 'codaloft:planet:stars';
const PLACE_NAME: Record<string, string> = {
  shop: '상점',
  blocks: '블록 공방',
  dome: '전시 돔',
  pool: '수영장',
};

function buildStops(projects: Record<string, ProjectBrief>): Stop[] {
  return SITES.map((s): Stop => {
    const project = projects[s.id];
    if (project) {
      return {
        site: s.id,
        nav: project.title,
        eyebrow: `프로젝트 · ${PLACE_NAME[s.id] ?? ''}`,
        title: project.title,
        body: project.subtitle,
        project,
        link: { href: `/portfolio/${project.id}`, label: '자세히 보기' },
      };
    }
    switch (s.id) {
      case 'rocket':
        return {
          site: s.id,
          nav: '도착',
          eyebrow: 'CODALOFT',
          title: '작은 행성에 오신 걸 환영합니다',
          body: '프론트엔드 개발자 MODAC이 만든 것들을 모아 둔 행성입니다. 스크롤하면 행성이 돌고, 건물을 누르면 그곳으로 갑니다.',
        };
      case 'lighthouse':
        return {
          site: s.id,
          nav: '소개',
          eyebrow: '소개 · 등대',
          title: '이 행성을 만든 사람',
          body: '어떤 일을 해 왔고 무엇을 잘하는지 적는 자리입니다. 지금 문구는 시안용 임시 문구입니다.',
          link: { href: '/profile', label: '프로필 보기' },
        };
      case 'library':
        return {
          site: s.id,
          nav: '블로그',
          eyebrow: '블로그 · 도서관',
          title: '만들면서 배운 것을 적어 둡니다',
          body: 'Notion에 쓴 글이 이 도서관에 꽂힙니다. 글은 3D 장면이 아닌 일반 글 페이지로 열립니다.',
          link: { href: '/blog', label: '글 목록 보기' },
        };
      default:
        return {
          site: s.id,
          nav: '연락',
          eyebrow: '연락 · 우체국',
          title: '편지를 보내 주세요',
          body: '함께 만들고 싶은 것이 있다면 이곳에서 메일을 보낼 수 있게 합니다. 지금은 시안이라 폼을 붙이지 않았습니다.',
        };
    }
  });
}

function canUseWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function loadCollected(): boolean[] {
  const empty = STAR_SPOTS.map(() => false);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return empty;
    return empty.map((_, i) => parsed[i] === true);
  } catch {
    return empty;
  }
}

const KEY_AXES: Record<string, [number, number]> = {
  ArrowUp: [0, 1],
  KeyW: [0, 1],
  ArrowDown: [0, -1],
  KeyS: [0, -1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

export default function PlanetExperience({ projects }: { projects: Record<string, ProjectBrief> }) {
  const [stops] = useState(() => buildStops(projects));
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<'tour' | 'play'>('tour');
  const [webgl, setWebgl] = useState<'checking' | 'ok' | 'none'>('checking');
  const [collected, setCollected] = useState<boolean[]>(() => STAR_SPOTS.map(() => false));
  const [touch, setTouch] = useState(false);
  const [stick, setStick] = useState<[number, number]>([0, 0]);
  const [near, setNear] = useState(-1);
  const [calm, setCalm] = useState(false);
  /** 별 조각을 다 모은 뒤의 단계. 불꽃이 먼저 터지고(fireworks) 조금 뒤에 알림이 뜹니다(banner). */
  const [celebrate, setCelebrate] = useState<'none' | 'fireworks' | 'banner'>('none');

  const control = useRef<PlanetControl>({
    progress: 0,
    mode: 'tour',
    moveX: 0,
    moveY: 0,
    hop: false,
    wide: true,
    calm: false,
    quality: 0,
    collected: STAR_SPOTS.map(() => false),
    onCollect: () => {},
    onNear: () => {},
    warp: null,
  });
  const spacer = useRef<HTMLDivElement>(null);
  const celebrateTimer = useRef<number | undefined>(undefined);
  const keys = useRef(new Set<string>());

  // 처음 한 번: 3D 가능 여부, 저장된 별 조각, 기존 사이트의 머리말 숨김
  useEffect(() => {
    setWebgl(canUseWebGL() ? 'ok' : 'none');
    const saved = loadCollected();
    control.current.collected = saved;
    setCollected(saved);
    setTouch(window.matchMedia('(pointer: coarse)').matches);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    control.current.calm = reduced;
    setCalm(reduced);
    // 주소에 ?debug 를 붙이면 동작 확인 스크립트가 조작 값을 읽고 쓸 수 있습니다.
    if (new URLSearchParams(window.location.search).has('debug')) {
      (window as unknown as { __planet?: PlanetControl }).__planet = control.current;
    }
    document.documentElement.classList.add('planet-lab');
    return () => {
      document.documentElement.classList.remove('planet-lab');
      document.documentElement.style.overflow = '';
      document.body.style.cursor = '';
    };
  }, []);

  useEffect(() => {
    control.current.onNear = setNear;
    control.current.onCollect = (index) => {
      setCollected((prev) => {
        const next = prev.map((v, i) => v || i === index);
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // 저장이 막힌 브라우저에서는 이번 방문 동안만 기억합니다.
        }
        return next;
      });
      // 장면이 이미 기록을 바꿔 둔 뒤에 부릅니다. 마지막 조각이면 불꽃이 먼저 터진 뒤에 알림을 띄웁니다.
      if (control.current.collected.every(Boolean)) {
        setCelebrate('fireworks');
        window.clearTimeout(celebrateTimer.current);
        celebrateTimer.current = window.setTimeout(() => {
          const done = control.current.mode === 'play' && control.current.collected.every(Boolean);
          setCelebrate(done ? 'banner' : 'none');
        }, 1700);
      }
    };
    return () => window.clearTimeout(celebrateTimer.current);
  }, []);

  const resetStars = useCallback(() => {
    const empty = STAR_SPOTS.map(() => false);
    control.current.collected = empty;
    setCollected(empty);
    setCelebrate('none');
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // 저장이 막힌 브라우저에서는 지울 기록도 없습니다.
    }
  }, []);

  // 스크롤 위치를 둘러보기 위치로 바꿉니다.
  useEffect(() => {
    const sync = () => {
      const step = spacer.current?.offsetHeight ?? window.innerHeight;
      const progress = Math.min(stops.length - 1, Math.max(0, window.scrollY / step));
      control.current.progress = progress;
      control.current.wide = window.innerWidth >= 900 && window.innerWidth > window.innerHeight;
      setActive(Math.round(progress));
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [stops.length]);

  const goTo = useCallback((index: number) => {
    const step = spacer.current?.offsetHeight ?? window.innerHeight;
    window.scrollTo({ top: index * step, behavior: control.current.calm ? 'instant' : 'smooth' });
  }, []);

  const changeMode = useCallback((next: 'tour' | 'play') => {
    control.current.mode = next;
    control.current.moveX = 0;
    control.current.moveY = 0;
    keys.current.clear();
    setStick([0, 0]);
    document.documentElement.style.overflow = next === 'play' ? 'hidden' : '';
    if (next === 'tour') setCelebrate('none');
    setMode(next);
  }, []);

  // 걷기 모드의 키보드 조작
  useEffect(() => {
    if (mode !== 'play') return;
    const apply = () => {
      let x = 0;
      let y = 0;
      keys.current.forEach((code) => {
        const axis = KEY_AXES[code];
        if (axis) {
          x += axis[0];
          y += axis[1];
        }
      });
      control.current.moveX = Math.max(-1, Math.min(1, x));
      control.current.moveY = Math.max(-1, Math.min(1, y));
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        changeMode('tour');
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        control.current.hop = true;
        return;
      }
      if (KEY_AXES[e.code]) {
        e.preventDefault();
        keys.current.add(e.code);
        apply();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (keys.current.delete(e.code)) apply();
    };
    const blur = () => {
      keys.current.clear();
      apply();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [mode, changeMode]);

  const moveStick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const reach = rect.width / 2;
    let x = (e.clientX - (rect.left + reach)) / reach;
    let y = -(e.clientY - (rect.top + reach)) / reach;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    control.current.moveX = x;
    control.current.moveY = y;
    setStick([x, y]);
  };
  const releaseStick = () => {
    control.current.moveX = 0;
    control.current.moveY = 0;
    setStick([0, 0]);
  };

  const found = collected.filter(Boolean).length;
  const playing = mode === 'play';

  return (
    <div data-planet-root className="relative z-[200] text-[#2B2D5B]">
      <style>{`
        html.planet-lab header,
        html.planet-lab canvas:not([data-planet-root] canvas),
        body:has([data-planet-root]) header,
        body:has([data-planet-root]) div.fixed.bg-point { display: none !important; }
        html.planet-lab body, body:has([data-planet-root]) { background: #2B2A6B; }
        @keyframes planet-nudge { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(6px); } }
        @keyframes planet-pop { 0% { transform: scale(1.4); } 100% { transform: scale(1); } }
        @keyframes planet-rise { 0% { opacity: 0; transform: translateY(14px) scale(0.94); } 100% { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) {
          [data-planet-root] * { animation: none !important; transition-duration: 0.01ms !important; }
        }
      `}</style>

      <div
        aria-hidden
        className="fixed inset-0"
        style={{
          background:
            'linear-gradient(180deg, #25245F 0%, #4B41B8 30%, #8E5CC4 55%, #E07F8E 78%, #F7A24B 100%)',
        }}
      />

      {webgl === 'ok' && (
        <Canvas
          flat
          shadows="percentage"
          dpr={[1, 1.75]}
          camera={{ fov: 30, near: 0.1, far: 140, position: [0, 1.2, 10.6] }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          style={{ position: 'fixed', inset: 0, touchAction: playing ? 'none' : 'pan-y' }}
        >
          <PlanetScene
            control={control}
            activeStop={playing ? -1 : active}
            calm={calm}
            onSelectStop={goTo}
          />
        </Canvas>
      )}

      {/* 스크롤 길이를 만드는 빈 칸. 한 칸이 구역 하나입니다. */}
      <div aria-hidden>
        {stops.map((stop, i) => (
          <div key={stop.site} ref={i === 0 ? spacer : undefined} className="h-[100svh]" />
        ))}
      </div>

      {/* 구역마다의 글. 화면에는 지금 구역의 글만 보이고, 나머지도 검색엔진과 화면 낭독기가 읽도록 가리지 않습니다. */}
      <main
        className={`pointer-events-none fixed inset-x-0 bottom-0 flex justify-center px-4 pb-5 transition-opacity duration-300 md:inset-y-0 md:left-[5vw] md:right-auto md:items-center md:px-0 md:pb-0 ${
          playing ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="relative h-[42svh] w-full max-w-[27rem] md:h-[30rem] md:w-[27rem]">
          {stops.map((stop, i) => {
            const shown = i === active && !playing;
            return (
              <article
                key={stop.site}
                data-current={shown ? 'true' : undefined}
                className={`absolute inset-x-0 bottom-0 max-h-full overflow-y-auto rounded-[28px] bg-[#FFF8EE]/95 p-6 shadow-[0_24px_70px_rgba(24,18,80,0.38)] backdrop-blur transition-all duration-500 md:bottom-auto md:top-1/2 md:-translate-y-1/2 md:p-8 ${
                  shown
                    ? 'pointer-events-auto opacity-100'
                    : 'pointer-events-none translate-y-4 opacity-0 md:-translate-y-[46%]'
                }`}
              >
                <p className="text-[13px] font-semibold tracking-[0.08em] text-[#D65B45]">
                  {stop.eyebrow}
                </p>
                {i === 0 ? (
                  <h1 className="mt-2 text-[28px] font-bold leading-tight md:text-[34px]">
                    {stop.title}
                  </h1>
                ) : (
                  <h2 className="mt-2 text-[24px] font-bold leading-tight md:text-[28px]">
                    {stop.title}
                  </h2>
                )}
                {stop.body && (
                  <p className="mt-3 text-[15px] leading-relaxed text-[#4A4C78]">{stop.body}</p>
                )}
                {stop.project && (
                  <dl className="mt-4 space-y-3 text-[14px]">
                    <div>
                      <dt className="font-semibold text-[#2B2D5B]">쓴 기술</dt>
                      <dd className="mt-1.5 flex flex-wrap gap-1.5">
                        {stop.project.skills.map((skill) => (
                          <span
                            key={skill}
                            className="rounded-full bg-[#2FA7A0]/15 px-2.5 py-1 text-[12.5px] font-medium text-[#1E7C77]"
                          >
                            {skill}
                          </span>
                        ))}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-[#2B2D5B]">만든 가치</dt>
                      <dd className="mt-1.5">
                        <ul className="space-y-1 text-[#4A4C78]">
                          {stop.project.metrics.map((metric) => (
                            <li key={metric} className="flex gap-2">
                              <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#F2785C]" />
                              <span>{metric}</span>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  </dl>
                )}
                {stop.link && (
                  <Link
                    href={stop.link.href}
                    tabIndex={shown ? 0 : -1}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#2B2D5B] px-4 py-2.5 text-[14px] font-semibold text-[#FFF8EE] transition-transform hover:translate-x-0.5"
                  >
                    {stop.link.label}
                    <span aria-hidden>→</span>
                  </Link>
                )}
                {i === 0 && (
                  <p className="mt-5 flex items-center gap-2 text-[13px] font-medium text-[#4A4C78]">
                    <span aria-hidden style={{ animation: 'planet-nudge 1.6s ease-in-out infinite' }}>
                      ↓
                    </span>
                    아래로 스크롤
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </main>

      {/* 구역 이동 단추 */}
      {!playing && (
        <nav
          aria-label="행성 구역"
          className="fixed left-1/2 top-4 flex -translate-x-1/2 gap-2 md:left-auto md:right-6 md:top-1/2 md:-translate-y-1/2 md:translate-x-0 md:flex-col md:gap-1"
        >
          {stops.map((stop, i) => (
            <button
              key={stop.site}
              type="button"
              onClick={() => goTo(i)}
              aria-current={i === active ? 'step' : undefined}
              className="group flex items-center justify-end gap-2 py-1.5"
            >
              <span
                className={`hidden rounded-full px-2.5 py-1 text-[12.5px] font-semibold transition-all md:block ${
                  i === active
                    ? 'bg-[#FFF8EE] text-[#2B2D5B] opacity-100'
                    : 'bg-[#1B1A4A]/60 text-[#FFF8EE] opacity-0 group-hover:opacity-100'
                }`}
              >
                {stop.nav}
              </span>
              <span
                className={`block rounded-full transition-all ${
                  i === active ? 'h-3 w-3 bg-[#FFD166]' : 'h-2 w-2 bg-[#FFF8EE]/70 group-hover:bg-[#FFF8EE]'
                }`}
              />
              <span className="sr-only md:hidden">{stop.nav}</span>
            </button>
          ))}
        </nav>
      )}

      <p
        className={`pointer-events-none fixed left-4 top-4 hidden text-[13px] font-bold tracking-[0.14em] text-[#FFF8EE] md:left-[5vw] md:top-6 ${
          playing ? '' : 'md:block'
        }`}
      >
        CODALOFT <span className="ml-2 rounded-full bg-[#FFF8EE]/20 px-2 py-0.5 text-[11px] tracking-normal">시안</span>
      </p>

      {webgl === 'none' && (
        <p className="fixed inset-x-4 top-16 rounded-2xl bg-[#FFF8EE]/95 p-4 text-center text-[14px] md:inset-x-auto md:right-6 md:w-80">
          이 브라우저에서는 3D를 그릴 수 없어 글만 보여 드립니다.
        </p>
      )}

      {/* 걷기 모드 들어가기 */}
      {webgl === 'ok' && !playing && (
        <button
          type="button"
          onClick={() => changeMode('play')}
          className="fixed right-4 top-12 flex items-center gap-2 rounded-full bg-[#F2785C] px-4 py-2.5 text-[14px] font-bold text-white shadow-[0_10px_30px_rgba(120,40,30,0.4)] transition-transform hover:scale-105 md:bottom-7 md:right-7 md:top-auto md:px-5 md:py-3 md:text-[15px]"
        >
          행성 걸어 보기
          <span className="rounded-full bg-white/25 px-2 py-0.5 text-[12px]">
            별 {found}/{STAR_SPOTS.length}
          </span>
        </button>
      )}

      {/* 걷기 모드 조작 */}
      {playing && (
        <>
          <button
            type="button"
            onClick={() => changeMode('tour')}
            className="fixed left-4 top-4 rounded-full bg-[#FFF8EE]/95 px-4 py-2.5 text-[14px] font-bold shadow-lg md:left-7 md:top-7"
          >
            ← 둘러보기로
          </button>
          <p
            key={found}
            className="fixed left-1/2 top-4 -translate-x-1/2 rounded-full bg-[#1B1A4A]/70 px-4 py-2.5 text-[14px] font-bold text-[#FFD166] md:top-7"
            style={{ animation: 'planet-pop 0.45s ease-out' }}
          >
            별 조각 {found} / {STAR_SPOTS.length}
          </p>
          {celebrate === 'banner' && (
            <div
              role="status"
              className="fixed left-1/2 top-20 w-[min(23rem,calc(100vw-2rem))] -translate-x-1/2 md:top-24"
            >
              <div
                className="rounded-3xl bg-[#FFF8EE]/95 p-5 text-center shadow-[0_18px_50px_rgba(24,18,80,0.4)]"
                style={{ animation: 'planet-rise 0.5s ease-out' }}
              >
                <p className="text-[12.5px] font-semibold tracking-[0.08em] text-[#D65B45]">
                  별 조각 {STAR_SPOTS.length} / {STAR_SPOTS.length}
                </p>
                <p className="mt-1 text-[20px] font-bold leading-snug">별 조각을 모두 모았습니다</p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#4A4C78]">
                  행성 둘레에 별 고리가 생겼습니다. 둘러보기로 돌아가면 멀리서 볼 수 있습니다.
                </p>
                <div className="mt-3.5 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCelebrate('none')}
                    className="rounded-full bg-[#2B2D5B] px-4 py-2 text-[13.5px] font-semibold text-[#FFF8EE]"
                  >
                    계속 걷기
                  </button>
                  <button
                    type="button"
                    onClick={resetStars}
                    className="rounded-full bg-[#2B2D5B]/10 px-4 py-2 text-[13.5px] font-semibold text-[#2B2D5B]"
                  >
                    처음부터 다시 모으기
                  </button>
                </div>
              </div>
            </div>
          )}
          {celebrate === 'none' && found === STAR_SPOTS.length && (
            <button
              type="button"
              onClick={resetStars}
              className="fixed left-1/2 top-16 -translate-x-1/2 rounded-full bg-[#1B1A4A]/55 px-3 py-1.5 text-[12.5px] font-medium text-[#FFF8EE] md:top-[4.75rem]"
            >
              처음부터 다시 모으기
            </button>
          )}
          {celebrate !== 'banner' && near >= 0 && stops[near].link && (
            <aside
              className={`fixed left-1/2 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl bg-[#FFF8EE]/95 p-5 shadow-[0_18px_50px_rgba(24,18,80,0.4)] ${
                touch ? 'top-20' : 'bottom-24'
              }`}
            >
              <p className="text-[12.5px] font-semibold tracking-[0.08em] text-[#D65B45]">
                {stops[near].eyebrow}
              </p>
              <p className="mt-1 text-[19px] font-bold leading-snug">{stops[near].title}</p>
              {stops[near].project && (
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#4A4C78]">
                  {stops[near].project.metrics[0]}
                </p>
              )}
              {stops[near].link && (
                <Link
                  href={stops[near].link.href}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#2B2D5B] px-3.5 py-2 text-[13.5px] font-semibold text-[#FFF8EE]"
                >
                  {stops[near].link.label}
                  <span aria-hidden>→</span>
                </Link>
              )}
            </aside>
          )}
          {touch ? (
            <>
              <div
                className="fixed bottom-8 left-8 h-32 w-32 touch-none rounded-full border-2 border-[#FFF8EE]/50 bg-[#1B1A4A]/35"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  moveStick(e);
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) moveStick(e);
                }}
                onPointerUp={releaseStick}
                onPointerCancel={releaseStick}
              >
                <div
                  className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-[#FFF8EE]/90"
                  style={{
                    transform: `translate(calc(-50% + ${stick[0] * 36}px), calc(-50% + ${-stick[1] * 36}px))`,
                  }}
                />
              </div>
              <button
                type="button"
                onPointerDown={() => {
                  control.current.hop = true;
                }}
                className="fixed bottom-12 right-8 h-20 w-20 touch-none rounded-full bg-[#FFD166] text-[15px] font-bold shadow-lg"
              >
                점프
              </button>
            </>
          ) : (
            <p className="fixed bottom-7 left-1/2 -translate-x-1/2 rounded-full bg-[#1B1A4A]/70 px-5 py-2.5 text-[14px] font-medium text-[#FFF8EE]">
              방향키나 WASD로 걷기 · 스페이스로 점프 · Esc로 나가기
            </p>
          )}
        </>
      )}
    </div>
  );
}
