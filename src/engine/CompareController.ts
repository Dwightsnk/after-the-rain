import * as THREE from 'three';
import type { CompareState, MaterialViewMode } from '../types';
import type { AssetManager } from './AssetManager';
import type { LightingSystem } from './LightingSystem';
import type { RendererPipeline } from './RendererPipeline';
import { WETNESS_GLOBALS } from './WetnessMaterial';

const GREYBOX_COLOR = new THREE.Color(0x9a9da3);

export class CompareController {
  public state: CompareState = {
    materialMode: 'full_pbr',
    hdriEnabled: true,
    modelsVisible: true,
    timeOfDay: 'dusk',
    wetGround: true,
    postEnabled: true,
  };

  public lastLabel = '1 · 完整写实场景';

  private assets: AssetManager;
  private lighting: LightingSystem;
  private pipeline: RendererPipeline;
  private onChange?: (toast: string, state: CompareState) => void;
  private greyAlphaMasks = new WeakMap<THREE.Texture, THREE.CanvasTexture>();

  constructor(
    assets: AssetManager,
    lighting: LightingSystem,
    pipeline: RendererPipeline,
    onChange?: (toast: string, state: CompareState) => void
  ) {
    this.assets = assets;
    this.lighting = lighting;
    this.pipeline = pipeline;
    this.onChange = onChange;
  }

  public handleKey(digit: string): string | null {
    let label: string | null = null;
    switch (digit) {
      case '1':
        // Full realistic scene: full PBR + HDRI + models + post + wet ground
        this.state.materialMode = 'full_pbr';
        this.state.hdriEnabled = true;
        this.state.modelsVisible = true;
        this.state.postEnabled = true;
        this.state.wetGround = true;
        label = '1 · 完整写实场景 (PBR + HDRI + 3D 模型 + 后期)';
        break;
      case '2':
        // Greybox: disable all PBR maps, flat mid-grey clay
        this.state.materialMode = 'greybox';
        label = '2 · 灰模模式 (关闭全部 PBR 贴图)';
        break;
      case '3':
        // BaseColor only: diffuse map only, disable normal/roughness/AO/metalness/wetness
        this.state.materialMode = 'basecolor_only';
        label = '3 · 仅基础颜色贴图 (关闭法线 / 粗糙度 / AO)';
        break;
      case '4':
        // Restore Full PBR material maps
        this.state.materialMode = 'full_pbr';
        label = '4 · 完整 PBR 材质 (BaseColor + Normal + Roughness + AO)';
        break;
      case '5':
        // Disable HDRI, use plain flat ambient/hemi light
        this.state.hdriEnabled = false;
        label = '5 · 关闭 HDRI 环境光 (普通环境光)';
        break;
      case '6':
        // Restore HDRI environment lighting
        this.state.hdriEnabled = true;
        label = '6 · 恢复 HDRI 环境光照 (Poly Haven IBL)';
        break;
      case '7':
        // Hide all downloaded Poly Haven 3D models
        this.state.modelsVisible = false;
        label = '7 · 隐藏全部 Poly Haven 3D 模型';
        break;
      case '8':
        // Restore all downloaded Poly Haven 3D models
        this.state.modelsVisible = true;
        label = '8 · 恢复全部 Poly Haven 3D 模型';
        break;
      case '9':
        // Toggle Day / Dusk
        this.state.timeOfDay = this.state.timeOfDay === 'dusk' ? 'day' : 'dusk';
        label =
          this.state.timeOfDay === 'dusk'
            ? '9 · 黄昏雨后模式 (Belfast Sunset HDRI)'
            : '9 · 白天阴天模式 (Kloofendal Overcast HDRI)';
        break;
      case '0':
        // Toggle Wet / Dry ground
        this.state.wetGround = !this.state.wetGround;
        label = this.state.wetGround ? '0 · 潮湿雨后地面与积水反光' : '0 · 干燥地面模式';
        break;
      default:
        return null;
    }

    this.lastLabel = label;
    this.apply();
    this.onChange?.(label, { ...this.state });
    return label;
  }

  public apply(): void {
    // 1. Material view mode (full_pbr / greybox / basecolor_only)
    this.applyMaterialMode(this.state.materialMode);

    // 2. HDRI & Time of day
    this.lighting.hdriEnabled = this.state.hdriEnabled;
    this.lighting.timeOfDay = this.state.timeOfDay;
    this.lighting.applyEnvironment();

    // 3. Poly Haven 3D models visibility
    for (const obj of this.assets.placedPolyHavenModels) {
      obj.visible = this.state.modelsVisible;
    }

    // 4. Wetness uniform (disable puddles in greybox/basecolor_only so comparison is crystal-clear!)
    const effectiveWet =
      this.state.wetGround && this.state.materialMode === 'full_pbr' ? 1.0 : 0.0;
    WETNESS_GLOBALS.uWetness.value = effectiveWet;

    // 5. Post processing
    this.pipeline.postEnabled = this.state.postEnabled;
  }

  /** Creates a flat white-RGB + original-Alpha mask texture so alpha-cutout foliage keeps crisp leaf silhouettes in greybox mode */
  private getGreyAlphaMask(srcTex: THREE.Texture): THREE.CanvasTexture | null {
    const cached = this.greyAlphaMasks.get(srcTex);
    if (cached) return cached;
    const img = srcTex.image as CanvasImageSource & { width?: number; height?: number };
    if (!img || !img.width || !img.height) return null;
    const w = Math.min(256, img.width);
    const h = Math.min(256, img.height);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 225;
      d[i + 1] = 225;
      d[i + 2] = 228;
    }
    ctx.putImageData(data, 0, 0);
    const out = new THREE.CanvasTexture(c);
    out.wrapS = srcTex.wrapS;
    out.wrapT = srcTex.wrapT;
    out.repeat.copy(srcTex.repeat);
    out.colorSpace = THREE.SRGBColorSpace;
    out.needsUpdate = true;
    this.greyAlphaMasks.set(srcTex, out);
    return out;
  }

  private applyMaterialMode(mode: MaterialViewMode): void {
    for (const mat of this.assets.registeredMaterials) {
      const orig = mat.userData.__origPbr;
      if (!orig) continue;

      if (mode === 'full_pbr') {
        mat.map = orig.map;
        mat.normalMap = orig.normalMap;
        mat.roughnessMap = orig.roughnessMap;
        mat.aoMap = orig.aoMap;
        mat.metalnessMap = orig.metalnessMap;
        mat.displacementMap = orig.displacementMap;
        mat.color.copy(orig.color);
        mat.roughness = orig.roughness;
        mat.metalness = orig.metalness;
        mat.normalScale.copy(orig.normalScale);
        if (orig.emissiveIntensity > 0) {
          mat.emissive.copy(orig.emissive);
          mat.emissiveIntensity = orig.emissiveIntensity;
        }
      } else if (mode === 'greybox') {
        mat.map = mat.alphaTest > 0 && orig.map ? this.getGreyAlphaMask(orig.map) : null;
        mat.normalMap = null;
        mat.roughnessMap = null;
        mat.aoMap = null;
        mat.metalnessMap = null;
        mat.displacementMap = null;
        mat.color.copy(GREYBOX_COLOR);
        mat.roughness = 0.88;
        mat.metalness = 0.0;
        if (orig.emissiveIntensity > 0) {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      } else if (mode === 'basecolor_only') {
        mat.map = orig.map;
        mat.normalMap = null;
        mat.roughnessMap = null;
        mat.aoMap = null;
        mat.metalnessMap = null;
        mat.displacementMap = null;
        mat.color.copy(orig.color);
        mat.roughness = 0.86;
        mat.metalness = 0.0;
        if (orig.emissiveIntensity > 0) {
          mat.emissive.copy(orig.emissive);
          mat.emissiveIntensity = orig.emissiveIntensity;
        }
      }
      mat.needsUpdate = true;
    }
  }
}
