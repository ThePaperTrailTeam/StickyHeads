import { describe, expect, it } from 'vitest';
import { seatPosition, tilt } from '../src/ui/circle.js';

describe('seatPosition', () => {
  it('puts the viewer at the bottom centre', () => {
    const p = seatPosition(2, 4, 2);
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(87);
  });
  it('puts the seat opposite the viewer at the top', () => {
    const p = seatPosition(0, 4, 2);
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(13);
  });
});

describe('tilt', () => {
  it('is stable and small', () => {
    expect(tilt('abc')).toBe(tilt('abc'));
    expect(Math.abs(tilt('123456789'))).toBeLessThanOrEqual(4.8);
  });
});
