'use client';

/**
 * 홈(작은 행성)의 화면 쪽. 스크롤과 클릭을 받아 장면(PlanetScene)에 넘기고, 글과 조작 단추를 그립니다.
 *
 * 다른 페이지(프로필, 포트폴리오, 블로그)는 이 화면 안에 그리지 않고 링크로만 잇습니다.
 *
 * 글은 3D 와 별개로 항상 HTML 로 나가므로 3D 를 그릴 수 없는 브라우저에서도 읽힙니다.
 *
 * 둘러보기와 걷기를 오가는 단추는 따로 없습니다. 걷는 키(방향키, WASD)를 누르거나
 * 터치 화면에서 조이스틱을 밀면 바로 걷기가 되고, Esc 나 스크롤로 둘러보기로 돌아옵니다.
 *
 * 처음 온 방문자에게는 행성보다 먼저 캐릭터 선택 화면(CharacterPicker)을 띄웁니다.
 * 고른 캐릭터는 방문자의 브라우저에만 기억하고, 둘러보기의 단추로 언제든 다시 고릅니다.
 */
import { Canvas } from '@react-three/fiber';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  FALLBACK_WEATHER,
  sampleWeather,
  WEATHER_LABEL,
  WEATHER_SOURCE,
  type Weather,
  type WeatherKind,
} from '@/lib/weather';
import EmailModal from '@/components/common/EmailModal';
import CharacterPicker from './CharacterPicker';
import PlanetScene, { type PlanetControl } from './PlanetScene';
import { DEFAULT_SPECIES, isSpecies, plushCharacter, type Species } from './plush/species';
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
  /** 이 구역에서 이어지는 페이지. 첫 번째가 주된 링크입니다. */
  links?: { href: string; label: string; external?: boolean }[];
  /** 편지 쓰기 창을 여는 단추를 둡니다. */
  mail?: boolean;
}

/** 행성 밖의 일반 페이지. 홈에서는 링크로만 잇습니다. */
const PAGE_LINKS = [
  { href: '/profile', label: '프로필' },
  { href: '/portfolio', label: '포트폴리오' },
  { href: '/blog', label: '블로그' },
];

const STORAGE_KEY = 'codaloft:planet:stars';
const CHARACTER_KEY = 'codaloft:planet:character';
function buildStops(projects: Record<string, ProjectBrief>): Stop[] {
  return SITES.map((s): Stop => {
    const project = projects[s.id];
    if (project) {
      return {
        site: s.id,
        nav: project.title,
        eyebrow: '프로젝트',
        title: project.title,
        body: project.subtitle,
        project,
        links: [{ href: `/portfolio/${project.id}`, label: '자세히 보기' }],
      };
    }
    switch (s.id) {
      case 'rocket':
        return {
          site: s.id,
          nav: '도착',
          eyebrow: 'CODALOFT',
          title: '프론트엔드 개발자 김준희',
          body: '시각디자인을 전공하고 프론트엔드 개발자로 전향했습니다. React, Next.js, TypeScript로 만든 프로젝트와 그 과정에서 배운 것들을 이 행성에 모아 두었습니다. 스크롤하면 행성이 돌고, 건물을 누르면 그곳으로 갑니다.',
          links: [
            { href: '/portfolio', label: '포트폴리오 보기' },
            { href: '/blog', label: '블로그 읽기' },
          ],
        };
      case 'lighthouse':
        return {
          site: s.id,
          nav: '소개',
          eyebrow: '소개',
          title: '이 행성을 만든 사람',
          body: '시각디자인을 전공하고 UI/UX 디자이너로 2년 4개월 일하다 프론트엔드 개발자로 전향했습니다. 지금은 화면 안쪽만 보지 않고 백엔드 API 계약, 배포, 인프라, 기획까지 시스템 전체 구조를 파악한 상태에서 프론트엔드가 맡을 범위를 정하고 그 범위는 끝까지 책임지는 방식으로 일합니다.',
          links: [{ href: '/profile', label: '프로필 보기' }],
        };
      case 'library':
        return {
          site: s.id,
          nav: '블로그',
          eyebrow: '블로그',
          title: '만들면서 배운 것을 적어 둡니다',
          body: '프로젝트를 하면서 배운 것과 공부한 내용을 블로그에 기록합니다.',
          links: [{ href: '/blog', label: '글 목록 보기' }],
        };
      default:
        return {
          site: s.id,
          nav: '연락',
          eyebrow: '연락',
          title: '편지를 보내 주세요',
          body: '함께 만들고 싶은 것이 있거나 궁금한 점이 있으면 메일을 보내 주세요.',
          mail: true,
          links: [{ href: 'https://github.com/Yeonji-Gonji', label: '깃허브', external: true }],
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

function loadCharacter(): Species | null {
  try {
    const raw = window.localStorage.getItem(CHARACTER_KEY);
    return isSpecies(raw) ? raw : null;
  } catch {
    return null;
  }
}

const WEATHER_KINDS: WeatherKind[] = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'];
/** 조이스틱을 끝까지 민 것으로 치는 거리(픽셀) */
const STICK_REACH = 52;

function isWeatherKind(value: string | null): value is WeatherKind {
  return WEATHER_KINDS.includes(value as WeatherKind);
}

/** 글자를 입력하는 자리에서는 걷는 키를 가로채지 않습니다. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function WeatherIcon({ kind }: { kind: WeatherKind }) {
  const cloud = 'M7 18.5h9.5a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 6.6 11.1 3.75 3.75 0 0 0 7 18.5Z';
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="none" strokeLinecap="round">
      {kind === 'clear' && (
        <>
          <circle cx="12" cy="12" r="4.4" fill="#FFD166" />
          <path
            d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"
            stroke="#FFD166"
            strokeWidth="1.8"
          />
        </>
      )}
      {kind !== 'clear' && (
        <path
          d={cloud}
          transform={kind === 'cloudy' || kind === 'fog' ? undefined : 'translate(0 -3)'}
          fill={kind === 'storm' ? '#B9C2D6' : '#FFF8EE'}
        />
      )}
      {kind === 'fog' && <path d="M4 21h12M9 23.2h11" stroke="#FFF8EE" strokeWidth="1.6" opacity="0.8" />}
      {kind === 'rain' && <path d="M8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3" stroke="#8FD3FF" strokeWidth="1.8" />}
      {kind === 'snow' && (
        <>
          <circle cx="8" cy="19.5" r="1.3" fill="#FFFFFF" />
          <circle cx="12.5" cy="21" r="1.3" fill="#FFFFFF" />
          <circle cx="16.5" cy="19.2" r="1.3" fill="#FFFFFF" />
        </>
      )}
      {kind === 'storm' && <path d="M13 15.5l-3 4h3l-1.5 3.5" stroke="#FFD166" strokeWidth="1.9" strokeLinejoin="round" />}
    </svg>
  );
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
  /** 서버가 받아온 실제 날씨. 받기 전과 받지 못했을 때는 기본값(맑음)입니다. */
  const [liveWeather, setLiveWeather] = useState<Weather>(FALLBACK_WEATHER);
  /** 주소에 ?weather= 를 붙여 다른 날씨를 미리 보는 선택. live 면 실제 날씨를 그대로 씁니다. */
  const [preview, setPreview] = useState<'live' | WeatherKind>('live');
  const [weatherOpen, setWeatherOpen] = useState(false);
  /** 터치 조이스틱의 고리를 그릴 자리. 손가락이 닿아 있는 동안에만 값이 있습니다. */
  const [pad, setPad] = useState<{ x: number; y: number } | null>(null);
  const [character, setCharacter] = useState<Species>(DEFAULT_SPECIES);
  /** 캐릭터 선택 화면. first 는 처음 온 방문자에게 행성보다 먼저 띄운 것이고, change 는 단추로 다시 연 것입니다. */
  const [picker, setPicker] = useState<'closed' | 'first' | 'change'>('closed');
  const [mailOpen, setMailOpen] = useState(false);
  /** 좁은 화면에서 접어 두는 페이지 메뉴 */
  const [menuOpen, setMenuOpen] = useState(false);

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
    weather: FALLBACK_WEATHER,
    nearest: -1,
    greet: false,
  });
  /** 선택 화면이나 편지 쓰기 창이 떠 있는 동안에는 걷는 키와 조이스틱을 받지 않습니다. */
  const picking = useRef(false);
  const characterButton = useRef<HTMLButtonElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  const celebrateTimer = useRef<number | undefined>(undefined);
  const keys = useRef(new Set<string>());
  const canWalk = useRef(false);
  const stickOrigin = useRef<{ id: number; x: number; y: number } | null>(null);

  // 처음 한 번: 3D 가능 여부, 저장된 별 조각, 기존 사이트의 머리말 숨김
  useEffect(() => {
    const drawable = canUseWebGL();
    canWalk.current = drawable;
    setWebgl(drawable ? 'ok' : 'none');
    const saved = loadCollected();
    control.current.collected = saved;
    setCollected(saved);
    setTouch(window.matchMedia('(pointer: coarse)').matches);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    control.current.calm = reduced;
    setCalm(reduced);
    // 주소에 ?debug 를 붙이면 동작 확인 스크립트가 조작 값을 읽고 쓸 수 있습니다.
    const query = new URLSearchParams(window.location.search);
    if (query.has('debug')) {
      (window as unknown as { __planet?: PlanetControl }).__planet = control.current;
    }
    // 주소에 ?weather=rain 처럼 붙이면 그 날씨로 미리 봅니다.
    const asked = query.get('weather');
    if (isWeatherKind(asked)) setPreview(asked);
    // 캐릭터: 주소에 ?character=fox 처럼 붙였거나 전에 고른 기록이 있으면 그대로 쓰고, 없으면 선택 화면부터 띄웁니다.
    const askedCharacter = query.get('character');
    const savedCharacter = isSpecies(askedCharacter) ? askedCharacter : loadCharacter();
    if (savedCharacter) setCharacter(savedCharacter);
    else if (drawable) {
      picking.current = true;
      document.documentElement.style.overflow = 'hidden';
      setPicker('first');
    }
    document.documentElement.classList.add('planet-home');
    return () => {
      document.documentElement.classList.remove('planet-home');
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

  // 실제 날씨: 사이트 서버가 받아 둔 값을 가져옵니다. 받지 못하면 맑은 날로 둡니다.
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/weather', { signal: abort.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Weather | null) => {
        if (data && isWeatherKind(data.kind)) setLiveWeather(data);
      })
      .catch(() => {
        // 날씨가 없어도 사이트는 그대로 보입니다.
      });
    return () => abort.abort();
  }, []);

  const weather = preview === 'live' ? liveWeather : sampleWeather(preview);
  useEffect(() => {
    control.current.weather = preview === 'live' ? liveWeather : sampleWeather(preview);
  }, [liveWeather, preview]);

  const openPicker = useCallback(() => {
    if (control.current.mode !== 'tour') return;
    picking.current = true;
    document.documentElement.style.overflow = 'hidden';
    setPicker('change');
  }, []);

  /** 선택 화면을 닫습니다. 고른 캐릭터가 있으면 바꾸고, 닫기만 했으면 지금 캐릭터를 그대로 둡니다. */
  const closePicker = useCallback(
    (picked: Species | null) => {
      const next = picked ?? character;
      try {
        window.localStorage.setItem(CHARACTER_KEY, next);
      } catch {
        // 저장이 막힌 브라우저에서는 이번 방문 동안만 기억합니다.
      }
      picking.current = false;
      document.documentElement.style.overflow = '';
      // 처음 골랐거나 다른 캐릭터로 바꿨으면 그 캐릭터가 한 번 뛰고 손을 흔듭니다.
      if (picker === 'first' || next !== character) control.current.greet = true;
      setCharacter(next);
      setPicker('closed');
      if (picker === 'change') window.requestAnimationFrame(() => characterButton.current?.focus());
    },
    [character, picker],
  );

  const openMail = useCallback(() => {
    picking.current = true;
    setMailOpen(true);
  }, []);

  const closeMail = useCallback(() => {
    picking.current = false;
    setMailOpen(false);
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
    if (control.current.mode === next) return;
    control.current.mode = next;
    control.current.moveX = 0;
    control.current.moveY = 0;
    keys.current.clear();
    setStick([0, 0]);
    document.documentElement.style.overflow = next === 'play' ? 'hidden' : '';
    if (next === 'tour') {
      setCelebrate('none');
      // 걷다가 멈춘 곳에서 가장 가까운 구역부터 이어서 둘러봅니다.
      const nearest = control.current.nearest;
      if (nearest >= 0) {
        const step = spacer.current?.offsetHeight ?? window.innerHeight;
        window.scrollTo({ top: nearest * step, behavior: 'instant' });
      }
    }
    setMode(next);
  }, []);

  // 키보드: 걷는 키를 누르면 그 자리에서 걷기가 됩니다.
  useEffect(() => {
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
      if (picking.current) return;
      const playing = control.current.mode === 'play';
      if (playing && e.code === 'Escape') {
        changeMode('tour');
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (playing && e.code === 'Space') {
        // 단추에 초점이 있으면 스페이스는 그 단추를 누르는 데 씁니다.
        if (e.target instanceof HTMLElement && e.target.closest('button, a')) return;
        e.preventDefault();
        control.current.hop = true;
        return;
      }
      if (!KEY_AXES[e.code]) return;
      if (!playing) {
        if (!canWalk.current) return;
        changeMode('play');
      }
      e.preventDefault();
      keys.current.add(e.code);
      apply();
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
  }, [changeMode]);

  // 걷는 중에 스크롤하면 둘러보기로 돌아옵니다.
  useEffect(() => {
    if (mode !== 'play') return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) >= 4) changeMode('tour');
    };
    window.addEventListener('wheel', wheel, { passive: true });
    return () => window.removeEventListener('wheel', wheel);
  }, [mode, changeMode]);

  // 터치 조이스틱: 손가락이 처음 닿은 자리가 가운데가 되고, 거기서 민 방향과 거리만큼 걷습니다.
  // 둘러보기의 작은 조이스틱에서 시작해도 같은 손가락으로 이어서 걷도록 창 전체에서 움직임을 받습니다.
  const startStick = (e: ReactPointerEvent<HTMLElement>) => {
    if (stickOrigin.current || !canWalk.current || picking.current) return;
    changeMode('play');
    stickOrigin.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setPad({ x: e.clientX, y: e.clientY });
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const origin = stickOrigin.current;
      if (!origin || e.pointerId !== origin.id) return;
      let x = (e.clientX - origin.x) / STICK_REACH;
      let y = -(e.clientY - origin.y) / STICK_REACH;
      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      control.current.moveX = x;
      control.current.moveY = y;
      setStick([x, y]);
    };
    const end = (e: PointerEvent) => {
      const origin = stickOrigin.current;
      if (!origin || e.pointerId !== origin.id) return;
      stickOrigin.current = null;
      control.current.moveX = 0;
      control.current.moveY = 0;
      setStick([0, 0]);
      setPad(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, []);

  const found = collected.filter(Boolean).length;
  const playing = mode === 'play';

  return (
    <div data-planet-root className="relative z-[200] text-[#2B2D5B]">
      <style>{`
        html.planet-home header,
        html.planet-home canvas:not([data-planet-root] canvas),
        body:has([data-planet-root]) header,
        body:has([data-planet-root]) div.fixed.bg-point { display: none !important; }
        html.planet-home body, body:has([data-planet-root]) { background: #2B2A6B; }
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
          // 선택 화면이 떠 있는 동안에는 행성을 계속 그리지 않습니다. 첫 장면만 그려 두어 재질 준비를 미리 끝냅니다.
          frameloop={picker === 'closed' ? 'always' : 'demand'}
          style={{ position: 'fixed', inset: 0, touchAction: playing ? 'none' : 'pan-y' }}
        >
          <PlanetScene
            control={control}
            activeStop={playing ? -1 : active}
            calm={calm}
            species={character}
            onSelectStop={goTo}
          />
        </Canvas>
      )}

      {picker !== 'closed' && (
        <CharacterPicker
          current={character}
          first={picker === 'first'}
          onPick={closePicker}
          onClose={() => closePicker(null)}
        />
      )}

      <EmailModal isOpen={mailOpen} onClose={closeMail} />

      {/* 선택 화면이 떠 있는 동안에는 그 뒤의 글과 단추를 감추고 초점과 클릭도 받지 않게 합니다. */}
      <div inert={picker !== 'closed'} className={picker === 'closed' ? undefined : 'opacity-0'}>
        {/* 스크롤 길이를 만드는 빈 칸. 한 칸이 구역 하나입니다. */}
        <div aria-hidden>
          {stops.map((stop, i) => (
            <div key={stop.site} ref={i === 0 ? spacer : undefined} className="h-[100svh]" />
          ))}
        </div>

        {/* 구역마다의 글. 화면에는 지금 구역의 글만 보이고, 나머지도 검색엔진과 화면 낭독기가 읽도록 가리지 않습니다. */}
        <div
          data-planet-stops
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
                  {(stop.mail || stop.links) && (
                    <div className="mt-5 flex flex-wrap gap-2">
                      {stop.mail && (
                        <button
                          type="button"
                          data-planet-mail
                          onClick={openMail}
                          tabIndex={shown ? 0 : -1}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#2B2D5B] px-4 py-2.5 text-[14px] font-semibold text-[#FFF8EE]"
                        >
                          이메일 보내기
                        </button>
                      )}
                      {stop.links?.map((link, n) =>
                        link.external ? (
                          <a
                            key={link.href}
                            href={link.href}
                            target="_blank"
                            rel="noreferrer"
                            tabIndex={shown ? 0 : -1}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#2B2D5B]/10 px-4 py-2.5 text-[14px] font-semibold text-[#2B2D5B]"
                          >
                            {link.label}
                          </a>
                        ) : (
                          <Link
                            key={link.href}
                            href={link.href}
                            tabIndex={shown ? 0 : -1}
                            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[14px] font-semibold transition-transform hover:translate-x-0.5 ${
                              n === 0 && !stop.mail
                                ? 'bg-[#2B2D5B] text-[#FFF8EE]'
                                : 'bg-[#2B2D5B]/10 text-[#2B2D5B]'
                            }`}
                          >
                            {link.label}
                            <span aria-hidden>→</span>
                          </Link>
                        ),
                      )}
                    </div>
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
        </div>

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
          CODALOFT
        </p>

        {/* 일반 페이지로 가는 메뉴. 넓은 화면에서는 펼쳐 두고 좁은 화면에서는 단추로 접습니다. */}
        {!playing && (
          <nav aria-label="사이트 메뉴" data-planet-menu className="fixed right-3 top-2.5 z-10 md:right-6 md:top-5">
            <ul className="hidden gap-1.5 md:flex">
              {PAGE_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="block rounded-full bg-[#1B1A4A]/60 px-3.5 py-2 text-[13.5px] font-semibold text-[#FFF8EE] backdrop-blur-sm transition-colors hover:bg-[#FFF8EE] hover:text-[#2B2D5B]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="planet-page-menu"
              className="ml-auto block rounded-full bg-[#1B1A4A]/60 px-3.5 py-1.5 text-[13px] font-semibold text-[#FFF8EE] backdrop-blur-sm md:hidden"
            >
              메뉴
            </button>
            {menuOpen && (
              <ul
                id="planet-page-menu"
                className="mt-2 w-36 rounded-2xl bg-[#1B1A4A]/90 p-1.5 backdrop-blur-sm md:hidden"
              >
                {PAGE_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="block rounded-xl px-3 py-2.5 text-[14px] font-semibold text-[#FFF8EE]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </nav>
        )}

        {webgl === 'none' && (
          <p className="fixed inset-x-4 top-16 rounded-2xl bg-[#FFF8EE]/95 p-4 text-center text-[14px] md:inset-x-auto md:right-6 md:w-80">
            이 브라우저에서는 3D를 그릴 수 없어 글만 보여 드립니다.
          </p>
        )}

        {/* 날씨: 지금 반영된 날씨를 보여 주고, 누르면 날씨 자료의 출처를 보여 줍니다. */}
        <div
          data-planet-weather
          className={`fixed left-4 top-12 z-10 text-[#FFF8EE] md:left-[5vw] md:top-14 ${
            playing ? 'hidden md:left-auto md:right-7 md:top-7 md:block' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => setWeatherOpen((open) => !open)}
            aria-expanded={weatherOpen}
            className="flex items-center gap-2 rounded-2xl bg-[#1B1A4A]/60 py-1.5 pl-2.5 pr-3.5 text-left backdrop-blur-sm"
          >
            <WeatherIcon kind={weather.kind} />
            <span>
              <span className="block text-[13px] font-bold leading-tight">
                {weather.place} {WEATHER_LABEL[weather.kind]}
                {weather.temperature !== null && ` ${weather.temperature.toFixed(1)}°C`}
              </span>
              <span className="block text-[11px] leading-tight opacity-75">
                {preview !== 'live' ? '미리보기' : weather.live ? '지금 날씨' : '날씨 받는 중'}
                {' · '}
                {WEATHER_SOURCE.name}
              </span>
            </span>
          </button>
          {weatherOpen && (
            <div className={`mt-2 w-52 rounded-2xl bg-[#1B1A4A]/85 p-3 backdrop-blur-sm ${playing ? 'md:ml-auto' : ''}`}>
              <p className="text-[12px] leading-relaxed opacity-90">
                {weather.place}의 지금 날씨를 받아 행성의 하늘과 날씨에 반영합니다.
              </p>
              <a
                href={WEATHER_SOURCE.url}
                target="_blank"
                rel="noreferrer"
                className="mt-2.5 block text-[11px] underline opacity-75"
              >
                날씨 자료: {WEATHER_SOURCE.name} (CC BY 4.0)
              </a>
            </div>
          )}
          {webgl === 'ok' && !playing && (
            <button
              ref={characterButton}
              type="button"
              data-planet-character
              onClick={openPicker}
              aria-label={`캐릭터 바꾸기. 지금은 ${plushCharacter(character).animal} ${plushCharacter(character).name}`}
              className="mt-2 flex items-center gap-1.5 rounded-full bg-[#1B1A4A]/60 py-1.5 pl-3 pr-3.5 text-[12.5px] font-semibold backdrop-blur-sm"
            >
              <span className="opacity-75">캐릭터</span>
              {plushCharacter(character).name}
              <span className="opacity-75">· 바꾸기</span>
            </button>
          )}
        </div>

        {/* 걷기 안내. 단추가 아니라 안내이고, 걷는 키를 누르면 바로 걷기가 됩니다. */}
        {webgl === 'ok' && !playing && !touch && (
          <p
            data-planet-hint
            className="pointer-events-none fixed right-4 top-12 flex items-center gap-2 rounded-full bg-[#1B1A4A]/60 px-3.5 py-2 text-[13px] font-medium text-[#FFF8EE] backdrop-blur-sm md:bottom-7 md:right-7 md:top-auto md:text-[13.5px]"
          >
            <span aria-hidden className="flex gap-1">
              {['W', 'A', 'S', 'D'].map((key) => (
                <kbd
                  key={key}
                  className="rounded-md bg-[#FFF8EE]/90 px-1.5 py-0.5 font-sans text-[11.5px] font-bold text-[#2B2D5B]"
                >
                  {key}
                </kbd>
              ))}
            </span>
            <span>
              <span className="sr-only">WASD </span>나 방향키를 누르면 행성을 걷습니다
            </span>
            <span className="rounded-full bg-[#FFD166] px-2 py-0.5 text-[12px] font-bold text-[#2B2D5B]">
              별 {found}/{STAR_SPOTS.length}
            </span>
          </p>
        )}

        {/* 터치 화면: 둘러보기에도 작은 조이스틱이 떠 있고, 밀면 그 손가락 그대로 걷기가 됩니다. */}
        {webgl === 'ok' && touch && (
          <button
            type="button"
            data-planet-knob
            aria-label="조이스틱을 밀어 행성 걷기"
            tabIndex={playing ? -1 : 0}
            onPointerDown={startStick}
            onClick={() => changeMode('play')}
            className={`fixed right-4 flex touch-none select-none flex-col items-center gap-1.5 transition-opacity duration-200 ${
              playing ? `opacity-0 ${pad ? '' : 'pointer-events-none'}` : 'opacity-100'
            }`}
            style={{ bottom: 'calc(42svh + 2rem)' }}
          >
            <span className="relative block h-16 w-16 rounded-full border-2 border-[#FFF8EE]/60 bg-[#1B1A4A]/45">
              <span className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FFF8EE]/90" />
            </span>
            <span className="rounded-full bg-[#1B1A4A]/60 px-2 py-0.5 text-[11.5px] font-semibold text-[#FFF8EE]">
              밀어서 걷기 · 별 {found}/{STAR_SPOTS.length}
            </span>
          </button>
        )}

        {/* 걷기 모드 조작 */}
        {playing && (
          <>
            {touch && (
              <div
                data-planet-pad
                aria-hidden
                className="fixed inset-0 touch-none"
                onPointerDown={startStick}
              />
            )}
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
            {celebrate !== 'banner' && near >= 0 && (stops[near].mail || stops[near].links?.[0]) && (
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
                {stops[near].mail ? (
                  <button
                    type="button"
                    onClick={openMail}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#2B2D5B] px-3.5 py-2 text-[13.5px] font-semibold text-[#FFF8EE]"
                  >
                    이메일 보내기
                  </button>
                ) : (
                  stops[near].links?.[0] && (
                    <Link
                      href={stops[near].links[0].href}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#2B2D5B] px-3.5 py-2 text-[13.5px] font-semibold text-[#FFF8EE]"
                    >
                      {stops[near].links[0].label}
                      <span aria-hidden>→</span>
                    </Link>
                  )
                )}
              </aside>
            )}
            {touch ? (
              <>
                <div
                  data-planet-stick
                  aria-hidden
                  className={`pointer-events-none fixed h-32 w-32 rounded-full border-2 border-[#FFF8EE]/50 bg-[#1B1A4A]/35 ${
                    pad ? '' : 'bottom-8 left-8'
                  }`}
                  style={pad ? { left: pad.x - 64, top: pad.y - 64 } : undefined}
                >
                  <div
                    className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-[#FFF8EE]/90"
                    style={{
                      transform: `translate(calc(-50% + ${stick[0] * 36}px), calc(-50% + ${-stick[1] * 36}px))`,
                    }}
                  />
                </div>
                {!pad && (
                  <p className="pointer-events-none fixed bottom-2 left-4 text-[11.5px] font-medium text-[#FFF8EE]/85">
                    화면 어디든 밀어서 걷기
                  </p>
                )}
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
              <p className="fixed bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#1B1A4A]/70 px-5 py-2.5 text-[14px] font-medium text-[#FFF8EE]">
                방향키나 WASD로 걷기 · 스페이스로 점프 · Esc나 스크롤로 둘러보기
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
