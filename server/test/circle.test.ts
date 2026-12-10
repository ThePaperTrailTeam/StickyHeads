import { describe, expect, it } from 'vitest';
import { findClockwise, nextSeat, previousSeat, shuffled } from '../src/game/circle.js';

const seats = ['a', 'b', 'c', 'd'];

describe('circle', () => {
  it('finds the next seat and goes round at the end', () => {
    expect(nextSeat(seats, 'a')).toBe('b');
    expect(nextSeat(seats, 'd')).toBe('a');
  });
  it('finds the previous seat and goes round at the start', () => {
    expect(previousSeat(seats, 'c')).toBe('b');
    expect(previousSeat(seats, 'a')).toBe('d');
  });
  it('has no neighbour with fewer than 2 seats or an unknown id', () => {
    expect(nextSeat(['a'], 'a')).toBeNull();
    expect(previousSeat(seats, 'x')).toBeNull();
  });
  it('finds the first match clockwise and tries the start seat last', () => {
    expect(findClockwise(seats, 'b', (id) => id !== 'c')).toBe('d');
    expect(findClockwise(seats, 'b', (id) => id === 'b')).toBe('b');
    expect(findClockwise(seats, 'b', () => false)).toBeNull();
  });
  it('starts at the first seat when `from` has no seat', () => {
    expect(findClockwise(seats, 'x', () => true)).toBe('a');
  });
  it('shuffles without a loss or a copy of an item', () => {
    let n = 0;
    const random = () => ((n = (n * 7 + 3) % 11) / 11);
    const out = shuffled(seats, random);
    expect([...out].sort()).toEqual(seats);
  });
});
