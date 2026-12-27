'use client';

/**
 * 날씨: 실제 날씨 값(@/lib/weather)을 장면의 흐린 하늘빛, 비, 눈, 안개, 번개, 쌓이는 눈으로 옮깁니다.
 *
 * 날씨 값은 갑자기 바뀌지 않고 몇 초에 걸쳐 따라가므로(WeatherLevels) 날씨를 받아온 순간 화면이 튀지 않습니다.
 * 구름의 수와 속도, 풍차 속도는 PlanetScene 이 같은 값을 읽어 맞춥니다.
 */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Group,
  type InstancedMesh,
  type LineSegments,
  type Material,
  type PerspectiveCamera,
  type Points,
} from 'three';
import type { Weather } from '@/lib/weather';
import type { Daylight } from './daylight';
import { createRandom } from './noise';
import { PLANET_RADIUS, SEA_LEVEL, terrainHeight } from './world';

/** 장면이 지금 그리고 있는 날씨의 세기. 모두 0 이상 1 이하입니다. */
export interface WeatherLevels {
  cloud: number;
  wind: number;
  rain: number;
  snow: number;
  fog: number;
  storm: number;
  /** 하늘과 조명이 흐려진 정도 */
  gloom: number;
  /** 땅과 지붕에 눈이 쌓인 정도 */
  cover: number;
  /** 번개가 번쩍이는 정도 */
  flash: number;
  /** 가장 최근 번개가 친 시각과 다음 번개가 칠 시각(초) */
  strikeAt: number;
  nextStrike: number;
  /** 느린 기기에서 비와 눈의 수를 줄이는 비율 */
  detail: number;
}

export function createWeatherLevels(): WeatherLevels {
  return {
    cloud: 0.2,
    wind: 0.15,
    rain: 0,
    snow: 0,
    fog: 0,
    storm: 0,
    gloom: 0,
    cover: 0,
    flash: 0,
    strikeAt: -10,
    nextStrike: 0,
    detail: 1,
  };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (edge0: number, edge1: number, x: number) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** 번개 한 번은 0.4초 안에 두 번 번쩍입니다. 1초에 세 번 넘게 번쩍이지 않도록 간격을 둡니다. */
function flashAt(age: number): number {
  if (age < 0 || age > 0.45) return 0;
  const first = Math.max(0, 1 - age / 0.13);
  const second = age > 0.2 ? Math.max(0, 1 - (age - 0.2) / 0.22) * 0.65 : 0;
  return Math.max(first, second);
}

/** 받아온 날씨 쪽으로 장면의 날씨 세기를 조금씩 옮깁니다. t 는 장면 시각(초)입니다. */
export function stepWeather(
  levels: WeatherLevels,
  target: Weather,
  dt: number,
  t: number,
  calm: boolean,
): void {
  const wet = target.kind === 'rain' || target.kind === 'storm';
  const rain = wet ? Math.max(0.25, target.intensity) : 0;
  const snow = target.kind === 'snow' ? Math.max(0.25, target.intensity) : 0;
  const storm = target.kind === 'storm' ? 1 : 0;
  const fog = target.kind === 'fog' ? 1 : wet || snow > 0 ? 0.22 : 0;
  const gloom = Math.max(
    smooth(0.3, 0.95, target.cloud) * 0.7,
    rain > 0 ? 0.62 + rain * 0.2 : 0,
    snow > 0 ? 0.5 + snow * 0.1 : 0,
    target.kind === 'fog' ? 0.6 : 0,
    storm,
  );
  const k = 1 - Math.exp(-dt * 1.3);
  levels.cloud += (clamp01(target.cloud) - levels.cloud) * k;
  levels.wind += (clamp01(target.wind / 12) - levels.wind) * k;
  levels.rain += (rain - levels.rain) * k;
  levels.snow += (snow - levels.snow) * k;
  levels.fog += (fog - levels.fog) * k;
  levels.storm += (storm - levels.storm) * k;
  levels.gloom += (gloom - levels.gloom) * k;
  // 눈은 내리는 동안 천천히 쌓이고 그치면 녹습니다.
  const cover = snow > 0 ? 0.6 + snow * 0.4 : 0;
  levels.cover += (cover - levels.cover) * (1 - Math.exp(-dt * (snow > 0 ? 0.6 : 0.9)));

  // 움직임 줄이기를 켠 방문자에게는 번쩍임을 보이지 않습니다.
  if (levels.storm > 0.6 && !calm) {
    if (t >= levels.nextStrike) {
      levels.strikeAt = t;
      levels.nextStrike = t + 4 + Math.random() * 6;
    }
    levels.flash = flashAt(t - levels.strikeAt);
  } else {
    levels.flash = 0;
    levels.nextStrike = t + 1.5;
  }
}

const tint = new Color();
const PALE = new Color().setRGB(0.8, 0.82, 0.86);
const WHITE = new Color().setRGB(1, 1, 1);
const COOL_LIGHT = new Color('#C9D3E6');
const COOL_GROUND = new Color('#9AA3B5');

/**
 * 시간대에 맞춰 뽑은 하늘빛과 조명(day)을 날씨에 맞게 고칩니다. sampleDaylight 바로 뒤에 부릅니다.
 * 흐릴수록 하늘이 그 시간대의 밝기를 가진 잿빛으로 가고, 해가 가려지고, 창에 불이 켜집니다.
 */
export function applyWeather(day: Daylight, levels: WeatherLevels): void {
  const g = levels.gloom;
  for (const c of day.sky) {
    const light = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    tint.setRGB(light * 0.82 + 0.05, light * 0.86 + 0.06, light * 0.95 + 0.09);
    c.lerp(tint, g * 0.8);
    c.lerp(PALE, levels.fog * 0.4);
    c.lerp(WHITE, levels.flash * 0.45);
  }
  // 해는 조금만 흐려도 구름 뒤로 들어갑니다. 줄어든 채 남으면 낮에 뜬 달처럼 보입니다.
  day.orbSize *= 1 - smooth(0.12, 0.5, g);
  day.orbHalo *= 1 - g * 0.85;
  day.sun.lerp(COOL_LIGHT, g * 0.7);
  day.sunPower *= 1 - g * 0.55;
  day.hemiSky.lerp(COOL_LIGHT, g * 0.6);
  day.hemiGround.lerp(COOL_GROUND, g * 0.6);
  day.hemi *= (1 - g * 0.24) * (1 + levels.flash * 1.5);
  day.rimPower *= 1 - g * 0.5;
  day.air.lerp(COOL_LIGHT, g * 0.5);
  day.stars *= 1 - Math.min(1, levels.cloud * 0.9 + levels.fog);
  day.glow = Math.max(day.glow, g * 0.75);
  day.lamp = Math.max(day.lamp, g * 0.22);
}

/* ------------------------------------------------------------------ 쌓이는 눈 */

export interface SnowUniforms {
  uSnow: { value: number };
  /** 행성이 처음 뜰 때 커지는 배율. 높이를 잴 때 나눠 줍니다. */
  uPlanetScale: { value: number };
}

export function createSnowUniforms(): SnowUniforms {
  return { uSnow: { value: 0 }, uPlanetScale: { value: 1 } };
}

const SNOW_LINE = (PLANET_RADIUS + SEA_LEVEL + 0.012).toFixed(3);
const SNOW_FULL = (PLANET_RADIUS + SEA_LEVEL + 0.03).toFixed(3);

/**
 * 재질에 눈 덮개를 더합니다. 행성 바깥쪽(위)을 보는 면이 물 위에 있으면 uSnow 만큼 하얘집니다.
 * 지형, 나무, 건물이 같은 값을 읽어 함께 덮이고 함께 녹습니다.
 */
export function addSnowCover<T extends Material>(material: T, uniforms: SnowUniforms): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = uniforms.uSnow;
    shader.uniforms.uPlanetScale = uniforms.uPlanetScale;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uPlanetScale;\nvarying float vSnowUp;\nvarying float vSnowHeight;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 snowPos = vec4(transformed, 1.0);
          vec3 snowNormal = objectNormal;
          #ifdef USE_INSTANCING
            snowPos = instanceMatrix * snowPos;
            snowNormal = mat3(instanceMatrix) * snowNormal;
          #endif
          snowPos = modelMatrix * snowPos;
          snowNormal = normalize(mat3(modelMatrix) * snowNormal);
          vSnowUp = dot(snowNormal, normalize(snowPos.xyz));
          vSnowHeight = length(snowPos.xyz) / max(uPlanetScale, 0.001);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uSnow;\nvarying float vSnowUp;\nvarying float vSnowHeight;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float snowCap = smoothstep(0.42, 0.8, vSnowUp) * smoothstep(${SNOW_LINE}, ${SNOW_FULL}, vSnowHeight);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), snowCap * uSnow);
        }`,
      );
  };
  return material;
}

/* ------------------------------------------------------------------ 비와 눈 */

const FALL_BASE = PLANET_RADIUS + SEA_LEVEL;
const SIDE = `
  vec3 dir = normalize(position);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), dir) + vec3(0.0, 0.0, 0.0001));`;

/** 행성 둘레에 고르게 흩은 방향들. 비와 눈은 이 방향을 따라 행성 쪽으로 떨어집니다. */
function shellGeometry(count: number, seed: number, ends: number): BufferGeometry {
  const random = createRandom(seed);
  const position = new Float32Array(count * ends * 3);
  const seeds = new Float32Array(count * ends);
  const end = new Float32Array(count * ends);
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const phi = random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    const s = random();
    for (let e = 0; e < ends; e++) {
      const n = i * ends + e;
      position[n * 3] = r * Math.cos(phi);
      position[n * 3 + 1] = y;
      position[n * 3 + 2] = r * Math.sin(phi);
      seeds[n] = s;
      end[n] = e;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('aSeed', new BufferAttribute(seeds, 1));
  g.setAttribute('aEnd', new BufferAttribute(end, 1));
  return g;
}

const RAIN_COUNT = 2200;

/** 비. 행성 둘레에서 땅으로 떨어지는 짧은 선이고, 바람이 셀수록 기울어집니다. */
export function Rain({ weather }: { weather: WeatherLevels }) {
  const geometry = useMemo(() => shellGeometry(RAIN_COUNT, 211, 2), []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uAmount: { value: 0 },
          uSlant: { value: 0 },
          uBase: { value: FALL_BASE },
        },
        vertexShader: `
          attribute float aSeed;
          attribute float aEnd;
          uniform float uTime;
          uniform float uSlant;
          uniform float uBase;
          varying float vFade;
          void main() {
            ${SIDE}
            float fall = fract(aSeed * 13.7 + uTime * (0.8 + aSeed * 0.4));
            float h = (1.0 - fall) * 1.15 + aEnd * 0.09;
            vec3 p = dir * (uBase + h) + side * uSlant * h * 0.32;
            vFade = (1.0 - aEnd) * smoothstep(0.0, 0.1, fall);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `
          uniform float uAmount;
          varying float vFade;
          void main() {
            gl_FragColor = vec4(0.86, 0.93, 1.0, vFade * uAmount);
          }`,
      }),
    [],
  );
  const ref = useRef<LineSegments>(null);
  useFrame((_, delta) => {
    if (ref.current) ref.current.visible = weather.rain > 0.01;
    const u = material.uniforms;
    u.uTime.value += delta;
    u.uAmount.value = Math.min(1, weather.rain * 1.6) * 0.75;
    u.uSlant.value = weather.wind;
    const count = Math.round(RAIN_COUNT * (0.35 + 0.65 * weather.rain) * weather.detail);
    geometry.setDrawRange(0, count * 2);
  });
  return (
    <lineSegments
      ref={ref}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      raycast={() => null}
      visible={false}
    />
  );
}

const SNOW_COUNT = 1700;

/** 눈. 좌우로 흔들리며 천천히 내리는 둥근 점입니다. */
export function Snow({ weather }: { weather: WeatherLevels }) {
  const geometry = useMemo(() => shellGeometry(SNOW_COUNT, 223, 1), []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uAmount: { value: 0 },
          uSlant: { value: 0 },
          uBase: { value: FALL_BASE },
          uScale: { value: 1 },
        },
        vertexShader: `
          attribute float aSeed;
          uniform float uTime;
          uniform float uSlant;
          uniform float uBase;
          uniform float uScale;
          varying float vFade;
          void main() {
            ${SIDE}
            vec3 fwd = cross(dir, side);
            float fall = fract(aSeed * 9.3 + uTime * (0.1 + fract(aSeed * 31.0) * 0.07));
            float h = (1.0 - fall) * 1.1;
            float sway = uTime * 0.8 + aSeed * 60.0;
            vec3 p = dir * (uBase + h)
              + (side * sin(sway) + fwd * cos(sway * 0.83)) * 0.04
              + side * uSlant * h * 0.35;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vFade = smoothstep(0.0, 0.06, fall) * smoothstep(1.0, 0.94, fall);
            gl_PointSize = uScale * (0.009 + fract(aSeed * 17.0) * 0.011) / -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float uAmount;
          varying float vFade;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            gl_FragColor = vec4(1.0, 1.0, 1.0, vFade * uAmount * smoothstep(0.5, 0.22, d));
          }`,
      }),
    [],
  );
  const ref = useRef<Points>(null);
  useFrame(({ camera, gl, size }, delta) => {
    if (ref.current) ref.current.visible = weather.snow > 0.01;
    const u = material.uniforms;
    u.uTime.value += delta;
    u.uAmount.value = Math.min(1, weather.snow * 1.8) * 0.95;
    u.uSlant.value = weather.wind;
    const fov = ((camera as PerspectiveCamera).fov * Math.PI) / 180;
    u.uScale.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan(fov / 2));
    geometry.setDrawRange(0, Math.round(SNOW_COUNT * (0.4 + 0.6 * weather.snow) * weather.detail));
  });
  return (
    <points
      ref={ref}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      raycast={() => null}
      visible={false}
    />
  );
}

/* ------------------------------------------------------------------ 안개 */

/** 안개. 행성을 얇게 감싸는 뿌연 껍질이고, 가장자리로 갈수록 짙습니다. 비와 눈이 올 때도 옅게 낍니다. */
export function Haze({ day, weather }: { day: Daylight; weather: WeatherLevels }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uColor: { value: new Color() }, uFog: { value: 0 } },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vView = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uFog;
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            float facing = max(0.0, dot(normalize(vNormal), normalize(vView)));
            float edge = 1.0 - facing;
            // 껍질의 윤곽선이 원으로 드러나지 않도록 맨 가장자리에서는 다시 옅어집니다.
            float rim = smoothstep(0.0, 0.3, facing);
            gl_FragColor = vec4(uColor, uFog * (0.3 + 0.5 * edge * edge) * rim);
          }`,
      }),
    [],
  );
  const ref = useRef<Group>(null);
  useFrame(() => {
    (material.uniforms.uColor.value as Color).copy(day.sky[3]).lerp(WHITE, 0.45);
    material.uniforms.uFog.value = weather.fog;
    if (ref.current) ref.current.visible = weather.fog > 0.01;
  });
  return (
    <group ref={ref} visible={false}>
      <mesh material={material} scale={PLANET_RADIUS * 1.13} raycast={() => null}>
        <sphereGeometry args={[1, 48, 32]} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ 번개 */

const BOLT_SEGMENTS = 7;
const UP = new Vector3(0, 1, 0);

interface BoltProps {
  weather: WeatherLevels;
  planet: RefObject<Group | null>;
  /** 화면에서 지금 보는 자리의 방향. 번개는 이 둘레에 떨어집니다. */
  anchor: Vector3;
}

/** 번개 줄기. 번개가 칠 때마다 보이는 쪽 하늘에서 땅까지 꺾인 선을 새로 긋습니다. */
export function Lightning({ weather, planet, anchor }: BoltProps) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({ color: '#FFF7D1', transparent: true, depthWrite: false, toneMapped: false }),
    [],
  );
  const memo = useMemo(
    () => ({
      drawn: -10,
      points: Array.from({ length: BOLT_SEGMENTS + 1 }, () => new Vector3()),
      dir: new Vector3(),
      axis: new Vector3(),
      side: new Vector3(),
      fwd: new Vector3(),
      mid: new Vector3(),
      along: new Vector3(),
      scale: new Vector3(),
      q: new Quaternion(),
      matrix: new Matrix4(),
    }),
    [],
  );
  useFrame(() => {
    const mesh = ref.current;
    const p = planet.current;
    if (!mesh || !p) return;
    mesh.visible = weather.flash > 0.02;
    material.opacity = Math.min(1, weather.flash * 1.5);
    if (weather.strikeAt === memo.drawn) return;
    memo.drawn = weather.strikeAt;

    // 보는 자리에서 조금 비낀 곳을 고르고 행성 기준 방향으로 바꿉니다.
    memo.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
    memo.axis.addScaledVector(anchor, -memo.axis.dot(anchor)).normalize();
    memo.dir.copy(anchor).applyAxisAngle(memo.axis, 0.2 + Math.random() * 0.35);
    memo.dir.applyQuaternion(memo.q.copy(p.quaternion).invert()).normalize();
    memo.side.crossVectors(memo.dir, UP).normalize();
    memo.fwd.crossVectors(memo.dir, memo.side);
    const ground = Math.max(terrainHeight(memo.dir), SEA_LEVEL);
    for (let i = 0; i <= BOLT_SEGMENTS; i++) {
      const f = i / BOLT_SEGMENTS;
      const jitter = i === BOLT_SEGMENTS ? 0 : 0.06 * (0.4 + f);
      memo.points[i]
        .copy(memo.dir)
        .addScaledVector(memo.side, (Math.random() - 0.5) * jitter)
        .addScaledVector(memo.fwd, (Math.random() - 0.5) * jitter)
        .normalize()
        .multiplyScalar(PLANET_RADIUS + ground + (1 - f) * 1.05);
    }
    for (let i = 0; i < BOLT_SEGMENTS; i++) {
      const a = memo.points[i];
      const b = memo.points[i + 1];
      memo.along.copy(b).sub(a);
      const length = memo.along.length();
      memo.q.setFromUnitVectors(UP, memo.along.normalize());
      const width = 0.011 + 0.008 * (1 - i / BOLT_SEGMENTS);
      memo.matrix.compose(
        memo.mid.copy(a).add(b).multiplyScalar(0.5),
        memo.q,
        memo.scale.set(width, length * 1.04, width),
      );
      mesh.setMatrixAt(i, memo.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, BOLT_SEGMENTS]}
      frustumCulled={false}
      raycast={() => null}
      visible={false}
    />
  );
}
