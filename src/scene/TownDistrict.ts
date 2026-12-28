import * as THREE from 'three';
import {
  createAsphaltRoadTextures,
  createShopSignTexture,
  createSidewalkTextures,
  createSoftGlowTexture,
} from '../textures';
import { ShopVenueId } from '../types';
import { CharacterRig, CharacterStyleOptions, DECK_Y } from './IsanWorld';
import { HOME_COLLIDERS } from './FamilyHome';
import { VILLAGE_COLLIDERS } from './IsanVillage';

export const SIDEWALK_Y = 0.06;
export const ROAD_Y = 0.015;

export const VENUE_POSITIONS: Record<ShopVenueId, THREE.Vector3> = {
  supermarket: new THREE.Vector3(-14.6, SIDEWALK_Y, 20.4),
  electronics: new THREE.Vector3(-1.4, SIDEWALK_Y, 20.2),
  market: new THREE.Vector3(14.8, SIDEWALK_Y, 26.2),
};

export const VENUE_NAMES: Record<ShopVenueId, string> = {
  supermarket: 'มาร์เก็ตอีสาน (เดินเข้าข้างในได้)',
  electronics: 'ไทยโฮม & เทค (เดินเข้าข้างในได้)',
  market: 'ตลาดสดใหญ่อีสาน (เนื้อ · หมู · ทะเล · ผัก · ลูกชิ้น)',
};

interface MovingVehicle {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  dir: 1 | -1;
  speed: number;
  laneZ: number;
}

interface StrollingPedestrian {
  rig: CharacterRig;
  axis: 'x' | 'z';
  dir: 1 | -1;
  speed: number;
  min: number;
  max: number;
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Exact solid AABB colliders for restaurant, supermarket walls/aisles/coolers, electronics building & all 5 market stalls */
export function resolveWorldCollisions(
  x: number,
  z: number,
  unlockedTableCount: number,
  radius = 0.30
): { x: number; z: number } {
  const boxes: ColliderBox[] = [
    // --- Restaurant ("ครัวอีสาน") ---
    { minX: -3.72, maxX: 3.72, minZ: -2.72, maxZ: -1.56 }, // Cooking counter
    { minX: -5.15, maxX: 5.15, minZ: -3.55, maxZ: -3.12 }, // Back bamboo wall
    { minX: -5.12, maxX: -4.80, minZ: -3.3, maxZ: 0.45 },  // Left rail
    { minX: 4.80, maxX: 5.12, minZ: -3.3, maxZ: 0.45 },    // Right rail
    { minX: -3.37, maxX: -1.93, minZ: 0.43, maxZ: 1.27 },  // Table 0
    { minX: 1.93, maxX: 3.37, minZ: 0.43, maxZ: 1.27 },    // Table 1
    // --- Supermarket ("มาร์เก็ตอีสาน") walls (front doorway X in [-16.9, -12.3] OPEN!) ---
    { minX: -20.9, maxX: -8.3, minZ: 30.35, maxZ: 30.95 },  // Back wall
    { minX: -20.95, maxX: -20.35, minZ: 18.0, maxZ: 30.8 }, // Left wall
    { minX: -8.85, maxX: -8.25, minZ: 18.0, maxZ: 30.8 },   // Right wall
    { minX: -20.9, maxX: -16.9, minZ: 17.95, maxZ: 18.55 }, // Front-left wall pier
    { minX: -12.3, maxX: -8.3, minZ: 17.95, maxZ: 18.55 },  // Front-right wall pier
    { minX: -19.8, maxX: -9.4, minZ: 29.4, maxZ: 30.4 },    // Rear cooler wall
    { minX: -18.38, maxX: -17.22, minZ: 22.29, maxZ: 27.41 }, // Gondola aisle 0
    { minX: -15.18, maxX: -14.02, minZ: 22.29, maxZ: 27.41 }, // Gondola aisle 1
    { minX: -11.98, maxX: -10.82, minZ: 22.29, maxZ: 27.41 }, // Gondola aisle 2
    { minX: -18.75, maxX: -17.65, minZ: 19.12, maxZ: 21.98 },   // Rotated checkout lane counter!
    // --- Electronics & Kitchenware ("ไทยโฮม & เทค") walk-in walls + island (door X in [-3.15, +0.35] OPEN!) ---
    { minX: -6.3, maxX: 3.5, minZ: 29.1, maxZ: 29.75 },     // Back wall
    { minX: -6.3, maxX: -5.05, minZ: 18.0, maxZ: 29.6 },    // Left wall + TV credenza
    { minX: 2.15, maxX: 3.5, minZ: 18.0, maxZ: 29.6 },      // Right wall + Appliance shelves
    { minX: -6.3, maxX: -3.15, minZ: 17.95, maxZ: 18.55 },  // Front-left window pier
    { minX: 0.35, maxX: 3.5, minZ: 17.95, maxZ: 18.55 },    // Front-right window pier
    { minX: -2.88, maxX: -0.32, minZ: 21.92, maxZ: 27.28 }, // Center cookware island (pots, woks, mortars)
    { minX: -0.95, maxX: 1.75, minZ: 27.42, maxZ: 28.38 },  // Service / cashier desk
    // --- Grand Thai Wet Market ("ตลาดสดใหญ่อีสาน") 5 solid stalls ---
    { minX: 7.0, maxX: 11.4, minZ: 28.42, maxZ: 29.78 },   // ร้านเนื้อสด
    { minX: 12.6, maxX: 17.0, minZ: 28.42, maxZ: 29.78 },  // ร้านหมูสด
    { minX: 18.1, maxX: 22.7, minZ: 28.38, maxZ: 29.82 },  // ร้านอาหารทะเล
    { minX: 7.8, maxX: 13.0, minZ: 22.62, maxZ: 24.18 },   // ร้านผักสด
    { minX: 16.8, maxX: 21.6, minZ: 22.68, maxZ: 24.12 },  // ร้านลูกชิ้น
    // --- Family Home ("บ้านสวนครอบครัว") walkable walls & interior furniture ---
    ...HOME_COLLIDERS,
    // --- Expanded Isan Village (stilt homes, fishing lake, west pavilion) ---
    ...VILLAGE_COLLIDERS,
  ];
  if (unlockedTableCount >= 3) boxes.push({ minX: -3.37, maxX: -1.93, minZ: 2.53, maxZ: 3.37 });
  if (unlockedTableCount >= 4) boxes.push({ minX: 1.93, maxX: 3.37, minZ: 2.53, maxZ: 3.37 });

  let rx = x;
  let rz = z;
  // Two solver passes handle tight corners cleanly with smooth sliding
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      const closestX = Math.max(b.minX, Math.min(rx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(rz, b.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Inside box: push out along nearest edge
          const pL = Math.abs(rx - b.minX);
          const pR = Math.abs(b.maxX - rx);
          const pF = Math.abs(rz - b.minZ);
          const pB = Math.abs(b.maxZ - rz);
          const m = Math.min(pL, pR, pF, pB);
          if (m === pL) rx = b.minX - radius;
          else if (m === pR) rx = b.maxX + radius;
          else if (m === pF) rz = b.minZ - radius;
          else rz = b.maxZ + radius;
        }
      }
    }
  }
  return { x: rx, z: rz };
}

export class TownDistrict {
  readonly group = new THREE.Group();
  readonly walkPlane: THREE.Mesh;
  readonly venueHitboxes: { venue: ShopVenueId; mesh: THREE.Object3D }[] = [];

  private vehicles: MovingVehicle[] = [];
  private pedestrians: StrollingPedestrian[] = [];
  private streetLampLights: THREE.PointLight[] = [];
  private streetLampMats: THREE.MeshStandardMaterial[] = [];
  private signMats: { mat: THREE.MeshStandardMaterial; args: [string, string, string, string, string?] }[] = [];
  private openSignFaceMat!: THREE.MeshStandardMaterial;
  private glowTex = createSoftGlowTexture('rgba(255,228,160,1)', 'rgba(255,160,55,0)');

  // Cutaway roofs so player sees clearly inside when walking in Supermarket / Electronics / Grand Market!
  private supermarketRoof: THREE.Object3D | null = null;
  private electronicsRoof: THREE.Object3D | null = null;
  private grandMarketRoof: THREE.Object3D | null = null;
  private interiorLights: THREE.PointLight[] = [];

  constructor() {
    this.walkPlane = this.buildRoadAndSidewalks();
    this.buildStreetFurniture();
    this.buildOpenCloseSign();
  }

  private buildRoadAndSidewalks(): THREE.Mesh {
    const roadTex = createAsphaltRoadTextures(10);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex.map,
      bumpMap: roadTex.bumpMap,
      bumpScale: 0.03,
      roughness: 0.88,
      metalness: 0.05,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(92, 7.0), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, ROAD_Y, 10.9);
    road.receiveShadow = true;
    this.group.add(road);

    // Crisp white zebra crosswalk straight out from restaurant steps
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#e4ded2', roughness: 0.78 });
    for (let i = -3; i <= 3; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 6.2), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(i * 0.68, ROAD_Y + 0.008, 10.9);
      stripe.receiveShadow = true;
      this.group.add(stripe);
    }

    const swTexNear = createSidewalkTextures(20, 2);
    const swMatNear = new THREE.MeshStandardMaterial({
      map: swTexNear.map,
      bumpMap: swTexNear.bumpMap,
      bumpScale: 0.025,
      roughness: 0.85,
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: '#8f887d', roughness: 0.90 });

    // Near sidewalk (in front of Krua Isan, Family Home & East/West Village!)
    const nearSW = new THREE.Mesh(new THREE.BoxGeometry(92, SIDEWALK_Y, 2.9), swMatNear);
    nearSW.position.set(0, SIDEWALK_Y / 2, 5.95);
    nearSW.receiveShadow = true;
    this.group.add(nearSW);
    const nearCurb = new THREE.Mesh(new THREE.BoxGeometry(92, 0.11, 0.18), curbMat);
    nearCurb.position.set(0, 0.055, 7.4);
    nearCurb.receiveShadow = true;
    this.group.add(nearCurb);

    // Far wide commercial plaza & market foundation spanning Z = 14.4 .. 35.6!
    const swTexFar = createSidewalkTextures(22, 6);
    const swMatFar = new THREE.MeshStandardMaterial({
      map: swTexFar.map,
      bumpMap: swTexFar.bumpMap,
      bumpScale: 0.025,
      roughness: 0.84,
    });
    const farSW = new THREE.Mesh(new THREE.BoxGeometry(64, SIDEWALK_Y, 21.2), swMatFar);
    farSW.position.set(0, SIDEWALK_Y / 2, 25.0);
    farSW.receiveShadow = true;
    this.group.add(farSW);
    const farCurb = new THREE.Mesh(new THREE.BoxGeometry(64, 0.11, 0.18), curbMat);
    farCurb.position.set(0, 0.055, 14.4);
    farCurb.receiveShadow = true;
    this.group.add(farCurb);

    // Huge walkable click plane spanning East/West Village + Family Home + sidewalk + road + Town!
    const walkPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(92, 52),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    walkPlane.rotation.x = -Math.PI / 2;
    walkPlane.position.set(0, 0.075, 11.5);
    this.group.add(walkPlane);
    return walkPlane;
  }

  private buildStreetFurniture(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#6b6862', roughness: 0.88 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#2b2f35', roughness: 0.45, metalness: 0.72 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#4f331f', roughness: 0.74 });
    const bushMat = new THREE.MeshStandardMaterial({ color: '#355f2a', roughness: 0.78 });

    // Keep center x=[-5.5..5.5] completely unobstructed for restaurant vista & camera!
    const poleXs = [-22, -12, -5.8, 5.8, 13, 22];
    for (const px of poleXs) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.24, 6.8, 0.24), poleMat);
      pole.position.set(px, 3.4, 7.18);
      pole.castShadow = true;
      pole.receiveShadow = true;
      this.group.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.45), poleMat);
      arm.position.set(px, 6.2, 7.18);
      this.group.add(arm);
    }
    for (let i = 0; i < poleXs.length - 1; i++) {
      const x0 = poleXs[i];
      const x1 = poleXs[i + 1];
      for (const wz of [6.75, 7.62]) {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10;
          pts.push(new THREE.Vector3(THREE.MathUtils.lerp(x0, x1, t), 6.15 - Math.sin(t * Math.PI) * 0.48, wz));
        }
        const wire = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.015, 5, false),
          new THREE.MeshBasicMaterial({ color: '#1b1b1d' })
        );
        this.group.add(wire);
      }
    }

    const lampSpots: [number, number, number][] = [
      [-18.0, 14.8, -1],
      [-7.2, 14.8, -1],
      [4.2, 14.8, -1],
      [18.2, 14.8, -1],
      [-7.2, 7.0, 1],
      [7.2, 7.0, 1],
    ];
    for (const [lx, lz, faceDir] of lampSpots) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.09, 4.4, 10), steelMat);
      post.position.set(lx, 2.2, lz);
      post.castShadow = true;
      this.group.add(post);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.15), steelMat);
      arm.position.set(lx, 4.35, lz + faceDir * 0.52);
      this.group.add(arm);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: '#fff4d4',
        emissive: '#ffb65c',
        emissiveIntensity: 3.4,
        roughness: 0.2,
      });
      this.streetLampMats.push(bulbMat);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.54), bulbMat);
      hood.position.set(lx, 4.26, lz + faceDir * 0.96);
      this.group.add(hood);

      // Keep only 2 warm key streetlamp PointLights (emissive hoods + Bloom carry the rest at 0 GPU cost!)
      if (Math.abs(lx) < 8) {
        const pl = new THREE.PointLight('#ffb15c', 6.5, 16.5, 1.45);
        pl.position.set(lx, 4.0, lz + faceDir * 0.96);
        this.group.add(pl);
        this.streetLampLights.push(pl);
      }
    }

    for (const [bx, bz] of [[-21.2, 15.6], [-7.6, 15.6], [4.0, 15.6], [-6.8, 5.4], [6.8, 5.4]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 0.68), poleMat);
      box.position.set(bx, SIDEWALK_Y + 0.21, bz);
      box.castShadow = true;
      box.receiveShadow = true;
      this.group.add(box);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 8), bushMat);
      bush.scale.set(1.35, 0.72, 0.68);
      bush.position.set(bx, SIDEWALK_Y + 0.56, bz);
      bush.castShadow = true;
      this.group.add(bush);
    }

    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.42), woodMat);
    bench.position.set(-4.2, SIDEWALK_Y + 0.44, 5.35);
    bench.castShadow = true;
    this.group.add(bench);
    for (const ox of [-0.58, 0.58]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.36), steelMat);
      leg.position.set(-4.2 + ox, SIDEWALK_Y + 0.22, 5.35);
      this.group.add(leg);
    }
  }

  private buildOpenCloseSign(): void {
    const frameMat = new THREE.MeshStandardMaterial({ color: '#2b1b11', roughness: 0.7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.38, 10), frameMat);
    pole.position.set(2.05, DECK_Y + 0.69, 4.18);
    pole.castShadow = true;
    this.group.add(pole);

    const tex = createShopSignTexture('เปิดร้าน', 'ยินดีต้อนรับ · OPEN', '#2f5d38', '#f2d08b');
    this.openSignFaceMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      emissive: '#1e3d24',
      emissiveIntensity: 0.45,
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.38, 0.06), frameMat);
    board.position.set(2.05, DECK_Y + 1.32, 4.18);
    board.castShadow = true;
    this.group.add(board);

    const faceF = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.31), this.openSignFaceMat);
    faceF.position.set(2.05, DECK_Y + 1.32, 4.215);
    this.group.add(faceF);
    const faceB = faceF.clone();
    faceB.rotation.y = Math.PI;
    faceB.position.z = 4.145;
    this.group.add(faceB);
  }

  setShopOpenSign(open: boolean): void {
    const tex = open
      ? createShopSignTexture('เปิดร้าน', 'ยินดีต้อนรับ · OPEN', '#2f5d38', '#f2d08b')
      : createShopSignTexture('ปิดร้าน', 'พักเลือกซื้อของ · CLOSED', '#7a2c1d', '#f2d08b');
    this.openSignFaceMat.map = tex;
    this.openSignFaceMat.emissive.set(open ? '#1f4226' : '#4a1b12');
    this.openSignFaceMat.needsUpdate = true;
  }

  private addSign(
    parentPos: THREE.Vector3,
    w: number,
    h: number,
    y: number,
    zOffset: number,
    args: [string, string, string, string, string?]
  ): void {
    const mat = new THREE.MeshStandardMaterial({
      map: createShopSignTexture(...args),
      roughness: 0.36,
      emissive: new THREE.Color(args[2]),
      emissiveIntensity: 0.58,
    });
    this.signMats.push({ mat, args });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    sign.position.set(parentPos.x, SIDEWALK_Y + y, parentPos.z + zOffset);
    sign.rotation.y = Math.PI;
    this.group.add(sign);
  }

  private addVenueHitbox(venue: ShopVenueId, pos: THREE.Vector3, size: [number, number, number]): void {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ visible: false }));
    m.position.set(pos.x, pos.y + size[1] / 2, pos.z);
    m.userData.venue = venue;
    this.group.add(m);
    this.venueHitboxes.push({ venue, mesh: m });
  }

  /** Assemble walk-in Electronics & Kitchenware Showroom (TVs, speakers, rice cookers, blenders, pots, woks!) */
  setupElectronicsInterior(gltfRoot: THREE.Group): void {
    gltfRoot.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const n = c.name;
        const isSmallProp =
          n.startsWith('EL_Rice') ||
          n.startsWith('EL_Blend') ||
          n.startsWith('EL_Micro') ||
          n.startsWith('EL_Pot') ||
          n.startsWith('EL_Wok') ||
          n.startsWith('EL_Mortar') ||
          n.startsWith('EL_Woofer') ||
          n.startsWith('EL_Win');
        c.castShadow = !isSmallProp;
        c.receiveShadow = true;
      }
    });
    gltfRoot.position.set(-1.4, SIDEWALK_Y, 23.8);
    this.electronicsRoof = gltfRoot.getObjectByName('Electronics_UpperCutaway') ?? null;
    this.group.add(gltfRoot);

    this.addSign(gltfRoot.position, 7.6, 1.02, 3.16, -6.34, ['ไทยโฮม & เทค', 'เครื่องครัว  ·  ทีวี  ·  เครื่องใช้ไฟฟ้า  (เดินเข้าข้างในได้)', '#1d2229', '#eab65c']);
    this.addVenueHitbox('electronics', new THREE.Vector3(-1.4, SIDEWALK_Y, 20.2), [3.6, 3.2, 2.2]);

    const pl = new THREE.PointLight('#ffe8cb', 3.4, 15.0, 1.45);
    pl.position.set(-1.4, 3.1, 23.8);
    this.group.add(pl);
    this.interiorLights.push(pl);
  }

  /** Assemble walk-in Supermarket Interior (real bottles/cans/cartons/rice bags, balanced crisp lighting!) */
  setupSupermarketInterior(gltfRoot: THREE.Group): void {
    gltfRoot.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const n = c.name;
        const isSmallProp =
          n.startsWith('SM_Bottle_') ||
          n.startsWith('SM_Cap_') ||
          n.startsWith('SM_Lbl_') ||
          n.startsWith('SM_Carton') ||
          n.startsWith('SM_Can') ||
          n.startsWith('SM_Cup') ||
          n.startsWith('SM_Rice') ||
          n.startsWith('SM_Basket_') ||
          n.startsWith('SM_Rail_') ||
          n.startsWith('SM_Shelf_') ||
          n.startsWith('CK_Slat_') ||
          n.startsWith('CK_Candy_') ||
          n.startsWith('CK_BeltRib_');
        c.castShadow = !isSmallProp;
        c.receiveShadow = true;
      }
    });
    gltfRoot.position.set(-14.6, SIDEWALK_Y, 24.4);
    this.supermarketRoof = gltfRoot.getObjectByName('Supermarket_Roof') ?? null;
    this.group.add(gltfRoot);

    this.addSign(gltfRoot.position, 8.6, 1.15, 4.95, -6.92, ['มาร์เก็ตอีสาน', 'SUPERMARKET  ·  เดินเลือกซื้อของด้านในได้เลย', '#1c462e', '#ecc06b']);
    this.addVenueHitbox('supermarket', new THREE.Vector3(-14.6, SIDEWALK_Y, 20.6), [4.2, 3.4, 2.2]);

    // Clean overhead Thai aisle signs right inside the supermarket!
    const aisleSigns: [number, number, string, string][] = [
      [-17.8, 22.3, 'ซอส & น้ำมัน', 'น้ำปลา · น้ำมันพืช · ปลากระป๋อง'],
      [-14.6, 22.3, 'นม & บะหมี่', 'นมกล่อง · บะหมี่ถ้วย'],
      [-11.4, 22.3, 'ข้าวสาร & น้ำ', 'ข้าวหอมมะลิ · ชาเขียว · น้ำดื่ม'],
    ];
    for (const [ax, az, t, sub] of aisleSigns) {
      this.addSign(new THREE.Vector3(ax, 0, az), 1.65, 0.44, 2.55, 0, [t, sub, '#19452c', '#f2cf7e']);
    }

    // Balanced realistic supermarket interior lighting (NO blinding white blowout!)
    for (const [lx, lz, col] of [
      [-14.6, 23.0, '#fff5e6'],
      [-14.6, 28.4, '#d9eaff'],
    ] as [number, number, string][]) {
      const pl = new THREE.PointLight(col, 3.2, 16.0, 1.5);
      pl.position.set(lx, 4.2, lz);
      this.group.add(pl);
      this.interiorLights.push(pl);
    }
  }

  /** Assemble GRAND Thai Wet Market (skip shadow-casting on tiny meatballs/shrimp/veggies for silky 60 FPS!) */
  setupGrandMarket(gltfRoot: THREE.Group): void {
    gltfRoot.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const n = c.name;
        const isTinyFood =
          n.startsWith('MB_Ball_') ||
          n.startsWith('MB_Stick_') ||
          n.startsWith('MB_Saus_') ||
          n.startsWith('VegBit_') ||
          n.startsWith('CarBody_') ||
          n.startsWith('CarTop_') ||
          n.startsWith('CabCore_') ||
          n.startsWith('CabLeaf_') ||
          n.startsWith('MG_') ||
          n.startsWith('Tom') ||
          n.startsWith('Lime_') ||
          n.startsWith('Chi') ||
          n.startsWith('IceChunk_') ||
          n.startsWith('Shr') ||
          n.startsWith('Fish') ||
          n.startsWith('Crab') ||
          n.startsWith('Sq') ||
          n.startsWith('Beef_Steak_') ||
          n.startsWith('BF_') ||
          n.startsWith('PK_');
        c.castShadow = !isTinyFood;
        c.receiveShadow = true;
      }
    });
    gltfRoot.position.set(14.8, SIDEWALK_Y, 26.2);
    this.grandMarketRoof = gltfRoot.getObjectByName('GrandMarket_Roof') ?? null;
    this.group.add(gltfRoot);

    this.addSign(gltfRoot.position, 9.8, 1.18, 5.25, -7.05, [
      'ตลาดสดใหญ่อีสาน',
      'ร้านเนื้อ  ·  ร้านหมู  ·  อาหารทะเล  ·  ผักสด  ·  ลูกชิ้น',
      '#7d2f1e',
      '#f2cf7e',
    ]);
    this.addVenueHitbox('market', new THREE.Vector3(14.8, SIDEWALK_Y, 20.2), [3.8, 3.2, 2.4]);

    // Individual stall overhead signs right inside the market!
    const stallSigns: [number, number, number, string, string, string][] = [
      [9.2, 3.35, 28.45, 'ร้านเนื้อสด', 'เนื้อวัว · ลายมัน · เสือร้องไห้', '#7a1f1b'],
      [14.8, 3.35, 28.45, 'ร้านหมูสด', 'หมูสามชั้น · ซี่โครง · คอหมู', '#8a3c44'],
      [20.4, 3.35, 28.45, 'อาหารทะเล', 'กุ้งสด · ปลา · ปูม้า · หมึก', '#1b476e'],
      [10.4, 3.35, 22.75, 'ร้านผักสด', 'ผักสวนครัว · กะหล่ำ · พริกมะนาว', '#265c30'],
      [19.2, 3.35, 22.75, 'ร้านลูกชิ้น', 'ลูกชิ้นเสียบไม้ · ไส้กรอกย่าง', '#8f5516'],
    ];
    for (const [sx, sy, sz, t, sub, bg] of stallSigns) {
      this.addSign(new THREE.Vector3(sx, 0, sz), 3.1, 0.56, sy, 0, [t, sub, bg, '#f4d58c']);
    }

    // 2 bright high-coverage market lighting pools (warm butcher side + bright fresh ice/produce side!)
    for (const [lx, lz, col] of [
      [11.8, 26.8, '#ffdfb8'],
      [18.2, 26.8, '#e8f6ff'],
    ] as [number, number, string][]) {
      const pl = new THREE.PointLight(col, 10.5, 18.5, 1.3);
      pl.position.set(lx, 3.8, lz);
      this.group.add(pl);
      this.interiorLights.push(pl);
    }

    // Re-draw all Thai signs cleanly once Google Fonts load
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(() => {
        for (const s of this.signMats) {
          s.mat.map = createShopSignTexture(...s.args);
          s.mat.needsUpdate = true;
        }
      });
    }
  }

  /** Gracefully hide ceilings when player walks INSIDE Supermarket / Electronics / Grand Market! */
  updateInteriorCutaway(chefPos: THREE.Vector3, isFirstPerson: boolean): void {
    const insideSM = !isFirstPerson && chefPos.x > -21.2 && chefPos.x < -8.0 && chefPos.z > 17.6 && chefPos.z < 31.2;
    const insideEL = !isFirstPerson && chefPos.x > -6.4 && chefPos.x < 3.6 && chefPos.z > 17.6 && chefPos.z < 29.8;
    const insideGM = !isFirstPerson && chefPos.x > 5.2 && chefPos.x < 24.4 && chefPos.z > 17.8 && chefPos.z < 34.4;
    if (this.supermarketRoof) this.supermarketRoof.visible = !insideSM;
    if (this.electronicsRoof) this.electronicsRoof.visible = !insideEL;
    if (this.grandMarketRoof) this.grandMarketRoof.visible = !insideGM;
  }

  setupVehicles(gltfRoot: THREE.Group): void {
    const sedan = gltfRoot.getObjectByName('Vehicle_Sedan');
    const pickup = gltfRoot.getObjectByName('Vehicle_Pickup');
    const scooter = gltfRoot.getObjectByName('Vehicle_Scooter');

    const spawns: { tmpl: THREE.Object3D | undefined; laneZ: number; dir: 1 | -1; x: number; speed: number; tint?: string }[] = [
      { tmpl: sedan, laneZ: 9.25, dir: 1, x: -18, speed: 6.4, tint: '#d9d5ce' },
      { tmpl: scooter, laneZ: 9.85, dir: 1, x: 4, speed: 7.4, tint: '#b83226' },
      { tmpl: pickup, laneZ: 9.20, dir: 1, x: 18, speed: 5.5, tint: '#2d4b66' },
      { tmpl: pickup, laneZ: 12.60, dir: -1, x: 20, speed: 5.8, tint: '#5a3d28' },
      { tmpl: sedan, laneZ: 12.55, dir: -1, x: -2, speed: 6.8, tint: '#7d2a26' },
      { tmpl: scooter, laneZ: 11.95, dir: -1, x: -19, speed: 7.8, tint: '#2d6358' },
    ];

    for (const sp of spawns) {
      if (!sp.tmpl) continue;
      const g = new THREE.Group();
      const clone = sp.tmpl.clone(true);
      clone.position.set(0, 0, 0);
      clone.scale.setScalar(sp.tmpl === scooter ? 0.94 : 1.12);
      const wheels: THREE.Object3D[] = [];
      clone.traverse((child) => {
        if (child.name.includes('Wheel') && !child.name.includes('Rim')) wheels.push(child);
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (sp.tint && (child.name.includes('Chassis') || child.name.includes('Cabin') || child.name.includes('Cab') || child.name.includes('RearBody') || child.name.includes('FrontApron'))) {
            (child as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: sp.tint, roughness: 0.22, metalness: 0.56 });
          }
        }
      });
      g.add(clone);

      const hl = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: '#ffe5a8',
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const noseX = sp.tmpl === scooter ? 0.72 : sp.tmpl === pickup ? 2.48 : 2.18;
      hl.position.set(noseX, 0.72, 0);
      hl.scale.set(1.6, 1.0, 1);
      g.add(hl);

      g.position.set(sp.x, ROAD_Y, sp.laneZ);
      g.rotation.y = sp.dir === 1 ? 0 : Math.PI;
      this.group.add(g);
      this.vehicles.push({ group: g, wheels, dir: sp.dir, speed: sp.speed, laneZ: sp.laneZ });
    }
  }

  /** Spawn street pedestrians + indoor supermarket shoppers + 5 market vendors + 6 market shoppers! */
  setupLifeNPCs(
    createChar: (shirt: string, apron: string, hair: string, isChef: boolean, opts?: CharacterStyleOptions) => CharacterRig
  ): void {
    const addWalker = (
      x: number,
      y: number,
      z: number,
      axis: 'x' | 'z',
      dir: 1 | -1,
      speed: number,
      min: number,
      max: number,
      shirt: string,
      hairColor: string,
      skin: string,
      opts: CharacterStyleOptions
    ) => {
      const rig = createChar(shirt, '#d9cbb8', hairColor, false, {
        showApron: false,
        skinColor: skin,
        heightScale: 0.93 + Math.random() * 0.11,
        ...opts,
      });
      rig.pos.set(x, y, z);
      rig.root.position.copy(rig.pos);
      this.group.add(rig.root);
      this.pedestrians.push({ rig, axis, dir, speed, min, max });
    };

    // Street pedestrians on BOTH sidewalks — distinct hats, hairstyles, glasses, bags & proportions
    addWalker(-12, SIDEWALK_Y, 6.25, 'x', 1, 1.45, -24, 24, '#3f5f78', '#1b1512', '#dbb08a', { hair: 'cap', hatColor: '#254468', mustache: true, pantsColor: '#232832', torsoWidth: 1.07, faceScale: [1.05, 0.98, 1.02] });
    addWalker(9, SIDEWALK_Y, 6.15, 'x', -1, 1.30, -24, 24, '#9c4e3d', '#2c1e16', '#e4be9c', { hair: 'bob', bag: true, glasses: true, pantsColor: '#2b2420', torsoWidth: 0.94, faceScale: [0.95, 1.04, 0.97] });
    addWalker(-16, SIDEWALK_Y, 15.85, 'x', 1, 1.50, -24, 24, '#54734d', '#4c4846', '#d1a078', { hair: 'ngob', hatColor: '#8f3024', scarf: true, pantsColor: '#362c24', torsoWidth: 1.04, faceScale: [1.04, 0.97, 1.0] });
    addWalker(-4, SIDEWALK_Y, 16.55, 'x', -1, 1.32, -24, 24, '#c48f3e', '#1a1412', '#c7936c', { hair: 'short', glasses: true, mustache: true, pantsColor: '#24272d', torsoWidth: 1.10, faceScale: [1.06, 0.96, 1.04] });
    addWalker(6, SIDEWALK_Y, 15.95, 'x', 1, 1.40, -24, 24, '#6f4e6d', '#3a271c', '#e0b793', { hair: 'bun', bag: true, pantsColor: '#2c2934', torsoWidth: 0.95, faceScale: [0.96, 1.02, 0.98] });
    addWalker(17, SIDEWALK_Y, 16.45, 'x', -1, 1.28, -24, 24, '#3b4e5a', '#231b16', '#cfa07a', { hair: 'cap', hatColor: '#7a3324', bag: true, pantsColor: '#2e2b27', torsoWidth: 1.02, faceScale: [1.0, 1.0, 1.0] });

    // Supermarket interior shoppers walking up & down the stocked aisles!
    addWalker(-16.2, SIDEWALK_Y + 0.14, 22.8, 'z', 1, 1.15, 21.0, 27.6, '#4c7566', '#211814', '#e0b896', { hair: 'bob', bag: true, glasses: true, pantsColor: '#242a30', faceScale: [0.96, 1.03, 0.97] });
    addWalker(-13.0, SIDEWALK_Y + 0.14, 26.8, 'z', -1, 1.10, 21.0, 27.6, '#8f523a', '#484442', '#cfa078', { hair: 'short', glasses: true, mustache: true, pantsColor: '#302824', torsoWidth: 1.08, faceScale: [1.06, 0.96, 1.02] });

    // Electronics & Kitchenware interior shoppers browsing TVs & cookware!
    addWalker(-3.9, SIDEWALK_Y + 0.14, 22.2, 'z', 1, 1.05, 20.5, 26.8, '#3d5878', '#1a1512', '#e2ba95', { hair: 'cap', hatColor: '#263447', glasses: true, pantsColor: '#22262e', torsoWidth: 0.97, faceScale: [0.97, 1.03, 0.98] });
    addWalker(1.1, SIDEWALK_Y + 0.14, 25.8, 'z', -1, 1.00, 20.5, 26.8, '#8a586d', '#332219', '#d4a278', { hair: 'bun', bag: true, scarf: true, pantsColor: '#2c2529', torsoWidth: 1.03, faceScale: [1.03, 0.97, 1.0] });

    // Electronics Store Clerk standing behind service desk!
    const elClerk = createChar('#283344', '#eab65c', '#181412', false, {
      hair: 'short',
      showApron: false,
      skinColor: '#dbad86',
      glasses: true,
      faceScale: [0.98, 1.03, 0.99],
    });
    elClerk.pos.set(0.4, SIDEWALK_Y + 0.14, 28.75);
    elClerk.root.position.copy(elClerk.pos);
    elClerk.root.rotation.y = Math.PI;
    this.group.add(elClerk.root);

    // Grand Thai Market interior shoppers browsing Beef / Pork / Seafood / Veg / Meatball stalls!
    addWalker(11.0, SIDEWALK_Y + 0.14, 26.4, 'x', 1, 1.15, 7.6, 22.2, '#4f6280', '#3d3938', '#deb48f', { hair: 'ngob', hatColor: '#2b593f', bag: true, pantsColor: '#2a2623', torsoWidth: 1.05, faceScale: [1.04, 0.97, 1.01] });
    addWalker(18.6, SIDEWALK_Y + 0.14, 26.9, 'x', -1, 1.05, 7.6, 22.2, '#a64d36', '#1c1512', '#c9966f', { hair: 'short', mustache: true, pantsColor: '#29221d', torsoWidth: 1.09, faceScale: [1.07, 0.96, 1.03] });
    addWalker(14.8, SIDEWALK_Y + 0.14, 20.9, 'x', 1, 1.20, 7.4, 22.0, '#6e8050', '#2b1c15', '#e5c09e', { hair: 'bob', bag: true, glasses: true, pantsColor: '#262b33', torsoWidth: 0.94, faceScale: [0.94, 1.03, 0.96] });
    addWalker(12.6, SIDEWALK_Y + 0.14, 23.8, 'z', 1, 0.95, 20.6, 27.2, '#805b78', '#4f4a47', '#d4a37b', { hair: 'bun', scarf: true, bag: true, pantsColor: '#30282c', torsoWidth: 1.06, faceScale: [1.05, 0.96, 1.02] });

    // Supermarket Cashier standing cleanly behind the rotated checkout lane facing the shopper aisle (+X)!
    const cashier = createChar('#1f5a38', '#f2e8d5', '#1d1612', false, {
      hair: 'cap',
      hatColor: '#1f5a38',
      showApron: true,
      skinColor: '#e0b58f',
      glasses: true,
      faceScale: [0.97, 1.02, 0.98],
    });
    cashier.pos.set(-19.35, SIDEWALK_Y + 0.14, 20.3);
    cashier.root.position.copy(cashier.pos);
    cashier.root.rotation.y = Math.PI / 2;
    this.group.add(cashier.root);

    // 5 Dedicated Thai Wet Market Vendors right behind Beef, Pork, Seafood, Veg, & Meatball stalls!
    const vendorSpecs: [number, number, string, string, CharacterStyleOptions][] = [
      [9.2, 30.25, '#8c2822', '#171311', { hair: 'bandana', mustache: true, sashVariant: 0, skinColor: '#c79268', torsoWidth: 1.12, faceScale: [1.08, 0.96, 1.04] }], // ร้านเนื้อ (บังคมหนวดเข้ม)
      [14.8, 30.25, '#a84e58', '#383432', { hair: 'bun', glasses: true, scarf: true, sashVariant: 1, skinColor: '#dba983', torsoWidth: 1.06, faceScale: [1.06, 0.95, 1.02] }], // ร้านหมู (เจ๊หมูแว่นกลม)
      [20.4, 30.25, '#25547a', '#1b1512', { hair: 'cap', hatColor: '#1d4469', mustache: true, sashVariant: 2, skinColor: '#bf8a62', torsoWidth: 1.04, faceScale: [0.98, 1.02, 1.0] }], // ร้านอาหารทะเล (เฮียตงหมวกแก๊ป)
      [10.4, 24.55, '#356b38', '#2c1f17', { hair: 'ngob', hatColor: '#2d6134', scarf: true, sashVariant: 1, skinColor: '#d1a078', torsoWidth: 0.95, faceScale: [0.96, 1.01, 0.97] }], // ร้านผักสด (ป้าคำงอบสาน)
      [19.2, 24.55, '#b87624', '#1d1612', { hair: 'bob', glasses: true, sashVariant: 0, skinColor: '#e2b792', torsoWidth: 0.96, faceScale: [0.95, 1.04, 0.98] }], // ร้านลูกชิ้น (น้องมิ้นท์ผมบ๊อบ)
    ];
    for (const [vx, vz, shirt, hairCol, vOpts] of vendorSpecs) {
      const v = createChar(shirt, '#f2e8d5', hairCol, false, {
        showApron: true,
        pantsColor: '#26221e',
        ...vOpts,
      });
      v.pos.set(vx, SIDEWALK_Y + 0.14, vz);
      v.root.position.copy(v.pos);
      v.root.rotation.y = Math.PI; // facing customers!
      this.group.add(v.root);
    }
  }

  updateAtmosphere(t: number): void {
    const lampBoost = THREE.MathUtils.lerp(0.35, 2.35, t);
    for (const pl of this.streetLampLights) pl.intensity = 4.2 * lampBoost;
    for (const m of this.streetLampMats) m.emissiveIntensity = THREE.MathUtils.lerp(0.9, 4.4, t);
    for (const s of this.signMats) s.mat.emissiveIntensity = THREE.MathUtils.lerp(0.32, 1.05, t);
    for (const pl of this.interiorLights) pl.intensity = THREE.MathUtils.lerp(2.8, 5.0, t);
  }

  update(dt: number): void {
    for (const v of this.vehicles) {
      v.group.position.x += v.dir * v.speed * dt;
      if (v.dir === 1 && v.group.position.x > 34) v.group.position.x = -34;
      if (v.dir === -1 && v.group.position.x < -34) v.group.position.x = 34;
      for (const w of v.wheels) w.rotation.z -= dt * v.speed * 2.8;
    }

    for (const p of this.pedestrians) {
      if (p.axis === 'x') {
        p.rig.pos.x += p.dir * p.speed * dt;
        if (p.rig.pos.x > p.max) p.dir = -1;
        if (p.rig.pos.x < p.min) p.dir = 1;
        p.rig.root.rotation.y = p.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        p.rig.pos.z += p.dir * p.speed * dt;
        if (p.rig.pos.z > p.max) p.dir = -1;
        if (p.rig.pos.z < p.min) p.dir = 1;
        p.rig.root.rotation.y = p.dir === 1 ? 0 : Math.PI;
      }
      p.rig.root.position.copy(p.rig.pos);
      p.rig.walkPhase += dt * 7.5 * p.speed;
      const swing = Math.sin(p.rig.walkPhase) * 0.45;
      p.rig.leftLeg.rotation.x = swing;
      p.rig.rightLeg.rotation.x = -swing;
      p.rig.leftArm.rotation.x = -swing * 0.65;
      p.rig.rightArm.rotation.x = swing * 0.65;
      p.rig.body.position.y = p.rig.baseBodyY + Math.abs(Math.cos(p.rig.walkPhase)) * 0.025;
    }
  }
}
