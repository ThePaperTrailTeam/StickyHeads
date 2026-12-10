// The lobby: the host sets the game up and starts it.

import {
  CATEGORIES,
  HINT_AFTER_MAX,
  HINT_AFTER_MIN,
  MAX_PLAYERS,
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
  const count = view.seats.length;
  return `<div class="wordmark"><span>Sticky</span> Heads</div>
    <div class="center-sub">${count} of ${MAX_PLAYERS} players</div>
    <div class="chip">${esc(categoryLabel(view.settings))}</div>`;
}

const HOW = `<ol class="steps">
  <li>The player before you picks your name.</li>
  <li>You see each note but your own.</li>
  <li>Ask yes or no questions. Guess who you are.</li>
</ol>`;

export function lobbyPanel(view: RoomView): string {
  const host = view.hostId === view.you;
  const s = view.settings;
  if (!host) {
    return `<div class="panel">
      <p class="eyebrow">Lobby</p>
      <h2>Waiting for ${esc(nameOf(view, view.hostId))} to start</h2>
      ${HOW}
      <dl class="facts">
        <div><dt>Category</dt><dd>${esc(categoryLabel(s))}</dd></div>
        <div><dt>Turn timer</dt><dd>${seconds(s.turnSeconds)}</dd></div>
        <div><dt>Hints</dt><dd>${s.hints ? `After ${s.hintAfter} wrong guesses` : 'Off'}</dd></div>
      </dl>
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
    <p class="eyebrow">Lobby</p>
    <h2>Set up the game</h2>
    ${HOW}
    <form class="settings" data-form="settings">
      <label class="field-wide">Category<select name="category" data-action="settings">${options}</select></label>
      ${
        s.category === 'custom'
          ? `<label class="field-wide">Your category<input name="customCategory" data-key="custom" maxlength="${MAX_CUSTOM_CATEGORY_LENGTH}" value="${esc(s.customCategory ?? '')}" placeholder="Cartoon dogs" data-action-change="settings"></label>`
          : ''
      }
      <label>Turn timer<select name="turnSeconds" data-action="settings">${timers}</select></label>
      <label>Hint after wrong guesses<select name="hintAfter" data-action="settings" ${s.hints ? '' : 'disabled'}>${hintAfter}</select></label>
      <label class="check field-wide"><input type="checkbox" name="hints" ${s.hints ? 'checked' : ''} data-action="settings"> Hints from the writer</label>
    </form>
    <div class="row row-actions">
      <button class="btn" data-action="shuffle">Shuffle seats</button>
      <button class="btn btn-primary btn-wide" data-action="start" ${enough ? '' : 'disabled'}>Start game</button>
    </div>
    ${enough ? '' : `<p class="muted">You need ${MIN_PLAYERS} players or more.</p>`}
  </div>`;
}
