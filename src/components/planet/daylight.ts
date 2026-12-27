/**
 * 행성의 하루. 둘러보기 위치에 따라 하늘빛과 조명이 노을, 밤, 새벽, 한낮을 거쳐 다시 노을로 돌아옵니다.
 *
 * 구역 하나에 시간대 하나가 대응하므로 KEYS 의 수는 구역 수와 같아야 합니다.
 * 걷기에서는 시간이 저절로 흐르고, 마지막 시간대 다음은 첫 시간대로 이어집니다.
 */
import { Color, LinearSRGBColorSpace } from 'three';

interface Key {
  /** 하늘 그라데이션의 다섯 색(위에서 아래) */
  sky: [string, string, string, string, string];
  /** 하늘에 뜬 해의 화면상 자리(왼쪽 아래가 0, 0), 색, 크기, 번지는 세기 */
  orb: [number, number];
  orbColor: string;
  orbSize: number;
  orbHalo: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  sun: string;
  sunPower: number;
  rim: string;
  rimPower: number;
  /** 행성 둘레의 대기 빛 */
  air: string;
  /** 별과 달이 보이는 정도 */
  stars: number;
  /** 창에 불이 켜진 정도 */
  glow: number;
  /** 지금 구역 앞을 비추는 등불의 세기 */
  lamp: number;
}

const KEYS: Key[] = [
  {
    // 도착: 노을
    sky: ['#25245F', '#4B41B8', '#8E5CC4', '#E07F8E', '#F7A24B'],
    orb: [0.5, -0.08],
    orbColor: '#FFC46B',
    orbSize: 0,
    orbHalo: 0.5,
    hemiSky: '#CBD4FF',
    hemiGround: '#F4AD7C',
    hemi: 1.55,
    sun: '#FFE9CC',
    sunPower: 2.7,
    rim: '#93A4FF',
    rimPower: 0.9,
    air: '#DCE6FF',
    stars: 0.75,
    glow: 1,
    lamp: 0.3,
  },
  {
    // 소개: 초저녁
    sky: ['#15153F', '#2A2B7C', '#51409F', '#96529F', '#DB7480'],
    orb: [0.44, -0.2],
    orbColor: '#FF9A7A',
    orbSize: 0,
    orbHalo: 0.25,
    hemiSky: '#A3AEF5',
    hemiGround: '#B98394',
    hemi: 1.2,
    sun: '#D5D4FF',
    sunPower: 1.9,
    rim: '#7E8DFF',
    rimPower: 1.0,
    air: '#B4BEFF',
    stars: 1,
    glow: 1,
    lamp: 0.8,
  },
  {
    // 상점: 밤
    sky: ['#0A0B28', '#131646', '#1D2163', '#2B2C7A', '#46398A'],
    orb: [0.5, -0.4],
    orbColor: '#8E7BD0',
    orbSize: 0,
    orbHalo: 0,
    hemiSky: '#8794EC',
    hemiGround: '#5F529B',
    hemi: 1.05,
    sun: '#B4C0FF',
    sunPower: 1.45,
    rim: '#6F7DFF',
    rimPower: 1.1,
    air: '#93A0FF',
    stars: 1,
    glow: 1,
    lamp: 1.2,
  },
  {
    // 블록 공방: 먼동
    sky: ['#0F1238', '#202667', '#463D8F', '#8A56A0', '#DD7C8C'],
    orb: [0.86, 0.2],
    orbColor: '#FF8FA0',
    orbSize: 0,
    orbHalo: 0.3,
    hemiSky: '#98A3F0',
    hemiGround: '#9A6F9E',
    hemi: 1.15,
    sun: '#C6C8FF',
    sunPower: 1.7,
    rim: '#8A8CFF',
    rimPower: 1.0,
    air: '#B2B4FF',
    stars: 0.8,
    glow: 1,
    lamp: 0.9,
  },
  {
    // 전시 돔: 해돋이
    sky: ['#3D4FAE', '#7386DA', '#B9A1E2', '#F6B7BB', '#FFDCA6'],
    orb: [0.85, 0.6],
    orbColor: '#FFE0B0',
    orbSize: 0.04,
    orbHalo: 0.55,
    hemiSky: '#DFE4FF',
    hemiGround: '#F7C4AA',
    hemi: 1.5,
    sun: '#FFDCC6',
    sunPower: 2.4,
    rim: '#AAB7FF',
    rimPower: 0.8,
    air: '#F4E6FF',
    stars: 0.12,
    glow: 0.6,
    lamp: 0.2,
  },
  {
    // 수영장: 한낮
    sky: ['#2877D8', '#4795E8', '#74B8F2', '#A6D7F7', '#D6EEFA'],
    orb: [0.62, 0.92],
    orbColor: '#FFFBE6',
    orbSize: 0.04,
    orbHalo: 0.45,
    hemiSky: '#EAF4FF',
    hemiGround: '#E9D6AB',
    hemi: 1.75,
    sun: '#FFF8E8',
    sunPower: 2.9,
    rim: '#C2E2FF',
    rimPower: 0.6,
    air: '#FFFFFF',
    stars: 0,
    glow: 0.2,
    lamp: 0,
  },
  {
    // 도서관: 오후
    sky: ['#3568CB', '#6B8FDE', '#B3AEE4', '#F3C6A6', '#FFD88A'],
    orb: [0.4, 0.87],
    orbColor: '#FFEFC2',
    orbSize: 0.038,
    orbHalo: 0.5,
    hemiSky: '#F2E9FF',
    hemiGround: '#F6C690',
    hemi: 1.65,
    sun: '#FFE3B4',
    sunPower: 2.9,
    rim: '#A9B9FF',
    rimPower: 0.7,
    air: '#FFF1DC',
    stars: 0,
    glow: 0.45,
    lamp: 0,
  },
  {
    // 우체국: 해넘이
    sky: ['#2B2A72', '#5C46B6', '#A65EBF', '#EF8088', '#FFAB50'],
    orb: [0.44, 0.6],
    orbColor: '#FFCB78',
    orbSize: 0.05,
    orbHalo: 0.6,
    hemiSky: '#D4D2FF',
    hemiGround: '#F5A877',
    hemi: 1.5,
    sun: '#FFD4A8',
    sunPower: 2.65,
    rim: '#98A2FF',
    rimPower: 0.9,
    air: '#E6DFFF',
    stars: 0.45,
    glow: 0.95,
    lamp: 0.35,
  },
];

/** 하루를 이루는 시간대의 수. 구역 수와 같습니다. */
export const DAY_LENGTH = KEYS.length;

export interface Daylight {
  /** 하늘 그라데이션의 다섯 색. 화면에 보이는 색 그대로 섞도록 변환하지 않은 값입니다. */
  sky: Color[];
  orbColor: Color;
  orbX: number;
  orbY: number;
  orbSize: number;
  orbHalo: number;
  hemiSky: Color;
  hemiGround: Color;
  hemi: number;
  sun: Color;
  sunPower: number;
  rim: Color;
  rimPower: number;
  air: Color;
  stars: number;
  glow: number;
  lamp: number;
}

/** 하늘은 화면 색 공간에서 그대로 섞어야 CSS 그라데이션과 같은 빛깔이 납니다. */
const raw = (hex: string) => new Color().setStyle(hex, LinearSRGBColorSpace);

function parse(key: Key): Daylight {
  return {
    sky: key.sky.map(raw),
    orbColor: raw(key.orbColor),
    orbX: key.orb[0],
    orbY: key.orb[1],
    orbSize: key.orbSize,
    orbHalo: key.orbHalo,
    hemiSky: new Color(key.hemiSky),
    hemiGround: new Color(key.hemiGround),
    hemi: key.hemi,
    sun: new Color(key.sun),
    sunPower: key.sunPower,
    rim: new Color(key.rim),
    rimPower: key.rimPower,
    air: new Color(key.air),
    stars: key.stars,
    glow: key.glow,
    lamp: key.lamp,
  };
}

const PARSED = KEYS.map(parse);

export function createDaylight(): Daylight {
  return parse(KEYS[0]);
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** time 은 시간대 번호(0 이상 DAY_LENGTH 미만)이고 범위를 넘으면 하루를 돌아 이어집니다. */
export function sampleDaylight(time: number, out: Daylight): void {
  const wrapped = ((time % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH;
  const i0 = Math.floor(wrapped) % DAY_LENGTH;
  const a = PARSED[i0];
  const b = PARSED[(i0 + 1) % DAY_LENGTH];
  const x = Math.min(1, Math.max(0, (wrapped - i0 - 0.12) / 0.76));
  const t = x * x * (3 - 2 * x);
  for (let i = 0; i < out.sky.length; i++) out.sky[i].copy(a.sky[i]).lerp(b.sky[i], t);
  out.orbColor.copy(a.orbColor).lerp(b.orbColor, t);
  out.orbX = mix(a.orbX, b.orbX, t);
  out.orbY = mix(a.orbY, b.orbY, t);
  out.orbSize = mix(a.orbSize, b.orbSize, t);
  out.orbHalo = mix(a.orbHalo, b.orbHalo, t);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
  out.hemi = mix(a.hemi, b.hemi, t);
  out.sun.copy(a.sun).lerp(b.sun, t);
  out.sunPower = mix(a.sunPower, b.sunPower, t);
  out.rim.copy(a.rim).lerp(b.rim, t);
  out.rimPower = mix(a.rimPower, b.rimPower, t);
  out.air.copy(a.air).lerp(b.air, t);
  out.stars = mix(a.stars, b.stars, t);
  out.glow = mix(a.glow, b.glow, t);
  out.lamp = mix(a.lamp, b.lamp, t);
}
