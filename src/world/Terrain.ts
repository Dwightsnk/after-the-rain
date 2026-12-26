import * as THREE from 'three';
import type { SurfaceType, WalkableSurface } from '../types';
import type { AssetManager } from '../engine/AssetManager';
import { mergeStaticByMaterial } from '../engine/GeometryOptimizer';

/** Deterministic smooth 2D value noise for organic terrain & puddle sampling */
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2D(x * freq, z * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** River centerline X as a smooth winding mountain stream along Z */
export function getRiverCenterX(z: number): number {
  return 23.0 + Math.sin(z * 0.062) * 4.6 - Math.cos(z * 0.036) * 2.2;
}

export const WATER_LEVEL = -1.18;

/** Entrance winding cobblestone road centerline X for z in [10, 56] */
export function getEntranceRoadCenterX(z: number): number {
  return Math.sin((z - 10) * 0.095) * 4.2 - (z - 10) * 0.04;
}

/** Narrow alley winding lane centerline Z for x in [-36, -10] */
export function getAlleyCenterZ(x: number): number {
  return 2.5 + Math.sin((x + 12) * 0.16) * 5.2;
}

/**
 * Analytical continuous terrain elevation for the entire 120m x 120m village + distant alpine mountains.
 */
export function getTerrainHeight(x: number, z: number, prototypeMode = false): number {
  if (prototypeMode) {
    // Gentle crown along the 20m x 20m vertical slice street
    const subtle = (fbm2D(x * 0.08 + 10, z * 0.08 + 10, 3) - 0.5) * 0.22;
    const roadDist = Math.abs(x - Math.sin(z * 0.15) * 1.1);
    const roadFlat = 1 - smoothstep(2.4, 4.5, roadDist);
    return subtle * (1 - roadFlat * 0.82);
  }

  // 1. Base gentle valley undulation
  let h = (fbm2D(x * 0.025 + 11.3, z * 0.025 + 4.7, 4) - 0.48) * 2.2;

  // 2. Flatten Central Square plateau around (0, 0)
  const sqDist = Math.hypot(x * 0.92, z * 0.95);
  const sqMask = 1 - smoothstep(10.5, 19.5, sqDist);
  h = THREE.MathUtils.lerp(h, 0.04, sqMask);

  // 3. Tavern slightly raised terrace around (x = 7.5, z = -17.5)
  const tavDist = Math.hypot((x - 7.5) * 0.85, (z + 17.5) * 0.95);
  const tavMask = 1 - smoothstep(6.8, 12.5, tavDist);
  h = THREE.MathUtils.lerp(h, 0.42, tavMask);

  // 4. Town Entrance south approach rising gently to the gate (z = +42)
  if (z > 12) {
    const southRise = smoothstep(14, 54, z) * 1.9;
    h += southRise;
    // Carve smooth roadbed along winding entrance road
    const rx = getEntranceRoadCenterX(z);
    const rDist = Math.abs(x - rx);
    const roadFlatten = 1 - smoothstep(2.8, 6.2, rDist);
    const targetRoadY = smoothstep(12, 52, z) * 1.75;
    h = THREE.MathUtils.lerp(h, targetRoadY, roadFlatten);

    // Rocky gatehouse shoulders on either side of the entrance pass
    const shoulder = smoothstep(5.5, 16.0, rDist) * smoothstep(26, 48, z) * 3.8;
    h += shoulder;
  }

  // 5. West Narrow Alleys gently sloping up westward
  if (x < -10 && z > -26 && z < 24) {
    const alleyRise = smoothstep(-10, -36, x) * 1.85;
    const az = getAlleyCenterZ(x);
    const aDist = Math.abs(z - az);
    const alleyMask = 1 - smoothstep(2.5, 6.0, aDist);
    h = THREE.MathUtils.lerp(h, alleyRise + 0.12, alleyMask * 0.88);
  }

  // 6. North Hillside & Overlook Ridge (z < -22) climbing to +8.4m at Overlook (-4, -44)
  if (z < -20) {
    const hillRise = smoothstep(-22, -48, z) * 8.6;
    // Taper near the eastern river gorge so river stays deep
    const rx = getRiverCenterX(z);
    const riverGuard = smoothstep(6.5, 15.0, Math.abs(x - rx));
    h += hillRise * riverGuard;

    // Flat Overlook viewing terrace around (x = -4, z = -44)
    const ovDist = Math.hypot((x + 4) * 0.82, (z + 44) * 0.95);
    const ovMask = 1 - smoothstep(5.2, 10.5, ovDist);
    h = THREE.MathUtils.lerp(h, 8.35, ovMask);
  }

  // 7. Carve winding Eastern River Channel cleanly down to y = -2.38m
  const rx = getRiverCenterX(z);
  const riverDist = Math.abs(x - rx);
  const channelCut = 1 - smoothstep(3.2, 8.8, riverDist);
  const bedDepth = -2.38 + (noise2D(x * 0.25, z * 0.25) - 0.5) * 0.22;
  h = THREE.MathUtils.lerp(h, bedDepth, channelCut);

  // Eastern hillside rising gently beyond the river (x > rx + 9)
  if (x > rx + 6) {
    const eastSlope = smoothstep(rx + 6, rx + 26, x) * 6.5;
    h += eastSlope;
  }

  // 8. Outer Mountain Backdrop Ring beyond the 120m x 120m playable village (radius > 58m)
  const rad = Math.hypot(x, z);
  if (rad > 54) {
    const ringT = smoothstep(54, 155, rad);
    const angle = Math.atan2(z, x);
    // Layered European alpine peaks — taller to the North & West, slightly lower to SW for sunset light!
    const peakProfile =
      0.65 +
      0.35 * Math.sin(angle * 3.0 + 0.9) +
      0.28 * Math.cos(angle * 5.0 - 0.5) +
      0.2 * Math.sin(angle * 2.0 + 2.1);
    const ridgeNoise = fbm2D(x * 0.016 + 3.2, z * 0.016 - 5.1, 4);
    const mountainH = ringT * ringT * (26 + 44 * peakProfile) * (0.55 + 0.75 * ridgeNoise);
    // Keep a dramatic sunset gap in the NW-W sky so golden sunset glow shines into the valley
    const sunsetGap = 1.0 - 0.45 * Math.exp(-Math.pow(((angle + Math.PI * 0.78 + Math.PI * 3) % (Math.PI * 2)) - Math.PI, 2) * 3.2);
    h += mountainH * sunsetGap;
  }

  return h;
}

/**
 * Classifies ground surface material at (x, z) for accurate footsteps & prop placement.
 */
export function getGroundSurfaceType(x: number, z: number, prototypeMode = false): SurfaceType {
  if (prototypeMode) {
    const roadDist = Math.abs(x - Math.sin(z * 0.15) * 1.1);
    if (roadDist < 4.5) {
      const pNoise = fbm2D(x * 0.16 + 3.1, z * 0.16 + 7.4, 3);
      return pNoise > 0.56 ? 'puddle' : 'stone';
    }
    return 'grass';
  }

  const rx = getRiverCenterX(z);
  const riverDist = Math.abs(x - rx);
  if (riverDist < 4.6) return 'gravel';
  if (riverDist < 7.8) return 'mud';

  // Central Square
  if (Math.hypot(x, z) < 13.5) {
    const pNoise = fbm2D(x * 0.16 + 3.1, z * 0.16 + 7.4, 3);
    return pNoise > 0.57 ? 'puddle' : 'stone';
  }

  // Entrance road
  if (z >= 10 && z <= 56 && Math.abs(x - getEntranceRoadCenterX(z)) < 3.5) {
    const pNoise = fbm2D(x * 0.16 + 3.1, z * 0.16 + 7.4, 3);
    return pNoise > 0.56 ? 'puddle' : 'stone';
  }

  // Narrow Alleys
  if (x <= -9 && x >= -38 && Math.abs(z - getAlleyCenterZ(x)) < 3.2) {
    const pNoise = fbm2D(x * 0.16 + 3.1, z * 0.16 + 7.4, 3);
    return pNoise > 0.55 ? 'puddle' : 'stone';
  }

  // Bridge approach road
  if (x >= 10 && x <= 38 && Math.abs(z + 4) < 3.4) return 'stone';

  // Overlook terrace
  if (Math.hypot(x + 4, z + 44) < 6.5) return 'stone';

  // Hillside trail
  if (x >= -19 && x <= -3 && z <= -12 && z >= -44) return 'gravel';

  return 'grass';
}

export interface BuiltTerrain {
  group: THREE.Group;
  walkableSurfaces: WalkableSurface[];
}

/**
 * Builds the terrain meshes with real Poly Haven PBR materials:
 * - Main 120m x 120m sculpted valley terrain (forrest_ground_01)
 * - Outer 380m alpine mountain backdrop ring (rock_face_03 + vertex-tinted distant atmosphere)
 * - Sculpted wet cobblestone road ribbons conforming exactly to terrain height (cobblestone_01)
 * - Central Square irregular mossy flagstone plaza (cobblestone_large_01)
 * - Riverbed pebble & muddy riverbank strips (dry_river_pebbles + mud_forest)
 * - Overlook stone terrace & curved stone staircase climbing the northern hillside!
 */
export function buildTerrain(assets: AssetManager, prototypeMode = false): BuiltTerrain {
  const group = new THREE.Group();
  group.name = 'terrain_root';
  const walkableSurfaces: WalkableSurface[] = [];

  if (prototypeMode) {
    // 20m x 20m vertical slice surrounded by soft rolling mountain hills so no empty horizon void appears
    const baseGeo = new THREE.PlaneGeometry(140, 140, 88, 88);
    baseGeo.rotateX(-Math.PI / 2);
    const pos = baseGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const rad = Math.hypot(vx, vz);
      const rimHill = rad > 18 ? Math.pow(smoothstep(18, 68, rad), 1.6) * (10 + 14 * fbm2D(vx * 0.04, vz * 0.04, 3)) : 0;
      pos.setY(i, getTerrainHeight(vx, vz, true) - 0.04 + rimHill);
    }
    baseGeo.computeVertexNormals();
    const grassMat = assets.createPbrMaterial('forrest_ground_01', {
      worldSize: [92, 92],
      wet: { mode: 'ground', puddleThreshold: 0.7 },
    });
    const baseMesh = new THREE.Mesh(baseGeo, grassMat);
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // Hero wet cobblestone street ribbon curving cleanly past the hero house and cottage
    const roadGeo = buildRoadRibbonGeometry(
      Array.from({ length: 36 }, (_, i) => {
        const z = -22 + (i / 35) * 40;
        return new THREE.Vector2(Math.sin(z * 0.14) * 1.65 + 0.5, z);
      }),
      8.8,
      (x, z) => getTerrainHeight(x, z, true) + 0.06,
      2.1
    );
    const cobbleMat = assets.createPbrMaterial('cobblestone_01', {
      repeatX: 1,
      repeatY: 1,
      wet: { mode: 'road', puddleThreshold: 0.5, puddleCoverage: 0.085 },
    });
    const roadMesh = new THREE.Mesh(roadGeo, cobbleMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    // Organic stone flagstone forecourt tucking smoothly into the street (using feathered irregular disc!)
    const apronGeo = buildDiscTerrainGeometry(-3.6, -1.5, 4.6, 28, 8, (x, z) => getTerrainHeight(x, z, true) + 0.068);
    const flagMat = assets.createPbrMaterial('cobblestone_large_01', {
      repeatX: 3.4,
      repeatY: 3.4,
      wet: { mode: 'road', puddleThreshold: 0.52, puddleCoverage: 0.085 },
    });
    const apron = new THREE.Mesh(apronGeo, flagMat);
    apron.receiveShadow = true;
    group.add(apron);

    return { group, walkableSurfaces };
  }

  // === FULL 120m x 120m VILLAGE TERRAIN ===
  const innerSize = 136;
  const innerSegs = 136;
  const innerGeo = new THREE.PlaneGeometry(innerSize, innerSize, innerSegs, innerSegs);
  innerGeo.rotateX(-Math.PI / 2);
  const ipos = innerGeo.attributes.position;
  for (let i = 0; i < ipos.count; i++) {
    const vx = ipos.getX(i);
    const vz = ipos.getZ(i);
    ipos.setY(i, getTerrainHeight(vx, vz, false));
  }
  innerGeo.computeVertexNormals();

  const hillsideMat = assets.createPbrMaterial('forrest_ground_01', {
    worldSize: [innerSize, innerSize],
    wet: { mode: 'ground', puddleThreshold: 0.68, puddleCoverage: 0.08 },
  });
  const innerTerrain = new THREE.Mesh(innerGeo, hillsideMat);
  innerTerrain.receiveShadow = true;
  group.add(innerTerrain);

  // === OUTER ALPINE MOUNTAIN RING (380m x 380m) ===
  const outerGeo = new THREE.PlaneGeometry(380, 380, 96, 96);
  outerGeo.rotateX(-Math.PI / 2);
  const opos = outerGeo.attributes.position;
  for (let i = 0; i < opos.count; i++) {
    const vx = opos.getX(i);
    const vz = opos.getZ(i);
    const rad = Math.hypot(vx, vz);
    // Drop slightly beneath the inner high-res terrain so there is zero z-fighting
    const dip = rad < 60 ? -2.2 : 0;
    opos.setY(i, getTerrainHeight(vx, vz, false) + dip);
  }
  outerGeo.computeVertexNormals();
  const mountainMat = assets.createPbrMaterial('rock_face_03', {
    worldSize: [210, 210],
    color: 0x6f787d,
    roughness: 0.96,
  });
  const outerMesh = new THREE.Mesh(outerGeo, mountainMat);
  outerMesh.receiveShadow = false;
  group.add(outerMesh);

  // === RIVERBED PEBBLES & MUDDY RIVERBANKS ===
  const riverPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 48; i++) {
    const z = -62 + (i / 48) * 124;
    riverPts.push(new THREE.Vector2(getRiverCenterX(z), z));
  }
  const bedGeo = buildRoadRibbonGeometry(riverPts, 10.2, (x, z) => getTerrainHeight(x, z, false) + 0.04, 2.2);
  const pebbleMat = assets.createPbrMaterial('dry_river_pebbles', {
    repeatX: 1,
    repeatY: 1,
    wet: { mode: 'ground', puddleThreshold: 0.85 },
  });
  const bedMesh = new THREE.Mesh(bedGeo, pebbleMat);
  bedMesh.receiveShadow = true;
  group.add(bedMesh);

  // Muddy riverbanks hugging both sides of stream
  const bankLeftPts = riverPts.map((p) => new THREE.Vector2(p.x - 5.8, p.y));
  const bankRightPts = riverPts.map((p) => new THREE.Vector2(p.x + 5.8, p.y));
  const mudMat = assets.createPbrMaterial('mud_forest', {
    repeatX: 1,
    repeatY: 1,
    wet: { mode: 'ground', puddleThreshold: 0.85, puddleCoverage: 0.08 },
  });
  for (const pts of [bankLeftPts, bankRightPts]) {
    const g = buildRoadRibbonGeometry(pts, 4.2, (x, z) => getTerrainHeight(x, z, false) + 0.03, 2.3);
    const m = new THREE.Mesh(g, mudMat);
    m.receiveShadow = true;
    group.add(m);
  }

  // === CENTRAL SQUARE IRREGULAR MOSSY FLAGSTONES ===
  const plazaGeo = buildDiscTerrainGeometry(0, 0, 14.5, 42, 16, (x, z) => getTerrainHeight(x, z, false) + 0.052);
  const plazaMat = assets.createPbrMaterial('cobblestone_large_01', {
    repeatX: 7.5,
    repeatY: 7.5,
    envMapIntensity: 1.95,
    wet: { mode: 'road', puddleThreshold: 0.53, puddleCoverage: 0.085 },
  });
  const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat);
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);

  // === WINDING WET COBBLESTONE ROADS ===
  const cobbleRoadMat = assets.createPbrMaterial('cobblestone_01', {
    repeatX: 1,
    repeatY: 1,
    envMapIntensity: 2.15,
    wet: { mode: 'road', puddleThreshold: 0.52, puddleCoverage: 0.085 },
  });

  // 1) South Entrance Road (z = 56 -> z = 11)
  const entrancePts: THREE.Vector2[] = [];
  for (let i = 0; i <= 48; i++) {
    const z = 56 - (i / 48) * 45;
    entrancePts.push(new THREE.Vector2(getEntranceRoadCenterX(z), z));
  }
  const entranceRoad = new THREE.Mesh(
    buildRoadRibbonGeometry(entrancePts, 6.4, (x, z) => getTerrainHeight(x, z, false) + 0.12, 1.75),
    cobbleRoadMat
  );
  entranceRoad.receiveShadow = true;
  group.add(entranceRoad);

  // 2) West Narrow Alley Road (x = -10 -> x = -38) — raised cleanly above slope convexity with deep tapered curb skirts!
  const alleyPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 48; i++) {
    const x = -10 - (i / 48) * 28;
    alleyPts.push(new THREE.Vector2(x, getAlleyCenterZ(x)));
  }
  const alleyRoad = new THREE.Mesh(
    buildRoadRibbonGeometry(alleyPts, 5.4, (x, z) => getTerrainHeight(x, z, false) + 0.24, 1.7, 0.26),
    cobbleRoadMat
  );
  alleyRoad.receiveShadow = true;
  group.add(alleyRoad);

  // 3) Secondary North-West Alley looping from (-24, 3) toward Tavern (-8, -16) & Hillside stairs (-13, -22)
  const northAlleyPts: THREE.Vector2[] = [
    new THREE.Vector2(-24, 3.5),
    new THREE.Vector2(-22, -4.5),
    new THREE.Vector2(-18, -12.0),
    new THREE.Vector2(-12.5, -18.5),
    new THREE.Vector2(-4.0, -16.5),
    new THREE.Vector2(4.0, -13.0),
    new THREE.Vector2(9.0, -9.0),
  ];
  const northAlleySmooth = sampleCatmull2D(northAlleyPts, 44);
  const northAlleyRoad = new THREE.Mesh(
    buildRoadRibbonGeometry(northAlleySmooth, 4.1, (x, z) => getTerrainHeight(x, z, false) + 0.14, 1.7),
    cobbleRoadMat
  );
  northAlleyRoad.receiveShadow = true;
  group.add(northAlleyRoad);

  // 4) East Bridge Approach Road from Square (10, -2) to West Bridgehead (16.5, -4)
  const bridgeApproachPts = sampleCatmull2D(
    [
      new THREE.Vector2(8.5, -1.5),
      new THREE.Vector2(12.5, -3.2),
      new THREE.Vector2(16.5, -4.0),
    ],
    20
  );
  const bridgeApproach = new THREE.Mesh(
    buildRoadRibbonGeometry(bridgeApproachPts, 4.8, (x, z) => getTerrainHeight(x, z, false) + 0.11, 1.75),
    cobbleRoadMat
  );
  bridgeApproach.receiveShadow = true;
  group.add(bridgeApproach);

  // 5) East Bank Riverside Trail beyond Bridge (x = 30, z = -4) curving south & north
  const eastTrailPts = sampleCatmull2D(
    [
      new THREE.Vector2(29.5, -4.0),
      new THREE.Vector2(34.5, -3.0),
      new THREE.Vector2(36.5, 4.0),
      new THREE.Vector2(34.0, 14.0),
      new THREE.Vector2(32.0, -15.0),
    ].slice(0, 4),
    18
  );
  const eastTrailMat = assets.createPbrMaterial('dry_river_pebbles', {
    repeatX: 1,
    repeatY: 1,
    wet: { mode: 'ground', puddleThreshold: 0.85 },
  });
  const eastTrail = new THREE.Mesh(
    buildRoadRibbonGeometry(eastTrailPts, 3.4, (x, z) => getTerrainHeight(x, z, false) + 0.04, 2.2),
    eastTrailMat
  );
  eastTrail.receiveShadow = true;
  group.add(eastTrail);

  // 6) Tavern Courtyard Flagstone Apron
  const tavernApron = new THREE.Mesh(
    buildDiscTerrainGeometry(7.5, -14.5, 7.2, 24, 8, (x, z) => getTerrainHeight(x, z, false) + 0.05),
    plazaMat
  );
  tavernApron.receiveShadow = true;
  group.add(tavernApron);

  // === HILLSIDE STONE STAIRCASE & OVERLOOK TERRACE ===
  const overlookBuilt = buildHillsideStairsAndOverlook(assets);
  group.add(overlookBuilt.group);
  walkableSurfaces.push(...overlookBuilt.walkableSurfaces);

  // Batch all 36 stone steps, curbs, deck & parapets into ~3 draw calls!
  mergeStaticByMaterial(group);

  return { group, walkableSurfaces };
}

function buildHillsideStairsAndOverlook(assets: AssetManager): {
  group: THREE.Group;
  walkableSurfaces: WalkableSurface[];
} {
  const group = new THREE.Group();
  group.name = 'hillside_stairs_overlook';
  const walkableSurfaces: WalkableSurface[] = [];

  const stoneMat = assets.createPbrMaterial('old_stone_wall', {
    worldSize: [2.4, 2.4],
    wet: { mode: 'road', puddleThreshold: 0.58 },
  });
  const wallStoneMat = assets.createPbrMaterial('castle_wall_varriation', {
    worldSize: [3.2, 2.4],
    wet: { mode: 'wall', wallBaseY: 0.0, mossStrength: 0.5 },
  });
  const flagMat = assets.createPbrMaterial('cobblestone_large_01', {
    worldSize: [11, 9],
    wet: { mode: 'road', puddleThreshold: 0.54 },
  });

  // Curved path of stone stairs climbing from (-12, -19) up to Overlook entrance (-6.5, -39.4)
  const stairCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-12.2, getTerrainHeight(-12.2, -19.0) + 0.06, -19.0),
    new THREE.Vector3(-14.6, 2.35, -25.8),
    new THREE.Vector3(-13.4, 4.95, -32.6),
    new THREE.Vector3(-10.2, 7.15, -37.0),
    new THREE.Vector3(-6.6, 8.38, -39.5),
  ]);

  const stepCount = 36;
  const stepWidth = 3.2;
  const stepDepth = 0.85;
  const stepGeo = new THREE.BoxGeometry(stepWidth, 0.42, stepDepth);
  const stepRecords: Array<{ cx: number; cz: number; y: number; angle: number; hw: number; hd: number }> = [];

  for (let i = 0; i < stepCount; i++) {
    const t = i / (stepCount - 1);
    const p = stairCurve.getPoint(t);
    const tan = stairCurve.getTangent(t);
    const angle = Math.atan2(tan.x, tan.z);

    const stepMesh = new THREE.Mesh(stepGeo, stoneMat);
    stepMesh.position.set(p.x, p.y - 0.14, p.z);
    stepMesh.rotation.y = angle;
    stepMesh.castShadow = true;
    stepMesh.receiveShadow = true;
    group.add(stepMesh);

    stepRecords.push({
      cx: p.x,
      cz: p.z,
      y: p.y + 0.07,
      angle,
      hw: stepWidth * 0.52,
      hd: stepDepth * 0.72,
    });

    // Low stone curb walls flanking stairs (stop before terrace edge so no curb sits on the deck!)
    if (i % 2 === 0 && i < stepCount - 3) {
      const sideOffset = stepWidth * 0.5 + 0.22;
      const nx = Math.cos(angle);
      const nz = -Math.sin(angle);
      for (const s of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.65, 1.3), wallStoneMat);
        curb.position.set(p.x + nx * sideOffset * s, p.y + 0.04, p.z + nz * sideOffset * s);
        curb.rotation.y = angle;
        curb.castShadow = true;
        curb.receiveShadow = true;
        group.add(curb);
      }
    }
  }

  // Walkable surface sampler for staircase
  walkableSurfaces.push({
    surfaceType: 'stone',
    label: 'hillside_stairs',
    sampleHeight: (x, z) => {
      let best: number | null = null;
      for (const s of stepRecords) {
        const dx = x - s.cx;
        const dz = z - s.cz;
        if (dx * dx + dz * dz > 5.0) continue;
        const c = Math.cos(-s.angle);
        const sn = Math.sin(-s.angle);
        const lx = dx * c - dz * sn;
        const lz = dx * sn + dz * c;
        if (Math.abs(lx) <= s.hw && Math.abs(lz) <= s.hd) {
          if (best === null || s.y > best) best = s.y;
        }
      }
      return best;
    },
  });

  // Overlook Stone Terrace Platform at (-4, 8.42, -44)
  const terraceCenter = new THREE.Vector3(-4.0, 8.42, -44.0);
  const terraceRad = 6.2;
  const deckGeo = new THREE.CylinderGeometry(terraceRad, terraceRad + 0.75, 2.2, 24);
  const deckMesh = new THREE.Mesh(deckGeo, wallStoneMat);
  deckMesh.position.set(terraceCenter.x, terraceCenter.y - 1.1, terraceCenter.z);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  const topDisc = new THREE.Mesh(new THREE.CylinderGeometry(terraceRad - 0.1, terraceRad - 0.1, 0.12, 24), flagMat);
  topDisc.position.set(terraceCenter.x, terraceCenter.y, terraceCenter.z);
  topDisc.receiveShadow = true;
  group.add(topDisc);

  // Sleek waist-high curved stone parapet overlooking the village (0.74m tall so village panorama opens wide!)
  const parapetSegs = 12;
  for (let i = 0; i < parapetSegs; i++) {
    const a = -0.3 + (i / (parapetSegs - 1)) * (Math.PI * 1.15);
    const px = terraceCenter.x + Math.cos(a) * (terraceRad - 0.32);
    const pz = terraceCenter.z + Math.sin(a) * (terraceRad - 0.32);
    if (Math.hypot(px - -6.6, pz - -39.5) < 2.65) continue;

    const wall = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.68, 0.38), wallStoneMat);
    wall.position.set(px, terraceCenter.y + 0.34, pz);
    wall.rotation.y = -a + Math.PI / 2;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.1, 0.48), stoneMat);
    cap.position.set(px, terraceCenter.y + 0.71, pz);
    cap.rotation.y = -a + Math.PI / 2;
    cap.castShadow = true;
    cap.receiveShadow = true;
    group.add(cap);
  }

  walkableSurfaces.push({
    surfaceType: 'stone',
    label: 'overlook_terrace',
    sampleHeight: (x, z) => {
      if (Math.hypot(x - terraceCenter.x, z - terraceCenter.z) <= terraceRad - 0.15) {
        return terraceCenter.y + 0.06;
      }
      return null;
    },
  });

  // Batch all 36 stone steps, curbs, deck & parapets into ~3 draw calls!
  mergeStaticByMaterial(group);

  return { group, walkableSurfaces };
}

function sampleCatmull2D(pts: THREE.Vector2[], steps: number): THREE.Vector2[] {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.y)));
  return curve.getPoints(steps).map((v) => new THREE.Vector2(v.x, v.z));
}

/**
 * Generates a terrain-conforming quad strip ribbon with real-world UV scaling (tileSizeM per UV repeat).
 */
export function buildRoadRibbonGeometry(
  centerPts: THREE.Vector2[],
  width: number,
  heightFn: (x: number, z: number) => number,
  tileSizeM = 2.2,
  edgeDipDepth = 0.16
): THREE.BufferGeometry {
  const crossSegs = 6;
  const cols = crossSegs + 1;
  const rows = centerPts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumLen = 0;
  for (let r = 0; r < rows; r++) {
    const curr = centerPts[r];
    if (r > 0) accumLen += curr.distanceTo(centerPts[r - 1]);

    const prev = centerPts[Math.max(0, r - 1)];
    const next = centerPts[Math.min(rows - 1, r + 1)];
    const tx = next.x - prev.x;
    const tz = next.y - prev.y;
    const tlen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tlen;
    const nz = tx / tlen;

    for (let c = 0; c < cols; c++) {
      const frac = c / crossSegs - 0.5; // -0.5 .. +0.5
      // Organic hand-laid cobblestone edge wobble so roads never form razor-straight CG strips
      const edgeWobble = Math.abs(frac) > 0.3 ? (noise2D(curr.x * 0.55 + c, curr.y * 0.55 + r * 0.4) - 0.5) * 0.45 : 0;
      const x = curr.x + nx * (frac * width + edgeWobble);
      const z = curr.y + nz * (frac * width + edgeWobble);
      // Smoothly tuck outer edges into the soil beneath the roadbed
      const edgeDip = Math.pow(Math.abs(frac) * 2, 2.6) * edgeDipDepth;
      const y = heightFn(x, z) - edgeDip;
      positions.push(x, y, z);
      uvs.push(((frac + 0.5) * width) / tileSizeM, accumLen / tileSizeM);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      // CCW winding for +Y upward normal (b-a = -X, d-a = +Z -> (-X)x(+Z) = +Y)
      indices.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildDiscTerrainGeometry(
  cx: number,
  cz: number,
  radius: number,
  radialSegs: number,
  ringSegs: number,
  heightFn: (x: number, z: number) => number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= ringSegs; r++) {
    const rf = r / ringSegs;
    const rad = rf * radius;
    for (let a = 0; a <= radialSegs; a++) {
      const theta = (a / radialSegs) * Math.PI * 2;
      // Subtle organic irregularity around the outer plaza rim
      const wobble = 1.0 + 0.08 * Math.sin(theta * 3.0 + 0.4) + 0.05 * Math.cos(theta * 5.0 - 0.8);
      const x = cx + Math.cos(theta) * rad * wobble;
      const z = cz + Math.sin(theta) * rad * wobble;
      const edgeDip = Math.pow(rf, 4) * 0.08;
      const y = heightFn(x, z) - edgeDip;
      positions.push(x, y, z);
      uvs.push((x - cx) / (radius * 2) + 0.5, (z - cz) / (radius * 2) + 0.5);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringSegs; r++) {
    for (let a = 0; a < radialSegs; a++) {
      const i0 = r * stride + a;
      const i1 = i0 + 1;
      const i2 = (r + 1) * stride + a;
      const i3 = i2 + 1;
      // CCW winding for +Y upward normal ((i1-i0) x (i2-i0) = +Y)
      indices.push(i0, i1, i2, i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
