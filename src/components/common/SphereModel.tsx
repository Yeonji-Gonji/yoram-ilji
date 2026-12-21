'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useTheme } from 'next-themes';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';

import { RendererCleanup } from '@/components/common/RendererCleanup';
import fragmentShader from '@/components/home/fragmentShader.glsl';
import vertexShader from '@/components/home/vertexShader.glsl';

interface SphereModelProps {
  className?: string;
}
export function SphereModel({ className }: SphereModelProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const saturation = mounted && resolvedTheme === 'dark' ? 0.4 : 0.7;
  const lightness = mounted && resolvedTheme === 'dark' ? 0.3 : 0.5;

  return (
    <div className={className}>
      <Canvas
        camera={{ position: [0, 0, 3], fov: 50 }}
        style={{ width: '100%', height: '100%' }}>
        <ambientLight intensity={0.5} />
        <ResponsiveParticles saturation={saturation} lightness={lightness} />
        <RendererCleanup />
      </Canvas>
    </div>
  );
}

interface ResponsiveParticlesProps {
  saturation: number;
  lightness: number;
}

const ResponsiveParticles = ({
  saturation,
  lightness,
}: ResponsiveParticlesProps) => {
  const { viewport } = useThree();
  const baseScale = Math.max(1, viewport.width / 5);

  return (
    <SphereParticles
      saturation={saturation}
      lightness={lightness}
      scale={baseScale}
    />
  );
};

interface SphereParticlesProps {
  saturation: number;
  lightness: number;
  scale: number;
}

const SphereParticles = ({
  saturation,
  lightness,
  scale,
}: SphereParticlesProps) => {
  const points = useRef<THREE.Points>(null!);
  const material = useRef<THREE.ShaderMaterial>(null!);
  const initialCount = 15000;
  const count = Math.floor(initialCount * Math.max(0.5, scale));

  const particlesPosition = useMemo(() => {
    const positions = new Float32Array(count * 3);

    const phi = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1.0)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = phi * i;

      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      positions.set([x, y, z], i * 3);
    }

    return positions;
  }, [count]);

  // 초기값 전달용. R3F 9.6+는 이 객체를 머티리얼 쪽으로 복사해 두므로
  // 프레임마다 바꿀 값은 아래 useFrame에서 material.current.uniforms에 써야 셰이더에 반영된다.
  const initialUniforms = useMemo(
    () => ({
      uTime: { value: 0.0 },
      uSaturation: { value: saturation },
      uLightness: { value: lightness },
      uOpacity: { value: 0.5 },
      uMorph: { value: 1.2 }, // 완전한 구체
      uSpread: { value: 0.0 }, // 모인 상태
      uPositionOffset: { value: new THREE.Vector3(0, 0, 0) },
    }),
    [],
  );

  useFrame(({ clock }) => {
    const uniforms = material.current.uniforms;
    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uSaturation.value = saturation;
    uniforms.uLightness.value = lightness;
  });

  return (
    <points ref={points} scale={scale}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[particlesPosition, 3]}
        />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        transparent={true}
        depthWrite={false}
        fragmentShader={fragmentShader}
        vertexShader={vertexShader}
        uniforms={initialUniforms}
      />
    </points>
  );
};
