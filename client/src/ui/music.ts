// The background music: a calm lofi loop that the Web Audio API makes in the
// browser. There is no audio file. The chords, the drum pattern and the
// crackle are original.
//
// The top of this file is pure logic with tests. The bottom of this file
// plays the sound and adds the music button.

// One bar has 16 steps. One step is a sixteenth note.
export const STEPS_PER_BAR = 16;
export const TEMPO_BPM = 74;
// The part of a step by which each second eighth note comes late.
export const SWING = 0.16;

export interface Chord {
  name: string;
  // The bass note, as a MIDI number.
  root: number;
  // The notes of the chord, as MIDI numbers, from low to high.
  notes: readonly number[];
}

// An 8-bar sequence in C major. Each chord holds for one bar.
export const PROGRESSION: readonly Chord[] = [
  { name: 'Fmaj9', root: 41, notes: [57, 60, 64, 67] },
  { name: 'Em7', root: 40, notes: [55, 59, 62, 66] },
  { name: 'Dm9', root: 38, notes: [53, 57, 60, 64] },
  { name: 'Cmaj9', root: 36, notes: [55, 59, 62, 64] },
  { name: 'Fmaj9', root: 41, notes: [57, 60, 64, 67] },
  { name: 'G13', root: 43, notes: [53, 57, 59, 64] },
  { name: 'Am9', root: 45, notes: [55, 59, 60, 64] },
  { name: 'Am9', root: 45, notes: [52, 55, 59, 60] },
];

export function midiToFreq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

// The chord of a bar. The sequence starts again after the last bar.
export function chordAt(bar: number): Chord {
  const n = PROGRESSION.length;
  return PROGRESSION[((Math.floor(bar) % n) + n) % n]!;
}

export function stepSeconds(bpm = TEMPO_BPM): number {
  return 60 / bpm / 4;
}

// The delay of a step in seconds. The steps 2, 6, 10 and 14 (each second
// eighth note) come late. This makes the lazy feel.
export function swingDelay(step: number, bpm = TEMPO_BPM): number {
  return step % 4 === 2 ? SWING * stepSeconds(bpm) : 0;
}

export interface StepEvents {
  kick: boolean;
  snare: boolean;
  // The loudness of the hat, from 0 (no hat) to 1.
  hat: number;
  bass: boolean;
  chord: boolean;
}

const KICK_STEPS = [0, 7, 10];
const SNARE_STEPS = [4, 12];
const BASS_STEPS = [0, 10];

// The sounds that start at one step of a bar (0 to 15).
export function stepEvents(step: number): StepEvents {
  const s = ((Math.floor(step) % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR;
  return {
    kick: KICK_STEPS.includes(s),
    snare: SNARE_STEPS.includes(s),
    hat: s % 2 === 0 ? (s % 4 === 2 ? 1 : 0.55) : 0,
    bass: BASS_STEPS.includes(s),
    chord: s === 0,
  };
}

// The stored choice of the user. Storage can fail (private mode, or a frame
// with no storage), so each call has a try and a catch.
const STORAGE_KEY = 'sticky-heads-music';

export function readMusicChoice(storage: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return storage?.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeMusicChoice(storage: Pick<Storage, 'setItem'> | null, on: boolean): void {
  try {
    storage?.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // The choice then holds only for this visit.
  }
}

function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The sound.

const MASTER_VOLUME = 0.14;
const LOOK_AHEAD_S = 0.35;
const TICK_MS = 120;

class Player {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private crackle: AudioBufferSourceNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;

  get running(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.running) return;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!this.ctx) {
      const ctx = new Ctor();
      this.ctx = ctx;
      // One low-pass filter on all sounds gives the soft, old sound.
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 3200;
      tone.Q.value = 0.4;
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(tone).connect(ctx.destination);
      this.noise = this.makeNoise(ctx);
    }
    const ctx = this.ctx;
    void ctx.resume();
    this.master!.gain.cancelScheduledValues(ctx.currentTime);
    this.master!.gain.setTargetAtTime(MASTER_VOLUME, ctx.currentTime, 0.6);
    this.startCrackle();
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.12;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    this.crackle?.stop(ctx.currentTime + 0.8);
    this.crackle = null;
    // A stopped context uses no processor time.
    window.setTimeout(() => {
      if (!this.running) void ctx.suspend();
    }, 900);
  }

  // A hidden page makes no sound and does no work.
  pause(hidden: boolean): void {
    if (!this.ctx || !this.running) return;
    if (hidden) void this.ctx.suspend();
    else {
      this.nextTime = this.ctx.currentTime + 0.12;
      void this.ctx.resume();
    }
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // After a long stop of the timer, do not play the missed steps.
    if (this.nextTime < ctx.currentTime) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + LOOK_AHEAD_S) {
      const inBar = this.step % STEPS_PER_BAR;
      const bar = Math.floor(this.step / STEPS_PER_BAR);
      this.playStep(bar, inBar, this.nextTime + swingDelay(inBar));
      this.nextTime += stepSeconds();
      this.step += 1;
    }
  }

  private playStep(bar: number, step: number, t: number): void {
    const events = stepEvents(step);
    const chord = chordAt(bar);
    if (events.chord) this.playChord(chord, t);
    if (events.bass) this.playBass(chord.root, t, step === 0 ? 0.5 : 0.32);
    if (events.kick) this.playKick(t);
    if (events.snare) this.playNoise(t, 1700, 0.9, 0.16, 0.2);
    if (events.hat > 0) this.playNoise(t, 7200, 1.2, 0.045, 0.05 * events.hat);
  }

  // A soft electric piano: one triangle wave for each note, with a slow fade.
  private playChord(chord: Chord, t: number): void {
    const ctx = this.ctx!;
    const length = stepSeconds() * STEPS_PER_BAR;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
    out.gain.exponentialRampToValueAtTime(0.05, t + length * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + length * 1.05);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    out.connect(filter).connect(this.master!);
    chord.notes.forEach((midi, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = midiToFreq(midi);
      // A small pitch error for each note, as on an old tape.
      osc.detune.value = (i % 2 === 0 ? 1 : -1) * 6;
      // The notes start one after the other, as from a slow hand.
      osc.start(t + i * 0.018);
      osc.stop(t + length * 1.1);
      osc.connect(out);
    });
  }

  private playBass(midi: number, t: number, level: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = midiToFreq(midi);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc.connect(gain).connect(this.master!);
    osc.start(t);
    osc.stop(t + 0.75);
  }

  private playKick(t: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.7, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(gain).connect(this.master!);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  // A short burst of noise through a band filter: the snare and the hat.
  private playNoise(t: number, freq: number, q: number, length: number, level: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(gain).connect(this.master!);
    // A different part of the noise each time.
    src.start(t, Math.random() * 0.8, length + 0.02);
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // The crackle of a record: quiet hiss with a small click now and then.
  // One buffer of 4 seconds plays again and again.
  private startCrackle(): void {
    const ctx = this.ctx!;
    if (this.crackle) return;
    const seconds = 4;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.05;
      if (Math.random() < 0.00035) data[i] = (Math.random() * 2 - 1) * 0.9;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    gain.gain.value = 0.22;
    src.connect(filter).connect(gain).connect(this.master!);
    src.start();
    this.crackle = src;
  }
}

const ICON_ON =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_OFF =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

// Adds the music button to the page and starts the music on the first tap
// or key press. A browser does not permit sound before that.
export function initMusic(): void {
  const player = new Player();
  let on = readMusicChoice(localStore());
  let unlocked = false;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'music-toggle';
  const paint = (): void => {
    button.innerHTML = on ? ICON_ON : ICON_OFF;
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Music is on. Turn the music off' : 'Music is off. Turn the music on');
    button.title = on ? 'Music on' : 'Music off';
    button.classList.toggle('music-off', !on);
  };
  paint();
  document.body.appendChild(button);

  const unlock = (e: Event): void => {
    if (unlocked) return;
    unlocked = true;
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    // A first tap on the button itself is a choice. The click handler does it.
    if (e.target instanceof Node && button.contains(e.target)) return;
    if (on) player.start();
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  button.addEventListener('click', () => {
    const first = !unlocked || (on && !player.running);
    unlocked = true;
    // The first tap on the button starts the music when the choice is "on".
    // Each later tap changes the choice.
    if (!(first && on)) on = !on;
    writeMusicChoice(localStore(), on);
    if (on) player.start();
    else player.stop();
    paint();
  });

  document.addEventListener('visibilitychange', () => player.pause(document.hidden));
}
