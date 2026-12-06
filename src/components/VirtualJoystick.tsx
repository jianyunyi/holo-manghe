import { useEffect, useRef, useState } from 'react';

interface VirtualJoystickProps {
  disabled: boolean;
  onMove: (dx: number, dz: number) => void;
}

const MAX_RADIUS = 28;
const DEADZONE = 0.12;

export function VirtualJoystick({ disabled, onMove }: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  useEffect(() => {
    if (disabled) {
      pointerIdRef.current = null;
      setKnob({ x: 0, y: 0, active: false });
      onMove(0, 0);
    }
  }, [disabled, onMove]);

  useEffect(() => {
    return () => {
      onMove(0, 0);
    };
  }, [onMove]);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      const k = MAX_RADIUS / dist;
      dx *= k;
      dy *= k;
    }
    setKnob({ x: dx, y: dy, active: true });

    const norm = Math.min(1, dist / MAX_RADIUS);
    if (norm < DEADZONE) {
      onMove(0, 0);
    } else {
      const scaled = (norm - DEADZONE) / (1 - DEADZONE);
      const ux = dx / Math.max(1e-4, Math.hypot(dx, dy));
      const uy = dy / Math.max(1e-4, Math.hypot(dx, dy));
      onMove(ux * scaled, uy * scaled);
    }
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onMove(0, 0);
  };

  return (
    <div
      ref={baseRef}
      id="virtual-joystick"
      className={`vjoy${disabled ? ' disabled' : ''}${knob.active ? ' active' : ''}`}
      role="slider"
      aria-label="360-degree virtual claw joystick"
      aria-disabled={disabled}
      aria-valuenow={Math.round(Math.hypot(knob.x, knob.y))}
      aria-valuemin={0}
      aria-valuemax={MAX_RADIUS}
      onPointerDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore capture error on synthetic tests
        }
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (disabled || pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        resetStick();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) resetStick();
      }}
    >
      <span className="vjoy-ring" aria-hidden="true" />
      <span className="vjoy-dir n" aria-hidden="true" />
      <span className="vjoy-dir s" aria-hidden="true" />
      <span className="vjoy-dir w" aria-hidden="true" />
      <span className="vjoy-dir e" aria-hidden="true" />
      <span
        className="vjoy-knob"
        aria-hidden="true"
        style={{ transform: `translate3d(${knob.x.toFixed(1)}px, ${knob.y.toFixed(1)}px, 0)` }}
      />
    </div>
  );
}
