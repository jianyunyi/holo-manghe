import blipBody from '../assets/art/blip_body.webp';
import blipEye0 from '../assets/art/blip_eye_0.webp';
import blipEye1 from '../assets/art/blip_eye_1.webp';
import blipMouth from '../assets/art/blip_mouth.webp';
import blipJoy from '../assets/art/blip_joy.webp';

import cubitBody from '../assets/art/cubit_body.webp';
import cubitEye0 from '../assets/art/cubit_eye_0.webp';
import cubitEye1 from '../assets/art/cubit_eye_1.webp';
import cubitMouth from '../assets/art/cubit_mouth.webp';
import cubitJoy from '../assets/art/cubit_joy.webp';

import facetBody from '../assets/art/facet_body.webp';
import facetEye0 from '../assets/art/facet_eye_0.webp';
import facetEye1 from '../assets/art/facet_eye_1.webp';
import facetMouth from '../assets/art/facet_mouth.webp';
import facetJoy from '../assets/art/facet_joy.webp';

import ringoBody from '../assets/art/ringo_body.webp';
import ringoEye0 from '../assets/art/ringo_eye_0.webp';
import ringoEye1 from '../assets/art/ringo_eye_1.webp';
import ringoMouth from '../assets/art/ringo_mouth.webp';
import ringoJoy from '../assets/art/ringo_joy.webp';

import novaBody from '../assets/art/nova_body.webp';
import novaEye0 from '../assets/art/nova_eye_0.webp';
import novaEye1 from '../assets/art/nova_eye_1.webp';
import novaMouth from '../assets/art/nova_mouth.webp';
import novaJoy from '../assets/art/nova_joy.webp';

import sparkleBody from '../assets/art/sparkle_body.webp';
import sparkleEye0 from '../assets/art/sparkle_eye_0.webp';
import sparkleEye1 from '../assets/art/sparkle_eye_1.webp';
import sparkleMouth from '../assets/art/sparkle_mouth.webp';
import sparkleOuch from '../assets/art/sparkle_ouch.webp';
import sparkleSweat from '../assets/art/sparkle_sweat.webp';

export type ArtBox = readonly [left: number, top: number, width: number, src: string];

export interface CharacterArt {
  body: string;
  eyes: readonly [ArtBox, ArtBox];
  mouth: ArtBox;
  joy?: ArtBox;
  ouch?: ArtBox;
  sweat?: ArtBox;
}

export type CharacterKey = 'blip' | 'cubit' | 'facet' | 'ringo' | 'nova' | 'sparkle';

export const ART: Record<CharacterKey, CharacterArt> = {
  blip: {
    body: blipBody,
    eyes: [
      [31.04, 45.33, 14.69, blipEye0],
      [54.51, 45.37, 14.53, blipEye1],
    ],
    mouth: [44.09, 59.84, 11.88, blipMouth],
    joy: [30.3, 47.79, 39.69, blipJoy],
  },
  cubit: {
    body: cubitBody,
    eyes: [
      [23.51, 50.76, 14.22, cubitEye0],
      [41.79, 50.5, 14.53, cubitEye1],
    ],
    mouth: [34.63, 62.61, 10.62, cubitMouth],
    joy: [23.27, 50.52, 32.81, cubitJoy],
  },
  facet: {
    body: facetBody,
    eyes: [
      [33.46, 43.58, 12.5, facetEye0],
      [53.42, 43.68, 12.66, facetEye1],
    ],
    mouth: [44.49, 55.4, 10.31, facetMouth],
    joy: [30.89, 41.76, 37.81, facetJoy],
  },
  ringo: {
    body: ringoBody,
    eyes: [
      [37.24, 39.06, 10.78, ringoEye0],
      [51.95, 35.27, 13.12, ringoEye1],
    ],
    mouth: [47.37, 47.12, 8.75, ringoMouth],
    joy: [36.56, 36.92, 27.66, ringoJoy],
  },
  nova: {
    body: novaBody,
    eyes: [
      [34.22, 42.47, 12.66, novaEye0],
      [53.3, 44.49, 12.66, novaEye1],
    ],
    mouth: [44.06, 55.48, 10.31, novaMouth],
    joy: [32.89, 41.43, 34.69, novaJoy],
  },
  sparkle: {
    body: sparkleBody,
    eyes: [
      [33.05, 45.52, 13.91, sparkleEye0],
      [52.94, 42.95, 14.37, sparkleEye1],
    ],
    mouth: [45.79, 55.74, 10.0, sparkleMouth],
    ouch: [34.01, 44.62, 32.03, sparkleOuch],
    sweat: [60.12, 29.9, 14.84, sparkleSweat],
  },
};

export type CardTier = 'common' | 'rare' | 'ultra' | 'secret';

export interface CardSpec {
  name: string;
  key: Exclude<CharacterKey, 'sparkle'>;
  type: string;
  no: string;
  tier: CardTier;
  label: string;
  mark: string;
}

export const CARD_DATA: readonly CardSpec[] = [
  { name: 'Blip', key: 'blip', type: 'Spark', no: '014', tier: 'common', label: 'Common', mark: '●' },
  { name: 'Cubit', key: 'cubit', type: 'Block', no: '027', tier: 'common', label: 'Common', mark: '●' },
  { name: 'Facet', key: 'facet', type: 'Prism', no: '063', tier: 'rare', label: 'Rare', mark: '◆' },
  { name: 'Ringo', key: 'ringo', type: 'Orbit', no: '088', tier: 'rare', label: 'Holo rare', mark: '◆◆' },
  { name: 'Nova', key: 'nova', type: 'Star', no: '120', tier: 'ultra', label: 'Ultra rare', mark: '★' },
];

export type PackSkin = readonly [name: string, color: string];

export const PACK_SKINS: readonly PackSkin[] = [
  ['Cobalt', '#2b3ff0'],
  ['Ember', '#f0542c'],
  ['Grape', '#7a42f0'],
  ['Pine', '#0e9c79'],
  ['Night', '#23273d'],
  ['Bubblegum', '#ec4f9a'],
];

export const RAINBOW_BANDS = [
  '#ff3d6e',
  '#ff8a3d',
  '#ffd34d',
  '#4fd9a0',
  '#4fb2ff',
  '#8b6cff',
  '#ff5cc8',
] as const;

const decodedImageCache = new Map<string, HTMLImageElement>();

/** Loads and caches an image once so Cabinet + Stage 2 + Album never double-fetch */
export function loadCachedImage(src: string): Promise<HTMLImageElement> {
  const existing = decodedImageCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const img = existing ?? new Image();
    decodedImageCache.set(src, img);
    const done = () => resolve(img);
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    if (!img.src) img.src = src;
    if (img.complete) resolve(img);
  });
}

function warmImageUrl(src: string): HTMLImageElement {
  const existing = decodedImageCache.get(src);
  if (existing) return existing;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  decodedImageCache.set(src, img);
  img.decode?.().catch(() => {});
  return img;
}

/** First-paint Sparkle mascot layers (6 images: 4 core blind-box face layers + 2 tear expressions) */
export function getSparkleCoreUrls(): string[] {
  return [
    ART.sparkle.body,
    ART.sparkle.eyes[0][3],
    ART.sparkle.eyes[1][3],
    ART.sparkle.mouth[3],
  ];
}

export function getSparkleExtraUrls(): string[] {
  return [
    ...(ART.sparkle.ouch ? [ART.sparkle.ouch[3]] : []),
    ...(ART.sparkle.sweat ? [ART.sparkle.sweat[3]] : []),
  ];
}

/** First-paint cabinet front showcase poster bodies (5 character bodies) */
export function getPosterBodyUrls(): string[] {
  return CARD_DATA.map((c) => ART[c.key].body);
}

/** Remaining 20 layered facial sprites used only in Stage 2 unboxing / Collection Album */
export function getDeferredStage2ArtUrls(): string[] {
  const urls: string[] = [...getSparkleExtraUrls()];
  for (const c of CARD_DATA) {
    const a = ART[c.key];
    urls.push(...a.eyes.map((e) => e[3]), a.mouth[3]);
    if (a.joy) urls.push(a.joy[3]);
  }
  return urls;
}

/**
 * Progressively preheats Stage 2 character facial layers during browser idle time
 * (2 sprites per idle slice) so first paint & 3D claw startup stay fast and jank-free.
 */
export function scheduleIdleStage2ArtPreheat(): () => void {
  const queue = getDeferredStage2ArtUrls().filter((u) => !decodedImageCache.has(u));
  if (queue.length === 0) return () => {};

  let cancelled = false;
  let idleId: number | null = null;
  let timerId: number | null = null;

  const ric = (
    window as Window & {
      requestIdleCallback?: (cb: (deadline: { timeRemaining: () => number }) => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    }
  ).requestIdleCallback;
  const cic = (
    window as Window & {
      cancelIdleCallback?: (id: number) => void;
    }
  ).cancelIdleCallback;

  const pump = (deadline?: { timeRemaining: () => number }) => {
    if (cancelled) return;
    let batch = 0;
    while (queue.length > 0 && batch < 2 && (!deadline || deadline.timeRemaining() > 4)) {
      const nextUrl = queue.shift()!;
      warmImageUrl(nextUrl);
      batch += 1;
    }
    if (queue.length > 0 && !cancelled) {
      scheduleNext();
    }
  };

  const scheduleNext = () => {
    if (typeof ric === 'function') {
      idleId = ric((deadline) => pump(deadline), { timeout: 1500 });
    } else {
      timerId = window.setTimeout(() => pump(), 220);
    }
  };

  // Defer slightly past initial 3D first paint so WebGL startup & cabinet hydration finish first
  timerId = window.setTimeout(() => {
    if (!cancelled) scheduleNext();
  }, 900);

  return () => {
    cancelled = true;
    if (idleId !== null && typeof cic === 'function') cic(idleId);
    if (timerId !== null) window.clearTimeout(timerId);
  };
}

/** Immediately warms any remaining Stage 2 sprites right when a box is caught or Stage 2 opens */
export function preheatStage2ArtNow(): HTMLImageElement[] {
  const allUrls = [
    ...getSparkleCoreUrls(),
    ...getPosterBodyUrls(),
    ...getDeferredStage2ArtUrls(),
  ];
  return allUrls.map(warmImageUrl);
}

export function preloadCharacterArt(): HTMLImageElement[] {
  return preheatStage2ArtNow();
}
