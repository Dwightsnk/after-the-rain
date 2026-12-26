import * as THREE from 'three';
import type { Interactable, OrientedBoxCollider, SurfaceType, WalkableSurface } from '../types';
import type { SpatialAudioEngine } from '../audio/SpatialAudioEngine';
import { getGroundSurfaceType, getTerrainHeight, WATER_LEVEL } from '../world/Terrain';

export interface PlayerConfig {
  spawnPos: [number, number, number];
  spawnLookAt: [number, number, number];
  worldHalfExtent: number;
  prototypeMode: boolean;
}

export class FirstPersonController {
  public camera: THREE.PerspectiveCamera;
  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;

  public isLocked = false;
  public isPhotoMode = false;
  public headBobEnabled = true;
  public flashlightOn = false;
  public currentSurface: SurfaceType = 'stone';
  public grounded = true;

  public flashlight: THREE.SpotLight;
  public flashlightTarget = new THREE.Object3D();

  private domElement: HTMLElement;
  private keys = new Set<string>();
  private colliders: OrientedBoxCollider[] = [];
  private walkableSurfaces: WalkableSurface[] = [];
  private interactables: Interactable[] = [];
  private audio: SpatialAudioEngine;
  private config: PlayerConfig;

  private readonly capsuleRadius = 0.38;
  private readonly standEyeH = 1.68;
  private readonly crouchEyeH = 1.06;
  private currentEyeH = 1.68;
  private bobTimer = 0;
  private stepDistAccum = 0;

  public activeInteractable: Interactable | null = null;
  private onToast?: (msg: string) => void;
  private onLockChange?: (locked: boolean) => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    scene: THREE.Scene,
    audio: SpatialAudioEngine,
    config: PlayerConfig,
    callbacks?: {
      onToast?: (msg: string) => void;
      onLockChange?: (locked: boolean) => void;
    }
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.audio = audio;
    this.config = config;
    this.onToast = callbacks?.onToast;
    this.onLockChange = callbacks?.onLockChange;

    // Warm handheld lantern-style flashlight (Key F)
    this.flashlight = new THREE.SpotLight(0xffe1b5, 0, 28, Math.PI * 0.21, 0.55, 1.65);
    this.flashlight.castShadow = false;
    scene.add(this.flashlight);
    scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.resetToSpawn();
    this.bindEvents();
  }

  public setWorldCollision(
    colliders: OrientedBoxCollider[],
    walkableSurfaces: WalkableSurface[],
    interactables: Interactable[]
  ): void {
    this.colliders = colliders;
    this.walkableSurfaces = walkableSurfaces;
    this.interactables = interactables;
  }

  public teleport(pos: [number, number, number], lookAt: [number, number, number]): void {
    const floor = this.sampleGround(pos[0], pos[2]);
    const y = Math.max(pos[1], floor.y);
    this.position.set(pos[0], y, pos[2]);
    this.velocity.set(0, 0, 0);

    const eye = new THREE.Vector3(pos[0], y + this.standEyeH, pos[2]);
    const dir = new THREE.Vector3(lookAt[0] - eye.x, lookAt[1] - eye.y, lookAt[2] - eye.z).normalize();
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
    this.syncCameraPose(0);
  }

  /** Sets exact camera eye position & lookAt (used for automated hero/comparison photography) */
  public setExactCameraPose(eyePos: [number, number, number], lookAt: [number, number, number]): void {
    this.position.set(eyePos[0], eyePos[1] - this.standEyeH, eyePos[2]);
    this.velocity.set(0, 0, 0);
    const dir = new THREE.Vector3(lookAt[0] - eyePos[0], lookAt[1] - eyePos[1], lookAt[2] - eyePos[2]).normalize();
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.98, 0.98));
    this.camera.position.set(eyePos[0], eyePos[1], eyePos[2]);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  public resetToSpawn(): void {
    this.teleport(this.config.spawnPos, this.config.spawnLookAt);
  }

  public requestPointerLock(): void {
    this.audio.initOnUserGesture();
    this.domElement.requestPointerLock?.();
  }

  public toggleFlashlight(): void {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 18.0 : 0;
    this.onToast?.(this.flashlightOn ? '手电筒已开启 (F)' : '手电筒已关闭 (F)');
  }

  public togglePhotoMode(): void {
    this.isPhotoMode = !this.isPhotoMode;
    if (!this.isPhotoMode) {
      // Snap safely back onto terrain/walkable surface when leaving Photo Mode
      const g = this.sampleGround(this.position.x, this.position.z);
      this.position.y = Math.max(g.y, this.position.y);
      this.velocity.set(0, 0, 0);
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
    }
    this.onToast?.(this.isPhotoMode ? '已进入摄影模式 (WASD 自由飞行 · Q/E 升降 · 滚轮调焦)' : '已退出摄影模式');
  }

  public triggerInteract(): void {
    if (!this.activeInteractable) return;
    const msg = this.activeInteractable.onInteract();
    if (msg) this.onToast?.(msg);
  }

  private bindEvents(): void {
    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.domElement;
      if (!this.isLocked) this.keys.clear();
      this.onLockChange?.(this.isLocked);
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;
      const sens = 0.0019;
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -Math.PI * 0.47, Math.PI * 0.47);
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.isPhotoMode) return;
        this.camera.fov = THREE.MathUtils.clamp(this.camera.fov + Math.sign(e.deltaY) * 2.5, 24, 88);
        this.camera.updateProjectionMatrix();
      },
      { passive: true }
    );
  }

  private sampleGround(x: number, z: number): { y: number; surface: SurfaceType } {
    let bestY = getTerrainHeight(x, z, this.config.prototypeMode);
    let surface = getGroundSurfaceType(x, z, this.config.prototypeMode);

    for (const ws of this.walkableSurfaces) {
      const sy = ws.sampleHeight(x, z);
      if (sy !== null && sy >= bestY - 0.15) {
        bestY = sy;
        surface = ws.surfaceType;
      }
    }

    // Prevent wading deeper than shallow river edge (keep boots above riverbed flood)
    if (!this.config.prototypeMode && bestY < WATER_LEVEL - 0.25) {
      bestY = WATER_LEVEL - 0.25;
      surface = 'puddle';
    }

    return { y: bestY, surface };
  }

  private resolveHorizontalCollisions(pos: THREE.Vector3): void {
    const r = this.capsuleRadius;
    const footY = pos.y + 0.25;
    const headY = pos.y + this.currentEyeH + 0.12;

    // 1. World boundary fence clamp so player can never fall off the map
    const lim = this.config.worldHalfExtent - 1.5;
    pos.x = THREE.MathUtils.clamp(pos.x, -lim, lim);
    pos.z = THREE.MathUtils.clamp(pos.z, -lim, lim);

    // 2. Smooth capsule-vs-OBB sliding resolution (2 iterations for tight corners)
    for (let iter = 0; iter < 2; iter++) {
      for (const box of this.colliders) {
        if (headY < box.minY || footY > box.maxY) continue;

        const dx = pos.x - box.cx;
        const dz = pos.z - box.cz;
        const maxR = Math.hypot(box.hx, box.hz) + r + 0.1;
        if (dx * dx + dz * dz > maxR * maxR) continue;

        const c = Math.cos(-box.angle);
        const s = Math.sin(-box.angle);
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;

        const cx = THREE.MathUtils.clamp(lx, -box.hx, box.hx);
        const cz = THREE.MathUtils.clamp(lz, -box.hz, box.hz);
        const ox = lx - cx;
        const oz = lz - cz;
        const distSq = ox * ox + oz * oz;

        if (distSq < r * r) {
          let pushLX = 0;
          let pushLZ = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const pen = r - dist;
            pushLX = (ox / dist) * pen;
            pushLZ = (oz / dist) * pen;
          } else {
            // Center penetrated inside box — push out nearest axis
            const penX = box.hx - Math.abs(lx) + r;
            const penZ = box.hz - Math.abs(lz) + r;
            if (penX < penZ) pushLX = lx >= 0 ? penX : -penX;
            else pushLZ = lz >= 0 ? penZ : -penZ;
          }
          const wc = Math.cos(box.angle);
          const ws = Math.sin(box.angle);
          pos.x += pushLX * wc - pushLZ * ws;
          pos.z += pushLX * ws + pushLZ * wc;
        }
      }
    }
  }

  public update(dt: number, wetGround: boolean): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.isPhotoMode) {
      this.updatePhotoMode(clampedDt);
      this.updateFlashlight();
      return;
    }

    // Input direction relative to horizontal yaw
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const moveDir = new THREE.Vector3();

    if (this.isLocked) {
      if (this.keys.has('KeyW')) moveDir.add(forward);
      if (this.keys.has('KeyS')) moveDir.sub(forward);
      if (this.keys.has('KeyD')) moveDir.add(right);
      if (this.keys.has('KeyA')) moveDir.sub(right);
    }

    const isCrouching = this.isLocked && (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC'));
    const isSprinting = this.isLocked && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !isCrouching;
    const targetSpeed = isCrouching ? 2.15 : isSprinting ? 6.4 : 3.85;

    if (moveDir.lengthSq() > 0) {
      moveDir.normalize();
      const accel = this.grounded ? 18.0 : 5.5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, moveDir.x * targetSpeed, Math.min(1, accel * clampedDt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, moveDir.z * targetSpeed, Math.min(1, accel * clampedDt));
    } else {
      const decel = this.grounded ? 14.0 : 2.5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, decel * clampedDt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, decel * clampedDt));
    }

    // Jump & Gravity
    if (this.isLocked && this.keys.has('Space') && this.grounded && !isCrouching) {
      this.velocity.y = 5.35;
      this.grounded = false;
    }
    this.velocity.y -= 15.8 * clampedDt;

    // Horizontal step + collision
    const prevX = this.position.x;
    const prevZ = this.position.z;
    this.position.x += this.velocity.x * clampedDt;
    this.position.z += this.velocity.z * clampedDt;
    this.resolveHorizontalCollisions(this.position);

    // Ground & Step-up check (allows climbing stairs and slopes up to 0.52m smoothly!)
    const ground = this.sampleGround(this.position.x, this.position.z);
    const heightDelta = ground.y - this.position.y;
    if (heightDelta > 0.72 && this.grounded) {
      // Too steep a cliff/ledge -> block horizontal movement
      this.position.x = prevX;
      this.position.z = prevZ;
    } else {
      this.position.y += this.velocity.y * clampedDt;
      if (this.position.y <= ground.y) {
        if (!this.grounded && this.velocity.y < -3.0) {
          this.audio.playFootstep(ground.surface, 1.25, wetGround);
        }
        this.position.y = ground.y;
        this.velocity.y = 0;
        this.grounded = true;
      } else if (this.grounded && Math.abs(this.position.y - ground.y) < 0.35 && this.velocity.y <= 0) {
        // Stick gently when descending stairs or slopes
        this.position.y = ground.y;
        this.velocity.y = 0;
      } else {
        this.grounded = false;
      }
      this.currentSurface = ground.surface;
    }

    // Smooth crouch eye height transition
    const targetEye = isCrouching ? this.crouchEyeH : this.standEyeH;
    this.currentEyeH = THREE.MathUtils.lerp(this.currentEyeH, targetEye, Math.min(1, 10 * clampedDt));

    // Footsteps & subtle organic head bob
    const horizDist = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    const speedRatio = Math.min(1.5, horizDist / Math.max(0.001, clampedDt) / 3.85);
    let bobOffset = 0;
    if (this.grounded && horizDist > 0.001) {
      this.bobTimer += clampedDt * (isSprinting ? 11.2 : isCrouching ? 5.8 : 8.2);
      if (this.headBobEnabled) {
        bobOffset = Math.sin(this.bobTimer) * (isSprinting ? 0.048 : 0.028) * Math.min(1, speedRatio);
      }
      this.stepDistAccum += horizDist;
      const stride = isSprinting ? 2.15 : isCrouching ? 1.35 : 1.78;
      if (this.stepDistAccum >= stride) {
        this.stepDistAccum = 0;
        this.audio.playFootstep(this.currentSurface, isSprinting ? 1.15 : isCrouching ? 0.5 : 0.85, wetGround);
      }
    }

    this.syncCameraPose(bobOffset);
    this.updateFlashlight();
    this.updateActiveInteractable();
  }

  private updatePhotoMode(dt: number): void {
    const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, this.yaw, 0, 'YXZ'));
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 16.0 : 6.5;

    if (this.isLocked) {
      if (this.keys.has('KeyW')) this.position.addScaledVector(fwd, speed * dt);
      if (this.keys.has('KeyS')) this.position.addScaledVector(fwd, -speed * dt);
      if (this.keys.has('KeyD')) this.position.addScaledVector(right, speed * dt);
      if (this.keys.has('KeyA')) this.position.addScaledVector(right, -speed * dt);
      if (this.keys.has('KeyE') || this.keys.has('Space')) this.position.y += speed * 0.75 * dt;
      if (this.keys.has('KeyQ') || this.keys.has('ControlLeft')) this.position.y -= speed * 0.75 * dt;
    }

    const lim = this.config.worldHalfExtent + 18;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -lim, lim);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -lim, lim);
    this.position.y = THREE.MathUtils.clamp(this.position.y, -0.5, 42);
    this.syncCameraPose(0);
  }

  private syncCameraPose(bobOffset: number): void {
    this.camera.position.set(this.position.x, this.position.y + this.currentEyeH + bobOffset, this.position.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  private updateFlashlight(): void {
    if (!this.flashlightOn) return;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.flashlight.position.copy(this.camera.position).addScaledVector(right, 0.22).add(new THREE.Vector3(0, -0.18, 0));
    this.flashlightTarget.position.copy(this.camera.position).addScaledVector(fwd, 12);
  }

  private updateActiveInteractable(): void {
    const eye = this.camera.position;
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    let best: Interactable | null = null;
    let bestScore = Infinity;

    for (const item of this.interactables) {
      const toItem = new THREE.Vector3().subVectors(item.position, eye);
      const dist = toItem.length();
      if (dist > item.radius) continue;
      const dot = toItem.normalize().dot(lookDir);
      if (dot < 0.55) continue;
      const score = dist / Math.max(0.1, dot);
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }
    this.activeInteractable = best;
  }
}
