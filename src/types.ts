import * as THREE from 'three';

export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export type SurfaceType = 'stone' | 'puddle' | 'wood' | 'grass' | 'mud' | 'gravel';

export type TimeOfDay = 'dusk' | 'day';

export type MaterialViewMode = 'full_pbr' | 'greybox' | 'basecolor_only';

export interface CompareState {
  materialMode: MaterialViewMode;
  hdriEnabled: boolean;
  modelsVisible: boolean;
  timeOfDay: TimeOfDay;
  wetGround: boolean;
  postEnabled: boolean;
}

export interface ManifestHdri {
  id: string;
  name: string;
  type: 'hdri';
  source: string;
  url: string;
  license: string;
  authors: string[];
  resolution: string;
  role: string;
  usageLocations: string[];
  preview: string;
  file: string;
  fileSizeBytes: number;
}

export interface ManifestTexture {
  id: string;
  name: string;
  type: 'texture';
  source: string;
  url: string;
  license: string;
  authors: string[];
  categories: string[];
  resolution: string;
  realWorldDimensionsMm: [number, number];
  role: string;
  usageLocations: string[];
  preview: string;
  maps: {
    diffuse?: string;
    normal?: string;
    arm?: string;
    displacement?: string;
  };
  fileSizeBytes: number;
}

export interface ManifestModel {
  id: string;
  name: string;
  type: 'model';
  source: string;
  url: string;
  license: string;
  authors: string[];
  categories: string[];
  resolution: string;
  sourcePolycount: number;
  role: string;
  usageLocations: string[];
  preview: string;
  file: string;
  fileSizeBytes: number;
  compression: string;
}

export interface AssetsManifest {
  project: string;
  generatedAt: string;
  sourceAttribution: string;
  counts: {
    hdris: number;
    textures: number;
    models: number;
  };
  totalAssetsSizeMB: number;
  hdris: ManifestHdri[];
  textures: ManifestTexture[];
  models: ManifestModel[];
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export interface OrientedBoxCollider {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  minY: number;
  maxY: number;
  angle: number; // rotation around Y in radians
  label?: string;
}

export interface WalkableSurface {
  /** Returns surface Y if (x, z) is on this elevated walkable surface (bridge, steps, tavern floor, overlook terrace), else null */
  sampleHeight: (x: number, z: number) => number | null;
  surfaceType: SurfaceType;
  label?: string;
}

export interface Interactable {
  id: string;
  position: THREE.Vector3;
  radius: number;
  getPrompt: () => string;
  onInteract: () => string | void;
}

export interface CameraBookmark {
  id: string;
  label: string;
  position: [number, number, number];
  lookAt: [number, number, number];
}

export interface ZoneDef {
  id: string;
  name: string;
  subtitle: string;
  center: [number, number];
  radius: number;
}
