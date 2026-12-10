// The lobby: the host sets the game up and starts it.

import {
  CATEGORIES,
  HINT_AFTER_MAX,
  HINT_AFTER_MIN,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MIN_PLAYERS,
  TURN_SECONDS,
  categoryLabel,
  type RoomView,
} from '@sticky-heads/shared';
import { esc, nameOf } from './dom.js';

function seconds(s: number): string {
  return s === 0 ? 'No timer' : `${s} s`;
}

export function lobbyCenter(view: RoomView): string {
  return `<div class="center-title">Lobby</div>
    <div class="center-sub">${view.seats.length} of 12 players</div>
    <div class="center-sub">Category: ${esc(categoryLabel(view.settings))}</div>`;
}

export function lobbyPanel(view: RoomView): string {
  const host = view.hostId === view.you;
  const s = view.settings;
  const intro = `<p class="muted">Each person who opens the activity gets a seat. The player before you picks your name.</p>`;
  if (!host) {
    return `<div class="panel">
      <h2>Waiting for ${esc(nameOf(view, view.hostId))} to start</h2>
      ${intro}
      <ul class="facts">
        <li>Category: <b>${esc(categoryLabel(s))}</b></li>
        <li>Turn timer: <b>${seconds(s.turnSeconds)}</b></li>
        <li>Hints: <b>${s.hints ? `on, after ${s.hintAfter} wrong guesses` : 'off'}</b></li>
      </ul>
    </div>`;
  }
  const options = CATEGORIES.map(
    (c) => `<option value="${c.id}" ${c.id === s.category ? 'selected' : ''}>${esc(c.label)}</option>`,
  ).join('');
  const timers = TURN_SECONDS.map(
    (t) => `<option value="${t}" ${t === s.turnSeconds ? 'selected' : ''}>${seconds(t)}</option>`,
  ).join('');
  const hintAfter = Array.from({ length: HINT_AFTER_MAX - HINT_AFTER_MIN + 1 }, (_, i) => i + HINT_AFTER_MIN)
    .map((n) => `<option value="${n}" ${n === s.hintAfter ? 'selected' : ''}>${n}</option>`)
    .join('');
  const enough = view.seats.length >= MIN_PLAYERS;
  return `<div class="panel">
    <h2>Set up the game</h2>
    ${intro}
    <form class="settings" data-form="settings">
      <label>Category<select name="category" data-action="settings">${options}</select></label>
      ${
        s.category === 'custom'
          ? `<label>Your category<input name="customCategory" data-key="custom" maxlength="${MAX_CUSTOM_CATEGORY_LENGTH}" value="${esc(s.customCategory ?? '')}" placeholder="Cartoon dogs" data-action-change="settings"></label>`
          : ''
      }
      <label>Turn timer<select name="turnSeconds" data-action="settings">${timers}</select></label>
      <label class="check"><input type="checkbox" name="hints" ${s.hints ? 'checked' : ''} data-action="settings"> Hints</label>
      <label>Hint after wrong guesses<select name="hintAfter" data-action="settings" ${s.hints ? '' : 'disabled'}>${hintAfter}</select></label>
    </form>
    <div class="row">
      <button class="btn" data-action="shuffle">Shuffle seats</button>
      <button class="btn btn-primary" data-action="start" ${enough ? '' : 'disabled'}>Start game</button>
    </div>
    ${enough ? '' : `<p class="muted">You need ${MIN_PLAYERS} players or more.</p>`}
  </div>`;
}
