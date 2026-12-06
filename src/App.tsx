import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import type { PackSkin } from './data/art';
import {
  createClawEngine,
  type CameraPreset,
  type ClawController,
  type ClawStateSnapshot,
} from './engine/claw/clawEngine';
import { UnboxOverlay } from './components/UnboxOverlay';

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

const CAMERA_ORDER: CameraPreset[] = ['front', 'side', 'top'];

export default function App() {
  const [muted, setMuted] = useState<boolean>(readInitialMuted);
  const [caughtCount, setCaughtCount] = useState<number>(readInitialCaught);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('front');
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [caughtSkin, setCaughtSkin] = useState<PackSkin | null>(null);
  const [clawSnap, setClawSnap] = useState<ClawStateSnapshot>({
    phase: 'ready',
    boxesLeft: 12,
    totalBoxes: 12,
    targetSeries: null,
    statusMessage: 'Ready — align the claw and drop',
  });

  const canvasMountRef = useRef<HTMLDivElement>(null);
  const clawRef = useRef<ClawController | null>(null);

  const handleBoxCaught = useCallback((skin: PackSkin) => {
    setCaughtCount((prev) => {
      const next = prev + 1;
      try {
        window.localStorage.setItem('holo-claw-caught', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setCaughtSkin(skin);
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
      }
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

  // Pause WebGL loop while Stage 2 unboxing overlay is active so CPU/GPU stay quiet
  useEffect(() => {
    clawRef.current?.setPaused(caughtSkin !== null);
  }, [caughtSkin]);

  // Sync mute state
  useEffect(() => {
    clawRef.current?.setMuted(muted);
  }, [muted]);

  // Global keyboard shortcuts for Camera (C) and HUD collapse (H)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (caughtSkin !== null) return;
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
  }, [caughtSkin]);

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
    clawRef.current?.dropClaw();
  };

  const handleRestock = () => {
    clawRef.current?.restock();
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

  const isBusy = clawSnap.phase !== 'ready';
  const dropLabel =
    clawSnap.phase === 'ready'
      ? 'Drop Claw'
      : clawSnap.phase === 'dropping'
        ? 'Dropping...'
        : clawSnap.phase === 'grabbing'
          ? 'Gripping...'
          : clawSnap.phase === 'lifting'
            ? 'Lifting...'
            : clawSnap.phase === 'returning'
              ? 'To Chute...'
              : 'Opening...';

  return (
    <>
      <h1 className="sr">3D Blind Box Claw Machine</h1>

      {/* Isolated Three.js WebGL viewport (never unmounted on React state changes) */}
      <div className="claw-viewport" id="claw-viewport" ref={canvasMountRef} />

      {/* Minimal top-left studio header & unboxed tabular counters (hidden during unboxing) */}
      {caughtSkin === null && (
        <header className="claw-header">
          <div className="claw-brand-row">
            <span className="claw-brand">holo</span>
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
            <span className="claw-status" id="claw-status">
              {clawSnap.statusMessage}
            </span>
          </div>
        </header>
      )}

      {/* Unified Collapsible Bottom Arcade Control Dock (Zero Viewport Occlusion) */}
      {caughtSkin === null && (
        <section
          className={`claw-dock-wrap${dockOpen ? '' : ' collapsed'}`}
          aria-label="Claw machine controls"
        >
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
            {/* Holdable 4-way gantry directional pad */}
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

            <div className="dock-divider" aria-hidden="true" />

            {/* Primary coral-red arcade Drop Claw trigger */}
            <button
              type="button"
              className="drop-btn"
              id="drop-btn"
              disabled={isBusy}
              onClick={handleDrop}
            >
              <span>{dropLabel}</span>
            </button>

            <div className="dock-divider" aria-hidden="true" />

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
        </section>
      )}

      {/* Stage 2: Interactive 3D Blind Box Unboxing & 5-Card Holographic Reveal */}
      {caughtSkin !== null && (
        <UnboxOverlay
          skin={caughtSkin}
          muted={muted}
          onReturnToClaw={() => setCaughtSkin(null)}
        />
      )}

      {/* Global Mute Toggle (always accessible in top-right) */}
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
    </>
  );
}
