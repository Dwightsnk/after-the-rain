import * as THREE from 'three';
import type { AssetManager } from '../engine/AssetManager';
import { mergeStaticByMaterial } from '../engine/GeometryOptimizer';
import { attachWindSway } from '../engine/WetnessMaterial';

/**
 * Generates an organic multi-leaf branch cluster alpha texture on an offscreen canvas
 * so broadleaf deciduous trees have airy, realistic layered foliage silhouettes (never spheres or cones!).
 */
function createBroadleafClusterTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Draw fine dark woody twigs radiating from bottom center
  ctx.strokeStyle = '#33281d';
  ctx.lineCap = 'round';
  const drawTwig = (x0: number, y0: number, len: number, angle: number, width: number, depth: number) => {
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    if (depth > 0) {
      drawTwig(x1, y1, len * 0.72, angle - 0.48, width * 0.65, depth - 1);
      drawTwig(x1, y1, len * 0.74, angle + 0.44, width * 0.65, depth - 1);
      drawTwig(x1, y1, len * 0.68, angle + (depth % 2 ? 0.08 : -0.08), width * 0.6, depth - 1);
    }
  };
  drawTwig(size * 0.5, size * 0.94, size * 0.24, -Math.PI / 2, 7, 3);

  // Scatter ~140 realistic European oak/birch leaves in muted wet post-rain greens & early autumn olive
  const palette = [
    '#2d4224',
    '#354b27',
    '#3d532b',
    '#495c2d',
    '#526030',
    '#27391e',
    '#5c5f2c',
    '#66592b',
  ];

  // Deterministic PRNG
  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 245; i++) {
    const r = Math.pow(rand(), 0.75) * size * 0.36;
    const a = rand() * Math.PI * 2;
    const lx = size * 0.5 + Math.cos(a) * r;
    const ly = size * 0.48 + Math.sin(a) * r * 0.88;
    const leafLen = 20 + rand() * 24;
    const leafW = leafLen * (0.44 + rand() * 0.16);
    const rot = a + (rand() - 0.5) * 1.1;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);

    ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.5, 0);
    ctx.bezierCurveTo(-leafLen * 0.2, -leafW, leafLen * 0.25, -leafW * 0.85, leafLen * 0.5, 0);
    ctx.bezierCurveTo(leafLen * 0.25, leafW * 0.85, -leafLen * 0.2, leafW, -leafLen * 0.5, 0);
    ctx.closePath();
    ctx.fill();

    // Central leaf vein highlight
    ctx.strokeStyle = 'rgba(130, 150, 95, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.44, 0);
    ctx.lineTo(leafLen * 0.42, 0);
    ctx.stroke();

    ctx.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bump = new THREE.CanvasTexture(c);
  bump.colorSpace = THREE.NoColorSpace;
  bump.needsUpdate = true;

  return { map, bump };
}

export class TreeBuilder {
  private barkMat: THREE.MeshStandardMaterial;
  private leafMat: THREE.MeshStandardMaterial;

  constructor(assets: AssetManager) {
    this.barkMat = assets.createPbrMaterial('bark_willow_02', {
      repeatX: 2,
      repeatY: 5,
      wet: { mode: 'wall', wallBaseY: 0, mossStrength: 0.45 },
    });

    const { map, bump } = createBroadleafClusterTextures();
    this.leafMat = new THREE.MeshStandardMaterial({
      map,
      bumpMap: bump,
      bumpScale: 0.06,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.58, // damp leaves after rain
      metalness: 0.0,
    });
    attachWindSway(this.leafMat, 0.065, 1.35);
    assets.registerMaterial(this.leafMat);
  }

  /**
   * Builds a sculpted European broadleaf oak/ash tree using Poly Haven's bark_willow_02 PBR material
   * for gnarled multi-branch trunk/limbs and dozens of crossed organic foliage branch cards.
   */
  public buildBroadleafTree(seedVal: number, heightScale = 1.0): THREE.Group {
    let seed = Math.floor(seedVal * 99991) + 17;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const tree = new THREE.Group();
    tree.name = 'broadleaf_tree';

    const trunkH = (4.6 + rand() * 1.8) * heightScale;
    const baseR = (0.28 + rand() * 0.09) * heightScale;

    // Curved gnarled trunk using TubeGeometry along organic CatmullRomCurve3
    const leanX = (rand() - 0.5) * 0.7;
    const leanZ = (rand() - 0.5) * 0.7;
    const trunkPts = [
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(leanX * 0.25, trunkH * 0.32, leanZ * 0.25),
      new THREE.Vector3(leanX * 0.72, trunkH * 0.68, leanZ * 0.68),
      new THREE.Vector3(leanX, trunkH, leanZ),
    ];
    const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
    const trunkGeo = createTaperedTube(trunkCurve, 10, 7, baseR * 1.25, baseR * 0.42);
    const trunkMesh = new THREE.Mesh(trunkGeo, this.barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    tree.add(trunkMesh);

    // Flared surface roots
    for (let r = 0; r < 4; r++) {
      const ra = (r / 4) * Math.PI * 2 + rand() * 0.6;
      const rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.55 * heightScale, 0),
        new THREE.Vector3(Math.cos(ra) * baseR * 1.6, 0.14, Math.sin(ra) * baseR * 1.6),
        new THREE.Vector3(Math.cos(ra) * baseR * 2.8, -0.25, Math.sin(ra) * baseR * 2.8),
      ]);
      const rootMesh = new THREE.Mesh(createTaperedTube(rootCurve, 5, 5, baseR * 0.55, baseR * 0.15), this.barkMat);
      rootMesh.castShadow = true;
      rootMesh.receiveShadow = true;
      tree.add(rootMesh);
    }

    // Collect foliage card anchor points on primary & secondary limbs
    const cardCenters: Array<{ pos: THREE.Vector3; radius: number }> = [];
    const mainBranches = 5 + Math.floor(rand() * 3);

    for (let b = 0; b < mainBranches; b++) {
      const tStart = 0.48 + (b / mainBranches) * 0.48;
      const startPos = trunkCurve.getPoint(tStart);
      const az = (b / mainBranches) * Math.PI * 2 + (rand() - 0.5) * 0.6;
      const elev = 0.35 + rand() * 0.55;
      const len = (2.1 + rand() * 1.5) * heightScale;

      const mid = startPos
        .clone()
        .add(new THREE.Vector3(Math.cos(az) * len * 0.52, Math.sin(elev) * len * 0.58, Math.sin(az) * len * 0.52));
      const tip = startPos
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(az) * len,
            Math.sin(elev) * len * 0.88 + (rand() - 0.3) * 0.45,
            Math.sin(az) * len
          )
        );

      const bCurve = new THREE.CatmullRomCurve3([startPos, mid, tip]);
      const bGeo = createTaperedTube(bCurve, 6, 5, baseR * 0.42, baseR * 0.11);
      const bMesh = new THREE.Mesh(bGeo, this.barkMat);
      bMesh.castShadow = true;
      bMesh.receiveShadow = true;
      tree.add(bMesh);

      cardCenters.push({ pos: mid.clone().lerp(tip, 0.55), radius: (1.55 + rand() * 0.65) * heightScale });
      cardCenters.push({ pos: tip.clone(), radius: (1.75 + rand() * 0.7) * heightScale });

      // Two sub-twigs per main branch
      for (let s = 0; s < 2; s++) {
        const subAz = az + (s === 0 ? 0.65 : -0.65) + (rand() - 0.5) * 0.35;
        const subLen = len * (0.48 + rand() * 0.22);
        const subTip = mid
          .clone()
          .add(new THREE.Vector3(Math.cos(subAz) * subLen, 0.45 + rand() * 0.65, Math.sin(subAz) * subLen));
        cardCenters.push({ pos: subTip, radius: (1.45 + rand() * 0.55) * heightScale });
      }
    }

    // Crown apex foliage cluster
    const crownTop = trunkCurve.getPoint(1).add(new THREE.Vector3(0, 0.95 * heightScale, 0));
    cardCenters.push({ pos: crownTop, radius: 2.15 * heightScale });

    // Merge all crossed foliage branch cards into ONE single BufferGeometry per tree (1 Draw Call!)
    const mergedLeaves = buildMergedFoliageCards(cardCenters, rand);
    const leafMesh = new THREE.Mesh(mergedLeaves, this.leafMat);
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    // Skip GTAO normal-override pass on alpha-cutout leaf cards so transparent quad corners never cast faint boxes
    leafMesh.userData.skipGtao = true;
    tree.add(leafMesh);

    // Merge all trunk, root & branch tubes into 1 single draw call (leafMesh has skipGtao so it stays intact)
    mergeStaticByMaterial(tree);

    return tree;
  }
}

function createTaperedTube(
  curve: THREE.CatmullRomCurve3,
  tubularSegs: number,
  radialSegs: number,
  rStart: number,
  rEnd: number
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const P = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));

    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      const vx = P.x + r * (cos * N.x + sin * B.x);
      const vy = P.y + r * (cos * N.y + sin * B.y);
      const vz = P.z + r * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
      uvs.push(j / radialSegs, t * 2.5);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildMergedFoliageCards(
  clusters: Array<{ pos: THREE.Vector3; radius: number }>,
  rand: () => number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (const cl of clusters) {
    // 4 intersecting angled branch planes per cluster -> full volumetric look from every angle!
    for (let p = 0; p < 4; p++) {
      const sz = cl.radius * (0.85 + rand() * 0.4);
      const ox = (rand() - 0.5) * cl.radius * 0.45;
      const oy = (rand() - 0.5) * cl.radius * 0.35;
      const oz = (rand() - 0.5) * cl.radius * 0.45;

      e.set((rand() - 0.5) * 1.05, (p / 4) * Math.PI + rand() * 0.5, (rand() - 0.5) * 0.85);
      q.setFromEuler(e);

      const half = sz * 0.55;
      const corners: Array<[number, number, number, number, number]> = [
        [-half, -half, 0, 0, 0],
        [half, -half, 0, 1, 0],
        [half, half, 0, 1, 1],
        [-half, half, 0, 0, 1],
      ];

      for (const [cx, cy, cz, u, uvY] of corners) {
        v.set(cx, cy, cz).applyQuaternion(q);
        v.x += cl.pos.x + ox;
        v.y += cl.pos.y + oy;
        v.z += cl.pos.z + oz;
        positions.push(v.x, v.y, v.z);

        // Soft outward spherical normal for realistic skylight shading across the canopy
        n.set(v.x - cl.pos.x, Math.max(0.2, v.y - cl.pos.y + 0.5), v.z - cl.pos.z).normalize();
        normals.push(n.x, n.y, n.z);
        uvs.push(u, uvY);
      }

      indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset, vertOffset + 2, vertOffset + 3);
      vertOffset += 4;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}
