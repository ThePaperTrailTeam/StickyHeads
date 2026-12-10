// The state of one game room on the server. One room exists for each
// Discord Activity instance.

import type { Answer, Phase, Settings } from '@sticky-heads/shared';

export type UserId = string;

export interface Person {
  id: UserId;
  name: string;
  avatarUrl: string;
  role: 'player' | 'spectator';
  sockets: number;
  disconnectedAt: number | null;
}

export interface Note {
  text: string;
  writerId: UserId;
}

export interface Stats {
  questions: number;
  wrongGuesses: number;
  hint: string | null;
}

export interface Pending {
  text: string;
  approverId: UserId;
  endsAt: number;
}

export interface Turn {
  number: number;
  activeId: UserId;
  endsAt: number | null;
  votes: Map<UserId, Answer>;
  pending: Pending | null;
}

export interface GameState {
  turn: Turn;
  finished: UserId[];
  stats: Map<UserId, Stats>;
}

export interface Result {
  id: UserId;
  place: number;
}

export interface Room {
  instanceId: string;
  phase: Phase;
  hostId: UserId;
  // The circle, clockwise. Only players have a seat.
  seats: UserId[];
  people: Map<UserId, Person>;
  settings: Settings;
  round: number;
  // target -> note. Filled in the writing phase, read in the play phase.
  notes: Map<UserId, Note>;
  game: GameState | null;
  results: Result[] | null;
  rev: number;
}
