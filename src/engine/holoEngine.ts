import {
  ART,
  CARD_DATA,
  PACK_SKINS,
  RAINBOW_BANDS,
  preloadCharacterArt,
  type ArtBox,
  type CardSpec,
  type CharacterArt,
  type PackSkin,
} from '../data/art';
import type { GachaCardSpec } from '../data/config';
import { AudioEngine } from './audio';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const ease = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length; i > 1; ) {
    const j = (Math.random() * i--) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class Spring {
  x: number;
  to: number;
  v = 0;
  k = 0;
  c = 0;

  constructor(x: number, response = 0.5, bounce = 0) {
    this.x = this.to = x;
    this.set(response, bounce);
  }

  set(response: number, bounce = 0): this {
    this.k = ((2 * Math.PI) / response) ** 2;
    this.c = (4 * Math.PI * (1 - bounce)) / response;
    return this;
  }

  step(h: number) {
    this.v += (this.k * (this.to - this.x) - this.c * this.v) * h;
    this.x += this.v * h;
  }
}

type PoseRecord<T extends Record<string, number>> = { [K in keyof T]: Spring };

function pose<T extends Record<string, number>>(o: T, response: number, bounce: number): PoseRecord<T> {
  const out = {} as PoseRecord<T>;
  for (const k in o) {
    out[k] = new Spring(o[k], response, bounce);
  }
  return out;
}

const boxOf = ([l, t, w]: ArtBox) => `left:${l}%;top:${t}%;width:${w}%`;

const rig = ({ body, eyes, mouth, joy }: CharacterArt) =>
  `<img class="body" src="${body}" alt="">` +
  eyes.map((e) => `<i class="eye" style="${boxOf(e)}"><img class="pupil" src="${e[3]}" alt=""></i>`).join('') +
  `<img class="smile" style="${boxOf(mouth)}" src="${mouth[3]}" alt="">` +
  (joy ? `<img class="joy" style="${boxOf(joy)}" src="${joy[3]}" alt="">` : '');

const cardHTML = (d: CardSpec | GachaCardSpec) => {
  const isNew = 'isNew' in d && d.isNew;
  const dupCoins = 'duplicateCoins' in d && typeof d.duplicateCoins === 'number' && d.duplicateCoins > 0 ? d.duplicateCoins : 0;
  const ribbon = isNew
    ? '<span class="new-badge">NEW</span>'
    : dupCoins > 0
      ? `<span class="coin-badge">+${dupCoins} ✦</span>`
      : '';
  return (
    `<i class="slab"></i><i class="slab"></i><i class="slab"></i>` +
    `<div class="face">` +
    ribbon +
    `<div class="win"><i class="drop"></i></div>` +
    `<b class="name">${d.name}</b>` +
    `<span class="type">${d.type}</span>` +
    `<i class="rule"></i>` +
    `<span class="no">No. ${d.no}/120</span>` +
    `<span class="rar">${d.mark} ${d.label}</span>` +
    `<i class="holo"></i><i class="glare"></i><i class="glaze"></i>` +
    `</div>` +
    `<div class="pop">${rig(ART[d.key])}</div>`
  );
};

const blink = (list: HTMLElement[], times = 1) => {
  for (const e of list) {
    e.animate([{ scale: '1 1' }, { scale: '1 .08' }, { scale: '1 1' }], {
      duration: 170,
      iterations: times,
      easing: 'cubic-bezier(.77,0,.175,1)',
    });
  }
};

const svgUrl = (s: string) =>
  `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'>${s}</svg>")`;

/** Generates subtle matte satin sheen streaks along the upper box bevel */
function applyBoxLight(st: CSSStyleDeclaration) {
  const f = (n: number) => n.toFixed(2);
  let lit = '';
  for (let x = 0; x < 100; ) {
    const w = rand(2.2, 6.5);
    lit += `<rect x='${f(x)}' y='0' width='${f(w)}' height='${f(rand(10, 20))}' fill='url(%23g)' fill-opacity='${f(rand(0.04, 0.16))}'/>`;
    x += w + rand(2, 6);
  }
  st.setProperty(
    '--shine',
    svgUrl(
      `<linearGradient id='g' x2='0' y2='1'><stop stop-color='%23fff' stop-opacity='.55'/><stop offset='1' stop-color='%23fff' stop-opacity='0'/></linearGradient><filter id='b'><feGaussianBlur stdDeviation='.6 .8'/></filter><g filter='url(%23b)'>${lit}</g>`
    )
  );
  st.setProperty('--shade', 'none');
}

/** Pre-bakes a tileable 160x160 sparse glitter mask once as a PNG so GPU/compositor never re-evaluates feTurbulence per frame */
let cachedGlitterUrl: string | null = null;
function ensureGlitterMask() {
  if (cachedGlitterUrl) return;
  try {
    const size = 160;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    // Deterministic xorshift32 PRNG for crisp, reproducible holographic micro-specks
    let s = 0x51a7b39d;
    for (let i = 0; i < d.length; i += 4) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const r = (s >>> 0) / 4294967296;
      if (r > 0.915) {
        const a = Math.min(255, Math.round(((r - 0.915) / 0.085) * 255));
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    cachedGlitterUrl = `url("${cv.toDataURL('image/png')}")`;
    document.documentElement.style.setProperty('--glitter', cachedGlitterUrl);
  } catch {
    // ignore canvas errors in restricted environments
  }
}

const tint = (hex: string, k: number) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + 255 * k)
        .toString(16)
        .padStart(2, '0')
    )
    .join('');

const ribbonPath = (a: string[], b: string[]) => `M${a.join('L')}L${b.slice().reverse().join('L')}Z`;

type JagPoint = [x: number, y: number, base: number, tooth: number, edge: number, bend: number];

interface PlyItem {
  el: HTMLDivElement;
  front: HTMLDivElement;
  kraft: HTMLDivElement;
  lip: HTMLElement;
  shade: HTMLElement;
  under: HTMLElement;
  done: boolean;
}

interface FanPos {
  x: number;
  y: number;
  z: number;
  rz: number;
  s: number;
}

interface CardInstance {
  el: HTMLDivElement;
  d: CardSpec | GachaCardSpec;
  i: number;
  slot: number;
  face: HTMLDivElement;
  eyes: HTMLElement[];
  blinkAt: number;
  phase: 'in' | 'shot' | 'orbit' | 'spread';
  hover: boolean;
  hx: number;
  hy: number;
  kb: boolean;
  glad: boolean;
  up: boolean;
  until: number;
  rank: number;
  f: FanPos | null;
  from: number;
  x0: number;
  y0: number;
  vy: number;
  rz0: number;
  even: number;
  end: number;
  landAt: number;
  lastPx: string;
  lastPy: string;
  lastHyp: string;
  lastZ: string;
  p: PoseRecord<{ x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number }>;
  pList: Spring[];
}

interface ConfettiBit {
  kind: number;
  fill: string;
  age?: number;
  inside?: boolean;
  lx?: number;
  ly?: number;
  lz?: number;
  up?: number;
  a?: number;
  sp?: number;
  r?: number;
  r0?: number;
  spin?: number;
  c?: number;
  slip?: number;
  glide?: number;
  sc?: number;
  ph?: number;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
}

interface FlowLine {
  ox: number;
  x: number;
  ux: number;
  uy: number;
  ph: number;
  r: number;
}

interface FlowRibbon {
  mx: number;
  gx: number;
  r: number;
  L: number;
  c: string;
  on: boolean;
  len: number;
  g: Spring;
}

interface FlowMote {
  el: SVGCircleElement;
  j: number;
  u: number;
  v: number;
  sp: number;
  r: number;
}

export interface HoloStageElements {
  scene: HTMLDivElement;
  pack: HTMLDivElement;
  lid: HTMLDivElement;
  flap: HTMLDivElement;
  hit: HTMLButtonElement;
  ground: HTMLElement;
  flow: HTMLDivElement;
  rays: SVGSVGElement;
  fx: HTMLCanvasElement;
  again: HTMLButtonElement;
  live: HTMLParagraphElement;
}

export interface HoloController {
  openAnother: (targetSkin?: PackSkin) => void;
  setMuted: (muted: boolean) => void;
  destroy: () => void;
}

export interface HoloEngineOptions {
  initialSkin?: PackSkin;
  cards?: GachaCardSpec[];
  onSpread?: () => void;
}

export function createHoloEngine(
  els: HoloStageElements,
  initialMuted: boolean,
  options?: HoloEngineOptions
): HoloController {
  const { scene, pack, lid, flap, hit, ground, flow, rays, fx, again, live } = els;
  const fxc = fx.getContext('2d');
  const activeDeck: readonly (CardSpec | GachaCardSpec)[] =
    options?.cards && options.cards.length > 0 ? options.cards : CARD_DATA;
  ensureGlitterMask();

  const frontSkin = pack.querySelector<HTMLDivElement>(':scope > .skin.front')!;
  const bodyLip = pack.querySelector<HTMLElement>('.lips .lip')!;
  const orb = pack.querySelector<HTMLDivElement>('.orb')!;
  const edition = pack.querySelector<HTMLElement>('.series')!;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const handheld = window.matchMedia('(pointer: coarse)').matches;

  const audio = new AudioEngine(handheld, initialMuted);

  // Inject mascot layers inside .orb
  orb.innerHTML =
    `<img class="shade" src="${ART.sparkle.body}" alt="">` +
    rig(ART.sparkle) +
    (['ouch', 'drip'] as const)
      .map((k) => {
        const a = ART.sparkle[k === 'drip' ? 'sweat' : 'ouch']!;
        return `<img class="${k}" style="${boxOf(a)}" src="${a[3]}" alt="">`;
      })
      .join('');

  // Keep decoded image references alive
  const _warmImages = preloadCharacterArt();
  void _warmImages;

  const eyes = Array.from(pack.querySelectorAll<HTMLElement>('.eye'));
  const pupils = Array.from(pack.querySelectorAll<HTMLImageElement>('.pupil'));

  // Perforated zipper tear strip runs around 13.5% down from the top of the blind box
  const TEAR = 13.5;
  const N = 96;
  const K = handheld ? 8 : 12;
  const Y_MIN = 9.5;
  const Y_MAX = 18.5;
  const ORBIT = 1.25;

  // Give the blind box a signature 3/4 collector tilt at rest so side & top faces show immediately
  const P = pose({ x: 0, y: 0, rx: -8, ry: -14, rz: 0 }, 0.7, 0.28);
  const eye = pose({ x: 0, y: 0 }, 0.18, 0.3);
  const lidSpring = new Spring(0, 0.36, 0.35);
  const tear = {
    p: new Spring(0, 0.1),
    th: new Spring(0, 0.28, 0.35),
    ph: new Spring(0, 0.3, 0.2),
    dir: 1,
    last: 0,
    vx: 0,
    roll: 1,
  };
  const squeeze = new Spring(0, 0.3, 0.45);
  const glow = new Spring(0, 0.5);

  // Cache last CSS custom property strings to avoid redundant style mutations on idle frames
  const propCache = new Map<string, string>();
  const setPackProp = (prop: string, val: string) => {
    if (propCache.get(prop) !== val) {
      propCache.set(prop, val);
      pack.style.setProperty(prop, val);
    }
  };

  let anchor = { y: 0, rz: 0, rx: 0, ry: 0, sq: 0 };
  const pointer = {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    in: false,
    touch: false,
    tap: false,
  };

  let state: 'enter' | 'idle' | 'open' | 'spread' = 'enter';
  let settleTimer: number | undefined;
  let jag: JagPoint[] = [];
  let fall: { y: number; v: number } | null = null;
  let fly: { x: number; y: number; vx: number; vy: number; th: number; vth: number; ph: number; vph: number } | null =
    null;
  let drag: {
    id: number;
    x0: number;
    y0: number;
    p0: number;
    moved: boolean;
    lx: number;
    lt: number;
    dy: number;
    k: number;
    rattled: boolean;
  } | null = null;
  let dragEndAt = -1000;
  let viaKey = false;
  let cards: CardInstance[] = [];
  let bits: ConfettiBit[] = [];
  let spreadAt = 0;
  let calm = false;
  let t = 0;
  let last = performance.now();
  let openedAt = 0;
  let blinkAt = 2.5;
  let nudgeAt = 5;
  let PW = 270;
  let PH = 376;
  let maxJagY = TEAR;
  let lastLidStr = '';
  let lastGroundOp = '';
  let skin: PackSkin | undefined;
  let fxUsed = false;
  let rafId = 0;
  let destroyed = false;

  const coreSprings: Spring[] = [
    ...Object.values(P),
    ...Object.values(eye),
    lidSpring,
    tear.p,
    tear.th,
    tear.ph,
    squeeze,
    glow,
  ];

  const BIT = [
    new Path2D(),
    new Path2D(),
    new Path2D('M0-6 1.3-1.3 6 0 1.3 1.3 0 6-1.3 1.3-6 0-1.3-1.3Z'),
  ];
  BIT[0].arc(0, 0, 4.5, 0, 7);
  BIT[1].roundRect(-3.5, -6, 7, 12, 2);

  const poly = (a: number[][]) =>
    `polygon(${a.map(([x, y]) => `${(+x).toFixed(2)}% ${(+y).toFixed(2)}%`).join(',')})`;
  const mirror = (a: number[][]) => a.map(([x, y]) => [100 - x, y]);
  const band = (a: JagPoint[], sign: number) => [
    ...a.map((q) => [q[0], q[1]]),
    ...a
      .slice()
      .reverse()
      .map((q) => [q[0], q[1] + sign * q[4]]),
  ];

  // Build curling cardboard pull-tab plies (front print + kraft corrugated backing)
  const plies: PlyItem[] = Array.from({ length: K }, () => {
    const el = document.createElement('div');
    el.className = 'ply';
    el.hidden = true;
    el.innerHTML =
      '<div class="skin front"><span class="zip-band"></span><span class="tag">Pull tab ⟶</span><i class="lip"></i><i class="tone"></i></div>' +
      '<div class="skin kraft"><i class="tone"></i></div>';
    flap.append(el);
    const [front, kraft] = el.children as unknown as [HTMLDivElement, HTMLDivElement];
    return {
      el,
      front,
      kraft,
      lip: front.querySelector<HTMLElement>('.lip')!,
      shade: front.querySelector<HTMLElement>('.tone')!,
      under: kraft.querySelector<HTMLElement>('.tone')!,
      done: false,
    };
  });

  // Rainbow flow state (tuned ribbon count & step for high FPS without visual loss)
  const NR = handheld ? 18 : 24;
  const CY = 107.5;
  const STEP = handheld ? 4.8 : 3.8;
  const SPAN = 1500;
  const TIP = 36;

  let lines: FlowLine[] = [];
  let ribbons: FlowRibbon[] = [];
  let motes: FlowMote[] = [];
  let bandEls: SVGPathElement[] = [];
  let edgeEls: SVGPathElement[] = [];
  let lastBandD: string[] = [];
  let lastEdgeD: string[] = [];
  let stops: SVGStopElement[] = [];
  let reach = 0;
  let drained = false;
  let Y0 = 62.5;
  let R0 = 45;

  const measure = () => {
    PW = pack.offsetWidth || 270;
    PH = pack.offsetHeight || 376;
    const d = Math.min(handheld ? 1.5 : 2, window.devicePixelRatio || 1);
    fx.width = window.innerWidth * d;
    fx.height = window.innerHeight * d;
  };

  function fit() {
    const u = PW / 100;
    const room = 2.5 + (window.innerHeight / 2 - PH * (0.5 - TEAR / 100)) / u;
    const w = Math.min(window.innerWidth / 2 / u, room * 1.2 + 60) + 20;
    reach = reduce ? 45 + room * 0.6 : (45 + room) * Math.hypot(47 / 45, 1) + TIP + 20;
    for (const b of ribbons) b.L = reach - b.r;
    const box: Record<string, number> = { x: 50 - w, y: 32.5 - room, width: 2 * w, height: room + 60 };
    for (const el of rays.querySelectorAll('#fade,#fade rect,#bloom')) {
      for (const k in box) el.setAttribute(k, box[k].toFixed(1));
    }
  }

  function sprout() {
    const k0 = rand(0, 7) | 0;
    const u = PW / 100;
    Y0 = 62.5 + ((Y_MAX - TEAR) / 100) * (PH / u);
    R0 = CY - Y0;
    lines = Array.from({ length: NR + 1 }, (_, j) => {
      const ox = 3 + (94 * j) / NR;
      const x = 50 + ((ox - 50) * R0) / 45;
      const a = Math.atan2(x - 50, R0) + rand(-0.012, 0.012);
      return { ox, x, ux: Math.sin(a), uy: -Math.cos(a), ph: j * 0.35 + rand(-0.1, 0.1), r: Math.hypot(x - 50, R0) };
    });
    ribbons = Array.from({ length: NR }, (_, j) => {
      const r = (lines[j].r + lines[j + 1].r) / 2;
      return {
        mx: (lines[j].ox + lines[j + 1].ox) / 2,
        gx: (lines[j].x + lines[j + 1].x) / 2,
        r,
        L: 0,
        c: RAINBOW_BANDS[(j + k0) % 7],
        on: false,
        len: 0,
        g: new Spring(0, 0.4, reduce ? 0 : 0.3),
      };
    });
    rays.innerHTML =
      `<defs>` +
      `<radialGradient id="mote"><stop offset=".2" stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
      ribbons
        .map((b, j) => {
          const ux = (lines[j].ux + lines[j + 1].ux) / 2;
          const uy = (lines[j].uy + lines[j + 1].uy) / 2;
          const hot = 26 + Y0 - 62.5;
          return `<linearGradient id="b${j}" gradientUnits="userSpaceOnUse" x1="${b.gx.toFixed(2)}" y1="${Y0}" x2="${(b.gx + ux * hot).toFixed(2)}" y2="${(Y0 + uy * hot).toFixed(2)}"><stop stop-color="${tint(b.c, 0.7)}"/><stop offset="1" stop-color="${b.c}"/></linearGradient>`;
        })
        .join('') +
      `<radialGradient id="fade-g" gradientUnits="userSpaceOnUse" cx="50" cy="${Y0 + R0}" r="${SPAN}"><stop stop-color="#fff" stop-opacity="0"/><stop stop-color="#fff"/><stop stop-color="#fff"/><stop stop-color="#fff" stop-opacity="0"/></radialGradient>` +
      `<mask id="fade" maskUnits="userSpaceOnUse"><rect fill="url(#fade-g)"/></mask>` +
      `</defs>` +
      `<g${handheld ? '' : ' mask="url(#fade)"'}>` +
      ribbons.map((_, j) => `<path class="band" fill="url(#b${j})"/>`).join('') +
      (handheld ? '' : `<g fill="none" stroke="#fff" stroke-opacity=".7" stroke-width=".4">${'<path class="edge"/>'.repeat(NR + 1)}</g>`) +
      '<circle class="mote" fill="url(#mote)"/>'.repeat(10) +
      `</g>`;

    bandEls = Array.from(rays.querySelectorAll<SVGPathElement>('.band'));
    edgeEls = Array.from(rays.querySelectorAll<SVGPathElement>('.edge'));
    lastBandD = new Array(bandEls.length).fill('');
    lastEdgeD = new Array(edgeEls.length).fill('');
    stops = Array.from(rays.querySelectorAll<SVGStopElement>('#fade-g stop'));
    motes = Array.from(rays.querySelectorAll<SVGCircleElement>('.mote')).map((el) => ({
      el,
      j: -1,
      u: Math.random(),
      v: rand(0.2, 0.8),
      sp: rand(0.3, 0.5),
      r: rand(1.6, 3),
    }));
    drained = false;
    fit();
  }

  function pour(dt: number) {
    const ft = reduce ? 0 : t;
    const xt = tear.dir > 0 ? tear.p.x * 100 : 100 - tear.p.x * 100;
    const sway = Math.sin(ft * 0.9) * 1.5;
    const go = !reduce && (state === 'open' || state === 'spread');
    const s = t - openedAt;
    const u = PW / 100;
    const a = (anchor.rz * Math.PI) / 180;
    const roof = 60 + ((-window.innerHeight / 2 - anchor.y) / Math.cos(a) + PH * (0.5 - TEAR / 100)) / u;
    const soft = TIP;
    const full = ((Y0 + R0 - roof) * ribbons[0].r) / R0 + soft + 20;
    const far = go ? reach + (full - reach) * (1 - (1 - Math.min(1, s / 0.5)) ** 2) : reach;
    const tail = R0 - 5 + (go ? (full + 21 - R0) * clamp((s - 0.35) / 0.55, 0, 1) ** 2 : 0);
    const carry = go ? (45 * s * s) / (s + 0.25) : 0;

    for (const b of ribbons) {
      if (state === 'idle' && tear.p.x > 0 && (tear.dir > 0 ? b.mx < xt : b.mx > xt)) b.on = true;
      b.g.to = b.on ? 1 : 0;
      b.len = b.L * Math.max(0, b.g.x) + far - reach;
    }

    if (!handheld) {
      [tail - 16, tail, far - soft, far].forEach((o, i) =>
        stops[i].setAttribute('offset', clamp(Math.min(o, far) / SPAN, 0, 1).toFixed(4))
      );
    }

    const at = (j: number, d: number): [number, number] => {
      const e = lines[j];
      const k = Math.min(1, d / 90);
      const w = (0.4 + 2 * k) * Math.sin(((d - carry) / 22 - ft * 1.4) * 2 * Math.PI + e.ph) + sway * k;
      return [e.x + e.ux * d - e.uy * w, Y0 + e.uy * d + e.ux * w];
    };

    const lead = handheld ? 0 : 20;
    const side = window.innerWidth / 2 / u + 14;
    const fix = (v: number) => Math.round(v * 20) / 20;

    const edges = lines.map((e, j) => {
      const stop = Math.min((Y0 - roof) / -e.uy, (side - Math.abs(e.x - 50)) / Math.abs(e.ux)) + 24;
      const len = Math.min(Math.max(ribbons[j - 1]?.len || 0, ribbons[j]?.len || 0), stop);
      const i0 = Math.max(0, Math.floor((tail - lead - e.r) / STEP));
      const pts: string[] = [];
      if (len > i0 * STEP) {
        for (let i = i0; ; i++) {
          const d = Math.min(i * STEP, len);
          const [x, y] = at(j, d);
          pts.push(`${fix(x)} ${fix(y)}`);
          if (d >= len) break;
        }
      }
      return { i0, pts };
    });

    const upto = (e: { i0: number; pts: string[] }, len: number) =>
      e.pts.slice(0, Math.max(0, Math.ceil(len / STEP) - e.i0 + 1));

    ribbons.forEach((b, j) => {
      const A = upto(edges[j], b.len);
      const B = upto(edges[j + 1], b.len);
      const d = A.length > 1 && B.length > 1 ? ribbonPath(A, B) : '';
      if (lastBandD[j] !== d) {
        lastBandD[j] = d;
        bandEls[j].setAttribute('d', d);
      }
    });
    edgeEls.forEach((el, j) => {
      const d = edges[j].pts.length > 1 ? `M${edges[j].pts.join('L')}` : '';
      if (lastEdgeD[j] !== d) {
        lastEdgeD[j] = d;
        el.setAttribute('d', d);
      }
    });

    drained = go && s > 0.9;
    const outIdx = ribbons.flatMap((b, j) => (b.on ? [j] : []));
    for (const m of motes) {
      if (!reduce) m.u += dt * m.sp;
      if (m.u > 1 || !ribbons[m.j]?.on) {
        if (m.u > 1) m.u -= 1;
        if (!outIdx.length) {
          m.el.setAttribute('opacity', '0');
          continue;
        }
        m.j = outIdx[rand(0, outIdx.length) | 0];
      }
      const len = ribbons[m.j].len;
      const d0 = Math.max(0, tail - lines[m.j].r);
      const d = d0 + m.u * (len - d0);
      const [x1, y1] = at(m.j, d);
      const [x2, y2] = at(m.j + 1, d);
      m.el.setAttribute('cx', (x1 + (x2 - x1) * m.v).toFixed(2));
      m.el.setAttribute('cy', (y1 + (y2 - y1) * m.v).toFixed(2));
      m.el.setAttribute('r', (m.r * (0.6 + m.u * 0.7)).toFixed(2));
      m.el.setAttribute('opacity', (Math.sin(Math.PI * m.u) * Math.min(1, len / 20)).toFixed(2));
    }
  }

  // Perforated cardboard tear path generation & steering
  const place = (q: JagPoint, bend: number) => {
    q[5] = bend;
    q[1] = clamp(q[2] + bend, Y_MIN, Y_MAX) + q[3];
  };

  function generateTearPath() {
    tear.roll = rand(0.7, 1.3);
    const slope = rand(-2.2, 2.2);
    const bow = rand(-1.2, 1.2);
    const freq = rand(2.0, 4.0);
    const ph = rand(0, 6.28);
    const wob = rand(0.2, 0.55);
    const y0 = TEAR;
    let walk = 0;

    jag = Array.from({ length: N + 1 }, (_, i) => {
      const x = (i / N) * 100;
      const s = x / 50 - 1;
      walk = clamp(walk + rand(-0.18, 0.18) + (Math.random() < 0.06 ? rand(-0.9, 0.9) : 0), -1.4, 1.4);
      // Perforated zipper saw-tooth rhythm mixed with natural fibrous cardboard snags
      const perf = (i % 3 === 0 ? 0.55 : -0.25) + rand(-0.35, 0.35);
      const q: JagPoint = [
        i && i < N ? x + rand(-0.22, 0.22) : x,
        0,
        y0 + slope * s + bow * (1 - s * s) + wob * Math.sin(s * freq * Math.PI + ph) + walk,
        perf,
        Math.random() < 0.16 ? rand(1.1, 1.9) : rand(0.55, 1.15),
        0,
      ];
      place(q, 0);
      return q;
    });
    updateMaxJagY();
  }

  function updateMaxJagY() {
    let m = TEAR;
    for (let i = 0; i < jag.length; i++) {
      if (jag[i][1] > m) m = jag[i][1];
    }
    maxJagY = m;
  }

  function steer(k: number) {
    const d = tear.dir;
    const i0 = clamp(Math.round((d > 0 ? tear.p.x : 1 - tear.p.x) * N), 0, N);
    for (let i = i0 + d; i >= 0 && i <= N; i += d) {
      place(jag[i], jag[i0][5] + (k * Math.abs(i - i0) * 100) / N);
    }
    updateMaxJagY();
  }

  const yAt = (x: number) => {
    const f = (clamp(x, 0, 100) / 100) * N;
    const i = Math.min(N - 1, f | 0);
    return jag[i][1] + (jag[i + 1][1] - jag[i][1]) * (f - i);
  };

  function clips(p: number) {
    const d = tear.dir;
    const xt = d > 0 ? p * 100 : 100 - p * 100;
    const yt = yAt(xt);
    const tip: JagPoint = [xt, yt, 0, 0, 0, 0];
    const torn = jag.filter(([x]) => (d > 0 ? x < xt : x > xt));
    const tornXY = torn.map(([x, y]) => [x, y]);
    const rest =
      d > 0
        ? [[xt, 0], [100, 0], [100, 100], [0, 100], ...tornXY, [xt, yt]]
        : [[0, 0], [xt, 0], [xt, yt], ...tornXY, [100, 100], [0, 100]];

    frontSkin.style.clipPath = poly(rest);
    bodyLip.style.clipPath = poly(band(d > 0 ? [...torn, tip] : [tip, ...torn], 1));

    flap.style.transformOrigin = `${xt}% ${yt}%`;
    const w = 100 / K;
    const lap = 0.25;

    plies.forEach((s, k) => {
      const lo = d > 0 ? k * w : Math.max(k * w, xt);
      const hi = d > 0 ? Math.min((k + 1) * w, xt) : (k + 1) * w;
      if (hi <= lo) {
        s.el.hidden = true;
        return;
      }
      s.el.hidden = false;
      if (s.done) return;

      const L = d < 0 && lo === xt ? lo : Math.max(0, lo - lap);
      const R = d > 0 && hi === xt ? hi : Math.min(100, hi + lap);
      const span: JagPoint[] = [
        [L, yAt(L), 0, 0, 0.85, 0],
        ...jag.filter((q) => q[0] > L && q[0] < R),
        [R, yAt(R), 0, 0, 0.85, 0],
      ];
      const piece = [[L, 0], [R, 0], ...span.slice().reverse().map((q) => [q[0], q[1]])];

      s.front.style.clipPath = poly(piece);
      s.kraft.style.clipPath = poly(mirror(piece));
      s.lip.style.clipPath = poly(band(span, -1));
      s.done = d > 0 ? hi < xt || xt >= 100 : lo > xt || xt <= 0;
    });

    const k0 = clamp(Math.floor((d > 0 ? xt - 1e-6 : xt) / w), 0, K - 1);
    const bend = (2.8 + 2.8 * p) * tear.roll;
    const jit = Math.min(1, Math.abs(tear.p.v) * 0.4) * 1.4;
    let m = '';
    let sum = 0;

    for (let n = 0, k = k0; k >= 0 && k < K; n++, k -= d) {
      const x = (((n ? (d > 0 ? k + 1 : k) * w : xt) / 100) * PW).toFixed(2);
      const a = d * (bend * (0.4 + 0.3 * n) + Math.sin(t * 16 + n * 0.9) * jit);
      const s = plies[k];
      sum += a;
      m += `translateX(${x}px) rotateY(${a.toFixed(2)}deg) rotateZ(${((d * 0.9 * n) / 4).toFixed(2)}deg) translateX(-${x}px) `;
      s.el.style.transform = m;
      s.shade.style.opacity = Math.min(0.45, Math.abs(sum) / 210).toFixed(2);
      s.under.style.opacity = Math.max(0, 0.3 - Math.abs(sum) / 420).toFixed(2);
    }
  }

  function startTear() {
    if (!pack.classList.contains('hurt')) audio.eep();
    flap.classList.add('on');
    pack.classList.remove('tug');
    pack.classList.add('held', 'hurt');
  }

  function finishTear(response: number) {
    tear.p.set(response);
    tear.p.to = 1;
    tear.th.to = rand(14, 30);
    tear.ph.to = -rand(20, 44);
  }

  function loadConfetti() {
    // Discard any un-launched confetti before loading fresh batch so memory stays bounded
    bits = bits.filter((b) => b.age !== undefined);
    const fills = [...RAINBOW_BANDS, '#fff'];
    const count = handheld ? 130 : 240;
    for (let i = 0; i < count; i++) {
      bits.push({ kind: i % 3, fill: fills[i % 8] });
    }
  }

  function burstConfetti() {
    bits.forEach((b, i) => {
      if (b.age !== undefined) return;
      const lx = rand(8, 92);
      const vt = 260 + 400 * Math.random() ** 1.5;
      Object.assign(b, {
        inside: true,
        lx,
        ly: yAt(lx) + rand(1, 16),
        lz: rand(-18, 18),
        up: rand(950, 2650),
        a: ((lx - 50) / 50 + rand(-0.5, 0.5)) * clamp(window.innerWidth / 1000, 0.5, 1),
        sp: rand(520, 2750),
        r: rand(0, 360),
        spin: rand(-700, 700),
        c: 2600 / vt / vt,
        slip: rand(900, 2600),
        glide: Math.sign(lx - 50) * rand(-200, 900),
        sc: rand(0.9, 1.9),
        ph: rand(0, 6.28),
        age: i < 50 ? 0 : -rand(0, 0.22),
      });
      b.x = b.y = b.z = 0;
    });
  }

  function onStage(lx: number, ly: number, lz: number): [number, number, number] {
    const R = Math.PI / 180;
    const cx = Math.cos(P.rx.x * R);
    const sx = Math.sin(P.rx.x * R);
    const cy = Math.cos(P.ry.x * R);
    const sy = Math.sin(P.ry.x * R);
    const cz = Math.cos(P.rz.x * R);
    const sz = Math.sin(P.rz.x * R);
    const x0 = ((lx - 50) / 100) * PW;
    const y0 = ((ly - 50) / 100) * PH;
    const x1 = x0 * cz - y0 * sz;
    const y1 = x0 * sz + y0 * cz;
    const x2 = x1 * cy + lz * sy;
    const z2 = -x1 * sy + lz * cy;
    return [x2 + P.x.x, y1 * cx - z2 * sx + P.y.x + (fall ? fall.y : 0), y1 * sx + z2 * cx];
  }

  function fan(c: CardInstance): FanPos {
    const n = cards.length;
    const m = c.slot - (n - 1) / 2;
    const cw = c.el.offsetWidth || PW * 0.88;
    const vw = window.innerWidth;
    if (window.innerHeight > vw * 1.15) {
      const w = Math.min((vw - 34) / 2, (window.innerHeight - 150) / 2.72 / 1.4, cw);
      if (n === 5) {
        const [X, Y, rz] = [
          [-1, -1, -4],
          [1, -1, 4],
          [0, 0, 0],
          [-1, 1, 3],
          [1, 1, -3],
        ][c.slot];
        return { x: X * (w / 2 + 5), y: -15 + Y * w * 1.4 * 0.86, z: X || Y ? 0 : 40, rz, s: w / cw };
      }
      const cols = n <= 2 ? n : 2;
      const rows = Math.ceil(n / cols);
      const row = Math.floor(c.slot / cols);
      const col = c.slot % cols;
      const inRow = row === rows - 1 ? n - row * cols : cols;
      const cx = col - (inRow - 1) / 2;
      const cy = row - (rows - 1) / 2;
      const scale = Math.min(w / cw, (window.innerHeight - 170) / (rows * cw * 1.4 * 1.04));
      const sw = cw * scale;
      return {
        x: cx * (sw + 10),
        y: -15 + cy * sw * 1.4 * 1.04,
        z: 0,
        rz: cx * 3,
        s: scale,
      };
    }
    if (n <= 1) {
      return { x: 0, y: -window.innerHeight * 0.03, z: 30, rz: 0, s: 1 };
    }
    const s = clamp((vw - 48) / (cw * (1 + (n - 1) * 1.08)), 0.56, 1);
    const w = cw * s;
    const side = Math.min(w * 1.08, (vw - 40 - w) / (n - 1));
    const tight = side < w;
    const ends = (n - 1) / 2;
    const lean = (ends * 7 * Math.PI) / 180;
    const near = 1400 / (1400 - ends * 40);
    const gap = tight
      ? Math.max(
          6,
          Math.min(
            side,
            (vw / 2 - 8 - ((w / 2) * Math.cos(lean) + w * 0.7 * Math.sin(lean)) * near) / (ends * near)
          )
        )
      : side;
    return {
      x: m * gap,
      y: -window.innerHeight * 0.03 + m * m * (tight ? 9 : 5) * s,
      z: tight ? m * 40 : 0,
      rz: m * (tight ? 7 : 2),
      s,
    };
  }

  function aimed(): CardInstance | null {
    let best: CardInstance | null = null;
    for (const c of cards) {
      if (c.phase !== 'spread' || !c.f) continue;
      const f = c.f;
      const near = 1400 / (1400 - f.z);
      const a = (f.rz * Math.PI) / 180;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const w = PW * 0.88 * f.s * near;
      const h = w * 1.4;
      const dx = pointer.x - (window.innerWidth / 2 + f.x * near);
      const dy = pointer.y - (window.innerHeight * 0.4 + (window.innerHeight * 0.1 + f.y) * near);
      const hx = (dx * cos + dy * sin) / w + 0.5;
      const hy = (dy * cos - dx * sin) / h + 0.5;
      if (hx >= 0 && hx <= 1 && hy >= 0 && hy <= 1 && (!best || f.z >= (best.f?.z ?? -Infinity))) {
        best = c;
        c.hx = hx;
        c.hy = hy;
      }
    }
    return best;
  }

  function spawnCards() {
    const maxY = maxJagY;
    const total = activeDeck.length;
    cards = shuffle([...activeDeck]).map((d, i) => {
      const el = document.createElement('div');
      el.className = `card ${d.tier} ${d.key}`;
      el.innerHTML = cardHTML(d);
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', `${d.name}, ${d.label}, number ${d.no}`);
      const initZ = String(total - i);
      el.style.zIndex = initZ;
      scene.append(el);

      const p = pose(
        {
          x: P.x.x,
          y: P.y.x + PH * ((maxY + 0.8 + 38.2) / 100 - 0.5),
          z: 3.5 - i * 1.75,
          rx: 0,
          ry: 0,
          rz: P.rz.x,
          s: 0.9,
        },
        0.55,
        0.22
      );

      const c: CardInstance = {
        el,
        d,
        i,
        slot: total - 1 - i,
        face: el.querySelector<HTMLDivElement>('.face')!,
        eyes: Array.from(el.querySelectorAll<HTMLElement>('.eye')),
        blinkAt: t + rand(0.6, 3.2),
        phase: 'in',
        hover: false,
        hx: 0.5,
        hy: 0.5,
        kb: false,
        glad: false,
        up: false,
        until: 0,
        rank: total - i,
        f: null,
        from: 0,
        x0: 0,
        y0: 0,
        vy: 0,
        rz0: 0,
        even: 0,
        end: 0,
        landAt: 0,
        lastPx: '',
        lastPy: '',
        lastHyp: '',
        lastZ: initZ,
        p,
        pList: Object.values(p),
      };

      el.tabIndex = 0;
      el.addEventListener('focus', () => {
        c.kb = el.matches(':focus-visible');
      });
      el.addEventListener('blur', () => {
        c.kb = false;
      });
      return c;
    });

    for (const c of cards.slice().reverse()) scene.append(c.el);

    if (reduce) {
      for (const c of cards) {
        c.phase = 'spread';
        c.f = fan(c);
        c.el.classList.add('out');
        for (const k of ['x', 'y', 'z', 'rz', 's'] as const) {
          c.p[k].x = c.p[k].to = c.f[k];
        }
      }
    }
  }

  function unwind() {
    spreadAt = t;
    scene.classList.add('flat');
    audio.swirl(ORBIT);
    for (const c of cards) {
      const p = c.p;
      const f = (c.f = fan(c));
      c.phase = 'orbit';
      c.from = t + c.i * 0.03;
      c.x0 = p.x.x;
      c.y0 = p.y.x;
      c.vy = p.y.v;
      c.rz0 = p.rz.x;
      c.even = (-c.slot * 2 * Math.PI) / cards.length;
      c.end = Math.PI / 2 - (c.slot - (cards.length - 1) / 2) * 0.55;
      c.landAt = c.from + ORBIT;
      p.s.to = f.s;
      for (const k of ['x', 'y', 'z', 'rx', 'ry', 'rz'] as const) {
        p[k].k = p[k].c = p[k].v = 0;
      }
    }
  }

  function stepOrbit(c: CardInstance) {
    if (!c.f) return;
    const p = c.p;
    const f = c.f;
    const u = clamp((t - c.from) / ORBIT, 0, 1);
    const turn = 1 - (1 - u) ** 2;
    const out = ease(0.52, 1, u);
    const ring = Math.sin(Math.min(1, u / 0.42) * (Math.PI / 2)) * (1 - out);
    const a = c.end + (1 - turn) * (c.even - c.end + Math.PI * 2.5);
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    const W = Math.min(window.innerWidth * 0.33, 430);
    const mid = c.y0 + (c.vy / 9) * (1 - Math.exp(-9 * Math.max(0, t - c.from)));
    const cy = mid + (-window.innerHeight * 0.03 - mid) * ease(0, 0.42, u);

    p.x.x = c.x0 * (1 - out) + f.x * out + cos * W * ring;
    p.y.x = cy * (1 - out) + f.y * out + sin * W * 0.2 * ring;
    p.z.x = f.z * out + sin * 300 * ring;
    p.rz.x = c.rz0 * (1 - out) + f.rz * out - cos * 8 * ring;
    p.ry.x = -cos * 26 * ring;
    p.rx.x = 7 * ring;

    if (u === 1) {
      c.phase = 'spread';
      c.el.classList.add('out');
      for (const k of ['x', 'y', 'z', 'rx', 'ry', 'rz', 's'] as const) {
        p[k].set(0.5, 0.22);
      }
      audio.land(c.d.key, c.slot);
    }
  }

  function openPack() {
    if (drag && hit.hasPointerCapture(drag.id)) {
      try {
        hit.releasePointerCapture(drag.id);
      } catch {
        // ignore release error
      }
    }
    state = 'open';
    openedAt = t;
    drag = null;
    tear.p.x = tear.p.to = 1;
    clips(1);
    hit.disabled = true;
    live.textContent = `${skin?.[0] ?? 'Holo'} blind box opened: ${activeDeck.map((d) => d.name).join(', ')}.`;

    // Pop hinged 3D blind-box lid wide open backward as cards launch
    lidSpring.set(0.28, 0.38);
    lidSpring.to = 128;
    lidSpring.v += 520;

    P.rx.set(0.3);
    P.ry.set(0.3);
    P.rx.to = -4;
    P.ry.to = 0;

    if (reduce) {
      pack.style.visibility = flow.style.visibility = 'hidden';
      flap.className = 'flap';
    } else {
      fly = {
        x: 0,
        y: 0,
        vx: tear.dir * 240,
        vy: -1900,
        th: tear.th.x,
        vth: 520,
        ph: tear.ph.x,
        vph: -320,
      };
      P.y.v += 340;
      P.rz.v -= tear.dir * 38;
      burstConfetti();
    }

    spawnCards();
    audio.rip(0);
    audio.pop(!reduce);
    if (reduce) {
      for (const c of cards) audio.land(c.d.key, c.slot);
    }
  }

  function enterPack(forcedSkin?: PackSkin) {
    state = 'enter';
    const pool = PACK_SKINS.filter((s) => s !== skin);
    const st = pack.style;
    skin = forcedSkin ?? pool[rand(0, pool.length) | 0];
    edition.textContent = skin[0];
    st.setProperty('--pack', skin[1]);
    propCache.clear();
    applyBoxLight(st);
    generateTearPath();

    frontSkin.style.clipPath = '';
    bodyLip.style.clipPath = '';
    for (const s of plies) {
      s.el.hidden = true;
      s.done = false;
      s.el.style.transform = '';
    }

    flap.className = 'flap';
    flap.style.transform = '';
    lastLidStr = 'translateZ(calc(var(--bd) / -2)) rotateX(90.00deg)';
    lid.style.transform = lastLidStr;
    lastGroundOp = '';
    rays.style.cssText = '';
    pack.style.visibility = flow.style.visibility = '';
    pack.classList.remove('held', 'hurt', 'tug');
    scene.classList.remove('flat');

    sprout();
    if (!reduce) {
      loadConfetti();
      audio.arrive();
    }
    hit.disabled = false;
    fall = fly = drag = null;
    spreadAt = 0;
    tear.last = 0;
    tear.dir = 1;

    for (const s of [tear.p, tear.th, tear.ph, squeeze, glow, lidSpring, ...Object.values(P)]) {
      s.x = s.to = s.v = 0;
    }
    lidSpring.set(0.36, 0.35);
    for (const s of Object.values(P)) s.set(0.7, 0.28);
    P.rx.to = -9;
    P.ry.to = -14;

    if (!reduce) {
      P.x.x = window.innerWidth * 0.62;
      P.y.x = -55;
      P.rx.x = -18;
      P.ry.x = -215;
      P.rz.x = 14;
    } else {
      P.rx.x = -9;
      P.ry.x = -14;
    }

    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      state = 'idle';
    }, reduce ? 0 : 950);
  }

  // Event handlers
  const onHitPointerDown = (e: PointerEvent) => {
    viaKey = false;
    if (e.button || drag) return;
    if (state === 'enter') {
      window.clearTimeout(settleTimer);
      state = 'idle';
      squeeze.v -= 6;
      for (const s of Object.values(P)) s.set(0.28, 0.25);
    }
    if (state !== 'idle') return;
    hit.setPointerCapture(e.pointerId);
    audio.grab();
    drag = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      p0: tear.p.to,
      moved: false,
      lx: e.clientX,
      lt: e.timeStamp,
      dy: 0,
      k: 0,
      rattled: false,
    };
  };

  const letGo = (e?: PointerEvent | FocusEvent) => {
    const pid = e && 'pointerId' in e ? e.pointerId : undefined;
    if (!drag || (pid !== undefined && pid !== drag.id)) return;
    const moved = drag.moved;
    if (moved) dragEndAt = performance.now();
    drag = null;
    if (!moved || state !== 'idle') return;
    if (tear.p.to > 0.55) {
      finishTear(0.18);
      return;
    }
    if (pack.classList.contains('hurt')) audio.phew();
    else audio.boing();
    pack.classList.remove('held', 'hurt', 'tug');
    tear.th.to = 3 + tear.p.to * 10;
    tear.ph.to = -tear.p.to * 14;
  };

  const onHitPointerMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id || state !== 'idle') return;
    if (e.pointerType === 'mouse' && !e.buttons) {
      letGo(e);
      return;
    }
    const dx = e.clientX - drag.x0;
    let dy = e.clientY - drag.y0;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      tear.p.set(0.1);
      pack.classList.add('tug');
    }
    if (tear.p.to === 0) {
      drag.dy = dy;
      if (!drag.rattled && Math.abs(dy) > 22) {
        drag.rattled = true;
        audio.rattle();
      }
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 0.5) return;
      tear.dir = dx < 0 ? -1 : 1;
      drag.y0 = e.clientY;
      dy = 0;
    }
    startTear();
    tear.p.to = clamp(drag.p0 + (drag.p0 ? Math.abs(dx) : dx * tear.dir) / (PW * 0.85), tear.p.to, 1);
    tear.th.to = 6 + tear.p.to * 14 + clamp(-dy * 0.16, -6, 22);
    tear.ph.to = -(8 + tear.p.to * 22) - clamp(-dy * 0.2, 0, 24);
    tear.vx = ((e.clientX - drag.lx) / Math.max(8, e.timeStamp - drag.lt)) * 1000;
    drag.lx = e.clientX;
    drag.lt = e.timeStamp;
    drag.k = drag.k + ((clamp(dy / Math.max(60, Math.abs(dx)), -0.7, 0.7) * PW) / PH - drag.k) * 0.3;
    steer(drag.k);
  };

  const onHitClick = (e: MouseEvent) => {
    // Ignore only the immediate synthetic click fired right after dragging the pull-tab
    if (e.detail && performance.now() - dragEndAt < 180) {
      return;
    }
    if (state !== 'idle') return;
    viaKey = e.detail === 0;
    if (!tear.p.to) tear.dir = Math.random() < 0.5 ? -1 : 1;
    startTear();
    finishTear(tear.p.to ? 0.18 : 0.55);
  };

  const trackPointer = (e: PointerEvent) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.in = true;
    pointer.touch = e.pointerType !== 'mouse';
  };

  const onWindowPointerDown = (e: PointerEvent) => {
    trackPointer(e);
    pointer.tap = true;
  };

  const onPointerLeave = () => {
    pointer.in = false;
  };

  const onWindowBlur = (e: FocusEvent) => {
    letGo(e);
    pointer.in = false;
  };

  const onResize = () => {
    if (!window.innerWidth || !window.innerHeight) return;
    measure();
    fit();
    if (state === 'idle' && tear.p.x > 0) clips(Math.min(1, tear.p.x));
    for (const c of cards) if (c.f) c.f = fan(c);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (state !== 'spread' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    const d = e.key === 'ArrowLeft' ? -1 : 1;
    const at = cards.find((c) => c.el === document.activeElement);
    const slot = at ? clamp(at.slot + d, 0, cards.length - 1) : d > 0 ? 0 : cards.length - 1;
    cards.find((c) => c.slot === slot)?.el.focus({ preventScroll: true });
    e.preventDefault();
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      audio.rip(0);
    } else {
      // Reset frame clock on tab return to prevent physics spikes
      last = performance.now();
    }
  };

  const openAnother = (targetSkin?: PackSkin) => {
    audio.tick();
    for (const c of cards) c.el.remove();
    cards = [];
    again.hidden = true;
    enterPack(targetSkin);
    if (viaKey) hit.focus();
  };

  hit.addEventListener('pointerdown', onHitPointerDown);
  hit.addEventListener('pointermove', onHitPointerMove);
  hit.addEventListener('pointerup', letGo);
  hit.addEventListener('pointercancel', letGo);
  hit.addEventListener('lostpointercapture', letGo);
  hit.addEventListener('click', onHitClick);

  window.addEventListener('pointermove', trackPointer);
  window.addEventListener('pointerdown', onWindowPointerDown);
  document.documentElement.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const wakeEvents = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
  for (const type of wakeEvents) window.addEventListener(type, audio.wake, true);

  // Main animation frame
  function frame(now: number) {
    if (destroyed) return;
    if (handheld && now - last < (calm ? 30 : 14)) {
      rafId = requestAnimationFrame(frame);
      return;
    }

    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;

    const motion = reduce ? 0 : 1;
    const held = pack.classList.contains('held');
    const tug =
      motion && drag?.moved && !tear.p.to
        ? Math.sign(drag.dy) * 165 * (1 - 1 / (1 + Math.abs(drag.dy) / 165))
        : 0;

    squeeze.to = tug ? -Math.abs(tug) / 90 : held && state === 'idle' ? motion : 0;

    if (state === 'enter' || state === 'idle') {
      const hold = drag?.moved ? 0.3 : 1;
      const tilt = hold * (reduce ? 0.5 : 1);
      const nx = pointer.in ? clamp((pointer.x / window.innerWidth) * 2 - 1, -1, 1) : 0;
      const ny = pointer.in ? clamp((pointer.y / window.innerHeight) * 2 - 1, -1, 1) : 0;
      P.y.to = Math.sin(t * 1.4) * 6.5 * motion + tug;
      // Natural 3/4 tabletop angle so front, side wall, and top lid are all visible
      P.ry.to = (pointer.in ? nx * 28 - 8 : -18) * tilt;
      P.rx.to = (pointer.in ? -ny * 16 - 11 : -13) * tilt - squeeze.x * 6;
      P.rz.to = Math.sin(t * 0.9) * 1.4 * motion - (held && tear.p.x > 0 ? tear.dir * tear.p.x * 3 : 0);

      // As the pull-tab tears across, the top lid starts peeking upward under internal pressure
      lidSpring.to = tear.p.x > 0 ? tear.p.x * 16 : 0;

      if (state === 'idle' && !drag && tear.p.to < 1 && motion && t > nudgeAt) {
        P.rz.v += (Math.random() < 0.5 ? -1 : 1) * 65;
        if (tear.p.to) tear.th.v += 120;
        nudgeAt = t + rand(4, 7);
      }
    }

    if (t > blinkAt) {
      blinkAt = t + rand(2.2, 5.5);
      if (motion && !pack.classList.contains('held')) blink(eyes);
    }

    {
      const dx = pointer.x - (window.innerWidth / 2 + P.x.x);
      const dy = pointer.y - (window.innerHeight / 2 + P.y.x - PH * 0.02);
      const dl = Math.hypot(dx, dy) || 1;
      const k = pointer.in ? Math.min(1, dl / 260) * PW * 0.014 : 0;
      eye.x.to = (dx / dl) * k;
      eye.y.to = (dy / dl) * k;
    }

    // Substep springs at 240Hz without per-frame array allocations
    const n = Math.ceil(dt * 240);
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < coreSprings.length; j++) coreSprings[j].step(h);
      for (let j = 0; j < ribbons.length; j++) ribbons[j].g.step(h);
      for (let j = 0; j < cards.length; j++) {
        const pl = cards[j].pList;
        for (let k = 0; k < pl.length; k++) pl[k].step(h);
      }
    }

    if (state === 'idle' && tear.p.x > 0) {
      const p = Math.min(1, tear.p.x);
      const dp = p - tear.last;
      tear.last = p;
      audio.rip(dp > 0 ? (dp / Math.max(dt, 0.004) / 4) ** 0.6 : 0);
      if (dp > 0 && motion) {
        P.rz.v += rand(-1, 1) * Math.min(dp, 0.02) * 850;
        P.y.v += dp * 380;
        tear.th.v += dp * 280;
        squeeze.v += dp * 18;
        for (const b of ribbons) if (b.on) b.g.v += dp * 6;
      }
      if (dp > 0 || Math.abs(tear.p.v) > 0.001) clips(p);
      const draft = drag ? 0 : motion * (Math.sin(t * 5.3) + Math.sin(t * 8.7) * 0.5);
      flap.style.transform = `translateZ(calc(var(--bd) / 2)) rotateZ(${(tear.th.x + draft) * tear.dir}deg) rotateX(${tear.ph.x + draft * 1.5}deg)`;
      if (p > 0.985 && tear.p.to >= 1) openPack();
    }

    glow.to =
      (state === 'idle' && tear.p.x > 0) || ((state === 'open' || state === 'spread') && !reduce && !drained)
        ? 1
        : 0;
    if (glow.x > 0.003 || glow.to) {
      rays.style.opacity = glow.x.toFixed(3);
      pour(dt);
    } else if (rays.style.opacity && rays.style.opacity !== '0') {
      rays.style.opacity = '0';
    }

    if (fly) {
      fly.vy += 2600 * dt;
      fly.x += fly.vx * dt;
      fly.y += fly.vy * dt;
      fly.th += fly.vth * dt;
      fly.ph += fly.vph * dt;
      flap.style.transform = `translateZ(calc(var(--bd) / 2)) translate3d(${fly.x}px,${fly.y}px,0) rotateZ(${fly.th * tear.dir}deg) rotateX(${fly.ph}deg)`;
      if (t - openedAt > 1.6) {
        fly = null;
        flap.className = 'flap';
      }
    }

    if (state === 'open' && !fall && !reduce && t - openedAt > 0.1) {
      fall = { y: 0, v: (1480 * PH) / 376 };
    }
    if (fall && fall.y < window.innerHeight) {
      fall.v += 2800 * dt;
      fall.y += fall.v * dt;
      P.rz.to = tear.dir * 8;
    }

    if (pack.style.visibility !== 'hidden') {
      const fy = fall ? fall.y : 0;
      pack.style.transform = `translate3d(${P.x.x}px,${P.y.x + fy}px,0) rotateX(${P.rx.x}deg) rotateY(${P.ry.x}deg) rotateZ(${P.rz.x}deg) scale3d(${1 + 0.03 * squeeze.x},${1 - 0.06 * squeeze.x},1)`;
      const lidStr = `translateZ(calc(var(--bd) / -2)) rotateX(${(90 + lidSpring.x).toFixed(2)}deg)`;
      if (lidStr !== lastLidStr) {
        lastLidStr = lidStr;
        lid.style.transform = lidStr;
      }
      if (!fall) {
        setPackProp('--gx', clamp(-P.ry.x * 0.12, -2, 3.5).toFixed(2));
        setPackProp('--gl', clamp(0.75 - P.ry.x * 0.01, 0.4, 1).toFixed(2));
        setPackProp('--gm', clamp(50 + P.ry.x * 1.2, 20, 80).toFixed(1));
        setPackProp('--gt', clamp(0.78 + P.rx.x * 0.012, 0.45, 1).toFixed(2));
        setPackProp('--sh', clamp(P.ry.x * 1.1 + P.rx.x * 0.8, -22, 22).toFixed(1));
        for (const el of pupils) el.style.transform = `translate(${eye.x.x.toFixed(2)}px,${eye.y.x.toFixed(2)}px)`;
      }
      if (fy > window.innerHeight) pack.style.visibility = 'hidden';
    }

    if (!fall) {
      anchor = { y: P.y.x, rz: P.rz.x, rx: P.rx.x, ry: P.ry.x, sq: squeeze.x };
      flow.style.transform = pack.style.transform;
    } else if (Math.abs(anchor.rz) + Math.abs(anchor.rx) + Math.abs(anchor.sq) > 0.01) {
      const k = Math.exp(-dt / 0.05);
      anchor.rz *= k;
      anchor.rx *= k;
      anchor.ry *= k;
      anchor.sq *= k;
      flow.style.transform = `translate3d(${P.x.x}px,${anchor.y}px,0) rotateX(${anchor.rx}deg) rotateY(${anchor.ry}deg) rotateZ(${anchor.rz}deg) scale3d(${1 + 0.03 * anchor.sq},${1 - 0.06 * anchor.sq},1)`;
    }

    const groundOp = (
      state === 'enter' || state === 'idle'
        ? clamp(1 - Math.abs(P.x.x) / 300, 0, 1)
        : fall
          ? clamp(1 - fall.y / 160, 0, 1)
          : 0
    ).toFixed(3);
    if (groundOp !== '0.000' || lastGroundOp !== '0.000') {
      ground.style.transform = `translate3d(${P.x.x}px,${PH / 2 + 34}px,0) scale(${1 - P.y.x / 300})`;
    }
    if (groundOp !== lastGroundOp) {
      lastGroundOp = groundOp;
      ground.style.opacity = groundOp;
    }

    if (state === 'open' && !spreadAt && reduce) {
      spreadAt = t;
      scene.classList.add('flat');
    }
    if (state === 'open' && !spreadAt && !reduce && cards.every((c) => c.phase === 'shot')) {
      const mouth = P.y.x + (fall ? fall.y : 0) + PH * (maxJagY / 100 - 0.5);
      const ch = PW * 1.232;
      if (cards.every((c) => c.p.y.x + ch * 0.36 < mouth)) unwind();
    }

    for (const c of cards) if (c.phase === 'orbit') stepOrbit(c);

    if (cards.length > 1) {
      [...cards].sort((a, b) => a.p.z.x - b.p.z.x).forEach((c, i) => (c.rank = i + 1));
    }

    const hot = pointer.in || pointer.tap ? aimed() : null;
    const tall = window.innerHeight > window.innerWidth * 1.15;
    pointer.tap = false;

    for (const c of cards) {
      const p = c.p;
      const since = t - openedAt;
      if (c.phase === 'in' && !reduce && since > c.i * 0.024 + 0.04) {
        c.phase = 'shot';
        p.s.to = 1;
        p.y.k = 0;
        p.y.c = 1.2;
        p.y.v = (-rand(1280, 1480) * PH) / 376;
      }

      if (c.phase === 'spread' && c.f) {
        if (c === hot) c.until = t + (pointer.touch ? 1.1 : 0);
        c.hover = c === hot || t < c.until || c.kb;
        if (c.kb && c !== hot) {
          c.hx = 0.5 + Math.sin(t * 1.7) * 0.22 * motion;
          c.hy = 0.5 + Math.cos(t * 1.3) * 0.16 * motion;
        }
        const f = c.f;
        const w = t * 0.8 + c.i * 1.9;
        const on = c.hover;
        if (on !== c.glad) {
          c.glad = on;
          c.el.classList.toggle('glad', on);
          if (on) audio.lift(c.slot);
        }
        if (motion && t > c.blinkAt) {
          c.blinkAt = t + rand(2.2, 5.5);
          blink(c.eyes, Math.random() < 0.25 ? 2 : 1);
        }
        p.x.to = f.x;
        p.s.to = f.s;
        p.y.to = f.y + (on ? -16 : Math.sin(w * 1.2) * 5 * motion);
        p.z.to = f.z + (on ? 110 : 0);
        p.rz.to = on ? f.rz * 0.3 : f.rz;
        p.rx.to = on ? (0.5 - c.hy) * 36 : Math.cos(w * 0.9) * 4 * motion;
        p.ry.to = on ? (c.hx - 0.5) * 40 : Math.sin(w) * 8 * motion;
      }

      const loose = c.phase === 'spread' || c.phase === 'orbit';
      const rx = loose ? p.rx.x - clamp(p.y.v * 0.006, -8, 8) : P.rx.x;
      const ry = loose ? p.ry.x + clamp(p.x.v * 0.008, -12, 12) : P.ry.x;
      c.el.style.transform = `translate3d(${p.x.x}px,${p.y.x}px,${p.z.x}px) rotateZ(${p.rz.x}deg) rotateX(${rx}deg) rotateY(${ry}deg) scale(${p.s.x})`;

      if (loose && c.f) c.up = c.hover || (c.up && p.z.x > c.f.z + 30);
      const nextZ = String(c.up ? 9 : c.phase === 'orbit' || tall ? c.rank : cards.length - c.i);
      if (c.lastZ !== nextZ) {
        c.lastZ = nextZ;
        c.el.style.zIndex = nextZ;
      }

      if (c.phase === 'spread') {
        const a = reduce ? 1 : clamp((t - c.landAt - 0.2) / 0.5, 0, 1);
        if (a && (!handheld || c.up || a < 1)) {
          const nx = clamp(ry / 24, -1, 1) * a;
          const ny = clamp(rx / 24, -1, 1) * a;
          const pxStr = (50 + nx * 50).toFixed(1);
          const pyStr = (50 - ny * 50).toFixed(1);
          const hypStr = Math.min(1, Math.hypot(nx, ny)).toFixed(3);
          const st = c.face.style;
          if (c.lastPx !== pxStr) {
            c.lastPx = pxStr;
            st.setProperty('--px', pxStr);
          }
          if (c.lastPy !== pyStr) {
            c.lastPy = pyStr;
            st.setProperty('--py', pyStr);
          }
          if (c.lastHyp !== hypStr) {
            c.lastHyp = hypStr;
            st.setProperty('--hyp', hypStr);
          }
        }
      }
    }

    if (state === 'open' && spreadAt && t > spreadAt + (reduce ? 0.1 : ORBIT + 0.3)) {
      state = 'spread';
      again.hidden = false;
      options?.onSpread?.();
      if (viaKey) again.focus();
    }

    // Confetti physics & rendering
    if (fxc) {
      if (fxUsed) {
        fxc.setTransform(1, 0, 0, 1, 0, 0);
        fxc.clearRect(0, 0, fx.width, fx.height);
        fxUsed = false;
      }
      if (bits.length) {
        const D = fx.width / window.innerWidth;
        const ox = window.innerWidth / 2;
        const oy = window.innerHeight * 0.4;
        const R = Math.PI / 180;

        bits = bits.filter((b) => {
          if (b.age === undefined || (b.age += dt) < 0) return true;
          if (b.inside) {
            b.ly! -= ((b.up! * dt) / PH) * 100;
            b.r! += b.spin! * dt;
            if (b.ly! > yAt(b.lx!)) return true;
            [b.x, b.y, b.z] = onStage(b.lx!, b.ly!, b.lz!);
            b.inside = false;
            b.age = 0;
            b.r0 = b.r;
            b.vx = Math.sin(b.a!) * b.sp!;
            b.vy = -Math.cos(b.a!) * b.sp!;
            b.vz = rand(0, 160);
          }
          b.z! += b.vz! * dt;
          b.vy! += 2600 * dt;
          b.vx! += (Math.sin(b.ph!) * b.slip! + b.glide!) * dt;
          const v = Math.hypot(b.vx!, b.vy!);
          const f = 1 / (1 + b.c! * Math.min(1, 0.06 + b.age / 0.45) * v * dt);
          const turn = 0.35 + v / 800;
          b.vx! *= f;
          b.vy! *= f;
          b.x! += b.vx! * dt;
          b.y! += b.vy! * dt;
          b.r! += b.spin! * turn * dt;
          b.ph! += 7 * turn * dt;
          if (b.y! >= window.innerHeight / 2 + 40) return false;
          const p = 1400 / (1400 - b.z!);
          const k = D * p * b.sc!;
          const cr = Math.cos(b.r! * R);
          const sr = Math.sin(b.r! * R);
          const cq = Math.cos((b.r! - b.r0!) * 0.7 * R);
          fxc.setTransform(
            k * cr,
            k * sr,
            -k * sr * cq,
            k * cr * cq,
            (ox + b.x! * p) * D,
            (oy + (window.innerHeight * 0.1 + b.y!) * p) * D
          );
          fxc.fillStyle = b.fill;
          fxc.fill(BIT[b.kind]);
          fxUsed = true;
          return true;
        });
      }
    }

    calm =
      (state === 'spread' && !bits.length && !cards.some((c) => c.up || t < c.landAt + 1)) ||
      (state === 'idle' && !drag && !tear.p.x);

    rafId = requestAnimationFrame(frame);
  }

  measure();
  enterPack(options?.initialSkin);
  rafId = requestAnimationFrame(frame);

  return {
    openAnother,
    setMuted(muted: boolean) {
      audio.setMuted(muted);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);

      hit.removeEventListener('pointerdown', onHitPointerDown);
      hit.removeEventListener('pointermove', onHitPointerMove);
      hit.removeEventListener('pointerup', letGo);
      hit.removeEventListener('pointercancel', letGo);
      hit.removeEventListener('lostpointercapture', letGo);
      hit.removeEventListener('click', onHitClick);

      window.removeEventListener('pointermove', trackPointer);
      window.removeEventListener('pointerdown', onWindowPointerDown);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      for (const type of wakeEvents) window.removeEventListener(type, audio.wake, true);

      for (const c of cards) c.el.remove();
      for (const s of plies) s.el.remove();
      rays.innerHTML = '';
      orb.innerHTML = '';
      audio.dispose();
    },
  };
}
