import * as THREE from 'three';

export type WetMode = 'none' | 'ground' | 'road' | 'wall' | 'roof';

export interface WetnessGlobals {
  uWetness: { value: number };
  uTime: { value: number };
  uWindStrength: { value: number };
}

export const WETNESS_GLOBALS: WetnessGlobals = {
  uWetness: { value: 1.0 },
  uTime: { value: 0.0 },
  uWindStrength: { value: 1.0 },
};

const NOISE_GLSL = /* glsl */ `
float atrHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float atrNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = atrHash21(i);
  float b = atrHash21(i + vec2(1.0, 0.0));
  float c = atrHash21(i + vec2(0.0, 1.0));
  float d = atrHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float atrFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * atrNoise2D(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}
`;

export interface WetMaterialOptions {
  mode: WetMode;
  puddleThreshold?: number;
  puddleCoverage?: number;
  wallBaseY?: number;
  mossStrength?: number;
}

/**
 * Enhances a MeshStandardMaterial with physically plausible after-rain effects:
 * - 'road' / 'ground': irregular world-space rain puddles (darkened albedo, low roughness ~0.04, flattened water normal, subtle ripple shimmer) + overall damp stone sheen
 * - 'wall': base moisture darkening + organic green-brown moss/grime near ground contact
 * - 'roof': damp wet tile sheen after rain
 * All driven by shared WETNESS_GLOBALS.uWetness so pressing Key 0 transitions smoothly/instantly without recompiling shaders.
 */
export function enhanceWetMaterial(
  material: THREE.MeshStandardMaterial,
  opts: WetMaterialOptions
): THREE.MeshStandardMaterial {
  if (opts.mode === 'none') return material;
  if (material.userData.__wetAttached) return material;
  material.userData.__wetAttached = true;

  const puddleThresh = opts.puddleThreshold ?? (opts.mode === 'road' ? 0.54 : 0.64);
  const puddleSoft = opts.puddleCoverage ?? 0.08;
  const wallBaseY = opts.wallBaseY ?? 0.0;
  const mossStrength = opts.mossStrength ?? 0.42;

  material.userData.wetMode = opts.mode;

  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => `atr-wet-${opts.mode}-${puddleThresh.toFixed(2)}-${mossStrength.toFixed(2)}`;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);

    shader.uniforms.uWetness = WETNESS_GLOBALS.uWetness;
    shader.uniforms.uTime = WETNESS_GLOBALS.uTime;
    shader.uniforms.uPuddleThresh = { value: puddleThresh };
    shader.uniforms.uPuddleSoft = { value: puddleSoft };
    shader.uniforms.uWallBaseY = { value: wallBaseY };
    shader.uniforms.uMossStrength = { value: mossStrength };

    // Vertex: pass world position and world normal
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAtrWorldPos;
        varying vec3 vAtrWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 atrWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atrWp = instanceMatrix * atrWp;
        #endif
        atrWp = modelMatrix * atrWp;
        vAtrWorldPos = atrWp.xyz;
        mat3 atrNMat = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          atrNMat = atrNMat * mat3(instanceMatrix);
        #endif
        vAtrWorldNormal = normalize(atrNMat * objectNormal);`
      );

    // Fragment: declare uniforms & noise
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uWetness;
      uniform float uTime;
      uniform float uPuddleThresh;
      uniform float uPuddleSoft;
      uniform float uWallBaseY;
      uniform float uMossStrength;
      varying vec3 vAtrWorldPos;
      varying vec3 vAtrWorldNormal;
      ${NOISE_GLSL}`
    );

    if (opts.mode === 'road' || opts.mode === 'ground') {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float atrUpMask = smoothstep(0.62, 0.94, vAtrWorldNormal.y);
          float atrN1 = atrFbm(vAtrWorldPos.xz * 0.16 + vec2(3.1, 7.4));
          float atrN2 = atrNoise2D(vAtrWorldPos.xz * 0.65 - vec2(5.2, 2.8));
          float atrField = atrN1 * 0.78 + atrN2 * 0.22;
          float atrPuddle = smoothstep(uPuddleThresh, uPuddleThresh + uPuddleSoft, atrField) * atrUpMask * uWetness;
          float atrDamp = clamp(smoothstep(uPuddleThresh - 0.18, uPuddleThresh + 0.02, atrField) * 0.55 + 0.35, 0.0, 1.0) * uWetness;
          // Porous stone darkens naturally when wet while staying bright enough to read stone texture & specular sky reflections
          diffuseColor.rgb *= mix(1.0, 0.82, atrDamp);
          diffuseColor.rgb *= mix(1.0, 0.78, atrPuddle);
          // Delicate sky-reflection mirror sheen inside puddles
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.92, 0.96, 1.06) + vec3(0.035, 0.042, 0.056), atrPuddle * 0.55);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float atrUpR = smoothstep(0.62, 0.94, vAtrWorldNormal.y);
          float atrNR1 = atrFbm(vAtrWorldPos.xz * 0.16 + vec2(3.1, 7.4));
          float atrNR2 = atrNoise2D(vAtrWorldPos.xz * 0.65 - vec2(5.2, 2.8));
          float atrFieldR = atrNR1 * 0.78 + atrNR2 * 0.22;
          float atrPuddleR = smoothstep(uPuddleThresh, uPuddleThresh + uPuddleSoft, atrFieldR) * atrUpR * uWetness;
          float atrDampR = clamp(smoothstep(uPuddleThresh - 0.18, uPuddleThresh + 0.02, atrFieldR) * 0.55 + 0.35, 0.0, 1.0) * uWetness;
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.52, atrDampR);
          roughnessFactor = mix(roughnessFactor, 0.022, atrPuddleR);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            float atrUpN = smoothstep(0.62, 0.94, vAtrWorldNormal.y);
            float atrNN1 = atrFbm(vAtrWorldPos.xz * 0.16 + vec2(3.1, 7.4));
            float atrNN2 = atrNoise2D(vAtrWorldPos.xz * 0.65 - vec2(5.2, 2.8));
            float atrPuddleN = smoothstep(uPuddleThresh, uPuddleThresh + uPuddleSoft, atrNN1 * 0.78 + atrNN2 * 0.22) * atrUpN * uWetness;
            // Flatten normal inside puddles toward world-up with delicate wind/drip micro-ripple
            vec3 flatUpView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            float rip = sin(vAtrWorldPos.x * 16.0 + uTime * 2.1) * cos(vAtrWorldPos.z * 14.0 - uTime * 1.7) * 0.008;
            vec3 puddleNormal = normalize(flatUpView + vec3(rip, 0.0, rip * 0.8));
            normal = normalize(mix(normal, puddleNormal, atrPuddleN * 0.94));
          }`
        );
    } else if (opts.mode === 'wall') {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float atrH = max(0.0, vAtrWorldPos.y - uWallBaseY);
          float atrGrimeNoise = atrFbm(vAtrWorldPos.xz * 0.85 + vec2(vAtrWorldPos.y * 0.7, 2.3));
          float atrBaseMask = (1.0 - smoothstep(0.0, 1.55 + atrGrimeNoise * 0.6, atrH));
          float atrMossMask = atrBaseMask * smoothstep(0.32, 0.75, atrGrimeNoise) * uMossStrength;
          // Damp splash-back darkening & subtle mossy patina at wall foundation
          vec3 atrMossCol = vec3(0.08, 0.12, 0.06);
          diffuseColor.rgb *= mix(1.0, 0.62, atrBaseMask * (0.45 + 0.45 * uWetness));
          diffuseColor.rgb = mix(diffuseColor.rgb, atrMossCol, atrMossMask);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float atrHR = max(0.0, vAtrWorldPos.y - uWallBaseY);
          float atrWetWall = (1.0 - smoothstep(0.0, 1.4, atrHR)) * uWetness;
          roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.56, atrWetWall);`
        );
    } else if (opts.mode === 'roof') {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float atrRoofNoise = atrFbm(vAtrWorldPos.xz * 0.45);
          diffuseColor.rgb *= mix(1.0, 0.78, uWetness * (0.6 + 0.4 * atrRoofNoise));`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float atrRoofR = atrFbm(vAtrWorldPos.xz * 0.45);
          roughnessFactor = mix(roughnessFactor, max(0.14, roughnessFactor * 0.52), uWetness * (0.5 + 0.5 * atrRoofR));`
        );
    }
  };

  material.needsUpdate = true;
  return material;
}

/**
 * Adds gentle organic wind sway to foliage materials (trees, bushes, ferns, weeds).
 */
export function attachWindSway(
  material: THREE.MeshStandardMaterial,
  amplitude = 0.045,
  frequency = 1.6
): void {
  if (material.userData.__windAttached) return;
  material.userData.__windAttached = true;
  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => `atr-wind-${amplitude.toFixed(3)}-${frequency.toFixed(2)}`;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uTime = WETNESS_GLOBALS.uTime;
    shader.uniforms.uWindStrength = WETNESS_GLOBALS.uWindStrength;
    shader.uniforms.uWindAmp = { value: amplitude };
    shader.uniforms.uWindFreq = { value: frequency };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uWindAmp;
        uniform float uWindFreq;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 atrWindWp = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atrWindWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        float atrSwayWeight = clamp(position.y * 0.65, 0.0, 2.2);
        float atrPhase = atrWindWp.x * 0.45 + atrWindWp.z * 0.37;
        float atrGust = sin(uTime * uWindFreq + atrPhase) * 0.65 + sin(uTime * uWindFreq * 2.3 + atrPhase * 1.7) * 0.35;
        transformed.x += atrGust * uWindAmp * uWindStrength * atrSwayWeight;
        transformed.z += cos(uTime * uWindFreq * 0.85 + atrPhase) * uWindAmp * 0.6 * uWindStrength * atrSwayWeight;`
      );
  };
  material.needsUpdate = true;
}
