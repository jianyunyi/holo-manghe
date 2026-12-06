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

export interface CardSpec {
  name: string;
  key: Exclude<CharacterKey, 'sparkle'>;
  type: string;
  no: string;
  tier: 'common' | 'rare' | 'ultra';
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

export function preloadCharacterArt(): HTMLImageElement[] {
  return Object.values(ART)
    .flatMap((a) => [
      a.body,
      ...a.eyes.map((e) => e[3]),
      a.mouth[3],
      ...(a.joy ? [a.joy[3]] : []),
      ...(a.ouch ? [a.ouch[3]] : []),
      ...(a.sweat ? [a.sweat[3]] : []),
    ])
    .map((src) => {
      const img = new Image();
      img.src = src;
      img.decode().catch(() => {});
      return img;
    });
}
