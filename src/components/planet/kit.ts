/**
 * 모델 파일 없이 기본 도형을 조립해 건물과 소품의 형상을 만드는 도구.
 *
 * 도형마다 꼭짓점 색을 입혀 하나의 형상으로 합치므로 건물 한 채가 그리기 호출 한 번으로 끝납니다.
 * 치수 단위는 행성 반지름 2 를 기준으로 한 장면 단위이고, 바닥은 y = 0 입니다.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const PALETTE = {
  white: '#FFF8EE',
  cream: '#F6E4C2',
  coral: '#F2785C',
  coralDark: '#D65B45',
  yellow: '#FFD166',
  gold: '#F2B13C',
  navy: '#2B2D5B',
  teal: '#2FA7A0',
  blue: '#3E7CC4',
  water: '#58C8EC',
  glass: '#BFE9F2',
  red: '#E5484D',
  wood: '#A8703F',
  woodDark: '#7A4E2C',
  stone: '#D9CFE0',
  stoneDark: '#8F87AA',
  leaf: '#62B85A',
  leafLight: '#84CE66',
  leafDark: '#3F9655',
  pine: '#2F8A63',
  pineDark: '#24735A',
  pink: '#F7A8C0',
  glow: '#FFE9A6',
} as const;

type Triple = [number, number, number];

interface PartOptions {
  at?: Triple;
  rot?: Triple;
  scale?: number | Triple;
  /** 참이면 도형의 원래 법선을 살려 둥글게 보이게 합니다. 기본은 면이 각져 보이는 평면 음영입니다. */
  smooth?: boolean;
}

const ONE: Triple = [1, 1, 1];
const ZERO: Triple = [0, 0, 0];

function toMatrix(at: Triple = ZERO, rot: Triple = ZERO, scale: number | Triple = ONE): Matrix4 {
  const s = typeof scale === 'number' ? ([scale, scale, scale] as Triple) : scale;
  return new Matrix4().compose(
    new Vector3(...at),
    new Quaternion().setFromEuler(new Euler(...rot)),
    new Vector3(...s),
  );
}

export class Kit {
  private parts: BufferGeometry[] = [];
  private base = new Matrix4();

  /** 도형 하나를 색과 함께 더합니다. */
  add(geometry: BufferGeometry, color: string, options: PartOptions = {}): this {
    return this.addFaces(geometry, [color], () => 0, options);
  }

  /** 면마다 색을 골라 더합니다. pick 은 면 번호를 받아 colors 의 순번을 돌려줍니다. */
  addFaces(
    geometry: BufferGeometry,
    colors: string[],
    pick: (face: number) => number,
    options: PartOptions = {},
  ): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.deleteAttribute('uv');
    const matrix = new Matrix4()
      .copy(this.base)
      .multiply(toMatrix(options.at, options.rot, options.scale));
    g.applyMatrix4(matrix);
    if (!options.smooth) g.computeVertexNormals();

    const palette = colors.map((c) => new Color(c));
    const count = g.getAttribute('position').count;
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const c = palette[pick(Math.floor(i / 3)) % palette.length];
      data[i * 3] = c.r;
      data[i * 3 + 1] = c.g;
      data[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new BufferAttribute(data, 3));
    this.parts.push(g);
    return this;
  }

  /** 안에서 더하는 도형 전체를 옮기고 돌립니다. */
  group(at: Triple, ry: number, fn: () => void): this {
    const saved = this.base.clone();
    this.base.multiply(toMatrix(at, [0, ry, 0]));
    fn();
    this.base.copy(saved);
    return this;
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    if (!merged) throw new Error('합칠 도형이 없습니다.');
    merged.computeBoundingSphere();
    return merged;
  }
}

export const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
export const cyl = (top: number, bottom: number, h: number, seg = 10) =>
  new CylinderGeometry(top, bottom, h, seg);
export const cone = (r: number, h: number, seg = 8) => new ConeGeometry(r, h, seg);
export const ball = (r: number, detail = 1) => new IcosahedronGeometry(r, detail);
export const orb = (r: number, w = 14, h = 10) => new SphereGeometry(r, w, h);

/** 삼각 지붕. 삼각형 면이 앞뒤(z)로 보이고 용마루가 z 방향으로 뻗습니다. 밑변이 y = 0 입니다. */
export function gable(width: number, height: number, depth: number): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

export interface Built {
  solid: BufferGeometry;
  /** 불이 켜진 창처럼 스스로 빛나는 부분 */
  glow?: BufferGeometry;
}

function finish(solid: Kit, glow: Kit): Built {
  return { solid: solid.build(), glow: glow.empty ? undefined : glow.build() };
}

const P = PALETTE;

/** 건물 아래를 받치는 둥근 터. 행성이 휘어 생기는 틈을 가립니다. */
function plinth(k: Kit, radius: number, color: string = P.stone) {
  k.add(cyl(radius, radius * 1.04, 0.09, 18), color, { at: [0, -0.033, 0] });
}

function windowGlow(glow: Kit, x: number, y: number, z: number, w = 0.04, h = 0.045, ry = 0) {
  glow.add(box(w, h, 0.006), P.glow, { at: [x, y, z], rot: [0, ry, 0] });
}

/** 책 한 권: 표지 두 장, 책등, 속지 */
function book(k: Kit, color: string, w: number, h: number, d: number, at: Triple, rot: Triple) {
  const m = toMatrix(at, rot);
  const place = (g: BufferGeometry, c: string, p: Triple) => {
    const local = new Matrix4().copy(m).multiply(toMatrix(p));
    const pos = new Vector3();
    const quat = new Quaternion();
    const scl = new Vector3();
    local.decompose(pos, quat, scl);
    const e = new Euler().setFromQuaternion(quat);
    k.add(g, c, { at: [pos.x, pos.y, pos.z], rot: [e.x, e.y, e.z] });
  };
  const t = h * 0.16;
  place(box(w - 0.012, h - t * 2, d - 0.008), P.white, [0.004, 0, 0]);
  place(box(w, t, d), color, [0, h / 2 - t / 2, 0]);
  place(box(w, t, d), color, [0, -h / 2 + t / 2, 0]);
  place(box(t, h, d), color, [-w / 2 + t / 2, 0, 0]);
}

/** 발사대. 로켓 본체는 따로 만들어 올립니다. */
export function buildLaunchPad(): Built {
  const k = new Kit();
  const glow = new Kit();
  plinth(k, 0.3);
  k.add(cyl(0.17, 0.185, 0.03, 14), P.stoneDark, { at: [0, 0.027, 0] });
  k.add(cyl(0.12, 0.12, 0.006, 14), P.yellow, { at: [0, 0.045, 0] });
  k.add(cyl(0.1, 0.1, 0.008, 14), P.stoneDark, { at: [0, 0.046, 0] });
  // 정비탑
  k.add(box(0.03, 0.38, 0.03), P.navy, { at: [-0.2, 0.2, -0.04] });
  k.add(box(0.12, 0.014, 0.022), P.yellow, { at: [-0.15, 0.3, -0.04] });
  k.add(box(0.07, 0.014, 0.022), P.yellow, { at: [-0.175, 0.2, -0.04] });
  k.add(box(0.05, 0.05, 0.05), P.coral, { at: [-0.2, 0.4, -0.04] });
  glow.add(ball(0.014, 1), P.glow, { at: [-0.2, 0.44, -0.04] });
  // 깃발
  k.add(cyl(0.005, 0.005, 0.3, 5), P.white, { at: [0.22, 0.16, 0.08] });
  k.add(box(0.08, 0.05, 0.005), P.coral, { at: [0.262, 0.28, 0.08] });
  // 짐
  k.add(box(0.06, 0.05, 0.05), P.wood, { at: [0.17, 0.035, -0.14], rot: [0, 0.4, 0] });
  k.add(box(0.045, 0.04, 0.045), P.woodDark, { at: [0.115, 0.03, -0.19], rot: [0, -0.2, 0] });
  return finish(k, glow);
}

export function buildRocketShip(): Built {
  const k = new Kit();
  const glow = new Kit();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const x = Math.sin(a);
    const z = Math.cos(a);
    k.add(box(0.016, 0.12, 0.016), P.navy, {
      at: [x * 0.085, 0.05, z * 0.085],
      rot: [z * 0.35, 0, -x * 0.35],
    });
    k.add(box(0.012, 0.13, 0.075), P.coral, {
      at: [x * 0.105, 0.17, z * 0.105],
      rot: [0, a, 0],
    });
  }
  k.add(cyl(0.082, 0.058, 0.05, 14), P.coralDark, { at: [0, 0.115, 0], smooth: true });
  k.add(cyl(0.072, 0.082, 0.25, 14), P.white, { at: [0, 0.265, 0], smooth: true });
  k.add(cyl(0.0735, 0.0745, 0.022, 14), P.navy, { at: [0, 0.37, 0], smooth: true });
  k.add(cone(0.072, 0.14, 14), P.coral, { at: [0, 0.46, 0], smooth: true });
  k.add(orb(0.014, 8, 6), P.yellow, { at: [0, 0.535, 0], smooth: true });
  k.add(cyl(0.036, 0.036, 0.012, 12), P.navy, { at: [0, 0.29, 0.073], rot: [Math.PI / 2, 0, 0] });
  glow.add(cyl(0.026, 0.026, 0.016, 12), '#BFEFFF', {
    at: [0, 0.29, 0.075],
    rot: [Math.PI / 2, 0, 0],
  });
  return finish(k, glow);
}

export function buildLighthouse(): Built {
  const k = new Kit();
  const glow = new Kit();
  k.add(ball(0.26, 1), P.stoneDark, { at: [0.04, -0.02, 0], scale: [1.25, 0.32, 1.1] });
  k.add(ball(0.1, 0), '#A69FBE', { at: [-0.2, 0.01, 0.12], scale: [1, 0.6, 0.9] });
  const bands = [P.white, P.coral, P.white, P.coral];
  for (let i = 0; i < 4; i++) {
    const bottom = 0.088 - i * 0.0085;
    k.add(cyl(bottom - 0.0085, bottom, 0.095, 12), bands[i], {
      at: [0, 0.1 + i * 0.095, 0],
      smooth: true,
    });
  }
  const top = 0.1 + 3.5 * 0.095;
  k.add(cyl(0.078, 0.07, 0.016, 12), P.navy, { at: [0, top + 0.008, 0] });
  k.add(new TorusGeometry(0.074, 0.004, 4, 14), P.white, {
    at: [0, top + 0.04, 0],
    rot: [Math.PI / 2, 0, 0],
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.add(box(0.005, 0.03, 0.005), P.white, {
      at: [Math.sin(a) * 0.074, top + 0.028, Math.cos(a) * 0.074],
    });
  }
  glow.add(cyl(0.04, 0.04, 0.06, 8), P.glow, { at: [0, top + 0.046, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.add(box(0.007, 0.064, 0.007), P.navy, {
      at: [Math.sin(a) * 0.043, top + 0.046, Math.cos(a) * 0.043],
    });
  }
  k.add(cone(0.062, 0.06, 8), P.navy, { at: [0, top + 0.108, 0] });
  k.add(orb(0.011, 8, 6), P.yellow, { at: [0, top + 0.145, 0], smooth: true });
  k.add(box(0.04, 0.07, 0.01), P.navy, { at: [0, 0.088, 0.086] });
  windowGlow(glow, 0, 0.22, 0.079, 0.022, 0.03);
  windowGlow(glow, 0, 0.33, 0.07, 0.02, 0.028);
  // 등대지기 집
  k.group([0.17, 0.035, -0.01], -0.25, () => {
    k.add(box(0.15, 0.1, 0.13), P.white, { at: [0, 0.05, 0] });
    k.add(gable(0.18, 0.07, 0.16), P.coral, { at: [0, 0.1, 0] });
    k.add(box(0.03, 0.06, 0.008), P.navy, { at: [-0.03, 0.03, 0.066] });
    k.add(box(0.022, 0.05, 0.022), P.stoneDark, { at: [0.04, 0.16, -0.03] });
    glow.group([0.17, 0.035, -0.01], -0.25, () => {
      windowGlow(glow, 0.035, 0.06, 0.067, 0.035, 0.035);
    });
  });
  return finish(k, glow);
}

/** 결제 프로젝트: 줄무늬 차양과 동전 간판이 있는 상점 */
export function buildShop(): Built {
  const k = new Kit();
  const glow = new Kit();
  plinth(k, 0.29);
  k.add(box(0.3, 0.18, 0.21), P.cream, { at: [0, 0.1, 0] });
  k.add(box(0.33, 0.026, 0.24), P.coral, { at: [0, 0.203, 0] });
  k.add(box(0.2, 0.06, 0.03), P.white, { at: [0, 0.246, 0.09] });
  // 동전 간판은 buildCoin 으로 따로 만들어 돌립니다. 여기에는 받침만 둡니다.
  k.add(box(0.012, 0.02, 0.012), P.navy, { at: [0, 0.284, 0.09] });
  // 차양
  for (let i = 0; i < 6; i++) {
    k.add(box(0.05, 0.012, 0.1), i % 2 === 0 ? P.coral : P.white, {
      at: [-0.125 + i * 0.05, 0.142, 0.145],
      rot: [0.42, 0, 0],
    });
  }
  glow.add(box(0.13, 0.075, 0.006), P.glow, { at: [-0.06, 0.075, 0.106] });
  k.add(box(0.14, 0.012, 0.02), P.wood, { at: [-0.06, 0.032, 0.112] });
  k.add(box(0.055, 0.105, 0.008), P.navy, { at: [0.09, 0.063, 0.106] });
  k.add(orb(0.006, 6, 5), P.yellow, { at: [0.072, 0.06, 0.112] });
  // 상자와 통
  k.add(box(0.06, 0.05, 0.05), P.wood, { at: [0.21, 0.036, 0.08], rot: [0, 0.3, 0] });
  k.add(box(0.045, 0.04, 0.045), P.woodDark, { at: [0.215, 0.08, 0.075], rot: [0, -0.2, 0] });
  k.add(cyl(0.028, 0.028, 0.06, 8), P.teal, { at: [-0.21, 0.04, 0.09] });
  // 카드
  k.add(box(0.075, 0.048, 0.006), P.teal, { at: [-0.21, 0.1, 0.09], rot: [-0.5, 0.3, 0.12] });
  k.add(box(0.075, 0.01, 0.007), P.yellow, { at: [-0.21, 0.108, 0.085], rot: [-0.5, 0.3, 0.12] });
  return finish(k, glow);
}

/** 애드온 SDK 프로젝트: 끼워 맞추는 블록을 쌓는 공방 */
export function buildBlocks(): Built {
  const k = new Kit();
  const glow = new Kit();
  plinth(k, 0.3);
  const s = 0.115;
  const cube = (x: number, y: number, z: number, color: string, ry: number, lit: boolean) => {
    k.group([x, y, z], ry, () => {
      k.add(box(s, s, s), color, { at: [0, s / 2, 0] });
      k.add(cyl(0.026, 0.026, 0.016, 8), color, { at: [0, s + 0.008, 0] });
    });
    if (lit) {
      glow.group([x, y, z], ry, () => {
        windowGlow(glow, 0, s * 0.55, s / 2 + 0.002, 0.045, 0.045);
      });
    }
  };
  cube(-0.12, 0.012, 0.01, P.teal, 0.06, true);
  cube(0, 0.012, 0, P.yellow, -0.04, false);
  cube(0.12, 0.012, 0.012, P.coral, 0.03, true);
  cube(-0.06, 0.012 + s, 0.005, P.white, -0.08, true);
  cube(0.062, 0.012 + s, 0, P.blue, 0.1, false);
  cube(0, 0.012 + s * 2, 0.004, P.coral, 0.22, true);
  k.add(box(0.045, 0.085, 0.008), P.navy, { at: [0, 0.055, s / 2 + 0.004] });
  // 크레인 기둥. 팔과 매단 블록은 buildCraneArm, buildCraneLoad 로 따로 만들어 움직입니다.
  k.add(box(0.026, 0.54, 0.026), P.gold, { at: [CRANE_PIVOT[0], 0.27, CRANE_PIVOT[2]] });
  k.add(box(0.05, 0.02, 0.05), P.navy, { at: [CRANE_PIVOT[0], 0.03, CRANE_PIVOT[2]] });
  // 바닥에 놓인 블록
  k.add(box(0.06, 0.06, 0.06), P.yellow, { at: [-0.22, 0.04, 0.13], rot: [0, 0.5, 0] });
  k.add(box(0.05, 0.05, 0.05), P.coral, { at: [0.2, 0.036, 0.16], rot: [0, -0.3, 0] });
  return finish(k, glow);
}

/** 3D 전시 부스 프로젝트: 삼각 판으로 덮인 전시 돔 */
export function buildDome(): Built {
  const k = new Kit();
  const glow = new Kit();
  plinth(k, 0.31);
  k.addFaces(ball(0.19, 1), [P.white, P.glass, '#8FD3E8'], (f) => (f * 7) % 3, {
    at: [0, 0.012, -0.02],
  });
  k.add(box(0.11, 0.12, 0.1), P.coral, { at: [0, 0.07, 0.15] });
  k.add(box(0.13, 0.02, 0.12), P.white, { at: [0, 0.14, 0.15] });
  glow.add(box(0.06, 0.085, 0.006), P.glow, { at: [0, 0.058, 0.202] });
  const flags = [P.yellow, P.coral, P.teal];
  flags.forEach((color, i) => {
    const x = -0.24 + i * 0.24;
    const z = i === 1 ? -0.24 : 0.12;
    k.add(cyl(0.005, 0.005, 0.26, 5), P.white, { at: [x, 0.14, z] });
    k.add(cone(0.028, 0.06, 3), color, { at: [x + 0.03, 0.245, z], rot: [0, 0, -Math.PI / 2] });
  });
  // 전시대. 위에 뜬 전시물은 buildExhibit 로 따로 만들어 돌립니다.
  k.add(box(0.05, 0.05, 0.05), P.white, { at: [0.2, 0.036, 0.19] });
  k.add(box(0.05, 0.04, 0.05), P.white, { at: [-0.2, 0.032, 0.2] });
  return finish(k, glow);
}

/** 오늘수영 프로젝트: 레인이 있는 수영장 */
export function buildPool(): Built {
  const k = new Kit();
  const glow = new Kit();
  plinth(k, 0.36);
  k.add(box(0.5, 0.03, 0.36), P.cream, { at: [0, 0.026, 0] });
  k.add(box(0.36, 0.012, 0.2), P.water, { at: [-0.04, 0.038, 0.04] });
  k.add(box(0.38, 0.014, 0.012), P.white, { at: [-0.04, 0.041, 0.146] });
  k.add(box(0.38, 0.014, 0.012), P.white, { at: [-0.04, 0.041, -0.066] });
  k.add(box(0.012, 0.014, 0.224), P.white, { at: [-0.226, 0.041, 0.04] });
  k.add(box(0.012, 0.014, 0.224), P.white, { at: [0.146, 0.041, 0.04] });
  for (let lane = 0; lane < 2; lane++) {
    for (let i = 0; i < 9; i++) {
      k.add(box(0.036, 0.008, 0.008), i % 2 === 0 ? P.coral : P.white, {
        at: [-0.2 + i * 0.04, 0.046, -0.03 + lane * 0.07 + 0.035],
      });
    }
  }
  // 출발대
  for (let i = 0; i < 3; i++) {
    k.add(box(0.03, 0.03, 0.04), P.navy, { at: [0.17, 0.056, -0.03 + i * 0.07] });
  }
  // 다이빙대
  k.add(box(0.022, 0.07, 0.022), P.stoneDark, { at: [-0.215, 0.076, 0.04] });
  k.add(box(0.1, 0.008, 0.034), P.white, { at: [-0.18, 0.114, 0.04] });
  // 탈의실
  k.group([0.13, 0.04, -0.12], 0, () => {
    k.add(box(0.13, 0.1, 0.08), P.white, { at: [0, 0.05, 0] });
    k.add(gable(0.1, 0.05, 0.15), P.coral, { at: [0, 0.1, 0], rot: [0, Math.PI / 2, 0] });
    k.add(box(0.03, 0.065, 0.006), P.teal, { at: [-0.03, 0.034, 0.042] });
    k.add(new TorusGeometry(0.018, 0.007, 5, 10), P.red, { at: [0.03, 0.055, 0.046] });
  });
  // 파라솔과 의자
  k.add(cyl(0.004, 0.004, 0.13, 5), P.white, { at: [-0.16, 0.105, -0.12] });
  k.addFaces(cone(0.075, 0.035, 8), [P.yellow, P.white], (f) => Math.floor(f / 2), {
    at: [-0.16, 0.175, -0.12],
  });
  k.add(box(0.035, 0.008, 0.08), P.teal, { at: [-0.09, 0.058, -0.12], rot: [0.18, 0.3, 0] });
  return finish(k, glow);
}

/** 블로그: 기둥과 삼각 지붕이 있는 도서관 */
export function buildLibrary(): Built {
  const k = new Kit();
  const glow = new Kit();
  plinth(k, 0.34);
  k.add(box(0.36, 0.02, 0.09), P.stone, { at: [0, 0.022, 0.15] });
  k.add(box(0.32, 0.02, 0.06), P.stone, { at: [0, 0.042, 0.14] });
  k.add(box(0.38, 0.19, 0.22), P.cream, { at: [0, 0.147, -0.02] });
  for (let i = 0; i < 4; i++) {
    const x = -0.15 + i * 0.1;
    k.add(cyl(0.016, 0.019, 0.175, 8), P.white, { at: [x, 0.14, 0.118], smooth: true });
    k.add(box(0.045, 0.012, 0.045), P.white, { at: [x, 0.058, 0.118] });
  }
  k.add(box(0.42, 0.026, 0.3), P.white, { at: [0, 0.241, 0] });
  k.add(gable(0.42, 0.095, 0.3), P.blue, { at: [0, 0.254, 0] });
  glow.add(cyl(0.022, 0.022, 0.006, 10), P.glow, {
    at: [0, 0.29, 0.152],
    rot: [Math.PI / 2, 0, 0],
  });
  k.add(box(0.06, 0.115, 0.008), P.navy, { at: [0, 0.11, 0.092] });
  windowGlow(glow, -0.1, 0.14, 0.092, 0.036, 0.09);
  windowGlow(glow, 0.1, 0.14, 0.092, 0.036, 0.09);
  // 책 더미
  book(k, P.red, 0.13, 0.034, 0.095, [-0.27, 0.03, 0.13], [0, 0.25, 0]);
  book(k, P.yellow, 0.12, 0.03, 0.09, [-0.268, 0.062, 0.13], [0, -0.15, 0]);
  book(k, P.teal, 0.105, 0.028, 0.08, [-0.272, 0.091, 0.128], [0, 0.5, 0]);
  book(k, P.coral, 0.1, 0.03, 0.08, [0.27, 0.06, 0.15], [0, -0.4, Math.PI / 2 - 0.28]);
  book(k, P.blue, 0.11, 0.03, 0.085, [0.3, 0.028, 0.12], [0, 0.2, 0]);
  // 가로등
  for (const x of [-0.19, 0.19]) {
    k.add(cyl(0.005, 0.006, 0.11, 5), P.navy, { at: [x, 0.065, 0.2] });
    glow.add(ball(0.016, 1), P.glow, { at: [x, 0.13, 0.2] });
  }
  return finish(k, glow);
}

/** 연락: 우체통과 깃발이 있는 우체국 */
export function buildPost(): Built {
  const k = new Kit();
  const glow = new Kit();
  plinth(k, 0.29);
  k.add(box(0.28, 0.18, 0.2), P.white, { at: [0, 0.1, 0] });
  k.add(gable(0.24, 0.085, 0.32), P.coral, { at: [0, 0.19, 0], rot: [0, Math.PI / 2, 0] });
  k.add(box(0.03, 0.07, 0.03), P.stoneDark, { at: [0.08, 0.26, -0.04] });
  k.add(box(0.055, 0.105, 0.008), P.navy, { at: [-0.05, 0.063, 0.101] });
  k.add(box(0.09, 0.01, 0.05), P.coral, { at: [-0.05, 0.125, 0.12], rot: [0.35, 0, 0] });
  windowGlow(glow, 0.065, 0.08, 0.101, 0.06, 0.05);
  // 편지 간판
  k.add(box(0.1, 0.062, 0.008), P.yellow, { at: [0.065, 0.152, 0.103] });
  k.add(box(0.058, 0.006, 0.01), P.coral, { at: [0.042, 0.163, 0.105], rot: [0, 0, -0.5] });
  k.add(box(0.058, 0.006, 0.01), P.coral, { at: [0.088, 0.163, 0.105], rot: [0, 0, 0.5] });
  // 우체통
  k.add(box(0.014, 0.06, 0.014), P.navy, { at: [0.2, 0.04, 0.15] });
  k.add(box(0.056, 0.05, 0.046), P.red, { at: [0.2, 0.094, 0.15] });
  k.add(cyl(0.023, 0.023, 0.056, 10), P.red, {
    at: [0.2, 0.119, 0.15],
    rot: [0, 0, Math.PI / 2],
    smooth: true,
  });
  k.add(box(0.036, 0.006, 0.004), P.navy, { at: [0.2, 0.108, 0.1735] });
  // 깃대
  k.add(cyl(0.005, 0.005, 0.36, 5), P.white, { at: [-0.2, 0.19, 0.11] });
  k.add(box(0.08, 0.05, 0.005), P.yellow, { at: [-0.158, 0.335, 0.11] });
  // 소포
  k.add(box(0.06, 0.045, 0.05), P.wood, { at: [-0.16, 0.034, 0.16], rot: [0, 0.3, 0] });
  k.add(box(0.062, 0.008, 0.012), P.white, { at: [-0.16, 0.058, 0.16], rot: [0, 0.3, 0] });
  k.add(box(0.04, 0.035, 0.04), P.woodDark, { at: [-0.1, 0.03, 0.18], rot: [0, -0.4, 0] });
  return finish(k, glow);
}

export function buildRoundTree(): BufferGeometry {
  const k = new Kit();
  k.add(cyl(0.011, 0.018, 0.08, 5), P.woodDark, { at: [0, 0.04, 0] });
  k.add(ball(0.062, 0), P.leaf, { at: [0, 0.115, 0], rot: [0.3, 0.2, 0] });
  k.add(ball(0.044, 0), P.leafLight, { at: [0.03, 0.15, 0.01], rot: [0.9, 0.4, 0.2] });
  k.add(ball(0.04, 0), P.leafDark, { at: [-0.035, 0.1, 0.02], rot: [0.1, 1.2, 0.5] });
  return k.build();
}

export function buildPine(): BufferGeometry {
  const k = new Kit();
  k.add(cyl(0.01, 0.015, 0.06, 5), P.woodDark, { at: [0, 0.03, 0] });
  k.add(cone(0.062, 0.09, 6), P.pineDark, { at: [0, 0.095, 0] });
  k.add(cone(0.048, 0.08, 6), P.pine, { at: [0, 0.145, 0], rot: [0, 0.5, 0] });
  k.add(cone(0.032, 0.07, 6), '#3C9E72', { at: [0, 0.195, 0], rot: [0, 1, 0] });
  return k.build();
}

export function buildPalm(): BufferGeometry {
  const k = new Kit();
  k.add(cyl(0.012, 0.016, 0.07, 5), P.wood, { at: [0, 0.035, 0], rot: [0, 0, 0.05] });
  k.add(cyl(0.01, 0.012, 0.07, 5), P.wood, { at: [-0.006, 0.1, 0], rot: [0, 0, 0.11] });
  k.add(cyl(0.008, 0.01, 0.06, 5), P.wood, { at: [-0.016, 0.16, 0], rot: [0, 0, 0.18] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.group([-0.022, 0.19, 0], a, () => {
      k.add(cone(0.02, 0.1, 4), i % 2 === 0 ? P.leaf : P.leafDark, {
        at: [0.045, -0.008, 0],
        rot: [0, 0, -Math.PI / 2 - 0.45],
        scale: [1, 1, 0.35],
      });
    });
  }
  return k.build();
}

export function buildRock(): BufferGeometry {
  const k = new Kit();
  k.add(ball(0.05, 0), P.stoneDark, { at: [0, 0.018, 0], scale: [1, 0.7, 0.85] });
  k.add(ball(0.03, 0), '#A69FBE', { at: [0.04, 0.012, 0.02], scale: [1, 0.7, 1], rot: [0.4, 1, 0] });
  return k.build();
}

export function buildBush(): BufferGeometry {
  const k = new Kit();
  k.add(ball(0.04, 0), P.leafDark, { at: [0, 0.022, 0], scale: [1, 0.75, 1] });
  k.add(ball(0.028, 0), P.leaf, { at: [0.03, 0.02, 0.012], rot: [0.5, 0.5, 0] });
  return k.build();
}

export function buildFlower(): BufferGeometry {
  const k = new Kit();
  k.add(cyl(0.002, 0.002, 0.022, 4), P.leafDark, { at: [0, 0.011, 0] });
  k.add(ball(0.011, 0), '#FFFFFF', { at: [0, 0.026, 0] });
  return k.build();
}

export function buildCloud(variant: number): BufferGeometry {
  const k = new Kit();
  const layouts: Array<Array<[number, number, number, number]>> = [
    [
      [0, 0, 0, 0.15],
      [0.16, -0.02, 0.02, 0.11],
      [-0.15, -0.02, -0.02, 0.1],
      [0.05, 0.06, -0.04, 0.1],
    ],
    [
      [0, 0, 0, 0.13],
      [0.14, -0.01, 0, 0.1],
      [-0.13, 0, 0.03, 0.11],
      [-0.24, -0.02, 0, 0.07],
      [0.02, 0.05, 0.03, 0.09],
    ],
    [
      [0, 0, 0, 0.11],
      [0.12, -0.01, 0.02, 0.08],
      [-0.1, -0.01, -0.01, 0.075],
    ],
  ];
  for (const [x, y, z, r] of layouts[variant % layouts.length]) {
    k.add(ball(r, 1), '#FFFFFF', { at: [x, y, z], scale: [1, 0.72, 0.85] });
  }
  return k.build();
}

export function buildWindmillTower(): BufferGeometry {
  const k = new Kit();
  k.add(cyl(0.042, 0.07, 0.24, 6), P.cream, { at: [0, 0.12, 0] });
  k.add(cone(0.056, 0.07, 6), P.coral, { at: [0, 0.275, 0] });
  k.add(box(0.03, 0.055, 0.008), P.navy, { at: [0, 0.03, 0.066] });
  k.add(cyl(0.008, 0.008, 0.05, 6), P.navy, { at: [0, 0.22, 0.055], rot: [Math.PI / 2, 0, 0] });
  return k.build();
}

export function buildWindmillBlades(): BufferGeometry {
  const k = new Kit();
  k.add(cyl(0.016, 0.016, 0.014, 8), P.navy, { rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    k.add(box(0.008, 0.17, 0.006), P.woodDark, {
      at: [Math.sin(a) * 0.085, Math.cos(a) * 0.085, 0],
      rot: [0, 0, -a],
    });
    k.add(box(0.04, 0.11, 0.004), P.white, {
      at: [Math.sin(a) * 0.105 + Math.cos(a) * 0.022, Math.cos(a) * 0.105 - Math.sin(a) * 0.022, 0],
      rot: [0, 0, -a],
    });
  }
  return k.build();
}

export function buildSailboat(): BufferGeometry {
  const k = new Kit();
  k.add(box(0.06, 0.03, 0.13), P.wood, { at: [0, 0.012, 0] });
  k.add(cone(0.042, 0.06, 4), P.wood, {
    at: [0, 0.012, 0.094],
    rot: [Math.PI / 2, Math.PI / 4, 0],
    scale: [1, 1, 0.5],
  });
  k.add(box(0.064, 0.008, 0.134), P.white, { at: [0, 0.03, 0] });
  k.add(cyl(0.004, 0.004, 0.16, 5), P.woodDark, { at: [0, 0.11, 0.01] });
  const sail = new Shape();
  sail.moveTo(0, 0);
  sail.lineTo(0.09, 0);
  sail.lineTo(0, 0.13);
  sail.closePath();
  k.add(new ExtrudeGeometry(sail, { depth: 0.004, bevelEnabled: false }), P.white, {
    at: [0.002, 0.05, 0.008],
    rot: [0, Math.PI / 2, 0],
  });
  k.add(box(0.004, 0.02, 0.03), P.coral, { at: [0, 0.185, -0.005] });
  return k.build();
}

/** 게임 페이지에서 모으는 별 조각 */
export function buildStar(): BufferGeometry {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.06 : 0.027;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const g = new ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  g.translate(0, 0, -0.007);
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** 캐릭터가 물 위에서 타는 작은 배 */
export function buildDinghy(): BufferGeometry {
  const k = new Kit();
  k.add(new SphereGeometry(0.1, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), P.coral, {
    at: [0, 0.05, 0],
    scale: [1, 0.62, 1.45],
  });
  k.add(new TorusGeometry(0.098, 0.012, 5, 14), P.white, {
    at: [0, 0.05, 0],
    rot: [Math.PI / 2, 0, 0],
    scale: [1, 1.45, 1],
  });
  k.add(cyl(0.09, 0.09, 0.006, 12), P.wood, { at: [0, 0.03, 0], scale: [1, 1, 1.4] });
  return k.build();
}

/* ------------------------------------------------------------------ 따로 움직이는 부품 */

/** 얇은 판을 삼각형으로 직접 그립니다. 양쪽에서 보이도록 앞뒤 면을 모두 만듭니다. */
function sheet(triangles: Triple[][]): BufferGeometry {
  const data: number[] = [];
  for (const [a, b, c] of triangles) data.push(...a, ...b, ...c, ...a, ...c, ...b);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(data), 3));
  return g;
}

/** 상점 간판의 동전. 가운데가 원점이라 세로축으로 돌리면 제자리에서 돕니다. */
export function buildCoin(): BufferGeometry {
  const k = new Kit();
  k.add(cyl(0.066, 0.066, 0.02, 16), P.yellow, { rot: [Math.PI / 2, 0, 0], smooth: true });
  k.add(cyl(0.046, 0.046, 0.026, 16), P.gold, { rot: [Math.PI / 2, 0, 0], smooth: true });
  k.add(box(0.012, 0.05, 0.03), P.yellow);
  return k.build();
}

/** 크레인 팔이 도는 축의 자리(블록 공방 기준) */
export const CRANE_PIVOT: Triple = [0.25, 0.55, -0.05];
/** 축에서 블록을 매단 자리까지의 거리 */
export const CRANE_REACH = 0.256;

/** 크레인 팔. 축이 원점이고 팔은 -x 쪽으로 뻗습니다. */
export function buildCraneArm(): BufferGeometry {
  const k = new Kit();
  k.add(box(0.37, 0.02, 0.02), P.gold, { at: [-0.125, 0, 0] });
  k.add(box(0.05, 0.045, 0.04), P.navy, { at: [0.045, 0.004, 0] });
  k.add(box(0.02, 0.06, 0.02), P.gold, { at: [0, 0.03, 0] });
  k.add(box(0.2, 0.006, 0.006), P.navy, { at: [-0.1, 0.035, 0], rot: [0, 0, 0.27] });
  k.add(box(0.03, 0.014, 0.028), P.navy, { at: [-CRANE_REACH, -0.014, 0] });
  return k.build();
}

/** 크레인 줄. 위 끝이 원점이고 길이 1 이라 세로로 늘려 씁니다. */
export function buildCraneCable(): BufferGeometry {
  const k = new Kit();
  k.add(box(0.004, 1, 0.004), P.navy, { at: [0, -0.5, 0] });
  return k.build();
}

/** 크레인에 매단 블록. 윗면 가운데가 원점입니다. */
export function buildCraneLoad(): BufferGeometry {
  const k = new Kit();
  k.add(box(0.075, 0.075, 0.075), P.teal, { at: [0, -0.0375, 0] });
  k.add(box(0.03, 0.008, 0.03), P.navy, { at: [0, 0.002, 0] });
  return k.build();
}

/** 전시 돔 위에 뜬 보석 모양 전시물(스스로 빛나는 재질용) */
export function buildGem(): BufferGeometry {
  const k = new Kit();
  k.addFaces(
    new OctahedronGeometry(0.05, 0),
    ['#E8FBFF', '#A8ECF5', '#7FD9EE'],
    (f) => (f * 5) % 3,
    { scale: [1, 1.25, 1] },
  );
  return k.build();
}

/** 보석 둘레를 도는 고리(스스로 빛나는 재질용) */
export function buildHalo(): BufferGeometry {
  const k = new Kit();
  k.add(new TorusGeometry(0.095, 0.0045, 5, 30), P.glow, { rot: [Math.PI / 2, 0, 0] });
  return k.build();
}

/** 전시대 위에 뜬 전시물 두 가지 */
export function buildExhibit(variant: number): BufferGeometry {
  const k = new Kit();
  if (variant === 0) k.add(ball(0.03, 0), P.teal);
  else k.add(cone(0.03, 0.055, 4), P.yellow);
  return k.build();
}

/** 수영하는 사람. +x 쪽이 머리이고 수면이 y = 0 입니다. */
export function buildSwimmer(): BufferGeometry {
  const k = new Kit();
  k.add(box(0.042, 0.008, 0.02), P.navy, { at: [-0.014, -0.001, 0] });
  k.add(ball(0.013, 1), '#F6D9B8', { at: [0.016, 0.005, 0] });
  k.add(new SphereGeometry(0.0145, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), P.coral, {
    at: [0.017, 0.006, 0],
    rot: [0, 0, -0.5],
  });
  k.add(ball(0.006, 0), P.white, { at: [-0.04, 0.003, 0.006] });
  k.add(ball(0.005, 0), P.white, { at: [-0.046, 0.002, -0.006] });
  return k.build();
}

/** 수영하는 사람의 두 팔. 어깨가 원점이고 옆 방향 축으로 돌리면 팔을 젓습니다. */
export function buildSwimmerArms(): BufferGeometry {
  const k = new Kit();
  k.add(box(0.03, 0.005, 0.005), '#F6D9B8', { at: [0.015, 0, 0.013] });
  k.add(box(0.03, 0.005, 0.005), '#F6D9B8', { at: [-0.015, 0, -0.013] });
  return k.build();
}

/** 수영장에 뜬 오리 장난감. +x 쪽이 머리입니다. */
export function buildDuck(): BufferGeometry {
  const k = new Kit();
  k.add(ball(0.016, 1), P.yellow, { at: [0, 0.006, 0], scale: [1.25, 0.85, 1] });
  k.add(ball(0.011, 1), P.yellow, { at: [0.013, 0.022, 0] });
  k.add(cone(0.005, 0.012, 5), P.coral, { at: [0.027, 0.02, 0], rot: [0, 0, -Math.PI / 2] });
  k.add(cone(0.007, 0.014, 4), P.gold, { at: [-0.02, 0.012, 0], rot: [0, 0, 1.1] });
  return k.build();
}

/** 도서관 위를 떠다니는 책 한 권. 가운데가 원점입니다. */
export function buildBook(color: string): BufferGeometry {
  const k = new Kit();
  book(k, color, 0.075, 0.02, 0.055, [0, 0, 0], [0, 0, 0]);
  return k.build();
}

/** 종이비행기. +z 쪽이 앞입니다. */
export function buildPaperPlane(): BufferGeometry {
  const k = new Kit();
  const nose: Triple = [0, 0, 0.06];
  const tail: Triple = [0, 0, -0.045];
  const keel: Triple = [0, -0.02, -0.045];
  const left: Triple = [-0.042, 0.006, -0.045];
  const right: Triple = [0.042, 0.006, -0.045];
  k.addFaces(
    sheet([
      [nose, tail, left],
      [nose, right, tail],
      [nose, keel, tail],
    ]),
    [P.white, '#E9E2F5', '#D8D0EA'],
    (f) => Math.floor(f / 2),
  );
  return k.build();
}

/** 갈매기. +z 쪽이 앞이고, 세로로 늘렸다 줄이면 날갯짓처럼 보입니다. */
export function buildGull(): BufferGeometry {
  const k = new Kit();
  const wing = (side: number): Triple[][] => [
    [
      [0, 0, 0.012],
      [0, 0, -0.012],
      [side * 0.03, 0.012, 0],
    ],
    [
      [side * 0.03, 0.012, 0.008],
      [side * 0.03, 0.012, -0.008],
      [side * 0.058, 0.002, -0.004],
    ],
  ];
  k.add(sheet([...wing(-1), ...wing(1)]), P.white);
  k.add(box(0.006, 0.006, 0.026), '#E9E2F5', { at: [0, -0.002, 0] });
  return k.build();
}

/** 로켓이 뜨고 내릴 때 피어나는 연기 한 덩이 */
export function buildPuff(): BufferGeometry {
  const k = new Kit();
  k.addFaces(ball(0.036, 1), ['#FFFFFF', '#F1ECF8', '#E3DCF0'], (f) => (f * 7) % 3);
  return k.build();
}
