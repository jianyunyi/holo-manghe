import { installH5AudioWake } from '../utils/h5Bridge';

const VOLUME = 0.8;
const PENTATONIC = [0, 2, 4, 7, 9] as const;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const note = (i: number) =>
  440 * 2 ** ((72 + 12 * ((i / 5) | 0) + PENTATONIC[i % 5] - 69) / 12);

export interface SoundVoices {
  ctx: AudioContext;
  mute: (off: boolean, at?: number) => void;
  rip: (v: number, at?: number) => void;
  grab: (at?: number) => void;
  rattle: (at?: number) => void;
  eep: (at?: number) => void;
  phew: (at?: number) => void;
  boing: (at?: number) => void;
  pop: (flies: boolean, at?: number) => void;
  swirl: (len: number, at?: number) => void;
  land: (name: string, slot: number, at?: number) => void;
  lift: (slot: number, at?: number) => void;
  tick: (at?: number) => void;
  arrive: (at?: number) => void;
  motor: (v: number, at?: number) => void;
  clawSnap: (at?: number) => void;
  chuteWin: (at?: number) => void;
  slip: (at?: number) => void;
  restock: (at?: number) => void;
  boxHit: (intensity: number, at?: number) => void;
  dispose: () => void;
}

interface AirOptions {
  at?: number;
  buffer?: AudioBuffer;
  type?: BiquadFilterType;
  from: number;
  to: number;
  Q?: number;
  gain: number;
  attack?: number;
  dur: number;
  send?: number;
  pan?: number[] | Float32Array;
  bell?: boolean;
}

interface ChimeOptions {
  at?: number;
  gain?: number;
  dur?: number;
  send?: number;
  pan?: number;
}

interface CooOptions {
  at?: number;
  gain?: number;
  attack?: number;
  wobble?: number;
  send?: number;
  pan?: number;
  wave?: OscillatorType;
}

export function createVoices(ctx: AudioContext, handheld: boolean): SoundVoices {
  const sr = ctx.sampleRate;
  const now = () => ctx.currentTime;

  const master = ctx.createGain();
  const limit = ctx.createDynamicsCompressor();
  const room = ctx.createConvolver();
  const wet = ctx.createGain();

  limit.threshold.value = -9;
  limit.knee.value = 6;
  limit.ratio.value = 8;
  limit.attack.value = 0.002;
  limit.release.value = 0.1;

  master.gain.value = VOLUME;
  wet.gain.value = 0.3;
  master.connect(limit).connect(ctx.destination);
  room.connect(wet).connect(master);

  const sheet = (channels: number, seconds: number, fill: (d: Float32Array) => void) => {
    const b = ctx.createBuffer(channels, (seconds * sr) | 0, sr);
    for (let c = 0; c < channels; c++) fill(b.getChannelData(c));
    return b;
  };

  const hiss = sheet(1, 2, (d) => {
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  });

  // Crisp perforated cardboard fiber tear buffer (warmer & grainier bursts)
  const board = sheet(1, 2, (d) => {
    for (let n = 0; n < 780; n++) {
      const start = (Math.random() * (d.length - 500)) | 0;
      const amp = Math.random() ** 2.6 * (Math.random() < 0.5 ? -1 : 1);
      const len = (50 + Math.random() * 340) | 0;
      for (let i = 0; i < len; i++) {
        d[start + i] += amp * (Math.random() * 2 - 1) * Math.exp((-i / len) * 4.5);
      }
    }
  });

  room.buffer = sheet(2, handheld ? 0.5 : 0.9, (d) => {
    let soft = 0;
    for (let i = 0; i < d.length; i++) {
      const k = i / d.length;
      soft += (Math.random() * 2 - 1 - soft) * (0.5 - 0.42 * k);
      d[i] = soft * (1 - k) ** 3;
    }
  });

  const env = (param: AudioParam, at: number, peak: number, attack: number, dur: number) => {
    param.setValueAtTime(0.0001, at);
    param.exponentialRampToValueAtTime(peak, at + attack);
    param.exponentialRampToValueAtTime(0.0001, at + dur);
  };

  const out = (node: AudioNode, send: number) => {
    node.connect(master);
    if (send) {
      const s = ctx.createGain();
      s.gain.value = send;
      node.connect(s).connect(room);
    }
  };

  function air({
    at = now(),
    buffer = hiss,
    type = 'bandpass',
    from,
    to,
    Q = 1,
    gain,
    attack = 0.004,
    dur,
    send = 0,
    pan = [0, 0],
    bell = false,
  }: AirOptions) {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const p = ctx.createStereoPanner();

    s.buffer = buffer;
    s.loop = true;
    f.type = type;
    f.Q.value = Q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);

    if (bell) {
      g.gain.setValueCurveAtTime(
        Float32Array.from({ length: 48 }, (_, i) => gain * Math.sin((Math.PI * i) / 47) ** 2),
        at,
        dur
      );
    } else {
      env(g.gain, at, gain, attack, dur);
    }

    if (pan.length > 2) {
      p.pan.setValueCurveAtTime(pan, at, dur);
    } else {
      p.pan.setValueAtTime(pan[0], at);
      p.pan.linearRampToValueAtTime(pan[1], at + dur);
    }

    s.connect(f).connect(g).connect(p);
    out(p, send);
    s.start(at, Math.random() * 1.8);
    s.stop(at + dur + 0.02);
  }

  function chime(
    freq: number,
    { at = now(), gain = 0.1, dur = 0.5, send = 0.5, pan = 0 }: ChimeOptions = {}
  ) {
    const g = ctx.createGain();
    const p = ctx.createStereoPanner();
    g.gain.value = gain;
    p.pan.value = pan;
    g.connect(p);
    out(p, send);

    for (const [ratio, level, life] of [
      [1, 1, 1],
      [3.9, 0.18, 0.22],
      [9.2, 0.05, 0.08],
    ] as const) {
      const o = ctx.createOscillator();
      const a = ctx.createGain();
      const d = Math.max(0.03, dur * life);
      o.frequency.value = freq * ratio;
      env(a.gain, at, level, 0.002, d);
      o.connect(a).connect(g);
      o.start(at);
      o.stop(at + d + 0.02);
    }
  }

  function coo(
    freq: number,
    shape: readonly (readonly [number, number])[],
    {
      at = now(),
      gain = 0.06,
      attack = 0.008,
      wobble = 0,
      send = 0.25,
      pan = 0,
      wave = 'triangle',
    }: CooOptions = {}
  ) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const p = ctx.createStereoPanner();
    const dur = shape[shape.length - 1][0] + 0.05;

    o.type = wave;
    p.pan.value = pan;

    for (const [s, m] of shape) {
      if (s) o.frequency.exponentialRampToValueAtTime(freq * m, at + s);
      else o.frequency.setValueAtTime(freq * m, at);
    }

    env(g.gain, at, gain, attack, dur);

    if (wobble) {
      const l = ctx.createOscillator();
      const d = ctx.createGain();
      l.frequency.value = 24;
      d.gain.value = freq * wobble;
      l.connect(d).connect(o.frequency);
      l.start(at);
      l.stop(at + dur + 0.02);
    }

    o.connect(g).connect(p);
    out(p, send);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  const sparkle = (n: number, at: number, spread: number, level: number) => {
    for (let i = 0; i < n; i++) {
      chime(note((8 + Math.random() * 5) | 0), {
        at: at + Math.random() ** 1.4 * spread,
        gain: level * (0.6 + Math.random() * 0.8),
        dur: 0.35,
        send: 0.9,
        pan: Math.random() * 1.4 - 0.7,
      });
    }
  };

  // Continuous perforated cardboard tear loop modulated by drag speed
  const ripBody = ctx.createBufferSource();
  const ripShape = ctx.createBiquadFilter();
  const ripTop = ctx.createBiquadFilter();
  const ripGain = ctx.createGain();

  ripBody.buffer = board;
  ripBody.loop = true;
  ripShape.type = 'bandpass';
  ripShape.Q.value = 0.65;
  ripTop.type = 'lowpass';
  ripTop.frequency.value = 4600;
  ripGain.gain.value = 0;

  ripBody.connect(ripShape).connect(ripTop).connect(ripGain);
  out(ripGain, 0.12);
  ripBody.start();

  // Subtle servo stepper motor hum for gantry & cable winch
  const motorOsc = ctx.createOscillator();
  const motorFilter = ctx.createBiquadFilter();
  const motorGain = ctx.createGain();
  motorOsc.type = 'sawtooth';
  motorOsc.frequency.value = 112;
  motorFilter.type = 'lowpass';
  motorFilter.frequency.value = 380;
  motorGain.gain.value = 0;
  motorOsc.connect(motorFilter).connect(motorGain);
  out(motorGain, 0.04);
  motorOsc.start();

  let level = 0;
  let motorLevel = 0;

  return {
    ctx,
    mute(off, at = now()) {
      master.gain.setTargetAtTime(off ? 0 : VOLUME, at, 0.015);
    },
    rip(v, at = now()) {
      v = clamp(v, 0, 1);
      if (Math.abs(v - level) < 0.01 && (v || !level)) return;
      const rising = v > level;
      level = v;
      ripGain.gain.setTargetAtTime(v ** 0.8 * 0.16, at, rising ? 0.008 : 0.05);
      ripShape.frequency.setTargetAtTime(1250 + 1650 * v, at, 0.02);
      ripBody.playbackRate.setTargetAtTime(0.65 + 0.75 * v, at, 0.02);
    },
    grab(at = now()) {
      // Soft cardboard tap when grabbing the blind box
      air({ at, buffer: board, from: 1700, to: 1100, Q: 0.8, gain: 0.24, attack: 0.003, dur: 0.08 });
    },
    rattle(at = now()) {
      // Subtle clack-clack of mystery contents rattling inside the blind box when shaken
      air({ at, from: 1800, to: 900, Q: 1.4, gain: 0.07, attack: 0.002, dur: 0.04, pan: [-0.2, 0.2] });
      air({ at: at + 0.065, from: 2100, to: 1050, Q: 1.5, gain: 0.055, attack: 0.002, dur: 0.035, pan: [0.25, -0.15] });
    },
    eep(at = now()) {
      coo(
        1250,
        [
          [0, 0.82],
          [0.05, 1.25],
          [0.13, 1.02],
        ],
        { at, gain: 0.05, wobble: 0.04 }
      );
    },
    phew(at = now()) {
      coo(
        900,
        [
          [0, 1.1],
          [0.24, 0.6],
        ],
        { at, gain: 0.05, send: 0.45 }
      );
      air({ at, from: 1500, to: 700, Q: 0.6, gain: 0.03, attack: 0.02, dur: 0.26 });
    },
    boing(at = now()) {
      coo(
        340,
        [
          [0, 0.8],
          [0.05, 1.6],
          [0.12, 0.85],
          [0.2, 1.25],
          [0.3, 1],
        ],
        { at, gain: 0.12, send: 0.2 }
      );
    },
    pop(flies, at = now()) {
      // Cardboard lid snap + bubble pop
      air({ at, buffer: board, from: 2800, to: 1200, Q: 0.9, gain: 0.18, attack: 0.002, dur: 0.11 });
      coo(
        300,
        [
          [0, 0.8],
          [0.05, 3.4],
        ],
        { at, gain: 0.3, send: 0.15 }
      );
      if (!flies) return;
      air({ at: at + 0.01, from: 500, to: 3200, Q: 0.8, gain: 0.09, attack: 0.2, dur: 0.7, send: 0.6 });
      coo(
        540,
        [
          [0, 1],
          [0.6, 3],
        ],
        { at: at + 0.02, gain: 0.03, attack: 0.22, wobble: 0.012, send: 0.6 }
      );
      sparkle(3, at + 0.12, 0.5, 0.018);
    },
    swirl(len, at = now()) {
      air({
        at,
        from: 700,
        to: 1800,
        Q: 0.9,
        gain: 0.12,
        attack: len * 0.4,
        dur: len,
        send: 0.4,
        pan: Float32Array.from({ length: 64 }, (_, i) => {
          const u = i / 63;
          return Math.cos((1 - (1 - u) ** 2) * Math.PI * 2.5) * (1 - u) * 0.8;
        }),
      });
    },
    land(name, slot, at = now()) {
      air({ at, from: 2600, to: 1300, Q: 0.6, gain: 0.07, attack: 0.002, dur: 0.05 });
      if (name === 'nova') {
        coo(
          659,
          [
            [0, 0.94],
            [0.035, 1],
          ],
          { at: at + 0.06, gain: 0.04, attack: 0.006, send: 0.06, pan: (slot - 2) * 0.18, wave: 'sine' }
        );
      }
    },
    lift(slot, at = now()) {
      const side = (slot - 2) * 0.18;
      air({
        at,
        type: 'lowpass',
        from: 760,
        to: 480,
        Q: 0.3,
        gain: 0.0449,
        bell: true,
        dur: 0.22,
        pan: [side, side],
      });
    },
    tick(at = now()) {
      coo(
        880,
        [
          [0, 0.9],
          [0.05, 1.12],
        ],
        { at, gain: 0.04, send: 0 }
      );
    },
    arrive(at = now()) {
      // Blind box lands onto the studio stage with a soft thud and friendly chime
      air({ at, from: 900, to: 2200, gain: 0.06, attack: 0.3, dur: 0.72, send: 0.4, pan: [0.7, 0] });
      air({
        at: at + 0.7,
        buffer: board,
        from: 1800,
        to: 950,
        Q: 0.75,
        gain: 0.16,
        attack: 0.003,
        dur: 0.09,
      });
      coo(
        note(3),
        [
          [0, 0.9],
          [0.05, 1.03],
        ],
        { at: at + 0.76, gain: 0.05 }
      );
      coo(
        note(5),
        [
          [0, 0.9],
          [0.06, 1.03],
        ],
        { at: at + 0.85, gain: 0.05 }
      );
    },
    motor(v, at = now()) {
      v = clamp(v, 0, 1);
      if (Math.abs(v - motorLevel) < 0.02 && (v || !motorLevel)) return;
      motorLevel = v;
      motorGain.gain.setTargetAtTime(v * 0.032, at, v > 0 ? 0.025 : 0.06);
      motorOsc.frequency.setTargetAtTime(104 + v * 52, at, 0.04);
      motorFilter.frequency.setTargetAtTime(320 + v * 280, at, 0.04);
    },
    clawSnap(at = now()) {
      // Crisp metallic mechanical latch clamp
      air({ at, from: 2600, to: 1100, Q: 2.2, gain: 0.12, attack: 0.002, dur: 0.045 });
      coo(
        520,
        [
          [0, 1.35],
          [0.04, 0.72],
        ],
        { at, gain: 0.075, attack: 0.003, send: 0.12 }
      );
    },
    chuteWin(at = now()) {
      // Hollow acrylic chute thump + cheerful 4-note arcade win chime
      air({ at, buffer: board, from: 1200, to: 420, Q: 0.9, gain: 0.22, attack: 0.003, dur: 0.12 });
      const notes = [0, 2, 4, 7];
      notes.forEach((n, idx) => {
        chime(note(n + 2), {
          at: at + 0.07 + idx * 0.085,
          gain: 0.085,
          dur: idx === 3 ? 0.65 : 0.32,
          send: 0.45,
          pan: (idx - 1.5) * 0.2,
        });
      });
    },
    slip(at = now()) {
      // Playful downward slide when an off-center blind box slips out of prongs
      coo(
        640,
        [
          [0, 1.0],
          [0.18, 0.48],
        ],
        { at, gain: 0.07, attack: 0.005, send: 0.25 }
      );
      air({ at: at + 0.1, buffer: board, from: 1400, to: 700, Q: 1.0, gain: 0.11, attack: 0.003, dur: 0.07 });
    },
    restock(at = now()) {
      for (let i = 0; i < 4; i++) {
        air({
          at: at + i * 0.06,
          buffer: board,
          from: 1700 - i * 120,
          to: 800,
          Q: 1.1,
          gain: 0.09,
          attack: 0.002,
          dur: 0.055,
          pan: [(i - 1.5) * 0.25, (i - 1.5) * 0.25],
        });
      }
      chime(note(5), { at: at + 0.22, gain: 0.06, dur: 0.35, send: 0.35 });
    },
    boxHit(intensity, at = now()) {
      const k = clamp(intensity, 0.08, 1);
      air({
        at,
        buffer: board,
        from: 950 + k * 750,
        to: 380 + k * 240,
        Q: 1.1,
        gain: 0.035 + k * 0.11,
        attack: 0.002,
        dur: 0.045 + k * 0.04,
        pan: [Math.random() * 0.4 - 0.2, 0],
      });
    },
    dispose() {
      try {
        ripBody.stop();
        motorOsc.stop();
        ctx.close();
      } catch {
        // ignore close errors
      }
    },
  };
}

export class AudioEngine {
  private sfx: SoundVoices | undefined;
  private muted: boolean;
  private handheld: boolean;
  private stopH5Wake: (() => void) | undefined;

  constructor(handheld: boolean, initialMuted: boolean) {
    this.handheld = handheld;
    this.muted = initialMuted;
    this.stopH5Wake = installH5AudioWake(this.wake);
  }

  wake = () => {
    if (this.sfx) {
      if (this.sfx.ctx.state === 'suspended') {
        this.sfx.ctx.resume().catch(() => {});
      }
      return;
    }
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      const v = createVoices(new AC({ latencyHint: 'interactive' }), this.handheld);
      this.sfx = v;
      this.sfx.mute(this.muted);
      this.sfx.ctx.resume().catch(() => {});
    } catch {
      this.sfx = undefined;
    }
  };

  setMuted(off: boolean) {
    this.muted = off;
    this.safe(() => this.sfx?.mute(off));
    if (!off) this.tick();
  }

  rip(v: number) {
    this.safe(() => this.sfx?.rip(v));
  }
  grab() {
    this.safe(() => this.sfx?.grab());
  }
  rattle() {
    this.safe(() => this.sfx?.rattle());
  }
  eep() {
    this.safe(() => this.sfx?.eep());
  }
  phew() {
    this.safe(() => this.sfx?.phew());
  }
  boing() {
    this.safe(() => this.sfx?.boing());
  }
  pop(flies: boolean) {
    this.safe(() => this.sfx?.pop(flies));
  }
  swirl(len: number) {
    this.safe(() => this.sfx?.swirl(len));
  }
  land(name: string, slot: number) {
    this.safe(() => this.sfx?.land(name, slot));
  }
  lift(slot: number) {
    this.safe(() => this.sfx?.lift(slot));
  }
  tick() {
    this.safe(() => this.sfx?.tick());
  }
  arrive() {
    this.safe(() => this.sfx?.arrive());
  }
  motor(v: number) {
    this.safe(() => this.sfx?.motor(v));
  }
  clawSnap() {
    this.safe(() => this.sfx?.clawSnap());
  }
  chuteWin() {
    this.safe(() => this.sfx?.chuteWin());
  }
  slip() {
    this.safe(() => this.sfx?.slip());
  }
  restock() {
    this.safe(() => this.sfx?.restock());
  }
  boxHit(intensity: number) {
    this.safe(() => this.sfx?.boxHit(intensity));
  }

  dispose() {
    this.stopH5Wake?.();
    this.stopH5Wake = undefined;
    this.sfx?.dispose();
    this.sfx = undefined;
  }

  private safe(fn: () => void) {
    try {
      fn();
    } catch {
      // sound is non-critical; animation continues unaffected
    }
  }
}
