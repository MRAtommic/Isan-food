import * as THREE from 'three';
import { SoundEngine } from '../audio';
import {
  CharacterRig,
  CharacterStyleOptions,
  DECK_Y,
  GARDEN_POS,
  GRILL_POS,
  HOLD_POS,
  IsanWorld,
  LAAB_POS,
  MORTAR_POS,
  RADIO_POS,
  STATION_STAND_POS,
  STEAMER_POS,
  TABLE_POSITIONS,
  TOMSAEP_POS,
  TRASH_POS,
} from '../scene/IsanWorld';
import { resolveWorldCollisions, VENUE_NAMES, VENUE_POSITIONS } from '../scene/TownDistrict';
import { HOME_FLOOR_Y, HOME_INTERACT_POS } from '../scene/FamilyHome';
import { VILLAGE_SPOTS } from '../scene/IsanVillage';
import {
  ACHIEVEMENTS,
  ActiveDialogue,
  ActiveObjective,
  BusinessAct,
  CameraMode,
  CarriedDish,
  CustomerArchetype,
  DAILY_EVENTS,
  DailyChallengeState,
  DailyEventId,
  DaySummary,
  DeliveryMission,
  DishId,
  FamilyState,
  GamePhase,
  GameSnapshot,
  getChefRank,
  getDishMasteryLevel,
  GraphicsQuality,
  GrillSlotState,
  HomeMiniGameState,
  RivalDuelState,
  SpiceLevel,
  INGREDIENT_MAP,
  INGREDIENTS,
  INITIAL_SHOP_ITEMS,
  INITIAL_STAFF,
  INITIAL_UPGRADES,
  IngredientId,
  LAAB_INGREDIENTS,
  LaabIngredientId,
  LaabState,
  MortarState,
  OrderSnapshot,
  RADIO_STATIONS,
  RECIPE_LEARN_BOOK,
  RECIPES,
  ShopItemDef,
  ShopVenueId,
  StaffDef,
  STORY_SCENES,
  ToastNotice,
  TOWN_QUESTS,
  UpgradeDef,
  ViewPerspective,
  WeatherMode,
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
  private dayDuration = 145; // unhurried service day with natural waves & breathing room
  private dayTimer = 0;
  private moodOverride: number | null = null; // null = natural day-to-night cycle
  private rating = 4.6;
  private combo = 0;
  private servedToday = 0;
  private missedToday = 0;
  private revenueToday = 0;
  private tipsToday = 0;
  private spawnTimer = 3.2;

  private carried: CarriedDish[] = [];
  private heldDishes: CarriedDish[] = [];
  private mortar: MortarState = {
    ingredientsAdded: [],
    pounds: 0,
    targetPounds: 6,
    matchedRecipe: null,
    readyToPlate: false,
    sweetSpotPos: 0.5,
    sweetHits: 0,
  };
  private laab: LaabState = {
    ingredientsAdded: [],
    tosses: 0,
    targetTosses: 5,
    readyToPlate: false,
  };
  private family: FamilyState = {
    warmth: 45,
    fatherRecovery: 20,
    mealsShared: 0,
    fishCaught: 0,
    homeBuffActive: false,
    careDoneToday: false,
    mealDoneToday: false,
    homeUpgrades: [],
  };
  private miniGame: HomeMiniGameState = {
    kind: 'none',
    cursor: 0.5,
    dir: 1,
    zoneStart: 0.36,
    zoneEnd: 0.64,
    hits: 0,
    targetHits: 3,
    message: '',
  };
  private inHome = false;
  private sprinting = false;
  private delivery: DeliveryMission | null = null;
  private deliveryCooldown = 16;
  private deliveriesDone = 0;
  private championWins = 0;
  private dogPetsCount = 0;
  private companionDogActive = false;
  private friendships: Record<string, number> = {};
  private duel: RivalDuelState = {
    active: false,
    rivalName: 'เชฟเก่ง (แชมป์ส้มตำอำเภอ)',
    playerScore: 0,
    rivalScore: 0,
    targetScore: 100,
    timeLeft: 25,
    cursor: 0.5,
    dir: 1,
    zoneStart: 0.36,
    zoneEnd: 0.64,
    streak: 0,
    lastCallout: '',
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
  private expansionPaid = 0;
  private expansionGoal = 5000;
  private prestigeLevel = 0;
  private totalServedLifetime = 0;
  private bestCombo = 0;
  private dishMastery: Partial<Record<DishId, number>> = {};
  private claimedAchievements: string[] = [];
  private dailyEvent: DailyEventId = 'normal';
  private dailyFeaturedDish: DishId = 'somtam_thai';
  private dailyChallenge: DailyChallengeState = {
    id: 'dc_1',
    kind: 'serve_count',
    titleTh: 'เสิร์ฟอาหารวันนี้ให้ครบ 4 จาน',
    target: 4,
    progress: 0,
    rewardCash: 160,
    completed: false,
  };
  private grillServedToday = 0;

  // Radio, Weather, Events, Garden & Town NPC Quests
  private radioOn = false;
  private radioStation = 0;
  private weather: WeatherMode = 'clear';
  private isRushHour = false;
  private viralBoost = false;
  private viralNextDay = false;
  private gardenReady = true;
  private completedQuests: string[] = [];
  private activeDialogue: ActiveDialogue | null = null;
  private steamTick = 0;
  private sweetPhase = 0;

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
    this.sound.setOnRadioEnded(() => this.advanceRadioAuto());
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
        expansionPaid: this.expansionPaid,
        expansionGoal: this.expansionGoal,
        prestigeLevel: this.prestigeLevel,
        totalServedLifetime: this.totalServedLifetime,
        bestCombo: this.bestCombo,
        dishMastery: this.dishMastery,
        claimedAchievements: this.claimedAchievements,
        completedQuests: this.completedQuests,
        radioStation: this.radioStation,
        freshnessBonus: this.freshnessBonus,
        tipBonusExtra: this.tipBonusExtra,
        family: this.family,
        championWins: this.championWins,
        deliveriesDone: this.deliveriesDone,
        dogPetsCount: this.dogPetsCount,
        companionDogActive: this.companionDogActive,
        friendships: this.friendships,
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
      if (typeof data.expansionPaid === 'number') this.expansionPaid = data.expansionPaid;
      if (typeof data.expansionGoal === 'number') this.expansionGoal = data.expansionGoal;
      if (typeof data.prestigeLevel === 'number') this.prestigeLevel = data.prestigeLevel;
      if (typeof data.totalServedLifetime === 'number') this.totalServedLifetime = data.totalServedLifetime;
      if (typeof data.bestCombo === 'number') this.bestCombo = data.bestCombo;
      if (data.dishMastery && typeof data.dishMastery === 'object') this.dishMastery = data.dishMastery;
      if (Array.isArray(data.claimedAchievements)) this.claimedAchievements = data.claimedAchievements;
      if (Array.isArray(data.completedQuests)) this.completedQuests = data.completedQuests;
      if (typeof data.radioStation === 'number') this.radioStation = data.radioStation % RADIO_STATIONS.length;
      if (typeof data.freshnessBonus === 'number') this.freshnessBonus = data.freshnessBonus;
      if (typeof data.tipBonusExtra === 'number') this.tipBonusExtra = data.tipBonusExtra;
      if (data.family && typeof data.family === 'object') {
        this.family = {
          ...this.family,
          ...data.family,
          homeUpgrades: Array.isArray(data.family.homeUpgrades) ? data.family.homeUpgrades : [],
        };
        this.world.familyHome.applyHomeUpgrades(this.family.homeUpgrades);
      }
      if (typeof data.championWins === 'number') this.championWins = data.championWins;
      if (typeof data.deliveriesDone === 'number') this.deliveriesDone = data.deliveriesDone;
      if (typeof data.dogPetsCount === 'number') this.dogPetsCount = data.dogPetsCount;
      if (typeof data.companionDogActive === 'boolean') {
        this.companionDogActive = data.companionDogActive;
        this.world.companionDogActive = data.companionDogActive;
      }
      if (data.friendships && typeof data.friendships === 'object') this.friendships = data.friendships;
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
    if (this.debtCleared) {
      this.world.spawnFatherNPC();
    }
    this.world.setGardenReady(this.gardenReady);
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
    return Math.min(6, 2 + this.getUpgradeLevel('tables'));
  }

  private getFeverMultiplier(): number {
    const festExtra = this.dailyEvent === 'bungfai_fest' ? 0.06 : 0;
    if (this.combo >= 8) return 1.24 + festExtra;
    if (this.combo >= 5) return 1.15 + festExtra;
    if (this.combo >= 3) return 1.08 + festExtra;
    return 1.0;
  }

  private getBusinessAct(): BusinessAct {
    if (this.debtCleared && (this.prestigeLevel > 0 || this.expansionPaid >= this.expansionGoal)) return 3;
    if (this.debtCleared) return 2;
    return 1;
  }

  private generateDailyChallenge(day: number): DailyChallengeState {
    const kinds: DailyChallengeState['kind'][] = ['serve_count', 'combo_streak', 'daily_revenue', 'grill_master'];
    const kind = kinds[(day - 1) % kinds.length];
    if (kind === 'serve_count') {
      const target = Math.min(14, 4 + Math.floor(day * 1.1));
      return {
        id: `dc_${day}_serve`,
        kind,
        titleTh: `เสิร์ฟอาหารวันนี้ให้ครบ ${target} จาน`,
        target,
        progress: 0,
        rewardCash: 150 + day * 25,
        completed: false,
      };
    }
    if (kind === 'combo_streak') {
      const target = Math.min(7, 3 + Math.floor(day / 2));
      return {
        id: `dc_${day}_combo`,
        kind,
        titleTh: `ทำคอมโบเสิร์ฟต่อเนื่อง ${target} จานติด`,
        target,
        progress: 0,
        rewardCash: 190 + day * 20,
        completed: false,
      };
    }
    if (kind === 'daily_revenue') {
      const target = 350 + day * 140;
      return {
        id: `dc_${day}_rev`,
        kind,
        titleTh: `ทำยอดขายวันนี้ให้ถึง ฿${target.toLocaleString()}`,
        target,
        progress: 0,
        rewardCash: 210 + day * 30,
        completed: false,
      };
    }
    const target = Math.min(6, 2 + Math.floor(day / 2));
    return {
      id: `dc_${day}_grill`,
      kind,
      titleTh: `เสิร์ฟเมนูเตาถ่านวันนี้ ${target} จาน`,
      target,
      progress: 0,
      rewardCash: 180 + day * 25,
      completed: false,
    };
  }

  private updateDailyChallengeProgress(): void {
    const dc = this.dailyChallenge;
    if (dc.completed) return;
    if (dc.kind === 'serve_count') dc.progress = this.servedToday;
    else if (dc.kind === 'combo_streak') dc.progress = Math.max(dc.progress, this.combo);
    else if (dc.kind === 'daily_revenue') dc.progress = this.revenueToday;
    else if (dc.kind === 'grill_master') dc.progress = this.grillServedToday;

    if (dc.progress >= dc.target) {
      dc.progress = dc.target;
      dc.completed = true;
      this.cash += dc.rewardCash;
      this.sound.playUpgrade();
      this.showToast(`เป้าหมายประจำวันสำเร็จ! รับโบนัส +฿${dc.rewardCash}`, 'green');
      this.saveState();
    }
  }

  private getReadyAchievements(): string[] {
    const ready: string[] = [];
    const check = (id: string, cond: boolean) => {
      if (cond && !this.claimedAchievements.includes(id)) ready.push(id);
    };
    check('ach_first_10', this.totalServedLifetime >= 10);
    check('ach_combo_5', this.bestCombo >= 5);
    check('ach_debt_free', this.debtCleared);
    check('ach_full_team', this.staff.every((s) => s.hired));
    check('ach_all_quests', this.completedQuests.length >= TOWN_QUESTS.length);
    check('ach_menu_master', this.unlockedDishes.length >= 11);
    check('ach_serve_50', this.totalServedLifetime >= 50);
    check('ach_star_5', this.rating >= 4.98);
    return ready;
  }

  claimAchievement(id: string): void {
    this.sound.unlock();
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def || this.claimedAchievements.includes(id)) return;
    if (!this.getReadyAchievements().includes(id)) return;
    this.claimedAchievements.push(id);
    this.cash += def.rewardCash;
    this.sound.playServeSuccess();
    this.showToast(`รับรางวัล "${def.titleTh}" +฿${def.rewardCash}!`, 'green');
    this.saveState();
    this.emit();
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
    this.grillServedToday = 0;
    this.dailyFeaturedDish = this.pickFeaturedDish();
    this.dailyChallenge = this.generateDailyChallenge(this.day);
    this.sound.playServeSuccess();
    if (!this.radioOn && !this.sound.isMuted()) {
      this.radioOn = true;
      this.sound.setRadio(true, this.radioStation);
      this.world.setRadioPlaying(true);
    }
    this.showToast('เปิดร้านครัวอีสานแล้ว — ฟังวิทยุอีสานและเริ่มทำจานแรกตามเป้าหมายมุมซ้ายบน!', 'gold');
    this.spawnCustomer();
    this.emit();
  }

  toggleRadio(): void {
    this.sound.unlock();
    this.radioOn = !this.radioOn;
    this.sound.playRadioClick();
    this.sound.setRadio(this.radioOn, this.radioStation);
    this.world.setRadioPlaying(this.radioOn);
    const st = RADIO_STATIONS[this.radioStation % RADIO_STATIONS.length];
    this.showToast(this.radioOn ? `เปิดเพลง: ${st.nameTh} (${st.freq})` : 'ปิดวิทยุร้านแล้ว', this.radioOn ? 'green' : 'gold');
    this.emit();
  }

  nextRadioStation(): void {
    this.sound.unlock();
    this.radioStation = (this.radioStation + 1) % RADIO_STATIONS.length;
    this.radioOn = true;
    this.sound.playRadioClick();
    this.sound.setRadio(true, this.radioStation);
    this.world.setRadioPlaying(true);
    const st = RADIO_STATIONS[this.radioStation];
    this.showToast(`กำลังเล่น: ${st.nameTh} (${st.freq})`, 'gold');
    this.saveState();
    this.emit();
  }

  private advanceRadioAuto(): void {
    if (!this.radioOn) return;
    this.radioStation = (this.radioStation + 1) % RADIO_STATIONS.length;
    this.sound.setRadio(true, this.radioStation);
    const st = RADIO_STATIONS[this.radioStation];
    if (this.phase === 'playing') {
      this.showToast(`เพลงถัดไป: ${st.nameTh} (${st.freq})`, 'gold');
    }
    this.emit();
  }

  harvestGarden(): void {
    this.sound.unlock();
    if (!this.gardenReady) {
      this.showToast('สวนครัวเก็บผลผลิตวันนี้ไปแล้ว พรุ่งนี้จะงอกใหม่!', 'gold');
      return;
    }
    this.gardenReady = false;
    this.world.setGardenReady(false);
    const isHerbDay = this.dailyEvent === 'herb_harvest';
    const gainCash = isHerbDay ? 50 : 25;
    const gainFresh = isHerbDay ? 0.04 : 0.02;
    this.cash += gainCash;
    this.freshnessBonus = Math.min(0.32, this.freshnessBonus + gainFresh);
    this.sound.playUpgrade();
    this.spawnPop(GARDEN_POS.clone().add(new THREE.Vector3(0, 1.1, 0)), `+฿${gainCash} ผักสดสวนครัว!`);
    this.showToast(`เก็บพริกสวนและมะนาวสดฟรี! โบนัสคุณภาพ +${Math.round(gainFresh * 100)}% และ +฿${gainCash}`, 'green');
    this.saveState();
    this.emit();
  }

  openQuestDialogue(questId: string): void {
    this.sound.unlock();
    const q = TOWN_QUESTS.find((x) => x.id === questId);
    if (!q) return;
    const done = this.completedQuests.includes(q.id);
    const hasDish = this.carried.some((c) => c.dishId === q.requiredDish);
    this.activeDrawer = 'none';
    const voiceMap: Record<string, string> = {
      pa_kham: './audio/npc/pa_kham_greet.mp3',
      bang_khom: './audio/npc/bang_khom_greet.mp3',
      hia_tong: './audio/npc/hia_tong_greet.mp3',
    };
    this.activeDialogue = {
      speakerId: q.npcId,
      speakerName: q.npcName,
      speakerRole: q.npcRole,
      text: done ? q.dialogueDone : q.dialogueIntro,
      audioUrl: voiceMap[q.npcId] ?? '',
      emotion: done ? 'excited' : 'happy',
      npcKey: q.npcId,
      friendshipHearts: this.friendships[q.npcId] ?? 1,
      favoriteDish: q.requiredDish,
      questId: q.id,
      canDeliver: !done && hasDish,
      isCompleted: done,
    };
    this.emit();
  }

  deliverQuest(questId: string): void {
    this.sound.unlock();
    const q = TOWN_QUESTS.find((x) => x.id === questId);
    if (!q || this.completedQuests.includes(q.id)) return;
    const idx = this.carried.findIndex((c) => c.dishId === q.requiredDish);
    if (idx === -1) {
      this.sound.playError();
      this.showToast(`ต้องถือ "${RECIPES[q.requiredDish].nameTh}" ไว้บนถาดเสิร์ฟก่อนนำมาส่ง`, 'terracotta');
      return;
    }
    this.carried.splice(idx, 1);
    this.syncChefTrayVisual();
    this.completedQuests.push(q.id);
    this.cash += q.rewardCash;
    this.freshnessBonus = Math.min(1.0, this.freshnessBonus + q.rewardQualityBonus);
    this.rating = Math.min(5.0, this.rating + 0.15);
    this.sound.playServeSuccess();
    this.activeDialogue = {
      speakerId: q.npcId,
      speakerName: q.npcName,
      speakerRole: q.npcRole,
      text: q.dialogueDone,
      questId: q.id,
      canDeliver: false,
      isCompleted: true,
    };
    this.showToast(`ภารกิจสำเร็จ! ได้รับ ${q.rewardLabel}`, 'green');
    this.saveState();
    this.emit();
  }

  closeDialogue(): void {
    this.activeDialogue = null;
    this.emit();
  }

  payExpansionFund(amount = 500): void {
    this.sound.unlock();
    if (!this.debtCleared) return;
    const remaining = this.expansionGoal - this.expansionPaid;
    const pay = Math.min(remaining, Math.min(this.cash, amount));
    if (pay <= 0) {
      this.sound.playError();
      this.showToast('เงินสดยังไม่พอสำหรับสมทบทุนขยายกิจการ', 'terracotta');
      return;
    }
    this.cash -= pay;
    this.expansionPaid += pay;
    if (this.expansionPaid >= this.expansionGoal) {
      this.prestigeLevel += 1;
      this.rating = 5.0;
      this.expansionPaid = 0;
      const nextGoals = [5000, 12000, 25000, 50000];
      this.expansionGoal = nextGoals[this.prestigeLevel] ?? this.expansionGoal * 2;
      this.sound.playServeSuccess();
      this.showToast(
        `ขยายอาณาจักรครัวอีสานระดับ ${this.prestigeLevel} สำเร็จ! ราคาอาหารทั้งร้านเพิ่มถาวร +15%!`,
        'green'
      );
    } else {
      this.sound.playUpgrade();
      this.showToast(`สมทบทุนขยายกิจการ +฿${pay} (คงเหลือ ฿${(this.expansionGoal - this.expansionPaid).toLocaleString()})`, 'gold');
    }
    this.saveState();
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
      this.world.spawnFatherNPC();
      this.sound.playServeSuccess();
      this.showToast('ปลดหนี้ค่ารักษาครบแล้ว! พ่อสมบูรณ์หายดีกลับมาช่วยรับแขกหน้าร้าน — เปิดองก์ที่ 2!', 'green');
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
    this.grillServedToday = 0;
    this.spawnTimer = 2.6;
    this.kaewTask = null;
    const kaew = this.world.staffRigs.get('kaew');
    if (kaew) kaew.target = null;
    this.gardenReady = true;
    this.world.setGardenReady(true);
    this.viralBoost = this.viralNextDay;
    this.viralNextDay = false;
    this.isRushHour = false;

    // Roll a fresh Daily Special Event & Daily Challenge every morning for long-term replayability!
    const eventPool: DailyEventId[] = ['market_fair', 'rainy_pot', 'tourist_wave', 'bungfai_fest', 'herb_harvest'];
    this.dailyEvent = this.day >= 2 ? eventPool[(this.day - 2 + Math.floor(Math.random() * 2)) % eventPool.length] : 'normal';
    this.dailyFeaturedDish = this.pickFeaturedDish();
    this.dailyChallenge = this.generateDailyChallenge(this.day);

    const rainy = this.dailyEvent === 'rainy_pot';
    this.weather = rainy ? 'rain' : 'clear';
    this.world.setRainWeather(rainy);
    this.sound.setRainActive(rainy);
    this.heldDishes = [];
    this.world.syncHeldDishesVisual(this.heldDishes);
    this.clearAllTables();
    this.sound.playUpgrade();
    const ev = DAILY_EVENTS[this.dailyEvent];
    this.showToast(
      `วันที่ ${this.day} · ${ev.titleTh} | เมนูเด่นวันนี้: ${RECIPES[this.dailyFeaturedDish].shortTh} (+20%)`,
      'gold'
    );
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
      this.pickupStickyRice('khao_niao');
    } else if (this.nearStation === 'tomsaep') {
      this.ladleTomSaep();
    } else if (this.nearStation === 'laab') {
      this.openLaabStation();
    } else if (this.nearStation === 'radio') {
      this.toggleRadio();
    } else if (this.nearStation === 'garden') {
      this.harvestGarden();
    } else if (this.nearStation === 'hold') {
      this.interactHoldShelf();
    } else if (this.nearStation === 'trash') {
      this.discardUnwantedOrLast();
    } else if (this.nearStation === 'pond') {
      this.startFishingMiniGame();
    } else if (this.nearStation === 'village_lake') {
      this.talkToVillager('lung_pran');
    } else if (this.nearStation === 'dog') {
      this.petNearestVillageDog();
    } else if (this.nearStation === 'temple_bell') {
      this.talkToVillager('ta_in');
    } else if (this.nearStation === 'takraw_court') {
      this.talkToVillager('kid_bas');
    } else if (this.nearStation === 'delivery_target') {
      this.completeVillageDelivery();
    } else if (this.nearStation === 'bike') {
      this.toggleRideMotorbike();
    } else if (this.nearStation === 'home') {
      this.talkToNearestFamilyMember();
    } else if (this.nearStation === 'table' && this.nearTableIndex >= 0) {
      this.interactTable(this.nearTableIndex);
    }
  }

  /** Walk/teleport right into the Family Home to visit Father, Mother & Sibling */
  goHome(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    this.clearAllInputs();
    this.cameraMode = 'overview';
    this.activeDrawer = 'none';
    this.world.chef.pos.set(-16.5, HOME_FLOOR_Y, 1.85);
    this.world.chef.root.position.copy(this.world.chef.pos);
    this.world.chef.target = null;
    this.world.chef.facing = Math.PI;
    this.world.chef.root.rotation.y = Math.PI;
    this.viewYaw = 0;
    if (this.viewPerspective === 'iso') this.viewPerspective = 'tp';
    this.inHome = true;
    this.nearStation = 'home';
    this.sound.playPlate();
    this.showToast('กลับมาถึงบ้านสวนแล้ว — พ่อ แม่ และน้องกำลังรออยู่ข้างใน!', 'green');
    this.emit();
  }

  returnToShop(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    this.clearAllInputs();
    this.cameraMode = 'overview';
    this.activeDrawer = 'none';
    this.miniGame.kind = 'none';
    this.world.chef.pos.set(0, DECK_Y, -0.45);
    this.world.chef.root.position.copy(this.world.chef.pos);
    this.world.chef.target = null;
    this.inHome = false;
    this.sound.playPlate();
    this.showToast('กลับมาที่หน้าร้านครัวอีสานพร้อมเปิดเตา!', 'gold');
    this.emit();
  }

  shareMealWithFamily(): void {
    this.sound.unlock();
    if (this.carried.length === 0) {
      this.showToast('ทำกับข้าวจากร้านใส่ถาดมาก่อน แล้วค่อยนำมาฝากพ่อแม่น้องนะ', 'terracotta');
      this.sound.playError();
      return;
    }
    const dish = this.carried.pop()!;
    this.syncChefTrayVisual();
    this.family.mealsShared += 1;
    this.family.mealDoneToday = true;
    this.family.warmth = Math.min(100, this.family.warmth + 18);
    this.family.fatherRecovery = Math.min(100, this.family.fatherRecovery + 5);
    this.family.homeBuffActive = true;
    this.sound.playServeSuccess();
    this.showToast(
      `แม่คำ: "ขอบใจมากลูก! ${RECIPES[dish.dishId].shortTh} หอมน่ากินจัง" (+ความอบอุ่น & บัฟกำลังใจจากบ้าน)`,
      'green'
    );
    this.emit();
  }

  contributeFamilySupport(): void {
    this.sound.unlock();
    const cost = 150;
    if (this.cash < cost) {
      this.showToast(`ต้องมีเงินอย่างน้อย ฿${cost} เพื่อช่วยค่ารักษาพ่อและค่าเทอมน้อง`, 'terracotta');
      this.sound.playError();
      return;
    }
    this.cash -= cost;
    this.family.fatherRecovery = Math.min(100, this.family.fatherRecovery + 14);
    this.family.warmth = Math.min(100, this.family.warmth + 10);
    this.family.homeBuffActive = true;
    this.sound.playUpgrade();
    this.showToast(
      `มอบเงิน ฿${cost} ช่วยค่ายาพ่อ & ค่าสมุดน้องต้นข้าว (พ่อฟื้นตัว ${this.family.fatherRecovery}%)`,
      'gold'
    );
    this.emit();
  }

  restAtHome(): void {
    this.sound.unlock();
    this.activeDrawer = 'none';
    this.miniGame.kind = 'none';
    this.family.careDoneToday = false;
    this.family.mealDoneToday = false;
    this.showToast('นอนพักผ่อนเต็มอิ่มที่บ้าน พร้อมลุยวันใหม่!', 'green');
    this.endDay();
  }

  startFishingMiniGame(): void {
    this.sound.unlock();
    this.clearAllInputs();
    this.activeDrawer = 'none';
    this.miniGame = {
      kind: 'fishing',
      cursor: 0.15,
      dir: 1,
      zoneStart: 0.38,
      zoneEnd: 0.62,
      hits: 0,
      targetHits: 3,
      message: 'กด "ดึงเบ็ด!" หรือ Spacebar ให้ตรงแถบสีทอง 3 ครั้งเพื่อจับปลาสด!',
    };
    this.emit();
  }

  startMassageMiniGame(): void {
    this.sound.unlock();
    this.clearAllInputs();
    this.activeDrawer = 'none';
    this.miniGame = {
      kind: 'massage',
      cursor: 0.2,
      dir: 1,
      zoneStart: 0.34,
      zoneEnd: 0.66,
      hits: 0,
      targetHits: 4,
      message: 'กด "นวดคลายเส้น" หรือ Spacebar ให้ตรงแถบสีเขียว 4 ครั้งเพื่อช่วยฟื้นฟูขาพ่อ!',
    };
    this.emit();
  }

  hitMiniGameAction(): void {
    this.sound.unlock();
    const mg = this.miniGame;
    if (mg.kind === 'none') return;
    const hit = mg.cursor >= mg.zoneStart && mg.cursor <= mg.zoneEnd;
    if (hit) {
      mg.hits += 1;
      this.sound.playPlate();
      // Shift sweet zone slightly for fun replayability
      const width = mg.kind === 'fishing' ? 0.22 : 0.28;
      mg.zoneStart = 0.16 + Math.random() * (0.68 - width);
      mg.zoneEnd = mg.zoneStart + width;
      if (mg.hits >= mg.targetHits) {
        if (mg.kind === 'fishing') {
          const catches = [
            { name: 'ปลานิลตัวโต', cash: 85 },
            { name: 'ปลาดุกนาสด', cash: 95 },
            { name: 'ปลาช่อนใหญ่', cash: 130 },
          ];
          const caught = catches[Math.floor(Math.random() * catches.length)];
          this.cash += caught.cash;
          this.family.fishCaught += 1;
          this.family.warmth = Math.min(100, this.family.warmth + 6);
          this.sound.playUpgrade();
          this.showToast(`ตกได้ "${caught.name}" ขายสด/ทำกับข้าวได้ +฿${caught.cash} และ +6 ความอบอุ่น!`, 'green');
        } else if (mg.kind === 'takraw') {
          this.cash += 120;
          this.rating = Math.min(5.0, this.rating + 0.12);
          this.family.warmth = Math.min(100, this.family.warmth + 10);
          this.sound.playUpgrade();
          this.showToast('ฟาดตะกร้อลงแต้มชัย! ชาวบ้านปรบมือสนั่นลาน (+฿120 · +0.12★ · +10 ความอบอุ่น)', 'green');
        } else {
          this.family.fatherRecovery = Math.min(100, this.family.fatherRecovery + 12);
          this.family.warmth = Math.min(100, this.family.warmth + 14);
          this.family.careDoneToday = true;
          this.family.homeBuffActive = true;
          this.sound.playServeSuccess();
          this.showToast(
            `พ่อ: "สบายขาขึ้นเยอะเลยลูก ขอบใจนะ" (พ่อฟื้นตัว ${this.family.fatherRecovery}% · ได้บัฟกำลังใจจากบ้าน!)`,
            'green'
          );
        }
        this.miniGame.kind = 'none';
      } else {
        mg.message =
          mg.kind === 'fishing'
            ? `เยี่ยม! ปลาติดเบ็ดแล้ว (${mg.hits}/${mg.targetHits}) ดึงต่อเลย!`
            : mg.kind === 'takraw'
            ? `ลูกสวย! โต้กลับไปแล้ว (${mg.hits}/${mg.targetHits}) เตรียมฟาดลูกต่อไป!`
            : `จังหวะนวดกำลังดี! (${mg.hits}/${mg.targetHits}) ทำต่อเลย`;
      }
    } else {
      this.sound.playError();
      mg.message =
        mg.kind === 'fishing'
          ? 'พลาดจังหวะนิดเดียว! รอเข็มเข้าแถบสีทองแล้วกดใหม่'
          : 'เบาไป/แรงไปนิด! กดให้ตรงแถบสีเขียวอ่อนโยน';
    }
    this.emit();
  }

  toggleSprint(): void {
    this.sound.unlock();
    this.sprinting = !this.sprinting;
    this.showToast(this.sprinting ? 'โหมดวิ่งไว! กด WASD หรือจอยสติ๊กวิ่งส่งของรอบหมู่บ้านได้เลย' : 'กลับสู่ความเร็วเดินปกติ', 'gold');
    this.emit();
  }

  toggleRideMotorbike(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    this.clearAllInputs();
    this.cameraMode = 'overview';
    this.activeDrawer = 'none';
    const bike = this.world.motorbike;
    if (bike.riding) {
      bike.riding = false;
      bike.speed = 0;
      this.world.chef.pos.set(bike.pos.x - Math.cos(bike.yaw) * 1.1, this.world.groundYAt(bike.pos.x, bike.pos.z), bike.pos.z + Math.sin(bike.yaw) * 1.1);
      this.world.chef.root.position.copy(this.world.chef.pos);
      this.world.chef.root.rotation.y = bike.yaw;
      this.sound.playPlate();
      this.showToast('จอดมอเตอร์ไซค์ซาเล้งเรียบร้อยแล้ว', 'gold');
    } else {
      bike.riding = true;
      this.inHome = false;
      this.viewPerspective = 'tp';
      this.sound.playHorn();
      this.showToast('ขึ้นซาเล้งส้มตำแล้ว! ใช้ WASD / จอยสติ๊กขับซิ่งทั่วหมู่บ้าน · กด H บีบแตร · กด F ลงรถ', 'green');
    }
    this.emit();
  }

  honkMotorbike(): void {
    this.sound.unlock();
    this.sound.playHorn();
    const mp = this.world.motorbike.pos;
    const dog = this.world.village.petNearestDog(mp, 6.5);
    if (dog) {
      this.spawnPop(dog.root.position.clone().add(new THREE.Vector3(0, 1.0, 0)), `${dog.name}: บ๊อกๆ!`, false);
    }
    // Mobile Saleng Street-Cart Vending! Honking in the village with food sells directly to villagers!
    const inVillageOrTown = Math.abs(mp.x) > 7.5 || mp.z > 10.5;
    if (inVillageOrTown && this.carried.length > 0) {
      this.sellFromSaleng();
      return;
    }
    this.spawnPop(mp.clone().add(new THREE.Vector3(0, 1.5, 0)), 'ปิ๊นๆ! ซาเล้งส้มตำมาแล้ว!', false);
  }

  sellFromSaleng(): void {
    this.sound.unlock();
    if (!this.world.motorbike.riding) {
      this.showToast('ขึ้นขี่รถซาเล้งแล้วขับไปในหมู่บ้านเพื่อจอดขายข้างทางนะ!', 'gold');
      return;
    }
    if (this.carried.length === 0) {
      this.showToast('ทำอาหารใส่ถาดที่ร้านก่อน แล้วค่อยขับซาเล้งมาเร่ขายในหมู่บ้าน!', 'terracotta');
      this.sound.playError();
      return;
    }
    const mp = this.world.motorbike.pos;
    if (Math.abs(mp.x) <= 7.5 && mp.z <= 10.5) {
      this.showToast('ขับซาเล้งออกไปโซนหมู่บ้านหรือตลาดก่อน ค่อยกดขายข้างทางนะ!', 'gold');
      return;
    }
    const item = this.carried.pop()!;
    this.syncChefTrayVisual();
    const base = RECIPES[item.dishId]?.price ?? 70;
    const pay = Math.round(base * 1.35 * item.quality);
    this.cash += pay;
    this.revenueToday += pay;
    this.servedToday += 1;
    this.totalServedLifetime += 1;
    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.rating = Math.min(5.0, this.rating + 0.05);
    this.world.spawnCoinBurst(mp, 12);
    this.sound.playServeSuccess();
    const shouts = [
      'ชาวบ้าน: "ส้มตำซาเล้งมาแล้ว! ขอถุงนึงจ้า!"',
      'ชาวบ้าน: "หอมไกลถึงหน้าบ้านเลย ซื้อเลย!"',
      'ชาวบ้าน: "ส่งถึงหน้าซอยแบบนี้ เอาทิปเพิ่มไปเลย!"',
    ];
    this.spawnPop(mp.clone().add(new THREE.Vector3(0, 1.65, 0)), `+฿${pay} ขายซาเล้ง!`, false);
    this.showToast(`${shouts[this.totalServedLifetime % shouts.length]} (+฿${pay} รวมโบนัสซาเล้ง +35%)`, 'green');
    this.saveState();
    this.emit();
  }

  startRivalDuel(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    this.clearAllInputs();
    this.activeDrawer = 'none';
    if (this.world.motorbike.riding) this.world.motorbike.riding = false;
    this.cameraMode = 'mortar';
    this.world.setRivalDuelVisible(true);
    this.duel = {
      active: true,
      rivalName: 'เชฟเก่ง (แชมป์ส้มตำอำเภอ)',
      playerScore: 0,
      rivalScore: 0,
      targetScore: 100,
      timeLeft: 25,
      cursor: 0.15,
      dir: 1,
      zoneStart: 0.37,
      zoneEnd: 0.63,
      streak: 0,
      lastCallout: 'กด "ตำสู้!" หรือ Spacebar ให้ตรงแถบทองเพื่อเร่งครกไฟลุก x3!',
    };
    this.sound.playServeSuccess();
    this.showToast('ศึกดวลตำส้มตำงานวัดเริ่มแล้ว! เอาชนะเชฟเก่งให้ได้ภายใน 25 วินาที!', 'gold');
    this.emit();
  }

  hitDuelPound(): void {
    this.sound.unlock();
    if (!this.duel.active) return;
    const hit = this.duel.cursor >= this.duel.zoneStart && this.duel.cursor <= this.duel.zoneEnd;
    this.world.triggerPestlePound();
    if (hit) {
      this.duel.streak += 1;
      const mult = this.duel.streak >= 5 ? 3 : this.duel.streak >= 3 ? 2 : 1;
      const pts = 7 * mult;
      this.duel.playerScore = Math.min(this.duel.targetScore, this.duel.playerScore + pts);
      this.sound.playSweetHit();
      this.world.spawnCoinBurst(MORTAR_POS, 5);
      this.duel.lastCallout =
        mult === 3
          ? `ครกไฟลุก x3!! (+${pts} แต้ม · คอมโบ ${this.duel.streak}!)`
          : mult === 2
          ? `ตำนัวติดไฟ x2! (+${pts} แต้ม · คอมโบ ${this.duel.streak})`
          : `จังหวะเป๊ะ! (+${pts} แต้ม)`;
      // Shift target zone for rhythmic excitement
      const w = Math.max(0.18, 0.26 - this.duel.streak * 0.012);
      this.duel.zoneStart = 0.14 + Math.random() * (0.72 - w);
      this.duel.zoneEnd = this.duel.zoneStart + w;
    } else {
      this.duel.streak = 0;
      this.duel.playerScore = Math.min(this.duel.targetScore, this.duel.playerScore + 2);
      this.sound.playMortarPound(0.6);
      this.duel.lastCallout = 'พลาดแถบทอง (+2 แต้ม) รอจังหวะแล้วฟาดใหม่!';
    }
    if (this.duel.playerScore >= this.duel.targetScore) {
      this.finishRivalDuel(true);
    }
    this.emit();
  }

  private finishRivalDuel(won: boolean): void {
    this.duel.active = false;
    this.world.setRivalDuelVisible(false);
    this.cameraMode = 'overview';
    if (won) {
      this.championWins += 1;
      const prize = 450 + this.championWins * 50;
      this.cash += prize;
      this.revenueToday += prize;
      this.rating = Math.min(5.0, this.rating + 0.35);
      this.viralBoost = true;
      this.combo += 4;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.world.spawnCoinBurst(MORTAR_POS, 18);
      this.world.launchFireworks(4);
      this.sound.playFirework();
      this.sound.playUpgrade();
      this.showToast(
        `ชนะศึกดวลส้มตำ! โค่นเชฟเก่งคว้าแชมป์สมัยที่ ${this.championWins} (+฿${prize} · +0.35★ · กระแสไวรัลทันที!)`,
        'green'
      );
      this.activeDialogue = {
        speakerId: 'chef_keng',
        speakerName: 'เชฟเก่ง',
        speakerRole: 'อดีตแชมป์ส้มตำอำเภอ',
        text: '“ยอมเลย! จังหวะครกไฟลุกของนายมันสุดยอดจริงๆ วันนี้ฉันขอยกตำแหน่งแชมป์ส้มตำหมู่บ้านให้เลย!”',
        audioUrl: './audio/npc/chef_keng_lose.mp3',
        emotion: 'excited',
        npcKey: 'chef_keng',
        friendshipHearts: Math.min(5, (this.friendships['chef_keng'] ?? 1) + 2),
        choices: [{ label: 'ขอบคุณครับเชฟเก่ง!', action: 'close-dialogue', tone: 'success' }],
      };
      this.friendships['chef_keng'] = Math.min(5, (this.friendships['chef_keng'] ?? 1) + 2);
      this.saveState();
    } else {
      this.sound.playError();
      this.showToast('เชฟเก่งเฉือนชนะไปนิดเดียว! กดท้าดวลแก้มือใหม่ได้ตลอดเลย!', 'terracotta');
    }
    this.emit();
  }

  closeRivalDuel(): void {
    this.duel.active = false;
    this.world.setRivalDuelVisible(false);
    this.cameraMode = 'overview';
    this.emit();
  }

  buyHomeUpgrade(id: string): void {
    this.sound.unlock();
    const catalog: Record<string, { name: string; cost: number; rec: number; warmth: number }> = {
      home_ac: { name: 'แอร์เย็นฉ่ำห้องนอนพ่อ', cost: 320, rec: 22, warmth: 15 },
      home_cinema: { name: 'ชุดลำโพงคาราโอเกะครอบครัว', cost: 380, rec: 10, warmth: 25 },
      home_feast: { name: 'หม้อไฟทองเหลืองโต๊ะกินข้าว', cost: 290, rec: 12, warmth: 20 },
      home_pond_lights: { name: 'โคมไฟสวนรอบบ่อปลาหน้าบ้าน', cost: 350, rec: 8, warmth: 18 },
    };
    const item = catalog[id];
    if (!item || this.family.homeUpgrades.includes(id)) return;
    if (this.cash < item.cost) {
      this.showToast(`ต้องมีเงิน ฿${item.cost} เพื่อซื้อ "${item.name}"`, 'terracotta');
      this.sound.playError();
      return;
    }
    this.cash -= item.cost;
    this.family.homeUpgrades.push(id);
    this.family.fatherRecovery = Math.min(100, this.family.fatherRecovery + item.rec);
    this.family.warmth = Math.min(100, this.family.warmth + item.warmth);
    this.family.homeBuffActive = true;
    this.world.familyHome.applyHomeUpgrades(this.family.homeUpgrades);
    this.world.launchFireworks(3);
    this.sound.playFirework();
    this.sound.playUpgrade();
    this.showToast(`ติดตั้ง "${item.name}" ในบ้านสวนแล้ว! พ่อแม่น้องดีใจมาก (+${item.rec}% ฟื้นตัว)`, 'green');
    this.emit();
  }

  launchVillageFireworks(): void {
    this.sound.unlock();
    this.world.launchFireworks(5);
    this.sound.playFirework();
    this.family.warmth = Math.min(100, this.family.warmth + 4);
    this.showToast('จุดพลุงานวัดอีสานฉลองทั่วหมู่บ้าน! แหงนมองฟ้าดูพลุสวยๆ ได้เลย!', 'gold');
    this.emit();
  }

  startTakrawMiniGame(): void {
    this.sound.unlock();
    this.clearAllInputs();
    this.activeDrawer = 'none';
    this.miniGame = {
      kind: 'takraw',
      cursor: 0.12,
      dir: 1,
      zoneStart: 0.36,
      zoneEnd: 0.64,
      hits: 0,
      targetHits: 5,
      message: 'เตะตะกร้อวงกับเด็กหมู่บ้าน! กด "เตะโต้!" หรือ Spacebar ตรงแถบทอง 5 ครั้งติด (เร็วขึ้นเรื่อยๆ!)',
    };
    this.emit();
  }

  spawnVillageDelivery(manual = false): void {
    if (this.delivery) return;
    const spots: { name: string; loc: string; pos: [number, number, number]; quote: string }[] = [
      {
        name: 'ลุงพราน (นักตกปลา)',
        loc: 'บึงตกปลาหมู่บ้าน (ฝั่งขวา)',
        pos: [28.5, 0.2, 0.45],
        quote: 'ลุงพราน: "โอ้โห! นั่งตกปลาหิวพอดี แซ่บคักหลาย เอาทิปหนักๆ ไปเลย!"',
      },
      {
        name: 'ตาอินทร์ & ยายศรี',
        loc: 'หอระฆังหมู่บ้าน (ฝั่งซ้าย)',
        pos: [-25.2, 0.06, 1.3],
        quote: 'ยายศรี: "ขอบใจหลายเด้อหลาน เดินมาส่งถึงหน้าบ้านเลย ขอให้ขายดีๆ!"',
      },
      {
        name: 'แก๊งเด็กเตะตะกร้อ',
        loc: 'ลานเด็กเล่นหมู่บ้าน (ฝั่งขวา)',
        pos: [16.8, 0.06, 2.0],
        quote: 'เด็กหมู่บ้าน: "เย้! พี่เชฟมาส่งของอร่อย เตะตะกร้อเสร็จหิวพอดีเลย!"',
      },
      {
        name: 'ป้าคำแผงผัก',
        loc: 'ตลาดสดใหญ่อีสาน (ข้ามถนน)',
        pos: [14.8, 0.06, 25.4],
        quote: 'ป้าคำ: "ส่งไวทันใจจริงๆ! รสชาติเด็ดแบบนี้เดี๋ยวป้าช่วยบอกต่อลูกค้าให้!"',
      },
    ];
    const pick = spots[Math.floor(Math.random() * spots.length)];
    const pool = this.unlockedDishes.filter((d) => d !== 'khao_niao');
    const dishId = pool[Math.floor(Math.random() * pool.length)] ?? 'somtam_thai';
    const basePrice = RECIPES[dishId]?.price ?? 70;
    const rewardCash = Math.round(basePrice * 2.1 + 65);
    this.delivery = {
      id: `dlv_${Date.now()}`,
      recipientName: pick.name,
      locationName: pick.loc,
      dishId,
      targetPos: pick.pos,
      rewardCash,
      timeLeft: 75,
      maxTime: 75,
      quoteDone: pick.quote,
    };
    if (manual) this.sound.playServeSuccess();
    this.showToast(
      `ออเดอร์เดลิเวอรี่หมู่บ้าน! ส่ง "${RECIPES[dishId].shortTh}" ให้ ${pick.name} (+฿${rewardCash})`,
      'gold'
    );
    this.emit();
  }

  completeVillageDelivery(): void {
    if (!this.delivery) return;
    const idx = this.carried.findIndex((c) => c.dishId === this.delivery!.dishId);
    if (idx < 0) {
      this.showToast(`ยังไม่มี "${RECIPES[this.delivery.dishId].shortTh}" ในถาด — กลับไปทำที่ร้านแล้ววิ่งมาส่งนะ!`, 'terracotta');
      this.sound.playError();
      return;
    }
    const dlv = this.delivery;
    this.carried.splice(idx, 1);
    this.syncChefTrayVisual();
    const speedBonus = dlv.timeLeft > dlv.maxTime * 0.45 ? 45 : 0;
    const totalPay = dlv.rewardCash + speedBonus;
    this.cash += totalPay;
    this.revenueToday += totalPay;
    this.deliveriesDone += 1;
    this.combo += 2;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.rating = Math.min(5.0, this.rating + 0.16);
    this.family.warmth = Math.min(100, this.family.warmth + 8);
    this.sound.playUpgrade();
    this.spawnPop(new THREE.Vector3(...dlv.targetPos).add(new THREE.Vector3(0, 1.5, 0)), `+฿${totalPay} ส่งด่วนสำเร็จ!`, false);
    this.showToast(dlv.quoteDone + ` (+฿${totalPay}${speedBonus > 0 ? ' รวมโบนัสส่งไว!' : ''})`, 'green');
    this.delivery = null;
    this.deliveryCooldown = 28;
    this.emit();
  }

  closeMiniGame(): void {
    this.miniGame.kind = 'none';
    this.emit();
  }

  talkToNearestFamilyMember(): void {
    const p = this.world.chef.pos;
    const dDad = p.distanceTo(new THREE.Vector3(-17.85, HOME_FLOOR_Y, -2.55));
    const dMom = p.distanceTo(new THREE.Vector3(-14.65, HOME_FLOOR_Y, -3.12));
    const dKid = p.distanceTo(new THREE.Vector3(-19.05, HOME_FLOOR_Y, 0.92));
    if (dKid <= dDad && dKid <= dMom) this.talkToVillager('kid');
    else if (dMom <= dDad) this.talkToVillager('mom');
    else this.talkToVillager('dad');
  }

  talkToVillager(
    npcKey: 'dad' | 'mom' | 'kid' | 'lung_pran' | 'ta_in' | 'yai_sri' | 'kid_bas' | 'chef_keng' | 'vip_vlogger'
  ): void {
    this.sound.unlock();
    this.clearAllInputs();
    this.activeDrawer = 'none';
    const curHearts = this.friendships[npcKey] ?? 0;
    if (curHearts < 1) this.friendships[npcKey] = 1;
    const hearts = this.friendships[npcKey];
    const hasFood = this.carried.length > 0;

    if (npcKey === 'dad') {
      this.activeDialogue = {
        speakerId: 'dad',
        speakerName: 'พ่อสมบูรณ์',
        speakerRole: `เจ้าของสูตรดั้งเดิม · พักฟื้นที่บ้าน (${this.family.fatherRecovery}%)`,
        text: '“เหนื่อยไหมลูก แวะกลับมานั่งพักคุยกับพ่อก่อนเถอะ ขอบใจนะที่ดูแลร้านครัวอีสานแทนพ่อทุกวัน”',
        audioUrl: './audio/npc/dad_home_greet.mp3',
        emotion: 'warm',
        npcKey: 'dad',
        friendshipHearts: Math.max(3, hearts),
        favoriteDish: 'tom_saep',
        choices: [
          { label: 'นวดบำบัดฟื้นฟูขาพ่อ', action: 'dlg-massage', tone: 'success' },
          ...(hasFood ? [{ label: 'ฝากอาหารจากถาดให้พ่อชิม', action: 'dlg-gift', id: 'dad', tone: 'primary' as const }] : []),
          { label: 'คุยกับแม่คำ', action: 'dlg-talk', id: 'mom', tone: 'secondary' },
          { label: 'เปิดหน้าดูแล & แต่งบ้าน', action: 'dlg-open-home', tone: 'secondary' },
        ],
      };
    } else if (npcKey === 'mom') {
      this.activeDialogue = {
        speakerId: 'mom',
        speakerName: 'แม่คำ',
        speakerRole: 'แม่บ้านแสนอบอุ่น · ครัวบ้านสวน',
        text: '“กลับมาบ้านแล้วเหรอลูก แม่ต้มน้ำอุ่นเตรียมไว้ให้แล้ว พ่อเขาคิดถึงลูกทุกวันเลยนะ”',
        audioUrl: './audio/npc/mom_home_greet.mp3',
        emotion: 'warm',
        npcKey: 'mom',
        friendshipHearts: Math.max(3, hearts),
        favoriteDish: 'somtam_thai',
        choices: [
          ...(hasFood ? [{ label: 'ฝากกับข้าวจากร้านให้แม่คำ', action: 'dlg-gift', id: 'mom', tone: 'success' as const }] : []),
          { label: 'คุยกับน้องต้นข้าว', action: 'dlg-talk', id: 'kid', tone: 'primary' },
          { label: 'เปิดหน้าดูแล & แต่งบ้าน', action: 'dlg-open-home', tone: 'secondary' },
        ],
      };
    } else if (npcKey === 'kid') {
      this.activeDialogue = {
        speakerId: 'kid',
        speakerName: 'น้องต้นข้าว',
        speakerRole: 'น้องสาวคนเล็ก · โต๊ะทำการบ้าน',
        text: '“พี่กลับมาแล้ว! วันนี้หนูทำการบ้านเสร็จหมดแล้วนะ เย็นนี้พี่พาหนูไปดูพลุงานวัดด้วยได้ไหม!”',
        audioUrl: './audio/npc/kid_home_greet.mp3',
        emotion: 'happy',
        npcKey: 'kid',
        friendshipHearts: Math.max(3, hearts),
        favoriteDish: 'kai_yang',
        choices: [
          { label: 'จุดพลุงานวัดให้น้องดูเลย!', action: 'dlg-fireworks', tone: 'primary' },
          ...(hasFood ? [{ label: 'แบ่งของอร่อยให้น้องกิน', action: 'dlg-gift', id: 'kid', tone: 'success' as const }] : []),
          { label: 'คุยกับพ่อสมบูรณ์', action: 'dlg-talk', id: 'dad', tone: 'secondary' },
        ],
      };
    } else if (npcKey === 'lung_pran') {
      this.activeDialogue = {
        speakerId: 'lung_pran',
        speakerName: 'ลุงพราน',
        speakerRole: 'เซียนตกปลาประจำหมู่บ้าน · บึงหนองบัว',
        text: '“อ้าว เชฟครัวอีสาน! แวะมาดูลุงตกปลาเหรอ วันนี้ปลาช่อนในบึงหนองบัวตัวเบ้อเริ่มเลยนะ ลองหย่อนเบ็ดดูไหมล่ะ!”',
        audioUrl: './audio/npc/lung_pran_greet.mp3',
        emotion: 'happy',
        npcKey: 'lung_pran',
        friendshipHearts: hearts,
        favoriteDish: 'tom_saep',
        choices: [
          { label: 'ลงเบ็ดตกปลาด้วยกัน!', action: 'dlg-fishing', tone: 'primary' },
          ...(hasFood ? [{ label: 'ฝากอาหารให้ลุงพราน (+2 มิตรภาพ)', action: 'dlg-gift', id: 'lung_pran', tone: 'success' as const }] : []),
        ],
      };
    } else if (npcKey === 'ta_in') {
      this.activeDialogue = {
        speakerId: 'ta_in',
        speakerName: 'ตาอินทร์',
        speakerRole: 'ผู้เฒ่าประจำหมู่บ้าน · หอระฆังหนองบัว',
        text: '“มาแล้วเหรอหลานรัก แวะมาตีระฆังขอพรหน้าศาลาสิ ตาขอให้พ่อเอ็งหายเจ็บขาไวๆ แล้วร้านครัวอีสานขายดีเป็นเทน้ำเทท่าเด้อ”',
        audioUrl: './audio/npc/ta_in_greet.mp3',
        emotion: 'warm',
        npcKey: 'ta_in',
        friendshipHearts: hearts,
        favoriteDish: 'kai_yang',
        choices: [
          { label: 'ตีระฆังขอพรร่วมกับตาอินทร์', action: 'dlg-bell', tone: 'primary' },
          { label: 'หันไปคุยกับยายศรี', action: 'dlg-talk', id: 'yai_sri', tone: 'secondary' },
          ...(hasFood ? [{ label: 'ฝากกับข้าวให้ตาอินทร์', action: 'dlg-gift', id: 'ta_in', tone: 'success' as const }] : []),
        ],
      };
    } else if (npcKey === 'yai_sri') {
      this.activeDialogue = {
        speakerId: 'yai_sri',
        speakerName: 'ยายศรี',
        speakerRole: 'ผู้เฒ่าใจดี · ศาลาฝั่งตะวันตก',
        text: '“หลานเอ๊ย ขยันแบบนี้ยายเห็นแล้วชื่นใจ ว่างๆ ขับซาเล้งแวะเอาส้มตำมาขายหน้าศาลาบ้างนะ ยายรออุดหนุนอยู่”',
        audioUrl: './audio/npc/yai_sri_greet.mp3',
        emotion: 'warm',
        npcKey: 'yai_sri',
        friendshipHearts: hearts,
        favoriteDish: 'somtam_thai',
        choices: [
          { label: 'ตีระฆังขอพรหน้าศาลา', action: 'dlg-bell', tone: 'primary' },
          ...(hasFood ? [{ label: 'ฝากส้มตำให้ยายศรีชิม', action: 'dlg-gift', id: 'yai_sri', tone: 'success' as const }] : []),
          { label: 'คุยกับตาอินทร์', action: 'dlg-talk', id: 'ta_in', tone: 'secondary' },
        ],
      };
    } else if (npcKey === 'kid_bas') {
      this.activeDialogue = {
        speakerId: 'kid_bas',
        speakerName: 'น้องบาส',
        speakerRole: 'หัวหน้าแก๊งตะกร้อ · ลานเด็กเล่นหมู่บ้าน',
        text: '“เฮ้ยพี่เชฟ! พวกผมกำลังเตะตะกร้อวงกันมันส์เลย พี่กล้าลงมาดวลเตะโต้กับพวกผมสักห้าลูกไหมล่ะ!”',
        audioUrl: './audio/npc/kid_bas_greet.mp3',
        emotion: 'excited',
        npcKey: 'kid_bas',
        friendshipHearts: hearts,
        favoriteDish: 'luk_chin',
        choices: [
          { label: 'ลงสนามดวลเตะตะกร้อเลย!', action: 'dlg-takraw', tone: 'primary' },
          ...(hasFood ? [{ label: 'แบ่งของอร่อยให้น้องบาส (+2 มิตรภาพ)', action: 'dlg-gift', id: 'kid_bas', tone: 'success' as const }] : []),
        ],
      };
    } else if (npcKey === 'chef_keng') {
      this.activeDialogue = {
        speakerId: 'chef_keng',
        speakerName: 'เชฟเก่ง',
        speakerRole: 'แชมป์ส้มตำประจำอำเภอ · คู่แข่งสายเดือด',
        text: '“หึ! ได้ยินว่าร้านครัวอีสานกำลังดังเหรอ มาดวลตำส้มตำกับแชมป์อำเภออย่างฉันหน่อยไหม ดูซิใครจะมือไวกว่ากัน!”',
        audioUrl: './audio/npc/chef_keng_intro.mp3',
        emotion: 'smug',
        npcKey: 'chef_keng',
        friendshipHearts: hearts,
        choices: [
          { label: 'รับคำท้า! เริ่มศึกดวลทันที!', action: 'dlg-start-duel', tone: 'primary' },
        ],
      };
    } else if (npcKey === 'vip_vlogger') {
      this.activeDialogue = {
        speakerId: 'vip_vlogger',
        speakerName: 'พี่เอก พากินแซ่บ',
        speakerRole: 'ยูทูบเบอร์สายกิน 2 ล้านซับ · แขก VIP',
        text: '“สวัสดีครับทุกคน! วันนี้พี่เอกพากินแซ่บพามาบุกร้านครัวอีสานในตำนาน เดี๋ยวเรามาชิมกันสดๆ เลยว่าจะเด็ดสมคำร่ำลือแค่ไหน!”',
        audioUrl: './audio/npc/vip_vlogger_greet.mp3',
        emotion: 'excited',
        npcKey: 'vip_vlogger',
        friendshipHearts: Math.max(2, hearts),
        choices: [
          { label: 'จัดเต็มเมนูเด็ดให้พี่เอกเลย!', action: 'close-dialogue', tone: 'success' },
        ],
      };
    }
    this.saveState();
    this.emit();
  }

  giftDishToVillager(npcKey: string): void {
    this.sound.unlock();
    if (this.carried.length === 0) {
      this.showToast('ยังไม่มีอาหารบนถาดสำหรับฝากชาวบ้าน', 'terracotta');
      this.sound.playError();
      return;
    }
    const item = this.carried.pop()!;
    this.syncChefTrayVisual();
    const cur = this.friendships[npcKey] ?? 1;
    const next = Math.min(5, cur + 2);
    this.friendships[npcKey] = next;
    this.family.warmth = Math.min(100, this.family.warmth + 12);
    if (npcKey === 'dad' || npcKey === 'mom' || npcKey === 'kid') {
      this.family.mealsShared += 1;
      this.family.fatherRecovery = Math.min(100, this.family.fatherRecovery + 6);
      this.family.homeBuffActive = true;
    } else {
      const tipGift = Math.round((RECIPES[item.dishId]?.price ?? 70) * 1.15);
      this.cash += tipGift;
      this.rating = Math.min(5.0, this.rating + 0.08);
    }
    this.sound.playServeSuccess();
    this.world.spawnCoinBurst(this.world.chef.pos, 10);

    const giftAudio: Record<string, string> = {
      dad: './audio/npc/dad_home_gift.mp3',
      mom: './audio/npc/mom_home_gift.mp3',
      lung_pran: './audio/npc/lung_pran_gift.mp3',
    };
    const giftText: Record<string, string> = {
      dad: '“โอ้โห หอมกลิ่นครกกลิ่นเตาถ่านเหมือนฝีมือพ่อเป๊ะเลยลูก! กินแล้วมีแรงขึ้นตั้งเยอะ”',
      mom: '“ขอบใจมากนะลูก เอาของอร่อยจากร้านมาฝากแม่กับพ่อด้วย แบบนี้ครอบครัวเรามีกำลังใจสู้ต่อแน่นอน”',
      lung_pran: '“โอ๊ย! เอากับข้าวร้อนๆ มาฝากถึงสะพานปลาเลยเหรอ! แซ่บคักหลาย เดี๋ยวลุงสอนสูตรปลาเผาเกลือเด็ดๆ ให้เลย!”',
    };
    if (this.activeDialogue) {
      this.activeDialogue = {
        ...this.activeDialogue,
        text: giftText[npcKey] ?? `“ขอบใจมากนะเชฟ! ${RECIPES[item.dishId].shortTh} อร่อยสุดยอดจริงๆ! (มิตรภาพเพิ่มเป็น ${next}/5 ดวง)”`,
        audioUrl: giftAudio[npcKey] ?? '',
        emotion: 'excited',
        friendshipHearts: next,
        choices: [{ label: 'ยินดีเลยครับ!', action: 'close-dialogue', tone: 'success' }],
      };
    }
    if (next >= 3 && cur < 3) {
      this.freshnessBonus = Math.min(1.0, this.freshnessBonus + 0.05);
      this.showToast(`สนิทกับชาวบ้านถึงระดับ 3 ดวง! ได้รับเคล็ดลับวัตถุดิบ (+5% ราคาอาหาร) และความอบอุ่น!`, 'green');
    } else {
      this.showToast(`มอบ "${RECIPES[item.dishId].shortTh}" เรียบร้อย! (มิตรภาพ ${next}/5 ดวง)`, 'green');
    }
    this.saveState();
    this.emit();
  }

  petNearestVillageDog(): void {
    this.sound.unlock();
    const dog = this.world.village.petNearestDog(this.world.chef.pos, 3.2);
    if (!dog) return;
    this.dogPetsCount += 1;
    this.family.warmth = Math.min(100, this.family.warmth + 4);
    this.sound.playServeSuccess();
    if (!this.companionDogActive && this.dogPetsCount >= 3) {
      this.companionDogActive = true;
      this.world.companionDogActive = true;
      this.spawnPop(dog.root.position.clone().add(new THREE.Vector3(0, 1.0, 0)), 'เจ้าทองขอเป็นคู่หู!', false);
      this.showToast('เจ้าทองสนิทกับคุณแล้ว! ตอนนี้เจ้าทองจะวิ่งตามคุณทั่วหมู่บ้านและช่วยเรียกลูกค้าที่ร้าน!', 'green');
    } else {
      const rem = Math.max(0, 3 - this.dogPetsCount);
      this.spawnPop(dog.root.position.clone().add(new THREE.Vector3(0, 0.9, 0)), `${dog.name} ดีใจกระดิกหาง!`, false);
      this.showToast(
        this.companionDogActive
          ? `ลูบหัว "${dog.name}" น้องหมาคู่หูกระดิกหางดีใจ (+4 ความอบอุ่น)`
          : `ลูบหัว "${dog.name}" (+4 ความอบอุ่น · ลูบอีก ${rem} ครั้งชวนเจ้าทองเป็นคู่หู!)`,
        'green'
      );
    }
    this.saveState();
    this.emit();
  }

  ringTempleBell(): void {
    this.sound.unlock();
    this.rating = Math.min(5.0, this.rating + 0.05);
    this.family.warmth = Math.min(100, this.family.warmth + 5);
    this.sound.playUpgrade();
    this.spawnPop(new THREE.Vector3(-27.8, 2.3, 0.4), 'เหง่งหง่าง... ขอพรค้าขายร่ำรวย', false);
    this.showToast('ตีระฆังขอพรประจำหมู่บ้าน ขอให้พ่อหายไวๆ และร้านครัวอีสานขายดี!', 'gold');
    this.emit();
  }

  visitVillage(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    this.clearAllInputs();
    this.cameraMode = 'overview';
    this.activeDrawer = 'none';
    this.world.chef.pos.set(14.5, 0.06, 3.6);
    this.world.chef.root.position.copy(this.world.chef.pos);
    this.world.chef.target = null;
    this.viewYaw = Math.PI;
    if (this.viewPerspective === 'iso') this.viewPerspective = 'tp';
    this.inHome = false;
    this.sound.playPlate();
    this.showToast('มาถึงหมู่บ้านหนองบัวอีสาน — เดินดูเด็กเล่นตะกร้อ ลูบหัวน้องหมา หรือไปตกปลาที่บึงได้เลย!', 'green');
    this.emit();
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
        u.cost = Math.round(u.cost * 1.85);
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
    item.cost = Math.round(item.cost * 1.65);
    if (item.kind === 'quality_boost') {
      this.freshnessBonus = Math.min(0.32, this.freshnessBonus + 0.05);
    } else if (item.kind === 'tip_boost') {
      this.tipBonusExtra = Math.min(0.12, this.tipBonusExtra + 0.03);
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
    if (this.mortar.readyToPlate && this.mortar.matchedRecipe) {
      this.showToast('ส้มตำพร้อมเสิร์ฟแล้ว กด "จัดจาน" ก่อนเริ่มครกใหม่', 'gold');
      return;
    }
    if (!this.mortar.ingredientsAdded.includes(id)) {
      this.mortar.ingredientsAdded.push(id);
    }
    this.sound.playIngredientDrop();
    this.world.spawnIngredientIntoMortar(id);
    this.evaluateMortarRecipe();
    if (this.mortar.readyToPlate && this.mortar.matchedRecipe) {
      this.showToast(`ครบสูตร "${RECIPES[this.mortar.matchedRecipe].nameTh}" แล้ว! กด "จัดจาน" ได้เลย`, 'green');
    }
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
    } else {
      this.mortar.matchedRecipe = null;
    }
  }

  autoFillRecipe(dishId: DishId): void {
    this.sound.unlock();
    if (this.mortar.readyToPlate && this.mortar.matchedRecipe) {
      this.showToast('ครกนี้พร้อมจัดจานแล้ว กด "จัดจาน" ก่อนเริ่มจานใหม่', 'gold');
      return;
    }
    const req = RECIPES[dishId]?.ingredients;
    if (!req) return;
    const missing = req.filter((id) => !this.mortar.ingredientsAdded.includes(id));
    if (missing.length === 0) {
      this.evaluateMortarRecipe();
      this.showToast(
        this.mortar.readyToPlate ? 'ส่วนผสมครบแล้ว กด "จัดจาน" ได้เลย' : 'ใส่วัตถุดิบครบแล้ว กดตำได้เลย',
        'green'
      );
      this.emit();
      return;
    }
    missing.forEach((id, idx) => {
      setTimeout(() => {
        this.addIngredient(id);
      }, idx * 75);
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
    const inSweet = this.mortar.sweetSpotPos >= 0.36 && this.mortar.sweetSpotPos <= 0.64;
    const basePower = 1 + this.getUpgradeLevel('mortar_stone') * 0.45 + (this.isStaffHired('bua') ? 0.5 : 0);
    const power = inSweet ? basePower * 1.55 : basePower;
    if (inSweet) {
      this.mortar.sweetHits = Math.min(4, this.mortar.sweetHits + 1);
      this.sound.playSweetHit();
      this.spawnPop(MORTAR_POS.clone().add(new THREE.Vector3(0, 0.48, 0)), 'ตำนัวเป๊ะ!');
    }
    this.mortar.pounds = Math.min(this.mortar.targetPounds, this.mortar.pounds + power);
    const fillRatio = Math.min(1, this.mortar.ingredientsAdded.length / 7);
    this.sound.playMortarPound(inSweet ? 1.32 : 1.05 + Math.random() * 0.14, fillRatio, inSweet);
    this.world.triggerPestlePound();
    if (this.mortar.pounds >= this.mortar.targetPounds) {
      this.mortar.readyToPlate = true;
      this.showToast(
        this.mortar.matchedRecipe
          ? `${RECIPES[this.mortar.matchedRecipe].nameTh} ตำเสร็จแล้ว กด "จัดจาน" ได้เลย`
          : 'ตำละเอียดแล้วแต่ส่วนผสมยังไม่ครบ — กดปุ่มชื่อเมนูด้านบนเพื่อเติมส่วนผสมที่ขาดฟรีทันที!',
        this.mortar.matchedRecipe ? 'green' : 'gold'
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
      sweetSpotPos: 0.5,
      sweetHits: 0,
    };
    this.world.clearMortarVisual();
    this.emit();
  }

  plateMortar(): void {
    this.sound.unlock();
    if (!this.mortar.readyToPlate) return;
    if (!this.mortar.matchedRecipe) {
      this.sound.playError();
      this.showToast('ส่วนผสมยังไม่ครบตามสูตร — กดชื่อเมนู (เช่น ตำไทย / ปูปลาร้า) ด้านบนเพื่อเติมส่วนผสมที่ขาดฟรีได้เลย!', 'gold');
      return;
    }
    if (this.carried.length >= 3) {
      this.sound.playError();
      this.showToast('ถาดเสิร์ฟเต็ม (3/3) — กดที่จานในถาดเพื่อทิ้ง หรือกด "พักจาน" วางบนเคาน์เตอร์', 'terracotta');
      return;
    }
    const sweetBonus = this.mortar.sweetHits * 0.025;
    const quality = Math.min(
      1.25,
      1.0 + this.getUpgradeLevel('mortar_stone') * 0.06 + (this.isStaffHired('bua') ? 0.05 : 0) + sweetBonus
    );
    const dishId = this.mortar.matchedRecipe;
    const chiliCount = this.mortar.ingredientsAdded.filter((i) => i === 'chili').length;
    const spiceLevel: SpiceLevel = chiliCount === 0 ? 'mild' : chiliCount >= 2 ? 'fiery' : 'medium';
    this.carried.push({ dishId, quality, spiceLevel });
    this.syncChefTrayVisual();
    this.sound.playPlate();
    this.spawnPop(
      MORTAR_POS.clone().add(new THREE.Vector3(0, 0.45, 0)),
      sweetBonus >= 0.16 ? `ตำนัวระดับเชฟ!` : `ได้${RECIPES[dishId].shortTh}`
    );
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
        this.showToast('ถาดเสิร์ฟเต็ม (3/3) — กดที่จานในถาดเพื่อทิ้ง หรือกด "พักจาน" วางบนเคาน์เตอร์', 'terracotta');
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
    if (dishId === 'tom_saep') {
      this.ladleTomSaep();
      return;
    }
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.carried.length >= 3) {
      this.sound.playError();
      this.showToast('ถาดเสิร์ฟเต็ม (3/3) — กดที่จานในถาดเพื่อทิ้ง หรือกด "พักจาน" วางบนเคาน์เตอร์', 'terracotta');
      return;
    }
    this.carried.push({ dishId: 'khao_niao', quality: 1.0 });
    this.syncChefTrayVisual();
    this.sound.playPlate();
    this.spawnPop(STEAMER_POS.clone().add(new THREE.Vector3(0, 0.55, 0)), 'ได้ข้าวเหนียว');
    this.world.chef.target = null;
    this.pendingAction = null;
    this.isPointerDown = false;
    this.isDraggingView = false;
    this.cameraMode = 'overview';
    this.emit();
  }

  ladleTomSaep(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (!this.unlockedDishes.includes('tom_saep')) {
      this.showToast('เปิดสมุดสูตรของพ่อเพื่อเรียนรู้ "ต้มแซ่บหม้อดิน" ก่อนตักเสิร์ฟ', 'gold');
      return;
    }
    if (this.carried.length >= 3) {
      this.sound.playError();
      this.showToast('ถาดเสิร์ฟเต็ม (3/3) — กดที่จานในถาดเพื่อทิ้ง หรือกด "พักจาน" วางบนเคาน์เตอร์', 'terracotta');
      return;
    }
    this.carried.push({ dishId: 'tom_saep', quality: 1.15 });
    this.syncChefTrayVisual();
    this.world.triggerTomSaepLadle();
    this.sound.playSizzle();
    this.sound.playPlate();
    this.spawnPop(TOMSAEP_POS.clone().add(new THREE.Vector3(0, 0.58, 0)), 'ตักต้มแซ่บหม้อดิน!');
    this.world.chef.target = null;
    this.pendingAction = null;
    this.isPointerDown = false;
    this.isDraggingView = false;
    this.cameraMode = 'overview';
    this.emit();
  }

  openLaabStation(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (!this.unlockedDishes.includes('laab_moo')) {
      this.showToast('เปิดสมุดสูตรของพ่อเพื่อฝึกทำ "ลาบหมูคั่วข้าวคั่ว" ก่อนใช้งานหม้อคลุกลาบ', 'gold');
      return;
    }
    this.setCameraMode('laab');
  }

  addLaabIngredient(id: LaabIngredientId): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (!this.laab.ingredientsAdded.includes(id)) {
      this.laab.ingredientsAdded.push(id);
      this.world.syncLaabPotVisual(this.laab.ingredientsAdded);
    }
    this.sound.playIngredientDrop();
    if (id === 'minced_pork') this.sound.playSizzle();
    if (this.laab.tosses >= this.laab.targetTosses && this.laab.ingredientsAdded.length >= LAAB_INGREDIENTS.length) {
      this.laab.readyToPlate = true;
    }
    this.emit();
  }

  autoFillLaab(): void {
    this.sound.unlock();
    const missing = LAAB_INGREDIENTS.map((i) => i.id).filter((id) => !this.laab.ingredientsAdded.includes(id));
    if (missing.length === 0) {
      this.showToast('ใส่เครื่องลาบครบแล้ว กด "คลุกลาบ" ได้เลย!', 'green');
      return;
    }
    missing.forEach((id, idx) => {
      setTimeout(() => this.addLaabIngredient(id), idx * 75);
    });
  }

  tossLaab(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.laab.ingredientsAdded.length === 0) {
      this.sound.playError();
      this.showToast('ใส่หมูสับรวนและเครื่องลาบลงหม้อก่อนคลุก!', 'terracotta');
      return;
    }
    if (this.laab.readyToPlate) {
      this.plateLaab();
      return;
    }
    this.laab.tosses = Math.min(this.laab.targetTosses, this.laab.tosses + 1);
    this.world.triggerLaabToss();
    this.sound.playSizzle();
    if (this.laab.tosses >= this.laab.targetTosses) {
      const complete = this.laab.ingredientsAdded.length >= LAAB_INGREDIENTS.length;
      this.laab.readyToPlate = complete;
      this.showToast(
        complete
          ? 'ลาบหมูคั่วข้าวคั่วหอมกรุ่นพร้อมแล้ว กด "ตักใส่จาน" ได้เลย!'
          : 'คลุกเข้าที่แล้วแต่เครื่องยังไม่ครบ — กด "ใส่เครื่องครบสูตร" ด้านบนเพื่อเติมฟรี!',
        complete ? 'green' : 'gold'
      );
    }
    this.emit();
  }

  resetLaab(): void {
    this.laab = {
      ingredientsAdded: [],
      tosses: 0,
      targetTosses: 5,
      readyToPlate: false,
    };
    this.world.syncLaabPotVisual([]);
    this.emit();
  }

  plateLaab(): void {
    this.sound.unlock();
    if (this.laab.ingredientsAdded.length < LAAB_INGREDIENTS.length) {
      this.sound.playError();
      this.showToast('ใส่เครื่องลาบให้ครบ 6 อย่างก่อนตักใส่จาน', 'gold');
      return;
    }
    if (this.carried.length >= 3) {
      this.sound.playError();
      this.showToast('ถาดเสิร์ฟเต็ม (3/3) — กดที่จานในถาดเพื่อทิ้ง หรือกด "พักจาน"', 'terracotta');
      return;
    }
    this.carried.push({ dishId: 'laab_moo', quality: 1.12 });
    this.syncChefTrayVisual();
    this.sound.playPlate();
    this.spawnPop(LAAB_POS.clone().add(new THREE.Vector3(0, 0.45, 0)), 'ได้ลาบหมูคั่วข้าวคั่ว!');
    this.resetLaab();
    this.world.chef.target = null;
    this.pendingAction = null;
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
      // Support serving EITHER main dish OR extra family-set dish!
      const mainIdx = this.carried.findIndex((c) => c.dishId === t.order!.dishId);
      const extraIdx = t.order.extraDishId ? this.carried.findIndex((c) => c.dishId === t.order!.extraDishId) : -1;
      if (mainIdx === -1 && extraIdx === -1) {
        this.sound.playError();
        const need = t.order.extraDishId
          ? `${RECIPES[t.order.dishId].shortTh} และ ${RECIPES[t.order.extraDishId].shortTh}`
          : RECIPES[t.order.dishId].nameTh;
        this.showToast(`ลูกค้าต้องการ ${need}`, 'terracotta');
        return;
      }
      if (t.order.extraDishId) {
        const useExtra = mainIdx === -1;
        const dish = this.carried.splice(useExtra ? extraIdx : mainIdx, 1)[0];
        this.syncChefTrayVisual();
        if (useExtra) {
          t.order.extraDishId = undefined;
        } else {
          t.order.dishId = t.order.extraDishId;
          t.order.extraDishId = undefined;
        }
        // Keep waiting with refreshed patience bonus for the second dish of the family set!
        t.order.patience = Math.min(1, t.order.patience + 0.32);
        const tv = this.world.tableVisuals[t.index];
        tv.dishGroup.add(this.world.createDishMesh(dish.dishId));
        this.sound.playPlate();
        this.spawnPop(TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0, 1.35, 0)), `เสิร์ฟ 1/2 เหลือ ${RECIPES[t.order.dishId].shortTh}`);
        this.emit();
        return;
      }
      const dish = this.carried.splice(mainIdx, 1)[0];
      this.syncChefTrayVisual();
      this.completeOrder(t, dish.quality, dish.spiceLevel);
    }
  }

  private completeOrder(t: TableState, quality: number, servedSpice?: SpiceLevel): void {
    if (!t.order) return;
    const ord = t.order;
    const recipe = RECIPES[ord.dishId];
    // Realistic additive & capped restaurant economy (no multi-thousand-baht Som Tam inflation!)
    const signBonus = this.getUpgradeLevel('signage') * 0.05;
    const tableCraftBonus = this.getUpgradeLevel('table_craft') * 0.04;
    const prepBonus = this.getUpgradeLevel('prep_station') * 0.04;
    const steamerBonus = recipe.category === 'steamer' ? this.getUpgradeLevel('steamer_pro') * 0.06 : 0;
    const rainHotBonus =
      this.weather === 'rain' && (ord.dishId === 'tom_saep' || recipe.category === 'grill') ? 0.20 : 0;
    const featuredBonus = ord.dishId === this.dailyFeaturedDish ? 0.20 : 0;
    const touristBonus = this.dailyEvent === 'tourist_wave' ? 0.10 : 0;
    const prestigeBonus = this.prestigeLevel * 0.08;
    const prevDishCount = this.dishMastery[ord.dishId] ?? 0;
    const prevMastery = getDishMasteryLevel(prevDishCount);
    const feverMult = this.getFeverMultiplier();
    const dadBonus = this.debtCleared ? 0.06 : 0;
    const archBonus = ord.archetype === 'family' ? 0.24 : ord.archetype === 'foodie' ? 0.16 : 0;
    const freshCapped = Math.min(0.32, this.freshnessBonus);

    const totalMult = Math.min(
      2.15,
      (1 +
        (quality - 1) +
        signBonus +
        tableCraftBonus +
        prepBonus +
        steamerBonus +
        rainHotBonus +
        featuredBonus +
        touristBonus +
        prestigeBonus +
        prevMastery.priceBonus +
        dadBonus +
        freshCapped +
        archBonus) *
        feverMult
    );
    const price = Math.round(recipe.price * totalMult);

    const lanternTip = this.getUpgradeLevel('lanterns') * 0.03;
    const coolerTip = this.getUpgradeLevel('water_cooler') * 0.02;
    const buaTip = this.isStaffHired('bua') ? 0.06 : 0;
    const workerFastTip = ord.archetype === 'worker' && ord.patience > 0.5 ? 0.10 : 0;
    const viralTip = this.viralBoost ? 0.05 : 0;
    const marketFairTip = this.dailyEvent === 'market_fair' ? 0.06 : 0;
    const spiceMatch = Boolean(ord.spiceLevel && servedSpice && servedSpice === ord.spiceLevel);
    const spiceTip = spiceMatch ? 0.07 : 0;
    const homeBuffTip = this.family.homeBuffActive ? 0.05 : 0;
    const tipRatio = Math.min(
      0.34,
      Math.max(
        0.03,
        ord.patience * 0.14 + lanternTip + coolerTip + buaTip + workerFastTip + viralTip + marketFairTip + homeBuffTip + spiceTip + Math.min(0.12, this.tipBonusExtra)
      )
    );
    const tip = Math.round(price * tipRatio);
    const praiseQuotes = [
      'แซ่บคัก! นัวปลาร้าถึงใจ!',
      'หอมเตาถ่าน อร่อยเด็ด!',
      'เผ็ดสะใจ เอาทิปไปเลย!',
      'สมคำร่ำลือ ครัวอีสาน!',
      'กินแล้วติดใจ 5 ดาวเต็ม!',
    ];
    this.world.spawnCoinBurst(TABLE_POSITIONS[t.index], spiceMatch ? 12 : 8);
    this.spawnPop(
      TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0, 1.85, 0)),
      spiceMatch ? 'เผ็ดตรงใจเป๊ะ!! (+ทิปพิเศษ)' : praiseQuotes[this.totalServedLifetime % praiseQuotes.length],
      false
    );

    const prevRank = getChefRank(this.totalServedLifetime).current.level;
    this.cash += price + tip;
    this.revenueToday += price;
    this.tipsToday += tip;
    this.servedToday += 1;
    this.totalServedLifetime += 1;
    if (recipe.category === 'grill') this.grillServedToday += 1;
    this.dishMastery[ord.dishId] = prevDishCount + 1;
    const newMastery = getDishMasteryLevel(prevDishCount + 1);
    const newRank = getChefRank(this.totalServedLifetime).current;

    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const ratingGain = (ord.archetype === 'foodie' ? 0.22 : 0.04) * (this.dailyEvent === 'market_fair' ? 1.5 : 1.0);
    this.rating = Math.min(5.0, this.rating + ratingGain);

    if (newRank.level > prevRank) {
      this.sound.playUpgrade();
      this.showToast(`เลื่อนระดับเชฟ! ระดับ ${newRank.level}: "${newRank.titleTh}"`, 'green');
    } else if (newMastery.level > prevMastery.level) {
      this.sound.playUpgrade();
      this.showToast(
        `ชำนาญเมนู "${recipe.shortTh}" Lv.${newMastery.level}! ราคาขาย +${Math.round(newMastery.priceBonus * 100)}% ถาวร`,
        'green'
      );
    } else if (ord.archetype === 'foodie') {
      this.viralNextDay = true;
      this.showToast('นักชิมประทับใจมาก! รีวิวร้านช่วยปลุกกระแสไวรัลในวันพรุ่งนี้!', 'green');
    } else if (this.combo === 3 || this.combo === 5 || this.combo === 8) {
      this.sound.playSweetHit();
      this.showToast(`มือทองไฟลุก! คอมโบ ${this.combo} จานติด — คูณรายได้ x${this.getFeverMultiplier().toFixed(2)}!`, 'green');
    }
    this.updateDailyChallengeProgress();

    // Put plated dish on the table!
    const tv = this.world.tableVisuals[t.index];
    while (tv.dishGroup.children.length > 0) tv.dishGroup.remove(tv.dishGroup.children[0]);
    tv.dishGroup.add(this.world.createDishMesh(ord.dishId));

    ord.served = true;
    t.order = null;
    t.status = 'eating';
    t.eatTimer = 7.5 + Math.random() * 2.5;

    this.sound.playServeSuccess();
    this.spawnPop(
      TABLE_POSITIONS[t.index].clone().add(new THREE.Vector3(0, 1.35, 0)),
      feverMult > 1 ? `+฿${price + tip} (x${feverMult.toFixed(2)})` : `+฿${price + tip}`
    );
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

  /** Find the carried index least needed by waiting tables (for smart discard / parking) */
  private pickUnneededCarriedIndex(): number {
    if (this.carried.length === 0) return -1;
    const needed = new Set<DishId>();
    for (const t of this.tables) {
      if (t.status === 'waiting' && t.order) {
        needed.add(t.order.dishId);
        if (t.order.extraDishId) needed.add(t.order.extraDishId);
      }
    }
    for (let i = this.carried.length - 1; i >= 0; i--) {
      if (!needed.has(this.carried[i].dishId)) return i;
    }
    return this.carried.length - 1;
  }

  discardCarriedSlot(index: number): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (index < 0 || index >= this.carried.length) return;
    const [removed] = this.carried.splice(index, 1);
    this.syncChefTrayVisual();
    this.sound.playIngredientDrop();
    this.spawnPop(this.world.chef.pos.clone().add(new THREE.Vector3(0, 1.55, 0)), `ทิ้ง${RECIPES[removed.dishId].shortTh}`, true);
    this.showToast(`ทิ้ง "${RECIPES[removed.dishId].nameTh}" ออกจากถาดแล้ว`, 'gold');
    this.emit();
  }

  discardUnwantedOrLast(): void {
    if (this.carried.length === 0) {
      this.showToast('ถาดเสิร์ฟว่างอยู่แล้ว ไม่มีจานให้ทิ้ง', 'gold');
      return;
    }
    const idx = this.pickUnneededCarriedIndex();
    this.discardCarriedSlot(idx);
  }

  clearTray(): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.carried.length === 0) {
      this.showToast('ถาดเสิร์ฟว่างอยู่แล้ว', 'gold');
      return;
    }
    const count = this.carried.length;
    this.carried = [];
    this.syncChefTrayVisual();
    this.sound.playIngredientDrop();
    this.spawnPop(TRASH_POS.clone().add(new THREE.Vector3(0, 0.85, 0)), `เททิ้ง ${count} จาน`, true);
    this.showToast(`เทอาหารในถาดทิ้งทั้งหมด ${count} จานแล้ว`, 'gold');
    this.emit();
  }

  parkCarriedDish(index?: number): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.carried.length === 0) {
      this.showToast('ยังไม่มีจานในถาดให้วางพัก', 'gold');
      return;
    }
    if (this.heldDishes.length >= 3) {
      this.sound.playError();
      this.showToast('ที่พักจานบนเคาน์เตอร์เต็มแล้ว (3/3) — กดที่จานพักเพื่อหยิบหรือทิ้งจานในถาด', 'terracotta');
      return;
    }
    const idx = typeof index === 'number' && index >= 0 && index < this.carried.length ? index : this.pickUnneededCarriedIndex();
    const [dish] = this.carried.splice(idx, 1);
    this.heldDishes.push(dish);
    this.syncChefTrayVisual();
    this.world.syncHeldDishesVisual(this.heldDishes);
    this.sound.playPlate();
    this.spawnPop(HOLD_POS.clone().add(new THREE.Vector3(0, 0.42, 0)), `พัก${RECIPES[dish.dishId].shortTh}`);
    this.showToast(`วางพัก "${RECIPES[dish.dishId].nameTh}" ไว้บนเคาน์เตอร์แล้ว (หยิบมาเสิร์ฟทีหลังได้)`, 'green');
    this.emit();
  }

  retrieveHeldDish(index?: number): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (this.heldDishes.length === 0) {
      this.showToast('ยังไม่มีจานวางพักไว้บนเคาน์เตอร์', 'gold');
      return;
    }
    if (this.carried.length >= 3) {
      this.sound.playError();
      this.showToast('ถาดเสิร์ฟเต็ม (3/3) — เสิร์ฟหรือทิ้งจานในถาดก่อนหยิบจานพัก', 'terracotta');
      return;
    }
    let idx = typeof index === 'number' && index >= 0 && index < this.heldDishes.length ? index : -1;
    if (idx === -1) {
      // Prefer retrieving a dish that matches a currently waiting order!
      const needed = new Set<DishId>();
      for (const t of this.tables) {
        if (t.status === 'waiting' && t.order) {
          needed.add(t.order.dishId);
          if (t.order.extraDishId) needed.add(t.order.extraDishId);
        }
      }
      idx = this.heldDishes.findIndex((d) => needed.has(d.dishId));
      if (idx === -1) idx = 0;
    }
    const [dish] = this.heldDishes.splice(idx, 1);
    this.carried.push(dish);
    this.syncChefTrayVisual();
    this.world.syncHeldDishesVisual(this.heldDishes);
    this.sound.playPlate();
    this.spawnPop(HOLD_POS.clone().add(new THREE.Vector3(0, 0.42, 0)), `หยิบ${RECIPES[dish.dishId].shortTh}`);
    this.showToast(`หยิบ "${RECIPES[dish.dishId].nameTh}" จากที่พักจานกลับมาถือแล้ว`, 'green');
    this.emit();
  }

  interactHoldShelf(): void {
    if (this.carried.length > 0 && this.heldDishes.length < 3) {
      this.parkCarriedDish();
    } else if (this.heldDishes.length > 0 && this.carried.length < 3) {
      this.retrieveHeldDish();
    } else if (this.heldDishes.length >= 3) {
      this.showToast('ที่พักจานเต็มแล้ว (3/3) กดที่จานพักเพื่อหยิบคืน', 'terracotta');
    } else {
      this.showToast('ที่พักจานว่าง — ถืออาหารมาวางพักไว้บนเคาน์เตอร์ได้เลย', 'gold');
    }
  }

  private spawnCustomer(): void {
    const open = this.tables.filter((t) => t.status === 'empty' && t.index < this.unlockedTableCount());
    if (open.length === 0) return;
    const table = open[Math.floor(Math.random() * open.length)];

    // Menu pool includes any unlocked dishes from the Wet Market! Featured dish & rainy soup are ordered more often!
    const menu = this.unlockedDishes;
    let dishId = menu[Math.floor(Math.random() * menu.length)];
    if (this.weather === 'rain' && menu.includes('tom_saep') && Math.random() < 0.42) {
      dishId = 'tom_saep';
    } else if (menu.includes(this.dailyFeaturedDish) && Math.random() < 0.32) {
      dishId = this.dailyFeaturedDish;
    }

    // Varied Customer Archetypes for dynamic excitement & tips!
    let archetype: CustomerArchetype = 'regular';
    const roll = Math.random();
    const touristBoost = this.dailyEvent === 'tourist_wave' ? 0.14 : 0;
    if (this.day >= 1 && this.servedToday >= 2 && roll < 0.14 + touristBoost) archetype = 'foodie';
    else if (this.servedToday >= 1 && roll < 0.34) archetype = 'worker';
    else if (this.servedToday >= 2 && roll < 0.52 + touristBoost) archetype = 'family';

    let extraDishId: DishId | undefined;
    if (archetype === 'family') {
      const others = menu.filter((d) => d !== dishId);
      extraDishId = others.length > 0 ? others[Math.floor(Math.random() * others.length)] : 'khao_niao';
    }

    const patienceBonus = this.getUpgradeLevel('lanterns') * 10 + this.getUpgradeLevel('water_cooler') * 9;
    const basePatience = archetype === 'worker' ? 50 : archetype === 'family' ? 78 : 65;
    const maxPatience = basePatience + patienceBonus;

    const id = `ord_${this.nextId++}`;
    const shirts = ['#426378', '#8c4f3a', '#4d6b47', '#9e7c44', '#6b4f6b', '#525252', '#2f6d6a', '#a85a4c'];
    const skins = ['#e3b996', '#d6a57f', '#c7926b', '#deaf8a', '#b9825c'];
    const pants = ['#272c36', '#332922', '#262626', '#3d392e', '#1e2c38'];
    const hairs: ('short' | 'bun' | 'bob' | 'cap' | 'ngob')[] = ['short', 'bun', 'bob', 'cap', 'ngob'];
    const hairColors = ['#181310', '#2e1e16', '#3d2a1e', '#4c4947', '#1c1816'];
    const hatColors = ['#26456b', '#7a3428', '#33593a', '#524438'];
    const hairChoice = archetype === 'foodie' ? 'cap' : hairs[Math.floor(Math.random() * hairs.length)];
    const isShortLike = hairChoice === 'short' || hairChoice === 'cap' || hairChoice === 'ngob';
    const rig = this.world.createCharacter(
      archetype === 'foodie' ? '#c97e2a' : shirts[Math.floor(Math.random() * shirts.length)],
      '#d9cbb8',
      hairColors[Math.floor(Math.random() * hairColors.length)],
      false,
      {
        hair: hairChoice,
        showApron: false,
        skinColor: skins[Math.floor(Math.random() * skins.length)],
        pantsColor: pants[Math.floor(Math.random() * pants.length)],
        heightScale: 0.93 + Math.random() * 0.12,
        glasses: archetype === 'foodie' ? true : Math.random() < 0.34,
        mustache: isShortLike && Math.random() < 0.36,
        bag: archetype === 'foodie' || (!isShortLike && Math.random() < 0.45),
        scarf: Math.random() < 0.18,
        hatColor: archetype === 'foodie' ? '#b83c28' : hatColors[Math.floor(Math.random() * hatColors.length)],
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
    const spicePool: SpiceLevel[] = ['mild', 'medium', 'fiery'];
    const spiceLevel = RECIPES[dishId].category === 'mortar' ? spicePool[Math.floor(Math.random() * spicePool.length)] : undefined;
    table.order = {
      id,
      tableIndex: table.index,
      dishId,
      extraDishId,
      spiceLevel,
      archetype,
      patience: 1.0,
      maxPatience,
      served: false,
    };
    if (archetype === 'foodie') {
      this.showToast(`พี่เอก พากินแซ่บ (VIP) มานั่งโต๊ะ ${table.index + 1}! เสิร์ฟให้ไวเพื่อปลุกกระแสไวรัล!`, 'gold');
    }
    this.emit();
  }

  notify(text: string, tone: ToastNotice['tone'] = 'gold'): void {
    this.showToast(text, tone);
    this.emit();
  }

  private pickFeaturedDish(): DishId {
    const candidates = this.unlockedDishes.filter((d) => d !== 'khao_niao' && d !== this.dailyFeaturedDish);
    const pool = candidates.length > 0 ? candidates : this.unlockedDishes;
    return pool[Math.floor(Math.random() * pool.length)] ?? 'somtam_thai';
  }

  /** 1-tap smart order slip shortcut: serve if carrying, retrieve if held, or jump straight to cooking station! */
  quickActOrder(tableIndex: number): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    const t = this.tables[tableIndex];
    if (!t || t.status !== 'waiting' || !t.order) return;
    const needed: DishId[] = t.order.extraDishId ? [t.order.dishId, t.order.extraDishId] : [t.order.dishId];

    // 1. Already carrying a matching dish -> walk straight to table & serve!
    if (this.carried.some((c) => needed.includes(c.dishId))) {
      this.activeDrawer = 'none';
      this.cameraMode = 'overview';
      const dest = TABLE_POSITIONS[tableIndex].clone().add(new THREE.Vector3(tableIndex % 2 === 0 ? 1.18 : -1.18, 0, 0));
      this.world.chef.target = dest;
      this.pendingAction = () => this.interactTable(tableIndex);
      this.emit();
      return;
    }

    // 2. Dish is parked on counter resting shelf -> pick it up & walk to serve!
    const heldIdx = this.heldDishes.findIndex((h) => needed.includes(h.dishId));
    if (heldIdx >= 0 && this.carried.length < 3) {
      this.retrieveHeldDish(heldIdx);
      const dest = TABLE_POSITIONS[tableIndex].clone().add(new THREE.Vector3(tableIndex % 2 === 0 ? 1.18 : -1.18, 0, 0));
      this.world.chef.target = dest;
      this.pendingAction = () => this.interactTable(tableIndex);
      return;
    }

    // 3. Otherwise jump straight to the matching cooking station!
    const targetDish = needed[0];
    const cat = RECIPES[targetDish].category;
    if (cat === 'mortar') {
      this.setCameraMode('mortar');
    } else if (cat === 'laab') {
      this.openLaabStation();
    } else if (cat === 'grill') {
      this.selectedGrillDish = targetDish;
      this.setCameraMode('grill');
    } else if (cat === 'tomsaep') {
      this.ladleTomSaep();
    } else {
      this.pickupStickyRice('khao_niao');
    }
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
    if (this.phase !== 'playing' || this.activeDrawer === 'settings') return;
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
      const kind = stHits[0].object.userData.station as 'mortar' | 'grill' | 'steamer' | 'radio' | 'garden' | 'hold' | 'trash' | 'laab' | 'tomsaep';
      if (kind === 'radio') {
        this.toggleRadio();
        return;
      }
      const stand = STATION_STAND_POS[kind].clone();
      this.world.chef.target = stand;
      this.pendingAction = () => {
        if (kind === 'steamer') this.pickupStickyRice('khao_niao');
        else if (kind === 'tomsaep') this.ladleTomSaep();
        else if (kind === 'laab') this.openLaabStation();
        else if (kind === 'garden') this.harvestGarden();
        else if (kind === 'hold') this.interactHoldShelf();
        else if (kind === 'trash') this.discardUnwantedOrLast();
        else this.setCameraMode(kind);
      };
      return;
    }

    // Check Family Home clickable areas (Fish Pond, Father's Bed, Dining Table)
    const homeAct = this.world.pickHomeAction(this.raycaster);
    if (homeAct) {
      if (homeAct === 'fishing') {
        this.world.chef.target = HOME_INTERACT_POS.fishPond.clone();
        this.pendingAction = () => this.startFishingMiniGame();
      } else if (homeAct === 'father_care') {
        this.world.chef.target = HOME_INTERACT_POS.fatherBed.clone();
        this.pendingAction = () => this.setDrawer('home');
      } else if (homeAct === 'family_meal') {
        this.world.chef.target = HOME_INTERACT_POS.dining.clone();
        this.pendingAction = () => this.setDrawer('home');
      }
      return;
    }

    // Check Village clickable areas (Village Fishing Lake & Temple Bell)
    const vAct = this.world.village.pickVillageAction(this.raycaster);
    if (vAct) {
      if (vAct === 'village_fish') {
        this.world.chef.target = VILLAGE_SPOTS.fishingPier.clone();
        this.pendingAction = () => this.startFishingMiniGame();
      } else if (vAct === 'temple_bell') {
        this.world.chef.target = VILLAGE_SPOTS.templePavilion.clone();
        this.pendingAction = () => this.ringTempleBell();
      }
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

    // Walk to restaurant deck, Family Home floor, OR outside sidewalk/road/plaza/market/supermarket interiors!
    const floorHit = this.raycaster.intersectObjects([this.world.floorMesh, this.world.town.walkPlane, this.world.familyHome.floorMesh], false)[0];
    if (floorHit) {
      this.pendingAction = null;
      const clampedX = THREE.MathUtils.clamp(floorHit.point.x, -41.0, 41.0);
      const clampedZ = THREE.MathUtils.clamp(floorHit.point.z, -11.5, 33.2);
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

    if (e.code === 'KeyR' && !e.repeat && this.cameraMode === 'overview') {
      this.nextRadioStation();
      return;
    }

    if (e.code === 'KeyX' && !e.repeat && this.cameraMode === 'overview' && this.activeDrawer === 'none') {
      this.discardUnwantedOrLast();
      return;
    }

    if (e.code === 'Escape' && !e.repeat) {
      this.clearAllInputs();
      if (this.activeDialogue) this.activeDialogue = null;
      else if (this.activeDrawer !== 'none') this.activeDrawer = 'none';
      else if (this.cameraMode !== 'overview') this.cameraMode = 'overview';
      this.emit();
      return;
    }

    if (this.duel.active) {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        this.hitDuelPound();
      }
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

    if (this.cameraMode === 'laab') {
      if (e.code === 'Space' && !e.repeat) {
        this.tossLaab();
        return;
      }
      if (!e.repeat) {
        const key = e.key.toUpperCase();
        const ling = LAAB_INGREDIENTS.find((i) => i.keyHint === key);
        if (ling) {
          this.addLaabIngredient(ling.id);
          return;
        }
        if (e.code === 'Enter' && this.laab.readyToPlate) {
          this.plateLaab();
          return;
        }
      }
    }

    if (this.duel.active) {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        this.hitDuelPound();
      }
      return;
    }

    if (this.miniGame.kind !== 'none' && (e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
      e.preventDefault();
      this.hitMiniGameAction();
      return;
    }

    if (e.code === 'KeyF' && !e.repeat && this.cameraMode === 'overview' && this.activeDrawer === 'none') {
      this.toggleRideMotorbike();
      return;
    }
    if (e.code === 'KeyH' && !e.repeat && this.world.motorbike.riding) {
      this.honkMotorbike();
      return;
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
    // Realistic daily operating cost (ingredients, charcoal, ice, electricity)
    const upkeep = 55 + this.day * 12 + this.servedToday * 14;
    this.cash = Math.max(0, this.cash - wages - upkeep);
    this.daySummary = {
      day: this.day,
      servedCount: this.servedToday,
      missedCount: this.missedToday,
      revenue: this.revenueToday,
      tips: this.tipsToday,
      upkeep,
      wages,
      netProfit: this.revenueToday + this.tipsToday - wages - upkeep,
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
    // Check active Village Delivery target proximity first!
    if (this.delivery) {
      const dp = new THREE.Vector3(...this.delivery.targetPos);
      if (p.distanceTo(dp) < 3.4) {
        this.nearStation = 'delivery_target';
        this.nearTableIndex = -1;
        return;
      }
    }
    this.inHome = p.x >= -21.2 && p.x <= -11.8 && p.z >= -4.6 && p.z <= 4.45;
    if (p.distanceTo(HOME_INTERACT_POS.fishPond) < 2.25) {
      this.nearStation = 'pond';
      this.nearTableIndex = -1;
      return;
    }
    if (p.distanceTo(VILLAGE_SPOTS.fishingPier) < 2.9) {
      this.nearStation = 'village_lake';
      this.nearTableIndex = -1;
      return;
    }
    if (p.distanceTo(VILLAGE_SPOTS.playground) < 3.4) {
      this.nearStation = 'takraw_court';
      this.nearTableIndex = -1;
      return;
    }
    if (p.distanceTo(new THREE.Vector3(-27.8, 0.06, 0.4)) < 2.4) {
      this.nearStation = 'temple_bell';
      this.nearTableIndex = -1;
      return;
    }
    if (this.world.village.nearestDogName(p, 2.3)) {
      this.nearStation = 'dog';
      this.nearTableIndex = -1;
      return;
    }
    if (!this.world.motorbike.riding && p.distanceTo(this.world.motorbike.pos) < 2.2) {
      this.nearStation = 'bike';
      this.nearTableIndex = -1;
      return;
    }
    if (this.inHome) {
      this.nearStation = 'home';
      this.nearTableIndex = -1;
      return;
    }
    if (p.distanceTo(STATION_STAND_POS.mortar) < 0.85) this.nearStation = 'mortar';
    else if (p.distanceTo(STATION_STAND_POS.grill) < 0.80) this.nearStation = 'grill';
    else if (p.distanceTo(STATION_STAND_POS.laab) < 0.85) this.nearStation = 'laab';
    else if (p.distanceTo(STATION_STAND_POS.steamer) < 0.80) this.nearStation = 'steamer';
    else if (p.distanceTo(STATION_STAND_POS.tomsaep) < 0.85) this.nearStation = 'tomsaep';
    else if (p.distanceTo(STATION_STAND_POS.hold) < 0.88 && (this.carried.length > 0 || this.heldDishes.length > 0)) this.nearStation = 'hold';
    else if (p.distanceTo(STATION_STAND_POS.trash) < 1.05 && this.carried.length > 0) this.nearStation = 'trash';
    else if (p.distanceTo(STATION_STAND_POS.radio) < 0.92) this.nearStation = 'radio';
    else if (p.distanceTo(GARDEN_POS) < 2.1 && this.gardenReady) this.nearStation = 'garden';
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

  /** Computes clear moment-to-moment next objective & positions the 3D Golden Guiding Beacon */
  private computeActiveObjective(): ActiveObjective {
    // 0. If carrying the requested Village Delivery dish -> shine 3D golden beacon right at the villager!
    if (this.delivery && this.carried.some((c) => c.dishId === this.delivery!.dishId)) {
      return {
        step: 3,
        titleTh: `ส่งเดลิเวอรี่ให้ ${this.delivery.recipientName}`,
        hintTh: `กด Shift วิ่งไปที่ ${this.delivery.locationName} แล้วกด E (+฿${this.delivery.rewardCash})`,
        targetKind: 'market',
        targetPos: this.delivery.targetPos,
      };
    }

    // 1. If carrying a dish that matches a waiting table -> highlight that table immediately!
    for (const t of this.tables) {
      if (t.status === 'waiting' && t.order) {
        const match = this.carried.some((c) => c.dishId === t.order!.dishId || (t.order!.extraDishId && c.dishId === t.order!.extraDishId));
        if (match) {
          const tp = TABLE_POSITIONS[t.index];
          return {
            step: 3,
            titleTh: `เสิร์ฟอาหารที่โต๊ะ ${t.index + 1}`,
            hintTh: `เดินไปที่โต๊ะ ${t.index + 1} แล้วกด E หรือคลิกที่โต๊ะ`,
            targetKind: 'table',
            targetPos: [tp.x, DECK_Y, tp.z + 0.65],
          };
        }
      }
    }

    // 2. If inside Mortar close-up -> guide exact step
    if (this.cameraMode === 'mortar') {
      if (this.mortar.readyToPlate) {
        return {
          step: 2,
          titleTh: 'กด "จัดจาน" เพื่อนำขึ้นถาดเสิร์ฟ',
          hintTh: 'กดปุ่มสีเขียว จัดจาน ด้านล่าง',
          targetKind: 'mortar',
        };
      }
      if (this.mortar.ingredientsAdded.length === 0) {
        return {
          step: 1,
          titleTh: 'เลือกสูตรด่วน หรือหยิบวัตถุดิบลงครก',
          hintTh: 'กดปุ่มสูตรมุมบนซ้าย หรือคลิกถ้วยวัตถุดิบรอบครก',
          targetKind: 'mortar',
        };
      }
      return {
        step: 2,
        titleTh: 'กด "ตำครก" ให้ตรงแถบสีทอง (ตำนัวเป๊ะ!)',
        hintTh: 'กด Space หรือปุ่มตำครกตอนเข็มผ่านโซนทองจะได้โบนัสราคา!',
        targetKind: 'mortar',
      };
    }

    // 3. If any table is waiting -> guide directly to the exact cooking station for that dish!
    const waiting = this.tables.find((t) => t.status === 'waiting' && t.order);
    if (waiting && waiting.order) {
      const rec = RECIPES[waiting.order.dishId];
      if (rec.category === 'mortar') {
        return {
          step: 1,
          titleTh: `ทำ "${rec.shortTh}" ให้โต๊ะ ${waiting.index + 1}`,
          hintTh: 'คลิกที่ครกส้มตำ หรือกดปุ่ม ครก ด้านล่าง',
          targetKind: 'mortar',
          targetPos: [STATION_STAND_POS.mortar.x, DECK_Y, STATION_STAND_POS.mortar.z],
        };
      }
      if (rec.category === 'laab') {
        return {
          step: 1,
          titleTh: `คลุก "${rec.shortTh}" ให้โต๊ะ ${waiting.index + 1}`,
          hintTh: 'คลิกหม้อคลุกลาบ (ฝั่งซ้ายสุดเคาน์เตอร์) แล้วรวนคลุกเครื่องให้หอม',
          targetKind: 'mortar',
          targetPos: [STATION_STAND_POS.laab.x, DECK_Y, STATION_STAND_POS.laab.z],
        };
      }
      if (rec.category === 'tomsaep') {
        return {
          step: 1,
          titleTh: `ตัก "${rec.shortTh}" ให้โต๊ะ ${waiting.index + 1}`,
          hintTh: 'คลิกหม้อดินต้มแซ่บ (ฝั่งขวาสุดเคาน์เตอร์) เพื่อตักซุปร้อนๆ',
          targetKind: 'steamer',
          targetPos: [STATION_STAND_POS.tomsaep.x, DECK_Y, STATION_STAND_POS.tomsaep.z],
        };
      }
      if (rec.category === 'grill') {
        return {
          step: 1,
          titleTh: `ปิ้ง "${rec.shortTh}" ให้โต๊ะ ${waiting.index + 1}`,
          hintTh: 'คลิกเตาปิ้งย่าง (ฝั่งซ้าย) แล้วรอสุกสีทอง',
          targetKind: 'grill',
          targetPos: [STATION_STAND_POS.grill.x, DECK_Y, STATION_STAND_POS.grill.z],
        };
      }
      return {
        step: 1,
        titleTh: `หยิบ "${rec.shortTh}" ให้โต๊ะ ${waiting.index + 1}`,
        hintTh: 'คลิกที่หม้อนึ่ง (ฝั่งขวา) หรือกดปุ่มข้าวเหนียว',
        targetKind: 'steamer',
        targetPos: [STATION_STAND_POS.steamer.x, DECK_Y, STATION_STAND_POS.steamer.z],
      };
    }

    // 4. Dirty table waiting to be cleared
    const dirty = this.tables.find((t) => t.status === 'dirty');
    if (dirty) {
      const tp = TABLE_POSITIONS[dirty.index];
      return {
        step: 4,
        titleTh: `เก็บจานที่โต๊ะ ${dirty.index + 1}`,
        hintTh: 'คลิกที่โต๊ะหรือเดินใกล้กด E เพื่อเปิดรับลูกค้ารายถัดไป',
        targetKind: 'table',
        targetPos: [tp.x, DECK_Y, tp.z + 0.65],
      };
    }

    // 5. Backyard Herb Garden ready to harvest!
    if (this.gardenReady && this.servedToday >= 1) {
      return {
        step: 5,
        titleTh: 'เก็บผักสวนครัวหลังร้าน (ฟรี +฿45)',
        hintTh: 'เดินไปแปลงผักด้านซ้ายของร้านเพื่อรับผักสดและเพิ่มคุณภาพอาหาร',
        targetKind: 'garden',
        targetPos: [GARDEN_POS.x, 0.05, GARDEN_POS.z],
      };
    }

    // 6. Debt payoff / Business Act milestone!
    if (!this.debtCleared && this.cash >= 300) {
      return {
        step: 6,
        titleTh: `ส่งเงินปลดหนี้ให้พ่อ (${this.debtPaid}/${this.debtGoal} บาท)`,
        hintTh: 'เปิด "สมุดสูตร" เพื่อส่งเงินค่ารักษา ฿300 หรือฝึกเมนูใหม่',
        targetKind: 'debt',
      };
    }
    if (this.completedQuests.length < TOWN_QUESTS.length && this.servedToday >= 2) {
      return {
        step: 7,
        titleTh: 'ทำภารกิจชาวตลาด แลกวัตถุดิบระดับตำนาน',
        hintTh: 'กดเมนู "ภารกิจ" หรือเดินข้ามทางม้าลายไปคุยกับแม่ค้าตลาดสด',
        targetKind: 'market',
      };
    }
    return {
      step: 8,
      titleTh: this.debtCleared ? 'ขยายกิจการเรือนไม้ซุ้มขันโตก (องก์ ๒)' : 'ทำอาหารเสิร์ฟสะสมเงินปลดหนี้ให้พ่อ',
      hintTh: 'รักษาคอมโบ 3+ จานติดเพื่อเปิดโหมดมือทองไฟลุก และลองเปิดวิทยุอีสาน!',
      targetKind: 'none',
    };
  }

  private emit(): void {
    const orders = this.tables
      .filter((t) => t.status === 'waiting' && t.order)
      .map((t) => ({ ...t.order! }));
    const activeObjective = this.computeActiveObjective();
    this.world.setObjectiveBeacon(
      this.phase === 'playing' && this.cameraMode === 'overview' && activeObjective.targetPos
        ? activeObjective.targetPos
        : null
    );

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
      heldDishes: this.heldDishes.map((c) => ({ ...c })),
      mortar: {
        ...this.mortar,
        ingredientsAdded: [...this.mortar.ingredientsAdded],
      },
      laab: {
        ...this.laab,
        ingredientsAdded: [...this.laab.ingredientsAdded],
      },
      grillSlots: this.grillSlots.map((s) => ({ ...s })),
      upgrades: this.upgrades.map((u) => ({ ...u })),
      staff: this.staff.map((s) => ({ ...s })),
      activeDrawer: this.activeDrawer,
      storyStep: this.storyStep,
      debtPaid: this.debtPaid,
      debtGoal: this.debtGoal,
      debtCleared: this.debtCleared,
      businessAct: this.getBusinessAct(),
      expansionPaid: this.expansionPaid,
      expansionGoal: this.expansionGoal,
      shopOpen: this.shopOpen,
      freshnessBonus: this.freshnessBonus,
      shopItems: this.shopItems.map((i) => ({ ...i })),
      unlockedDishes: [...this.unlockedDishes],
      selectedGrillDish: this.selectedGrillDish,
      hasSave: this.hasSave,
      nearVenue: this.nearVenue,
      muted: this.sound.isMuted(),
      graphicsQuality: this.graphicsQuality,
      radioOn: this.radioOn,
      radioStation: this.radioStation,
      feverMultiplier: this.getFeverMultiplier(),
      weather: this.weather,
      isRushHour: this.isRushHour,
      viralBoost: this.viralBoost,
      gardenReady: this.gardenReady,
      activeObjective,
      completedQuests: [...this.completedQuests],
      activeDialogue: this.activeDialogue,
      dailyEvent: this.dailyEvent,
      dailyFeaturedDish: this.dailyFeaturedDish,
      dailyChallenge: { ...this.dailyChallenge },
      totalServedLifetime: this.totalServedLifetime,
      bestCombo: this.bestCombo,
      dishMastery: { ...this.dishMastery },
      prestigeLevel: this.prestigeLevel,
      claimedAchievements: [...this.claimedAchievements],
      readyAchievements: this.getReadyAchievements(),
      nearStation: this.nearStation,
      inHome: this.inHome,
      sprinting: this.sprinting || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      ridingBike: this.world.motorbike.riding,
      bikeSpeedKmh: Math.round(Math.abs(this.world.motorbike.speed) * 4.5),
      playerMapPos: [this.world.chef.pos.x, this.world.chef.pos.z, this.world.chef.facing],
      bikeMapPos: [this.world.motorbike.pos.x, this.world.motorbike.pos.z],
      championWins: this.championWins,
      companionDogActive: this.companionDogActive,
      friendships: { ...this.friendships },
      duel: { ...this.duel },
      delivery: this.delivery ? { ...this.delivery } : null,
      deliveriesDone: this.deliveriesDone,
      family: { ...this.family, homeUpgrades: [...this.family.homeUpgrades] },
      miniGame: { ...this.miniGame },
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

    // Station concise markers ONLY when near/inside the restaurant (avoid clutter on narrow mobile screens!)
    const isNarrowMobile = typeof window !== 'undefined' && window.innerWidth <= 820;
    if (this.world.chef.pos.z < 6.5) {
      const stations: [string, THREE.Vector3, string][] = [
        ['st_mortar', MORTAR_POS.clone().add(new THREE.Vector3(0, 0.44, 0.25)), 'ครกส้มตำ'],
        ['st_grill', GRILL_POS.clone().add(new THREE.Vector3(0, 0.56, 0.2)), 'เตาปิ้งย่าง'],
        ['st_steamer', STEAMER_POS.clone().add(new THREE.Vector3(0, 0.62, 0.2)), 'ข้าวเหนียว'],
      ];
      if (this.unlockedDishes.includes('laab_moo') || !isNarrowMobile) {
        stations.push(['st_laab', LAAB_POS.clone().add(new THREE.Vector3(0, 0.48, 0.15)), 'หม้อคลุกลาบ']);
      }
      if (this.unlockedDishes.includes('tom_saep') || !isNarrowMobile) {
        stations.push(['st_tomsaep', TOMSAEP_POS.clone().add(new THREE.Vector3(0, 0.58, 0.15)), 'หม้อต้มแซ่บ']);
      }
      if (!isNarrowMobile) {
        stations.push([
          'st_radio',
          RADIO_POS.clone().add(new THREE.Vector3(0, 0.42, 0.1)),
          this.radioOn ? `วิทยุ ${RADIO_STATIONS[this.radioStation].freq}` : 'วิทยุ (ปิด)',
        ]);
      }
      if (this.carried.length > 0 || this.heldDishes.length > 0) {
        stations.push([
          'st_hold',
          HOLD_POS.clone().add(new THREE.Vector3(0, 0.44, 0.15)),
          this.heldDishes.length > 0 ? `ที่พักจาน (${this.heldDishes.length}/3)` : 'ที่พักจาน',
        ]);
      }
      if (this.carried.length > 0) {
        stations.push(['st_trash', TRASH_POS.clone().add(new THREE.Vector3(0, 0.78, 0.1)), 'ถังขยะ']);
      }
      if (this.gardenReady && !isNarrowMobile) {
        stations.push(['st_garden', GARDEN_POS.clone().add(new THREE.Vector3(0, 1.0, 0)), 'สวนครัว (เก็บฟรี)']);
      }
      // Family Home & Fish Pond markers when near home or strolling West
      if (this.world.chef.pos.x < -5.0 || this.inHome) {
        stations.push(['st_home', new THREE.Vector3(-16.5, HOME_FLOOR_Y + 2.45, 3.2), 'บ้านสวนครอบครัว (พ่อ · แม่ · น้อง)']);
        stations.push(['st_pond', new THREE.Vector3(-10.3, 0.95, 1.4), 'บ่อปลาหน้าบ้าน (ตกปลา)']);
      }
      if (this.inHome) {
        stations.push(['st_dad', new THREE.Vector3(-17.85, HOME_FLOOR_Y + 1.85, -2.55), `พ่อ (ฟื้นตัว ${this.family.fatherRecovery}%)`]);
        stations.push(['st_mom', new THREE.Vector3(-14.65, HOME_FLOOR_Y + 1.80, -3.12), 'แม่คำ']);
        stations.push(['st_sib', new THREE.Vector3(-19.05, HOME_FLOOR_Y + 1.62, 0.92), 'น้องต้นข้าว']);
      }
      // East & West Village landmark labels when exploring village
      if (this.world.chef.pos.x > 6.0) {
        stations.push(['st_vplay', new THREE.Vector3(17.5, 1.85, 0.5), 'ลานเด็กเล่น & สนามตะกร้อ']);
        stations.push(['st_vlake', new THREE.Vector3(29.0, 1.55, -1.2), 'บึงตกปลาหมู่บ้าน (กด E ตกปลา)']);
      }
      if (this.world.chef.pos.x < -18.0) {
        stations.push(['st_vbell', new THREE.Vector3(-27.8, 2.55, 0.4), 'หอระฆังขอพร (กด E ตีระฆัง)']);
      }
      if (!this.world.motorbike.riding && this.world.chef.pos.distanceTo(this.world.motorbike.pos) < 12) {
        stations.push(['st_bike', this.world.motorbike.pos.clone().add(new THREE.Vector3(0, 1.35, 0)), 'ซาเล้งส่งส้มตำ (กด F ขี่)']);
      }
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
      for (const [key, pos, label] of stations) {
        const p = this.world.projectToScreen(pos);
        // Hide station tags that clip off screen edges on narrow/landscape mobile
        if (p.x < 34 || p.x > vw - 34 || p.y < 52 || p.y > vh - 70) continue;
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

    const isPaused = this.phase === 'playing' && this.activeDrawer === 'settings';

    if (!isPaused) {
      for (let i = this.floatingPops.length - 1; i >= 0; i--) {
        const fp = this.floatingPops[i];
        fp.life += dt;
        fp.worldPos.y += dt * 0.42;
        if (fp.life >= fp.maxLife) this.floatingPops.splice(i, 1);
      }
    }

    if (this.phase === 'title') {
      this.world.setCameraMode('overview', true);
      this.world.updateAtmosphere(0.42 + Math.sin(ts * 0.00018) * 0.14);
      this.world.update(dt);
      return;
    }

    if (this.phase === 'playing' && !isPaused) {
      this.dayTimer += dt;
      const tod = this.moodOverride ?? THREE.MathUtils.clamp(this.dayTimer / this.dayDuration, 0, 1);
      this.world.updateAtmosphere(tod);

      // Village Delivery Mission auto-spawn & live countdown!
      if (this.delivery) {
        this.delivery.timeLeft = Math.max(0, this.delivery.timeLeft - dt);
        if (this.delivery.timeLeft <= 0) {
          this.showToast(`หมดเวลาส่งเดลิเวอรี่ให้ ${this.delivery.recipientName} แล้ว รอออเดอร์รอบต่อไป!`, 'terracotta');
          this.sound.playError();
          this.delivery = null;
          this.deliveryCooldown = 25;
        }
      } else if (this.shopOpen) {
        this.deliveryCooldown -= dt;
        if (this.deliveryCooldown <= 0) {
          this.spawnVillageDelivery(false);
        }
      }

      const isSprint = this.sprinting || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const baseSpeed = isSprint ? 7.2 : 3.85;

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
        if (this.world.motorbike.riding) {
          // Arcade Thai Saleng Motorbike driving mode!
          this.pendingAction = null;
          this.world.chef.target = null;
          this.world.motorbike.updateDrive(
            dt,
            THREE.MathUtils.clamp(forwardInput, -1, 1),
            THREE.MathUtils.clamp(rightInput, -1, 1),
            this.unlockedTableCount(),
            (x, z) => this.world.groundYAt(x, z),
            tod
          );
          // Seat chef cleanly on the motorbike saddle!
          const mp = this.world.motorbike.pos;
          const by = this.world.motorbike.yaw;
          if (Math.abs(this.world.motorbike.speed) > 2.0 && Math.random() < dt * 10) {
            this.world.spawnExhaustPuff(new THREE.Vector3(mp.x - Math.sin(by) * 0.72, mp.y, mp.z - Math.cos(by) * 0.72));
          }
          this.world.chef.pos.set(mp.x - Math.sin(by) * 0.14, mp.y + 0.36, mp.z - Math.cos(by) * 0.14);
          this.world.chef.root.position.copy(this.world.chef.pos);
          this.world.chef.facing = by;
          this.world.chef.root.rotation.y = by;
          this.world.chef.leftArm.rotation.x = -0.95;
          this.world.chef.rightArm.rotation.x = -0.95;
          this.world.chef.leftLeg.rotation.x = -0.55;
          this.world.chef.rightLeg.rotation.x = -0.55;
        } else if (inputMag > 0.08) {
          this.pendingAction = null;
          this.world.chef.target = null;
          const speed = baseSpeed * inputMag;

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

          const rawX = THREE.MathUtils.clamp(this.world.chef.pos.x + move.x * speed * dt, -41.0, 41.0);
          const rawZ = THREE.MathUtils.clamp(this.world.chef.pos.z + move.z * speed * dt, -11.5, 33.2);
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

          this.world.chef.walkPhase += dt * (isSprint ? 18 : 12);
          const sw = Math.sin(this.world.chef.walkPhase) * (isSprint ? 0.72 : 0.55);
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

      const arrived = this.world.motorbike.riding ? false : this.updateCharacter(this.world.chef, dt, baseSpeed);
      if (!this.world.motorbike.riding) {
        this.world.motorbike.updateDrive(dt, 0, 0, this.unlockedTableCount(), (x, z) => this.world.groundYAt(x, z), tod);
      }
      if (arrived && this.pendingAction) {
        const fn = this.pendingAction;
        this.pendingAction = null;
        fn();
      }

      this.updateProximity();
      this.updateGrill(dt);
      this.updateStaffAI(dt);

      // Oscillate Mortar Rhythm Sweet-Spot bar while player is at the mortar
      if (this.cameraMode === 'mortar' && !this.mortar.readyToPlate) {
        this.sweetPhase += dt * 3.1;
        this.mortar.sweetSpotPos = 0.5 + Math.sin(this.sweetPhase) * 0.46;
      }

      // Spatial distance attenuation for the 3D Counter Radio!
      this.sound.setRadioDistance(this.world.chef.pos.distanceTo(RADIO_POS));

      // Mid-day Rush Hour Wave (52%..72% of day shift — exciting peak with calm morning & evening wind-down!)
      const dayFrac = this.dayTimer / this.dayDuration;
      const rushNow = dayFrac >= 0.52 && dayFrac <= 0.72 && this.shopOpen;
      if (rushNow && !this.isRushHour) {
        this.isRushHour = true;
        this.showToast('ช่วงพีคคนคึกคัก! เสิร์ฟต่อเนื่องเก็บคอมโบได้เลย', 'terracotta');
      } else if (!rushNow && this.isRushHour) {
        this.isRushHour = false;
        this.showToast('ช่วงเย็นบรรยากาศผ่อนคลาย — พักหายใจ เก็บโต๊ะ หรืออัพเกรดร้านได้เลย', 'gold');
      }

      // Natural Customer Spawner with breathing room (never floods nonstop!)
      if (this.shopOpen) {
        const activeWaiting = this.tables.filter((t) => t.status === 'waiting').length;
        const maxWaitingCap = this.isRushHour
          ? Math.min(this.unlockedTableCount(), 2 + Math.floor(this.day / 2) + 1)
          : Math.min(this.unlockedTableCount(), Math.max(2, 1 + Math.floor(this.unlockedTableCount() / 2)));

        // Calm wind-down during the final 14% of the day so player can finish remaining orders peacefully
        const isWindDown = dayFrac >= 0.86;
        if (!isWindDown && activeWaiting < maxWaitingCap) {
          const rushBonus = this.isRushHour ? 3.5 : 0;
          const viralFast = this.viralBoost ? 1.5 : 0;
          const baseGap = Math.max(
            this.isRushHour ? 7.2 : 10.5,
            16.5 - this.getUpgradeLevel('signage') * 1.1 - this.getUpgradeLevel('fan_breeze') * 0.45 - this.day * 0.35 - rushBonus - viralFast
          );
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            // Add slight natural variation (+0..3.5s) so arrivals feel organic like real guests!
            this.spawnTimer = baseGap + Math.random() * 3.5;
            this.spawnCustomer();
          }
        } else if (activeWaiting >= maxWaitingCap) {
          // Keep at least a 5.5s breather once a table frees up so a new guest doesn't appear the exact millisecond you finish!
          this.spawnTimer = Math.max(this.spawnTimer, this.isRushHour ? 3.8 : 5.8);
        }
      }

      // Periodic steam rising from served hot dishes on dining tables
      this.steamTick += dt;
      const doSteam = this.steamTick >= 0.55;
      if (doSteam) this.steamTick = 0;

      // Update seated customers & patience (slowed cleanly by Water Cooler, Fan, Table Comfort & Bungfai Festival!)
      const festPatienceMult = this.dailyEvent === 'bungfai_fest' ? 0.75 : 1.0;
      const patienceDrainMult =
        Math.max(
          0.30,
          1 -
            this.getUpgradeLevel('water_cooler') * 0.16 -
            this.getUpgradeLevel('fan_breeze') * 0.12 -
            this.getUpgradeLevel('table_craft') * 0.08
        ) * festPatienceMult;
      for (const t of this.tables) {
        if (t.customerRig) {
          const seated = this.updateCharacter(t.customerRig, dt, 2.2);
          if (seated) {
            // Smoothly seat customer facing the dining table + expressive idle/waiting gestures!
            t.customerRig.root.rotation.y = THREE.MathUtils.lerp(t.customerRig.root.rotation.y, Math.PI, 0.14);
            t.customerRig.body.position.y = THREE.MathUtils.lerp(t.customerRig.body.position.y, t.customerRig.baseBodyY - 0.24, 0.16);
            t.customerRig.leftLeg.rotation.x = THREE.MathUtils.lerp(t.customerRig.leftLeg.rotation.x, -1.35, 0.18);
            t.customerRig.rightLeg.rotation.x = THREE.MathUtils.lerp(t.customerRig.rightLeg.rotation.x, -1.35, 0.18);
            if (t.status === 'waiting' && t.order && t.order.patience < 0.38) {
              // Impatient customer gently waves right arm to catch chef's eye!
              t.customerRig.rightArm.rotation.x = -1.65 + Math.sin(this.dayTimer * 10 + t.index) * 0.35;
            } else if (t.status === 'eating') {
              // Eating happy gentle motion
              t.customerRig.rightArm.rotation.x = -0.85 + Math.sin(this.dayTimer * 6 + t.index) * 0.28;
            }
          }
        }
        if (t.status === 'eating' && doSteam) {
          this.world.spawnTableSteam(TABLE_POSITIONS[t.index]);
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

    // Animate Rival Chef Boss Duel (25s head-to-head Som Tam Pounding Showdown!)
    if (this.duel.active) {
      this.duel.timeLeft = Math.max(0, this.duel.timeLeft - dt);
      const duelSpd = 1.25 + this.duel.streak * 0.14;
      this.duel.cursor += this.duel.dir * dt * duelSpd;
      if (this.duel.cursor >= 0.98) {
        this.duel.cursor = 0.98;
        this.duel.dir = -1;
      } else if (this.duel.cursor <= 0.02) {
        this.duel.cursor = 0.02;
        this.duel.dir = 1;
      }
      // Rival chef pounds steadily at ~4.1 pts/sec
      this.duel.rivalScore = Math.min(this.duel.targetScore, this.duel.rivalScore + dt * 4.1);
      if (this.duel.rivalScore >= this.duel.targetScore || this.duel.timeLeft <= 0) {
        this.finishRivalDuel(this.duel.playerScore >= this.duel.rivalScore);
      }
    }

    // Animate active home/village mini-game timing bar (Fishing, Father Massage, or escalating Takraw Rally!)
    if (this.miniGame.kind !== 'none') {
      const speed =
        this.miniGame.kind === 'takraw'
          ? 1.05 + this.miniGame.hits * 0.22
          : this.miniGame.kind === 'fishing'
          ? 1.15
          : 0.85;
      this.miniGame.cursor += this.miniGame.dir * dt * speed;
      if (this.miniGame.cursor >= 0.98) {
        this.miniGame.cursor = 0.98;
        this.miniGame.dir = -1;
      } else if (this.miniGame.cursor <= 0.02) {
        this.miniGame.cursor = 0.02;
        this.miniGame.dir = 1;
      }
    }

    this.world.setCameraMode(this.cameraMode, false, this.viewPerspective, this.viewYaw, this.orbitPitch);
    this.world.update(isPaused ? 0 : dt);

    // Throttle DOM world-label projection to ~20 Hz so main thread never stutters during camera rotation!
    this.labelTimer += dt;
    if (this.labelTimer >= 0.05) {
      this.labelTimer = 0;
      this.pushWorldLabels();
    }

    this.emitTimer += dt;
    const emitInterval = this.miniGame.kind !== 'none' || this.duel.active ? 0.033 : 0.12;
    if (this.emitTimer >= emitInterval) {
      this.emitTimer = 0;
      this.emit();
    }
  };
}
