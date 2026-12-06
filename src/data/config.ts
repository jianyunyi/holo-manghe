import { CARD_DATA, PACK_SKINS, type CardSpec, type CardTier, type CharacterKey, type PackSkin } from './art';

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
  pityMaxPowerAfter: number;
  edgePushStrength: number;
}

export interface GachaTierWeights {
  common: number;
  rare: number;
  ultra: number;
  secret: number;
}

export interface DuplicateCoinMap {
  common: number;
  rare: number;
  ultra: number;
  secret: number;
}

export interface GachaConfig {
  cardsPerBox: number;
  cardsPerBoxMin: number;
  cardsPerBoxMax: number;
  pityUltraAfter: number;
  guaranteeRarePerBox: boolean;
  tierWeights: GachaTierWeights;
  duplicateCoins: DuplicateCoinMap;
}

export interface GachaCardSpec extends CardSpec {
  weight?: number;
  isSecret?: boolean;
  isNew?: boolean;
  duplicateCoins?: number;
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
  coins: number;
  totalCoinsEarned: number;
  entries: Record<string, CollectionEntry>;
}

const COLLECTION_KEY = 'holo-collection-v1';

const DEFAULT_SECRET_CARD: GachaCardSpec = {
  name: 'Eclipse Nova',
  key: 'nova',
  type: 'Eclipse',
  no: '121',
  tier: 'secret',
  label: 'SSR Hidden',
  mark: '✦✦',
  weight: 1,
  isSecret: true,
};

export const DEFAULT_CONFIG: AppConfig = {
  cabinet: {
    brand: 'holo',
    marqueeTitle: 'BLIND BOX CLAW',
    marqueeSubtitle: 'SERIES 01 ★ 3–5 CARDS + SSR HIDDEN',
    sideSubtitle: 'BLIND BOX ARCADE  ·  SERIES 01',
    modelCode: 'MODEL HC-01',
    posterTitle: 'COLLECT ALL 5 + SSR HIDDEN',
    posterFooter: 'TOKYO BOUTIQUE EDITION  ·  FREE PLAY ★',
  },
  physics: {
    gravity: -14.5,
    boxMass: 0.48,
    clawSpeed: 1.65,
    enableSlip: true,
    slipThreshold: 0.24,
    slipChance: 0.5,
    pityMaxPowerAfter: 3,
    edgePushStrength: 1.0,
  },
  skins: PACK_SKINS.map((s) => [s[0], s[1]] as PackSkin),
  gacha: {
    cardsPerBox: 5,
    cardsPerBoxMin: 3,
    cardsPerBoxMax: 5,
    pityUltraAfter: 3,
    guaranteeRarePerBox: true,
    tierWeights: {
      common: 55,
      rare: 30,
      ultra: 12,
      secret: 3,
    },
    duplicateCoins: {
      common: 15,
      rare: 45,
      ultra: 120,
      secret: 300,
    },
  },
  cards: [...CARD_DATA.map((c) => ({ ...c, weight: 1 })), DEFAULT_SECRET_CARD],
};

const VALID_CHAR_KEYS = new Set<Exclude<CharacterKey, 'sparkle'>>([
  'blip',
  'cubit',
  'facet',
  'ringo',
  'nova',
]);

const VALID_TIERS = new Set<CardTier>(['common', 'rare', 'ultra', 'secret']);

/** Loads external /config.json with safe schema merging so editing JSON hot-customizes the app */
export async function loadAppConfig(): Promise<AppConfig> {
  try {
    const res = await fetch('/config.json', { cache: 'no-cache' });
    if (!res.ok) return DEFAULT_CONFIG;
    const raw = (await res.json()) as Partial<{
      cabinet: Partial<CabinetBrandingConfig>;
      physics: Partial<ClawPhysicsConfig>;
      skins: Array<{ name?: string; color?: string }>;
      gacha: Partial<GachaConfig> & {
        tierWeights?: Partial<GachaTierWeights>;
        duplicateCoins?: Partial<DuplicateCoinMap>;
      };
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
                typeof c?.tier === 'string' &&
                VALID_TIERS.has(c.tier as CardTier)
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
                  : c.tier === 'secret'
                    ? 'SSR Hidden'
                    : c.tier === 'ultra'
                      ? 'Ultra rare'
                      : c.tier === 'rare'
                        ? 'Rare'
                        : 'Common',
              mark:
                typeof c.mark === 'string'
                  ? c.mark
                  : c.tier === 'secret'
                    ? '✦✦'
                    : c.tier === 'ultra'
                      ? '★'
                      : c.tier === 'rare'
                        ? '◆'
                        : '●',
              weight: typeof c.weight === 'number' && c.weight > 0 ? c.weight : 1,
              isSecret: Boolean(c.isSecret || c.tier === 'secret'),
            }))
        : DEFAULT_CONFIG.cards;

    const rawMax = Number(raw.gacha?.cardsPerBoxMax ?? raw.gacha?.cardsPerBox ?? DEFAULT_CONFIG.gacha.cardsPerBoxMax);
    const cardsPerBoxMax = Math.max(1, Math.min(8, Number.isFinite(rawMax) ? Math.round(rawMax) : 5));
    const rawMin = Number(
      raw.gacha?.cardsPerBoxMin ??
        (raw.gacha?.cardsPerBox !== undefined ? raw.gacha.cardsPerBox : DEFAULT_CONFIG.gacha.cardsPerBoxMin)
    );
    const cardsPerBoxMin = Math.max(1, Math.min(cardsPerBoxMax, Number.isFinite(rawMin) ? Math.round(rawMin) : 3));

    return {
      cabinet: { ...DEFAULT_CONFIG.cabinet, ...(raw.cabinet ?? {}) },
      physics: {
        ...DEFAULT_CONFIG.physics,
        ...(raw.physics ?? {}),
        pityMaxPowerAfter: Math.max(
          1,
          Math.min(10, Math.round(Number(raw.physics?.pityMaxPowerAfter ?? DEFAULT_CONFIG.physics.pityMaxPowerAfter)))
        ),
        edgePushStrength: Math.max(
          0.3,
          Math.min(2.2, Number(raw.physics?.edgePushStrength ?? DEFAULT_CONFIG.physics.edgePushStrength))
        ),
      },
      skins: skins.length ? skins : DEFAULT_CONFIG.skins,
      gacha: {
        ...DEFAULT_CONFIG.gacha,
        ...(raw.gacha ?? {}),
        cardsPerBox: cardsPerBoxMax,
        cardsPerBoxMin,
        cardsPerBoxMax,
        pityUltraAfter: Math.max(1, Number(raw.gacha?.pityUltraAfter ?? DEFAULT_CONFIG.gacha.pityUltraAfter)),
        tierWeights: {
          ...DEFAULT_CONFIG.gacha.tierWeights,
          ...(raw.gacha?.tierWeights ?? {}),
        },
        duplicateCoins: {
          ...DEFAULT_CONFIG.gacha.duplicateCoins,
          ...(raw.gacha?.duplicateCoins ?? {}),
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
      return { boxesOpened: 0, pityCounter: 0, totalPulls: 0, coins: 0, totalCoinsEarned: 0, entries: {} };
    }
    const parsed = JSON.parse(raw) as Partial<CollectionState>;
    return {
      boxesOpened: Number.isFinite(parsed.boxesOpened) ? Number(parsed.boxesOpened) : 0,
      pityCounter: Number.isFinite(parsed.pityCounter) ? Number(parsed.pityCounter) : 0,
      totalPulls: Number.isFinite(parsed.totalPulls) ? Number(parsed.totalPulls) : 0,
      coins: Number.isFinite(parsed.coins) ? Math.max(0, Number(parsed.coins)) : 0,
      totalCoinsEarned: Number.isFinite(parsed.totalCoinsEarned) ? Math.max(0, Number(parsed.totalCoinsEarned)) : 0,
      entries: parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {},
    };
  } catch {
    return { boxesOpened: 0, pityCounter: 0, totalPulls: 0, coins: 0, totalCoinsEarned: 0, entries: {} };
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
  const empty: CollectionState = {
    boxesOpened: 0,
    pityCounter: 0,
    totalPulls: 0,
    coins: 0,
    totalCoinsEarned: 0,
    entries: {},
  };
  saveCollectionState(empty);
  return empty;
}

export function spendCollectionCoins(prev: CollectionState, cost: number): CollectionState | null {
  if (cost <= 0 || prev.coins < cost) return null;
  const next: CollectionState = {
    ...prev,
    coins: prev.coins - cost,
  };
  saveCollectionState(next);
  return next;
}

/** Spends Holo Coins to craft & unlock one random undiscovered card from the active card pool */
export function unlockMissingCardWithCoins(
  config: AppConfig,
  prev: CollectionState,
  cost: number
): { card: GachaCardSpec; nextCollection: CollectionState } | null {
  if (cost <= 0 || prev.coins < cost) return null;
  const locked = config.cards.filter((c) => !prev.entries[cardIdOf(c)]);
  if (locked.length === 0) return null;
  const picked = locked[Math.floor(Math.random() * locked.length)];
  const id = cardIdOf(picked);
  const nextCollection: CollectionState = {
    ...prev,
    coins: prev.coins - cost,
    totalPulls: prev.totalPulls + 1,
    entries: {
      ...prev.entries,
      [id]: {
        count: 1,
        firstObtainedAt: Date.now(),
      },
    },
  };
  saveCollectionState(nextCollection);
  return { card: { ...picked, isNew: true }, nextCollection };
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

function pickTier(
  weights: GachaTierWeights,
  available: { common: boolean; rare: boolean; ultra: boolean; secret: boolean }
): CardTier {
  const opts: Array<{ tier: CardTier; w: number }> = [];
  if (available.common && weights.common > 0) opts.push({ tier: 'common', w: weights.common });
  if (available.rare && weights.rare > 0) opts.push({ tier: 'rare', w: weights.rare });
  if (available.ultra && weights.ultra > 0) opts.push({ tier: 'ultra', w: weights.ultra });
  if (available.secret && weights.secret > 0) opts.push({ tier: 'secret', w: weights.secret });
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
 * Rolls a configurable variable-size (e.g. 3–5 cards) probability-weighted gacha hand for one blind box,
 * supporting low-probability SSR Hidden drops, guaranteed Rare+ slot, Ultra/SSR pity threshold,
 * and automatic duplicate-to-Holo-Coins conversion!
 */
export function rollBlindBoxCards(
  config: AppConfig,
  prevCollection: CollectionState
): { cards: GachaCardSpec[]; nextCollection: CollectionState; coinsEarned: number } {
  const minCount = Math.max(1, config.gacha.cardsPerBoxMin);
  const maxCount = Math.max(minCount, config.gacha.cardsPerBoxMax);
  const count = minCount + Math.floor(Math.random() * (maxCount - minCount + 1));

  const byTier: Record<CardTier, GachaCardSpec[]> = {
    common: config.cards.filter((c) => c.tier === 'common'),
    rare: config.cards.filter((c) => c.tier === 'rare'),
    ultra: config.cards.filter((c) => c.tier === 'ultra'),
    secret: config.cards.filter((c) => c.tier === 'secret'),
  };
  const available = {
    common: byTier.common.length > 0,
    rare: byTier.rare.length > 0,
    ultra: byTier.ultra.length > 0,
    secret: byTier.secret.length > 0,
  };

  const rolled: GachaCardSpec[] = [];
  const nextPityIfNoHigh = prevCollection.pityCounter + 1;
  const hitPityHigh = (available.ultra || available.secret) && nextPityIfNoHigh >= config.gacha.pityUltraAfter;

  for (let i = 0; i < count; i++) {
    let picked: GachaCardSpec;
    if (i === count - 1 && hitPityHigh && !rolled.some((c) => c.tier === 'ultra' || c.tier === 'secret')) {
      // Pity slot guarantees Ultra Rare, with a weighted chance to upgrade into SSR Hidden!
      const secretChance =
        available.secret && available.ultra
          ? config.gacha.tierWeights.secret / Math.max(1, config.gacha.tierWeights.ultra + config.gacha.tierWeights.secret)
          : available.secret
            ? 1
            : 0;
      picked = Math.random() < secretChance ? pickWeighted(byTier.secret) : pickWeighted(byTier.ultra);
    } else if (
      i === count - 1 &&
      config.gacha.guaranteeRarePerBox &&
      !rolled.some((c) => c.tier === 'rare' || c.tier === 'ultra' || c.tier === 'secret') &&
      (available.rare || available.ultra || available.secret)
    ) {
      const highPool = [...byTier.rare, ...byTier.ultra, ...byTier.secret];
      picked = pickWeighted(highPool);
    } else {
      const tier = pickTier(config.gacha.tierWeights, available);
      const pool = byTier[tier].length ? byTier[tier] : config.cards;
      picked = pickWeighted(pool);
    }
    rolled.push({ ...picked });
  }

  // Sort common -> rare -> ultra -> secret so the climactic last-revealed card in the fan feels electric
  const tierRank: Record<CardTier, number> = { common: 0, rare: 1, ultra: 2, secret: 3 };
  rolled.sort((a, b) => tierRank[a.tier] - tierRank[b.tier]);

  const now = Date.now();
  const nextEntries: Record<string, CollectionEntry> = { ...prevCollection.entries };
  const seenInThisBox = new Set<string>();
  let coinsEarned = 0;

  for (const card of rolled) {
    const id = cardIdOf(card);
    const existedBefore = Boolean(prevCollection.entries[id]);
    const isDuplicate = existedBefore || seenInThisBox.has(id);
    card.isNew = !isDuplicate;
    seenInThisBox.add(id);

    if (isDuplicate) {
      const shardValue = Math.max(1, Math.round(config.gacha.duplicateCoins[card.tier] ?? 15));
      card.duplicateCoins = shardValue;
      coinsEarned += shardValue;
    }

    const prev = nextEntries[id];
    nextEntries[id] = {
      count: (prev?.count ?? 0) + 1,
      firstObtainedAt: prev?.firstObtainedAt ?? now,
    };
  }

  const pulledHigh = rolled.some((c) => c.tier === 'ultra' || c.tier === 'secret');
  const nextCollection: CollectionState = {
    boxesOpened: prevCollection.boxesOpened + 1,
    pityCounter: pulledHigh ? 0 : prevCollection.pityCounter + 1,
    totalPulls: prevCollection.totalPulls + rolled.length,
    coins: prevCollection.coins + coinsEarned,
    totalCoinsEarned: prevCollection.totalCoinsEarned + coinsEarned,
    entries: nextEntries,
  };

  saveCollectionState(nextCollection);
  return { cards: rolled, nextCollection, coinsEarned };
}
