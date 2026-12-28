import * as THREE from 'three';
import {
  buildProceduralLotusFlower,
  createDisplacedRock,
  createWaterShaderMaterial,
} from './RenderEffects';
import { PbrTextureSet, createPhaKhaoMaTextures, createShopSignTexture } from '../textures';
import { CharacterRig, CharacterStyleOptions } from './IsanWorld';
import { ColliderBox } from './TownDistrict';

export const VILLAGE_SPOTS = {
  playground: new THREE.Vector3(16.8, 0.06, 1.2),
  fishingPier: new THREE.Vector3(28.5, 0.14, 0.45),
  templePavilion: new THREE.Vector3(-29.5, 0.06, 0.6),
};

export const VILLAGE_COLLIDERS: ColliderBox[] = [
  // East Village Stilt Houses (2 scenic neighbor homes behind playground)
  { minX: 11.2, maxX: 16.8, minZ: -9.8, maxZ: -4.4 },
  { minX: 18.6, maxX: 24.2, minZ: -9.8, maxZ: -4.4 },
  // Village Fishing Lake water body (keep player on shore & wooden pier!)
  { minX: 26.2, maxX: 35.8, minZ: -9.2, maxZ: -1.1 },
  // West Village Pavilion house
  { minX: -36.5, maxX: -30.5, minZ: -7.5, maxZ: -2.2 },
];

export interface VillageDog {
  name: string;
  root: THREE.Group;
  legs: THREE.Object3D[];
  tail: THREE.Object3D;
  head: THREE.Object3D;
  waypoints: THREE.Vector3[];
  wpIndex: number;
  speed: number;
  phase: number;
  happyTimer: number;
}

interface PlayingKid {
  rig: CharacterRig;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  angle: number;
  speed: number;
  mode: 'chase' | 'takraw';
}

interface FisherActor {
  rig: CharacterRig;
  bobber: THREE.Object3D;
  rodGroup: THREE.Group;
  phase: number;
  baseBobberY: number;
}

export class IsanVillage {
  readonly group = new THREE.Group();
  readonly lakeHitbox: THREE.Object3D;
  readonly bellHitbox: THREE.Object3D;
  readonly dogs: VillageDog[] = [];

  private waterMat: THREE.ShaderMaterial;
  private kids: PlayingKid[] = [];
  private fishers: FisherActor[] = [];
  private elders: CharacterRig[] = [];
  private takrawBall!: THREE.Mesh;
  private swingSeatPivot!: THREE.Group;
  private lakeFishes: { mesh: THREE.Group; angle: number; r: number; speed: number }[] = [];
  private reedsShader: { uniforms: { uTime: { value: number } } } | null = null;
  private villageLights: THREE.PointLight[] = [];
  private villageEmissives: THREE.MeshStandardMaterial[] = [];

  constructor(
    private woodTex: PbrTextureSet,
    private bambooTex: PbrTextureSet,
    private clayTex: PbrTextureSet
  ) {
    this.waterMat = createWaterShaderMaterial();
    this.buildEastVillageHomes();
    this.buildVillagePlayground();
    this.buildVillageFishingLake();
    this.buildWestVillagePavilion();
    this.buildVillageDogs();

    const mkHit = (pos: THREE.Vector3, size: [number, number, number], tag: string) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(...size),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      m.position.set(pos.x, pos.y + size[1] / 2, pos.z);
      m.userData.villageAction = tag;
      this.group.add(m);
      return m;
    };
    this.lakeHitbox = mkHit(new THREE.Vector3(29.8, 0.1, -1.6), [4.5, 1.5, 4.5], 'village_fish');
    this.bellHitbox = mkHit(new THREE.Vector3(-27.8, 0.1, 0.4), [2.2, 2.4, 2.2], 'temple_bell');
  }

  private buildStiltHouse(x: number, z: number, roofHex: string, wallHex: string): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const teakMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.62,
      color: '#6b4223',
    });
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.72,
      color: wallHex,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: this.clayTex.map,
      normalMap: this.clayTex.normalMap,
      roughness: 0.75,
      color: roofHex,
    });

    // Concrete/wood stilts (ยกพื้นใต้ถุนบ้านแบบอีสาน)
    for (const sx of [-2.2, 0, 2.2]) {
      for (const sz of [-2.0, 2.0]) {
        const stilt = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.45, 8), teakMat);
        stilt.position.set(sx, 0.72, sz);
        stilt.castShadow = true;
        g.add(stilt);
      }
    }

    // Elevated deck + main house body
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 4.8), teakMat);
    deck.position.set(0, 1.45, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);

    const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.35, 3.6), wallMat);
    body.position.set(0, 2.68, -0.35);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Warm glowing interior windows
    const winMat = new THREE.MeshStandardMaterial({
      color: '#ffefc8',
      emissive: '#ffaa42',
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    this.villageEmissives.push(winMat);
    for (const wx of [-1.25, 1.25]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.88, 0.08), winMat);
      w.position.set(wx, 2.75, 1.46);
      g.add(w);
    }

    // Gable pitched roof
    const rL = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.14, 3.1), roofMat);
    rL.position.set(0, 4.25, -1.2);
    rL.rotation.x = -0.36;
    rL.castShadow = true;
    g.add(rL);
    const rR = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.14, 3.2), roofMat);
    rR.position.set(0, 4.2, 1.15);
    rR.rotation.x = 0.36;
    rR.castShadow = true;
    g.add(rR);

    // Front wooden ladder/stairs
    const stair = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.12, 1.9), teakMat);
    stair.position.set(0, 0.72, 2.75);
    stair.rotation.x = 0.65;
    stair.castShadow = true;
    g.add(stair);

    // Hanging woven hammock under stilts (เปลญวนใต้ถุนบ้าน!)
    const pha = createPhaKhaoMaTextures(Math.abs(Math.round(x)) % 3);
    const hammock = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 1.8, 10, 1, true, 0, Math.PI),
      new THREE.MeshStandardMaterial({ map: pha.map, side: THREE.DoubleSide, roughness: 0.88 })
    );
    hammock.rotation.z = Math.PI / 2;
    hammock.position.set(0, 0.68, 0.4);
    g.add(hammock);

    this.group.add(g);
  }

  private buildEastVillageHomes(): void {
    // 2 authentic Isan stilt homes along the village lane (East of Krua Isan)
    this.buildStiltHouse(14.0, -7.1, '#8c3f26', '#9e6f44');
    this.buildStiltHouse(21.4, -7.1, '#6f3d2b', '#b58958');

    // Village wooden welcome signpost
    const signTex = createShopSignTexture('หมู่บ้านหนองบัวอีสาน', 'ลานเด็กเล่น · สนามตะกร้อ · บึงตกปลา', '#3d2a1a', '#f7d894', '#6e4724');
    const postMat = new THREE.MeshStandardMaterial({ color: '#4d3019', roughness: 0.7 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.4, 8), postMat);
    post.position.set(11.6, 1.2, 3.8);
    post.castShadow = true;
    this.group.add(post);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 0.62, 0.08),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
    );
    board.position.set(11.6, 2.25, 3.8);
    board.castShadow = true;
    this.group.add(board);

    // Clothesline with colorful laundry between the houses
    const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), postMat);
    poleL.position.set(17.1, 0.75, -5.0);
    this.group.add(poleL);
    const poleR = poleL.clone();
    poleR.position.set(18.5, 0.75, -5.0);
    this.group.add(poleR);
    const shirtColors = ['#d95a45', '#4b86b4', '#e8c468'];
    shirtColors.forEach((col, i) => {
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.42, 0.03),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 })
      );
      cloth.position.set(17.4 + i * 0.42, 1.15, -5.0);
      this.group.add(cloth);
    });
  }

  private buildVillagePlayground(): void {
    const px = 17.0;
    const pz = 0.6;
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.65,
      color: '#7d502a',
    });

    // Sandy earth court patch for playground & Takraw
    const court = new THREE.Mesh(
      new THREE.CircleGeometry(4.6, 28),
      new THREE.MeshStandardMaterial({ color: '#c4aa82', roughness: 0.94 })
    );
    court.rotation.x = -Math.PI / 2;
    court.position.set(px, 0.035, pz);
    court.receiveShadow = true;
    this.group.add(court);

    // 1. Wooden Village Swing Set (ชิงช้าไม้)
    const swX = px - 2.6;
    const swZ = pz - 1.5;
    for (const dx of [-0.95, 0.95]) {
      const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.35, 8), woodMat);
      legF.position.set(swX + dx, 1.12, swZ + 0.38);
      legF.rotation.x = -0.22;
      legF.castShadow = true;
      this.group.add(legF);
      const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.35, 8), woodMat);
      legB.position.set(swX + dx, 1.12, swZ - 0.38);
      legB.rotation.x = 0.22;
      legB.castShadow = true;
      this.group.add(legB);
    }
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.25, 8), woodMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(swX, 2.22, swZ);
    topBar.castShadow = true;
    this.group.add(topBar);

    this.swingSeatPivot = new THREE.Group();
    this.swingSeatPivot.position.set(swX, 2.22, swZ);
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#c9b38c', roughness: 0.9 });
    for (const rx of [-0.28, 0.28]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.55, 6), ropeMat);
      rope.position.set(rx, -0.78, 0);
      this.swingSeatPivot.add(rope);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.24), woodMat);
    seat.position.set(0, -1.56, 0);
    seat.castShadow = true;
    this.swingSeatPivot.add(seat);
    this.group.add(this.swingSeatPivot);

    // 2. Takraw Net & Bouncing Rattan Takraw Ball (สนามตะกร้อ)
    const tx = px + 1.8;
    const tz = pz - 0.5;
    for (const nz of [-1.45, 1.45]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.65, 8), woodMat);
      post.position.set(tx, 0.82, tz + nz);
      post.castShadow = true;
      this.group.add(post);
    }
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 0.52),
      new THREE.MeshStandardMaterial({ color: '#ebe4d5', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    net.rotation.y = Math.PI / 2;
    net.position.set(tx, 1.32, tz);
    this.group.add(net);

    this.takrawBall = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.11, 1),
      new THREE.MeshStandardMaterial({ color: '#d6a456', roughness: 0.58 })
    );
    this.takrawBall.position.set(tx, 1.1, tz);
    this.takrawBall.castShadow = true;
    this.group.add(this.takrawBall);
  }

  private buildVillageFishingLake(): void {
    const lx = 31.0;
    const lz = -5.2;

    // Large scenic pond with GLSL Water Shader
    const lakeWater = new THREE.Mesh(new THREE.CircleGeometry(4.8, 36), this.waterMat);
    lakeWater.rotation.x = -Math.PI / 2;
    lakeWater.position.set(lx, 0.045, lz);
    this.group.add(lakeWater);

    // Noise-Displaced boulders around lake rim
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const r = 4.75 + (i % 3) * 0.22;
      const rock = createDisplacedRock(0.32 + (i % 3) * 0.14, i * 4.3 + 7.1, i % 2 === 0 ? '#787065' : '#616a56');
      rock.position.set(lx + Math.cos(ang) * r, 0.11, lz + Math.sin(ang) * r);
      this.group.add(rock);
    }

    // Procedural Lotus Flowers on lake
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.4;
      const r = 1.6 + (i % 3) * 0.85;
      const lotus = buildProceduralLotusFlower();
      lotus.scale.setScalar(0.95 + (i % 2) * 0.22);
      lotus.position.set(lx + Math.cos(ang) * r, 0.06, lz + Math.sin(ang) * r);
      this.group.add(lotus);
    }

    // Wooden Fishing Pier jutting onto the lake (สะพานไม้ตกปลา)
    const teakMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.65,
      color: '#82552d',
    });
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 3.6), teakMat);
    pier.position.set(28.8, 0.14, -0.35);
    pier.receiveShadow = true;
    pier.castShadow = true;
    this.group.add(pier);
    for (const px of [27.85, 29.75]) {
      for (const pz of [-1.95, 0.2, 1.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.85, 8), teakMat);
        post.position.set(px, 0.32, pz);
        post.castShadow = true;
        this.group.add(post);
      }
    }

    // Lakeside Bamboo Sala (ศาลาริมบึง) + warm glowing lantern
    const salaX = 26.2;
    const salaZ = -1.6;
    const salaFloor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 2.4), teakMat);
    salaFloor.position.set(salaX, 0.14, salaZ);
    salaFloor.receiveShadow = true;
    this.group.add(salaFloor);
    for (const sx of [-1.15, 1.15]) {
      for (const sz of [-1.05, 1.05]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 8), teakMat);
        p.position.set(salaX + sx, 1.28, salaZ + sz);
        p.castShadow = true;
        this.group.add(p);
      }
    }
    const salaRoof = new THREE.Mesh(
      new THREE.ConeGeometry(2.25, 0.95, 4),
      new THREE.MeshStandardMaterial({ map: this.bambooTex.map, color: '#b58a4c', roughness: 0.85 })
    );
    salaRoof.rotation.y = Math.PI / 4;
    salaRoof.position.set(salaX, 2.85, salaZ);
    salaRoof.castShadow = true;
    this.group.add(salaRoof);

    const salaLampMat = new THREE.MeshStandardMaterial({
      color: '#fff1cc',
      emissive: '#ffb245',
      emissiveIntensity: 2.6,
      roughness: 0.2,
    });
    this.villageEmissives.push(salaLampMat);
    const salaBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), salaLampMat);
    salaBulb.position.set(salaX, 2.28, salaZ);
    this.group.add(salaBulb);
    const salaLight = new THREE.PointLight('#ffbd62', 2.2, 10, 1.6);
    salaLight.position.set(salaX, 2.15, salaZ);
    this.group.add(salaLight);
    this.villageLights.push(salaLight);

    // Swimming fish in village lake
    const cols = ['#d96d2b', '#e6b23e', '#4b7a6c', '#cf4826', '#56809c'];
    for (let i = 0; i < 6; i++) {
      const fg = new THREE.Group();
      const fm = new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.35 });
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), fm);
      b.scale.set(2.3, 0.65, 0.85);
      fg.add(b);
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.13, 4), fm);
      t.rotation.z = Math.PI / 2;
      t.position.x = -0.17;
      fg.add(t);
      this.group.add(fg);
      this.lakeFishes.push({
        mesh: fg,
        angle: (i / 6) * Math.PI * 2,
        r: 1.2 + (i % 3) * 0.95,
        speed: 0.42 + i * 0.08,
      });
    }

    // Instanced swaying reeds around the fishing lake
    const reedGeo = new THREE.ConeGeometry(0.05, 0.68, 4);
    reedGeo.translate(0, 0.34, 0);
    const reedMat = new THREE.MeshStandardMaterial({ color: '#477d36', roughness: 0.66, side: THREE.DoubleSide });
    reedMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      this.reedsShader = shader as unknown as { uniforms: { uTime: { value: number } } };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float sway = sin(uTime * 2.0 + instanceMatrix[3][0] * 0.8 + instanceMatrix[3][2] * 0.6) * 0.11 * (position.y / 0.68);
          transformed.x += sway;
          transformed.z += sway * 0.4;`
        );
    };
    const reedCount = 150;
    const inst = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < reedCount; i++) {
      const a = (i / reedCount) * Math.PI * 2 + Math.sin(i * 2.7) * 0.12;
      const r = 4.95 + (i % 5) * 0.28;
      dummy.position.set(lx + Math.cos(a) * r, 0.02, lz + Math.sin(a) * r);
      dummy.rotation.set(0, i * 1.1, Math.sin(i) * 0.12);
      const sc = 0.8 + (i % 4) * 0.22;
      dummy.scale.set(sc, sc * 1.15, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.group.add(inst);
  }

  private buildWestVillagePavilion(): void {
    // Cozy neighbor stilt home + Village Bell Pavilion west of the Family Home
    this.buildStiltHouse(-33.5, -4.8, '#854229', '#ad7d4c');

    const bx = -27.8;
    const bz = 0.4;
    const teakMat = new THREE.MeshStandardMaterial({
      map: this.woodTex.map,
      normalMap: this.woodTex.normalMap,
      roughness: 0.6,
      color: '#6b4020',
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#d8a948', roughness: 0.28, metalness: 0.82 });

    // Wooden Village Bell Frame (หอระฆังขอพรประจำหมู่บ้าน)
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 1.5), new THREE.MeshStandardMaterial({ color: '#a89f93', roughness: 0.9 }));
    base.position.set(bx, 0.11, bz);
    base.receiveShadow = true;
    this.group.add(base);
    for (const px of [-0.62, 0.62]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.25, 0.12), teakMat);
      col.position.set(bx + px, 1.24, bz);
      col.castShadow = true;
      this.group.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 0.16), teakMat);
    beam.position.set(bx, 2.34, bz);
    this.group.add(beam);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.35, 0.65, 4),
      new THREE.MeshStandardMaterial({ map: this.clayTex.map, color: '#9c3e22', roughness: 0.72 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(bx, 2.75, bz);
    roof.castShadow = true;
    this.group.add(roof);

    // Golden Temple Bell hanging inside frame
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.42, 16), goldMat);
    bell.position.set(bx, 1.92, bz);
    bell.castShadow = true;
    this.group.add(bell);

    // Wooden bench nearby for chatting elders
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.52), teakMat);
    bench.position.set(-25.2, 0.46, 0.6);
    bench.castShadow = true;
    this.group.add(bench);
    for (const lx of [-0.78, 0.78]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.44), teakMat);
      leg.position.set(-25.2 + lx, 0.22, 0.6);
      this.group.add(leg);
    }
  }

  private buildDogMesh(furColor: string, accentColor: string, collarColor: string): {
    root: THREE.Group;
    legs: THREE.Object3D[];
    tail: THREE.Object3D;
    head: THREE.Object3D;
  } {
    const root = new THREE.Group();
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.78 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.82 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e1916', roughness: 0.35 });
    const collarMat = new THREE.MeshStandardMaterial({ color: collarColor, roughness: 0.5 });

    // Torso
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.34, 6, 10), furMat);
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.38, 0);
    torso.castShadow = true;
    root.add(torso);

    // Collar
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 6, 14), collarMat);
    collar.position.set(0, 0.44, 0.22);
    root.add(collar);

    // Head + snout + floppy ears + dark eyes
    const head = new THREE.Group();
    head.position.set(0, 0.52, 0.28);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), furMat);
    skull.scale.set(0.95, 0.92, 1.05);
    skull.castShadow = true;
    head.add(skull);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.14), accentMat);
    snout.position.set(0, -0.025, 0.12);
    head.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), darkMat);
    nose.position.set(0, -0.005, 0.195);
    head.add(nose);
    for (const ex of [-0.055, 0.055]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), darkMat);
      eye.position.set(ex, 0.035, 0.105);
      head.add(eye);
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.045), furMat);
      ear.position.set(ex * 1.9, 0.05, -0.02);
      ear.rotation.z = ex > 0 ? -0.35 : 0.35;
      head.add(ear);
    }
    root.add(head);

    // 4 Articulated Legs
    const legs: THREE.Object3D[] = [];
    const legOffsets: [number, number][] = [
      [-0.09, 0.18],
      [0.09, 0.18],
      [-0.09, -0.18],
      [0.09, -0.18],
    ];
    for (const [lx, lz] of legOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, 0.30, lz);
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.28, 8), accentMat);
      limb.position.y = -0.14;
      limb.castShadow = true;
      pivot.add(limb);
      root.add(pivot);
      legs.push(pivot);
    }

    // Wagging Tail
    const tail = new THREE.Group();
    tail.position.set(0, 0.43, -0.25);
    const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.24, 6), furMat);
    tailMesh.rotation.x = -0.85;
    tailMesh.position.set(0, 0.08, -0.08);
    tail.add(tailMesh);
    root.add(tail);

    return { root, legs, tail, head };
  }

  private buildVillageDogs(): void {
    const specs: {
      name: string;
      fur: string;
      accent: string;
      collar: string;
      speed: number;
      pts: [number, number][];
    }[] = [
      {
        name: 'เจ้าทอง',
        fur: '#d49a4c',
        accent: '#e6c28a',
        collar: '#c93828',
        speed: 1.35,
        pts: [[-9.5, 5.2], [-3.0, 5.6], [6.5, 5.4], [12.0, 4.8], [5.0, 5.8], [-5.5, 5.3]],
      },
      {
        name: 'เจ้าด่าง',
        fur: '#ede5d5',
        accent: '#63442a',
        collar: '#2d7fb8',
        speed: 1.55,
        pts: [[13.2, 2.8], [19.8, 3.4], [24.2, 1.8], [21.0, -2.5], [14.0, -1.8]],
      },
      {
        name: 'เจ้าดำ',
        fur: '#2a2420',
        accent: '#785032',
        collar: '#e0a938',
        speed: 1.25,
        pts: [[-23.5, 4.8], [-17.5, 5.2], [-12.5, 4.5], [-19.5, 5.8], [-27.0, 3.2]],
      },
      {
        name: 'เจ้าส้ม',
        fur: '#c46c35',
        accent: '#e3b27e',
        collar: '#3d9954',
        speed: 1.45,
        pts: [[25.0, 4.2], [32.0, 4.6], [35.5, 1.2], [31.5, 2.6], [26.0, 2.2]],
      },
    ];

    for (const sp of specs) {
      const built = this.buildDogMesh(sp.fur, sp.accent, sp.collar);
      const waypoints = sp.pts.map(([x, z]) => new THREE.Vector3(x, 0.04, z));
      built.root.position.copy(waypoints[0]);
      this.group.add(built.root);
      this.dogs.push({
        name: sp.name,
        root: built.root,
        legs: built.legs,
        tail: built.tail,
        head: built.head,
        waypoints,
        wpIndex: 1,
        speed: sp.speed,
        phase: Math.random() * Math.PI * 2,
        happyTimer: 0,
      });
    }
  }

  /** Spawn animated village kids, fishermen with bamboo rods & chatting elders using Blender human template */
  setupVillagePeople(
    makeChar: (
      shirt: string,
      accent: string,
      hair: string,
      isChef?: boolean,
      opts?: CharacterStyleOptions
    ) => CharacterRig
  ): void {
    // 1. Two kids chasing & playing around the village playground!
    const kid1 = makeChar('#e05a42', '#f2cf72', '#1d1816', false, {
      hair: 'short',
      showApron: false,
      skinColor: '#d9ab84',
      pantsColor: '#2c4163',
      heightScale: 0.72,
    });
    this.group.add(kid1.root);
    this.kids.push({ rig: kid1, centerX: 16.5, centerZ: 0.8, radiusX: 2.4, radiusZ: 1.8, angle: 0, speed: 1.65, mode: 'chase' });

    const kid2 = makeChar('#4b96c4', '#ffffff', '#221a17', false, {
      hair: 'bob',
      showApron: false,
      skinColor: '#e0b792',
      pantsColor: '#3a2d45',
      heightScale: 0.70,
    });
    this.group.add(kid2.root);
    this.kids.push({ rig: kid2, centerX: 16.5, centerZ: 0.8, radiusX: 2.4, radiusZ: 1.8, angle: -0.75, speed: 1.65, mode: 'chase' });

    // 2. Two kids kicking the Takraw ball across the net!
    const tk1 = makeChar('#569e54', '#f0d27a', '#1b1614', false, {
      hair: 'cap',
      hatColor: '#c93e2e',
      showApron: false,
      skinColor: '#cf9e76',
      pantsColor: '#252930',
      heightScale: 0.78,
    });
    tk1.pos.set(17.5, 0.04, 0.1);
    tk1.root.position.copy(tk1.pos);
    tk1.root.rotation.y = Math.PI / 2;
    this.group.add(tk1.root);
    this.kids.push({ rig: tk1, centerX: 17.5, centerZ: 0.1, radiusX: 0, radiusZ: 0, angle: 0, speed: 2.4, mode: 'takraw' });

    const tk2 = makeChar('#d9a33c', '#3d2c1e', '#1e1916', false, {
      hair: 'short',
      showApron: false,
      skinColor: '#d4a37c',
      pantsColor: '#2d3748',
      heightScale: 0.76,
    });
    tk2.pos.set(20.1, 0.04, 0.1);
    tk2.root.position.copy(tk2.pos);
    tk2.root.rotation.y = -Math.PI / 2;
    this.group.add(tk2.root);
    this.kids.push({ rig: tk2, centerX: 20.1, centerZ: 0.1, radiusX: 0, radiusZ: 0, angle: Math.PI, speed: 2.4, mode: 'takraw' });

    // 3. Two Village Fishermen at the Fishing Lake holding bamboo rods + bobbing floats!
    const rodMat = new THREE.MeshStandardMaterial({ color: '#9c7b42', roughness: 0.72 });
    const lineMat = new THREE.LineBasicMaterial({ color: '#e8e2d5', transparent: true, opacity: 0.65 });
    const fisherSpecs: { pos: [number, number, number]; rotY: number; shirt: string; bobberPos: [number, number, number] }[] = [
      { pos: [28.4, 0.18, -1.75], rotY: Math.PI * 0.88, shirt: '#4d6b56', bobberPos: [29.4, 0.07, -3.7] },
      { pos: [34.8, 0.05, -2.1], rotY: -Math.PI * 0.72, shirt: '#85583a', bobberPos: [32.9, 0.07, -3.9] },
    ];
    for (const fs of fisherSpecs) {
      const rig = makeChar(fs.shirt, '#c9a66b', '#3a332e', false, {
        hair: 'ngob',
        hatColor: '#b8945a',
        showApron: false,
        skinColor: '#c48f68',
        pantsColor: '#2c2722',
        scarf: true,
        heightScale: 0.98,
      });
      rig.pos.set(...fs.pos);
      rig.root.position.copy(rig.pos);
      rig.root.rotation.y = fs.rotY;
      this.group.add(rig.root);

      // Bamboo fishing rod in right hand
      const rodGroup = new THREE.Group();
      rodGroup.position.set(fs.pos[0], fs.pos[1] + 1.05, fs.pos[2]);
      rodGroup.rotation.y = fs.rotY;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 2.35, 6), rodMat);
      rod.rotation.x = 1.05;
      rod.position.set(0.18, 0.42, 1.05);
      rod.castShadow = true;
      rodGroup.add(rod);
      this.group.add(rodGroup);

      // Red-white fishing bobber floating on the lake water
      const bobber = new THREE.Group();
      const bTop = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#e03524', roughness: 0.35 })
      );
      bTop.position.y = 0.03;
      bobber.add(bTop);
      const bBot = new THREE.Mesh(
        new THREE.SphereGeometry(0.05, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#f5f0e6', roughness: 0.4 })
      );
      bobber.add(bBot);
      bobber.position.set(...fs.bobberPos);
      this.group.add(bobber);

      // Thin fishing line from rod tip down to bobber
      const tipWorld = new THREE.Vector3(0.18, 0.98, 2.02).applyAxisAngle(new THREE.Vector3(0, 1, 0), fs.rotY).add(new THREE.Vector3(fs.pos[0], fs.pos[1] + 1.05, fs.pos[2]));
      const lineGeo = new THREE.BufferGeometry().setFromPoints([tipWorld, new THREE.Vector3(...fs.bobberPos)]);
      this.group.add(new THREE.Line(lineGeo, lineMat));

      this.fishers.push({ rig, bobber, rodGroup, phase: Math.random() * 6, baseBobberY: fs.bobberPos[1] });
    }

    // 4. Two Village Elders chatting happily near the West Village Pavilion!
    const elder1 = makeChar('#e0d4be', '#7d5233', '#96918c', false, {
      hair: 'short',
      showApron: false,
      glasses: true,
      mustache: true,
      scarf: true,
      skinColor: '#c79570',
      pantsColor: '#362d26',
      heightScale: 0.96,
    });
    elder1.pos.set(-25.6, 0.04, 0.65);
    elder1.root.position.copy(elder1.pos);
    elder1.root.rotation.y = 0.45;
    this.group.add(elder1.root);
    this.elders.push(elder1);

    const elder2 = makeChar('#875266', '#d6b684', '#7a7570', false, {
      hair: 'bun',
      showApron: false,
      skinColor: '#cf9f7a',
      pantsColor: '#3d2a38',
      heightScale: 0.92,
    });
    elder2.pos.set(-24.6, 0.04, 0.65);
    elder2.root.position.copy(elder2.pos);
    elder2.root.rotation.y = -0.45;
    this.group.add(elder2.root);
    this.elders.push(elder2);
  }

  petNearestDog(pos: THREE.Vector3, maxDist = 2.6): VillageDog | null {
    let best: VillageDog | null = null;
    let bestD = maxDist;
    for (const d of this.dogs) {
      const dist = d.root.position.distanceTo(pos);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    if (best) {
      best.happyTimer = 2.6;
    }
    return best;
  }

  nearestDogName(pos: THREE.Vector3, maxDist = 2.4): string | null {
    for (const d of this.dogs) {
      if (d.root.position.distanceTo(pos) < maxDist) return d.name;
    }
    return null;
  }

  pickVillageAction(raycaster: THREE.Raycaster): 'village_fish' | 'temple_bell' | null {
    const hits = raycaster.intersectObjects([this.lakeHitbox, this.bellHitbox]);
    if (hits.length > 0) {
      return (hits[0].object.userData.villageAction as 'village_fish' | 'temple_bell') ?? null;
    }
    return null;
  }

  update(dt: number, elapsed: number, duskRatio: number, companionTarget?: THREE.Vector3 | null): void {
    // 1. Lake water shader & swaying reeds
    if (this.waterMat.uniforms.uTime) this.waterMat.uniforms.uTime.value = elapsed;
    if (this.reedsShader) this.reedsShader.uniforms.uTime.value = elapsed;

    // 2. Playground wooden swing & bouncing Takraw ball
    if (this.swingSeatPivot) {
      this.swingSeatPivot.rotation.x = Math.sin(elapsed * 2.1) * 0.42;
    }
    if (this.takrawBall) {
      const u = (Math.sin(elapsed * 2.4) + 1) * 0.5;
      this.takrawBall.position.x = 17.7 + u * 2.2;
      this.takrawBall.position.y = 0.72 + Math.sin(u * Math.PI) * 1.45;
      this.takrawBall.position.z = 0.1 + Math.sin(elapsed * 1.2) * 0.18;
      this.takrawBall.rotation.z -= dt * 6;
    }

    // 3. Swimming fish in Village Lake
    for (const f of this.lakeFishes) {
      f.angle += dt * f.speed;
      f.mesh.position.set(31.0 + Math.cos(f.angle) * f.r, 0.03, -5.2 + Math.sin(f.angle) * f.r);
      f.mesh.rotation.y = -f.angle + Math.PI / 2;
    }

    // 4. Playing Village Kids (running chase loop + Takraw kicks)
    for (const k of this.kids) {
      if (k.mode === 'chase') {
        k.angle += dt * k.speed;
        const nx = k.centerX + Math.cos(k.angle) * k.radiusX;
        const nz = k.centerZ + Math.sin(k.angle) * k.radiusZ;
        const dx = nx - k.rig.pos.x;
        const dz = nz - k.rig.pos.z;
        k.rig.pos.set(nx, 0.04, nz);
        k.rig.root.position.copy(k.rig.pos);
        k.rig.root.rotation.y = Math.atan2(dx, dz);
        const sw = Math.sin(elapsed * 12 + k.angle) * 0.75;
        k.rig.leftLeg.rotation.x = sw;
        k.rig.rightLeg.rotation.x = -sw;
        k.rig.leftArm.rotation.x = -sw * 0.85;
        k.rig.rightArm.rotation.x = sw * 0.85;
        k.rig.body.position.y = k.rig.baseBodyY + Math.abs(Math.sin(elapsed * 12 + k.angle)) * 0.07;
      } else {
        const kick = Math.max(0, Math.sin(elapsed * k.speed + k.angle));
        k.rig.rightLeg.rotation.x = -kick * 0.85;
        k.rig.leftArm.rotation.x = kick * 0.45;
        k.rig.body.position.y = k.rig.baseBodyY + kick * 0.08;
      }
    }

    // 5. Fishermen bobbing floats & subtle rod tug
    for (const f of this.fishers) {
      const tug = Math.sin(elapsed * 3.1 + f.phase) * 0.03 + Math.sin(elapsed * 7.5 + f.phase) * 0.012;
      f.bobber.position.y = f.baseBobberY + tug;
      f.rodGroup.rotation.x = Math.sin(elapsed * 1.4 + f.phase) * 0.04;
      f.rig.body.position.y = f.rig.baseBodyY + Math.sin(elapsed * 2.0 + f.phase) * 0.012;
    }

    // 6. Chatting elders gentle idle sway
    for (let i = 0; i < this.elders.length; i++) {
      const e = this.elders[i];
      e.body.position.y = e.baseBodyY + Math.sin(elapsed * 2.2 + i * 1.5) * 0.014;
      e.rightArm.rotation.x = -0.25 + Math.sin(elapsed * 3.0 + i * 2) * 0.16;
    }

    // 7. Patrol Thai Village Dogs (and Companion Dog "เจ้าทอง" follows player faithfully when befriended!)
    for (let di = 0; di < this.dogs.length; di++) {
      const d = this.dogs[di];
      d.phase += dt * (d.happyTimer > 0 ? 16 : 8);
      if (d.happyTimer > 0) {
        d.happyTimer = Math.max(0, d.happyTimer - dt);
        d.tail.rotation.y = Math.sin(d.phase * 1.5) * 0.72;
        d.root.position.y = 0.04 + Math.abs(Math.sin(d.phase * 0.7)) * 0.12;
        continue;
      }
      if (di === 0 && companionTarget) {
        // Companion dog เจ้าทอง trots happily right beside the player or Saleng motorbike!
        const dx = companionTarget.x - 1.35 - d.root.position.x;
        const dz = companionTarget.z + 0.75 - d.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.65) {
          const followSpd = dist > 5.0 ? 8.5 : dist > 2.2 ? 4.8 : 2.6;
          const step = Math.min(dist - 0.55, followSpd * dt);
          d.root.position.x += (dx / dist) * step;
          d.root.position.z += (dz / dist) * step;
          d.root.position.y = Math.max(0.04, companionTarget.y) + Math.abs(Math.sin(d.phase * 1.4)) * 0.03;
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - d.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          d.root.rotation.y += diff * Math.min(1, dt * 8);
          const swing = Math.sin(d.phase * 1.4) * 0.65;
          d.legs[0].rotation.x = swing;
          d.legs[1].rotation.x = -swing;
          d.legs[2].rotation.x = -swing;
          d.legs[3].rotation.x = swing;
        } else {
          for (const leg of d.legs) leg.rotation.x *= 0.85;
        }
        d.tail.rotation.y = Math.sin(d.phase * 1.5) * 0.58;
        d.head.rotation.y = Math.sin(elapsed * 1.8) * 0.22;
        continue;
      }
      const target = d.waypoints[d.wpIndex];
      const dx = target.x - d.root.position.x;
      const dz = target.z - d.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) {
        d.wpIndex = (d.wpIndex + 1) % d.waypoints.length;
      } else {
        const step = Math.min(dist, d.speed * dt);
        d.root.position.x += (dx / dist) * step;
        d.root.position.z += (dz / dist) * step;
        d.root.position.y = 0.04 + Math.abs(Math.sin(d.phase)) * 0.02;
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - d.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        d.root.rotation.y += diff * Math.min(1, dt * 6);
      }
      const swing = Math.sin(d.phase) * 0.55;
      d.legs[0].rotation.x = swing;
      d.legs[1].rotation.x = -swing;
      d.legs[2].rotation.x = -swing;
      d.legs[3].rotation.x = swing;
      d.tail.rotation.y = Math.sin(d.phase * 1.1) * 0.42;
      d.head.rotation.y = Math.sin(elapsed * 1.3 + d.wpIndex) * 0.18;
    }

    // 8. Warm village lights & glowing windows brighten at dusk
    const glow = 1.0 + duskRatio * 0.8;
    for (const l of this.villageLights) l.intensity = 2.0 * glow;
    for (const m of this.villageEmissives) m.emissiveIntensity = 1.6 * glow;
  }
}
