// Seat arithmetic on the circle. The seats go clockwise.

import type { UserId } from './types.js';

// The player after `id` in the circle. That player is the target of `id`.
export function nextSeat(seats: readonly UserId[], id: UserId): UserId | null {
  const i = seats.indexOf(id);
  if (i < 0 || seats.length < 2) return null;
  return seats[(i + 1) % seats.length]!;
}

// The player before `id` in the circle. That player writes the note of `id`.
export function previousSeat(seats: readonly UserId[], id: UserId): UserId | null {
  const i = seats.indexOf(id);
  if (i < 0 || seats.length < 2) return null;
  return seats[(i - 1 + seats.length) % seats.length]!;
}

// The first player after `from`, clockwise, for which `accept` is true.
// `from` itself comes last. Returns null if no player matches.
export function findClockwise(
  seats: readonly UserId[],
  from: UserId,
  accept: (id: UserId) => boolean,
): UserId | null {
  const start = seats.indexOf(from);
  for (let step = 1; step <= seats.length; step++) {
    const id = seats[(start + step + seats.length) % seats.length]!;
    if (accept(id)) return id;
  }
  return null;
}

// A Fisher-Yates shuffle. `random` returns a number in [0, 1).
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
