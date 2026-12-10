// Builds what one person sees of a room. This is the only place that turns
// room state into data for a client. A player never gets the own note
// before the player guesses it.

import type { PersonView, ResultRow, RoomView, SeatView, TurnView, WritingView } from '@sticky-heads/shared';
import { nextSeat } from './circle.js';
import { hintDue, isConnected, tally } from './room.js';
import type { Room, UserId } from './types.js';

export const HIDDEN_NOTE = '???';

function person(room: Room, id: UserId): PersonView {
  const p = room.people.get(id);
  return {
    id,
    name: p?.name ?? 'Gone',
    avatarUrl: p?.avatarUrl ?? '',
    connected: isConnected(p),
  };
}

function place(room: Room, id: UserId): number | null {
  if (room.results) return room.results.find((r) => r.id === id)?.place ?? null;
  const i = room.game?.finished.indexOf(id) ?? -1;
  return i >= 0 ? i + 1 : null;
}

// The rule for the text on a note. See docs/design.md, section 4.
function noteFor(room: Room, viewer: UserId, target: UserId): { note: string | null; writerId: string | null } {
  const note = room.notes.get(target);
  if (!note) return { note: null, writerId: null };
  const spectator = room.people.get(viewer)?.role !== 'player';
  switch (room.phase) {
    case 'lobby':
      return { note: null, writerId: null };
    case 'writing':
      return note.writerId === viewer ? { note: note.text, writerId: viewer } : { note: null, writerId: null };
    case 'playing': {
      const own = target === viewer && !spectator;
      const guessed = room.game?.finished.includes(target) ?? false;
      return { note: own && !guessed ? HIDDEN_NOTE : note.text, writerId: note.writerId };
    }
    case 'ended':
      return { note: note.text, writerId: note.writerId };
  }
}

function seatView(room: Room, viewer: UserId, id: UserId): SeatView {
  const stats = room.game?.stats.get(id);
  const { note, writerId } = noteFor(room, viewer, id);
  return {
    ...person(room, id),
    note,
    writerId,
    place: place(room, id),
    questions: stats?.questions ?? 0,
    wrongGuesses: stats?.wrongGuesses ?? 0,
    hint: stats?.hint ?? null,
    askHint: writerId === viewer && hintDue(room, id),
  };
}

function writingView(room: Room, viewer: UserId): WritingView | null {
  if (room.phase !== 'writing') return null;
  const submitted: string[] = [];
  const waitingFor: string[] = [];
  for (const id of room.seats) {
    const target = nextSeat(room.seats, id);
    const done = target !== null && room.notes.get(target)?.writerId === id;
    (done ? submitted : waitingFor).push(id);
  }
  return {
    target: room.seats.includes(viewer) ? nextSeat(room.seats, viewer) : null,
    submitted,
    waitingFor,
  };
}

function turnView(room: Room, viewer: UserId): TurnView | null {
  if (room.phase !== 'playing' || !room.game) return null;
  const turn = room.game.turn;
  return {
    number: turn.number,
    activeId: turn.activeId,
    question: turn.question,
    endsAt: turn.endsAt,
    tally: tally(turn.votes),
    voters: [...turn.votes.keys()],
    myVote: turn.votes.get(viewer) ?? null,
    pending: turn.pending ? { ...turn.pending } : null,
  };
}

function resultRows(room: Room): ResultRow[] | null {
  if (!room.results) return null;
  return room.results.map((r) => {
    const stats = room.game?.stats.get(r.id);
    const note = room.notes.get(r.id);
    return {
      ...person(room, r.id),
      place: r.place,
      note: note?.text ?? '',
      writerId: note?.writerId ?? '',
      questions: stats?.questions ?? 0,
      wrongGuesses: stats?.wrongGuesses ?? 0,
    };
  });
}

export function buildView(room: Room, viewer: UserId): RoomView {
  const me = room.people.get(viewer);
  return {
    phase: room.phase,
    you: viewer,
    youAre: me?.role === 'player' ? 'player' : 'spectator',
    hostId: room.hostId,
    settings: { ...room.settings },
    round: room.round,
    seats: room.seats.map((id) => seatView(room, viewer, id)),
    spectators: [...room.people.values()]
      .filter((p) => p.role === 'spectator')
      .map((p) => person(room, p.id)),
    writing: writingView(room, viewer),
    turn: turnView(room, viewer),
    results: resultRows(room),
    myQuestions: (room.game?.questions.get(viewer) ?? []).map((q) => ({ ...q, tally: { ...q.tally } })),
    guesses: (room.game?.guesses ?? []).map((g) => ({ ...g })),
  };
}
