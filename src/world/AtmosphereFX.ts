import * as THREE from 'three';

function createSoftRadialTexture(innerHex: string, outerRgba: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, innerHex);
  g.addColorStop(0.45, outerRgba);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  origin: THREE.Vector3;
  age: number;
  maxAge: number;
  driftX: number;
  driftZ: number;
  speedY: number;
}

interface EaveDrop {
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  origin: THREE.Vector3;
  groundY: number;
  y: number;
  vy: number;
  phase: number;
  ringTime: number;
}

export class AtmosphereFX {
  public group = new THREE.Group();

  private mistPoints: THREE.Points;
  private mistPositions: Float32Array;
  private mistSpeeds: Float32Array;
  private smokePuffs: SmokePuff[] = [];
  private drops: EaveDrop[] = [];
  private haloSprites: THREE.Sprite[] = [];
  private flames: THREE.Mesh[] = [];

  private smokeTex: THREE.CanvasTexture;
  private haloTex: THREE.CanvasTexture;

  constructor(boundsRadius = 56) {
    this.group.name = 'atmosphere_fx';
    this.smokeTex = createSoftRadialTexture('rgba(205,212,222,0.28)', 'rgba(170,180,192,0.10)');
    this.haloTex = createSoftRadialTexture('rgba(255,216,145,0.68)', 'rgba(255,165,78,0.16)');

    // 1. Subtle floating post-rain mist / air motes catching twilight & streetlights
    const count = 420;
    this.mistPositions = new Float32Array(count * 3);
    this.mistSpeeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.mistPositions[i * 3] = (Math.random() - 0.5) * boundsRadius * 1.9;
      this.mistPositions[i * 3 + 1] = 0.6 + Math.random() * 11.5;
      this.mistPositions[i * 3 + 2] = (Math.random() - 0.5) * boundsRadius * 1.9;
      this.mistSpeeds[i * 3] = 0.14 + Math.random() * 0.18;
      this.mistSpeeds[i * 3 + 1] = (Math.random() - 0.5) * 0.08;
      this.mistSpeeds[i * 3 + 2] = (Math.random() - 0.5) * 0.14;
    }

    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.mistPositions, 3));
    const moteTex = createSoftRadialTexture('rgba(240,235,222,0.75)', 'rgba(210,218,228,0.18)');
    const moteMat = new THREE.PointsMaterial({
      size: 0.11,
      map: moteTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mistPoints = new THREE.Points(moteGeo, moteMat);
    this.group.add(this.mistPoints);
  }

  public addChimneySmoke(chimneyTop: THREE.Vector3, puffsPerChimney = 7): void {
    for (let i = 0; i < puffsPerChimney; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const maxAge = 7.0 + Math.random() * 4.0;
      const age = (i / puffsPerChimney) * maxAge;
      this.group.add(sp);
      this.smokePuffs.push({
        sprite: sp,
        origin: chimneyTop.clone(),
        age,
        maxAge,
        driftX: 0.55 + Math.random() * 0.32,
        driftZ: 0.22 + (Math.random() - 0.5) * 0.24,
        speedY: 0.72 + Math.random() * 0.25,
      });
    }
  }

  public addEaveDrip(origin: THREE.Vector3, groundY: number): void {
    const dropGeo = new THREE.CylinderGeometry(0.006, 0.011, 0.14, 5);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xd8e5f2,
      transparent: true,
      opacity: 0.65,
    });
    const dropMesh = new THREE.Mesh(dropGeo, dropMat);
    dropMesh.position.copy(origin);
    this.group.add(dropMesh);

    const ringGeo = new THREE.RingGeometry(0.03, 0.055, 14);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xcfe0f0,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(origin.x, groundY + 0.04, origin.z);
    this.group.add(ringMesh);

    this.drops.push({
      mesh: dropMesh,
      ring: ringMesh,
      origin: origin.clone(),
      groundY,
      y: origin.y - Math.random() * Math.max(0.5, origin.y - groundY),
      vy: 0,
      phase: Math.random() * 1.8,
      ringTime: 99,
    });
  }

  public addLanternHalo(pos: THREE.Vector3, scale = 1.4, color = 0xffb866): void {
    const mat = new THREE.SpriteMaterial({
      map: this.haloTex,
      color,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.setScalar(scale);
    sp.userData.baseScale = scale;
    sp.userData.phase = Math.random() * Math.PI * 2;
    this.group.add(sp);
    this.haloSprites.push(sp);
  }

  public collectFlames(root: THREE.Object3D): void {
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.userData.isFlame) {
        this.flames.push(o as THREE.Mesh);
      }
    });
  }

  public update(dt: number, elapsed: number, isDusk: boolean): void {
    const clampedDt = Math.min(dt, 0.05);

    // 1. Gently drifting air motes
    const arr = this.mistPositions;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += this.mistSpeeds[i] * clampedDt;
      arr[i + 1] += Math.sin(elapsed * 0.8 + i) * 0.03 * clampedDt;
      arr[i + 2] += this.mistSpeeds[i + 2] * clampedDt;
      if (arr[i] > 54) arr[i] = -54;
      if (arr[i + 2] > 54) arr[i + 2] = -54;
      if (arr[i + 2] < -54) arr[i + 2] = 54;
    }
    (this.mistPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 2. Rising chimney smoke plumes
    for (const p of this.smokePuffs) {
      p.age += clampedDt;
      if (p.age >= p.maxAge) p.age = 0;
      const t = p.age / p.maxAge;
      const sway = Math.sin(elapsed * 0.7 + p.origin.x + t * 4.0) * 0.35 * t;
      p.sprite.position.set(
        p.origin.x + p.driftX * p.age + sway,
        p.origin.y + p.speedY * p.age,
        p.origin.z + p.driftZ * p.age
      );
      const scale = 0.75 + t * 4.2;
      p.sprite.scale.setScalar(scale);
      const fadeIn = Math.min(1, t * 4.0);
      const fadeOut = 1.0 - Math.pow(t, 1.5);
      (p.sprite.material as THREE.SpriteMaterial).opacity = fadeIn * fadeOut * (isDusk ? 0.3 : 0.24);
    }

    // 3. Falling eaves water drips + puddle splash rings
    for (const d of this.drops) {
      if (d.phase > 0) {
        d.phase -= clampedDt;
        d.mesh.visible = false;
      } else {
        d.mesh.visible = true;
        d.vy += 9.8 * clampedDt;
        d.y -= d.vy * clampedDt;
        d.mesh.position.set(d.origin.x, d.y, d.origin.z);
        if (d.y <= d.groundY + 0.05) {
          d.y = d.origin.y;
          d.vy = 0;
          d.phase = 0.65 + Math.random() * 1.9;
          d.ringTime = 0;
        }
      }

      if (d.ringTime < 0.55) {
        d.ringTime += clampedDt;
        const rt = d.ringTime / 0.55;
        d.ring.visible = true;
        d.ring.scale.setScalar(0.6 + rt * 4.2);
        (d.ring.material as THREE.MeshBasicMaterial).opacity = (1 - rt) * 0.48;
      } else {
        d.ring.visible = false;
      }
    }

    // 4. Subtle warm lantern halo flicker
    const haloBaseOp = isDusk ? 0.44 : 0.1;
    for (const sp of this.haloSprites) {
      const ph = sp.userData.phase as number;
      const baseScale = sp.userData.baseScale as number;
      const f = 1 + Math.sin(elapsed * 7.2 + ph) * 0.05;
      sp.scale.setScalar(baseScale * f);
      (sp.material as THREE.SpriteMaterial).opacity = haloBaseOp * f;
    }

    // 5. Dancing hearth flames inside the Tavern
    for (const fl of this.flames) {
      const ph = fl.userData.flamePhase as number;
      const sy = 0.8 + Math.sin(elapsed * 13.5 + ph) * 0.24 + Math.cos(elapsed * 21.0 + ph) * 0.12;
      const sx = 0.9 + Math.sin(elapsed * 9.0 + ph * 1.4) * 0.14;
      fl.scale.set(sx, sy, sx);
    }
  }
}
