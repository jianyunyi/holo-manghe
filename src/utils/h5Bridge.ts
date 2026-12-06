export type HostRuntime = 'wechat' | 'douyin' | 'mobile-web' | 'desktop-web';

interface WeixinBridgeLike {
  invoke?: (api: string, params: Record<string, unknown>, cb?: () => void) => void;
}

interface MiniProgramBridgeLike {
  miniProgram?: {
    postMessage?: (payload: { data: Record<string, unknown> }) => void;
  };
}

interface HostWindow extends Window {
  WeixinJSBridge?: WeixinBridgeLike;
  wx?: MiniProgramBridgeLike;
  tt?: MiniProgramBridgeLike;
}

export function detectHostRuntime(): HostRuntime {
  if (typeof navigator === 'undefined') return 'desktop-web';
  const ua = navigator.userAgent || '';
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/aweme|BytedanceWebview|ToutiaoMicroApp|ByteLocale|Douyin/i.test(ua)) return 'douyin';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return 'mobile-web';
  return 'desktop-web';
}

/**
 * Installs multi-container Web Audio wake listeners tailored for WeChat WebView
 * (`WeixinJSBridgeReady`), Douyin / Toutiao WebView (`ToutiaoJSBridgeReady`),
 * Alipay, page visibility restoration, and first touch/pointer gestures.
 */
export function installH5AudioWake(wake: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  const win = window as HostWindow;

  const safeWake = () => {
    try {
      wake();
    } catch {
      // ignore non-critical audio wake errors
    }
  };

  const onWeixinReady = () => {
    // Calling getNetworkType inside WeixinJSBridgeReady unlocks Web Audio on iOS WeChat
    if (win.WeixinJSBridge && typeof win.WeixinJSBridge.invoke === 'function') {
      try {
        win.WeixinJSBridge.invoke('getNetworkType', {}, safeWake);
      } catch {
        safeWake();
      }
    } else {
      safeWake();
    }
  };

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      safeWake();
    }
  };

  // If WeixinJSBridge is already injected before mount, trigger immediately
  if (win.WeixinJSBridge && typeof win.WeixinJSBridge.invoke === 'function') {
    onWeixinReady();
  }

  document.addEventListener('WeixinJSBridgeReady', onWeixinReady, false);
  document.addEventListener('ToutiaoJSBridgeReady', safeWake, false);
  document.addEventListener('AlipayJSBridgeReady', safeWake, false);
  document.addEventListener('visibilitychange', onVisibility, false);
  window.addEventListener('pageshow', safeWake, false);

  const gestureEvents = ['touchstart', 'pointerdown', 'click', 'keydown'] as const;
  for (const ev of gestureEvents) {
    window.addEventListener(ev, safeWake, { capture: true, passive: true });
  }

  return () => {
    document.removeEventListener('WeixinJSBridgeReady', onWeixinReady, false);
    document.removeEventListener('ToutiaoJSBridgeReady', safeWake, false);
    document.removeEventListener('AlipayJSBridgeReady', safeWake, false);
    document.removeEventListener('visibilitychange', onVisibility, false);
    window.removeEventListener('pageshow', safeWake, false);
    for (const ev of gestureEvents) {
      window.removeEventListener(ev, safeWake, { capture: true });
    }
  };
}

/**
 * Returns a clean, validated http(s) URL suitable for embedding in QR codes and share cards.
 */
export function getSafeShareUrl(extraParams?: Record<string, string>): string {
  try {
    const raw = new URL(window.location.href);
    if (raw.protocol !== 'http:' && raw.protocol !== 'https:') {
      return 'https://example.com/';
    }
    const clean = new URL(raw.origin + raw.pathname);
    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (/^[a-zA-Z0-9_-]{1,24}$/.test(k) && v.length <= 48) {
          clean.searchParams.set(k, v);
        }
      }
    }
    return clean.toString();
  } catch {
    return 'https://example.com/';
  }
}

/**
 * Notifies an enclosing WeChat or Douyin Mini-Program `<web-view>` host of the latest share title/card
 * so native share buttons pick up the player's latest rare pull.
 */
export function notifyMiniProgramShare(payload: {
  title: string;
  cardName: string;
  rarity: string;
  receiptId?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  const win = window as HostWindow;
  const safeData = {
    type: 'holo_claw_share',
    title: payload.title.slice(0, 80),
    cardName: payload.cardName.slice(0, 40),
    rarity: payload.rarity.slice(0, 24),
    receiptId: payload.receiptId ? payload.receiptId.slice(0, 16) : '',
  };
  try {
    win.wx?.miniProgram?.postMessage?.({ data: safeData });
  } catch {
    // ignore outside WeChat mini-program
  }
  try {
    win.tt?.miniProgram?.postMessage?.({ data: safeData });
  } catch {
    // ignore outside Douyin mini-program
  }
}
