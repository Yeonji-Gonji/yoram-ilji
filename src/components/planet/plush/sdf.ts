/**
 * 거리 함수(SDF)로 정의한 덩어리를 삼각형 메시로 바꿉니다(마칭 큐브).
 * 구, 타원체, 둥근 막대를 부드럽게 이어 붙여 모델 파일 없이 봉제 인형 같은 둥근 형태를 만듭니다.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { edgeTable as rawEdgeTable, triTable as rawTriTable } from 'three/examples/jsm/objects/MarchingCubes.js';

// 두 표는 실제로는 숫자가 한 줄로 늘어선 배열인데 타입 선언은 배열의 배열로 되어 있습니다.
const edgeTable = rawEdgeTable as unknown as Int32Array;
const triTable = rawTriTable as unknown as Int32Array;

/** 점에서 표면까지의 거리. 안쪽이 음수 */
export type Sdf = (x: number, y: number, z: number) => number;

export const sphere =
  (cx: number, cy: number, cz: number, r: number): Sdf =>
  (x, y, z) =>
    Math.hypot(x - cx, y - cy, z - cz) - r;

export const ellipsoid =
  (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): Sdf =>
  (x, y, z) => {
    const px = (x - cx) / rx;
    const py = (y - cy) / ry;
    const pz = (z - cz) / rz;
    const k0 = Math.hypot(px, py, pz);
    const k1 = Math.hypot(px / rx, py / ry, pz / rz);
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };

/** 양 끝 반지름이 다른 둥근 막대 */
export const roundCone = (
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r1: number,
  r2: number,
): Sdf => {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x, y, z) => {
    const pax = x - ax;
    const pay = y - ay;
    const paz = z - az;
    const yy = pax * bax + pay * bay + paz * baz;
    const zz = yy - l2;
    const qx = pax * l2 - bax * yy;
    const qy = pay * l2 - bay * yy;
    const qz = paz * l2 - baz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  };
};

/** 한 축을 눌러 납작하게 만든다(거리는 근사) */
export const squash =
  (f: Sdf, sx: number, sy: number, sz: number): Sdf =>
  (x, y, z) =>
    f(x / sx, y / sy, z / sz) * Math.min(sx, sy, sz);

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** 여러 덩어리를 경계가 부드럽게 녹도록 합친다. k 가 클수록 넓게 녹는다 */
export const blend =
  (k: number, ...fns: Sdf[]): Sdf =>
  (x, y, z) => {
    let d = fns[0]!(x, y, z);
    for (let i = 1; i < fns.length; i++) d = smin(d, fns[i]!(x, y, z), k);
    return d;
  };

export interface MeshSdfOptions {
  sdf: Sdf;
  min: [number, number, number];
  max: [number, number, number];
  /** 격자 한 칸의 크기(m). 작을수록 매끈하고 삼각형이 많다 */
  cell: number;
  /** 정점마다 털 길이 배율(0..1 이상) */
  fur?: (x: number, y: number, z: number) => number;
  /** 정점 색(0..1) */
  color?: (x: number, y: number, z: number) => [number, number, number];
}

// 정육면체의 모서리 12개가 잇는 꼭짓점 쌍과 축. three 의 표와 같은 번호 체계다
// 꼭짓점: 0(0,0,0) 1(1,0,0) 2(1,1,0) 3(0,1,0) 4(0,0,1) 5(1,0,1) 6(1,1,1) 7(0,1,1)
const EDGE_BASE = [0, 1, 3, 0, 4, 5, 7, 4, 0, 1, 2, 3];
const EDGE_AXIS = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2];

export function meshSdf(o: MeshSdfOptions): BufferGeometry {
  const { sdf, min, cell } = o;
  const nx = Math.ceil((o.max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((o.max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((o.max[2] - min[2]) / cell) + 1;
  const yd = nx;
  const zd = nx * ny;
  const total = nx * ny * nz;

  // 표의 규칙에 맞춰 안쪽이 양수인 값으로 뒤집어 둔다
  const field = new Float32Array(total);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        field[i + j * yd + k * zd] = -sdf(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
      }
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  // 격자점에서 +x, +y, +z 로 나가는 모서리 위의 정점 번호(없으면 -1). 이웃 칸이 정점을 함께 쓴다
  const cacheByAxis = [new Int32Array(total).fill(-1), new Int32Array(total).fill(-1), new Int32Array(total).fill(-1)];
  const cornerOffset = [0, 1, 1 + yd, yd, zd, 1 + zd, 1 + yd + zd, yd + zd];
  const step = [1, yd, zd];
  const eps = cell * 0.5;

  const vertexOnEdge = (q: number, axis: number): number => {
    const cache = cacheByAxis[axis]!;
    const hit = cache[q]!;
    if (hit >= 0) return hit;
    const i = q % nx;
    const j = Math.floor(q / yd) % ny;
    const k = Math.floor(q / zd);
    const base: [number, number, number] = [min[0] + i * cell, min[1] + j * cell, min[2] + k * cell];
    const at = (tt: number): [number, number, number] => {
      const p: [number, number, number] = [base[0], base[1], base[2]];
      p[axis]! += tt * cell;
      return p;
    };
    // 양 끝의 부호가 다른 구간을 좁혀 가며 실제 표면 위치를 찾는다. 선형 보간만 쓰면 면이 각진다
    let ta = 0;
    let tb = 1;
    let va = field[q]!;
    let vb = field[q + step[axis]!]!;
    let t = va / (va - vb);
    for (let it = 0; it < 3; it++) {
      const s = at(t);
      const f = -sdf(s[0], s[1], s[2]);
      if (f > 0 === va > 0) {
        ta = t;
        va = f;
      } else {
        tb = t;
        vb = f;
      }
      const denom = va - vb;
      if (Math.abs(denom) < 1e-12) break;
      t = ta + ((tb - ta) * va) / denom;
    }
    const p = at(t);
    const gx = sdf(p[0] + eps, p[1], p[2]) - sdf(p[0] - eps, p[1], p[2]);
    const gy = sdf(p[0], p[1] + eps, p[2]) - sdf(p[0], p[1] - eps, p[2]);
    const gz = sdf(p[0], p[1], p[2] + eps) - sdf(p[0], p[1], p[2] - eps);
    const inv = 1 / (Math.hypot(gx, gy, gz) || 1);
    const index = positions.length / 3;
    positions.push(p[0], p[1], p[2]);
    normals.push(gx * inv, gy * inv, gz * inv);
    cache[q] = index;
    return index;
  };

  const edgeVertex = new Int32Array(12);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const q = i + j * yd + k * zd;
        let cube = 0;
        for (let c = 0; c < 8; c++) if (field[q + cornerOffset[c]!]! < 0) cube |= 1 << c;
        const bits = edgeTable[cube]!;
        if (bits === 0) continue;
        for (let e = 0; e < 12; e++) {
          if (bits & (1 << e)) edgeVertex[e] = vertexOnEdge(q + cornerOffset[EDGE_BASE[e]!]!, EDGE_AXIS[e]!);
        }
        for (let t = cube * 16; triTable[t] !== -1; t += 3) {
          const a = edgeVertex[triTable[t]!]!;
          let b = edgeVertex[triTable[t + 1]!]!;
          let c = edgeVertex[triTable[t + 2]!]!;
          if (a === b || b === c || a === c) continue;
          // 면이 바깥을 보도록 감는 방향을 정점 법선에 맞춘다
          const ax = positions[a * 3]!;
          const ay = positions[a * 3 + 1]!;
          const az = positions[a * 3 + 2]!;
          const ux = positions[b * 3]! - ax;
          const uy = positions[b * 3 + 1]! - ay;
          const uz = positions[b * 3 + 2]! - az;
          const vx = positions[c * 3]! - ax;
          const vy = positions[c * 3 + 1]! - ay;
          const vz = positions[c * 3 + 2]! - az;
          const fx = uy * vz - uz * vy;
          const fy = uz * vx - ux * vz;
          const fz = ux * vy - uy * vx;
          const facing =
            fx * (normals[a * 3]! + normals[b * 3]! + normals[c * 3]!) +
            fy * (normals[a * 3 + 1]! + normals[b * 3 + 1]! + normals[c * 3 + 1]!) +
            fz * (normals[a * 3 + 2]! + normals[b * 3 + 2]! + normals[c * 3 + 2]!);
          if (facing < 0) [b, c] = [c, b];
          indices.push(a, b, c);
        }
      }
    }
  }

  const count = positions.length / 3;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  const fur = new Float32Array(count);
  const color = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    const x = positions[v * 3]!;
    const y = positions[v * 3 + 1]!;
    const z = positions[v * 3 + 2]!;
    fur[v] = o.fur ? o.fur(x, y, z) : 1;
    const c = o.color ? o.color(x, y, z) : ([1, 1, 1] as const);
    color[v * 3] = c[0];
    color[v * 3 + 1] = c[1];
    color[v * 3 + 2] = c[2];
  }
  geo.setAttribute('aFur', new BufferAttribute(fur, 1));
  geo.setAttribute('color', new BufferAttribute(color, 3));
  geo.setIndex(count > 65535 ? new BufferAttribute(new Uint32Array(indices), 1) : new BufferAttribute(new Uint16Array(indices), 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** 안쪽 점에서 방향으로 나아가 표면을 만나는 지점을 이분법으로 찾는다 */
export function surfaceAlong(
  sdf: Sdf,
  from: [number, number, number],
  dir: [number, number, number],
  maxDist = 1,
): [number, number, number] {
  let lo = 0;
  let hi = maxDist;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    const d = sdf(from[0] + dir[0] * mid, from[1] + dir[1] * mid, from[2] + dir[2] * mid);
    if (d < 0) lo = mid;
    else hi = mid;
  }
  return [from[0] + dir[0] * lo, from[1] + dir[1] * lo, from[2] + dir[2] * lo];
}
