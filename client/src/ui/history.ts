// The guess history (public) and the question history of the viewer (private).

import type { RoomView } from '@sticky-heads/shared';
import { esc, nameOf } from './dom.js';

export function historyPanel(view: RoomView): string {
  if (view.phase !== 'playing' && view.phase !== 'ended') return '';
  const guesses = view.guesses
    .slice()
    .reverse()
    .map(
      (g) => `<li class="${g.correct ? 'right' : 'wrong'}">
        <span class="who">${esc(nameOf(view, g.userId))}</span>
        <span class="what">${esc(g.text)}</span>
        <span class="mark">${g.correct ? 'Right' : 'Wrong'}</span>
      </li>`,
    )
    .join('');
  const questions = view.myQuestions
    .slice()
    .reverse()
    .map(
      (q) => `<li>
        <span class="what">${q.text ? esc(q.text) : '<i>Asked in voice</i>'}</span>
        <span class="mini-tally"><b class="tally-yes">Yes ${q.tally.yes}</b><b class="tally-no">No ${q.tally.no}</b><b class="tally-maybe">Maybe ${q.tally.maybe}</b></span>
      </li>`,
    )
    .join('');
  const showQuestions = view.youAre === 'player';
  return `<div class="history">
    ${
      showQuestions
        ? `<section><h3>Your questions <small>only you see these</small></h3>
      ${questions ? `<ol class="log">${questions}</ol>` : '<p class="muted">Your questions and their answers show here.</p>'}</section>`
        : ''
    }
    <section><h3>Guesses <small>all players see these</small></h3>
      ${guesses ? `<ol class="log">${guesses}</ol>` : '<p class="muted">No guesses yet.</p>'}</section>
  </div>`;
}
