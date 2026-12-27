import * as THREE from 'three';
import { SoundEngine } from '../audio';
import {
  CharacterRig,
  CharacterStyleOptions,
  DECK_Y,
  GRILL_POS,
  IsanWorld,
  MORTAR_POS,
  STATION_STAND_POS,
  STEAMER_POS,
  TABLE_POSITIONS,
} from '../scene/IsanWorld';
import { resolveWorldCollisions, VENUE_NAMES, VENUE_POSITIONS } from '../scene/TownDistrict';
import {
  CameraMode,
  CarriedDish,
  DaySummary,
  DishId,
  GamePhase,
  GameSnapshot,
  GraphicsQuality,
  GrillSlotState,
  INGREDIENT_MAP,
  INGREDIENTS,
  INITIAL_SHOP_ITEMS,
  INITIAL_STAFF,
  INITIAL_UPGRADES,
  IngredientId,
  MortarState,
  OrderSnapshot,
  RECIPE_LEARN_BOOK,
  RECIPES,
  ShopItemDef,
  ShopVenueId,
  StaffDef,
  STORY_SCENES,
  ToastNotice,
  UpgradeDef,
  ViewPerspective,
} from '../types';

interface TableState {
  index: number;
  status: 'empty' | 'waiting' | 'eating' | 'dirty';
  order: OrderSnapshot | null;
  eatTimer: number;
  customerRig: CharacterRig | null;
  customerId: string | null;
}

export interface WorldLabelData {
  key: string;
  kind: 'order' | 'station' | 'dirty' | 'pop';
  x: number;
  y: number;
  visible: boolean;
  dishId?: DishId;
  patience?: number;
  label?: string;
  bad?: boolean;
  progress?: number;
}

interface FloatingPop {
  id: number;
  text: string;
  worldPos: THREE.Vector3;
  life: number;
  maxLife: number;
  bad: boolean;
}

export class GameEngine {
  readonly world: IsanWorld;
  readonly sound = new SoundEngine();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'overview';
  private viewPerspective: ViewPerspective = 'iso';
  private viewYaw = Math.PI; // decoupled camera yaw: Math.PI faces -Z (towards "ครัวอีสาน" counter)
  private orbitPitch = 0;
  private isPointerDown = false;
  private isDraggingView = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastDragX = 0;
  private lastDragY = 0;
  private activeDrawer: GameSnapshot['activeDrawer'] = 'none';
  private shopOpen = true;
  private freshnessBonus = 0;
  private tipBonusExtra = 0;
  private graphicsQuality: GraphicsQuality = 'high';
  private shopItems: ShopItemDef[] = INITIAL_SHOP_ITEMS.map((i) => ({ ...i }));
  private nearVenue: ShopVenueId | null = null;

  private cash = 180;
  private day = 1;
  private dayDuration = 115; // seconds per service day
  private dayTimer = 0;
  private moodOverride: number | null = null; // null = natural day-to-night cycle
  private rating = 4.6;
  private combo = 0;
  private servedToday = 0;
  private missedToday = 0;
  private revenueToday = 0;
  private tipsToday = 0;
  private spawnTimer = 2.0;

  private carried: CarriedDish[] = [];
  private mortar: MortarState = {
    ingredientsAdded: [],
    pounds: 0,
    targetPounds: 6,
    matchedRecipe: null,
    readyToPlate: false,
  };
  private grillSlots: GrillSlotState[] = [
    { index: 0, dishId: 'kai_yang', state: 'empty', progress: 0 },
    { index: 1, dishId: 'kai_yang', state: 'empty', progress: 0 },
    { index: 2, dishId: 'kai_yang', state: 'empty', progress: 0 },
    { index: 3, dishId: 'kai_yang', state: 'empty', progress: 0 },
  ];
  private unlockedDishes: DishId[] = ['somtam_thai', 'somtam_puplara', 'kai_yang', 'khao_niao'];
  private selectedGrillDish: DishId = 'kai_yang';
  private hasSave = false;
  private storyStep = 0;
  private debtPaid = 0;
  private readonly debtGoal = 1500;
  private debtCleared = false;

  private tables: TableState[] = TABLE_POSITIONS.map((_, idx) => ({
    index: idx,
    status: 'empty',
    order: null,
    eatTimer: 0,
    customerRig: null,
    customerId: null,
  }));

  private upgrades: UpgradeDef[] = INITIAL_UPGRADES.map((u) => ({ ...u }));
  private staff: StaffDef[] = INITIAL_STAFF.map((s) => ({ ...s }));
  private daySummary: DaySummary | null = null;
  private toast: ToastNotice | null = null;
  private toastTimer = 0;
  private nextId = 1;
  private loadProgress = 0;
  private ready = false;

  // Input & movement
  private keys = new Set<string>();
  private touchMoveX = 0; // -1..1 from virtual thumb joystick
  private touchMoveY = 0; // -1..1 (positive = forward away from camera)
  private hoveredIngredient: IngredientId | null = null;
  private pendingAction: (() => void) | null = null;
  private nearStation: GameSnapshot['nearStation'] = 'none';
  private nearTableIndex = -1;

  // Staff timers
  private kaewTimer = 0;
  private kaewTask: { kind: 'clear' | 'serve'; tableIndex: number } | null = null;
  private somchaiTimer = 0;
  private stuckTimer = 0;
  private floatingPops: FloatingPop[] = [];

  private disposed = false;
  private rafId = 0;
  private lastTs = 0;
  private emitTimer = 0;
  private labelTimer = 0;
  private onSnapshot: (snap: GameSnapshot) => void;
  private onWorldLabels: (labels: WorldLabelData[]) => void;

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: GameSnapshot) => void,
    onWorldLabels: (labels: WorldLabelData[]) => void
  ) {
    this.onSnapshot = onSnapshot;
    this.onWorldLabels = onWorldLabels;
    this.world = new IsanWorld(container);

    this.bindEvents();
    this.loadSettings();
    this.loadSaveState();
    this.world.setGraphicsQuality(this.graphicsQuality);
    this.init();
  }

  private static readonly SAVE_KEY = 'krua_isan_save_v1';
  private static readonly SETTINGS_KEY = 'krua_isan_settings_v1';

  private loadSettings(): void {
    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 820 || Boolean(window.matchMedia?.('(pointer: coarse)').matches));
    this.graphicsQuality = isMobile ? 'low' : 'high';
    try {
      const raw = localStorage.getItem(GameEngine.SETTINGS_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (typeof s.muted === 'boolean') this.sound.setMuted(s.muted);
      if (s.graphicsQuality === 'low' || s.graphicsQuality === 'medium' || s.graphicsQuality === 'high') {
        this.graphicsQuality = s.graphicsQuality;
      }
    } catch {
      // Ignore invalid settings cache
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(
        GameEngine.SETTINGS_KEY,
        JSON.stringify({
          muted: this.sound.isMuted(),
          graphicsQuality: this.graphicsQuality,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  private saveState(): void {
    try {
      const payload = {
        cash: this.cash,
        day: this.day,
        rating: this.rating,
        debtPaid: this.debtPaid,
        debtCleared: this.debtCleared,
        freshnessBonus: this.freshnessBonus,
        tipBonusExtra: this.tipBonusExtra,
        unlockedDishes: this.unlockedDishes,
        upgrades: this.upgrades.map((u) => ({ id: u.id, level: u.level, cost: u.cost })),
        staff: this.staff.map((s) => ({ id: s.id, hired: s.hired })),
        shopItems: this.shopItems.map((i) => ({ id: i.id, purchasedCount: i.purchasedCount, cost: i.cost })),
      };
      localStorage.setItem(GameEngine.SAVE_KEY, JSON.stringify(payload));
      this.hasSave = true;
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  private loadSaveState(): void {
    try {
      const raw = localStorage.getItem(GameEngine.SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.cash === 'number') this.cash = data.cash;
      if (typeof data.day === 'number') this.day = data.day;
      if (typeof data.rating === 'number') this.rating = data.rating;
      if (typeof data.debtPaid === 'number') this.debtPaid = data.debtPaid;
      if (typeof data.debtCleared === 'boolean') this.debtCleared = data.debtCleared;
      if (typeof data.freshnessBonus === 'number') this.freshnessBonus = data.freshnessBonus;
      if (typeof data.tipBonusExtra === 'number') this.tipBonusExtra = data.tipBonusExtra;
      if (Array.isArray(data.unlockedDishes)) this.unlockedDishes = data.unlockedDishes;
      if (Array.isArray(data.upgrades)) {
        for (const su of data.upgrades) {
          const u = this.upgrades.find((x) => x.id === su.id);
          if (u) {
            u.level = su.level ?? u.level;
            u.cost = su.cost ?? u.cost;
          }
        }
      }
      if (Array.isArray(data.staff)) {
        for (const ss of data.staff) {
          const s = this.staff.find((x) => x.id === ss.id);
          if (s) s.hired = !!ss.hired;
        }
      }
      if (Array.isArray(data.shopItems)) {
        for (const si of data.shopItems) {
          const it = this.shopItems.find((x) => x.id === si.id);
          if (it) {
            it.purchasedCount = si.purchasedCount ?? it.purchasedCount;
            it.cost = si.cost ?? it.cost;
          }
        }
      }
      this.hasSave = true;
    } catch {
      // Ignore corrupt save
    }
  }

  resetSaveAndStart(): void {
    localStorage.removeItem(GameEngine.SAVE_KEY);
    window.location.reload();
  }

  private async init(): Promise<void> {
    try {
      await this.world.loadAllAssets((p) => {
        this.loadProgress = p;
        this.emit();
      });
    } catch (err) {
      console.error('Asset load warning:', err);
    }
    this.ready = true;
    this.loadProgress = 1;
    // Apply loaded upgrades & hired staff visually right on boot!
    this.syncUpgradesVisual();
    for (const s of this.staff) {
      if (s.hired && !this.world.staffRigs.has(s.id)) {
        this.spawnStaffRig(s);
      }
    }
    this.world.updateAtmosphere(0.38);
    this.emit();
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private contextMenuHandler = (e: Event) => {
    e.preventDefault();
    this.clearAllInputs();
  };

  private blurOrHideHandler = () => {
    this.clearAllInputs();
  };

  /** Bulletproof reset preventing stuck WASD keys, stuck joystick, or stuck drag state */
  private clearAllInputs(): void {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.isPointerDown = false;
    this.isDraggingView = false;
    if (this.world?.renderer?.domElement) {
      this.world.renderer.domElement.style.cursor = 'default';
    }
  }

  private bindEvents(): void {
    const dom = this.world.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.blurOrHideHandler);
    window.addEventListener('blur', this.blurOrHideHandler);
    document.addEventListener('visibilitychange', this.blurOrHideHandler);
    dom.addEventListener('contextmenu', this.contextMenuHandler);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const dom = this.world.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.blurOrHideHandler);
    window.removeEventListener('blur', this.blurOrHideHandler);
    document.removeEventListener('visibilitychange', this.blurOrHideHandler);
    dom.removeEventListener('contextmenu', this.contextMenuHandler);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.world.dispose();
  }

  cycleViewPerspective(): void {
    this.sound.unlock();
    const order: ViewPerspective[] = ['iso', 'tp', 'fp', 'top'];
    const isCoarse =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 820 || Boolean(window.matchMedia?.('(pointer: coarse)').matches));
    const labels: Record<ViewPerspective, string> = {
      iso: 'มุมมองหน้าร้าน (มุมสูง 3/4)',
      tp: isCoarse ? 'มุมมองบุคคลที่ 3 — ปัดจอเพื่อหมุนกล้อง' : 'มุมมองบุคคลที่ 3 — ลากเมาส์หมุนกล้อง',
      fp: isCoarse ? 'มุมมองบุคคลที่ 1 — ปัดจอเพื่อหันมอง' : 'มุมมองบุคคลที่ 1 — ลากเมาส์หันมอง',
      top: 'มุมมองเบิร์ดอาย (มุมบน)',
    };
    if (this.cameraMode !== 'overview') {
      this.cameraMode = 'overview';
    }
    const idx = (order.indexOf(this.viewPerspective) + 1) % order.length;
    this.viewPerspective = order[idx];
    // Reset camera angle gently to look toward the kitchen counter (facing -Z) when entering TP/FP
    if (this.viewPerspective === 'tp' || this.viewPerspective === 'fp') {
      this.viewYaw = Math.PI;
      this.orbitPitch = this.viewPerspective === 'tp' ? -0.10 : -0.04;
    }
    this.showToast(labels[this.viewPerspective], 'gold');
    this.emit();
  }

  private syncUpgradesVisual(): void {
    this.world.applyUpgradesVisual(
      this.getUpgradeLevel('tables'),
      this.getUpgradeLevel('mortar_stone'),
      this.getUpgradeLevel('lanterns'),
      this.getUpgradeLevel('water_cooler'),
      this.getUpgradeLevel('fan_breeze'),
      this.getUpgradeLevel('table_craft')
    );
  }

  private getUpgradeLevel(id: string): number {
    return this.upgrades.find((u) => u.id === id)?.level ?? 0;
  }

  private isStaffHired(id: StaffDef['id']): boolean {
    return this.staff.find((s) => s.id === id)?.hired ?? false;
  }

  private maxGrillSlots(): number {
    return Math.min(4, 2 + this.getUpgradeLevel('grill_pro'));
  }

  private unlockedTableCount(): number {
    return Math.min(4, 2 + this.getUpgradeLevel('tables'));
  }

  startGame(): void {
    this.sound.unlock();
    if (!this.hasSave && this.day === 1) {
      this.storyStep = 0;
      this.phase = 'story';
      this.sound.playPlate();
      this.emit();
      return;
    }
    this.beginOpeningService();
  }

  advanceStory(): void {
    this.sound.unlock();
    this.sound.playIngredientDrop();
    if (this.storyStep < STORY_SCENES.length - 1) {
      this.storyStep += 1;
      this.emit();
    } else {
      this.beginOpeningService();
    }
  }

  skipStory(): void {
    this.sound.unlock();
    this.beginOpeningService();
  }

  private beginOpeningService(): void {
    this.phase = 'playing';
    this.cameraMode = 'overview';
    this.dayTimer = 0;
    this.spawnTimer = 1.6;
    this.sound.playServeSuccess();
    this.showToast('เปิดร้านครัวอีสานแล้ว — ช่วยกันสานต่อกิจการของพ่อ!', 'gold');
    this.spawnCustomer();
    this.emit();
  }

  learnRecipe(dishId: DishId): void {
    this.sound.unlock();
    if (this.unlockedDishes.includes(dishId)) return;
    const entry = RECIPE_LEARN_BOOK.find((r) => r.dishId === dishId);
    if (!entry) return;
    if (this.cash < entry.learnCost) {
      this.sound.playError();
      this.showToast('เงินสดยังไม่พอสำหรับฝึกทำสูตรนี้', 'terracotta');
      return;
    }
    this.cash -= entry.learnCost;
    this.unlockedDishes.push(dishId);
    this.sound.playUpgrade();
    this.showToast(`เรียนรู้สูตร "${RECIPES[dishId].nameTh}" สำเร็จ!`, 'green');
    this.saveState();
    this.emit();
  }

  payFamilyDebt(amount = 300): void {
    this.sound.unlock();
    if (this.debtCleared) return;
    const remaining = this.debtGoal - this.debtPaid;
    const pay = Math.min(remaining, Math.min(this.cash, amount));
    if (pay <= 0) {
      this.sound.playError();
      this.showToast('ยังไม่มีเงินสดพอส่งค่ารักษาและหนี้บ้าน', 'terracotta');
      return;
    }
    this.cash -= pay;
    this.debtPaid += pay;
    if (this.debtPaid >= this.debtGoal) {
      this.debtCleared = true;
      this.sound.playServeSuccess();
      this.showToast('ปลดหนี้ค่ารักษาให้พ่อครบหมดแล้ว! ครัวอีสานกลับมายืนหยัดได้อีกครั้ง', 'green');
    } else {
      this.sound.playUpgrade();
      this.showToast(`ส่งเงินปลดหนี้บ้าน +฿${pay} (คงเหลือ ฿${this.debtGoal - this.debtPaid})`, 'gold');
    }
    this.saveState();
    this.emit();
  }

  startNextDay(): void {
    this.sound.unlock();
    this.day += 1;
    this.phase = 'playing';
    this.cameraMode = 'overview';
    this.daySummary = null;
    this.dayTimer = 0;
    this.servedToday = 0;
    this.missedToday = 0;
    this.revenueToday = 0;
    this.tipsToday = 0;
    this.spawnTimer = 1.2;
    this.kaewTask = null;
    const kaew = this.world.staffRigs.get('kaew');
    if (kaew) kaew.target = null;
    this.clearAllTables();
    this.sound.playUpgrade();
    this.showToast(`เริ่มวันที่ ${this.day} ขอให้ขายดี`, 'gold');
    this.spawnCustomer();
    this.emit();
  }

  private clearAllTables(): void {
    for (const t of this.tables) {
      if (t.customerRig) {
        this.world.scene.remove(t.customerRig.root);
        t.customerRig = null;
      }
      t.status = 'empty';
      t.order = null;
      t.eatTimer = 0;
      const tv = this.world.tableVisuals[t.index];
      while (tv.dishGroup.children.length > 0) tv.dishGroup.remove(tv.dishGroup.children[0]);
      tv.dirtyGroup.visible = false;
    }
  }

  cycleLightingMood(): void {
    this.sound.unlock();
    if (this.moodOverride === null) {
      this.moodOverride = 0.08;
      this.showToast('แสงแดดบ่ายแก่ (Golden Afternoon)', 'gold');
    } else if (this.moodOverride < 0.3) {
      this.moodOverride = 0.52;
      this.showToast('แสงยามอัสดง (Amber Dusk)', 'gold');
    } else if (this.moodOverride < 0.7) {
      this.moodOverride = 0.92;
      this.showToast('บรรยากาศค่ำคืนไฟราว (Lantern Twilight)', 'gold');
    } else {
      this.moodOverride = null;
      this.showToast('กลับสู่การไล่แสงตามเวลาจริง', 'gold');
    }
    this.emit();
  }

  toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.saveSettings();
    this.emit();
  }

  setMuted(muted: boolean): void {
    this.sound.unlock();
    this.sound.setMuted(muted);
    this.saveSettings();
    this.emit();
  }

  setGraphicsQuality(q: GraphicsQuality): void {
    this.sound.unlock();
    this.graphicsQuality = q;
    this.world.setGraphicsQuality(q);
    this.saveSettings();
    const label = q === 'low' ? 'ประหยัด (ลื่นสุดสำหรับมือถือ)' : q === 'medium' ? 'สมดุล' : 'คมชัดสูงสุด';
    if (this.phase === 'playing') {
      this.showToast(`ปรับความละเอียดเป็น "${label}" แล้ว`, 'green');
    }
    this.emit();
  }

  setTouchMove(x: number, y: number): void {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  triggerContextAction(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.nearVenue) {
      this.activeDrawer = `shop_${this.nearVenue}` as GameSnapshot['activeDrawer'];
      this.emit();
    } else if (this.nearStation === 'mortar') {
      this.setCameraMode('mortar');
    } else if (this.nearStation === 'grill') {
      this.setCameraMode('grill');
    } else if (this.nearStation === 'steamer') {
      this.pickupStickyRice();
    } else if (this.nearStation === 'table' && this.nearTableIndex >= 0) {
      this.interactTable(this.nearTableIndex);
    }
  }

  setDrawer(drawer: GameSnapshot['activeDrawer']): void {
    this.sound.unlock();
    this.clearAllInputs();
    this.activeDrawer = this.activeDrawer === drawer ? 'none' : drawer;
    this.emit();
  }

  toggleShopOpen(): void {
    this.sound.unlock();
    this.shopOpen = !this.shopOpen;
    this.world.town.setShopOpenSign(this.shopOpen);
    this.sound.playPlate();
    this.showToast(
      this.shopOpen
        ? 'เปิดร้านแล้ว — ลูกค้าเริ่มเข้าร้านตามปกติ'
        : 'ปิดร้านชั่วคราว — เดินข้ามถนนไปช้อปปิ้งได้เลย',
      this.shopOpen ? 'green' : 'gold'
    );
    this.emit();
  }

  buyShopItem(itemId: string): void {
    this.sound.unlock();
    const item = this.shopItems.find((x) => x.id === itemId);
    if (!item) return;
    if (item.maxPurchases && item.purchasedCount >= item.maxPurchases) return;
    if (this.cash < item.cost) {
      this.sound.playError();
      this.showToast('เงินสดยังไม่พอสำหรับการซื้อสินค้านี้', 'terracotta');
      return;
    }

    if (item.kind === 'upgrade_ref' && item.upgradeRef) {
      const u = this.upgrades.find((x) => x.id === item.upgradeRef);
      if (u && u.level < u.maxLevel) {
        this.cash -= item.cost;
        item.purchasedCount += 1;
        item.cost = Math.round(item.cost * 1.45);
        u.level += 1;
        u.cost = Math.round(u.cost * 1.65);
        this.syncUpgradesVisual();
        this.sound.playUpgrade();
        this.showToast(`ซื้อ ${item.nameTh} สำเร็จ`, 'green');
        this.emit();
        return;
      }
      this.showToast('อุปกรณ์นี้ถูกอัพเกรดสูงสุดแล้ว', 'gold');
      return;
    }

    if (item.kind === 'unlock_dish' && item.unlockDish) {
      this.cash -= item.cost;
      item.purchasedCount += 1;
      if (!this.unlockedDishes.includes(item.unlockDish)) {
        this.unlockedDishes.push(item.unlockDish);
      }
      this.selectedGrillDish = item.unlockDish;
      this.sound.playUpgrade();
      this.showToast(`ปลดล็อกเมนูใหม่: ${RECIPES[item.unlockDish].nameTh}`, 'green');
      this.saveState();
      this.emit();
      return;
    }

    this.cash -= item.cost;
    item.purchasedCount += 1;
    item.cost = Math.round(item.cost * 1.4);
    if (item.kind === 'quality_boost') {
      this.freshnessBonus += 0.11;
    } else if (item.kind === 'tip_boost') {
      this.tipBonusExtra += 0.10;
    }
    this.sound.playUpgrade();
    this.showToast(`ซื้อ ${item.nameTh} สำเร็จ คุณภาพร้านเพิ่มขึ้นแล้ว`, 'green');
    this.saveState();
    this.emit();
  }

  selectGrillDish(dishId: DishId): void {
    this.sound.unlock();
    this.selectedGrillDish = dishId;
    this.emit();
  }

  setCameraMode(mode: CameraMode): void {
    this.sound.unlock();
    this.clearAllInputs();
    this.cameraMode = mode;
    if (mode !== 'overview') {
      this.activeDrawer = 'none';
      const target = STATION_STAND_POS[mode];
      this.world.chef.target = target.clone();
    }
    this.emit();
  }

  addIngredient(id: IngredientId): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.mortar.readyToPlate) {
      this.showToast('ส้มตำพร้อมเสิร์ฟแล้ว กดจัดจานก่อนเริ่มครกใหม่', 'gold');
      return;
    }
    if (!this.mortar.ingredientsAdded.includes(id)) {
      this.mortar.ingredientsAdded.push(id);
    }
    this.sound.playIngredientDrop();
    this.world.spawnIngredientIntoMortar(id);
    this.evaluateMortarRecipe();
    this.emit();
  }

  private evaluateMortarRecipe(): void {
    const set = new Set(this.mortar.ingredientsAdded);
    const has = (id: DishId) => this.unlockedDishes.includes(id) && RECIPES[id].ingredients!.every((k) => set.has(k));
    if (has('tam_sua')) {
      this.mortar.matchedRecipe = 'tam_sua';
    } else if (has('somtam_puplara')) {
      this.mortar.matchedRecipe = 'somtam_puplara';
    } else if (has('somtam_thai')) {
      this.mortar.matchedRecipe = 'somtam_thai';
    } else if (has('tam_taeng')) {
      this.mortar.matchedRecipe = 'tam_taeng';
    } else if (has('laab_moo')) {
      this.mortar.matchedRecipe = 'laab_moo';
    } else {
      this.mortar.matchedRecipe = null;
    }
  }

  autoFillRecipe(dishId: DishId): void {
    this.sound.unlock();
    if (this.mortar.readyToPlate) return;
    const req = RECIPES[dishId]?.ingredients;
    if (!req) return;
    const missing = req.filter((id) => !this.mortar.ingredientsAdded.includes(id));
    if (missing.length === 0) {
      this.showToast('ใส่วัตถุดิบครบแล้ว กดตำได้เลย', 'green');
      return;
    }
    missing.forEach((id, idx) => {
      setTimeout(() => {
        this.addIngredient(id);
      }, idx * 80);
    });
  }

  poundMortar(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.mortar.ingredientsAdded.length === 0) {
      this.showToast('ใส่วัตถุดิบลงครกก่อนเริ่มตำ', 'terracotta');
      this.sound.playError();
      return;
    }
    if (this.mortar.readyToPlate) {
      this.plateMortar();
      return;
    }
    const power = 1 + this.getUpgradeLevel('mortar_stone') * 0.45 + (this.isStaffHired('bua') ? 0.5 : 0);
    this.mortar.pounds = Math.min(this.mortar.targetPounds, this.mortar.pounds + power);
    this.sound.playMortarPound(0.95 + Math.random() * 0.15);
    this.world.triggerPestlePound();
    if (this.mortar.pounds >= this.mortar.targetPounds) {
      this.mortar.readyToPlate = true;
      this.showToast(
        this.mortar.matchedRecipe
          ? `${RECIPES[this.mortar.matchedRecipe].nameTh} ตำเสร็จแล้ว จัดจานได้เลย`
          : 'ตำเสร็จแล้ว แต่ส่วนผสมยังไม่ตรงสูตร',
        this.mortar.matchedRecipe ? 'green' : 'terracotta'
      );
    }
    this.emit();
  }

  resetMortar(): void {
    this.mortar = {
      ingredientsAdded: [],
      pounds: 0,
      targetPounds: 6,
      matchedRecipe: null,
      readyToPlate: false,
    };
    this.world.clearMortarVisual();
    this.emit();
  }

  plateMortar(): void {
    this.sound.unlock();
    if (!this.mortar.readyToPlate) return;
    if (!this.mortar.matchedRecipe) {
      this.sound.playError();
      this.showToast('ส่วนผสมยังไม่ครบตามสูตร ลองเติมให้ครบหรือล้างครก', 'terracotta');
      return;
    }
    if (this.carried.length >= 3) {
      this.sound.playError();
      this.showToast('ถาดเสิร์ฟเต็มแล้ว (สูงสุด 3 จาน) นำไปเสิร์ฟก่อน', 'terracotta');
      return;
    }
    const quality = 1.0 + this.getUpgradeLevel('mortar_stone') * 0.2 + (this.isStaffHired('bua') ? 0.15 : 0);
    const dishId = this.mortar.matchedRecipe;
    this.carried.push({ dishId, quality });
    this.syncChefTrayVisual();
    this.sound.playPlate();
    this.spawnPop(MORTAR_POS.clone().add(new THREE.Vector3(0, 0.45, 0)), `ได้${RECIPES[dishId].shortTh}`);
    this.resetMortar();
    // Cancel any leftover walk target so chef stays put after plating!
    this.world.chef.target = null;
    this.pendingAction = null;
    this.isPointerDown = false;
    this.isDraggingView = false;
    this.cameraMode = 'overview';
    this.emit();
  }

  interactGrillSlot(index: number): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (index >= this.maxGrillSlots()) {
      this.showToast('อัพเกรดเตาถ่านเพื่อเปิดช่องปิ้งเพิ่ม', 'gold');
      return;
    }
    const slot = this.grillSlots[index];
    if (slot.state === 'empty') {
      slot.dishId = this.selectedGrillDish;
      slot.state = 'cooking';
      slot.progress = 0;
      this.sound.playSizzle();
      this.showToast(`วาง${RECIPES[slot.dishId].shortTh}ลงเตาแล้ว คอยดูตอนสุกสีทอง`, 'gold');
    } else if (slot.state === 'perfect') {
      if (this.carried.length >= 3) {
        this.sound.playError();
        this.showToast('ถาดเสิร์ฟเต็มแล้ว นำไปเสิร์ฟก่อน', 'terracotta');
        return;
      }
      this.carried.push({ dishId: slot.dishId, quality: 1.15 });
      this.syncChefTrayVisual();
      slot.state = 'empty';
      slot.progress = 0;
      this.sound.playPlate();
      this.spawnPop(GRILL_POS.clone().add(new THREE.Vector3(0, 0.55, 0)), `ได้${RECIPES[slot.dishId].shortTh}`);
      this.world.chef.target = null;
      this.pendingAction = null;
      this.isPointerDown = false;
      this.isDraggingView = false;
      this.cameraMode = 'overview';
    } else if (slot.state === 'burnt') {
      slot.state = 'empty';
      slot.progress = 0;
      this.sound.playError();
      this.showToast('ทิ้งไม้ที่ไหม้แล้ว ลงไม้ใหม่ได้เลย', 'terracotta');
    } else {
      this.showToast('ไก่กำลังย่างอยู่ รอให้สุกหอมพอดี', 'gold');
    }
    this.emit();
  }

  pickupStickyRice(dishId: 'khao_niao' | 'tom_saep' = 'khao_niao'): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (dishId === 'tom_saep' && !this.unlockedDishes.includes('tom_saep')) {
      this.showToast('เปิดสมุดสูตรเพื่อเรียนรู้ "ต้มแซ่บ" ก่อน', 'gold');
      return;
    }
    if (this.carried.length >= 3) {
      this.sound.playError();
      this.showToast('ถาดเสิร์ฟเต็มแล้ว นำไปเสิร์ฟก่อน', 'terracotta');
      return;
    }
    this.carried.push({ dishId, quality: dishId === 'tom_saep' ? 1.15 : 1.0 });
    this.syncChefTrayVisual();
    this.sound.playPlate();
    this.spawnPop(STEAMER_POS.clone().add(new THREE.Vector3(0, 0.55, 0)), `ได้${RECIPES[dishId].shortTh}`);
    this.world.chef.target = null;
    this.pendingAction = null;
    this.isPointerDown = false;
    this.isDraggingView = false;
    this.cameraMode = 'overview';
    this.emit();
  }

  private interactTable(tableIndex: number): void {
    const t = this.tables[tableIndex];
    if (!this.world.tableVisuals[tableIndex].unlocked) return;

    if (t.status === 'dirty') {
      t.status = 'empty';
      this.world.tableVisuals[tableIndex].dirtyGroup.visible = false;
      this.sound.playPlate();
      this.spawnPop(TABLE_POSITIONS[tableIndex].clone().add(new THREE.Vector3(0, 1.2, 0)), 'เก็บโต๊ะเรียบร้อย');
      this.emit();
      return;
    }

    if (t.status === 'waiting' && t.order) {
      const idx = this.carried.findIndex((c) => c.dishId === t.order!.dishId);
      if (idx === -1) {
        this.sound.playError();
        this.showToast(`ลูกค้าต้องการ ${RECIPES[t.order.dishId].nameTh}`, 'terracotta');
        return;
      }
      const dish = this.carried.splice(idx, 1)[0];
      this.syncChefTrayVisual();
      this.completeOrder(t, dish.quality);
    }
  }

  private completeOrder(t: TableState, quality: number): void {
    if (!t.order) return;
    const recipe = RECIPES[t.order.dishId];
    const signBonus = 1 + this.getUpgradeLevel('signage') * 0.14;
    const tableCraftBonus = this.getUpgradeLevel('table_craft') * 0.12;
    const prepBonus = this.getUpgradeLevel('prep_station') * 0.10;
    const steamerBonus = recipe.category === 'steamer' ? this.getUpgradeLevel('steamer_pro') * 0.18 : 0;
    const price = Math.round(
      recipe.price * quality * (signBonus + tableCraftBonus + prepBonus + steamerBonus) * (1 + this.freshnessBonus)
    );
    const lanternTip = this.getUpgradeLevel('lanterns') * 0.10;
    const coolerTip = this.getUpgradeLevel('water_cooler') * 0.04;
    const buaTip = this.isStaffHired('bua') ? 0.25 : 0;
    const tipRatio = Math.max(0.05, t.order.patience * 0.35 + lanternTip + coolerTip + buaTip + this.tipBonusExtra);
    const tip = Math.round(price * tipRatio);

    this.cash += price + tip;
    this.revenueToday += price;
    this.tipsToday += tip;
    this.servedToday += 1;
    this.combo += 1;
    this.rating = Math.min(5.0, this.rating + 0.04);

    // Put plated dish on the table!
    const tv = this.world.tableVisuals[t.index];
    while (tv.dishGroup.children.length > 0) tv.dishGroup.remove(tv.dishGroup.children[0]);
    tv.dishGroup.add(this.world.createDishMesh(t.order.dishId));

    t.order.served = true;
    t.order = null;
    t.status = 'eating';
    t.eatTimer = 7.5 + Math.random() * 2.5;

    this.sound.playServeSuccess();
    this.spawnPop(TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0, 1.35, 0)), `+฿${price + tip}`);
    this.emit();
  }

  buyUpgrade(id: string): void {
    this.sound.unlock();
    const u = this.upgrades.find((x) => x.id === id);
    if (!u || u.level >= u.maxLevel) return;
    if (this.cash < u.cost) {
      this.sound.playError();
      this.showToast('เงินสดยังไม่พอสำหรับการอัพเกรดนี้', 'terracotta');
      return;
    }
    this.cash -= u.cost;
    u.level += 1;
    u.cost = Math.round(u.cost * 1.65);
    this.syncUpgradesVisual();
    this.sound.playUpgrade();
    this.showToast(`อัพเกรด ${u.nameTh} สำเร็จ`, 'green');
    this.saveState();
    this.emit();
  }

  private spawnStaffRig(s: StaffDef): void {
    const staffLook: Record<StaffDef['id'], { hairColor: string; opts: CharacterStyleOptions }> = {
      somchai: {
        hairColor: '#191412',
        opts: {
          hair: 'bandana',
          showApron: true,
          skinColor: '#c58f67',
          pantsColor: '#2c251f',
          sashVariant: 0,
          mustache: true,
          faceScale: [1.05, 0.98, 1.03],
          torsoWidth: 1.08,
          heightScale: 1.03,
        },
      },
      bua: {
        hairColor: '#36302e',
        opts: {
          hair: 'bun',
          showApron: true,
          skinColor: '#cf9b74',
          pantsColor: '#252930',
          sashVariant: 2,
          glasses: true,
          scarf: true,
          faceScale: [1.07, 0.95, 1.03],
          torsoWidth: 1.06,
          heightScale: 0.96,
        },
      },
      kaew: {
        hairColor: '#1b1411',
        opts: {
          hair: 'bob',
          showApron: true,
          skinColor: '#e4ba96',
          pantsColor: '#242830',
          sashVariant: 1,
          bag: true,
          faceScale: [0.95, 1.03, 0.97],
          torsoWidth: 0.94,
          heightScale: 0.97,
        },
      },
    };
    const look = staffLook[s.id];
    const rig = this.world.createCharacter(s.shirtColor, s.accentColor, look.hairColor, false, look.opts);
    if (s.id === 'somchai') rig.pos.set(-2.35, DECK_Y, -1.05);
    else if (s.id === 'bua') rig.pos.set(0.95, DECK_Y, -1.05);
    else rig.pos.set(0, DECK_Y, 1.9);
    rig.root.position.copy(rig.pos);
    this.world.scene.add(rig.root);
    this.world.staffRigs.set(s.id, rig);
  }

  hireStaff(id: StaffDef['id']): void {
    this.sound.unlock();
    const s = this.staff.find((x) => x.id === id);
    if (!s || s.hired) return;
    if (this.cash < s.hireCost) {
      this.sound.playError();
      this.showToast('เงินสดยังไม่พอสำหรับการจ้างพนักงาน', 'terracotta');
      return;
    }
    this.cash -= s.hireCost;
    s.hired = true;
    this.spawnStaffRig(s);
    this.sound.playUpgrade();
    this.showToast(`จ้าง${s.nameTh} (${s.roleTh}) เข้าทำงานแล้ว`, 'green');
    this.saveState();
    this.emit();
  }

  private syncChefTrayVisual(): void {
    const tray = this.world.chef.tray;
    tray.visible = this.carried.length > 0;
    this.world.chef.traySlots.forEach((slot, i) => {
      while (slot.children.length > 0) slot.remove(slot.children[0]);
      if (this.carried[i]) {
        slot.add(this.world.createDishMesh(this.carried[i].dishId));
      }
    });
  }

  private spawnCustomer(): void {
    const open = this.tables.filter((t) => t.status === 'empty' && t.index < this.unlockedTableCount());
    if (open.length === 0) return;
    const table = open[Math.floor(Math.random() * open.length)];

    // Menu pool includes any unlocked dishes from the Wet Market!
    const menu = this.unlockedDishes;
    const dishId = menu[Math.floor(Math.random() * menu.length)];
    const patienceBonus = this.getUpgradeLevel('lanterns') * 8 + this.getUpgradeLevel('water_cooler') * 7;
    const maxPatience = 46 + patienceBonus;

    const id = `ord_${this.nextId++}`;
    const shirts = ['#426378', '#8c4f3a', '#4d6b47', '#9e7c44', '#6b4f6b', '#525252', '#2f6d6a', '#a85a4c'];
    const skins = ['#e3b996', '#d6a57f', '#c7926b', '#deaf8a', '#b9825c'];
    const pants = ['#272c36', '#332922', '#262626', '#3d392e', '#1e2c38'];
    const hairs: ('short' | 'bun' | 'bob' | 'cap' | 'ngob')[] = ['short', 'bun', 'bob', 'cap', 'ngob'];
    const hairColors = ['#181310', '#2e1e16', '#3d2a1e', '#4c4947', '#1c1816'];
    const hatColors = ['#26456b', '#7a3428', '#33593a', '#524438'];
    const hairChoice = hairs[Math.floor(Math.random() * hairs.length)];
    const isShortLike = hairChoice === 'short' || hairChoice === 'cap' || hairChoice === 'ngob';
    const rig = this.world.createCharacter(
      shirts[Math.floor(Math.random() * shirts.length)],
      '#d9cbb8',
      hairColors[Math.floor(Math.random() * hairColors.length)],
      false,
      {
        hair: hairChoice,
        showApron: false,
        skinColor: skins[Math.floor(Math.random() * skins.length)],
        pantsColor: pants[Math.floor(Math.random() * pants.length)],
        heightScale: 0.93 + Math.random() * 0.12,
        glasses: Math.random() < 0.34,
        mustache: isShortLike && Math.random() < 0.36,
        bag: !isShortLike && Math.random() < 0.45,
        scarf: Math.random() < 0.18,
        hatColor: hatColors[Math.floor(Math.random() * hatColors.length)],
        faceScale: [0.94 + Math.random() * 0.14, 0.95 + Math.random() * 0.11, 0.95 + Math.random() * 0.10],
        torsoWidth: 0.92 + Math.random() * 0.17,
      }
    );
    rig.pos.set((Math.random() - 0.5) * 1.4, 0.0, 7.6);
    rig.root.position.copy(rig.pos);
    rig.target = this.world.tableVisuals[table.index].seatPositions[0].clone();
    this.world.scene.add(rig.root);

    table.status = 'waiting';
    table.customerRig = rig;
    table.customerId = id;
    table.order = {
      id,
      tableIndex: table.index,
      dishId,
      patience: 1.0,
      maxPatience,
      served: false,
    };
    this.emit();
  }

  private showToast(text: string, tone: ToastNotice['tone']): void {
    this.toast = { id: this.nextId++, text, tone };
    this.toastTimer = 2.6;
  }

  private spawnPop(worldPos: THREE.Vector3, text: string, bad = false): void {
    this.floatingPops.push({ id: this.nextId++, text, worldPos, life: 0, maxLife: 1.15, bad });
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.isPointerDown && this.cameraMode === 'overview' && (this.viewPerspective === 'fp' || this.viewPerspective === 'tp')) {
      const dist = Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY);
      if (dist > 6) this.isDraggingView = true;
      if (this.isDraggingView) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        // Drag right -> look right; drag up -> look up (crisp responsive FPS/TPS feel)
        this.viewYaw -= dx * 0.0072;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch - dy * 0.0052, -0.55, 0.48);
        this.world.renderer.domElement.style.cursor = 'grabbing';
        return;
      }
    }

    const rect = this.world.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (this.cameraMode === 'mortar' && this.phase === 'playing') {
      this.raycaster.setFromCamera(this.pointer, this.world.camera);
      const targets: THREE.Object3D[] = [];
      this.world.ingredientBowls.forEach((b) => targets.push(b.group));
      const hits = this.raycaster.intersectObjects(targets, true);
      const ing = hits[0]?.object?.userData?.ingredientId as IngredientId | undefined;
      this.hoveredIngredient = ing ?? null;
      this.world.setHoveredIngredient(this.hoveredIngredient);
      this.world.renderer.domElement.style.cursor = ing ? 'pointer' : 'default';
    } else if (this.hoveredIngredient) {
      this.hoveredIngredient = null;
      this.world.setHoveredIngredient(null);
      this.world.renderer.domElement.style.cursor = 'default';
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const startedOnCanvas = this.isPointerDown;
    const wasDragging = this.isDraggingView;
    this.isPointerDown = false;
    this.isDraggingView = false;
    this.world.renderer.domElement.style.cursor = 'default';
    // Ignore pointerup events that originated from UI buttons (prevents accidental walk to right table!)
    if (!startedOnCanvas || wasDragging || e.button === 2) return;
    if (this.phase === 'playing' && this.cameraMode === 'overview' && (this.viewPerspective === 'fp' || this.viewPerspective === 'tp')) {
      this.processWorldClick(e.clientX, e.clientY);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.sound.unlock();

    // In 1st/3rd person, either right-drag OR left-drag (>6px) smoothly orbits the view!
    if (this.cameraMode === 'overview' && (this.viewPerspective === 'fp' || this.viewPerspective === 'tp')) {
      this.isPointerDown = true;
      this.isDraggingView = e.button === 2;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      return;
    }

    this.processWorldClick(e.clientX, e.clientY);
  };

  private processWorldClick(clientX: number, clientY: number): void {
    const rect = this.world.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.world.camera);

    // Mortar close-up interaction: click ingredient bowl or mortar to pound!
    if (this.cameraMode === 'mortar') {
      const bowlTargets: THREE.Object3D[] = [];
      this.world.ingredientBowls.forEach((b) => bowlTargets.push(b.group));
      const ingHit = this.raycaster.intersectObjects(bowlTargets, true)[0];
      if (ingHit?.object?.userData?.ingredientId) {
        this.addIngredient(ingHit.object.userData.ingredientId as IngredientId);
        return;
      }
      const mHit = this.raycaster.intersectObject(this.world.mortarHitbox, false)[0];
      if (mHit) {
        this.poundMortar();
      }
      return;
    }

    // Check station click
    const stHits = this.raycaster.intersectObjects(
      this.world.stationHitboxes.map((s) => s.mesh),
      false
    );
    if (stHits.length > 0) {
      const kind = stHits[0].object.userData.station as 'mortar' | 'grill' | 'steamer';
      const stand = STATION_STAND_POS[kind].clone();
      this.world.chef.target = stand;
      this.pendingAction = () => {
        if (kind === 'steamer') this.pickupStickyRice();
        else this.setCameraMode(kind);
      };
      return;
    }

    // Check dining table click
    const tableGroups = this.world.tableVisuals.filter((t) => t.unlocked).map((t) => t.group);
    const tHits = this.raycaster.intersectObjects(tableGroups, true);
    if (tHits.length > 0) {
      let obj: THREE.Object3D | null = tHits[0].object;
      while (obj && obj.parent !== this.world.scene) obj = obj.parent;
      const tIdx = this.world.tableVisuals.findIndex((tv) => tv.group === obj);
      if (tIdx >= 0) {
        const dest = TABLE_POSITIONS[tIdx].clone().add(new THREE.Vector3(tIdx % 2 === 0 ? 1.18 : -1.18, 0, 0));
        this.world.chef.target = dest;
        this.pendingAction = () => this.interactTable(tIdx);
        return;
      }
    }

    // Check town commercial building click ONLY when outside that venue (inside, clicking walks around aisles!)
    if (!this.nearVenue) {
      const venueHits = this.raycaster.intersectObjects(
        this.world.town.venueHitboxes.map((v) => v.mesh),
        false
      );
      if (venueHits.length > 0) {
        const venue = venueHits[0].object.userData.venue as ShopVenueId;
        const dest = VENUE_POSITIONS[venue].clone();
        this.world.chef.target = dest;
        this.pendingAction = () => {
          this.activeDrawer = `shop_${venue}` as GameSnapshot['activeDrawer'];
          this.emit();
        };
        return;
      }
    }

    // Walk to restaurant deck OR outside sidewalk/road/plaza/market/supermarket interiors!
    const floorHit = this.raycaster.intersectObjects([this.world.floorMesh, this.world.town.walkPlane], false)[0];
    if (floorHit) {
      this.pendingAction = null;
      const clampedX = THREE.MathUtils.clamp(floorHit.point.x, -23.0, 23.0);
      const clampedZ = THREE.MathUtils.clamp(floorHit.point.z, -1.15, 33.2);
      const safe = resolveWorldCollisions(clampedX, clampedZ, this.unlockedTableCount());
      this.world.chef.target = new THREE.Vector3(safe.x, this.world.groundYAt(safe.x, safe.z), safe.z);
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    // Ignore typing inside any input/textarea if ever present
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space') {
      e.preventDefault();
    }

    this.keys.add(e.code);
    if (this.phase !== 'playing') return;

    if (e.code === 'KeyV' && !e.repeat) {
      this.cycleViewPerspective();
      return;
    }

    if (e.code === 'Escape' && !e.repeat) {
      this.clearAllInputs();
      if (this.activeDrawer !== 'none') this.activeDrawer = 'none';
      else if (this.cameraMode !== 'overview') this.cameraMode = 'overview';
      this.emit();
      return;
    }

    if (this.cameraMode === 'mortar') {
      if (e.code === 'Space' && !e.repeat) {
        this.poundMortar();
        return;
      }
      if (!e.repeat) {
        const key = e.key.toUpperCase();
        const ing = INGREDIENTS.find((i) => i.keyHint === key);
        if (ing) {
          this.addIngredient(ing.id);
          return;
        }
        if (e.code === 'Enter' && this.mortar.readyToPlate) {
          this.plateMortar();
          return;
        }
      }
    }

    if (e.code === 'KeyE' && !e.repeat) {
      this.triggerContextAction();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    // Safety: also clear matching directional key if OS remapped code during IME switch
    const k = e.key.toLowerCase();
    if (k === 'w') this.keys.delete('KeyW');
    if (k === 'a') this.keys.delete('KeyA');
    if (k === 's') this.keys.delete('KeyS');
    if (k === 'd') this.keys.delete('KeyD');
  };

  private updateCharacter(rig: CharacterRig, dt: number, speed = 3.2): boolean {
    if (!rig.target) {
      rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, 0.2);
      rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, 0.2);
      if (!rig.tray.visible) {
        rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0, 0.2);
        rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0, 0.2);
      } else {
        rig.leftArm.rotation.x = -0.85;
        rig.rightArm.rotation.x = -0.85;
      }
      rig.body.position.y = THREE.MathUtils.lerp(rig.body.position.y, rig.baseBodyY + Math.sin(performance.now() * 0.003) * 0.01, 0.2);
      return true;
    }

    const dx = rig.target.x - rig.pos.x;
    const dz = rig.target.z - rig.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.14) {
      rig.pos.copy(rig.target);
      rig.root.position.copy(rig.pos);
      rig.target = null;
      if (rig === this.world.chef) this.stuckTimer = 0;
      return true;
    }
    const prevX = rig.pos.x;
    const prevZ = rig.pos.z;
    const step = Math.min(dist, speed * dt);
    let nx = rig.pos.x + (dx / dist) * step;
    let nz = rig.pos.z + (dz / dist) * step;
    // Apply solid wall/building/stall collision ONLY to chef player (so staff & seated guests remain smooth)
    if (rig === this.world.chef) {
      const resolved = resolveWorldCollisions(nx, nz, this.unlockedTableCount());
      nx = resolved.x;
      nz = resolved.z;
      const moved = Math.hypot(nx - prevX, nz - prevZ);
      if (moved < step * 0.18) {
        this.stuckTimer += dt;
        if (this.stuckTimer > 0.25) {
          rig.target = null;
          this.pendingAction = null;
          this.stuckTimer = 0;
          return false;
        }
      } else {
        this.stuckTimer = 0;
      }
    }
    rig.pos.x = nx;
    rig.pos.z = nz;
    rig.pos.y = THREE.MathUtils.lerp(rig.pos.y, rig.target.y, 0.20);
    rig.root.position.copy(rig.pos);

    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - rig.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    rig.facing += diff * Math.min(1, dt * 12);
    rig.root.rotation.y = rig.facing;

    rig.walkPhase += dt * 11;
    const swing = Math.sin(rig.walkPhase) * 0.55;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    if (!rig.tray.visible) {
      rig.leftArm.rotation.x = -swing * 0.7;
      rig.rightArm.rotation.x = swing * 0.7;
    } else {
      rig.leftArm.rotation.x = -0.85;
      rig.rightArm.rotation.x = -0.85;
    }
    rig.body.position.y = rig.baseBodyY + Math.abs(Math.cos(rig.walkPhase)) * 0.036;
    return false;
  }

  private updateGrill(dt: number): void {
    const speed = 1 + this.getUpgradeLevel('grill_pro') * 0.3;
    for (const slot of this.grillSlots) {
      const vis = this.world.skewerVisuals[slot.index];
      if (!vis) continue;
      if (slot.state === 'empty') {
        vis.group.visible = false;
        continue;
      }
      vis.group.visible = true;
      const cookTime = RECIPES[slot.dishId]?.grillTime ?? 10.5;
      slot.progress = Math.min(1.0, slot.progress + (dt * speed) / cookTime);
      if (slot.progress >= 0.94) slot.state = 'burnt';
      else if (slot.progress >= 0.58) slot.state = 'perfect';
      else slot.state = 'cooking';

      // Dynamic roasting color per dish type: pale raw → golden glazed amber → dark burnt charcoal
      const rawHex = slot.dishId === 'sua_rong_hai' ? '#9e3b32' : slot.dishId === 'luk_chin' ? '#f0e2c8' : '#e8bfb0';
      const doneHex = slot.dishId === 'sua_rong_hai' ? '#5e2316' : slot.dishId === 'luk_chin' ? '#d49a52' : '#b85c20';
      if (slot.progress < 0.62) {
        vis.meatMat.color.set(rawHex).lerp(new THREE.Color(doneHex), slot.progress / 0.62);
      } else if (slot.progress < 0.94) {
        vis.meatMat.color.set(doneHex).lerp(new THREE.Color('#6b2d10'), (slot.progress - 0.62) / 0.32);
      } else {
        vis.meatMat.color.set('#2a1d17');
      }
    }
  }

  private updateStaffAI(dt: number): void {
    // Uncle Somchai: tends charcoal grill automatically for ALL grillable dishes!
    if (this.isStaffHired('somchai')) {
      this.somchaiTimer += dt;
      if (this.somchaiTimer > 1.2) {
        this.somchaiTimer = 0;
        const maxS = this.maxGrillSlots();
        const grillNeeded = this.tables.find(
          (t) =>
            t.status === 'waiting' &&
            t.order &&
            RECIPES[t.order.dishId].category === 'grill' &&
            !this.grillSlots.some((s) => s.state !== 'empty' && s.dishId === t.order!.dishId)
        );
        const emptySlot = this.grillSlots.find((s) => s.index < maxS && s.state === 'empty');
        if (grillNeeded?.order && emptySlot) {
          emptySlot.dishId = grillNeeded.order.dishId;
          emptySlot.state = 'cooking';
          emptySlot.progress = 0;
        }
        // Keep perfect skewers warm (prevent burning!)
        for (const s of this.grillSlots) {
          if (s.state === 'perfect' && s.progress > 0.80) {
            s.progress = 0.66;
          }
        }
      }
    }

    // Nong Kaew: deterministic arrival-based table clearing & sticky rice delivery (zero race-condition timeouts!)
    const kaew = this.world.staffRigs.get('kaew');
    if (kaew && this.isStaffHired('kaew')) {
      const arrived = this.updateCharacter(kaew, dt, 2.75);
      if (arrived && this.kaewTask) {
        const t = this.tables[this.kaewTask.tableIndex];
        if (t && this.kaewTask.kind === 'clear' && t.status === 'dirty') {
          t.status = 'empty';
          this.world.tableVisuals[t.index].dirtyGroup.visible = false;
          this.spawnPop(TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0, 1.2, 0)), 'น้องแก้วเก็บโต๊ะ');
        } else if (t && this.kaewTask.kind === 'serve' && t.status === 'waiting' && t.order?.dishId === 'khao_niao') {
          this.completeOrder(t, 1.0);
        }
        this.kaewTask = null;
      }

      if (!this.kaewTask && !kaew.target) {
        this.kaewTimer += dt;
        if (this.kaewTimer > 1.8) {
          this.kaewTimer = 0;
          const dirty = this.tables.find((t) => t.status === 'dirty');
          if (dirty) {
            this.kaewTask = { kind: 'clear', tableIndex: dirty.index };
            kaew.target = TABLE_POSITIONS[dirty.index].clone().add(new THREE.Vector3(dirty.index % 2 === 0 ? 1.15 : -1.15, 0, 0));
            return;
          }
          const riceWait = this.tables.find((t) => t.status === 'waiting' && t.order?.dishId === 'khao_niao');
          if (riceWait) {
            this.kaewTask = { kind: 'serve', tableIndex: riceWait.index };
            kaew.target = TABLE_POSITIONS[riceWait.index].clone().add(new THREE.Vector3(riceWait.index % 2 === 0 ? 1.15 : -1.15, 0, 0));
          }
        }
      }
    }
  }

  private endDay(): void {
    this.phase = 'day_summary';
    this.cameraMode = 'overview';
    this.activeDrawer = 'none';
    const wages = this.staff.filter((s) => s.hired).reduce((acc, s) => acc + s.wagePerDay, 0);
    this.cash = Math.max(0, this.cash - wages);
    this.daySummary = {
      day: this.day,
      servedCount: this.servedToday,
      missedCount: this.missedToday,
      revenue: this.revenueToday,
      tips: this.tipsToday,
      wages,
      netProfit: this.revenueToday + this.tipsToday - wages,
      rating: this.rating,
    };
    this.sound.playServeSuccess();
    this.saveState();
    this.emit();
  }

  private updateProximity(): void {
    const p = this.world.chef.pos;
    // Detect full interior footprint of all 3 shops + entrance proximity!
    this.nearVenue = null;
    if (p.x >= -21.2 && p.x <= -8.0 && p.z >= 17.4 && p.z <= 31.2) {
      this.nearVenue = 'supermarket';
    } else if (p.x >= -6.4 && p.x <= 3.6 && p.z >= 17.4 && p.z <= 29.8) {
      this.nearVenue = 'electronics';
    } else if (p.x >= 5.4 && p.x <= 24.2 && p.z >= 17.6 && p.z <= 34.4) {
      this.nearVenue = 'market';
    } else {
      for (const vId of ['supermarket', 'electronics', 'market'] as ShopVenueId[]) {
        if (p.distanceTo(VENUE_POSITIONS[vId]) < 3.6) {
          this.nearVenue = vId;
          break;
        }
      }
    }
    if (p.distanceTo(STATION_STAND_POS.mortar) < 0.85) this.nearStation = 'mortar';
    else if (p.distanceTo(STATION_STAND_POS.grill) < 0.85) this.nearStation = 'grill';
    else if (p.distanceTo(STATION_STAND_POS.steamer) < 0.85) this.nearStation = 'steamer';
    else {
      let found = -1;
      for (const t of this.tables) {
        if (!this.world.tableVisuals[t.index].unlocked) continue;
        if (p.distanceTo(TABLE_POSITIONS[t.index]) < 1.75 && (t.status === 'waiting' || t.status === 'dirty')) {
          found = t.index;
          break;
        }
      }
      this.nearStation = found >= 0 ? 'table' : 'none';
      this.nearTableIndex = found;
    }
  }

  private emit(): void {
    const orders = this.tables
      .filter((t) => t.status === 'waiting' && t.order)
      .map((t) => ({ ...t.order! }));

    this.onSnapshot({
      phase: this.phase,
      cameraMode: this.cameraMode,
      viewPerspective: this.viewPerspective,
      cash: this.cash,
      day: this.day,
      timeOfDay: this.phase === 'title' ? 0.42 : (this.moodOverride ?? THREE.MathUtils.clamp(this.dayTimer / this.dayDuration, 0, 1)),
      dayProgress: THREE.MathUtils.clamp(1 - this.dayTimer / this.dayDuration, 0, 1),
      rating: this.rating,
      combo: this.combo,
      servedToday: this.servedToday,
      orders,
      carried: this.carried.map((c) => ({ ...c })),
      mortar: {
        ...this.mortar,
        ingredientsAdded: [...this.mortar.ingredientsAdded],
      },
      grillSlots: this.grillSlots.map((s) => ({ ...s })),
      upgrades: this.upgrades.map((u) => ({ ...u })),
      staff: this.staff.map((s) => ({ ...s })),
      activeDrawer: this.activeDrawer,
      storyStep: this.storyStep,
      debtPaid: this.debtPaid,
      debtGoal: this.debtGoal,
      debtCleared: this.debtCleared,
      shopOpen: this.shopOpen,
      freshnessBonus: this.freshnessBonus,
      shopItems: this.shopItems.map((i) => ({ ...i })),
      unlockedDishes: [...this.unlockedDishes],
      selectedGrillDish: this.selectedGrillDish,
      hasSave: this.hasSave,
      nearVenue: this.nearVenue,
      muted: this.sound.isMuted(),
      graphicsQuality: this.graphicsQuality,
      nearStation: this.nearStation,
      nearTableIndex: this.nearTableIndex,
      daySummary: this.daySummary,
      toast: this.toast,
      loadProgress: this.loadProgress,
      ready: this.ready,
    });
  }

  private pushWorldLabels(): void {
    if (this.phase !== 'playing' || this.cameraMode !== 'overview') {
      this.onWorldLabels([]);
      return;
    }
    const labels: WorldLabelData[] = [];

    // Station concise markers ONLY when near/inside the restaurant (avoid sky clutter across the street!)
    if (this.world.chef.pos.z < 6.5) {
      const stations: [string, THREE.Vector3, string][] = [
        ['st_mortar', MORTAR_POS.clone().add(new THREE.Vector3(0, 0.44, 0.25)), 'ครกส้มตำ'],
        ['st_grill', GRILL_POS.clone().add(new THREE.Vector3(0, 0.56, 0.2)), 'เตาปิ้งย่าง'],
        ['st_steamer', STEAMER_POS.clone().add(new THREE.Vector3(0, 0.62, 0.2)), 'ข้าวเหนียว'],
      ];
      for (const [key, pos, label] of stations) {
        const p = this.world.projectToScreen(pos);
        labels.push({ key, kind: 'station', label, ...p });
      }
    }

    // Active customer orders & dirty table tags
    for (const t of this.tables) {
      if (!this.world.tableVisuals[t.index].unlocked) continue;
      if (t.status === 'waiting' && t.order) {
        const p = this.world.projectToScreen(TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0.0, 1.38, 0.45)));
        labels.push({
          key: t.order.id,
          kind: 'order',
          dishId: t.order.dishId,
          patience: t.order.patience,
          ...p,
        });
      } else if (t.status === 'dirty') {
        const p = this.world.projectToScreen(TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0, 1.15, 0)));
        labels.push({ key: `dirty_${t.index}`, kind: 'dirty', label: 'เก็บจาน', ...p });
      }
    }

    // Outside shop labels only when approaching from outside (hide once inside so stalls stay clean!)
    if (this.world.chef.pos.z > 2.2 && this.world.chef.pos.z < 18.2) {
      for (const vId of ['supermarket', 'electronics', 'market'] as ShopVenueId[]) {
        const p = this.world.projectToScreen(VENUE_POSITIONS[vId].clone().add(new THREE.Vector3(0, 3.2, 2.2)));
        labels.push({ key: `venue_${vId}`, kind: 'station', label: VENUE_NAMES[vId], ...p });
      }
    }

    // Floating cash & feedback pops
    for (const pop of this.floatingPops) {
      const p = this.world.projectToScreen(pop.worldPos);
      labels.push({
        key: `pop_${pop.id}`,
        kind: 'pop',
        label: pop.text,
        bad: pop.bad,
        progress: pop.life / pop.maxLife,
        ...p,
      });
    }

    this.onWorldLabels(labels);
  }

  private loop = (ts: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toast = null;
        this.emit();
      }
    }

    for (let i = this.floatingPops.length - 1; i >= 0; i--) {
      const fp = this.floatingPops[i];
      fp.life += dt;
      fp.worldPos.y += dt * 0.42;
      if (fp.life >= fp.maxLife) this.floatingPops.splice(i, 1);
    }

    if (this.phase === 'title') {
      this.world.setCameraMode('overview', true);
      this.world.updateAtmosphere(0.42 + Math.sin(ts * 0.00018) * 0.14);
      this.world.update(dt);
      return;
    }

    if (this.phase === 'playing') {
      this.dayTimer += dt;
      const tod = this.moodOverride ?? THREE.MathUtils.clamp(this.dayTimer / this.dayDuration, 0, 1);
      this.world.updateAtmosphere(tod);

      // Universal Camera-Relative Keyboard + Analog Touch Joystick Movement!
      // Pause manual walking cleanly whenever a drawer/shop sheet is open
      if (this.cameraMode === 'overview' && this.activeDrawer === 'none') {
        let forwardInput = this.touchMoveY;
        let rightInput = this.touchMoveX;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forwardInput += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forwardInput -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rightInput += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rightInput -= 1;

        const inputMag = Math.min(1, Math.hypot(forwardInput, rightInput));
        if (inputMag > 0.08) {
          this.pendingAction = null;
          this.world.chef.target = null;
          const speed = 3.85 * inputMag;

          // Project active camera's exact forward & right vectors onto the XZ floor plane
          const camDir = new THREE.Vector3();
          this.world.camera.getWorldDirection(camDir);
          camDir.y = 0;
          if (camDir.lengthSq() < 1e-4) camDir.set(0, 0, -1);
          camDir.normalize();
          const camRight = new THREE.Vector3().crossVectors(camDir, THREE.Object3D.DEFAULT_UP).normalize();

          const move = new THREE.Vector3()
            .addScaledVector(camDir, forwardInput)
            .addScaledVector(camRight, rightInput);
          if (move.lengthSq() > 0) move.normalize();

          const rawX = THREE.MathUtils.clamp(this.world.chef.pos.x + move.x * speed * dt, -23.0, 23.0);
          const rawZ = THREE.MathUtils.clamp(this.world.chef.pos.z + move.z * speed * dt, -1.15, 33.2);
          const resolved = resolveWorldCollisions(rawX, rawZ, this.unlockedTableCount());
          this.world.chef.pos.x = resolved.x;
          this.world.chef.pos.z = resolved.z;
          this.world.chef.pos.y = THREE.MathUtils.lerp(
            this.world.chef.pos.y,
            this.world.groundYAt(this.world.chef.pos.x, this.world.chef.pos.z),
            0.22
          );
          this.world.chef.root.position.copy(this.world.chef.pos);

          // Smoothly turn chef toward movement direction in TP/ISO/TOP (camera stays steady!)
          if (this.viewPerspective !== 'fp') {
            const targetYaw = Math.atan2(move.x, move.z);
            let diff = targetYaw - this.world.chef.facing;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            this.world.chef.facing += diff * Math.min(1, dt * 14);
            this.world.chef.root.rotation.y = this.world.chef.facing;
          } else {
            this.world.chef.facing = this.viewYaw;
            this.world.chef.root.rotation.y = this.viewYaw;
          }

          this.world.chef.walkPhase += dt * 12;
          const sw = Math.sin(this.world.chef.walkPhase) * 0.55;
          this.world.chef.leftLeg.rotation.x = sw;
          this.world.chef.rightLeg.rotation.x = -sw;
          if (!this.world.chef.tray.visible) {
            this.world.chef.leftArm.rotation.x = -sw * 0.7;
            this.world.chef.rightArm.rotation.x = sw * 0.7;
          } else {
            this.world.chef.leftArm.rotation.x = -0.85;
            this.world.chef.rightArm.rotation.x = -0.85;
          }
          this.world.chef.body.position.y = this.world.chef.baseBodyY + Math.abs(Math.cos(this.world.chef.walkPhase)) * 0.036;
        }
      }

      const arrived = this.updateCharacter(this.world.chef, dt, 3.85);
      if (arrived && this.pendingAction) {
        const fn = this.pendingAction;
        this.pendingAction = null;
        fn();
      }

      this.updateProximity();
      this.updateGrill(dt);
      this.updateStaffAI(dt);

      // Customer spawner (pauses cleanly when player closes shop to go shopping!)
      if (this.shopOpen) {
        const spawnInterval = Math.max(
          4.2,
          10.5 - this.getUpgradeLevel('signage') * 1.4 - this.getUpgradeLevel('fan_breeze') * 0.6 - this.day * 0.45
        );
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = spawnInterval;
          this.spawnCustomer();
        }
      }

      // Update seated customers & patience (slowed cleanly by Water Cooler, Fan & Table Comfort!)
      const patienceDrainMult = Math.max(
        0.30,
        1 -
          this.getUpgradeLevel('water_cooler') * 0.16 -
          this.getUpgradeLevel('fan_breeze') * 0.12 -
          this.getUpgradeLevel('table_craft') * 0.08
      );
      for (const t of this.tables) {
        if (t.customerRig) {
          const seated = this.updateCharacter(t.customerRig, dt, 2.2);
          if (seated) {
            // Smoothly seat customer facing the dining table! (CharBody baseBodyY = 0.88m)
            t.customerRig.root.rotation.y = THREE.MathUtils.lerp(t.customerRig.root.rotation.y, Math.PI, 0.14);
            t.customerRig.body.position.y = THREE.MathUtils.lerp(t.customerRig.body.position.y, t.customerRig.baseBodyY - 0.24, 0.16);
            t.customerRig.leftLeg.rotation.x = THREE.MathUtils.lerp(t.customerRig.leftLeg.rotation.x, -1.35, 0.18);
            t.customerRig.rightLeg.rotation.x = THREE.MathUtils.lerp(t.customerRig.rightLeg.rotation.x, -1.35, 0.18);
          }
        }
        if (t.status === 'waiting' && t.order) {
          t.order.patience = Math.max(0, t.order.patience - (dt * patienceDrainMult) / t.order.maxPatience);
          if (t.order.patience <= 0) {
            this.missedToday += 1;
            this.combo = 0;
            this.rating = Math.max(2.0, this.rating - 0.14);
            this.spawnPop(TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0, 1.4, 0)), 'รอนานเกินไป', true);
            this.sound.playError();
            if (t.customerRig) {
              this.world.scene.remove(t.customerRig.root);
              t.customerRig = null;
            }
            t.status = 'empty';
            t.order = null;
          }
        } else if (t.status === 'eating') {
          t.eatTimer -= dt;
          if (t.eatTimer <= 0) {
            const tv = this.world.tableVisuals[t.index];
            while (tv.dishGroup.children.length > 0) tv.dishGroup.remove(tv.dishGroup.children[0]);
            tv.dirtyGroup.visible = true;
            if (t.customerRig) {
              this.world.scene.remove(t.customerRig.root);
              t.customerRig = null;
            }
            t.status = 'dirty';
          }
        }
      }

      if (this.dayTimer >= this.dayDuration) {
        this.endDay();
      }
    }

    this.world.setCameraMode(this.cameraMode, false, this.viewPerspective, this.viewYaw, this.orbitPitch);
    this.world.update(dt);

    // Throttle DOM world-label projection to ~20 Hz so main thread never stutters during camera rotation!
    this.labelTimer += dt;
    if (this.labelTimer >= 0.05) {
      this.labelTimer = 0;
      this.pushWorldLabels();
    }

    this.emitTimer += dt;
    if (this.emitTimer >= 0.12) {
      this.emitTimer = 0;
      this.emit();
    }
  };
}
