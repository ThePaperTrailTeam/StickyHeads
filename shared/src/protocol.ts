// The WebSocket protocol between the client and the server.
// Each message is one JSON text frame with a `t` field.

import type { CategoryId, Settings, TurnSeconds } from './settings.js';

export const PROTOCOL_VERSION = 1;

export type Phase = 'lobby' | 'writing' | 'playing' | 'ended';
export type Answer = 'yes' | 'no' | 'maybe';

// Messages from the client to the server.
export type ClientMessage =
  | { t: 'hello'; v: number; accessToken: string; instanceId: string }
  | {
      t: 'settings';
      category: CategoryId;
      customCategory: string | null;
      turnSeconds: TurnSeconds;
      hints: boolean;
      hintAfter: number;
    }
  | { t: 'shuffle' }
  | { t: 'start' }
  | { t: 'write'; text: string }
  | { t: 'ask'; turn: number; text: string }
  | { t: 'vote'; turn: number; answer: Answer }
  | { t: 'guess'; turn: number; text: string }
  | { t: 'pass'; turn: number }
  | { t: 'approve'; turn: number; ok: boolean }
  | { t: 'hint'; target: string; text: string }
  | { t: 'end' }
  | { t: 'again' }
  | { t: 'ping' };

export type EventKind =
  | 'correct'
  | 'wrong'
  | 'close'
  | 'pass'
  | 'hint'
  | 'hostChanged'
  | 'left';

export interface GameEvent {
  kind: EventKind;
  userId: string;
  text?: string;
}

export type ErrorCode =
  | 'bad_message'
  | 'bad_version'
  | 'auth_failed'
  | 'not_host'
  | 'wrong_phase'
  | 'not_player'
  | 'not_your_turn'
  | 'old_turn'
  | 'not_allowed'
  | 'too_few_players'
  | 'bad_text';

// Messages from the server to the client.
export type ServerMessage =
  | { t: 'welcome'; you: string; serverTime: number }
  | { t: 'view'; rev: number; view: RoomView }
  | { t: 'event'; event: GameEvent }
  | { t: 'error'; code: ErrorCode; message: string }
  | { t: 'pong'; serverTime: number };

export interface PersonView {
  id: string;
  name: string;
  avatarUrl: string;
  connected: boolean;
}

export interface SeatView extends PersonView {
  // "???" for your own note before you guess it.
  // null when the note is not known yet, or not visible in this phase.
  note: string | null;
  writerId: string | null;
  place: number | null;
  questions: number;
  wrongGuesses: number;
  hint: string | null;
  // True when the viewer wrote this note and can give a hint now.
  askHint: boolean;
}

// One question of a player and the answers that the player got.
// Only that player sees this record.
export interface QuestionRecord {
  turn: number;
  text: string | null;
  tally: Record<Answer, number>;
}

// One guess. All people in the room see this record.
export interface GuessRecord {
  turn: number;
  userId: string;
  text: string;
  correct: boolean;
}

export interface TurnView {
  number: number;
  activeId: string;
  // The question that the active player typed. It is optional.
  question: string | null;
  endsAt: number | null;
  tally: Record<Answer, number>;
  voters: string[];
  myVote: Answer | null;
  pending: { text: string; approverId: string; endsAt: number } | null;
}

export interface WritingView {
  target: string | null;
  submitted: string[];
  waitingFor: string[];
}

export interface ResultRow {
  id: string;
  name: string;
  avatarUrl: string;
  place: number;
  note: string;
  writerId: string;
  questions: number;
  wrongGuesses: number;
}

export interface RoomView {
  phase: Phase;
  you: string;
  youAre: 'player' | 'spectator';
  hostId: string;
  settings: Settings;
  round: number;
  seats: SeatView[];
  spectators: PersonView[];
  writing: WritingView | null;
  turn: TurnView | null;
  results: ResultRow[] | null;
  // The questions of the viewer in this round, oldest first.
  myQuestions: QuestionRecord[];
  // All guesses of this round, oldest first.
  guesses: GuessRecord[];
}
