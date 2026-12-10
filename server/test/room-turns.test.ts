import { describe, expect, it } from 'vitest';
import { LEAVE_AFTER_MS, SKIP_ACTIVE_AFTER_MS, apply, disconnect, tick } from '../src/game/room.js';
import { act, playing } from './helpers.js';

describe('turns', () => {
  it('gives the first turn to the player after the host', () => {
    const room = playing(['a', 'b', 'c']);
    expect(room.game!.turn).toMatchObject({ number: 1, activeId: 'b', endsAt: 60_000 });
  });

  it('collects one vote for each other player and lets a player change it', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'a', { t: 'vote', turn: 1, answer: 'yes' });
    act(room, 'c', { t: 'vote', turn: 1, answer: 'no' });
    act(room, 'c', { t: 'vote', turn: 1, answer: 'maybe' });
    expect([...room.game!.turn.votes]).toEqual([['a', 'yes'], ['c', 'maybe']]);
  });

  it('refuses a vote from the active player and a vote for an old turn', () => {
    const room = playing(['a', 'b', 'c']);
    expect(apply(room, 'b', { t: 'vote', turn: 1, answer: 'yes' }, 0).error?.code).toBe('not_allowed');
    act(room, 'b', { t: 'pass', turn: 1 });
    expect(apply(room, 'a', { t: 'vote', turn: 1, answer: 'yes' }, 0).error?.code).toBe('old_turn');
  });

  it('moves the turn clockwise on a pass and counts the question', () => {
    const room = playing(['a', 'b', 'c']);
    const out = act(room, 'b', { t: 'pass', turn: 1 });
    expect(out.events).toContainEqual({ kind: 'pass', userId: 'b' });
    expect(room.game!.turn).toMatchObject({ number: 2, activeId: 'c' });
    expect(room.game!.turn.votes.size).toBe(0);
    expect(room.game!.stats.get('b')!.questions).toBe(1);
    act(room, 'c', { t: 'pass', turn: 2 });
    expect(room.game!.turn.activeId).toBe('a');
  });

  it('refuses a pass from a player whose turn it is not', () => {
    const room = playing(['a', 'b', 'c']);
    expect(apply(room, 'a', { t: 'pass', turn: 1 }, 0).error?.code).toBe('not_your_turn');
  });

  it('passes the turn when the timer ends', () => {
    const room = playing(['a', 'b', 'c']);
    tick(room, 59_999);
    expect(room.game!.turn.activeId).toBe('b');
    tick(room, 60_000);
    expect(room.game!.turn.activeId).toBe('c');
    expect(room.game!.stats.get('b')!.questions).toBe(1);
  });

  it('has no timer when the setting is 0', () => {
    const room = playing(['a', 'b']);
    room.settings.turnSeconds = 0;
    act(room, 'b', { t: 'pass', turn: 1 });
    expect(room.game!.turn.endsAt).toBeNull();
  });

  it('skips a player with no socket and does not count a question', () => {
    const room = playing(['a', 'b', 'c']);
    disconnect(room, 'b', 1000);
    tick(room, 1000 + SKIP_ACTIVE_AFTER_MS);
    expect(room.game!.turn.activeId).toBe('c');
    expect(room.game!.stats.get('b')!.questions).toBe(0);
    act(room, 'c', { t: 'pass', turn: 2 }, 12_000);
    expect(room.game!.turn.activeId).toBe('a');
  });

  it('gives the turn to the next player when the active player leaves', () => {
    const room = playing(['a', 'b', 'c', 'd']);
    room.settings.turnSeconds = 0;
    act(room, 'b', { t: 'pass', turn: 1 });
    disconnect(room, 'c', 0);
    room.game!.turn.endsAt = null;
    // The skip happens first, then c leaves.
    tick(room, LEAVE_AFTER_MS);
    expect(room.seats).toEqual(['a', 'b', 'd']);
    expect(room.game!.turn.activeId).toBe('d');
  });
});
