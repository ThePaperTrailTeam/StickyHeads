import { describe, expect, it } from 'vitest';
import { join } from '../src/game/room.js';
import { HIDDEN_NOTE, buildView } from '../src/game/view.js';
import { act, lobby, playing, profile } from './helpers.js';

const ids = ['a', 'b', 'c', 'd'];

// Each player writes a secret that is unique in the whole room.
function secretGame() {
  const room = lobby(ids);
  act(room, 'a', { t: 'start' });
  ids.forEach((id, i) => {
    const target = ids[(i + 1) % ids.length]!;
    act(room, id, { t: 'write', text: `SECRET-${target}-XYZ` });
  });
  return room;
}

describe('view', () => {
  it('never sends a player the own note in the play phase', () => {
    const room = secretGame();
    for (const id of ids) {
      const json = JSON.stringify(buildView(room, id));
      expect(json).not.toContain(`SECRET-${id}-XYZ`);
      for (const other of ids.filter((o) => o !== id)) {
        expect(json).toContain(`SECRET-${other}-XYZ`);
      }
    }
  });

  it('shows "???" on the own seat and the text on other seats', () => {
    const room = secretGame();
    const view = buildView(room, 'b');
    expect(view.seats.find((s) => s.id === 'b')!.note).toBe(HIDDEN_NOTE);
    expect(view.seats.find((s) => s.id === 'c')!.note).toBe('SECRET-c-XYZ');
  });

  it('shows the own note after a correct guess', () => {
    const room = secretGame();
    act(room, 'b', { t: 'guess', turn: 1, text: 'SECRET-b-XYZ' });
    const view = buildView(room, 'b');
    expect(view.seats.find((s) => s.id === 'b')).toMatchObject({ note: 'SECRET-b-XYZ', place: 1 });
  });

  it('shows only the note that you wrote in the writing phase', () => {
    const room = lobby(ids);
    act(room, 'a', { t: 'start' });
    act(room, 'a', { t: 'write', text: 'SECRET-b-XYZ' });
    act(room, 'c', { t: 'write', text: 'SECRET-d-XYZ' });
    const forA = buildView(room, 'a');
    expect(forA.seats.find((s) => s.id === 'b')!.note).toBe('SECRET-b-XYZ');
    expect(JSON.stringify(forA)).not.toContain('SECRET-d-XYZ');
    expect(JSON.stringify(buildView(room, 'b'))).not.toContain('SECRET-');
    expect(forA.writing).toEqual({ target: 'b', submitted: ['a', 'c'], waitingFor: ['b', 'd'] });
  });

  it('shows all notes to a spectator', () => {
    const room = secretGame();
    join(room, profile('z'), 0);
    const view = buildView(room, 'z');
    expect(view.youAre).toBe('spectator');
    expect(view.seats.map((s) => s.note)).toEqual(ids.map((id) => `SECRET-${id}-XYZ`));
  });

  it('shows the tally and the own vote, but not the votes of others', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'a', { t: 'vote', turn: 1, answer: 'yes' });
    act(room, 'c', { t: 'vote', turn: 1, answer: 'no' });
    const view = buildView(room, 'a');
    expect(view.turn).toMatchObject({ tally: { yes: 1, no: 1, maybe: 0 }, myVote: 'yes', voters: ['a', 'c'] });
  });

  it('sends the question history only to its owner', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'b', { t: 'ask', turn: 1, text: 'Am I PRIVATE-Q?' });
    act(room, 'b', { t: 'pass', turn: 1 });
    expect(buildView(room, 'b').myQuestions).toHaveLength(1);
    expect(JSON.stringify(buildView(room, 'a'))).not.toContain('PRIVATE-Q');
  });

  it('sends the guess history to all', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'b', { t: 'guess', turn: 1, text: 'Batman' });
    expect(buildView(room, 'c').guesses).toEqual([{ turn: 1, userId: 'b', text: 'Batman', correct: false }]);
  });

  it('asks the writer for a hint when one is due', () => {
    const room = playing(['a', 'b', 'c']);
    room.settings.hintAfter = 1;
    act(room, 'b', { t: 'guess', turn: 1, text: 'Batman' });
    expect(buildView(room, 'a').seats.find((s) => s.id === 'b')!.askHint).toBe(true);
    expect(buildView(room, 'c').seats.find((s) => s.id === 'b')!.askHint).toBe(false);
  });

  it('shows all notes and the results at the end', () => {
    const room = secretGame();
    act(room, 'a', { t: 'end' });
    const view = buildView(room, 'a');
    expect(view.seats.find((s) => s.id === 'a')!.note).toBe('SECRET-a-XYZ');
    expect(view.results!.map((r) => r.place)).toEqual([1, 1, 1, 1]);
  });
});
