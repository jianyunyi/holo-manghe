import QRCode from 'qrcode';
import { ART, type CardTier, type PackSkin } from '../data/art';
import type { GachaCardSpec } from '../data/config';
import { getSafeShareUrl } from './h5Bridge';

export interface SharePosterOptions {
  brand: string;
  skin: PackSkin;
  cards: GachaCardSpec[];
  coinsEarned: number;
  caughtCount: number;
  receiptId?: string | null;
  serverVerified?: boolean;
  shareUrl?: string;
}

export interface GeneratedPoster {
  dataUrl: string;
  featuredCard: GachaCardSpec;
  shareUrl: string;
}

const TIER_RANK: Record<CardTier, number> = {
  common: 0,
  rare: 1,
  ultra: 2,
  secret: 3,
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function pickFeaturedCard(cards: GachaCardSpec[]): GachaCardSpec {
  return [...cards].sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier])[0];
}

/**
 * Generates a 900x1440 collectible trophy poster on an offscreen HTML5 Canvas,
 * featuring the highest-rarity card pulled, layered character art, metallic foil accents,
 * server receipt code, and a scannable QR code linking back to the campaign H5 page.
 */
export async function generateTrophyPoster(opts: SharePosterOptions): Promise<GeneratedPoster> {
  const W = 900;
  const H = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const featured = pickFeaturedCard(opts.cards);
  const tier = featured.tier;
  const isSecret = tier === 'secret';
  const isUltra = tier === 'ultra';
  const isRare = tier === 'rare';
  const shareUrl =
    opts.shareUrl ||
    getSafeShareUrl({
      from: 'poster',
      card: featured.no,
    });

  // 1. Studio backdrop gradient tailored by rarity
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  if (isSecret) {
    bgGrad.addColorStop(0, '#120b28');
    bgGrad.addColorStop(0.45, '#1e1142');
    bgGrad.addColorStop(1, '#090714');
  } else if (isUltra) {
    bgGrad.addColorStop(0, '#2a1d06');
    bgGrad.addColorStop(0.5, '#3b2809');
    bgGrad.addColorStop(1, '#1a1204');
  } else if (isRare) {
    bgGrad.addColorStop(0, '#0f173a');
    bgGrad.addColorStop(0.5, '#17255a');
    bgGrad.addColorStop(1, '#0a0f26');
  } else {
    bgGrad.addColorStop(0, '#f5f1e8');
    bgGrad.addColorStop(0.55, '#ece6d8');
    bgGrad.addColorStop(1, '#dfd7c5');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const darkTheme = isSecret || isUltra || isRare;
  const primaryInk = darkTheme ? '#fffaf0' : '#181614';
  const subInk = darkTheme ? 'rgba(255, 248, 232, 0.72)' : 'rgba(24, 22, 20, 0.64)';
  const accentColor = isSecret ? '#f5c451' : isUltra ? '#fbbf24' : isRare ? '#60a5fa' : '#f0542c';

  // 2. Radial spotlight aura behind featured card
  const aura = ctx.createRadialGradient(W / 2, 560, 40, W / 2, 560, 460);
  if (isSecret) {
    aura.addColorStop(0, 'rgba(250, 204, 21, 0.42)');
    aura.addColorStop(0.45, 'rgba(168, 85, 247, 0.28)');
    aura.addColorStop(1, 'rgba(18, 11, 40, 0)');
  } else if (isUltra) {
    aura.addColorStop(0, 'rgba(253, 224, 71, 0.44)');
    aura.addColorStop(0.5, 'rgba(245, 158, 11, 0.16)');
    aura.addColorStop(1, 'rgba(42, 29, 6, 0)');
  } else if (isRare) {
    aura.addColorStop(0, 'rgba(96, 165, 250, 0.36)');
    aura.addColorStop(1, 'rgba(15, 23, 58, 0)');
  } else {
    aura.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    aura.addColorStop(1, 'rgba(236, 230, 216, 0)');
  }
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative sunburst rays for Ultra / SSR Hidden
  if (isUltra || isSecret) {
    ctx.save();
    ctx.translate(W / 2, 550);
    const rayCount = 24;
    for (let i = 0; i < rayCount; i++) {
      ctx.rotate((Math.PI * 2) / rayCount);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-18, -520);
      ctx.lineTo(18, -520);
      ctx.closePath();
      ctx.fillStyle = isSecret ? 'rgba(253, 224, 71, 0.045)' : 'rgba(255, 235, 160, 0.055)';
      ctx.fill();
    }
    ctx.restore();
  }

  // Outer studio frame border
  ctx.strokeStyle = darkTheme ? 'rgba(255, 232, 168, 0.24)' : 'rgba(24, 22, 20, 0.12)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 28);
  ctx.stroke();

  // 3. Top Header (Brand + Rarity Headline)
  ctx.fillStyle = accentColor;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `${opts.brand.toUpperCase()}  ·  BLIND BOX CLAW`,
    W / 2,
    102
  );

  const headline = isSecret
    ? 'SSR HIDDEN UNLOCKED'
    : isUltra
      ? 'ULTRA RARE PULLED!'
      : isRare
        ? 'RARE HOLO PULLED!'
        : 'BLIND BOX CAUGHT!';

  ctx.fillStyle = primaryInk;
  ctx.font = '900 54px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
  ctx.fillText(headline, W / 2, 168);

  ctx.fillStyle = subInk;
  ctx.font = '600 23px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${opts.skin[0]} Series  ·  ${opts.cards.length} Cards Unboxed${opts.coinsEarned > 0 ? `  ·  +${opts.coinsEarned} ✦` : ''}`,
    W / 2,
    208
  );

  // 4. Center Collector Card Slab (520 x 720)
  const cardW = 510;
  const cardH = 710;
  const cardX = (W - cardW) / 2;
  const cardY = 248;

  // Card elevation shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 24;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = '#111';
  ctx.fill();
  ctx.restore();

  // Card metallic / ceramic body gradient
  const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  if (isSecret) {
    cardGrad.addColorStop(0, '#231947');
    cardGrad.addColorStop(0.42, '#0f0b24');
    cardGrad.addColorStop(0.75, '#332063');
    cardGrad.addColorStop(1, '#160f30');
  } else if (isUltra) {
    cardGrad.addColorStop(0, '#faeba8');
    cardGrad.addColorStop(0.32, '#d9a43a');
    cardGrad.addColorStop(0.55, '#fff3c8');
    cardGrad.addColorStop(1, '#c88c24');
  } else if (isRare) {
    cardGrad.addColorStop(0, '#2a3270');
    cardGrad.addColorStop(1, '#111533');
  } else {
    cardGrad.addColorStop(0, '#fefcf9');
    cardGrad.addColorStop(1, '#eae5db');
  }
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = cardGrad;
  ctx.fill();

  // Prismatic gold/pearl edge stroke
  ctx.strokeStyle = isSecret
    ? '#f5c451'
    : isUltra
      ? '#fff6d6'
      : isRare
        ? 'rgba(147, 197, 253, 0.55)'
        : 'rgba(24, 22, 20, 0.14)';
  ctx.lineWidth = isSecret || isUltra ? 5 : 2.5;
  ctx.stroke();

  // Character art window inside card
  const winX = cardX + 32;
  const winY = cardY + 32;
  const winW = cardW - 64;
  const winH = 446;

  ctx.save();
  drawRoundedRect(ctx, winX, winY, winW, winH, 22);
  ctx.clip();

  const winGrad = ctx.createRadialGradient(
    winX + winW / 2,
    winY + winH * 0.48,
    24,
    winX + winW / 2,
    winY + winH * 0.48,
    winW * 0.72
  );
  if (isSecret) {
    winGrad.addColorStop(0, '#fde68a');
    winGrad.addColorStop(0.4, '#6d28d9');
    winGrad.addColorStop(1, '#0b081f');
  } else if (isUltra) {
    winGrad.addColorStop(0, '#fff3bf');
    winGrad.addColorStop(0.45, '#ff7a7a');
    winGrad.addColorStop(1, '#f97316');
  } else if (isRare) {
    winGrad.addColorStop(0, '#818cf8');
    winGrad.addColorStop(0.55, '#312e81');
    winGrad.addColorStop(1, '#0f172a');
  } else {
    winGrad.addColorStop(0, '#ffd4c2');
    winGrad.addColorStop(1, '#f3a688');
  }
  ctx.fillStyle = winGrad;
  ctx.fillRect(winX, winY, winW, winH);

  // Composite real layered WebP character art (body + eyes + mouth)
  const artSpec = ART[featured.key];
  const charSize = Math.min(winW, winH) * 0.88;
  const charX = winX + (winW - charSize) / 2;
  const charY = winY + (winH - charSize) / 2 + 8;

  try {
    const bodyImg = await loadImage(artSpec.body);
    ctx.drawImage(bodyImg, charX, charY, charSize, charSize);

    for (const [ex, ey, ew, esrc] of artSpec.eyes) {
      const eyeImg = await loadImage(esrc);
      const dw = (ew / 100) * charSize;
      const dh = dw * (eyeImg.naturalHeight / Math.max(1, eyeImg.naturalWidth));
      ctx.drawImage(eyeImg, charX + (ex / 100) * charSize, charY + (ey / 100) * charSize, dw, dh);
    }

    const [mx, my, mw, msrc] = artSpec.mouth;
    const mouthImg = await loadImage(msrc);
    const mdw = (mw / 100) * charSize;
    const mdh = mdw * (mouthImg.naturalHeight / Math.max(1, mouthImg.naturalWidth));
    ctx.drawImage(mouthImg, charX + (mx / 100) * charSize, charY + (my / 100) * charSize, mdw, mdh);
  } catch {
    // Graceful fallback if an image fails to decode
  }

  // Diagonal holographic foil sheen across card window
  const sheen = ctx.createLinearGradient(winX, winY, winX + winW, winY + winH);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(0.38, 'rgba(255, 255, 255, 0.24)');
  sheen.addColorStop(0.48, 'rgba(255, 215, 130, 0.14)');
  sheen.addColorStop(0.58, 'rgba(120, 220, 255, 0.18)');
  sheen.addColorStop(0.75, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(winX, winY, winW, winH);
  ctx.restore();

  // Card text block
  const cardInk = isSecret ? '#fff3c4' : isUltra ? '#3b2500' : isRare ? '#eef2ff' : '#1b1a17';
  const cardMuted = isSecret
    ? 'rgba(255, 243, 196, 0.72)'
    : isUltra
      ? 'rgba(59, 37, 0, 0.68)'
      : isRare
        ? 'rgba(238, 242, 255, 0.72)'
        : 'rgba(27, 26, 23, 0.62)';

  ctx.textAlign = 'left';
  ctx.fillStyle = cardInk;
  ctx.font = '800 44px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
  ctx.fillText(featured.name, cardX + 36, cardY + 550);

  ctx.textAlign = 'right';
  ctx.fillStyle = cardMuted;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(featured.type.toUpperCase(), cardX + cardW - 36, cardY + 544);

  // Horizontal divider inside card
  ctx.fillStyle = cardMuted;
  ctx.globalAlpha = 0.28;
  ctx.fillRect(cardX + 36, cardY + 594, cardW - 72, 2);
  ctx.globalAlpha = 1;

  ctx.textAlign = 'left';
  ctx.fillStyle = cardMuted;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`No. ${featured.no} / 120`, cardX + 36, cardY + 654);

  ctx.textAlign = 'right';
  ctx.fillStyle = cardInk;
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${featured.mark} ${featured.label}`, cardX + cardW - 36, cardY + 654);

  // 5. All pulled cards summary strip below main slab
  const summaryY = 1018;
  ctx.textAlign = 'center';
  ctx.fillStyle = subInk;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  const namesLine = opts.cards.map((c) => `${c.mark} ${c.name}`).join('   ·   ');
  ctx.fillText(namesLine.slice(0, 62), W / 2, summaryY);

  // 6. Bottom Footer Card with Real Scannable QR Code
  const footX = 68;
  const footY = 1074;
  const footW = W - 136;
  const footH = 292;

  drawRoundedRect(ctx, footX, footY, footW, footH, 24);
  ctx.fillStyle = darkTheme ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.86)';
  ctx.fill();
  ctx.strokeStyle = darkTheme ? 'rgba(255, 255, 255, 0.16)' : 'rgba(24, 22, 20, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Render real QR code onto a sub-canvas and stamp onto white rounded plaque
  const qrBoxSize = 216;
  const qrX = footX + footW - qrBoxSize - 34;
  const qrY = footY + (footH - qrBoxSize) / 2;

  drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, shareUrl, {
    width: qrBoxSize - 24,
    margin: 1,
    color: {
      dark: '#141414',
      light: '#ffffff',
    },
    errorCorrectionLevel: 'M',
  });
  ctx.drawImage(qrCanvas, qrX + 12, qrY + 12, qrBoxSize - 24, qrBoxSize - 24);

  // Left-side campaign text & verified receipt stamp
  const textX = footX + 38;
  ctx.textAlign = 'left';
  ctx.fillStyle = accentColor;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('SCAN QR CODE TO PLAY', textX, footY + 64);

  ctx.fillStyle = primaryInk;
  ctx.font = '800 34px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
  ctx.fillText('3D Blind Box Claw', textX, footY + 114);

  ctx.fillStyle = subInk;
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Total Boxes Caught: ${opts.caughtCount}`, textX, footY + 162);
  ctx.fillText('Long-press to save & share', textX, footY + 198);

  if (opts.serverVerified && opts.receiptId) {
    ctx.fillStyle = accentColor;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`VERIFIED DROP  #${opts.receiptId}`, textX, footY + 246);
  } else {
    ctx.fillStyle = subInk;
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`${opts.brand.toUpperCase()} SERIES 01 COLLECTIBLE`, textX, footY + 246);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    featuredCard: featured,
    shareUrl,
  };
}
