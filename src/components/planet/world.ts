/**
 * 행성의 고정 설계값: 크기, 구역(건물이 서는 자리), 지형 높이.
 *
 * 좌표는 모두 행성 중심을 원점으로 하는 행성 기준 좌표이고, 방향은 길이 1 벡터로 다룹니다.
 * 지형과 배치는 시드가 고정돼 있어 언제 열어도 같은 행성이 나옵니다.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { createFbm, createRandom } from './noise';

export const PLANET_RADIUS = 2;
/** 바다 수면의 높이(행성 반지름 기준 0). 지형 높이가 이보다 낮으면 물에 잠깁니다. */
export const SEA_LEVEL = 0;

export type SiteKind =
  | 'rocket'
  | 'lighthouse'
  | 'shop'
  | 'blocks'
  | 'dome'
  | 'pool'
  | 'library'
  | 'post';

export interface Site {
  id: string;
  kind: SiteKind;
  /** 건물이 서는 방향 */
  dir: Vector3;
  /** 건물 정면을 위쪽 축으로 돌리는 각(라디안). 0 이면 정면이 남쪽을 봅니다. */
  yaw: number;
  /** 평평하게 고르는 터의 각반지름(라디안) */
  radius: number;
  /** 둘러보기에서 건물을 비스듬히 보이게 돌리는 각(라디안) */
  viewYaw: number;
}

const DEG = Math.PI / 180;

export function dirFromLatLon(latDeg: number, lonDeg: number): Vector3 {
  const lat = latDeg * DEG;
  const lon = lonDeg * DEG;
  return new Vector3(
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
    Math.cos(lat) * Math.cos(lon),
  );
}

function site(
  id: string,
  kind: SiteKind,
  lat: number,
  lon: number,
  yawDeg: number,
  radius: number,
  viewYawDeg: number,
): Site {
  return {
    id,
    kind,
    dir: dirFromLatLon(lat, lon),
    yaw: yawDeg * DEG,
    radius,
    viewYaw: viewYawDeg * DEG,
  };
}

/** 둘러보기 순서대로 놓인 구역. 경도가 늘어나는 방향으로 행성을 한 바퀴 돕니다. */
export const SITES: Site[] = [
  site('rocket', 'rocket', 14, 0, 0, 0.17, -28),
  site('lighthouse', 'lighthouse', 34, 48, 20, 0.15, -32),
  site('shop', 'shop', 6, 96, 0, 0.16, -30),
  site('blocks', 'blocks', -16, 130, 0, 0.16, 26),
  site('dome', 'dome', 16, 164, 0, 0.17, -24),
  site('pool', 'pool', -8, 202, 0, 0.19, 30),
  site('library', 'library', 24, 244, 0, 0.18, -26),
  site('post', 'post', -2, 300, 0, 0.16, 28),
];

export const SITE_BY_ID: Record<string, Site> = Object.fromEntries(
  SITES.map((s) => [s.id, s]),
);

const WORLD_UP = new Vector3(0, 1, 0);

export interface Frame {
  right: Vector3;
  up: Vector3;
  front: Vector3;
}

/** 행성 표면의 한 방향에서 위·정면·오른쪽 축을 구합니다. yaw 0 이면 정면이 남쪽입니다. */
export function frameAt(dir: Vector3, yaw = 0): Frame {
  const up = dir.clone().normalize();
  const east = new Vector3().crossVectors(WORLD_UP, up);
  if (east.lengthSq() < 1e-8) east.set(1, 0, 0);
  east.normalize();
  const north = new Vector3().crossVectors(up, east).normalize();
  const front = north.clone().multiplyScalar(-1).applyAxisAngle(up, yaw).normalize();
  const right = new Vector3().crossVectors(up, front).normalize();
  return { right, up, front };
}

export function frameQuaternion(frame: Frame): Quaternion {
  const m = new Matrix4().makeBasis(frame.right, frame.up, frame.front);
  return new Quaternion().setFromRotationMatrix(m);
}

const landFbm = createFbm(11, 5);
const bumpFbm = createFbm(29, 3);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 구역 터의 높이. 건물 바닥이 이 높이에 놓입니다. */
export const SITE_HEIGHT = 0.05;

/** 방향 하나에 대한 지형 높이(행성 반지름 기준). 음수면 바다 밑입니다. */
export function terrainHeight(dir: Vector3): number {
  const base = landFbm(dir.x * 1.22 + 3.1, dir.y * 1.22 - 1.7, dir.z * 1.22 + 0.4);
  let h = (base + 0.1) * 0.4;
  if (base > 0.24) {
    const ridge = base - 0.24;
    h += ridge * ridge * 1.5;
  }
  h += bumpFbm(dir.x * 5.5, dir.y * 5.5, dir.z * 5.5) * 0.022;
  h = Math.max(h, -0.15);

  for (const s of SITES) {
    const cos = Math.min(1, Math.max(-1, dir.dot(s.dir)));
    const angle = Math.acos(cos);
    const outer = s.radius * 2.5;
    if (angle < outer) {
      const w = 1 - smoothstep(s.radius, outer, angle);
      h += (SITE_HEIGHT - h) * w;
    }
  }
  return h;
}

/** 캐릭터나 물건이 서는 반지름. 바다 위에서는 수면 높이를 씁니다. */
export function surfaceRadius(dir: Vector3): number {
  return PLANET_RADIUS + Math.max(terrainHeight(dir), SEA_LEVEL);
}

/** 구역 건물 앞에서 캐릭터가 서는 자리 */
export function spotDir(s: Site): Vector3 {
  const f = frameAt(s.dir, s.yaw);
  return s.dir
    .clone()
    .addScaledVector(f.front, 0.115)
    .addScaledVector(f.right, 0.085)
    .normalize();
}

export function angleBetween(a: Vector3, b: Vector3): number {
  return Math.acos(Math.min(1, Math.max(-1, a.dot(b))));
}

/** 가장 가까운 구역까지의 각거리 */
export function nearestSiteAngle(dir: Vector3): number {
  let best = Math.PI;
  for (const s of SITES) best = Math.min(best, angleBetween(dir, s.dir) / s.radius);
  return best;
}

export interface Scatter {
  dir: Vector3;
  height: number;
  /** 0 이상 1 미만의 난수 두 개. 크기와 방향 변화에 씁니다. */
  a: number;
  b: number;
}

/**
 * 행성 표면에 물건을 흩뿌립니다.
 * accept 가 참을 돌려준 자리만 남기고, count 개를 채우거나 시도 횟수가 다하면 멈춥니다.
 */
export function scatter(
  seed: number,
  count: number,
  accept: (dir: Vector3, height: number, siteAngle: number) => boolean,
): Scatter[] {
  const random = createRandom(seed);
  const out: Scatter[] = [];
  let tries = 0;
  while (out.length < count && tries < count * 60) {
    tries++;
    const y = random() * 2 - 1;
    const phi = random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    const dir = new Vector3(r * Math.cos(phi), y, r * Math.sin(phi));
    const a = random();
    const b = random();
    const height = terrainHeight(dir);
    if (accept(dir, height, nearestSiteAngle(dir))) out.push({ dir, height, a, b });
  }
  return out;
}

/** 게임 페이지에서 모으는 별 조각의 자리(위도, 경도) */
export const STAR_SPOTS: Vector3[] = [
  dirFromLatLon(30, 14),
  dirFromLatLon(46, 66),
  dirFromLatLon(-6, 112),
  dirFromLatLon(-34, 150),
  dirFromLatLon(34, 186),
  dirFromLatLon(-28, 224),
  dirFromLatLon(44, 268),
  dirFromLatLon(-22, 328),
];
