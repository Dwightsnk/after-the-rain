import * as THREE from 'three';
import { AssetManager } from './engine/AssetManager';
import { CompareController } from './engine/CompareController';
import { LightingSystem } from './engine/LightingSystem';
import { RendererPipeline } from './engine/RendererPipeline';
import { WETNESS_GLOBALS } from './engine/WetnessMaterial';
import { SpatialAudioEngine } from './audio/SpatialAudioEngine';
import { FirstPersonController } from './player/FirstPersonController';
import { HUD } from './ui/HUD';
import { buildFullVillage, buildPrototypeBlock } from './world/VillageBuilder';
import { getTerrainHeight } from './world/Terrain';
import type { QualityPreset } from './types';

async function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const isPrototype = params.get('prototype') === '1';
  const autocapture = params.get('autocapture'); // 'proto' | 'final' | null
  const recordMode = params.get('record'); // 'walkthrough' | null
  const isCaptureMode = params.get('capture') === '1' || Boolean(autocapture) || Boolean(recordMode);
  const qualityParam = params.get('quality') as QualityPreset | null;

  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 480);
  const pipeline = new RendererPipeline(canvas, scene, camera);
  const assets = new AssetManager(pipeline.renderer);
  const audio = new SpatialAudioEngine();

  let player!: FirstPersonController;
  let lighting!: LightingSystem;
  let compare!: CompareController;
  let world!: ReturnType<typeof buildFullVillage>;

  const hud = new HUD({
    onEnterClick: () => player?.requestPointerLock(),
    onQualityChange: (preset) => applyQuality(preset),
    onHeadBobToggle: (enabled) => {
      if (player) player.headBobEnabled = enabled;
    },
    onTeleport: (id) => {
      const bm = world?.bookmarks.find((b) => b.id === id);
      if (bm && player) {
        player.teleport(bm.position, bm.lookAt);
        hud.showToast(`已切换至：${bm.label}`);
      }
    },
  });

  function applyQuality(preset: QualityPreset) {
    const cfg = pipeline.setQuality(preset);
    assets.setAnisotropy(cfg.anisotropy);
    lighting?.setShadowMapSize(cfg.shadowMapSize);
    lighting?.setMaxActiveLights(cfg.maxActivePointLights);
    hud.showToast(`画质档位：${preset.toUpperCase()}`);
  }

  // Load local Poly Haven assets (in prototype mode, load a fast targeted subset or full)
  const manifest = await assets.loadAll(
    (frac, label) => hud.setLoading(frac, label),
    isPrototype
      ? {
          textures: [
            'cobblestone_01',
            'cobblestone_large_01',
            'castle_wall_varriation',
            'old_stone_wall',
            'weathered_planks',
            'dark_wooden_planks',
            'medieval_red_brick',
            'medieval_wall_01',
            'ceramic_roof_01',
            'rust_coarse_01',
            'mossy_rock',
            'forrest_ground_01',
            'bark_willow_02',
          ],
          models: [
            'wine_barrel_01',
            'wooden_crate_01',
            'wooden_crate_02',
            'painted_wooden_bench',
            'planter_box_01',
            'planter_pot_clay',
            'ceramic_pot',
            'rock_07',
            'rock_moss_set_01',
            'tree_stump_01',
            'fir_sapling',
            'shrub_04',
            'shrub_sorrel_01',
            'fern_02',
            'weed_plant_02',
            'wooden_bucket_01',
            'wooden_ladder',
            'wooden_axe',
            'rusted_spade_01',
            'wicker_basket_01',
            'street_lamp_01',
            'street_lamp_02',
            'wooden_lantern_01',
            'large_castle_door',
          ],
        }
      : undefined
  );

  // Build lighting, world, compare controller, and FPS player
  lighting = new LightingSystem(scene, pipeline.renderer, assets);
  world = isPrototype
    ? buildPrototypeBlock(assets, lighting, audio)
    : buildFullVillage(scene, assets, lighting, audio);
  scene.add(world.root);

  // Exclude transparent FX sprites & alpha-tested leaf cards from GTAO GBuffer normal pass
  const gtaoSkip: THREE.Object3D[] = [world.fx.group];
  world.root.traverse((o) => {
    if (o.userData.skipGtao) gtaoSkip.push(o);
  });
  pipeline.setGtaoExcluded(gtaoSkip);
  pipeline.resize();

  compare = new CompareController(assets, lighting, pipeline, (toast) => hud.showToast(toast));

  player = new FirstPersonController(
    camera,
    canvas,
    scene,
    audio,
    {
      spawnPos: world.spawnPos,
      spawnLookAt: world.spawnLookAt,
      worldHalfExtent: isPrototype ? 18 : 58,
      prototypeMode: isPrototype,
    },
    {
      onToast: (m) => hud.showToast(m),
      onLockChange: (locked) => hud.setPointerLocked(locked),
    }
  );
  player.setWorldCollision(world.colliders, world.walkableSurfaces, world.interactables);

  if (qualityParam && ['low', 'medium', 'high', 'ultra'].includes(qualityParam)) {
    applyQuality(qualityParam);
  }

  hud.setBookmarks(world.bookmarks);
  // Rebind dynamically generated bookmark buttons
  document.querySelectorAll<HTMLButtonElement>('.dbg-bookmarks button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tp;
      const bm = world.bookmarks.find((b) => b.id === id);
      if (bm) {
        player.teleport(bm.position, bm.lookAt);
        hud.showToast(`已切换至：${bm.label}`);
      }
    });
  });

  hud.setLoading(1.0, '场景就绪');
  hud.finishLoading(manifest, isCaptureMode);
  if (isCaptureMode) {
    hud.toggleHideAllUI(true);
  }

  // Global keyboard shortcuts (Compare Modes 1-0, E, F, R, H, P, F3, M)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;

    if (e.code === 'F3') {
      e.preventDefault();
      hud.toggleDebug();
      return;
    }
    if (e.code === 'KeyH') {
      hud.toggleHideAllUI();
      return;
    }
    if (e.code === 'KeyM') {
      if (hud.assetModalOpen) hud.closeAssetModal();
      else hud.openAssetModal();
      return;
    }
    if (e.code === 'Escape' && hud.assetModalOpen) {
      hud.closeAssetModal();
      return;
    }
    if (hud.assetModalOpen) return;

    // Asset Comparison Hotkeys 1..0 (camera stays 100% locked!)
    if (/^Digit[0-9]$/.test(e.code)) {
      compare.handleKey(e.code.replace('Digit', ''));
      return;
    }

    if (e.code === 'KeyF') {
      player.toggleFlashlight();
    } else if (e.code === 'KeyR') {
      player.resetToSpawn();
      hud.showToast('已返回小镇出生点 (R)');
    } else if (e.code === 'KeyP') {
      player.togglePhotoMode();
      hud.setPhotoMode(player.isPhotoMode);
    } else if (e.code === 'KeyE' && !player.isPhotoMode) {
      player.triggerInteract();
    }
  });

  window.addEventListener('resize', () => pipeline.resize());

  // Performance counters
  let fpsSmooth = 60;
  let frameMsSmooth = 16.6;
  let lastHudTime = 0;
  const frameSamples: number[] = [];

  // Expose deterministic inspection & benchmarking API for visual verification
  const atrApi = {
    ready: true,
    isPrototype,
    manifest,
    bookmarks: world.bookmarks,
    setCamera: (pos: [number, number, number], lookAt: [number, number, number]) => {
      player.setExactCameraPose(pos, lookAt);
      lighting.update(WETNESS_GLOBALS.uTime.value, camera.position);
      pipeline.render();
    },
    teleportBookmark: (id: string) => {
      const bm = world.bookmarks.find((b) => b.id === id);
      if (bm) {
        player.teleport(bm.position, bm.lookAt);
        lighting.update(WETNESS_GLOBALS.uTime.value, camera.position);
        pipeline.render();
      }
    },
    pressCompareKey: (digit: string) => {
      const lbl = compare.handleKey(digit);
      lighting.update(WETNESS_GLOBALS.uTime.value, camera.position);
      pipeline.render();
      return lbl;
    },
    setQuality: (preset: QualityPreset) => {
      applyQuality(preset);
      pipeline.render();
    },
    hideUI: (hide: boolean) => hud.toggleHideAllUI(hide),
    openAssetViewer: (open: boolean) => (open ? hud.openAssetModal() : hud.closeAssetModal()),
    getStats: () => {
      const info = pipeline.renderer.info;
      const avgMs =
        frameSamples.length > 0
          ? frameSamples.reduce((a, b) => a + b, 0) / frameSamples.length
          : frameMsSmooth;
      const sorted = [...frameSamples].sort((a, b) => a - b);
      const p95Ms = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] : avgMs;
      return {
        fps: Number((1000 / Math.max(0.1, avgMs)).toFixed(1)),
        avgFrameMs: Number(avgMs.toFixed(2)),
        p95FrameMs: Number(p95Ms.toFixed(2)),
        drawCalls: pipeline.lastSceneCalls,
        triangles: pipeline.lastSceneTriangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        quality: pipeline.currentPreset,
        compareState: { ...compare.state },
        cameraPos: camera.position.toArray().map((n) => Number(n.toFixed(2))),
      };
    },
    resetBench: () => {
      frameSamples.length = 0;
    },
    saveShot: async (filename: string, exportW = 1440, exportH = 810) => {
      // Render crisp 16:9 widescreen capture for showcase screenshots, then immediately restore live viewport
      pipeline.resize(exportW, exportH, 1);
      pipeline.render();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      pipeline.resize();
      if (!blob) throw new Error('canvas.toBlob returned null');
      const r = await fetch(`/__save_shot?name=${encodeURIComponent(filename)}`, {
        method: 'POST',
        body: blob,
      });
      return r.json();
    },
  };
  (window as unknown as { __ATR: typeof atrApi }).__ATR = atrApi;

  // Main render loop
  let prev = performance.now();
  const startTime = prev;

  function detectZone(x: number, z: number): string {
    for (const zDef of world.zones) {
      if (Math.hypot(x - zDef.center[0], z - zDef.center[1]) <= zDef.radius) {
        hud.showZone(zDef.id, `${zDef.name} · ${zDef.subtitle}`);
        return zDef.name;
      }
    }
    return '雨谷山道';
  }

  function animate(now: number) {
    requestAnimationFrame(animate);
    const frameMs = now - prev;
    prev = now;
    const dt = Math.min(frameMs / 1000, 0.1);
    const elapsed = (now - startTime) / 1000;

    if (frameMs > 0 && frameMs < 250) {
      frameMsSmooth = frameMsSmooth * 0.92 + frameMs * 0.08;
      fpsSmooth = 1000 / Math.max(1, frameMsSmooth);
      frameSamples.push(frameMs);
      if (frameSamples.length > 180) frameSamples.shift();
    }

    WETNESS_GLOBALS.uTime.value = elapsed;

    player.update(dt, compare.state.wetGround);
    lighting.update(elapsed, camera.position);
    world.fx.update(dt, elapsed, compare.state.timeOfDay === 'dusk');
    world.updateWater(elapsed, compare.state.timeOfDay === 'dusk');
    audio.update(elapsed, camera);

    pipeline.render();

    // Update subtle HUD
    hud.setInteractPrompt(
      player.isLocked && !player.isPhotoMode && player.activeInteractable
        ? player.activeInteractable.getPrompt()
        : null
    );

    if (now - lastHudTime > 160) {
      lastHudTime = now;
      const zoneName = detectZone(player.position.x, player.position.z);
      const info = pipeline.renderer.info;
      hud.updateDebug({
        fps: fpsSmooth,
        frameMs: frameMsSmooth,
        calls: pipeline.lastSceneCalls,
        triangles: pipeline.lastSceneTriangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        pos: [player.position.x, player.position.y, player.position.z],
        zone: zoneName,
        surface: player.currentSurface,
        modeLabel: compare.lastLabel,
        timeOfDay: compare.state.timeOfDay,
        wet: compare.state.wetGround,
      });
    }
  }

  if (!recordMode) {
    requestAnimationFrame(animate);
  }

  if (recordMode === 'walkthrough') {
    (async () => {
      // Locked 1920x1080 @ 60fps deterministic 16-second first-person village stroll!
      const W = 1920;
      const H = 1080;
      const FPS = 60;
      const DURATION = 16.0;
      const TOTAL_FRAMES = Math.round(FPS * DURATION);
      const dt = 1 / FPS;

      pipeline.resize(W, H, 1);
      hud.toggleHideAllUI(true);
      compare.handleKey('1');

      // Continuous collision-free walking path:
      // Entrance Signpost -> Through Stone Archway -> Down Wet Cobblestone Road -> Central Square ->
      // Glance Left (Market/Well/Alley) & Right (Stone Bridge & River) -> Up Tavern Steps -> Inside Firelit Tavern!
      const posCurve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.75, 0, 44.8),  // 0.0s: Just outside stone archway, signpost visible on right
          new THREE.Vector3(-1.35, 0, 37.0),  // 2.2s: Stepping through the lantern-lit stone archway
          new THREE.Vector3(0.35, 0, 24.8),   // 4.8s: Winding wet cobblestone entrance lane
          new THREE.Vector3(-0.9, 0, 12.6),   // 7.2s: Entering mossy flagstone Central Square
          new THREE.Vector3(2.35, 0, 4.6),    // 9.0s: Passing East of the slate-roofed village well
          new THREE.Vector3(3.85, 0, -2.6),   // 10.6s: Looking across toward the arched Stone Bridge & river
          new THREE.Vector3(4.95, 0, -10.4),  // 12.2s: Approaching the Rain & Crown Tavern steps
          new THREE.Vector3(5.85, 0, -13.6),  // 13.4s: Climbing porch steps under the glowing Tavern sign
          new THREE.Vector3(6.55, 0, -15.6),  // 14.5s: Stepping inside the open oak doorway
          new THREE.Vector3(7.1, 0, -17.1),   // 16.0s: Inside the warm candlelit Tavern hall
        ],
        false,
        'catmullrom',
        0.45
      );

      // Natural human first-person gaze targets: look straight through arch -> look left at market/alley ->
      // look center at well -> glance right at arched bridge & river -> look up at glowing tavern -> pan across fireplace & chandelier!
      const lookCurve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-1.2, 3.3, 24.0),   // Through archway into misty mountain village
          new THREE.Vector3(-0.5, 2.7, 12.0),   // Down wet road toward Central Square
          new THREE.Vector3(-5.8, 2.4, 3.2),    // Natural left glance: Market stalls, Narrow Alley & Half-Timber houses
          new THREE.Vector3(-0.8, 2.2, 0.8),    // Center glance: Village well & glowing square
          new THREE.Vector3(16.5, 1.9, -4.2),   // Natural right glance: Arched Stone Bridge, River & Millhouse!
          new THREE.Vector3(18.5, 1.8, -5.2),   // Hold bridge & river reflection vista briefly
          new THREE.Vector3(7.4, 3.0, -18.0),   // Turn warmly toward The Rain & Crown Tavern facade & sign
          new THREE.Vector3(6.8, 2.3, -18.8),   // Looking straight through the open oak door into warm interior
          new THREE.Vector3(5.6, 1.9, -21.6),   // Inside tavern: warm burning hearth fireplace & Gothic chairs
          new THREE.Vector3(8.4, 2.05, -20.8),  // Slow pan right across goblets, chandelier & timber tavern bar!
        ],
        false,
        'catmullrom',
        0.5
      );

      const sampleWalkY = (x: number, z: number): number => {
        let bestY = getTerrainHeight(x, z, false);
        for (const ws of world.walkableSurfaces) {
          const sy = ws.sampleHeight(x, z);
          if (sy !== null && sy >= bestY - 0.15) bestY = sy;
        }
        return bestY;
      };

      // Warm up shaders, chimney smoke & water waves for 1.5s before frame 0
      for (let w = 0; w < 30; w++) {
        const tWarm = w * 0.05;
        WETNESS_GLOBALS.uTime.value = tWarm;
        world.fx.update(0.05, tWarm, true);
        world.updateWater(tWarm, true);
      }

      let smoothEyeY = sampleWalkY(-0.75, 44.8) + 1.68;
      let distWalked = 0;
      let prevPt = posCurve.getPointAt(0);

      for (let f = 0; f < TOTAL_FRAMES; f++) {
        // Gentle ease-in at start (0..0.06) and ease-out at tavern stop (0.92..1.0)
        const rawU = f / (TOTAL_FRAMES - 1);
        const easedU =
          rawU < 0.05
            ? 0.05 * Math.pow(rawU / 0.05, 1.5)
            : rawU > 0.94
            ? 1 - 0.06 * Math.pow((1 - rawU) / 0.06, 1.6)
            : rawU;

        const pt = posCurve.getPointAt(THREE.MathUtils.clamp(easedU, 0, 1));
        const lookPt = lookCurve.getPointAt(THREE.MathUtils.clamp(rawU, 0, 1));

        const stepLen = Math.hypot(pt.x - prevPt.x, pt.z - prevPt.z);
        distWalked += stepLen;
        prevPt = pt;

        const targetEyeY = sampleWalkY(pt.x, pt.z) + 1.68;
        smoothEyeY += (targetEyeY - smoothEyeY) * 0.16;

        // Subtle organic walking stride bob (dampens smoothly at start & end pause)
        const bobEnv = THREE.MathUtils.smoothstep(rawU, 0.02, 0.08) * (1 - THREE.MathUtils.smoothstep(rawU, 0.91, 0.98));
        const headBob = Math.sin(distWalked * 3.55) * 0.022 * bobEnv;
        const headSway = Math.cos(distWalked * 1.775) * 0.012 * bobEnv;

        const elapsed = 1.5 + f * dt;
        WETNESS_GLOBALS.uTime.value = elapsed;

        player.setExactCameraPose([pt.x + headSway, smoothEyeY + headBob, pt.z], [lookPt.x, lookPt.y, lookPt.z]);
        lighting.update(elapsed, camera.position);
        world.fx.update(dt, elapsed, true);
        world.updateWater(elapsed, true);
        pipeline.render();

        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
        if (blob) {
          await fetch(`/__save_frame?i=${f}`, { method: 'POST', body: blob });
        }
        if (f % 60 === 0) {
          document.title = `RECORDING_${f}_${TOTAL_FRAMES}`;
        }
      }

      document.title = `RECORD_DONE_${TOTAL_FRAMES}`;
    })();
  }

  if (autocapture) {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const waitFrames = async (n: number) => {
      for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
    };

    (async () => {
      const bench: Record<string, unknown> = {
        mode: autocapture,
        viewport: [window.innerWidth, window.innerHeight],
        devicePixelRatio: window.devicePixelRatio,
        userAgent: navigator.userAgent,
        shots: [] as string[],
      };

      await sleep(1600);
      pipeline.resize();
      atrApi.resetBench();
      await waitFrames(75);
      bench.defaultHighStats = atrApi.getStats();

      if (autocapture === 'proto') {
        atrApi.pressCompareKey('1');
        atrApi.setCamera([1.8, 1.68, 10.6], [-0.8, 2.4, -3.5]);
        await waitFrames(8);
        await atrApi.saveShot('proto_hero.png');

        atrApi.setCamera([0.4, 1.48, 4.8], [-4.2, 1.0, -0.5]);
        await waitFrames(8);
        await atrApi.saveShot('proto_closeup.png');

        atrApi.setCamera([1.8, 1.68, 10.6], [-0.8, 2.4, -3.5]);
        atrApi.pressCompareKey('2');
        await waitFrames(8);
        await atrApi.saveShot('proto_greybox.png');

        atrApi.pressCompareKey('1');
        atrApi.pressCompareKey('5');
        await waitFrames(8);
        await atrApi.saveShot('proto_nohdri.png');

        atrApi.pressCompareKey('1');
        await waitFrames(6);
        bench.shots = ['proto_hero.png', 'proto_closeup.png', 'proto_greybox.png', 'proto_nohdri.png'];
      } else if (autocapture === 'final') {
        // 1. Capture 6+ distinct village zones in full photorealistic quality (Default High)
        const areaShots: Array<{ file: string; pos: [number, number, number]; look: [number, number, number] }> = [
          { file: '01_town_entrance.png', pos: [-1.1, 3.1, 46.5], look: [-1.0, 3.1, 16.0] },
          { file: '02_central_square.png', pos: [-7.4, 1.75, 11.4], look: [1.8, 2.3, -5.5] },
          { file: '03_narrow_alley.png', pos: [-15.2, 2.05, 4.6], look: [-28.5, 2.4, 1.6] },
          { file: '04_river_stone_bridge.png', pos: [12.4, 2.05, 1.8], look: [22.8, 0.9, -4.8] },
          { file: '05_tavern_interior.png', pos: [6.8, 2.48, -15.6], look: [6.4, 1.9, -21.0] },
          { file: '06_hillside_overlook.png', pos: [-3.2, 10.62, -39.0], look: [2.4, 1.3, -2.0] },
          { file: '07_tavern_exterior_dusk.png', pos: [1.2, 1.85, -5.4], look: [7.6, 2.8, -18.0] },
        ];

        atrApi.pressCompareKey('1');
        for (const s of areaShots) {
          atrApi.setCamera(s.pos, s.look);
          await waitFrames(10);
          await atrApi.saveShot(s.file);
          (bench.shots as string[]).push(s.file);
        }

        // 2. Capture 3 exact locked-camera Greybox (Key 2) vs Final (Key 1) + BaseColor/NoHDRI/NoModels/Day/Dry pairs!
        const compareViews: Array<{ prefix: string; pos: [number, number, number]; look: [number, number, number] }> = [
          { prefix: 'cmp_01_square', pos: [-7.4, 1.75, 11.4], look: [1.8, 2.3, -5.5] },
          { prefix: 'cmp_02_alley', pos: [-15.2, 2.05, 4.6], look: [-28.5, 2.4, 1.6] },
          { prefix: 'cmp_03_bridge', pos: [12.4, 2.05, 1.8], look: [22.8, 0.9, -4.8] },
        ];

        for (const cv of compareViews) {
          atrApi.setCamera(cv.pos, cv.look);
          atrApi.pressCompareKey('1');
          await waitFrames(8);
          await atrApi.saveShot(`${cv.prefix}_final.png`);
          (bench.shots as string[]).push(`${cv.prefix}_final.png`);

          atrApi.pressCompareKey('2');
          await waitFrames(8);
          await atrApi.saveShot(`${cv.prefix}_greybox.png`);
          (bench.shots as string[]).push(`${cv.prefix}_greybox.png`);
        }

        // Extra comparison showcase at Central Square: Day mode (Key 9), Dry ground (Key 0), No Models (Key 7)
        atrApi.setCamera(compareViews[0].pos, compareViews[0].look);
        atrApi.pressCompareKey('1');
        atrApi.pressCompareKey('9'); // Switch to Day
        await waitFrames(8);
        await atrApi.saveShot('cmp_extra_daytime.png');
        (bench.shots as string[]).push('cmp_extra_daytime.png');

        atrApi.pressCompareKey('9'); // Back to Dusk
        atrApi.pressCompareKey('7'); // Hide Poly Haven 3D models
        await waitFrames(8);
        await atrApi.saveShot('cmp_extra_nomodels.png');
        (bench.shots as string[]).push('cmp_extra_nomodels.png');

        // 3. Benchmark all 4 quality tiers at Central Square Hero Vista (real measured frame timings!)
        atrApi.pressCompareKey('1');
        atrApi.setCamera([-7.4, 1.72, 11.4], [1.8, 2.4, -5.5]);
        const qualityBench: Record<string, unknown> = {};
        for (const q of ['low', 'medium', 'high', 'ultra'] as QualityPreset[]) {
          atrApi.setQuality(q);
          await waitFrames(12);
          atrApi.resetBench();
          await waitFrames(60);
          qualityBench[q] = atrApi.getStats();
        }
        atrApi.setQuality('high');
        await waitFrames(8);
        bench.qualityBenchmarks = qualityBench;
      }

      await fetch(`/__save_bench?name=${encodeURIComponent(`${autocapture}_bench.json`)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bench, null, 2),
      });
      document.title = `AUTOCAPTURE_DONE_${autocapture.toUpperCase()}`;
    })();
  }
}

bootstrap().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading-status');
  if (el) el.textContent = `加载出错：${err instanceof Error ? err.message : String(err)}`;
});
