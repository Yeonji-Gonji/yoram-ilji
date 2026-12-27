/**
 * 껍질 겹치기 방식의 털. 같은 메시를 법선 방향으로 조금씩 부풀려 여러 겹 그리고,
 * 겹마다 가닥 무늬 밖의 픽셀을 버려 털 가닥처럼 보이게 합니다.
 * 표준 재질을 고쳐 쓰므로 조명, 그림자, 환경광을 그대로 받습니다.
 */
import { Color, MeshStandardMaterial, Vector3, type ColorRepresentation } from 'three';

export interface FurOptions {
  color: ColorRepresentation;
  /** 털 길이(m) */
  length: number;
  /** 1m 에 들어가는 가닥 칸 수. 클수록 가늘고 촘촘하다 */
  density: number;
  /** 가닥 굵기 배율 */
  thickness?: number;
  /** 뿌리 쪽 밝기(0..1). 낮을수록 깊이감이 크다 */
  rootShade?: number;
  /** 윤곽에서 빛을 머금는 정도 */
  sheen?: number;
  /** 가닥이 끝으로 갈수록 휘는 정도(m). 0 이면 곧게 뻗는다 */
  curl?: number;
}

export interface Fur {
  /** 털 아래의 피부. 그림자를 드리운다 */
  skin: MeshStandardMaterial;
  /** 껍질. InstancedMesh 에 쓰고 인스턴스 수가 껍질 수다 */
  shell: MeshStandardMaterial;
  /** 털을 눕히는 힘(월드 좌표, 길이에 곱해지는 무차원 값). 매 프레임 갱신한다 */
  force: Vector3;
  setShells: (count: number) => void;
  /** 다중 샘플 버퍼에 그릴 때 켜면 가닥 가장자리가 부드러워진다 */
  setCoverage: (on: boolean) => void;
  dispose: () => void;
}

const VERT_PARS = /* glsl */ `
uniform float uFurLength;
uniform float uShellCount;
uniform vec3 uFurForce;
attribute float aFur;
varying float vShell;
varying vec3 vFurPos;
`;

const VERT_BEGIN = /* glsl */ `
// 인스턴스 0 이 가장 바깥 껍질이다. 바깥부터 그려 안쪽 픽셀을 깊이 검사로 걸러 낸다
float furShell = (uShellCount - float(gl_InstanceID)) / uShellCount;
float furLen = uFurLength * aFur;
vec3 furForceObj = inverse(mat3(modelMatrix)) * uFurForce;
// 피부 안쪽으로 파고드는 성분은 뺀다
vec3 furBend = furForceObj - objectNormal * min(dot(furForceObj, objectNormal), 0.0);
vec3 transformed = position + objectNormal * (furShell * furLen) + furBend * (furShell * furShell * furLen);
vShell = furShell;
vFurPos = position;
`;

const FRAG_PARS = /* glsl */ `
uniform float uFurDensity;
uniform float uFurThickness;
uniform float uFurRootShade;
uniform float uFurSheen;
uniform float uFurCurl;
varying float vShell;
varying vec3 vFurPos;
// 가닥 격자가 몸의 좌우·상하 축과 나란하면 줄무늬가 보이므로 비스듬히 돌려 둔다
const mat3 FUR_ROT = mat3(0.7887, -0.2113, 0.5774, -0.2113, 0.7887, 0.5774, -0.5774, -0.5774, 0.5774);
float furHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
`;

const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
// 끝으로 갈수록 완만한 흐름을 따라 휘게 해서 가닥이 가시처럼 곧지 않고 결을 이루게 한다
vec3 furFlow = vec3(
  sin(vFurPos.y * 23.0 + vFurPos.z * 17.0),
  sin(vFurPos.z * 19.0 + vFurPos.x * 29.0) - 0.6,
  sin(vFurPos.x * 21.0 + vFurPos.y * 13.0)
);
vec3 furP = FUR_ROT * (vFurPos + furFlow * (uFurCurl * vShell * vShell)) * uFurDensity;
vec3 furCell = floor(furP);
float furRnd = furHash(furCell);
float furRnd2 = furHash(furCell + 17.0);
float furRnd3 = furHash(furCell + 41.0);
{
  vec3 local = fract(furP) - 0.5 + (vec3(furRnd2, furRnd3, furRnd) - 0.5) * 0.3;
  // 가닥마다 길이가 다르고 끝으로 갈수록 가늘어진다
  float taper = 1.0 - vShell / mix(0.5, 1.0, furRnd);
  float radius = 0.5 * uFurThickness * (0.3 + 0.7 * max(taper, 0.0));
  float dist = length(local);
  float px = length(fwidth(furP));
  #ifdef ALPHA_TO_COVERAGE
    float nearKeep = step(0.0, taper) * (1.0 - smoothstep(radius - px * 0.6, radius + px * 0.6, dist));
  #else
    float nearKeep = step(0.0, taper) * step(dist, radius);
  #endif
  // 멀어서 가닥이 픽셀보다 작아지면 가닥 무늬를 풀고 윤곽만 거칠게 남긴다
  float farKeep = step(vShell, 0.4 + furRnd * 0.45);
  float keep = mix(nearKeep, farKeep, smoothstep(0.6, 1.7, px));
  #ifdef ALPHA_TO_COVERAGE
    if (keep < 0.04) discard;
    diffuseColor.a = keep;
  #else
    if (keep < 0.5) discard;
  #endif
  float depth = mix(uFurRootShade, 1.0, pow(vShell, 0.6));
  diffuseColor.rgb *= depth * mix(0.82, 1.12, furRnd);
}
`;

const FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
// 가닥마다 빛을 받는 각도를 조금씩 틀어 결이 살아 보이게 한다
normal = normalize(normal + (vec3(furRnd, furRnd2, furRnd3) - 0.5) * 0.42);
`;

const FRAG_SHEEN = /* glsl */ `
{
  float furRim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.4);
  outgoingLight *= 1.0 + furRim * uFurSheen * (0.35 + 0.65 * vShell);
}
#include <opaque_fragment>
`;

export function createFur(o: FurOptions): Fur {
  const rootShade = o.rootShade ?? 0.42;
  const force = new Vector3(0, -0.3, 0);
  const uniforms = {
    uFurLength: { value: o.length },
    uShellCount: { value: 16 },
    uFurForce: { value: force },
    uFurDensity: { value: o.density },
    uFurThickness: { value: o.thickness ?? 1.18 },
    uFurRootShade: { value: rootShade },
    uFurSheen: { value: o.sheen ?? 0.9 },
    uFurCurl: { value: o.curl ?? 0.016 },
  };

  const shell = new MeshStandardMaterial({ color: o.color, roughness: 1, metalness: 0, vertexColors: true });
  shell.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', VERT_BEGIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <opaque_fragment>', FRAG_SHEEN);
  };
  shell.customProgramCacheKey = () => 'fur-shell-v3';

  const skinColor = new Color(o.color).multiplyScalar(rootShade);
  const skin = new MeshStandardMaterial({ color: skinColor, roughness: 1, metalness: 0, vertexColors: true });

  return {
    skin,
    shell,
    force,
    setShells: (count) => {
      uniforms.uShellCount.value = count;
    },
    setCoverage: (on) => {
      if (shell.alphaToCoverage === on) return;
      shell.alphaToCoverage = on;
      shell.needsUpdate = true;
    },
    dispose: () => {
      skin.dispose();
      shell.dispose();
    },
  };
}
