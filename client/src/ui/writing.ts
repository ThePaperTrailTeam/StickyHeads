// The writing phase: each player writes a name for the next player.

import { MAX_NOTE_LENGTH, categoryLabel, type RoomView } from '@sticky-heads/shared';
import { avatar, esc, list, nameOf, personOf } from './dom.js';

export function writingCenter(view: RoomView): string {
  const w = view.writing!;
  return `<div class="center-title">Write the names</div>
    <div class="center-sub">${w.submitted.length} of ${view.seats.length} ready</div>`;
}

export function writingPanel(view: RoomView, draft: string): string {
  const w = view.writing!;
  const waiting = w.waitingFor.map((id) => nameOf(view, id));
  const status = waiting.length
    ? `<p class="waiting">Waiting for ${esc(list(waiting))}</p>`
    : '';
  if (!w.target) {
    return `<div class="panel"><h2>The players write the names</h2>${status}<p class="muted">You watch this round. You get a seat in the next round.</p></div>`;
  }
  const target = personOf(view, w.target)!;
  const mine = view.seats.find((s) => s.id === w.target)?.note ?? null;
  return `<div class="panel">
    <div class="write-target">${avatar(target, 48)}<div>
      <h2>Pick a name for ${esc(target.name)}</h2>
      <p class="muted">Category: ${esc(categoryLabel(view.settings))}. ${esc(target.name)} must not see it.</p>
    </div></div>
    <form class="row" data-form="write">
      <input name="text" data-key="write" maxlength="${MAX_NOTE_LENGTH}" autocomplete="off" placeholder="Darth Vader" value="${esc(draft)}" required>
      <button class="btn btn-primary" type="submit">${mine ? 'Change' : 'Stick it'}</button>
    </form>
    ${mine ? `<p class="ok">Your note: <b>${esc(mine)}</b>. You can change it until all notes are in.</p>` : ''}
    ${status}
  </div>`;
}
