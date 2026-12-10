import { describe, expect, it } from 'vitest';
import { apply } from '../src/game/room.js';
import { act, playing } from './helpers.js';

describe('history', () => {
  it('records the typed question and the tally for the asker', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'b', { t: 'ask', turn: 1, text: '  Am I a person? ' });
    act(room, 'a', { t: 'vote', turn: 1, answer: 'yes' });
    act(room, 'c', { t: 'vote', turn: 1, answer: 'no' });
    act(room, 'b', { t: 'pass', turn: 1 });
    expect(room.game!.questions.get('b')).toEqual([
      { turn: 1, text: 'Am I a person?', tally: { yes: 1, no: 1, maybe: 0 } },
    ]);
    expect(room.game!.questions.get('c')).toEqual([]);
  });

  it('records a turn with no typed question', () => {
    const room = playing(['a', 'b']);
    act(room, 'a', { t: 'vote', turn: 1, answer: 'maybe' });
    act(room, 'b', { t: 'guess', turn: 1, text: 'Batman' });
    expect(room.game!.questions.get('b')).toEqual([
      { turn: 1, text: null, tally: { yes: 0, no: 0, maybe: 1 } },
    ]);
  });

  it('lets only the active player type the question', () => {
    const room = playing(['a', 'b']);
    expect(apply(room, 'a', { t: 'ask', turn: 1, text: 'Hi' }, 0).error?.code).toBe('not_your_turn');
  });

  it('records each guess with the result', () => {
    const room = playing(['a', 'b', 'c']);
    act(room, 'b', { t: 'guess', turn: 1, text: 'Batman' });
    act(room, 'c', { t: 'guess', turn: 2, text: 'Name of c' });
    expect(room.game!.guesses).toEqual([
      { turn: 1, userId: 'b', text: 'Batman', correct: false },
      { turn: 2, userId: 'c', text: 'Name of c', correct: true },
    ]);
  });
});
