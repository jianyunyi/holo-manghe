import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronUp,
  PackageOpen,
  RotateCcw,
  Zap,
} from 'lucide-react';
import type { PackSkin } from './data/art';
import {
  DEFAULT_CONFIG,
  cardIdOf,
  loadAppConfig,
  loadCollectionState,
  resetCollectionState,
  type AppConfig,
  type CollectionState,
  type GachaCardSpec,
} from './data/config';
import {
  createClawEngine,
  type CameraPreset,
  type ClawController,
  type ClawStateSnapshot,
} from './engine/claw/clawEngine';
import {
  buySuperGripAuthoritative,
  craftMissingCardAuthoritative,
  initGameSession,
  openBlindBoxAuthoritative,
  requestClawAttempt,
  resetCollectionAuthoritative,
} from './services/gameApi';
import { UnboxOverlay } from './components/UnboxOverlay';
import { VirtualJoystick } from './components/VirtualJoystick';
import { CollectionDrawer } from './components/CollectionDrawer';

function readInitialMuted(): boolean {
  try {
    return window.localStorage.getItem('holo-muted') === '1';
  } catch {
    return false;
  }
}

function readInitialCaught(): number {
  try {
    const n = Number(window.localStorage.getItem('holo-claw-caught') || '0');
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

interface UnboxSession {
  skin: PackSkin;
  cards: GachaCardSpec[];
  coinsEarned: number;
  verified: boolean;
  receiptId: string | null;
}

const CAMERA_ORDER: CameraPreset[] = ['front', 'side', 'top'];

export default function App() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [collection, setCollection] = useState<CollectionState>(loadCollectionState);
  const [albumOpen, setAlbumOpen] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(readInitialMuted);
  const [caughtCount, setCaughtCount] = useState<number>(readInitialCaught);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('front');
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [unboxSession, setUnboxSession] = useState<UnboxSession | null>(null);
  const [clawSnap, setClawSnap] = useState<ClawStateSnapshot>({
    phase: 'ready',
    boxesLeft: 12,
    totalBoxes: 12,
    targetSeries: null,
    statusMessage: 'Ready — align the claw and drop',
    gripPower: 0,
    missedStreak: 0,
    pityMax: DEFAULT_CONFIG.physics.pityMaxPowerAfter,
    superGripReady: false,
    pickupSeries: null,
  });

  const canvasMountRef = useRef<HTMLDivElement>(null);
  const clawRef = useRef<ClawController | null>(null);
  const configRef = useRef<AppConfig>(config);
  const collectionRef = useRef<CollectionState>(collection);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    collectionRef.current = collection;
  }, [collection]);

  // Load external /config.json & initialize server-authoritative anti-tamper session
  useEffect(() => {
    let cancelled = false;
    loadAppConfig().then((loaded) => {
      if (cancelled) return;
      configRef.current = loaded;
      setConfig(loaded);
      clawRef.current?.applyConfig(loaded);
    });
    initGameSession().then((sess) => {
      if (cancelled || !sess) return;
      clawRef.current?.syncServerPity(sess.missedStreak, sess.superGripReady);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleBoxCaught = useCallback((skin: PackSkin, winToken: string | null) => {
    openBlindBoxAuthoritative(winToken, configRef.current, collectionRef.current).then((result) => {
      collectionRef.current = result.nextCollection;
      setCollection(result.nextCollection);

      setCaughtCount((prev) => {
        const next = prev + 1;
        try {
          window.localStorage.setItem('holo-claw-caught', String(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
      setUnboxSession({
        skin,
        cards: result.cards,
        coinsEarned: result.coinsEarned,
        verified: result.verified,
        receiptId: result.receiptId,
      });
    });
  }, []);

  // Initialize Three.js 3D Claw Machine once inside isolated canvas container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const controller = createClawEngine(
      container,
      readInitialMuted(),
      readInitialCaught(),
      {
        onStateChange: (snap) => setClawSnap(snap),
        onBoxCaught: handleBoxCaught,
        onRequestAttempt: requestClawAttempt,
      },
      configRef.current
    );
    clawRef.current = controller;

    return () => {
      controller.destroy();
      clawRef.current = null;
    };
  }, [handleBoxCaught]);

  // Keep 3D cabinet LED counter synced with React caught count
  useEffect(() => {
    clawRef.current?.setCaughtDisplay(caughtCount);
  }, [caughtCount]);

  // Pause WebGL loop while Stage 2 unboxing overlay or Collection Album is active
  useEffect(() => {
    clawRef.current?.setPaused(unboxSession !== null || albumOpen);
  }, [unboxSession, albumOpen]);

  // Sync mute state
  useEffect(() => {
    clawRef.current?.setMuted(muted);
  }, [muted]);

  // Global keyboard shortcuts for Camera (C), HUD collapse (H), and Album (G)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (unboxSession !== null) return;
      if (e.code === 'KeyG') {
        setAlbumOpen((v) => !v);
        return;
      }
      if (albumOpen) return;
      if (e.code === 'KeyH') {
        setDockOpen((v) => !v);
      } else if (e.code === 'KeyC') {
        setCameraPreset((curr) => {
          const next = CAMERA_ORDER[(CAMERA_ORDER.indexOf(curr) + 1) % CAMERA_ORDER.length];
          clawRef.current?.setCameraPreset(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [unboxSession, albumOpen]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    try {
      window.localStorage.setItem('holo-muted', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  };

  const handleCamera = (preset: CameraPreset) => {
    setCameraPreset(preset);
    clawRef.current?.setCameraPreset(preset);
  };

  const handleDrop = () => {
    if (clawSnap.phase === 'pickup') {
      clawRef.current?.claimPickupBox();
    } else {
      clawRef.current?.dropClaw();
    }
  };

  const handleClaimPickup = () => {
    clawRef.current?.claimPickupBox();
  };

  const handleRestock = () => {
    clawRef.current?.restock();
  };

  const handleJoystickMove = useCallback((dx: number, dz: number) => {
    clawRef.current?.setMoveInput(dx, dz);
  }, []);

  const handleBuySuperGrip = async (cost: number): Promise<boolean> => {
    if (clawSnap.superGripReady) return false;
    const res = await buySuperGripAuthoritative(cost, collectionRef.current);
    if (!res?.ok) return false;
    collectionRef.current = res.nextCollection;
    setCollection(res.nextCollection);
    clawRef.current?.activateSuperGrip();
    return true;
  };

  const handleCraftMissingCard = async (cost: number): Promise<GachaCardSpec | null> => {
    const result = await craftMissingCardAuthoritative(cost, configRef.current, collectionRef.current);
    if (!result) return null;
    collectionRef.current = result.nextCollection;
    setCollection(result.nextCollection);
    return result.card;
  };

  const handleResetAlbum = () => {
    const empty = resetCollectionState();
    collectionRef.current = empty;
    setCollection(empty);
    resetCollectionAuthoritative().catch(() => {});
  };

  const bindMove = (dx: number, dz: number) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      clawRef.current?.setMoveInput(dx, dz);
    },
    onPointerUp: () => clawRef.current?.setMoveInput(0, 0),
    onPointerCancel: () => clawRef.current?.setMoveInput(0, 0),
    onLostPointerCapture: () => clawRef.current?.setMoveInput(0, 0),
  });

  const discoveredCount = config.cards.filter((c) => Boolean(collection.entries[cardIdOf(c)])).length;
  const totalUnique = config.cards.length;

  const isPickup = clawSnap.phase === 'pickup';
  const isBusy = clawSnap.phase !== 'ready';
  const gripPct = Math.round(Math.min(100, Math.max(0, clawSnap.gripPower)));

  const dropLabel =
    clawSnap.phase === 'ready'
      ? clawSnap.superGripReady
        ? 'MAX Drop'
        : 'Drop Claw'
      : clawSnap.phase === 'dropping'
        ? 'Dropping...'
        : clawSnap.phase === 'grabbing'
          ? 'Gripping...'
          : clawSnap.phase === 'lifting'
            ? 'Lifting...'
            : clawSnap.phase === 'returning'
              ? 'To Chute...'
              : clawSnap.phase === 'dispensing'
                ? 'Sliding...'
                : 'Open Box';

  return (
    <>
      <h1 className="sr">3D Blind Box Claw Machine</h1>

      {/* Isolated Three.js WebGL viewport (never unmounted on React state changes) */}
      <div className="claw-viewport" id="claw-viewport" ref={canvasMountRef} />

      {/* Minimal top-left studio header & unboxed tabular counters (hidden during unboxing) */}
      {unboxSession === null && (
        <header className="claw-header">
          <div className="claw-brand-row">
            <span className="claw-brand">{config.cabinet.brand}</span>
            <span className="claw-sep" aria-hidden="true">/</span>
            <span className="claw-sub">Blind Box Claw</span>
          </div>
          <div className="claw-meta-row">
            <span className="tabular-nums">Caught {caughtCount}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Cabinet {clawSnap.boxesLeft}/{clawSnap.totalBoxes}
            </span>
            <span aria-hidden="true">·</span>
            <span className="claw-coins tabular-nums" id="hud-coins">
              ✦ {collection.coins}
            </span>
            <span className="claw-meta-sep-status" aria-hidden="true">·</span>
            <span className="claw-status" id="claw-status">
              {clawSnap.statusMessage}
            </span>
          </div>
        </header>
      )}

      {/* Top-right action cluster: Collection Album Wall + Global Mute */}
      <div className="top-actions">
        {unboxSession === null && (
          <button
            type="button"
            className="album-btn"
            id="album-btn"
            aria-label={`Open collection album, ${discoveredCount} of ${totalUnique} discovered`}
            onClick={() => setAlbumOpen(true)}
          >
            <BookOpen size={15} strokeWidth={2.2} aria-hidden="true" />
            <span className="album-btn-label">Album</span>
            <span className="album-btn-count tabular-nums">
              {discoveredCount}/{totalUnique}
            </span>
          </button>
        )}

        <button
          className="mute"
          id="mute"
          type="button"
          aria-label={muted ? 'Unmute sound' : 'Mute sound'}
          aria-pressed={muted}
          onClick={handleToggleMute}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z" fill="currentColor" />
            <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <g className="on">
                <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />
                <path d="M18.2 6.8a7.5 7.5 0 0 1 0 10.4" />
              </g>
              <g className="off">
                <path d="m15.5 9.5 5 5m0-5-5 5" />
              </g>
            </g>
          </svg>
        </button>
      </div>

      {/* Unified Collapsible Bottom Arcade Control Dock (Desktop D-Pad + Mobile 360° Virtual Joystick) */}
      {unboxSession === null && (
        <section
          className={`claw-dock-wrap${dockOpen ? '' : ' collapsed'}`}
          aria-label="Claw machine controls"
        >
          {isPickup && (
            <button
              type="button"
              className="pickup-claim-btn"
              id="claim-pickup-btn"
              onClick={handleClaimPickup}
            >
              <PackageOpen size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>Open {clawSnap.pickupSeries ?? 'Blind'} Box</span>
            </button>
          )}

          <button
            type="button"
            className="dock-toggle"
            id="dock-toggle"
            aria-expanded={dockOpen}
            onClick={() => setDockOpen((v) => !v)}
          >
            {dockOpen ? (
              <>
                <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>Hide Controls</span>
              </>
            ) : (
              <>
                <ChevronUp size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>Controls</span>
              </>
            )}
          </button>

          <div className="claw-dock">
            <div className="dock-primary">
              {/* Desktop 4-way directional pad */}
              <div className="dpad" role="group" aria-label="Move claw">
                <button
                  type="button"
                  className="dpad-btn"
                  id="move-left"
                  aria-label="Move claw left"
                  disabled={isBusy}
                  {...bindMove(-1, 0)}
                >
                  <ArrowLeft size={16} strokeWidth={2.2} aria-hidden="true" />
                </button>
                <div className="dpad-col">
                  <button
                    type="button"
                    className="dpad-btn"
                    id="move-back"
                    aria-label="Move claw back"
                    disabled={isBusy}
                    {...bindMove(0, -1)}
                  >
                    <ArrowUp size={16} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="dpad-btn"
                    id="move-front"
                    aria-label="Move claw forward"
                    disabled={isBusy}
                    {...bindMove(0, 1)}
                  >
                    <ArrowDown size={16} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  className="dpad-btn"
                  id="move-right"
                  aria-label="Move claw right"
                  disabled={isBusy}
                  {...bindMove(1, 0)}
                >
                  <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>

              {/* Mobile portrait / touch 360° analog virtual joystick */}
              <div className="vjoy-wrap">
                <VirtualJoystick disabled={isBusy} onMove={handleJoystickMove} />
              </div>

              <div className="dock-divider" aria-hidden="true" />

              {/* Primary arcade Drop Claw / Open Box trigger + Grip Power pity bar */}
              <div className="drop-stack">
                <button
                  type="button"
                  className={`drop-btn${clawSnap.superGripReady && !isPickup ? ' super' : ''}${isPickup ? ' pickup-ready' : ''}`}
                  id="drop-btn"
                  disabled={isBusy && !isPickup}
                  onClick={handleDrop}
                >
                  {clawSnap.superGripReady && clawSnap.phase === 'ready' && (
                    <Zap size={15} strokeWidth={2.4} aria-hidden="true" />
                  )}
                  {isPickup && <PackageOpen size={15} strokeWidth={2.3} aria-hidden="true" />}
                  <span>{dropLabel}</span>
                </button>

                <div
                  className={`grip-meter${clawSnap.superGripReady ? ' max' : ''}`}
                  id="grip-meter"
                  title="Consecutive misses build claw grip power to 100% MAX GRIP guarantee"
                >
                  <div className="grip-meter-head">
                    <span className="grip-meter-label">
                      {clawSnap.superGripReady ? 'MAX GRIP' : 'Grip Power'}
                    </span>
                    <span className="grip-meter-val tabular-nums">{gripPct}%</span>
                  </div>
                  <div className="grip-meter-track" aria-hidden="true">
                    <div className="grip-meter-fill" style={{ width: `${gripPct}%` }} />
                  </div>
                </div>
              </div>
            </div>

            <div className="dock-divider" aria-hidden="true" />

            <div className="dock-secondary">
              {/* Segmented Camera Preset Switch (Front / Side / Top) */}
              <div className="cam-switch" role="group" aria-label="Camera angle">
                {CAMERA_ORDER.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    id={`cam-${preset}`}
                    className={`cam-btn${cameraPreset === preset ? ' active' : ''}`}
                    aria-pressed={cameraPreset === preset}
                    onClick={() => handleCamera(preset)}
                  >
                    {preset === 'front' ? 'Front' : preset === 'side' ? 'Side' : 'Top'}
                  </button>
                ))}
              </div>

              <div className="dock-divider" aria-hidden="true" />

              {/* Restock Cabinet */}
              <button
                type="button"
                className="restock-btn"
                id="restock-btn"
                disabled={isBusy}
                onClick={handleRestock}
                title="Refill all 12 blind boxes (R)"
              >
                <RotateCcw size={15} strokeWidth={2.1} aria-hidden="true" />
                <span>Restock</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Collection Album Wall Modal */}
      {albumOpen && unboxSession === null && (
        <CollectionDrawer
          config={config}
          collection={collection}
          superGripReady={clawSnap.superGripReady}
          onBuySuperGrip={handleBuySuperGrip}
          onCraftMissingCard={handleCraftMissingCard}
          onClose={() => setAlbumOpen(false)}
          onReset={handleResetAlbum}
        />
      )}

      {/* Stage 2: Interactive 3D Blind Box Unboxing & Probability Gacha Reveal */}
      {unboxSession !== null && (
        <UnboxOverlay
          brand={config.cabinet.brand}
          skin={unboxSession.skin}
          cards={unboxSession.cards}
          coinsEarned={unboxSession.coinsEarned}
          caughtCount={caughtCount}
          receiptId={unboxSession.receiptId}
          serverVerified={unboxSession.verified}
          muted={muted}
          onReturnToClaw={() => setUnboxSession(null)}
        />
      )}
    </>
  );
}
