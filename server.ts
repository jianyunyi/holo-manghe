import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const PUBLIC_CONFIG_PATH = path.resolve(ROOT_DIR, 'public', 'config.json');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');

// Signing secret from environment with cryptographically strong in-memory fallback
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SUPER_GRIP_COST = 60;
const CRAFT_CARD_COST = 120;
const ATTEMPT_COOLDOWN_MS = 650;
const WIN_TOKEN_TTL_MS = 120_000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

type CardTier = 'common' | 'rare' | 'ultra' | 'secret';
type CharacterKey = 'blip' | 'cubit' | 'facet' | 'ringo' | 'nova';

interface ServerCardSpec {
  name: string;
  key: CharacterKey;
  type: string;
  no: string;
  tier: CardTier;
  label: string;
  mark: string;
  weight: number;
  isSecret?: boolean;
  isNew?: boolean;
  duplicateCoins?: number;
}

interface ServerConfig {
  physics: {
    enableSlip: boolean;
    slipThreshold: number;
    slipChance: number;
    pityMaxPowerAfter: number;
  };
  skins: Array<{ name: string; color: string }>;
  gacha: {
    cardsPerBoxMin: number;
    cardsPerBoxMax: number;
    pityUltraAfter: number;
    guaranteeRarePerBox: boolean;
    tierWeights: Record<CardTier, number>;
    duplicateCoins: Record<CardTier, number>;
  };
  cards: ServerCardSpec[];
}

interface CollectionEntry {
  count: number;
  firstObtainedAt: number;
}

interface CollectionState {
  boxesOpened: number;
  pityCounter: number;
  totalPulls: number;
  coins: number;
  totalCoinsEarned: number;
  entries: Record<string, CollectionEntry>;
}

interface PendingTicket {
  id: string;
  skinName: string;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

interface PlayerSession {
  id: string;
  createdAt: number;
  lastActiveAt: number;
  lastAttemptAt: number;
  missedStreak: number;
  superGripBoost: boolean;
  collection: CollectionState;
  tickets: Map<string, PendingTicket>;
}

const FALLBACK_CONFIG: ServerConfig = {
  physics: {
    enableSlip: true,
    slipThreshold: 0.24,
    slipChance: 0.5,
    pityMaxPowerAfter: 3,
  },
  skins: [
    { name: 'Cobalt', color: '#2b3ff0' },
    { name: 'Ember', color: '#f0542c' },
    { name: 'Matcha', color: '#2a9b68' },
    { name: 'Iris', color: '#7b4ff0' },
    { name: 'Rose', color: '#e63d86' },
  ],
  gacha: {
    cardsPerBoxMin: 3,
    cardsPerBoxMax: 5,
    pityUltraAfter: 3,
    guaranteeRarePerBox: true,
    tierWeights: { common: 55, rare: 30, ultra: 12, secret: 3 },
    duplicateCoins: { common: 15, rare: 45, ultra: 120, secret: 300 },
  },
  cards: [
    { name: 'Blip', key: 'blip', type: 'Spark', no: '014', tier: 'common', label: 'Common', mark: '●', weight: 1.1 },
    { name: 'Cubit', key: 'cubit', type: 'Block', no: '029', tier: 'common', label: 'Common', mark: '●', weight: 1.1 },
    { name: 'Facet', key: 'facet', type: 'Prism', no: '064', tier: 'rare', label: 'Rare', mark: '◆', weight: 1.0 },
    { name: 'Ringo', key: 'ringo', type: 'Orbit', no: '088', tier: 'rare', label: 'Rare', mark: '◆', weight: 1.0 },
    { name: 'Nova', key: 'nova', type: 'Radiant', no: '120', tier: 'ultra', label: 'Ultra rare', mark: '★', weight: 1.0 },
    {
      name: 'Eclipse Nova',
      key: 'nova',
      type: 'Eclipse',
      no: '121',
      tier: 'secret',
      label: 'SSR Hidden',
      mark: '✦✦',
      weight: 1.0,
      isSecret: true,
    },
  ],
};

let cachedConfig: ServerConfig = FALLBACK_CONFIG;
let cachedConfigMtime = 0;

const VALID_KEYS = new Set<CharacterKey>(['blip', 'cubit', 'facet', 'ringo', 'nova']);
const VALID_TIERS = new Set<CardTier>(['common', 'rare', 'ultra', 'secret']);

function loadAuthoritativeConfig(): ServerConfig {
  try {
    const stat = fs.statSync(PUBLIC_CONFIG_PATH);
    if (stat.mtimeMs === cachedConfigMtime) {
      return cachedConfig;
    }
    const raw = JSON.parse(fs.readFileSync(PUBLIC_CONFIG_PATH, 'utf-8')) as Record<string, unknown>;
    const rawPhys = (raw.physics ?? {}) as Record<string, unknown>;
    const rawGacha = (raw.gacha ?? {}) as Record<string, unknown>;
    const rawWeights = (rawGacha.tierWeights ?? {}) as Record<string, unknown>;
    const rawDup = (rawGacha.duplicateCoins ?? {}) as Record<string, unknown>;
    const rawSkins = Array.isArray(raw.skins) ? raw.skins : [];
    const rawCards = Array.isArray(raw.cards) ? raw.cards : [];

    const cards: ServerCardSpec[] = rawCards
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .filter(
        (c) =>
          typeof c.name === 'string' &&
          typeof c.key === 'string' &&
          VALID_KEYS.has(c.key as CharacterKey) &&
          typeof c.tier === 'string' &&
          VALID_TIERS.has(c.tier as CardTier)
      )
      .map((c, idx) => ({
        name: String(c.name).slice(0, 40),
        key: c.key as CharacterKey,
        type: typeof c.type === 'string' ? c.type.slice(0, 24) : 'Holo',
        no: typeof c.no === 'string' ? c.no.slice(0, 8) : String(idx + 1).padStart(3, '0'),
        tier: c.tier as CardTier,
        label:
          typeof c.label === 'string'
            ? c.label.slice(0, 24)
            : c.tier === 'secret'
              ? 'SSR Hidden'
              : c.tier === 'ultra'
                ? 'Ultra rare'
                : c.tier === 'rare'
                  ? 'Rare'
                  : 'Common',
        mark:
          typeof c.mark === 'string'
            ? c.mark.slice(0, 4)
            : c.tier === 'secret'
              ? '✦✦'
              : c.tier === 'ultra'
                ? '★'
                : c.tier === 'rare'
                  ? '◆'
                  : '●',
        weight: typeof c.weight === 'number' && c.weight > 0 ? c.weight : 1,
        isSecret: Boolean(c.isSecret || c.tier === 'secret'),
      }));

    const skins = rawSkins
      .filter(
        (s): s is { name: string; color: string } =>
          Boolean(s && typeof s === 'object' && typeof (s as Record<string, unknown>).name === 'string' && typeof (s as Record<string, unknown>).color === 'string')
      )
      .map((s) => ({ name: s.name.slice(0, 24), color: s.color.slice(0, 16) }));

    const maxCards = Math.max(
      1,
      Math.min(8, Math.round(Number(rawGacha.cardsPerBoxMax ?? rawGacha.cardsPerBox ?? FALLBACK_CONFIG.gacha.cardsPerBoxMax)))
    );
    const minCards = Math.max(
      1,
      Math.min(maxCards, Math.round(Number(rawGacha.cardsPerBoxMin ?? FALLBACK_CONFIG.gacha.cardsPerBoxMin)))
    );

    cachedConfig = {
      physics: {
        enableSlip: rawPhys.enableSlip !== undefined ? Boolean(rawPhys.enableSlip) : FALLBACK_CONFIG.physics.enableSlip,
        slipThreshold: clampNum(Number(rawPhys.slipThreshold ?? FALLBACK_CONFIG.physics.slipThreshold), 0, 1),
        slipChance: clampNum(Number(rawPhys.slipChance ?? FALLBACK_CONFIG.physics.slipChance), 0, 1),
        pityMaxPowerAfter: Math.max(1, Math.min(10, Math.round(Number(rawPhys.pityMaxPowerAfter ?? FALLBACK_CONFIG.physics.pityMaxPowerAfter)))),
      },
      skins: skins.length > 0 ? skins : FALLBACK_CONFIG.skins,
      gacha: {
        cardsPerBoxMin: minCards,
        cardsPerBoxMax: maxCards,
        pityUltraAfter: Math.max(1, Math.min(20, Math.round(Number(rawGacha.pityUltraAfter ?? FALLBACK_CONFIG.gacha.pityUltraAfter)))),
        guaranteeRarePerBox:
          rawGacha.guaranteeRarePerBox !== undefined
            ? Boolean(rawGacha.guaranteeRarePerBox)
            : FALLBACK_CONFIG.gacha.guaranteeRarePerBox,
        tierWeights: {
          common: Math.max(0, Number(rawWeights.common ?? FALLBACK_CONFIG.gacha.tierWeights.common)),
          rare: Math.max(0, Number(rawWeights.rare ?? FALLBACK_CONFIG.gacha.tierWeights.rare)),
          ultra: Math.max(0, Number(rawWeights.ultra ?? FALLBACK_CONFIG.gacha.tierWeights.ultra)),
          secret: Math.max(0, Number(rawWeights.secret ?? FALLBACK_CONFIG.gacha.tierWeights.secret)),
        },
        duplicateCoins: {
          common: Math.max(1, Math.round(Number(rawDup.common ?? FALLBACK_CONFIG.gacha.duplicateCoins.common))),
          rare: Math.max(1, Math.round(Number(rawDup.rare ?? FALLBACK_CONFIG.gacha.duplicateCoins.rare))),
          ultra: Math.max(1, Math.round(Number(rawDup.ultra ?? FALLBACK_CONFIG.gacha.duplicateCoins.ultra))),
          secret: Math.max(1, Math.round(Number(rawDup.secret ?? FALLBACK_CONFIG.gacha.duplicateCoins.secret))),
        },
      },
      cards: cards.length > 0 ? cards : FALLBACK_CONFIG.cards,
    };
    cachedConfigMtime = stat.mtimeMs;
    return cachedConfig;
  } catch {
    return FALLBACK_CONFIG;
  }
}

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function secureFloat(): number {
  // Cryptographically strong uniform float in [0, 1)
  return crypto.randomInt(0, 1_000_000) / 1_000_000;
}

function cardIdOf(card: Pick<ServerCardSpec, 'key' | 'no'>): string {
  return `${card.key}:${card.no}`;
}

function signPayload(payload: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedToken(token: string): string | null {
  if (typeof token !== 'string' || token.length < 16 || token.length > 512) return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return payload;
}

function createEmptyCollection(): CollectionState {
  return {
    boxesOpened: 0,
    pityCounter: 0,
    totalPulls: 0,
    coins: 0,
    totalCoinsEarned: 0,
    entries: {},
  };
}

const sessions = new Map<string, PlayerSession>();

function pruneSessions() {
  const now = Date.now();
  for (const [id, sess] of sessions) {
    if (now - sess.lastActiveAt > SESSION_TTL_MS) {
      sessions.delete(id);
      continue;
    }
    for (const [tid, ticket] of sess.tickets) {
      if (ticket.used || now > ticket.expiresAt + 60_000) {
        sess.tickets.delete(tid);
      }
    }
  }
}

function createSession(): { session: PlayerSession; token: string } {
  if (sessions.size > 5000) pruneSessions();
  const id = crypto.randomBytes(16).toString('base64url');
  const now = Date.now();
  const session: PlayerSession = {
    id,
    createdAt: now,
    lastActiveAt: now,
    lastAttemptAt: 0,
    missedStreak: 0,
    superGripBoost: false,
    collection: createEmptyCollection(),
    tickets: new Map(),
  };
  sessions.set(id, session);
  const token = signPayload(`s1:${id}`);
  return { session, token };
}

function getSessionFromAuthHeader(req: Request): PlayerSession | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const rawToken = auth.slice(7).trim();
  const payload = verifySignedToken(rawToken);
  if (!payload || !payload.startsWith('s1:')) return null;
  const sessionId = payload.slice(3);
  const session = sessions.get(sessionId);
  if (!session) return null;
  session.lastActiveAt = Date.now();
  return session;
}

function requireSession(req: Request, res: Response, next: NextFunction) {
  const session = getSessionFromAuthHeader(req);
  if (!session) {
    res.status(401).json({ error: 'Invalid or expired game session' });
    return;
  }
  (req as Request & { gameSession?: PlayerSession }).gameSession = session;
  next();
}

function pickWeightedSecure<T extends { weight?: number }>(pool: readonly T[]): T {
  const total = pool.reduce((sum, item) => sum + Math.max(0.01, item.weight ?? 1), 0);
  let r = secureFloat() * total;
  for (const item of pool) {
    r -= Math.max(0.01, item.weight ?? 1);
    if (r <= 0) return item;
  }
  return pool[pool.length - 1];
}

function pickTierSecure(
  weights: Record<CardTier, number>,
  available: Record<CardTier, boolean>
): CardTier {
  const opts: Array<{ tier: CardTier; w: number }> = [];
  for (const tier of ['common', 'rare', 'ultra', 'secret'] as const) {
    if (available[tier] && weights[tier] > 0) opts.push({ tier, w: weights[tier] });
  }
  if (!opts.length) return 'common';
  const total = opts.reduce((s, o) => s + o.w, 0);
  let r = secureFloat() * total;
  for (const o of opts) {
    r -= o.w;
    if (r <= 0) return o.tier;
  }
  return opts[opts.length - 1].tier;
}

function rollAuthoritativeCards(
  cfg: ServerConfig,
  prevCollection: CollectionState
): { cards: ServerCardSpec[]; nextCollection: CollectionState; coinsEarned: number } {
  const minCount = Math.max(1, cfg.gacha.cardsPerBoxMin);
  const maxCount = Math.max(minCount, cfg.gacha.cardsPerBoxMax);
  const count = minCount + crypto.randomInt(0, maxCount - minCount + 1);

  const byTier: Record<CardTier, ServerCardSpec[]> = {
    common: cfg.cards.filter((c) => c.tier === 'common'),
    rare: cfg.cards.filter((c) => c.tier === 'rare'),
    ultra: cfg.cards.filter((c) => c.tier === 'ultra'),
    secret: cfg.cards.filter((c) => c.tier === 'secret'),
  };
  const available: Record<CardTier, boolean> = {
    common: byTier.common.length > 0,
    rare: byTier.rare.length > 0,
    ultra: byTier.ultra.length > 0,
    secret: byTier.secret.length > 0,
  };

  const rolled: ServerCardSpec[] = [];
  const nextPityIfNoHigh = prevCollection.pityCounter + 1;
  const hitPityHigh = (available.ultra || available.secret) && nextPityIfNoHigh >= cfg.gacha.pityUltraAfter;

  for (let i = 0; i < count; i++) {
    let picked: ServerCardSpec;
    if (i === count - 1 && hitPityHigh && !rolled.some((c) => c.tier === 'ultra' || c.tier === 'secret')) {
      const secretChance =
        available.secret && available.ultra
          ? cfg.gacha.tierWeights.secret / Math.max(1, cfg.gacha.tierWeights.ultra + cfg.gacha.tierWeights.secret)
          : available.secret
            ? 1
            : 0;
      picked = secureFloat() < secretChance ? pickWeightedSecure(byTier.secret) : pickWeightedSecure(byTier.ultra);
    } else if (
      i === count - 1 &&
      cfg.gacha.guaranteeRarePerBox &&
      !rolled.some((c) => c.tier === 'rare' || c.tier === 'ultra' || c.tier === 'secret') &&
      (available.rare || available.ultra || available.secret)
    ) {
      const highPool = [...byTier.rare, ...byTier.ultra, ...byTier.secret];
      picked = pickWeightedSecure(highPool);
    } else {
      const tier = pickTierSecure(cfg.gacha.tierWeights, available);
      const pool = byTier[tier].length ? byTier[tier] : cfg.cards;
      picked = pickWeightedSecure(pool);
    }
    rolled.push({ ...picked });
  }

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
      const shardValue = Math.max(1, Math.round(cfg.gacha.duplicateCoins[card.tier] ?? 15));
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

  return { cards: rolled, nextCollection, coinsEarned };
}

function issueWinToken(session: PlayerSession, skinName: string): string {
  const ticketId = crypto.randomBytes(12).toString('base64url');
  const now = Date.now();
  const expiresAt = now + WIN_TOKEN_TTL_MS;
  session.tickets.set(ticketId, {
    id: ticketId,
    skinName,
    createdAt: now,
    expiresAt,
    used: false,
  });
  return signPayload(`w1:${session.id}:${ticketId}:${expiresAt}`);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'server-authoritative' });
  });

  // Initialize or restore an in-memory Bearer session for anti-tamper claw & gacha adjudication
  app.post('/api/session', (req, res) => {
    const cfg = loadAuthoritativeConfig();
    const existing = getSessionFromAuthHeader(req);
    if (existing) {
      const pityMax = cfg.physics.pityMaxPowerAfter;
      const superGripReady = existing.superGripBoost || existing.missedStreak >= pityMax;
      res.json({
        restored: true,
        serverAuthoritative: true,
        missedStreak: existing.missedStreak,
        pityMax,
        superGripReady,
        collection: existing.collection,
      });
      return;
    }

    const { session, token } = createSession();
    const pityMax = cfg.physics.pityMaxPowerAfter;
    res.json({
      token,
      restored: false,
      serverAuthoritative: true,
      missedStreak: session.missedStreak,
      pityMax,
      superGripReady: false,
      collection: session.collection,
    });
  });

  // Authoritative claw grip / slip / pity decision + one-time HMAC-signed win ticket issuance
  app.post('/api/claw/attempt', requireSession, (req, res) => {
    const session = (req as Request & { gameSession: PlayerSession }).gameSession;
    const cfg = loadAuthoritativeConfig();
    const now = Date.now();

    const body = (req.body ?? {}) as Record<string, unknown>;
    const hadContact = Boolean(body.hadContact);
    const edgePushed = Boolean(body.edgePushed);
    const gripQuality = clampNum(Number(body.gripQuality ?? 0), 0, 1);
    const rawSkin = typeof body.skinName === 'string' ? body.skinName.slice(0, 24) : '';
    const allowedSkin = cfg.skins.some((s) => s.name === rawSkin) ? rawSkin : cfg.skins[0]?.name ?? 'Cobalt';

    // Enforce per-session attempt cooldown across all attempt modes to prevent ticket farming
    if (now - session.lastAttemptAt < ATTEMPT_COOLDOWN_MS) {
      res.status(429).json({ error: 'Claw cycle in progress' });
      return;
    }

    const pityMax = cfg.physics.pityMaxPowerAfter;
    const superGripActive = session.superGripBoost || session.missedStreak >= pityMax;

    if (edgePushed) {
      // Edge-push knock-in must follow a recent drop attempt within the last 15s
      if (session.lastAttemptAt === 0 || now - session.lastAttemptAt > 15_000) {
        res.status(403).json({ error: 'No active drop window for edge-push claim' });
        return;
      }
      session.lastAttemptAt = now;
      session.missedStreak = 0;
      session.superGripBoost = false;
      const winToken = issueWinToken(session, allowedSkin);
      res.json({
        serverAuthoritative: true,
        approved: true,
        willSlip: false,
        slipRatio: 0,
        winToken,
        missedStreak: session.missedStreak,
        pityMax,
        superGripReady: false,
      });
      return;
    }
    session.lastAttemptAt = now;

    if (!hadContact) {
      session.missedStreak = Math.min(pityMax, session.missedStreak + 1);
      const nextSuper = session.superGripBoost || session.missedStreak >= pityMax;
      res.json({
        serverAuthoritative: true,
        approved: false,
        willSlip: false,
        slipRatio: 0,
        winToken: null,
        missedStreak: session.missedStreak,
        pityMax,
        superGripReady: nextSuper,
      });
      return;
    }

    // Server independently determines whether off-center torque causes a slip
    const willSlip =
      !superGripActive &&
      cfg.physics.enableSlip &&
      gripQuality < cfg.physics.slipThreshold &&
      secureFloat() < cfg.physics.slipChance;

    if (willSlip) {
      session.missedStreak = Math.min(pityMax, session.missedStreak + 1);
      const nextSuper = session.superGripBoost || session.missedStreak >= pityMax;
      res.json({
        serverAuthoritative: true,
        approved: false,
        willSlip: true,
        slipRatio: 0.22 + secureFloat() * 0.56,
        winToken: null,
        missedStreak: session.missedStreak,
        pityMax,
        superGripReady: nextSuper,
      });
      return;
    }

    // Server approves hold and issues a single-use HMAC-signed winToken bound to this session
    session.missedStreak = 0;
    session.superGripBoost = false;
    const winToken = issueWinToken(session, allowedSkin);
    res.json({
      serverAuthoritative: true,
      approved: true,
      willSlip: false,
      slipRatio: 0,
      winToken,
      missedStreak: session.missedStreak,
      pityMax,
      superGripReady: false,
    });
  });

  // Authoritative blind-box gacha roll — consumes one-time winToken so drop odds cannot be forged
  app.post('/api/gacha/open', requireSession, (req, res) => {
    const session = (req as Request & { gameSession: PlayerSession }).gameSession;
    const cfg = loadAuthoritativeConfig();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const winToken = typeof body.winToken === 'string' ? body.winToken : '';

    const payload = verifySignedToken(winToken);
    if (!payload || !payload.startsWith('w1:')) {
      res.status(403).json({ error: 'Invalid prize ticket signature' });
      return;
    }

    const parts = payload.split(':');
    if (parts.length !== 4) {
      res.status(403).json({ error: 'Malformed prize ticket' });
      return;
    }

    const [, tokenSessionId, ticketId, expStr] = parts;
    const exp = Number(expStr);
    if (tokenSessionId !== session.id || !Number.isFinite(exp) || Date.now() > exp) {
      res.status(403).json({ error: 'Prize ticket expired or session mismatch' });
      return;
    }

    const ticket = session.tickets.get(ticketId);
    if (!ticket || ticket.used) {
      res.status(409).json({ error: 'Prize ticket already claimed' });
      return;
    }

    // Atomically mark ticket consumed before rolling cards
    ticket.used = true;

    const { cards, nextCollection, coinsEarned } = rollAuthoritativeCards(cfg, session.collection);
    session.collection = nextCollection;
    const receiptId = ticketId.slice(0, 8).toUpperCase();

    res.json({
      verified: true,
      receiptId,
      skinName: ticket.skinName,
      cards,
      coinsEarned,
      collection: nextCollection,
    });
  });

  // Authoritative Holo Coin spending (MAX GRIP boost or crafting a missing card)
  app.post('/api/coins/spend', requireSession, (req, res) => {
    const session = (req as Request & { gameSession: PlayerSession }).gameSession;
    const cfg = loadAuthoritativeConfig();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = body.action;

    if (action === 'super_grip') {
      const pityMax = cfg.physics.pityMaxPowerAfter;
      if (session.superGripBoost || session.missedStreak >= pityMax) {
        res.status(400).json({ error: 'MAX GRIP is already charged' });
        return;
      }
      if (session.collection.coins < SUPER_GRIP_COST) {
        res.status(400).json({ error: 'Insufficient Holo Coins' });
        return;
      }
      session.collection = {
        ...session.collection,
        coins: session.collection.coins - SUPER_GRIP_COST,
      };
      session.superGripBoost = true;
      res.json({
        ok: true,
        superGripReady: true,
        collection: session.collection,
      });
      return;
    }

    if (action === 'craft_card') {
      if (session.collection.coins < CRAFT_CARD_COST) {
        res.status(400).json({ error: 'Insufficient Holo Coins' });
        return;
      }
      const locked = cfg.cards.filter((c) => !session.collection.entries[cardIdOf(c)]);
      if (locked.length === 0) {
        res.status(400).json({ error: 'All cards are already unlocked' });
        return;
      }
      const picked = locked[crypto.randomInt(0, locked.length)];
      const id = cardIdOf(picked);
      session.collection = {
        ...session.collection,
        coins: session.collection.coins - CRAFT_CARD_COST,
        totalPulls: session.collection.totalPulls + 1,
        entries: {
          ...session.collection.entries,
          [id]: {
            count: 1,
            firstObtainedAt: Date.now(),
          },
        },
      };
      res.json({
        ok: true,
        card: { ...picked, isNew: true },
        collection: session.collection,
      });
      return;
    }

    res.status(400).json({ error: 'Unsupported coin exchange action' });
  });

  app.post('/api/collection/reset', requireSession, (req, res) => {
    const session = (req as Request & { gameSession: PlayerSession }).gameSession;
    session.collection = createEmptyCollection();
    res.json({ ok: true, collection: session.collection });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR, { maxAge: '1h', index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[holo-claw] Server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('[holo-claw] Failed to start server:', err);
  process.exit(1);
});
