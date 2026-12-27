/**
 * 동물 인형의 형태 정의. 모델 파일 없이 타원체와 둥근 막대를 녹여 붙여 만듭니다.
 * 좌표의 원점은 두 발 사이 바닥이고 +z 가 앞(얼굴 방향), +y 가 위이며, 키는 1 안팎입니다.
 * 몸통과 머리는 한 덩어리로 만들고 귀, 팔, 발, 꼬리는 따로 만들어 관절에서 움직입니다.
 *
 * 털 재질의 바탕색은 흰색으로 두고 부위별 색을 정점마다 넣으므로, 한 인형 안에서 여러 색을 씁니다.
 */
import type { BufferGeometry } from 'three';
import { blend, ellipsoid, meshSdf, roundCone, sphere, squash, surfaceAlong, type Sdf } from './sdf';

export type Species = 'cat' | 'puppy' | 'fox' | 'panda' | 'penguin' | 'koala' | 'lion' | 'sheep';

export interface PlushCharacter {
  species: Species;
  /** 화면에 적는 이름 */
  name: string;
  /** 어떤 동물인지 */
  animal: string;
  /** 이름이 된 음악 용어의 뜻 */
  meaning: string;
}

/**
 * 방문자가 고를 수 있는 캐릭터. 적힌 순서가 선택 화면에 놓이는 순서입니다.
 * 이름은 음악 용어에서 땄습니다. 사이트 이름의 '코다'가 곡을 맺는 부분을 가리키는 말이기도 해서,
 * 기본 캐릭터인 고양이에게 그 이름을 주고 나머지도 걸음새와 생김새에 맞는 용어로 맞췄습니다.
 */
export const PLUSH_CAST: ReadonlyArray<PlushCharacter> = [
  { species: 'cat', name: '코다', animal: '고양이', meaning: '곡을 맺는 마지막 부분' },
  { species: 'puppy', name: '론도', animal: '강아지', meaning: '같은 가락으로 자꾸 돌아오는 곡' },
  { species: 'fox', name: '비바체', animal: '여우', meaning: '아주 생기 있게' },
  { species: 'panda', name: '안단테', animal: '판다', meaning: '걷는 빠르기로' },
  { species: 'penguin', name: '폴카', animal: '펭귄', meaning: '통통 튀는 두 박자 춤곡' },
  { species: 'koala', name: '라르고', animal: '코알라', meaning: '아주 느리게' },
  { species: 'lion', name: '포르테', animal: '사자', meaning: '세게' },
  { species: 'sheep', name: '돌체', animal: '양', meaning: '부드럽고 달콤하게' },
];

/** 고르지 않은 방문자에게 보이는 캐릭터 */
export const DEFAULT_SPECIES: Species = 'cat';

export function isSpecies(value: unknown): value is Species {
  return PLUSH_CAST.some((c) => c.species === value);
}

export function plushCharacter(species: Species): PlushCharacter {
  return PLUSH_CAST.find((c) => c.species === species) ?? PLUSH_CAST[0];
}

export type Joint = 'earL' | 'earR' | 'armL' | 'armR' | 'footL' | 'footR' | 'tail';

type V3 = [number, number, number];
type RGB = [number, number, number];
type At<T> = (x: number, y: number, z: number) => T;

export interface PlushPart {
  geometry: BufferGeometry;
  /** 관절 위치(인형 기준). 부위의 메시는 이 점을 원점으로 만듭니다 */
  pivot: V3;
}

export interface PlushModel {
  species: Species;
  torso: BufferGeometry;
  parts: Partial<Record<Joint, PlushPart>>;
  eyes: [V3, V3];
  eyeRadius: number;
  nose: { position: V3; scale: V3; color: string } | null;
  /** 부리. 털이 없는 매끈한 뿔 모양입니다 */
  beak: { position: V3; radius: number; length: number; color: string } | null;
  fur: { length: number; density: number; rootShade: number; curl?: number; thickness?: number };
  /** 귀가 흔들리는 정도. soft 는 늘어진 귀처럼 크게 출렁입니다 */
  ears: 'stiff' | 'soft';
}

/** 정점 색은 선형 공간 값이어야 합니다 */
const hex = (c: string): RGB => {
  const n = parseInt(c.slice(1), 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
};

const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = Math.min(1, Math.max(0, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 타원체 안이면 1 보다 작고 밖이면 1 보다 큽니다 */
const within = (x: number, y: number, z: number, c: V3, r: V3) =>
  Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]);

/** 타원체 모양의 무늬. 안쪽이 1, 바깥이 0 이고 경계는 부드럽습니다 */
const patch = (c: V3, r: V3, inner = 0.9, outer = 1.3): At<number> => (x, y, z) =>
  1 - smooth(inner, outer, within(x, y, z, c, r));

interface Spec {
  torso: Sdf;
  head: V3;
  /** 코 둘레. 털을 짧게 깎아 얼굴이 묻히지 않게 합니다 */
  muzzle: { center: V3; radii: V3 };
  torsoColor: At<RGB>;
  /** 몸통의 털 길이 배율. 갈기처럼 긴 곳과 얼굴처럼 짧은 곳을 정합니다 */
  torsoFur?: At<number>;
  ear?: { pivot: V3; sdf: Sdf; min: V3; max: V3; fur: At<number>; color: At<RGB>; soft?: boolean };
  /** color 의 t 는 어깨에서 0, 손끝에서 1 */
  arm: { pivot: V3; tip: V3; r1: number; r2: number; flat?: number; fur?: number; color: (t: number) => RGB };
  foot: { pivot: V3; center: V3; radii: V3; fur?: number; top: RGB; pad: RGB };
  tail?: { pivot: V3; sdf: Sdf; min: V3; max: V3; fur: At<number>; color: At<RGB> };
  eye: { x: number; y: number; radius: number };
  nose?: { scale: V3; color: string };
  beak?: { y: number; radius: number; length: number; color: string };
  fur: PlushModel['fur'];
}

const SPECS: Record<Species, () => Spec> = {
  /* 회색 고양이: 뾰족한 귀, 흰 주둥이와 가슴, 흰 양말, 긴 꼬리 */
  cat: () => {
    const fur = hex('#8f97a6');
    const dark = hex('#69707f');
    const light = hex('#f6f3ee');
    const pink = hex('#f2a7b4');
    const muzzle = { center: [0, 0.7, 0.228] as V3, radii: [0.078, 0.054, 0.058] as V3 };
    const face = patch(muzzle.center, muzzle.radii, 0.95, 1.5);
    const bib = patch([0, 0.37, 0.19], [0.15, 0.24, 0.11]);
    const inner: At<number> = (x, y, z) =>
      smooth(0.006, 0.02, z) *
      smooth(0, 0.05, y) *
      (1 - smooth(0.1, 0.16, y)) *
      (1 - smooth(0.02, 0.05, Math.abs(x - y * 0.16)));
    return {
      torso: blend(
        0.045,
        blend(
          0.14,
          ellipsoid(0, 0.335, 0, 0.245, 0.285, 0.228),
          ellipsoid(0, 0.755, 0.02, 0.275, 0.225, 0.24),
          sphere(0.14, 0.7, 0.1, 0.1),
          sphere(-0.14, 0.7, 0.1, 0.1),
        ),
        ellipsoid(0, 0.7, 0.228, 0.078, 0.054, 0.058),
      ),
      head: [0, 0.755, 0.02],
      muzzle,
      torsoColor: (x, y, z) => {
        // 이마의 줄무늬 세 줄
        const stripe =
          smooth(0.87, 0.93, y) *
          smooth(-0.12, 0, z) *
          Math.max(...[-0.07, 0, 0.07].map((at) => 1 - smooth(0.012, 0.026, Math.abs(x - at))));
        return mix(mix(fur, dark, stripe * 0.85), light, Math.max(face(x, y, z), bib(x, y, z)));
      },
      ear: {
        pivot: [0.155, 0.925, 0],
        sdf: squash(roundCone(0, 0, 0, 0.03, 0.19, -0.01, 0.092, 0.02), 1, 1, 0.5),
        min: [-0.13, -0.1, -0.08],
        max: [0.16, 0.26, 0.08],
        fur: (x, y, z) => 0.55 - 0.35 * inner(x, y, z),
        color: (x, y, z) => mix(fur, pink, inner(x, y, z)),
      },
      arm: {
        pivot: [0.225, 0.52, 0.03],
        tip: [0.06, -0.23, 0.03],
        r1: 0.072,
        r2: 0.064,
        color: (t) => mix(fur, light, smooth(0.55, 0.72, t)),
      },
      foot: { pivot: [0.115, 0.15, 0], center: [0, -0.082, 0.05], radii: [0.09, 0.07, 0.15], top: light, pad: pink },
      tail: {
        pivot: [0, 0.2, -0.2],
        sdf: blend(
          0.05,
          roundCone(0, 0, 0, 0, 0.17, -0.13, 0.05, 0.048),
          roundCone(0, 0.17, -0.13, 0.02, 0.36, -0.08, 0.048, 0.042),
        ),
        min: [-0.12, -0.08, -0.24],
        max: [0.12, 0.46, 0.08],
        fur: () => 0.85,
        color: (_x, y) => mix(fur, dark, smooth(0.24, 0.34, y)),
      },
      eye: { x: 0.105, y: 0.79, radius: 0.033 },
      nose: { scale: [0.022, 0.016, 0.015], color: '#e58a9a' },
      fur: { length: 0.045, density: 110, rootShade: 0.5 },
    };
  },

  /* 크림색 강아지: 늘어진 갈색 귀, 큰 주둥이, 한쪽 눈의 얼룩 */
  puppy: () => {
    const fur = hex('#e9c793');
    const light = hex('#fff7ea');
    const brown = hex('#9b6234');
    const pad = hex('#7a4a2a');
    const muzzle = { center: [0, 0.725, 0.245] as V3, radii: [0.118, 0.09, 0.105] as V3 };
    const face = patch(muzzle.center, muzzle.radii, 0.95, 1.45);
    const belly = patch([0, 0.36, 0.2], [0.18, 0.22, 0.12]);
    const spot = patch([0.115, 0.845, 0.2], [0.09, 0.095, 0.14], 0.85, 1.15);
    return {
      torso: blend(
        0.05,
        blend(0.15, ellipsoid(0, 0.36, 0, 0.27, 0.295, 0.245), ellipsoid(0, 0.785, 0.02, 0.27, 0.235, 0.245)),
        ellipsoid(0, 0.725, 0.245, 0.118, 0.09, 0.105),
      ),
      head: [0, 0.785, 0.02],
      muzzle,
      torsoColor: (x, y, z) =>
        mix(mix(fur, brown, spot(x, y, z)), light, Math.max(face(x, y, z), belly(x, y, z))),
      ear: {
        pivot: [0.2, 0.93, 0],
        sdf: squash(roundCone(0, 0, 0, 0.075, -0.25, 0.02, 0.06, 0.085), 1, 1, 0.6),
        min: [-0.12, -0.4, -0.1],
        max: [0.22, 0.1, 0.12],
        fur: () => 0.75,
        color: () => brown,
        soft: true,
      },
      arm: { pivot: [0.25, 0.56, 0.02], tip: [0.07, -0.26, 0.025], r1: 0.084, r2: 0.076, color: () => fur },
      foot: { pivot: [0.125, 0.16, 0], center: [0, -0.088, 0.045], radii: [0.1, 0.076, 0.14], top: fur, pad },
      tail: {
        pivot: [0, 0.3, -0.22],
        sdf: roundCone(0, 0, 0, 0, 0.13, -0.1, 0.055, 0.035),
        min: [-0.1, -0.09, -0.18],
        max: [0.1, 0.2, 0.09],
        fur: () => 0.9,
        color: (_x, y) => mix(fur, light, smooth(0.06, 0.13, y)),
      },
      eye: { x: 0.105, y: 0.84, radius: 0.031 },
      nose: { scale: [0.044, 0.032, 0.028], color: '#2a1a14' },
      fur: { length: 0.05, density: 104, rootShade: 0.55 },
    };
  },

  /* 여우: 끝이 검은 큰 귀, 뾰족한 주둥이, 흰 뺨과 가슴, 끝이 흰 큰 꼬리, 검은 양말 */
  fox: () => {
    const fur = hex('#e2702f');
    const light = hex('#fff3e2');
    const dark = hex('#3b2622');
    const cream = hex('#f6d9c0');
    const muzzle = { center: [0, 0.7, 0.27] as V3, radii: [0.09, 0.07, 0.1] as V3 };
    const cheek = patch([0, 0.675, 0.2], [0.21, 0.085, 0.18], 0.85, 1.2);
    const bib = patch([0, 0.42, 0.17], [0.15, 0.24, 0.12]);
    const inner: At<number> = (x, y, z) =>
      smooth(0.006, 0.02, z) *
      smooth(0, 0.06, y) *
      (1 - smooth(0.12, 0.19, y)) *
      (1 - smooth(0.025, 0.06, Math.abs(x - y * 0.14)));
    return {
      torso: blend(
        0.05,
        blend(
          0.14,
          ellipsoid(0, 0.335, 0, 0.24, 0.285, 0.225),
          ellipsoid(0, 0.755, 0.02, 0.265, 0.215, 0.235),
          sphere(0.17, 0.7, 0.06, 0.085),
          sphere(-0.17, 0.7, 0.06, 0.085),
        ),
        roundCone(0, 0.715, 0.16, 0, 0.695, 0.31, 0.105, 0.045),
      ),
      head: [0, 0.755, 0.02],
      muzzle,
      torsoColor: (x, y, z) => mix(fur, light, Math.max(cheek(x, y, z), bib(x, y, z))),
      ear: {
        pivot: [0.165, 0.915, 0],
        sdf: squash(roundCone(0, 0, 0, 0.035, 0.25, -0.01, 0.1, 0.022), 1, 1, 0.5),
        min: [-0.14, -0.1, -0.08],
        max: [0.18, 0.33, 0.08],
        fur: (x, y, z) => 0.55 - 0.3 * inner(x, y, z),
        color: (x, y, z) => mix(mix(fur, dark, smooth(0.15, 0.21, y)), cream, inner(x, y, z)),
      },
      arm: {
        pivot: [0.22, 0.52, 0.03],
        tip: [0.06, -0.23, 0.03],
        r1: 0.07,
        r2: 0.062,
        color: (t) => mix(fur, dark, smooth(0.35, 0.55, t)),
      },
      foot: { pivot: [0.115, 0.15, 0], center: [0, -0.082, 0.05], radii: [0.088, 0.07, 0.15], top: dark, pad: dark },
      tail: {
        pivot: [0, 0.24, -0.2],
        sdf: blend(0.06, roundCone(0, 0, 0, 0, 0.16, -0.24, 0.06, 0.12), sphere(0, 0.24, -0.36, 0.09)),
        min: [-0.2, -0.12, -0.52],
        max: [0.2, 0.42, 0.1],
        fur: () => 1.5,
        color: (_x, y, z) => mix(fur, light, smooth(0.3, 0.38, Math.hypot(y, z))),
      },
      eye: { x: 0.1, y: 0.79, radius: 0.03 },
      nose: { scale: [0.03, 0.022, 0.02], color: '#2a1a14' },
      fur: { length: 0.05, density: 108, rootShade: 0.5 },
    };
  },

  /* 판다: 둥근 검은 귀, 눈 둘레의 검은 무늬, 검은 팔다리와 어깨띠 */
  panda: () => {
    const white = hex('#f4f1ea');
    const black = hex('#2c2b30');
    const pad = hex('#5b5860');
    const muzzle = { center: [0, 0.74, 0.24] as V3, radii: [0.108, 0.08, 0.082] as V3 };
    // 눈 무늬는 앞에서 본 모양으로 정합니다. 바깥 아래로 처진 달걀꼴입니다.
    const eyePatch: At<number> = (x, y, z) => {
      const ax = Math.abs(x);
      const d = Math.min(Math.hypot(ax - 0.105, y - 0.855) / 0.066, Math.hypot(ax - 0.135, y - 0.8) / 0.058);
      return (1 - smooth(0.85, 1.12, d)) * smooth(0.04, 0.1, z);
    };
    return {
      torso: blend(
        0.05,
        blend(0.15, ellipsoid(0, 0.37, 0, 0.3, 0.305, 0.268), ellipsoid(0, 0.8, 0.02, 0.292, 0.242, 0.258)),
        ellipsoid(0, 0.74, 0.24, 0.108, 0.08, 0.082),
      ),
      head: [0, 0.8, 0.02],
      muzzle,
      torsoColor: (x, y, z) => {
        const band = 1 - smooth(0.05, 0.085, Math.abs(y - 0.565));
        return mix(white, black, Math.max(eyePatch(x, y, z), band));
      },
      ear: {
        pivot: [0.2, 0.985, 0],
        sdf: ellipsoid(0, 0.04, 0, 0.095, 0.09, 0.052),
        min: [-0.13, -0.08, -0.09],
        max: [0.13, 0.17, 0.09],
        fur: () => 0.62,
        color: () => black,
      },
      arm: { pivot: [0.27, 0.575, 0.02], tip: [0.075, -0.27, 0.025], r1: 0.09, r2: 0.082, color: () => black },
      foot: { pivot: [0.13, 0.165, 0], center: [0, -0.09, 0.04], radii: [0.104, 0.078, 0.138], top: black, pad },
      tail: {
        pivot: [0, 0.27, -0.245],
        sdf: sphere(0, 0, -0.025, 0.07),
        min: [-0.1, -0.1, -0.13],
        max: [0.1, 0.1, 0.08],
        fur: () => 1.1,
        color: () => white,
      },
      eye: { x: 0.108, y: 0.845, radius: 0.032 },
      nose: { scale: [0.04, 0.028, 0.025], color: '#17161a' },
      fur: { length: 0.05, density: 104, rootShade: 0.62 },
    };
  },

  /* 펭귄: 귀 없는 달걀꼴 몸, 흰 얼굴과 배, 주황 부리와 발, 납작한 날개 */
  penguin: () => {
    const navy = hex('#2f3f63');
    const white = hex('#f7f4ee');
    const orange = hex('#f2a23c');
    const blush = hex('#f4a9b8');
    const belly = patch([0, 0.37, 0.17], [0.21, 0.29, 0.15], 0.92, 1.12);
    const faceL = patch([0.085, 0.775, 0.16], [0.115, 0.105, 0.13], 0.92, 1.12);
    const faceR = patch([-0.085, 0.775, 0.16], [0.115, 0.105, 0.13], 0.92, 1.12);
    return {
      torso: blend(0.17, ellipsoid(0, 0.37, 0, 0.275, 0.33, 0.255), ellipsoid(0, 0.775, 0.01, 0.25, 0.22, 0.235)),
      head: [0, 0.775, 0.01],
      muzzle: { center: [0, 0.74, 0.24], radii: [0.07, 0.05, 0.06] },
      torsoColor: (x, y, z) => {
        const front = Math.max(belly(x, y, z), faceL(x, y, z), faceR(x, y, z)) * smooth(-0.02, 0.06, z);
        const cheek = 1 - smooth(0.03, 0.05, Math.hypot(Math.abs(x) - 0.155, y - 0.725));
        return mix(mix(navy, white, front), blush, cheek * front * 0.8);
      },
      arm: {
        pivot: [0.255, 0.56, 0],
        tip: [0.1, -0.27, 0],
        r1: 0.075,
        r2: 0.05,
        flat: 0.5,
        fur: 0.6,
        color: () => navy,
      },
      foot: {
        pivot: [0.115, 0.11, 0.02],
        center: [0, -0.055, 0.07],
        radii: [0.095, 0.045, 0.14],
        fur: 0.3,
        top: orange,
        pad: orange,
      },
      tail: {
        pivot: [0, 0.2, -0.23],
        sdf: roundCone(0, 0, 0, 0, -0.04, -0.1, 0.06, 0.025),
        min: [-0.1, -0.12, -0.17],
        max: [0.1, 0.1, 0.09],
        fur: () => 0.7,
        color: () => navy,
      },
      eye: { x: 0.09, y: 0.805, radius: 0.028 },
      beak: { y: 0.745, radius: 0.05, length: 0.11, color: '#f2a23c' },
      fur: { length: 0.04, density: 112, rootShade: 0.5 },
    };
  },

  /* 코알라: 솜털이 긴 크고 둥근 귀, 세로로 긴 큰 코 */
  koala: () => {
    const fur = hex('#9a9ca6');
    const light = hex('#f2efe9');
    const pad = hex('#4a454c');
    const muzzle = { center: [0, 0.735, 0.225] as V3, radii: [0.1, 0.085, 0.08] as V3 };
    const belly = patch([0, 0.36, 0.2], [0.18, 0.22, 0.12]);
    const chin = patch([0, 0.67, 0.21], [0.1, 0.05, 0.08], 0.85, 1.2);
    const fluff: At<number> = (x, y, z) =>
      (1 - smooth(0.04, 0.095, Math.hypot(x - 0.03, y - 0.04))) * smooth(0.008, 0.03, z);
    return {
      torso: blend(
        0.05,
        blend(0.15, ellipsoid(0, 0.355, 0, 0.275, 0.295, 0.25), ellipsoid(0, 0.78, 0.02, 0.285, 0.235, 0.25)),
        ellipsoid(0, 0.735, 0.225, 0.1, 0.085, 0.08),
      ),
      head: [0, 0.78, 0.02],
      muzzle,
      torsoColor: (x, y, z) => mix(fur, light, Math.max(belly(x, y, z), chin(x, y, z))),
      ear: {
        pivot: [0.235, 0.93, 0],
        sdf: ellipsoid(0.03, 0.04, 0, 0.125, 0.12, 0.06),
        min: [-0.14, -0.13, -0.1],
        max: [0.2, 0.21, 0.1],
        fur: (x, y, z) => 1.15 + 0.4 * fluff(x, y, z),
        color: (x, y, z) => mix(fur, light, fluff(x, y, z)),
      },
      arm: { pivot: [0.255, 0.56, 0.02], tip: [0.075, -0.26, 0.03], r1: 0.085, r2: 0.078, color: () => fur },
      foot: { pivot: [0.125, 0.16, 0], center: [0, -0.088, 0.04], radii: [0.1, 0.076, 0.135], top: fur, pad },
      eye: { x: 0.112, y: 0.835, radius: 0.027 },
      nose: { scale: [0.05, 0.068, 0.034], color: '#2a2428' },
      fur: { length: 0.055, density: 100, rootShade: 0.5 },
    };
  },

  /* 사자: 얼굴을 두른 긴 갈기, 작은 둥근 귀, 끝에 술이 달린 꼬리 */
  lion: () => {
    const gold = hex('#e9b45a');
    const light = hex('#fff3d6');
    const brown = hex('#96501f');
    const pad = hex('#7a4a2a');
    const pink = hex('#f0c9a0');
    const headC: V3 = [0, 0.775, 0.03];
    const headR: V3 = [0.255, 0.225, 0.235];
    const maneC: V3 = [0, 0.79, -0.06];
    const maneR: V3 = [0.345, 0.325, 0.2];
    const muzzle = { center: [0, 0.72, 0.245] as V3, radii: [0.112, 0.085, 0.09] as V3 };
    const face = patch(muzzle.center, muzzle.radii, 0.95, 1.45);
    const belly = patch([0, 0.35, 0.19], [0.17, 0.21, 0.12]);
    // 갈기: 갈기 덩어리의 겉이면서 얼굴과 몸통에서는 벗어난 곳
    const mane: At<number> = (x, y, z) =>
      (1 - smooth(1.0, 1.14, within(x, y, z, maneC, maneR))) *
      smooth(1.03, 1.12, within(x, y, z, headC, headR)) *
      smooth(0.5, 0.58, y);
    const inner: At<number> = (x, y, z) =>
      smooth(0.01, 0.026, z) * (1 - smooth(0.028, 0.05, Math.hypot(x, y - 0.035)));
    return {
      torso: blend(
        0.05,
        blend(
          0.06,
          blend(0.15, ellipsoid(0, 0.35, 0, 0.26, 0.29, 0.24), ellipsoid(0, 0.775, 0.03, 0.255, 0.225, 0.235)),
          ellipsoid(0, 0.79, -0.06, 0.345, 0.325, 0.2),
        ),
        ellipsoid(0, 0.72, 0.245, 0.112, 0.085, 0.09),
      ),
      head: headC,
      muzzle,
      torsoColor: (x, y, z) =>
        mix(mix(gold, light, Math.max(face(x, y, z), belly(x, y, z))), brown, mane(x, y, z)),
      torsoFur: (x, y, z) => 1 + 0.9 * mane(x, y, z),
      ear: {
        pivot: [0.185, 0.905, 0.1],
        sdf: ellipsoid(0, 0.035, 0, 0.075, 0.072, 0.045),
        min: [-0.11, -0.07, -0.08],
        max: [0.11, 0.14, 0.08],
        fur: (x, y, z) => 0.55 - 0.3 * inner(x, y, z),
        color: (x, y, z) => mix(gold, pink, inner(x, y, z)),
      },
      arm: { pivot: [0.24, 0.54, 0.02], tip: [0.07, -0.25, 0.025], r1: 0.08, r2: 0.072, color: () => gold },
      foot: { pivot: [0.12, 0.155, 0], center: [0, -0.085, 0.045], radii: [0.096, 0.074, 0.14], top: gold, pad },
      tail: {
        pivot: [0, 0.24, -0.2],
        sdf: blend(0.03, roundCone(0, 0, 0, 0, 0.1, -0.2, 0.035, 0.03), sphere(0, 0.13, -0.27, 0.068)),
        min: [-0.12, -0.08, -0.4],
        max: [0.12, 0.24, 0.07],
        fur: (_x, _y, z) => 0.5 + 0.9 * smooth(-0.17, -0.23, z),
        color: (_x, _y, z) => mix(gold, brown, smooth(-0.17, -0.22, z)),
      },
      eye: { x: 0.1, y: 0.83, radius: 0.03 },
      nose: { scale: [0.045, 0.03, 0.026], color: '#5a2f22' },
      fur: { length: 0.05, density: 104, rootShade: 0.5 },
    };
  },

  /* 양: 곱슬한 흰 털, 짙은 얼굴과 다리, 옆으로 누운 귀 */
  sheep: () => {
    const wool = hex('#f6f1e6');
    const dark = hex('#5d4f55');
    const pink = hex('#e9a9b4');
    const muzzle = { center: [0, 0.72, 0.235] as V3, radii: [0.1, 0.082, 0.085] as V3 };
    const face = patch([0, 0.745, 0.2], [0.185, 0.155, 0.15], 0.92, 1.1);
    const inner: At<number> = (x, y, z) => smooth(0.004, 0.016, z) * smooth(0.02, 0.06, x) * (1 - smooth(0.11, 0.15, x));
    return {
      torso: blend(
        0.05,
        blend(
          0.08,
          blend(0.15, ellipsoid(0, 0.36, 0, 0.29, 0.3, 0.265), ellipsoid(0, 0.78, 0.03, 0.25, 0.225, 0.235)),
          ellipsoid(0, 0.9, -0.03, 0.24, 0.16, 0.22),
        ),
        ellipsoid(0, 0.72, 0.235, 0.1, 0.082, 0.085),
      ),
      head: [0, 0.78, 0.03],
      muzzle,
      torsoColor: (x, y, z) => mix(wool, dark, face(x, y, z)),
      torsoFur: (x, y, z) => 1.25 - 0.9 * face(x, y, z),
      ear: {
        pivot: [0.215, 0.815, 0.06],
        sdf: squash(roundCone(0, 0, 0, 0.15, -0.045, 0, 0.05, 0.04), 1, 0.6, 1),
        min: [-0.09, -0.12, -0.08],
        max: [0.23, 0.08, 0.08],
        fur: (x, y, z) => 0.4 - 0.2 * inner(x, y, z),
        color: (x, y, z) => mix(dark, pink, inner(x, y, z)),
        soft: true,
      },
      arm: {
        pivot: [0.25, 0.55, 0.03],
        tip: [0.06, -0.25, 0.03],
        r1: 0.07,
        r2: 0.064,
        fur: 0.45,
        color: (t) => mix(wool, dark, smooth(0.12, 0.3, t)),
      },
      foot: {
        pivot: [0.12, 0.155, 0],
        center: [0, -0.085, 0.04],
        radii: [0.092, 0.074, 0.13],
        fur: 0.4,
        top: dark,
        pad: dark,
      },
      tail: {
        pivot: [0, 0.27, -0.24],
        sdf: sphere(0, 0, -0.02, 0.065),
        min: [-0.1, -0.1, -0.12],
        max: [0.1, 0.1, 0.08],
        fur: () => 1.2,
        color: () => wool,
      },
      eye: { x: 0.095, y: 0.805, radius: 0.028 },
      nose: { scale: [0.034, 0.022, 0.02], color: '#e59aa6' },
      fur: { length: 0.06, density: 88, rootShade: 0.64, curl: 0.05, thickness: 1.3 },
    };
  },
};

const cache = new Map<Species, PlushModel>();

export function plushModel(species: Species): PlushModel {
  const hit = cache.get(species);
  if (hit) return hit;
  const s = SPECS[species]();

  const eyeAt = (side: number): V3 => {
    const p = surfaceAlong(s.torso, [side * s.eye.x, s.eye.y, s.head[2]], [0, 0, 1], 0.6);
    return [p[0], p[1], p[2] + s.eye.radius * 0.15];
  };
  const eyes: [V3, V3] = [eyeAt(-1), eyeAt(1)];
  const m = s.muzzle;

  const torso = meshSdf({
    sdf: s.torso,
    min: [-0.46, -0.02, -0.4],
    max: [0.46, 1.16, 0.46],
    cell: 0.02,
    fur: (x, y, z) => {
      // 눈과 코 둘레는 털을 짧게 해서 얼굴이 묻히지 않게 합니다
      let short = 1;
      for (const e of eyes) {
        short = Math.min(short, 0.16 + 0.84 * smooth(0.03, 0.12, Math.hypot(x - e[0], y - e[1], z - e[2])));
      }
      short = Math.min(short, 0.3 + 0.7 * smooth(0.9, 1.7, within(x, y, z, m.center, m.radii)));
      return short * (s.torsoFur ? s.torsoFur(x, y, z) : 1);
    },
    color: s.torsoColor,
  });

  const parts: PlushModel['parts'] = {};

  const ear = s.ear;
  if (ear) {
    const make = (side: number): PlushPart => ({
      pivot: [ear.pivot[0] * side, ear.pivot[1], ear.pivot[2]],
      geometry: meshSdf({
        sdf: (x, y, z) => ear.sdf(x * side, y, z),
        min: side > 0 ? ear.min : [-ear.max[0], ear.min[1], ear.min[2]],
        max: side > 0 ? ear.max : [-ear.min[0], ear.max[1], ear.max[2]],
        cell: 0.012,
        fur: (x, y, z) => ear.fur(x * side, y, z),
        color: (x, y, z) => ear.color(x * side, y, z),
      }),
    });
    parts.earL = make(-1);
    parts.earR = make(1);
  }

  const makeArm = (side: number): PlushPart => {
    const a = s.arm;
    const tip: V3 = [a.tip[0] * side, a.tip[1], a.tip[2]];
    const len2 = tip[0] * tip[0] + tip[1] * tip[1] + tip[2] * tip[2];
    const len = Math.sqrt(len2);
    const cone = roundCone(0, 0, 0, tip[0], tip[1], tip[2], a.r1, a.r2);
    return {
      pivot: [a.pivot[0] * side, a.pivot[1], a.pivot[2]],
      geometry: meshSdf({
        sdf: a.flat ? squash(cone, 1, 1, a.flat) : cone,
        min: [-0.2, -len - 0.12, -0.14],
        max: [0.2, 0.12, 0.16],
        cell: 0.014,
        fur: () => a.fur ?? 0.8,
        color: (x, y, z) => a.color((x * tip[0] + y * tip[1] + z * tip[2]) / len2),
      }),
    };
  };
  parts.armL = makeArm(-1);
  parts.armR = makeArm(1);

  const makeFoot = (side: number): PlushPart => {
    const c = s.foot.center;
    const r = s.foot.radii;
    const reach = s.foot.fur ?? 0.72;
    return {
      pivot: [s.foot.pivot[0] * side, s.foot.pivot[1], s.foot.pivot[2]],
      geometry: meshSdf({
        sdf: ellipsoid(c[0], c[1], c[2], r[0], r[1], r[2]),
        min: [c[0] - r[0] - 0.03, c[1] - r[1] - 0.03, c[2] - r[2] - 0.03],
        max: [c[0] + r[0] + 0.03, c[1] + r[1] + 0.03, c[2] + r[2] + 0.03],
        cell: 0.014,
        // 발바닥은 털을 거의 없애 바닥에 파묻히지 않게 합니다
        fur: (_x, y) => 0.12 + (reach - 0.12) * smooth(c[1] - r[1] * 0.5, c[1] + r[1] * 0.4, y),
        color: (_x, y) => mix(s.foot.pad, s.foot.top, smooth(c[1] - r[1] * 0.95, c[1] - r[1] * 0.45, y)),
      }),
    };
  };
  parts.footL = makeFoot(-1);
  parts.footR = makeFoot(1);

  if (s.tail) {
    parts.tail = {
      pivot: s.tail.pivot,
      geometry: meshSdf({
        sdf: s.tail.sdf,
        min: s.tail.min,
        max: s.tail.max,
        cell: 0.014,
        fur: s.tail.fur,
        color: s.tail.color,
      }),
    };
  }

  let nose: PlushModel['nose'] = null;
  if (s.nose) {
    const tip = surfaceAlong(s.torso, [0, m.center[1] + m.radii[1] * 0.35, m.center[2]], [0, 0, 1], 0.4);
    nose = {
      position: [tip[0], tip[1], tip[2] + s.nose.scale[2] * 0.2],
      scale: s.nose.scale,
      color: s.nose.color,
    };
  }
  let beak: PlushModel['beak'] = null;
  if (s.beak) {
    const base = surfaceAlong(s.torso, [0, s.beak.y, s.head[2]], [0, 0, 1], 0.6);
    beak = {
      position: [base[0], base[1], base[2] - 0.012],
      radius: s.beak.radius,
      length: s.beak.length,
      color: s.beak.color,
    };
  }

  const model: PlushModel = {
    species,
    torso,
    parts,
    eyes,
    eyeRadius: s.eye.radius,
    nose,
    beak,
    fur: s.fur,
    ears: s.ear?.soft ? 'soft' : 'stiff',
  };
  cache.set(species, model);
  return model;
}
