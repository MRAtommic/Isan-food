export type DishId =
  | 'somtam_thai'
  | 'somtam_puplara'
  | 'kai_yang'
  | 'khao_niao'
  | 'kho_mu_yang'
  | 'sua_rong_hai'
  | 'luk_chin'
  | 'tam_taeng'
  | 'tam_sua'
  | 'laab_moo'
  | 'tom_saep';

export type IngredientId =
  | 'papaya'
  | 'chili'
  | 'garlic'
  | 'tomato'
  | 'longbean'
  | 'lime'
  | 'fishsauce'
  | 'palmsugar'
  | 'peanut'
  | 'plara'
  | 'crab';

export interface IngredientDef {
  id: IngredientId;
  nameTh: string;
  keyHint: string;
  color: string;
  bowlOffset: [number, number]; // local x, z around mortar center
  count: number; // default portion particles spawned
}

export interface RecipeDef {
  id: DishId;
  nameTh: string;
  shortTh: string;
  price: number;
  category: 'mortar' | 'grill' | 'steamer' | 'laab' | 'tomsaep';
  ingredients?: IngredientId[];
  poundsNeeded?: number;
  grillTime?: number;
}

export type LaabIngredientId =
  | 'minced_pork'
  | 'roasted_rice'
  | 'chili_flakes'
  | 'fish_sauce'
  | 'lime_juice'
  | 'mint_herbs';

export interface LaabIngredientDef {
  id: LaabIngredientId;
  nameTh: string;
  keyHint: string;
  color: string;
}

export const LAAB_INGREDIENTS: LaabIngredientDef[] = [
  { id: 'minced_pork', nameTh: 'หมูสับรวน', keyHint: '1', color: '#a87d63' },
  { id: 'roasted_rice', nameTh: 'ข้าวคั่ว', keyHint: '2', color: '#d4b27a' },
  { id: 'chili_flakes', nameTh: 'พริกป่น', keyHint: '3', color: '#b52b1d' },
  { id: 'fish_sauce', nameTh: 'น้ำปลา', keyHint: '4', color: '#8f4818' },
  { id: 'lime_juice', nameTh: 'มะนาว', keyHint: '5', color: '#8ab83d' },
  { id: 'mint_herbs', nameTh: 'สะระแหน่-หอมแดง', keyHint: '6', color: '#3b8234' },
];

export interface LaabState {
  ingredientsAdded: LaabIngredientId[];
  tosses: number;
  targetTosses: number;
  readyToPlate: boolean;
}

export interface UpgradeDef {
  id: string;
  nameTh: string;
  descTh: string;
  cost: number;
  level: number;
  maxLevel: number;
  category: 'shop' | 'equipment' | 'decor';
  icon: 'table' | 'mortar' | 'grill' | 'lantern' | 'sign' | 'cooler' | 'fan' | 'cushion' | 'prep' | 'steamer';
}

export interface StaffDef {
  id: 'kaew' | 'somchai' | 'bua';
  nameTh: string;
  roleTh: string;
  descTh: string;
  hireCost: number;
  wagePerDay: number;
  hired: boolean;
  shirtColor: string;
  accentColor: string;
}

export type CameraMode = 'overview' | 'mortar' | 'grill' | 'steamer' | 'laab';

export type ViewPerspective = 'iso' | 'tp' | 'fp' | 'top';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type CustomerArchetype = 'regular' | 'worker' | 'foodie' | 'family';

export type WeatherMode = 'clear' | 'rain';

export type BusinessAct = 1 | 2 | 3;

export type DailyEventId = 'normal' | 'market_fair' | 'rainy_pot' | 'tourist_wave' | 'bungfai_fest' | 'herb_harvest';

export interface DailyEventDef {
  id: DailyEventId;
  titleTh: string;
  descTh: string;
  shortTag: string;
}

export const DAILY_EVENTS: Record<DailyEventId, DailyEventDef> = {
  normal: {
    id: 'normal',
    titleTh: 'วันเปิดร้านอากาศแจ่มใส',
    descTh: 'บรรยากาศสบายๆ เสิร์ฟลูกค้าเก็บคอมโบและพัฒนาสูตรอาหาร',
    shortTag: 'วันสบายๆ',
  },
  market_fair: {
    id: 'market_fair',
    titleTh: 'วันตลาดนัดเย็นประจำซอย',
    descTh: 'ผู้คนอารมณ์ดีเดินตลาด ทิปลูกค้าพุ่ง +25% และเรตติ้งขึ้นไว',
    shortTag: 'ตลาดนัด +ทิป 25%',
  },
  rainy_pot: {
    id: 'rainy_pot',
    titleTh: 'วันฝนพรำอุ่นหม้อดิน',
    descTh: 'ฝนตกเย็นฉ่ำ ต้มแซ่บและเมนูเตาถ่านราคาพุ่ง +45%',
    shortTag: 'ฝนตก ต้มแซ่บ/ย่าง +45%',
  },
  tourist_wave: {
    id: 'tourist_wave',
    titleTh: 'วันนักท่องเที่ยวเยี่ยมทุ่งอีสาน',
    descTh: 'นักชิม VIP และก๊วนครอบครัวแวะมาบ่อยขึ้น ราคาอาหาร +15%',
    shortTag: 'นักท่องเที่ยว +15%',
  },
  bungfai_fest: {
    id: 'bungfai_fest',
    titleTh: 'วันบุญบั้งไฟประจำตำบล',
    descTh: 'งานบุญคึกคัก คอมโบแรงขึ้น +15% และลูกค้าใจเย็นรอได้นานขึ้น +25%',
    shortTag: 'บุญบั้งไฟ +คอมโบ',
  },
  herb_harvest: {
    id: 'herb_harvest',
    titleTh: 'วันเก็บเกี่ยวสวนครัวสด',
    descTh: 'พริกและมะนาวออกผลดกพิเศษ เก็บสวนครัววันนี้รับ +฿90 & คุณภาพ +8%',
    shortTag: 'สวนครัวโบนัส x2',
  },
};

export interface DailyChallengeState {
  id: string;
  kind: 'serve_count' | 'combo_streak' | 'daily_revenue' | 'grill_master';
  titleTh: string;
  target: number;
  progress: number;
  rewardCash: number;
  completed: boolean;
}

export interface ChefRankDef {
  level: number;
  titleTh: string;
  minServed: number;
}

export const CHEF_RANKS: ChefRankDef[] = [
  { level: 1, titleTh: 'มือใหม่หน้าครก', minServed: 0 },
  { level: 2, titleTh: 'เด็กปิ้งไก่ประจำซอย', minServed: 8 },
  { level: 3, titleTh: 'มือตำสายฟ้า', minServed: 20 },
  { level: 4, titleTh: 'เชฟอีสานขวัญใจตลาด', minServed: 40 },
  { level: 5, titleTh: 'เจ้าตำรับเตาถ่าน', minServed: 70 },
  { level: 6, titleTh: 'ตำนานส้มตำประจำอำเภอ', minServed: 110 },
  { level: 7, titleTh: 'ราชันย์ครัวอีสาน', minServed: 165 },
];

export function getDishMasteryLevel(servedCount: number): { level: number; nextAt: number; priceBonus: number } {
  if (servedCount >= 28) return { level: 5, nextAt: 28, priceBonus: 0.22 };
  if (servedCount >= 16) return { level: 4, nextAt: 28, priceBonus: 0.16 };
  if (servedCount >= 8) return { level: 3, nextAt: 16, priceBonus: 0.10 };
  if (servedCount >= 3) return { level: 2, nextAt: 8, priceBonus: 0.05 };
  return { level: 1, nextAt: 3, priceBonus: 0.0 };
}

export function getChefRank(totalServed: number): { current: ChefRankDef; next: ChefRankDef | null } {
  let current = CHEF_RANKS[0];
  let next: ChefRankDef | null = CHEF_RANKS[1] ?? null;
  for (let i = 0; i < CHEF_RANKS.length; i++) {
    if (totalServed >= CHEF_RANKS[i].minServed) {
      current = CHEF_RANKS[i];
      next = CHEF_RANKS[i + 1] ?? null;
    }
  }
  return { current, next };
}

export interface AchievementDef {
  id: string;
  titleTh: string;
  descTh: string;
  rewardCash: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'ach_first_10', titleTh: 'เปิดประเดิม 10 จานแรก', descTh: 'เสิร์ฟอาหารสะสมครบ 10 จาน', rewardCash: 80 },
  { id: 'ach_combo_5', titleTh: 'มือตำไฟลุก (คอมโบ 5)', descTh: 'ทำคอมโบเสิร์ฟต่อเนื่อง 5 จานติดกัน', rewardCash: 100 },
  { id: 'ach_debt_free', titleTh: 'กตัญญูปลดหนี้ให้พ่อ', descTh: 'ชำระหนี้ค่ารักษา ฿1,500 ครบถ้วน', rewardCash: 160 },
  { id: 'ach_full_team', titleTh: 'ทีมครัวอีสานครบชุด', descTh: 'จ้างพนักงานช่วยร้านครบทั้ง 3 คน', rewardCash: 150 },
  { id: 'ach_all_quests', titleTh: 'ขวัญใจชาวตลาดสด', descTh: 'ทำภารกิจชาวตลาดครบทั้ง 3 ร้าน', rewardCash: 180 },
  { id: 'ach_menu_master', titleTh: 'เจ้าแห่งตำรับอีสาน', descTh: 'ปลดล็อกเมนูอาหารครบทั้ง 11 เมนู', rewardCash: 220 },
  { id: 'ach_serve_50', titleTh: 'ยอดฝีมือ 50 จาน', descTh: 'เสิร์ฟอาหารสะสมครบ 50 จาน', rewardCash: 180 },
  { id: 'ach_star_5', titleTh: 'ร้านดังระดับ 5 ดาว', descTh: 'ทำคะแนนเรตติ้งร้านแตะ 5.0 ดาวเต็ม', rewardCash: 250 },
];

export interface RadioStationDef {
  id: number;
  freq: string;
  nameTh: string;
  vibeTh: string;
  url: string;
}

export const RADIO_STATIONS: RadioStationDef[] = [
  {
    id: 0,
    freq: 'เพลง 1/6',
    nameTh: 'ส้มตำซิ่งครัวอีสาน',
    vibeTh: 'หมอลำซิ่งพิณเดี่ยว แคน และกลองยาวสนุกๆ',
    url: './audio/radio/track_1_somtam_zing.mp3',
  },
  {
    id: 1,
    freq: 'เพลง 2/6',
    nameTh: 'ไก่ย่างเตาถ่านลำเพลิน',
    vibeTh: 'ลำเพลินรำวง โปงลาง พิณ และกลองยาว',
    url: './audio/radio/track_2_kaiyang_rumwong.mp3',
  },
  {
    id: 2,
    freq: 'เพลง 3/6',
    nameTh: 'ปูปลาร้าพาสะออน',
    vibeTh: 'หมอลำฟั้งก์-ดิสโก้ พิณไฟฟ้าสุดมันส์',
    url: './audio/radio/track_3_plara_funk.mp3',
  },
  {
    id: 3,
    freq: 'เพลง 4/6',
    nameTh: 'พิณแคนยามแลงทุ่งนา',
    vibeTh: 'ลูกทุ่งอะคูสติกอบอุ่น พิณ แคน และโหวด',
    url: './audio/radio/track_4_pin_khaen_dusk.mp3',
  },
  {
    id: 4,
    freq: 'เพลง 5/6',
    nameTh: 'เซิ้งบั้งไฟม่วนคัก',
    vibeTh: 'เซิ้งอีสานงานวัด โปงลางและกลองยาวเร้าใจ',
    url: './audio/radio/track_5_bongfai_festival.mp3',
  },
  {
    id: 5,
    freq: 'เพลง 6/6',
    nameTh: 'คืนไฟราวลำโขง',
    vibeTh: 'หมอลำชิลล์ยามค่ำ แคนและโหวดนุ่มนวล',
    url: './audio/radio/track_6_isan_night_lofi.mp3',
  },
];

export interface ActiveObjective {
  step: number;
  titleTh: string;
  hintTh: string;
  targetKind: 'mortar' | 'grill' | 'steamer' | 'table' | 'radio' | 'market' | 'garden' | 'debt' | 'none';
  targetPos?: [number, number, number];
}

export interface TownQuestDef {
  id: string;
  npcId: 'pa_kham' | 'bang_khom' | 'hia_tong';
  npcName: string;
  npcRole: string;
  venue: ShopVenueId;
  titleTh: string;
  descTh: string;
  dialogueIntro: string;
  dialogueDone: string;
  requiredDish: DishId;
  rewardCash: number;
  rewardQualityBonus: number;
  rewardLabel: string;
}

export const TOWN_QUESTS: TownQuestDef[] = [
  {
    id: 'q_pakham_somtam',
    npcId: 'pa_kham',
    npcName: 'ป้าคำ ร้านผักสด',
    npcRole: 'แม่ค้าแผงผัก · ตลาดสดใหญ่',
    venue: 'market',
    titleTh: 'ตำไทยแลกพริกสวนเด็ดสด',
    descTh: 'นำ "ตำไทย" 1 จานมาส่งให้ป้าคำที่ตลาดสดใหญ่ แลกสูตรคัดพริกสด + เงินสด',
    dialogueIntro: '“อ้าวหนู! ป้าขายผักตั้งแต่เช้ามืดยังไม่ได้กินข้าวเลย ถ้าช่วยตำตำไทยมาส่งให้ป้าสักจาน เดี๋ยวป้าแบ่งพริกกะเหรี่ยงคัดพิเศษกับให้ค่าเหนื่อยเพิ่มนะลูก!”',
    dialogueDone: '“โอ๊ย แซ่บอีหลีลูกเอ๊ย! สมกับเป็นสูตรพ่อสมบูรณ์เลย นี่พริกสดกับเงินค่าส้มตำเอาไปต่อทุนนะ”',
    requiredDish: 'somtam_thai',
    rewardCash: 160,
    rewardQualityBonus: 0.12,
    rewardLabel: 'พริกสวนคัดพิเศษ (+12% ราคาอาหาร) + ฿160',
  },
  {
    id: 'q_bangkhom_grill',
    npcId: 'bang_khom',
    npcName: 'บังคม ร้านเนื้อสด',
    npcRole: 'พ่อค้าแผงเนื้อ · ตลาดสดใหญ่',
    venue: 'market',
    titleTh: 'ไก่ย่างร้อนๆ แลกเนื้อคัดเกรด',
    descTh: 'นำ "ไก่ย่างเตาถ่าน" 1 ไม้มาส่งบังคมที่แผงเนื้อ แลกสูตรหมักเนื้อ + เงินสด',
    dialogueIntro: '“เฮ้พ่อครัว! ได้กลิ่นไก่ย่างหอมข้ามถนนมาถึงแผงเนื้อเลย ถ้าถือไก่ย่างร้อนๆ มาฝากบังสักไม้ บังจะแบ่งเคล็ดลับหมักเนื้อเสือร้องไห้ให้ฟรีๆ เลย!”',
    dialogueDone: '“หนังกรอบเนื้อนุ่มถึงใจจริงๆ! เอาสูตรหมักของบังไปใช้ได้เลย รับรองลูกค้าติดใจทั้งซอย”',
    requiredDish: 'kai_yang',
    rewardCash: 210,
    rewardQualityBonus: 0.14,
    rewardLabel: 'สูตรหมักเนื้อบังคม (+14% ราคาอาหาร) + ฿210',
  },
  {
    id: 'q_hiatong_plara',
    npcId: 'hia_tong',
    npcName: 'เฮียตง อาหารทะเล',
    npcRole: 'เจ้าของแผงทะเล · ตลาดสดใหญ่',
    venue: 'market',
    titleTh: 'ปูปลาร้าแลกไหปลาร้าสูตรโบราณ',
    descTh: 'นำ "ส้มตำปูปลาร้า" 1 จานมาส่งเฮียตงที่แผงทะเล แลกปลาร้าไหพันปี + เงินสด',
    dialogueIntro: '“ไอ้น้อง! ลือกันว่าร้านครัวอีสานตำปูปลาร้านัวมาก ลองเอามาให้เฮียชิมสักจานสิ ถ้าเด็ดจริงเฮียยกปลาร้าต้มสมุนไพรไหเด็ดให้ร้านเราเลย!”',
    dialogueDone: '“สุดยอด! นัวลึกถึงใจ เอาปลาร้าไหสูตรโบราณของเฮียไปใช้ได้เลย ร้านน้องดังทั่วอำเภอแน่!”',
    requiredDish: 'somtam_puplara',
    rewardCash: 260,
    rewardQualityBonus: 0.16,
    rewardLabel: 'ปลาร้าไหพันปี (+16% ราคาอาหาร) + ฿260',
  },
];

export type PortraitEmotion = 'warm' | 'happy' | 'excited' | 'smug' | 'worried' | 'spicy';

export interface DialogueChoice {
  label: string;
  action: string;
  id?: string;
  tone?: 'primary' | 'success' | 'secondary';
}

export interface ActiveDialogue {
  speakerId: StorySpeakerId;
  speakerName: string;
  speakerRole: string;
  text: string;
  audioUrl?: string;
  emotion?: PortraitEmotion;
  npcKey?: string;
  friendshipHearts?: number;
  favoriteDish?: DishId;
  choices?: DialogueChoice[];
  questId?: string;
  canDeliver?: boolean;
  isCompleted?: boolean;
}

export type ShopVenueId = 'supermarket' | 'electronics' | 'market';

export interface ShopItemDef {
  id: string;
  venue: ShopVenueId;
  nameTh: string;
  descTh: string;
  cost: number;
  purchasedCount: number;
  maxPurchases?: number;
  kind: 'quality_boost' | 'tip_boost' | 'upgrade_ref' | 'unlock_dish';
  upgradeRef?: string;
  unlockDish?: DishId;
}

export interface RecipeLearnDef {
  dishId: DishId;
  learnCost: number;
  noteTh: string;
  hintTh: string;
}

export type GamePhase = 'title' | 'story' | 'playing' | 'day_summary';

export type SpiceLevel = 'mild' | 'medium' | 'fiery';

export interface OrderSnapshot {
  id: string;
  tableIndex: number;
  dishId: DishId;
  extraDishId?: DishId;
  spiceLevel?: SpiceLevel;
  archetype: CustomerArchetype;
  patience: number; // 0..1
  maxPatience: number;
  served: boolean;
}

export interface MortarState {
  ingredientsAdded: IngredientId[];
  pounds: number;
  targetPounds: number;
  matchedRecipe: DishId | null;
  readyToPlate: boolean;
  sweetSpotPos: number; // 0..1 oscillating rhythm needle
  sweetHits: number;
}

export interface GrillSlotState {
  index: number;
  dishId: DishId;
  state: 'empty' | 'cooking' | 'perfect' | 'burnt';
  progress: number; // 0..1 (0.62..0.90 is perfect)
}

export interface CarriedDish {
  dishId: DishId;
  quality: number; // 0.6..1.5
  spiceLevel?: SpiceLevel;
}

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'gold' | 'green' | 'terracotta';
}

export interface FamilyState {
  warmth: number; // 0..100
  fatherRecovery: number; // 0..100
  mealsShared: number;
  fishCaught: number;
  homeBuffActive: boolean;
  careDoneToday: boolean;
  mealDoneToday: boolean;
  homeUpgrades: string[];
}

export interface DeliveryMission {
  id: string;
  recipientName: string;
  locationName: string;
  dishId: DishId;
  targetPos: [number, number, number];
  rewardCash: number;
  timeLeft: number;
  maxTime: number;
  quoteDone: string;
}

export interface RivalDuelState {
  active: boolean;
  rivalName: string;
  playerScore: number;
  rivalScore: number;
  targetScore: number;
  timeLeft: number;
  cursor: number;
  dir: 1 | -1;
  zoneStart: number;
  zoneEnd: number;
  streak: number;
  lastCallout: string;
}

export interface HomeMiniGameState {
  kind: 'none' | 'fishing' | 'massage' | 'takraw';
  cursor: number; // 0..1
  dir: 1 | -1;
  zoneStart: number;
  zoneEnd: number;
  hits: number;
  targetHits: number;
  message: string;
  fishName?: string;
}

export interface DaySummary {
  day: number;
  servedCount: number;
  missedCount: number;
  revenue: number;
  tips: number;
  upkeep: number;
  wages: number;
  netProfit: number;
  rating: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  cameraMode: CameraMode;
  viewPerspective: ViewPerspective;
  cash: number;
  day: number;
  timeOfDay: number; // 0..1 (0 = golden afternoon, 0.55 = amber dusk, 1 = night lanterns)
  dayProgress: number; // 0..1 remaining service shift
  rating: number;
  combo: number;
  servedToday: number;
  orders: OrderSnapshot[];
  carried: CarriedDish[];
  heldDishes: CarriedDish[];
  mortar: MortarState;
  laab: LaabState;
  grillSlots: GrillSlotState[];
  upgrades: UpgradeDef[];
  staff: StaffDef[];
  activeDrawer: 'none' | 'menu' | 'upgrades' | 'staff' | 'recipes' | 'settings' | 'quests' | 'home' | 'shop_supermarket' | 'shop_electronics' | 'shop_market';
  storyStep: number;
  debtPaid: number;
  debtGoal: number;
  debtCleared: boolean;
  businessAct: BusinessAct;
  expansionPaid: number;
  expansionGoal: number;
  shopOpen: boolean;
  freshnessBonus: number; // +0.0..+0.6 extra quality multiplier from shopping
  shopItems: ShopItemDef[];
  unlockedDishes: DishId[];
  selectedGrillDish: DishId;
  hasSave: boolean;
  nearVenue: ShopVenueId | null;
  muted: boolean;
  graphicsQuality: GraphicsQuality;
  radioOn: boolean;
  radioStation: number;
  feverMultiplier: number;
  weather: WeatherMode;
  isRushHour: boolean;
  viralBoost: boolean;
  gardenReady: boolean;
  activeObjective: ActiveObjective;
  completedQuests: string[];
  activeDialogue: ActiveDialogue | null;
  dailyEvent: DailyEventId;
  dailyFeaturedDish: DishId;
  dailyChallenge: DailyChallengeState;
  totalServedLifetime: number;
  bestCombo: number;
  dishMastery: Partial<Record<DishId, number>>;
  prestigeLevel: number;
  claimedAchievements: string[];
  readyAchievements: string[];
  nearStation: 'none' | 'mortar' | 'grill' | 'steamer' | 'table' | 'radio' | 'garden' | 'hold' | 'trash' | 'laab' | 'tomsaep' | 'home' | 'pond' | 'dog' | 'village_lake' | 'temple_bell' | 'takraw_court' | 'delivery_target' | 'bike';
  inHome: boolean;
  sprinting: boolean;
  ridingBike: boolean;
  bikeSpeedKmh: number;
  playerMapPos: [number, number, number]; // [x, z, facing]
  bikeMapPos: [number, number]; // [x, z]
  championWins: number;
  companionDogActive: boolean;
  friendships: Record<string, number>;
  duel: RivalDuelState;
  delivery: DeliveryMission | null;
  deliveriesDone: number;
  family: FamilyState;
  miniGame: HomeMiniGameState;
  nearTableIndex: number;
  daySummary: DaySummary | null;
  toast: ToastNotice | null;
  loadProgress: number;
  ready: boolean;
}

export const INGREDIENTS: IngredientDef[] = [
  { id: 'papaya', nameTh: 'มะละกอ', keyHint: '1', color: '#e6edd0', bowlOffset: [-0.46, 0.22], count: 8 },
  { id: 'chili', nameTh: 'พริกแดง', keyHint: '2', color: '#c82b1e', bowlOffset: [-0.26, 0.34], count: 4 },
  { id: 'garlic', nameTh: 'กระเทียม', keyHint: '3', color: '#efe6cf', bowlOffset: [0.0, 0.38], count: 3 },
  { id: 'tomato', nameTh: 'มะเขือเทศ', keyHint: '4', color: '#d9412d', bowlOffset: [0.26, 0.34], count: 4 },
  { id: 'longbean', nameTh: 'ถั่วฝักยาว', keyHint: '5', color: '#588c34', bowlOffset: [0.46, 0.22], count: 5 },
  { id: 'lime', nameTh: 'มะนาว', keyHint: '6', color: '#8ab83d', bowlOffset: [-0.50, -0.05], count: 3 },
  { id: 'fishsauce', nameTh: 'น้ำปลา', keyHint: '7', color: '#9c4e1c', bowlOffset: [-0.36, -0.26], count: 3 },
  { id: 'palmsugar', nameTh: 'น้ำตาลปี๊บ', keyHint: '8', color: '#c98e46', bowlOffset: [0.36, -0.26], count: 3 },
  { id: 'peanut', nameTh: 'ถั่วลิสง', keyHint: '9', color: '#d9b27a', bowlOffset: [0.50, -0.05], count: 5 },
  { id: 'plara', nameTh: 'ปลาร้า', keyHint: 'Q', color: '#593322', bowlOffset: [-0.17, -0.34], count: 3 },
  { id: 'crab', nameTh: 'ปูเค็ม', keyHint: 'R', color: '#2b2024', bowlOffset: [0.17, -0.34], count: 2 },
];

export const INGREDIENT_MAP: Record<IngredientId, IngredientDef> = Object.fromEntries(
  INGREDIENTS.map((i) => [i.id, i])
) as Record<IngredientId, IngredientDef>;

export const RECIPES: Record<DishId, RecipeDef> = {
  somtam_thai: {
    id: 'somtam_thai',
    nameTh: 'ส้มตำไทย',
    shortTh: 'ตำไทย',
    price: 65,
    category: 'mortar',
    ingredients: ['papaya', 'chili', 'garlic', 'tomato', 'longbean', 'lime', 'fishsauce', 'palmsugar', 'peanut'],
    poundsNeeded: 6,
  },
  somtam_puplara: {
    id: 'somtam_puplara',
    nameTh: 'ส้มตำปูปลาร้า',
    shortTh: 'ปูปลาร้า',
    price: 75,
    category: 'mortar',
    ingredients: ['papaya', 'chili', 'garlic', 'tomato', 'lime', 'plara', 'crab'],
    poundsNeeded: 6,
  },
  tam_taeng: {
    id: 'tam_taeng',
    nameTh: 'ตำแตงปลาร้าหอม',
    shortTh: 'ตำแตง',
    price: 85,
    category: 'mortar',
    ingredients: ['papaya', 'chili', 'garlic', 'tomato', 'lime', 'plara'],
    poundsNeeded: 5,
  },
  tam_sua: {
    id: 'tam_sua',
    nameTh: 'ตำซั่วปูปลาร้าเครื่องแน่น',
    shortTh: 'ตำซั่ว',
    price: 95,
    category: 'mortar',
    ingredients: ['papaya', 'chili', 'garlic', 'tomato', 'longbean', 'lime', 'plara', 'crab'],
    poundsNeeded: 6,
  },
  laab_moo: {
    id: 'laab_moo',
    nameTh: 'ลาบหมูคั่วข้าวคั่ว',
    shortTh: 'ลาบหมู',
    price: 115,
    category: 'laab',
  },
  tom_saep: {
    id: 'tom_saep',
    nameTh: 'ต้มแซ่บกระดูกอ่อนหม้อดิน',
    shortTh: 'ต้มแซ่บ',
    price: 135,
    category: 'tomsaep',
  },
  kai_yang: {
    id: 'kai_yang',
    nameTh: 'ไก่ย่างเตาถ่าน',
    shortTh: 'ไก่ย่าง',
    price: 85,
    category: 'grill',
    grillTime: 10.5,
  },
  kho_mu_yang: {
    id: 'kho_mu_yang',
    nameTh: 'คอหมูย่างเตาถ่าน',
    shortTh: 'คอหมูย่าง',
    price: 105,
    category: 'grill',
    grillTime: 11.0,
  },
  sua_rong_hai: {
    id: 'sua_rong_hai',
    nameTh: 'เสือร้องไห้ (เนื้อย่าง)',
    shortTh: 'เสือร้องไห้',
    price: 125,
    category: 'grill',
    grillTime: 11.5,
  },
  luk_chin: {
    id: 'luk_chin',
    nameTh: 'ลูกชิ้นปิ้งเสียบไม้',
    shortTh: 'ลูกชิ้นปิ้ง',
    price: 55,
    category: 'grill',
    grillTime: 7.5,
  },
  khao_niao: {
    id: 'khao_niao',
    nameTh: 'ข้าวเหนียวร้อนๆ',
    shortTh: 'ข้าวเหนียว',
    price: 25,
    category: 'steamer',
  },
};

export const RECIPE_LEARN_BOOK: RecipeLearnDef[] = [
  {
    dishId: 'tam_taeng',
    learnCost: 220,
    noteTh: 'บันทึกของพ่อ: "ตำแตงไม่ต้องตำแรง แค่บุบพริกกระเทียมแล้วคลุกปลาร้าให้เข้าเนื้อ"',
    hintTh: 'ทำที่ครก · ราคาจานละ ฿85',
  },
  {
    dishId: 'tam_sua',
    learnCost: 290,
    noteTh: 'บันทึกของพ่อ: "ใส่ถั่วฝักยาวเพิ่มความกรอบ คลุกปูเค็มและปลาร้าต้มสุก"',
    hintTh: 'ทำที่ครก · ราคาจานละ ฿95',
  },
  {
    dishId: 'laab_moo',
    learnCost: 380,
    noteTh: 'บันทึกของพ่อ: "รวนหมูสับให้สุกในหม้อ ใส่ข้าวคั่ว พริกป่น น้ำปลา มะนาว และใบสะระแหน่คลุกให้หอม"',
    hintTh: 'คลุกที่หม้อลาบ (ฝั่งซ้ายเคาน์เตอร์) · จานละ ฿115',
  },
  {
    dishId: 'tom_saep',
    learnCost: 480,
    noteTh: 'บันทึกของพ่อ: "เคี่ยวกระดูกอ่อนกับสมุนไพรในหม้อดินร้อนๆ ตักเสิร์ฟคู่ข้าวเหนียวขายดีมาก"',
    hintTh: 'ตักจากหม้อดินต้มแซ่บ (ฝั่งขวาเคาน์เตอร์) · ชามละ ฿135',
  },
];

export type StorySpeakerId =
  | 'dad'
  | 'mom'
  | 'kid'
  | 'protagonist'
  | 'pa_kham'
  | 'bang_khom'
  | 'hia_tong'
  | 'lung_pran'
  | 'ta_in'
  | 'yai_sri'
  | 'kid_bas'
  | 'chef_keng'
  | 'vip_vlogger';

export interface StorySceneDef {
  chapter: string;
  speakerId: StorySpeakerId;
  speakerName: string;
  speakerRole: string;
  title: string;
  body: string;
  audioUrl: string;
}

export const STORY_SCENES: StorySceneDef[] = [
  {
    chapter: 'บทที่ ๑ · หน้าห้องพักฟื้น',
    speakerId: 'dad',
    speakerName: 'พ่อสมบูรณ์',
    speakerRole: 'คนแก่ · เจ้าของร้านเดิม',
    title: 'วันที่เตาถ่านต้องหยุดลง',
    body: '“พ่อขอโทษนะลูก รถชนคราวนี้หมอให้พักยาวอีกหลายเดือน เตาถ่านหน้าบ้านคงต้องดับลงสักพัก ค่ารักษาก็ยังค้างอยู่อีกตั้งพันห้าร้อยบาท”',
    audioUrl: './audio/story/scene_1_dad.mp3',
  },
  {
    chapter: 'บทที่ ๒ · ความหวังในครัว',
    speakerId: 'mom',
    speakerName: 'แม่ทองดี',
    speakerRole: 'ผู้หญิง · กำลังใจของบ้าน',
    title: 'สมุดสูตรในลิ้นชักของพ่อ',
    body: '“ลูกอย่าเพิ่งท้อนะ พ่อยังต้องทำกายภาพอีกนาน แม่เก็บสมุดสูตรส้มตำกับไก่ย่างของพ่อไว้ในลิ้นชักให้แล้ว อาหารรสมือบ้านเราลูกค้ายังถามถึงกันอยู่เลย”',
    audioUrl: './audio/story/scene_2_mom.mp3',
  },
  {
    chapter: 'บทที่ ๓ · หน้าร้านไม้ไผ่',
    speakerId: 'kid',
    speakerName: 'น้องข้าว',
    speakerRole: 'เด็ก · น้องเล็กช่วยงานร้าน',
    title: 'แรงเชียร์จากคนตัวเล็ก',
    body: '“พี่! เดี๋ยวข้าวช่วยเช็ดโต๊ะกับต้อนรับลูกค้าเองนะ ถ้าพี่เปิดร้านครัวอีสานต่อ ข้าวเชื่อว่าลูกค้าต้องกลับมาเต็มร้านแน่ๆ สู้ๆ นะพี่!”',
    audioUrl: './audio/story/scene_3_kid.mp3',
  },
  {
    chapter: 'บทที่ ๔ · เตียงพักฟื้น',
    speakerId: 'dad',
    speakerName: 'พ่อสมบูรณ์',
    speakerRole: 'คนแก่ · ถ่ายทอดเคล็ดลับ',
    title: 'หัวใจของรสชาติอีสานแท้',
    body: '“จำไว้นะลูก ทำส้มตำอย่าลืมใจเย็น ตำให้เข้าเนื้อ เก็บเงินค่อยๆ ฝึกสูตรลับในสมุดของพ่อ แล้วแวะตลาดสดเลือกของดีๆ มาทำขาย ร้านนี้จะเป็นของลูกแล้วนะ”',
    audioUrl: './audio/story/scene_4_dad.mp3',
  },
  {
    chapter: 'บทที่ ๕ · เช้าวันเปิดร้าน',
    speakerId: 'protagonist',
    speakerName: 'ต้น (ตัวคุณ)',
    speakerRole: 'ผู้ชาย · ทายาทครัวอีสาน',
    title: 'คำสัญญาหน้าครกดินเผา',
    body: '“ครับพ่อ ไม่ต้องห่วงนะ ผมจะดูแลครัวอีสานร้านนี้ให้ดีที่สุด จะขยันทำอาหารให้อร่อย แล้วปลดหนี้ค่ารักษาทั้งหมดให้บ้านเราเอง!”',
    audioUrl: './audio/story/scene_5_protagonist.mp3',
  },
];

export const INITIAL_UPGRADES: UpgradeDef[] = [
  {
    id: 'tables',
    nameTh: 'ขยายโต๊ะไม้รับลูกค้า',
    descTh: 'เพิ่มโต๊ะนั่งและซุ้มขันโตกในสวน (สูงสุด 6 โต๊ะ)',
    cost: 160,
    level: 0,
    maxLevel: 4,
    category: 'shop',
    icon: 'table',
  },
  {
    id: 'table_craft',
    nameTh: 'อัพเกรดโต๊ะไม้สัก & เบาะรองนั่ง',
    descTh: 'โต๊ะนั่งสบายขึ้น เพิ่มราคาทุกจาน +12% และชะลอความหงุดหงิด -8% ต่อระดับ',
    cost: 170,
    level: 0,
    maxLevel: 3,
    category: 'shop',
    icon: 'cushion',
  },
  {
    id: 'water_cooler',
    nameTh: 'กระติกน้ำเย็น & แก้วน้ำแข็งบริการตัวเอง',
    descTh: 'ลูกค้าตักน้ำเย็นดื่มระหว่างรอ ช่วยให้เวลารอของลูกค้าลดช้าลง -14% ต่อระดับ',
    cost: 220,
    level: 0,
    maxLevel: 3,
    category: 'shop',
    icon: 'cooler',
  },
  {
    id: 'fan_breeze',
    nameTh: 'พัดลมตั้งพื้น & ม่านไม้ไผ่กันแดด',
    descTh: 'หน้าร้านเย็นสบาย ลดอัตราความอดทนลดลงอีก -10% และเรียกลูกค้าไวขึ้น',
    cost: 250,
    level: 0,
    maxLevel: 3,
    category: 'decor',
    icon: 'fan',
  },
  {
    id: 'mortar_stone',
    nameTh: 'ครกหินอ่างศิลา & สากไม้ชิงชัน',
    descTh: 'ตำไวขึ้นและเพิ่มมูลค่าส้มตำ/ลาบ +6% ต่อระดับ',
    cost: 280,
    level: 0,
    maxLevel: 3,
    category: 'equipment',
    icon: 'mortar',
  },
  {
    id: 'grill_pro',
    nameTh: 'ขยายเตาถ่านและตะแกรงคู่',
    descTh: 'ปิ้งได้หลายไม้พร้อมกัน ย่างสุกไวขึ้น +25% ต่อระดับ',
    cost: 290,
    level: 0,
    maxLevel: 2,
    category: 'equipment',
    icon: 'grill',
  },
  {
    id: 'steamer_pro',
    nameTh: 'หวดนึ่งไม้ไผ่ & หม้อดินต้มแซ่บคู่',
    descTh: 'ข้าวเหนียวหอมนุ่มและซุปร้อนถึงใจ เพิ่มราคาข้าวเหนียว/ต้มแซ่บ +6% ต่อระดับ',
    cost: 260,
    level: 0,
    maxLevel: 3,
    category: 'equipment',
    icon: 'steamer',
  },
  {
    id: 'prep_station',
    nameTh: 'ตู้กระจกโชว์วัตถุดิบ & โต๊ะเตรียมของ',
    descTh: 'จัดเตรียมของสะอาดเป็นระเบียบ เพิ่มราคาทุกเมนู +4% ต่อระดับ',
    cost: 320,
    level: 0,
    maxLevel: 3,
    category: 'equipment',
    icon: 'prep',
  },
  {
    id: 'lanterns',
    nameTh: 'ไฟราวเอดิสัน & พันธุ์ไม้สวน',
    descTh: 'เพิ่มบรรยากาศอบอุ่น ลูกค้าใจเย็นขึ้นและทิปสูงขึ้น +4% ต่อระดับ',
    cost: 240,
    level: 0,
    maxLevel: 3,
    category: 'decor',
    icon: 'lantern',
  },
  {
    id: 'signage',
    nameTh: 'ป้ายไม้สักแกะสลัก & สูตรต้นตำรับ',
    descTh: 'ดึงดูดลูกค้าเข้าร้านถี่ขึ้นและเพิ่มราคาทุกเมนู +5% ต่อระดับ',
    cost: 380,
    level: 0,
    maxLevel: 3,
    category: 'decor',
    icon: 'sign',
  },
];

export const INITIAL_SHOP_ITEMS: ShopItemDef[] = [
  // Supermarket ("มาร์เก็ตอีสาน")
  {
    id: 'sm_sauce_pack',
    venue: 'supermarket',
    nameTh: 'น้ำปลาแท้ & น้ำตาลปี๊บพรีเมียม',
    descTh: 'เพิ่มมูลค่าอาหารทุกจาน +5% ถาวร (ซื้อซ้ำได้สูงสุด 3 ครั้ง)',
    cost: 220,
    purchasedCount: 0,
    maxPurchases: 3,
    kind: 'quality_boost',
  },
  {
    id: 'sm_oil_rice',
    venue: 'supermarket',
    nameTh: 'ข้าวเหนียวเขี้ยวงูคัดพิเศษ',
    descTh: 'ลูกค้าชื่นชอบข้าวเหนียวและให้ทิปเพิ่ม +3%',
    cost: 190,
    purchasedCount: 0,
    maxPurchases: 3,
    kind: 'tip_boost',
  },
  {
    id: 'sm_packaging',
    venue: 'supermarket',
    nameTh: 'แพ็กเกจถาดเสิร์ฟ & ป้ายร้านใหม่',
    descTh: 'ดึงดูดลูกค้าเข้าร้านและเพิ่มราคาเมนู',
    cost: 340,
    purchasedCount: 0,
    maxPurchases: 1,
    kind: 'upgrade_ref',
    upgradeRef: 'signage',
  },
  // Electronics & Kitchenware ("ไทยโฮม & เทค")
  {
    id: 'el_mortar',
    venue: 'electronics',
    nameTh: 'ครกหินอ่างศิลาแท้ & สากชิงชัน',
    descTh: 'ตำส้มตำไวขึ้นและเพิ่มมูลค่าส้มตำ',
    cost: 280,
    purchasedCount: 0,
    maxPurchases: 3,
    kind: 'upgrade_ref',
    upgradeRef: 'mortar_stone',
  },
  {
    id: 'el_grill',
    venue: 'electronics',
    nameTh: 'เตาถ่านสเตนเลส & พัดลมไฟฟ้า',
    descTh: 'ขยายช่องปิ้งไก่ย่างและย่างสุกไวขึ้น',
    cost: 290,
    purchasedCount: 0,
    maxPurchases: 2,
    kind: 'upgrade_ref',
    upgradeRef: 'grill_pro',
  },
  {
    id: 'el_lights',
    venue: 'electronics',
    nameTh: 'ชุดไฟราวเอดิสัน LED วอร์มไวท์',
    descTh: 'ประดับร้านสว่างอบอุ่น ลูกค้าใจเย็นขึ้นและทิปสูงขึ้น',
    cost: 240,
    purchasedCount: 0,
    maxPurchases: 3,
    kind: 'upgrade_ref',
    upgradeRef: 'lanterns',
  },
  // Local Market ("ตลาดสดใหญ่อีสาน") — ครบทุกแผง!
  {
    id: 'mk_pork',
    venue: 'market',
    nameTh: 'ร้านหมูสด · สันคอหมูคัดเกรด',
    descTh: 'ปลดล็อกเมนูใหม่ "คอหมูย่างเตาถ่าน" (฿105)',
    cost: 260,
    purchasedCount: 0,
    maxPurchases: 1,
    kind: 'unlock_dish',
    unlockDish: 'kho_mu_yang',
  },
  {
    id: 'mk_beef',
    venue: 'market',
    nameTh: 'ร้านเนื้อสด · เนื้อติดมันเสือร้องไห้',
    descTh: 'ปลดล็อกเมนูพรีเมียม "เสือร้องไห้" (฿125)',
    cost: 340,
    purchasedCount: 0,
    maxPurchases: 1,
    kind: 'unlock_dish',
    unlockDish: 'sua_rong_hai',
  },
  {
    id: 'mk_meatball',
    venue: 'market',
    nameTh: 'ร้านลูกชิ้น · ลูกชิ้นหมู-เนื้อเสียบไม้',
    descTh: 'ปลดล็อกเมนูขายไว "ลูกชิ้นปิ้งเสียบไม้" (฿55)',
    cost: 165,
    purchasedCount: 0,
    maxPurchases: 1,
    kind: 'unlock_dish',
    unlockDish: 'luk_chin',
  },
  {
    id: 'mk_seafood',
    venue: 'market',
    nameTh: 'ร้านอาหารทะเล · กุ้ง-ปูม้าสดคัดไซส์',
    descTh: 'เพิ่มมูลค่าอาหารทุกจาน +5%',
    cost: 260,
    purchasedCount: 0,
    maxPurchases: 3,
    kind: 'quality_boost',
  },
  {
    id: 'mk_papaya',
    venue: 'market',
    nameTh: 'ร้านผักสด · มะละกอ & พริกสวนสด',
    descTh: 'คุณภาพวัตถุดิบสดขึ้น เพิ่มราคา +4%',
    cost: 175,
    purchasedCount: 0,
    maxPurchases: 4,
    kind: 'quality_boost',
  },
];

export const INITIAL_STAFF: StaffDef[] = [
  {
    id: 'kaew',
    nameTh: 'น้องแก้ว',
    roleTh: 'พนักงานเสิร์ฟ',
    descTh: 'ช่วยเดินเก็บจานเปล่าและรับส่งข้าวเหนียว/ไก่ย่างเสิร์ฟให้โต๊ะที่รอ',
    hireCost: 360,
    wagePerDay: 65,
    hired: false,
    shirtColor: '#4c6d5c',
    accentColor: '#d9a452',
  },
  {
    id: 'somchai',
    nameTh: 'ลุงสมชาย',
    roleTh: 'มือปิ้งย่างเตาถ่าน',
    descTh: 'คอยเฝ้าเตาถ่าน ลงไก่ย่างและพลิกให้สุกหอมพอดีไม่ไหม้',
    hireCost: 420,
    wagePerDay: 80,
    hired: false,
    shirtColor: '#6f4030',
    accentColor: '#e8d7bc',
  },
  {
    id: 'bua',
    nameTh: 'ป้าบัว',
    roleTh: 'ผู้ช่วยเตรียมวัตถุดิบ',
    descTh: 'สับมะละกอและจัดจานคล่องตัว ตำส้มตำเสร็จเร็วขึ้นและได้ทิปเพิ่ม +8%',
    hireCost: 480,
    wagePerDay: 95,
    hired: false,
    shirtColor: '#3f4f6b',
    accentColor: '#c95633',
  },
];
