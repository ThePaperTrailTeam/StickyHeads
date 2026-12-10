import { describe, expect, it } from 'vitest';
import { DENSE_COUNT, gridColumns, seatPosition, seatUnits, tilt } from '../src/ui/circle.js';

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

describe('seatUnits', () => {
  it('never makes the seats larger when more players sit down', () => {
    for (let n = 2; n < 12; n += 1) {
      // The dense table starts at 9 players and uses smaller seats.
      if (n + 1 === DENSE_COUNT) continue;
      expect(seatUnits(n + 1).w).toBeLessThanOrEqual(seatUnits(n).w);
      expect(seatUnits(n + 1).h).toBeLessThanOrEqual(seatUnits(n).h);
    }
  });
  it('keeps room for the turn info in the centre of the table', () => {
    for (let n = 2; n <= 12; n += 1) expect(seatUnits(n).h).toBeLessThanOrEqual(2.6);
  });
});

describe('gridColumns', () => {
  it('uses two columns for a small group and three for a large one', () => {
    expect(gridColumns(2)).toBe(2);
    expect(gridColumns(3)).toBe(3);
    expect(gridColumns(4)).toBe(2);
    expect(gridColumns(12)).toBe(3);
  });
});
