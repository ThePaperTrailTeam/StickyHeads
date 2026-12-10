import { describe, expect, it } from 'vitest';
import {
  PROGRESSION,
  STEPS_PER_BAR,
  chordAt,
  midiToFreq,
  readMusicChoice,
  stepEvents,
  stepSeconds,
  swingDelay,
  writeMusicChoice,
} from '../src/ui/music.js';

describe('midiToFreq', () => {
  it('gives 440 Hz for the A above middle C', () => {
    expect(midiToFreq(69)).toBeCloseTo(440);
  });
  it('doubles the frequency for each octave', () => {
    expect(midiToFreq(81)).toBeCloseTo(880);
    expect(midiToFreq(57)).toBeCloseTo(220);
  });
});

describe('the chord sequence', () => {
  it('starts again after the last bar', () => {
    const n = PROGRESSION.length;
    expect(chordAt(0)).toBe(PROGRESSION[0]);
    expect(chordAt(n)).toBe(PROGRESSION[0]);
    expect(chordAt(n + 3)).toBe(PROGRESSION[3]);
    expect(chordAt(-1)).toBe(PROGRESSION[n - 1]);
  });
  it('has four notes in each chord, from low to high, above the bass note', () => {
    for (const chord of PROGRESSION) {
      expect(chord.notes).toHaveLength(4);
      expect([...chord.notes].sort((a, b) => a - b)).toEqual([...chord.notes]);
      expect(chord.notes[0]).toBeGreaterThan(chord.root);
    }
  });
  it('stays in the soft middle range', () => {
    for (const chord of PROGRESSION) {
      expect(midiToFreq(chord.root)).toBeGreaterThan(55);
      expect(midiToFreq(chord.notes[3]!)).toBeLessThan(450);
    }
  });
});

describe('the drum pattern', () => {
  const bar = Array.from({ length: STEPS_PER_BAR }, (_, i) => stepEvents(i));
  it('starts the bar with the kick, the bass and the chord', () => {
    expect(bar[0]).toMatchObject({ kick: true, bass: true, chord: true, snare: false });
  });
  it('plays one chord in a bar', () => {
    expect(bar.filter((e) => e.chord)).toHaveLength(1);
  });
  it('puts the snare on beats 2 and 4', () => {
    expect(bar.flatMap((e, i) => (e.snare ? [i] : []))).toEqual([4, 12]);
  });
  it('plays the hat on each eighth note and not between', () => {
    expect(bar.filter((e) => e.hat > 0)).toHaveLength(8);
    expect(bar[1]!.hat).toBe(0);
  });
  it('never plays the kick and the snare together', () => {
    expect(bar.some((e) => e.kick && e.snare)).toBe(false);
  });
  it('repeats in each bar', () => {
    expect(stepEvents(STEPS_PER_BAR + 4)).toEqual(stepEvents(4));
  });
});

describe('the timing', () => {
  it('has 16 steps in a bar of four beats', () => {
    expect(stepSeconds(60) * STEPS_PER_BAR).toBeCloseTo(4);
  });
  it('makes each second eighth note late, and no other step', () => {
    expect(swingDelay(0)).toBe(0);
    expect(swingDelay(4)).toBe(0);
    expect(swingDelay(2)).toBeGreaterThan(0);
    expect(swingDelay(14)).toBeLessThan(stepSeconds());
  });
});

describe('the stored choice', () => {
  it('is on when nothing is stored', () => {
    expect(readMusicChoice({ getItem: () => null })).toBe(true);
    expect(readMusicChoice(null)).toBe(true);
  });
  it('reads the value that it wrote', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    writeMusicChoice(storage, false);
    expect(readMusicChoice(storage)).toBe(false);
    writeMusicChoice(storage, true);
    expect(readMusicChoice(storage)).toBe(true);
  });
  it('does not fail when the storage fails', () => {
    const broken = {
      getItem: (): string => {
        throw new Error('no storage');
      },
      setItem: (): void => {
        throw new Error('no storage');
      },
    };
    expect(readMusicChoice(broken)).toBe(true);
    expect(() => writeMusicChoice(broken, false)).not.toThrow();
  });
});
