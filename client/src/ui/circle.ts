// The table: the seats on an ellipse, with a sticky note over each avatar.
// The viewer always sits at the bottom. On a narrow screen the seats become
// a grid of cards in seat order.

import type { RoomView, SeatView } from '@sticky-heads/shared';
import { avatar, esc, hash, ordinal } from './dom.js';

// The position of seat `index` in percent of the table, with the viewer at the bottom.
export function seatPosition(index: number, count: number, viewerIndex: number): { x: number; y: number } {
  const step = (2 * Math.PI) / Math.max(count, 1);
  const angle = Math.PI / 2 + (index - Math.max(viewerIndex, 0)) * step;
  return { x: 50 + 40 * Math.cos(angle), y: 50 + 37 * Math.sin(angle) };
}

// A stable small tilt for each player, from the user id.
export function tilt(id: string): number {
  return ((hash(id) % 9) - 4) * 1.2;
}

// A table with 9 or more players uses smaller avatars and more height.
export const DENSE_COUNT = 9;

// The size of one seat unit, in percent of the table width and height.
// The seats become smaller when more players sit at the table, so that a
// note does not cover the name of the next seat.
export function seatUnits(count: number): { w: number; h: number } {
  if (count < 5) return { w: 2.5, h: 2.75 };
  const gap = Math.sin((2 * Math.PI) / count);
  const dense = count >= DENSE_COUNT;
  return { w: Math.min(2.5, 3.9 * gap), h: Math.min(2.75, (dense ? 3.4 : 2.83) * gap) };
}

// The size step of the note text. A longer name gets smaller letters.
export function noteSize(text: string): string {
  const len = text.length;
  if (len > 26) return 'note-xs';
  if (len > 16) return 'note-sm';
  if (len > 9) return 'note-md';
  return '';
}

// The time when the page first showed each note state. An animation plays
// one time for each state. A later render continues it and does not start
// it again.
const firstSeen = new Map<string, number>();
let seenRound = -1;
const ANIMATION_MS = 700;
const STAGGER_MS = 70;

// Gives the animation style for a new state, or an empty text for an old one.
function entrance(key: string, index: number): string {
  const now = Date.now();
  let start = firstSeen.get(key);
  if (start === undefined) {
    start = now;
    firstSeen.set(key, start);
  }
  const delay = index * STAGGER_MS - (now - start);
  if (delay < -ANIMATION_MS) return '';
  return `animation-delay:${delay}ms;`;
}

// True when the player guessed the name. On the end screen each player has a
// place, so the place alone does not show this.
function guessed(view: RoomView, seat: SeatView): boolean {
  if (seat.place === null) return false;
  if (view.phase !== 'ended') return true;
  return view.guesses.some((g) => g.userId === seat.id && g.correct);
}

function writerOf(view: RoomView, target: string): string | null {
  const i = view.seats.findIndex((s) => s.id === target);
  if (i < 0 || view.seats.length < 2) return null;
  return view.seats[(i - 1 + view.seats.length) % view.seats.length]!.id;
}

function noteHtml(view: RoomView, seat: SeatView, index: number): string {
  const turn = `--tilt:${tilt(seat.id)}deg;`;
  if (seat.note === null) {
    if (view.phase !== 'writing') return '';
    const written = view.writing?.submitted.includes(writerOf(view, seat.id) ?? '') ?? false;
    if (!written) return `<div class="note note-empty" style="${turn}" aria-label="No note yet"></div>`;
    const anim = entrance(`${view.round}:${seat.id}:down`, 0);
    return `<div class="note note-down ${anim ? 'note-stick' : ''}" style="${turn}${anim}" aria-label="The note is on"><i></i><i></i></div>`;
  }
  const hidden = seat.note === '???';
  const done = guessed(view, seat);
  const state = done ? 'done' : hidden ? 'hidden' : 'up';
  // The notes go on one after the other when the play phase starts.
  const anim = entrance(`${view.round}:${seat.id}:${state}`, done ? 0 : index);
  const cls = [
    'note',
    hidden ? 'note-hidden' : noteSize(seat.note),
    done ? 'note-done' : '',
    anim ? (done ? 'note-pop' : 'note-stick') : '',
  ].join(' ');
  const stamp = done && seat.place !== null ? `<span class="note-stamp">${ordinal(seat.place)}</span>` : '';
  return `<div class="${cls}" style="${turn}${anim}"><span class="note-text">${esc(seat.note)}</span>${stamp}</div>`;
}

function badges(view: RoomView, seat: SeatView): string {
  const out: string[] = [];
  if (seat.id === view.hostId) out.push('<span class="badge badge-host">Host</span>');
  if (view.phase === 'writing' && view.writing) {
    if (view.writing.submitted.includes(seat.id)) out.push('<span class="badge badge-ready">Done</span>');
    else if (view.writing.waitingFor.includes(seat.id)) {
      out.push('<span class="badge badge-writing">Writing<span class="dots"><i></i><i></i><i></i></span></span>');
    }
  }
  if (view.phase === 'ended' && seat.place !== null && !guessed(view, seat)) {
    out.push('<span class="badge badge-last">No guess</span>');
  }
  if (!seat.connected) out.push('<span class="badge badge-off">Away</span>');
  return out.join('');
}

function seatHtml(view: RoomView, seat: SeatView, index: number, style: string): string {
  const active = view.turn?.activeId === seat.id;
  const voted = view.turn?.voters.includes(seat.id) ?? false;
  const cls = [
    'seat',
    active ? 'seat-active' : '',
    seat.id === view.you ? 'seat-me' : '',
    seat.connected ? '' : 'seat-away',
    voted ? 'seat-voted' : '',
  ].join(' ');
  const hint = seat.hint ? `<div class="seat-hint"><b>Hint</b> ${esc(seat.hint)}</div>` : '';
  const turnTag = active ? `<span class="turn-tag">${seat.id === view.you ? 'Your turn' : 'Asks now'}</span>` : '';
  return `<div class="${cls}" style="${style}" data-seat="${esc(seat.id)}">
    ${noteHtml(view, seat, index)}
    <div class="seat-face">${avatar(seat)}${active ? '<span class="ring"></span>' : ''}${voted ? '<span class="voted" title="Answered"></span>' : ''}</div>
    <div class="seat-name">${esc(seat.id === view.you ? `${seat.name} (you)` : seat.name)}</div>
    <div class="seat-badges">${turnTag}${badges(view, seat)}</div>
    ${hint}
  </div>`;
}

export function renderTable(view: RoomView, center: string, compact: boolean): string {
  if (view.round !== seenRound || view.phase === 'lobby') {
    firstSeen.clear();
    seenRound = view.round;
  }
  const me = view.seats.findIndex((s) => s.id === view.you);
  if (compact) {
    const cards = view.seats.map((seat, i) => seatHtml(view, seat, i, '')).join('');
    return `<div class="table table-grid"><div class="table-center">${center}</div><div class="grid">${cards}</div></div>`;
  }
  const count = view.seats.length;
  const seats = view.seats
    .map((seat, i) => {
      const { x, y } = seatPosition(i, count, me);
      return seatHtml(view, seat, i, `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%`);
    })
    .join('');
  const unit = seatUnits(count);
  const dense = count >= DENSE_COUNT ? 'table-dense' : '';
  return `<div class="table table-circle ${dense}" data-count="${count}" style="--uw:${unit.w.toFixed(2)};--uh:${unit.h.toFixed(2)}"><div class="felt"></div><div class="seats"><div class="table-center">${center}</div>${seats}</div></div>`;
}
