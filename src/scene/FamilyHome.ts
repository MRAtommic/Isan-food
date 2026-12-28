import * as THREE from 'three';
import {
  buildProceduralLotusFlower,
  createDisplacedRock,
  createVolumetricLightMaterial,
  createWaterShaderMaterial,
} from './RenderEffects';
import {
  PbrTextureSet,
  createPhaKhaoMaTextures,
  createShopSignTexture,
  createSoftGlowTexture,
} from '../textures';
import { ColliderBox } from './TownDistrict';

export const HOME_CENTER = new THREE.Vector3(-16.5, 0, -0.8);
export const HOME_FLOOR_Y = 0.24;

export const HOME_INTERACT_POS = {
  entrance: new THREE.Vector3(-16.5, 0.06, 4.95),
  living: new THREE.Vector3(-14.2, HOME_FLOOR_Y, 0.9),
  fatherBed: new THREE.Vector3(-18.6, HOME_FLOOR_Y, -1.6),
  dining: new THREE.Vector3(-14.3, HOME_FLOOR_Y, -2.0),
  studyDesk: new THREE.Vector3(-19.1, HOME_FLOOR_Y, 0.8),
  fishPond: new THREE.Vector3(-10.8, 0.06, 2.85),
};

export const HOME_COLLIDERS: ColliderBox[] = [
  // Back wall (z = -4.5)
  { minX: -21.2, maxX: -11.8, minZ: -4.68, maxZ: -4.32 },
  // Left wall (x = -21.1)
  { minX: -21.28, maxX: -20.92, minZ: -4.55, maxZ: 3.0 },
  // Right wall (x = -11.9)
  { minX: -12.08, maxX: -11.72, minZ: -4.55, maxZ: 3.0 },
  // Front wall left of doorway (doorway open X in [-17.65, -15.35])
  { minX: -21.2, maxX: -17.65, minZ: 2.75, maxZ: 3.08 },
  // Front wall right of doorway
  { minX: -15.35, maxX: -11.8, minZ: 2.75, maxZ: 3.08 },
  // Father's bed (back-left)
  { minX: -20.65, maxX: -18.55, minZ: -4.18, maxZ: -2.18 },
  // Kitchen counter against back-right wall
  { minX: -16.1, maxX: -12.2, minZ: -4.35, maxZ: -3.55 },
  // Family dining table
  { minX: -15.15, maxX: -13.45, minZ: -2.42, maxZ: -1.42 },
  // Living room sofa (right wall)
  { minX: -13.05, maxX: -12.12, minZ: -0.25, maxZ: 1.95 },
  // Living room coffee table
  { minX: -14.55, maxX: -13.65, minZ: 0.42, maxZ: 1.32 },
  // Sibling study desk (front-left)
  { minX: -20.65, maxX: -19.55, minZ: 0.2, maxZ: 1.65 },
  // Family fish pond (prevent walking into water)
  { minX: -11.45, maxX: -9.15, minZ: 0.25, maxZ: 2.55 },
];

interface SwimmingFish {
  group: THREE.Group;
  angle: number;
  radius: number;
  speed: number;
  depth: number;
}

export class FamilyHome {
  readonly group = new THREE.Group();
  readonly pondHitbox: THREE.Object3D;
  readonly bedHitbox: THREE.Object3D;
  readonly diningHitbox: THREE.Object3D;
  floorMesh!: THREE.Mesh;
  private roofGroup = new THREE.Group();

  private waterMat: THREE.ShaderMaterial;
  private sunbeamMats: THREE.ShaderMaterial[] = [];
  private yardGrassMesh: THREE.InstancedMesh | null = null;
  private yardGrassShader: { uniforms: { uTime: { value: number } } } | null = null;
  private fishes: SwimmingFish[] = [];
  private tvScreenMat!: THREE.MeshStandardMaterial;
  private warmLights: THREE.PointLight[] = [];
  private warmEmissives: THREE.MeshStandardMaterial[] = [];
  private dustPoints!: THREE.Points;
  private steamSprites: { sprite: THREE.Sprite; phase: number; baseY: number }[] = [];
  private ceilingFan: THREE.Object3D | null = null;
  private acUnitGroup = new THREE.Group();
  private cinemaUpgradeGroup = new THREE.Group();
  private pondLanternsGroup = new THREE.Group();
  private feastTableGroup = new THREE.Group();

  constructor(
    private woodTex: PbrTextureSet,
    private bambooTex: PbrTextureSet,
    private clayTex: PbrTextureSet
  ) {
    this.waterMat = createWaterShaderMaterial();
    this.buildHouseStructure();
    this.buildLivingRoomFurniture();
    this.buildFatherBedroomFurniture();
    this.buildKitchenAndDiningFurniture();
    this.buildSiblingStudyCorner();
    this.buildFrontGardenAndFishPond();
    this.buildVolumetricSunbeamsAndParticles();
    this.buildHomeUpgradeMeshes();

    // Invisible click hitboxes for easy tap/click interaction inside & around home
    const mkHit = (pos: THREE.Vector3, size: [number, number, number], tag: string) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(...size),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      m.position.set(pos.x, pos.y + size[1] / 2, pos.z);
      m.userData.homeAction = tag;
      this.group.add(m);
      return m;
    };
    this.pondHitbox = mkHit(new THREE.Vector3(-10.3, 0.05, 1.4), [3.0, 1.1, 3.0], 'fishing');
    this.bedHitbox = mkHit(new THREE.Vector3(-19.6, HOME_FLOOR_Y, -3.15), [2.2, 1.2, 2.2], 'father_care');
    this.diningHitbox = mkHit(new THREE.Vector3(-14.3, HOME_FLOOR_Y, -1.92), [2.1, 1.1, 1.5], 'family_meal');
  }

  private buildHouseStructure(): void {
    const cx = HOME_CENTER.x;
    const cz = HOME_CENTER.z;

    const teakMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.56,
      metalness: 0.04,
      color: '#a87446',
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.62,
      color: '#5a3a22',
    });
    const creamPlasterMat = new THREE.MeshStandardMaterial({
      color: '#efe5d4',
      roughness: 0.88,
      metalness: 0.0,
    });
    const roofTileMat = new THREE.MeshStandardMaterial({
      map: this.clayTex.map,
      normalMap: this.clayTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#8f3f26',
      roughness: 0.72,
    });
    const concreteBaseMat = new THREE.MeshStandardMaterial({ color: '#aba296', roughness: 0.92 });

    // Raised concrete foundation + polished teak wooden floor deck
    const base = new THREE.Mesh(new THREE.BoxGeometry(9.4, HOME_FLOOR_Y, 7.6), concreteBaseMat);
    base.position.set(cx, HOME_FLOOR_Y / 2, cz);
    base.receiveShadow = true;
    this.group.add(base);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.04, 7.4), teakMat);
    floor.position.set(cx, HOME_FLOOR_Y, cz);
    floor.receiveShadow = true;
    this.floorMesh = floor;
    this.group.add(floor);

    // Front porch (ชานบ้าน) + steps onto sidewalk
    const porch = new THREE.Mesh(new THREE.BoxGeometry(8.2, HOME_FLOOR_Y - 0.04, 1.55), teakMat);
    porch.position.set(cx, (HOME_FLOOR_Y - 0.04) / 2, 3.65);
    porch.receiveShadow = true;
    porch.castShadow = true;
    this.group.add(porch);

    for (let s = 0; s < 2; s++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.09, 0.34), darkWoodMat);
      step.position.set(cx, 0.045 + s * 0.09, 4.78 - s * 0.32);
      step.receiveShadow = true;
      step.castShadow = true;
      this.group.add(step);
    }

    // Porch wooden railings (left & right of entry stairs)
    for (const rx of [-19.2, -13.8]) {
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.06, 0.07), darkWoodMat);
      railTop.position.set(rx, HOME_FLOOR_Y + 0.72, 4.36);
      railTop.castShadow = true;
      this.group.add(railTop);
      for (let b = -1.1; b <= 1.11; b += 0.44) {
        const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.05), darkWoodMat);
        baluster.position.set(rx + b, HOME_FLOOR_Y + 0.36, 4.36);
        this.group.add(baluster);
      }
    }

    // Exterior & interior walls (2.9m tall, open front doorway + airy windows!)
    const wallH = 2.95;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(9.2, wallH, 0.18), creamPlasterMat);
    backWall.position.set(cx, HOME_FLOOR_Y + wallH / 2, -4.5);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.group.add(backWall);

    // Lower teak wainscoting along back wall
    const backWainscot = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.95, 0.21), darkWoodMat);
    backWainscot.position.set(cx, HOME_FLOOR_Y + 0.475, -4.5);
    this.group.add(backWainscot);

    // Side walls with window cutouts (left & right walls built from bottom sill + top lintel + pillars)
    const buildWindowWall = (wx: number) => {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, 7.4), creamPlasterMat);
      sill.position.set(wx, HOME_FLOOR_Y + 0.525, cz);
      sill.castShadow = true;
      sill.receiveShadow = true;
      this.group.add(sill);

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.65, 7.4), creamPlasterMat);
      lintel.position.set(wx, HOME_FLOOR_Y + wallH - 0.325, cz);
      lintel.castShadow = true;
      this.group.add(lintel);

      for (const pz of [-4.0, -0.8, 2.4]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.20, 1.35, 1.05), creamPlasterMat);
        pier.position.set(wx, HOME_FLOOR_Y + 1.65, pz);
        pier.castShadow = true;
        this.group.add(pier);
      }
      // Wooden window frames
      for (const wz of [-2.4, 0.8]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 1.85), darkWoodMat);
        frame.position.set(wx, HOME_FLOOR_Y + 1.05, wz);
        this.group.add(frame);
      }
    };
    buildWindowWall(-21.1);
    buildWindowWall(-11.9);

    // Front wall left & right of wide open doorway (doorway X in [-17.65, -15.35])
    const buildFrontSegment = (minX: number, maxX: number) => {
      const w = maxX - minX;
      const midX = (minX + maxX) / 2;
      const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 1.05, 0.18), creamPlasterMat);
      lower.position.set(midX, HOME_FLOOR_Y + 0.525, 2.9);
      lower.castShadow = true;
      lower.receiveShadow = true;
      this.group.add(lower);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(w, 0.65, 0.18), creamPlasterMat);
      upper.position.set(midX, HOME_FLOOR_Y + wallH - 0.325, 2.9);
      upper.castShadow = true;
      this.group.add(upper);

      for (const px of [minX + 0.35, maxX - 0.35]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.3, 0.18), creamPlasterMat);
        pillar.position.set(px, HOME_FLOOR_Y + 1.65, 2.9);
        pillar.castShadow = true;
        this.group.add(pillar);
      }
    };
    buildFrontSegment(-21.1, -17.65);
    buildFrontSegment(-15.35, -11.9);

    // Doorway header beam + carved wooden house signboard ("บ้านสวนครอบครัว")
    const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 0.22), darkWoodMat);
    doorHeader.position.set(cx, HOME_FLOOR_Y + wallH - 0.28, 2.9);
    this.group.add(doorHeader);

    const signTex = createShopSignTexture('บ้านสวนครอบครัว', 'บ้านพ่อ · แม่ · น้อง (เดินเข้าไปข้างในได้)', '#4a2e18', '#f8d896', '#7d4d25');
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.72, 0.08),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42 })
    );
    signBoard.position.set(cx, HOME_FLOOR_Y + wallH + 0.12, 4.44);
    signBoard.castShadow = true;
    this.group.add(signBoard);

    // Corner teak pillars supporting pitched Thai Isan gabled roof
    const pillarPositions: [number, number][] = [
      [-21.05, -4.45], [-11.95, -4.45], [-21.05, 2.85], [-11.95, 2.85],
      [-20.4, 4.35], [-17.65, 4.35], [-15.35, 4.35], [-12.6, 4.35],
    ];
    for (const [px, pz] of pillarPositions) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, wallH, 0.18), darkWoodMat);
      col.position.set(px, HOME_FLOOR_Y + wallH / 2, pz);
      col.castShadow = true;
      this.group.add(col);
    }

    // Semi-transparent-from-above? No, solid pitched terracotta gable roof high enough (y=3.2..4.8) so 3rd/1st person cameras see cleanly inside!
    const roofSlopeW = 5.45;
    const roofLen = 10.6;
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(roofLen, 0.14, roofSlopeW), roofTileMat);
    roofL.position.set(cx, HOME_FLOOR_Y + wallH + 0.78, cz - 1.95);
    roofL.rotation.x = -0.34;
    roofL.castShadow = true;
    this.roofGroup.add(roofL);

    const roofR = new THREE.Mesh(new THREE.BoxGeometry(roofLen, 0.14, roofSlopeW + 0.75), roofTileMat);
    roofR.position.set(cx, HOME_FLOOR_Y + wallH + 0.68, cz + 2.3);
    roofR.rotation.x = 0.34;
    roofR.castShadow = true;
    this.roofGroup.add(roofR);
    this.group.add(this.roofGroup);

    // Warm porch lantern (Emissive Lighting + PointLight)
    const porchBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff1cc',
      emissive: '#ffb84d',
      emissiveIntensity: 3.0,
      roughness: 0.2,
    });
    this.warmEmissives.push(porchBulbMat);
    const porchLantern = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), porchBulbMat);
    porchLantern.position.set(cx, HOME_FLOOR_Y + wallH - 0.15, 3.65);
    this.group.add(porchLantern);
    const porchLight = new THREE.PointLight('#ffbd63', 2.4, 9.5, 1.7);
    porchLight.position.set(cx, HOME_FLOOR_Y + wallH - 0.35, 3.65);
    this.group.add(porchLight);
    this.warmLights.push(porchLight);

    // Soft interior ceiling ambient glow
    const interiorLight = new THREE.PointLight('#ffe0b2', 2.8, 12.0, 1.5);
    interiorLight.position.set(cx, HOME_FLOOR_Y + wallH - 0.4, cz - 0.3);
    this.group.add(interiorLight);
    this.warmLights.push(interiorLight);

    // Spinning wooden ceiling fan in center of house
    const fanGroup = new THREE.Group();
    fanGroup.position.set(cx, HOME_FLOOR_Y + wallH - 0.18, cz + 0.2);
    const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.14, 14), darkWoodMat);
    fanGroup.add(fanHub);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.02, 0.14), teakMat);
      blade.position.set(Math.cos(a) * 0.42, -0.02, Math.sin(a) * 0.42);
      blade.rotation.y = -a;
      fanGroup.add(blade);
    }
    this.ceilingFan = fanGroup;
    this.group.add(fanGroup);
  }

  private buildLivingRoomFurniture(): void {
    const y = HOME_FLOOR_Y;
    const teakMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.54,
      color: '#7d4d26',
    });
    const cushionMat = new THREE.MeshStandardMaterial({ color: '#c8b498', roughness: 0.88 });
    const pillowTex = createPhaKhaoMaTextures(0);
    const pillowMat = new THREE.MeshStandardMaterial({ map: pillowTex.map, roughness: 0.85 });

    // Woven Isan Reed Mat (เสื่อกก)
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.018, 2.35),
      new THREE.MeshStandardMaterial({
        map: this.bambooTex.map,
        normalMap: this.bambooTex.normalMap,
        color: '#c9a66b',
        roughness: 0.84,
      })
    );
    matMesh.position.set(-13.85, y + 0.015, 0.88);
    matMesh.receiveShadow = true;
    this.group.add(matMesh);

    // Teak Wooden Sofa against right wall (x = -12.55, z = 0.85)
    const sofa = new THREE.Group();
    sofa.position.set(-12.55, y, 0.85);
    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.24, 2.05), teakMat);
    sofaBase.position.y = 0.22;
    sofaBase.castShadow = true;
    sofa.add(sofaBase);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 2.05), teakMat);
    sofaBack.position.set(0.32, 0.58, 0);
    sofaBack.castShadow = true;
    sofa.add(sofaBack);
    for (const sz of [-0.96, 0.96]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.12), teakMat);
      arm.position.set(0, 0.44, sz);
      sofa.add(arm);
    }
    for (let c = -1; c <= 1; c++) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.12, 0.60), cushionMat);
      seat.position.set(-0.04, 0.38, c * 0.62);
      seat.castShadow = true;
      sofa.add(seat);
      const backC = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.56), c === 0 ? pillowMat : cushionMat);
      backC.position.set(0.20, 0.60, c * 0.62);
      sofa.add(backC);
    }
    this.group.add(sofa);

    // Wooden Coffee Table + Ceramic Teapot & Cups
    const ct = new THREE.Group();
    ct.position.set(-14.08, y, 0.85);
    const ctTop = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.92), teakMat);
    ctTop.position.y = 0.42;
    ctTop.castShadow = true;
    ctTop.receiveShadow = true;
    ct.add(ctTop);
    for (const lx of [-0.32, 0.32]) {
      for (const lz of [-0.38, 0.38]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.40, 0.06), teakMat);
        leg.position.set(lx, 0.20, lz);
        ct.add(leg);
      }
    }
    const ceramicMat = new THREE.MeshStandardMaterial({ color: '#e6dfd1', roughness: 0.32 });
    const teapot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), ceramicMat);
    teapot.scale.set(1, 0.78, 1);
    teapot.position.set(0, 0.50, -0.1);
    ct.add(teapot);
    for (const cz of [0.14, 0.28]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.055, 10), ceramicMat);
      cup.position.set(0.12, 0.47, cz);
      ct.add(cup);
    }
    this.group.add(ct);

    // TV Console + Glowing Emissive Smart TV facing sofa (near front-right wall)
    const tvGroup = new THREE.Group();
    tvGroup.position.set(-13.6, y, 2.52);
    const tvCabinet = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.48, 0.42), teakMat);
    tvCabinet.position.y = 0.24;
    tvCabinet.castShadow = true;
    tvGroup.add(tvCabinet);
    const tvFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.68, 0.06),
      new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.35, metalness: 0.4 })
    );
    tvFrame.position.set(0, 0.88, 0);
    tvFrame.castShadow = true;
    tvGroup.add(tvFrame);
    this.tvScreenMat = new THREE.MeshStandardMaterial({
      color: '#4ea3d9',
      emissive: '#3b8ec4',
      emissiveIntensity: 1.45,
      roughness: 0.15,
    });
    const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.58), this.tvScreenMat);
    tvScreen.position.set(0, 0.88, -0.036);
    tvScreen.rotation.y = Math.PI;
    tvGroup.add(tvScreen);
    this.group.add(tvGroup);

    // Framed Family Photo + Wall Clock on right wall
    const frameMat = new THREE.MeshStandardMaterial({ color: '#5c3b1e', roughness: 0.55 });
    const photoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.56, 0.72), frameMat);
    photoFrame.position.set(-12.02, y + 1.85, 0.85);
    this.group.add(photoFrame);
    const photoCanvas = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.46),
      new THREE.MeshStandardMaterial({ color: '#e6c89c', roughness: 0.7 })
    );
    photoCanvas.position.set(-12.05, y + 1.85, 0.85);
    photoCanvas.rotation.y = -Math.PI / 2;
    this.group.add(photoCanvas);
  }

  private buildFatherBedroomFurniture(): void {
    const y = HOME_FLOOR_Y;
    const teakMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.55,
      color: '#6e4222',
    });
    const phaTex = createPhaKhaoMaTextures(1);
    const blanketMat = new THREE.MeshStandardMaterial({
      map: phaTex.map,
      bumpMap: phaTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.88,
    });
    const sheetMat = new THREE.MeshStandardMaterial({ color: '#f2ece1', roughness: 0.85 });

    // Solid Teak Bed for Father's recovery (back-left)
    const bed = new THREE.Group();
    bed.position.set(-19.6, y, -3.2);
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.28, 2.05), teakMat);
    bedFrame.position.y = 0.26;
    bedFrame.castShadow = true;
    bed.add(bedFrame);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.92, 0.12), teakMat);
    headboard.position.set(0, 0.62, -1.02);
    headboard.castShadow = true;
    bed.add(headboard);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.18, 1.94), sheetMat);
    mattress.position.y = 0.46;
    mattress.receiveShadow = true;
    bed.add(mattress);
    // Pha Khao Ma woven blanket draped over lower 2/3 of bed
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.10, 1.28), blanketMat);
    blanket.position.set(0, 0.53, 0.30);
    blanket.castShadow = true;
    bed.add(blanket);
    // Two plump pillows
    for (const px of [-0.42, 0.42]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.36), sheetMat);
      pil.position.set(px, 0.60, -0.70);
      pil.castShadow = true;
      bed.add(pil);
    }
    this.group.add(bed);

    // Nightstand + Warm Emissive Bedside Lamp + Herbal Medicine Bottles
    const ns = new THREE.Group();
    ns.position.set(-18.25, y, -3.85);
    const nsBox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.48), teakMat);
    nsBox.position.y = 0.26;
    nsBox.castShadow = true;
    ns.add(nsBox);
    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: '#9c7848', roughness: 0.4, metalness: 0.5 })
    );
    lampBase.position.y = 0.59;
    ns.add(lampBase);
    const lampShadeMat = new THREE.MeshStandardMaterial({
      color: '#ffecd0',
      emissive: '#ffaa44',
      emissiveIntensity: 2.6,
      roughness: 0.4,
    });
    this.warmEmissives.push(lampShadeMat);
    const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.16, 14), lampShadeMat);
    lampShade.position.y = 0.74;
    ns.add(lampShade);
    const bedLight = new THREE.PointLight('#ffb75e', 1.8, 5.2, 1.8);
    bedLight.position.set(0, 0.82, 0);
    ns.add(bedLight);
    this.warmLights.push(bedLight);
    // Medicine bottle + glass of water
    const medBottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.09, 10),
      new THREE.MeshStandardMaterial({ color: '#3b8c52', roughness: 0.3 })
    );
    medBottle.position.set(0.16, 0.565, 0.12);
    ns.add(medBottle);
    this.group.add(ns);

    // Father's wooden walking cane leaning near the bed headboard
    const caneMat = new THREE.MeshStandardMaterial({ color: '#4d2b15', roughness: 0.45 });
    const caneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.88, 8), caneMat);
    caneShaft.position.set(-18.58, y + 0.44, -2.25);
    caneShaft.rotation.z = -0.18;
    caneShaft.castShadow = true;
    this.group.add(caneShaft);
    const caneHook = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.015, 6, 12, Math.PI), caneMat);
    caneHook.position.set(-18.52, y + 0.86, -2.25);
    this.group.add(caneHook);
  }

  private buildKitchenAndDiningFurniture(): void {
    const y = HOME_FLOOR_Y;
    const teakMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.55,
      color: '#7a4b25',
    });
    const counterMat = new THREE.MeshStandardMaterial({ color: '#d8cec0', roughness: 0.65 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6dc', roughness: 0.25, metalness: 0.82 });

    // Home kitchen counter along back-right wall
    const kc = new THREE.Group();
    kc.position.set(-14.15, y, -3.95);
    const kcBody = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.82, 0.68), counterMat);
    kcBody.position.y = 0.41;
    kcBody.castShadow = true;
    kcBody.receiveShadow = true;
    kc.add(kcBody);
    const kcTop = new THREE.Mesh(new THREE.BoxGeometry(3.76, 0.06, 0.72), teakMat);
    kcTop.position.y = 0.84;
    kc.add(kcTop);
    // Stainless steel kettle on home stove (steam particles rise from here!)
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), steelMat);
    kettle.scale.set(1, 0.8, 1);
    kettle.position.set(-0.65, 0.95, 0.02);
    kc.add(kettle);
    // Traditional pantry cabinet (ตู้กับข้าว)
    const pantry = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.55, 0.52), teakMat);
    pantry.position.set(1.38, 0.775, 0);
    pantry.castShadow = true;
    kc.add(pantry);
    this.group.add(kc);

    // Family Dining Table + 4 Wooden Chairs + Sticky Rice Katip & Plates
    const dt = new THREE.Group();
    dt.position.set(-14.3, y, -1.92);
    const dtTop = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 0.96), teakMat);
    dtTop.position.y = 0.74;
    dtTop.castShadow = true;
    dtTop.receiveShadow = true;
    dt.add(dtTop);
    for (const lx of [-0.72, 0.72]) {
      for (const lz of [-0.40, 0.40]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), teakMat);
        leg.position.set(lx, 0.36, lz);
        dt.add(leg);
      }
    }
    // 4 chairs around dining table
    const chairOffsets: [number, number, number][] = [
      [-0.45, -0.68, 0],
      [0.45, -0.68, 0],
      [-0.45, 0.68, Math.PI],
      [0.45, 0.68, Math.PI],
    ];
    for (const [cx, cz, ry] of chairOffsets) {
      const ch = new THREE.Group();
      ch.position.set(cx, 0, cz);
      ch.rotation.y = ry;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), teakMat);
      seat.position.y = 0.44;
      ch.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.05), teakMat);
      back.position.set(0, 0.68, -0.18);
      ch.add(back);
      dt.add(ch);
    }
    // Katip & ceramic bowls on dining table
    const katip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.075, 0.14, 14),
      new THREE.MeshStandardMaterial({ map: this.bambooTex.map, roughness: 0.75 })
    );
    katip.position.set(0, 0.84, 0);
    dt.add(katip);
    const plateMat = new THREE.MeshStandardMaterial({ color: '#f0ebe1', roughness: 0.35 });
    for (const px of [-0.42, 0.42]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.025, 16), plateMat);
      p.position.set(px, 0.785, 0.14);
      dt.add(p);
    }
    this.group.add(dt);

    // Woven bamboo pendant lamp over dining table (Emissive Lighting)
    const pendantMat = new THREE.MeshStandardMaterial({
      color: '#ffdfaa',
      emissive: '#ffaa40',
      emissiveIntensity: 2.2,
      roughness: 0.5,
    });
    this.warmEmissives.push(pendantMat);
    const pendant = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.24, 14, 1, true), pendantMat);
    pendant.position.set(-14.3, y + 2.25, -1.92);
    this.group.add(pendant);
  }

  private buildSiblingStudyCorner(): void {
    const y = HOME_FLOOR_Y;
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.58,
      color: '#9c6e42',
    });

    const desk = new THREE.Group();
    desk.position.set(-20.1, y, 0.92);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 1.32), woodMat);
    top.position.y = 0.72;
    top.castShadow = true;
    desk.add(top);
    for (const dz of [-0.58, 0.58]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.70, 0.06), woodMat);
      side.position.set(0, 0.35, dz);
      desk.add(side);
    }
    // Stack of colorful school notebooks
    const bookColors = ['#3b75b5', '#c8503c', '#4b8f56'];
    bookColors.forEach((col, i) => {
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.032, 0.32),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 })
      );
      b.position.set(-0.08, 0.76 + i * 0.033, -0.24);
      b.rotation.y = (i - 1) * 0.08;
      desk.add(b);
    });
    // Glowing study desk lamp (Emissive)
    const studyGlow = new THREE.MeshStandardMaterial({
      color: '#fff6d8',
      emissive: '#ffd278',
      emissiveIntensity: 2.5,
      roughness: 0.25,
    });
    this.warmEmissives.push(studyGlow);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), studyGlow);
    bulb.position.set(-0.14, 1.05, 0.38);
    desk.add(bulb);
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.018, 0.32, 8),
      new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.4 })
    );
    arm.position.set(-0.18, 0.88, 0.42);
    desk.add(arm);
    this.group.add(desk);
  }

  private buildFrontGardenAndFishPond(): void {
    // 1. Family Fish Pond with Custom GLSL Water Shader (x = -10.3, z = 1.4)
    const px = -10.3;
    const pz = 1.4;
    const pondWater = new THREE.Mesh(new THREE.CircleGeometry(1.55, 28), this.waterMat);
    pondWater.rotation.x = -Math.PI / 2;
    pondWater.position.set(px, 0.05, pz);
    this.group.add(pondWater);

    // Noise-Displaced natural mossy garden rocks around the pond rim
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + 0.15;
      const r = 1.56 + (i % 2) * 0.12;
      const rock = createDisplacedRock(0.22 + (i % 3) * 0.08, i * 3.7 + 19.1, i % 2 === 0 ? '#787166' : '#636958');
      rock.position.set(px + Math.cos(ang) * r, 0.08, pz + Math.sin(ang) * r);
      this.group.add(rock);
    }

    // Procedural Lotus Flowers floating on pond
    for (let i = 0; i < 3; i++) {
      const ang = i * 2.1 + 0.5;
      const lotus = buildProceduralLotusFlower();
      lotus.scale.setScalar(0.85 + i * 0.12);
      lotus.position.set(px + Math.cos(ang) * 0.72, 0.06, pz + Math.sin(ang) * 0.72);
      this.group.add(lotus);
    }

    // Animated swimming fish (ปลานิล / ปลาคราฟ) circling inside the pond!
    const fishColors = ['#d9652b', '#e6a838', '#4f7a68', '#c94828'];
    for (let i = 0; i < 4; i++) {
      const fg = new THREE.Group();
      const fMat = new THREE.MeshStandardMaterial({ color: fishColors[i], roughness: 0.35 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), fMat);
      body.scale.set(2.2, 0.65, 0.85);
      fg.add(body);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 4), fMat);
      tail.rotation.z = Math.PI / 2;
      tail.position.x = -0.14;
      fg.add(tail);
      this.group.add(fg);
      this.fishes.push({
        group: fg,
        angle: (i / 4) * Math.PI * 2,
        radius: 0.45 + (i % 2) * 0.42,
        speed: 0.55 + i * 0.12,
        depth: 0.025,
      });
    }

    // Small wooden fishing dock plank at front edge of pond
    const dock = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.08, 0.65),
      new THREE.MeshStandardMaterial({ map: this.woodTex.map, roughness: 0.72, color: '#8f6239' })
    );
    dock.position.set(px - 0.15, 0.09, pz + 1.55);
    dock.receiveShadow = true;
    dock.castShadow = true;
    this.group.add(dock);

    // Instanced Foliage: swaying garden grass & pond reeds around the family home yard!
    const bladeGeo = new THREE.ConeGeometry(0.045, 0.46, 4);
    bladeGeo.translate(0, 0.23, 0);
    const grassMat = new THREE.MeshStandardMaterial({
      color: '#4f8a3e',
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      this.yardGrassShader = shader as unknown as { uniforms: { uTime: { value: number } } };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float sway = sin(uTime * 2.1 + instanceMatrix[3][0] * 0.9 + instanceMatrix[3][2] * 0.7) * 0.08 * (position.y / 0.46);
          transformed.x += sway;
          transformed.z += sway * 0.5;`
        );
    };

    const count = 180;
    const inst = new THREE.InstancedMesh(bladeGeo, grassMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      let gx = 0;
      let gz = 0;
      if (i < 90) {
        // Reeds & grass around fish pond
        const a = (i / 90) * Math.PI * 2 + Math.sin(i * 3.1) * 0.2;
        const r = 1.65 + (i % 5) * 0.16;
        gx = px + Math.cos(a) * r;
        gz = pz + Math.sin(a) * r;
      } else {
        // Lush garden grass along sides of house
        const idx = i - 90;
        const leftSide = idx % 2 === 0;
        gx = leftSide ? -21.5 - (idx % 5) * 0.28 : -11.4 + (idx % 4) * 0.26;
        gz = -4.2 + ((idx * 17) % 85) * 0.1;
      }
      dummy.position.set(gx, 0.01, gz);
      dummy.rotation.set(0, (i * 1.7) % (Math.PI * 2), (Math.sin(i) * 0.15));
      const sc = 0.75 + (i % 4) * 0.24;
      dummy.scale.set(sc, sc * (i < 90 ? 1.25 : 0.9), sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.yardGrassMesh = inst;
    this.group.add(inst);
  }

  private buildVolumetricSunbeamsAndParticles(): void {
    // Volumetric Light Shafts slanting softly through the home windows!
    const beamSpots: [number, number, number, number][] = [
      [-19.8, HOME_FLOOR_Y + 1.4, -2.5, 0.42],
      [-13.0, HOME_FLOOR_Y + 1.4, 0.6, -0.38],
    ];
    for (const [bx, by, bz, rz] of beamSpots) {
      const mat = createVolumetricLightMaterial('#ffe2a8', 0.16);
      this.sunbeamMats.push(mat);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.95, 2.8, 16, 1, true), mat);
      cone.position.set(bx, by, bz);
      cone.rotation.z = rz;
      cone.rotation.x = 0.15;
      cone.renderOrder = 3;
      this.group.add(cone);
    }

    // Floating warm interior dust motes inside the home sunbeams (Particle Systems)
    const dustCount = 48;
    const pos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      pos[i * 3] = HOME_CENTER.x + (Math.random() - 0.5) * 8.2;
      pos[i * 3 + 1] = HOME_FLOOR_Y + 0.5 + Math.random() * 2.1;
      pos[i * 3 + 2] = HOME_CENTER.z + (Math.random() - 0.5) * 6.4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const glowTex = createSoftGlowTexture('rgba(255,235,180,0.9)', 'rgba(255,200,110,0)');
    this.dustPoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: '#ffe6b3',
        size: 0.065,
        map: glowTex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.group.add(this.dustPoints);

    // Rising kettle steam particles in home kitchen
    const steamTex = createSoftGlowTexture('rgba(245,242,235,0.45)', 'rgba(245,242,235,0)');
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0.35, depthWrite: false })
      );
      sp.scale.setScalar(0.16);
      sp.position.set(-14.8, HOME_FLOOR_Y + 1.08, -3.93);
      this.group.add(sp);
      this.steamSprites.push({ sprite: sp, phase: i * 0.25, baseY: HOME_FLOOR_Y + 1.05 });
    }
  }

  private buildHomeUpgradeMeshes(): void {
    const y = HOME_FLOOR_Y;
    // 1. Wall-mounted Air Conditioner in Father's bedroom (แอร์เย็นฉ่ำ!)
    const acBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.28, 0.22),
      new THREE.MeshStandardMaterial({ color: '#f4f6f8', roughness: 0.28 })
    );
    acBody.position.set(-19.5, y + 2.38, -4.32);
    this.acUnitGroup.add(acBody);
    const acLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.03, 0.02),
      new THREE.MeshStandardMaterial({ color: '#58e69a', emissive: '#38d984', emissiveIntensity: 3.0 })
    );
    acLed.position.set(-19.2, y + 2.33, -4.20);
    this.acUnitGroup.add(acLed);
    this.acUnitGroup.visible = false;
    this.group.add(this.acUnitGroup);

    // 2. Cinema Stereo Speakers & Gold Karaoke Mic Stand beside TV!
    const spkMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.4, metalness: 0.35 });
    const ringMat = new THREE.MeshStandardMaterial({ color: '#ffaa40', emissive: '#ff8822', emissiveIntensity: 2.2 });
    for (const sx of [-14.48, -12.72]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.92, 0.24), spkMat);
      tower.position.set(sx, y + 0.46, 2.52);
      tower.castShadow = true;
      this.cinemaUpgradeGroup.add(tower);
      const woofer = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 14), ringMat);
      woofer.position.set(sx, y + 0.62, 2.39);
      this.cinemaUpgradeGroup.add(woofer);
    }
    this.cinemaUpgradeGroup.visible = false;
    this.group.add(this.cinemaUpgradeGroup);

    // 3. Family Feast Hotpot & Golden Tableware on Dining Table!
    const potMat = new THREE.MeshStandardMaterial({ color: '#d8a642', roughness: 0.26, metalness: 0.85 });
    const hotpot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.14, 18), potMat);
    hotpot.position.set(-14.3, y + 0.84, -1.92);
    this.feastTableGroup.add(hotpot);
    const soup = new THREE.Mesh(
      new THREE.CircleGeometry(0.165, 16),
      new THREE.MeshStandardMaterial({ color: '#d94c1e', emissive: '#751c06', emissiveIntensity: 0.6 })
    );
    soup.rotation.x = -Math.PI / 2;
    soup.position.set(-14.3, y + 0.915, -1.92);
    this.feastTableGroup.add(soup);
    this.feastTableGroup.visible = false;
    this.group.add(this.feastTableGroup);

    // 4. Glowing Garden Lantern Posts around Front Fish Pond!
    const postMat = new THREE.MeshStandardMaterial({ color: '#4d3019', roughness: 0.7 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff3cc', emissive: '#ffba48', emissiveIntensity: 3.4 });
    const spots: [number, number][] = [[-11.6, 2.6], [-8.8, 2.5], [-8.8, 0.2], [-11.5, 0.2]];
    for (const [lx, lz] of spots) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.05, 8), postMat);
      p.position.set(lx, 0.52, lz);
      this.pondLanternsGroup.add(p);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), bulbMat);
      b.position.set(lx, 1.08, lz);
      this.pondLanternsGroup.add(b);
    }
    const pondGlow = new THREE.PointLight('#ffbd62', 2.4, 8.5, 1.6);
    pondGlow.position.set(-10.3, 1.4, 1.4);
    this.pondLanternsGroup.add(pondGlow);
    this.pondLanternsGroup.visible = false;
    this.group.add(this.pondLanternsGroup);
  }

  applyHomeUpgrades(owned: string[]): void {
    this.acUnitGroup.visible = owned.includes('home_ac');
    this.cinemaUpgradeGroup.visible = owned.includes('home_cinema');
    this.feastTableGroup.visible = owned.includes('home_feast');
    this.pondLanternsGroup.visible = owned.includes('home_pond_lights');
  }

  updateInteriorCutaway(chefPos: THREE.Vector3, isFirstPerson: boolean): void {
    const inside = chefPos.x >= -21.2 && chefPos.x <= -11.8 && chefPos.z >= -4.6 && chefPos.z <= 4.45;
    this.roofGroup.visible = !inside || isFirstPerson;
  }

  update(dt: number, elapsed: number, duskRatio: number): void {
    // 1. Water shader ripples
    if (this.waterMat.uniforms.uTime) {
      this.waterMat.uniforms.uTime.value = elapsed;
    }
    // 2. Instanced yard grass & pond reeds wind sway
    if (this.yardGrassShader) {
      this.yardGrassShader.uniforms.uTime.value = elapsed;
    }
    // 3. Volumetric sunbeams fade gently at dusk
    for (const m of this.sunbeamMats) {
      if (m.uniforms.uTime) m.uniforms.uTime.value = elapsed;
      if (m.uniforms.uOpacity) m.uniforms.uOpacity.value = 0.06 + (1 - duskRatio) * 0.14;
    }
    // 4. Swimming pond fish
    for (const f of this.fishes) {
      f.angle += dt * f.speed;
      const fx = -10.3 + Math.cos(f.angle) * f.radius;
      const fz = 1.4 + Math.sin(f.angle) * f.radius;
      f.group.position.set(fx, f.depth, fz);
      f.group.rotation.y = -f.angle + Math.PI / 2;
    }
    // 5. Ceiling fan rotation
    if (this.ceilingFan) {
      this.ceilingFan.rotation.y += dt * 2.8;
    }
    // 6. Subtle TV screen flicker
    if (this.tvScreenMat) {
      this.tvScreenMat.emissiveIntensity = 1.2 + Math.sin(elapsed * 3.2) * 0.22 + Math.cos(elapsed * 7.1) * 0.12;
    }
    // 7. Emissive home lights brighten warmly at dusk
    const lightBoost = 1.0 + duskRatio * 0.65;
    for (const l of this.warmLights) {
      l.intensity = 2.0 * lightBoost;
    }
    for (const m of this.warmEmissives) {
      m.emissiveIntensity = 2.1 * lightBoost;
    }
    // 8. Drifting dust motes & rising kettle steam
    if (this.dustPoints) {
      this.dustPoints.position.y = Math.sin(elapsed * 0.6) * 0.08;
    }
    for (const s of this.steamSprites) {
      s.phase = (s.phase + dt * 0.55) % 1.0;
      s.sprite.position.y = s.baseY + s.phase * 0.62;
      s.sprite.position.x = -14.8 + Math.sin(elapsed * 2.2 + s.phase * 5) * 0.04;
      s.sprite.scale.setScalar(0.12 + s.phase * 0.18);
      (s.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(s.phase * Math.PI) * 0.36;
    }
  }
}
