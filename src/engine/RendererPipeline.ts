import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualityPreset } from '../types';

export interface QualityConfig {
  pixelRatioMax: number;
  shadowMapSize: number;
  msaaSamples: number;
  gtaoEnabled: boolean;
  gtaoSamples: number;
  gtaoResolutionScale: number;
  bloomEnabled: boolean;
  anisotropy: number;
  maxActivePointLights: number;
}

export const QUALITY_CONFIGS: Record<QualityPreset, QualityConfig> = {
  low: {
    pixelRatioMax: 1.0,
    shadowMapSize: 1024,
    msaaSamples: 0,
    gtaoEnabled: false,
    gtaoSamples: 8,
    gtaoResolutionScale: 0.5,
    bloomEnabled: false,
    anisotropy: 2,
    maxActivePointLights: 6,
  },
  medium: {
    pixelRatioMax: 1.25,
    shadowMapSize: 2048,
    msaaSamples: 2,
    gtaoEnabled: false,
    gtaoSamples: 12,
    gtaoResolutionScale: 0.5,
    bloomEnabled: true,
    anisotropy: 4,
    maxActivePointLights: 10,
  },
  high: {
    pixelRatioMax: 1.25,
    shadowMapSize: 2048,
    msaaSamples: 4,
    gtaoEnabled: true,
    gtaoSamples: 6,
    gtaoResolutionScale: 0.5,
    bloomEnabled: true,
    anisotropy: 8,
    maxActivePointLights: 14,
  },
  ultra: {
    pixelRatioMax: 2.0,
    shadowMapSize: 4096,
    msaaSamples: 4,
    gtaoEnabled: true,
    gtaoSamples: 12,
    gtaoResolutionScale: 0.65,
    bloomEnabled: true,
    anisotropy: 16,
    maxActivePointLights: 18,
  },
};

export class RendererPipeline {
  public renderer: THREE.WebGLRenderer;
  public composer!: EffectComposer;
  public renderPass!: RenderPass;
  public gtaoPass!: GTAOPass;
  public bloomPass!: UnrealBloomPass;
  public outputPass!: OutputPass;

  public currentPreset: QualityPreset = 'high';
  public postEnabled = true;

  /** Accurate main-pass 3D scene statistics captured before post-processing quads */
  public lastSceneCalls = 0;
  public lastSceneTriangles = 0;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderTarget!: THREE.WebGLRenderTarget;
  private gtaoExcludedObjects: THREE.Object3D[] = [];

  constructor(canvas: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    this.camera = camera;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });

    this.renderer.info.autoReset = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.buildComposer('high');
  }

  /** Exclude transparent sprite/smoke/halo groups from GTAO depth/normal pass so sprites never cast dark AO boxes */
  public setGtaoExcluded(objects: THREE.Object3D[]): void {
    this.gtaoExcludedObjects = objects;
  }

  private buildComposer(preset: QualityPreset): void {
    const cfg = QUALITY_CONFIGS[preset];
    const pr = Math.min(window.devicePixelRatio || 1, cfg.pixelRatioMax);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    if (this.renderTarget) this.renderTarget.dispose();
    if (this.gtaoPass) this.gtaoPass.dispose();
    if (this.bloomPass) this.bloomPass.dispose();

    const w = Math.max(1, Math.floor(window.innerWidth * pr));
    const h = Math.max(1, Math.floor(window.innerHeight * pr));

    this.renderTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: cfg.msaaSamples,
    });

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(window.innerWidth, window.innerHeight);

    this.renderPass = new RenderPass(this.scene, this.camera);
    const origRenderPassRender = this.renderPass.render.bind(this.renderPass);
    this.renderPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      renderer.info.reset();
      origRenderPassRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      this.lastSceneCalls = renderer.info.render.calls;
      this.lastSceneTriangles = renderer.info.render.triangles;
    };
    this.composer.addPass(this.renderPass);

    const gtaoW = Math.max(256, Math.floor(window.innerWidth * cfg.gtaoResolutionScale));
    const gtaoH = Math.max(256, Math.floor(window.innerHeight * cfg.gtaoResolutionScale));
    this.gtaoPass = new GTAOPass(this.scene, this.camera, gtaoW, gtaoH);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.45,
      distanceExponent: 1.8,
      thickness: 1.2,
      distanceFallOff: 0.85,
      scale: 1.0,
      samples: cfg.gtaoSamples,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 1,
      rings: 2,
      samples: 6,
    });
    this.gtaoPass.blendIntensity = 0.56;
    this.gtaoPass.enabled = cfg.gtaoEnabled;

    // Hide transparent sprite/particle FX during GTAO GBuffer normal/depth render to prevent square AO boxes
    const origGtaoRender = this.gtaoPass.render.bind(this.gtaoPass);
    this.gtaoPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      const prevVis = this.gtaoExcludedObjects.map((o) => o.visible);
      for (const o of this.gtaoExcludedObjects) o.visible = false;
      origGtaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      for (let i = 0; i < this.gtaoExcludedObjects.length; i++) {
        this.gtaoExcludedObjects[i].visible = prevVis[i];
      }
    };
    this.composer.addPass(this.gtaoPass);

    // Restrained cinematic bloom strictly for glowing windows, streetlamps & tavern hearth
    // Threshold 1.55 prevents bright HDRI horizon pixels from washing out the frame
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.16,
      0.34,
      1.55
    );
    this.bloomPass.enabled = cfg.bloomEnabled;
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public setQuality(preset: QualityPreset): QualityConfig {
    this.currentPreset = preset;
    this.buildComposer(preset);
    return QUALITY_CONFIGS[preset];
  }

  public resize(customW?: number, customH?: number, customPr?: number): void {
    const cfg = QUALITY_CONFIGS[this.currentPreset];
    const w = customW ?? window.innerWidth;
    const h = customH ?? window.innerHeight;
    const pr = customPr ?? Math.min(window.devicePixelRatio || 1, cfg.pixelRatioMax);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    if (this.gtaoPass) {
      this.gtaoPass.setSize(
        Math.max(256, Math.floor(w * cfg.gtaoResolutionScale)),
        Math.max(256, Math.floor(h * cfg.gtaoResolutionScale))
      );
    }
  }

  public render(): void {
    if (this.postEnabled) {
      this.composer.render();
    } else {
      this.renderer.info.reset();
      this.renderer.render(this.scene, this.camera);
      this.lastSceneCalls = this.renderer.info.render.calls;
      this.lastSceneTriangles = this.renderer.info.render.triangles;
    }
  }
}
