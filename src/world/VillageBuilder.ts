import * as THREE from 'three';
import type { AssetManager } from '../engine/AssetManager';
import type { LightingSystem } from '../engine/LightingSystem';
import type { SpatialAudioEngine } from '../audio/SpatialAudioEngine';
import type { CameraBookmark, Interactable, OrientedBoxCollider, WalkableSurface, ZoneDef } from '../types';
import { ArchitectureBuilder, type HouseSpec } from './ArchitectureBuilder';
import { AtmosphereFX } from './AtmosphereFX';
import { buildTerrain, getRiverCenterX, getTerrainHeight } from './Terrain';
import { TreeBuilder } from './TreeBuilder';
import { buildVillageLandmarks } from './VillageLandmarks';
import { buildRiverWater } from './WaterSystem';

export interface BuiltWorld {
  root: THREE.Group;
  colliders: OrientedBoxCollider[];
  walkableSurfaces: WalkableSurface[];
  interactables: Interactable[];
  fx: AtmosphereFX;
  updateWater: (elapsed: number, isDusk: boolean) => void;
  bookmarks: CameraBookmark[];
  zones: ZoneDef[];
  spawnPos: [number, number, number];
  spawnLookAt: [number, number, number];
}

export const PROTOTYPE_BOOKMARKS: CameraBookmark[] = [
  {
    id: 'proto_hero',
    label: '样板主视角',
    position: [1.8, 0, 10.6],
    lookAt: [-0.8, 2.4, -3.5],
  },
  {
    id: 'proto_closeup',
    label: '路面与道具近景',
    position: [0.4, 0, 4.8],
    lookAt: [-4.2, 1.0, -0.5],
  },
  {
    id: 'proto_street',
    label: '街道纵深',
    position: [-0.6, 0, -9.8],
    lookAt: [0.2, 2.2, 2.0],
  },
];

export const VILLAGE_BOOKMARKS: CameraBookmark[] = [
  {
    id: 'entrance',
    label: '入口',
    position: [-1.2, 1.5, 45.5],
    lookAt: [-1.2, 3.6, 18.0],
  },
  {
    id: 'square',
    label: '广场',
    position: [-6.5, 0.05, 11.2],
    lookAt: [1.5, 2.4, -4.5],
  },
  {
    id: 'alley',
    label: '街巷',
    position: [-16.8, 0.45, 4.4],
    lookAt: [-27.5, 2.6, 2.2],
  },
  {
    id: 'bridge',
    label: '石桥',
    position: [13.2, 0.1, -0.8],
    lookAt: [22.5, 1.1, -4.5],
  },
  {
    id: 'tavern',
    label: '酒馆',
    position: [6.4, 0.95, -15.4],
    lookAt: [6.2, 1.85, -20.6],
  },
  {
    id: 'overlook',
    label: '观景台',
    position: [-3.8, 8.48, -42.5],
    lookAt: [1.5, 1.8, -2.0],
  },
];

export const VILLAGE_ZONES: ZoneDef[] = [
  { id: 'entrance', name: '小镇入口', subtitle: '南谷石门', center: [-1.5, 40], radius: 14 },
  { id: 'square', name: '中央广场', subtitle: '古井与市集', center: [0, 0], radius: 14.5 },
  { id: 'alley', name: '西侧街巷', subtitle: '雨后窄巷', center: [-23, 2], radius: 14 },
  { id: 'bridge', name: '东河石桥', subtitle: '溪流与古桥', center: [21, -4], radius: 13 },
  { id: 'tavern', name: '雨后酒馆', subtitle: 'The Rain & Crown', center: [7.5, -18.2], radius: 7.2 },
  { id: 'overlook', name: '北坡观景台', subtitle: '山谷全景', center: [-4, -43], radius: 10 },
];

/**
 * PHASE 2/3 VERTICAL SLICE: 20m x 20m High-Craft Prototype Street Block.
 * Focused composition: 1 hero half-timbered medieval house + wet cobblestone lane + flanking stone wall
 * + Poly Haven props, streetlamps, mossy rocks, ferns, shrubs, conifers, broadleaf tree, smoke & drips.
 */
export function buildPrototypeBlock(
  assets: AssetManager,
  lighting: LightingSystem,
  audio: SpatialAudioEngine
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'prototype_block_20x20';

  const terrain = buildTerrain(assets, true);
  root.add(terrain.group);

  const arch = new ArchitectureBuilder(assets, lighting);
  const trees = new TreeBuilder(assets);
  const fx = new AtmosphereFX(18);
  root.add(fx.group);

  const colliders: OrientedBoxCollider[] = [];
  const walkableSurfaces: WalkableSurface[] = [...terrain.walkableSurfaces];
  const interactables: Interactable[] = [];

  // 1. Hero Medieval Half-Timbered House on West side of wet cobblestone street
  const heroHouse = arch.buildMedievalHouse({
    id: 'proto_hero',
    x: -7.4,
    z: -1.6,
    groundY: getTerrainHeight(-7.4, -1.6, true),
    rotationY: Math.PI * 0.48,
    width: 8.6,
    depth: 6.4,
    groundFloorH: 3.1,
    upperFloorH: 2.75,
    roofPitchH: 3.1,
    lowerMatId: 'castle_wall_varriation',
    plasterMatId: 'medieval_wall_01',
    plasterTint: 0xd4cbb9,
    roofMatId: 'ceramic_roof_01',
    hasDormer: true,
    hasChimney: true,
    hasAwning: true,
    litWindows: true,
    useCastleDoor: true,
  });
  root.add(heroHouse.group);
  colliders.push(...heroHouse.colliders);
  heroHouse.chimneyTops.forEach((p) => fx.addChimneySmoke(p, 8));
  heroHouse.eavesDripPoints.forEach((p) => {
    const gy = getTerrainHeight(p.x, p.z, true);
    fx.addEaveDrip(p, gy);
    audio.addSpatialSource('drip', new THREE.Vector3(p.x, gy + 0.5, p.z), { refDistance: 2, volume: 0.45 });
  });

  // 2. Second Flanking Medieval Cottage curving across the far bend of the wet cobblestone lane!
  const bendCottage = arch.buildMedievalHouse({
    id: 'proto_bend',
    x: 6.4,
    z: -10.8,
    groundY: getTerrainHeight(6.4, -10.8, true),
    rotationY: -0.62,
    width: 7.4,
    depth: 5.8,
    groundFloorH: 2.85,
    upperFloorH: 2.5,
    roofPitchH: 2.9,
    lowerMatId: 'old_stone_wall',
    plasterMatId: 'medieval_wall_01',
    plasterTint: 0xc9c0b0,
    roofMatId: 'ceramic_roof_01',
    hasDormer: false,
    hasChimney: true,
    hasAwning: false,
    litWindows: true,
  });
  root.add(bendCottage.group);
  colliders.push(...bendCottage.colliders);
  bendCottage.chimneyTops.forEach((p) => fx.addChimneySmoke(p, 7));

  // Flanking Mossy Stone Garden Wall on East side for intimate medieval lane enclosure
  const wallMat = assets.createPbrMaterial('old_stone_wall', {
    worldSize: [11, 2.0],
    wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.56 },
  });
  const capMat = assets.createPbrMaterial('castle_wall_varriation', {
    worldSize: [11, 0.6],
    wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.4 },
  });
  const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.85, 11.5), wallMat);
  eastWall.position.set(5.8, 0.85, 1.5);
  eastWall.rotation.y = -0.08;
  eastWall.castShadow = true;
  eastWall.receiveShadow = true;
  root.add(eastWall);

  const eastCap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.15, 11.7), capMat);
  eastCap.position.set(5.8, 1.8, 1.5);
  eastCap.rotation.y = -0.08;
  eastCap.castShadow = true;
  root.add(eastCap);

  // 3. Curated Poly Haven 3D Models composing rich lived-in storytelling!
  const place = (
    id: string,
    x: number,
    z: number,
    opts: { rotY?: number; scale?: number; yOff?: number; childIndex?: number } = {}
  ) => {
    if (!assets.models.has(id)) return;
    const y = getTerrainHeight(x, z, true) + (opts.yOff ?? 0);
    root.add(
      assets.instantiateModel(id, {
        position: [x, y, z],
        rotationY: opts.rotY ?? 0,
        scale: opts.scale ?? 1.0,
        childIndex: opts.childIndex,
      })
    );
  };

  // Streetlamp casting warm amber reflection onto wet cobblestone puddle!
  place('street_lamp_01', 3.4, 3.2, { rotY: -0.6, scale: 0.84 });
  const lampPos = new THREE.Vector3(3.4, getTerrainHeight(3.4, 3.2, true) + 3.45, 3.2);
  lighting.registerLanternLight(lampPos, { color: 0xffa650, intensity: 16.0, distance: 20 });
  fx.addLanternHalo(lampPos, 1.4);

  // Wall lantern mounted beside hero house doorway
  place('street_lamp_02', -3.95, -0.1, { rotY: Math.PI * 0.48, scale: 1.05, yOff: 2.75 });
  const wallLampPos = new THREE.Vector3(-3.65, getTerrainHeight(-3.95, -0.1, true) + 3.05, -0.1);
  lighting.registerLanternLight(wallLampPos, { color: 0xffaa56, intensity: 12.0, distance: 16 });
  fx.addLanternHalo(wallLampPos, 1.15);

  // Barrels, crates, bench, planter, pots, bucket, ladder, woodpile stump + axe!
  place('wine_barrel_01', -3.6, 2.2, { rotY: 0.4, scale: 1.02 });
  place('wine_barrel_01', -3.9, 3.1, { rotY: 1.9, scale: 0.96 });
  place('wooden_crate_01', -3.5, 4.3, { rotY: 0.2, scale: 0.92 });
  place('wooden_crate_02', -3.9, 5.2, { rotY: -0.35, scale: 0.88 });
  place('painted_wooden_bench', 4.3, -1.8, { rotY: -Math.PI * 0.52, scale: 1.02 });
  place('planter_box_01', -3.7, -4.1, { rotY: Math.PI * 0.48, scale: 1.0 });
  place('planter_pot_clay', -3.4, -3.2, { scale: 1.05 });
  place('ceramic_pot', -3.2, 1.5, { scale: 1.15 });
  place('wooden_bucket_01', -3.1, 2.7, { scale: 1.0 });
  place('wooden_ladder', -3.95, -5.4, { rotY: Math.PI * 0.48, scale: 1.05 });
  place('wicker_basket_01', -2.9, 4.1, { rotY: 0.6, scale: 0.95 });
  place('tree_stump_01', 4.1, 5.6, { scale: 0.78 });
  place('wooden_axe', 4.1, 5.6, { yOff: 0.62, rotY: 0.8, scale: 1.05 });
  place('rusted_spade_01', 4.75, 4.2, { rotY: -0.9, scale: 1.0 });
  place('wooden_lantern_01', 4.3, -1.45, { yOff: 0.48, scale: 0.95 });

  // Natural mossy rocks, ferns, shrubs, roadside weeds & conifers framing the block!
  place('rock_moss_set_01', 4.4, 7.6, { rotY: 0.5, scale: 1.2, childIndex: 0 });
  place('rock_moss_set_01', -5.4, 7.4, { rotY: 2.1, scale: 1.35, childIndex: 2 });
  place('rock_07', 6.8, -5.8, { rotY: 1.1, scale: 1.25 });

  const fernSpots: Array<[number, number, number]> = [
    [4.4, 1.4, 1.25],
    [4.6, 2.6, 1.1],
    [4.3, -4.6, 1.3],
    [-4.1, 6.2, 1.2],
    [-4.3, -6.5, 1.3],
    [4.7, 6.6, 1.15],
  ];
  fernSpots.forEach(([fxp, fzp, sc], i) => place('fern_02', fxp, fzp, { rotY: i * 1.3, scale: sc, childIndex: i }));

  const weedSpots: Array<[number, number, number]> = [
    [-3.8, 0.8, 1.1],
    [-3.7, -2.5, 1.0],
    [4.6, 0.4, 1.2],
    [4.5, -3.2, 1.1],
    [-3.6, 5.9, 1.15],
  ];
  weedSpots.forEach(([wx, wz, sc], i) => place('weed_plant_02', wx, wz, { rotY: i * 1.8, scale: sc, childIndex: i }));

  place('shrub_04', 5.2, -7.8, { scale: 1.25, childIndex: 0 });
  place('shrub_04', -5.8, 8.2, { scale: 1.3, childIndex: 2 });
  place('shrub_sorrel_01', -3.7, -4.1, { yOff: 0.46, scale: 1.15, childIndex: 0 });
  place('shrub_sorrel_01', 4.6, -0.2, { scale: 1.1, childIndex: 1 });

  // Mountain Fir Conifers (real Poly Haven fir_sapling) & Broadleaf Oak framing background ridge!
  place('fir_sapling', -9.2, -9.8, { rotY: 0.4, scale: 4.5, childIndex: 0 });
  place('fir_sapling', -3.6, -18.5, { rotY: 1.1, scale: 5.4, childIndex: 1 });
  place('fir_sapling', 0.8, -21.0, { rotY: 2.3, scale: 6.2, childIndex: 0 });
  place('fir_sapling', -7.2, -22.5, { rotY: 0.9, scale: 5.8, childIndex: 2 });
  place('fir_sapling', 5.2, -20.5, { rotY: 1.8, scale: 5.5, childIndex: 1 });
  place('fir_sapling', 9.2, 5.2, { rotY: 2.9, scale: 4.2, childIndex: 2 });

  const oak1 = trees.buildBroadleafTree(11, 1.15);
  oak1.position.set(7.6, getTerrainHeight(7.6, -2.4, true), -2.4);
  root.add(oak1);

  const oak2 = trees.buildBroadleafTree(29, 1.05);
  oak2.position.set(-1.8, getTerrainHeight(-1.8, -16.2, true), -16.2);
  root.add(oak2);

  return {
    root,
    colliders,
    walkableSurfaces,
    interactables,
    fx,
    updateWater: () => {},
    bookmarks: PROTOTYPE_BOOKMARKS,
    zones: [{ id: 'proto', name: '样板街区', subtitle: '20m × 20m Vertical Slice', center: [0, 0], radius: 20 }],
    spawnPos: PROTOTYPE_BOOKMARKS[0].position,
    spawnLookAt: PROTOTYPE_BOOKMARKS[0].lookAt,
  };
}

/**
 * PHASE 4 FULL 120m x 120m MEDIEVAL EUROPEAN MOUNTAIN VILLAGE ("After the Rain — 雨后小镇").
 * Organic winding streets connecting all 6 zones:
 * 1. Town Entrance (Stone Archway, Signpost, Mountain Pass)
 * 2. Central Square (Stone Well, Market Stalls, Irregular Mossy Flagstones, Multi-Story Townhouses)
 * 3. Narrow Alleys (Winding Cobblestone Lanes, Jettied Cottages, Wall Lanterns, Ladders, Planters, Weeds)
 * 4. River & Stone Bridge (Animated Mountain Stream, Walkable Arched Stone Bridge, Boulders, Ferns)
 * 5. Enterable Tavern ("The Rain & Crown" — Hearth, Oak Beams, Tables/Chairs/Barrels, Warm Interior Contrast)
 * 6. Hillside & Overlook Terrace (Curved Stone Steps climbing +8.4m to Panoramic Village & Alpine Vista!)
 */
export function buildFullVillage(
  scene: THREE.Scene,
  assets: AssetManager,
  lighting: LightingSystem,
  audio: SpatialAudioEngine
): BuiltWorld {
  const root = new THREE.Group();
  root.name = 'after_the_rain_village';

  const terrain = buildTerrain(assets, false);
  root.add(terrain.group);

  const water = buildRiverWater(scene);
  root.add(water.mesh);

  const arch = new ArchitectureBuilder(assets, lighting);
  const trees = new TreeBuilder(assets);
  const fx = new AtmosphereFX(56);
  root.add(fx.group);

  const colliders: OrientedBoxCollider[] = [];
  const walkableSurfaces: WalkableSurface[] = [...terrain.walkableSurfaces];
  const interactables: Interactable[] = [];

  // 1. Hero Landmarks (Gate Archway, Signpost, Central Well, 3 Market Stalls, Walkable Stone Bridge, Alley Walls)
  const landmarks = buildVillageLandmarks(assets, lighting, fx);
  root.add(landmarks.group);
  colliders.push(...landmarks.colliders);
  walkableSurfaces.push(...landmarks.walkableSurfaces);
  interactables.push(...landmarks.interactables);

  // 2. Enterable Hero Tavern ("The Rain & Crown") overlooking Central Square & River Bridge!
  const tavernX = 7.5;
  const tavernZ = -18.2;
  const tavern = arch.buildEnterableTavern(tavernX, tavernZ, getTerrainHeight(tavernX, tavernZ), -0.34);
  root.add(tavern.group);
  colliders.push(...tavern.colliders);
  walkableSurfaces.push(...tavern.walkableSurfaces);
  interactables.push(...tavern.interactables);
  tavern.chimneyTops.forEach((p) => fx.addChimneySmoke(p, 9));
  tavern.eavesDripPoints.forEach((p) => {
    const gy = getTerrainHeight(p.x, p.z);
    fx.addEaveDrip(p, gy);
    audio.addSpatialSource('drip', new THREE.Vector3(p.x, gy + 0.6, p.z), { refDistance: 2.5, volume: 0.45 });
  });
  fx.collectFlames(tavern.group);
  audio.addSpatialSource('hearth', new THREE.Vector3(tavernX - 2.6, getTerrainHeight(tavernX, tavernZ) + 1.1, tavernZ - 2.4), {
    refDistance: 2.2,
    maxDistance: 18,
    volume: 0.72,
  });

  // 3. Twelve Varied Medieval Half-Timbered Houses arranged organically around Square, Alleys, Entrance & Riverbank
  const houseSpecs: Omit<HouseSpec, 'groundY'>[] = [
    // Central Square West & South-West Guildhouses
    {
      id: 'sq_west_guild',
      x: -14.2,
      z: 11.4,
      rotationY: 0.92,
      width: 9.2,
      depth: 6.6,
      groundFloorH: 3.15,
      upperFloorH: 2.8,
      roofPitchH: 3.25,
      lowerMatId: 'castle_wall_varriation',
      plasterMatId: 'medieval_wall_01',
      plasterTint: 0xd6ccb8,
      roofMatId: 'ceramic_roof_01',
      hasDormer: true,
      hasChimney: true,
      hasAwning: true,
      useCastleDoor: true,
    },
    {
      id: 'sq_north_baker',
      x: -4.8,
      z: -14.4,
      rotationY: 0.24,
      width: 7.8,
      depth: 6.0,
      groundFloorH: 2.95,
      upperFloorH: 2.6,
      roofPitchH: 2.95,
      lowerMatId: 'mixed_brick_wall',
      plasterMatId: 'painted_plaster_wall',
      plasterTint: 0xc8c0b2,
      roofMatId: 'clay_roof_tiles_02',
      hasChimney: true,
      hasAwning: true,
    },
    {
      id: 'sq_east_merchant',
      x: 13.0,
      z: 8.6,
      rotationY: -1.18,
      width: 8.4,
      depth: 6.2,
      groundFloorH: 3.1,
      upperFloorH: 2.7,
      roofPitchH: 3.1,
      lowerMatId: 'old_stone_wall',
      plasterMatId: 'medieval_wall_01',
      plasterTint: 0xcdc4b2,
      roofMatId: 'roof_slates_02',
      hasDormer: true,
      hasChimney: true,
    },
    {
      id: 'entrance_east_cottage',
      x: 8.6,
      z: 22.8,
      rotationY: -1.42,
      width: 7.4,
      depth: 5.8,
      groundFloorH: 2.85,
      upperFloorH: 2.45,
      roofPitchH: 2.75,
      lowerMatId: 'castle_wall_varriation',
      plasterMatId: 'painted_plaster_wall',
      plasterTint: 0xc2bcb0,
      roofMatId: 'clay_roof_tiles_02',
      hasChimney: true,
    },
    {
      id: 'entrance_west_smith',
      x: -10.8,
      z: 24.4,
      rotationY: 1.28,
      width: 8.0,
      depth: 6.0,
      groundFloorH: 2.95,
      upperFloorH: 2.55,
      roofPitchH: 2.9,
      lowerMatId: 'old_stone_wall',
      plasterMatId: 'medieval_wall_01',
      plasterTint: 0xd0c4ae,
      roofMatId: 'ceramic_roof_01',
      hasChimney: true,
      hasAwning: true,
    },
    // Narrow West Alley Tightly Packed Overhanging Cottages!
    {
      id: 'alley_north_1',
      x: -16.8,
      z: -3.2,
      rotationY: 0.16,
      width: 7.4,
      depth: 5.6,
      groundFloorH: 2.85,
      upperFloorH: 2.65,
      roofPitchH: 2.85,
      lowerMatId: 'mixed_brick_wall',
      plasterMatId: 'medieval_wall_01',
      plasterTint: 0xcbc2b0,
      roofMatId: 'roof_slates_02',
      hasChimney: true,
    },
    {
      id: 'alley_south_1',
      x: -24.5,
      z: 10.6,
      rotationY: 2.88,
      width: 7.8,
      depth: 5.8,
      groundFloorH: 2.9,
      upperFloorH: 2.7,
      roofPitchH: 3.0,
      lowerMatId: 'old_stone_wall',
      plasterMatId: 'painted_plaster_wall',
      plasterTint: 0xc4beb3,
      roofMatId: 'clay_roof_tiles_02',
      hasChimney: false,
      hasAwning: true,
    },
    {
      id: 'alley_west_end',
      x: -32.2,
      z: -3.4,
      rotationY: 0.45,
      width: 8.2,
      depth: 6.0,
      groundFloorH: 3.0,
      upperFloorH: 2.6,
      roofPitchH: 3.0,
      lowerMatId: 'castle_wall_varriation',
      plasterMatId: 'medieval_wall_01',
      plasterTint: 0xd4c8b4,
      roofMatId: 'ceramic_roof_01',
      hasDormer: true,
      hasChimney: true,
    },
    {
      id: 'alley_nw_weaver',
      x: -28.6,
      z: -14.8,
      rotationY: 1.12,
      width: 7.4,
      depth: 5.6,
      groundFloorH: 2.85,
      upperFloorH: 2.5,
      roofPitchH: 2.85,
      lowerMatId: 'mixed_brick_wall',
      plasterMatId: 'painted_plaster_wall',
      plasterTint: 0xc8c2b6,
      roofMatId: 'roof_slates_02',
      hasChimney: true,
    },
    // Riverside Millhouse & East Bank Keeper's Cottage across the Stone Bridge!
    {
      id: 'river_mill_east',
      x: 34.5,
      z: -12.6,
      rotationY: -1.35,
      width: 8.2,
      depth: 6.2,
      groundFloorH: 3.1,
      upperFloorH: 2.6,
      roofPitchH: 3.1,
      lowerMatId: 'castle_wall_varriation',
      plasterMatId: 'medieval_wall_01',
      plasterTint: 0xd2c8b4,
      roofMatId: 'ceramic_roof_01',
      hasDormer: true,
      hasChimney: true,
    },
    {
      id: 'river_east_south',
      x: 36.2,
      z: 9.2,
      rotationY: -1.85,
      width: 7.2,
      depth: 5.6,
      groundFloorH: 2.8,
      upperFloorH: 2.4,
      roofPitchH: 2.75,
      lowerMatId: 'old_stone_wall',
      plasterMatId: 'painted_plaster_wall',
      plasterTint: 0xc9bfb0,
      roofMatId: 'clay_roof_tiles_02',
      hasChimney: false,
    },
    // Hillside Chapel / Watch Cottage overlooking the Valley
    {
      id: 'hillside_keeper',
      x: -22.5,
      z: -33.5,
      rotationY: 0.58,
      width: 7.0,
      depth: 5.4,
      groundFloorH: 2.8,
      upperFloorH: 2.4,
      roofPitchH: 3.0,
      lowerMatId: 'castle_wall_varriation',
      plasterMatId: 'medieval_wall_01',
      plasterTint: 0xd0c7b7,
      roofMatId: 'roof_slates_02',
      hasChimney: true,
    },
  ];

  houseSpecs.forEach((spec, i) => {
    const gy = getTerrainHeight(spec.x, spec.z);
    const built = arch.buildMedievalHouse({ ...spec, groundY: gy });
    root.add(built.group);
    colliders.push(...built.colliders);
    if (i < 6) {
      built.chimneyTops.forEach((p) => fx.addChimneySmoke(p, 6));
    }
    if (i < 5) {
      const dp = built.eavesDripPoints[0];
      if (dp) {
        const dgy = getTerrainHeight(dp.x, dp.z);
        fx.addEaveDrip(dp, dgy);
        audio.addSpatialSource('drip', new THREE.Vector3(dp.x, dgy + 0.5, dp.z), { refDistance: 2.2, volume: 0.4 });
      }
    }
  });

  // 4. Spatial River & Distant Evening Birdsong Sound Sources
  for (const rz of [-22, -4, 14, 34]) {
    audio.addSpatialSource('river', new THREE.Vector3(getRiverCenterX(rz), -0.6, rz), {
      refDistance: 4.5,
      maxDistance: 36,
      volume: 0.52,
    });
  }
  for (const [bx, bz] of [
    [-28, -42],
    [34, -30],
    [-26, 36],
  ]) {
    audio.addSpatialSource('birds', new THREE.Vector3(bx, getTerrainHeight(bx, bz) + 5, bz), {
      refDistance: 12,
      maxDistance: 75,
      volume: 0.55,
    });
  }

  // 5. Streetlamps & Wall Lanterns weaving a warm golden ribbon through the misty dusk village!
  const placeModel = (
    id: string,
    x: number,
    z: number,
    opts: { rotY?: number; scale?: number; yOff?: number; childIndex?: number; yAbs?: number } = {}
  ) => {
    if (!assets.models.has(id)) return;
    const y = opts.yAbs !== undefined ? opts.yAbs : getTerrainHeight(x, z) + (opts.yOff ?? 0);
    root.add(
      assets.instantiateModel(id, {
        position: [x, y, z],
        rotationY: opts.rotY ?? 0,
        scale: opts.scale ?? 1.0,
        childIndex: opts.childIndex,
      })
    );
  };

  const streetLamps: Array<[number, number, number]> = [
    [2.8, 28.5, -0.5],     // Entrance road mid
    [-3.6, 17.5, 0.7],     // Entrance into square
    [5.8, -1.2, -1.2],     // Square east side
    [-9.2, -2.5, 1.0],     // Square west alley mouth
    [-19.5, 4.8, 0.3],     // Mid narrow alley
    [-28.5, 1.8, -0.4],    // West alley bend
    [-13.8, -24.5, 0.6],   // Hillside stairs mid
    [-8.5, -39.5, -0.5],   // Overlook terrace entrance
    [32.0, -2.2, -1.6],    // East bridgehead
  ];
  streetLamps.forEach(([lx, lz, rot]) => {
    placeModel('street_lamp_01', lx, lz, { rotY: rot, scale: 0.84 });
    const ly = getTerrainHeight(lx, lz) + 3.45;
    const lp = new THREE.Vector3(lx, ly, lz);
    lighting.registerLanternLight(lp, { color: 0xffa64e, intensity: 13.5, distance: 18 });
    fx.addLanternHalo(lp, 1.3);
  });

  // Wall lanterns illuminating tight alley corners
  const wallLanterns: Array<[number, number, number]> = [
    [-14.5, -0.2, 0.16],
    [-22.2, 7.6, 2.88],
    [-29.2, -0.6, 0.45],
  ];
  wallLanterns.forEach(([wx, wz, rot]) => {
    const wy = getTerrainHeight(wx, wz) + 2.65;
    placeModel('street_lamp_02', wx, wz, { rotY: rot, scale: 1.0, yAbs: wy });
    const lp = new THREE.Vector3(wx, wy + 0.35, wz);
    lighting.registerLanternLight(lp, { color: 0xffa852, intensity: 10.5, distance: 14 });
    fx.addLanternHalo(lp, 1.05);
  });

  // 6. Rich Storytelling Props across Every Zone (real Poly Haven 3D models!)
  // Central Square benches, barrels, crates, planter boxes, outdoor tavern picnic table
  placeModel('painted_wooden_bench', 3.4, 3.2, { rotY: -2.4, scale: 1.02 });
  placeModel('painted_wooden_bench', -4.2, 3.4, { rotY: 2.35, scale: 1.02 });
  placeModel('wooden_picnic_table', 11.4, -12.6, { rotY: 0.35, scale: 0.96 });
  placeModel('wooden_lantern_01', 11.4, -12.6, { yOff: 0.78, scale: 0.9 });
  placeModel('planter_box_01', -10.2, 9.6, { rotY: 0.92, scale: 1.0 });
  placeModel('planter_box_01', 9.2, 7.2, { rotY: -1.18, scale: 1.0 });
  placeModel('planter_box_01', -3.6, -11.0, { rotY: 0.24, scale: 1.0 });
  placeModel('wine_barrel_01', -10.8, 12.2, { rotY: 0.4, scale: 1.02 });
  placeModel('wine_barrel_01', -11.4, 13.0, { rotY: 1.9, scale: 0.95 });
  placeModel('wooden_crate_01', 9.4, 9.6, { rotY: 0.3, scale: 0.9 });
  placeModel('wooden_crate_02', 10.2, 10.3, { rotY: -0.4, scale: 0.88 });

  // Narrow Alleys lived-in clutter (leaning ladders, stacked barrels/crates, flower pots, spade, ceramic pots, buckets)
  placeModel('wooden_ladder', -16.8, -0.1, { rotY: 0.16, scale: 1.08 });
  placeModel('wooden_ladder', -27.5, -11.5, { rotY: 1.12, scale: 1.04 });
  placeModel('wine_barrel_01', -19.2, 0.4, { scale: 1.0 });
  placeModel('wine_barrel_01', -20.0, 0.1, { scale: 0.94 });
  placeModel('wooden_crate_01', -23.8, 7.2, { rotY: 0.4, scale: 0.92 });
  placeModel('wooden_crate_02', -24.7, 7.5, { rotY: -0.25, scale: 0.86 });
  placeModel('planter_pot_clay', -15.4, 0.2, { scale: 1.1 });
  placeModel('planter_pot_clay', -21.8, 7.2, { scale: 1.05 });
  placeModel('planter_pot_clay', -28.8, -0.2, { scale: 1.08 });
  placeModel('ceramic_pot', -18.6, 7.4, { scale: 1.12 });
  placeModel('ceramic_pot', -29.6, -1.2, { scale: 1.05 });
  placeModel('wooden_bucket_01', -25.4, 6.8, { scale: 1.0 });
  placeModel('rusted_spade_01', -22.8, 7.4, { rotY: 0.7, scale: 1.02 });
  placeModel('wicker_basket_01', -17.6, -0.3, { rotY: 0.5, scale: 0.95 });

  // Woodcutter stump & axe near entrance smithy & east bank cottage
  placeModel('tree_stump_01', -6.8, 22.8, { scale: 0.82 });
  placeModel('wooden_axe', -6.8, 22.8, { yOff: 0.65, rotY: 0.9, scale: 1.06 });
  placeModel('tree_stump_01', 33.4, 5.2, { scale: 0.88 });
  placeModel('wooden_bucket_01', 15.6, -1.2, { scale: 1.02 });

  // Hillside Overlook Terrace benches, stone fire pit, wooden lantern & panoramic view!
  const ovY = 8.48;
  placeModel('painted_wooden_bench', -1.8, -45.5, { yAbs: ovY, rotY: 0.25, scale: 1.04 });
  placeModel('painted_wooden_bench', -6.6, -45.2, { yAbs: ovY, rotY: -0.38, scale: 1.04 });
  placeModel('stone_fire_pit', -4.2, -44.2, { yAbs: ovY, scale: 0.85 });
  placeModel('wooden_lantern_01', -0.9, -41.2, { yAbs: ovY + 0.95, scale: 1.0 });
  const pitLight = lighting.registerLanternLight(new THREE.Vector3(-4.2, ovY + 0.65, -44.2), {
    color: 0xff8132,
    intensity: 13.5,
    distance: 15,
    flickerAmp: 0.24,
  });
  fx.addLanternHalo(new THREE.Vector3(-4.2, ovY + 0.55, -44.2), 1.35, 0xff8d3a);

  let overlookFireOn = true;
  interactables.push({
    id: 'overlook_firepit',
    position: new THREE.Vector3(-4.2, ovY + 0.5, -44.2),
    radius: 3.2,
    getPrompt: () => (overlookFireOn ? '熄灭观景台篝火' : '点燃观景台篝火'),
    onInteract: () => {
      overlookFireOn = !overlookFireOn;
      pitLight.enabled = overlookFireOn;
      return overlookFireOn ? '观景台石灶重新燃起温暖火光' : '观景台火堆化作淡淡青烟';
    },
  });

  // 7. GPU-INSTANCED POLY HAVEN VEGETATION & BOULDERS (Low Draw Calls, High Visual Density!)
  // Deterministic pseudo-random helper for natural organic scatter
  let rngState = 48271;
  const rand = () => {
    rngState = (rngState * 16807) % 2147483647;
    return (rngState - 1) / 2147483646;
  };

  // A) Riverbank & Hillside Mossy Boulders — strictly kept clear of roads, entrance gate, alleys & bridge!
  const isClearForBoulder = (bx: number, bz: number): boolean => {
    // Keep clear of Central Square & Entrance road/archway
    if (Math.hypot(bx, bz) < 17) return false;
    if (bz > 8 && Math.abs(bx) < 8.5) return false;
    // Keep clear of West Narrow Alley & North Alley
    if (bx < -8 && bx > -40 && bz > -20 && bz < 14) return false;
    // Keep clear of Stone Bridge & Bridge approaches
    if (Math.abs(bz + 4.0) < 5.5 && bx > 8 && bx < 36) return false;
    // Keep clear of Tavern & Hillside Overlook stairs/terrace
    if (Math.hypot(bx - 7.5, bz + 18.2) < 10) return false;
    if (Math.hypot(bx + 4.0, bz + 44.0) < 9) return false;
    if (bx > -18 && bx < -7 && bz < -16 && bz > -42) return false;
    return true;
  };

  const riverRockTransforms: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
  const mossyBoulderTransforms: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
  for (let i = 0; i < 38; i++) {
    const rz = -48 + (i / 37) * 96 + (rand() - 0.5) * 1.6;
    const rx = getRiverCenterX(rz);
    const side = i % 2 === 0 ? -1 : 1;
    if (Math.abs(rz + 4.0) < 5.2) continue;
    const bx = rx + side * (3.6 + rand() * 3.0);
    const by = getTerrainHeight(bx, rz) - 0.22;
    riverRockTransforms.push({ pos: [bx, by, rz], rotY: rand() * Math.PI * 2, scale: 0.75 + rand() * 0.95 });
  }
  for (let i = 0; i < 40; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 28 + rand() * 24;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    if (!isClearForBoulder(bx, bz)) continue;
    if (Math.abs(bx - getRiverCenterX(bz)) < 6) continue;
    mossyBoulderTransforms.push({
      pos: [bx, getTerrainHeight(bx, bz) - 0.24, bz],
      rotY: rand() * Math.PI * 2,
      scale: 0.85 + rand() * 0.95,
    });
  }
  if (assets.models.has('rock_moss_set_02')) {
    root.add(assets.createInstancedModel('rock_moss_set_02', riverRockTransforms.slice(0, 19), { childIndex: 0, castShadow: false }));
    root.add(assets.createInstancedModel('rock_moss_set_02', riverRockTransforms.slice(19), { childIndex: 2, castShadow: false }));
  }
  if (assets.models.has('rock_moss_set_01') && mossyBoulderTransforms.length > 0) {
    root.add(assets.createInstancedModel('rock_moss_set_01', mossyBoulderTransforms, { childIndex: 1, castShadow: false }));
  }
  // Hero boulders flanking entrance pass & river bend (firmly embedded -0.25m into slope!)
  placeModel('rock_07', 7.4, 40.5, { rotY: 0.8, scale: 1.35, yOff: -0.25 });
  placeModel('rock_07', -9.4, 41.8, { rotY: 2.2, scale: 1.5, yOff: -0.28 });
  placeModel('rock_07', 16.4, -10.4, { rotY: 1.2, scale: 1.15, yOff: -0.22 });
  placeModel('rock_07', 27.6, 3.8, { rotY: 0.4, scale: 1.25, yOff: -0.22 });

  // B) Lush Damp Woodland Ferns along riverbanks, bridge piers & shaded stone walls (Instanced fern_02)
  const fernTransforms: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
  for (let i = 0; i < 55; i++) {
    const rz = -46 + rand() * 92;
    const side = i % 2 === 0 ? -1 : 1;
    const fxPos = getRiverCenterX(rz) + side * (4.4 + rand() * 4.2);
    if (Math.abs(rz + 4) < 3.4) continue;
    fernTransforms.push({
      pos: [fxPos, getTerrainHeight(fxPos, rz) - 0.04, rz],
      rotY: rand() * Math.PI * 2,
      scale: 1.0 + rand() * 0.7,
    });
  }
  // Ferns near entrance pass & hillside stairs
  for (const [fxp, fzp] of [
    [-5.8, 34.5],
    [3.8, 34.8],
    [-16.2, -23.5],
    [-10.8, -28.0],
    [-15.6, -34.2],
    [-13.5, 8.2],
    [-21.2, -1.8],
  ]) {
    fernTransforms.push({ pos: [fxp, getTerrainHeight(fxp, fzp) - 0.03, fzp], rotY: rand() * 6.28, scale: 1.25 });
  }
  if (assets.models.has('fern_02')) {
    root.add(assets.createInstancedModel('fern_02', fernTransforms.slice(0, 32), { childIndex: 0, castShadow: false }));
    root.add(assets.createInstancedModel('fern_02', fernTransforms.slice(32), { childIndex: 2, castShadow: false }));
  }

  // C) Roadside & Alley Cobblestone Edge Weeds (Instanced weed_plant_02 & shrub_sorrel_01)
  const weedTransforms: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
  const wallEdgeSpots: Array<[number, number]> = [
    [-11.2, 8.2], [-15.2, 9.4], [-18.5, 0.2], [-22.4, 7.8], [-27.8, 0.4], [-13.2, -14.8],
    [9.4, 6.2], [11.2, -11.2], [-4.5, 31.2], [4.2, 32.0], [-4.6, 22.5], [4.4, 21.8],
    [13.4, 3.8], [14.0, -9.2], [-10.5, -18.2], [-15.2, -29.0], [31.2, -8.5], [32.8, 4.2],
  ];
  for (const [wx, wz] of wallEdgeSpots) {
    for (let k = 0; k < 2; k++) {
      const ox = wx + (rand() - 0.5) * 1.4;
      const oz = wz + (rand() - 0.5) * 1.4;
      weedTransforms.push({ pos: [ox, getTerrainHeight(ox, oz) - 0.02, oz], rotY: rand() * 6.28, scale: 0.95 + rand() * 0.55 });
    }
  }
  if (assets.models.has('weed_plant_02')) {
    root.add(assets.createInstancedModel('weed_plant_02', weedTransforms, { childIndex: 0, castShadow: false }));
  }

  // D) Leafy Hedgerow & Hillside Shrubs (Instanced shrub_04)
  const shrubTransforms: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
  for (let i = 0; i < 44; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 18 + rand() * 34;
    const sx = Math.cos(ang) * rad;
    const sz = Math.sin(ang) * rad;
    // Avoid blocking main roads, square, or bridge
    if (Math.hypot(sx, sz) < 16) continue;
    if (sz > 10 && Math.abs(sx) < 6) continue;
    if (Math.abs(sz + 4) < 4.5 && sx > 10 && sx < 34) continue;
    if (Math.hypot(sx + 4, sz + 44) < 7.5) continue;
    shrubTransforms.push({
      pos: [sx, getTerrainHeight(sx, sz) - 0.06, sz],
      rotY: rand() * 6.28,
      scale: 0.95 + rand() * 0.75,
    });
  }
  if (assets.models.has('shrub_04')) {
    root.add(assets.createInstancedModel('shrub_04', shrubTransforms.slice(0, 22), { childIndex: 1, castShadow: false }));
    root.add(assets.createInstancedModel('shrub_04', shrubTransforms.slice(22), { childIndex: 3, castShadow: false }));
  }

  // E) European Alpine Fir Forest framing the Hillside, Valley Rim, Entrance & River Gorge (Instanced fir_sapling!)
  const firTransformsA: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
  const firTransformsB: Array<{ pos: [number, number, number]; rotY: number; scale: number }> = [];
  const firPositions: Array<[number, number, number]> = [
    // Entrance mountain pass pines
    [-11.5, 44.5, 4.4], [-15.8, 38.5, 5.2], [9.8, 43.2, 4.8], [14.2, 36.4, 5.0],
    [-18.5, 48.0, 5.6], [16.5, 46.5, 5.4], [-8.2, 51.0, 4.6], [8.6, 52.0, 4.9],
    // North Hillside & Overlook framing conifers (leaves South sightline from Overlook crystal clear!)
    [-18.5, -44.5, 5.2], [-12.2, -49.5, 5.8], [-3.2, -52.5, 5.4], [6.5, -50.2, 5.6],
    [14.2, -44.5, 5.1], [17.8, -34.5, 4.8], [-26.5, -41.5, 5.5], [-33.5, -28.0, 5.0],
    // East bank hillside woods beyond the river
    [38.5, -24.5, 5.4], [44.2, -16.2, 5.8], [45.0, -3.5, 5.2], [43.5, 16.5, 5.5],
    [38.2, 26.5, 5.1], [32.5, 34.0, 4.6], [48.0, -32.0, 6.0], [49.5, 6.5, 5.6],
    // West hillside backdrop trees
    [-42.0, 18.5, 5.4], [-44.5, 4.0, 5.8], [-43.0, -10.5, 5.3], [-40.5, -24.5, 5.6],
    [-36.0, 31.0, 5.0], [-28.5, 35.5, 4.8],
  ];
  firPositions.forEach(([tx, tz, sc], idx) => {
    const entry = { pos: [tx, getTerrainHeight(tx, tz) - 0.15, tz] as [number, number, number], rotY: idx * 1.7, scale: sc };
    if (idx % 2 === 0) firTransformsA.push(entry);
    else firTransformsB.push(entry);
  });
  if (assets.models.has('fir_sapling')) {
    root.add(assets.createInstancedModel('fir_sapling', firTransformsA, { childIndex: 0, castShadow: false }));
    root.add(assets.createInstancedModel('fir_sapling', firTransformsB, { childIndex: 1, castShadow: false }));
  }

  // F) Artisanal European Broadleaf Oak/Ash Trees (using Poly Haven bark_willow_02 + organic foliage branch cards)
  const oakSpots: Array<[number, number, number]> = [
    [13.5, 17.2, 1.15],
    [-16.4, 19.8, 1.08],
    [16.8, -14.8, 1.18],
    [30.5, -19.5, 1.22],
    [29.8, 12.6, 1.1],
    [-21.0, -21.5, 1.14],
    [-35.2, 11.4, 1.12],
    [5.2, -33.5, 1.05],
    [-14.0, -40.5, 1.15],
    [11.8, 32.2, 1.18],
  ];
  oakSpots.forEach(([ox, oz, sc], idx) => {
    const t = trees.buildBroadleafTree(101 + idx * 19, sc);
    t.position.set(ox, getTerrainHeight(ox, oz) - 0.1, oz);
    t.rotation.y = idx * 1.1;
    root.add(t);
  });

  return {
    root,
    colliders,
    walkableSurfaces,
    interactables,
    fx,
    updateWater: water.update,
    bookmarks: VILLAGE_BOOKMARKS,
    zones: VILLAGE_ZONES,
    spawnPos: VILLAGE_BOOKMARKS[0].position,
    spawnLookAt: VILLAGE_BOOKMARKS[0].lookAt,
  };
}
