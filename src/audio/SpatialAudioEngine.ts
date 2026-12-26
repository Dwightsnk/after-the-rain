import * as THREE from 'three';
import type { SurfaceType } from '../types';

interface SpatialEmitter {
  position: THREE.Vector3;
  panner: PannerNode;
  gain: GainNode;
  kind: 'river' | 'hearth' | 'drip' | 'birds';
  nextEventTime: number;
}

/**
 * Spatial Web Audio engine synthesizing physically modeled environmental soundscapes
 * with HRTF 3D positioning — zero autoplay until user enters the village.
 * Includes: valley wind, bubbling river, eaves water drips, tavern hearth fire crackle,
 * distant twilight birdsong, and surface-aware footsteps (wet stone, puddle, wood, grass/mud, gravel).
 */
export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private emitters: SpatialEmitter[] = [];
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private initialized = false;
  private muted = false;

  private pendingSources: Array<{
    kind: 'river' | 'hearth' | 'drip' | 'birds';
    position: THREE.Vector3;
    refDistance: number;
    maxDistance: number;
    volume: number;
  }> = [];

  public addSpatialSource(
    kind: 'river' | 'hearth' | 'drip' | 'birds',
    position: THREE.Vector3,
    opts: { refDistance?: number; maxDistance?: number; volume?: number } = {}
  ): void {
    const entry = {
      kind,
      position: position.clone(),
      refDistance: opts.refDistance ?? 3.0,
      maxDistance: opts.maxDistance ?? 35.0,
      volume: opts.volume ?? 0.5,
    };
    this.pendingSources.push(entry);
    if (this.initialized && this.ctx) {
      this.spawnEmitter(entry);
    }
  }

  public initOnUserGesture(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.72;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 4 seconds of smooth pink-ish noise buffer
    const len = this.ctx.sampleRate * 4;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }

    this.setupWindBed();
    for (const src of this.pendingSources) {
      this.spawnEmitter(src);
    }
    this.initialized = true;
  }

  private setupWindBed(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.11;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.windFilter = filter;
    this.windGain = gain;
  }

  private spawnEmitter(spec: {
    kind: 'river' | 'hearth' | 'drip' | 'birds';
    position: THREE.Vector3;
    refDistance: number;
    maxDistance: number;
    volume: number;
  }): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = spec.refDistance;
    panner.maxDistance = spec.maxDistance;
    panner.rolloffFactor = 1.4;
    panner.positionX.value = spec.position.x;
    panner.positionY.value = spec.position.y;
    panner.positionZ.value = spec.position.z;

    const gain = this.ctx.createGain();
    gain.gain.value = spec.volume;
    gain.connect(panner);
    panner.connect(this.masterGain);

    if (spec.kind === 'river') {
      // Flowing water stream: dual filtered pink noise (low rumble + higher babble)
      const lowSrc = this.ctx.createBufferSource();
      lowSrc.buffer = this.noiseBuffer;
      lowSrc.loop = true;
      const lowFilt = this.ctx.createBiquadFilter();
      lowFilt.type = 'lowpass';
      lowFilt.frequency.value = 420;
      const lowGain = this.ctx.createGain();
      lowGain.gain.value = 0.65;
      lowSrc.connect(lowFilt).connect(lowGain).connect(gain);
      lowSrc.start(0, Math.random() * 3.5);

      const hiSrc = this.ctx.createBufferSource();
      hiSrc.buffer = this.noiseBuffer;
      hiSrc.loop = true;
      const hiFilt = this.ctx.createBiquadFilter();
      hiFilt.type = 'bandpass';
      hiFilt.frequency.value = 1450;
      hiFilt.Q.value = 0.9;
      const hiGain = this.ctx.createGain();
      hiGain.gain.value = 0.42;
      hiSrc.connect(hiFilt).connect(hiGain).connect(gain);
      hiSrc.start(0, Math.random() * 3.5);
    } else if (spec.kind === 'hearth') {
      // Warm roaring low fireplace bed (crackles scheduled periodically in update())
      const fireSrc = this.ctx.createBufferSource();
      fireSrc.buffer = this.noiseBuffer;
      fireSrc.loop = true;
      const fireFilt = this.ctx.createBiquadFilter();
      fireFilt.type = 'lowpass';
      fireFilt.frequency.value = 220;
      fireSrc.connect(fireFilt).connect(gain);
      fireSrc.start();
    }

    this.emitters.push({
      position: spec.position.clone(),
      panner,
      gain,
      kind: spec.kind,
      nextEventTime: this.ctx.currentTime + 0.5 + Math.random() * 2.5,
    });
  }

  public update(elapsed: number, camera: THREE.Camera): void {
    if (!this.initialized || !this.ctx || this.muted) return;

    // Update 3D listener pose
    const listener = this.ctx.listener;
    const pos = camera.position;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

    if (listener.positionX) {
      listener.positionX.value = pos.x;
      listener.positionY.value = pos.y;
      listener.positionZ.value = pos.z;
      listener.forwardX.value = fwd.x;
      listener.forwardY.value = fwd.y;
      listener.forwardZ.value = fwd.z;
      listener.upX.value = up.x;
      listener.upY.value = up.y;
      listener.upZ.value = up.z;
    }

    // Modulate valley wind gusts gently
    if (this.windFilter && this.windGain) {
      const gust = 0.5 + 0.5 * Math.sin(elapsed * 0.27) * Math.cos(elapsed * 0.13);
      this.windFilter.frequency.value = 210 + gust * 210;
      this.windGain.gain.value = 0.08 + gust * 0.07;
    }

    // Trigger spatial transient sounds (water drips, hearth crackles, distant twilight birds)
    const now = this.ctx.currentTime;
    for (const em of this.emitters) {
      if (now < em.nextEventTime) continue;
      const dist = em.position.distanceTo(pos);

      if (em.kind === 'drip') {
        em.nextEventTime = now + 0.45 + Math.random() * 1.9;
        if (dist < 22) this.triggerWaterDrip(em.gain);
      } else if (em.kind === 'hearth') {
        em.nextEventTime = now + 0.09 + Math.random() * 0.36;
        if (dist < 18) this.triggerHearthCrackle(em.gain);
      } else if (em.kind === 'birds') {
        em.nextEventTime = now + 4.5 + Math.random() * 9.5;
        if (dist < 75) this.triggerDistantBird(em.gain);
      }
    }
  }

  private triggerWaterDrip(dest: AudioNode): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f0 = 1100 + Math.random() * 950;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.95, now + 0.055);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  private triggerHearthCrackle(dest: AudioNode): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1800 + Math.random() * 3200;
    filt.Q.value = 3.5;
    const g = this.ctx.createGain();
    const peak = 0.2 + Math.random() * 0.45;
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025 + Math.random() * 0.025);
    src.connect(filt).connect(g).connect(dest);
    src.start(now, Math.random() * 3.5, 0.06);
  }

  private triggerDistantBird(dest: AudioNode): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i++) {
      const t = now + i * (0.19 + Math.random() * 0.08);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const base = 2200 + Math.random() * 800;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * (i % 2 === 0 ? 1.28 : 0.82), t + 0.13);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.17);
    }
  }

  /**
   * Plays a physically distinct footstep sound based on current terrain/floor surface material.
   */
  public playFootstep(surface: SurfaceType, intensity = 1.0, isWet = true): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(1.0, 0.32 * intensity);

    if (surface === 'wood') {
      // Hollow creaky wooden floorboard thump
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135 + Math.random() * 28, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
      og.gain.setValueAtTime(vol * 0.65, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(og).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.1);

      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 620 + Math.random() * 200;
      f.Q.value = 2.0;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.45, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      n.connect(f).connect(ng).connect(this.masterGain);
      n.start(now, Math.random() * 3.5, 0.08);
    } else if (surface === 'stone' || surface === 'puddle') {
      // Crisp cobblestone boot heel tap + subtle wet splash if puddle/wet
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1250 + Math.random() * 450;
      f.Q.value = 1.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.85, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      n.connect(f).connect(ng).connect(this.masterGain);
      n.start(now, Math.random() * 3.5, 0.065);

      if (surface === 'puddle' || (isWet && Math.random() < 0.4)) {
        const sp = this.ctx.createBufferSource();
        sp.buffer = this.noiseBuffer;
        const sf = this.ctx.createBiquadFilter();
        sf.type = 'highpass';
        sf.frequency.value = 2400;
        const sg = this.ctx.createGain();
        const splashBoost = surface === 'puddle' ? 0.9 : 0.35;
        sg.gain.setValueAtTime(vol * splashBoost, now + 0.01);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        sp.connect(sf).connect(sg).connect(this.masterGain);
        sp.start(now + 0.01, Math.random() * 3.5, 0.15);
      }
    } else if (surface === 'gravel') {
      // Crunchy pebble gravel
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2200 + Math.random() * 900;
      f.Q.value = 0.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.72, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      n.connect(f).connect(ng).connect(this.masterGain);
      n.start(now, Math.random() * 3.5, 0.12);
    } else {
      // Damp grass / soft mud
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = surface === 'mud' ? 580 : 880;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.58, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      n.connect(f).connect(ng).connect(this.masterGain);
      n.start(now, Math.random() * 3.5, 0.11);
    }
  }
}
