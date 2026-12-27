'use client';

/**
 * 별 조각을 모두 모았을 때의 보상: 하늘에 터지는 불꽃과 행성 둘레에 남는 별 고리.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  MeshBasicMaterial,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type PerspectiveCamera,
  type Points,
} from 'three';
import { buildStar } from './kit';
import { createRandom } from './noise';
import type { SceneShared } from './shared';

/** 터지는 자리는 화면 가운데를 0, 가장자리를 1 로 둔 값입니다. 가운데는 알림이 뜨는 자리라 비워 둡니다. */
const BURSTS = [
  { x: -0.6, y: 0.62, delay: 0, color: '#FFD166' },
  { x: 0.58, y: 0.72, delay: 0.35, color: '#F2785C' },
  { x: -0.36, y: 0.84, delay: 0.75, color: '#7FD9EE' },
  { x: 0.4, y: 0.5, delay: 1.15, color: '#F7A8C0' },
  { x: -0.8, y: 0.8, delay: 1.7, color: '#FFFFFF' },
  { x: 0.8, y: 0.86, delay: 2.2, color: '#A6E86F' },
  { x: -0.5, y: 0.5, delay: 2.8, color: '#F2785C' },
  { x: 0.62, y: 0.6, delay: 3.3, color: '#FFD166' },
];
const PER_BURST = 64;
const BURST_SECONDS = 1.7;
const SHOW_SECONDS = 5.4;
/** 불꽃이 터지는 자리까지 카메라에서 떨어진 거리 */
const DEPTH = 6;

/** 카메라가 보는 하늘 위쪽에서 차례로 터지는 불꽃 */
export function Fireworks({ shared }: { shared: SceneShared }) {
  const ref = useRef<Points>(null);
  const { camera } = useThree();
  const data = useMemo(() => {
    const random = createRandom(303);
    const count = BURSTS.length * PER_BURST;
    const dirs = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const tint = new Color();
    for (let i = 0; i < count; i++) {
      const y = random() * 2 - 1;
      const phi = random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      dirs[i * 3] = r * Math.cos(phi);
      dirs[i * 3 + 1] = y;
      dirs[i * 3 + 2] = r * Math.sin(phi);
      // 바깥 고리와 안쪽 고리가 겹쳐 보이도록 빠른 것과 느린 것을 섞습니다.
      speeds[i] = i % 3 === 0 ? 0.14 + random() * 0.1 : 0.3 + random() * 0.14;
      tint.set(BURSTS[Math.floor(i / PER_BURST)].color);
      colors[i * 3] = tint.r;
      colors[i * 3 + 1] = tint.g;
      colors[i * 3 + 2] = tint.b;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
    geometry.setAttribute('aAlpha', new BufferAttribute(new Float32Array(count), 1));
    return {
      count,
      dirs,
      speeds,
      geometry,
      origins: BURSTS.map(() => new Vector3()),
      down: new Vector3(),
      placedFor: -1,
    };
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { uScale: { value: 1 } },
        vertexShader: `
          attribute vec3 aColor;
          attribute float aAlpha;
          uniform float uScale;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vColor = aColor;
            vAlpha = aAlpha;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = (5.0 + aAlpha * 11.0) * uScale;
          }`,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            // 밝은 낮 하늘에서도 보이도록 가운데는 희게, 가장자리는 색으로 칠합니다.
            vec3 col = mix(vColor, vec3(1.0), smoothstep(0.26, 0.0, d) * 0.8);
            gl_FragColor = vec4(col, smoothstep(0.5, 0.18, d) * min(1.0, vAlpha * 1.6));
          }`,
      }),
    [],
  );
  const tmp = useMemo(() => ({ fwd: new Vector3(), right: new Vector3(), up: new Vector3() }), []);

  useFrame(({ clock, gl }) => {
    const points = ref.current;
    if (!points) return;
    if (shared.celebrateAt < 0) {
      points.visible = false;
      return;
    }
    const t = clock.elapsedTime - shared.celebrateAt;
    if (t > SHOW_SECONDS) {
      shared.celebrateAt = -1;
      points.visible = false;
      return;
    }
    // 축하가 시작될 때 한 번, 지금 카메라가 보는 화면 위쪽에 터질 자리를 잡습니다.
    if (data.placedFor !== shared.celebrateAt) {
      data.placedFor = shared.celebrateAt;
      const cam = camera as PerspectiveCamera;
      cam.updateMatrixWorld();
      tmp.right.setFromMatrixColumn(cam.matrixWorld, 0);
      tmp.up.setFromMatrixColumn(cam.matrixWorld, 1);
      tmp.fwd.setFromMatrixColumn(cam.matrixWorld, 2).multiplyScalar(-1);
      const halfHeight = Math.tan((cam.fov * Math.PI) / 360) * DEPTH;
      const halfWidth = halfHeight * cam.aspect;
      BURSTS.forEach((burst, b) => {
        data.origins[b]
          .copy(cam.position)
          .addScaledVector(tmp.fwd, DEPTH)
          .addScaledVector(tmp.right, burst.x * halfWidth)
          .addScaledVector(tmp.up, burst.y * halfHeight);
      });
      data.down.copy(tmp.up).multiplyScalar(-1);
    }
    const position = data.geometry.getAttribute('position') as BufferAttribute;
    const alpha = data.geometry.getAttribute('aAlpha') as BufferAttribute;
    for (let i = 0; i < data.count; i++) {
      const b = Math.floor(i / PER_BURST);
      const u = (t - BURSTS[b].delay) / BURST_SECONDS;
      const origin = data.origins[b];
      if (u <= 0 || u >= 1) {
        alpha.setX(i, 0);
        position.setXYZ(i, origin.x, origin.y, origin.z);
        continue;
      }
      const travel = (1 - (1 - u) * (1 - u) * (1 - u)) * data.speeds[i];
      const fall = u * u * 0.12;
      position.setXYZ(
        i,
        origin.x + data.dirs[i * 3] * travel + data.down.x * fall,
        origin.y + data.dirs[i * 3 + 1] * travel + data.down.y * fall,
        origin.z + data.dirs[i * 3 + 2] * travel + data.down.z * fall,
      );
      alpha.setX(i, Math.pow(1 - u, 1.4) * (0.7 + 0.3 * Math.sin(t * 30 + i)));
    }
    position.needsUpdate = true;
    alpha.needsUpdate = true;
    material.uniforms.uScale.value = gl.getPixelRatio();
    points.visible = true;
  });
  return (
    <points
      ref={ref}
      geometry={data.geometry}
      material={material}
      frustumCulled={false}
      visible={false}
      raycast={() => null}
    />
  );
}

const RING_STARS = 8;
const RING_RADIUS = 2.95;

/** 별 조각을 모두 모으면 행성 둘레에 생겨 계속 도는 별 고리 */
export function StarRing({ shared }: { shared: SceneShared }) {
  const ref = useRef<InstancedMesh>(null);
  const band = useRef<Mesh>(null);
  const geometry = useMemo(buildStar, []);
  const material = useMemo(() => new MeshBasicMaterial({ color: '#FFE27A', toneMapped: false }), []);
  const state = useMemo(() => {
    const normal = new Vector3(0.35, 1, 0.25).normalize();
    const u = new Vector3(1, 0, 0).addScaledVector(normal, -normal.x).normalize();
    const v = new Vector3().crossVectors(normal, u).normalize();
    // 띠는 고리가 놓인 평면에 눕힙니다(토러스의 축은 z 이므로 z 축을 평면의 법선으로 돌립니다).
    const bandGeometry = new TorusGeometry(RING_RADIUS, 0.007, 4, 120);
    bandGeometry.applyMatrix4(new Matrix4().makeBasis(u, v, normal));
    const bandMaterial = new MeshBasicMaterial({
      color: '#FFE9A6',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      toneMapped: false,
    });
    return { grow: 0, u, v, bandGeometry, bandMaterial, matrix: new Matrix4(), at: new Vector3(), size: new Vector3() };
  }, []);
  useFrame(({ clock }, delta) => {
    const mesh = ref.current;
    if (!mesh || !band.current) return;
    const want = shared.complete ? 1 : 0;
    state.grow += (want - state.grow) * (1 - Math.exp(-Math.min(delta, 0.05) * 2.5));
    mesh.visible = state.grow > 0.01;
    band.current.visible = mesh.visible;
    if (!mesh.visible) return;
    band.current.scale.setScalar(state.grow);
    const t = clock.elapsedTime;
    for (let i = 0; i < RING_STARS; i++) {
      const a = t * 0.22 + (i / RING_STARS) * Math.PI * 2;
      state.at
        .copy(state.u)
        .multiplyScalar(Math.cos(a) * RING_RADIUS)
        .addScaledVector(state.v, Math.sin(a) * RING_RADIUS);
      const s = state.grow * (1.5 + Math.sin(t * 2 + i) * 0.14);
      state.matrix
        .makeRotationY(t * 1.4 + i)
        .scale(state.size.set(s, s, s))
        .setPosition(state.at);
      mesh.setMatrixAt(i, state.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <mesh
        ref={band}
        geometry={state.bandGeometry}
        material={state.bandMaterial}
        visible={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={ref}
        args={[geometry, material, RING_STARS]}
        frustumCulled={false}
        visible={false}
        raycast={() => null}
      />
    </>
  );
}
