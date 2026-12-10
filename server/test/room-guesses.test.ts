import { describe, expect, it } from 'vitest';
import { APPROVE_MS, LEAVE_AFTER_MS, apply, disconnect, hintDue, join, tick } from '../src/game/room.js';
import { act, playing, profile } from './helpers.js';

// In playing(['a','b','c']): a wrote "Name of b", b wrote "Name of c", c wrote "Name of a".
// b has the first turn.

describe('guesses', () => {
  it('finishes a player on a correct guess', () => {
    const room = playing(['a', 'b', 'c']);
    const out = act(room, 'b', { t: 'guess', turn: 1, text: 'name of B' });
    expect(out.events).toContainEqual({ kind: 'correct', userId: 'b', text: 'Name of b' });
    expect(room.game!.finished).toEqual(['b']);
    expect(room.game!.stats.get('b')!.questions).toBe(1);
    expect(room.game!.turn.activeId).toBe('c');
  });

  it('counts a wrong guess and moves the turn', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'b', { t: 'guess', turn: 1, text: 'Batman' });
    expect(room.game!.stats.get('b')).toMatchObject({ questions: 1, wrongGuesses: 1 });
    expect(room.game!.finished).toEqual([]);
    expect(room.game!.turn.activeId).toBe('c');
  });

  it('asks the writer about a close guess and accepts a yes', () => {
    const room = playing(['a', 'b', 'c']);
    room.notes.set('b', { text: 'Albert Einstein', writerId: 'a' });
    const out = act(room, 'b', { t: 'guess', turn: 1, text: 'Einstein' });
    expect(out.events).toContainEqual({ kind: 'close', userId: 'b', text: 'Einstein' });
    expect(room.game!.turn.pending).toMatchObject({ approverId: 'a', text: 'Einstein' });
    expect(apply(room, 'c', { t: 'approve', turn: 1, ok: true }, 0).error?.code).toBe('not_allowed');
    expect(apply(room, 'b', { t: 'pass', turn: 1 }, 0).error?.code).toBe('not_allowed');
    act(room, 'a', { t: 'approve', turn: 1, ok: true });
    expect(room.game!.finished).toEqual(['b']);
  });

  it('counts a close guess as wrong when the writer says no or does not answer', () => {
    const room = playing(['a', 'b', 'c']);
    room.notes.set('b', { text: 'Albert Einstein', writerId: 'a' });
    act(room, 'b', { t: 'guess', turn: 1, text: 'Einstein' });
    act(room, 'a', { t: 'approve', turn: 1, ok: false });
    expect(room.game!.stats.get('b')!.wrongGuesses).toBe(1);

    room.notes.set('c', { text: 'Marie Curie', writerId: 'b' });
    act(room, 'c', { t: 'guess', turn: 2, text: 'Curie' }, 1000);
    tick(room, 1000 + APPROVE_MS);
    expect(room.game!.stats.get('c')!.wrongGuesses).toBe(1);
    expect(room.game!.turn.activeId).toBe('a');
  });

  it('asks the host when the writer has no socket', () => {
    const room = playing(['a', 'b', 'c', 'd']);
    room.notes.set('b', { text: 'Albert Einstein', writerId: 'c' });
    disconnect(room, 'c', 0);
    act(room, 'b', { t: 'guess', turn: 1, text: 'Einstein' });
    expect(room.game!.turn.pending!.approverId).toBe('a');
  });

  it('gives the question to another player when the writer goes away', () => {
    const room = playing(['a', 'b', 'c']);
    room.notes.set('b', { text: 'Albert Einstein', writerId: 'c' });
    act(room, 'b', { t: 'guess', turn: 1, text: 'Einstein' });
    expect(room.game!.turn.pending!.approverId).toBe('c');
    disconnect(room, 'c', 0);
    tick(room, 1);
    expect(room.game!.turn.pending!.approverId).toBe('a');
  });

  it('lets the writer give one hint after enough wrong guesses', () => {
    const room = playing(['a', 'b', 'c']);
    room.settings.hintAfter = 1;
    expect(apply(room, 'a', { t: 'hint', target: 'b', text: 'Space' }, 0).error?.code).toBe('not_allowed');
    act(room, 'b', { t: 'guess', turn: 1, text: 'Batman' });
    expect(hintDue(room, 'b')).toBe(true);
    expect(apply(room, 'c', { t: 'hint', target: 'b', text: 'Space' }, 0).error?.code).toBe('not_allowed');
    const out = act(room, 'a', { t: 'hint', target: 'b', text: 'Space' });
    expect(out.events).toContainEqual({ kind: 'hint', userId: 'b', text: 'Space' });
    expect(room.game!.stats.get('b')!.hint).toBe('Space');
    expect(hintDue(room, 'b')).toBe(false);
  });

  it('gives no hint when hints are off', () => {
    const room = playing(['a', 'b', 'c']);
    room.settings.hints = false;
    room.settings.hintAfter = 1;
    act(room, 'b', { t: 'guess', turn: 1, text: 'Batman' });
    expect(hintDue(room, 'b')).toBe(false);
  });
});

describe('end of the game', () => {
  it('ends when one player is left and gives that player the last place', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'b', { t: 'guess', turn: 1, text: 'Name of b' });
    act(room, 'c', { t: 'guess', turn: 2, text: 'Name of c' });
    expect(room.phase).toBe('ended');
    expect(room.results).toEqual([
      { id: 'b', place: 1 },
      { id: 'c', place: 2 },
      { id: 'a', place: 3 },
    ]);
  });

  it('lets the host end the game, and the open players share the last place', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'b', { t: 'guess', turn: 1, text: 'Name of b' });
    expect(apply(room, 'b', { t: 'end' }, 0).error?.code).toBe('not_host');
    act(room, 'a', { t: 'end' });
    expect(room.results).toEqual([
      { id: 'b', place: 1 },
      { id: 'a', place: 2 },
      { id: 'c', place: 2 },
    ]);
  });

  it('ends when a leave leaves fewer than 2 open players', () => {
    const room = playing(['a', 'b']);
    disconnect(room, 'a', 0);
    tick(room, LEAVE_AFTER_MS);
    expect(room.phase).toBe('ended');
    expect(room.results).toEqual([{ id: 'b', place: 1 }]);
    expect(room.hostId).toBe('b');
  });

  it('starts a new writing round on play again and seats the spectators', () => {
    const room = playing(['a', 'b']);
    join(room, profile('z'), 0);
    act(room, 'a', { t: 'end' });
    act(room, 'a', { t: 'again' });
    expect(room.phase).toBe('writing');
    expect(room.round).toBe(1);
    expect(room.seats).toEqual(['a', 'b', 'z']);
    expect(room.people.get('z')!.role).toBe('player');
    expect(room.notes.size).toBe(0);
  });

  it('lets the host shuffle the seats on the end screen', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'a', { t: 'end' });
    act(room, 'a', { t: 'shuffle' });
    expect(room.phase).toBe('ended');
  });
});
