import * as THREE from 'three';
import type { TimeOfDay } from '../types';
import type { AssetManager } from './AssetManager';

export interface ManagedLanternLight {
  light: THREE.PointLight;
  baseIntensity: number;
  position: THREE.Vector3;
  flickerPhase: number;
  flickerAmp: number;
  isInterior?: boolean;
  enabled: boolean;
}

export class LightingSystem {
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public fallbackAmbient: THREE.AmbientLight;
  public fog: THREE.FogExp2;

  public timeOfDay: TimeOfDay = 'dusk';
  public hdriEnabled = true;

  public lanterns: ManagedLanternLight[] = [];
  public emissiveWindows: THREE.MeshStandardMaterial[] = [];

  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private assets: AssetManager;
  private maxActiveLights = 14;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, assets: AssetManager) {
    this.scene = scene;
    this.renderer = renderer;
    this.assets = assets;

    // Low golden-hour sun peeking under clearing rain clouds
    this.sunLight = new THREE.DirectionalLight(0xffb570, 2.35);
    this.sunLight.position.set(-68, 25, -48);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 210;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle atmospheric sky/ground fill (boosted when HDRI is turned off via Key 5)
    this.hemiLight = new THREE.HemisphereLight(0x6e85a6, 0x2a241e, 0.32);
    this.scene.add(this.hemiLight);

    this.fallbackAmbient = new THREE.AmbientLight(0x8899b0, 0.0);
    this.scene.add(this.fallbackAmbient);

    // Soft post-rain valley mist
    this.fog = new THREE.FogExp2(0x465162, 0.0062);
    this.scene.fog = this.fog;

    this.applyEnvironment();
  }

  public setShadowMapSize(size: number): void {
    if (this.sunLight.shadow.mapSize.width !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public setMaxActiveLights(n: number): void {
    this.maxActiveLights = n;
  }

  public registerLanternLight(
    position: THREE.Vector3,
    opts: {
      color?: number;
      intensity?: number;
      distance?: number;
      decay?: number;
      flickerAmp?: number;
      isInterior?: boolean;
      castShadow?: boolean;
    } = {}
  ): ManagedLanternLight {
    const light = new THREE.PointLight(
      opts.color ?? 0xffa44c,
      opts.intensity ?? 9.0,
      opts.distance ?? 15.0,
      opts.decay ?? 1.85
    );
    light.position.copy(position);
    if (opts.castShadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      light.shadow.bias = -0.001;
    }
    this.scene.add(light);

    const entry: ManagedLanternLight = {
      light,
      baseIntensity: opts.intensity ?? 9.0,
      position: position.clone(),
      flickerPhase: Math.random() * Math.PI * 2,
      flickerAmp: opts.flickerAmp ?? 0.08,
      isInterior: opts.isInterior ?? false,
      enabled: true,
    };
    this.lanterns.push(entry);
    return entry;
  }

  public setTimeOfDay(mode: TimeOfDay): void {
    this.timeOfDay = mode;
    this.applyEnvironment();
  }

  public setHdriEnabled(enabled: boolean): void {
    this.hdriEnabled = enabled;
    this.applyEnvironment();
  }

  public applyEnvironment(): void {
    const isDusk = this.timeOfDay === 'dusk';
    const hdriId = isDusk ? 'belfast_sunset_puresky' : 'kloofendal_overcast_puresky';
    const hdri = this.assets.hdris.get(hdriId);

    if (this.hdriEnabled && hdri) {
      this.scene.environment = hdri.envMap;
      this.scene.background = hdri.background;
      this.scene.backgroundBlurriness = isDusk ? 0.008 : 0.012;
      // Background HDRI is softly shoulder-clamped in AssetManager so sky clouds & golden sunset stay rich
      this.scene.backgroundIntensity = isDusk ? 0.92 : 0.96;
      this.scene.environmentIntensity = isDusk ? 0.72 : 0.95;
      // Rotate dusk HDRI so the dramatic clearing storm cloudbank & golden sunset glow sit behind the valley (-Z)
      this.scene.backgroundRotation.set(0, isDusk ? 1.15 : 0.8, 0);
      this.scene.environmentRotation.set(0, isDusk ? 1.15 : 0.8, 0);

      this.hemiLight.intensity = isDusk ? 0.22 : 0.32;
      this.fallbackAmbient.intensity = 0.0;
    } else {
      // Key 5: Disable HDRI, use plain flat sky color + basic Ambient/Hemisphere fill
      this.scene.environment = null;
      this.scene.background = new THREE.Color(isDusk ? 0x2d3544 : 0x9aa6b5);
      this.hemiLight.intensity = isDusk ? 0.68 : 1.1;
      this.fallbackAmbient.intensity = isDusk ? 0.36 : 0.52;
    }

    if (isDusk) {
      // Golden low sunset raking light vs cool damp slate-blue twilight shadows
      this.sunLight.color.setHex(0xffa459);
      this.sunLight.intensity = 1.95;
      this.sunLight.position.set(-68, 20, -44);
      this.hemiLight.color.setHex(0x5c759c);
      this.hemiLight.groundColor.setHex(0x221c17);
      this.fog.color.setHex(0x364152);
      this.fog.density = 0.0068;
      this.renderer.toneMappingExposure = 0.96;
    } else {
      // Soft overcast European afternoon daylight
      this.sunLight.color.setHex(0xfff1dc);
      this.sunLight.intensity = 2.45;
      this.sunLight.position.set(42, 68, 36);
      this.hemiLight.color.setHex(0xb8c8d8);
      this.hemiLight.groundColor.setHex(0x464840);
      this.fog.color.setHex(0x9ca9b5);
      this.fog.density = 0.0046;
      this.renderer.toneMappingExposure = 0.94;
    }

    // Warm glowing cottage windows are vibrant at dusk, softly subdued during daytime
    for (const mat of this.emissiveWindows) {
      mat.emissiveIntensity = isDusk ? (mat.userData.baseEmissive ?? 2.3) : 0.35;
    }
  }

  /**
   * Updates shadow frustum centering near player + prioritizes closest warm point lights + subtle fire/lantern flicker
   */
  public update(elapsed: number, cameraPos: THREE.Vector3): void {
    // Keep directional shadow frustum tightly focused around the player for crisp contact shadows
    const snap = 2.0;
    const tx = Math.round(cameraPos.x / snap) * snap;
    const tz = Math.round(cameraPos.z / snap) * snap;
    const sunDir = this.timeOfDay === 'dusk' ? new THREE.Vector3(-68, 22, -52) : new THREE.Vector3(42, 68, 36);
    this.sunLight.target.position.set(tx, 2, tz);
    this.sunLight.position.set(tx + sunDir.x, 2 + sunDir.y, tz + sunDir.z);

    // Distance-cull & animate lantern/hearth lights within GPU budget
    const duskMul = this.timeOfDay === 'dusk' ? 1.0 : 0.22;

    const scored = this.lanterns.map((item) => ({
      item,
      distSq: item.position.distanceToSquared(cameraPos),
    }));
    scored.sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < scored.length; i++) {
      const { item, distSq } = scored[i];
      const withinBudget = i < this.maxActiveLights && distSq < 48 * 48 && item.enabled;
      if (!withinBudget) {
        item.light.intensity = 0;
        item.light.visible = false;
        continue;
      }
      item.light.visible = true;
      const distFade = 1.0 - THREE.MathUtils.smoothstep(Math.sqrt(distSq), 32, 46);
      const flick =
        1.0 +
        Math.sin(elapsed * 6.5 + item.flickerPhase) * item.flickerAmp * 0.6 +
        Math.sin(elapsed * 14.2 + item.flickerPhase * 2.3) * item.flickerAmp * 0.4;
      const envScale = item.isInterior ? 1.0 : duskMul;
      item.light.intensity = item.baseIntensity * envScale * distFade * flick;
    }
  }
}
