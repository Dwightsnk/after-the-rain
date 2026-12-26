import * as THREE from 'three';
import { getRiverCenterX, WATER_LEVEL } from './Terrain';
import { WETNESS_GLOBALS } from '../engine/WetnessMaterial';

/**
 * Creates a realistic flowing mountain river mesh with:
 * - Animated multi-octave directional ripple normals
 * - Fresnel reflection sampling the scene's active HDRI / sky color & sunset glint
 * - Depth-tinted murky cold alpine stream absorption
 * - Subtle white shoreline/rock foam along riverbanks & bridge piers
 */
export function buildRiverWater(scene: THREE.Scene): {
  mesh: THREE.Mesh;
  update: (elapsed: number, isDusk: boolean) => void;
} {
  const segsZ = 140;
  const segsX = 18;
  const width = 10.6;
  const zMin = -62;
  const zMax = 62;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segsZ; iz++) {
    const v = iz / segsZ;
    const z = zMin + v * (zMax - zMin);
    const cx = getRiverCenterX(z);
    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX;
      const x = cx + (u - 0.5) * width;
      positions.push(x, WATER_LEVEL, z);
      uvs.push(u, v * 14.0);
    }
  }

  const stride = segsX + 1;
  for (let iz = 0; iz < segsZ; iz++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = (iz + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const uniforms = {
    uTime: WETNESS_GLOBALS.uTime,
    uSkyTop: { value: new THREE.Color(0x1f2d44) },
    uSkyHorizon: { value: new THREE.Color(0x4c5d75) },
    uDeepColor: { value: new THREE.Color(0x071117) },
    uShallowColor: { value: new THREE.Color(0x0f1f24) },
    uSunDir: { value: new THREE.Vector3(-0.78, 0.24, -0.58).normalize() },
    uSunColor: { value: new THREE.Color(0xffb46b) },
    uFogColor: { value: new THREE.Color(0x364152) },
    uFogDensity: { value: 0.0068 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 p = position;
        float w1 = sin(p.z * 1.4 - uTime * 2.2 + p.x * 0.8) * 0.018;
        float w2 = cos(p.z * 2.9 - uTime * 3.1 - p.x * 1.5) * 0.01;
        p.y += w1 + w2;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.12);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float waveHeight(vec2 p) {
        // Downstream current flows +Z
        vec2 flow1 = p * 0.85 + vec2(0.0, -uTime * 0.95);
        vec2 flow2 = p * 1.95 + vec2(uTime * 0.25, -uTime * 1.45);
        vec2 flow3 = p * 4.2 + vec2(-uTime * 0.3, -uTime * 2.1);
        return vnoise(flow1) * 0.55 + vnoise(flow2) * 0.30 + vnoise(flow3) * 0.15;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 0.08;
        float hC = waveHeight(p);
        float hX = waveHeight(p + vec2(eps, 0.0));
        float hZ = waveHeight(p + vec2(0.0, eps));
        vec3 N = normalize(vec3((hC - hX) * 2.2, 1.0, (hC - hZ) * 2.2));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float NdotV = max(dot(N, V), 0.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

        // Edge shallow mask from river U coordinate
        float edgeDist = abs(vUv.x - 0.5) * 2.0; // 0 center .. 1 shore
        vec3 waterBody = mix(uDeepColor, uShallowColor, smoothstep(0.42, 0.92, edgeDist));

        // Sky reflection gradient
        vec3 R = reflect(-V, N);
        float horizonFactor = pow(1.0 - clamp(R.y, 0.0, 1.0), 2.8);
        vec3 skyRefl = mix(uSkyTop, uSkyHorizon, horizonFactor);

        // Warm sunset specular sparkle on moving ripples
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 96.0) * 1.45;
        vec3 sunSparkle = uSunColor * spec;

        // Subtle warm bridge lantern reflection near z = -4
        float bridgeDist = length(vWorldPos.xz - vec2(22.0, -4.0));
        float lanternGlow = exp(-bridgeDist * 0.14) * (0.35 + 0.65 * hC) * 0.65;
        vec3 lanternRefl = vec3(1.0, 0.62, 0.28) * lanternGlow;

        // Subtle natural dark-water shore froth & bridge pier ripples (no stark white band)
        float foamNoise = vnoise(p * 3.4 + vec2(0.0, -uTime * 1.4));
        float shoreFoam = smoothstep(0.84, 0.98, edgeDist) * smoothstep(0.58, 0.85, foamNoise) * 0.16;
        float pierFoam = exp(-abs(vWorldPos.z + 4.0) * 0.85) * smoothstep(0.55, 0.86, foamNoise) * 0.14;

        vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.82 + 0.14, 0.0, 1.0));
        col += sunSparkle * 0.75 + lanternRefl;
        col = mix(col, vec3(0.54, 0.61, 0.67), clamp(shoreFoam + pierFoam, 0.0, 0.25));

        // Exponential distance fog matching scene fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = mix(0.95, 0.25, smoothstep(0.72, 1.0, edgeDist));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'river_water';
  mesh.userData.skipGtao = true;
  mesh.receiveShadow = true;

  const update = (_elapsed: number, isDusk: boolean) => {
    if (isDusk) {
      uniforms.uSkyTop.value.setHex(0x1f2d44);
      uniforms.uSkyHorizon.value.setHex(0x4c5d75);
      uniforms.uSunDir.value.set(-0.78, 0.24, -0.58).normalize();
      uniforms.uSunColor.value.setHex(0xffb46b);
    } else {
      uniforms.uSkyTop.value.setHex(0x6e8094);
      uniforms.uSkyHorizon.value.setHex(0xa8b5c0);
      uniforms.uSunDir.value.set(0.45, 0.76, 0.42).normalize();
      uniforms.uSunColor.value.setHex(0xfff4e0);
    }
    if (scene.fog instanceof THREE.FogExp2) {
      uniforms.uFogColor.value.copy(scene.fog.color);
      uniforms.uFogDensity.value = scene.fog.density;
    }
  };

  return { mesh, update };
}
