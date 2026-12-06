import { CARD_DATA, PACK_SKINS, type CardSpec, type CharacterKey, type PackSkin } from './art';

export interface CabinetBrandingConfig {
  brand: string;
  marqueeTitle: string;
  marqueeSubtitle: string;
  sideSubtitle: string;
  modelCode: string;
  posterTitle: string;
  posterFooter: string;
}

export interface ClawPhysicsConfig {
  gravity: number;
  boxMass: number;
  clawSpeed: number;
  enableSlip: boolean;
  slipThreshold: number;
  slipChance: number;
}

export interface GachaTierWeights {
  common: number;
  rare: number;
  ultra: number;
}

export interface GachaConfig {
  cardsPerBox: number;
  pityUltraAfter: number;
  guaranteeRarePerBox: boolean;
  tierWeights: GachaTierWeights;
}

export interface GachaCardSpec extends CardSpec {
  weight?: number;
  isNew?: boolean;
}

export interface AppConfig {
  cabinet: CabinetBrandingConfig;
  physics: ClawPhysicsConfig;
  skins: PackSkin[];
  gacha: GachaConfig;
  cards: GachaCardSpec[];
}

export interface CollectionEntry {
  count: number;
  firstObtainedAt: number;
}

export interface CollectionState {
  boxesOpened: number;
  pityCounter: number;
  totalPulls: number;
  entries: Record<string, CollectionEntry>;
}

const COLLECTION_KEY = 'holo-collection-v1';

export const DEFAULT_CONFIG: AppConfig = {
  cabinet: {
    brand: 'holo',
    marqueeTitle: 'BLIND BOX CLAW',
    marqueeSubtitle: 'SERIES 01 ★ 5 HOLO CARDS INSIDE',
    sideSubtitle: 'BLIND BOX ARCADE  ·  SERIES 01',
    modelCode: 'MODEL HC-01',
    posterTitle: 'COLLECT ALL 5 HOLO CHARACTERS',
    posterFooter: 'TOKYO BOUTIQUE EDITION  ·  FREE PLAY ★',
  },
  physics: {
    gravity: -14.5,
    boxMass: 0.48,
    clawSpeed: 1.65,
    enableSlip: true,
    slipThreshold: 0.24,
    slipChance: 0.5,
  },
  skins: PACK_SKINS.map((s) => [s[0], s[1]] as PackSkin),
  gacha: {
    cardsPerBox: 5,
    pityUltraAfter: 3,
    guaranteeRarePerBox: true,
    tierWeights: {
      common: 58,
      rare: 32,
      ultra: 10,
    },
  },
  cards: CARD_DATA.map((c) => ({ ...c, weight: 1 })),
};

const VALID_CHAR_KEYS = new Set<Exclude<CharacterKey, 'sparkle'>>([
  'blip',
  'cubit',
  'facet',
  'ringo',
  'nova',
]);

/** Loads external /config.json with safe schema merging so editing JSON hot-customizes the app */
export async function loadAppConfig(): Promise<AppConfig> {
  try {
    const res = await fetch('/config.json', { cache: 'no-cache' });
    if (!res.ok) return DEFAULT_CONFIG;
    const raw = (await res.json()) as Partial<{
      cabinet: Partial<CabinetBrandingConfig>;
      physics: Partial<ClawPhysicsConfig>;
      skins: Array<{ name?: string; color?: string }>;
      gacha: Partial<GachaConfig> & { tierWeights?: Partial<GachaTierWeights> };
      cards: Array<Partial<GachaCardSpec>>;
    }>;

    const skins: PackSkin[] =
      Array.isArray(raw.skins) && raw.skins.length > 0
        ? raw.skins
            .filter((s) => typeof s?.name === 'string' && typeof s?.color === 'string')
            .map((s) => [s.name as string, s.color as string] as PackSkin)
        : DEFAULT_CONFIG.skins;

    const cards: GachaCardSpec[] =
      Array.isArray(raw.cards) && raw.cards.length > 0
        ? raw.cards
            .filter(
              (c): c is GachaCardSpec =>
                typeof c?.name === 'string' &&
                typeof c?.key === 'string' &&
                VALID_CHAR_KEYS.has(c.key as Exclude<CharacterKey, 'sparkle'>) &&
                (c.tier === 'common' || c.tier === 'rare' || c.tier === 'ultra')
            )
            .map((c, idx) => ({
              name: c.name,
              key: c.key,
              type: typeof c.type === 'string' ? c.type : 'Holo',
              no: typeof c.no === 'string' ? c.no : String(idx + 1).padStart(3, '0'),
              tier: c.tier,
              label:
                typeof c.label === 'string'
                  ? c.label
                  : c.tier === 'ultra'
                    ? 'Ultra rare'
                    : c.tier === 'rare'
                      ? 'Rare'
                      : 'Common',
              mark: typeof c.mark === 'string' ? c.mark : c.tier === 'ultra' ? '★' : c.tier === 'rare' ? '◆' : '●',
              weight: typeof c.weight === 'number' && c.weight > 0 ? c.weight : 1,
            }))
        : DEFAULT_CONFIG.cards;

    return {
      cabinet: { ...DEFAULT_CONFIG.cabinet, ...(raw.cabinet ?? {}) },
      physics: { ...DEFAULT_CONFIG.physics, ...(raw.physics ?? {}) },
      skins: skins.length ? skins : DEFAULT_CONFIG.skins,
      gacha: {
        ...DEFAULT_CONFIG.gacha,
        ...(raw.gacha ?? {}),
        cardsPerBox: Math.max(1, Math.min(8, Number(raw.gacha?.cardsPerBox ?? DEFAULT_CONFIG.gacha.cardsPerBox))),
        pityUltraAfter: Math.max(1, Number(raw.gacha?.pityUltraAfter ?? DEFAULT_CONFIG.gacha.pityUltraAfter)),
        tierWeights: {
          ...DEFAULT_CONFIG.gacha.tierWeights,
          ...(raw.gacha?.tierWeights ?? {}),
        },
      },
      cards: cards.length ? cards : DEFAULT_CONFIG.cards,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function cardIdOf(card: Pick<CardSpec, 'key' | 'no'>): string {
  return `${card.key}:${card.no}`;
}

export function loadCollectionState(): CollectionState {
  try {
    const raw = window.localStorage.getItem(COLLECTION_KEY);
    if (!raw) {
      return { boxesOpened: 0, pityCounter: 0, totalPulls: 0, entries: {} };
    }
    const parsed = JSON.parse(raw) as Partial<CollectionState>;
    return {
      boxesOpened: Number.isFinite(parsed.boxesOpened) ? Number(parsed.boxesOpened) : 0,
      pityCounter: Number.isFinite(parsed.pityCounter) ? Number(parsed.pityCounter) : 0,
      totalPulls: Number.isFinite(parsed.totalPulls) ? Number(parsed.totalPulls) : 0,
      entries: parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {},
    };
  } catch {
    return { boxesOpened: 0, pityCounter: 0, totalPulls: 0, entries: {} };
  }
}

export function saveCollectionState(state: CollectionState): void {
  try {
    window.localStorage.setItem(COLLECTION_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function resetCollectionState(): CollectionState {
  const empty: CollectionState = { boxesOpened: 0, pityCounter: 0, totalPulls: 0, entries: {} };
  saveCollectionState(empty);
  return empty;
}

function pickWeighted<T extends { weight?: number }>(pool: readonly T[]): T {
  const total = pool.reduce((sum, item) => sum + Math.max(0.01, item.weight ?? 1), 0);
  let r = Math.random() * total;
  for (const item of pool) {
    r -= Math.max(0.01, item.weight ?? 1);
    if (r <= 0) return item;
  }
  return pool[pool.length - 1];
}

function pickTier(weights: GachaTierWeights, available: { common: boolean; rare: boolean; ultra: boolean }): CardSpec['tier'] {
  const opts: Array<{ tier: CardSpec['tier']; w: number }> = [];
  if (available.common && weights.common > 0) opts.push({ tier: 'common', w: weights.common });
  if (available.rare && weights.rare > 0) opts.push({ tier: 'rare', w: weights.rare });
  if (available.ultra && weights.ultra > 0) opts.push({ tier: 'ultra', w: weights.ultra });
  if (!opts.length) return 'common';
  const total = opts.reduce((s, o) => s + o.w, 0);
  let r = Math.random() * total;
  for (const o of opts) {
    r -= o.w;
    if (r <= 0) return o.tier;
  }
  return opts[opts.length - 1].tier;
}

/**
 * Rolls a real probability-weighted gacha hand for one blind box,
 * enforcing guaranteed Rare+ slot and Ultra Rare pity threshold,
 * and returns the rolled cards (tagged with `isNew`) + updated collection state.
 */
export function rollBlindBoxCards(
  config: AppConfig,
  prevCollection: CollectionState
): { cards: GachaCardSpec[]; nextCollection: CollectionState } {
  const count = Math.max(1, config.gacha.cardsPerBox);
  const byTier = {
    common: config.cards.filter((c) => c.tier === 'common'),
    rare: config.cards.filter((c) => c.tier === 'rare'),
    ultra: config.cards.filter((c) => c.tier === 'ultra'),
  };
  const available = {
    common: byTier.common.length > 0,
    rare: byTier.rare.length > 0,
    ultra: byTier.ultra.length > 0,
  };

  const rolled: GachaCardSpec[] = [];
  const nextPityIfNoUltra = prevCollection.pityCounter + 1;
  const hitPityUltra = available.ultra && nextPityIfNoUltra >= config.gacha.pityUltraAfter;

  for (let i = 0; i < count; i++) {
    let picked: GachaCardSpec;
    if (i === count - 1 && hitPityUltra && !rolled.some((c) => c.tier === 'ultra')) {
      picked = pickWeighted(byTier.ultra);
    } else if (
      i === count - 1 &&
      config.gacha.guaranteeRarePerBox &&
      !rolled.some((c) => c.tier === 'rare' || c.tier === 'ultra') &&
      (available.rare || available.ultra)
    ) {
      const rareOrUltra = [...byTier.rare, ...byTier.ultra];
      picked = pickWeighted(rareOrUltra);
    } else {
      const tier = pickTier(config.gacha.tierWeights, available);
      const pool = byTier[tier].length ? byTier[tier] : config.cards;
      picked = pickWeighted(pool);
    }
    rolled.push({ ...picked });
  }

  // Sort common -> rare -> ultra so the climactic last-revealed card in the fan feels exciting
  const tierRank: Record<CardSpec['tier'], number> = { common: 0, rare: 1, ultra: 2 };
  rolled.sort((a, b) => tierRank[a.tier] - tierRank[b.tier]);

  const now = Date.now();
  const nextEntries: Record<string, CollectionEntry> = { ...prevCollection.entries };
  const seenInThisBox = new Set<string>();

  for (const card of rolled) {
    const id = cardIdOf(card);
    const existedBefore = Boolean(prevCollection.entries[id]);
    card.isNew = !existedBefore && !seenInThisBox.has(id);
    seenInThisBox.add(id);

    const prev = nextEntries[id];
    nextEntries[id] = {
      count: (prev?.count ?? 0) + 1,
      firstObtainedAt: prev?.firstObtainedAt ?? now,
    };
  }

  const pulledUltra = rolled.some((c) => c.tier === 'ultra');
  const nextCollection: CollectionState = {
    boxesOpened: prevCollection.boxesOpened + 1,
    pityCounter: pulledUltra ? 0 : prevCollection.pityCounter + 1,
    totalPulls: prevCollection.totalPulls + rolled.length,
    entries: nextEntries,
  };

  saveCollectionState(nextCollection);
  return { cards: rolled, nextCollection };
}
