import * as THREE from 'three';
import type { AssetManager } from '../engine/AssetManager';
import { mergeStaticByMaterial } from '../engine/GeometryOptimizer';
import type { LightingSystem } from '../engine/LightingSystem';
import type { Interactable, OrientedBoxCollider, WalkableSurface } from '../types';

export interface HouseSpec {
  id: string;
  x: number;
  z: number;
  groundY: number;
  rotationY: number;
  width: number;       // X local width (m)
  depth: number;       // Z local depth (m)
  groundFloorH: number;
  upperFloorH: number;
  roofPitchH: number;
  lowerMatId: 'old_stone_wall' | 'castle_wall_varriation' | 'mixed_brick_wall';
  plasterMatId: 'medieval_wall_01' | 'painted_plaster_wall';
  plasterTint: number;
  roofMatId: 'ceramic_roof_01' | 'clay_roof_tiles_02' | 'roof_slates_02';
  hasDormer?: boolean;
  hasChimney?: boolean;
  hasAwning?: boolean;
  litWindows?: boolean;
  doorOnFront?: boolean;
  useCastleDoor?: boolean;
}

export interface BuiltStructure {
  group: THREE.Group;
  colliders: OrientedBoxCollider[];
  walkableSurfaces: WalkableSurface[];
  chimneyTops: THREE.Vector3[];
  eavesDripPoints: THREE.Vector3[];
  interactables: Interactable[];
}

/**
 * Generates a warm leaded-glass window texture with subtle interior warmth & curtain silhouette
 * so glowing cottage windows at dusk look genuinely inhabited (never flat neon rectangles).
 */
function createWindowGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext('2d')!;

  // Warm candlelit room gradient — warmer/brighter near lower-middle, softly shadowed near upper corners
  const grad = ctx.createRadialGradient(128, 220, 18, 128, 190, 210);
  grad.addColorStop(0, '#ffe3a3');
  grad.addColorStop(0.45, '#e89d47');
  grad.addColorStop(0.82, '#8b4c1d');
  grad.addColorStop(1, '#3b200e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 384);

  // Soft interior drapery shadows on upper left & right edges
  ctx.fillStyle = 'rgba(28, 14, 7, 0.42)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(76, 0);
  ctx.quadraticCurveTo(42, 160, 18, 384);
  ctx.lineTo(0, 384);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(180, 0);
  ctx.quadraticCurveTo(214, 160, 238, 384);
  ctx.lineTo(256, 384);
  ctx.closePath();
  ctx.fill();

  // Subtle diamond leaded-glass cames
  ctx.strokeStyle = 'rgba(22, 18, 15, 0.55)';
  ctx.lineWidth = 3;
  for (let i = -384; i < 640; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 384);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 384);
    ctx.stroke();
  }

  // Main wooden cross mullions
  ctx.fillStyle = '#241a12';
  ctx.fillRect(122, 0, 12, 384);
  ctx.fillRect(0, 184, 256, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTavernSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#2c2017';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle weathered plank lines
  ctx.strokeStyle = 'rgba(12, 8, 5, 0.45)';
  ctx.lineWidth = 3;
  for (let y = 42; y < 256; y += 42) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Painted gilded border
  ctx.strokeStyle = '#c99b52';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 476, 220);
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 456, 200);

  // Painted crown emblem & tavern name
  ctx.fillStyle = '#e0b364';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('THE RAIN & CROWN', 256, 118);

  ctx.fillStyle = '#cbb38a';
  ctx.font = '22px Georgia, serif';
  ctx.fillText('— TAVERN & INN · EST. 1482 —', 256, 166);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFirePlumeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Layered soft organic fire lick gradients (never geometric cones!)
  const drawLick = (cx: number, cy: number, rx: number, ry: number, stops: Array<[number, string]>) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    for (const [t, col] of stops) g.addColorStop(t, col);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Outer warm orange glow body
  drawLick(128, 168, 72, 118, [
    [0, 'rgba(255, 195, 80, 0.85)'],
    [0.45, 'rgba(245, 102, 24, 0.62)'],
    [0.82, 'rgba(180, 38, 8, 0.18)'],
    [1, 'rgba(0, 0, 0, 0)'],
  ]);
  // Flickering twin upper tongues
  drawLick(106, 120, 34, 82, [
    [0, 'rgba(255, 224, 132, 0.82)'],
    [0.5, 'rgba(250, 128, 32, 0.45)'],
    [1, 'rgba(0, 0, 0, 0)'],
  ]);
  drawLick(152, 134, 30, 74, [
    [0, 'rgba(255, 212, 118, 0.78)'],
    [0.5, 'rgba(242, 112, 26, 0.42)'],
    [1, 'rgba(0, 0, 0, 0)'],
  ]);
  // Hot white-gold hearth core
  drawLick(128, 186, 36, 48, [
    [0, 'rgba(255, 248, 210, 0.96)'],
    [0.55, 'rgba(255, 198, 92, 0.65)'],
    [1, 'rgba(0, 0, 0, 0)'],
  ]);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ArchitectureBuilder {
  private assets: AssetManager;
  private lighting: LightingSystem;

  private beamMat: THREE.MeshStandardMaterial;
  private plankMat: THREE.MeshStandardMaterial;
  private stoneBaseMat: THREE.MeshStandardMaterial;
  private mossTrimMat: THREE.MeshStandardMaterial;
  private brickMat: THREE.MeshStandardMaterial;
  private ironMat: THREE.MeshStandardMaterial;
  private darkGlassMat: THREE.MeshStandardMaterial;
  private windowTex: THREE.CanvasTexture;
  private signTex: THREE.CanvasTexture;

  constructor(assets: AssetManager, lighting: LightingSystem) {
    this.assets = assets;
    this.lighting = lighting;

    this.beamMat = assets.createPbrMaterial('dark_wooden_planks', {
      repeatX: 1.4,
      repeatY: 1.4,
      color: 0x8f7a68,
      wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.15 },
    });
    this.plankMat = assets.createPbrMaterial('weathered_planks', {
      repeatX: 1.6,
      repeatY: 1.6,
      wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.2 },
    });
    this.stoneBaseMat = assets.createPbrMaterial('castle_wall_varriation', {
      repeatX: 3.5,
      repeatY: 1.5,
      wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.55 },
    });
    this.mossTrimMat = assets.createPbrMaterial('mossy_rock', {
      repeatX: 3.0,
      repeatY: 0.7,
      wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.65 },
    });
    this.brickMat = assets.createPbrMaterial('medieval_red_brick', {
      repeatX: 1.6,
      repeatY: 2.8,
      wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.28 },
    });
    this.ironMat = assets.createPbrMaterial('rust_coarse_01', {
      repeatX: 1,
      repeatY: 1,
      metalness: 0.82,
    });
    this.darkGlassMat = assets.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x161d26,
        roughness: 0.12,
        metalness: 0.25,
        envMapIntensity: 1.6,
      })
    );
    this.windowTex = createWindowGlowTexture();
    this.signTex = createTavernSignTexture();
  }

  private createLitWindowMaterial(intensity = 2.2): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map: this.windowTex,
      emissiveMap: this.windowTex,
      emissive: new THREE.Color(0xffb45c),
      emissiveIntensity: intensity,
      roughness: 0.16,
      metalness: 0.1,
    });
    mat.userData.baseEmissive = intensity;
    this.lighting.emissiveWindows.push(mat);
    return this.assets.registerMaterial(mat);
  }

  /**
   * Builds a multi-story European medieval half-timbered house with:
   * - Deep rough-stone foundation + damp mossy skirt + stone water-table ledge
   * - Stone/brick ground floor with corner stone quoins
   * - Jettied overhanging upper floor on wooden corbel brackets
   * - True 3D protruding dark oak framing (posts, girts, diagonal braces) over textured lime plaster
   * - Recessed leaded windows with timber sills, shutters, and warm interior glow
   * - Steep pitched tiled/slate roof with generous overhanging eaves, exposed rafter tails, bargeboards, ridge cap
   * - Optional gable dormer, brick chimney with pots, wooden rain awning, stone entrance steps!
   */
  public buildMedievalHouse(spec: HouseSpec): BuiltStructure {
    const group = new THREE.Group();
    group.name = `house_${spec.id}`;
    group.position.set(spec.x, spec.groundY, spec.z);
    group.rotation.y = spec.rotationY;

    const W = spec.width;
    const D = spec.depth;
    const H1 = spec.groundFloorH;
    const H2 = spec.upperFloorH;
    const RH = spec.roofPitchH;
    const plinthH = 0.65;
    const jetty = 0.28; // Medieval upper floor overhang!

    const lowerMat = this.assets.createPbrMaterial(spec.lowerMatId, {
      worldSize: [W * 0.95, H1 * 0.95],
      wet: { mode: 'wall', wallBaseY: spec.groundY, mossStrength: 0.48 },
    });
    const plasterMat = this.assets.createPbrMaterial(spec.plasterMatId, {
      worldSize: [(W + jetty * 2) * 0.65, H2 * 0.75],
      color: spec.plasterTint,
      normalScale: 0.65,
      wet: { mode: 'wall', wallBaseY: spec.groundY + H1, mossStrength: 0.16 },
    });
    const roofMat = this.assets.createPbrMaterial(spec.roofMatId, {
      worldSize: [D + 1.4, Math.hypot(W * 0.5 + 0.85, RH)],
      wet: { mode: 'roof' },
    });

    // 1. Deep stone foundation extending 2.2m underground so slopes never expose air gaps
    const foundDepth = 2.2 + plinthH;
    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.28, foundDepth, D + 0.28),
      this.stoneBaseMat
    );
    foundation.position.y = plinthH - foundDepth * 0.5;
    foundation.castShadow = true;
    foundation.receiveShadow = true;
    group.add(foundation);

    // Mossy damp skirt along the lowest visible masonry edge
    const mossSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.34, 0.38, D + 0.34),
      this.mossTrimMat
    );
    mossSkirt.position.y = 0.16;
    mossSkirt.receiveShadow = true;
    group.add(mossSkirt);

    // Chamfered stone plinth cap ledge
    const plinthCap = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.36, 0.12, D + 0.36),
      this.stoneBaseMat
    );
    plinthCap.position.y = plinthH + 0.04;
    plinthCap.castShadow = true;
    plinthCap.receiveShadow = true;
    group.add(plinthCap);

    // 2. Ground Floor Stone/Brick Body
    const groundBody = new THREE.Mesh(new THREE.BoxGeometry(W, H1, D), lowerMat);
    groundBody.position.y = plinthH + H1 * 0.5;
    groundBody.castShadow = true;
    groundBody.receiveShadow = true;
    group.add(groundBody);

    // Corner stone quoins on ground floor for crisp medieval masonry detail
    const quoinH = 0.36;
    const numQuoins = Math.floor(H1 / (quoinH + 0.08));
    for (let i = 0; i < numQuoins; i++) {
      const qy = plinthH + 0.24 + i * (quoinH + 0.08);
      const longX = i % 2 === 0;
      const qx = longX ? 0.55 : 0.34;
      const qz = longX ? 0.34 : 0.55;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const quoin = new THREE.Mesh(new THREE.BoxGeometry(qx, quoinH, qz), this.stoneBaseMat);
          quoin.position.set(sx * (W * 0.5 - qx * 0.5 + 0.04), qy, sz * (D * 0.5 - qz * 0.5 + 0.04));
          quoin.castShadow = true;
          quoin.receiveShadow = true;
          group.add(quoin);
        }
      }
    }

    // 3. Jetty Bressummer Beams & Carved Corbel Brackets supporting Upper Story
    const jettyY = plinthH + H1;
    const W2 = W + jetty * 2;
    const D2 = D + jetty * 2;

    const bressummer = new THREE.Mesh(new THREE.BoxGeometry(W2 + 0.14, 0.22, D2 + 0.14), this.beamMat);
    bressummer.position.y = jettyY + 0.06;
    bressummer.castShadow = true;
    bressummer.receiveShadow = true;
    group.add(bressummer);

    // Corbel brackets under front & back overhangs
    const corbelCountX = Math.max(3, Math.round(W / 1.8) + 1);
    for (let i = 0; i < corbelCountX; i++) {
      const bx = -W * 0.44 + (i / (corbelCountX - 1)) * (W * 0.88);
      for (const sz of [-1, 1]) {
        const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.34), this.beamMat);
        corbel.position.set(bx, jettyY - 0.16, sz * (D * 0.5 + 0.08));
        corbel.rotation.x = sz * 0.38;
        corbel.castShadow = true;
        group.add(corbel);
      }
    }

    // 4. Upper Floor Plaster Core + True 3D Half-Timber Framing
    const upperBody = new THREE.Mesh(new THREE.BoxGeometry(W2, H2, D2), plasterMat);
    upperBody.position.y = jettyY + 0.12 + H2 * 0.5;
    upperBody.castShadow = true;
    upperBody.receiveShadow = true;
    group.add(upperBody);

    this.addHalfTimberFrame(group, W2, D2, jettyY + 0.12, H2);

    // 5. Gable Triangles + Steep Pitched Tiled Roof + Exposed Rafter Tails + Bargeboards
    const roofBaseY = jettyY + 0.12 + H2;
    this.addGableAndRoof(group, W2, D2, roofBaseY, RH, plasterMat, roofMat);

    // 6. Front Doorway + Stone Steps + Rain Canopy Hood
    if (spec.doorOnFront !== false) {
      this.addDoorway(group, 0, plinthH, D * 0.5, spec.useCastleDoor ?? false);
    }

    // 7. Recessed Multi-Pane Leaded Windows (Front, Back, Left, Right)
    const litMat = spec.litWindows !== false ? this.createLitWindowMaterial(2.1 + Math.random() * 0.5) : this.darkGlassMat;
    const altLitMat = Math.random() < 0.72 ? this.createLitWindowMaterial(1.75) : this.darkGlassMat;

    // Ground floor front windows flanking doorway
    if (W >= 6.4) {
      this.addWindow(group, -W * 0.31, plinthH + H1 * 0.54, D * 0.5, 0, 1.05, 1.32, litMat, true);
      this.addWindow(group, W * 0.31, plinthH + H1 * 0.54, D * 0.5, 0, 1.05, 1.32, altLitMat, true);
    } else {
      this.addWindow(group, W * 0.27, plinthH + H1 * 0.54, D * 0.5, 0, 0.95, 1.25, litMat, true);
    }

    // Upper floor front windows (2 or 3 bays)
    const upperWinY = jettyY + 0.12 + H2 * 0.52;
    const upperBays = W >= 8.2 ? [-W2 * 0.3, 0, W2 * 0.3] : [-W2 * 0.24, W2 * 0.24];
    upperBays.forEach((wx, idx) => {
      this.addWindow(group, wx, upperWinY, D2 * 0.5, 0, 1.02, 1.3, idx % 2 === 0 ? litMat : altLitMat, true);
    });

    // Back facade windows
    this.addWindow(group, -W2 * 0.24, upperWinY, -D2 * 0.5, Math.PI, 1.0, 1.25, altLitMat, true);
    this.addWindow(group, W2 * 0.24, upperWinY, -D2 * 0.5, Math.PI, 1.0, 1.25, litMat, false);

    // Side facade windows
    this.addWindow(group, W2 * 0.5, upperWinY, 0, Math.PI / 2, 1.0, 1.25, litMat, true);
    this.addWindow(group, -W2 * 0.5, upperWinY, 0, -Math.PI / 2, 1.0, 1.25, altLitMat, true);
    // Attic gable window on front/back
    this.addWindow(group, 0, roofBaseY + RH * 0.38, D2 * 0.5, 0, 0.78, 0.96, altLitMat, false);

    // 8. Optional Roof Dormer
    if (spec.hasDormer) {
      this.addRoofDormer(group, W2 * 0.26, roofBaseY + RH * 0.42, 0.4, plasterMat, roofMat, litMat);
    }

    // 9. Optional Timber Rain Awning over side bay (clear of main front steps/doorway)
    if (spec.hasAwning && W >= 7.8) {
      this.addFrontAwning(group, -W * 0.34, plinthH + H1 * 0.84, D * 0.5, 2.35);
    }

    // 10. Optional Weathered Brick Chimney with stone corbel & terracotta pots
    const chimneyTops: THREE.Vector3[] = [];
    if (spec.hasChimney !== false) {
      const chLocalX = W2 * 0.22;
      const chLocalZ = -D2 * 0.16;
      const chH = RH + 1.45;
      const chimney = new THREE.Group();
      chimney.position.set(chLocalX, roofBaseY + 0.2, chLocalZ);

      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.86, chH, 0.86), this.brickMat);
      shaft.position.y = chH * 0.5;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      chimney.add(shaft);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 1.06), this.stoneBaseMat);
      cap.position.y = chH + 0.06;
      cap.castShadow = true;
      chimney.add(cap);

      for (const px of [-0.18, 0.18]) {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.42, 10), this.brickMat);
        pot.position.set(px, chH + 0.34, 0);
        pot.castShadow = true;
        chimney.add(pot);
      }

      group.add(chimney);
      const topWorld = new THREE.Vector3(chLocalX, roofBaseY + 0.2 + chH + 0.58, chLocalZ);
      topWorld.applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotationY);
      topWorld.add(new THREE.Vector3(spec.x, spec.groundY, spec.z));
      chimneyTops.push(topWorld);
    }

    // Eaves water drip positions along left & right overhangs
    const eavesDripPoints: THREE.Vector3[] = [];
    const eaveX = W2 * 0.5 + 0.58;
    for (const sx of [-1, 1]) {
      for (const fz of [-0.32, 0.32]) {
        const pt = new THREE.Vector3(sx * eaveX, roofBaseY - 0.15, fz * D2);
        pt.applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotationY);
        pt.add(new THREE.Vector3(spec.x, spec.groundY, spec.z));
        eavesDripPoints.push(pt);
      }
    }

    const colliders: OrientedBoxCollider[] = [
      {
        cx: spec.x,
        cz: spec.z,
        hx: W * 0.5 + 0.38,
        hz: D * 0.5 + 0.38,
        minY: spec.groundY - 1.0,
        maxY: spec.groundY + plinthH + H1 + H2 + RH,
        angle: spec.rotationY,
        label: `house_${spec.id}`,
      },
    ];

    // Batch all static modular building meshes by material (~220 draw calls -> ~8 draw calls per house!)
    mergeStaticByMaterial(group);

    return {
      group,
      colliders,
      walkableSurfaces: [],
      chimneyTops,
      eavesDripPoints,
      interactables: [],
    };
  }

  private addHalfTimberFrame(group: THREE.Group, W: number, D: number, baseY: number, H: number): void {
    const t = 0.18; // beam thickness
    const proud = 0.055; // beams protrude realistically 5.5cm out from plaster!

    // Corner vertical posts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(t + 0.04, H + 0.06, t + 0.04), this.beamMat);
        post.position.set(sx * (W * 0.5 - t * 0.5 + proud), baseY + H * 0.5, sz * (D * 0.5 - t * 0.5 + proud));
        post.castShadow = true;
        group.add(post);
      }
    }

    // Horizontal sill, mid-rail, and top wall-plate on front/back & sides
    for (const ry of [0.08, H * 0.48, H - 0.08]) {
      for (const sz of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(W + proud * 2, t, t), this.beamMat);
        beam.position.set(0, baseY + ry, sz * (D * 0.5 - t * 0.5 + proud));
        beam.castShadow = true;
        group.add(beam);
      }
      for (const sx of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(t, t, D + proud * 2), this.beamMat);
        beam.position.set(sx * (W * 0.5 - t * 0.5 + proud), baseY + ry, 0);
        beam.castShadow = true;
        group.add(beam);
      }
    }

    // Intermediate vertical studs & diagonal medieval braces on Front & Back
    const baysX = Math.max(3, Math.round(W / 2.0));
    const bayW = W / baysX;
    for (const sz of [-1, 1]) {
      const zPos = sz * (D * 0.5 - t * 0.5 + proud);
      for (let i = 1; i < baysX; i++) {
        const xPos = -W * 0.5 + i * bayW;
        const stud = new THREE.Mesh(new THREE.BoxGeometry(t * 0.85, H, t * 0.9), this.beamMat);
        stud.position.set(xPos, baseY + H * 0.5, zPos);
        stud.castShadow = true;
        group.add(stud);
      }
      // Corner diagonal braces (classic European timber framing!)
      const braceLen = Math.hypot(bayW * 0.88, H * 0.45);
      const braceAng = Math.atan2(H * 0.45, bayW * 0.88);
      for (const sx of [-1, 1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(braceLen, t * 0.72, t * 0.78), this.beamMat);
        brace.position.set(sx * (W * 0.5 - bayW * 0.5), baseY + H * 0.25, zPos);
        brace.rotation.z = sx * braceAng;
        brace.castShadow = true;
        group.add(brace);
      }
    }

    // Side studs & braces
    const baysZ = Math.max(2, Math.round(D / 2.2));
    const bayD = D / baysZ;
    for (const sx of [-1, 1]) {
      const xPos = sx * (W * 0.5 - t * 0.5 + proud);
      for (let i = 1; i < baysZ; i++) {
        const zPos = -D * 0.5 + i * bayD;
        const stud = new THREE.Mesh(new THREE.BoxGeometry(t * 0.9, H, t * 0.85), this.beamMat);
        stud.position.set(xPos, baseY + H * 0.5, zPos);
        stud.castShadow = true;
        group.add(stud);
      }
    }
  }

  private addGableAndRoof(
    group: THREE.Group,
    W: number,
    D: number,
    baseY: number,
    RH: number,
    plasterMat: THREE.MeshStandardMaterial,
    roofMat: THREE.MeshStandardMaterial
  ): void {
    // Front & Back triangular plaster gables
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-W * 0.5, 0);
    gableShape.lineTo(W * 0.5, 0);
    gableShape.lineTo(0, RH);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: D, bevelEnabled: false });
    gableGeo.translate(0, baseY, -D * 0.5);
    // Normalize UVs cleanly in meters
    const gPos = gableGeo.attributes.position;
    const gUv = gableGeo.attributes.uv;
    for (let i = 0; i < gPos.count; i++) {
      gUv.setXY(i, gPos.getX(i) / 3.0, gPos.getY(i) / 3.0);
    }
    const gableMesh = new THREE.Mesh(gableGeo, plasterMat);
    gableMesh.castShadow = true;
    gableMesh.receiveShadow = true;
    group.add(gableMesh);

    // Gable timber king-post & collar beam on front & back
    for (const sz of [-1, 1]) {
      const gz = sz * (D * 0.5 + 0.04);
      const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, RH - 0.15, 0.14), this.beamMat);
      kingPost.position.set(0, baseY + RH * 0.5, gz);
      group.add(kingPost);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.54, 0.15, 0.14), this.beamMat);
      collar.position.set(0, baseY + RH * 0.45, gz);
      group.add(collar);
    }

    // Two steep pitched roof slopes with generous overhang eaves
    const eaveOverhangX = 0.68;
    const eaveOverhangZ = 0.62;
    const halfSpan = W * 0.5 + eaveOverhangX;
    const slopeAngle = Math.atan2(RH, W * 0.5);
    const slopeLen = Math.hypot(halfSpan, halfSpan * Math.tan(slopeAngle)) + 0.15;
    const roofLenZ = D + eaveOverhangZ * 2;
    const roofThick = 0.18;

    const slopeGeo = new THREE.BoxGeometry(slopeLen, roofThick, roofLenZ);
    // Re-orient UVs so tiles run down the slope nicely
    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(slopeGeo, roofMat);
      const midHoriz = side * (halfSpan * 0.5 - 0.04);
      const dropY = (halfSpan * 0.5) * Math.tan(slopeAngle);
      slope.position.set(midHoriz, baseY + RH - dropY + 0.09, 0);
      slope.rotation.z = -side * slopeAngle;
      slope.castShadow = true;
      slope.receiveShadow = true;
      group.add(slope);

      // Thick timber bargeboards along front & back roof edges
      for (const sz of [-1, 1]) {
        const barge = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.06, 0.24, 0.12), this.beamMat);
        barge.position.set(midHoriz, baseY + RH - dropY + 0.04, sz * (roofLenZ * 0.5 - 0.04));
        barge.rotation.z = -side * slopeAngle;
        barge.castShadow = true;
        group.add(barge);
      }

      // Exposed rafter tails poking out beneath the eaves every ~0.85m!
      const rafterCount = Math.max(4, Math.floor(roofLenZ / 0.85));
      for (let r = 0; r < rafterCount; r++) {
        const rz = -roofLenZ * 0.46 + (r / (rafterCount - 1)) * (roofLenZ * 0.92);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.11), this.beamMat);
        tail.position.set(
          side * (W * 0.5 + eaveOverhangX * 0.52),
          baseY - eaveOverhangX * 0.52 * Math.tan(slopeAngle) - 0.06,
          rz
        );
        tail.rotation.z = -side * slopeAngle;
        group.add(tail);
      }
    }

    // Timber ridge cap & terracotta ridge tiles
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, roofLenZ + 0.14, 6), roofMat);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(0, baseY + RH + 0.16, 0);
    ridge.castShadow = true;
    group.add(ridge);
  }

  private addDoorway(group: THREE.Group, x: number, baseY: number, zFront: number, useCastleDoor: boolean): void {
    const doorW = 1.24;
    const doorH = 2.18;

    // Two weathered stone entry steps
    for (let s = 0; s < 2; s++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(doorW + 0.72 + s * 0.28, 0.22, 0.55 + s * 0.36),
        this.stoneBaseMat
      );
      step.position.set(x, baseY - 0.14 - s * 0.21, zFront + 0.28 + s * 0.18);
      step.castShadow = true;
      step.receiveShadow = true;
      group.add(step);
    }

    // Protruding oak doorframe jambs & heavy header lintel
    const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.16, doorH + 0.12, 0.26), this.beamMat);
    jambL.position.set(x - doorW * 0.5 - 0.06, baseY + doorH * 0.5, zFront + 0.06);
    jambL.castShadow = true;
    group.add(jambL);

    const jambR = jambL.clone();
    jambR.position.x = x + doorW * 0.5 + 0.06;
    group.add(jambR);

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.42, 0.2, 0.3), this.beamMat);
    lintel.position.set(x, baseY + doorH + 0.08, zFront + 0.08);
    lintel.castShadow = true;
    group.add(lintel);

    if (useCastleDoor && this.assets.models.has('large_castle_door')) {
      const cd = this.assets.instantiateModel('large_castle_door', {
        position: [x, baseY, zFront + 0.04],
        scale: [0.58, 0.62, 0.52],
      });
      group.add(cd);
    } else {
      // Recessed oak plank door + iron hinge straps + iron ring handle
      const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.1), this.plankMat);
      doorPanel.position.set(x, baseY + doorH * 0.5, zFront - 0.01);
      doorPanel.receiveShadow = true;
      group.add(doorPanel);

      for (const hy of [0.55, 1.65]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.04), this.ironMat);
        strap.position.set(x - doorW * 0.18, baseY + hy, zFront + 0.05);
        group.add(strap);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.014, 8, 14), this.ironMat);
      ring.position.set(x + doorW * 0.34, baseY + 1.02, zFront + 0.07);
      group.add(ring);
    }

    // Small pitched timber rain-hood canopy over the door with diagonal knee braces
    const hood = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.72, 0.1, 0.85), this.plankMat);
    hood.position.set(x, baseY + doorH + 0.36, zFront + 0.44);
    hood.rotation.x = 0.34;
    hood.castShadow = true;
    group.add(hood);

    for (const sx of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 0.1), this.beamMat);
      br.position.set(x + sx * (doorW * 0.5 + 0.12), baseY + doorH + 0.12, zFront + 0.3);
      br.rotation.x = -0.68;
      group.add(br);
    }
  }

  private addWindow(
    group: THREE.Group,
    x: number,
    y: number,
    z: number,
    rotY: number,
    w: number,
    h: number,
    glassMat: THREE.MeshStandardMaterial,
    withShutters: boolean
  ): void {
    const win = new THREE.Group();
    win.position.set(x, y, z);
    win.rotation.y = rotY;

    // Outer oak casing frame
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.14, 0.22), this.beamMat);
    topBar.position.set(0, h * 0.5 + 0.05, 0.06);
    topBar.castShadow = true;
    win.add(topBar);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.12, 0.28), this.stoneBaseMat);
    sill.position.set(0, -h * 0.5 - 0.05, 0.1);
    sill.castShadow = true;
    win.add(sill);

    for (const sx of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, h, 0.18), this.beamMat);
      jamb.position.set(sx * (w * 0.5 + 0.04), 0, 0.04);
      win.add(jamb);
    }

    // Recessed glowing or dark leaded glass pane
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
    pane.position.set(0, 0, 0.045);
    win.add(pane);

    // 3D protruding wooden mullions
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, h, 0.06), this.beamMat);
    vBar.position.set(0, 0, 0.065);
    win.add(vBar);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, 0.06), this.beamMat);
    hBar.position.set(0, 0.05, 0.065);
    win.add(hBar);

    // Hinged weathered wooden shutters slightly ajar at organic angles
    if (withShutters) {
      const shW = w * 0.48;
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * (w * 0.5 + 0.09), 0, 0.09);
        pivot.rotation.y = sx * (-0.18 - Math.random() * 0.22);
        const sh = new THREE.Mesh(new THREE.BoxGeometry(shW, h - 0.02, 0.05), this.plankMat);
        sh.position.x = sx * (shW * 0.5);
        sh.castShadow = true;
        pivot.add(sh);
        win.add(pivot);
      }
    }

    group.add(win);
  }

  private addRoofDormer(
    group: THREE.Group,
    x: number,
    y: number,
    z: number,
    plasterMat: THREE.MeshStandardMaterial,
    roofMat: THREE.MeshStandardMaterial,
    glassMat: THREE.MeshStandardMaterial
  ): void {
    const dormer = new THREE.Group();
    dormer.position.set(x, y, z);
    dormer.rotation.y = Math.PI / 2;

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.2, 1.4), plasterMat);
    body.castShadow = true;
    dormer.add(body);

    const roofL = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 1.75), roofMat);
    roofL.position.set(-0.4, 0.82, 0.08);
    roofL.rotation.z = 0.65;
    dormer.add(roofL);

    const roofR = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 1.75), roofMat);
    roofR.position.set(0.4, 0.82, 0.08);
    roofR.rotation.z = -0.65;
    dormer.add(roofR);

    this.addWindow(dormer, 0, 0.02, 0.7, 0, 0.72, 0.78, glassMat, false);
    group.add(dormer);
  }

  private addFrontAwning(group: THREE.Group, x: number, y: number, zFront: number, width: number): void {
    // Classic cantilevered medieval timber rain awning supported by diagonal oak knee braces (no sidewalk posts!)
    const awning = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, 1.15), this.plankMat);
    awning.position.set(x, y, zFront + 0.56);
    awning.rotation.x = 0.3;
    awning.castShadow = true;
    awning.receiveShadow = true;
    group.add(awning);

    for (const sx of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.92, 0.12), this.beamMat);
      brace.position.set(x + sx * (width * 0.42), y - 0.36, zFront + 0.36);
      brace.rotation.x = -0.78;
      brace.castShadow = true;
      group.add(brace);
    }
  }

  /**
   * Builds the enterable Hero Medieval Tavern ("The Rain & Crown" / 雨后酒馆):
   * - Real hollow walkable interior (10.4m x 8.2m) with worn dark oak floorboard interior (`old_wood_floor`)
   * - Inviting interactive wooden entrance door (press E to open/close, starts half-open with warm glow spilling out!)
   * - Massive stone hearth fireplace with burning logs, flickering flames, warm shadows & spatial crackle
   * - Exposed overhead oak beams, timber bar counter, real Poly Haven furniture & props inside!
   * - Dramatic warm amber interior vs cool damp twilight exterior lighting contrast!
   */
  public buildEnterableTavern(x: number, z: number, groundY: number, rotationY: number): BuiltStructure {
    const group = new THREE.Group();
    group.name = 'hero_enterable_tavern';
    group.position.set(x, groundY, z);
    group.rotation.y = rotationY;

    const W = 10.6;
    const D = 8.4;
    const floorY = 0.46; // Raised 3 stone steps above damp courtyard
    const H1 = 3.55;     // Spacious tavern main hall ceiling
    const H2 = 2.65;     // Upper guest-rooms half-timber story
    const RH = 3.3;      // Steep mossy clay tile roof
    const wallT = 0.42;
    const doorHalfW = 0.92; // Wide 1.84m inviting entrance

    const stoneWallMat = this.assets.createPbrMaterial('old_stone_wall', {
      worldSize: [W, H1],
      wet: { mode: 'wall', wallBaseY: groundY, mossStrength: 0.46 },
    });
    const interiorPlasterMat = this.assets.createPbrMaterial('medieval_wall_01', {
      worldSize: [W * 0.85, H1 * 0.85],
      color: 0xb69e86,
      normalScale: 0.65,
    });
    const exteriorPlasterMat = this.assets.createPbrMaterial('medieval_wall_01', {
      worldSize: [W + 0.6, H2],
      color: 0xc9beaa,
      wet: { mode: 'wall', wallBaseY: groundY + H1, mossStrength: 0.16 },
    });
    const woodFloorMat = this.assets.createPbrMaterial('old_wood_floor', {
      worldSize: [W - 0.6, D - 0.6],
      roughness: 0.72,
    });
    const roofMat = this.assets.createPbrMaterial('ceramic_roof_01', {
      worldSize: [D + 2.2, Math.hypot(W * 0.5 + 1.0, RH)],
      wet: { mode: 'roof' },
    });

    // 1. Deep stone foundation under entire footprint & front porch
    const found = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 2.5, D + 2.6), this.stoneBaseMat);
    found.position.set(0, floorY - 1.25, 1.0);
    found.receiveShadow = true;
    found.castShadow = true;
    group.add(found);

    // Interior worn oak floorboard deck
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.12, D - 0.3), woodFloorMat);
    floorDeck.position.set(0, floorY - 0.04, 0);
    floorDeck.receiveShadow = true;
    group.add(floorDeck);

    // Front covered timber porch deck (z from +D/2 to +D/2 + 2.2)
    const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, 0.14, 2.3), this.plankMat);
    porchDeck.position.set(0, floorY - 0.05, D * 0.5 + 1.15);
    porchDeck.receiveShadow = true;
    porchDeck.castShadow = true;
    group.add(porchDeck);

    // Wide welcoming front stone steps descending from porch to courtyard
    for (let s = 0; s < 3; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(3.2 + s * 0.3, 0.18, 0.45), this.stoneBaseMat);
      step.position.set(0, floorY - 0.1 - s * 0.15, D * 0.5 + 2.42 + s * 0.4);
      step.receiveShadow = true;
      step.castShadow = true;
      group.add(step);
    }

    // 2. Hollow Ground-Floor Exterior/Interior Walls (Front split around 1.84m doorway!)
    const wallY = floorY + H1 * 0.5;
    // Back wall (-Z)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, H1, wallT), stoneWallMat);
    backWall.position.set(0, wallY, -D * 0.5 + wallT * 0.5);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    group.add(backWall);

    // Interior plaster liner on back & sides for warm tavern interior bounce
    const backLiner = new THREE.Mesh(new THREE.PlaneGeometry(W - wallT * 2, H1), interiorPlasterMat);
    backLiner.position.set(0, wallY, -D * 0.5 + wallT + 0.02);
    backLiner.receiveShadow = true;
    group.add(backLiner);

    // Left (-X) & Right (+X) walls
    for (const sx of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, H1, D), stoneWallMat);
      sideWall.position.set(sx * (W * 0.5 - wallT * 0.5), wallY, 0);
      sideWall.castShadow = true;
      sideWall.receiveShadow = true;
      group.add(sideWall);

      const liner = new THREE.Mesh(new THREE.PlaneGeometry(D - wallT * 2, H1), interiorPlasterMat);
      liner.position.set(sx * (W * 0.5 - wallT - 0.02), wallY, 0);
      liner.rotation.y = sx === -1 ? Math.PI / 2 : -Math.PI / 2;
      liner.receiveShadow = true;
      group.add(liner);
    }

    // Front wall (+Z): left section, right section, and header transom above doorway
    const frontSegW = W * 0.5 - doorHalfW;
    for (const sx of [-1, 1]) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, H1, wallT), stoneWallMat);
      seg.position.set(sx * (doorHalfW + frontSegW * 0.5), wallY, D * 0.5 - wallT * 0.5);
      seg.castShadow = true;
      seg.receiveShadow = true;
      group.add(seg);

      const fLiner = new THREE.Mesh(new THREE.PlaneGeometry(frontSegW - wallT * 0.5, H1), interiorPlasterMat);
      fLiner.position.set(sx * (doorHalfW + frontSegW * 0.5), wallY, D * 0.5 - wallT - 0.02);
      fLiner.rotation.y = Math.PI;
      fLiner.receiveShadow = true;
      group.add(fLiner);
    }

    const doorH = 2.48;
    const transomH = H1 - doorH;
    const transom = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2 + 0.1, transomH, wallT), stoneWallMat);
    transom.position.set(0, floorY + doorH + transomH * 0.5, D * 0.5 - wallT * 0.5);
    transom.castShadow = true;
    group.add(transom);

    // Timber doorway jambs & lintel + Interactive Hinged Oak Door!
    for (const sx of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, doorH + 0.1, wallT + 0.12), this.beamMat);
      jamb.position.set(sx * (doorHalfW + 0.05), floorY + doorH * 0.5, D * 0.5 - wallT * 0.5);
      group.add(jamb);
    }
    const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2 + 0.45, 0.22, wallT + 0.18), this.beamMat);
    doorLintel.position.set(0, floorY + doorH + 0.06, D * 0.5 - wallT * 0.5);
    group.add(doorLintel);

    // Hinged double-width oak tavern door (starts invitingly open 108 deg inward so player walks right in!)
    let doorOpen = true;
    const doorPivot = new THREE.Group();
    doorPivot.userData.noMerge = true;
    doorPivot.position.set(-doorHalfW + 0.05, floorY, D * 0.5 - wallT * 0.5);
    doorPivot.rotation.y = -1.82; // Open inward!
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 1.9, doorH - 0.06, 0.1), this.plankMat);
    doorLeaf.position.set(doorHalfW * 0.95, doorH * 0.5, 0);
    doorLeaf.castShadow = true;
    doorLeaf.receiveShadow = true;
    doorPivot.add(doorLeaf);
    for (const hy of [0.55, 1.85]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.12), this.ironMat);
      strap.position.set(0.62, hy, 0);
      doorPivot.add(strap);
    }
    group.add(doorPivot);

    // 3. Exposed Heavy Interior Oak Ceiling Beams & Plank Ceiling
    const ceilingY = floorY + H1;
    const ceilingDeck = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.16, D - 0.2), this.plankMat);
    ceilingDeck.position.set(0, ceilingY + 0.06, 0);
    ceilingDeck.receiveShadow = true;
    group.add(ceilingDeck);

    for (let i = 0; i < 5; i++) {
      const bx = -W * 0.4 + (i / 4) * (W * 0.8);
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, D - 0.5), this.beamMat);
      rafter.position.set(bx, ceilingY - 0.16, 0);
      rafter.castShadow = true;
      group.add(rafter);
    }
    const spineBeam = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.36, 0.3), this.beamMat);
    spineBeam.position.set(0, ceilingY - 0.34, 0);
    group.add(spineBeam);

    // Interior wall wainscoting (dark timber lower panels)
    const wainscotH = 1.15;
    const wsBack = new THREE.Mesh(new THREE.BoxGeometry(W - wallT * 2 - 0.05, wainscotH, 0.06), this.plankMat);
    wsBack.position.set(0, floorY + wainscotH * 0.5, -D * 0.5 + wallT + 0.05);
    group.add(wsBack);

    // 4. Covered Front Porch Roof, Timber Columns & Hanging Tavern Sign ("THE RAIN & CROWN")
    for (const px of [-W * 0.45, -1.9, 1.9, W * 0.45]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, H1 - 0.3, 0.22), this.beamMat);
      col.position.set(px, floorY + (H1 - 0.3) * 0.5, D * 0.5 + 2.08);
      col.castShadow = true;
      group.add(col);
      // Corner braces at top of porch columns
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.65, 0.12), this.beamMat);
      br.position.set(px, floorY + H1 - 0.72, D * 0.5 + 1.82);
      br.rotation.x = 0.65;
      group.add(br);
    }
    const porchBeam = new THREE.Mesh(new THREE.BoxGeometry(W + 0.35, 0.24, 0.24), this.beamMat);
    porchBeam.position.set(0, floorY + H1 - 0.22, D * 0.5 + 2.08);
    group.add(porchBeam);

    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.65, 0.14, 2.75), roofMat);
    porchRoof.position.set(0, floorY + H1 + 0.04, D * 0.5 + 1.15);
    porchRoof.rotation.x = 0.24;
    porchRoof.castShadow = true;
    porchRoof.receiveShadow = true;
    group.add(porchRoof);

    // Hanging iron bracket & painted wooden tavern sign out front
    const signBracket = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.06), this.ironMat);
    signBracket.position.set(2.55, floorY + H1 - 0.28, D * 0.5 + 2.25);
    group.add(signBracket);
    const signMat = this.assets.registerMaterial(
      new THREE.MeshStandardMaterial({ map: this.signTex, roughness: 0.68, metalness: 0.05 })
    );
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.7, 0.07), signMat);
    signBoard.position.set(2.65, floorY + H1 - 0.74, D * 0.5 + 2.25);
    signBoard.castShadow = true;
    group.add(signBoard);

    // 5. Upper Jettied Half-Timber Story & Steep Mossy Tile Roof
    const jetty = 0.32;
    const W2 = W + jetty * 2;
    const D2 = D + jetty * 2;
    const upperBaseY = ceilingY + 0.14;
    const upperBody = new THREE.Mesh(new THREE.BoxGeometry(W2, H2, D2), exteriorPlasterMat);
    upperBody.position.set(0, upperBaseY + H2 * 0.5, 0);
    upperBody.castShadow = true;
    upperBody.receiveShadow = true;
    group.add(upperBody);

    this.addHalfTimberFrame(group, W2, D2, upperBaseY, H2);
    this.addGableAndRoof(group, W2, D2, upperBaseY + H2, RH, exteriorPlasterMat, roofMat);

    // Warm glowing exterior & upper windows
    const warmWin = this.createLitWindowMaterial(2.6);
    for (const wx of [-3.3, 3.3]) {
      this.addWindow(group, wx, floorY + 1.85, D * 0.5, 0, 1.32, 1.48, warmWin, true);
      // Warm interior window glow panel visible from inside as well
      this.addWindow(group, wx, floorY + 1.85, D * 0.5 - wallT - 0.04, Math.PI, 1.22, 1.38, warmWin, false);
    }
    for (const wx of [-3.4, 0, 3.4]) {
      this.addWindow(group, wx, upperBaseY + H2 * 0.52, D2 * 0.5, 0, 1.1, 1.32, warmWin, true);
    }
    for (const sx of [-1, 1]) {
      this.addWindow(group, sx * W * 0.5, floorY + 1.85, 0.8, sx * Math.PI / 2, 1.2, 1.35, warmWin, true);
      this.addWindow(group, sx * W2 * 0.5, upperBaseY + H2 * 0.52, 0, sx * Math.PI / 2, 1.05, 1.25, warmWin, true);
    }

    // 6. MASSIVE STONE HEARTH & BURNING FIREPLACE inside left-back wall (-3.4, floorY, -3.5)
    const hearthX = -3.1;
    const hearthZ = -D * 0.5 + wallT + 0.65;
    const hearthGroup = new THREE.Group();
    hearthGroup.position.set(hearthX, floorY, hearthZ);

    // Stone hearth base slab
    const hearthSlab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.35), this.stoneBaseMat);
    hearthSlab.position.set(0, 0.11, 0.15);
    hearthSlab.receiveShadow = true;
    hearthGroup.add(hearthSlab);

    // Left & right stone piers + brick firebox back + heavy oak mantelpiece + tapered chimney breast
    for (const sx of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.65, 1.1), this.stoneBaseMat);
      pier.position.set(sx * 0.92, 0.88, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      hearthGroup.add(pier);
    }
    const fireBack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.65, 0.25), this.brickMat);
    fireBack.position.set(0, 0.88, -0.45);
    hearthGroup.add(fireBack);

    const mantle = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.24, 1.25), this.beamMat);
    mantle.position.set(0, 1.78, 0.06);
    mantle.castShadow = true;
    hearthGroup.add(mantle);

    const hoodBreast = new THREE.Mesh(new THREE.BoxGeometry(2.1, H1 - 1.8, 0.95), this.stoneBaseMat);
    hoodBreast.position.set(0, 1.85 + (H1 - 1.8) * 0.5, -0.06);
    hoodBreast.castShadow = true;
    hearthGroup.add(hoodBreast);

    // Firewood logs & glowing embers + dancing warm flame mesh!
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0x221008,
      emissive: new THREE.Color(0xff5a12),
      emissiveIntensity: 3.4,
      roughness: 0.9,
    });
    const emberBed = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), emberMat);
    emberBed.userData.noMerge = true;
    emberBed.scale.set(1.3, 0.35, 0.95);
    emberBed.position.set(0, 0.28, 0.05);
    hearthGroup.add(emberBed);

    const logGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.85, 8);
    for (let l = 0; l < 4; l++) {
      const log = new THREE.Mesh(logGeo, this.beamMat);
      log.position.set((l - 1.5) * 0.14, 0.36 + (l % 2) * 0.09, 0.05);
      log.rotation.z = Math.PI / 2 + (l - 1.5) * 0.24;
      log.rotation.y = l * 0.5;
      hearthGroup.add(log);
    }

    // Organic soft glowing fire plume planes (crossed additive flame billboards — realistic warm hearth fire!)
    const fireTex = createFirePlumeTexture();
    const firePlaneMat = new THREE.MeshBasicMaterial({
      map: fireTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const flameConfigs: Array<[number, number, number, number, number]> = [
      [0.0, 0.66, 0.06, 0.95, 0.0],
      [0.04, 0.64, 0.06, 0.88, Math.PI * 0.36],
      [-0.18, 0.58, 0.1, 0.68, -Math.PI * 0.24],
      [0.2, 0.56, 0.04, 0.64, Math.PI * 0.18],
    ];
    flameConfigs.forEach(([fx, fy, fz, sz, ry], idx) => {
      const fp = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz * 1.1), firePlaneMat);
      fp.position.set(fx, fy, fz);
      fp.rotation.y = ry;
      fp.userData.isFlame = true;
      fp.userData.noMerge = true;
      fp.userData.skipGtao = true;
      fp.userData.flamePhase = idx * 1.55;
      hearthGroup.add(fp);
    });
    group.add(hearthGroup);

    // Exterior Tall Stone & Brick Chimney rising straight above hearth
    const extChH = H2 + RH + 1.5;
    const extChimney = new THREE.Mesh(new THREE.BoxGeometry(1.05, extChH, 1.05), this.brickMat);
    extChimney.position.set(hearthX, ceilingY + extChH * 0.5, hearthZ);
    extChimney.castShadow = true;
    group.add(extChimney);
    const extCap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.2, 1.25), this.stoneBaseMat);
    extCap.position.set(hearthX, ceilingY + extChH + 0.08, hearthZ);
    group.add(extCap);

    // 7. Timber Tavern Bar Counter on East/Back-Right corner (+2.8, floorY, -2.0)
    const barCounter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.08, 0.72), this.plankMat);
    barCounter.position.set(2.75, floorY + 0.54, -1.55);
    barCounter.castShadow = true;
    barCounter.receiveShadow = true;
    group.add(barCounter);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.1, 0.88), this.beamMat);
    barTop.position.set(2.75, floorY + 1.12, -1.55);
    barTop.castShadow = true;
    group.add(barTop);

    // 8. Real Poly Haven Tavern Interior Furniture & Props!
    const tryAdd = (id: string, opts: Parameters<AssetManager['instantiateModel']>[1]) => {
      if (this.assets.models.has(id)) group.add(this.assets.instantiateModel(id, opts));
    };

    // Hanging iron chandelier from central ceiling beam
    tryAdd('lantern_chandelier_01', { position: [0.0, floorY + 2.18, 0.2], scale: 1.05 });

    // Round wooden tavern tables with carved chairs, stools, wine bottles, goblets & candle lanterns!
    const tableSpots: Array<[number, number]> = [
      [-2.4, 1.3],
      [1.8, 1.6],
      [-0.2, -1.3],
    ];
    tableSpots.forEach(([tx, tz], idx) => {
      tryAdd('round_wooden_table_02', { position: [tx, floorY, tz], scale: 1.02, rotationY: idx * 0.9 });
      tryAdd('WoodenChair_01', { position: [tx - 0.98, floorY, tz + 0.12], rotationY: Math.PI * 0.45, scale: 0.96 });
      tryAdd('WoodenChair_01', { position: [tx + 0.95, floorY, tz - 0.25], rotationY: -Math.PI * 0.55, scale: 0.96 });
      tryAdd('wooden_stool_01', { position: [tx + 0.15, floorY, tz + 0.95], rotationY: idx * 1.1, scale: 0.95 });
      tryAdd('brass_goblets', { position: [tx - 0.2, floorY + 0.78, tz + 0.1], scale: 0.9, rotationY: idx });
      tryAdd('wine_bottles_01', { position: [tx + 0.22, floorY + 0.78, tz - 0.14], scale: 0.88, rotationY: idx * 1.3 });
      if (idx === 0 || idx === 2) {
        tryAdd('wooden_lantern_01', { position: [tx, floorY + 0.78, tz], scale: 0.85, rotationY: idx });
      }
    });

    // Bar stools in front of bar counter
    for (const sx of [1.65, 2.65, 3.65]) {
      tryAdd('wooden_stool_01', { position: [sx, floorY, -0.72], scale: 1.0, rotationY: sx });
    }
    // Wine bottles & ceramic pots on bar counter
    tryAdd('wine_bottles_01', { position: [2.2, floorY + 1.17, -1.55], scale: 0.95 });
    tryAdd('brass_goblets', { position: [3.2, floorY + 1.17, -1.55], scale: 0.92 });
    tryAdd('wooden_lantern_01', { position: [1.35, floorY + 1.17, -1.55], scale: 0.9 });

    // Barrels, Gothic Cabinet, Rustic Shelves, Axe & Bucket inside tavern!
    tryAdd('GothicCabinet_01', { position: [4.35, floorY, 1.8], rotationY: -Math.PI / 2, scale: 1.02 });
    tryAdd('painted_wooden_shelves', { position: [3.4, floorY, -3.45], rotationY: 0, scale: 1.15 });
    tryAdd('wine_barrel_01', { position: [1.55, floorY, -3.25], scale: 1.05, rotationY: 0.4 });
    tryAdd('wine_barrel_01', { position: [2.45, floorY, -3.25], scale: 1.02, rotationY: 1.8 });
    tryAdd('wine_barrel_01', { position: [-4.45, floorY, -0.9], scale: 1.05, rotationY: 0.9 });
    tryAdd('ceramic_pot', { position: [-1.45, floorY, -3.15], scale: 1.1 });
    tryAdd('wooden_bucket_01', { position: [-4.3, floorY, 1.9], scale: 1.0 });
    tryAdd('wooden_axe', { position: [-4.25, floorY + 0.25, -2.5], rotationZ: 0.4, rotationY: 0.6, scale: 1.05 });

    // Outdoor Porch Props: Wall Lanterns, Hanging Lantern, Wine Barrel & Wooden Planter
    tryAdd('street_lamp_02', { position: [-1.55, floorY + 2.35, D * 0.5 + 0.08], scale: 1.05 });
    tryAdd('street_lamp_02', { position: [1.55, floorY + 2.35, D * 0.5 + 0.08], scale: 1.05 });
    tryAdd('Lantern_01', { position: [2.65, floorY + H1 - 1.32, D * 0.5 + 2.25], scale: 1.0 });
    tryAdd('wine_barrel_01', { position: [-4.1, floorY, D * 0.5 + 1.1], scale: 1.02 });
    tryAdd('planter_box_01', { position: [3.6, floorY, D * 0.5 + 1.45], scale: 0.95 });

    // 9. Warm Interior Tavern Lights (Hearth firelight + Chandelier + Bar lamp + Porch glow!)
    const toWorld = (lx: number, ly: number, lz: number) =>
      new THREE.Vector3(lx, ly, lz)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotationY)
        .add(new THREE.Vector3(x, groundY, z));

    const hearthLight = this.lighting.registerLanternLight(toWorld(hearthX, floorY + 0.95, hearthZ + 0.55), {
      color: 0xff7b29,
      intensity: 18.0,
      distance: 14.5,
      decay: 1.65,
      flickerAmp: 0.22,
      isInterior: true,
    });
    this.lighting.registerLanternLight(toWorld(0, floorY + 2.45, 0.2), {
      color: 0xffb766,
      intensity: 16.0,
      distance: 15.0,
      decay: 1.6,
      flickerAmp: 0.06,
      isInterior: true,
    });
    this.lighting.registerLanternLight(toWorld(2.6, floorY + 2.0, -1.5), {
      color: 0xffa852,
      intensity: 9.0,
      distance: 10.0,
      decay: 1.7,
      flickerAmp: 0.08,
      isInterior: true,
    });
    // Warm porch light welcoming player from across the square
    this.lighting.registerLanternLight(toWorld(0, floorY + 2.6, D * 0.5 + 1.25), {
      color: 0xffa855,
      intensity: 12.5,
      distance: 17.0,
      decay: 1.7,
      flickerAmp: 0.07,
      isInterior: false,
    });

    // 10. Precise Wall Colliders (leaving front doorway wide open so player walks smoothly into the Tavern!)
    const mkWallCol = (lx: number, lz: number, hx: number, hz: number, label: string): OrientedBoxCollider => {
      const p = toWorld(lx, 0, lz);
      return {
        cx: p.x,
        cz: p.z,
        hx,
        hz,
        minY: groundY - 0.5,
        maxY: groundY + floorY + H1 + H2,
        angle: rotationY,
        label,
      };
    };

    const colliders: OrientedBoxCollider[] = [
      // Back wall
      mkWallCol(0, -D * 0.5 + wallT * 0.5, W * 0.5, wallT * 0.65, 'tavern_back'),
      // Left wall
      mkWallCol(-W * 0.5 + wallT * 0.5, 0, wallT * 0.65, D * 0.5, 'tavern_left'),
      // Right wall
      mkWallCol(W * 0.5 - wallT * 0.5, 0, wallT * 0.65, D * 0.5, 'tavern_right'),
      // Front left wall segment (stops at doorway)
      mkWallCol(-(doorHalfW + frontSegW * 0.5), D * 0.5 - wallT * 0.5, frontSegW * 0.5, wallT * 0.65, 'tavern_front_l'),
      // Front right wall segment
      mkWallCol(doorHalfW + frontSegW * 0.5, D * 0.5 - wallT * 0.5, frontSegW * 0.5, wallT * 0.65, 'tavern_front_r'),
      // Bar counter solid collider
      mkWallCol(2.75, -1.55, 1.75, 0.45, 'tavern_bar'),
      // Fireplace solid hearth
      mkWallCol(hearthX, hearthZ, 1.28, 0.65, 'tavern_hearth'),
    ];

    // Walkable Tavern Wood Floor + Porch + Steps surface sampler
    const invCos = Math.cos(-rotationY);
    const invSin = Math.sin(-rotationY);
    const walkableSurfaces: WalkableSurface[] = [
      {
        surfaceType: 'wood',
        label: 'tavern_interior_floor',
        sampleHeight: (wx, wz) => {
          const dx = wx - x;
          const dz = wz - z;
          const lx = dx * invCos - dz * invSin;
          const lz = dx * invSin + dz * invCos;
          if (Math.abs(lx) <= W * 0.5 && lz >= -D * 0.5 && lz <= D * 0.5 + 2.32) {
            return groundY + floorY + 0.02;
          }
          // Front steps smoothly ramping down
          if (Math.abs(lx) <= 1.85 && lz > D * 0.5 + 2.32 && lz <= D * 0.5 + 3.75) {
            const t = (lz - (D * 0.5 + 2.32)) / 1.43;
            return groundY + floorY * (1 - t);
          }
          return null;
        },
      },
    ];

    // Interactables: (1) Tavern Door toggle, (2) Stoke Hearth Fire
    let fireStoked = false;
    const interactables: Interactable[] = [
      {
        id: 'tavern_door',
        position: toWorld(0, floorY + 1.3, D * 0.5 + 0.35),
        radius: 2.6,
        getPrompt: () => (doorOpen ? '关闭酒馆大门' : '推开酒馆大门'),
        onInteract: () => {
          doorOpen = !doorOpen;
          doorPivot.rotation.y = doorOpen ? -1.82 : 0.0;
          return doorOpen ? '推开了雨后酒馆的橡木大门' : '合上了酒馆大门';
        },
      },
      {
        id: 'tavern_hearth',
        position: toWorld(hearthX, floorY + 1.0, hearthZ + 1.25),
        radius: 3.1,
        getPrompt: () => (fireStoked ? '平缓壁炉柴火' : '添柴拨旺壁炉'),
        onInteract: () => {
          fireStoked = !fireStoked;
          hearthLight.baseIntensity = fireStoked ? 28.0 : 18.0;
          emberMat.emissiveIntensity = fireStoked ? 5.2 : 3.4;
          return fireStoked ? '添了一块干橡木，壁炉火光更暖了' : '壁炉恢复为温和的余烬微光';
        },
      },
    ];

    const chimneyTopWorld = toWorld(hearthX, ceilingY + extChH + 0.45, hearthZ);
    const eavesDripPoints = [
      toWorld(-W2 * 0.5 - 0.5, upperBaseY + H2 - 0.2, 1.5),
      toWorld(W2 * 0.5 + 0.5, upperBaseY + H2 - 0.2, -1.5),
      toWorld(0, floorY + H1 - 0.2, D * 0.5 + 2.45),
    ];

    // Batch all static masonry/timber tavern structure meshes (preserves interactive doorPivot, flames & Poly Haven props!)
    mergeStaticByMaterial(group);

    return {
      group,
      colliders,
      walkableSurfaces,
      chimneyTops: [chimneyTopWorld],
      eavesDripPoints,
      interactables,
    };
  }
}
