import {
  rollBlindBoxCards,
  saveCollectionState,
  spendCollectionCoins,
  unlockMissingCardWithCoins,
  type AppConfig,
  type CollectionState,
  type GachaCardSpec,
} from '../data/config';

export interface ServerSessionState {
  serverAuthoritative: boolean;
  missedStreak: number;
  pityMax: number;
  superGripReady: boolean;
  collection: CollectionState;
}

export interface ClawAttemptRequest {
  gripQuality: number;
  skinName: string;
  hadContact: boolean;
  edgePushed?: boolean;
}

export interface ClawAttemptDecision {
  serverAuthoritative: boolean;
  approved: boolean;
  willSlip: boolean;
  slipRatio: number;
  winToken: string | null;
  missedStreak: number;
  pityMax: number;
  superGripReady: boolean;
}

export interface GachaOpenResult {
  cards: GachaCardSpec[];
  coinsEarned: number;
  nextCollection: CollectionState;
  verified: boolean;
  receiptId: string | null;
}

// Keep session Bearer token strictly in JS memory (never written to localStorage/sessionStorage)
let sessionToken: string | null = null;
let backendAvailable = true;

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  return headers;
}

export function isServerAuthoritative(): boolean {
  return backendAvailable && sessionToken !== null;
}

export async function initGameSession(): Promise<ServerSessionState | null> {
  try {
    const res = await fetch('/api/session', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      backendAvailable = false;
      return null;
    }
    const data = (await res.json()) as {
      token?: string;
      serverAuthoritative?: boolean;
      missedStreak: number;
      pityMax: number;
      superGripReady: boolean;
      collection: CollectionState;
    };
    if (typeof data.token === 'string' && data.token.length > 0) {
      sessionToken = data.token;
    }
    backendAvailable = Boolean(data.serverAuthoritative && sessionToken);
    return {
      serverAuthoritative: backendAvailable,
      missedStreak: data.missedStreak ?? 0,
      pityMax: data.pityMax ?? 3,
      superGripReady: Boolean(data.superGripReady),
      collection: data.collection,
    };
  } catch {
    backendAvailable = false;
    return null;
  }
}

async function ensureSession(): Promise<boolean> {
  if (sessionToken) return true;
  if (!backendAvailable) return false;
  const init = await initGameSession();
  return Boolean(init?.serverAuthoritative && sessionToken);
}

/**
 * Requests server-authoritative claw grip/slip adjudication and mints a one-time HMAC winToken.
 * Returns null if running on a pure static host without backend API.
 */
export async function requestClawAttempt(
  payload: ClawAttemptRequest
): Promise<ClawAttemptDecision | null> {
  if (!(await ensureSession())) return null;
  try {
    const res = await fetch('/api/claw/attempt', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        gripQuality: payload.gripQuality,
        skinName: payload.skinName,
        hadContact: payload.hadContact,
        edgePushed: Boolean(payload.edgePushed),
      }),
    });

    if (res.status === 401) {
      sessionToken = null;
      if (!(await ensureSession())) return null;
      const retry = await fetch('/api/claw/attempt', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      if (!retry.ok) return null;
      return (await retry.json()) as ClawAttemptDecision;
    }

    if (!res.ok) return null;
    return (await res.json()) as ClawAttemptDecision;
  } catch {
    return null;
  }
}

/**
 * Redeems a one-time server-signed winToken to roll cards authoritatively on the server.
 * Falls back cleanly to local rolling only when no backend is reachable (static deployment).
 */
export async function openBlindBoxAuthoritative(
  winToken: string | null,
  config: AppConfig,
  localCollection: CollectionState
): Promise<GachaOpenResult> {
  if (winToken && (await ensureSession())) {
    try {
      const res = await fetch('/api/gacha/open', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ winToken }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          verified: boolean;
          receiptId: string;
          cards: GachaCardSpec[];
          coinsEarned: number;
          collection: CollectionState;
        };
        saveCollectionState(data.collection);
        return {
          cards: data.cards,
          coinsEarned: data.coinsEarned,
          nextCollection: data.collection,
          verified: Boolean(data.verified),
          receiptId: data.receiptId ?? null,
        };
      }
    } catch {
      // fall through to offline static fallback below
    }
  }

  const local = rollBlindBoxCards(config, localCollection);
  return {
    cards: local.cards,
    coinsEarned: local.coinsEarned,
    nextCollection: local.nextCollection,
    verified: false,
    receiptId: null,
  };
}

export async function buySuperGripAuthoritative(
  cost: number,
  localCollection: CollectionState
): Promise<{ ok: boolean; nextCollection: CollectionState } | null> {
  if (await ensureSession()) {
    try {
      const res = await fetch('/api/coins/spend', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'super_grip' }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok: boolean; collection: CollectionState };
        saveCollectionState(data.collection);
        return { ok: true, nextCollection: data.collection };
      }
      return null;
    } catch {
      // fall back if backend unreachable
    }
  }
  const next = spendCollectionCoins(localCollection, cost);
  return next ? { ok: true, nextCollection: next } : null;
}

export async function craftMissingCardAuthoritative(
  cost: number,
  config: AppConfig,
  localCollection: CollectionState
): Promise<{ card: GachaCardSpec; nextCollection: CollectionState } | null> {
  if (await ensureSession()) {
    try {
      const res = await fetch('/api/coins/spend', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'craft_card' }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok: boolean;
          card: GachaCardSpec;
          collection: CollectionState;
        };
        saveCollectionState(data.collection);
        return { card: data.card, nextCollection: data.collection };
      }
      return null;
    } catch {
      // fall back if backend unreachable
    }
  }
  return unlockMissingCardWithCoins(config, localCollection, cost);
}

export async function resetCollectionAuthoritative(): Promise<CollectionState | null> {
  if (!(await ensureSession())) return null;
  try {
    const res = await fetch('/api/collection/reset', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({}),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { collection: CollectionState };
    saveCollectionState(data.collection);
    return data.collection;
  } catch {
    return null;
  }
}
