import * as THREE from 'three';
import type { AssetManager } from '../engine/AssetManager';
import { mergeStaticByMaterial } from '../engine/GeometryOptimizer';
import type { LightingSystem } from '../engine/LightingSystem';
import type { AtmosphereFX } from './AtmosphereFX';
import type { Interactable, OrientedBoxCollider, WalkableSurface } from '../types';
import { getRiverCenterX, getTerrainHeight } from './Terrain';

export interface BuiltLandmarks {
  group: THREE.Group;
  colliders: OrientedBoxCollider[];
  walkableSurfaces: WalkableSurface[];
  interactables: Interactable[];
}

function createSignpostTexture(line1: string, line2: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#382a1e';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#241911';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.fillStyle = '#e5d5b5';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(line1, 256, 68);
  ctx.fillStyle = '#bfab88';
  ctx.font = '24px Georgia, serif';
  ctx.fillText(line2, 256, 118);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Builds the bespoke medieval hero landmarks of the village using real Poly Haven PBR materials & 3D models:
 * 1. Town Entrance Stone Archway Gatehouse + Wooden Directional Signpost
 * 2. Central Square Stone Village Well with slate canopy roof, iron crank & oak water bucket
 * 3. Three Covered Timber Market Stalls stocked with Poly Haven baskets, crates, barrels & pots
 * 4. Walkable Arched Stone River Bridge with masonry piers, parapets & hanging oil lanterns
 * 5. Low Mossy Stone Retaining / Garden Walls along alleys and roadsides
 */
export function buildVillageLandmarks(
  assets: AssetManager,
  lighting: LightingSystem,
  fx: AtmosphereFX
): BuiltLandmarks {
  const group = new THREE.Group();
  group.name = 'village_landmarks';
  const colliders: OrientedBoxCollider[] = [];
  const walkableSurfaces: WalkableSurface[] = [];
  const interactables: Interactable[] = [];

  const stoneArchMat = assets.createPbrMaterial('castle_wall_varriation', {
    repeatX: 2.5,
    repeatY: 2.5,
    wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.55 },
  });
  const oldStoneMat = assets.createPbrMaterial('old_stone_wall', {
    repeatX: 2.2,
    repeatY: 1.8,
    wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.52 },
  });
  const cobbleDeckMat = assets.createPbrMaterial('cobblestone_01', {
    repeatX: 6.5,
    repeatY: 2.2,
    wet: { mode: 'road', puddleThreshold: 0.54 },
  });
  const timberMat = assets.createPbrMaterial('dark_wooden_planks', {
    repeatX: 1.5,
    repeatY: 1.5,
    wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.18 },
  });
  const plankMat = assets.createPbrMaterial('weathered_planks', {
    repeatX: 1.8,
    repeatY: 1.8,
    wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.2 },
  });
  const slateRoofMat = assets.createPbrMaterial('roof_slates_02', {
    repeatX: 2.4,
    repeatY: 1.6,
    wet: { mode: 'roof' },
  });
  const clayRoofMat = assets.createPbrMaterial('clay_roof_tiles_02', {
    repeatX: 2.4,
    repeatY: 1.4,
    wet: { mode: 'roof' },
  });
  const ironMat = assets.createPbrMaterial('rust_coarse_01', {
    repeatX: 1,
    repeatY: 1,
    metalness: 0.85,
  });

  // ============================================================
  // 1. TOWN ENTRANCE STONE ARCHWAY GATE (South, z = +37.5)
  // ============================================================
  const gateX = -1.6;
  const gateZ = 37.5;
  const gateY = getTerrainHeight(gateX, gateZ);
  const gateAngle = 0.14;
  const gate = new THREE.Group();
  gate.position.set(gateX, gateY, gateZ);
  gate.rotation.y = gateAngle;

  // Heavy flanking stone buttress piers (5.2m clear road span between them!)
  for (const sx of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.1, 6.2, 2.3), stoneArchMat);
    pier.position.set(sx * 3.65, 2.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    gate.add(pier);

    // Tapered stone buttress base
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.2, 2.75), oldStoneMat);
    buttress.position.set(sx * 3.8, 0.5, 0);
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    gate.add(buttress);

    // Extending low village curtain wall wings fading into rocky embankments
    const wing = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.2, 1.05), stoneArchMat);
    wing.position.set(sx * 7.6, 1.1, 0.4 * sx);
    wing.rotation.y = -sx * 0.22;
    wing.castShadow = true;
    wing.receiveShadow = true;
    gate.add(wing);

    // Pier collider
    const wp = new THREE.Vector3(sx * 3.65, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), gateAngle);
    colliders.push({
      cx: gateX + wp.x,
      cz: gateZ + wp.z,
      hx: 1.3,
      hz: 1.35,
      minY: gateY - 1,
      maxY: gateY + 6,
      angle: gateAngle,
      label: 'entrance_gate_pier',
    });
  }

  // Semicircular stone voussoir arch spanning the 5.2m road opening
  const archSpanR = 2.68;
  const voussoirs = 13;
  for (let i = 0; i < voussoirs; i++) {
    const a = (i / (voussoirs - 1)) * Math.PI;
    const vx = Math.cos(a) * archSpanR;
    const vy = 3.25 + Math.sin(a) * (archSpanR * 0.65);
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 2.15), i === 6 ? oldStoneMat : stoneArchMat);
    block.position.set(vx, vy, 0);
    block.rotation.z = a - Math.PI / 2;
    block.castShadow = true;
    block.receiveShadow = true;
    gate.add(block);
  }

  // Spandrel masonry lintel & pitched slate gatehouse cap roof
  const lintelWall = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.65, 2.05), stoneArchMat);
  lintelWall.position.set(0, 5.45, 0);
  lintelWall.castShadow = true;
  lintelWall.receiveShadow = true;
  gate.add(lintelWall);

  for (const sz of [-1, 1]) {
    const roofSlope = new THREE.Mesh(new THREE.BoxGeometry(10.3, 0.16, 1.95), clayRoofMat);
    roofSlope.position.set(0, 6.75, sz * 0.72);
    roofSlope.rotation.x = sz * 0.56;
    roofSlope.castShadow = true;
    roofSlope.receiveShadow = true;
    gate.add(roofSlope);
  }

  // Wall-mounted iron gate lanterns glowing warmly to welcome travelers!
  if (assets.models.has('street_lamp_02')) {
    for (const sx of [-1, 1]) {
      const lamp = assets.instantiateModel('street_lamp_02', {
        position: [sx * 2.7, 3.25, 1.2],
        scale: 1.05,
      });
      gate.add(lamp);
      const lWorld = new THREE.Vector3(sx * 2.7, 3.55, 1.42)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), gateAngle)
        .add(new THREE.Vector3(gateX, gateY, gateZ));
      lighting.registerLanternLight(lWorld, { color: 0xffa652, intensity: 11, distance: 16 });
      fx.addLanternHalo(lWorld, 1.25);
    }
  }
  group.add(gate);

  // Wooden Directional Signpost beside Entrance Road (z = 42.5)
  const spX = 1.9;
  const spZ = 42.8;
  const spY = getTerrainHeight(spX, spZ);
  const signpost = new THREE.Group();
  signpost.position.set(spX, spY, spZ);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.75, 8), timberMat);
  post.position.y = 1.3;
  post.castShadow = true;
  signpost.add(post);

  const boardTex1 = createSignpostTexture('RAINHAVEN VILLAGE', '← 广场 · 酒馆 · 石桥');
  const boardMat1 = assets.registerMaterial(new THREE.MeshStandardMaterial({ map: boardTex1, roughness: 0.76 }));
  const board1 = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 0.06), boardMat1);
  board1.position.set(-0.45, 2.22, 0.06);
  board1.rotation.y = -0.35;
  board1.castShadow = true;
  signpost.add(board1);

  const boardTex2 = createSignpostTexture('OVERLOOK HILL', '↑ 北坡观景台 120步');
  const boardMat2 = assets.registerMaterial(new THREE.MeshStandardMaterial({ map: boardTex2, roughness: 0.76 }));
  const board2 = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.36, 0.06), boardMat2);
  board2.position.set(0.32, 1.78, -0.05);
  board2.rotation.y = 0.25;
  board2.castShadow = true;
  signpost.add(board2);

  if (assets.models.has('Lantern_01')) {
    signpost.add(assets.instantiateModel('Lantern_01', { position: [-0.96, 1.72, 0.28], scale: 0.85 }));
    const slPos = new THREE.Vector3(spX - 0.96, spY + 1.9, spZ + 0.28);
    lighting.registerLanternLight(slPos, { color: 0xffa852, intensity: 6.5, distance: 10 });
    fx.addLanternHalo(slPos, 0.85);
  }
  group.add(signpost);

  interactables.push({
    id: 'entrance_signpost',
    position: new THREE.Vector3(spX, spY + 1.6, spZ),
    radius: 3.0,
    getPrompt: () => '阅读小镇木质路牌',
    onInteract: () => '路牌刻着：“雨谷镇 · 前往中央广场、雨后酒馆、东河石桥与北坡观景台”',
  });

  // ============================================================
  // 2. CENTRAL SQUARE STONE VILLAGE WELL (Center, x = -0.8, z = 1.2)
  // ============================================================
  const wellX = -0.8;
  const wellZ = 1.2;
  const wellY = getTerrainHeight(wellX, wellZ);
  const well = new THREE.Group();
  well.position.set(wellX, wellY, wellZ);

  // Two circular stepped mossy stone foundation rings
  const stepRing = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.15, 0.26, 16), oldStoneMat);
  stepRing.position.y = 0.12;
  stepRing.receiveShadow = true;
  stepRing.castShadow = true;
  well.add(stepRing);

  // Hollow stone well wall cylinder (outer ring + recessed dark reflective well water inside!)
  const wellWall = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.38, 1.05, 16, 1, true), stoneArchMat);
  wellWall.position.y = 0.72;
  wellWall.castShadow = true;
  wellWall.receiveShadow = true;
  well.add(wellWall);

  const wellRim = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.14, 8, 18), oldStoneMat);
  wellRim.rotation.x = Math.PI / 2;
  wellRim.position.y = 1.22;
  wellRim.castShadow = true;
  well.add(wellRim);

  // Dark wet reflective water inside the well
  const wellWater = new THREE.Mesh(
    new THREE.CircleGeometry(1.12, 16),
    new THREE.MeshStandardMaterial({ color: 0x0a1318, roughness: 0.06, metalness: 0.25 })
  );
  wellWater.rotation.x = -Math.PI / 2;
  wellWater.position.y = 0.62;
  well.add(wellWater);

  // Heavy oak timber A-frame posts supporting pitched slate well canopy roof
  for (const sx of [-1, 1]) {
    const wPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.35, 0.18), timberMat);
    wPost.position.set(sx * 1.18, 2.18, 0);
    wPost.castShadow = true;
    well.add(wPost);
  }
  // Wooden windlass roller & iron crank handle
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.32, 10), plankMat);
  roller.rotation.z = Math.PI / 2;
  roller.position.y = 2.48;
  well.add(roller);

  const crank = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), ironMat);
  crank.userData.noMerge = true;
  crank.position.set(1.36, 2.36, 0);
  well.add(crank);

  // Hanging rope & real Poly Haven wooden_bucket_01!
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.1, 6), plankMat);
  rope.position.set(0, 1.92, 0);
  well.add(rope);
  if (assets.models.has('wooden_bucket_01')) {
    well.add(assets.instantiateModel('wooden_bucket_01', { position: [0, 1.28, 0], scale: 0.92 }));
    // Second bucket resting wet on the stone base!
    well.add(assets.instantiateModel('wooden_bucket_01', { position: [1.55, 0.24, 0.72], scale: 1.0, rotationY: 0.7 }));
  }

  // Pitched Slate Roof Canopy over well
  for (const sz of [-1, 1]) {
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.11, 1.65), slateRoofMat);
    canopy.position.set(0, 3.65, sz * 0.58);
    canopy.rotation.x = sz * 0.62;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    well.add(canopy);
  }
  const wellRidge = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 3.12, 6), slateRoofMat);
  wellRidge.rotation.z = Math.PI / 2;
  wellRidge.position.y = 4.14;
  well.add(wellRidge);

  if (assets.models.has('Lantern_01')) {
    well.add(assets.instantiateModel('Lantern_01', { position: [1.18, 2.8, 0.36], scale: 0.85 }));
    const wlPos = new THREE.Vector3(wellX + 1.18, wellY + 2.95, wellZ + 0.36);
    lighting.registerLanternLight(wlPos, { color: 0xffab52, intensity: 10.5, distance: 15 });
    fx.addLanternHalo(wlPos, 1.1);
  }

  group.add(well);
  colliders.push({
    cx: wellX,
    cz: wellZ,
    hx: 1.62,
    hz: 1.62,
    minY: wellY - 0.5,
    maxY: wellY + 4.0,
    angle: 0,
    label: 'square_well',
  });

  let bucketRaised = true;
  interactables.push({
    id: 'village_well',
    position: new THREE.Vector3(wellX, wellY + 1.4, wellZ),
    radius: 3.1,
    getPrompt: () => (bucketRaised ? '摇动绞盘放下水桶' : '摇动绞盘打起井水'),
    onInteract: () => {
      bucketRaised = !bucketRaised;
      crank.rotation.x += 1.4;
      return bucketRaised ? '木桶打起了清凉的雨水井水，水珠滴回井底' : '木桶缓缓沉入深井，激起微弱的水声回响';
    },
  });

  // ============================================================
  // 3. THREE MEDIEVAL TIMBER MARKET STALLS AROUND CENTRAL SQUARE
  // ============================================================
  const stallSpecs = [
    { x: -7.2, z: 5.5, rot: 0.55, roofColor: 0x6b3a2e },
    { x: 6.8, z: 5.8, rot: -0.68, roofColor: 0x3b4d3e },
    { x: -6.8, z: -5.4, rot: 2.38, roofColor: 0x5d4c38 },
  ];

  for (let idx = 0; idx < stallSpecs.length; idx++) {
    const s = stallSpecs[idx];
    const sy = getTerrainHeight(s.x, s.z);
    const stall = new THREE.Group();
    stall.position.set(s.x, sy, s.z);
    stall.rotation.y = s.rot;

    const sw = 3.2;
    const sd = 1.65;
    // Counter base & oak plank table top
    const counter = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.92, sd), plankMat);
    counter.position.set(0, 0.46, 0);
    counter.castShadow = true;
    counter.receiveShadow = true;
    stall.add(counter);

    // 4 Corner timber canopy posts
    for (const px of [-sw * 0.46, sw * 0.46]) {
      for (const pz of [-sd * 0.45, sd * 0.45]) {
        const h = pz < 0 ? 2.55 : 2.25;
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.11, h, 0.11), timberMat);
        p.position.set(px, h * 0.5, pz);
        p.castShadow = true;
        stall.add(p);
      }
    }

    // Draped weathered cloth/plank awning canopy
    const clothMat = assets.createPbrMaterial('weathered_planks', {
      repeatX: 2,
      repeatY: 1,
      color: s.roofColor,
      wet: { mode: 'roof' },
    });
    const awning = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.55, 0.08, sd + 0.72), clothMat);
    awning.position.set(0, 2.42, 0.05);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    awning.receiveShadow = true;
    stall.add(awning);

    // Stock market stall with real Poly Haven props!
    if (assets.models.has('wicker_basket_01')) {
      stall.add(assets.instantiateModel('wicker_basket_01', { position: [-0.85, 0.92, 0.1], scale: 1.0, rotationY: 0.3 }));
      stall.add(assets.instantiateModel('wicker_basket_01', { position: [0.05, 0.92, -0.1], scale: 0.92, rotationY: -0.4 }));
    }
    if (assets.models.has('ceramic_pot')) {
      stall.add(assets.instantiateModel('ceramic_pot', { position: [0.95, 0.92, 0.15], scale: 1.15 }));
    }
    if (assets.models.has('wine_barrel_01')) {
      stall.add(assets.instantiateModel('wine_barrel_01', { position: [sw * 0.5 + 0.55, 0, -0.15], scale: 0.96 }));
    }
    if (assets.models.has('wooden_crate_01')) {
      stall.add(assets.instantiateModel('wooden_crate_01', { position: [-sw * 0.5 - 0.65, 0, 0.12], scale: 0.88, rotationY: 0.25 }));
    }
    if (assets.models.has('Lantern_01') && idx < 2) {
      stall.add(assets.instantiateModel('Lantern_01', { position: [sw * 0.44, 1.85, sd * 0.48], scale: 0.85 }));
      const lp = new THREE.Vector3(sw * 0.44, 2.02, sd * 0.48)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), s.rot)
        .add(new THREE.Vector3(s.x, sy, s.z));
      lighting.registerLanternLight(lp, { color: 0xffa652, intensity: 8.5, distance: 12 });
      fx.addLanternHalo(lp, 0.95);
    }

    group.add(stall);
    colliders.push({
      cx: s.x,
      cz: s.z,
      hx: sw * 0.5 + 0.25,
      hz: sd * 0.5 + 0.25,
      minY: sy - 0.5,
      maxY: sy + 2.6,
      angle: s.rot,
      label: `market_stall_${idx}`,
    });
  }

  // ============================================================
  // 4. WALKABLE ARCHED STONE RIVER BRIDGE (East, x = 15..31, z = -4.0)
  // ============================================================
  const bridgeZ = -4.0;
  const bridgeCenterX = getRiverCenterX(bridgeZ); // ~20.8
  const bridgeLen = 15.6;
  const bridgeHalfLen = bridgeLen * 0.5;
  const bridgeW = 4.4;
  const deckBaseY = 0.02;
  const archRise = 1.15;

  const bridgeDeckHeight = (x: number) => {
    const t = (x - bridgeCenterX) / bridgeHalfLen; // -1 .. +1
    const c = Math.max(-1, Math.min(1, t));
    return deckBaseY + Math.cos(c * Math.PI * 0.5) * archRise;
  };

  const bridge = new THREE.Group();
  bridge.name = 'stone_river_bridge';

  // Smooth continuous ExtrudeGeometry masonry arch bridge body (true curved arch vault — zero stair-steps!)
  const archShape = new THREE.Shape();
  const profileSamples = 32;
  // Top deck profile left -> right
  for (let i = 0; i <= profileSamples; i++) {
    const x = -bridgeHalfLen + (i / profileSamples) * bridgeLen;
    const y = bridgeDeckHeight(bridgeCenterX + x) - 0.14;
    if (i === 0) archShape.moveTo(x, y);
    else archShape.lineTo(x, y);
  }
  // Right abutment down into riverbed
  archShape.lineTo(bridgeHalfLen, -2.5);
  archShape.lineTo(4.6, -2.5);
  // Smooth semicircular underside arch vault right -> left over the river
  const vaultSegs = 24;
  for (let i = 0; i <= vaultSegs; i++) {
    const a = (i / vaultSegs) * Math.PI;
    const vx = Math.cos(a) * 4.6;
    const vy = -1.65 + Math.sin(a) * 2.25;
    archShape.lineTo(vx, vy);
  }
  archShape.lineTo(-4.6, -2.5);
  archShape.lineTo(-bridgeHalfLen, -2.5);
  archShape.closePath();

  const archVaultGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: bridgeW - 0.12,
    bevelEnabled: false,
  });
  archVaultGeo.translate(bridgeCenterX, 0, bridgeZ - (bridgeW - 0.12) * 0.5);
  // Normalize UVs in real-world meters so stone blocks wrap crisply across the entire arch
  const avPos = archVaultGeo.attributes.position;
  const avNorm = archVaultGeo.attributes.normal;
  const avUv = archVaultGeo.attributes.uv;
  for (let i = 0; i < avPos.count; i++) {
    const nx = Math.abs(avNorm.getX(i));
    const ny = Math.abs(avNorm.getY(i));
    if (ny > 0.6) avUv.setXY(i, avPos.getX(i) / 2.6, avPos.getZ(i) / 2.6);
    else if (nx > 0.6) avUv.setXY(i, avPos.getZ(i) / 2.6, avPos.getY(i) / 2.6);
    else avUv.setXY(i, avPos.getX(i) / 2.6, avPos.getY(i) / 2.6);
  }
  const archVaultMesh = new THREE.Mesh(archVaultGeo, stoneArchMat);
  archVaultMesh.castShadow = true;
  archVaultMesh.receiveShadow = true;
  bridge.add(archVaultMesh);

  // Segmented arched cobblestone roadway top deck + stone parapet walls + coping stones
  const segs = 22;
  const segLen = bridgeLen / segs;
  for (let i = 0; i < segs; i++) {
    const x0 = bridgeCenterX - bridgeHalfLen + i * segLen;
    const x1 = x0 + segLen;
    const xm = (x0 + x1) * 0.5;
    const y0 = bridgeDeckHeight(x0);
    const y1 = bridgeDeckHeight(x1);
    const ym = (y0 + y1) * 0.5;
    const slopeAng = Math.atan2(y1 - y0, x1 - x0);

    // Roadway slab slightly recessed inside parapets (no dark overhang strip outside!)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.12, 0.24, bridgeW - 0.52), cobbleDeckMat);
    slab.position.set(xm, ym - 0.1, bridgeZ);
    slab.rotation.z = slopeAng;
    slab.castShadow = true;
    slab.receiveShadow = true;
    bridge.add(slab);

    // Left & Right Stone Parapet Walls (0.92m tall) + chamfered coping stones
    for (const sz of [-1, 1]) {
      const pz = bridgeZ + sz * (bridgeW * 0.5 - 0.22);
      const para = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.1, 1.02, 0.44), oldStoneMat);
      para.position.set(xm, ym + 0.36, pz);
      para.rotation.z = slopeAng;
      para.castShadow = true;
      para.receiveShadow = true;
      bridge.add(para);

      const cope = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.12, 0.12, 0.54), stoneArchMat);
      cope.position.set(xm, ym + 0.9, pz);
      cope.rotation.z = slopeAng;
      cope.castShadow = true;
      bridge.add(cope);
    }
  }

  // Heavy mossy river piers standing firmly in the stream bed
  for (const sx of [-1, 1]) {
    const px = bridgeCenterX + sx * 4.55;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.65, 3.2, bridgeW + 0.85), stoneArchMat);
    pier.position.set(px, -1.35, bridgeZ);
    pier.castShadow = true;
    pier.receiveShadow = true;
    bridge.add(pier);
  }

  // Four corner stone bridge bollards topped with warm glowing Poly Haven lanterns!
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = bridgeCenterX + sx * (bridgeHalfLen - 0.4);
      const bz = bridgeZ + sz * (bridgeW * 0.5 - 0.22);
      const by = bridgeDeckHeight(bx);
      const bollard = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.32, 0.68), oldStoneMat);
      bollard.position.set(bx, by + 0.6, bz);
      bollard.castShadow = true;
      bridge.add(bollard);

      if (sz === -1 && assets.models.has('wooden_lantern_01')) {
        bridge.add(assets.instantiateModel('wooden_lantern_01', { position: [bx, by + 1.26, bz], scale: 1.05 }));
        const lp = new THREE.Vector3(bx, by + 1.52, bz);
        lighting.registerLanternLight(lp, { color: 0xffa64d, intensity: 11.5, distance: 16 });
        fx.addLanternHalo(lp, 1.2);
      }
    }
  }

  // Central bridge iron lantern post hanging over the river
  if (assets.models.has('street_lamp_01')) {
    const midY = bridgeDeckHeight(bridgeCenterX);
    bridge.add(
      assets.instantiateModel('street_lamp_01', {
        position: [bridgeCenterX, midY + 0.82, bridgeZ - bridgeW * 0.5 + 0.22],
        scale: 0.72,
      })
    );
    const mlPos = new THREE.Vector3(bridgeCenterX, midY + 3.45, bridgeZ - bridgeW * 0.5 + 0.35);
    lighting.registerLanternLight(mlPos, { color: 0xffab56, intensity: 14.0, distance: 19 });
    fx.addLanternHalo(mlPos, 1.45);
  }

  group.add(bridge);

  // Parapet colliders so player walks safely across the bridge without falling into river!
  for (const sz of [-1, 1]) {
    colliders.push({
      cx: bridgeCenterX,
      cz: bridgeZ + sz * (bridgeW * 0.5 - 0.15),
      hx: bridgeHalfLen,
      hz: 0.32,
      minY: -2.0,
      maxY: 3.5,
      angle: 0,
      label: 'bridge_parapet',
    });
  }

  // Smooth walkable arched bridge deck surface
  walkableSurfaces.push({
    surfaceType: 'stone',
    label: 'stone_river_bridge',
    sampleHeight: (x, z) => {
      if (Math.abs(x - bridgeCenterX) <= bridgeHalfLen + 0.35 && Math.abs(z - bridgeZ) <= bridgeW * 0.5 - 0.18) {
        return bridgeDeckHeight(x) + 0.04;
      }
      return null;
    },
  });

  // ============================================================
  // 5. LOW MOSSY STONE ALLEY & ROADSIDE WALLS
  // ============================================================
  const lowWalls: Array<{ x: number; z: number; len: number; h: number; rot: number }> = [
    { x: -16.5, z: 9.8, len: 6.5, h: 1.35, rot: 0.12 },
    { x: -24.0, z: -2.2, len: 5.8, h: 1.5, rot: -0.35 },
    { x: 13.8, z: 4.6, len: 5.5, h: 1.15, rot: 1.42 },
    { x: 14.2, z: -10.2, len: 4.8, h: 1.2, rot: 1.25 },
    { x: -11.0, z: -15.5, len: 5.2, h: 1.3, rot: -0.45 },
  ];
  for (let i = 0; i < lowWalls.length; i++) {
    const lw = lowWalls[i];
    const ly = getTerrainHeight(lw.x, lw.z);
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(lw.len, lw.h + 0.6, 0.52), oldStoneMat);
    wMesh.position.set(lw.x, ly + lw.h * 0.5 - 0.3, lw.z);
    wMesh.rotation.y = lw.rot;
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    group.add(wMesh);

    const wCap = new THREE.Mesh(new THREE.BoxGeometry(lw.len + 0.12, 0.12, 0.64), stoneArchMat);
    wCap.position.set(lw.x, ly + lw.h + 0.04, lw.z);
    wCap.rotation.y = lw.rot;
    wCap.castShadow = true;
    group.add(wCap);

    colliders.push({
      cx: lw.x,
      cz: lw.z,
      hx: lw.len * 0.5 + 0.1,
      hz: 0.34,
      minY: ly - 0.5,
      maxY: ly + lw.h + 0.2,
      angle: lw.rot,
      label: `alley_wall_${i}`,
    });
  }

  // Batch all static landmark stonework/timber (gatehouse voussoirs, well base, bridge segments, parapets, walls)
  mergeStaticByMaterial(group);

  return { group, colliders, walkableSurfaces, interactables };
}
