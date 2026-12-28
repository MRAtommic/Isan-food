import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  buildInstancedFoliage,
  buildNoiseDisplacedTerrain,
  buildProceduralBambooArch,
  buildProceduralLotusFlower,
  createColorGradingPass,
  createDisplacedRock,
  createVolumetricLightMaterial,
  createWaterShaderMaterial,
  WindFoliageHandle,
} from './RenderEffects';
import {
  createBambooWeaveTextures,
  createBananaLeafTextures,
  createGroundTextures,
  createPhaKhaoMaTextures,
  createSignboardTexture,
  createSoftGlowTexture,
  createTerracottaTextures,
  createWoodPlankTextures,
  createZincRoofTextures,
} from '../textures';
import { CameraMode, DishId, INGREDIENT_MAP, INGREDIENTS, IngredientId, ViewPerspective } from '../types';
import { ROAD_Y, SIDEWALK_Y, TownDistrict } from './TownDistrict';
import { FamilyHome, HOME_FLOOR_Y } from './FamilyHome';
import { IsanVillage } from './IsanVillage';
import { PlayerMotorbike } from './PlayerMotorbike';

export const DECK_Y = 0.22;
export const COUNTER_TOP_Y = DECK_Y + 0.86; // 1.08m
export const MORTAR_POS = new THREE.Vector3(0, COUNTER_TOP_Y, -2.12);
export const GRILL_POS = new THREE.Vector3(-2.35, COUNTER_TOP_Y, -2.12);
export const LAAB_POS = new THREE.Vector3(-3.24, COUNTER_TOP_Y, -2.12);
export const STEAMER_POS = new THREE.Vector3(2.22, COUNTER_TOP_Y, -2.12);
export const TOMSAEP_POS = new THREE.Vector3(3.12, COUNTER_TOP_Y, -2.12);
export const RADIO_POS = new THREE.Vector3(1.32, COUNTER_TOP_Y, -2.26);
export const HOLD_POS = new THREE.Vector3(-1.38, COUNTER_TOP_Y, -2.14);
export const TRASH_POS = new THREE.Vector3(3.86, DECK_Y, -1.96);
export const GARDEN_POS = new THREE.Vector3(-6.45, 0.0, 1.35);

export const TABLE_POSITIONS: THREE.Vector3[] = [
  new THREE.Vector3(-2.65, DECK_Y, 0.85),
  new THREE.Vector3(2.65, DECK_Y, 0.85),
  new THREE.Vector3(-2.65, DECK_Y, 2.95),
  new THREE.Vector3(2.65, DECK_Y, 2.95),
  new THREE.Vector3(-6.45, DECK_Y, -1.65),
  new THREE.Vector3(6.45, DECK_Y, 1.15),
];

export const STATION_STAND_POS = {
  mortar: new THREE.Vector3(0, DECK_Y, -1.08),
  grill: new THREE.Vector3(-2.35, DECK_Y, -1.08),
  laab: new THREE.Vector3(-3.18, DECK_Y, -1.08),
  steamer: new THREE.Vector3(2.22, DECK_Y, -1.08),
  tomsaep: new THREE.Vector3(3.08, DECK_Y, -1.08),
  radio: new THREE.Vector3(1.32, DECK_Y, -1.08),
  hold: new THREE.Vector3(-1.38, DECK_Y, -1.08),
  trash: new THREE.Vector3(3.48, DECK_Y, -1.08),
  garden: new THREE.Vector3(-5.65, 0.0, 1.35),
};

interface Particle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  grow: number;
  kind: 'smoke' | 'steam' | 'ember' | 'splash';
}

interface FlyingItem {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  t: number;
  duration: number;
}

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  tray: THREE.Group;
  traySlots: THREE.Group[];
  walkPhase: number;
  baseBodyY: number;
  pos: THREE.Vector3;
  target: THREE.Vector3 | null;
  facing: number;
}

export interface TableVisual {
  group: THREE.Group;
  unlocked: boolean;
  dishGroup: THREE.Group;
  dirtyGroup: THREE.Group;
  seatPositions: THREE.Vector3[];
}

export interface CharacterStyleOptions {
  hair?: 'short' | 'bun' | 'bandana' | 'bob' | 'ngob' | 'cap';
  showApron?: boolean;
  skinColor?: string;
  pantsColor?: string;
  heightScale?: number;
  sashVariant?: number;
  glasses?: boolean;
  mustache?: boolean;
  bag?: boolean;
  scarf?: boolean;
  hatColor?: string;
  faceScale?: [number, number, number];
  torsoWidth?: number;
}

export interface SkewerVisual {
  group: THREE.Group;
  meatMat: THREE.MeshStandardMaterial;
  slotIndex: number;
}

export class IsanWorld {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly colorGradePass: ShaderPass;
  private readonly gltfLoader = new GLTFLoader();

  // Dynamic lights
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fillLight!: THREE.DirectionalLight;
  private grillEmberLight!: THREE.PointLight;
  private counterSpot!: THREE.SpotLight;
  private bulbLights: THREE.PointLight[] = [];
  private bulbMaterials: THREE.MeshStandardMaterial[] = [];
  private skyMat!: THREE.ShaderMaterial;

  // Interactive pickable groups
  readonly floorMesh: THREE.Mesh;
  readonly town: TownDistrict;
  readonly tableVisuals: TableVisual[] = [];
  readonly stationHitboxes: {
    kind: 'mortar' | 'grill' | 'steamer' | 'radio' | 'garden' | 'hold' | 'trash' | 'laab' | 'tomsaep';
    mesh: THREE.Object3D;
  }[] = [];
  readonly ingredientBowls: Map<IngredientId, { group: THREE.Group; basePos: THREE.Vector3; highlight: THREE.Mesh }> = new Map();
  readonly skewerVisuals: SkewerVisual[] = [];
  readonly heldDishSlots: THREE.Group[] = [];
  readonly mortarHitbox: THREE.Object3D;

  // Animated hero parts
  private pestleGroup: THREE.Object3D | null = null;
  private pestleBaseRot = new THREE.Euler(0.28, 0, -0.34);
  private pestleBasePos = new THREE.Vector3(0.02, 0.065, 0);
  private pestleAnim = 0; // 0..1 pound impulse
  private mortarContentsGroup = new THREE.Group();
  private laabLadleGroup: THREE.Group | null = null;
  private laabContentsGroup = new THREE.Group();
  private laabTossAnim = 0;
  private tomSaepLadleGroup: THREE.Group | null = null;
  private tomSaepDipAnim = 0;
  private bananaLeaves: THREE.Object3D[] = [];
  private lanternUpgradeGroup = new THREE.Group();
  private coolerUpgradeGroup = new THREE.Group();
  private fanUpgradeGroup = new THREE.Group();
  private tableCraftGroup = new THREE.Group();
  private gazeboExpansionGroup = new THREE.Group();
  private gardenFruitsGroup = new THREE.Group();
  private guidingBeacon = new THREE.Group();
  private radioSpeakerCone: THREE.Object3D | null = null;
  private radioDialMat: THREE.MeshStandardMaterial | null = null;
  private radioPlaying = false;
  private rainPoints: THREE.Points | null = null;
  private rainActive = false;
  private fatherRig: CharacterRig | null = null;
  private rivalChefRig: CharacterRig | null = null;
  private skyLanterns: { group: THREE.Group; baseX: number; baseZ: number; speed: number; phase: number }[] = [];
  private homeFatherRig: CharacterRig | null = null;
  private motherRig: CharacterRig | null = null;
  private siblingRig: CharacterRig | null = null;
  readonly familyHome: FamilyHome;
  readonly village: IsanVillage;
  readonly motorbike: PlayerMotorbike;
  private homeDuskRatio = 0;
  companionDogActive = false;
  private fanHeadGroup: THREE.Object3D | null = null;
  private fanBladesObj: THREE.Object3D | null = null;
  private signageGlowMat: THREE.MeshStandardMaterial | null = null;
  private mortarObjRef: THREE.Object3D | null = null;
  private emberBedMat: THREE.MeshStandardMaterial | null = null;
  private waterMat: THREE.ShaderMaterial | null = null;
  private pendantBeamMats: THREE.ShaderMaterial[] = [];
  private sunBeamMats: THREE.ShaderMaterial[] = [];
  private foliageHandle: WindFoliageHandle | null = null;

  // Characters
  private characterTemplate: THREE.Group | null = null;
  private ingredientsTemplate: THREE.Group | null = null;
  private ingredientPieceCache = new Map<IngredientId, THREE.Object3D>();
  private phaTextures = [
    createPhaKhaoMaTextures(0),
    createPhaKhaoMaTextures(1),
    createPhaKhaoMaTextures(2),
  ];
  readonly chef: CharacterRig;
  readonly staffRigs = new Map<string, CharacterRig>();
  readonly customerRigs = new Map<string, CharacterRig>();

  // Particles & ambient life
  private particles: Particle[] = [];
  private flyingItems: FlyingItem[] = [];
  private smokeTex: THREE.CanvasTexture;
  private glowTex: THREE.CanvasTexture;
  private fireflies!: THREE.Points;
  private dustMotes!: THREE.Points;
  private dustMat!: THREE.PointsMaterial;
  private fireflyMat!: THREE.PointsMaterial;

  // Camera smoothing
  private camPos = new THREE.Vector3(0.6, 6.2, 10.8);
  private camTarget = new THREE.Vector3(0, 1.0, -0.3);
  private camDesiredPos = new THREE.Vector3(0.6, 6.2, 10.8);
  private camDesiredTarget = new THREE.Vector3(0, 1.0, -0.3);
  private activeCameraMode: CameraMode = 'overview';
  private activePerspective: ViewPerspective = 'iso';
  private isTitleActive = true;
  private cameraShake = 0;
  private currentTimeOfDay = 0.35;
  private elapsed = 0;

  // Reusable textures
  private woodTex = createWoodPlankTextures(3, 2);
  private bambooTex = createBambooWeaveTextures(4, 2);
  private zincTex = createZincRoofTextures(5, 2);
  private clayTex = createTerracottaTextures();
  private leafTex = createBananaLeafTextures();

  private resizeHandler: () => void;
  private containerEl: HTMLElement;
  private graphicsQuality: 'low' | 'medium' | 'high' = 'high';

  constructor(container: HTMLElement) {
    this.containerEl = container;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Cap DPR at 1.5 for crisp visuals + rock-solid 60 FPS on RTX 2050 & mobile GPUs
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#3e2d28', 0.0076);

    // Subtle PBR environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.48;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 240);
    this.camera.position.copy(this.camPos);

    // Post-processing pipeline: RenderPass -> Half-res UnrealBloom -> Filmic Color Grading -> OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(container.clientWidth / 2)), Math.max(1, Math.floor(container.clientHeight / 2))),
      0.28,
      0.46,
      0.86
    );
    this.composer.addPass(this.bloomPass);
    this.colorGradePass = createColorGradingPass();
    this.composer.addPass(this.colorGradePass);
    this.composer.addPass(new OutputPass());

    this.smokeTex = createSoftGlowTexture('rgba(235,222,208,0.52)', 'rgba(235,222,208,0)');
    this.glowTex = createSoftGlowTexture('rgba(255,220,145,1)', 'rgba(255,140,40,0)');

    this.buildSkyDome();
    this.buildLighting();
    this.floorMesh = this.buildEnvironmentAndArchitecture();
    this.buildIsanScenicWorld();
    this.buildKitchenCounter();
    this.buildIngredientBowls();
    this.mortarHitbox = this.buildStationHitboxes();
    this.buildAtmosphericParticles();
    this.buildSkyLanterns();
    this.buildGuidingBeacon();
    this.town = new TownDistrict();
    this.scene.add(this.town.group);
    this.familyHome = new FamilyHome(this.woodTex, this.bambooTex, this.clayTex);
    this.scene.add(this.familyHome.group);
    this.village = new IsanVillage(this.woodTex, this.bambooTex, this.clayTex);
    this.scene.add(this.village.group);
    this.motorbike = new PlayerMotorbike(this.woodTex);
    this.scene.add(this.motorbike.root);
    this.scene.add(this.mortarContentsGroup);
    this.mortarContentsGroup.position.set(MORTAR_POS.x, MORTAR_POS.y + 0.16, MORTAR_POS.z);
    this.scene.add(this.lanternUpgradeGroup);
    this.scene.add(this.coolerUpgradeGroup);
    this.scene.add(this.fanUpgradeGroup);
    this.scene.add(this.tableCraftGroup);
    this.scene.add(this.gazeboExpansionGroup);

    // Build chef character
    this.chef = this.createCharacter('#f5ede0', '#b83c28', '#3c2b20', true);
    this.chef.pos.set(0, DECK_Y, -0.5);
    this.chef.root.position.copy(this.chef.pos);
    this.scene.add(this.chef.root);

    this.resizeHandler = () => this.resize(container);
    window.addEventListener('resize', this.resizeHandler);
  }

  dispose(): void {
    window.removeEventListener('resize', this.resizeHandler);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  setGraphicsQuality(q: 'low' | 'medium' | 'high'): void {
    this.graphicsQuality = q;
    const rawDpr = window.devicePixelRatio || 1;
    const maxDpr = q === 'low' ? 0.9 : q === 'medium' ? 1.25 : 1.75;
    this.renderer.setPixelRatio(Math.min(rawDpr, maxDpr));

    const shadows = q !== 'low';
    this.renderer.shadowMap.enabled = shadows;
    this.bloomPass.enabled = q !== 'low';
    if (shadows && this.sunLight) {
      const sz = q === 'high' ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }
    this.resize(this.containerEl);
  }

  resize(container: HTMLElement): void {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
  }

  /** Load all Blender 5.3 GLB assets and assemble stations + furniture + trees + characters + ingredients */
  async loadAllAssets(onProgress: (p: number) => void): Promise<void> {
    const files = [
      'mortar_station.glb',
      'charcoal_grill.glb',
      'steamer_set.glb',
      'dining_furniture.glb',
      'banana_tree.glb',
      'clay_jars.glb',
      'character_human.glb',
      'ingredients.glb',
      'town_vehicles.glb',
      'grand_market.glb',
      'supermarket_interior.glb',
      'electronics_interior.glb',
      'radio_vintage.glb',
    ];
    const loaded: Record<string, THREE.Group> = {};
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const gltf = await this.gltfLoader.loadAsync(`./models/${f}`);
      loaded[f] = gltf.scene;
      onProgress((i + 1) / files.length);
    }

    this.characterTemplate = loaded['character_human.glb'];
    this.ingredientsTemplate = loaded['ingredients.glb'];

    this.setupMortarStation(loaded['mortar_station.glb']);
    this.setupCharcoalGrill(loaded['charcoal_grill.glb']);
    this.setupSteamerSet(loaded['steamer_set.glb']);
    this.setupRadioUnit(loaded['radio_vintage.glb']);
    this.setupDiningTables(loaded['dining_furniture.glb']);
    this.setupBananaTrees(loaded['banana_tree.glb']);
    this.setupClayJars(loaded['clay_jars.glb']);
    this.upgradeIngredientBowlsWithBlenderMeshes();
    this.upgradeChefWithBlenderModel();
    this.town.setupElectronicsInterior(loaded['electronics_interior.glb']);
    this.town.setupSupermarketInterior(loaded['supermarket_interior.glb']);
    this.town.setupGrandMarket(loaded['grand_market.glb']);
    this.town.setupVehicles(loaded['town_vehicles.glb']);
    this.town.setupLifeNPCs((s, a, h, c, o) => this.createCharacter(s, a, h, c, o));
    this.setupFamilyMembers();
    this.setupRivalChef();
    this.village.setupVillagePeople((s, a, h, c, o) => this.createCharacter(s, a, h, c, o));
  }

  /** Exact vertical ground height for veranda, steps, sidewalks, asphalt road & shop interiors */
  groundYAt(x: number, z: number): number {
    if (x >= -5.4 && x <= 5.4 && z >= -3.6 && z <= 4.35) return DECK_Y;
    if (x >= -8.0 && x <= -5.0 && z >= -3.2 && z <= -0.1) return DECK_Y;
    if (x >= 5.0 && x <= 8.0 && z >= -0.3 && z <= 2.7) return DECK_Y;
    if (x >= -1.4 && x <= 1.4 && z > 4.35 && z <= 4.85) return (DECK_Y + SIDEWALK_Y) * 0.5;
    // Family Home ("บ้านสวนครอบครัว") raised wooden deck, front porch & entry stairs
    if (x >= -21.15 && x <= -11.85 && z >= -4.55 && z <= 4.42) return HOME_FLOOR_Y;
    if (x >= -17.85 && x <= -15.15 && z > 4.42 && z <= 5.05) return (HOME_FLOOR_Y + SIDEWALK_Y) * 0.5;
    // Village Fishing Pier wooden deck
    if (x >= 27.6 && x <= 30.0 && z >= -2.1 && z <= 1.5) return 0.20;
    if (z >= 7.4 && z <= 14.4) return ROAD_Y;
    if (z > 4.8 && z < 7.4) return SIDEWALK_Y;
    // Supermarket, Electronics Showroom & Grand Market interior slabs sit +0.14m above plaza!
    if (x >= -20.8 && x <= -8.4 && z >= 18.1 && z <= 30.8) return SIDEWALK_Y + 0.14;
    if (x >= -6.2 && x <= 3.4 && z >= 18.1 && z <= 29.5) return SIDEWALK_Y + 0.14;
    if (x >= 5.6 && x <= 24.0 && z >= 18.4 && z <= 34.0) return SIDEWALK_Y + 0.14;
    if (z > 14.4 && z < 36.0) return SIDEWALK_Y;
    return 0.0;
  }

  private enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = cast;
        child.receiveShadow = receive;
      }
    });
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(145, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#273558') },
        uMidColor: { value: new THREE.Color('#8f5e5c') },
        uHorizonColor: { value: new THREE.Color('#f4a668') },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.22, -0.75).normalize() },
        uSunColor: { value: new THREE.Color('#ffda9e') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.30, h));
          col = mix(col, uTopColor, smoothstep(0.24, 0.85, h));
          float sunDot = max(dot(normalize(vWorldDir), uSunDir), 0.0001);
          col += uSunColor * pow(sunDot, 10.0) * 0.38;
          col += uSunColor * pow(sunDot, 140.0) * 1.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(sky);
  }

  private buildLighting(): void {
    this.hemiLight = new THREE.HemisphereLight('#8aa4cf', '#6e4526', 0.72);
    this.scene.add(this.hemiLight);

    // Warm golden-hour directional key light casting crisp long shadows (tight frustum for high texel density)
    this.sunLight = new THREE.DirectionalLight('#ffbe78', 2.95);
    this.sunLight.position.set(-11, 8.5, -6.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 54;
    const d = 22;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.022;
    this.scene.add(this.sunLight);

    // Cool subtle front-right rim fill for cinematic warm/cool separation
    this.fillLight = new THREE.DirectionalLight('#7ea1d4', 0.55);
    this.fillLight.position.set(8, 6, 9);
    this.scene.add(this.fillLight);

    // Warm focused pendant spot illuminating the hero Som Tam mortar station
    this.counterSpot = new THREE.SpotLight('#ffbc70', 12, 10, Math.PI * 0.34, 0.58, 1.4);
    this.counterSpot.position.set(0, 3.65, -1.65);
    this.counterSpot.target.position.set(0, COUNTER_TOP_Y, -2.12);
    this.counterSpot.castShadow = false;
    this.scene.add(this.counterSpot);
    this.scene.add(this.counterSpot.target);

    // Flickering charcoal brazier glow light
    this.grillEmberLight = new THREE.PointLight('#ff5d1f', 4.5, 4.8, 1.8);
    this.grillEmberLight.position.set(GRILL_POS.x, GRILL_POS.y + 0.45, GRILL_POS.z + 0.12);
    this.scene.add(this.grillEmberLight);
  }

  private buildEnvironmentAndArchitecture(): THREE.Mesh {
    // Noise-displaced Isan countryside terrain (flat over playable town/restaurant/paddies, rolling hills beyond!)
    const groundTex = createGroundTextures(34, 34);
    const ground = buildNoiseDisplacedTerrain(groundTex);
    this.scene.add(ground);

    // Sculpted noise-displaced boulders framing the garden & lotus pond
    const rockSpots: [number, number, number, number][] = [
      [6.9, 1.5, 0.42, 1.1],
      [7.4, 3.6, 0.34, 2.3],
      [11.3, 3.4, 0.48, 3.7],
      [-7.6, 2.6, 0.38, 5.2],
      [-5.6, 3.8, 0.28, 6.4],
    ];
    for (const [rx, rz, rad, seed] of rockSpots) {
      const rock = createDisplacedRock(rad, seed);
      rock.position.set(rx, rad * 0.22, rz);
      this.scene.add(rock);
    }

    // Procedural curved bamboo entrance archway with lashed rungs & warm emissive woven lanterns
    const arch = buildProceduralBambooArch(this.bambooTex);
    arch.group.position.set(0, 0, 5.15);
    this.scene.add(arch.group);
    this.bulbMaterials.push(...arch.emissiveMats);

    // Sandstone garden stepping stones leading to front veranda stairs
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#8f7d68', roughness: 0.9 });
    for (let i = 0; i < 5; i++) {
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.56 + (i % 2) * 0.08, 0.62, 0.06, 9), stoneMat);
      stone.position.set((i % 2 === 0 ? -0.18 : 0.16), 0.03, 4.95 + i * 0.95);
      stone.receiveShadow = true;
      stone.castShadow = true;
      this.scene.add(stone);
    }

    // Teak raised veranda deck platform (Full PBR: Albedo + Normal + Roughness)
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.woodTex.roughnessMap,
      roughness: 0.82,
      metalness: 0.05,
      envMapIntensity: 0.9,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10.6, DECK_Y, 7.9), deckMat);
    deck.position.set(0, DECK_Y / 2, 0.35);
    deck.receiveShadow = true;
    deck.castShadow = true;
    this.scene.add(deck);

    // Subtle dark timber rim fascia
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#2b1b11', roughness: 0.74 });
    const rimFront = new THREE.Mesh(new THREE.BoxGeometry(10.72, 0.16, 0.14), darkWoodMat);
    rimFront.position.set(0, 0.12, 4.32);
    rimFront.receiveShadow = true;
    this.scene.add(rimFront);

    // Front wide wooden entry step
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.56), deckMat);
    step.position.set(0, 0.06, 4.55);
    step.receiveShadow = true;
    step.castShadow = true;
    this.scene.add(step);

    // Structural timber columns with concrete footing plinths
    const plinthMat = new THREE.MeshStandardMaterial({ color: '#6b655c', roughness: 0.9 });
    const columnSpots: [number, number, number][] = [
      [-4.95, -3.25, 4.18],
      [-2.35, -3.25, 4.18],
      [2.35, -3.25, 4.18],
      [4.95, -3.25, 4.18],
      [-4.95, 0.45, 3.68],
      [4.95, 0.45, 3.68],
      [-4.95, 3.95, 3.42],
      [4.95, 3.95, 3.42],
    ];
    for (const [cx, cz, ch] of columnSpots) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), plinthMat);
      plinth.position.set(cx, DECK_Y + 0.14, cz);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      this.scene.add(plinth);

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, ch, 0.18), darkWoodMat);
      post.position.set(cx, DECK_Y + ch / 2, cz);
      post.castShadow = true;
      post.receiveShadow = true;
      this.scene.add(post);
    }

    // Back woven bamboo kitchen screen wall (PBR normalMap)
    const bambooMat = new THREE.MeshStandardMaterial({
      map: this.bambooTex.map,
      normalMap: this.bambooTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.84,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.0, 2.55, 0.12), bambooMat);
    backWall.position.set(0, DECK_Y + 1.275, -3.32);
    backWall.receiveShadow = true;
    backWall.castShadow = true;
    this.scene.add(backWall);

    // Side half-height bamboo balustrade along rear side edges
    for (const sx of [-4.95, 4.95]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.92, 3.6), bambooMat);
      rail.position.set(sx, DECK_Y + 0.46, -1.4);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.scene.add(rail);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 3.72), darkWoodMat);
      cap.position.set(sx, DECK_Y + 0.94, -1.4);
      this.scene.add(cap);
    }

    // Rear pitched overhang awning over ONLY kitchen counter (keeps signboard & sky completely unobstructed!)
    const roofBeamFront = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.16, 0.18), darkWoodMat);
    roofBeamFront.position.set(0, DECK_Y + 3.68, -0.82);
    roofBeamFront.castShadow = true;
    this.scene.add(roofBeamFront);

    const roofBeamBack = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.18, 0.2), darkWoodMat);
    roofBeamBack.position.set(0, DECK_Y + 4.18, -3.28);
    roofBeamBack.castShadow = true;
    this.scene.add(roofBeamBack);

    const zincMat = new THREE.MeshStandardMaterial({
      map: this.zincTex.map,
      normalMap: this.zincTex.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.50,
      metalness: 0.68,
      envMapIntensity: 1.15,
    });
    const roofPitch = Math.atan2(4.18 - 3.68, 2.46);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.3, 0.08, 3.05), zincMat);
    roof.position.set(0, DECK_Y + 4.00, -2.06);
    roof.rotation.x = roofPitch;
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.scene.add(roof);

    // Timber rafters beneath eaves
    for (let x = -4.6; x <= 4.65; x += 1.15) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 2.95), darkWoodMat);
      rafter.position.set(x, DECK_Y + 3.90, -2.06);
      rafter.rotation.x = roofPitch;
      rafter.castShadow = true;
      this.scene.add(rafter);
    }

    // Authentic rolled bamboo blind (ม่านไม้ไผ่) tucked under the eaves
    const blindRoll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 9.8, 16),
      bambooMat
    );
    blindRoll.rotation.z = Math.PI / 2;
    blindRoll.position.set(0, DECK_Y + 3.56, -0.90);
    blindRoll.castShadow = true;
    this.scene.add(blindRoll);

    // Hanging dried chili & garlic garlands flanking the signboard (authentic Isan craft detail!)
    const chiliMat = new THREE.MeshStandardMaterial({ color: '#9e2118', roughness: 0.5 });
    const garlicMat = new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.65 });
    for (const side of [-1, 1]) {
      const gx = side * 2.1;
      for (let g = 0; g < 6; g++) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.042 - g * 0.002, 10, 8), g % 2 === 0 ? chiliMat : garlicMat);
        bulb.scale.set(0.9, 1.35, 0.9);
        bulb.position.set(gx + side * 0.18, DECK_Y + 3.35 - g * 0.085, -3.02);
        bulb.castShadow = true;
        this.scene.add(bulb);
      }
      const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.65, 6), darkWoodMat);
      strand.position.set(gx + side * 0.18, DECK_Y + 3.25, -3.02);
      this.scene.add(strand);
    }

    // Subtle bamboo garden uplights along entry path & banana trees for twilight depth
    for (const [ux, uz] of [[-4.8, 4.9], [4.8, 4.9], [-1.75, 5.2], [1.75, 5.2]]) {
      const postLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.42, 10), darkWoodMat);
      postLamp.position.set(ux, 0.21, uz);
      postLamp.castShadow = true;
      this.scene.add(postLamp);
      const glowCapMat = new THREE.MeshStandardMaterial({
        color: '#fff0c8',
        emissive: '#ff9d3b',
        emissiveIntensity: 2.8,
        roughness: 0.25,
      });
      this.bulbMaterials.push(glowCapMat);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.11, 10), glowCapMat);
      cap.position.set(ux, 0.46, uz);
      this.scene.add(cap);
      if (Math.abs(ux) > 99) {
        const uplight = new THREE.PointLight('#ff9a38', 1.8, 5.2, 2.0);
        uplight.position.set(ux, 0.72, uz - 0.15);
        this.scene.add(uplight);
        this.bulbLights.push(uplight);
      }
    }

    // Woven basket of charcoal beside brazier
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.34, 16), bambooMat);
    basket.position.set(-3.25, DECK_Y + 0.17, -2.18);
    basket.castShadow = true;
    basket.receiveShadow = true;
    this.scene.add(basket);
    const coalFill = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 8), new THREE.MeshStandardMaterial({ color: '#1a1615', roughness: 0.95 }));
    coalFill.scale.set(1, 0.42, 1);
    coalFill.position.set(-3.25, DECK_Y + 0.32, -2.18);
    this.scene.add(coalFill);

    // Hero hand-painted wooden signboard "ครัวอีสาน" on back wall directly behind the mortar!
    const signTex = createSignboardTexture();
    // Redraw once Google Fonts finish loading so Thai display typography renders crisply
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(() => {
        const refreshed = createSignboardTexture();
        if (this.signageGlowMat) {
          this.signageGlowMat.map = refreshed;
          this.signageGlowMat.needsUpdate = true;
        }
      });
    }
    this.signageGlowMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.48,
      metalness: 0.12,
      emissive: new THREE.Color('#472c12'),
      emissiveIntensity: 0.35,
    });
    const signFrame = new THREE.Mesh(new THREE.BoxGeometry(3.15, 1.16, 0.09), darkWoodMat);
    signFrame.position.set(0, DECK_Y + 2.48, -3.16);
    signFrame.castShadow = true;
    this.scene.add(signFrame);
    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.04), this.signageGlowMat);
    signFace.position.set(0, DECK_Y + 2.48, -3.105);
    this.scene.add(signFace);

    // Open-air decorative floating timber string-light pergola beams over dining area
    for (const sx of [-4.95, 4.95]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 4.8), darkWoodMat);
      beam.position.set(sx, DECK_Y + 3.58, 1.55);
      beam.castShadow = true;
      this.scene.add(beam);
    }

    // Catenary Edison string lights raised cleanly above signboard & counter sightline!
    this.addStringLights(new THREE.Vector3(-4.9, DECK_Y + 3.58, 0.45), new THREE.Vector3(4.9, DECK_Y + 3.58, 0.45), 9, 0.28, true);
    this.addStringLights(new THREE.Vector3(-4.9, DECK_Y + 3.52, 3.85), new THREE.Vector3(4.9, DECK_Y + 3.52, 3.85), 9, 0.30, true);
    this.addStringLights(new THREE.Vector3(-4.9, DECK_Y + 3.58, 0.45), new THREE.Vector3(4.9, DECK_Y + 3.52, 3.85), 7, 0.36, false);

    // Three brass-hooded hanging pendant lamps right over mortar, grill & steamer
    const brassMat = new THREE.MeshStandardMaterial({ color: '#c49858', roughness: 0.34, metalness: 0.85 });
    for (const px of [-2.35, 0, 2.35]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.95, 8), darkWoodMat);
      cord.position.set(px, DECK_Y + 3.15, -2.12);
      this.scene.add(cord);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 20, 1, true), brassMat);
      shade.material.side = THREE.DoubleSide;
      shade.position.set(px, DECK_Y + 2.66, -2.12);
      shade.castShadow = true;
      this.scene.add(shade);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: '#fff1d0',
        emissive: '#ffaa44',
        emissiveIntensity: 3.6,
        roughness: 0.15,
      });
      this.bulbMaterials.push(bulbMat);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), bulbMat);
      bulb.position.set(px, DECK_Y + 2.58, -2.12);
      this.scene.add(bulb);
      const pl = new THREE.PointLight('#ffac52', px === 0 ? 5.2 : 3.2, 7.2, 1.6);
      pl.position.set(px, DECK_Y + 2.45, -2.05);
      if (px === 0) {
        this.scene.add(pl);
        this.bulbLights.push(pl);
      }
    }

    // Back bamboo shelf with bottles & ceramic props
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 0.32), darkWoodMat);
    shelf.position.set(0, DECK_Y + 1.52, -3.10);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    this.scene.add(shelf);

    // Colorful authentic glass sauce bottles & folded Pha Khao Ma stacks on shelf
    const bottleColors = ['#8c3c1c', '#2d5a34', '#d9a441', '#6b2c20', '#4f6d7a'];
    for (let i = 0; i < 12; i++) {
      const bx = -3.1 + i * 0.56;
      if (Math.abs(bx) < 0.75) continue; // keep center clear under signboard
      const bMat = new THREE.MeshStandardMaterial({
        color: bottleColors[i % bottleColors.length],
        roughness: 0.22,
        metalness: 0.1,
      });
      const h = 0.24 + (i % 3) * 0.05;
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, h, 14), bMat);
      bottle.position.set(bx, DECK_Y + 1.55 + h / 2, -3.10);
      bottle.castShadow = true;
      this.scene.add(bottle);
    }

    // Bamboo perimeter garden fence posts (wide opening straight to crosswalk & street!)
    const fenceMat = new THREE.MeshStandardMaterial({ color: '#7c623d', roughness: 0.88 });
    for (let x = -9.5; x <= 9.5; x += 0.95) {
      if (Math.abs(x) < 2.9) continue;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.72, 8), fenceMat);
      p.position.set(x, 0.36, 4.95);
      p.castShadow = true;
      this.scene.add(p);
    }
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 6.2, 8), fenceMat);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(side * 6.0, 0.56, 4.95);
      this.scene.add(rail);
    }

    // Invisible click-to-walk floor plane covering deck
    const walkPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(10.2, 7.6),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    walkPlane.rotation.x = -Math.PI / 2;
    walkPlane.position.set(0, DECK_Y + 0.01, 0.35);
    this.scene.add(walkPlane);
    return walkPlane;
  }

  private addStringLights(start: THREE.Vector3, end: THREE.Vector3, count: number, sag: number, addLights: boolean): void {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, 0.009, 6, false),
      new THREE.MeshBasicMaterial({ color: '#1b1612' })
    );
    this.scene.add(wire);

    const bulbGeo = new THREE.SphereGeometry(0.048, 12, 8);
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const pos = curve.getPoint(t);
      const mat = new THREE.MeshStandardMaterial({
        color: '#fff4d6',
        emissive: '#ffa84a',
        emissiveIntensity: 3.4,
        roughness: 0.2,
      });
      this.bulbMaterials.push(mat);
      const bulb = new THREE.Mesh(bulbGeo, mat);
      bulb.position.copy(pos).add(new THREE.Vector3(0, -0.055, 0));
      this.scene.add(bulb);

      // Keep dynamic PointLight count lean for silky 60 FPS on RTX 2050 & mobile
      if (addLights && i === Math.floor(count / 2)) {
        const pl = new THREE.PointLight('#ffaa55', 3.4, 8.8, 1.6);
        pl.position.copy(bulb.position).add(new THREE.Vector3(0, -0.1, 0));
        this.scene.add(pl);
        this.bulbLights.push(pl);
      }
    }
  }

  private buildKitchenCounter(): void {
    const slabMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: this.woodTex.roughnessMap,
      roughness: 0.58,
      metalness: 0.06,
      envMapIntensity: 0.95,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      map: this.bambooTex.map,
      normalMap: this.bambooTex.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.85,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#2b1b11', roughness: 0.72 });

    // Solid counter cabinet base
    const base = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.8, 0.96), baseMat);
    base.position.set(0, DECK_Y + 0.4, -2.14);
    base.castShadow = true;
    base.receiveShadow = true;
    this.scene.add(base);

    // Thick beveled hardwood countertop slab
    const top = new THREE.Mesh(new THREE.BoxGeometry(7.45, 0.08, 1.16), slabMat);
    top.position.set(0, COUNTER_TOP_Y - 0.04, -2.14);
    top.castShadow = true;
    top.receiveShadow = true;
    this.scene.add(top);

    // Corner wood trim uprights
    for (const tx of [-3.58, -1.25, 1.25, 3.58]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 1.02), trimMat);
      strip.position.set(tx, DECK_Y + 0.41, -2.14);
      strip.castShadow = true;
      this.scene.add(strip);
    }

    // Countertop Wooden Resting Pass Tray (ที่พักจาน 3 ช่อง วางพักอาหารไว้เสิร์ฟทีหลังได้)
    const holdGroup = new THREE.Group();
    holdGroup.position.copy(HOLD_POS);
    const trayWoodMat = new THREE.MeshStandardMaterial({ color: '#5c3c22', roughness: 0.56 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#c89b52', roughness: 0.35, metalness: 0.78 });
    const passBoard = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.026, 0.36), trayWoodMat);
    passBoard.position.y = 0.013;
    passBoard.castShadow = true;
    passBoard.receiveShadow = true;
    holdGroup.add(passBoard);
    for (const rz of [-0.17, 0.17]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.036, 0.02), brassMat);
      rim.position.set(0, 0.022, rz);
      holdGroup.add(rim);
    }
    for (const rx of [-0.38, 0.38]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.036, 0.36), brassMat);
      rim.position.set(rx, 0.022, 0);
      holdGroup.add(rim);
    }
    for (let i = 0; i < 3; i++) {
      const slot = new THREE.Group();
      slot.position.set((i - 1) * 0.23, 0.026, 0);
      holdGroup.add(slot);
      this.heldDishSlots.push(slot);
    }
    this.scene.add(holdGroup);

    // 3D Kitchen Trash Bin (ถังขยะสแตนเลสขอบไม้ไผ่ข้างเคาน์เตอร์ สำหรับทิ้งอาหารที่ทำผิด)
    const trashGroup = new THREE.Group();
    trashGroup.position.copy(TRASH_POS);
    const binBodyMat = new THREE.MeshStandardMaterial({ color: '#3b4248', roughness: 0.48, metalness: 0.42 });
    const binRimMat = new THREE.MeshStandardMaterial({ color: '#9a7b4f', roughness: 0.58, metalness: 0.25 });
    const binInnerMat = new THREE.MeshStandardMaterial({ color: '#181a1c', roughness: 0.92 });
    const binBody = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.165, 0.56, 20), binBodyMat);
    binBody.position.y = 0.28;
    binBody.castShadow = true;
    binBody.receiveShadow = true;
    trashGroup.add(binBody);
    const binRim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.018, 10, 24), binRimMat);
    binRim.rotation.x = Math.PI / 2;
    binRim.position.y = 0.56;
    trashGroup.add(binRim);
    const binInner = new THREE.Mesh(new THREE.CircleGeometry(0.19, 18), binInnerMat);
    binInner.rotation.x = -Math.PI / 2;
    binInner.position.y = 0.552;
    trashGroup.add(binInner);
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.07), binRimMat);
    pedal.position.set(0, 0.03, 0.19);
    trashGroup.add(pedal);
    this.scene.add(trashGroup);

    // 3D Stainless Laab Mixing Bowl & Stirring Ladle Station (หม้อรวนและคลุกลาบหมู ฝั่งซ้ายเคาน์เตอร์!)
    const laabGroup = new THREE.Group();
    laabGroup.position.copy(LAAB_POS);
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6dc', roughness: 0.24, metalness: 0.85, side: THREE.DoubleSide });
    const darkIronMat = new THREE.MeshStandardMaterial({ color: '#2a2826', roughness: 0.72, metalness: 0.45 });
    const laabStove = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.09, 16), darkIronMat);
    laabStove.position.y = 0.045;
    laabStove.castShadow = true;
    laabGroup.add(laabStove);
    const laabPot = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.145, 0.15, 22, 1, true), steelMat);
    laabPot.position.y = 0.16;
    laabPot.castShadow = true;
    laabPot.receiveShadow = true;
    laabGroup.add(laabPot);
    const laabRim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.012, 8, 24), steelMat);
    laabRim.rotation.x = Math.PI / 2;
    laabRim.position.y = 0.235;
    laabGroup.add(laabRim);
    const laabInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.148, 20),
      new THREE.MeshStandardMaterial({ color: '#6b727a', roughness: 0.35, metalness: 0.78 })
    );
    laabInner.rotation.x = -Math.PI / 2;
    laabInner.position.y = 0.095;
    laabGroup.add(laabInner);
    // Side handles on the mixing pot
    for (const sx of [-0.22, 0.22]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 12), steelMat);
      handle.position.set(sx, 0.20, 0);
      handle.rotation.y = Math.PI / 2;
      laabGroup.add(handle);
    }
    // Dynamic Laab ingredients mound inside open pot
    this.laabContentsGroup.position.set(0, 0.125, 0);
    laabGroup.add(this.laabContentsGroup);
    // Animated stainless stirring ladle
    const lLadle = new THREE.Group();
    lLadle.position.set(0.02, 0.22, 0.0);
    const lShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 8), steelMat);
    lShaft.position.set(0.06, 0.11, 0.04);
    lShaft.rotation.z = -0.42;
    lShaft.rotation.x = 0.22;
    lLadle.add(lShaft);
    const lScoop = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), steelMat);
    lScoop.position.set(-0.01, -0.02, -0.01);
    lLadle.add(lScoop);
    this.laabLadleGroup = lLadle;
    laabGroup.add(lLadle);
    // Tiny side spice jars (ข้าวคั่ว & พริกป่น) next to Laab pot
    const jar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.06, 12), new THREE.MeshStandardMaterial({ color: '#d4b27a', roughness: 0.6 }));
    jar1.position.set(-0.24, 0.03, 0.24);
    laabGroup.add(jar1);
    const jar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.06, 12), new THREE.MeshStandardMaterial({ color: '#b52b1d', roughness: 0.6 }));
    jar2.position.set(-0.10, 0.03, 0.28);
    laabGroup.add(jar2);
    this.scene.add(laabGroup);

    // 3D Simmering Clay Tom Saep Pot + Charcoal Trivet + Ladle (หม้อดินต้มแซ่บเดือดปุดๆ ฝั่งขวาเคาน์เตอร์!)
    const tsGroup = new THREE.Group();
    tsGroup.position.copy(TOMSAEP_POS);
    const clayPotMat = new THREE.MeshStandardMaterial({
      map: this.clayTex.map,
      normalMap: this.clayTex.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: '#9c4324',
      roughness: 0.76,
    });
    const tsStove = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.14, 16), darkIronMat);
    tsStove.position.y = 0.07;
    tsStove.castShadow = true;
    tsGroup.add(tsStove);
    const tsEmber = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14),
      new THREE.MeshStandardMaterial({ color: '#451205', emissive: '#ff4810', emissiveIntensity: 2.8, roughness: 0.9 })
    );
    tsEmber.position.y = 0.125;
    tsGroup.add(tsEmber);
    // Rounded terracotta clay pot belly + flared rim
    const tsBody = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), clayPotMat);
    tsBody.scale.set(1.0, 0.78, 1.0);
    tsBody.position.y = 0.255;
    tsBody.castShadow = true;
    tsBody.receiveShadow = true;
    tsGroup.add(tsBody);
    const tsRim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 10, 24), clayPotMat);
    tsRim.rotation.x = Math.PI / 2;
    tsRim.position.y = 0.365;
    tsGroup.add(tsRim);
    // Rich simmering red-orange spicy Tom Saep broth surface with herbs, pork ribs & chilies!
    const tsBroth = new THREE.Mesh(
      new THREE.CircleGeometry(0.175, 20),
      new THREE.MeshStandardMaterial({ color: '#c43b18', emissive: '#591606', emissiveIntensity: 0.45, roughness: 0.14 })
    );
    tsBroth.rotation.x = -Math.PI / 2;
    tsBroth.position.y = 0.355;
    tsGroup.add(tsBroth);
    const ribMat = new THREE.MeshStandardMaterial({ color: '#d4b898', roughness: 0.52 });
    const herbMat = new THREE.MeshStandardMaterial({ color: '#3b7a2c', roughness: 0.46 });
    const chiliMat = new THREE.MeshStandardMaterial({ color: '#d92818', roughness: 0.35 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 0.065 + (i % 2) * 0.04;
      const item = new THREE.Mesh(
        new THREE.SphereGeometry(i % 2 === 0 ? 0.026 : 0.018, 8, 6),
        i % 3 === 0 ? ribMat : i % 3 === 1 ? herbMat : chiliMat
      );
      item.scale.set(1.3, 0.45, 0.9);
      item.position.set(Math.cos(a) * r, 0.362, Math.sin(a) * r);
      tsGroup.add(item);
    }
    // Ladle resting in the simmering Tom Saep pot!
    const tsLadle = new THREE.Group();
    tsLadle.position.set(0.04, 0.38, 0.02);
    const tsHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8), steelMat);
    tsHandle.position.set(0.06, 0.10, 0.04);
    tsHandle.rotation.z = -0.52;
    tsHandle.rotation.x = 0.28;
    tsLadle.add(tsHandle);
    const tsCup = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), steelMat);
    tsCup.position.set(-0.02, -0.02, -0.02);
    tsLadle.add(tsCup);
    this.tomSaepLadleGroup = tsLadle;
    tsGroup.add(tsLadle);
    this.scene.add(tsGroup);
  }

  syncLaabPotVisual(added: string[]): void {
    while (this.laabContentsGroup.children.length > 0) {
      this.laabContentsGroup.remove(this.laabContentsGroup.children[0]);
    }
    if (added.length === 0) return;
    if (added.includes('minced_pork')) {
      const porkMat = new THREE.MeshStandardMaterial({ color: '#9c7258', roughness: 0.65 });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = 0.02 + (i % 3) * 0.045;
        const bit = new THREE.Mesh(new THREE.DodecahedronGeometry(0.026, 0), porkMat);
        bit.position.set(Math.cos(a) * r, 0.015 + (i % 2) * 0.012, Math.sin(a) * r);
        this.laabContentsGroup.add(bit);
      }
    }
    if (added.includes('roasted_rice')) {
      const riceMat = new THREE.MeshStandardMaterial({ color: '#e2c288', roughness: 0.85 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.4;
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 5), riceMat);
        dot.position.set(Math.cos(a) * 0.08, 0.036, Math.sin(a) * 0.08);
        this.laabContentsGroup.add(dot);
      }
    }
    if (added.includes('chili_flakes')) {
      const chMat = new THREE.MeshStandardMaterial({ color: '#c42416', roughness: 0.6 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.2;
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), chMat);
        dot.position.set(Math.cos(a) * 0.065, 0.038, Math.sin(a) * 0.065);
        this.laabContentsGroup.add(dot);
      }
    }
    if (added.includes('mint_herbs')) {
      const mintMat = new THREE.MeshStandardMaterial({ color: '#38852c', roughness: 0.48 });
      const shallotMat = new THREE.MeshStandardMaterial({ color: '#b55c78', roughness: 0.45 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), i % 3 === 0 ? shallotMat : mintMat);
        leaf.scale.set(1.4, 0.3, 0.9);
        leaf.position.set(Math.cos(a) * 0.075, 0.044, Math.sin(a) * 0.075);
        this.laabContentsGroup.add(leaf);
      }
    }
  }

  triggerLaabToss(): void {
    this.laabTossAnim = 1.0;
    this.cameraShake = 0.025;
  }

  triggerTomSaepLadle(): void {
    this.tomSaepDipAnim = 1.0;
    this.spawnTableSteam(TOMSAEP_POS.clone().add(new THREE.Vector3(0, -0.45, 0)));
  }

  syncHeldDishesVisual(held: { dishId: DishId }[]): void {
    this.heldDishSlots.forEach((slot, i) => {
      while (slot.children.length > 0) slot.remove(slot.children[0]);
      if (held[i]) {
        slot.add(this.createDishMesh(held[i].dishId));
      }
    });
  }

  private setupMortarStation(gltfRoot: THREE.Group): void {
    this.enableShadows(gltfRoot, true, true);
    const mortar = gltfRoot.getObjectByName('HeroMortar');
    const pestle = gltfRoot.getObjectByName('HeroPestle');
    const block = gltfRoot.getObjectByName('ChoppingBlock');
    const blade = gltfRoot.getObjectByName('CleaverBlade');
    const handle = gltfRoot.getObjectByName('CleaverHandle');

    const group = new THREE.Group();
    group.position.copy(MORTAR_POS);
    if (mortar) {
      mortar.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          (c as THREE.Mesh).material = new THREE.MeshStandardMaterial({
            map: this.clayTex.map,
            bumpMap: this.clayTex.bumpMap,
            bumpScale: 0.025,
            roughness: 0.72,
          });
        }
      });
      this.mortarObjRef = mortar;
      mortar.position.set(0, 0, 0);
      group.add(mortar);
    }
    if (pestle) {
      this.pestleGroup = pestle;
      this.pestleBasePos.copy(pestle.position);
      this.pestleBaseRot.copy(pestle.rotation);
      group.add(pestle);
    }
    if (block) {
      block.position.set(-0.84, 0, -0.08);
      group.add(block);
    }
    if (blade) {
      blade.position.set(-0.80, 0.064, -0.06);
      group.add(blade);
    }
    if (handle) {
      handle.position.set(-0.91, 0.064, -0.01);
      group.add(handle);
    }
    this.scene.add(group);
  }

  private setupCharcoalGrill(gltfRoot: THREE.Group): void {
    this.enableShadows(gltfRoot, true, true);
    const templateStick = gltfRoot.getObjectByName('GrillSkewerStick');
    if (templateStick) {
      templateStick.parent?.remove(templateStick);
    }
    gltfRoot.position.copy(GRILL_POS);
    gltfRoot.scale.setScalar(1.06);
    this.scene.add(gltfRoot);

    // Glowing animated emissive charcoal ember bed inside the brazier!
    this.emberBedMat = new THREE.MeshStandardMaterial({
      color: '#3a140a',
      emissive: '#ff4a14',
      emissiveIntensity: 3.4,
      roughness: 0.9,
    });
    const emberDisc = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), this.emberBedMat);
    emberDisc.rotation.x = -Math.PI / 2;
    emberDisc.position.set(GRILL_POS.x, GRILL_POS.y + 0.34, GRILL_POS.z);
    this.scene.add(emberDisc);

    // Build 4 animated skewer slots resting neatly on the grill grate
    const slotOffsets = [-0.18, -0.06, 0.06, 0.18];
    const stickMat = new THREE.MeshStandardMaterial({ color: '#c8a56e', roughness: 0.78 });
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.position.set(GRILL_POS.x + slotOffsets[i], GRILL_POS.y + 0.425, GRILL_POS.z);
      g.rotation.y = 0.08 * (i - 1.5);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.004, 0.42, 6), stickMat);
      stick.rotation.x = Math.PI / 2;
      stick.castShadow = true;
      g.add(stick);

      const meatMat = new THREE.MeshStandardMaterial({
        color: '#e6b8a2',
        roughness: 0.45,
        metalness: 0.04,
      });
      const meat = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.12, 6, 12), meatMat);
      meat.rotation.x = Math.PI / 2;
      meat.scale.set(1.25, 1.0, 0.68);
      meat.position.z = -0.04;
      meat.castShadow = true;
      g.add(meat);

      g.visible = false;
      this.scene.add(g);
      this.skewerVisuals.push({ group: g, meatMat, slotIndex: i });
    }
  }

  private setupSteamerSet(gltfRoot: THREE.Group): void {
    this.enableShadows(gltfRoot, true, true);
    const huat = gltfRoot.getObjectByName('BambooHuat');
    if (huat && (huat as THREE.Mesh).isMesh) {
      (huat as THREE.Mesh).material = new THREE.MeshStandardMaterial({
        map: this.bambooTex.map,
        bumpMap: this.bambooTex.bumpMap,
        bumpScale: 0.035,
        roughness: 0.76,
      });
    }
    const katip = gltfRoot.getObjectByName('KatipBase');
    if (katip && (katip as THREE.Mesh).isMesh) {
      (katip as THREE.Mesh).material = new THREE.MeshStandardMaterial({
        map: this.bambooTex.map,
        bumpMap: this.bambooTex.bumpMap,
        bumpScale: 0.03,
        roughness: 0.72,
      });
    }
    gltfRoot.position.copy(STEAMER_POS);
    gltfRoot.scale.setScalar(1.06);
    this.scene.add(gltfRoot);
  }

  private setupDiningTables(gltfRoot: THREE.Group): void {
    this.enableShadows(gltfRoot, true, true);
    for (let i = 0; i < TABLE_POSITIONS.length; i++) {
      const clone = gltfRoot.clone(true);
      const clothTex = createPhaKhaoMaTextures(i);
      const runner = clone.getObjectByName('TableRunner');
      if (runner && (runner as THREE.Mesh).isMesh) {
        (runner as THREE.Mesh).material = new THREE.MeshStandardMaterial({
          map: clothTex.map,
          bumpMap: clothTex.bumpMap,
          bumpScale: 0.03,
          roughness: 0.9,
        });
      }
      clone.traverse((c) => {
        if ((c as THREE.Mesh).isMesh && c.name.startsWith('TablePlank')) {
          (c as THREE.Mesh).material = new THREE.MeshStandardMaterial({
            map: this.woodTex.map,
            bumpMap: this.woodTex.bumpMap,
            bumpScale: 0.025,
            roughness: 0.62,
          });
        }
      });

      const group = new THREE.Group();
      group.position.copy(TABLE_POSITIONS[i]);
      group.add(clone);

      // Tiny ceramic condiment caddy in center
      const caddy = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.09, 0.04, 14),
        new THREE.MeshStandardMaterial({ color: '#5c4028', roughness: 0.6 })
      );
      caddy.position.set(0.55, 0.74, 0);
      group.add(caddy);

      const dishGroup = new THREE.Group();
      dishGroup.position.set(0, 0.73, 0);
      group.add(dishGroup);

      const dirtyGroup = new THREE.Group();
      dirtyGroup.position.set(0, 0.73, 0);
      dirtyGroup.visible = false;
      const dirtyPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.11, 0.025, 18),
        new THREE.MeshStandardMaterial({ color: '#c8bfb0', roughness: 0.45 })
      );
      dirtyPlate.castShadow = true;
      dirtyGroup.add(dirtyPlate);
      group.add(dirtyGroup);

      const unlocked = i < 2;
      group.visible = unlocked;
      this.scene.add(group);

      this.tableVisuals.push({
        group,
        unlocked,
        dishGroup,
        dirtyGroup,
        seatPositions: [
          new THREE.Vector3(TABLE_POSITIONS[i].x - 0.34, DECK_Y, TABLE_POSITIONS[i].z + 0.66),
          new THREE.Vector3(TABLE_POSITIONS[i].x + 0.34, DECK_Y, TABLE_POSITIONS[i].z + 0.66),
        ],
      });
    }
  }

  private setupBananaTrees(gltfRoot: THREE.Group): void {
    this.enableShadows(gltfRoot, true, true);
    gltfRoot.traverse((c) => {
      if ((c as THREE.Mesh).isMesh && c.name.startsWith('BananaLeaf')) {
        (c as THREE.Mesh).material = new THREE.MeshStandardMaterial({
          map: this.leafTex.map,
          bumpMap: this.leafTex.bumpMap,
          bumpScale: 0.025,
          roughness: 0.42,
          side: THREE.DoubleSide,
        });
      }
    });

    const spots: [number, number, number, number][] = [
      [-6.8, -3.2, 1.25, 0.4],
      [-7.4, 1.8, 1.05, 1.9],
      [6.9, -2.8, 1.18, 2.7],
      [7.2, 2.1, 1.08, 0.8],
      [-4.6, -5.8, 1.38, 1.2],
      [4.2, -6.2, 1.32, 3.1],
      [0.4, -7.4, 1.48, 0.2],
    ];
    for (const [x, z, s, rot] of spots) {
      const tree = gltfRoot.clone(true);
      tree.position.set(x, 0, z);
      tree.scale.setScalar(s);
      tree.rotation.y = rot;
      tree.traverse((c) => {
        if (c.name.startsWith('BananaLeaf')) {
          this.bananaLeaves.push(c);
        }
      });
      this.scene.add(tree);
    }
  }

  private setupClayJars(gltfRoot: THREE.Group): void {
    this.enableShadows(gltfRoot, true, true);
    const jar = gltfRoot.getObjectByName('PlaRaJar');
    const lid = gltfRoot.getObjectByName('PlaRaLid');
    const pot = gltfRoot.getObjectByName('TerracottaPlanter');

    if (jar) {
      const jarGroup = new THREE.Group();
      jarGroup.add(jar.clone(true));
      if (lid) jarGroup.add(lid.clone(true));
      // Place authentic fermented pla-ra jars beside kitchen wall corners
      const j1 = jarGroup.clone(true);
      j1.position.set(-4.15, DECK_Y, -2.45);
      j1.scale.setScalar(1.05);
      this.scene.add(j1);

      const j2 = jarGroup.clone(true);
      j2.position.set(4.15, DECK_Y, -2.5);
      j2.scale.setScalar(0.92);
      this.scene.add(j2);
    }

    if (pot) {
      const herbSpots: [number, number][] = [
        [-4.55, 3.65],
        [4.55, 3.65],
        [-1.65, 4.02],
        [1.65, 4.02],
      ];
      const soilMat = new THREE.MeshStandardMaterial({ color: '#2b1d12', roughness: 0.96 });
      const leafMat = new THREE.MeshStandardMaterial({ color: '#3b6d2e', roughness: 0.46, side: THREE.DoubleSide });
      for (const [x, z] of herbSpots) {
        const p = pot.clone(true);
        // Zero local X offset then move cleanly to target (x, DECK_Y, z) and measure exact Box3 center!
        p.position.set(0, 0, 0);
        p.scale.setScalar(0.95);
        p.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(p);
        const rawCenter = rawBox.getCenter(new THREE.Vector3());
        p.position.set(x - rawCenter.x, DECK_Y - rawBox.min.y, z - rawCenter.z);
        this.scene.add(p);

        // Dark soil disc right inside the pot rim
        const soil = new THREE.Mesh(new THREE.CircleGeometry(0.175, 20), soilMat);
        soil.rotation.x = -Math.PI / 2;
        soil.position.set(x, DECK_Y + 0.285, z);
        this.scene.add(soil);

        // Lush arching pandan/herb blades growing cleanly out of pot soil!
        for (let b = 0; b < 9; b++) {
          const ang = (b / 9) * Math.PI * 2 + (x * 0.3);
          const tilt = 0.35 + (b % 3) * 0.14;
          const h = 0.42 + (b % 2) * 0.12;
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.036, h, 4), leafMat);
          blade.scale.set(1.0, 1.0, 0.22);
          blade.position.set(x + Math.cos(ang) * 0.055, DECK_Y + 0.28 + h * 0.38, z + Math.sin(ang) * 0.055);
          blade.rotation.set(Math.sin(ang) * tilt, -ang, -Math.cos(ang) * tilt);
          blade.castShadow = true;
          this.scene.add(blade);
        }
      }
    }
  }

  /** Real 3D ceramic bowls around the mortar holding each clickable ingredient */
  private buildIngredientBowls(): void {
    const bowlGeo = new THREE.CylinderGeometry(0.085, 0.056, 0.052, 22);
    const bowlMat = new THREE.MeshStandardMaterial({ color: '#9eb09a', roughness: 0.34, metalness: 0.05 });
    const ringGeo = new THREE.RingGeometry(0.088, 0.106, 24);
    ringGeo.rotateX(-Math.PI / 2);

    for (const ing of INGREDIENTS) {
      const g = new THREE.Group();
      const bx = MORTAR_POS.x + ing.bowlOffset[0];
      const bz = MORTAR_POS.z + ing.bowlOffset[1];
      g.position.set(bx, COUNTER_TOP_Y, bz);

      const bowl = new THREE.Mesh(bowlGeo, bowlMat);
      bowl.position.y = 0.026;
      bowl.castShadow = true;
      bowl.receiveShadow = true;
      bowl.userData.ingredientId = ing.id;
      g.add(bowl);

      // Visible colorful ingredient mound inside bowl
      const fillMat = new THREE.MeshStandardMaterial({ color: ing.color, roughness: 0.56 });
      const mound = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 10), fillMat);
      mound.scale.set(1.0, 0.48, 1.0);
      mound.position.y = 0.044;
      mound.userData.ingredientId = ing.id;
      g.add(mound);

      // Subtle brass hover highlight ring
      const hMat = new THREE.MeshBasicMaterial({ color: '#f0c476', transparent: true, opacity: 0.0, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(ringGeo, hMat);
      ring.position.y = 0.004;
      g.add(ring);

      this.scene.add(g);
      this.ingredientBowls.set(ing.id, { group: g, basePos: g.position.clone(), highlight: ring });
    }
  }

  private buildIsanScenicWorld(): void {
    // 1. Lush Emerald Isan Rice Paddies with Custom GLSL Water Shader + GPU Instanced Wind-Sway Foliage!
    const bundMat = new THREE.MeshStandardMaterial({ color: '#5c462e', roughness: 0.94 });
    this.waterMat = createWaterShaderMaterial();

    const paddies: [number, number, number, number][] = [
      [-14.5, -12.5, 16, 12],
      [2.5, -13.5, 16, 12],
      [19.5, -15.5, 15, 10],
    ];
    for (const [px, pz, pw, pd] of paddies) {
      // Animated GLSL ripple & Fresnel sky-reflecting paddy water sheet
      const water = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.5, pd - 0.5, 18, 14), this.waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(px, 0.03, pz);
      this.scene.add(water);

      // Earthen irrigation bunds (คันนา)
      for (const bz of [-pd / 2, pd / 2]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.24, 0.48), bundMat);
        b.position.set(px, 0.12, pz + bz);
        b.receiveShadow = true;
        b.castShadow = true;
        this.scene.add(b);
      }
      for (const bx of [-pw / 2, pw / 2]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.24, pd), bundMat);
        b.position.set(px + bx, 0.12, pz);
        b.receiveShadow = true;
        b.castShadow = true;
        this.scene.add(b);
      }
    }

    // GPU Instanced Rice Stalks (~1,600) + Wild Grass & Pond Reeds (~540) with wind-sway vertex shader!
    this.foliageHandle = buildInstancedFoliage(paddies);
    this.scene.add(this.foliageHandle.riceMesh);
    this.scene.add(this.foliageHandle.grassMesh);

    // 2. Tranquil Lotus Pond (สระบัว) with Custom GLSL Water Shader + Procedural Multi-Petal Lotus Flowers!
    const pondWater = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), this.waterMat);
    pondWater.rotation.x = -Math.PI / 2;
    pondWater.position.set(9.2, 0.04, 2.2);
    this.scene.add(pondWater);
    const pondRim = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.16, 8, 32), bundMat);
    pondRim.rotation.x = Math.PI / 2;
    pondRim.position.set(9.2, 0.06, 2.2);
    pondRim.receiveShadow = true;
    this.scene.add(pondRim);
    const padMat = new THREE.MeshStandardMaterial({ color: '#397334', roughness: 0.58 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const rr = 0.62 + (i % 3) * 0.52;
      const lx = 9.2 + Math.cos(a) * rr;
      const lz = 2.2 + Math.sin(a) * rr;
      // Notched lily pad disc
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 16, 1, false, 0, Math.PI * 1.84), padMat);
      pad.position.set(lx, 0.052, lz);
      pad.rotation.y = a;
      this.scene.add(pad);
      if (i % 2 === 0) {
        const flower = buildProceduralLotusFlower();
        flower.position.set(lx, 0.06, lz);
        flower.rotation.y = a;
        this.scene.add(flower);
      }
    }

    // 3. Colorful Thai Temple-Fair Triangle Bunting Flags (ธงราวงานวัด) across upper veranda!
    const flagColors = ['#d9452d', '#e8b339', '#3b8c52', '#2d76a8', '#e67e22', '#f0e6d2'];
    const flagGeo = new THREE.ConeGeometry(0.12, 0.24, 3);
    flagGeo.rotateX(Math.PI);
    const wireSpan = [
      [new THREE.Vector3(-4.9, DECK_Y + 3.45, 3.92), new THREE.Vector3(4.9, DECK_Y + 3.45, 3.92), 20],
      [new THREE.Vector3(-4.9, DECK_Y + 3.60, -0.78), new THREE.Vector3(4.9, DECK_Y + 3.60, -0.78), 20],
    ] as [THREE.Vector3, THREE.Vector3, number][];
    for (const [p0, p1, count] of wireSpan) {
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const pos = new THREE.Vector3().lerpVectors(p0, p1, t);
        pos.y -= Math.sin(t * Math.PI) * 0.34;
        const flag = new THREE.Mesh(
          flagGeo,
          new THREE.MeshStandardMaterial({ color: flagColors[i % flagColors.length], roughness: 0.72, side: THREE.DoubleSide })
        );
        flag.position.copy(pos);
        flag.scale.set(1.0, 1.0, 0.18);
        this.scene.add(flag);
      }
    }

    // 4. Custom GLSL Volumetric Light Shafts: 3 Pendant Cones over Kitchen + 2 Slanted Golden-Hour Sunbeams!
    const pendantGeo = new THREE.CylinderGeometry(0.16, 1.32, 2.35, 24, 1, true);
    for (const px of [-2.35, 0, 2.35]) {
      const pMat = createVolumetricLightMaterial('#ffcf86', px === 0 ? 0.14 : 0.085);
      this.pendantBeamMats.push(pMat);
      const cone = new THREE.Mesh(pendantGeo, pMat);
      cone.position.set(px, DECK_Y + 1.40, -2.10);
      this.scene.add(cone);
    }

    const sunShaftGeo = new THREE.CylinderGeometry(0.45, 1.85, 6.2, 20, 1, true);
    for (const sx of [-2.6, 1.8]) {
      const sMat = createVolumetricLightMaterial('#ffdfa6', 0.075);
      this.sunBeamMats.push(sMat);
      const shaft = new THREE.Mesh(sunShaftGeo, sMat);
      shaft.position.set(sx, DECK_Y + 2.45, 0.9);
      shaft.rotation.set(0.32, 0.18, -0.46);
      this.scene.add(shaft);
    }

    // 5. Walkable Backyard Herb Garden (สวนครัวหลังร้าน — พริก มะนาว มะละกอ) at GARDEN_POS!
    const bedWoodMat = new THREE.MeshStandardMaterial({ color: '#5c3c22', roughness: 0.82 });
    const soilMat = new THREE.MeshStandardMaterial({ color: '#332217', roughness: 0.96 });
    const gx = GARDEN_POS.x;
    const gz = GARDEN_POS.z;
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.34, 1.35), bedWoodMat);
    bedFrame.position.set(gx, 0.17, gz);
    bedFrame.castShadow = true;
    bedFrame.receiveShadow = true;
    this.scene.add(bedFrame);
    const bedSoil = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.06, 1.18), soilMat);
    bedSoil.position.set(gx, 0.33, gz);
    bedSoil.receiveShadow = true;
    this.scene.add(bedSoil);

    const bushMat = new THREE.MeshStandardMaterial({ color: '#3e732d', roughness: 0.78 });
    const chiliMat = new THREE.MeshStandardMaterial({ color: '#d42c1c', roughness: 0.38, emissive: '#590d06', emissiveIntensity: 0.25 });
    const limeMat = new THREE.MeshStandardMaterial({ color: '#7db82e', roughness: 0.42 });
    this.gardenFruitsGroup.position.set(gx, 0.36, gz);
    for (let i = 0; i < 6; i++) {
      const bx = -0.68 + (i % 3) * 0.68;
      const bz = i < 3 ? -0.28 : 0.28;
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), bushMat);
      bush.scale.set(1.1, 0.9, 1.1);
      bush.position.set(gx + bx, 0.50, gz + bz);
      bush.castShadow = true;
      this.scene.add(bush);
      // Harvestable ripe chilies & limes that vanish when harvested and regrow next day!
      for (let f = 0; f < 4; f++) {
        const a = (f / 4) * Math.PI * 2 + i;
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.042, 8, 8),
          i % 2 === 0 ? chiliMat : limeMat
        );
        fruit.scale.set(i % 2 === 0 ? 0.65 : 1.0, i % 2 === 0 ? 1.55 : 1.0, 0.8);
        fruit.position.set(bx + Math.cos(a) * 0.16, 0.24 + (f % 2) * 0.08, bz + Math.sin(a) * 0.16);
        this.gardenFruitsGroup.add(fruit);
      }
    }
    this.scene.add(this.gardenFruitsGroup);

    // 6. Tropical Rain Particle System (toggled dynamically during rainy evening weather!)
    const rainCount = 460;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 32;
      rainPos[i * 3 + 1] = Math.random() * 14;
      rainPos[i * 3 + 2] = -6 + Math.random() * 32;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({
      color: '#cfe3f5',
      size: 0.12,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  }

  private setupRadioUnit(gltfRoot: THREE.Group): void {
    this.enableShadows(gltfRoot, true, true);
    gltfRoot.position.copy(RADIO_POS);
    // Rotate Math.PI so Blender +Y front bezel/speaker/glowing dial faces +Z (toward player & camera!)
    gltfRoot.rotation.y = Math.PI - 0.24;
    gltfRoot.scale.setScalar(1.08);
    gltfRoot.traverse((c) => {
      if (c.name === 'RadioSpeakerCone') this.radioSpeakerCone = c;
      if (c.name === 'RadioDialLED' && (c as THREE.Mesh).isMesh) {
        this.radioDialMat = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
        this.radioDialMat.emissiveIntensity = 0.25;
      }
    });
    this.scene.add(gltfRoot);
  }

  private buildGuidingBeacon(): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 32),
      new THREE.MeshBasicMaterial({
        color: '#f5be58',
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    this.guidingBeacon.add(ring);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.34, 4),
      new THREE.MeshBasicMaterial({ color: '#ffcf6e', transparent: true, opacity: 0.92 })
    );
    arrow.rotation.x = Math.PI;
    arrow.position.y = 0.85;
    arrow.name = 'BeaconArrow';
    this.guidingBeacon.add(arrow);
    this.guidingBeacon.visible = false;
    this.scene.add(this.guidingBeacon);
  }

  setRadioPlaying(playing: boolean): void {
    this.radioPlaying = playing;
    if (this.radioDialMat) {
      this.radioDialMat.emissiveIntensity = playing ? 3.2 : 0.2;
    }
  }

  setObjectiveBeacon(pos: [number, number, number] | null): void {
    if (!pos) {
      this.guidingBeacon.visible = false;
      return;
    }
    this.guidingBeacon.visible = true;
    this.guidingBeacon.position.set(pos[0], pos[1] + 0.04, pos[2]);
  }

  setGardenReady(ready: boolean): void {
    this.gardenFruitsGroup.visible = ready;
  }

  setRainWeather(active: boolean): void {
    this.rainActive = active;
    if (this.rainPoints) this.rainPoints.visible = active;
  }

  private buildSkyLanterns(): void {
    const lanternMat = new THREE.MeshStandardMaterial({
      color: '#ffdf9e',
      emissive: '#ff8c24',
      emissiveIntensity: 3.4,
      roughness: 0.35,
      transparent: true,
      opacity: 0.92,
    });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#4a2a12', roughness: 0.8 });
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.56, 10), lanternMat);
      g.add(body);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 12), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.28;
      g.add(rim);
      const bx = -38 + (i * 3.7) % 76 + (Math.sin(i * 4.1) * 4);
      const bz = -24 + (i % 4) * 5.5;
      g.position.set(bx, 3.0 + (i % 7) * 2.8, bz);
      this.scene.add(g);
      this.skyLanterns.push({
        group: g,
        baseX: bx,
        baseZ: bz,
        speed: 0.45 + (i % 5) * 0.14,
        phase: i * 1.3,
      });
    }
  }

  private setupRivalChef(): void {
    if (!this.characterTemplate) return;
    const rival = this.createCharacter('#1e1d20', '#b8251e', '#1a1614', true, {
      hair: 'bandana',
      showApron: true,
      skinColor: '#d4a37c',
      pantsColor: '#1a1b1f',
      mustache: true,
      heightScale: 1.04,
      sashVariant: 2,
    });
    rival.pos.set(0.82, DECK_Y, -2.92);
    rival.root.position.copy(rival.pos);
    rival.root.rotation.y = -0.35;
    rival.root.visible = false;
    this.scene.add(rival.root);
    this.rivalChefRig = rival;
  }

  setRivalDuelVisible(visible: boolean): void {
    if (this.rivalChefRig) this.rivalChefRig.root.visible = visible;
  }

  spawnExhaustPuff(pos: THREE.Vector3): void {
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: '#dcd6ce',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.setScalar(0.18);
    sp.position.set(pos.x, pos.y + 0.34, pos.z);
    this.scene.add(sp);
    this.particles.push({
      sprite: sp,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.55, (Math.random() - 0.5) * 0.3),
      life: 0,
      maxLife: 0.55,
      grow: 0.45,
      kind: 'smoke',
    });
  }

  private setupFamilyMembers(): void {
    if (!this.characterTemplate) return;
    // 1. พ่อ (Father) resting near his recovery bed in the back-left corner of home
    const dad = this.createCharacter('#e4dcd0', '#634832', '#75726e', false, {
      hair: 'short',
      showApron: false,
      skinColor: '#c99770',
      pantsColor: '#2d2620',
      glasses: true,
      mustache: true,
      scarf: true,
      faceScale: [1.06, 0.96, 1.03],
      heightScale: 1.0,
    });
    dad.pos.set(-17.85, HOME_FLOOR_Y, -2.55);
    dad.root.position.copy(dad.pos);
    dad.root.rotation.y = 0.65;
    this.scene.add(dad.root);
    this.homeFatherRig = dad;

    // 2. แม่คำ (Mother) preparing dinner near the home dining table & kitchen
    const mom = this.createCharacter('#a64d5c', '#d8b98a', '#261d1a', false, {
      hair: 'bun',
      showApron: true,
      skinColor: '#d9ad86',
      pantsColor: '#3a2c38',
      sashVariant: 2,
      faceScale: [0.97, 0.98, 0.98],
      heightScale: 0.95,
    });
    mom.pos.set(-14.65, HOME_FLOOR_Y, -3.12);
    mom.root.position.copy(mom.pos);
    mom.root.rotation.y = 0.25;
    this.scene.add(mom.root);
    this.motherRig = mom;

    // 3. น้องต้นข้าว (Younger sibling) studying at the study desk in front-left corner
    const sib = this.createCharacter('#4f86b8', '#e6c278', '#1d1816', false, {
      hair: 'bob',
      showApron: false,
      skinColor: '#e0b792',
      pantsColor: '#243045',
      bag: false,
      faceScale: [0.94, 0.96, 0.95],
      heightScale: 0.80,
    });
    sib.pos.set(-19.05, HOME_FLOOR_Y, 0.92);
    sib.root.position.copy(sib.pos);
    sib.root.rotation.y = -1.15;
    this.scene.add(sib.root);
    this.siblingRig = sib;
  }

  pickHomeAction(raycaster: THREE.Raycaster): 'fishing' | 'father_care' | 'family_meal' | null {
    const hits = raycaster.intersectObjects([
      this.familyHome.pondHitbox,
      this.familyHome.bedHitbox,
      this.familyHome.diningHitbox,
    ]);
    if (hits.length > 0) {
      return (hits[0].object.userData.homeAction as 'fishing' | 'father_care' | 'family_meal') ?? null;
    }
    return null;
  }

  spawnFatherNPC(): void {
    if (this.fatherRig || !this.characterTemplate) return;
    const dad = this.createCharacter('#e4dcd0', '#634832', '#75726e', false, {
      hair: 'short',
      showApron: false,
      skinColor: '#c99770',
      pantsColor: '#2d2620',
      glasses: true,
      mustache: true,
      scarf: true,
      faceScale: [1.06, 0.96, 1.03],
      heightScale: 1.0,
    });
    dad.pos.set(4.15, DECK_Y, 3.15);
    dad.root.position.copy(dad.pos);
    dad.root.rotation.y = -0.55;
    this.scene.add(dad.root);
    this.fatherRig = dad;
  }

  launchFireworks(bursts = 3): void {
    const palette = ['#ffd452', '#ff5442', '#52e88a', '#64c8ff', '#ff8ae2'];
    for (let b = 0; b < bursts; b++) {
      const cx = (Math.random() - 0.5) * 32;
      const cy = 9.5 + Math.random() * 6.5;
      const cz = -12 - Math.random() * 14;
      const col = palette[(b + Math.floor(Math.random() * palette.length)) % palette.length];
      const sparks = 22;
      for (let i = 0; i < sparks; i++) {
        const mat = new THREE.SpriteMaterial({
          map: this.glowTex,
          color: i % 3 === 0 ? '#fff6d6' : col,
          transparent: true,
          opacity: 1.0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const sp = new THREE.Sprite(mat);
        sp.scale.setScalar(0.42 + Math.random() * 0.25);
        sp.position.set(cx, cy, cz);
        this.scene.add(sp);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 2.8 + Math.random() * 3.8;
        this.particles.push({
          sprite: sp,
          vel: new THREE.Vector3(
            Math.sin(phi) * Math.cos(theta) * speed,
            Math.cos(phi) * speed + 1.4,
            Math.sin(phi) * Math.sin(theta) * speed
          ),
          life: -b * 0.22,
          maxLife: 1.15 + Math.random() * 0.45,
          grow: -0.22,
          kind: 'ember',
        });
      }
    }
  }

  spawnCoinBurst(pos: THREE.Vector3, count = 10): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: i % 2 === 0 ? '#ffd859' : '#fff0a6',
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.setScalar(0.18 + Math.random() * 0.12);
      sp.position.set(pos.x, pos.y + 0.9, pos.z);
      this.scene.add(sp);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 0.8 + Math.random() * 1.1;
      this.particles.push({
        sprite: sp,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 1.9 + Math.random() * 1.1, Math.sin(ang) * spd),
        life: 0,
        maxLife: 0.65 + Math.random() * 0.25,
        grow: -0.12,
        kind: 'ember',
      });
    }
  }

  spawnTableSteam(pos: THREE.Vector3): void {
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: '#f5efe6',
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.setScalar(0.14);
    sp.position.set(pos.x + (Math.random() - 0.5) * 0.16, pos.y + 0.85, pos.z + (Math.random() - 0.5) * 0.16);
    this.scene.add(sp);
    this.particles.push({
      sprite: sp,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.06, 0.42, 0),
      life: 0,
      maxLife: 1.3,
      grow: 0.22,
      kind: 'steam',
    });
  }

  private buildStationHitboxes(): THREE.Object3D {
    const mk = (
      kind: 'mortar' | 'grill' | 'steamer' | 'radio' | 'garden' | 'hold' | 'trash' | 'laab' | 'tomsaep',
      pos: THREE.Vector3,
      size: [number, number, number]
    ) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(...size),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      m.position.set(pos.x, pos.y + size[1] / 2, pos.z);
      m.userData.station = kind;
      this.scene.add(m);
      this.stationHitboxes.push({ kind, mesh: m });
      return m;
    };
    const mortarHit = mk('mortar', MORTAR_POS, [0.55, 0.52, 0.55]);
    mk('grill', GRILL_POS, [0.85, 0.72, 0.85]);
    mk('laab', LAAB_POS, [0.68, 0.58, 0.68]);
    mk('steamer', STEAMER_POS, [0.78, 0.72, 0.78]);
    mk('tomsaep', TOMSAEP_POS, [0.68, 0.68, 0.68]);
    mk('radio', RADIO_POS, [0.52, 0.48, 0.42]);
    mk('hold', HOLD_POS, [0.82, 0.45, 0.48]);
    mk('trash', TRASH_POS, [0.52, 0.68, 0.52]);
    mk('garden', GARDEN_POS, [2.2, 0.95, 1.5]);
    return mortarHit;
  }

  private buildAtmosphericParticles(): void {
    // Soft sunbeam dust motes drifting across veranda
    const dustCount = 90;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 12;
      dustPos[i * 3 + 1] = 0.6 + Math.random() * 3.4;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 9;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: '#ffe3b0',
      size: 0.08,
      map: this.glowTex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustMotes = new THREE.Points(dustGeo, this.dustMat);
    this.scene.add(this.dustMotes);

    // Warm golden dusk fireflies hovering around banana trees
    const ffCount = 36;
    const ffPos = new Float32Array(ffCount * 3);
    for (let i = 0; i < ffCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 5.4 + Math.random() * 4.5;
      ffPos[i * 3] = Math.cos(ang) * rad;
      ffPos[i * 3 + 1] = 0.7 + Math.random() * 2.5;
      ffPos[i * 3 + 2] = Math.sin(ang) * rad;
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: '#ffd86e',
      size: 0.16,
      map: this.glowTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflies = new THREE.Points(ffGeo, this.fireflyMat);
    this.scene.add(this.fireflies);
  }

  /** Replace placeholder bowls with real sculpted Blender 5.3 ingredients */
  private upgradeIngredientBowlsWithBlenderMeshes(): void {
    if (!this.ingredientsTemplate) return;
    this.enableShadows(this.ingredientsTemplate, true, true);

    const pieceLookup: Partial<Record<IngredientId, string>> = {
      papaya: 'PapayaShred_0',
      chili: 'ChiliPod_0',
      garlic: 'GarlicClove_0',
      tomato: 'TomatoHalf_0',
      longbean: 'BeanSeg_0',
      lime: 'LimeWedge_0',
      peanut: 'Peanut_0',
      crab: 'Crab_0',
    };
    for (const [id, name] of Object.entries(pieceLookup)) {
      const obj = this.ingredientsTemplate.getObjectByName(name!);
      if (obj) {
        this.ingredientPieceCache.set(id as IngredientId, obj.clone(true));
      }
    }

    for (const ing of INGREDIENTS) {
      const entry = this.ingredientBowls.get(ing.id);
      const src = this.ingredientsTemplate.getObjectByName(`Ing_${ing.id}`);
      if (!entry || !src) continue;

      // Keep highlight ring, clear old primitive bowl/sphere
      const keep = entry.highlight;
      while (entry.group.children.length > 0) {
        entry.group.remove(entry.group.children[0]);
      }
      const clone = src.clone(true);
      clone.position.set(0, 0, 0);
      clone.scale.setScalar(1.14);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          child.userData.ingredientId = ing.id;
        }
      });
      entry.group.add(clone);
      entry.group.add(keep);
    }
  }

  private upgradeChefWithBlenderModel(): void {
    if (!this.characterTemplate) return;
    const oldPos = this.chef.pos.clone();
    const oldFacing = this.chef.facing;
    const rebuilt = this.createCharacter('#f5ede0', '#9f3624', '#1b1411', true, {
      hair: 'short',
      showApron: true,
      skinColor: '#d9ab84',
      pantsColor: '#23272e',
      heightScale: 1.01,
      sashVariant: 0,
    });
    // Swap entire rigBody (keeps GLB scale + CharBody height intact!) while preserving `this.chef` reference
    while (this.chef.root.children.length > 0) {
      this.chef.root.remove(this.chef.root.children[0]);
    }
    while (rebuilt.root.children.length > 0) {
      this.chef.root.add(rebuilt.root.children[0]);
    }
    this.chef.body = rebuilt.body;
    this.chef.leftArm = rebuilt.leftArm;
    this.chef.rightArm = rebuilt.rightArm;
    this.chef.leftLeg = rebuilt.leftLeg;
    this.chef.rightLeg = rebuilt.rightLeg;
    this.chef.tray = rebuilt.tray;
    this.chef.traySlots = rebuilt.traySlots;
    this.chef.baseBodyY = rebuilt.baseBodyY;
    this.chef.pos.copy(oldPos);
    this.chef.facing = oldFacing;
    this.chef.root.position.copy(oldPos);
    this.chef.root.rotation.y = oldFacing;
  }

  /** Build stylized-realistic sculpted character from Blender 5.3 GLB (with fallback placeholder before load) */
  createCharacter(
    shirtColor: string,
    apronOrAccent: string,
    hairColor: string,
    isChef = false,
    opts?: CharacterStyleOptions
  ): CharacterRig {
    const root = new THREE.Group();

    // If GLB template is ready, build real sculpted anatomical human!
    if (this.characterTemplate) {
      const clone = this.characterTemplate.clone(true);
      const scale = opts?.heightScale ?? (isChef ? 1.01 : 0.96 + Math.random() * 0.08);
      clone.scale.setScalar(scale);

      const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.78 });
      const skinMat = new THREE.MeshStandardMaterial({ color: opts?.skinColor ?? '#d9ab84', roughness: 0.54 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: opts?.pantsColor ?? '#282524', roughness: 0.86 });
      const apronMat = new THREE.MeshStandardMaterial({ color: apronOrAccent, roughness: 0.82 });
      const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.44 });
      const hatMat = opts?.hatColor ? new THREE.MeshStandardMaterial({ color: opts.hatColor, roughness: 0.68 }) : null;
      const pha = this.phaTextures[(opts?.sashVariant ?? (isChef ? 0 : 1)) % this.phaTextures.length];
      const sashMat = new THREE.MeshStandardMaterial({
        map: pha.map,
        bumpMap: pha.bumpMap,
        bumpScale: 0.025,
        roughness: 0.86,
      });

      const hairMode = opts?.hair ?? (isChef ? 'short' : 'short');
      const showApron = opts?.showApron ?? isChef;

      if (opts?.faceScale) {
        const headGrp = clone.getObjectByName('HeadGroup');
        if (headGrp) headGrp.scale.set(opts.faceScale[0], opts.faceScale[1], opts.faceScale[2]);
      }
      if (opts?.torsoWidth && opts.torsoWidth !== 1) {
        const tw = opts.torsoWidth;
        const td = 0.96 + (tw - 1) * 0.6;
        const torsoObj = clone.getObjectByName('TorsoShirt');
        const apronObj = clone.getObjectByName('ApronGroup');
        if (torsoObj) torsoObj.scale.set(tw, 1, td);
        if (apronObj) apronObj.scale.set(tw, 1, td);
      }

      clone.traverse((child) => {
        if (child.name === 'Hair_Short') {
          child.visible = hairMode === 'short' || hairMode === 'bandana' || hairMode === 'ngob' || hairMode === 'cap';
        }
        if (child.name.startsWith('HairBang_')) {
          child.visible = hairMode !== 'cap' && hairMode !== 'ngob';
        }
        if (child.name === 'Hair_Bun') child.visible = hairMode === 'bun';
        if (child.name === 'Hair_Bandana') child.visible = hairMode === 'bandana';
        if (child.name === 'Hair_Bob') child.visible = hairMode === 'bob';
        if (child.name === 'Hair_NgobHat') child.visible = hairMode === 'ngob';
        if (child.name === 'Hair_Cap') child.visible = hairMode === 'cap';
        if (child.name === 'ApronGroup') child.visible = showApron;
        if (child.name === 'Acc_Glasses') child.visible = Boolean(opts?.glasses);
        if (child.name === 'Acc_Mustache') child.visible = Boolean(opts?.mustache);
        if (child.name === 'Acc_CrossbodyBag') child.visible = Boolean(opts?.bag);
        if (child.name === 'Acc_NeckScarf') child.visible = Boolean(opts?.scarf);
        if (child.name === 'MouthCavityPivot' || child.name === 'MouthTeethPivot') child.visible = false;
        if (child.name.startsWith('EyelidPivot_')) child.scale.set(1, 0.25, 1);

        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          const nm = m.name;
          if (nm.includes('TorsoShirt') || nm.includes('ShirtCollar') || nm.includes('Sleeve')) m.material = shirtMat;
          else if (nm.includes('HeadMesh') || nm.includes('Neck') || nm.includes('Nose') || nm.includes('Ear') || nm.includes('Eyelid') || nm.includes('Forearm') || nm.includes('Hand') || nm.includes('Thumb') || nm.includes('Ankle')) m.material = skinMat;
          else if (nm.includes('Pants')) m.material = pantsMat;
          else if (nm.includes('ApronSkirt')) m.material = apronMat;
          else if (nm.includes('WaistSash') || nm.includes('ChefBandana') || nm.includes('ScarfCollar')) m.material = sashMat;
          else if (hatMat && (nm.includes('StreetCap') || nm.includes('NgobBand'))) m.material = hatMat;
          else if (nm.includes('HairShort') || nm.includes('HairBang') || nm.includes('HairBun') || nm.includes('HairBob') || nm.includes('MustacheMesh') || nm.includes('Eyebrow')) {
            m.material = hairMat;
            if (nm === 'HairShortCap' || nm === 'HairBunCap' || nm === 'HairBobCap') {
              if (hairMode === 'cap' || hairMode === 'ngob') {
                m.scale.set(0.92, 0.92, 0.92);
              } else {
                m.scale.set(1.06, 1.05, 1.07);
                m.position.z -= 0.004;
              }
            }
          }
        }
      });

      const body = clone.getObjectByName('CharBody') as THREE.Group ?? clone;
      const leftArm = (clone.getObjectByName('LeftArm') as THREE.Group) ?? new THREE.Group();
      const rightArm = (clone.getObjectByName('RightArm') as THREE.Group) ?? new THREE.Group();
      const leftLeg = (clone.getObjectByName('LeftLeg') as THREE.Group) ?? new THREE.Group();
      const rightLeg = (clone.getObjectByName('RightLeg') as THREE.Group) ?? new THREE.Group();

      // Attach handcrafted teak serving tray right in front of waist/hands on CharBody
      const tray = new THREE.Group();
      tray.position.set(0, 0.04, 0.36);
      const trayBoard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.23, 0.024, 24),
        new THREE.MeshStandardMaterial({ color: '#4d321d', roughness: 0.54 })
      );
      trayBoard.castShadow = true;
      tray.add(trayBoard);
      const trayRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.245, 0.014, 8, 28),
        new THREE.MeshStandardMaterial({ color: '#3a2414', roughness: 0.58 })
      );
      trayRim.rotation.x = Math.PI / 2;
      trayRim.position.y = 0.014;
      tray.add(trayRim);
      const traySlots: THREE.Group[] = [];
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Group();
        const ang = (i / 3) * Math.PI * 2;
        s.position.set(Math.cos(ang) * 0.105, 0.02, Math.sin(ang) * 0.088);
        tray.add(s);
        traySlots.push(s);
      }
      tray.visible = false;
      body.add(tray);

      // Wrap clone root so CharBody animations stay relative to floor!
      const rigBody = new THREE.Group();
      rigBody.add(clone);
      root.add(rigBody);

      return {
        root,
        body,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        tray,
        traySlots,
        walkPhase: 0,
        baseBodyY: body.position.y || 0.88,
        pos: new THREE.Vector3(),
        target: null,
        facing: 0,
      };
    }

    // Minimal placeholder while GLB finishes loading
    const body = new THREE.Group();
    const tray = new THREE.Group();
    tray.visible = false;
    body.add(tray);
    root.add(body);
    return {
      root,
      body,
      leftArm: new THREE.Group(),
      rightArm: new THREE.Group(),
      leftLeg: new THREE.Group(),
      rightLeg: new THREE.Group(),
      tray,
      traySlots: [new THREE.Group(), new THREE.Group(), new THREE.Group()],
      walkPhase: 0,
      baseBodyY: 0.88,
      pos: new THREE.Vector3(),
      target: null,
      facing: 0,
    };
  }

  /** Build a miniature 3D plated dish mesh for tray or dining table */
  createDishMesh(dishId: DishId): THREE.Group {
    const g = new THREE.Group();
    if (dishId === 'khao_niao') {
      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.068, 0.11, 16),
        new THREE.MeshStandardMaterial({ map: this.bambooTex.map, roughness: 0.78 })
      );
      basket.position.y = 0.055;
      basket.castShadow = true;
      g.add(basket);
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.082, 0.045, 16),
        new THREE.MeshStandardMaterial({ color: '#5c4124', roughness: 0.72 })
      );
      lid.position.y = 0.125;
      g.add(lid);
      return g;
    }

    if (dishId === 'tom_saep') {
      // Authentic Thai clay hot pot (หม้อดินต้มแซ่บ) with flared rim, side ears, crimson spicy broth, pork ribs & herbs!
      const clayMat = new THREE.MeshStandardMaterial({ color: '#8c3c1e', roughness: 0.72 });
      const pot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12), clayMat);
      pot.scale.set(1.0, 0.76, 1.0);
      pot.position.y = 0.058;
      pot.castShadow = true;
      g.add(pot);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.013, 8, 18), clayMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.112;
      g.add(rim);
      for (const sx of [-0.105, 0.105]) {
        const ear = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 10), clayMat);
        ear.position.set(sx, 0.088, 0);
        g.add(ear);
      }
      const broth = new THREE.Mesh(
        new THREE.CircleGeometry(0.088, 16),
        new THREE.MeshStandardMaterial({ color: '#c43a18', emissive: '#4d1205', emissiveIntensity: 0.35, roughness: 0.14 })
      );
      broth.rotation.x = -Math.PI / 2;
      broth.position.y = 0.106;
      g.add(broth);
      // Pork rib bone chunks + sliced chilies + fresh cilantro
      const ribMat = new THREE.MeshStandardMaterial({ color: '#d8be9e', roughness: 0.5 });
      const herbMat = new THREE.MeshStandardMaterial({ color: '#397a29', roughness: 0.45 });
      const chiliMat = new THREE.MeshStandardMaterial({ color: '#d92416', roughness: 0.35 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.3;
        const rib = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.024, 4, 8), ribMat);
        rib.rotation.z = Math.PI / 2;
        rib.rotation.y = a;
        rib.position.set(Math.cos(a) * 0.036, 0.11, Math.sin(a) * 0.036);
        g.add(rib);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), i % 2 === 0 ? herbMat : chiliMat);
        leaf.scale.set(1.35, 0.3, 0.85);
        leaf.position.set(Math.cos(a) * 0.048, 0.114, Math.sin(a) * 0.048);
        g.add(leaf);
      }
      return g;
    }

    const isMeatPlatter = dishId === 'kai_yang' || dishId === 'kho_mu_yang' || dishId === 'sua_rong_hai' || dishId === 'luk_chin';
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.138, 0.108, 0.022, 22),
      new THREE.MeshStandardMaterial({
        color: dishId === 'laab_moo' ? '#ece8df' : isMeatPlatter ? '#e6decb' : '#b7c7b0',
        roughness: 0.30,
      })
    );
    plate.position.y = 0.011;
    plate.castShadow = true;
    g.add(plate);

    // Helper: tiny ceramic Nam Jim Jaew dipping sauce cup (ถ้วยน้ำจิ้มแจ่ว)
    const addJaewCup = (x: number, z: number) => {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.020, 0.020, 12),
        new THREE.MeshStandardMaterial({ color: '#f2ece0', roughness: 0.28 })
      );
      cup.position.set(x, 0.031, z);
      g.add(cup);
      const sauce = new THREE.Mesh(
        new THREE.CircleGeometry(0.022, 10),
        new THREE.MeshStandardMaterial({ color: '#6e1e0e', roughness: 0.18 })
      );
      sauce.rotation.x = -Math.PI / 2;
      sauce.position.set(x, 0.042, z);
      g.add(sauce);
    };

    if (dishId === 'laab_moo') {
      // Authentic Laab Moo: fresh green cabbage leaf lining + textured minced pork crumbles + roasted rice + shallots + mint!
      const cabMat = new THREE.MeshStandardMaterial({ color: '#78b04b', roughness: 0.55 });
      const cabLeaf = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.102, 0.006, 14), cabMat);
      cabLeaf.position.y = 0.024;
      g.add(cabLeaf);
      const porkMat = new THREE.MeshStandardMaterial({ color: '#9c7258', roughness: 0.68 });
      const porkDarkMat = new THREE.MeshStandardMaterial({ color: '#7d543e', roughness: 0.72 });
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.4;
        const r = i < 6 ? 0.024 : 0.056;
        const bit = new THREE.Mesh(new THREE.DodecahedronGeometry(0.021, 0), i % 3 === 0 ? porkDarkMat : porkMat);
        bit.scale.set(1.1, 0.65, 1.0);
        bit.position.set(Math.cos(a) * r, i < 6 ? 0.048 : 0.036, Math.sin(a) * r);
        bit.castShadow = true;
        g.add(bit);
      }
      // Toasted rice powder (ข้าวคั่ว) + red chili flakes + sliced purple shallots + mint crown!
      const riceMat = new THREE.MeshStandardMaterial({ color: '#e6c992', roughness: 0.85 });
      const shallotMat = new THREE.MeshStandardMaterial({ color: '#c46082', roughness: 0.42 });
      const mintMat = new THREE.MeshStandardMaterial({ color: '#2f7a26', roughness: 0.45 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const speck = new THREE.Mesh(new THREE.SphereGeometry(0.009, 5, 5), i % 2 === 0 ? riceMat : shallotMat);
        speck.position.set(Math.cos(a) * 0.048, 0.058, Math.sin(a) * 0.048);
        g.add(speck);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 5), mintMat);
        m.scale.set(1.45, 0.28, 0.85);
        m.position.set(Math.cos(a) * 0.032, 0.065, Math.sin(a) * 0.032);
        g.add(m);
      }
      return g;
    }

    if (dishId === 'sua_rong_hai') {
      // Authentic Crying Tiger Beef (เสือร้องไห้): charred dark-brown exterior + rosy medium-rare sliced center + Nam Jim Jaew!
      const searMat = new THREE.MeshStandardMaterial({ color: '#4a1d10', roughness: 0.46 });
      const pinkMat = new THREE.MeshStandardMaterial({ color: '#c45a52', roughness: 0.35 });
      for (let i = 0; i < 6; i++) {
        const z = -0.058 + i * 0.023;
        const slice = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.016, 0.018), searMat);
        slice.position.set(-0.022, 0.034, z);
        slice.rotation.x = 0.32;
        slice.castShadow = true;
        g.add(slice);
        // Rosy medium-rare sliced interior strip!
        const center = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.009, 0.019), pinkMat);
        center.position.set(-0.022, 0.035, z + 0.001);
        center.rotation.x = 0.32;
        g.add(center);
      }
      addJaewCup(0.072, 0.032);
      // Fresh cucumber slices garnish
      const cucMat = new THREE.MeshStandardMaterial({ color: '#8ac26b', roughness: 0.4 });
      for (let c = 0; c < 2; c++) {
        const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.007, 10), cucMat);
        sl.position.set(0.068, 0.027, -0.035 - c * 0.026);
        g.add(sl);
      }
      return g;
    }

    if (dishId === 'kho_mu_yang') {
      // Authentic Grilled Pork Neck (คอหมูย่าง): glossy honey-amber caramelized pork slices with marbled cream fat edge + Jaew!
      const porkMat = new THREE.MeshStandardMaterial({ color: '#b8622e', roughness: 0.32 });
      const fatMat = new THREE.MeshStandardMaterial({ color: '#f0d8b6', roughness: 0.38 });
      for (let i = 0; i < 5; i++) {
        const z = -0.052 + i * 0.026;
        const slice = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.018, 0.020), porkMat);
        slice.position.set(-0.022, 0.034, z);
        slice.rotation.x = 0.28;
        slice.castShadow = true;
        g.add(slice);
        const fatEdge = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.006, 0.021), fatMat);
        fatEdge.position.set(-0.022, 0.043, z);
        fatEdge.rotation.x = 0.28;
        g.add(fatEdge);
      }
      addJaewCup(0.072, 0.025);
      return g;
    }

    if (dishId === 'kai_yang') {
      // Authentic Charcoal Grilled Chicken (ไก่ย่าง): banana-leaf lining + plump glazed chicken thigh & drumstick with bone tip!
      const leafMat = new THREE.MeshStandardMaterial({ color: '#3b7328', roughness: 0.5 });
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.115, 14), leafMat);
      leaf.rotation.x = -Math.PI / 2;
      leaf.position.y = 0.024;
      g.add(leaf);
      const skinMat = new THREE.MeshStandardMaterial({ color: '#a84d18', roughness: 0.34 });
      const boneMat = new THREE.MeshStandardMaterial({ color: '#efe6d5', roughness: 0.55 });
      // Plump roasted thigh
      const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.054, 12, 10), skinMat);
      thigh.scale.set(1.35, 0.62, 0.92);
      thigh.position.set(-0.028, 0.048, -0.012);
      thigh.castShadow = true;
      g.add(thigh);
      // Distinct drumstick + protruding bone tip!
      const drum = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.055, 6, 10), skinMat);
      drum.rotation.z = Math.PI / 2;
      drum.rotation.y = 0.35;
      drum.position.set(0.015, 0.044, 0.042);
      drum.castShadow = true;
      g.add(drum);
      const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.045, 8), boneMat);
      bone.rotation.z = Math.PI / 2;
      bone.rotation.y = 0.35;
      bone.position.set(0.068, 0.044, 0.022);
      g.add(bone);
      addJaewCup(0.068, -0.045);
      return g;
    }

    if (dishId === 'tam_taeng') {
      // Distinct Cucumber Salad (ตำแตง): vibrant green-skinned pale cucumber ribbons + red tomato + lime!
      const cucOuter = new THREE.MeshStandardMaterial({ color: '#4d9638', roughness: 0.42 });
      const cucInner = new THREE.MeshStandardMaterial({ color: '#c8e8a8', roughness: 0.32 });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = 0.015 + (i % 3) * 0.024;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.008, 0.014), i % 2 === 0 ? cucInner : cucOuter);
        rib.position.set(Math.cos(a) * r, 0.032 + (i % 4) * 0.008, Math.sin(a) * r);
        rib.rotation.set((i % 3) * 0.25, a, (i % 2) * 0.2);
        g.add(rib);
      }
      const tomTmpl = this.ingredientPieceCache.get('tomato');
      if (tomTmpl) {
        for (let i = 0; i < 3; i++) {
          const t = tomTmpl.clone(true);
          const a = (i / 3) * Math.PI * 2;
          t.position.set(Math.cos(a) * 0.062, 0.046, Math.sin(a) * 0.062);
          g.add(t);
        }
      }
      return g;
    }

    if (dishId === 'luk_chin') {
      const stickMat = new THREE.MeshStandardMaterial({ color: '#c8a56e', roughness: 0.72 });
      const ballMat = new THREE.MeshStandardMaterial({ color: '#d49e6a', roughness: 0.32 });
      for (let s = -1; s <= 1; s += 2) {
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.003, 0.22, 6), stickMat);
        stick.rotation.z = Math.PI / 2;
        stick.position.set(0, 0.036, s * 0.035);
        g.add(stick);
        for (let b = -1.5; b <= 1.5; b += 1) {
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), ballMat);
          ball.position.set(b * 0.046, 0.042, s * 0.035);
          ball.castShadow = true;
          g.add(ball);
        }
      }
    } else {
      // Vibrant Som Tam salad built from REAL sculpted Blender papaya shreds, halved tomatoes, lime & crab!
      const papayaTmpl = this.ingredientPieceCache.get('papaya');
      const tomTmpl = this.ingredientPieceCache.get('tomato');
      const limeTmpl = this.ingredientPieceCache.get('lime');
      const chiliTmpl = this.ingredientPieceCache.get('chili');
      const crabTmpl = this.ingredientPieceCache.get('crab');

      if (papayaTmpl) {
        for (let i = 0; i < 16; i++) {
          const p = papayaTmpl.clone(true);
          const a = (i / 16) * Math.PI * 2;
          p.position.set(Math.cos(a) * (0.015 + (i % 3) * 0.018), 0.032 + (i % 4) * 0.01, Math.sin(a) * (0.015 + (i % 3) * 0.018));
          p.rotation.set(Math.random() * 0.5, Math.random() * Math.PI, Math.random() * 0.5);
          p.scale.setScalar(1.35);
          g.add(p);
        }
      }
      if (tomTmpl) {
        for (let i = 0; i < 3; i++) {
          const t = tomTmpl.clone(true);
          const a = (i / 3) * Math.PI * 2 + 0.4;
          t.position.set(Math.cos(a) * 0.062, 0.046, Math.sin(a) * 0.062);
          t.scale.setScalar(0.95);
          g.add(t);
        }
      }
      if (limeTmpl) {
        const l = limeTmpl.clone(true);
        l.position.set(-0.072, 0.044, 0.032);
        l.scale.setScalar(0.95);
        g.add(l);
      }
      if (chiliTmpl) {
        const ch = chiliTmpl.clone(true);
        ch.position.set(0.02, 0.056, -0.02);
        ch.scale.setScalar(0.75);
        g.add(ch);
      }
      if (dishId === 'somtam_puplara' && crabTmpl) {
        const crab = crabTmpl.clone(true);
        crab.position.set(0.01, 0.066, 0.008);
        crab.scale.setScalar(0.92);
        g.add(crab);
      }
      if (dishId === 'tam_sua') {
        // Distinct swirling white Khanom Jeen rice noodles (ขนมจีน) on Tam Sua!
        const noodleMat = new THREE.MeshStandardMaterial({ color: '#f7f3ea', roughness: 0.48 });
        for (let n = 0; n < 4; n++) {
          const coil = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 6, 12), noodleMat);
          coil.rotation.x = Math.PI / 2;
          const a = (n / 4) * Math.PI * 2;
          coil.position.set(Math.cos(a) * 0.036, 0.064, Math.sin(a) * 0.036);
          g.add(coil);
        }
        if (crabTmpl) {
          const crab = crabTmpl.clone(true);
          crab.position.set(0.01, 0.072, 0.01);
          crab.scale.setScalar(0.88);
          g.add(crab);
        }
      }
    }
    return g;
  }

  /** Visual feedback when adding ingredient to mortar — uses REAL sculpted Blender ingredient pieces! */
  spawnIngredientIntoMortar(id: IngredientId): void {
    const info = INGREDIENT_MAP[id];
    const start = new THREE.Vector3(
      MORTAR_POS.x + info.bowlOffset[0],
      COUNTER_TOP_Y + 0.08,
      MORTAR_POS.z + info.bowlOffset[1]
    );
    const pieceTmpl = this.ingredientPieceCache.get(id);
    const dropMat = new THREE.MeshStandardMaterial({ color: info.color, roughness: 0.25, metalness: 0.05 });

    for (let i = 0; i < info.count; i++) {
      let piece: THREE.Object3D;
      if (pieceTmpl) {
        piece = pieceTmpl.clone(true);
        piece.scale.setScalar(id === 'papaya' ? 1.25 : id === 'crab' ? 0.95 : 1.0);
      } else {
        // Liquid seasoning droplet (fish sauce, pla-ra, palm sugar scoop)
        piece = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), dropMat);
      }
      piece.position.copy(start);
      piece.rotation.set(Math.random() * 0.6, Math.random() * Math.PI * 2, Math.random() * 0.6);
      this.scene.add(piece);

      const end = new THREE.Vector3(
        MORTAR_POS.x + (Math.random() - 0.5) * 0.14,
        MORTAR_POS.y + 0.17 + Math.random() * 0.05,
        MORTAR_POS.z + (Math.random() - 0.5) * 0.14
      );
      this.flyingItems.push({
        mesh: piece as THREE.Mesh,
        start: start.clone(),
        end,
        t: -i * 0.04,
        duration: 0.34,
      });

      // Add persistent sculpted piece inside mortar cavity
      const bit = piece.clone(true);
      bit.position.set(
        (Math.random() - 0.5) * 0.14,
        Math.random() * 0.05,
        (Math.random() - 0.5) * 0.14
      );
      this.mortarContentsGroup.add(bit);
    }
  }

  clearMortarVisual(): void {
    while (this.mortarContentsGroup.children.length > 0) {
      this.mortarContentsGroup.remove(this.mortarContentsGroup.children[0]);
    }
  }

  triggerPestlePound(): void {
    this.pestleAnim = 1.0;
    this.cameraShake = 0.045;
    // Splash droplets bursting upward from mortar
    const splashColors = ['#f0d69b', '#d9452d', '#8ab83d', '#e6edd0'];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: splashColors[i % splashColors.length],
        transparent: true,
        opacity: 0.85,
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.setScalar(0.065);
      sp.position.set(MORTAR_POS.x, MORTAR_POS.y + 0.28, MORTAR_POS.z);
      this.scene.add(sp);
      const ang = Math.random() * Math.PI * 2;
      this.particles.push({
        sprite: sp,
        vel: new THREE.Vector3(Math.cos(ang) * (0.45 + Math.random() * 0.5), 1.4 + Math.random() * 0.9, Math.sin(ang) * (0.45 + Math.random() * 0.5)),
        life: 0,
        maxLife: 0.36 + Math.random() * 0.18,
        grow: -0.08,
        kind: 'splash',
      });
    }
  }

  setHoveredIngredient(id: IngredientId | null): void {
    this.ingredientBowls.forEach((b, key) => {
      const isHov = key === id;
      const ringMat = b.highlight.material as THREE.MeshBasicMaterial;
      ringMat.opacity = isHov ? 0.92 : 0.0;
      const targetY = isHov ? b.basePos.y + 0.032 : b.basePos.y;
      b.group.position.y = THREE.MathUtils.lerp(b.group.position.y, targetY, 0.28);
    });
  }

  applyUpgradesVisual(
    tableLevel: number,
    mortarLevel: number,
    lanternLevel: number,
    coolerLevel = 0,
    fanLevel = 0,
    tableCraftLevel = 0
  ): void {
    this.tableVisuals.forEach((t, idx) => {
      t.unlocked = idx < 2 + tableLevel;
      t.group.visible = t.unlocked;
    });

    // Build Act-2 Bamboo Gazebo Pavilion Decks under Tables 5 & 6 when unlocked!
    while (this.gazeboExpansionGroup.children.length > 0) {
      this.gazeboExpansionGroup.remove(this.gazeboExpansionGroup.children[0]);
    }
    if (tableLevel >= 3) {
      const deckMat = new THREE.MeshStandardMaterial({ map: this.woodTex.map, roughness: 0.76 });
      const poleMat = new THREE.MeshStandardMaterial({ color: '#3b2414', roughness: 0.75 });
      const thatchMat = new THREE.MeshStandardMaterial({ map: this.bambooTex.map, color: '#c49b5c', roughness: 0.88 });
      const spots = tableLevel >= 4 ? [TABLE_POSITIONS[4], TABLE_POSITIONS[5]] : [TABLE_POSITIONS[4]];
      for (const sp of spots) {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(2.85, DECK_Y, 2.75), deckMat);
        deck.position.set(sp.x, DECK_Y / 2, sp.z + 0.15);
        deck.receiveShadow = true;
        deck.castShadow = true;
        this.gazeboExpansionGroup.add(deck);
        for (const [px, pz] of [[-1.28, -1.08], [1.28, -1.08], [-1.28, 1.38], [1.28, 1.38]]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.55, 8), poleMat);
          p.position.set(sp.x + px, DECK_Y + 1.27, sp.z + pz);
          p.castShadow = true;
          this.gazeboExpansionGroup.add(p);
        }
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.25, 0.85, 4), thatchMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(sp.x, DECK_Y + 2.95, sp.z + 0.15);
        roof.castShadow = true;
        this.gazeboExpansionGroup.add(roof);
      }
    }

    // Build upgraded table seat cushions & ceramic tea set when table_craft is upgraded
    while (this.tableCraftGroup.children.length > 0) {
      this.tableCraftGroup.remove(this.tableCraftGroup.children[0]);
    }
    if (tableCraftLevel > 0) {
      const cushionMat = new THREE.MeshStandardMaterial({
        color: tableCraftLevel >= 2 ? '#8f2e24' : '#b8682c',
        roughness: 0.85,
      });
      const teaMat = new THREE.MeshStandardMaterial({ color: '#d8cfb8', roughness: 0.32 });
      this.tableVisuals.forEach((tv, idx) => {
        if (!tv.unlocked) return;
        const pos = TABLE_POSITIONS[idx];
        for (const sx of [-0.36, 0.36]) {
          const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.32), cushionMat);
          pad.position.set(pos.x + sx, DECK_Y + 0.44, pos.z + 0.66);
          pad.castShadow = true;
          this.tableCraftGroup.add(pad);
        }
        if (tableCraftLevel >= 2) {
          const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, 0.16, 14), teaMat);
          jug.position.set(pos.x - 0.56, DECK_Y + 0.81, pos.z - 0.08);
          jug.castShadow = true;
          this.tableCraftGroup.add(jug);
        }
      });
    }

    // Build real 3D Thai ice-water cooler & stainless cups when water_cooler is bought!
    while (this.coolerUpgradeGroup.children.length > 0) {
      this.coolerUpgradeGroup.remove(this.coolerUpgradeGroup.children[0]);
    }
    if (coolerLevel > 0) {
      // Placed cleanly along the right-side veranda rail between Table 2 (z=0.85) & Table 4 (z=2.95) — zero overlap!
      const cx = 4.42;
      const cz = 1.88;
      const standMat = new THREE.MeshStandardMaterial({ color: '#5c3d24', roughness: 0.72 });
      const bodyColor = coolerLevel >= 3 ? '#1e5b82' : coolerLevel === 2 ? '#c44b2b' : '#2f7299';
      const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.36 });
      const lidMat = new THREE.MeshStandardMaterial({ color: '#f0ebe1', roughness: 0.42 });
      const chromeMat = new THREE.MeshStandardMaterial({ color: '#d8dde2', roughness: 0.22, metalness: 0.85 });

      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.52), standMat);
      stand.position.set(cx, DECK_Y + 0.28, cz);
      stand.castShadow = true;
      stand.receiveShadow = true;
      this.coolerUpgradeGroup.add(stand);

      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.52, 20), bodyMat);
      tank.position.set(cx - 0.08, DECK_Y + 0.82, cz);
      tank.castShadow = true;
      this.coolerUpgradeGroup.add(tank);

      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 20), lidMat);
      lid.position.set(cx - 0.08, DECK_Y + 1.10, cz);
      this.coolerUpgradeGroup.add(lid);

      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 10), chromeMat);
      spout.rotation.z = Math.PI / 2;
      spout.position.set(cx - 0.08, DECK_Y + 0.68, cz + 0.21);
      spout.rotation.x = Math.PI / 2;
      this.coolerUpgradeGroup.add(spout);

      // Stack of stainless drinking cups right beside cooler
      const cups = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.034, 0.13, 14), chromeMat);
      cups.position.set(cx + 0.18, DECK_Y + 0.625, cz + 0.06);
      cups.castShadow = true;
      this.coolerUpgradeGroup.add(cups);
    }

    // Build real 3D oscillating cooling fan when fan_breeze is upgraded!
    while (this.fanUpgradeGroup.children.length > 0) {
      this.fanUpgradeGroup.remove(this.fanUpgradeGroup.children[0]);
    }
    this.fanHeadGroup = null;
    this.fanBladesObj = null;
    if (fanLevel > 0) {
      // Placed symmetrically along the left-side veranda rail between Table 1 & Table 3 — zero overlap!
      const fx = -4.42;
      const fz = 1.88;
      const poleMat = new THREE.MeshStandardMaterial({ color: '#d8d2c5', roughness: 0.4, metalness: 0.2 });
      const cageMat = new THREE.MeshStandardMaterial({ color: '#bfc5ca', roughness: 0.35, metalness: 0.65, wireframe: true });
      const bladeMat = new THREE.MeshStandardMaterial({ color: fanLevel >= 2 ? '#4d8a7a' : '#85a6ba', roughness: 0.3 });

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.04, 18), poleMat);
      base.position.set(fx, DECK_Y + 0.02, fz);
      base.castShadow = true;
      this.fanUpgradeGroup.add(base);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 1.15, 12), poleMat);
      pole.position.set(fx, DECK_Y + 0.60, fz);
      pole.castShadow = true;
      this.fanUpgradeGroup.add(pole);

      const head = new THREE.Group();
      head.position.set(fx, DECK_Y + 1.18, fz);
      head.rotation.y = Math.PI * 0.5;
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.16, 14), poleMat);
      motor.rotation.x = Math.PI / 2;
      head.add(motor);

      const blades = new THREE.Group();
      blades.position.z = 0.09;
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.012), bladeMat);
        const ang = (i / 3) * Math.PI * 2;
        b.position.set(Math.cos(ang) * 0.09, Math.sin(ang) * 0.09, 0);
        b.rotation.z = ang;
        blades.add(b);
      }
      head.add(blades);

      const guard = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), cageMat);
      guard.scale.set(1, 1, 0.42);
      guard.position.z = 0.09;
      head.add(guard);

      this.fanUpgradeGroup.add(head);
      this.fanHeadGroup = head;
      this.fanBladesObj = blades;
    }

    if (this.mortarObjRef && mortarLevel > 0) {
      // Upgraded Ang Sila stone mortar!
      this.mortarObjRef.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          (c as THREE.Mesh).material = new THREE.MeshStandardMaterial({
            color: mortarLevel >= 2 ? '#505256' : '#6c6862',
            bumpMap: this.clayTex.bumpMap,
            bumpScale: 0.018,
            roughness: 0.42,
            metalness: 0.14,
          });
        }
      });
    }

    // Add extra warm paper lanterns as player upgrades decor
    while (this.lanternUpgradeGroup.children.length > 0) {
      this.lanternUpgradeGroup.remove(this.lanternUpgradeGroup.children[0]);
    }
    if (lanternLevel > 0) {
      const lanternSpots: [number, number, number][] = [
        [-4.2, DECK_Y + 2.65, 3.85],
        [4.2, DECK_Y + 2.65, 3.85],
        [-4.2, DECK_Y + 2.75, 0.45],
        [4.2, DECK_Y + 2.75, 0.45],
        [-1.8, DECK_Y + 2.85, 3.85],
        [1.8, DECK_Y + 2.85, 3.85],
      ];
      const count = Math.min(lanternSpots.length, lanternLevel * 2);
      const lMat = new THREE.MeshStandardMaterial({
        color: '#f5cfa0',
        emissive: '#ff9c3b',
        emissiveIntensity: 1.9,
        roughness: 0.65,
      });
      for (let i = 0; i < count; i++) {
        const [x, y, z] = lanternSpots[i];
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), lMat);
        globe.scale.set(1.0, 1.25, 1.0);
        globe.position.set(x, y, z);
        this.lanternUpgradeGroup.add(globe);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 0.04, 12),
          new THREE.MeshStandardMaterial({ color: '#2b1b11', roughness: 0.7 })
        );
        cap.position.set(x, y + 0.22, z);
        this.lanternUpgradeGroup.add(cap);
      }
    }
  }

  setCameraMode(
    mode: CameraMode,
    isTitle: boolean,
    perspective: ViewPerspective = 'iso',
    viewYaw = Math.PI,
    orbitPitch = 0
  ): void {
    this.activeCameraMode = mode;
    this.activePerspective = perspective;
    this.isTitleActive = isTitle;
    // Keep chef hidden in 1st-person AND during station close-ups (mortar/grill/steamer) so chef's back never blocks the view!
    const isFp = mode === 'overview' && !isTitle && perspective === 'fp';
    const isStationClose = !isTitle && (mode === 'mortar' || mode === 'grill' || mode === 'steamer' || mode === 'laab');
    this.chef.root.visible = !isFp && !isStationClose;
    this.town.updateInteriorCutaway(this.chef.pos, isFp);
    this.familyHome.updateInteriorCutaway(this.chef.pos, isFp);

    if (isTitle) {
      const a = Math.sin(this.elapsed * 0.12) * 0.34;
      this.camDesiredPos.set(Math.sin(a) * 9.8, 4.45 + Math.sin(this.elapsed * 0.2) * 0.22, Math.cos(a) * 9.8);
      this.camDesiredTarget.set(0, 1.35, -0.8);
      return;
    }
    switch (mode) {
      case 'mortar':
        this.camDesiredPos.set(0.0, 2.48, -0.78);
        this.camDesiredTarget.set(0.0, COUNTER_TOP_Y - 0.04, -2.26);
        break;
      case 'grill':
        this.camDesiredPos.set(-2.35, 2.48, -0.58);
        this.camDesiredTarget.set(-2.35, COUNTER_TOP_Y + 0.24, -2.18);
        break;
      case 'laab':
        this.camDesiredPos.set(-3.24, 2.38, -0.68);
        this.camDesiredTarget.set(-3.24, COUNTER_TOP_Y + 0.16, -2.12);
        break;
      case 'steamer':
        this.camDesiredPos.set(2.35, 2.48, -0.58);
        this.camDesiredTarget.set(2.35, COUNTER_TOP_Y + 0.24, -2.18);
        break;
      default: {
        const cp = this.chef.pos;
        const clampedPitch = THREE.MathUtils.clamp(orbitPitch, -0.55, 0.50);
        if (this.motorbike.riding) {
          // Smooth arcade Motorbike Chase Camera — follows behind the Saleng with dynamic speed pull-back!
          const mp = this.motorbike.pos;
          const by = this.motorbike.yaw;
          const spdPull = Math.min(1.4, Math.abs(this.motorbike.speed) * 0.1);
          const dist = 4.6 + spdPull;
          this.camDesiredPos.set(
            mp.x - Math.sin(by) * dist,
            mp.y + 2.55 - clampedPitch * 1.1,
            mp.z - Math.cos(by) * dist
          );
          this.camDesiredTarget.set(
            mp.x + Math.sin(by) * 2.4,
            mp.y + 1.05,
            mp.z + Math.cos(by) * 2.4
          );
          break;
        }
        if (perspective === 'fp') {
          // 1st-Person Eye Level — decoupled viewYaw so walking never whips the camera!
          const eyeY = cp.y + 1.56;
          const lookDist = 3.5;
          const cosP = Math.cos(clampedPitch);
          this.camDesiredPos.set(cp.x, eyeY, cp.z);
          this.camDesiredTarget.set(
            cp.x + Math.sin(viewYaw) * cosP * lookDist,
            eyeY + Math.sin(clampedPitch) * lookDist,
            cp.z + Math.cos(viewYaw) * cosP * lookDist
          );
        } else if (perspective === 'tp') {
          // 3rd-Person Follow — elevated cleanly above market/restaurant counters (never clips inside stalls!)
          const backYaw = viewYaw + Math.PI;
          const insideShop = cp.z > 18.0;
          const dist = insideShop ? 2.85 : 3.65;
          const elev = (insideShop ? 2.68 : 2.18) - clampedPitch * 1.45;
          this.camDesiredPos.set(
            cp.x + Math.sin(backYaw) * dist,
            Math.max(cp.y + 1.2, cp.y + elev),
            cp.z + Math.cos(backYaw) * dist
          );
          this.camDesiredTarget.set(
            cp.x + Math.sin(viewYaw) * 0.65,
            cp.y + 1.18,
            cp.z + Math.cos(viewYaw) * 0.65
          );
        } else if (perspective === 'top') {
          // High Bird's-Eye Courtyard + Street Overview
          const tx = Math.abs(cp.x) > 4.2 ? cp.x * 0.7 : 0;
          const tz = cp.z > 4.4 ? cp.z * 0.85 : 0.15;
          this.camDesiredPos.set(tx, cp.z > 4.4 ? 14.5 : 11.4, tz + 5.2);
          this.camDesiredTarget.set(tx, 0.35, tz);
        } else {
          // Classic Architectural Overview — smoothly tracks chef when exploring street & shops!
          if (cp.z > 4.35 || Math.abs(cp.x) > 5.0) {
            this.camDesiredPos.set(cp.x * 0.88, 6.6, cp.z - 8.2);
            this.camDesiredTarget.set(cp.x * 0.94, 1.4, cp.z + 3.2);
          } else {
            this.camDesiredPos.set(0.0, 5.25, 9.75);
            this.camDesiredTarget.set(0.0, 1.15, -0.35);
          }
        }
        break;
      }
    }
  }

  /** Smooth atmospheric transition from golden hour afternoon → dusk → lantern twilight */
  updateAtmosphere(timeOfDay: number): void {
    this.currentTimeOfDay = THREE.MathUtils.lerp(this.currentTimeOfDay, timeOfDay, 0.08);
    const t = THREE.MathUtils.clamp(this.currentTimeOfDay, 0, 1);

    const topA = new THREE.Color('#3b6fa8');
    const topB = new THREE.Color('#273256');
    const topC = new THREE.Color('#10172b');
    const midA = new THREE.Color('#d29a72');
    const midB = new THREE.Color('#9e5a56');
    const midC = new THREE.Color('#292948');
    const horA = new THREE.Color('#ffd39a');
    const horB = new THREE.Color('#f4935a');
    const horC = new THREE.Color('#5a3936');

    if (t < 0.55) {
      const k = t / 0.55;
      this.skyMat.uniforms.uTopColor.value.copy(topA).lerp(topB, k);
      this.skyMat.uniforms.uMidColor.value.copy(midA).lerp(midB, k);
      this.skyMat.uniforms.uHorizonColor.value.copy(horA).lerp(horB, k);
    } else {
      const k = (t - 0.55) / 0.45;
      this.skyMat.uniforms.uTopColor.value.copy(topB).lerp(topC, k);
      this.skyMat.uniforms.uMidColor.value.copy(midB).lerp(midC, k);
      this.skyMat.uniforms.uHorizonColor.value.copy(horB).lerp(horC, k);
    }

    // Move sun lower toward horizon as dusk deepens
    const sunElev = THREE.MathUtils.lerp(0.46, 0.02, t);
    this.skyMat.uniforms.uSunDir.value.set(-0.62, sunElev, -0.78).normalize();
    this.sunLight.position.set(-11, THREE.MathUtils.lerp(11.0, 2.2, t), -6.5);
    this.sunLight.intensity = THREE.MathUtils.lerp(3.1, 0.42, t);
    this.sunLight.color.set('#ffd29b').lerp(new THREE.Color('#ff7b3b'), Math.min(1, t * 1.3));

    this.hemiLight.intensity = THREE.MathUtils.lerp(0.86, 0.44, t);
    this.hemiLight.color.set('#9ec0eb').lerp(new THREE.Color('#42598c'), t);

    // Practical warm Edison lights & bloom glow stronger at dusk/night!
    const lampBoost = THREE.MathUtils.lerp(0.45, 2.25, t);
    for (const pl of this.bulbLights) {
      pl.intensity = (pl === this.bulbLights[1] ? 4.4 : 2.6) * lampBoost;
    }
    this.counterSpot.intensity = THREE.MathUtils.lerp(7.5, 16.5, t);
    for (const m of this.bulbMaterials) {
      m.emissiveIntensity = THREE.MathUtils.lerp(1.4, 4.2, t);
    }
    if (this.signageGlowMat) {
      this.signageGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.18, 0.65, t);
    }

    this.fireflyMat.opacity = Math.max(0, (t - 0.35) * 1.4);
    this.dustMat.opacity = THREE.MathUtils.lerp(0.42, 0.14, t);
    this.colorGradePass.uniforms.uTimeOfDay.value = t;

    // Sync custom GLSL Water Shader with live sun & sky atmosphere!
    if (this.waterMat) {
      this.waterMat.uniforms.uSunDir.value.copy(this.skyMat.uniforms.uSunDir.value);
      this.waterMat.uniforms.uSunColor.value.copy(this.sunLight.color);
      this.waterMat.uniforms.uSkyColor.value.copy(this.skyMat.uniforms.uTopColor.value);
      this.waterMat.uniforms.uHorizonColor.value.copy(this.skyMat.uniforms.uHorizonColor.value);
    }
    // Sync Volumetric Light Shafts (sunbeams shine in golden hour; pendant cones brighten at dusk/night!)
    for (let i = 0; i < this.pendantBeamMats.length; i++) {
      const baseOp = i === 1 ? 0.15 : 0.09;
      this.pendantBeamMats[i].uniforms.uOpacity.value = baseOp * THREE.MathUtils.lerp(0.45, 1.35, t);
    }
    for (const sm of this.sunBeamMats) {
      sm.uniforms.uOpacity.value = 0.085 * Math.max(0, 1.0 - t * 1.45);
    }

    this.homeDuskRatio = t;
    this.town.updateAtmosphere(t);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set('#7a5b4a').lerp(new THREE.Color('#191722'), t);
    }
  }

  projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const v = worldPos.clone().project(this.camera);
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1,
    };
  }

  update(dt: number): void {
    this.elapsed += dt;

    // Responsive camera tracking per view mode (ZERO floaty lag in 1st/3rd person!)
    if (!this.isTitleActive && this.activeCameraMode === 'overview' && this.activePerspective === 'fp') {
      // 1st-person: instant look direction + tight eye height follow = razor sharp!
      const posK = 1 - Math.exp(-dt * 24);
      this.camPos.lerp(this.camDesiredPos, posK);
      this.camTarget.copy(this.camDesiredTarget);
    } else if (!this.isTitleActive && this.activeCameraMode === 'overview' && this.activePerspective === 'tp') {
      // 3rd-person: crisp orbit & follow without sluggish rubber-banding
      const k = 1 - Math.exp(-dt * 16);
      this.camPos.lerp(this.camDesiredPos, k);
      this.camTarget.lerp(this.camDesiredTarget, k);
    } else {
      const k = 1 - Math.exp(-dt * 8.5);
      this.camPos.lerp(this.camDesiredPos, k);
      this.camTarget.lerp(this.camDesiredTarget, k);
    }
    this.camera.position.copy(this.camPos);
    if (this.cameraShake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake *= Math.exp(-dt * 18);
    }
    this.camera.lookAt(this.camTarget);

    // Living charcoal flicker + Water ripples + Instanced Foliage wind + Volumetric light wisps!
    const flicker = 1 + Math.sin(this.elapsed * 14.3) * 0.12 + Math.sin(this.elapsed * 23.7) * 0.07;
    this.grillEmberLight.intensity = 4.6 * flicker;
    if (this.emberBedMat) {
      this.emberBedMat.emissiveIntensity = 2.9 * flicker;
    }
    if (this.waterMat) {
      this.waterMat.uniforms.uTime.value = this.elapsed;
    }
    if (this.foliageHandle) {
      this.foliageHandle.uniforms.uTime.value = this.elapsed;
    }
    for (const pm of this.pendantBeamMats) {
      pm.uniforms.uTime.value = this.elapsed;
    }
    for (const sm of this.sunBeamMats) {
      sm.uniforms.uTime.value = this.elapsed;
    }

    if (this.radioSpeakerCone) {
      const pulse = this.radioPlaying ? 1.0 + Math.sin(this.elapsed * 24.0) * 0.08 : 1.0;
      this.radioSpeakerCone.scale.set(pulse, pulse, pulse);
    }
    if (this.guidingBeacon.visible) {
      const sc = 0.92 + Math.sin(this.elapsed * 4.5) * 0.14;
      this.guidingBeacon.scale.set(sc, 1, sc);
      const arr = this.guidingBeacon.getObjectByName('BeaconArrow');
      if (arr) {
        arr.position.y = 0.85 + Math.sin(this.elapsed * 5.2) * 0.14;
        arr.rotation.y += dt * 2.2;
      }
    }
    if (this.fatherRig) {
      this.fatherRig.body.position.y = this.fatherRig.baseBodyY + Math.sin(this.elapsed * 2.1) * 0.014;
    }
    if (this.homeFatherRig) {
      this.homeFatherRig.body.position.y = this.homeFatherRig.baseBodyY + Math.sin(this.elapsed * 1.9) * 0.012;
    }
    if (this.motherRig) {
      this.motherRig.body.position.y = this.motherRig.baseBodyY + Math.sin(this.elapsed * 2.3 + 1.0) * 0.013;
    }
    if (this.siblingRig) {
      this.siblingRig.body.position.y = this.siblingRig.baseBodyY + Math.sin(this.elapsed * 2.7 + 2.0) * 0.014;
    }
    if (this.rainActive && this.rainPoints) {
      const posAttr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - dt * 15.5;
        if (y < 0.1) y = 13.5 + Math.random() * 1.5;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    // Mortar pestle pounding animation
    if (this.pestleGroup) {
      if (this.pestleAnim > 0) {
        this.pestleAnim = Math.max(0, this.pestleAnim - dt * 5.2);
        const strike = Math.sin(this.pestleAnim * Math.PI);
        this.pestleGroup.position.set(
          this.pestleBasePos.x - strike * 0.02,
          this.pestleBasePos.y + strike * 0.21,
          this.pestleBasePos.z
        );
        this.pestleGroup.rotation.set(
          this.pestleBaseRot.x + strike * 0.18,
          this.pestleBaseRot.y,
          this.pestleBaseRot.z + strike * 0.22
        );
      } else {
        this.pestleGroup.position.lerp(this.pestleBasePos, 0.2);
        this.pestleGroup.rotation.x = THREE.MathUtils.lerp(this.pestleGroup.rotation.x, this.pestleBaseRot.x, 0.2);
        this.pestleGroup.rotation.z = THREE.MathUtils.lerp(this.pestleGroup.rotation.z, this.pestleBaseRot.z, 0.2);
      }
    }

    // Laab pot stirring/tossing animation & Tom Saep ladle dip animation
    if (this.laabLadleGroup) {
      if (this.laabTossAnim > 0) {
        this.laabTossAnim = Math.max(0, this.laabTossAnim - dt * 4.2);
        const angle = (1 - this.laabTossAnim) * Math.PI * 2;
        this.laabLadleGroup.rotation.y = angle;
        this.laabLadleGroup.position.y = 0.22 + Math.sin(this.laabTossAnim * Math.PI) * 0.06;
        this.laabContentsGroup.rotation.y += dt * 7.5;
      } else {
        this.laabLadleGroup.position.y = THREE.MathUtils.lerp(this.laabLadleGroup.position.y, 0.22, 0.2);
      }
    }
    if (this.tomSaepLadleGroup) {
      if (this.tomSaepDipAnim > 0) {
        this.tomSaepDipAnim = Math.max(0, this.tomSaepDipAnim - dt * 3.0);
        this.tomSaepLadleGroup.position.y = 0.38 + Math.sin(this.tomSaepDipAnim * Math.PI) * 0.14;
      } else {
        this.tomSaepLadleGroup.position.y = 0.38 + Math.sin(this.elapsed * 2.2) * 0.008;
      }
    }

    // Periodic steam rising from the simmering Tom Saep clay pot!
    if (Math.random() < dt * 4.2) {
      const mat = new THREE.SpriteMaterial({ map: this.smokeTex, color: '#f8e6dc', transparent: true, opacity: 0.24, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.setScalar(0.14 + Math.random() * 0.08);
      sp.position.set(TOMSAEP_POS.x + (Math.random() - 0.5) * 0.14, TOMSAEP_POS.y + 0.42, TOMSAEP_POS.z + (Math.random() - 0.5) * 0.14);
      this.scene.add(sp);
      this.particles.push({
        sprite: sp,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.07, 0.52 + Math.random() * 0.2, 0),
        life: 0,
        maxLife: 1.4 + Math.random() * 0.4,
        grow: 0.26,
        kind: 'steam',
      });
    }

    // Gentle tropical breeze swaying banana leaves + oscillating fan
    for (let i = 0; i < this.bananaLeaves.length; i++) {
      const leaf = this.bananaLeaves[i];
      leaf.rotation.x = Math.sin(this.elapsed * 0.85 + i * 0.9) * 0.032;
    }
    if (this.fanBladesObj) {
      this.fanBladesObj.rotation.z -= dt * 16.5;
    }
    if (this.fanHeadGroup) {
      this.fanHeadGroup.rotation.y = -Math.PI * 0.72 + Math.sin(this.elapsed * 0.85) * 0.45;
    }

    // Spawn soft charcoal grill smoke, occasional glowing embers & bamboo steamer steam
    if (Math.random() < dt * 2.8) {
      const eMat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: '#ff8a36',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ember = new THREE.Sprite(eMat);
      ember.scale.setScalar(0.055 + Math.random() * 0.03);
      ember.position.set(GRILL_POS.x + (Math.random() - 0.5) * 0.32, GRILL_POS.y + 0.38, GRILL_POS.z + (Math.random() - 0.5) * 0.2);
      this.scene.add(ember);
      this.particles.push({
        sprite: ember,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.22, 0.72 + Math.random() * 0.35, (Math.random() - 0.5) * 0.14),
        life: 0,
        maxLife: 0.95 + Math.random() * 0.5,
        grow: -0.04,
        kind: 'ember',
      });
    }
    if (Math.random() < dt * 7.5) {
      const mat = new THREE.SpriteMaterial({ map: this.smokeTex, color: '#d8ccc0', transparent: true, opacity: 0.28, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.setScalar(0.18 + Math.random() * 0.12);
      sp.position.set(GRILL_POS.x + (Math.random() - 0.5) * 0.26, GRILL_POS.y + 0.44, GRILL_POS.z + (Math.random() - 0.5) * 0.2);
      this.scene.add(sp);
      this.particles.push({
        sprite: sp,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.14, 0.58 + Math.random() * 0.28, -0.05),
        life: 0,
        maxLife: 1.9 + Math.random() * 0.8,
        grow: 0.36,
        kind: 'smoke',
      });
    }
    if (Math.random() < dt * 5.0) {
      const mat = new THREE.SpriteMaterial({ map: this.smokeTex, color: '#f4f0e8', transparent: true, opacity: 0.24, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.setScalar(0.15 + Math.random() * 0.1);
      sp.position.set(STEAMER_POS.x + (Math.random() - 0.5) * 0.14, STEAMER_POS.y + 0.50, STEAMER_POS.z + (Math.random() - 0.5) * 0.14);
      this.scene.add(sp);
      this.particles.push({
        sprite: sp,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.08, 0.52 + Math.random() * 0.2, 0),
        life: 0,
        maxLife: 1.5 + Math.random() * 0.5,
        grow: 0.28,
        kind: 'steam',
      });
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'splash') {
        p.vel.y -= 5.8 * dt;
      }
      p.sprite.position.addScaledVector(p.vel, dt);
      p.sprite.scale.addScalar(p.grow * dt);
      const lifeRatio = 1 - p.life / p.maxLife;
      const peak = p.kind === 'splash' ? 0.88 : p.kind === 'ember' ? 0.95 : 0.28;
      p.sprite.material.opacity = peak * Math.sin(lifeRatio * Math.PI * 0.85);
    }

    // Update flying ingredient arcs
    for (let i = this.flyingItems.length - 1; i >= 0; i--) {
      const f = this.flyingItems[i];
      f.t += dt;
      if (f.t < 0) continue;
      const u = Math.min(1, f.t / f.duration);
      f.mesh.position.lerpVectors(f.start, f.end, u);
      f.mesh.position.y += Math.sin(u * Math.PI) * 0.36;
      f.mesh.rotation.x += dt * 7;
      f.mesh.rotation.z += dt * 5;
      if (u >= 1) {
        this.scene.remove(f.mesh);
        this.flyingItems.splice(i, 1);
      }
    }

    // Drift dust motes, fireflies & rising Thai Sky Lanterns (โคมลอยอีสาน!)
    this.dustMotes.rotation.y += dt * 0.025;
    this.fireflies.position.y = Math.sin(this.elapsed * 0.9) * 0.16;
    this.fireflies.rotation.y -= dt * 0.03;
    const showLanterns = this.homeDuskRatio > 0.22;
    for (const l of this.skyLanterns) {
      l.group.visible = showLanterns;
      if (!showLanterns) continue;
      l.group.position.y += dt * l.speed;
      if (l.group.position.y > 26) l.group.position.y = 2.4;
      l.group.position.x = l.baseX + Math.sin(this.elapsed * 0.55 + l.phase) * 1.1;
      l.group.rotation.y += dt * 0.25;
    }
    if (this.rivalChefRig && this.rivalChefRig.root.visible) {
      this.rivalChefRig.rightArm.rotation.x = -0.75 + Math.sin(this.elapsed * 14) * 0.45;
      this.rivalChefRig.body.position.y = this.rivalChefRig.baseBodyY + Math.abs(Math.sin(this.elapsed * 14)) * 0.03;
    }
    this.town.update(dt);
    this.familyHome.update(dt, this.elapsed, this.homeDuskRatio);
    this.village.update(dt, this.elapsed, this.homeDuskRatio, this.companionDogActive ? this.chef.pos : null);

    if (this.graphicsQuality === 'low') {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }
}
