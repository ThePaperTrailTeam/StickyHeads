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

// The Discord profile picture, or the initials when there is no picture.
export function avatar(p: Pick<PersonView, 'name' | 'avatarUrl'>, size = 56): string {
  const style = `width:${size}px;height:${size}px`;
  if (p.avatarUrl) {
    return `<img class="avatar" style="${style}" src="${esc(p.avatarUrl)}" alt="" draggable="false" referrerpolicy="no-referrer">`;
  }
  return `<span class="avatar avatar-text" style="${style};font-size:${Math.round(size / 2.8)}px">${esc(initials(p.name))}</span>`;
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
