// The end of the game: the scoreboard and "Play again".

import type { RoomView } from '@sticky-heads/shared';
import { avatar, esc, nameOf, ordinal } from './dom.js';

export function endCenter(view: RoomView): string {
  const winner = view.results?.find((r) => r.place === 1);
  return `<div class="center-title">Game over</div>
    ${winner ? `<div class="center-sub">${esc(nameOf(view, winner.id))} got it first</div>` : ''}`;
}

export function endPanel(view: RoomView): string {
  const rows = (view.results ?? [])
    .map(
      (r) => `<tr>
      <td class="place">${ordinal(r.place)}</td>
      <td class="who">${avatar(r, 32)}<span>${esc(r.id === view.you ? `${r.name} (you)` : r.name)}</span></td>
      <td class="was"><span class="note-chip">${esc(r.note)}</span><small>by ${esc(nameOf(view, r.writerId))}</small></td>
      <td class="num">${r.questions}</td>
      <td class="num">${r.wrongGuesses}</td>
    </tr>`,
    )
    .join('');
  const host = view.hostId === view.you;
  return `<div class="panel">
    <h2>Scoreboard</h2>
    <div class="scroll-x"><table class="scores">
      <thead><tr><th>Place</th><th>Player</th><th>Was</th><th class="num">Questions</th><th class="num">Wrong</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    ${
      host
        ? `<div class="row"><button class="btn" data-action="shuffle">Shuffle seats</button><button class="btn btn-primary" data-action="again">Play again</button></div>
           <p class="muted">Shuffle to get a new writer. Without a shuffle, the same player picks your name again.</p>`
        : `<p class="waiting">Waiting for ${esc(nameOf(view, view.hostId))} to start the next round.</p>`
    }
  </div>`;
}
