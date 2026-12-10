// The writing phase: each player writes a name for the next player.

import { MAX_NOTE_LENGTH, categoryLabel, type RoomView } from '@sticky-heads/shared';
import { noteSize } from './circle.js';
import { avatar, esc, list, nameOf, personOf } from './dom.js';

export function writingCenter(view: RoomView): string {
  const w = view.writing!;
  const total = w.submitted.length + w.waitingFor.length;
  const pct = total ? Math.round((w.submitted.length / total) * 100) : 0;
  return `<div class="center-title">Write the names</div>
    <div class="center-sub">${w.submitted.length} of ${total} notes are on</div>
    <div class="progress"><span style="width:${pct}%"></span></div>`;
}

// One line for each writer: who is done and who still writes.
function writers(view: RoomView): string {
  const w = view.writing!;
  const waiting = w.waitingFor.map((id) => nameOf(view, id));
  const head = waiting.length ? `Still writing: ${esc(list(waiting))}` : 'All notes are on';
  const rows = view.seats
    .filter((s) => w.submitted.includes(s.id) || w.waitingFor.includes(s.id))
    .map((s) => {
      const done = w.submitted.includes(s.id);
      return `<li class="${done ? 'is-done' : 'is-writing'}">${avatar(s, 28)}<span class="who">${esc(nameOf(view, s.id))}</span><span class="state">${done ? 'Done' : 'Writing'}</span></li>`;
    })
    .join('');
  return `<div class="panel writers-panel">
    <h3>${head}</h3>
    <ul class="writers">${rows}</ul>
  </div>`;
}

export function writingPanel(view: RoomView, draft: string): string {
  const w = view.writing!;
  if (!w.target) {
    return `<div class="panel"><p class="eyebrow">Round ${view.round + 1}</p><h2>The players write the names</h2><p class="muted">You watch this round. You get a seat in the next round.</p></div>${writers(view)}`;
  }
  const target = personOf(view, w.target)!;
  const mine = view.seats.find((s) => s.id === w.target)?.note ?? null;
  const preview = mine
    ? `<div class="write-done">
        <div class="note note-preview ${noteSize(mine)}"><span class="note-text">${esc(mine)}</span></div>
        <p class="ok">Your note is on ${esc(target.name)}. You can change it until all notes are on.</p>
      </div>`
    : '';
  return `<div class="panel panel-ask">
    <p class="eyebrow">Round ${view.round + 1}</p>
    <div class="write-target">${avatar(target, 48)}<div>
      <h2>Pick a name for ${esc(target.name)}</h2>
      <p class="muted">Category: ${esc(categoryLabel(view.settings))}. ${esc(target.name)} must not see it.</p>
    </div></div>
    <form class="row" data-form="write">
      <input name="text" data-key="write" maxlength="${MAX_NOTE_LENGTH}" autocomplete="off" placeholder="Darth Vader" value="${esc(draft)}" required>
      <button class="btn btn-primary" type="submit">${mine ? 'Change' : 'Stick it'}</button>
    </form>
    ${preview}
  </div>${writers(view)}`;
}
