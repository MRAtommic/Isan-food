import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { PbrTextureSet } from '../textures';

/* -------------------------------------------------------------------------- */
/* 1. Noise Displacement (2D Value fBm Terrain + Displaced Sculpted Rocks)    */
/* -------------------------------------------------------------------------- */

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise2D(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes terrain displacement height:
 * Strictly flat (0.0) over restaurant deck, herb garden, rice paddies, road, and town plaza,
 * then rises organically with multi-octave fBm noise into lush Isan countryside hills!
 */
export function terrainHeightAt(x: number, z: number): number {
  // Keep entire playable town + restaurant + Family Home + East/West Isan village flat & seamless
  const dxRect = Math.max(0, Math.abs(x) - 46.5);
  const dzRect = Math.max(0, z < -22.5 ? -22.5 - z : z > 39.5 ? z - 39.5 : 0);
  const distFromFlat = Math.hypot(dxRect, dzRect);
  const mask = smoothstep(2.0, 24.0, distFromFlat);
  if (mask <= 0.001) return 0.0;

  const n1 = fbm2D(x * 0.032 + 11.4, z * 0.032 - 5.2, 4);
  const n2 = fbm2D(x * 0.085 - 3.1, z * 0.085 + 7.7, 3);
  const ridge = Math.pow(Math.max(0, n1 - 0.28), 1.55) * 14.5;
  const micro = (n2 - 0.5) * 1.4;
  return Math.max(0, (ridge + micro) * mask);
}

export function buildNoiseDisplacedTerrain(groundTex: PbrTextureSet): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(210, 210, 108, 108);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cEarth = new THREE.Color('#dfd2be');
  const cGrass = new THREE.Color('#9ab878');
  const cHill = new THREE.Color('#668550');
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeightAt(x, z);
    pos.setY(i, y);

    const grassMix = smoothstep(0.15, 2.8, y) * 0.72 + fbm2D(x * 0.09, z * 0.09, 2) * 0.28;
    cTmp.copy(cEarth).lerp(cGrass, Math.min(1, grassMix));
    if (y > 2.2) {
      cTmp.lerp(cHill, smoothstep(2.2, 8.5, y));
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: groundTex.map,
    normalMap: groundTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.94,
    metalness: 0.0,
    vertexColors: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/** Procedural noise-displaced natural courtyard boulder */
export function createDisplacedRock(radius: number, seed: number, color = '#72695e'): THREE.Mesh {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm2D(v.x * 2.4 + seed, v.z * 2.4 - seed * 0.7, 3);
    const scale = 0.78 + n * 0.44;
    v.multiplyScalar(scale);
    v.y *= 0.68; // natural flat-bottomed river/garden stone
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.88,
    metalness: 0.04,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/* -------------------------------------------------------------------------- */
/* 2. Procedural Modeling (Curved Bamboo Archway + Multi-Petal Lotus Flowers) */
/* -------------------------------------------------------------------------- */

export interface ArchLanternRefs {
  group: THREE.Group;
  emissiveMats: THREE.MeshStandardMaterial[];
}

/** Handcrafted curved bamboo entrance archway with lashed joints & warm hanging woven lanterns */
export function buildProceduralBambooArch(bambooTex: PbrTextureSet): ArchLanternRefs {
  const group = new THREE.Group();
  const emissiveMats: THREE.MeshStandardMaterial[] = [];

  const culmMat = new THREE.MeshStandardMaterial({
    map: bambooTex.map,
    normalMap: bambooTex.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: '#c29b5b',
    roughness: 0.62,
  });
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#3b2414', roughness: 0.92 });
  const nodeMat = new THREE.MeshStandardMaterial({ color: '#8f6b36', roughness: 0.7 });

  // Twin sweeping curved bamboo arch ribs via CatmullRomCurve3 + TubeGeometry
  for (const zOff of [-0.14, 0.14]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.35, 0.0, zOff),
      new THREE.Vector3(-2.15, 2.35, zOff),
      new THREE.Vector3(-1.25, 3.35, zOff),
      new THREE.Vector3(0.0, 3.65, zOff),
      new THREE.Vector3(1.25, 3.35, zOff),
      new THREE.Vector3(2.15, 2.35, zOff),
      new THREE.Vector3(2.35, 0.0, zOff),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.062, 10, false), culmMat);
    tube.castShadow = true;
    tube.receiveShadow = true;
    group.add(tube);

    // Authentic bamboo segment node rings along the arch
    for (let k = 1; k < 12; k++) {
      const pt = curve.getPoint(k / 12);
      const tan = curve.getTangent(k / 12);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.012, 6, 12), nodeMat);
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      group.add(ring);
    }
  }

  // Cross-lashed bamboo rungs connecting the twin arch ribs
  for (let i = 0; i < 7; i++) {
    const t = 0.14 + (i / 6) * 0.72;
    const ang = (t - 0.5) * Math.PI * 0.85;
    const rx = Math.sin(ang) * 2.15;
    const ry = 1.65 + Math.cos(ang) * 1.92;
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.42, 8), culmMat);
    rung.rotation.x = Math.PI / 2;
    rung.position.set(rx, ry, 0);
    rung.castShadow = true;
    group.add(rung);

    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.014, 6, 10), ropeMat);
    lash.position.set(rx, ry, 0);
    group.add(lash);
  }

  // Hanging woven Isan bamboo lanterns on left & right of the arch (Emissive Lighting!)
  for (const sx of [-1.42, 1.42]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.55, 6), ropeMat);
    cord.position.set(sx, 2.92, 0);
    group.add(cord);

    const lanternMat = new THREE.MeshStandardMaterial({
      color: '#ffdf9e',
      emissive: '#ff9630',
      emissiveIntensity: 2.2,
      roughness: 0.45,
    });
    emissiveMats.push(lanternMat);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), lanternMat);
    body.scale.set(1.0, 1.32, 1.0);
    body.position.set(sx, 2.52, 0);
    group.add(body);

    // Decorative dark bamboo ribs cage around lantern
    const cage = new THREE.Mesh(
      new THREE.SphereGeometry(0.155, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#452b16', wireframe: true, roughness: 0.8 })
    );
    cage.scale.set(1.0, 1.32, 1.0);
    cage.position.copy(body.position);
    group.add(cage);
  }

  return { group, emissiveMats };
}

/** Procedural multi-layer curved petal lotus blossom + notched lily pad */
export function buildProceduralLotusFlower(): THREE.Group {
  const g = new THREE.Group();
  const outerMat = new THREE.MeshStandardMaterial({ color: '#e57c9c', roughness: 0.42, side: THREE.DoubleSide });
  const innerMat = new THREE.MeshStandardMaterial({ color: '#f6b3c8', roughness: 0.36, side: THREE.DoubleSide });
  const coreMat = new THREE.MeshStandardMaterial({ color: '#f0c23e', emissive: '#8f6210', emissiveIntensity: 0.35, roughness: 0.5 });

  const petalGeo = new THREE.SphereGeometry(0.055, 7, 6);
  petalGeo.scale(0.55, 1.45, 0.22);
  petalGeo.translate(0, 0.055, 0);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = new THREE.Mesh(petalGeo, outerMat);
    p.rotation.y = a;
    p.rotation.z = 0.82;
    g.add(p);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const p = new THREE.Mesh(petalGeo, innerMat);
    p.scale.setScalar(0.76);
    p.rotation.y = a;
    p.rotation.z = 0.42;
    g.add(p);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), coreMat);
  core.position.y = 0.04;
  g.add(core);
  return g;
}

/* -------------------------------------------------------------------------- */
/* 3. Instanced Foliage (GPU Wind-Sway Rice Paddies & Wild Grass Reeds)       */
/* -------------------------------------------------------------------------- */

export interface WindFoliageHandle {
  riceMesh: THREE.InstancedMesh;
  grassMesh: THREE.InstancedMesh;
  uniforms: { uTime: { value: number } };
}

function createCrossedTuftGeometry(width: number, height: number): THREE.BufferGeometry {
  // 3 crossed tapered grass/rice blades in a single lightweight draw call!
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let b = 0; b < 3; b++) {
    const ang = (b / 3) * Math.PI + 0.2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const hw = width * 0.5;
    const base = b * 5;

    // Bottom-left, Bottom-right, Mid-left, Mid-right, Tip (arched slightly)
    const lean = (b - 1) * width * 0.25;
    positions.push(
      -hw * ca, 0, -hw * sa,
      hw * ca, 0, hw * sa,
      -hw * 0.62 * ca + lean * 0.4, height * 0.52, -hw * 0.62 * sa,
      hw * 0.62 * ca + lean * 0.4, height * 0.52, hw * 0.62 * sa,
      lean, height, 0
    );
    for (let k = 0; k < 5; k++) normals.push(0, 1, 0);
    uvs.push(0, 0, 1, 0, 0, 0.55, 1, 0.55, 0.5, 1);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function applyWindShader(mat: THREE.MeshStandardMaterial, uniforms: { uTime: { value: number } }, swayAmp: number): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 instW = vec4(0.0, 0.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           instW = instanceMatrix * instW;
         #endif
         float hFactor = clamp(position.y, 0.0, 1.2);
         float gust = sin(uTime * 2.1 + instW.x * 0.45 + instW.z * 0.35) * 0.65
                    + sin(uTime * 3.8 + instW.x * 0.9 - instW.z * 0.6) * 0.35;
         transformed.x += gust * ${swayAmp.toFixed(3)} * hFactor * hFactor;
         transformed.z += gust * ${(swayAmp * 0.55).toFixed(3)} * hFactor * hFactor;`
      );
  };
}

export function buildInstancedFoliage(paddies: [number, number, number, number][]): WindFoliageHandle {
  const uniforms = { uTime: { value: 0 } };
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 1. Instanced Lush Rice Stalks (~1,600 tufts across all 5 paddies in ONE draw call!)
  const ricePositions: [number, number, number, number][] = [];
  for (const [px, pz, pw, pd] of paddies) {
    const step = 0.88;
    const cols = Math.floor((pw - 1.2) / step);
    const rows = Math.floor((pd - 1.2) / step);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const jx = (hash2(r * 13 + px, c * 7 + pz) - 0.5) * 0.34;
        const jz = (hash2(c * 17 + pz, r * 11 + px) - 0.5) * 0.34;
        const rx = px - pw / 2 + 0.8 + c * step + jx;
        const rz = pz - pd / 2 + 0.8 + r * step + jz;
        const sc = 0.78 + hash2(rx, rz) * 0.48;
        const rot = hash2(rz, rx) * Math.PI * 2;
        ricePositions.push([rx, rz, sc, rot]);
      }
    }
  }

  const riceGeo = createCrossedTuftGeometry(0.42, 0.74);
  const riceMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  applyWindShader(riceMat, uniforms, 0.14);

  const riceMesh = new THREE.InstancedMesh(riceGeo, riceMat, ricePositions.length);
  riceMesh.receiveShadow = true;
  riceMesh.castShadow = false; // huge FPS win on mobile while receiving crisp canopy/tree shadows!

  const cDeep = new THREE.Color('#3b7528');
  const cMid = new THREE.Color('#5f9934');
  const cGold = new THREE.Color('#9aba42');
  for (let i = 0; i < ricePositions.length; i++) {
    const [rx, rz, sc, rot] = ricePositions[i];
    dummy.position.set(rx, 0.02, rz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc * (0.9 + (i % 5) * 0.05), sc);
    dummy.updateMatrix();
    riceMesh.setMatrixAt(i, dummy.matrix);

    const tint = hash2(rx * 1.7, rz * 1.7);
    color.copy(cDeep).lerp(cMid, Math.min(1, tint * 1.4));
    if (tint > 0.72) color.lerp(cGold, (tint - 0.72) * 2.6);
    riceMesh.setColorAt(i, color);
  }
  riceMesh.instanceMatrix.needsUpdate = true;
  if (riceMesh.instanceColor) riceMesh.instanceColor.needsUpdate = true;

  // 2. Instanced Wild Grass & Pond Reeds (~540 tufts framing lotus pond, bunds & courtyard edges!)
  const grassSpots: [number, number, number, number][] = [];
  // Reeds circling the lotus pond at (9.2, 2.2)
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + hash2(i, 3.1) * 0.2;
    const rad = 2.48 + hash2(i, 9.7) * 0.65;
    const gx = 9.2 + Math.cos(a) * rad;
    const gz = 2.2 + Math.sin(a) * rad;
    if (gz > 4.6) continue;
    grassSpots.push([gx, gz, 0.85 + hash2(gx, gz) * 0.65, a]);
  }
  // Wild grass clusters around fence perimeter & courtyard flanks (strictly clear of deck/walkways!)
  for (let i = 0; i < 480; i++) {
    const gx = (hash2(i * 3.7, 1.3) - 0.5) * 44;
    const gz = -8.5 + hash2(i * 2.9, 8.7) * 14.5;
    // Skip restaurant deck, entry path, road, and paddy water interiors
    if (gx > -6.2 && gx < 6.2 && gz > -4.2 && gz < 5.4) continue;
    if (gz > 4.8) continue;
    if (gx > -22 && gx < -8.5 && gz > -18.5 && gz < -6.5) continue;
    if (gx > -5.5 && gx < 10.5 && gz > -19.5 && gz < -7.5) continue;
    if (gx > 12 && gx < 27 && gz > -18.5 && gz < -6.5) continue;
    if (gx > -22.5 && gx < -10.5 && gz > -5.5 && gz < 3.5) continue;
    if (gx > 10.5 && gx < 22.5 && gz > -5.5 && gz < 3.5) continue;
    if (Math.hypot(gx - 9.2, gz - 2.2) < 2.45) continue;
    if (gx > -7.8 && gx < -5.1 && gz > 0.3 && gz < 2.4) continue; // herb garden
    const sc = 0.65 + hash2(gx, gz) * 0.7;
    grassSpots.push([gx, gz, sc, hash2(gz, gx) * Math.PI * 2]);
  }

  const grassGeo = createCrossedTuftGeometry(0.36, 0.54);
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  applyWindShader(grassMat, uniforms, 0.11);

  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassSpots.length);
  grassMesh.receiveShadow = true;
  const gBase = new THREE.Color('#426b2c');
  const gWarm = new THREE.Color('#6c8734');
  for (let i = 0; i < grassSpots.length; i++) {
    const [gx, gz, sc, rot] = grassSpots[i];
    const gy = terrainHeightAt(gx, gz);
    dummy.position.set(gx, gy, gz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    color.copy(gBase).lerp(gWarm, hash2(gx * 2.1, gz * 2.1));
    grassMesh.setColorAt(i, color);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;

  return { riceMesh, grassMesh, uniforms };
}

/* -------------------------------------------------------------------------- */
/* 4. Custom GLSL Water Shader (Ripples, Fresnel Sky Reflection & Sun Glint)  */
/* -------------------------------------------------------------------------- */

export function createWaterShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.35, -0.75).normalize() },
      uSunColor: { value: new THREE.Color('#ffdca4') },
      uSkyColor: { value: new THREE.Color('#5a80ad') },
      uHorizonColor: { value: new THREE.Color('#f4a668') },
      uDeepColor: { value: new THREE.Color('#183a36') },
      uShallowColor: { value: new THREE.Color('#2d6152') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Subtle animated vertex micro-ripple
        wp.y += sin(wp.x * 2.2 + uTime * 1.9) * 0.008 + cos(wp.z * 2.5 - uTime * 1.5) * 0.008;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec2 p = vWorldPos.xz;
        // Multi-directional capillary wave slope
        float w1 = cos(p.x * 3.8 + uTime * 2.2 + p.y * 1.4);
        float w2 = sin(p.y * 4.6 - uTime * 1.8 - p.x * 1.7);
        float w3 = cos((p.x - p.y) * 6.5 + uTime * 3.1);
        vec3 n = normalize(vec3(
          (w1 * 0.032 + w3 * 0.018),
          1.0,
          (w2 * 0.032 - w3 * 0.018)
        ));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(n, V), 0.001, 0.999);
        float fresnel = pow(max(1.0 - ndotv, 0.0001), 3.2);

        // Edge shallow gradient (softly lighter near borders)
        float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float shallowMask = 1.0 - smoothstep(0.0, 0.22, edgeDist);
        vec3 waterBase = mix(uDeepColor, uShallowColor, 0.45 + shallowMask * 0.55);

        // Sky & warm horizon reflection
        vec3 R = reflect(-V, n);
        vec3 skyRefl = mix(uHorizonColor, uSkyColor, clamp(R.y * 1.8, 0.0, 1.0));
        vec3 col = mix(waterBase, skyRefl, clamp(0.18 + fresnel * 0.72, 0.0, 0.88));

        // Sun specular sparkle across ripples
        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(n, H), 0.0001), 96.0);
        col += uSunColor * spec * 1.35;

        // Subtle animated edge foam shimmer
        float foam = smoothstep(0.06, 0.0, edgeDist) * (0.14 + 0.08 * sin(p.x * 6.0 + uTime * 2.5));
        col += vec3(0.85, 0.92, 0.88) * foam;

        gl_FragColor = vec4(col, 0.93);
      }
    `,
  });
}

/* -------------------------------------------------------------------------- */
/* 5. Custom GLSL Volumetric Light Shaft Shader (Fresnel + Dust Turbulence)   */
/* -------------------------------------------------------------------------- */

export function createVolumetricLightMaterial(colorHex = '#ffcf86', baseOpacity = 0.14): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        // Smooth edge softness (clamp base > 0 so GLSL pow() NEVER produces NaN on ANGLE/mobile GPUs!)
        float ndv = max(abs(dot(normalize(vNormalW), V)), 0.0001);
        float edgeFade = pow(ndv, 1.55);
        // Vertical attenuation (brightest near lamp/eave source, fades cleanly to floor)
        float topFade = smoothstep(1.0, 0.86, vUv.y);
        float bottomFade = smoothstep(0.0, 0.65, vUv.y);
        // Subtle drifting volumetric dust wisps
        float wisp = 0.82 + 0.18 * sin(vWorldPos.y * 3.2 - uTime * 0.9 + vWorldPos.x * 2.4)
                          * cos(vWorldPos.z * 2.8 + uTime * 0.65);
        float alpha = edgeFade * topFade * bottomFade * wisp * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/* -------------------------------------------------------------------------- */
/* 6. Bloom + Filmic Color Grading Post-Processing ShaderPass                 */
/* -------------------------------------------------------------------------- */

export function createColorGradingPass(): ShaderPass {
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      uTimeOfDay: { value: 0.35 },
      uSaturation: { value: 1.10 },
      uContrast: { value: 1.06 },
      uVignette: { value: 0.22 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTimeOfDay;
      uniform float uSaturation;
      uniform float uContrast;
      uniform float uVignette;
      varying vec2 vUv;

      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        vec3 col = clamp(texel.rgb, vec3(0.0), vec3(10.0));

        // Warm golden-hour highlights & cool twilight shadow split-toning
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 warmHighlight = mix(vec3(1.05, 1.00, 0.92), vec3(1.08, 0.96, 0.84), smoothstep(0.2, 0.7, uTimeOfDay));
        vec3 coolShadow = mix(vec3(0.96, 0.98, 1.03), vec3(0.90, 0.94, 1.08), smoothstep(0.45, 1.0, uTimeOfDay));
        vec3 grade = mix(coolShadow, warmHighlight, smoothstep(0.18, 0.78, luma));
        col *= grade;

        // Gentle saturation lift
        float luma2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma2), col, uSaturation);

        // Soft filmic S-curve micro-contrast
        col = (col - 0.5) * uContrast + 0.5;
        col = max(col, vec3(0.0));

        // Subtle cinematic vignette (keeps edges rich without darkening HUD)
        vec2 uvC = vUv * 2.0 - 1.0;
        float vig = 1.0 - dot(uvC, uvC) * uVignette * 0.45;
        col *= clamp(vig, 0.72, 1.0);

        gl_FragColor = vec4(col, texel.a);
      }
    `,
  };
  return new ShaderPass(shader);
}
