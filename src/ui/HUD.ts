import type { AssetsManifest, CameraBookmark, QualityPreset, SurfaceType } from '../types';

export interface HudCallbacks {
  onEnterClick: () => void;
  onQualityChange: (preset: QualityPreset) => void;
  onHeadBobToggle: (enabled: boolean) => void;
  onTeleport: (bookmarkId: string) => void;
}

export class HUD {
  private loadingOverlay = document.getElementById('loading-overlay')!;
  private loadingBar = document.getElementById('loading-bar')!;
  private loadingStatus = document.getElementById('loading-status')!;

  private entryOverlay = document.getElementById('entry-overlay')!;
  private hudRoot = document.getElementById('hud-root')!;
  private zoneBanner = document.getElementById('zone-banner')!;
  private interactPrompt = document.getElementById('interact-prompt')!;
  private interactText = document.getElementById('interact-text')!;
  private modeToast = document.getElementById('mode-toast')!;
  private photoHint = document.getElementById('photo-hint')!;

  private debugPanel = document.getElementById('debug-panel')!;
  private dbgFpsBadge = document.getElementById('dbg-fps-badge')!;
  private dbgFrameTime = document.getElementById('dbg-frametime')!;
  private dbgCalls = document.getElementById('dbg-calls')!;
  private dbgTris = document.getElementById('dbg-tris')!;
  private dbgMem = document.getElementById('dbg-mem')!;
  private dbgPos = document.getElementById('dbg-pos')!;
  private dbgZone = document.getElementById('dbg-zone')!;
  private dbgMode = document.getElementById('dbg-mode')!;
  private dbgEnv = document.getElementById('dbg-env')!;

  private assetModal = document.getElementById('asset-modal')!;
  private assetSummary = document.getElementById('asset-modal-summary')!;
  private assetGrid = document.getElementById('asset-grid')!;

  public uiHidden = false;
  public debugVisible = false;
  public assetModalOpen = false;

  private toastTimer: number | null = null;
  private zoneTimer: number | null = null;
  private lastZoneId = '';
  private manifest: AssetsManifest | null = null;
  private activeTab = 'all';

  constructor(callbacks: HudCallbacks) {
    document.getElementById('btn-enter')?.addEventListener('click', () => {
      this.closeAssetModal();
      callbacks.onEnterClick();
    });

    document.getElementById('btn-assets')?.addEventListener('click', () => this.openAssetModal());
    document.getElementById('btn-open-assets-dbg')?.addEventListener('click', () => this.openAssetModal());
    document.getElementById('btn-close-assets')?.addEventListener('click', () => this.closeAssetModal());
    this.assetModal.querySelector('.asset-modal-backdrop')?.addEventListener('click', () => this.closeAssetModal());

    const qualitySel = document.getElementById('sel-quality') as HTMLSelectElement | null;
    qualitySel?.addEventListener('change', () => {
      callbacks.onQualityChange(qualitySel.value as QualityPreset);
    });

    const headBobChk = document.getElementById('chk-headbob') as HTMLInputElement | null;
    headBobChk?.addEventListener('change', () => {
      callbacks.onHeadBobToggle(headBobChk.checked);
    });

    document.querySelectorAll<HTMLButtonElement>('.dbg-bookmarks button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.tp;
        if (id) callbacks.onTeleport(id);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('.asset-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.asset-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.activeTab = btn.dataset.tab || 'all';
        this.renderAssetCards();
      });
    });
  }

  public setLoading(fraction: number, status: string): void {
    this.loadingBar.style.width = `${Math.round(fraction * 100)}%`;
    this.loadingStatus.textContent = status;
  }

  public finishLoading(manifest: AssetsManifest, skipEntry = false): void {
    this.manifest = manifest;
    this.loadingOverlay.style.opacity = '0';
    setTimeout(() => this.loadingOverlay.classList.add('hidden'), 600);
    this.hudRoot.classList.remove('hidden');
    if (!skipEntry) {
      this.entryOverlay.classList.remove('hidden');
    }
    this.renderAssetCards();
  }

  public setPointerLocked(locked: boolean): void {
    if (locked) {
      this.entryOverlay.classList.add('hidden');
      this.closeAssetModal();
    } else if (!this.uiHidden && !this.assetModalOpen) {
      this.entryOverlay.classList.remove('hidden');
    }
  }

  public toggleHideAllUI(force?: boolean): void {
    this.uiHidden = force !== undefined ? force : !this.uiHidden;
    this.hudRoot.classList.toggle('hidden', this.uiHidden);
    this.entryOverlay.classList.toggle('hidden', this.uiHidden || document.pointerLockElement !== null);
    if (this.uiHidden) {
      this.debugPanel.classList.add('hidden');
      this.closeAssetModal();
    } else if (this.debugVisible) {
      this.debugPanel.classList.remove('hidden');
    }
  }

  public toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    if (!this.uiHidden) {
      this.debugPanel.classList.toggle('hidden', !this.debugVisible);
    }
  }

  public setPhotoMode(active: boolean): void {
    this.photoHint.classList.toggle('hidden', !active);
  }

  public showToast(message: string): void {
    if (this.uiHidden) return;
    this.modeToast.textContent = message;
    this.modeToast.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.modeToast.classList.add('hidden');
    }, 2800);
  }

  public showZone(id: string, title: string): void {
    if (id === this.lastZoneId || this.uiHidden) return;
    this.lastZoneId = id;
    this.zoneBanner.textContent = title;
    this.zoneBanner.classList.add('visible');
    if (this.zoneTimer !== null) window.clearTimeout(this.zoneTimer);
    this.zoneTimer = window.setTimeout(() => {
      this.zoneBanner.classList.remove('visible');
    }, 3200);
  }

  public setInteractPrompt(prompt: string | null): void {
    if (!prompt || this.uiHidden) {
      this.interactPrompt.classList.add('hidden');
    } else {
      this.interactText.textContent = prompt;
      this.interactPrompt.classList.remove('hidden');
    }
  }

  public updateDebug(stats: {
    fps: number;
    frameMs: number;
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    pos: [number, number, number];
    zone: string;
    surface: SurfaceType;
    modeLabel: string;
    timeOfDay: string;
    wet: boolean;
  }): void {
    if (!this.debugVisible || this.uiHidden) return;
    this.dbgFpsBadge.textContent = `${stats.fps.toFixed(0)} FPS`;
    this.dbgFpsBadge.style.color = stats.fps >= 45 ? '#8ee09c' : stats.fps >= 30 ? '#f0be74' : '#f27878';
    this.dbgFrameTime.textContent = `${stats.frameMs.toFixed(1)} ms`;
    this.dbgCalls.textContent = String(stats.calls);
    this.dbgTris.textContent = `${(stats.triangles / 1000).toFixed(1)}k`;
    this.dbgMem.textContent = `${stats.geometries} / ${stats.textures}`;
    this.dbgPos.textContent = `${stats.pos[0].toFixed(1)}, ${stats.pos[1].toFixed(1)}, ${stats.pos[2].toFixed(1)}`;
    this.dbgZone.textContent = `${stats.zone} (${stats.surface})`;
    this.dbgMode.textContent = stats.modeLabel;
    this.dbgEnv.textContent = `${stats.timeOfDay === 'dusk' ? '黄昏' : '白天'} · ${stats.wet ? '潮湿' : '干燥'}`;
  }

  public openAssetModal(): void {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.assetModalOpen = true;
    this.assetModal.classList.remove('hidden');
    this.renderAssetCards();
  }

  public closeAssetModal(): void {
    this.assetModalOpen = false;
    this.assetModal.classList.add('hidden');
  }

  public setBookmarks(bookmarks: CameraBookmark[]): void {
    const container = document.querySelector('.dbg-bookmarks');
    if (!container) return;
    container.innerHTML = '';
    for (const b of bookmarks) {
      const btn = document.createElement('button');
      btn.dataset.tp = b.id;
      btn.textContent = b.label;
      container.appendChild(btn);
    }
  }

  private renderAssetCards(): void {
    if (!this.manifest) return;
    const { hdris, textures, models, totalAssetsSizeMB } = this.manifest;
    this.assetSummary.textContent = `Poly Haven CC0 真实素材 · ${hdris.length} HDRI · ${textures.length} PBR 材质 · ${models.length} 3D 模型 · 共 ${totalAssetsSizeMB} MB 本地缓存`;

    const items = [
      ...hdris.map((a) => ({
        id: a.id,
        name: a.name,
        type: 'hdri',
        badge: `HDRI · ${a.resolution}`,
        preview: `./${a.preview}`,
        url: a.url,
        meta: `${(a.fileSizeBytes / 1e6).toFixed(2)} MB · ${a.authors.join(', ')}`,
        usage: a.usageLocations.join(' / '),
        role: a.role,
      })),
      ...textures.map((a) => ({
        id: a.id,
        name: a.name,
        type: 'texture',
        badge: `PBR · ${a.resolution}`,
        preview: `./${a.preview}`,
        url: a.url,
        meta: `${(a.fileSizeBytes / 1e6).toFixed(2)} MB · 尺度 ${(a.realWorldDimensionsMm[0] / 1000).toFixed(1)}m`,
        usage: a.usageLocations.join(' / '),
        role: a.role,
      })),
      ...models.map((a) => ({
        id: a.id,
        name: a.name,
        type: 'model',
        badge: `3D · ${a.resolution}`,
        preview: `./${a.preview}`,
        url: a.url,
        meta: `${(a.fileSizeBytes / 1e6).toFixed(2)} MB · Meshopt GLB`,
        usage: a.usageLocations.join(' / '),
        role: a.role,
      })),
    ];

    const filtered = this.activeTab === 'all' ? items : items.filter((i) => i.type === this.activeTab);
    this.assetGrid.innerHTML = filtered
      .map(
        (item) => `
        <div class="asset-card">
          <div class="asset-thumb-wrap">
            <img src="${item.preview}" alt="${item.name}" loading="lazy" />
          </div>
          <div class="asset-card-body">
            <div class="asset-card-title">
              <span>${item.name}</span>
              <span class="asset-badge">${item.badge}</span>
            </div>
            <div class="asset-meta">${item.id} · ${item.meta}</div>
            <div class="asset-usage">用途：${item.role}</div>
            <div class="asset-usage">位置：${item.usage}</div>
            <a class="asset-link" href="${item.url}" target="_blank" rel="noreferrer">Poly Haven 来源 ↗</a>
          </div>
        </div>`
      )
      .join('');
  }
}
