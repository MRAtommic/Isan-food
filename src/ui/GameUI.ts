import { GameEngine, WorldLabelData } from '../game/GameEngine';
import { iconSvg } from '../icons';
import {
  ACHIEVEMENTS,
  DAILY_EVENTS,
  GameSnapshot,
  getChefRank,
  getDishMasteryLevel,
  INGREDIENTS,
  LAAB_INGREDIENTS,
  RADIO_STATIONS,
  RECIPE_LEARN_BOOK,
  RECIPES,
  STORY_SCENES,
  TOWN_QUESTS,
} from '../types';
import { StoryPortrait3D } from './StoryPortrait3D';

export class GameUI {
  private readonly uiRoot: HTMLElement;
  private readonly worldLabels: HTMLElement;
  private readonly engine: GameEngine;
  private readonly loadingEl: HTMLElement;
  private readonly loadingFillEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly hudEl: HTMLElement;
  private readonly joystickZone: HTMLElement;
  private readonly joystickKnob: HTMLElement;
  private lastRenderKey = '';
  private prevDrawerName = 'none';
  private lastSnap: GameSnapshot | null = null;
  private isFullscreen = false;
  private deferredInstallPrompt: { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null = null;
  private isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone));
  private storyPortrait = new StoryPortrait3D();

  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private readonly joyRadius = 38;

  constructor(uiRoot: HTMLElement, worldLabels: HTMLElement, engine: GameEngine) {
    this.uiRoot = uiRoot;
    this.worldLabels = worldLabels;
    this.engine = engine;

    // Persistent shell nodes prevent DOM flicker & keep touch joystick drag uninterrupted!
    this.uiRoot.innerHTML = `
      <div class="loading-veil" data-role="loading">
        <div class="loading-brand">ครัวอีสาน</div>
        <div class="loading-track"><div class="loading-fill" data-role="loading-fill" style="width:0%"></div></div>
      </div>
      <div class="title-screen hidden" data-role="title">
        <div class="title-topbar">
          <button class="title-util-btn" data-action="toggle-fullscreen" data-role="title-fullscreen" title="เล่นเต็มจอ">${iconSvg('fullscreen', 16)}<span class="hide-sm">เต็มจอ</span></button>
          <button class="title-util-btn" data-action="install-app" data-role="title-install" title="ติดตั้งเป็นแอป">${iconSvg('install', 16)}<span>ติดตั้งแอป</span></button>
          <button class="title-util-btn" data-action="drawer-settings" data-role="title-settings" title="ตั้งค่าเกม">${iconSvg('settings', 16)}<span class="hide-sm">ตั้งค่า</span></button>
        </div>
        <div class="title-hero">
          <div class="title-eyebrow">ISAN COURTYARD KITCHEN</div>
          <h1 class="title-heading">ครัวอีสาน</h1>
          <p class="title-subtitle">ร้านส้มตำเตาถ่านริมทุ่งยามอัสดง — ตำครกสด ปิ้งไก่หอมกรุ่น และเดินตลาดสดได้จริง</p>
          <div class="title-actions">
            <button class="btn-primary title-play-btn" data-action="start" data-role="title-start">${iconSvg('mortar', 18)}<span>เปิดร้าน</span></button>
            <button class="btn-secondary title-reset-btn hidden" data-action="reset-save" data-role="reset-save">เริ่มร้านใหม่</button>
          </div>
          <p class="title-controls-note">มือถือใช้จอยซ้ายมือ · ปุ่มมุมมองด้านบนสลับ 1st/3rd · คอมใช้ WASD</p>
        </div>
      </div>
      <div data-role="hud"></div>
      <div class="joy-zone hidden" data-role="joy-zone" aria-hidden="true">
        <div class="joy-ring"><div class="joy-knob" data-role="joy-knob"></div></div>
      </div>
    `;
    this.loadingEl = this.uiRoot.querySelector('[data-role="loading"]')!;
    this.loadingFillEl = this.uiRoot.querySelector('[data-role="loading-fill"]')!;
    this.titleEl = this.uiRoot.querySelector('[data-role="title"]')!;
    this.hudEl = this.uiRoot.querySelector('[data-role="hud"]')!;
    this.joystickZone = this.uiRoot.querySelector('[data-role="joy-zone"]')!;
    this.joystickKnob = this.uiRoot.querySelector('[data-role="joy-knob"]')!;

    const startBtn = this.titleEl.querySelector<HTMLElement>('[data-action="start"]');
    if (startBtn) {
      startBtn.onpointerdown = (e) => e.stopPropagation();
      startBtn.onclick = (e) => {
        e.stopPropagation();
        this.engine.startGame();
      };
    }

    const resetBtn = this.titleEl.querySelector<HTMLElement>('[data-action="reset-save"]');
    if (resetBtn) {
      resetBtn.onpointerdown = (e) => e.stopPropagation();
      resetBtn.onclick = (e) => {
        e.stopPropagation();
        this.engine.resetSaveAndStart();
      };
    }

    const titleSettingsBtn = this.titleEl.querySelector<HTMLElement>('[data-role="title-settings"]');
    if (titleSettingsBtn) {
      titleSettingsBtn.onpointerdown = (e) => e.stopPropagation();
      titleSettingsBtn.onclick = (e) => {
        e.stopPropagation();
        this.engine.setDrawer('settings');
      };
    }

    const titleFsBtn = this.titleEl.querySelector<HTMLElement>('[data-role="title-fullscreen"]');
    if (titleFsBtn) {
      titleFsBtn.onpointerdown = (e) => e.stopPropagation();
      titleFsBtn.onclick = (e) => {
        e.stopPropagation();
        this.toggleFullscreen();
      };
    }

    const titleInstallBtn = this.titleEl.querySelector<HTMLElement>('[data-role="title-install"]');
    if (titleInstallBtn) {
      if (this.isStandalone) titleInstallBtn.classList.add('hidden');
      titleInstallBtn.onpointerdown = (e) => e.stopPropagation();
      titleInstallBtn.onclick = (e) => {
        e.stopPropagation();
        void this.promptInstallApp();
      };
    }

    this.bindJoystick();
    this.bindPwaAndFullscreen();
  }

  private bindPwaAndFullscreen(): void {
    const syncFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      this.isFullscreen = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      if (this.lastSnap) {
        this.lastRenderKey = '';
        this.render(this.lastSnap);
      }
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e as unknown as {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: string }>;
      };
      if (this.lastSnap) {
        this.lastRenderKey = '';
        this.render(this.lastSnap);
      }
    });

    window.addEventListener('appinstalled', () => {
      this.isStandalone = true;
      this.deferredInstallPrompt = null;
      const titleInstallBtn = this.titleEl.querySelector<HTMLElement>('[data-role="title-install"]');
      if (titleInstallBtn) titleInstallBtn.classList.add('hidden');
      this.engine.notify('ติดตั้งแอป "ครัวอีสาน" ลงหน้าจอมือถือเรียบร้อยแล้ว!', 'green');
    });
  }

  private toggleFullscreen(): void {
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
    if (active) {
      const exitFn = document.exitFullscreen?.bind(document) || doc.webkitExitFullscreen?.bind(doc);
      if (exitFn) {
        Promise.resolve(exitFn()).catch(() => {});
      }
      return;
    }
    const reqFn = rootEl.requestFullscreen?.bind(rootEl) || rootEl.webkitRequestFullscreen?.bind(rootEl);
    if (reqFn) {
      Promise.resolve(reqFn()).catch(() => {
        this.engine.notify('เบราว์เซอร์นี้ไม่รองรับโหมดเต็มจออัตโนมัติ — แตะปุ่มแชร์แล้วเลือก "เพิ่มไปยังหน้าจอโฮม" เพื่อเล่นเต็มจอได้ครับ', 'gold');
      });
    } else {
      this.engine.notify('บน iPhone/Safari แตะปุ่มแชร์ด้านล่าง แล้วเลือก "เพิ่มไปยังหน้าจอโฮม" เพื่อเล่นเต็มจอแบบแอปได้เลยครับ', 'gold');
    }
  }

  private async promptInstallApp(): Promise<void> {
    if (this.isStandalone) {
      this.engine.notify('กำลังเปิดเล่นในโหมดแอปอยู่แล้วครับ', 'green');
      return;
    }
    if (this.deferredInstallPrompt) {
      try {
        await this.deferredInstallPrompt.prompt();
        const choice = await this.deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          this.deferredInstallPrompt = null;
        }
        return;
      } catch {
        // Fallback to friendly instructions below
      }
    }
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isIOS) {
      this.engine.notify('วิธีติดตั้งบน iPhone: แตะปุ่ม "แชร์" ด้านล่าง -> เลือก "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)', 'gold');
    } else {
      this.engine.notify('วิธีติดตั้งบนมือถือ Android: แตะจุดสามจุด (มุมขวาบน Chrome) -> เลือก "ติดตั้งแอป" หรือ "เพิ่มลงหน้าจอหลัก"', 'gold');
    }
  }

  private bindJoystick(): void {
    const reset = () => {
      this.joyPointerId = null;
      this.joystickZone.classList.remove('active');
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
      this.engine.setTouchMove(0, 0);
    };

    this.joystickZone.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      this.joystickZone.setPointerCapture(e.pointerId);
      const rect = this.joystickZone.getBoundingClientRect();
      this.joyCenterX = rect.left + rect.width / 2;
      this.joyCenterY = rect.top + rect.height / 2;
      this.joystickZone.classList.add('active');
      this.updateJoy(e.clientX, e.clientY);
    });

    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      e.preventDefault();
      this.updateJoy(e.clientX, e.clientY);
    });

    this.joystickZone.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      reset();
    });
    this.joystickZone.addEventListener('pointercancel', reset);
  }

  private updateJoy(cx: number, cy: number): void {
    let dx = cx - this.joyCenterX;
    let dy = cy - this.joyCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.joyRadius) {
      dx = (dx / dist) * this.joyRadius;
      dy = (dy / dist) * this.joyRadius;
    }
    this.joystickKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
    // Right = +X, Up = +Y (forward into screen)
    this.engine.setTouchMove(dx / this.joyRadius, -dy / this.joyRadius);
  }

  renderWorldLabels(labels: WorldLabelData[]): void {
    const html = labels
      .filter((l) => l.visible)
      .map((l) => {
        const style = `left:${Math.round(l.x)}px;top:${Math.round(l.y)}px;`;
        if (l.kind === 'order' && l.dishId) {
          const pct = Math.max(0, Math.min(100, (l.patience ?? 1) * 100));
          const tone = pct < 30 ? 'low' : pct < 60 ? 'mid' : '';
          return `<div class="world-tag order" style="${style}">
            <div class="row">${iconSvg(l.dishId, 13)}<span>${RECIPES[l.dishId].shortTh}</span></div>
            <div class="patience-track"><div class="patience-fill ${tone}" style="width:${pct.toFixed(0)}%"></div></div>
          </div>`;
        }
        if (l.kind === 'dirty') {
          return `<div class="world-tag dirty" style="${style}">${iconSvg('bell', 12)}<span>${l.label}</span></div>`;
        }
        if (l.kind === 'pop') {
          const pr = Math.max(0, Math.min(1, l.progress ?? 0));
          const opacity = Math.max(0, 1 - Math.pow(pr, 1.8));
          const scale = 0.92 + Math.sin(Math.min(1, pr * 3) * Math.PI * 0.5) * 0.14;
          return `<div class="float-pop ${l.bad ? 'bad' : ''}" style="${style}opacity:${opacity.toFixed(2)};transform:translate(-50%,-50%) scale(${scale.toFixed(2)});">${l.label}</div>`;
        }
        return `<div class="world-tag" style="${style}">${l.label}</div>`;
      })
      .join('');
    this.worldLabels.innerHTML = html;
  }

  render(snap: GameSnapshot): void {
    this.lastSnap = snap;
    this.loadingFillEl.style.width = `${Math.round(snap.loadProgress * 100)}%`;
    this.loadingEl.classList.toggle('hidden', snap.ready);
    this.titleEl.classList.toggle('hidden', !(snap.phase === 'title' && snap.ready));
    const startLabel = this.titleEl.querySelector<HTMLElement>('[data-role="title-start"] span');
    if (startLabel) startLabel.textContent = snap.hasSave ? 'เล่นต่อ' : 'เปิดร้าน';
    const resetBtn = this.titleEl.querySelector<HTMLElement>('[data-role="reset-save"]');
    if (resetBtn) resetBtn.classList.toggle('hidden', !snap.hasSave);
    const fsBtn = this.titleEl.querySelector<HTMLElement>('[data-role="title-fullscreen"]');
    if (fsBtn) {
      fsBtn.innerHTML = `${iconSvg(this.isFullscreen ? 'exit-fullscreen' : 'fullscreen', 16)}<span class="hide-sm">${this.isFullscreen ? 'ออกเต็มจอ' : 'เต็มจอ'}</span>`;
    }

    // Show thumb joystick cleanly ONLY during active overview exploration (hidden in mortar/grill/drawer/dialogue/minigame/duel)
    const showJoy =
      snap.phase === 'playing' &&
      snap.cameraMode === 'overview' &&
      snap.activeDrawer === 'none' &&
      !snap.activeDialogue &&
      !snap.duel.active &&
      snap.miniGame.kind === 'none';
    this.joystickZone.classList.toggle('hidden', !showJoy);

    // Live-update Mortar Rhythm Needle smoothly without rebuilding DOM!
    if (snap.cameraMode === 'mortar') {
      const needle = this.hudEl.querySelector<HTMLElement>('[data-role="rhythm-needle"]');
      if (needle) {
        needle.style.left = `${(snap.mortar.sweetSpotPos * 100).toFixed(1)}%`;
      }
    }

    // While any drawer is open, ignore background order/grill progress ticks so touch scrolling NEVER resets to top!
    const drawerOpen = snap.activeDrawer !== 'none';
    const key = JSON.stringify([
      snap.ready,
      snap.phase,
      snap.storyStep,
      snap.debtPaid,
      snap.debtCleared,
      snap.businessAct,
      snap.expansionPaid,
      snap.cameraMode,
      snap.viewPerspective,
      snap.activeDrawer,
      snap.shopOpen,
      snap.nearVenue,
      snap.nearStation,
      snap.cash,
      snap.day,
      snap.combo,
      snap.feverMultiplier,
      snap.radioOn,
      snap.radioStation,
      snap.weather,
      snap.isRushHour,
      snap.viralBoost,
      snap.gardenReady,
      snap.dailyEvent,
      snap.dailyFeaturedDish,
      Math.round(snap.dayProgress * 20),
      snap.dailyChallenge.id,
      snap.dailyChallenge.progress,
      snap.dailyChallenge.completed,
      snap.totalServedLifetime,
      snap.prestigeLevel,
      snap.claimedAchievements.length,
      snap.readyAchievements.length,
      snap.activeObjective.titleTh,
      snap.completedQuests.join(','),
      snap.activeDialogue?.speakerId ?? '',
      snap.activeDialogue?.audioUrl ?? '',
      snap.activeDialogue?.text ?? '',
      snap.activeDialogue?.canDeliver ?? false,
      snap.activeDialogue?.isCompleted ?? false,
      snap.companionDogActive,
      snap.timeOfDay > 0.62 ? 2 : snap.timeOfDay > 0.35 ? 1 : 0,
      snap.rating.toFixed(1),
      drawerOpen
        ? snap.orders.length
        : snap.orders.map((o) => `${o.id}:${o.dishId}:${o.extraDishId ?? ''}:${Math.round(o.patience * 12)}`),
      snap.carried.map((c) => c.dishId),
      snap.heldDishes.map((c) => c.dishId),
      snap.mortar.ingredientsAdded.join(','),
      Math.round(snap.mortar.pounds * 10),
      snap.mortar.readyToPlate,
      snap.mortar.matchedRecipe,
      snap.laab.ingredientsAdded.join(','),
      snap.laab.tosses,
      snap.laab.readyToPlate,
      snap.inHome,
      snap.sprinting,
      snap.family.warmth,
      snap.family.fatherRecovery,
      snap.family.fishCaught,
      snap.family.homeUpgrades.length,
      snap.miniGame.kind,
      snap.miniGame.kind !== 'none' ? Math.round(snap.miniGame.cursor * 100) : 0,
      snap.miniGame.hits,
      snap.ridingBike,
      snap.ridingBike ? snap.bikeSpeedKmh : 0,
      Math.round(snap.playerMapPos[0]),
      Math.round(snap.playerMapPos[1]),
      snap.championWins,
      snap.duel.active,
      snap.duel.active ? `${Math.round(snap.duel.cursor * 100)}:${Math.round(snap.duel.playerScore)}:${Math.round(snap.duel.rivalScore)}:${Math.ceil(snap.duel.timeLeft)}` : '',
      snap.delivery ? `${snap.delivery.id}:${Math.ceil(snap.delivery.timeLeft)}` : '',
      drawerOpen ? snap.grillSlots.length : snap.grillSlots.map((g) => `${g.state}:${Math.round(g.progress * 12)}`),
      snap.upgrades.map((u) => u.level),
      snap.staff.map((s) => s.hired),
      snap.shopItems.map((i) => i.purchasedCount),
      snap.selectedGrillDish,
      snap.unlockedDishes.join(','),
      snap.muted,
      snap.graphicsQuality,
      this.isFullscreen,
      Boolean(this.deferredInstallPrompt),
      snap.toast?.id ?? 0,
      snap.daySummary?.day ?? 0,
    ]);
    if (key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    const parts: string[] = [];

    // Opening Family Story Sequence with 3D Animated Talking Face + Real MP3 Lip-Sync
    if (snap.phase === 'story') {
      const sc = STORY_SCENES[snap.storyStep] ?? STORY_SCENES[0];
      const isLast = snap.storyStep >= STORY_SCENES.length - 1;
      parts.push(`
        <div class="story-backdrop">
          <div class="story-card story-card-rich">
            <div class="story-portrait-col">
              <div id="story-portrait-host" class="story-portrait-frame"></div>
              <div class="story-speaker-tag">
                <div class="story-speaker-name">${sc.speakerName}</div>
                <div class="story-speaker-role">${sc.speakerRole}</div>
              </div>
              <div style="display:flex;gap:6px;width:100%">
                <button class="btn-secondary btn-compact" style="flex:1" data-action="replay-voice">${iconSvg(snap.muted ? 'mute' : 'volume', 14)}<span>ฟังเสียง</span></button>
              </div>
            </div>
            <div class="story-content-col">
              <div class="story-meta">
                <span class="title-eyebrow" style="margin:0">${sc.chapter}</span>
                <button class="story-skip" data-action="skip-story">ข้ามบทนำ</button>
              </div>
              <h2 class="story-title">${sc.title}</h2>
              <p class="story-body">${sc.body}</p>
              <div class="story-foot">
                <div class="level-pips">
                  ${STORY_SCENES.map((_, i) => `<span class="pip ${i <= snap.storyStep ? 'on' : ''}"></span>`).join('')}
                </div>
                <button class="btn-primary" data-action="next-story">
                  <span>${isLast ? 'เปิดร้านครัวอีสาน' : 'อ่านต่อ'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      `);
    } else if (!snap.activeDialogue) {
      this.storyPortrait.stop();
    }

    if (snap.phase === 'playing') {
      const isNight = snap.timeOfDay > 0.62;
      const stInfo = RADIO_STATIONS[snap.radioStation] ?? RADIO_STATIONS[0];
      const orderSlips = snap.orders
        .slice(0, 6)
        .map((o) => {
          const pct = Math.max(0, Math.min(100, o.patience * 100));
          const tone = pct < 30 ? 'low' : pct < 60 ? 'mid' : '';
          const isFeat = o.dishId === snap.dailyFeaturedDish;
          const archTag =
            o.archetype === 'foodie'
              ? '<span class="arch-badge vip">นักชิม VIP</span>'
              : o.archetype === 'worker'
              ? '<span class="arch-badge fast">ด่วน x2</span>'
              : o.archetype === 'family'
              ? '<span class="arch-badge set">ก๊วนเซ็ต</span>'
              : isFeat
              ? '<span class="arch-badge feat">เด่น +20%</span>'
              : '';
          const spiceTag =
            o.spiceLevel === 'fiery'
              ? '<span class="arch-badge fast">เผ็ดพ่นไฟ</span>'
              : o.spiceLevel === 'mild'
              ? '<span class="arch-badge set">ไม่เผ็ด</span>'
              : o.spiceLevel === 'medium'
              ? '<span class="arch-badge">เผ็ดกลาง</span>'
              : '';
          const displayPrice = isFeat ? Math.round(RECIPES[o.dishId].price * 1.2) : RECIPES[o.dishId].price;
          return `
            <button class="order-slip ${pct < 30 ? 'urgent' : ''} ${isFeat ? 'featured' : ''}" data-action="quick-order" data-index="${o.tableIndex}" title="แตะเพื่อไปทำหรือเสิร์ฟโต๊ะ ${o.tableIndex + 1} ทันที">
              <div class="order-slip-head"><span>โต๊ะ ${o.tableIndex + 1} ${archTag} ${spiceTag}</span><span>฿${displayPrice}</span></div>
              <div class="order-slip-dish">${iconSvg(o.dishId, 13)}<span>${RECIPES[o.dishId].shortTh}${o.extraDishId ? ` + ${RECIPES[o.extraDishId].shortTh}` : ''}</span></div>
              <div class="patience-track"><div class="patience-fill ${tone}" style="width:${pct.toFixed(0)}%"></div></div>
            </button>
          `;
        })
        .join('');

      const viewTag =
        snap.viewPerspective === 'fp'
          ? '1st'
          : snap.viewPerspective === 'tp'
          ? '3rd'
          : snap.viewPerspective === 'top'
          ? 'บน'
          : 'ร้าน';

      // Clean Minimal Single-Row Top HUD (Collapses cleanly on mobile!)
      parts.push(`
        <header class="hud-top">
          <div class="hud-group">
            <div class="stat-pill" style="position:relative;overflow:hidden">
              <span class="stat-main">฿${snap.cash.toLocaleString()}</span>
              <span class="stat-sep"></span>
              <span class="stat-sub">${iconSvg(snap.weather === 'rain' ? 'rain' : isNight ? 'moon' : 'sun', 13)} วันที่ ${snap.day}</span>
              <span class="stat-sep hide-sm"></span>
              <span class="stat-sub hide-sm">${iconSvg('star', 12)} ${snap.rating.toFixed(1)}</span>
              <span class="day-progress-bar" style="width:${Math.round(snap.dayProgress * 100)}%" aria-hidden="true"></span>
            </div>
          </div>

          <div class="order-rail desktop-only ${snap.orders.length === 0 ? 'empty' : ''}">${orderSlips}</div>

          <div class="hud-group">
            <button class="hud-btn ${snap.shopOpen ? '' : 'active'}" data-action="toggle-shop" title="เปิดหรือปิดร้าน">
              <span class="status-dot ${snap.shopOpen ? 'open' : 'closed'}"></span>
              <span class="hide-sm">${snap.shopOpen ? 'เปิดร้าน' : 'ปิดร้าน'}</span>
            </button>
            <button class="hud-btn desktop-only ${snap.radioOn ? 'radio-live' : ''}" data-action="toggle-radio" title="เปิด/ปิด เพลงอีสาน (${stInfo.nameTh})">
              ${iconSvg('radio', 15)}<span>${snap.radioOn ? stInfo.nameTh : 'วิทยุปิด'}</span>
            </button>
            ${
              snap.radioOn
                ? `<button class="hud-btn desktop-only" data-action="next-radio" title="เปลี่ยนเพลงอีสานถัดไป (R)"><span>เปลี่ยนเพลง</span></button>`
                : ''
            }
            <button class="hud-btn" data-action="cycle-view" title="เปลี่ยนมุมมองกล้อง (V)">
              ${iconSvg('camera', 16)}<span class="view-badge">มุม:${viewTag}</span>
            </button>
            <button class="hud-btn ${this.isFullscreen ? 'active' : ''}" data-action="toggle-fullscreen" title="เล่นเต็มจอ / ออกเต็มจอ" aria-label="เต็มจอ">
              ${iconSvg(this.isFullscreen ? 'exit-fullscreen' : 'fullscreen', 16)}<span class="hide-sm">${this.isFullscreen ? 'ย่อจอ' : 'เต็มจอ'}</span>
            </button>
            <button class="hud-btn desktop-only ${snap.activeDrawer === 'quests' ? 'active' : ''}" data-action="drawer-quests">
              ${iconSvg('quest', 16)}<span>ภารกิจ${snap.readyAchievements.length > 0 ? ` (${snap.readyAchievements.length})` : ''}</span>
            </button>
            <button class="hud-btn desktop-only ${snap.activeDrawer === 'recipes' ? 'active' : ''}" data-action="drawer-recipes">
              ${iconSvg('book', 16)}<span>สมุดสูตร</span>
            </button>
            <button class="hud-btn desktop-only ${snap.activeDrawer === 'upgrades' ? 'active' : ''}" data-action="drawer-upgrades">
              ${iconSvg('upgrade', 16)}<span>อัพเกรด</span>
            </button>
            <button class="hud-btn desktop-only ${snap.activeDrawer === 'staff' ? 'active' : ''}" data-action="drawer-staff">
              ${iconSvg('staff', 16)}<span>พนักงาน</span>
            </button>
            <button class="hud-btn desktop-only ${snap.activeDrawer === 'settings' ? 'active' : ''}" data-action="drawer-settings" aria-label="ตั้งค่า">${iconSvg('settings', 16)}</button>
            <button class="hud-btn mobile-only ${snap.activeDrawer === 'menu' ? 'active' : ''}" data-action="drawer-menu" aria-label="เมนู" style="position:relative">
              ${iconSvg('menu', 18)}${snap.readyAchievements.length > 0 ? `<span class="notif-dot" aria-hidden="true"></span>` : ''}
            </button>
          </div>
        </header>
      `);

      // Unified Non-Overlapping Mobile Top Stack (Orders + Objective + Status Badges flow vertically — NEVER overlap!)
      const showTopMeta = snap.activeDrawer === 'none' && !snap.activeDialogue;
      const showMobileOrders = snap.orders.length > 0 && snap.cameraMode === 'overview' && snap.activeDrawer === 'none';
      if (showTopMeta || showMobileOrders) {
        const badges: string[] = [];
        if (snap.dailyEvent !== 'normal') {
          badges.push(`<span class="status-chip event">${iconSvg('star', 11)}<span>${DAILY_EVENTS[snap.dailyEvent].shortTag}</span></span>`);
        }
        if (snap.combo >= 2) {
          badges.push(
            `<span class="status-chip fever">${iconSvg('flame', 11)}<span>คอมโบ ${snap.combo}${snap.feverMultiplier > 1 ? ` · x${snap.feverMultiplier.toFixed(2)}` : ''}</span></span>`
          );
        }
        if (snap.isRushHour) {
          badges.push(`<span class="status-chip rush">${iconSvg('flame', 11)}<span>ช่วงพีค!</span></span>`);
        }
        if (snap.weather === 'rain' && snap.dailyEvent !== 'rainy_pot') {
          badges.push(`<span class="status-chip rain">${iconSvg('rain', 11)}<span>ฝนตก · ต้มแซ่บ +45%</span></span>`);
        }
        if (snap.viralBoost) {
          badges.push(`<span class="status-chip viral">${iconSvg('star', 11)}<span>ไวรัล!</span></span>`);
        }
        parts.push(`
          <div class="top-meta-stack">
            ${showMobileOrders ? `<div class="mobile-orders mobile-only">${orderSlips}</div>` : ''}
            ${
              showTopMeta
                ? `<div class="objective-bar">
                    <div class="objective-pill">
                      <span class="obj-dot"></span>
                      <div class="obj-text">
                        <div class="obj-title">${snap.activeObjective.titleTh}</div>
                        <div class="obj-hint hide-sm">${snap.activeObjective.hintTh}</div>
                      </div>
                    </div>
                    ${
                      snap.delivery
                        ? `<div class="objective-pill" style="border-color:rgba(240,192,90,0.68);background:rgba(48,32,14,0.88)">
                            <span class="obj-dot" style="background:#f5c256"></span>
                            <div class="obj-text">
                              <div class="obj-title">ส่งด่วน: ${RECIPES[snap.delivery.dishId].shortTh} -> ${snap.delivery.recipientName} (+฿${snap.delivery.rewardCash})</div>
                              <div class="obj-hint hide-sm">${snap.delivery.locationName} · เหลือ ${Math.ceil(snap.delivery.timeLeft)} วิ</div>
                            </div>
                          </div>`
                        : ''
                    }
                    ${badges.length > 0 ? `<div class="status-chips">${badges.join('')}</div>` : ''}
                  </div>`
                : ''
            }
          </div>
        `);
      }

      if (snap.cameraMode === 'overview' && snap.viewPerspective === 'fp') {
        parts.push(`<div class="fp-reticle" aria-hidden="true"></div>`);
      }

      // Mortar close-up cooking dock (hidden during Rival Chef Boss Duel for clean arena view!)
      if (snap.cameraMode === 'mortar' && !snap.duel.active) {
        const added = new Set(snap.mortar.ingredientsAdded);
        const pct = Math.round((snap.mortar.pounds / snap.mortar.targetPounds) * 100);
        const ingBtns = INGREDIENTS.map(
          (i) => `
            <button class="ing-btn ${added.has(i.id) ? 'added' : ''}" data-action="add-ing" data-id="${i.id}">
              <span class="ing-dot" style="background:${i.color}"></span>
              <span class="ing-name">${i.nameTh}</span>
              <span class="ing-key hide-sm">${i.keyHint}</span>
            </button>
          `
        ).join('');

        const mortarMenu = (['somtam_thai', 'somtam_puplara', 'tam_taeng', 'tam_sua'] as const).filter((d) =>
          snap.unlockedDishes.includes(d)
        );
        const mortarTabs = mortarMenu
          .map((d) => {
            const req = RECIPES[d].ingredients ?? [];
            const missingCount = req.filter((ingId) => !added.has(ingId)).length;
            const badge =
              snap.mortar.matchedRecipe === d
                ? 'ครบ'
                : snap.mortar.ingredientsAdded.length > 0 && missingCount > 0 && missingCount < req.length
                ? `ขาด ${missingCount}`
                : '';
            return `
              <button class="recipe-pill ${snap.mortar.matchedRecipe === d ? 'matched' : ''}" data-action="autofill-dish" data-id="${d}" title="กดเพื่อเติมส่วนผสมของ ${RECIPES[d].nameTh} ให้ครบอัตโนมัติ (ฟรี)">
                ${iconSvg(d, 14)}<span>${RECIPES[d].shortTh}${badge ? ` (${badge})` : ''}</span>
              </button>
            `;
          })
          .join('');

        // Suggest best matching recipe to auto-fill if pounded to 100% with incomplete ingredients
        const fallbackDish =
          mortarMenu.find((d) => snap.orders.some((o) => o.dishId === d || o.extraDishId === d)) ?? mortarMenu[0] ?? 'somtam_thai';

        parts.push(`
          <div class="mortar-dock">
            <div class="mortar-head">
              <div class="mortar-head-left">
                <span class="hud-label mortar-micro-hint">แตะชื่อเมนูใส่ครบสูตรฟรี หรือหยิบทีละถ้วย</span>
                <div class="recipe-tabs swipe-strip">${mortarTabs}</div>
              </div>
              <button class="btn-secondary btn-icon-sm" data-action="cam-overview" aria-label="กลับ">${iconSvg('arrow-left', 15)}<span class="hide-sm">กลับ</span></button>
            </div>
            <div class="ingredient-grid">${ingBtns}</div>
            ${
              !snap.mortar.readyToPlate && snap.mortar.ingredientsAdded.length > 0
                ? `<div class="rhythm-bar" title="กดตำครกเมื่อเข็มผ่านโซนสีทองเพื่อตำนัวโบนัส!">
                    <div class="rhythm-sweet"></div>
                    <div class="rhythm-needle" data-role="rhythm-needle" style="left:${(snap.mortar.sweetSpotPos * 100).toFixed(1)}%"></div>
                  </div>`
                : ''
            }
            <div class="mortar-actions">
              <div class="pound-meter">
                <span class="hud-label pound-pct">${pct}%</span>
                <div class="pound-track"><div class="pound-fill ${snap.mortar.readyToPlate && snap.mortar.matchedRecipe ? 'done' : ''}" style="width:${pct}%"></div></div>
              </div>
              <button class="btn-secondary btn-compact" data-action="reset-mortar">ล้าง</button>
              <button class="btn-primary btn-compact" data-action="pound">${iconSvg('mortar', 16)}<span>ตำครก</span></button>
              ${
                snap.mortar.readyToPlate && snap.mortar.matchedRecipe
                  ? `<button class="btn-success btn-compact" data-action="plate">${iconSvg('check', 16)}<span>จัดจาน</span></button>`
                  : snap.mortar.readyToPlate && !snap.mortar.matchedRecipe
                  ? `<button class="btn-primary btn-compact" data-action="autofill-dish" data-id="${fallbackDish}"><span>เติมครบสูตร (${RECIPES[fallbackDish].shortTh})</span></button>`
                  : ''
              }
            </div>
          </div>
        `);
      } else if (snap.cameraMode === 'laab') {
        // Dedicated Authentic Laab Tossing Dock (หม้อรวน & คลุกลาบหมู — ไม่ใช้ครกส้มตำ!)
        const added = new Set(snap.laab.ingredientsAdded);
        const pct = Math.round((snap.laab.tosses / snap.laab.targetTosses) * 100);
        const allAdded = snap.laab.ingredientsAdded.length >= LAAB_INGREDIENTS.length;
        const ingBtns = LAAB_INGREDIENTS.map(
          (i) => `
            <button class="ing-btn ${added.has(i.id) ? 'added' : ''}" data-action="add-laab-ing" data-id="${i.id}">
              <span class="ing-dot" style="background:${i.color}"></span>
              <span class="ing-name">${i.nameTh}</span>
              <span class="ing-key hide-sm">${i.keyHint}</span>
            </button>
          `
        ).join('');
        parts.push(`
          <div class="mortar-dock">
            <div class="mortar-head">
              <div class="mortar-head-left">
                <span class="hud-label mortar-micro-hint">หม้อรวน & คลุกลาบหมู — ใส่เครื่องลาบแล้วคลุกด้วยทัพพีให้หอมข้าวคั่ว</span>
                <div class="recipe-tabs swipe-strip">
                  <button class="recipe-pill ${allAdded ? 'matched' : ''}" data-action="autofill-laab">
                    ${iconSvg('laab_moo', 14)}<span>ใส่เครื่องลาบครบสูตร (${snap.laab.ingredientsAdded.length}/${LAAB_INGREDIENTS.length})</span>
                  </button>
                </div>
              </div>
              <button class="btn-secondary btn-icon-sm" data-action="cam-overview" aria-label="กลับ">${iconSvg('arrow-left', 15)}<span class="hide-sm">กลับ</span></button>
            </div>
            <div class="ingredient-grid">${ingBtns}</div>
            <div class="mortar-actions">
              <div class="pound-meter">
                <span class="hud-label pound-pct">${pct}%</span>
                <div class="pound-track"><div class="pound-fill ${snap.laab.readyToPlate ? 'done' : ''}" style="width:${pct}%"></div></div>
              </div>
              <button class="btn-secondary btn-compact" data-action="reset-laab">ล้างหม้อ</button>
              <button class="btn-primary btn-compact" data-action="toss-laab">${iconSvg('laab_moo', 16)}<span>คลุกลาบ</span></button>
              ${
                snap.laab.readyToPlate
                  ? `<button class="btn-success btn-compact" data-action="plate-laab">${iconSvg('check', 16)}<span>ตักใส่จาน</span></button>`
                  : snap.laab.tosses >= snap.laab.targetTosses && !allAdded
                  ? `<button class="btn-primary btn-compact" data-action="autofill-laab"><span>ใส่เครื่องให้ครบ</span></button>`
                  : ''
              }
            </div>
          </div>
        `);
      } else if (snap.cameraMode === 'grill') {
        const maxSlots = 2 + (snap.upgrades.find((u) => u.id === 'grill_pro')?.level ?? 0);
        const grillMenu = (['kai_yang', 'kho_mu_yang', 'sua_rong_hai', 'luk_chin'] as const).filter((d) =>
          snap.unlockedDishes.includes(d)
        );
        const dishTabs = grillMenu
          .map(
            (d) => `<button class="recipe-pill ${snap.selectedGrillDish === d ? 'matched' : ''}" data-action="select-grill" data-id="${d}">${iconSvg(d, 13)}<span>${RECIPES[d].shortTh}</span></button>`
          )
          .join('');
        const cards = snap.grillSlots
          .map((s) => {
            const locked = s.index >= maxSlots;
            const statusText = locked
              ? 'ล็อก'
              : s.state === 'empty'
              ? `วาง${RECIPES[snap.selectedGrillDish].shortTh}`
              : s.state === 'cooking'
              ? 'กำลังย่าง'
              : s.state === 'perfect'
              ? 'สุกหอม รับได้'
              : 'ไหม้ ทิ้ง';
            return `
              <button class="grill-slot-card ${s.state}" data-action="grill-slot" data-index="${s.index}">
                <div class="grill-card-top"><span>${s.state === 'empty' ? `ช่อง ${s.index + 1}` : RECIPES[s.dishId].shortTh}</span>${iconSvg(s.dishId, 14)}</div>
                <div class="patience-track"><div class="patience-fill ${s.state === 'burnt' ? 'low' : s.state === 'perfect' ? '' : 'mid'}" style="width:${Math.round(s.progress * 100)}%"></div></div>
                <span class="grill-status">${statusText}</span>
              </button>
            `;
          })
          .join('');
        parts.push(`
          <div class="grill-dock">
            <div style="display:flex;flex-direction:column;gap:8px;width:100%">
              <div class="grill-head">
                <div class="recipe-tabs swipe-strip">${dishTabs}</div>
                <button class="btn-secondary btn-icon-sm" data-action="cam-overview" aria-label="กลับ">${iconSvg('arrow-left', 15)}<span class="hide-sm">กลับ</span></button>
              </div>
              <div class="grill-row">${cards}</div>
            </div>
          </div>
        `);
      } else {
        // Overview Bottom HUD (Desktop clean bar + Mobile ultra-clean thumb cluster!)
        const slots = [0, 1, 2]
          .map((i) => {
            const item = snap.carried[i];
            return item
              ? `<button class="tray-slot filled" data-action="discard-tray" data-index="${i}" title="คลิกเพื่อทิ้ง ${RECIPES[item.dishId].nameTh} (หรือกด X)">${iconSvg(item.dishId, 14)}<span class="hide-sm">${RECIPES[item.dishId].shortTh}</span><span class="slot-remove" aria-hidden="true">${iconSvg('close', 10)}</span></button>`
              : `<div class="tray-slot"><span class="empty-dot"></span></div>`;
          })
          .join('');

        const heldChips = snap.heldDishes
          .map(
            (item, i) =>
              `<button class="held-chip" data-action="retrieve-held" data-index="${i}" title="คลิกเพื่อหยิบ ${RECIPES[item.dishId].nameTh} กลับมาถือ">${iconSvg(item.dishId, 13)}<span>${RECIPES[item.dishId].shortTh}</span></button>`
          )
          .join('');

        let contextLabel = '';
        let contextIcon = 'mortar';
        if (snap.nearVenue) {
          contextLabel =
            snap.nearVenue === 'supermarket'
              ? 'มาร์เก็ต'
              : snap.nearVenue === 'electronics'
              ? 'เครื่องครัว'
              : 'ตลาดสด';
          contextIcon = 'coin';
        } else if (snap.nearStation === 'mortar') {
          contextLabel = 'ตำส้มตำ';
          contextIcon = 'mortar';
        } else if (snap.nearStation === 'grill') {
          contextLabel = 'เตาย่าง';
          contextIcon = 'grill';
        } else if (snap.nearStation === 'steamer') {
          contextLabel = 'ข้าวเหนียว';
          contextIcon = 'steamer';
        } else if (snap.nearStation === 'laab') {
          contextLabel = 'หม้อคลุกลาบ';
          contextIcon = 'laab_moo';
        } else if (snap.nearStation === 'tomsaep') {
          contextLabel = 'ตักต้มแซ่บ';
          contextIcon = 'tom_saep';
        } else if (snap.nearStation === 'hold') {
          contextLabel = snap.carried.length > 0 && snap.heldDishes.length < 3 ? 'วางพักจาน' : 'หยิบจานพัก';
          contextIcon = 'shelf';
        } else if (snap.nearStation === 'trash') {
          contextLabel = 'ทิ้งลงถังขยะ';
          contextIcon = 'trash';
        } else if (snap.nearStation === 'radio') {
          contextLabel = snap.radioOn ? 'ปิดวิทยุ' : 'เปิดวิทยุอีสาน';
          contextIcon = 'radio';
        } else if (snap.nearStation === 'garden') {
          contextLabel = 'เก็บผักสวนครัว (ฟรี)';
          contextIcon = 'leaf';
        } else if (snap.nearStation === 'pond') {
          contextLabel = 'ตกปลาบ่อหน้าบ้าน';
          contextIcon = 'coin';
        } else if (snap.nearStation === 'village_lake') {
          contextLabel = 'ตกปลาบึงหมู่บ้าน';
          contextIcon = 'coin';
        } else if (snap.nearStation === 'dog') {
          contextLabel = 'ลูบหัวน้องหมา';
          contextIcon = 'staff';
        } else if (snap.nearStation === 'temple_bell') {
          contextLabel = 'ตีระฆังขอพร';
          contextIcon = 'bell';
        } else if (snap.nearStation === 'takraw_court') {
          contextLabel = 'เตะตะกร้อกับเด็กหมู่บ้าน';
          contextIcon = 'quest';
        } else if (snap.nearStation === 'delivery_target') {
          contextLabel = 'ส่งเดลิเวอรี่รับเงิน!';
          contextIcon = 'coin';
        } else if (snap.nearStation === 'bike') {
          contextLabel = 'ขี่ซาเล้งส่งส้มตำ';
          contextIcon = 'quest';
        } else if (snap.nearStation === 'home') {
          contextLabel = 'คุยกับพ่อ·แม่·น้อง';
          contextIcon = 'staff';
        } else if (snap.nearStation === 'table') {
          contextLabel = 'เสิร์ฟ / เก็บ';
          contextIcon = 'bell';
        }

        // Desktop bottom bar
        parts.push(`
          <div class="hud-bottom desktop-only">
            <div class="tray-stack">
              ${
                snap.heldDishes.length > 0
                  ? `<div class="held-bar"><span class="held-label">${iconSvg('shelf', 13)}<span>พักไว้บนเคาน์เตอร์</span></span><div class="held-chips">${heldChips}</div></div>`
                  : ''
              }
              <div class="tray-panel">
                <div class="tray-title">${iconSvg('tray', 15)}<span>ถาดเสิร์ฟ</span></div>
                <div class="tray-slots">${slots}</div>
                ${
                  snap.carried.length > 0
                    ? `<div class="tray-tools">
                        <button class="tray-tool-btn" data-action="park-dish" title="วางพักจานไว้บนเคาน์เตอร์ (สูงสุด 3 จาน)">${iconSvg('shelf', 13)}<span>พักจาน</span></button>
                        <button class="tray-tool-btn danger" data-action="clear-tray" title="เทอาหารในถาดทิ้งทั้งหมด (หรือกด X ทิ้งทีละจาน)">${iconSvg('trash', 13)}<span>ทิ้งหมด</span></button>
                      </div>`
                    : ''
                }
              </div>
            </div>
            ${
              contextLabel
                ? `<button class="context-hint context-btn" data-action="context-act"><span class="key-cap">E</span><span>${contextLabel}</span></button>`
                : `<div class="context-hint quiet"><span>คลิกจานในถาดเพื่อทิ้ง · กดพักจานวางบนเคาน์เตอร์ได้</span></div>`
            }
            <div class="hud-group">
              <button class="hud-btn" data-action="cam-mortar">${iconSvg('mortar', 15)}<span>ครก</span></button>
              <button class="hud-btn" data-action="cam-grill">${iconSvg('grill', 15)}<span>เตาย่าง</span></button>
              ${
                snap.unlockedDishes.includes('laab_moo')
                  ? `<button class="hud-btn" data-action="cam-laab">${iconSvg('laab_moo', 15)}<span>หม้อลาบ</span></button>`
                  : ''
              }
              <button class="hud-btn" data-action="pick-rice">${iconSvg('steamer', 15)}<span>ข้าวเหนียว</span></button>
              ${
                snap.unlockedDishes.includes('tom_saep')
                  ? `<button class="hud-btn" data-action="pick-tomsaep">${iconSvg('tom_saep', 15)}<span>ต้มแซ่บ</span></button>`
                  : ''
              }
              <button class="hud-btn ${snap.ridingBike ? 'is-active' : ''}" data-action="ride-bike">${iconSvg('quest', 15)}<span>${snap.ridingBike ? `จอด (${snap.bikeSpeedKmh} กม./ชม.)` : 'ขี่ซาเล้ง'}</span></button>
              ${
                snap.ridingBike
                  ? `<button class="hud-btn" data-action="honk-bike">${iconSvg('bell', 15)}<span>บีบแตร</span></button>
                     ${snap.carried.length > 0 ? `<button class="hud-btn is-active" data-action="sell-saleng">${iconSvg('coin', 15)}<span>ขายซาเล้ง +35%</span></button>` : ''}`
                  : `<button class="hud-btn" data-action="start-duel">${iconSvg('star', 15)}<span>ดวลเชฟ</span></button>`
              }
              <button class="hud-btn ${snap.inHome ? 'is-active' : ''}" data-action="${snap.inHome ? 'return-shop' : 'go-home'}">${iconSvg('staff', 15)}<span>${snap.inHome ? 'กลับร้าน' : 'กลับบ้าน'}</span></button>
              <button class="hud-btn" data-action="visit-village">${iconSvg('leaf', 15)}<span>หมู่บ้าน</span></button>
            </div>
          </div>
        `);

        // Mobile bottom-right clean contextual thumb cluster (NEVER blocks center, joystick, mini-game, or dialogue!)
        if (snap.activeDrawer === 'none' && !snap.activeDialogue && !snap.duel.active && snap.miniGame.kind === 'none') {
          if (snap.ridingBike) {
            // Dedicated Mobile Saleng Motorbike Driving Controls (Speed, Horn, Sell +35%, Park/Dismount!)
            parts.push(`
              <div class="mobile-actions mobile-only mobile-bike-cluster">
                <div class="mobile-speed-pill">${snap.bikeSpeedKmh} กม./ชม.</div>
                ${
                  snap.nearStation === 'delivery_target'
                    ? `<button class="fab-primary" data-action="context-act">${iconSvg('coin', 18)}<span>ส่งเดลิเวอรี่รับเงิน!</span></button>`
                    : ''
                }
                <div class="mobile-tray-bar">
                  <button class="mobile-tray-pill warm" data-action="honk-bike">${iconSvg('bell', 14)}<span>บีบแตร</span></button>
                  ${
                    snap.carried.length > 0
                      ? `<button class="mobile-tray-pill success" data-action="sell-saleng">${iconSvg('coin', 14)}<span>ขายซาเล้ง +35%</span></button>`
                      : ''
                  }
                </div>
                <button class="fab-primary bike-park-btn" data-action="ride-bike">${iconSvg('quest', 18)}<span>จอดซาเล้ง</span></button>
              </div>
            `);
          } else if (snap.inHome) {
            // Dedicated Mobile Family Home Controls (Talk, Decorate/Care, Return to Shop!)
            parts.push(`
              <div class="mobile-actions mobile-only">
                <div class="mobile-tray-bar">
                  <button class="mobile-tray-pill warm" data-action="drawer-home">${iconSvg('upgrade', 13)}<span>ดูแล/แต่งบ้าน</span></button>
                  <button class="mobile-tray-pill" data-action="return-shop">${iconSvg('mortar', 13)}<span>กลับร้าน</span></button>
                </div>
                <button class="fab-primary" data-action="context-act">${iconSvg('staff', 19)}<span>คุยกับพ่อ·แม่·น้อง</span></button>
              </div>
            `);
          } else {
            parts.push(`
              <div class="mobile-actions mobile-only">
                ${
                  snap.heldDishes.length > 0 && snap.carried.length < 3
                    ? `<button class="mobile-tray-pill warm" data-action="retrieve-held" data-index="0">${iconSvg('shelf', 13)}<span>หยิบจานพัก (${snap.heldDishes.length})</span></button>`
                    : ''
                }
                ${
                  snap.carried.length > 0
                    ? `<div class="mobile-tray-bar">
                        <button class="mobile-tray-pill" data-action="park-dish">${iconSvg('shelf', 13)}<span>พักจาน</span></button>
                        <button class="mobile-tray-pill danger" data-action="clear-tray">${iconSvg('trash', 13)}<span>ทิ้งหมด</span></button>
                      </div>
                      <div class="mobile-tray-dots">${slots}</div>`
                    : ''
                }
                ${
                  contextLabel
                    ? `<button class="fab-primary" data-action="context-act">${iconSvg(contextIcon, 20)}<span>${contextLabel}</span></button>`
                    : `<div class="fab-row">
                        <button class="fab-mini" data-action="cam-mortar" aria-label="ครก">${iconSvg('mortar', 18)}</button>
                        <button class="fab-mini" data-action="cam-grill" aria-label="เตาย่าง">${iconSvg('grill', 18)}</button>
                        <button class="fab-mini" data-action="pick-rice" aria-label="ข้าวเหนียว">${iconSvg('steamer', 18)}</button>
                        <button class="fab-mini" data-action="ride-bike" aria-label="ขี่ซาเล้ง">${iconSvg('quest', 18)}</button>
                      </div>`
                }
              </div>
            `);
          }
        }
      }

      // Live Open-World Village Mini-Map Radar (Desktop overview, hides when drawer/duel/cooking open)
      if (snap.cameraMode === 'overview' && snap.activeDrawer === 'none' && !snap.duel.active && snap.miniGame.kind === 'none') {
        const toMap = (wx: number, wz: number): [number, number] => {
          const px = Math.max(4, Math.min(96, ((wx + 42) / 84) * 100));
          const py = Math.max(6, Math.min(94, ((wz + 12) / 46) * 100));
          return [Math.round(px), Math.round(py)];
        };
        const [plX, plY] = toMap(snap.playerMapPos[0], snap.playerMapPos[1]);
        const [bkX, bkY] = toMap(snap.bikeMapPos[0], snap.bikeMapPos[1]);
        const dlvDot = snap.delivery
          ? (() => {
              const [dx, dy] = toMap(snap.delivery!.targetPos[0], snap.delivery!.targetPos[2]);
              return `<div class="mm-dot mm-delivery" style="left:${dx}%;top:${dy}%" title="จุดส่งเดลิเวอรี่"></div>`;
            })()
          : '';
        parts.push(`
          <div class="minimap-card desktop-only" aria-label="แผนที่หมู่บ้าน">
            <div class="mm-head">
              <span>แผนที่หมู่บ้าน</span>
              <span>${snap.ridingBike ? `${snap.bikeSpeedKmh} กม./ชม.` : snap.inHome ? 'ในบ้าน' : 'กำลังสำรวจ'}</span>
            </div>
            <div class="mm-canvas">
              <div class="mm-road"></div>
              <div class="mm-poi mm-home" style="left:30%;top:24%" title="บ้านสวนครอบครัว">บ้าน</div>
              <div class="mm-poi mm-shop" style="left:50%;top:26%" title="ร้านครัวอีสาน">ร้าน</div>
              <div class="mm-poi mm-play" style="left:70%;top:28%" title="ลานเด็กเล่น & ตะกร้อ">ตะกร้อ</div>
              <div class="mm-poi mm-lake" style="left:85%;top:18%" title="บึงตกปลาหมู่บ้าน">บึง</div>
              <div class="mm-poi mm-bell" style="left:16%;top:26%" title="หอระฆังหมู่บ้าน">วัด</div>
              <div class="mm-poi mm-town" style="left:33%;top:76%" title="มาร์เก็ตอีสาน">ห้าง</div>
              <div class="mm-poi mm-town" style="left:68%;top:80%" title="ตลาดสดใหญ่">ตลาด</div>
              ${!snap.ridingBike ? `<div class="mm-dot mm-bike" style="left:${bkX}%;top:${bkY}%" title="ซาเล้งส้มตำ"></div>` : ''}
              ${dlvDot}
              <div class="mm-dot mm-player" style="left:${plX}%;top:${plY}%"></div>
            </div>
          </div>
        `);
      }

      // Drawers (Slide-over on Desktop, Sleek Bottom Sheet on Mobile!)
      if (snap.activeDrawer === 'menu') {
        parts.push(`
          <div class="drawer drawer-menu">
            <div class="sheet-handle mobile-only"></div>
            <div class="drawer-head">
              <span class="drawer-title">เมนูร้าน</span>
              <button class="btn-secondary btn-icon-sm" data-action="drawer-close">${iconSvg('close', 16)}</button>
            </div>
            <div class="menu-grid">
              <button class="menu-tile" data-action="cycle-view">${iconSvg('camera', 20)}<span>เปลี่ยนมุมมอง (${viewTag})</span></button>
              <button class="menu-tile" data-action="${snap.inHome ? 'return-shop' : 'go-home'}">${iconSvg('staff', 20)}<span>${snap.inHome ? 'กลับไปหน้าร้าน' : 'กลับบ้านหาพ่อแม่'}</span></button>
              <button class="menu-tile" data-action="ride-bike">${iconSvg('quest', 20)}<span>${snap.ridingBike ? 'ลงจากซาเล้ง' : 'ขี่ซาเล้งส้มตำ'}</span></button>
              <button class="menu-tile" data-action="start-duel">${iconSvg('star', 20)}<span>ดวลเชฟส้มตำ!</span></button>
              <button class="menu-tile" data-action="toggle-sprint">${iconSvg('quest', 20)}<span>${snap.sprinting ? 'ปิดวิ่งไว' : 'เปิดวิ่งไว x2'}</span></button>
              <button class="menu-tile" data-action="spawn-delivery">${iconSvg('coin', 20)}<span>รับงานส่งหมู่บ้าน</span></button>
              <button class="menu-tile" data-action="visit-village">${iconSvg('leaf', 20)}<span>เดินเที่ยวหมู่บ้าน</span></button>
              <button class="menu-tile" data-action="drawer-home">${iconSvg('quest', 20)}<span>ดูแลครอบครัว</span></button>
              <button class="menu-tile" data-action="toggle-fullscreen">${iconSvg(this.isFullscreen ? 'exit-fullscreen' : 'fullscreen', 20)}<span>${this.isFullscreen ? 'ออกเต็มจอ' : 'เล่นเต็มจอ'}</span></button>
              <button class="menu-tile" data-action="toggle-radio">${iconSvg('radio', 20)}<span>${snap.radioOn ? `${stInfo.nameTh}` : 'เปิดเพลงอีสาน'}</span></button>
              <button class="menu-tile" data-action="next-radio">${iconSvg('volume', 20)}<span>เปลี่ยนเพลง (${stInfo.freq})</span></button>
              <button class="menu-tile" data-action="drawer-quests">${iconSvg('quest', 20)}<span>ภารกิจชาวตลาด</span></button>
              <button class="menu-tile" data-action="drawer-recipes">${iconSvg('book', 20)}<span>สมุดสูตรของพ่อ</span></button>
              <button class="menu-tile" data-action="drawer-upgrades">${iconSvg('upgrade', 20)}<span>อัพเกรดร้าน</span></button>
              <button class="menu-tile" data-action="drawer-staff">${iconSvg('staff', 20)}<span>พนักงาน</span></button>
              <button class="menu-tile" data-action="drawer-settings">${iconSvg('settings', 20)}<span>ตั้งค่า (เสียง/ภาพ)</span></button>
              ${
                !this.isStandalone
                  ? `<button class="menu-tile" data-action="install-app">${iconSvg('install', 20)}<span>ติดตั้งเป็นแอป</span></button>`
                  : `<button class="menu-tile" data-action="cycle-mood">${iconSvg(isNight ? 'moon' : 'sun', 20)}<span>${isNight ? 'ค่ำไฟราว' : 'เปลี่ยนแสง'}</span></button>`
              }
              <button class="menu-tile" data-action="cam-mortar">${iconSvg('mortar', 20)}<span>ไปที่ครก</span></button>
              <button class="menu-tile" data-action="cam-grill">${iconSvg('grill', 20)}<span>ไปเตาย่าง</span></button>
              ${
                snap.unlockedDishes.includes('laab_moo')
                  ? `<button class="menu-tile" data-action="cam-laab">${iconSvg('laab_moo', 20)}<span>หม้อคลุกลาบ</span></button>`
                  : ''
              }
              ${
                snap.unlockedDishes.includes('tom_saep')
                  ? `<button class="menu-tile" data-action="pick-tomsaep">${iconSvg('tom_saep', 20)}<span>ตักต้มแซ่บ</span></button>`
                  : ''
              }
            </div>
          </div>
        `);
      } else if (snap.activeDrawer === 'home') {
        const fam = snap.family;
        parts.push(`
          <div class="drawer">
            <div class="drawer-head">
              <div>
                <div class="drawer-title">บ้านสวนครอบครัว</div>
                <div class="hud-label">พ่อ · แม่คำ · น้องต้นข้าว (เดินชมเฟอร์นิเจอร์ในบ้านได้)</div>
              </div>
              <button class="btn-secondary btn-compact" data-action="close-drawer">ปิด</button>
            </div>
            <div class="drawer-list">
              <div class="drawer-item" style="border-color:rgba(214,173,114,0.55)">
                <div class="drawer-item-top">
                  <div style="flex:1">
                    <div class="drawer-item-name">อาการฟื้นตัวของพ่อ: ${fam.fatherRecovery}%</div>
                    <div class="pound-bar" style="margin:6px 0"><div class="pound-fill" style="width:${fam.fatherRecovery}%;background:var(--pandan)"></div></div>
                    <div class="drawer-item-name" style="margin-top:8px">ความอบอุ่นครอบครัว: ${fam.warmth}/100</div>
                    <div class="pound-bar" style="margin:6px 0"><div class="pound-fill" style="width:${fam.warmth}%;background:var(--gold)"></div></div>
                    <div class="drawer-item-desc" style="margin-top:6px">
                      ${fam.homeBuffActive ? 'บัฟ "กำลังใจจากบ้าน" ทำงานอยู่ (+ทิปและลดลูกค้าหงุดหงิด)' : 'ฝากกับข้าวหรือนวดบำบัดให้พ่อเพื่อรับบัฟกำลังใจจากบ้าน'}
                      · กับข้าวที่ฝาก ${fam.mealsShared} จาน · ปลาที่ตกได้ ${fam.fishCaught} ตัว
                    </div>
                  </div>
                </div>
              </div>

              <div class="drawer-item">
                <div class="drawer-item-top">
                  <div style="flex:1">
                    <div class="drawer-item-name">ฝากกับข้าวให้พ่อแม่น้องกินร่วมโต๊ะ</div>
                    <div class="drawer-item-desc">นำอาหาร 1 จานจากถาดเสิร์ฟวางบนโต๊ะกินข้าว (+18 ความอบอุ่น · +5% ฟื้นตัวพ่อ · รับบัฟกำลังใจ)</div>
                  </div>
                </div>
                <div class="drawer-item-foot">
                  <span class="hud-label">${snap.carried.length > 0 ? `ถืออยู่ ${snap.carried.length} จาน` : 'ยังไม่มีอาหารบนถาด'}</span>
                  <button class="btn-success btn-compact" data-action="family-meal" ${snap.carried.length === 0 ? 'disabled' : ''}>เสิร์ฟให้ครอบครัว</button>
                </div>
              </div>

              <div class="drawer-item">
                <div class="drawer-item-top">
                  <div style="flex:1">
                    <div class="drawer-item-name">มินิเกมนวดบำบัดฟื้นฟูขาพ่อ</div>
                    <div class="drawer-item-desc">กดจังหวะนวดคลายเส้น 4 ครั้ง ช่วยให้พ่อเดินคล่องขึ้น (+12% ฟื้นตัวพ่อ · +14 ความอบอุ่น)</div>
                  </div>
                </div>
                <div class="drawer-item-foot">
                  <span class="hud-label">${fam.careDoneToday ? 'วันนี้บำบัดแล้ว (ทำซ้ำได้)' : 'พร้อมทำกายภาพ'}</span>
                  <button class="btn-primary btn-compact" data-action="start-massage">เริ่มนวดบำบัด</button>
                </div>
              </div>

              <div class="drawer-item">
                <div class="drawer-item-top">
                  <div style="flex:1">
                    <div class="drawer-item-name">มินิเกมตกปลาบ่อหน้าบ้าน</div>
                    <div class="drawer-item-desc">หย่อนเบ็ดกดจังหวะดึงปลานิล ปลาดุก หรือปลาช่อนสด (+฿85–฿130 · +6 ความอบอุ่น)</div>
                  </div>
                </div>
                <div class="drawer-item-foot">
                  <span class="hud-label">ตกได้แล้ว ${fam.fishCaught} ตัว</span>
                  <button class="btn-primary btn-compact" data-action="start-fishing">ไปตกปลาหน้าบ้าน</button>
                </div>
              </div>

              <div class="drawer-item">
                <div class="drawer-item-top">
                  <div style="flex:1">
                    <div class="drawer-item-name">มอบเงินช่วยค่ายาพ่อ & ค่าสมุดน้องต้นข้าว</div>
                    <div class="drawer-item-desc">มอบ ฿150 ให้แม่คำดูแลค่าใช้จ่ายในบ้าน (+14% ฟื้นตัวพ่อ · +10 ความอบอุ่น)</div>
                  </div>
                </div>
                <div class="drawer-item-foot">
                  <span class="hud-label">เงินสด ฿${snap.cash}</span>
                  <button class="btn-secondary btn-compact" data-action="family-support" ${snap.cash < 150 ? 'disabled' : ''}>มอบเงิน ฿150</button>
                </div>
              </div>

              <div class="drawer-item">
                <div class="drawer-item-top">
                  <div style="flex:1">
                    <div class="drawer-item-name">พูดคุยกับครอบครัว (มีเสียงพากย์ & ใบหน้า 3D!)</div>
                    <div class="drawer-item-desc">แวะทักทายพ่อ แม่คำ และน้องต้นข้าวเพื่อเพิ่มความอบอุ่นครอบครัว</div>
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
                  <button class="btn-primary btn-compact" data-action="dlg-talk" data-id="dad">คุยกับพ่อสมบูรณ์</button>
                  <button class="btn-secondary btn-compact" data-action="dlg-talk" data-id="mom">คุยกับแม่คำ</button>
                  <button class="btn-secondary btn-compact" data-action="dlg-talk" data-id="kid">คุยกับน้องต้นข้าว</button>
                </div>
              </div>

              <div class="drawer-item">
                <div class="drawer-item-top">
                  <div style="flex:1">
                    <div class="drawer-item-name">ตกแต่ง & อัพเกรดบ้านสวน (เห็นผล 3D จริงในบ้าน!)</div>
                    <div class="drawer-item-desc">ซื้อของเข้าบ้านให้พ่อแม่น้องอยู่สบาย เพิ่มฟื้นตัวและความอบอุ่นถาวร</div>
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px">
                  ${[
                    { id: 'home_ac', label: 'แอร์ห้องนอนพ่อ', cost: 320 },
                    { id: 'home_cinema', label: 'ลำโพงคาราโอเกะ', cost: 380 },
                    { id: 'home_feast', label: 'หม้อไฟโต๊ะอาหาร', cost: 290 },
                    { id: 'home_pond_lights', label: 'โคมไฟบ่อปลา', cost: 350 },
                  ]
                    .map((u) => {
                      const owned = fam.homeUpgrades.includes(u.id);
                      return `<button class="${owned ? 'btn-secondary' : 'btn-primary'} btn-compact" data-action="buy-home-upg" data-id="${u.id}" ${owned || snap.cash < u.cost ? 'disabled' : ''}>${owned ? `${u.label} (มีแล้ว)` : `${u.label} ฿${u.cost}`}</button>`;
                    })
                    .join('')}
                </div>
              </div>

              <div class="drawer-item">
                <div class="drawer-item-foot">
                  <button class="btn-secondary btn-compact" data-action="return-shop">กลับไปหน้าร้านครัวอีสาน</button>
                  <button class="btn-primary btn-compact" data-action="fireworks">จุดพลุฉลอง!</button>
                  <button class="btn-primary btn-compact" data-action="family-rest">นอนพักผ่อนจบวัน</button>
                </div>
              </div>
            </div>
          </div>
        `);
      } else if (snap.activeDrawer === 'quests') {
        const dc = snap.dailyChallenge;
        const dcPct = Math.min(100, Math.round((dc.progress / Math.max(1, dc.target)) * 100));
        const ev = DAILY_EVENTS[snap.dailyEvent];
        const qCards = TOWN_QUESTS.map((q) => {
          const done = snap.completedQuests.includes(q.id);
          const carrying = snap.carried.some((c) => c.dishId === q.requiredDish);
          return `
            <div class="drawer-item">
              <div class="drawer-item-top">
                <div class="drawer-item-icon">${iconSvg('quest', 18)}</div>
                <div style="flex:1">
                  <div class="drawer-item-name">${q.titleTh}</div>
                  <div class="drawer-item-desc">${q.npcName} · ${q.descTh}</div>
                  <div class="hud-label" style="margin-top:4px">รางวัล: ${q.rewardLabel}</div>
                </div>
              </div>
              <div class="drawer-item-foot">
                <span class="hud-label">${done ? 'สำเร็จแล้ว' : carrying ? 'พร้อมส่งอาหาร!' : `ต้องถือ ${RECIPES[q.requiredDish].shortTh}`}</span>
                ${
                  done
                    ? `<span style="color:var(--pandan);font-size:12.5px;font-weight:600">เสร็จสมบูรณ์</span>`
                    : `<button class="${carrying ? 'btn-success' : 'btn-primary'} btn-compact" data-action="open-quest" data-id="${q.id}">${carrying ? 'คุย & ส่งอาหาร' : 'คุยกับชาวตลาด'}</button>`
                }
              </div>
            </div>
          `;
        }).join('');
        const achCards = ACHIEVEMENTS.map((a) => {
          const claimed = snap.claimedAchievements.includes(a.id);
          const ready = snap.readyAchievements.includes(a.id);
          return `
            <div class="drawer-item" ${ready ? 'style="border-color:rgba(214,173,114,0.65)"' : ''}>
              <div class="drawer-item-top">
                <div class="drawer-item-icon">${iconSvg('trophy', 17)}</div>
                <div style="flex:1">
                  <div class="drawer-item-name">${a.titleTh}</div>
                  <div class="drawer-item-desc">${a.descTh}</div>
                </div>
              </div>
              <div class="drawer-item-foot">
                <span class="hud-label">รางวัล ฿${a.rewardCash}</span>
                ${
                  claimed
                    ? `<span style="color:var(--pandan);font-size:12px;font-weight:600">รับรางวัลแล้ว</span>`
                    : ready
                    ? `<button class="btn-success btn-compact" data-action="claim-ach" data-id="${a.id}">รับ ฿${a.rewardCash}</button>`
                    : `<span class="hud-label">กำลังสะสม</span>`
                }
              </div>
            </div>
          `;
        }).join('');
        parts.push(`
          <div class="drawer">
            <div class="sheet-handle mobile-only"></div>
            <div class="drawer-head">
              <span class="drawer-title">ภารกิจ & ความสำเร็จ</span>
              <button class="btn-secondary btn-icon-sm" data-action="drawer-close">${iconSvg('close', 16)}</button>
            </div>
            <div class="drawer-item" style="border-color:rgba(214,173,114,0.48)">
              <div class="drawer-item-name">เป้าหมายประจำวัน · ${ev.titleTh}</div>
              <div class="drawer-item-desc">${dc.titleTh} (${dc.progress}/${dc.target}) — โบนัส +฿${dc.rewardCash}</div>
              <div class="pound-track" style="margin:3px 0"><div class="pound-fill ${dc.completed ? 'done' : ''}" style="width:${dcPct}%"></div></div>
              <div class="hud-label">${dc.completed ? 'ทำเป้าหมายวันนี้สำเร็จแล้ว!' : ev.descTh}</div>
            </div>
            <div class="drawer-item" style="border-color:rgba(114,153,100,0.45)">
              <div class="drawer-item-top">
                <div class="drawer-item-icon">${iconSvg('leaf', 18)}</div>
                <div style="flex:1">
                  <div class="drawer-item-name">สวนครัวข้างร้าน (เก็บฟรีทุกเช้า)</div>
                  <div class="drawer-item-desc">${snap.gardenReady ? 'พริกสวนและมะนาวสดออกผลพร้อมเก็บแล้ว' : 'เก็บผลผลิตวันนี้แล้ว พรุ่งนี้จะงอกใหม่'}</div>
                </div>
              </div>
              ${
                snap.gardenReady
                  ? `<div class="drawer-item-foot"><span class="hud-label">อยู่ด้านซ้ายของร้าน</span><button class="btn-success btn-compact" data-action="harvest-garden">เก็บผักเลย</button></div>`
                  : ''
              }
            </div>
            <div class="upgrade-group-label">ภารกิจชาวตลาด (${snap.completedQuests.length}/${TOWN_QUESTS.length})</div>
            ${qCards}
            <div class="upgrade-group-label">ความสำเร็จร้าน (${snap.claimedAchievements.length}/${ACHIEVEMENTS.length})</div>
            ${achCards}
          </div>
        `);
      } else if (snap.activeDrawer === 'recipes') {
        const debtPct = Math.round((snap.debtPaid / snap.debtGoal) * 100);
        const expPct = Math.round((snap.expansionPaid / snap.expansionGoal) * 100);
        const rankInfo = getChefRank(snap.totalServedLifetime);
        const rankPct = rankInfo.next
          ? Math.min(
              100,
              Math.round(
                ((snap.totalServedLifetime - rankInfo.current.minServed) /
                  Math.max(1, rankInfo.next.minServed - rankInfo.current.minServed)) *
                  100
              )
            )
          : 100;
        const masteryCards = snap.unlockedDishes
          .map((dId) => {
            const cnt = snap.dishMastery[dId] ?? 0;
            const m = getDishMasteryLevel(cnt);
            const rec = RECIPES[dId];
            return `
              <div class="mastery-chip">
                <div class="mastery-top">${iconSvg(dId, 13)}<span>${rec.shortTh}</span><span class="mastery-lv">Lv.${m.level}</span></div>
                <div class="hud-label">${m.priceBonus > 0 ? `+${Math.round(m.priceBonus * 100)}% ราคา` : 'ราคาพื้นฐาน'} · ${cnt}/${m.nextAt}</div>
              </div>
            `;
          })
          .join('');
        const learnCards = RECIPE_LEARN_BOOK.map((entry) => {
          const learned = snap.unlockedDishes.includes(entry.dishId);
          const rec = RECIPES[entry.dishId];
          return `
            <div class="drawer-item">
              <div class="drawer-item-top">
                <div class="drawer-item-icon">${iconSvg(entry.dishId, 18)}</div>
                <div style="flex:1">
                  <div class="drawer-item-name">${rec.nameTh}</div>
                  <div class="drawer-item-desc">${entry.noteTh}</div>
                  <div class="hud-label" style="margin-top:4px">${entry.hintTh}</div>
                </div>
              </div>
              <div class="drawer-item-foot">
                <span class="hud-label">${learned ? 'เปิดขายแล้ว' : 'สูตรในสมุดของพ่อ'}</span>
                ${
                  learned
                    ? `<span style="color:var(--pandan);font-size:12.5px;font-weight:600">เรียนรู้แล้ว</span>`
                    : `<button class="btn-primary btn-compact" data-action="learn-recipe" data-id="${entry.dishId}">ฝึกทำ ฿${entry.learnCost}</button>`
                }
              </div>
            </div>
          `;
        }).join('');

        parts.push(`
          <div class="drawer">
            <div class="sheet-handle mobile-only"></div>
            <div class="drawer-head">
              <span class="drawer-title">สมุดสูตร & ระดับเชฟ</span>
              <button class="btn-secondary btn-icon-sm" data-action="drawer-close">${iconSvg('close', 16)}</button>
            </div>
            <div class="drawer-item" style="border-color:rgba(214,173,114,0.45)">
              <div class="drawer-item-name">เชฟระดับ ${rankInfo.current.level} · ${rankInfo.current.titleTh}</div>
              <div class="drawer-item-desc">เสิร์ฟสะสมทั้งหมด ${snap.totalServedLifetime} จาน · คอมโบสูงสุด ${snap.bestCombo} จาน${snap.prestigeLevel > 0 ? ` · สาขา Lv.${snap.prestigeLevel}` : ''}</div>
              <div class="pound-track" style="margin:4px 0"><div class="pound-fill done" style="width:${rankPct}%"></div></div>
              <div class="hud-label">${rankInfo.next ? `อีก ${rankInfo.next.minServed - snap.totalServedLifetime} จาน เพื่อเป็น "${rankInfo.next.titleTh}"` : 'ถึงระดับสูงสุด ราชันย์ครัวอีสานแล้ว!'}</div>
            </div>
            <div class="drawer-item" style="border-color:rgba(214,173,114,0.38)">
              <div class="drawer-item-name">เป้าหมายปลดหนี้ค่ารักษาพ่อ</div>
              <div class="drawer-item-desc">ส่งเงินสะสมช่วยค่ารักษา (${snap.debtPaid.toLocaleString()} / ${snap.debtGoal.toLocaleString()} บาท)</div>
              <div class="pound-track" style="margin:4px 0"><div class="pound-fill ${snap.debtCleared ? 'done' : ''}" style="width:${debtPct}%"></div></div>
              <div class="drawer-item-foot">
                <span class="hud-label">${snap.debtCleared ? 'ชำระครบแล้ว — พ่อกลับมาช่วยหน้าร้าน!' : `คงเหลือ ฿${(snap.debtGoal - snap.debtPaid).toLocaleString()}`}</span>
                ${
                  snap.debtCleared
                    ? `<span style="color:var(--pandan);font-size:12.5px;font-weight:600">องก์ ๑ สำเร็จ</span>`
                    : `<button class="btn-success btn-compact" data-action="pay-debt">ส่งเงิน ฿300</button>`
                }
              </div>
            </div>
            ${
              snap.debtCleared
                ? `<div class="drawer-item" style="border-color:rgba(214,173,114,0.5)">
                    <div class="drawer-item-name">ขยายอาณาจักรครัวอีสาน (ระดับ ${snap.prestigeLevel + 1})</div>
                    <div class="drawer-item-desc">สะสมทุนขยายสาขา (+15% ราคาอาหารทั้งร้านถาวรต่อระดับ · ${snap.expansionPaid.toLocaleString()} / ${snap.expansionGoal.toLocaleString()} บาท)</div>
                    <div class="pound-track" style="margin:4px 0"><div class="pound-fill" style="width:${expPct}%"></div></div>
                    <div class="drawer-item-foot">
                      <span class="hud-label">คงเหลือ ฿${(snap.expansionGoal - snap.expansionPaid).toLocaleString()}</span>
                      <button class="btn-primary btn-compact" data-action="pay-expansion">สมทบ ฿500</button>
                    </div>
                  </div>`
                : ''
            }
            <div class="upgrade-group-label">ความชำนาญเมนู (ทำบ่อยราคาขายพุ่งสูงสุด +50%)</div>
            <div class="mastery-grid">${masteryCards}</div>
            <div class="upgrade-group-label">ฝึกสูตรอาหารใหม่จากสมุดพ่อ</div>
            ${learnCards}
          </div>
        `);
      } else if (snap.activeDrawer === 'upgrades') {
        const categories: { key: 'shop' | 'equipment' | 'decor'; label: string }[] = [
          { key: 'shop', label: 'โต๊ะและบริการลูกค้า' },
          { key: 'equipment', label: 'เครื่องครัวและอุปกรณ์' },
          { key: 'decor', label: 'ความเย็นสบาย & บรรยากาศ' },
        ];
        const sections = categories
          .map((cat) => {
            const list = snap.upgrades.filter((u) => u.category === cat.key);
            if (list.length === 0) return '';
            const cards = list
              .map((u) => {
                const maxed = u.level >= u.maxLevel;
                const pips = Array.from({ length: u.maxLevel })
                  .map((_, i) => `<span class="pip ${i < u.level ? 'on' : ''}"></span>`)
                  .join('');
                return `
                  <div class="drawer-item">
                    <div class="drawer-item-top">
                      <div class="drawer-item-icon">${iconSvg(u.icon, 18)}</div>
                      <div style="flex:1">
                        <div class="drawer-item-name">${u.nameTh}</div>
                        <div class="drawer-item-desc">${u.descTh}</div>
                      </div>
                    </div>
                    <div class="drawer-item-foot">
                      <div class="level-pips">${pips}</div>
                      ${
                        maxed
                          ? `<span class="hud-label">สูงสุด</span>`
                          : `<button class="btn-primary btn-compact" data-action="buy-upgrade" data-id="${u.id}">฿${u.cost}</button>`
                      }
                    </div>
                  </div>
                `;
              })
              .join('');
            return `<div class="upgrade-group-label">${cat.label}</div>${cards}`;
          })
          .join('');
        parts.push(`
          <div class="drawer">
            <div class="sheet-handle mobile-only"></div>
            <div class="drawer-head">
              <span class="drawer-title">อัพเกรดร้านและอุปกรณ์ (${snap.upgrades.reduce((a, b) => a + b.level, 0)}/${snap.upgrades.reduce((a, b) => a + b.maxLevel, 0)})</span>
              <button class="btn-secondary btn-icon-sm" data-action="drawer-close">${iconSvg('close', 16)}</button>
            </div>
            ${sections}
          </div>
        `);
      } else if (snap.activeDrawer === 'staff') {
        const items = snap.staff
          .map(
            (s) => `
            <div class="drawer-item">
              <div class="drawer-item-top">
                <div class="drawer-item-icon">${iconSvg('staff', 18)}</div>
                <div style="flex:1">
                  <div class="drawer-item-name">${s.nameTh} · ${s.roleTh}</div>
                  <div class="drawer-item-desc">${s.descTh}</div>
                </div>
              </div>
              <div class="drawer-item-foot">
                <span class="hud-label">฿${s.wagePerDay}/วัน</span>
                ${
                  s.hired
                    ? `<span style="color:var(--pandan);font-size:12.5px;font-weight:600">กำลังทำงาน</span>`
                    : `<button class="btn-primary btn-compact" data-action="hire-staff" data-id="${s.id}">จ้าง ฿${s.hireCost}</button>`
                }
              </div>
            </div>
          `
          )
          .join('');
        parts.push(`
          <div class="drawer">
            <div class="sheet-handle mobile-only"></div>
            <div class="drawer-head">
              <span class="drawer-title">จ้างพนักงานช่วยร้าน</span>
              <button class="btn-secondary btn-icon-sm" data-action="drawer-close">${iconSvg('close', 16)}</button>
            </div>
            ${items}
          </div>
        `);
      } else if (
        snap.activeDrawer === 'shop_supermarket' ||
        snap.activeDrawer === 'shop_electronics' ||
        snap.activeDrawer === 'shop_market'
      ) {
        const venue = snap.activeDrawer.replace('shop_', '') as 'supermarket' | 'electronics' | 'market';
        const titles = {
          supermarket: 'มาร์เก็ตอีสาน · ซุปเปอร์มาร์เก็ต',
          electronics: 'ไทยโฮม & เทค · เครื่องครัวและไฟฟ้า',
          market: 'ตลาดสดอีสาน',
        };
        const items = snap.shopItems
          .filter((i) => i.venue === venue)
          .map((item) => {
            const maxed = item.maxPurchases !== undefined && item.purchasedCount >= item.maxPurchases;
            return `
              <div class="drawer-item">
                <div class="drawer-item-top">
                  <div class="drawer-item-icon">${iconSvg(venue === 'electronics' ? 'upgrade' : venue === 'market' ? 'mortar' : 'coin', 18)}</div>
                  <div style="flex:1">
                    <div class="drawer-item-name">${item.nameTh}</div>
                    <div class="drawer-item-desc">${item.descTh}</div>
                  </div>
                </div>
                <div class="drawer-item-foot">
                  <span class="hud-label">ซื้อแล้ว ${item.purchasedCount}/${item.maxPurchases ?? '∞'}</span>
                  ${
                    maxed
                      ? `<span class="hud-label">ครบแล้ว</span>`
                      : `<button class="btn-primary btn-compact" data-action="buy-shop-item" data-id="${item.id}">฿${item.cost}</button>`
                  }
                </div>
              </div>
            `;
          })
          .join('');
        parts.push(`
          <div class="drawer">
            <div class="sheet-handle mobile-only"></div>
            <div class="drawer-head">
              <span class="drawer-title">${titles[venue]}</span>
              <button class="btn-secondary btn-icon-sm" data-action="drawer-close">${iconSvg('close', 16)}</button>
            </div>
            ${items}
          </div>
        `);
      }
    }

    // Show toast cleanly across ALL phases (Title Screen, Story, Gameplay!)
    if (snap.toast && !snap.activeDialogue) {
      parts.push(`<div class="toast ${snap.toast.tone}">${snap.toast.text}</div>`);
    }

    // Settings drawer works seamlessly on BOTH Title Screen AND During Gameplay!
    if (snap.activeDrawer === 'settings') {
      const qOpts: { id: 'low' | 'medium' | 'high'; title: string; desc: string }[] = [
        { id: 'low', title: 'ประหยัด · ลื่นสุด (แนะนำมือถือ)', desc: 'ปิดแสงฟุ้งและเงาหนัก เพื่อเฟรมเรต 60 FPS ที่เสถียรและประหยัดแบต' },
        { id: 'medium', title: 'สมดุล (ค่ากลาง)', desc: 'ความละเอียดคมชัดพร้อมแสงเงาสวยงาม ใช้งานลื่นไหลบนมือถือรุ่นใหม่' },
        { id: 'high', title: 'คมชัดสูงสุด (แนะนำคอม)', desc: 'เงา 2048px เต็มรูปแบบ แสงไฟราว Bloom และความละเอียดสูง' },
      ];
      const isPlayingPaused = snap.phase === 'playing';
      if (isPlayingPaused) {
        parts.push(`<div class="pause-backdrop" data-action="drawer-close" aria-label="ปิดตั้งค่าและเล่นต่อ"></div>`);
      }
      parts.push(`
        <div class="drawer drawer-settings">
          <div class="sheet-handle mobile-only"></div>
          <div class="drawer-head">
            <div style="display:flex;align-items:center;gap:8px">
              <span class="drawer-title">ตั้งค่าเกม</span>
              ${isPlayingPaused ? `<span class="pause-pill">หยุดชั่วคราว</span>` : ''}
            </div>
            <button class="btn-secondary btn-icon-sm" data-action="drawer-close">${iconSvg('close', 16)}</button>
          </div>
          ${
            isPlayingPaused
              ? `<button class="btn-primary" style="justify-content:center;width:100%" data-action="drawer-close">กลับไปเล่นต่อ</button>`
              : ''
          }
          <div class="drawer-item">
            <div class="drawer-item-name">ระบบเสียงและเสียงพากย์</div>
            <div class="drawer-item-desc">เปิดหรือปิดเสียงเอฟเฟกต์ทำอาหาร เสียงตลาด และเสียงพากย์ตัวละคร</div>
            <div class="settings-sound-row">
              <button class="settings-pill ${!snap.muted ? 'active' : ''}" data-action="set-sound" data-id="on">${iconSvg('volume', 15)}<span>เปิดเสียง</span></button>
              <button class="settings-pill ${snap.muted ? 'active' : ''}" data-action="set-sound" data-id="off">${iconSvg('mute', 15)}<span>ปิดเสียง</span></button>
            </div>
          </div>
          <div class="drawer-item">
            <div class="drawer-item-name">หน้าจอและการติดตั้งแอปมือถือ</div>
            <div class="drawer-item-desc">เล่นเต็มจอผ่านเบราว์เซอร์ได้ทันที หรือติดตั้งไว้บนหน้าจอมือถือเหมือนแอปจริง</div>
            <div class="settings-sound-row">
              <button class="settings-pill ${this.isFullscreen ? 'active' : ''}" data-action="toggle-fullscreen">${iconSvg(this.isFullscreen ? 'exit-fullscreen' : 'fullscreen', 15)}<span>${this.isFullscreen ? 'ออกเต็มจอ' : 'เล่นเต็มจอ'}</span></button>
              <button class="settings-pill" data-action="install-app">${iconSvg('install', 15)}<span>${this.isStandalone ? 'ติดตั้งแล้ว' : 'ติดตั้งแอป'}</span></button>
            </div>
          </div>
          <div class="drawer-item">
            <div class="drawer-item-name">ความละเอียดและคุณภาพกราฟิก</div>
            <div class="drawer-item-desc">ปรับตามความแรงของมือถือหรือคอมพิวเตอร์เพื่อให้เล่นได้ลื่นไหล</div>
            <div class="settings-quality-col">
              ${qOpts
                .map(
                  (q) => `
                  <button class="settings-quality-card ${snap.graphicsQuality === q.id ? 'active' : ''}" data-action="set-quality" data-id="${q.id}">
                    <div class="settings-q-head"><span>${q.title}</span>${snap.graphicsQuality === q.id ? iconSvg('check', 15) : ''}</div>
                    <div class="settings-q-desc">${q.desc}</div>
                  </button>
                `
                )
                .join('')}
            </div>
          </div>
        </div>
      `);
    }

    if (snap.phase === 'day_summary' && snap.daySummary) {
      const ds = snap.daySummary;
      const rankNow = getChefRank(snap.totalServedLifetime).current;
      parts.push(`
        <div class="summary-backdrop">
          <div class="summary-card">
            <div class="title-eyebrow" style="margin:0">สรุปยอดขายประจำวัน · เชฟระดับ ${rankNow.level} ${rankNow.titleTh}</div>
            <div class="summary-title">ปิดร้านวันที่ ${ds.day}</div>
            <div class="summary-grid">
              <span class="muted">เสิร์ฟสำเร็จ</span><span>${ds.servedCount} จาน</span>
              <span class="muted">ลูกค้าเดินออก</span><span>${ds.missedCount} โต๊ะ</span>
              <span class="muted">เป้าหมายประจำวัน</span><span>${snap.dailyChallenge.completed ? `สำเร็จ (+฿${snap.dailyChallenge.rewardCash})` : `${snap.dailyChallenge.progress}/${snap.dailyChallenge.target}`}</span>
              <span class="muted">รายได้อาหาร</span><span>฿${ds.revenue}</span>
              <span class="muted">ทิปลูกค้า</span><span>฿${ds.tips}</span>
              <span class="muted">ต้นทุนวัตถุดิบ & ถ่าน/น้ำไฟ</span><span>-฿${ds.upkeep}</span>
              <span class="muted">ค่าแรงพนักงาน</span><span>-฿${ds.wages}</span>
              <span class="total">กำไรสุทธิ</span><span class="total">฿${ds.netProfit}</span>
            </div>
            <button class="btn-primary" style="justify-content:center" data-action="next-day">เปิดร้านวันที่ ${ds.day + 1}</button>
          </div>
        </div>
      `);
    }

    // Interactive 3D Talking NPC & Family Dialogue Modal (Real Thai MP3 Voice + Lip-Sync + 6 Emotions + Choices!)
    if (snap.activeDialogue) {
      const d = snap.activeDialogue;
      const hearts = d.friendshipHearts ?? 0;
      const heartPips = Array.from({ length: 5 }, (_, i) =>
        `<span class="heart-pip ${i < hearts ? 'filled' : ''}"></span>`
      ).join('');
      const choiceBtns =
        d.choices && d.choices.length > 0
          ? d.choices
              .map(
                (ch) =>
                  `<button class="btn-${ch.tone ?? 'secondary'} btn-compact" data-action="${ch.action}" ${ch.id ? `data-id="${ch.id}"` : ''}>${ch.label}</button>`
              )
              .join('')
          : `<button class="btn-secondary" data-action="close-dialogue">กลับไปทำอาหาร</button>
             ${
               d.canDeliver && d.questId
                 ? `<button class="btn-success" data-action="deliver-quest" data-id="${d.questId}">ส่งอาหารรับรางวัล</button>`
                 : ''
             }`;
      parts.push(`
        <div class="story-backdrop">
          <div class="story-card story-card-rich">
            <div class="story-portrait-col">
              <div id="npc-portrait-host" class="story-portrait-frame"></div>
              <div class="story-speaker-tag">
                <div class="story-speaker-name">${d.speakerName}</div>
                <div class="story-speaker-role">${d.speakerRole}</div>
                ${
                  hearts > 0
                    ? `<div class="friendship-row"><span>มิตรภาพ</span><span class="heart-pips">${heartPips}</span><span>${hearts}/5</span></div>`
                    : ''
                }
              </div>
            </div>
            <div class="story-content-col">
              <div class="story-meta">
                <span class="title-eyebrow" style="margin:0">${d.questId ? 'ภารกิจย่านตลาดสด' : 'บทสนทนาชาวบ้าน & ครอบครัว'}</span>
                <div style="display:flex;gap:8px;align-items:center">
                  ${
                    d.audioUrl
                      ? `<button class="story-skip" data-action="replay-voice" title="ฟังเสียงพากย์ซ้ำ">${iconSvg('volume', 13)} ฟังซ้ำ</button>`
                      : ''
                  }
                  <button class="story-skip" data-action="close-dialogue">ปิด</button>
                </div>
              </div>
              <h2 class="story-title">${d.speakerName}</h2>
              <p class="story-body">${d.text}</p>
              <div class="story-foot dialogue-choices">${choiceBtns}</div>
            </div>
          </div>
        </div>
      `);
    }

    // Golden Fever Mode Screen Edge Glow when on a 3+ combo streak or Duel Fire Streak!
    if (snap.phase === 'playing' && (snap.combo >= 3 || (snap.duel.active && snap.duel.streak >= 3))) {
      parts.push(`<div class="fever-vignette" aria-hidden="true"></div>`);
    }

    // Rival Chef Head-to-Head Boss Duel Overlay (ศึกดวลส้มตำแชมป์อำเภอ!)
    if (snap.phase === 'playing' && snap.duel.active) {
      const d = snap.duel;
      const pPct = Math.round((d.playerScore / d.targetScore) * 100);
      const rPct = Math.round((d.rivalScore / d.targetScore) * 100);
      const zL = Math.round(d.zoneStart * 100);
      const zW = Math.round((d.zoneEnd - d.zoneStart) * 100);
      const cL = Math.round(d.cursor * 100);
      const mult = d.streak >= 5 ? 'x3 ครกไฟลุก!' : d.streak >= 3 ? 'x2 ตำนัว!' : 'x1';
      parts.push(`
        <div class="minigame-overlay duel-overlay">
          <div class="minigame-card duel-card">
            <div class="drawer-head" style="margin-bottom:8px">
              <div>
                <div class="drawer-title">ศึกดวลส้มตำแชมป์อำเภอ · เหลือ ${Math.ceil(d.timeLeft)} วิ</div>
                <div class="hud-label">ตัวคูณ: ${mult} · คอมโบ ${d.streak} · แชมป์แล้ว ${snap.championWins} สมัย</div>
              </div>
              <button class="btn-secondary btn-compact" data-action="close-duel">ยอมแพ้</button>
            </div>
            <div class="duel-bars">
              <div class="duel-row">
                <span>คุณ (ครัวอีสาน)</span>
                <strong>${Math.round(d.playerScore)} / ${d.targetScore}</strong>
              </div>
              <div class="pound-bar"><div class="pound-fill" style="width:${pPct}%;background:linear-gradient(90deg,#e09a38,#ffcf62)"></div></div>
              <div class="duel-row" style="margin-top:6px">
                <span>${d.rivalName}</span>
                <strong>${Math.round(d.rivalScore)} / ${d.targetScore}</strong>
              </div>
              <div class="pound-bar"><div class="pound-fill" style="width:${rPct}%;background:linear-gradient(90deg,#b83a28,#e65a42)"></div></div>
            </div>
            <div class="minigame-msg" style="margin-top:10px">${d.lastCallout}</div>
            <div class="minigame-track">
              <div class="minigame-zone gold" style="left:${zL}%;width:${zW}%"></div>
              <div class="minigame-needle" style="left:${cL}%"></div>
            </div>
            <div class="minigame-foot">
              <button class="btn-primary minigame-hit-btn" data-action="hit-duel">ตำสู้! (Space)</button>
            </div>
          </div>
        </div>
      `);
    }

    // Interactive Home / Village Mini-Game Overlay (Pond Fishing, Father Rehab Massage, & Takraw Rally)
    if (snap.phase === 'playing' && snap.miniGame.kind !== 'none') {
      const mg = snap.miniGame;
      const isFish = mg.kind === 'fishing';
      const isTakraw = mg.kind === 'takraw';
      const zoneLeft = Math.round(mg.zoneStart * 100);
      const zoneW = Math.round((mg.zoneEnd - mg.zoneStart) * 100);
      const cursorLeft = Math.round(mg.cursor * 100);
      const title = isFish
        ? 'มินิเกมตกปลาบึง / บ่อหน้าบ้าน'
        : isTakraw
        ? 'มินิเกมเตะตะกร้อวงหมู่บ้าน'
        : 'มินิเกมนวดบำบัดฟื้นฟูขาพ่อ';
      const btnText = isFish ? 'ดึงเบ็ด! (Space)' : isTakraw ? 'เตะโต้ตะกร้อ! (Space)' : 'นวดคลายเส้น! (Space)';
      parts.push(`
        <div class="minigame-overlay">
          <div class="minigame-card">
            <div class="drawer-head" style="margin-bottom:8px">
              <div>
                <div class="drawer-title">${title}</div>
                <div class="hud-label">สำเร็จ ${mg.hits} / ${mg.targetHits} ครั้ง</div>
              </div>
              <button class="btn-secondary btn-compact" data-action="close-minigame">ปิด</button>
            </div>
            <div class="minigame-msg">${mg.message}</div>
            <div class="minigame-track">
              <div class="minigame-zone ${isFish || isTakraw ? 'gold' : 'green'}" style="left:${zoneLeft}%;width:${zoneW}%"></div>
              <div class="minigame-needle" style="left:${cursorLeft}%"></div>
            </div>
            <div class="minigame-foot">
              <button class="${isFish || isTakraw ? 'btn-primary' : 'btn-success'} minigame-hit-btn" data-action="hit-minigame">
                ${btnText}
              </button>
            </div>
          </div>
        </div>
      `);
    }

    // Preserve exact drawer & horizontal strip scroll offsets across DOM re-renders!
    const prevDrawerEl = this.hudEl.querySelector<HTMLElement>('.drawer');
    const savedDrawerScroll =
      prevDrawerEl && this.prevDrawerName === snap.activeDrawer ? prevDrawerEl.scrollTop : 0;
    const savedIngScroll = this.hudEl.querySelector<HTMLElement>('.ingredient-grid')?.scrollLeft ?? 0;
    const savedOrderScroll = this.hudEl.querySelector<HTMLElement>('.mobile-orders')?.scrollLeft ?? 0;
    this.prevDrawerName = snap.activeDrawer;

    this.hudEl.innerHTML = parts.join('');

    const nextDrawerEl = this.hudEl.querySelector<HTMLElement>('.drawer');
    if (nextDrawerEl && savedDrawerScroll > 0) nextDrawerEl.scrollTop = savedDrawerScroll;
    const nextIngEl = this.hudEl.querySelector<HTMLElement>('.ingredient-grid');
    if (nextIngEl && savedIngScroll > 0) nextIngEl.scrollLeft = savedIngScroll;
    const nextOrdersEl = this.hudEl.querySelector<HTMLElement>('.mobile-orders');
    if (nextOrdersEl && savedOrderScroll > 0) nextOrdersEl.scrollLeft = savedOrderScroll;

    if (snap.phase === 'story') {
      const host = document.getElementById('story-portrait-host');
      const sc = STORY_SCENES[snap.storyStep] ?? STORY_SCENES[0];
      if (host) {
        void this.storyPortrait.attachAndPlay(host, sc.speakerId, sc.audioUrl, snap.muted);
      }
    } else if (snap.activeDialogue) {
      const host = document.getElementById('npc-portrait-host');
      if (host) {
        void this.storyPortrait.attachAndPlay(
          host,
          snap.activeDialogue.speakerId,
          snap.activeDialogue.audioUrl ?? '',
          snap.muted,
          snap.activeDialogue.emotion ?? 'warm'
        );
      }
    }
    this.bindButtons();
  }

  private bindButtons(): void {
    this.hudEl.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      el.onpointerdown = (e) => e.stopPropagation();
      el.onclick = (e) => {
        e.stopPropagation();
        const action = el.dataset.action;
        const id = el.dataset.id ?? '';
        switch (action) {
          case 'start':
            this.engine.startGame();
            break;
          case 'next-day':
            this.engine.startNextDay();
            break;
          case 'next-story':
            this.engine.advanceStory();
            break;
          case 'skip-story':
            this.storyPortrait.stop();
            this.engine.skipStory();
            break;
          case 'replay-voice':
            this.storyPortrait.replayVoice();
            break;
          case 'drawer-recipes':
            this.engine.setDrawer('recipes');
            break;
          case 'go-home':
            this.engine.goHome();
            break;
          case 'visit-village':
            this.engine.visitVillage();
            break;
          case 'toggle-sprint':
            this.engine.toggleSprint();
            break;
          case 'spawn-delivery':
            this.engine.spawnVillageDelivery(true);
            break;
          case 'start-takraw':
            this.engine.startTakrawMiniGame();
            break;
          case 'ride-bike':
            this.engine.toggleRideMotorbike();
            break;
          case 'honk-bike':
            this.engine.honkMotorbike();
            break;
          case 'sell-saleng':
            this.engine.sellFromSaleng();
            break;
          case 'start-duel':
            this.engine.talkToVillager('chef_keng');
            break;
          case 'dlg-start-duel':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            this.engine.startRivalDuel();
            break;
          case 'dlg-talk':
            this.storyPortrait.stop();
            this.engine.talkToVillager(id as any);
            break;
          case 'dlg-gift':
            this.storyPortrait.stop();
            this.engine.giftDishToVillager(id);
            break;
          case 'dlg-massage':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            this.engine.startMassageMiniGame();
            break;
          case 'dlg-fishing':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            this.engine.startFishingMiniGame();
            break;
          case 'dlg-takraw':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            this.engine.startTakrawMiniGame();
            break;
          case 'dlg-bell':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            this.engine.ringTempleBell();
            break;
          case 'dlg-fireworks':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            this.engine.launchVillageFireworks();
            break;
          case 'dlg-open-home':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            this.engine.setDrawer('home');
            break;
          case 'hit-duel':
            this.engine.hitDuelPound();
            break;
          case 'close-duel':
            this.engine.closeRivalDuel();
            break;
          case 'buy-home-upg':
            this.engine.buyHomeUpgrade(id);
            break;
          case 'fireworks':
            this.engine.launchVillageFireworks();
            break;
          case 'return-shop':
            this.engine.returnToShop();
            break;
          case 'drawer-home':
            this.engine.setDrawer('home');
            break;
          case 'family-meal':
            this.engine.shareMealWithFamily();
            break;
          case 'family-support':
            this.engine.contributeFamilySupport();
            break;
          case 'family-rest':
            this.engine.restAtHome();
            break;
          case 'start-fishing':
            this.engine.startFishingMiniGame();
            break;
          case 'start-massage':
            this.engine.startMassageMiniGame();
            break;
          case 'hit-minigame':
            this.engine.hitMiniGameAction();
            break;
          case 'close-minigame':
            this.engine.closeMiniGame();
            break;
          case 'drawer-quests':
            this.engine.setDrawer('quests');
            break;
          case 'toggle-radio':
            this.engine.toggleRadio();
            break;
          case 'next-radio':
            this.engine.nextRadioStation();
            break;
          case 'harvest-garden':
            this.engine.harvestGarden();
            break;
          case 'open-quest':
            this.engine.openQuestDialogue(id);
            break;
          case 'deliver-quest':
            this.engine.deliverQuest(id);
            break;
          case 'claim-ach':
            this.engine.claimAchievement(id);
            break;
          case 'quick-order':
            this.engine.quickActOrder(Number(el.dataset.index ?? 0));
            break;
          case 'close-dialogue':
            this.storyPortrait.stop();
            this.engine.closeDialogue();
            break;
          case 'pay-expansion':
            this.engine.payExpansionFund(500);
            break;
          case 'learn-recipe':
            this.engine.learnRecipe(id as any);
            break;
          case 'pay-debt':
            this.engine.payFamilyDebt(300);
            break;
          case 'autofill-dish':
            this.engine.autoFillRecipe(id as any);
            break;
          case 'pick-tomsaep':
            this.engine.pickupStickyRice('tom_saep');
            break;
          case 'drawer-menu':
            this.engine.setDrawer('menu');
            break;
          case 'drawer-upgrades':
            this.engine.setDrawer('upgrades');
            break;
          case 'drawer-staff':
            this.engine.setDrawer('staff');
            break;
          case 'drawer-settings':
            this.engine.setDrawer('settings');
            break;
          case 'set-sound':
            this.engine.setMuted(id === 'off');
            this.storyPortrait.setMuted(id === 'off');
            break;
          case 'set-quality':
            if (id === 'low' || id === 'medium' || id === 'high') {
              this.engine.setGraphicsQuality(id);
            }
            break;
          case 'drawer-close':
            this.engine.setDrawer('none');
            break;
          case 'toggle-shop':
            this.engine.toggleShopOpen();
            break;
          case 'buy-shop-item':
            this.engine.buyShopItem(id);
            break;
          case 'context-act':
            this.engine.triggerContextAction();
            break;
          case 'cycle-view':
            this.engine.cycleViewPerspective();
            break;
          case 'toggle-fullscreen':
            this.toggleFullscreen();
            break;
          case 'install-app':
            void this.promptInstallApp();
            break;
          case 'cycle-mood':
            this.engine.cycleLightingMood();
            break;
          case 'toggle-mute':
            this.engine.toggleMute();
            break;
          case 'cam-overview':
            this.engine.setCameraMode('overview');
            break;
          case 'cam-mortar':
            this.engine.setCameraMode('mortar');
            break;
          case 'cam-grill':
            this.engine.setCameraMode('grill');
            break;
          case 'cam-laab':
            this.engine.openLaabStation();
            break;
          case 'add-laab-ing':
            this.engine.addLaabIngredient(id as any);
            break;
          case 'autofill-laab':
            this.engine.autoFillLaab();
            break;
          case 'toss-laab':
            this.engine.tossLaab();
            break;
          case 'plate-laab':
            this.engine.plateLaab();
            break;
          case 'reset-laab':
            this.engine.resetLaab();
            break;
          case 'pick-rice':
            this.engine.pickupStickyRice();
            break;
          case 'discard-tray':
            this.engine.discardCarriedSlot(Number(el.dataset.index ?? 0));
            break;
          case 'clear-tray':
            this.engine.clearTray();
            break;
          case 'park-dish':
            this.engine.parkCarriedDish();
            break;
          case 'retrieve-held':
            this.engine.retrieveHeldDish(el.dataset.index !== undefined ? Number(el.dataset.index) : undefined);
            break;
          case 'add-ing':
            this.engine.addIngredient(id as any);
            break;
          case 'autofill-thai':
            this.engine.autoFillRecipe('somtam_thai');
            break;
          case 'autofill-pu':
            this.engine.autoFillRecipe('somtam_puplara');
            break;
          case 'pound':
            this.engine.poundMortar();
            break;
          case 'plate':
            this.engine.plateMortar();
            break;
          case 'reset-mortar':
            this.engine.resetMortar();
            break;
          case 'select-grill':
            this.engine.selectGrillDish(id as any);
            break;
          case 'grill-slot':
            this.engine.interactGrillSlot(Number(el.dataset.index ?? 0));
            break;
          case 'buy-upgrade':
            this.engine.buyUpgrade(id);
            break;
          case 'hire-staff':
            this.engine.hireStaff(id as any);
            break;
        }
      };
    });
  }
}
