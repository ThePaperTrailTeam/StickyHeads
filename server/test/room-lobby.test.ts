import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS } from '@sticky-heads/shared';
import { LEAVE_AFTER_MS, apply, disconnect, join, tick } from '../src/game/room.js';
import { act, lobby, profile } from './helpers.js';

describe('lobby', () => {
  it('seats players in join order and makes the first one host', () => {
    const room = lobby(['a', 'b', 'c']);
    expect(room.seats).toEqual(['a', 'b', 'c']);
    expect(room.hostId).toBe('a');
  });

  it('makes the 13th person a spectator', () => {
    const ids = Array.from({ length: MAX_PLAYERS + 1 }, (_, i) => `p${i}`);
    const room = lobby(ids);
    expect(room.seats).toHaveLength(MAX_PLAYERS);
    expect(room.people.get(`p${MAX_PLAYERS}`)!.role).toBe('spectator');
  });

  it('counts a second socket of the same user once', () => {
    const room = lobby(['a']);
    join(room, profile('a'), 0);
    expect(room.seats).toEqual(['a']);
    expect(room.people.get('a')!.sockets).toBe(2);
  });

  it('lets only the host change the settings', () => {
    const room = lobby(['a', 'b']);
    const msg = {
      t: 'settings',
      category: 'animals',
      customCategory: null,
      turnSeconds: 30,
      hints: false,
      hintAfter: 2,
    } as const;
    expect(apply(room, 'b', msg, 0).error?.code).toBe('not_host');
    act(room, 'a', msg);
    expect(room.settings).toMatchObject({ category: 'animals', turnSeconds: 30, hints: false, hintAfter: 2 });
  });

  it('refuses settings outside the limits', () => {
    const room = lobby(['a', 'b']);
    const base = { t: 'settings', category: 'anyone', customCategory: null, turnSeconds: 60, hints: true, hintAfter: 3 } as const;
    expect(apply(room, 'a', { ...base, turnSeconds: 45 as 30 }, 0).error?.code).toBe('bad_message');
    expect(apply(room, 'a', { ...base, hintAfter: 9 }, 0).error?.code).toBe('bad_message');
    expect(apply(room, 'a', { ...base, category: 'custom' }, 0).error?.code).toBe('bad_message');
  });

  it('shuffles the seats for the host', () => {
    const room = lobby(['a', 'b', 'c']);
    act(room, 'a', { t: 'shuffle' });
    expect([...room.seats].sort()).toEqual(['a', 'b', 'c']);
  });

  it('needs 2 players to start', () => {
    const room = lobby(['a']);
    expect(apply(room, 'a', { t: 'start' }, 0).error?.code).toBe('too_few_players');
    join(room, profile('b'), 0);
    act(room, 'a', { t: 'start' });
    expect(room.phase).toBe('writing');
  });

  it('keeps a seat during the grace time and frees it after', () => {
    const room = lobby(['a', 'b', 'c']);
    disconnect(room, 'b', 1000);
    tick(room, 1000 + LEAVE_AFTER_MS - 1);
    expect(room.seats).toEqual(['a', 'b', 'c']);
    join(room, profile('b'), 2000);
    tick(room, 1000 + LEAVE_AFTER_MS);
    expect(room.seats).toEqual(['a', 'b', 'c']);
    disconnect(room, 'c', 5000);
    const out = tick(room, 5000 + LEAVE_AFTER_MS);
    expect(room.seats).toEqual(['a', 'b']);
    expect(out.events).toContainEqual({ kind: 'left', userId: 'c' });
  });

  it('gives the host to the next connected player clockwise', () => {
    const room = lobby(['a', 'b', 'c']);
    disconnect(room, 'b', 0);
    disconnect(room, 'a', 0);
    const out = tick(room, LEAVE_AFTER_MS + 1);
    expect(room.hostId).toBe('c');
    expect(out.events).toContainEqual({ kind: 'hostChanged', userId: 'c' });
  });

  it('puts a late joiner in the writing phase on the spectator list', () => {
    const room = lobby(['a', 'b']);
    act(room, 'a', { t: 'start' });
    join(room, profile('z'), 0);
    expect(room.people.get('z')!.role).toBe('spectator');
    expect(room.seats).toEqual(['a', 'b']);
  });

  it('increments the revision on each change only', () => {
    const room = lobby(['a', 'b']);
    const rev = room.rev;
    apply(room, 'b', { t: 'start' }, 0);
    expect(room.rev).toBe(rev);
    act(room, 'a', { t: 'shuffle' });
    expect(room.rev).toBe(rev + 1);
  });
});
