import { describe, expect, it } from 'vitest';
import { LEAVE_AFTER_MS, apply, disconnect, tick } from '../src/game/room.js';
import { act, lobby } from './helpers.js';

function writing(ids: string[]) {
  const room = lobby(ids);
  act(room, ids[0]!, { t: 'start' });
  return room;
}

describe('writing', () => {
  it('lets the player before you write your note', () => {
    const room = writing(['a', 'b', 'c']);
    act(room, 'a', { t: 'write', text: '  Darth   Vader ' });
    expect(room.notes.get('b')).toEqual({ text: 'Darth Vader', writerId: 'a' });
    act(room, 'c', { t: 'write', text: 'Mario' });
    expect(room.notes.get('a')).toEqual({ text: 'Mario', writerId: 'c' });
  });

  it('lets a writer change the note before the last note arrives', () => {
    const room = writing(['a', 'b', 'c']);
    act(room, 'a', { t: 'write', text: 'Yoda' });
    act(room, 'a', { t: 'write', text: 'Luke' });
    expect(room.notes.get('b')!.text).toBe('Luke');
  });

  it('refuses an empty or a long note', () => {
    const room = writing(['a', 'b']);
    expect(apply(room, 'a', { t: 'write', text: '   ' }, 0).error?.code).toBe('bad_text');
    expect(apply(room, 'a', { t: 'write', text: 'x'.repeat(41) }, 0).error?.code).toBe('bad_text');
  });

  it('refuses a note from a spectator', () => {
    const room = writing(['a', 'b']);
    room.people.set('z', { id: 'z', name: 'Z', avatarUrl: '', role: 'spectator', sockets: 1, disconnectedAt: null });
    expect(apply(room, 'z', { t: 'write', text: 'Yoda' }, 0).error?.code).toBe('not_player');
  });

  it('starts the play phase when all notes are in', () => {
    const room = writing(['a', 'b', 'c']);
    act(room, 'a', { t: 'write', text: 'One' });
    act(room, 'b', { t: 'write', text: 'Two' });
    expect(room.phase).toBe('writing');
    act(room, 'c', { t: 'write', text: 'Three' });
    expect(room.phase).toBe('playing');
  });

  it('closes the circle when a player leaves', () => {
    // a -> b -> c -> d -> a. b leaves. a now writes for c.
    const room = writing(['a', 'b', 'c', 'd']);
    act(room, 'a', { t: 'write', text: 'For B' });
    act(room, 'b', { t: 'write', text: 'For C' });
    act(room, 'c', { t: 'write', text: 'For D' });
    disconnect(room, 'b', 0);
    tick(room, LEAVE_AFTER_MS);
    expect(room.seats).toEqual(['a', 'c', 'd']);
    expect(room.notes.has('b')).toBe(false);
    expect(room.notes.has('c')).toBe(false);
    expect(room.notes.get('d')).toEqual({ text: 'For D', writerId: 'c' });
    act(room, 'a', { t: 'write', text: 'Now for C' });
    expect(room.notes.get('c')).toEqual({ text: 'Now for C', writerId: 'a' });
  });

  it('starts play when the last missing writer leaves', () => {
    const room = writing(['a', 'b', 'c']);
    act(room, 'a', { t: 'write', text: 'For B' });
    act(room, 'b', { t: 'write', text: 'For C' });
    // c did not write for a. c leaves: b now writes for a, and the note of c goes.
    disconnect(room, 'c', 0);
    tick(room, LEAVE_AFTER_MS);
    expect(room.phase).toBe('writing');
    act(room, 'b', { t: 'write', text: 'For A' });
    expect(room.phase).toBe('playing');
  });

  it('goes back to the lobby when fewer than 2 players stay', () => {
    const room = writing(['a', 'b']);
    disconnect(room, 'b', 0);
    tick(room, LEAVE_AFTER_MS);
    expect(room.phase).toBe('lobby');
  });
});
