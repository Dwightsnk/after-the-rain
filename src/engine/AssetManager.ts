import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { AssetsManifest, ManifestTexture } from '../types';
import { attachWindSway, enhanceWetMaterial, type WetMaterialOptions } from './WetnessMaterial';

export interface LoadedPbrSet {
  id: string;
  meta: ManifestTexture;
  diffuse: THREE.Texture | null;
  normal: THREE.Texture | null;
  arm: THREE.Texture | null;
  displacement: THREE.Texture | null;
  realWidthM: number;
  realHeightM: number;
}

export interface LoadedModelEntry {
  id: string;
  scene: THREE.Group;
  size: THREE.Vector3;
  minY: number;
}

const FOLIAGE_MODEL_IDS = new Set([
  'fir_sapling',
  'shrub_04',
  'shrub_sorrel_01',
  'fern_02',
  'weed_plant_02',
]);

const SKIP_SHADOW_CLUTTER_IDS = new Set([
  'wine_bottles_01',
  'brass_goblets',
  'wicker_basket_01',
  'ceramic_pot',
  'planter_pot_clay',
  'wooden_bucket_01',
  'wooden_axe',
  'rusted_spade_01',
  'wooden_lantern_01',
  'weed_plant_02',
  'fern_02',
  'shrub_sorrel_01',
]);

const SKIP_GTAO_SCATTER_IDS = new Set([
  'fir_sapling',
  'shrub_04',
  'shrub_sorrel_01',
  'fern_02',
  'weed_plant_02',
  'rock_moss_set_01',
  'rock_moss_set_02',
]);

export class AssetManager {
  public manifest!: AssetsManifest;
  public hdris = new Map<string, { envMap: THREE.Texture; background: THREE.Texture }>();
  public pbrSets = new Map<string, LoadedPbrSet>();
  public models = new Map<string, LoadedModelEntry>();

  /** Registry of every PBR material created (for Keys 1-4 instant Compare Mode switching) */
  public registeredMaterials = new Set<THREE.MeshStandardMaterial>();
  /** Registry of every placed Poly Haven 3D model root (for Keys 7-8 toggle) */
  public placedPolyHavenModels: THREE.Object3D[] = [];

  private renderer: THREE.WebGLRenderer;
  private pmremGenerator: THREE.PMREMGenerator;
  private textureLoader = new THREE.TextureLoader();
  private rgbeLoader = new RGBELoader();
  private gltfLoader = new GLTFLoader();
  private maxAnisotropy: number;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }

  public setAnisotropy(aniso: number): void {
    this.maxAnisotropy = Math.min(aniso, this.renderer.capabilities.getMaxAnisotropy());
    for (const set of this.pbrSets.values()) {
      for (const t of [set.diffuse, set.normal, set.arm, set.displacement]) {
        if (t) {
          t.anisotropy = this.maxAnisotropy;
          t.needsUpdate = true;
        }
      }
    }
  }

  public async loadAll(
    onProgress: (fraction: number, label: string) => void,
    subset?: { textures?: string[]; models?: string[] }
  ): Promise<AssetsManifest> {
    onProgress(0.02, '正在读取 Poly Haven 素材清单...');
    const res = await fetch('./assets/assets-manifest.json');
    if (!res.ok) throw new Error(`Failed to load assets-manifest.json (${res.status})`);
    this.manifest = (await res.json()) as AssetsManifest;

    const hdrisToLoad = this.manifest.hdris;
    const texturesToLoad = subset?.textures
      ? this.manifest.textures.filter((t) => subset.textures!.includes(t.id))
      : this.manifest.textures;
    const modelsToLoad = subset?.models
      ? this.manifest.models.filter((m) => subset.models!.includes(m.id))
      : this.manifest.models;

    const total = hdrisToLoad.length + texturesToLoad.length + modelsToLoad.length;
    let done = 0;
    const tick = (label: string) => {
      done++;
      onProgress(0.05 + (done / Math.max(1, total)) * 0.88, label);
    };

    // 1. Load HDRIs
    for (const h of hdrisToLoad) {
      await this.loadHdri(h.id, `./${h.file}`);
      tick(`已加载 HDRI 环境光照: ${h.name}`);
    }

    // 2. Load PBR textures with controlled concurrency
    await this.runPool(texturesToLoad, 6, async (texMeta) => {
      await this.loadPbrSet(texMeta);
      tick(`已加载 PBR 材质: ${texMeta.name}`);
    });

    // 3. Load Meshopt GLB 3D models
    await this.runPool(modelsToLoad, 5, async (mdlMeta) => {
      await this.loadModel(mdlMeta.id, `./${mdlMeta.file}`);
      tick(`已加载 3D 模型: ${mdlMeta.name}`);
    });

    onProgress(0.95, '正在构建小镇建筑、地形与光照系统...');
    return this.manifest;
  }

  private async runPool<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>): Promise<void> {
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (idx < items.length) {
        const i = idx++;
        await fn(items[i]);
      }
    });
    await Promise.all(workers);
  }

  private async loadHdri(id: string, url: string): Promise<void> {
    const tex = await this.rgbeLoader.loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    const pmremRT = this.pmremGenerator.fromEquirectangular(tex);

    // Build a softly rolled-off background copy so unclipped sun-disk pixels (luminance > 50)
    // never blow out UnrealBloomPass into white glare while PMREM envMap keeps full HDR speculars!
    const srcImg = tex.image as { data: Uint16Array | Float32Array; width: number; height: number };
    const bgTex = tex.clone();
    if (srcImg?.data && (srcImg.data instanceof Uint16Array || srcImg.data instanceof Float32Array)) {
      const len = srcImg.data.length;
      const clamped = new Float32Array(len);
      const isHalf = srcImg.data instanceof Uint16Array;
      for (let i = 0; i < len; i += 4) {
        for (let c = 0; c < 3; c++) {
          const v = isHalf ? THREE.DataUtils.fromHalfFloat(srcImg.data[i + c]) : srcImg.data[i + c];
          // Soft shoulder rolling off high luminance cleanly to max 1.38 (below bloom threshold 1.55)
          clamped[i + c] = v / (1.0 + v / 1.38);
        }
        clamped[i + 3] = 1.0;
      }
      const rolledTex = new THREE.DataTexture(clamped, srcImg.width, srcImg.height, THREE.RGBAFormat, THREE.FloatType);
      rolledTex.mapping = THREE.EquirectangularReflectionMapping;
      rolledTex.colorSpace = THREE.LinearSRGBColorSpace;
      rolledTex.magFilter = THREE.LinearFilter;
      rolledTex.minFilter = THREE.LinearFilter;
      rolledTex.needsUpdate = true;
      this.hdris.set(id, { envMap: pmremRT.texture, background: rolledTex });
      tex.dispose();
      return;
    }

    this.hdris.set(id, {
      envMap: pmremRT.texture,
      background: bgTex,
    });
  }

  private loadTexture(url: string, isSRGB: boolean): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      this.textureLoader.load(
        url,
        (tex) => {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = this.maxAnisotropy;
          tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.channel = 0;
          resolve(tex);
        },
        undefined,
        reject
      );
    });
  }

  private async loadPbrSet(meta: ManifestTexture): Promise<void> {
    const [diffuse, normal, arm, displacement] = await Promise.all([
      meta.maps.diffuse ? this.loadTexture(`./${meta.maps.diffuse}`, true) : Promise.resolve(null),
      meta.maps.normal ? this.loadTexture(`./${meta.maps.normal}`, false) : Promise.resolve(null),
      meta.maps.arm ? this.loadTexture(`./${meta.maps.arm}`, false) : Promise.resolve(null),
      meta.maps.displacement ? this.loadTexture(`./${meta.maps.displacement}`, false) : Promise.resolve(null),
    ]);

    const realWidthM = Math.max(0.5, (meta.realWorldDimensionsMm?.[0] ?? 2000) / 1000);
    const realHeightM = Math.max(0.5, (meta.realWorldDimensionsMm?.[1] ?? 2000) / 1000);

    this.pbrSets.set(meta.id, {
      id: meta.id,
      meta,
      diffuse,
      normal,
      arm,
      displacement,
      realWidthM,
      realHeightM,
    });
  }

  private async loadModel(id: string, url: string): Promise<void> {
    const gltf = await this.gltfLoader.loadAsync(url);
    const root = gltf.scene;
    const isFoliage = FOLIAGE_MODEL_IDS.has(id);
    const skipShadow = SKIP_SHADOW_CLUTTER_IDS.has(id);
    const skipGtao = SKIP_GTAO_SCATTER_IDS.has(id);

    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = !skipShadow;
        mesh.receiveShadow = true;
        if (skipGtao) mesh.userData.skipGtao = true;

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            if (m.map) m.map.anisotropy = this.maxAnisotropy;
            if (m.normalMap) m.normalMap.anisotropy = this.maxAnisotropy;
            if (m.roughnessMap) m.roughnessMap.anisotropy = this.maxAnisotropy;
            if (m.aoMap) {
              m.aoMap.channel = 0;
              m.aoMapIntensity = 0.9;
            }
            if (isFoliage) {
              m.alphaTest = 0.35;
              m.side = THREE.DoubleSide;
              m.transparent = false;
              m.roughness = Math.min(0.85, m.roughness * 0.85);
              attachWindSway(m, id === 'fir_sapling' ? 0.032 : 0.048, id === 'fir_sapling' ? 1.15 : 1.85);
              mesh.userData.skipGtao = true;
            }
            this.registerMaterial(m);
          }
        }
      }
    });

    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);

    this.models.set(id, {
      id,
      scene: root,
      size,
      minY: box.min.y,
    });
  }

  public registerMaterial(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    if (!mat.userData.__origPbr) {
      mat.userData.__origPbr = {
        map: mat.map,
        normalMap: mat.normalMap,
        roughnessMap: mat.roughnessMap,
        aoMap: mat.aoMap,
        metalnessMap: mat.metalnessMap,
        displacementMap: mat.displacementMap,
        color: mat.color.clone(),
        roughness: mat.roughness,
        metalness: mat.metalness,
        emissive: mat.emissive.clone(),
        emissiveIntensity: mat.emissiveIntensity,
        normalScale: mat.normalScale.clone(),
      };
    }
    this.registeredMaterials.add(mat);
    return mat;
  }

  /**
   * Creates a physically calibrated PBR MeshStandardMaterial from a downloaded Poly Haven texture set.
   * UV repeat is automatically scaled to real-world meters unless overridden.
   */
  public createPbrMaterial(
    textureId: string,
    opts: {
      repeatX?: number;
      repeatY?: number;
      /** Provide surface size in meters to auto-compute true real-world repeat */
      worldSize?: [number, number];
      color?: THREE.ColorRepresentation;
      roughness?: number;
      metalness?: number;
      normalScale?: number;
      aoIntensity?: number;
      displacementScale?: number;
      wet?: WetMaterialOptions;
      side?: THREE.Side;
      envMapIntensity?: number;
    } = {}
  ): THREE.MeshStandardMaterial {
    const set = this.pbrSets.get(textureId);
    if (!set) {
      throw new Error(`PBR texture set "${textureId}" not loaded`);
    }

    const repX = opts.repeatX ?? (opts.worldSize ? opts.worldSize[0] / set.realWidthM : 1);
    const repY = opts.repeatY ?? (opts.worldSize ? opts.worldSize[1] / set.realHeightM : 1);

    const cloneTex = (t: THREE.Texture | null) => {
      if (!t) return null;
      if (Math.abs(repX - 1) < 0.001 && Math.abs(repY - 1) < 0.001) return t;
      const c = t.clone();
      c.repeat.set(repX, repY);
      c.needsUpdate = true;
      return c;
    };

    const map = cloneTex(set.diffuse);
    const normalMap = cloneTex(set.normal);
    const armMap = cloneTex(set.arm);
    const dispMap = opts.displacementScale ? cloneTex(set.displacement) : null;

    const isMetallic = textureId === 'rust_coarse_01';

    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 1.0, opts.normalScale ?? 1.0),
      aoMap: armMap,
      aoMapIntensity: opts.aoIntensity ?? 0.9,
      roughnessMap: armMap,
      roughness: opts.roughness ?? 1.0,
      metalnessMap: isMetallic ? armMap : null,
      metalness: opts.metalness ?? (isMetallic ? 0.85 : 0.02),
      displacementMap: dispMap,
      displacementScale: opts.displacementScale ?? 0,
      color: opts.color !== undefined ? new THREE.Color(opts.color) : new THREE.Color(0xffffff),
      side: opts.side ?? THREE.FrontSide,
      envMapIntensity: opts.envMapIntensity ?? 1.0,
    });

    if (opts.wet) {
      enhanceWetMaterial(mat, opts.wet);
    }

    return this.registerMaterial(mat);
  }

  /**
   * Instantiates a loaded Poly Haven 3D model, grounded so its bottom rests at y=0,
   * and registers it for Compare Mode Keys 7/8 toggling.
   */
  public instantiateModel(
    modelId: string,
    opts: {
      position?: [number, number, number];
      rotationY?: number;
      rotationX?: number;
      rotationZ?: number;
      scale?: number | [number, number, number];
      castShadow?: boolean;
      receiveShadow?: boolean;
      groundOffset?: number;
      childIndex?: number; // For multi-object packs (rock_moss_set_01, fern_02, shrub_04, fir_sapling)
    } = {}
  ): THREE.Group {
    const entry = this.models.get(modelId);
    if (!entry) {
      throw new Error(`3D model "${modelId}" not loaded`);
    }

    const wrapper = new THREE.Group();
    wrapper.name = `ph_${modelId}`;
    wrapper.userData.isPolyHavenModel = true;
    wrapper.userData.modelId = modelId;

    let content: THREE.Object3D;
    if (opts.childIndex !== undefined && entry.scene.children.length > 1) {
      const idx = Math.abs(opts.childIndex) % entry.scene.children.length;
      const chosen = entry.scene.children[idx].clone(true);
      chosen.position.set(0, 0, 0);
      chosen.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(chosen);
      const center = new THREE.Vector3();
      b.getCenter(center);
      chosen.position.set(-center.x, -b.min.y, -center.z);
      content = chosen;
    } else {
      const cloned = entry.scene.clone(true);
      cloned.position.y = -entry.minY;
      content = cloned;
    }

    if (opts.castShadow !== undefined || opts.receiveShadow !== undefined) {
      content.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          if (opts.castShadow !== undefined) o.castShadow = opts.castShadow;
          if (opts.receiveShadow !== undefined) o.receiveShadow = opts.receiveShadow;
        }
      });
    }

    wrapper.add(content);

    if (opts.scale !== undefined) {
      if (typeof opts.scale === 'number') wrapper.scale.setScalar(opts.scale);
      else wrapper.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    }
    if (opts.rotationX) wrapper.rotation.x = opts.rotationX;
    if (opts.rotationY) wrapper.rotation.y = opts.rotationY;
    if (opts.rotationZ) wrapper.rotation.z = opts.rotationZ;
    if (opts.position) {
      wrapper.position.set(
        opts.position[0],
        opts.position[1] + (opts.groundOffset ?? 0),
        opts.position[2]
      );
    }

    this.placedPolyHavenModels.push(wrapper);
    return wrapper;
  }

  /**
   * Builds a GPU-instanced mesh from a single-mesh (or sub-child) Poly Haven model for high-count foliage/rocks!
   * Registers the InstancedMesh so Keys 7/8 hide/restore it cleanly.
   */
  public createInstancedModel(
    modelId: string,
    transforms: Array<{ pos: [number, number, number]; rotY: number; scale: number; tiltX?: number; tiltZ?: number }>,
    opts: { childIndex?: number; castShadow?: boolean; receiveShadow?: boolean } = {}
  ): THREE.Group {
    const entry = this.models.get(modelId);
    if (!entry) throw new Error(`3D model "${modelId}" not loaded`);

    const group = new THREE.Group();
    group.name = `ph_inst_${modelId}`;
    group.userData.isPolyHavenModel = true;

    let sourceRoot: THREE.Object3D = entry.scene;
    let recenter = new THREE.Vector3(0, -entry.minY, 0);

    if (opts.childIndex !== undefined && entry.scene.children.length > 1) {
      const idx = Math.abs(opts.childIndex) % entry.scene.children.length;
      sourceRoot = entry.scene.children[idx];
      sourceRoot.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(sourceRoot);
      const c = new THREE.Vector3();
      b.getCenter(c);
      recenter.set(-c.x, -b.min.y, -c.z);
    }

    const meshes: THREE.Mesh[] = [];
    sourceRoot.updateMatrixWorld(true);
    // Compute exact world-space bounding box of sourceRoot so every instanced rock/tree/shrub is grounded at y=0 and centered!
    const srcBox = new THREE.Box3().setFromObject(sourceRoot);
    const srcCenter = new THREE.Vector3();
    srcBox.getCenter(srcCenter);
    recenter.set(-srcCenter.x, -srcBox.min.y, -srcCenter.z);

    sourceRoot.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });

    const dummy = new THREE.Object3D();
    const localOffset = new THREE.Matrix4();
    const recenterMat = new THREE.Matrix4().makeTranslation(recenter.x, recenter.y, recenter.z);
    const finalMat = new THREE.Matrix4();

    for (const srcMesh of meshes) {
      // Map mesh directly into grounded world-centered space (fixes floating offset from quantized glTF child nodes!)
      localOffset.multiplyMatrices(recenterMat, srcMesh.matrixWorld);

      const inst = new THREE.InstancedMesh(srcMesh.geometry, srcMesh.material, transforms.length);
      inst.castShadow = opts.castShadow ?? true;
      inst.receiveShadow = opts.receiveShadow ?? true;
      if (srcMesh.userData.skipGtao) inst.userData.skipGtao = true;

      for (let i = 0; i < transforms.length; i++) {
        const t = transforms[i];
        dummy.position.set(t.pos[0], t.pos[1], t.pos[2]);
        dummy.rotation.set(t.tiltX ?? 0, t.rotY, t.tiltZ ?? 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        finalMat.multiplyMatrices(dummy.matrix, localOffset);
        inst.setMatrixAt(i, finalMat);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    }

    this.placedPolyHavenModels.push(group);
    return group;
  }

  public dispose(): void {
    this.pmremGenerator.dispose();
  }
}
