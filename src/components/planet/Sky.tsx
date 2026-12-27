'use client';

/**
 * 하늘: 시간대에 따라 빛깔이 바뀌는 배경, 해, 반짝이는 별, 별똥별, 달.
 *
 * 배경은 화면 전체를 덮는 판 한 장에 셰이더로 그려서 행성이 돌거나 카메라가 움직여도 제자리에 있습니다.
 */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  MeshLambertMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  type Group,
  type Mesh,
  type Points,
} from 'three';
import type { Daylight } from './daylight';
import { ball, Kit } from './kit';
import { createRandom } from './noise';

export function SkyBackdrop({ day }: { day: Daylight }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uSky: { value: day.sky },
          uOrb: { value: new Vector2() },
          uOrbColor: { value: day.orbColor },
          uOrbSize: { value: 0 },
          uOrbHalo: { value: 0 },
          uAspect: { value: 1 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = position.xy * 0.5 + 0.5;
            gl_Position = vec4(position.xy, 1.0, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 uSky[5];
          uniform vec2 uOrb;
          uniform vec3 uOrbColor;
          uniform float uOrbSize;
          uniform float uOrbHalo;
          uniform float uAspect;
          varying vec2 vUv;
          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
          }
          void main() {
            float t = 1.0 - vUv.y;
            vec3 col = mix(uSky[0], uSky[1], clamp(t / 0.3, 0.0, 1.0));
            col = mix(col, uSky[2], clamp((t - 0.3) / 0.25, 0.0, 1.0));
            col = mix(col, uSky[3], clamp((t - 0.55) / 0.23, 0.0, 1.0));
            col = mix(col, uSky[4], clamp((t - 0.78) / 0.22, 0.0, 1.0));
            vec2 d = vUv - uOrb;
            d.x *= uAspect;
            float r = length(d);
            float size = max(uOrbSize, 0.0001);
            float on = step(0.001, uOrbSize);
            // 해 둘레의 빛은 하얗게 날아가지 않도록 스크린 방식으로 더합니다.
            float halo = exp(-r * r / 0.11) * uOrbHalo * 0.5 + exp(-r / (size * 1.7)) * 0.32 * on;
            col = 1.0 - (1.0 - col) * (1.0 - clamp(uOrbColor * halo, 0.0, 1.0));
            col = mix(col, mix(uOrbColor, vec3(1.0), 0.62), smoothstep(size, size * 0.86, r) * on);
            col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    [day],
  );
  useFrame(({ size }) => {
    const u = material.uniforms;
    (u.uOrb.value as Vector2).set(day.orbX, day.orbY);
    u.uOrbSize.value = day.orbSize;
    u.uOrbHalo.value = day.orbHalo;
    u.uAspect.value = size.width / size.height;
  });
  return (
    <mesh material={material} frustumCulled={false} renderOrder={-1000} raycast={() => null}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

export function SkyStars({ day }: { day: Daylight }) {
  const ref = useRef<Points>(null);
  const geometry = useMemo(() => {
    const random = createRandom(5);
    const count = 520;
    const position = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const y = 0.06 + random() * 0.94;
      const phi = random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      position[i * 3] = r * Math.cos(phi) * 40;
      position[i * 3 + 1] = y * 40;
      position[i * 3 + 2] = r * Math.sin(phi) * 40 - 8;
      seed[i] = random();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    return g;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uScale: { value: 1 } },
        vertexShader: `
          attribute float aSeed;
          uniform float uTime;
          uniform float uScale;
          varying float vTwinkle;
          void main() {
            vTwinkle = 0.58 + 0.42 * sin(uTime * (0.7 + aSeed * 2.6) + aSeed * 40.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = (1.3 + aSeed * aSeed * 3.2) * uScale;
          }`,
        fragmentShader: `
          uniform float uOpacity;
          varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.12, d);
            gl_FragColor = vec4(1.0, 0.97, 0.9, a * vTwinkle * uOpacity);
          }`,
      }),
    [],
  );
  useFrame(({ clock, gl }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
    material.uniforms.uOpacity.value = day.stars * 0.9;
    material.uniforms.uScale.value = gl.getPixelRatio();
    if (ref.current) ref.current.visible = day.stars > 0.01;
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

/** 밤하늘에 가끔 지나가는 별똥별 */
export function ShootingStar({ day, calm }: { day: Daylight; calm: boolean }) {
  const ref = useRef<Mesh>(null);
  const state = useMemo(
    () => ({ next: 5, start: -1, x: 0, y: 0, angle: 0, random: createRandom(19) }),
    [],
  );
  const geometry = useMemo(() => {
    const g = new PlaneGeometry(1.9, 0.045);
    g.translate(-0.95, 0, 0);
    return g;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uAlpha: { value: 0 } },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform float uAlpha;
          varying vec2 vUv;
          void main() {
            float along = pow(vUv.x, 2.4);
            float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
            gl_FragColor = vec4(1.0, 0.96, 0.84, along * across * uAlpha);
          }`,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    if (state.start < 0) {
      mesh.visible = false;
      if (t < state.next) return;
      if (calm || day.stars < 0.6) {
        state.next = t + 2;
        return;
      }
      state.start = t;
      state.x = (state.random() - 0.5) * 13;
      state.y = 3.2 + state.random() * 3.2;
      state.angle = state.random() < 0.5 ? -0.42 : Math.PI + 0.42;
      return;
    }
    const u = (t - state.start) / 0.85;
    if (u >= 1) {
      state.start = -1;
      state.next = t + 3.5 + state.random() * 6;
      mesh.visible = false;
      return;
    }
    const travel = u * 6.5;
    mesh.visible = true;
    mesh.position.set(
      state.x + Math.cos(state.angle) * travel,
      state.y + Math.sin(state.angle) * travel,
      -22,
    );
    mesh.rotation.z = state.angle;
    material.uniforms.uAlpha.value = Math.sin(Math.PI * u) * day.stars;
  });
  return <mesh ref={ref} geometry={geometry} material={material} visible={false} raycast={() => null} />;
}

export function Moon({ day }: { day: Daylight }) {
  const ref = useRef<Group>(null);
  const geometry = useMemo(() => {
    const k = new Kit();
    k.addFaces(ball(0.2, 1), ['#EFEAF8', '#D9D2EA', '#C8BFE0'], (f) => (f * 5) % 3);
    return k.build();
  }, []);
  const material = useMemo(
    () => new MeshLambertMaterial({ vertexColors: true, emissive: new Color('#6B6694') }),
    [],
  );
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const a = clock.elapsedTime * 0.05 + 0.9;
    ref.current.position.set(Math.cos(a) * 5.2, 3.1 + Math.sin(a * 0.7) * 0.4, -5.5 + Math.sin(a) * 1.2);
    ref.current.rotation.y = clock.elapsedTime * 0.2;
    // 낮에는 작아지며 사라지고 밤에는 스스로 조금 빛납니다.
    const shown = Math.min(1, Math.max(0, (day.stars - 0.05) / 0.45));
    ref.current.visible = shown > 0.01;
    ref.current.scale.setScalar(shown * shown * (3 - 2 * shown));
    material.emissiveIntensity = day.stars;
  });
  return (
    <group ref={ref}>
      <mesh geometry={geometry} material={material} />
    </group>
  );
}
