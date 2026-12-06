import * as THREE from 'three';
import {
  ART,
  CARD_DATA,
  RAINBOW_BANDS,
  getPosterBodyUrls,
  getSparkleCoreUrls,
  loadCachedImage,
  type PackSkin,
} from '../../data/art';
import type { CabinetBrandingConfig } from '../../data/config';

export interface BlindBoxMaterialSet {
  materials: THREE.MeshStandardMaterial[];
  textures: THREE.CanvasTexture[];
}

export interface LoadedArtAssets {
  mascot: HTMLImageElement[];
  characters: HTMLImageElement[];
}

function makeCanvas(
  logicalW: number,
  logicalH: number,
  texScale = 1
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const scale = Math.max(0.35, Math.min(1, texScale));
  const c = document.createElement('canvas');
  c.width = Math.max(16, Math.round(logicalW * scale));
  c.height = Math.max(16, Math.round(logicalH * scale));
  const ctx = c.getContext('2d')!;
  if (scale !== 1) {
    ctx.scale(c.width / logicalW, c.height / logicalH);
  }
  return [c, ctx];
}

function finishTexture(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(8, maxAniso || 1));
  tex.needsUpdate = true;
  return tex;
}

function shadeHex(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) + amt));
  const b = Math.min(255, Math.max(0, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

/** First-paint Priority 1: Loads only the 4 Sparkle mascot layers for the 3D blind boxes */
export async function loadSparkleMascotAssets(): Promise<HTMLImageElement[]> {
  return Promise.all(getSparkleCoreUrls().map(loadCachedImage));
}

/** First-paint Priority 2: Loads the 5 character body thumbnails for the front cabinet poster */
export async function loadPosterCharacterAssets(): Promise<HTMLImageElement[]> {
  return Promise.all(getPosterBodyUrls().map(loadCachedImage));
}

/** Convenience wrapper loading both first-paint mascot + poster layers */
export async function loadCabinetArtAssets(): Promise<LoadedArtAssets> {
  const [mascot, characters] = await Promise.all([
    loadSparkleMascotAssets(),
    loadPosterCharacterAssets(),
  ]);
  return { mascot, characters };
}

/**
 * Creates a full 6-face MeshStandardMaterial array for a 3D blind box matching our CSS blind-box design.
 * BoxGeometry face order: [+X right, -X left, +Y top, -Y bottom, +Z front, -Z back]
 */
export function createBlindBoxMaterials(
  skin: PackSkin,
  mascotImgs: HTMLImageElement[],
  maxAniso: number,
  texScale = 1
): BlindBoxMaterialSet {
  const [seriesName, baseHex] = skin;
  const textures: THREE.CanvasTexture[] = [];

  // 1. Front face (256 x 356)
  const [fc, fctx] = makeCanvas(256, 356, texScale);
  const fGrad = fctx.createLinearGradient(0, 0, 220, 356);
  fGrad.addColorStop(0, shadeHex(baseHex, 24));
  fGrad.addColorStop(0.55, baseHex);
  fGrad.addColorStop(1, shadeHex(baseHex, -28));
  fctx.fillStyle = fGrad;
  fctx.fillRect(0, 0, 256, 356);

  // Subtle satin diagonal reflection
  const sheen = fctx.createLinearGradient(12, 0, 68, 356);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  fctx.fillStyle = sheen;
  fctx.fillRect(0, 0, 256, 356);

  // Perforated top zipper tear band
  fctx.fillStyle = 'rgba(255,255,255,0.12)';
  fctx.fillRect(0, 0, 256, 48);
  fctx.strokeStyle = 'rgba(255,255,255,0.65)';
  fctx.lineWidth = 2;
  fctx.setLineDash([6, 5]);
  fctx.beginPath();
  fctx.moveTo(0, 48);
  fctx.lineTo(256, 48);
  fctx.stroke();
  fctx.setLineDash([]);

  // Pull tab micro label
  fctx.fillStyle = 'rgba(255,255,255,0.9)';
  fctx.font = '700 10px system-ui, -apple-system, sans-serif';
  fctx.fillText('PULL TAB  →', 20, 29);

  // Brand mark & series
  fctx.fillStyle = '#ffffff';
  fctx.font = '800 38px ui-rounded, system-ui, sans-serif';
  fctx.fillText('holo', 18, 92);

  fctx.fillStyle = 'rgba(255,255,255,0.8)';
  fctx.font = '600 11px system-ui, sans-serif';
  fctx.textAlign = 'right';
  fctx.fillText(seriesName.toUpperCase(), 236, 86);
  fctx.textAlign = 'left';

  // Die-cut showcase window
  const rx = 20;
  const ry = 108;
  const rw = 216;
  const rh = 204;
  fctx.fillStyle = 'rgba(255,255,255,0.14)';
  fctx.beginPath();
  fctx.roundRect(rx, ry, rw, rh, 16);
  fctx.fill();
  fctx.strokeStyle = 'rgba(255,255,255,0.32)';
  fctx.lineWidth = 1.5;
  fctx.stroke();

  // Draw Sparkle mascot layers inside die-cut window
  const [bodyImg, eye0Img, eye1Img, mouthImg] = mascotImgs;
  const mx = 34;
  const my = 114;
  const ms = 188;
  if (bodyImg && bodyImg.complete && bodyImg.naturalWidth > 0) {
    fctx.drawImage(bodyImg, mx, my, ms, ms);
    const drawLayer = (img: HTMLImageElement | undefined, box: readonly [number, number, number, string]) => {
      if (!img || !img.complete || img.naturalWidth === 0) return;
      const w = (box[2] / 100) * ms;
      const h = (img.naturalHeight / img.naturalWidth) * w;
      fctx.drawImage(img, mx + (box[0] / 100) * ms, my + (box[1] / 100) * ms, w, h);
    };
    drawLayer(eye0Img, ART.sparkle.eyes[0]);
    drawLayer(eye1Img, ART.sparkle.eyes[1]);
    drawLayer(mouthImg, ART.sparkle.mouth);
  } else {
    fctx.fillStyle = '#fff3c4';
    fctx.beginPath();
    fctx.moveTo(128, 140);
    fctx.quadraticCurveTo(142, 198, 198, 210);
    fctx.quadraticCurveTo(142, 222, 128, 280);
    fctx.quadraticCurveTo(114, 222, 58, 210);
    fctx.quadraticCurveTo(114, 198, 128, 140);
    fctx.fill();
  }

  // Footer print
  fctx.fillStyle = 'rgba(255,255,255,0.88)';
  fctx.font = '600 12px system-ui, sans-serif';
  fctx.fillText('Blind box', 20, 338);
  fctx.textAlign = 'right';
  fctx.fillText('5 cards', 236, 338);
  fctx.textAlign = 'left';

  // Crisp cardboard edge highlight
  fctx.strokeStyle = 'rgba(255,255,255,0.24)';
  fctx.lineWidth = 3;
  fctx.strokeRect(1.5, 1.5, 253, 353);

  const frontTex = finishTexture(fc, maxAniso);
  textures.push(frontTex);

  // 2. Side face (128 x 356)
  const [sc, sctx] = makeCanvas(128, 356, texScale);
  const sGrad = sctx.createLinearGradient(0, 0, 0, 356);
  sGrad.addColorStop(0, shadeHex(baseHex, 8));
  sGrad.addColorStop(1, shadeHex(baseHex, -32));
  sctx.fillStyle = sGrad;
  sctx.fillRect(0, 0, 128, 356);

  sctx.fillStyle = 'rgba(255,255,255,0.1)';
  sctx.fillRect(0, 0, 128, 48);
  sctx.strokeStyle = 'rgba(255,255,255,0.4)';
  sctx.setLineDash([5, 4]);
  sctx.beginPath();
  sctx.moveTo(0, 48);
  sctx.lineTo(128, 48);
  sctx.stroke();
  sctx.setLineDash([]);

  sctx.save();
  sctx.translate(64, 175);
  sctx.rotate(Math.PI / 2);
  sctx.fillStyle = 'rgba(255,255,255,0.82)';
  sctx.font = '700 12px system-ui, sans-serif';
  sctx.textAlign = 'center';
  sctx.fillText(`HOLO · ${seriesName.toUpperCase()}`, 0, 4);
  sctx.restore();

  for (let i = 0; i < 5; i++) {
    sctx.beginPath();
    sctx.arc(64, 272 + i * 14, 3.6, 0, Math.PI * 2);
    sctx.fillStyle = i === 4 ? '#ffd34d' : 'rgba(255,255,255,0.6)';
    sctx.fill();
  }

  const sideTex = finishTexture(sc, maxAniso);
  textures.push(sideTex);

  // 3. Top lid face (256 x 128)
  const [tc, tctx] = makeCanvas(256, 128, texScale);
  const tGrad = tctx.createLinearGradient(0, 0, 256, 128);
  tGrad.addColorStop(0, shadeHex(baseHex, 34));
  tGrad.addColorStop(1, shadeHex(baseHex, -6));
  tctx.fillStyle = tGrad;
  tctx.fillRect(0, 0, 256, 128);
  tctx.strokeStyle = 'rgba(255,255,255,0.34)';
  tctx.lineWidth = 3;
  tctx.strokeRect(2, 2, 252, 124);

  tctx.fillStyle = 'rgba(255,255,255,0.92)';
  tctx.font = '800 34px ui-rounded, system-ui, sans-serif';
  tctx.textAlign = 'center';
  tctx.fillText('holo', 128, 76);

  tctx.fillStyle = 'rgba(255,255,255,0.45)';
  tctx.beginPath();
  tctx.roundRect(102, 108, 52, 20, [8, 8, 0, 0]);
  tctx.fill();

  const topTex = finishTexture(tc, maxAniso);
  textures.push(topTex);

  // 4. Back face (256 x 356)
  const [bc, bctx] = makeCanvas(256, 356, texScale);
  bctx.fillStyle = shadeHex(baseHex, -12);
  bctx.fillRect(0, 0, 256, 356);
  bctx.fillStyle = 'rgba(255,255,255,0.9)';
  bctx.font = '800 28px ui-rounded, system-ui, sans-serif';
  bctx.textAlign = 'center';
  bctx.fillText('holo', 128, 74);

  bctx.fillStyle = 'rgba(255,255,255,0.8)';
  bctx.font = '500 13px system-ui, sans-serif';
  bctx.fillText('5 collectible cards', 128, 148);
  bctx.fillText('Secret ultra rare inside', 128, 170);

  bctx.fillStyle = '#ffffff';
  bctx.beginPath();
  bctx.roundRect(72, 276, 112, 42, 6);
  bctx.fill();
  bctx.fillStyle = '#181818';
  for (let x = 82; x < 174; x += 6) {
    bctx.fillRect(x, 284, x % 12 === 0 ? 3 : 2, 26);
  }

  const backTex = finishTexture(bc, maxAniso);
  textures.push(backTex);

  const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.4, metalness: 0.05 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.46, metalness: 0.04 });
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.36, metalness: 0.05 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: shadeHex(baseHex, -36), roughness: 0.65, metalness: 0.02 });
  const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.48, metalness: 0.03 });

  return {
    materials: [sideMat, sideMat, topMat, bottomMat, frontMat, backMat],
    textures,
  };
}

/** High-resolution illuminated marquee banner texture for top of the claw machine */
export function createMarqueeTexture(
  maxAniso: number,
  branding?: Partial<CabinetBrandingConfig>,
  texScale = 1
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 240, texScale);

  const bg = ctx.createLinearGradient(0, 0, 1024, 240);
  bg.addColorStop(0, '#191c2e');
  bg.addColorStop(0.5, '#212640');
  bg.addColorStop(1, '#171929');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 240);

  // Subtle decorative starry sparkles
  ctx.fillStyle = 'rgba(255, 242, 200, 0.35)';
  const stars = [
    [92, 62, 6],
    [136, 178, 4],
    [454, 52, 5],
    [934, 68, 7],
    [894, 176, 4.5],
  ];
  for (const [sx, sy, sr] of stars) {
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr * 1.6);
    ctx.quadraticCurveTo(sx + sr * 0.25, sy - sr * 0.25, sx + sr * 1.6, sy);
    ctx.quadraticCurveTo(sx + sr * 0.25, sy + sr * 0.25, sx, sy + sr * 1.6);
    ctx.quadraticCurveTo(sx - sr * 0.25, sy + sr * 0.25, sx - sr * 1.6, sy);
    ctx.quadraticCurveTo(sx - sr * 0.25, sy - sr * 0.25, sx, sy - sr * 1.6);
    ctx.fill();
  }

  // Crisp 7-stripe holo rainbow accent bars along top & bottom edges
  const sw = 1024 / RAINBOW_BANDS.length;
  RAINBOW_BANDS.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(i * sw, 0, sw + 1, 16);
    ctx.fillRect(i * sw, 224, sw + 1, 16);
  });

  // Main brand lockup
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 112px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(branding?.brand ?? 'holo', 310, 122);

  // Vertical hairline divider
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(486, 58, 3, 124);

  // Sub-title lockup
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px system-ui, -apple-system, sans-serif';
  ctx.fillText(branding?.marqueeTitle ?? 'BLIND BOX CLAW', 522, 98);

  ctx.fillStyle = '#ffd34d';
  ctx.font = '700 21px system-ui, -apple-system, sans-serif';
  ctx.fillText(branding?.marqueeSubtitle ?? 'SERIES 01  ★  5 HOLO CARDS INSIDE', 522, 148);

  return finishTexture(c, maxAniso);
}

/** Boutique studio back-panel graphic inside the claw machine bay */
export function createBackWallTexture(maxAniso: number, texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512, texScale);
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#22263b');
  bg.addColorStop(0.55, '#1b1e30');
  bg.addColorStop(1, '#151726');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Warm showcase gallery spotlight behind the blind box stack
  const spot = ctx.createRadialGradient(256, 300, 18, 256, 300, 245);
  spot.addColorStop(0, 'rgba(255, 244, 214, 0.16)');
  spot.addColorStop(1, 'rgba(255, 244, 214, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, 512, 512);

  // Architectural pegboard grid dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.085)';
  for (let y = 32; y < 490; y += 28) {
    for (let x = 32; x < 490; x += 28) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Hairline inner frame with champagne gold corner brackets
  ctx.strokeStyle = 'rgba(255, 232, 180, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 464, 464);

  // Subtle concentric showcase rings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(256, 255, 152, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(256, 255, 102, 0, Math.PI * 2);
  ctx.stroke();

  // Four-point star crest watermark in center
  ctx.fillStyle = 'rgba(255, 224, 140, 0.1)';
  ctx.beginPath();
  ctx.moveTo(256, 178);
  ctx.quadraticCurveTo(270, 240, 332, 255);
  ctx.quadraticCurveTo(270, 270, 256, 332);
  ctx.quadraticCurveTo(242, 270, 180, 255);
  ctx.quadraticCurveTo(242, 240, 256, 178);
  ctx.fill();

  // Collector series header & footer
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOLO COLLECTIBLES  ·  SERIES 01', 256, 56);

  ctx.fillStyle = 'rgba(255, 211, 77, 0.6)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('● COMMON   ·   ◆ RARE   ·   ★ ULTRA RARE', 256, 466);

  return finishTexture(c, maxAniso);
}

/** Designer-toy collector showcase poster on the front pedestal between pickup bay and coin mech */
export function createFrontPosterTexture(
  characterImgs: HTMLImageElement[],
  maxAniso: number,
  branding?: Partial<CabinetBrandingConfig>,
  texScale = 1
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 340, texScale);

  // Warm cream card stock with subtle diagonal stripe band
  ctx.fillStyle = '#faf7f0';
  ctx.fillRect(0, 0, 512, 340);

  ctx.fillStyle = '#1d2033';
  ctx.fillRect(0, 0, 512, 74);

  // Rainbow accent hairline under header
  const sw = 512 / RAINBOW_BANDS.length;
  RAINBOW_BANDS.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(i * sw, 74, sw + 1, 7);
  });

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(branding?.posterTitle ?? 'COLLECT ALL 5 HOLO CHARACTERS', 256, 46);

  // 5 circular showcase medallions featuring real character bodies
  const colors = ['#ffd8c9', '#dcf3b5', '#cfc4ff', '#bdd4ff', '#ffe89c'];
  CARD_DATA.forEach((card, idx) => {
    const cx = 58 + idx * 99;
    const cy = 166;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fillStyle = colors[idx % colors.length];
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 20, 28, 0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const img = characterImgs[idx];
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, cx - 32, cy - 32, 64, 64);
    }

    ctx.fillStyle = '#1e202c';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(card.name, cx, 228);

    ctx.fillStyle = '#6f6c66';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(`${card.mark} ${card.label}`, cx, 246);
  });

  // Footer info band
  ctx.strokeStyle = 'rgba(20, 20, 28, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(28, 272);
  ctx.lineTo(484, 272);
  ctx.stroke();

  ctx.fillStyle = '#333648';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('NO. 001  ·  TOKYO BOUTIQUE EDITION', 30, 308);

  ctx.fillStyle = '#f0542c';
  ctx.textAlign = 'right';
  ctx.fillText('FREE PLAY ★', 482, 308);

  // Outer crisp border
  ctx.strokeStyle = 'rgba(20, 20, 28, 0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 336);

  return finishTexture(c, maxAniso);
}

/** Boutique pop-art side cabinet decal panel (left & right walls of lower pedestal) */
export function createCabinetSideTexture(
  maxAniso: number,
  branding?: Partial<CabinetBrandingConfig>,
  cardsPerBox = 5,
  texScale = 1
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 384, texScale);

  ctx.fillStyle = '#f5f1e8';
  ctx.fillRect(0, 0, 512, 384);

  // Subtle recessed architectural border
  ctx.strokeStyle = 'rgba(20, 20, 24, 0.1)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 476, 348);

  // Diagonal 7-color ribbon slash across upper-right corner
  ctx.save();
  ctx.beginPath();
  ctx.rect(20, 20, 472, 344);
  ctx.clip();
  ctx.translate(380, 120);
  ctx.rotate(-Math.PI / 4);
  RAINBOW_BANDS.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(-260, i * 16 - 56, 520, 16);
  });
  ctx.restore();

  // Bold boutique typography
  ctx.fillStyle = '#1b1d2b';
  ctx.font = '800 72px ui-rounded, system-ui, sans-serif';
  ctx.fillText(branding?.brand ?? 'holo', 42, 120);

  ctx.fillStyle = '#6f6c66';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText(branding?.sideSubtitle ?? 'BLIND BOX ARCADE  ·  SERIES 01', 44, 156);

  // Molded cooling vent louver slots near bottom-left
  ctx.fillStyle = '#242736';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.roundRect(44, 240 + i * 16, 140, 7, 3.5);
    ctx.fill();
  }

  // Serial spec plate bottom-right
  ctx.fillStyle = '#1e2133';
  ctx.beginPath();
  ctx.roundRect(334, 286, 134, 52, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(branding?.modelCode ?? 'MODEL HC-01', 401, 308);
  ctx.fillStyle = '#ffd34d';
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.fillText(`${cardsPerBox} CARDS / BOX`, 401, 326);

  return finishTexture(c, maxAniso);
}

/** Custom printed arcade control console plate with joystick direction arrows & DROP ring */
export function createControlDeckTexture(maxAniso: number, texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(768, 192, texScale);
  ctx.fillStyle = '#1c1f2e';
  ctx.fillRect(0, 0, 768, 192);

  // Subtle metallic hairline frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 748, 172);

  // Joystick radial guide ring (left center ~x=218)
  const jx = 218;
  const jy = 96;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(jx, jy, 64, 0, Math.PI * 2);
  ctx.stroke();

  // 4 directional arrow chevrons around joystick
  ctx.fillStyle = '#ffd34d';
  const drawTri = (x: number, y: number, ang: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(7, 6);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawTri(jx, jy - 76, 0);
  drawTri(jx, jy + 76, Math.PI);
  drawTri(jx - 76, jy, -Math.PI / 2);
  drawTri(jx + 76, jy, Math.PI / 2);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MOVE', jx - 118, jy + 5);

  // DROP button ring (right center ~x=520)
  const bx = 520;
  const by = 96;
  ctx.strokeStyle = 'rgba(240, 84, 44, 0.72)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(bx, by, 66, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('DROP', bx + 104, by + 5);

  // Center branding emblem
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.font = '800 22px ui-rounded, system-ui, sans-serif';
  ctx.fillText('holo', 376, 102);

  return finishTexture(c, maxAniso);
}

/** Boutique terrazzo playfield floor with alignment guide grid & chute hazard stripes */
export function createPlayfieldDeckTexture(maxAniso: number, texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 384, texScale);
  ctx.fillStyle = '#ece6da';
  ctx.fillRect(0, 0, 512, 384);

  // Subtle terrazzo mineral flecks
  let s = 0x1a2b3c4d;
  const colors = ['#d6cfc1', '#f7f4ed', '#c9c1b0', '#e0b8a4', '#b8cfc5'];
  for (let i = 0; i < 420; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const x = ((s >>> 0) % 512);
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const y = ((s >>> 0) % 384);
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle alignment crosshair grid
  ctx.strokeStyle = 'rgba(30, 32, 48, 0.07)';
  ctx.lineWidth = 1.5;
  for (let x = 64; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 384);
    ctx.stroke();
  }
  for (let y = 64; y < 384; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  return finishTexture(c, maxAniso);
}

/** Dynamic 7-segment arcade LED counter embedded in front console bezel */
export function drawLedCounterCanvas(
  ctx: CanvasRenderingContext2D,
  caught: number,
  boxesLeft: number
) {
  ctx.fillStyle = '#0e1018';
  ctx.fillRect(0, 0, 256, 80);

  ctx.strokeStyle = '#2d3247';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 76);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '700 12px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('CAUGHT', 66, 22);
  ctx.fillText('BOXES', 190, 22);

  // Subtle unlit ghost digits
  ctx.fillStyle = 'rgba(255, 92, 60, 0.14)';
  ctx.font = '800 38px ui-monospace, "SF Mono", monospace';
  ctx.fillText('88', 66, 62);
  ctx.fillStyle = 'rgba(79, 217, 160, 0.14)';
  ctx.fillText('88', 190, 62);

  // Active glowing LED digits
  ctx.fillStyle = '#ff6b42';
  ctx.fillText(String(caught).padStart(2, '0'), 66, 62);
  ctx.fillStyle = '#53e3a8';
  ctx.fillText(String(boxesLeft).padStart(2, '0'), 190, 62);
}

/** Subtle frosted-white acrylic etching decal for the front showcase glass */
export function createGlassDecalTexture(maxAniso: number, texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512, texScale);
  ctx.clearRect(0, 0, 512, 512);

  // Subtle corner L-reticles etched onto the acrylic glass
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 3;
  const m = 24;
  const L = 26;
  const corners: [number, number, number, number][] = [
    [m, m, 1, 1],
    [512 - m, m, -1, 1],
    [m, 512 - m, 1, -1],
    [512 - m, 512 - m, -1, -1],
  ];
  for (const [x, y, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x + sx * L, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + sy * L);
    ctx.stroke();
  }

  // Subtle diagonal glass specular reflection streak
  const gloss = ctx.createLinearGradient(0, 0, 320, 320);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  gloss.addColorStop(0.18, 'rgba(255, 255, 255, 0.22)');
  gloss.addColorStop(0.24, 'rgba(255, 255, 255, 0.0)');
  gloss.addColorStop(0.32, 'rgba(255, 255, 255, 0.12)');
  gloss.addColorStop(0.37, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, 512, 512);

  // Delicate etched corner wordmark
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '700 18px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('holo ✦', 474, 48);

  return finishTexture(c, maxAniso);
}

/** Sunlit warm gallery travertine tile floor texture */
export function createStudioFloorTexture(maxAniso: number, texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512, texScale);
  ctx.fillStyle = '#e5e0d7';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural floor tile seams
  ctx.strokeStyle = 'rgba(40, 34, 26, 0.055)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Fine mineral grain
  let s = 0x71c3a115;
  for (let i = 0; i < 360; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const x = (s >>> 0) % 512;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const y = (s >>> 0) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(90,82,70,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = finishTexture(c, maxAniso);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  return tex;
}

/** Prize chute drop-zone rim graphic */
export function createChuteSignTexture(maxAniso: number, texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 96, texScale);
  ctx.fillStyle = '#181a24';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#f0542c';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 90);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PRIZE DROP ↓', 128, 50);
  return finishTexture(c, maxAniso);
}

/** Soft radial studio contact shadow for grounding the cabinet on the floor */
export function createContactShadowTexture(texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256, texScale);
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  g.addColorStop(0, 'rgba(24, 20, 14, 0.44)');
  g.addColorStop(0.55, 'rgba(24, 20, 14, 0.16)');
  g.addColorStop(1, 'rgba(24, 20, 14, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Pre-baked soft ambient-occlusion contact shadow sprite placed beneath each blind box on low-tier/shadowless devices */
export function createBoxContactShadowTexture(texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128, texScale);
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  g.addColorStop(0, 'rgba(18, 16, 12, 0.42)');
  g.addColorStop(0.52, 'rgba(18, 16, 12, 0.18)');
  g.addColorStop(1, 'rgba(18, 16, 12, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Smooth radial gaussian glow sprite texture for additive light halos (works on all GPU tiers) */
export function createRadialGlowTexture(texScale = 1): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128, texScale);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(0.24, 'rgba(255, 255, 255, 0.52)');
  g.addColorStop(0.58, 'rgba(255, 255, 255, 0.14)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

