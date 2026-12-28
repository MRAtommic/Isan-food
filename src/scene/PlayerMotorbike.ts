import * as THREE from 'three';
import { PbrTextureSet } from '../textures';
import { resolveWorldCollisions } from './TownDistrict';

export class PlayerMotorbike {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3(6.2, 0.06, 5.8);
  yaw = -Math.PI / 2;
  speed = 0;
  riding = false;

  private wheels: THREE.Object3D[] = [];
  private frontFork!: THREE.Group;
  private headlightMat!: THREE.MeshStandardMaterial;
  private headlightBeam!: THREE.SpotLight;
  private tailLightMat!: THREE.MeshStandardMaterial;
  private bobPhase = 0;

  constructor(woodTex: PbrTextureSet) {
    this.buildMotorbikeMesh(woodTex);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }

  private buildMotorbikeMesh(woodTex: PbrTextureSet): void {
    const redPaint = new THREE.MeshStandardMaterial({ color: '#c83424', roughness: 0.28, metalness: 0.42 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#d8dee4', roughness: 0.2, metalness: 0.88 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: '#242629', roughness: 0.55, metalness: 0.5 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.88 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: '#2c1e16', roughness: 0.72 });
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      roughness: 0.65,
      color: '#8f5f34',
    });

    const mkWheel = (x: number, y: number, z: number, r = 0.28): THREE.Group => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(r, 0.068, 10, 22), rubberMat);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = true;
      wg.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.09, 14), chromeMat);
      rim.rotation.z = Math.PI / 2;
      wg.add(rim);
      for (let s = 0; s < 4; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, r * 1.15, 0.025), chromeMat);
        spoke.rotation.x = (s / 4) * Math.PI;
        wg.add(spoke);
      }
      this.wheels.push(wg);
      return wg;
    };

    // Main bike frame & engine block
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 1.15), redPaint);
    frame.position.set(0, 0.56, 0);
    frame.castShadow = true;
    this.root.add(frame);

    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.36), darkMetal);
    engine.position.set(0, 0.36, 0.08);
    this.root.add(engine);

    // Chrome exhaust pipe on left side
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.78, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2 - 0.12;
    exhaust.position.set(-0.20, 0.34, -0.24);
    this.root.add(exhaust);

    // Padded leather seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.68), leatherMat);
    seat.position.set(0, 0.74, -0.18);
    seat.castShadow = true;
    this.root.add(seat);

    // Front mudguard, steering fork, handlebars & warm headlight
    this.frontFork = new THREE.Group();
    this.frontFork.position.set(0, 0.66, 0.58);
    const forkShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.62, 8), chromeMat);
    forkShaft.rotation.x = -0.25;
    forkShaft.position.set(0, -0.05, 0.05);
    this.frontFork.add(forkShaft);

    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.12), redPaint);
    shield.position.set(0, 0.02, 0.04);
    shield.rotation.x = -0.18;
    shield.castShadow = true;
    this.frontFork.add(shield);

    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.66, 8), chromeMat);
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position.set(0, 0.34, -0.04);
    this.frontFork.add(handleBar);

    this.headlightMat = new THREE.MeshStandardMaterial({
      color: '#fff6d6',
      emissive: '#ffcf6b',
      emissiveIntensity: 3.0,
      roughness: 0.2,
    });
    const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), this.headlightMat);
    headlamp.scale.set(1.2, 0.9, 0.7);
    headlamp.position.set(0, 0.22, 0.12);
    this.frontFork.add(headlamp);

    this.headlightBeam = new THREE.SpotLight('#ffd88a', 4.5, 18, Math.PI / 4.5, 0.45, 1.4);
    this.headlightBeam.position.set(0, 0.24, 0.18);
    const beamTarget = new THREE.Object3D();
    beamTarget.position.set(0, -0.5, 6.5);
    this.frontFork.add(beamTarget);
    this.headlightBeam.target = beamTarget;
    this.frontFork.add(this.headlightBeam);

    // Front wheel
    const frontWheel = mkWheel(0, -0.38, 0.16, 0.27);
    this.frontFork.add(frontWheel);
    this.root.add(this.frontFork);

    // Rear wheel
    this.root.add(mkWheel(0, 0.28, -0.58, 0.27));

    // Glowing red taillight
    this.tailLightMat = new THREE.MeshStandardMaterial({
      color: '#ff4230',
      emissive: '#ff2814',
      emissiveIntensity: 2.0,
      roughness: 0.3,
    });
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), this.tailLightMat);
    tail.position.set(0, 0.68, -0.62);
    this.root.add(tail);

    // Iconic Thai Sidecar Delivery Basket (พ่วงข้างซาเล้งส่งส้มตำ!) on the right side (+X)
    const sideBar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), darkMetal);
    sideBar1.rotation.z = Math.PI / 2;
    sideBar1.position.set(0.45, 0.32, 0.28);
    this.root.add(sideBar1);
    const sideBar2 = sideBar1.clone();
    sideBar2.position.z = -0.28;
    this.root.add(sideBar2);

    const sideDeck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 1.02), woodMat);
    sideDeck.position.set(0.84, 0.34, 0);
    sideDeck.castShadow = true;
    sideDeck.receiveShadow = true;
    this.root.add(sideDeck);

    // Wooden delivery crate rails on sidecar
    const railH = 0.34;
    const rFront = new THREE.Mesh(new THREE.BoxGeometry(0.76, railH, 0.05), woodMat);
    rFront.position.set(0.84, 0.52, 0.49);
    this.root.add(rFront);
    const rBack = rFront.clone();
    rBack.position.z = -0.49;
    this.root.add(rBack);
    const rOut = new THREE.Mesh(new THREE.BoxGeometry(0.05, railH, 1.02), woodMat);
    rOut.position.set(1.20, 0.52, 0);
    this.root.add(rOut);

    // Mini red-white thermal delivery box inside the sidecar!
    const coolBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.34, 0.52),
      new THREE.MeshStandardMaterial({ color: '#d94832', roughness: 0.42 })
    );
    coolBox.position.set(0.84, 0.55, -0.08);
    coolBox.castShadow = true;
    this.root.add(coolBox);
    const coolLid = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.06, 0.54),
      new THREE.MeshStandardMaterial({ color: '#f5efe6', roughness: 0.38 })
    );
    coolLid.position.set(0.84, 0.74, -0.08);
    this.root.add(coolLid);

    // Sidecar outer wheel
    this.root.add(mkWheel(1.28, 0.25, -0.04, 0.24));
  }

  /** Smooth arcade driving physics for WASD / Touch Joystick */
  updateDrive(
    dt: number,
    throttle: number,
    steer: number,
    unlockedTables: number,
    groundYAt: (x: number, z: number) => number,
    duskRatio: number
  ): void {
    // Headlight gets brighter at dusk/night
    this.headlightBeam.intensity = this.riding ? 3.5 + duskRatio * 5.0 : 0.8 + duskRatio * 2.5;
    this.headlightMat.emissiveIntensity = this.riding ? 3.6 : 1.2;

    if (!this.riding) {
      // Gentle brake to stop if dismounted
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 6));
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
      return;
    }

    const maxSpeed = 13.5;
    const maxRev = -4.2;
    if (Math.abs(throttle) > 0.05) {
      this.speed += throttle * (throttle > 0 ? 18.0 : 14.0) * dt;
    } else {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 3.8));
    }
    this.speed = THREE.MathUtils.clamp(this.speed, maxRev, maxSpeed);

    // Responsive steering (scaled smoothly with speed so you can turn in tight village lanes!)
    const turnFactor = Math.abs(this.speed) > 0.25 ? (this.speed >= 0 ? 1 : -1) : 0.55;
    this.yaw -= steer * 2.55 * turnFactor * dt;
    this.frontFork.rotation.y = THREE.MathUtils.lerp(this.frontFork.rotation.y, -steer * 0.42, Math.min(1, dt * 12));

    const nx = THREE.MathUtils.clamp(this.pos.x + Math.sin(this.yaw) * this.speed * dt, -40.5, 40.5);
    const nz = THREE.MathUtils.clamp(this.pos.z + Math.cos(this.yaw) * this.speed * dt, -10.8, 32.5);
    const resolved = resolveWorldCollisions(nx, nz, unlockedTables, 0.72);
    // Dampen speed slightly if bumping an obstacle
    if (Math.hypot(resolved.x - nx, resolved.z - nz) > 0.08) {
      this.speed *= 0.45;
    }
    this.pos.x = resolved.x;
    this.pos.z = resolved.z;
    this.pos.y = THREE.MathUtils.lerp(this.pos.y, groundYAt(this.pos.x, this.pos.z), 0.28);

    // Subtle engine vibration & wheel spin
    this.bobPhase += dt * (14 + Math.abs(this.speed) * 2.2);
    const vib = Math.sin(this.bobPhase) * 0.008;
    this.root.position.set(this.pos.x, this.pos.y + vib, this.pos.z);
    this.root.rotation.y = this.yaw;
    // Slight lean into turns!
    this.root.rotation.z = THREE.MathUtils.lerp(this.root.rotation.z, steer * Math.min(1, Math.abs(this.speed) / 8) * 0.09, Math.min(1, dt * 8));

    const wheelSpin = (this.speed * dt) / 0.26;
    for (const w of this.wheels) {
      w.rotation.x += wheelSpin;
    }
  }
}
