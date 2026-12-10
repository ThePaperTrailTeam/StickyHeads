// The table: the seats on an ellipse, with a sticky note over each avatar.
// The viewer always sits at the bottom. On a narrow screen the seats become
// a grid of cards in seat order.

import type { RoomView, SeatView } from '@sticky-heads/shared';
import { avatar, esc, ordinal } from './dom.js';

// The position of seat `index` in percent of the table, with the viewer at the bottom.
export function seatPosition(index: number, count: number, viewerIndex: number): { x: number; y: number } {
  const step = (2 * Math.PI) / Math.max(count, 1);
  const angle = Math.PI / 2 + (index - Math.max(viewerIndex, 0)) * step;
  return { x: 50 + 40 * Math.cos(angle), y: 50 + 37 * Math.sin(angle) };
}

function noteHtml(view: RoomView, seat: SeatView): string {
  if (seat.note === null) {
    if (view.phase === 'writing') {
      const done = view.writing?.submitted.includes(writerOf(view, seat.id) ?? '') ?? false;
      return `<div class="note note-blank">${done ? 'Ready' : '...'}</div>`;
    }
    return '';
  }
  const hidden = seat.note === '???';
  const cls = ['note', hidden ? 'note-hidden' : '', seat.place !== null ? 'note-done' : ''].join(' ');
  const len = seat.note.length;
  const size = len > 28 ? 'note-xs' : len > 18 ? 'note-sm' : len > 10 ? 'note-md' : '';
  return `<div class="${cls} ${size}" style="--tilt:${tilt(seat.id)}deg">${esc(seat.note)}</div>`;
}

function writerOf(view: RoomView, target: string): string | null {
  const i = view.seats.findIndex((s) => s.id === target);
  if (i < 0 || view.seats.length < 2) return null;
  return view.seats[(i - 1 + view.seats.length) % view.seats.length]!.id;
}

// A stable small tilt for each player, from the user id.
export function tilt(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 9) - 4) * 1.2;
}

function badges(view: RoomView, seat: SeatView): string {
  const out: string[] = [];
  if (seat.id === view.hostId) out.push('<span class="badge badge-host">Host</span>');
  if (seat.place !== null) out.push(`<span class="badge badge-place">${ordinal(seat.place)}</span>`);
  if (!seat.connected) out.push('<span class="badge badge-off">Away</span>');
  return out.join('');
}

function seatHtml(view: RoomView, seat: SeatView, style: string): string {
  const active = view.turn?.activeId === seat.id;
  const voted = view.turn?.voters.includes(seat.id) ?? false;
  const cls = [
    'seat',
    active ? 'seat-active' : '',
    seat.id === view.you ? 'seat-me' : '',
    seat.connected ? '' : 'seat-away',
    voted ? 'seat-voted' : '',
  ].join(' ');
  const hint = seat.hint ? `<div class="seat-hint" title="Hint">${esc(seat.hint)}</div>` : '';
  return `<div class="${cls}" style="${style}" data-seat="${esc(seat.id)}">
    ${noteHtml(view, seat)}
    <div class="seat-face">${avatar(seat, 60)}${active ? '<span class="ring"></span>' : ''}</div>
    <div class="seat-name">${esc(seat.id === view.you ? `${seat.name} (you)` : seat.name)}</div>
    <div class="seat-badges">${badges(view, seat)}</div>
    ${hint}
  </div>`;
}

export function renderTable(view: RoomView, center: string, compact: boolean): string {
  const me = view.seats.findIndex((s) => s.id === view.you);
  if (compact) {
    const cards = view.seats.map((seat) => seatHtml(view, seat, '')).join('');
    return `<div class="table table-grid"><div class="table-center">${center}</div><div class="grid">${cards}</div></div>`;
  }
  const seats = view.seats
    .map((seat, i) => {
      const { x, y } = seatPosition(i, view.seats.length, me);
      return seatHtml(view, seat, `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%`);
    })
    .join('');
  return `<div class="table table-circle" data-count="${view.seats.length}"><div class="table-center">${center}</div>${seats}</div>`;
}
