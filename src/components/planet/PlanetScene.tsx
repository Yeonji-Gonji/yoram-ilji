'use client';

/**
 * 작은 행성 장면. 지형, 바다, 건물, 소품, 캐릭터를 모두 코드로 만들어 그립니다.
 *
 * 둘러보기(tour)에서는 스크롤 위치에 맞춰 행성이 돌아 구역이 차례로 앞에 오고,
 * 걷기(play)에서는 캐릭터가 입력대로 걷고 행성이 캐릭터를 따라 돕니다.
 * 화면 쪽(PlanetExperience)과는 control 객체 하나로만 값을 주고받습니다.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  IcosahedronGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type DirectionalLight,
  type Group,
  type HemisphereLight,
  type InstancedMesh,
  type Mesh,
  type PerspectiveCamera,
  type PointLight,
} from 'three';
import type { Weather } from '@/lib/weather';
import { createDaylight, DAY_LENGTH, sampleDaylight, type Daylight } from './daylight';
import { createFbm, createRandom } from './noise';
import {
  buildBlocks,
  buildBush,
  buildCloud,
  buildDome,
  buildFlower,
  buildLaunchPad,
  buildLibrary,
  buildLighthouse,
  buildPalm,
  buildPine,
  buildPool,
  buildPost,
  buildPuff,
  buildRock,
  buildRocketShip,
  buildRoundTree,
  buildSailboat,
  buildShop,
  buildStar,
  buildWindmillBlades,
  buildWindmillTower,
  type Built,
} from './kit';
import { Fireworks, StarRing } from './Celebration';
import type { Species } from './plush/species';
import Resident, { type ResidentMotion } from './Resident';
import { createShared, type SceneShared } from './shared';
import SiteExtras from './SiteExtras';
import { Moon, ShootingStar, SkyBackdrop, SkyStars } from './Sky';
import {
  addSnowCover,
  applyWeather,
  createSnowUniforms,
  createWeatherLevels,
  Haze,
  Lightning,
  Rain,
  Snow,
  stepWeather,
  type SnowUniforms,
  type WeatherLevels,
} from './Weather';
import {
  angleBetween,
  frameAt,
  frameQuaternion,
  nearestSiteAngle,
  PLANET_RADIUS,
  scatter,
  SEA_LEVEL,
  SITE_HEIGHT,
  SITES,
  spotDir,
  STAR_SPOTS,
  surfaceRadius,
  terrainHeight,
  type Scatter,
  type Site,
  type SiteKind,
} from './world';

export interface PlanetControl {
  /** 둘러보기 위치. 정수 n 이면 n 번째 구역 앞입니다. */
  progress: number;
  mode: 'tour' | 'play';
  /** 걷기 입력. 오른쪽과 위쪽이 양수이고 크기는 1 이하입니다. */
  moveX: number;
  moveY: number;
  hop: boolean;
  /** 화면이 가로로 넓으면 참. 행성을 오른쪽으로 밀어 글 자리를 냅니다. */
  wide: boolean;
  /** 움직임 줄이기 설정이 켜져 있으면 참. 큰 움직임을 빼고 바로 옮깁니다. */
  calm: boolean;
  /** 장면이 스스로 고른 품질 단계. 0 이 가장 높고, 느린 기기에서는 숫자가 커집니다. */
  quality: number;
  collected: boolean[];
  onCollect: (index: number) => void;
  /** 걷기에서 캐릭터가 구역 건물 가까이 오거나 멀어지면 부릅니다. 가까운 곳이 없으면 -1 */
  onNear: (index: number) => void;
  /** 캐릭터를 이 방향으로 바로 옮깁니다. 동작 확인용이고 한 번 쓰면 비워집니다. */
  warp: Vector3 | null;
  /** 장면에 반영할 날씨. 화면 쪽이 받아온 값을 넣습니다. */
  weather: Weather;
  /** 걷기에서 캐릭터와 가장 가까운 구역. 둘러보기로 돌아올 때 이 구역부터 보여 줍니다. */
  nearest: number;
  /** 참이면 캐릭터가 한 번 뛰고 손을 흔듭니다. 캐릭터를 고른 직후에 쓰고, 한 번 쓰면 꺼집니다. */
  greet: boolean;
}

interface PlanetSceneProps {
  control: RefObject<PlanetControl>;
  activeStop: number;
  calm: boolean;
  /** 방문자가 고른 캐릭터 */
  species: Species;
  onSelectStop: (index: number) => void;
}

/** 지금 보는 구역이 놓이는 화면상의 자리(행성 위쪽, 카메라를 향해 기운 방향) */
const ANCHOR = new Vector3(0, Math.sin(1.12), Math.cos(1.12));
const CAMERA_AXIS = new Vector3(0, 0, 1);

function stopQuaternion(s: Site): Quaternion {
  const local = frameQuaternion(frameAt(s.dir, s.yaw));
  const front = CAMERA_AXIS.clone()
    .addScaledVector(ANCHOR, -CAMERA_AXIS.dot(ANCHOR))
    .normalize()
    .applyAxisAngle(ANCHOR, s.viewYaw);
  const right = new Vector3().crossVectors(ANCHOR, front).normalize();
  const world = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right, ANCHOR, front),
  );
  return world.multiply(local.invert());
}

const STOP_QUATS = SITES.map(stopQuaternion);
const STOP_SPOTS = SITES.map(spotDir);
/** 첫 구역은 행성 전체를 멀리서 보고, 나머지는 가까이에서 봅니다. */
const STOP_ZOOM = SITES.map((_, i) => (i === 0 ? 0 : 1));
/** 밤에 건물 앞을 비추는 등불의 자리. 가까운 나무만 하얗게 뜨지 않도록 높이 둡니다. */
const LAMP_SPOTS = SITES.map((s) =>
  s.dir
    .clone()
    .multiplyScalar(PLANET_RADIUS + SITE_HEIGHT + 0.6)
    .addScaledVector(frameAt(s.dir, s.yaw).front, 0.3),
);
/** 낮에 불 꺼진 창이 띠는 빛깔. 창의 꼭짓점 색에 곱해집니다. */
const WINDOW_DAY = new Color().setRGB(0.42, 0.66, 1.5);
const WINDOW_LIT = new Color().setRGB(1, 1, 1);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------------ 지형 */

const tintFbm = createFbm(41, 2);

function buildTerrain(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 30);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const pos = g.getAttribute('position');
  const heights = new Float32Array(pos.count);
  const dirs: Vector3[] = [];
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    dirs.push(v.clone());
    const h = terrainHeight(v);
    heights[i] = h;
    v.multiplyScalar(PLANET_RADIUS + h);
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  const sand = new Color('#F6E2B3');
  const sandDark = new Color('#EBCB93');
  const grassA = new Color('#63BA58');
  const grassB = new Color('#8AD36A');
  const grassHigh = new Color('#4CA356');
  const rock = new Color('#958EB4');
  const rockDark = new Color('#7F78A3');
  const snow = new Color('#FBF8FF');
  const seabed = new Color('#2C6FA8');
  const shallow = new Color('#8FDCDA');
  const yard = new Color('#EAD9B2');

  const random = createRandom(97);
  const colors = new Float32Array(pos.count * 3);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const centre = new Vector3();
  const normal = new Vector3();
  const out = new Color();

  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const h = (heights[i] + heights[i + 1] + heights[i + 2]) / 3;
    centre.copy(a).add(b).add(c).normalize();
    normal.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    const steep = 1 - Math.abs(normal.dot(centre));
    const tint = tintFbm(centre.x * 3.2, centre.y * 3.2, centre.z * 3.2) * 0.5 + 0.5;
    const siteAngle = nearestSiteAngle(centre);

    if (h < -0.012) out.copy(seabed).lerp(shallow, smoothstep(-0.15, -0.012, h));
    else if (h < 0.026) out.copy(sand).lerp(sandDark, tint);
    else if (siteAngle < 0.82) out.copy(yard);
    else if (h > 0.3) out.copy(snow);
    else if (h > 0.21 || (steep > 0.2 && h > 0.08)) out.copy(rock).lerp(rockDark, tint);
    else {
      out.copy(grassA).lerp(grassB, tint);
      out.lerp(grassHigh, smoothstep(0.1, 0.2, h) * 0.8);
    }
    const shade = 0.955 + random() * 0.09;
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = out.r * shade;
      colors[(i + k) * 3 + 1] = out.g * shade;
      colors[(i + k) * 3 + 2] = out.b * shade;
    }
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function Terrain({ snow }: { snow: SnowUniforms }) {
  const geometry = useMemo(buildTerrain, []);
  const material = useMemo(
    () => addSnowCover(new MeshLambertMaterial({ vertexColors: true }), snow),
    [snow],
  );
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

function Ocean() {
  const time = useMemo(() => ({ value: 0 }), []);
  const geometry = useMemo(() => new IcosahedronGeometry(PLANET_RADIUS + SEA_LEVEL, 22), []);
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({
      color: '#3FA9DD',
      roughness: 0.32,
      metalness: 0.05,
      flatShading: true,
      transparent: true,
      opacity: 0.86,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wave = sin(position.x * 7.0 + uTime * 1.3) + sin(position.y * 8.0 + uTime * 1.1)
            + cos(position.z * 6.0 + uTime * 0.9);
          transformed += normalize(position) * wave * 0.0065;`,
        );
    };
    return m;
  }, [time]);
  useFrame((_, delta) => {
    time.value += delta;
  });
  return <mesh geometry={geometry} material={material} receiveShadow />;
}

function Atmosphere({ day }: { day: Daylight }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        transparent: true,
        depthWrite: false,
        uniforms: { uColor: { value: day.air } },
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
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            float d = -dot(normalize(vNormal), normalize(vView));
            float glow = smoothstep(0.0, 0.52, d);
            gl_FragColor = vec4(uColor, glow * glow * 0.55);
          }`,
      }),
    [day],
  );
  return (
    <mesh material={material} scale={PLANET_RADIUS * 1.2}>
      <sphereGeometry args={[1, 48, 32]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ 소품 */

function placeMatrix(dir: Vector3, radius: number, yaw: number, scale: number): Matrix4 {
  const f = frameAt(dir, yaw);
  return new Matrix4()
    .makeBasis(f.right, f.up, f.front)
    .scale(new Vector3(scale, scale, scale))
    .setPosition(dir.clone().multiplyScalar(radius));
}

interface InstancesProps {
  geometry: BufferGeometry;
  items: Scatter[];
  minScale: number;
  maxScale: number;
  tints?: string[];
  sink?: number;
  snow: SnowUniforms;
}

function Instances({ geometry, items, minScale, maxScale, tints, sink = 0.006, snow }: InstancesProps) {
  const ref = useRef<InstancedMesh>(null);
  const material = useMemo(
    () => addSnowCover(new MeshLambertMaterial({ vertexColors: true }), snow),
    [snow],
  );
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const tintColors = tints?.map((t) => new Color(t));
    items.forEach((item, i) => {
      const scale = minScale + (maxScale - minScale) * item.a;
      mesh.setMatrixAt(
        i,
        placeMatrix(
          item.dir,
          PLANET_RADIUS + item.height - sink,
          item.b * Math.PI * 2,
          scale,
        ),
      );
      if (tintColors) mesh.setColorAt(i, tintColors[Math.floor(item.b * 997) % tintColors.length]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, minScale, maxScale, tints]);
  return (
    <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow receiveShadow />
  );
}

const forestFbm = createFbm(53, 2);
const forest = (d: Vector3) => forestFbm(d.x * 2.4, d.y * 2.4, d.z * 2.4);

function Decor({ snow }: { snow: SnowUniforms }) {
  const data = useMemo(() => {
    return {
      trees: scatter(3, 170, (d, h, s) => h > 0.04 && h < 0.16 && s > 1.2 && forest(d) > -0.12),
      pines: scatter(5, 90, (d, h, s) => h > 0.1 && h < 0.24 && s > 1.3),
      palms: scatter(7, 46, (d, h, s) => h > 0.008 && h < 0.04 && s > 1.05),
      rocks: scatter(9, 70, (d, h, s) => (h > 0.18 || (h > -0.01 && h < 0.02)) && s > 1.1),
      bushes: scatter(13, 110, (d, h, s) => h > 0.035 && h < 0.22 && s > 0.95),
      flowers: scatter(17, 260, (d, h, s) => h > 0.035 && h < 0.17 && s > 0.9 && forest(d) < 0.1),
    };
  }, []);
  const geo = useMemo(
    () => ({
      tree: buildRoundTree(),
      pine: buildPine(),
      palm: buildPalm(),
      rock: buildRock(),
      bush: buildBush(),
      flower: buildFlower(),
    }),
    [],
  );
  const flowerTints = useMemo(() => ['#FFFFFF', '#FFD166', '#F7A8C0', '#FF8FA3', '#FFF3B0'], []);
  const leafTints = useMemo(() => ['#FFFFFF', '#F1FFE4', '#E2F7D5', '#FFF6D8'], []);
  return (
    <>
      <Instances
        geometry={geo.tree}
        items={data.trees}
        minScale={0.85}
        maxScale={1.55}
        tints={leafTints}
        snow={snow}
      />
      <Instances geometry={geo.pine} items={data.pines} minScale={0.8} maxScale={1.5} snow={snow} />
      <Instances geometry={geo.palm} items={data.palms} minScale={0.9} maxScale={1.4} snow={snow} />
      <Instances geometry={geo.rock} items={data.rocks} minScale={0.6} maxScale={1.7} snow={snow} />
      <Instances
        geometry={geo.bush}
        items={data.bushes}
        minScale={0.7}
        maxScale={1.3}
        tints={leafTints}
        snow={snow}
      />
      <Instances
        geometry={geo.flower}
        items={data.flowers}
        minScale={0.8}
        maxScale={1.4}
        tints={flowerTints}
        sink={0}
        snow={snow}
      />
    </>
  );
}

/* ------------------------------------------------------------------ 건물 */

const BUILDERS: Record<SiteKind, () => Built> = {
  rocket: buildLaunchPad,
  lighthouse: buildLighthouse,
  shop: buildShop,
  blocks: buildBlocks,
  dome: buildDome,
  pool: buildPool,
  library: buildLibrary,
  post: buildPost,
};

function useShared(snow: SnowUniforms) {
  return useMemo(
    () => ({
      solid: addSnowCover(new MeshLambertMaterial({ vertexColors: true }), snow),
      glow: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    }),
    [snow],
  );
}

function LighthouseBeam({ day }: { day: Daylight }) {
  const ref = useRef<Group>(null);
  const geometry = useMemo(() => {
    const g = new ConeGeometry(0.11, 1.15, 16, 1, true);
    g.translate(0, -0.575, 0);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: { uColor: { value: new Color('#FFF1B8') }, uPower: { value: 0.2 } },
        vertexShader: `
          varying float vAlong;
          void main() {
            vAlong = position.z / 1.15;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uPower;
          varying float vAlong;
          void main() {
            float fade = pow(1.0 - clamp(vAlong, 0.0, 1.0), 1.6);
            gl_FragColor = vec4(uColor, fade * uPower);
          }`,
      }),
    [],
  );
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.9;
    // 어두울수록 불빛이 또렷합니다.
    material.uniforms.uPower.value = 0.03 + day.stars * 0.24;
  });
  return (
    <group ref={ref} position={[0, 0.478, 0]}>
      <mesh geometry={geometry} material={material} rotation={[-0.05, 0, 0]} />
      <mesh geometry={geometry} material={material} rotation={[-0.05, Math.PI, 0]} />
    </group>
  );
}

const PUFFS = Array.from({ length: 10 }, (_, i) => ({
  angle: (i / 10) * Math.PI * 2 + (i % 2) * 0.35,
  delay: i * 0.04,
  size: 0.75 + (i % 3) * 0.3,
}));
/** 발사한 뒤 착지 먼지가 일기 시작하는 시각(초) */
const LANDING_AT = 4.3;

/** 누르면 날아올랐다 돌아오는 로켓 */
function RocketShip({ materials }: { materials: ReturnType<typeof useShared> }) {
  const built = useMemo(buildRocketShip, []);
  const puff = useMemo(buildPuff, []);
  const ship = useRef<Group>(null);
  const flame = useRef<Mesh>(null);
  const puffs = useRef<Array<Mesh | null>>([]);
  const launchedAt = useRef(-1);
  const smokeFrom = useRef(-100);
  const flameGeo = useMemo(() => {
    const g = new ConeGeometry(0.05, 0.22, 8);
    g.rotateX(Math.PI);
    g.translate(0, -0.11, 0);
    return g;
  }, []);
  const flameMat = useMemo(
    () => new MeshBasicMaterial({ color: '#FFB347', transparent: true, opacity: 0.95, toneMapped: false }),
    [],
  );
  useFrame(({ clock }) => {
    if (!ship.current || !flame.current) return;
    const t = clock.elapsedTime;
    let lift = 0;
    let burn = 0;
    if (launchedAt.current === -2) {
      launchedAt.current = t;
      smokeFrom.current = t;
    }
    if (launchedAt.current >= 0) {
      const p = (t - launchedAt.current) / 5.2;
      if (p >= 1) launchedAt.current = -1;
      else if (p < 0.5) {
        const u = p / 0.5;
        lift = u * u * 2.6;
        burn = 1;
      } else {
        const u = (p - 0.5) / 0.5;
        lift = (1 - u) * (1 - u) * 2.6;
        burn = u > 0.6 ? 1 : 0.25;
      }
    }
    ship.current.position.y = 0.05 + lift;
    ship.current.rotation.y = lift * 1.4;
    ship.current.position.x = Math.sin(t * 40) * 0.0025 * burn;
    flame.current.visible = burn > 0;
    flame.current.scale.set(1, burn * (0.8 + Math.sin(t * 50) * 0.2), 1);

    // 연기: 뜰 때 한 번, 내려앉을 때 한 번 발사대 둘레로 퍼졌다 사라집니다.
    const since = t - smokeFrom.current;
    puffs.current.forEach((mesh, i) => {
      if (!mesh) return;
      let u = (since - PUFFS[i].delay) / 1.5;
      if (u <= 0 || u >= 1) u = (since - LANDING_AT - PUFFS[i].delay) / 1.2;
      if (u <= 0 || u >= 1) {
        mesh.visible = false;
        return;
      }
      const out = 1 - (1 - u) * (1 - u);
      const reach = 0.05 + out * 0.21;
      mesh.visible = true;
      mesh.position.set(Math.cos(PUFFS[i].angle) * reach, 0.07 + out * 0.07, Math.sin(PUFFS[i].angle) * reach);
      mesh.scale.setScalar(Math.max(0.001, Math.pow(Math.sin(Math.PI * u), 0.7) * PUFFS[i].size));
    });
  });
  return (
    <>
      <group
        ref={ship}
        position={[0, 0.05, 0]}
        onClick={(e) => {
          e.stopPropagation();
          if (launchedAt.current === -1) launchedAt.current = -2;
        }}
      >
        <mesh geometry={built.solid} material={materials.solid} castShadow receiveShadow />
        {built.glow && <mesh geometry={built.glow} material={materials.glow} />}
        <mesh ref={flame} geometry={flameGeo} material={flameMat} position={[0, 0.09, 0]} visible={false} />
      </group>
      {PUFFS.map((_, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            puffs.current[i] = mesh;
          }}
          geometry={puff}
          material={materials.solid}
          visible={false}
        />
      ))}
    </>
  );
}

interface SiteBuildingProps {
  site: Site;
  index: number;
  active: boolean;
  calm: boolean;
  day: Daylight;
  materials: ReturnType<typeof useShared>;
  onSelect: (index: number) => void;
}

function SiteBuilding({ site, index, active, calm, day, materials, onSelect }: SiteBuildingProps) {
  const built = useMemo(() => BUILDERS[site.kind](), [site.kind]);
  const matrix = useMemo(
    () => placeMatrix(site.dir, PLANET_RADIUS + SITE_HEIGHT, site.yaw, 1),
    [site],
  );
  const inner = useRef<Group>(null);
  const marker = useRef<Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const pop = useRef(1);
  const bounce = useRef({ start: -1, wasActive: false });
  useFrame(({ clock }, delta) => {
    if (!inner.current) return;
    const target = hovered ? 1.06 : 1;
    pop.current += (target - pop.current) * (1 - Math.exp(-delta * 12));
    // 이 구역이 앞에 오면 건물이 한 번 통 하고 튑니다.
    if (active && !bounce.current.wasActive && !calm) bounce.current.start = clock.elapsedTime;
    bounce.current.wasActive = active;
    let squash = 0;
    if (bounce.current.start >= 0) {
      const u = (clock.elapsedTime - bounce.current.start) / 0.75;
      if (u >= 1) bounce.current.start = -1;
      else squash = Math.sin(u * Math.PI * 3) * (1 - u) * (1 - u) * 0.085;
    }
    const wide = pop.current * (1 - squash * 0.5);
    inner.current.scale.set(wide, pop.current * (1 + squash), wide);
    if (marker.current) {
      marker.current.visible = active;
      marker.current.position.y = MARKER_HEIGHT[site.kind] + Math.sin(clock.elapsedTime * 2.4) * 0.025;
      marker.current.rotation.y = clock.elapsedTime * 1.6;
    }
  });
  return (
    <group matrix={matrix} matrixAutoUpdate={false}>
      <group
        ref={inner}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(index);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = '';
        }}
      >
        <mesh geometry={built.solid} material={materials.solid} castShadow receiveShadow />
        {built.glow && <mesh geometry={built.glow} material={materials.glow} />}
        {site.kind === 'rocket' && <RocketShip materials={materials} />}
        <SiteExtras kind={site.kind} active={active} calm={calm} materials={materials} />
      </group>
      {site.kind === 'lighthouse' && <LighthouseBeam day={day} />}
      <mesh ref={marker} visible={false} material={MARKER_MATERIAL}>
        <octahedronGeometry args={[0.035, 0]} />
      </mesh>
    </group>
  );
}

const MARKER_MATERIAL = new MeshBasicMaterial({ color: '#FFE27A', toneMapped: false });
const MARKER_HEIGHT: Record<SiteKind, number> = {
  rocket: 0.72,
  lighthouse: 0.72,
  shop: 0.54,
  blocks: 0.72,
  dome: 0.48,
  pool: 0.3,
  library: 0.5,
  post: 0.5,
};

/* ------------------------------------------------------------------ 하늘과 움직이는 것 */

const CLOUD_COUNT = 24;
const CLOUD_FAIR = new Color().setRGB(1, 1, 1);
const CLOUD_HEAVY = new Color().setRGB(0.46, 0.5, 0.6);

interface CloudsProps {
  planet: RefObject<Group | null>;
  focus: SceneShared;
  weather: WeatherLevels;
}

/** 구름. 실제 구름 양만큼 떠 있고, 흐릴수록 크고 어두워지며, 바람이 셀수록 빨리 흐릅니다. */
function Clouds({ planet, focus, weather }: CloudsProps) {
  const shapes = useMemo(() => [0, 1, 2].map(buildCloud), []);
  const clouds = useMemo(() => {
    const random = createRandom(71);
    return Array.from({ length: CLOUD_COUNT }, (_, i) => {
      const axis = new Vector3(random() - 0.5, random() * 1.6 + 0.4, random() - 0.5).normalize();
      const start = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5);
      start.addScaledVector(axis, -start.dot(axis)).normalize();
      const phase = random() * Math.PI * 2;
      return {
        axis,
        start,
        speed: 0.02 + random() * 0.035,
        altitude: 0.9 + random() * 0.35,
        scale: 0.6 + random() * 0.55,
        phase,
        angle: phase,
        show: i < 6 ? 1 : 0,
        geometry: shapes[i % shapes.length],
      };
    });
  }, [shapes]);
  const material = useMemo(
    () => new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.96 }),
    [],
  );
  const refs = useRef<Array<Group | null>>([]);
  const dir = useMemo(() => new Vector3(), []);
  const seen = useMemo(() => new Vector3(), []);
  const size = useMemo(() => new Vector3(), []);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const wanted = Math.round(3 + weather.cloud * (CLOUD_COUNT - 3));
    const drift = 0.6 + weather.wind * 6;
    const swell = 1 + weather.cloud * 0.4;
    material.color.copy(CLOUD_FAIR).lerp(CLOUD_HEAVY, weather.gloom * 0.85);
    if (weather.flash > 0) material.color.lerp(CLOUD_FAIR, weather.flash * 0.7);
    clouds.forEach((cloud, i) => {
      const g = refs.current[i];
      if (!g) return;
      cloud.angle += dt * cloud.speed * drift;
      cloud.show += ((i < wanted ? 1 : 0) - cloud.show) * (1 - Math.exp(-dt * 1.6));
      dir.copy(cloud.start).applyAxisAngle(cloud.axis, cloud.angle);
      // 가까이 보는 건물 앞을 지나는 구름은 작아지며 비켜서 건물을 가리지 않습니다.
      let clear = 1;
      if (planet.current && focus.zoom > 0.01) {
        seen.copy(dir).applyQuaternion(planet.current.quaternion);
        clear = 1 - focus.zoom * (1 - smoothstep(0.34, 0.7, angleBetween(seen, ANCHOR)));
      }
      const visible = cloud.show * clear;
      const scale = Math.max(0.0001, cloud.scale * swell * visible);
      const f = frameAt(dir, cloud.phase);
      g.visible = visible > 0.02;
      g.matrix
        .makeBasis(f.right, f.up, f.front)
        .scale(size.set(scale, scale, scale))
        .setPosition(dir.multiplyScalar(PLANET_RADIUS + cloud.altitude));
      g.matrixWorldNeedsUpdate = true;
    });
  });
  return (
    <>
      {clouds.map((cloud, i) => (
        <group
          key={i}
          ref={(g) => {
            refs.current[i] = g;
          }}
          matrixAutoUpdate={false}
        >
          <mesh geometry={cloud.geometry} material={material} castShadow />
        </group>
      ))}
    </>
  );
}

function Windmill({ materials, weather }: { materials: ReturnType<typeof useShared>; weather: WeatherLevels }) {
  const spot = useMemo(
    () => scatter(23, 1, (d, h, s) => h > 0.09 && h < 0.17 && s > 2.2)[0],
    [],
  );
  const tower = useMemo(buildWindmillTower, []);
  const blades = useMemo(buildWindmillBlades, []);
  const spin = useRef<Mesh>(null);
  useFrame((_, delta) => {
    // 날개는 실제 바람 세기만큼 빨리 돕니다.
    if (spin.current) spin.current.rotation.z -= delta * (0.35 + weather.wind * 5);
  });
  if (!spot) return null;
  return (
    <group
      matrix={placeMatrix(spot.dir, PLANET_RADIUS + spot.height - 0.01, 0.6, 1.25)}
      matrixAutoUpdate={false}
    >
      <mesh geometry={tower} material={materials.solid} castShadow receiveShadow />
      <mesh ref={spin} geometry={blades} material={materials.solid} position={[0, 0.22, 0.085]} castShadow />
    </group>
  );
}

function Sailboat({ materials }: { materials: ReturnType<typeof useShared> }) {
  const spot = useMemo(() => scatter(31, 1, (d, h, s) => h < -0.13 && s > 2.6)[0], []);
  const geometry = useMemo(buildSailboat, []);
  const ref = useRef<Group>(null);
  const dir = useMemo(() => new Vector3(), []);
  const side = useMemo(() => (spot ? frameAt(spot.dir).right.clone() : new Vector3(1, 0, 0)), [spot]);
  useFrame(({ clock }) => {
    if (!ref.current || !spot) return;
    const a = clock.elapsedTime * 0.12;
    dir.copy(spot.dir).applyAxisAngle(side, 0.09).applyAxisAngle(spot.dir, a);
    const f = frameAt(dir, 0);
    const front = new Vector3().crossVectors(spot.dir, dir).normalize();
    const right = new Vector3().crossVectors(f.up, front).normalize();
    const bob = Math.sin(clock.elapsedTime * 1.8) * 0.006;
    ref.current.matrix
      .makeBasis(right, f.up, front)
      .scale(new Vector3(1.5, 1.5, 1.5))
      .setPosition(dir.multiplyScalar(PLANET_RADIUS + SEA_LEVEL + bob));
    ref.current.matrixWorldNeedsUpdate = true;
  });
  if (!spot) return null;
  return (
    <group ref={ref} matrixAutoUpdate={false}>
      <mesh geometry={geometry} material={materials.solid} castShadow />
    </group>
  );
}

const SPARKS = 10;

function StarPickups({ control }: { control: RefObject<PlanetControl> }) {
  const geometry = useMemo(buildStar, []);
  const sparkGeometry = useMemo(() => new OctahedronGeometry(0.016, 0), []);
  const material = useMemo(() => new MeshBasicMaterial({ color: '#FFE27A', toneMapped: false }), []);
  const refs = useRef<Array<Object3D | null>>([]);
  const sparks = useRef<Array<Mesh | null>>([]);
  const bases = useMemo(
    () => STAR_SPOTS.map((d) => ({ dir: d, frame: frameAt(d), radius: surfaceRadius(d) + 0.17 })),
    [],
  );
  const burst = useMemo(() => ({ index: -1, start: 0, seen: null as boolean[] | null }), []);
  const scale = useMemo(() => new Vector3(), []);
  useFrame(({ clock }) => {
    const collected = control.current?.collected ?? [];
    const now = clock.elapsedTime;
    // 방금 모은 별 조각을 찾습니다. 저장된 기록을 불러온 것은 반짝이지 않습니다.
    if (!burst.seen) burst.seen = bases.map((_, i) => Boolean(collected[i]));
    for (let i = 0; i < bases.length; i++) {
      const has = Boolean(collected[i]);
      if (has && !burst.seen[i]) {
        burst.index = i;
        burst.start = now;
      }
      burst.seen[i] = has;
    }
    const u = burst.index >= 0 ? (now - burst.start) / 0.7 : 1;
    if (u >= 1) burst.index = -1;

    bases.forEach((base, i) => {
      const o = refs.current[i];
      if (!o) return;
      const popping = i === burst.index;
      o.visible = !collected[i] || popping;
      if (!o.visible) return;
      const t = now * 1.6 + i + (popping ? u * 12 : 0);
      const front = base.frame.front.clone().applyAxisAngle(base.frame.up, t);
      const right = new Vector3().crossVectors(base.frame.up, front);
      // 모으는 순간에는 커지며 솟았다가 사라집니다.
      const s = popping ? Math.max(0.001, (1 + u * 1.5) * (1 - u * u)) : 1 + Math.sin(t * 1.7) * 0.08;
      const lift = popping ? u * 0.16 : Math.sin(t) * 0.02;
      o.matrix
        .makeBasis(right, base.frame.up, front)
        .scale(scale.set(s, s, s))
        .setPosition(base.dir.clone().multiplyScalar(base.radius + lift));
      o.matrixWorldNeedsUpdate = true;
    });

    sparks.current.forEach((mesh, j) => {
      if (!mesh) return;
      if (burst.index < 0) {
        mesh.visible = false;
        return;
      }
      const base = bases[burst.index];
      const a = (j / SPARKS) * Math.PI * 2;
      const out = 1 - (1 - u) * (1 - u);
      mesh.visible = true;
      mesh.position
        .copy(base.dir)
        .multiplyScalar(base.radius + 0.03 + out * (j % 2 ? 0.2 : 0.1))
        .addScaledVector(base.frame.right, Math.cos(a) * out * 0.24)
        .addScaledVector(base.frame.front, Math.sin(a) * out * 0.24);
      mesh.scale.setScalar(Math.max(0.001, (1 - u) * (j % 2 ? 1 : 1.6)));
      mesh.rotation.set(now * 5, now * 3 + j, 0);
    });
  });
  return (
    <>
      {bases.map((_, i) => (
        <mesh
          key={i}
          ref={(o) => {
            refs.current[i] = o;
          }}
          geometry={geometry}
          material={material}
          matrixAutoUpdate={false}
        />
      ))}
      {Array.from({ length: SPARKS }, (_, j) => (
        <mesh
          key={`spark-${j}`}
          ref={(mesh) => {
            sparks.current[j] = mesh;
          }}
          geometry={sparkGeometry}
          material={material}
          visible={false}
        />
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ 품질 자동 조절 */

/** 품질 단계마다의 해상도 배율 상한. 터치 기기는 화면 밀도가 높아 처음부터 조금 낮게 잡습니다. */
const DPR_CAPS = { fine: [1.75, 1.25, 1, 0.8], coarse: [1.5, 1.15, 1, 0.8] };
/** 이 단계부터 그림자를 끕니다. */
const SHADOW_OFF_LEVEL = 2;
const SLOW_FPS = 42;
/** 품질 단계마다 캐릭터의 털을 그리는 겹 수. 행성 위의 캐릭터는 작게 보여 가까이 볼 때보다 적게 씁니다. */
const FUR_SHELLS = { fine: [14, 12, 10, 8], coarse: [12, 10, 8, 6] };

/**
 * 프레임이 느리면 해상도와 그림자를 한 단계씩 낮춥니다. 한번 낮춘 품질은 다시 올리지 않아 화면이 오락가락하지 않습니다.
 */
function useAdaptiveQuality(
  control: RefObject<PlanetControl>,
  sunLight: RefObject<DirectionalLight | null>,
) {
  const setDpr = useThree((three) => three.setDpr);
  const meter = useMemo(() => ({ level: -1, frames: 0, time: 0, settle: 2.5 }), []);
  useFrame((_, delta) => {
    const caps = window.matchMedia('(pointer: coarse)').matches ? DPR_CAPS.coarse : DPR_CAPS.fine;
    const apply = (level: number) => {
      meter.level = level;
      setDpr(Math.min(window.devicePixelRatio || 1, caps[level]));
      if (sunLight.current) sunLight.current.castShadow = level < SHADOW_OFF_LEVEL;
      if (control.current) control.current.quality = level;
    };
    if (meter.level < 0) apply(0);
    // 처음 뜰 때와 단계를 바꾼 직후, 그리고 탭이 가려져 한참 멈췄던 프레임은 재지 않습니다.
    if (delta > 0.25) {
      meter.frames = 0;
      meter.time = 0;
      return;
    }
    meter.settle -= delta;
    if (meter.settle > 0) return;
    meter.frames += 1;
    meter.time += delta;
    if (meter.time < 1.5) return;
    const fps = meter.frames / meter.time;
    meter.frames = 0;
    meter.time = 0;
    if (fps < SLOW_FPS && meter.level < caps.length - 1) {
      apply(meter.level + 1);
      meter.settle = 1.5;
    }
  });
}

/* ------------------------------------------------------------------ 장면 전체 */

const VIEW_UP = new Vector3(0, 1, -0.35);

export default function PlanetScene({ control, activeStop, calm, species, onSelectStop }: PlanetSceneProps) {
  const [shells, setShells] = useState(FUR_SHELLS.fine[0]);
  const snow = useMemo(createSnowUniforms, []);
  const weather = useMemo(createWeatherLevels, []);
  const materials = useShared(snow);
  const day = useMemo(createDaylight, []);
  const planet = useRef<Group>(null);
  const resident = useRef<Group>(null);
  const hemiLight = useRef<HemisphereLight>(null);
  const sunLight = useRef<DirectionalLight>(null);
  const rimLight = useRef<DirectionalLight>(null);
  const lamp = useRef<PointLight>(null);
  const motion = useRef<ResidentMotion>({ speed: 0, onWater: false, hopStart: -1, waveStart: -1 });
  const { camera, size } = useThree();
  useAdaptiveQuality(control, sunLight);

  const state = useMemo(
    () => ({
      local: STOP_SPOTS[0].clone(),
      heading: frameAt(STOP_SPOTS[0]).front.clone(),
      look: new Vector3(0, 0.2, 0),
      offsetX: 0,
      offsetY: 0,
      wasMoving: false,
      ready: false,
      near: -1,
      born: -1,
      time: 0,
      quality: -1,
    }),
    [],
  );
  const shared = useMemo(createShared, []);

  const tmp = useMemo(
    () => ({
      q: new Quaternion(),
      qInv: new Quaternion(),
      target: new Quaternion(),
      step: new Quaternion(),
      identity: new Quaternion(),
      cur: new Vector3(),
      axis: new Vector3(),
      move: new Vector3(),
      fwd: new Vector3(),
      right: new Vector3(),
      next: new Vector3(),
      want: new Vector3(),
      camPos: new Vector3(),
      look: new Vector3(),
      up: new Vector3(),
      basis: new Matrix4(),
    }),
    [],
  );

  useFrame(({ clock }, delta) => {
    const ctrl = control.current;
    const p = planet.current;
    const r = resident.current;
    if (!ctrl || !p || !r) return;
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    const last = SITES.length - 1;
    const progress = Math.min(last, Math.max(0, ctrl.progress));
    const i0 = Math.min(last - 1, Math.floor(progress));
    const frac = smoothstep(0.12, 0.88, progress - i0);
    const play = ctrl.mode === 'play';

    if (state.quality !== ctrl.quality) {
      state.quality = ctrl.quality;
      const steps = window.matchMedia('(pointer: coarse)').matches ? FUR_SHELLS.coarse : FUR_SHELLS.fine;
      setShells(steps[Math.min(steps.length - 1, Math.max(0, ctrl.quality))]);
    }

    if (!state.ready) {
      p.quaternion.copy(STOP_QUATS[Math.round(progress)]);
      state.local.copy(STOP_SPOTS[Math.round(progress)]);
      state.time = progress;
      state.ready = true;
    }

    // 하루: 둘러보기에서는 구역 위치가 곧 시간이고, 걷기에서는 시간이 저절로 흐릅니다.
    if (play) {
      state.time = (state.time + dt * (DAY_LENGTH / 150)) % DAY_LENGTH;
    } else {
      const gap = ((progress - state.time + DAY_LENGTH * 1.5) % DAY_LENGTH) - DAY_LENGTH / 2;
      state.time = (state.time + gap * (1 - Math.exp(-dt * 3.2)) + DAY_LENGTH) % DAY_LENGTH;
    }
    sampleDaylight(state.time, day);
    // 날씨: 받아온 값 쪽으로 조금씩 옮기고, 하늘빛과 조명을 그만큼 흐리게 합니다.
    weather.detail = ctrl.quality >= 2 ? 0.5 : 1;
    stepWeather(weather, ctrl.weather, dt, t, ctrl.calm);
    applyWeather(day, weather);
    snow.uSnow.value = weather.cover;
    if (hemiLight.current && sunLight.current && rimLight.current) {
      hemiLight.current.color.copy(day.hemiSky);
      hemiLight.current.groundColor.copy(day.hemiGround);
      hemiLight.current.intensity = day.hemi;
      sunLight.current.color.copy(day.sun);
      sunLight.current.intensity = day.sunPower;
      rimLight.current.color.copy(day.rim);
      rimLight.current.intensity = day.rimPower;
    }
    materials.glow.color.copy(WINDOW_DAY).lerp(WINDOW_LIT, day.glow);

    if (ctrl.warp) {
      state.local.copy(ctrl.warp).normalize();
      ctrl.warp = null;
    }

    let moving = false;
    let pace = 0;

    if (!play) {
      // 행성: 스크롤 위치에 맞는 방향으로 부드럽게 돕니다.
      tmp.target.copy(STOP_QUATS[i0]).slerp(STOP_QUATS[i0 + 1], frac);
      const sway = ctrl.calm ? 0 : Math.max(0, 1 - progress * 2);
      if (sway > 0) {
        tmp.step.setFromAxisAngle(ANCHOR, Math.sin(t * 0.22) * 0.5 * sway);
        tmp.target.premultiply(tmp.step);
      }
      p.quaternion.slerp(tmp.target, 1 - Math.exp(-dt * (ctrl.calm ? 14 : 4.2)));

      // 캐릭터: 지금 구역의 건물 앞으로 걸어갑니다.
      const goal = STOP_SPOTS[Math.round(progress)];
      const gap = angleBetween(state.local, goal);
      if (gap > 0.006) {
        const speed = Math.min(2.8, Math.max(0.32, gap * 1.9));
        const stepAngle = Math.min(gap, speed * dt);
        tmp.axis.crossVectors(state.local, goal).normalize();
        state.local.applyAxisAngle(tmp.axis, stepAngle).normalize();
        tmp.want.crossVectors(tmp.axis, state.local).normalize();
        moving = true;
        pace = Math.min(1, speed / 0.9);
      } else {
        // 도착하면 카메라 쪽을 봅니다.
        tmp.qInv.copy(p.quaternion).invert();
        tmp.want.copy(CAMERA_AXIS).applyQuaternion(tmp.qInv);
        tmp.want.addScaledVector(state.local, -tmp.want.dot(state.local)).normalize();
      }
    } else {
      tmp.cur.copy(state.local).applyQuaternion(p.quaternion);
      const mx = ctrl.moveX;
      const my = ctrl.moveY;
      const strength = Math.min(1, Math.hypot(mx, my));
      tmp.qInv.copy(p.quaternion).invert();
      if (strength > 0.08) {
        tmp.fwd.copy(VIEW_UP).addScaledVector(tmp.cur, -VIEW_UP.dot(tmp.cur)).normalize();
        tmp.right.crossVectors(tmp.fwd, tmp.cur).normalize();
        tmp.move.copy(tmp.fwd).multiplyScalar(my).addScaledVector(tmp.right, mx).normalize();
        tmp.axis.crossVectors(tmp.cur, tmp.move).normalize();
        tmp.next.copy(tmp.cur).applyAxisAngle(tmp.axis, 0.42 * strength * dt);
        tmp.next.applyQuaternion(tmp.qInv).normalize();
        const blocked = SITES.some((s) => angleBetween(tmp.next, s.dir) < s.radius * 0.6);
        if (!blocked) state.local.copy(tmp.next);
        tmp.want.copy(tmp.move).applyQuaternion(tmp.qInv);
        tmp.want.addScaledVector(state.local, -tmp.want.dot(state.local)).normalize();
        moving = !blocked;
        pace = strength;
      } else {
        tmp.want.copy(state.heading);
      }
      // 행성: 캐릭터가 늘 같은 자리에 보이도록 따라 돕니다.
      tmp.cur.copy(state.local).applyQuaternion(p.quaternion);
      tmp.step.setFromUnitVectors(tmp.cur, ANCHOR);
      tmp.step.slerp(tmp.identity, Math.exp(-dt * 5));
      p.quaternion.premultiply(tmp.step);

      // 가까운 건물
      let near = -1;
      for (let i = 0; i < SITES.length; i++) {
        if (angleBetween(state.local, SITES[i].dir) < SITES[i].radius * 1.35) near = i;
      }
      if (near !== state.near) {
        state.near = near;
        ctrl.onNear(near);
      }

      // 별 조각
      for (let i = 0; i < STAR_SPOTS.length; i++) {
        if (!ctrl.collected[i] && angleBetween(state.local, STAR_SPOTS[i]) < 0.075) {
          ctrl.collected[i] = true;
          ctrl.onCollect(i);
          motion.current.hopStart = t;
          // 마지막 조각이면 불꽃을 터뜨리고 캐릭터가 손을 흔듭니다.
          if (ctrl.collected.every(Boolean)) {
            shared.celebrateAt = t;
            motion.current.waveStart = t + 0.5;
          }
        }
      }
    }
    shared.complete = ctrl.collected.length > 0 && ctrl.collected.every(Boolean);

    if (!play && state.near !== -1) {
      state.near = -1;
      ctrl.onNear(-1);
    }

    if (ctrl.hop) {
      ctrl.hop = false;
      if (motion.current.hopStart < 0) motion.current.hopStart = t;
    }
    if (ctrl.greet) {
      ctrl.greet = false;
      motion.current.hopStart = t;
      motion.current.waveStart = t + 0.35;
    }
    if (!moving && state.wasMoving && !play) motion.current.waveStart = t;
    state.wasMoving = moving;

    // 캐릭터의 자리와 방향
    if (tmp.want.lengthSq() > 0.5) {
      state.heading.lerp(tmp.want, 1 - Math.exp(-dt * 9));
    }
    state.heading.addScaledVector(state.local, -state.heading.dot(state.local)).normalize();
    const height = terrainHeight(state.local);
    motion.current.onWater = height < SEA_LEVEL - 0.004;
    motion.current.speed = moving ? pace : 0;
    tmp.up.copy(state.local).applyQuaternion(p.quaternion);
    tmp.fwd.copy(state.heading).applyQuaternion(p.quaternion);
    tmp.right.crossVectors(tmp.up, tmp.fwd).normalize();
    tmp.basis.makeBasis(tmp.right, tmp.up, tmp.fwd);
    if (state.born < 0) state.born = t;
    const grow = ctrl.calm ? 1 : Math.min(1, (t - state.born) / 1.2);
    const k = grow - 1;
    const pop = grow >= 1 ? 1 : 1 + 2.4 * k * k * k + 1.4 * k * k;
    p.scale.setScalar(Math.max(0.001, pop));
    r.scale.setScalar(Math.max(0.001, pop));
    snow.uPlanetScale.value = Math.max(0.001, pop);
    r.quaternion.setFromRotationMatrix(tmp.basis);
    r.position.copy(tmp.up).multiplyScalar((PLANET_RADIUS + Math.max(height, SEA_LEVEL)) * pop);

    // 카메라
    const zoom = play ? 1 : STOP_ZOOM[i0] + (STOP_ZOOM[i0 + 1] - STOP_ZOOM[i0]) * frac;
    shared.zoom = zoom;
    const surface = PLANET_RADIUS + SITE_HEIGHT;
    const portrait = size.width < size.height;
    if (play) {
      tmp.look.copy(ANCHOR).multiplyScalar(surface + 0.12);
      tmp.camPos.copy(tmp.look).add(tmp.want.set(0, 0.62, portrait ? 3.5 : 2.7));
    } else {
      tmp.look.copy(ANCHOR).multiplyScalar(surface + 0.1).multiplyScalar(zoom);
      tmp.look.y += (1 - zoom) * 0.1;
      const far = portrait ? 19.5 : 10.5;
      const near = portrait ? 4.6 : 3.5;
      tmp.camPos.set(0, 1.1 * (1 - zoom), far * (1 - zoom));
      tmp.camPos.addScaledVector(tmp.want.set(0, 0.5, near), zoom).add(tmp.look);
    }
    // 등불: 지금 구역(걷기에서는 가장 가까운 구역)의 건물 앞을 비춥니다.
    if (lamp.current) {
      let spot = Math.round(progress);
      if (play) {
        let best = Infinity;
        for (let i = 0; i < SITES.length; i++) {
          const a = angleBetween(state.local, SITES[i].dir);
          if (a < best) {
            best = a;
            spot = i;
          }
        }
      }
      if (play) ctrl.nearest = spot;
      lamp.current.position.lerp(LAMP_SPOTS[spot], 1 - Math.exp(-dt * 6));
      lamp.current.intensity = day.lamp * 0.5;
    }

    const ease = 1 - Math.exp(-dt * (ctrl.calm ? 12 : 3.6));
    camera.position.lerp(tmp.camPos, ease);
    state.look.lerp(tmp.look, ease);
    camera.lookAt(state.look);

    // 글이 놓이는 쪽을 비우도록 그림을 옆이나 위로 밉니다.
    const wantX = play ? 0 : ctrl.wide ? -0.16 : 0;
    const wantY = play ? 0 : ctrl.wide ? 0 : 0.14 + 0.06 * zoom;
    state.offsetX += (wantX - state.offsetX) * ease;
    state.offsetY += (wantY - state.offsetY) * ease;
    (camera as PerspectiveCamera).setViewOffset(
      size.width,
      size.height,
      state.offsetX * size.width,
      state.offsetY * size.height,
      size.width,
      size.height,
    );
  });

  return (
    <>
      <hemisphereLight ref={hemiLight} args={['#CBD4FF', '#F4AD7C', 1.55]} />
      <directionalLight
        ref={sunLight}
        position={[-5.5, 7.5, 6]}
        intensity={2.7}
        color="#FFE9CC"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-3.3}
        shadow-camera-right={3.3}
        shadow-camera-top={3.3}
        shadow-camera-bottom={-3.3}
        shadow-camera-near={2}
        shadow-camera-far={24}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={2.2}
      />
      <directionalLight ref={rimLight} position={[6, 1.5, -6]} intensity={0.9} color="#93A4FF" />

      <SkyBackdrop day={day} />
      <SkyStars day={day} />
      <ShootingStar day={day} calm={calm} />
      <Moon day={day} />
      <Fireworks shared={shared} />
      <StarRing shared={shared} />

      <group ref={planet}>
        <Terrain snow={snow} />
        <Ocean />
        <Atmosphere day={day} />
        <Haze day={day} weather={weather} />
        <Rain weather={weather} />
        <Snow weather={weather} />
        <Lightning weather={weather} planet={planet} anchor={ANCHOR} />
        <pointLight ref={lamp} color="#FFC98A" intensity={0} distance={1.7} decay={2} />
        <Decor snow={snow} />
        <Clouds planet={planet} focus={shared} weather={weather} />
        <Windmill materials={materials} weather={weather} />
        <Sailboat materials={materials} />
        <StarPickups control={control} />
        {SITES.map((s, i) => (
          <SiteBuilding
            key={s.id}
            site={s}
            index={i}
            active={i === activeStop}
            calm={calm}
            day={day}
            materials={materials}
            onSelect={onSelectStop}
          />
        ))}
      </group>

      <Resident
        rootRef={resident}
        motion={motion}
        species={species}
        shells={shells}
        onClick={() => {
          if (control.current) control.current.hop = true;
        }}
      />
    </>
  );
}

