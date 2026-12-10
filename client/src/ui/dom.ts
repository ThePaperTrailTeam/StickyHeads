// Small helpers to build HTML strings safely.

import type { PersonView, RoomView } from '@sticky-heads/shared';

export function esc(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const text = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : name.slice(0, 2);
  return text.toUpperCase();
}

// A stable number for a text, for example a user id.
export function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// The pastel colours of the avatars in the brand art: background and text.
export const AVATAR_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['#85b7eb', '#0c447c'],
  ['#5dcaa5', '#085041'],
  ['#ed93b1', '#72243e'],
  ['#afa9ec', '#3c3489'],
  ['#97c459', '#27500a'],
  ['#f0997b', '#712b13'],
];

// The colour pair of a user. It is the same on each screen and in each round.
export function avatarColor(id: string): readonly [string, string] {
  return AVATAR_COLORS[hash(id) % AVATAR_COLORS.length]!;
}

// The Discord profile picture, or the initials when there is no picture.
// Without a size, the style sheet sets the size.
export function avatar(p: Pick<PersonView, 'name' | 'avatarUrl'> & { id?: string }, size?: number): string {
  const box = size ? `width:${size}px;height:${size}px;` : '';
  if (p.avatarUrl) {
    return `<img class="avatar" style="${box}" src="${esc(p.avatarUrl)}" alt="" draggable="false" referrerpolicy="no-referrer">`;
  }
  const [bg, fg] = avatarColor(p.id ?? p.name);
  const font = size ? `font-size:${Math.round(size / 2.6)}px;` : '';
  return `<span class="avatar avatar-text" style="${box}${font}background:${bg};color:${fg}"><span>${esc(initials(p.name))}</span></span>`;
}

export function nameOf(view: RoomView, id: string | null | undefined): string {
  if (!id) return '';
  if (id === view.you) return 'You';
  return (
    view.seats.find((s) => s.id === id)?.name ??
    view.spectators.find((s) => s.id === id)?.name ??
    'Someone'
  );
}

export function personOf(view: RoomView, id: string): PersonView | undefined {
  return view.seats.find((s) => s.id === id) ?? view.spectators.find((s) => s.id === id);
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix = ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10];
  return `${n}${suffix ?? 'th'}`;
}

export function list(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
