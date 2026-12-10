// The end of the game: the scoreboard and "Play again".

import type { ResultRow, RoomView } from '@sticky-heads/shared';
import { avatar, esc, nameOf, ordinal } from './dom.js';

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

// True when the player guessed the name. The players that did not guess
// also have a place, so the place alone does not show this.
function guessed(view: RoomView, r: ResultRow): boolean {
  return view.guesses.some((g) => g.userId === r.id && g.correct);
}

export function endCenter(view: RoomView): string {
  const winner = view.results?.find((r) => r.place === 1 && guessed(view, r));
  return `<div class="center-sub">Round ${view.round + 1}</div>
    <div class="center-title">Game over</div>
    ${winner ? `<div class="center-sub">${esc(nameOf(view, winner.id))} got it first</div>` : '<div class="center-sub">Nobody got it</div>'}`;
}

export function endPanel(view: RoomView): string {
  const rows = (view.results ?? [])
    .map((r) => {
      const ok = guessed(view, r);
      return `<li class="${ok ? 'score-ok' : 'score-miss'} ${r.id === view.you ? 'score-me' : ''}">
      <span class="place place-${ok ? Math.min(r.place, 4) : 'miss'}">${ordinal(r.place)}</span>
      ${avatar(r, 36)}
      <div class="score-main">
        <div class="score-name">${esc(r.id === view.you ? `${r.name} (you)` : r.name)}</div>
        <div class="score-was"><span class="note-chip ${ok ? 'note-chip-done' : ''}">${esc(r.note)}</span><small>by ${esc(nameOf(view, r.writerId))}</small></div>
        <div class="score-stats">${plural(r.questions, 'question', 'questions')}, ${plural(r.wrongGuesses, 'wrong guess', 'wrong guesses')}${ok ? '' : ', no right guess'}</div>
      </div>
    </li>`;
    })
    .join('');
  const host = view.hostId === view.you;
  return `<div class="panel">
    <p class="eyebrow">Round ${view.round + 1}</p>
    <h2>Scoreboard</h2>
    <ol class="scores">${rows}</ol>
    ${
      host
        ? `<div class="row row-actions"><button class="btn" data-action="shuffle">Shuffle seats</button><button class="btn btn-primary btn-wide" data-action="again">Play again</button></div>
           <p class="muted">Shuffle to get a new writer. Without a shuffle, the same player picks your name again.</p>`
        : `<p class="waiting">Waiting for ${esc(nameOf(view, view.hostId))} to start the next round.</p>`
    }
  </div>`;
}
