import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

/** Generate a tangent-space PBR Normal Map from a grayscale height/bump canvas using a 3x3 Sobel kernel */
function heightToNormalCanvas(src: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  // Downsample large 1024 canvases to 512 for fast boot while keeping crisp micro-surface normals
  const w = Math.min(src.width, 512);
  const h = Math.min(src.height, 512);
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext('2d')!;
  tctx.drawImage(src, 0, 0, w, h);
  const srcData = tctx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const dst = octx.createImageData(w, h);
  const d = dst.data;

  const sample = (x: number, y: number): number => {
    const xx = (x + w) % w;
    const yy = (y + h) % h;
    return srcData[(yy * w + xx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  octx.putImageData(dst, 0, 0);
  return out;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

/** Rich weathered teak wood planks with subtle tone variation, bevel grooves & grain */
export function createWoodPlankTextures(repeatX = 3, repeatY = 3): PbrTextureSet {
  const W = 1024;
  const H = 1024;
  const [cCol, col] = makeCanvas(W, H);
  const [cBump, bump] = makeCanvas(W, H);
  const [cRough, rough] = makeCanvas(W, H);
  const rand = seededRand(101);

  const planks = 8;
  const ph = H / planks;

  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const baseHue = 24 + (rand() - 0.5) * 8;
    const baseSat = 42 + (rand() - 0.5) * 12;
    const baseLit = 26 + (rand() - 0.5) * 9;

    col.fillStyle = `hsl(${baseHue}, ${baseSat}%, ${baseLit}%)`;
    col.fillRect(0, y0, W, ph);

    const roughBase = Math.floor(145 + (rand() - 0.5) * 35);
    rough.fillStyle = `rgb(${roughBase},${roughBase},${roughBase})`;
    rough.fillRect(0, y0, W, ph);

    bump.fillStyle = 'rgb(148,148,148)';
    bump.fillRect(0, y0, W, ph);

    // Fine wood grain fibers
    for (let g = 0; g < 160; g++) {
      const gy = y0 + rand() * ph;
      const alpha = 0.04 + rand() * 0.14;
      const dark = rand() > 0.35;
      col.strokeStyle = dark ? `rgba(28,16,8,${alpha})` : `rgba(176,128,82,${alpha * 0.6})`;
      col.lineWidth = 0.8 + rand() * 2.1;
      col.beginPath();
      const waveAmp = 1.5 + rand() * 3.5;
      const phase = rand() * Math.PI * 2;
      for (let x = 0; x <= W; x += 48) {
        const yy = gy + Math.sin(x * 0.011 + phase) * waveAmp;
        if (x === 0) col.moveTo(x, yy);
        else col.lineTo(x, yy);
      }
      col.stroke();

      bump.strokeStyle = dark ? `rgba(90,90,90,${alpha * 1.4})` : `rgba(195,195,195,${alpha})`;
      bump.lineWidth = 1.2;
      bump.stroke();
    }

    // Occasional knot
    if (rand() > 0.45) {
      const kx = 120 + rand() * (W - 240);
      const ky = y0 + ph * (0.28 + rand() * 0.44);
      const kr = 8 + rand() * 14;
      const grad = col.createRadialGradient(kx, ky, 1, kx, ky, kr * 2.1);
      grad.addColorStop(0, 'rgba(20,10,5,0.72)');
      grad.addColorStop(0.5, 'rgba(42,24,12,0.35)');
      grad.addColorStop(1, 'rgba(42,24,12,0)');
      col.fillStyle = grad;
      col.beginPath();
      col.ellipse(kx, ky, kr * 2.2, kr * 0.78, 0, 0, Math.PI * 2);
      col.fill();
    }

    // Butt joint seam
    const seamX = Math.floor((0.18 + rand() * 0.64) * W);
    col.fillStyle = 'rgba(14,8,4,0.82)';
    col.fillRect(seamX, y0, 3, ph);
    bump.fillStyle = 'rgb(20,20,20)';
    bump.fillRect(seamX, y0, 4, ph);

    // Horizontal plank bevel groove
    col.fillStyle = 'rgba(12,7,3,0.92)';
    col.fillRect(0, y0, W, 4);
    col.fillStyle = 'rgba(220,175,120,0.08)';
    col.fillRect(0, y0 + 4, W, 2);

    bump.fillStyle = 'rgb(15,15,15)';
    bump.fillRect(0, y0, W, 5);
    rough.fillStyle = 'rgb(235,235,235)';
    rough.fillRect(0, y0, W, 5);
  }

  return {
    map: configureTex(cCol, repeatX, repeatY, true),
    bumpMap: configureTex(cBump, repeatX, repeatY, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 2.8), repeatX, repeatY, false),
    roughnessMap: configureTex(cRough, repeatX, repeatY, false),
  };
}

/** Authentic woven Pha Khao Ma (ผ้าขาวม้า) plaid cotton fabric */
export function createPhaKhaoMaTextures(variant = 0): PbrTextureSet {
  const S = 512;
  const [cCol, col] = makeCanvas(S, S);
  const [cBump, bump] = makeCanvas(S, S);

  const palettes = [
    { base: '#7f1d1d', stripeA: '#f2e8d5', stripeB: '#1d3557', stripeC: '#d99b38' },
    { base: '#1d3557', stripeA: '#f2e8d5', stripeB: '#b9382c', stripeC: '#d9a441' },
    { base: '#3d5a45', stripeA: '#f4ebd9', stripeB: '#a63429', stripeC: '#e0a943' },
  ];
  const pal = palettes[variant % palettes.length];

  col.fillStyle = pal.base;
  col.fillRect(0, 0, S, S);

  const drawStripe = (pos: number, width: number, color: string, horizontal: boolean, alpha: number) => {
    col.save();
    col.globalAlpha = alpha;
    col.fillStyle = color;
    if (horizontal) col.fillRect(0, pos, S, width);
    else col.fillRect(pos, 0, width, S);
    col.restore();
  };

  for (let i = 0; i < S; i += 64) {
    drawStripe(i, 12, pal.stripeA, true, 0.85);
    drawStripe(i + 18, 6, pal.stripeC, true, 0.78);
    drawStripe(i + 34, 14, pal.stripeB, true, 0.82);

    drawStripe(i, 12, pal.stripeA, false, 0.55);
    drawStripe(i + 18, 6, pal.stripeC, false, 0.55);
    drawStripe(i + 34, 14, pal.stripeB, false, 0.55);
  }

  // Fine woven cotton warp/weft bump
  bump.fillStyle = '#808080';
  bump.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const checker = ((x + y) / 4) % 2 === 0;
      bump.fillStyle = checker ? '#b8b8b8' : '#555555';
      bump.fillRect(x, y, 3, 3);
      col.fillStyle = checker ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
      col.fillRect(x, y, 3, 3);
    }
  }

  return {
    map: configureTex(cCol, 2, 1, true),
    bumpMap: configureTex(cBump, 2, 1, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 1.8), 2, 1, false),
  };
}

/** Herringbone woven bamboo texture for katip baskets, ceiling & walls */
export function createBambooWeaveTextures(repeatX = 4, repeatY = 4): PbrTextureSet {
  const S = 512;
  const [cCol, col] = makeCanvas(S, S);
  const [cBump, bump] = makeCanvas(S, S);
  const rand = seededRand(202);

  col.fillStyle = '#8b683b';
  col.fillRect(0, 0, S, S);
  bump.fillStyle = '#303030';
  bump.fillRect(0, 0, S, S);

  const cell = 32;
  for (let y = 0; y < S; y += cell) {
    for (let x = 0; x < S; x += cell) {
      const alt = ((x / cell) + (y / cell)) % 2 === 0;
      const shade = 0.88 + rand() * 0.24;
      const r = Math.min(255, Math.floor((alt ? 196 : 162) * shade));
      const g = Math.min(255, Math.floor((alt ? 152 : 122) * shade));
      const b = Math.min(255, Math.floor((alt ? 92 : 70) * shade));

      col.fillStyle = `rgb(${r},${g},${b})`;
      col.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      col.fillStyle = 'rgba(40,22,8,0.28)';
      col.fillRect(x, y, cell, 2);
      col.fillRect(x, y, 2, cell);

      const grad = col.createLinearGradient(
        x,
        y,
        alt ? x + cell : x,
        alt ? y : y + cell
      );
      grad.addColorStop(0, 'rgba(0,0,0,0.18)');
      grad.addColorStop(0.5, 'rgba(255,235,195,0.16)');
      grad.addColorStop(1, 'rgba(0,0,0,0.18)');
      col.fillStyle = grad;
      col.fillRect(x + 2, y + 2, cell - 4, cell - 4);

      bump.fillStyle = alt ? '#c8c8c8' : '#969696';
      bump.fillRect(x + 2, y + 2, cell - 4, cell - 4);
    }
  }

  return {
    map: configureTex(cCol, repeatX, repeatY, true),
    bumpMap: configureTex(cBump, repeatX, repeatY, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 2.4), repeatX, repeatY, false),
  };
}

/** Corrugated galvanized zinc roof with subtle weathered patina & rust streaks */
export function createZincRoofTextures(repeatX = 4, repeatY = 2): PbrTextureSet {
  const S = 512;
  const [cCol, col] = makeCanvas(S, S);
  const [cBump, bump] = makeCanvas(S, S);
  const rand = seededRand(303);

  const ridges = 16;
  for (let x = 0; x < S; x++) {
    const wave = Math.sin((x / S) * ridges * Math.PI * 2) * 0.5 + 0.5;
    const base = Math.floor(82 + wave * 34);
    col.fillStyle = `rgb(${base + 8},${base + 6},${base + 4})`;
    col.fillRect(x, 0, 1, S);

    const bVal = Math.floor(35 + wave * 195);
    bump.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bump.fillRect(x, 0, 1, S);
  }

  // Subtle warm rust streaks and patina speckles
  for (let i = 0; i < 45; i++) {
    const rx = rand() * S;
    const ry = rand() * S;
    const rw = 8 + rand() * 34;
    const rh = 40 + rand() * 140;
    const g = col.createRadialGradient(rx, ry, 2, rx, ry, Math.max(rw, rh));
    g.addColorStop(0, `rgba(130, 62, 30, ${0.14 + rand() * 0.2})`);
    g.addColorStop(1, 'rgba(130, 62, 30, 0)');
    col.fillStyle = g;
    col.fillRect(rx - rw, ry - rh, rw * 2, rh * 2);
  }

  return {
    map: configureTex(cCol, repeatX, repeatY, true),
    bumpMap: configureTex(cBump, repeatX, repeatY, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 3.2), repeatX, repeatY, false),
  };
}

/** Packed Isan red-brown earth & fine gravel courtyard texture */
export function createGroundTextures(repeatX = 12, repeatY = 12): PbrTextureSet {
  const S = 512;
  const [cCol, col] = makeCanvas(S, S);
  const [cBump, bump] = makeCanvas(S, S);
  const rand = seededRand(404);

  col.fillStyle = '#4f3d2a';
  col.fillRect(0, 0, S, S);
  bump.fillStyle = '#787878';
  bump.fillRect(0, 0, S, S);

  // Soft mossy/earthy patches
  for (let i = 0; i < 120; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 16 + rand() * 48;
    const isGrass = rand() > 0.62;
    const g = col.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, isGrass ? 'rgba(68, 86, 46, 0.34)' : 'rgba(112, 78, 48, 0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    col.fillStyle = g;
    col.beginPath();
    col.arc(x, y, r, 0, Math.PI * 2);
    col.fill();
  }

  // Fine pebbles
  for (let i = 0; i < 1400; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 0.8 + rand() * 2.8;
    const bright = rand() > 0.5;
    col.fillStyle = bright ? `rgba(148,120,88,${0.2 + rand() * 0.2})` : `rgba(38,28,18,${0.25 + rand() * 0.25})`;
    col.beginPath();
    col.arc(x, y, r, 0, Math.PI * 2);
    col.fill();

    bump.fillStyle = bright ? 'rgba(195,195,195,0.4)' : 'rgba(55,55,55,0.4)';
    bump.beginPath();
    bump.arc(x, y, r, 0, Math.PI * 2);
    bump.fill();
  }

  return {
    map: configureTex(cCol, repeatX, repeatY, true),
    bumpMap: configureTex(cBump, repeatX, repeatY, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 2.2), repeatX, repeatY, false),
  };
}

/** Wheel-thrown terracotta clay texture with fine speckle */
export function createTerracottaTextures(): PbrTextureSet {
  const S = 512;
  const [cCol, col] = makeCanvas(S, S);
  const [cBump, bump] = makeCanvas(S, S);
  const rand = seededRand(505);

  col.fillStyle = '#9c4c2f';
  col.fillRect(0, 0, S, S);
  bump.fillStyle = '#808080';
  bump.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 2) {
    const wave = Math.sin(y * 0.35) * 0.5 + 0.5;
    col.fillStyle = `rgba(60, 22, 10, ${0.06 + wave * 0.08})`;
    col.fillRect(0, y, S, 1);
    const bv = Math.floor(110 + wave * 34);
    bump.fillStyle = `rgb(${bv},${bv},${bv})`;
    bump.fillRect(0, y, S, 2);
  }

  for (let i = 0; i < 1800; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 0.6 + rand() * 1.8;
    col.fillStyle = rand() > 0.5 ? 'rgba(218,145,105,0.18)' : 'rgba(52,20,12,0.22)';
    col.fillRect(x, y, r, r);
  }

  return {
    map: configureTex(cCol, 2, 2, true),
    bumpMap: configureTex(cBump, 2, 2, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 2.0), 2, 2, false),
  };
}

/** Hand-painted wooden signboard "ครัวอีสาน — ส้มตำเตาถ่าน" */
export function createSignboardTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 384;
  const [c, ctx] = makeCanvas(W, H);
  const rand = seededRand(606);

  // Dark lacquered teak board background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3a2417');
  bg.addColorStop(0.5, '#2b1910');
  bg.addColorStop(1, '#22130b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 120; i++) {
    ctx.strokeStyle = `rgba(220, 175, 115, ${0.02 + rand() * 0.04})`;
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    const y = rand() * H;
    ctx.moveTo(0, y);
    ctx.lineTo(W, y + (rand() - 0.5) * 14);
    ctx.stroke();
  }

  // Aged brass double border frame
  ctx.strokeStyle = '#d4a664';
  ctx.lineWidth = 6;
  ctx.strokeRect(22, 22, W - 44, H - 44);
  ctx.strokeStyle = 'rgba(212,166,100,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // Corner brass flourishes
  const corners = [
    [48, 48],
    [W - 48, 48],
    [48, H - 48],
    [W - 48, H - 48],
  ];
  ctx.fillStyle = '#d4a664';
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5ead6';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 12;
  ctx.font = '700 112px "Anuphan", "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('ครัวอีสาน', W / 2, 162);

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#d9ad6f';
  ctx.font = '500 36px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText('ส้มตำเตาถ่าน  ·  ไก่ย่าง  ·  ข้าวเหนียวร้อน', W / 2, 268);

  return configureTex(c, 1, 1, true);
}

/** Veined tropical banana leaf texture */
export function createBananaLeafTextures(): PbrTextureSet {
  const S = 512;
  const [cCol, col] = makeCanvas(S, S);
  const [cBump, bump] = makeCanvas(S, S);

  const g = col.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#2a5a20');
  g.addColorStop(0.46, '#3f7629');
  g.addColorStop(0.5, '#6d9b3b');
  g.addColorStop(0.54, '#3f7629');
  g.addColorStop(1, '#24501c');
  col.fillStyle = g;
  col.fillRect(0, 0, S, S);

  bump.fillStyle = '#808080';
  bump.fillRect(0, 0, S, S);

  for (let x = 0; x < S; x += 8) {
    col.strokeStyle = 'rgba(130, 178, 66, 0.22)';
    col.lineWidth = 1.5;
    col.beginPath();
    col.moveTo(x, S / 2);
    col.lineTo(x + 14, 0);
    col.moveTo(x, S / 2);
    col.lineTo(x + 14, S);
    col.stroke();

    bump.strokeStyle = 'rgba(220,220,220,0.45)';
    bump.lineWidth = 2;
    bump.stroke();
  }

  return {
    map: configureTex(cCol, 1, 1, true),
    bumpMap: configureTex(cBump, 1, 1, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 2.0), 1, 1, false),
  };
}

/** Soft radial smoke / steam / glow sprite texture */
export function createSoftGlowTexture(innerRgba = 'rgba(255,244,225,1)', outerRgba = 'rgba(255,244,225,0)'): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.45, innerRgba.replace(/,[\d.]+\)$/, ',0.45)'));
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Weathered Thai two-lane asphalt road texture with dashed center & white edge stripes */
export function createAsphaltRoadTextures(repeatX = 6): PbrTextureSet {
  const W = 512;
  const H = 512;
  const [cCol, col] = makeCanvas(W, H);
  const [cBump, bump] = makeCanvas(W, H);
  const rand = seededRand(707);

  col.fillStyle = '#2d2f33';
  col.fillRect(0, 0, W, H);
  bump.fillStyle = '#7c7c7c';
  bump.fillRect(0, 0, W, H);

  // Subtle tire wear lanes
  for (const ly of [0.24, 0.76]) {
    const g = col.createLinearGradient(0, (ly - 0.14) * H, 0, (ly + 0.14) * H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(18,18,20,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    col.fillStyle = g;
    col.fillRect(0, (ly - 0.14) * H, W, 0.28 * H);
  }

  // Fine asphalt stone aggregate grain
  for (let i = 0; i < 4200; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const s = 1 + rand() * 2;
    const b = rand() > 0.5;
    col.fillStyle = b ? `rgba(118,120,126,${0.12 + rand() * 0.16})` : `rgba(20,20,22,${0.2 + rand() * 0.22})`;
    col.fillRect(x, y, s, s);
    bump.fillStyle = b ? 'rgba(175,175,175,0.4)' : 'rgba(55,55,55,0.4)';
    bump.fillRect(x, y, s, s);
  }

  // Crisp white outer shoulder lines
  col.fillStyle = '#d9d3c5';
  col.fillRect(0, 22, W, 12);
  col.fillRect(0, H - 34, W, 12);

  // Double dashed amber-yellow center divider
  col.fillStyle = '#d9a438';
  col.fillRect(40, H / 2 - 14, 180, 9);
  col.fillRect(300, H / 2 - 14, 180, 9);
  col.fillRect(40, H / 2 + 5, 180, 9);
  col.fillRect(300, H / 2 + 5, 180, 9);

  return {
    map: configureTex(cCol, repeatX, 1, true),
    bumpMap: configureTex(cBump, repeatX, 1, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 2.2), repeatX, 1, false),
  };
}

/** Warm sandstone Thai street sidewalk pavers */
export function createSidewalkTextures(repeatX = 16, repeatY = 2): PbrTextureSet {
  const S = 512;
  const [cCol, col] = makeCanvas(S, S);
  const [cBump, bump] = makeCanvas(S, S);
  const rand = seededRand(808);

  col.fillStyle = '#8b8072';
  col.fillRect(0, 0, S, S);
  bump.fillStyle = '#606060';
  bump.fillRect(0, 0, S, S);

  const tiles = 4;
  const tw = S / tiles;
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const shade = 0.90 + rand() * 0.18;
      const r = Math.min(255, Math.floor(156 * shade));
      const g = Math.min(255, Math.floor(144 * shade));
      const b = Math.min(255, Math.floor(126 * shade));
      col.fillStyle = `rgb(${r},${g},${b})`;
      col.fillRect(x * tw + 4, y * tw + 4, tw - 8, tw - 8);
      bump.fillStyle = '#c8c8c8';
      bump.fillRect(x * tw + 4, y * tw + 4, tw - 8, tw - 8);
    }
  }
  return {
    map: configureTex(cCol, repeatX, repeatY, true),
    bumpMap: configureTex(cBump, repeatX, repeatY, false),
    normalMap: configureTex(heightToNormalCanvas(cBump, 2.4), repeatX, repeatY, false),
  };
}

/** Crisp illuminated Thai storefront signboard texture */
export function createShopSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  textHex = '#f8f2e6'
): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textHex;
  ctx.font = '700 84px "Anuphan", "IBM Plex Sans Thai", sans-serif';
  ctx.fillText(title, W / 2, 108);

  ctx.fillStyle = accentHex;
  ctx.font = '500 32px "IBM Plex Sans Thai", sans-serif';
  ctx.fillText(subtitle, W / 2, 186);

  return configureTex(c, 1, 1, true);
}
