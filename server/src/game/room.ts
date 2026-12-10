// The rules of the game. The functions in this file change a room and
// return what happened. They do not read the clock, use the network or
// start a timer. The hub gives them the time and sends the results.

import {
  CATEGORIES,
  DEFAULT_SETTINGS,
  HINT_AFTER_MAX,
  HINT_AFTER_MIN,
  MAX_CUSTOM_CATEGORY_LENGTH,
  MAX_GUESS_LENGTH,
  MAX_HINT_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_QUESTION_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  TURN_SECONDS,
  type ClientMessage,
  type ErrorCode,
  type GameEvent,
} from '@sticky-heads/shared';
import { findClockwise, nextSeat, previousSeat, shuffled } from './circle.js';
import type { Answer } from '@sticky-heads/shared';
import { judge } from './match.js';
import type { Person, Room, UserId } from './types.js';

// A person with no open socket for this time leaves the room.
export const LEAVE_AFTER_MS = 60_000;
// The turn moves on when the active player has no socket for this time.
export const SKIP_ACTIVE_AFTER_MS = 10_000;
// The writer has this time to answer "Close enough?".
export const APPROVE_MS = 20_000;

export interface Profile {
  id: UserId;
  name: string;
  avatarUrl: string;
}

export interface Outcome {
  changed: boolean;
  events: GameEvent[];
  error: { code: ErrorCode; message: string } | null;
}

// Collects the result of one action.
export class Step {
  changed = false;
  events: GameEvent[] = [];
  error: Outcome['error'] = null;

  constructor(readonly room: Room, readonly now: number) {}

  change(): void {
    this.changed = true;
  }

  emit(event: GameEvent): void {
    this.events.push(event);
    this.changed = true;
  }

  fail(code: ErrorCode, message: string): void {
    this.error = { code, message };
  }

  done(): Outcome {
    if (this.changed) this.room.rev += 1;
    return { changed: this.changed, events: this.events, error: this.error };
  }
}

export function createRoom(instanceId: string): Room {
  return {
    instanceId,
    phase: 'lobby',
    hostId: '',
    seats: [],
    people: new Map(),
    settings: { ...DEFAULT_SETTINGS },
    round: 0,
    notes: new Map(),
    game: null,
    results: null,
    rev: 0,
  };
}

export function isConnected(person: Person | undefined): boolean {
  return person !== undefined && person.sockets > 0;
}

// A socket of `profile` opened. A new person gets a seat in the lobby when
// a seat is free. In other phases a new person watches.
export function join(room: Room, profile: Profile, now: number): Outcome {
  const step = new Step(room, now);
  const known = room.people.get(profile.id);
  if (known) {
    known.name = profile.name;
    known.avatarUrl = profile.avatarUrl;
    known.sockets += 1;
    known.disconnectedAt = null;
  } else {
    const seat = room.phase === 'lobby' && room.seats.length < MAX_PLAYERS;
    room.people.set(profile.id, {
      ...profile,
      role: seat ? 'player' : 'spectator',
      sockets: 1,
      disconnectedAt: null,
    });
    if (seat) room.seats.push(profile.id);
  }
  if (!room.people.has(room.hostId)) room.hostId = profile.id;
  step.change();
  return step.done();
}

// A socket of `id` closed.
export function disconnect(room: Room, id: UserId, now: number): Outcome {
  const step = new Step(room, now);
  const person = room.people.get(id);
  if (!person) return step.done();
  person.sockets = Math.max(0, person.sockets - 1);
  if (person.sockets === 0) person.disconnectedAt = now;
  step.change();
  return step.done();
}

// Removes a person from the room and closes the circle.
export function leave(step: Step, id: UserId): void {
  const room = step.room;
  const person = room.people.get(id);
  if (!person) return;
  const seatIndex = room.seats.indexOf(id);
  const nextHost =
    room.hostId === id ? pickNewHost(room, id) : null;

  if (seatIndex >= 0) {
    leaveSeat(step, id);
    room.seats.splice(room.seats.indexOf(id), 1);
  }
  room.people.delete(id);
  step.emit({ kind: 'left', userId: id });

  if (room.hostId === id) {
    room.hostId = nextHost ?? '';
    if (nextHost) step.emit({ kind: 'hostChanged', userId: nextHost });
  }
  afterSeatsChanged(step);
}

// The next connected player clockwise, then a connected spectator, then anyone.
function pickNewHost(room: Room, leaving: UserId): UserId | null {
  const seated = findClockwise(
    room.seats,
    leaving,
    (id) => id !== leaving && isConnected(room.people.get(id)),
  );
  if (seated) return seated;
  for (const p of room.people.values()) {
    if (p.id !== leaving && isConnected(p)) return p.id;
  }
  for (const p of room.people.values()) {
    if (p.id !== leaving) return p.id;
  }
  return null;
}

// Phase rules that run before a player loses the seat.
function leaveSeat(step: Step, id: UserId): void {
  const game = step.room.game;
  if (step.room.phase === 'playing' && game && game.turn.activeId === id) {
    advanceTurn(step, id);
  }
}

// Phase rules that run after the circle changed.
function afterSeatsChanged(step: Step): void {
  const room = step.room;
  if (room.phase === 'writing') {
    if (room.seats.length < MIN_PLAYERS) {
      room.phase = 'lobby';
      room.notes.clear();
      return;
    }
    dropStaleNotes(room);
    if (allNotesWritten(room)) startPlay(step);
  }
  if (room.phase === 'playing' && openPlayers(room).length < 2) endGame(step);
}

// In the writing phase, the writer of a note must be the player before the
// target. After a change of the circle, a note from another writer is stale.
function dropStaleNotes(room: Room): void {
  for (const [target, note] of [...room.notes]) {
    if (!room.seats.includes(target) || previousSeat(room.seats, target) !== note.writerId) {
      room.notes.delete(target);
    }
  }
}

function allNotesWritten(room: Room): boolean {
  return room.seats.every((id) => room.notes.has(id));
}

// Runs the rules that depend on the time.
export function tick(room: Room, now: number): Outcome {
  const step = new Step(room, now);
  for (const person of [...room.people.values()]) {
    if (person.disconnectedAt !== null && now - person.disconnectedAt >= LEAVE_AFTER_MS) {
      leave(step, person.id);
    }
  }
  if (room.phase === 'playing' && room.game) tickTurn(step);
  return step.done();
}

function requireHost(step: Step, actor: UserId): boolean {
  if (step.room.hostId !== actor) {
    step.fail('not_host', 'Only the host can do this.');
    return false;
  }
  return true;
}

function requireSeat(step: Step, actor: UserId): boolean {
  if (!step.room.seats.includes(actor)) {
    step.fail('not_player', 'Only a player in the circle can do this.');
    return false;
  }
  return true;
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length === 0 || text.length > max) return null;
  return text;
}

function requirePhase(step: Step, ...phases: Room['phase'][]): boolean {
  if (!phases.includes(step.room.phase)) {
    step.fail('wrong_phase', 'You cannot do this now.');
    return false;
  }
  return true;
}

export function apply(
  room: Room,
  actor: UserId,
  msg: ClientMessage,
  now: number,
  random: () => number = Math.random,
): Outcome {
  const step = new Step(room, now);
  if (!room.people.has(actor)) {
    step.fail('not_player', 'You are not in this room.');
    return step.done();
  }
  switch (msg.t) {
    case 'settings':
      if (requireHost(step, actor) && requirePhase(step, 'lobby')) changeSettings(step, msg);
      break;
    case 'shuffle':
      if (requireHost(step, actor) && requirePhase(step, 'lobby', 'ended')) {
        room.seats = shuffled(room.seats, random);
        step.change();
      }
      break;
    case 'start':
      if (requireHost(step, actor) && requirePhase(step, 'lobby')) startRound(step);
      break;
    case 'write':
      if (requirePhase(step, 'writing') && requireSeat(step, actor)) write(step, actor, msg.text);
      break;
    case 'ask':
      if (requireTurn(step, actor, msg.turn, 'active')) ask(step, msg.text);
      break;
    case 'vote':
      if (requireTurn(step, actor, msg.turn, 'other')) vote(step, actor, msg.answer);
      break;
    case 'pass':
      if (requireTurn(step, actor, msg.turn, 'active')) passTurn(step, true);
      break;
    case 'guess':
      if (requireTurn(step, actor, msg.turn, 'active')) guess(step, actor, msg.text);
      break;
    case 'approve':
      approve(step, actor, msg.turn, msg.ok);
      break;
    case 'hint':
      if (requirePhase(step, 'playing')) giveHint(step, actor, msg.target, msg.text);
      break;
    case 'end':
      if (requireHost(step, actor) && requirePhase(step, 'playing')) endGame(step);
      break;
    case 'again':
      if (requireHost(step, actor) && requirePhase(step, 'ended')) playAgain(step);
      break;
    default:
      step.fail('bad_message', 'This message is not known.');
  }
  return step.done();
}

function changeSettings(step: Step, msg: Extract<ClientMessage, { t: 'settings' }>): void {
  const custom = typeof msg.customCategory === 'string' ? msg.customCategory.trim() : '';
  const ok =
    CATEGORIES.some((c) => c.id === msg.category) &&
    (TURN_SECONDS as readonly number[]).includes(msg.turnSeconds) &&
    typeof msg.hints === 'boolean' &&
    Number.isInteger(msg.hintAfter) &&
    msg.hintAfter >= HINT_AFTER_MIN &&
    msg.hintAfter <= HINT_AFTER_MAX &&
    custom.length <= MAX_CUSTOM_CATEGORY_LENGTH &&
    (msg.category !== 'custom' || custom.length > 0);
  if (!ok) {
    step.fail('bad_message', 'These settings are not valid.');
    return;
  }
  step.room.settings = {
    category: msg.category,
    customCategory: msg.category === 'custom' ? custom : null,
    turnSeconds: msg.turnSeconds,
    hints: msg.hints,
    hintAfter: msg.hintAfter,
  };
  step.change();
}

// Starts the writing phase.
function startRound(step: Step): void {
  const room = step.room;
  if (room.seats.length < MIN_PLAYERS) {
    step.fail('too_few_players', `You need ${MIN_PLAYERS} players or more.`);
    return;
  }
  room.phase = 'writing';
  room.notes.clear();
  room.game = null;
  room.results = null;
  step.change();
}

// The player before the target in the circle writes the note of the target.
function write(step: Step, actor: UserId, value: unknown): void {
  const room = step.room;
  const text = cleanText(value, MAX_NOTE_LENGTH);
  if (!text) {
    step.fail('bad_text', `Write 1 to ${MAX_NOTE_LENGTH} characters.`);
    return;
  }
  const target = nextSeat(room.seats, actor);
  if (!target) {
    step.fail('not_allowed', 'You have no player to write for.');
    return;
  }
  room.notes.set(target, { text, writerId: actor });
  step.change();
  if (allNotesWritten(room)) startPlay(step);
}

// Starts the play phase. The player after the host asks first.
function startPlay(step: Step): void {
  const room = step.room;
  room.phase = 'playing';
  room.game = {
    turn: { number: 0, activeId: '', question: null, endsAt: null, votes: new Map(), pending: null },
    finished: [],
    stats: new Map(room.seats.map((id) => [id, { questions: 0, wrongGuesses: 0, hint: null }])),
    questions: new Map(room.seats.map((id) => [id, []])),
    guesses: [],
  };
  advanceTurn(step, room.seats.includes(room.hostId) ? room.hostId : room.seats[room.seats.length - 1]!);
}

function isFinished(room: Room, id: UserId): boolean {
  return room.game?.finished.includes(id) ?? false;
}

// Gives the turn to the next player clockwise after `from` who did not
// guess the name yet. A player with a socket comes first.
function advanceTurn(step: Step, from: UserId): void {
  const room = step.room;
  const game = room.game!;
  const open = (id: UserId) => id !== from && !isFinished(room, id);
  const next =
    findClockwise(room.seats, from, (id) => open(id) && isConnected(room.people.get(id))) ??
    findClockwise(room.seats, from, open) ??
    (room.seats.includes(from) && !isFinished(room, from) ? from : null);
  if (!next) return;
  const seconds = room.settings.turnSeconds;
  game.turn = {
    number: game.turn.number + 1,
    activeId: next,
    question: null,
    endsAt: seconds > 0 ? step.now + seconds * 1000 : null,
    votes: new Map(),
    pending: null,
  };
  step.change();
}

// Checks that `actor` can act on the current turn.
// 'active' is the player whose turn it is. 'other' is any other player.
function requireTurn(step: Step, actor: UserId, turn: number, who: 'active' | 'other'): boolean {
  const room = step.room;
  if (!requirePhase(step, 'playing') || !requireSeat(step, actor)) return false;
  const current = room.game!.turn;
  if (turn !== current.number) {
    step.fail('old_turn', 'This turn is over.');
    return false;
  }
  if (who === 'active' && current.activeId !== actor) {
    step.fail('not_your_turn', 'It is not your turn.');
    return false;
  }
  if (who === 'other' && current.activeId === actor) {
    step.fail('not_allowed', 'You cannot answer your own question.');
    return false;
  }
  if (who === 'active' && current.pending) {
    step.fail('not_allowed', 'Wait for the writer to answer.');
    return false;
  }
  return true;
}

// The active player can type the question, so that it goes into the history.
function ask(step: Step, value: unknown): void {
  const text = cleanText(value, MAX_QUESTION_LENGTH);
  if (!text) {
    step.fail('bad_text', `Write 1 to ${MAX_QUESTION_LENGTH} characters.`);
    return;
  }
  step.room.game!.turn.question = text;
  step.change();
}

export function tally(votes: Map<UserId, Answer>): Record<Answer, number> {
  const out = { yes: 0, no: 0, maybe: 0 };
  for (const answer of votes.values()) out[answer] += 1;
  return out;
}

// Puts the question of the current turn into the history of the active player.
function recordQuestion(room: Room): void {
  const game = room.game!;
  const { activeId, number, question, votes } = game.turn;
  const list = game.questions.get(activeId) ?? [];
  list.push({ turn: number, text: question, tally: tally(votes) });
  game.questions.set(activeId, list);
}

function vote(step: Step, actor: UserId, answer: unknown): void {
  if (answer !== 'yes' && answer !== 'no' && answer !== 'maybe') {
    step.fail('bad_message', 'The answer must be yes, no or maybe.');
    return;
  }
  step.room.game!.turn.votes.set(actor, answer);
  step.change();
}

// Ends the turn of the active player. The question counts when `counted` is true.
function passTurn(step: Step, counted: boolean): void {
  const game = step.room.game!;
  const active = game.turn.activeId;
  if (counted) {
    const stats = game.stats.get(active);
    if (stats) stats.questions += 1;
    recordQuestion(step.room);
    step.emit({ kind: 'pass', userId: active });
  }
  advanceTurn(step, active);
}

function tickTurn(step: Step): void {
  const room = step.room;
  const turn = room.game!.turn;
  const active = room.people.get(turn.activeId);
  if (turn.pending) {
    if (step.now >= turn.pending.endsAt) {
      resolveGuess(step, false, turn.pending.text);
    } else if (!isConnected(room.people.get(turn.pending.approverId))) {
      const approver = pickApprover(room, turn.activeId);
      if (approver !== turn.pending.approverId) {
        turn.pending.approverId = approver;
        step.change();
      }
    }
    return;
  }
  if (turn.endsAt !== null && step.now >= turn.endsAt) {
    passTurn(step, true);
    return;
  }
  if (
    active &&
    active.disconnectedAt !== null &&
    step.now - active.disconnectedAt >= SKIP_ACTIVE_AFTER_MS
  ) {
    passTurn(step, false);
  }
}

// The players in the circle who did not guess their name yet.
export function openPlayers(room: Room): UserId[] {
  return room.seats.filter((id) => !isFinished(room, id));
}

function guess(step: Step, actor: UserId, value: unknown): void {
  const room = step.room;
  const text = cleanText(value, MAX_GUESS_LENGTH);
  if (!text) {
    step.fail('bad_text', `Write 1 to ${MAX_GUESS_LENGTH} characters.`);
    return;
  }
  const note = room.notes.get(actor);
  if (!note) {
    step.fail('not_allowed', 'You have no note.');
    return;
  }
  const verdict = judge(text, note.text);
  if (verdict === 'close') {
    room.game!.turn.pending = {
      text,
      approverId: pickApprover(room, actor),
      endsAt: step.now + APPROVE_MS,
    };
    step.emit({ kind: 'close', userId: actor, text });
    return;
  }
  resolveGuess(step, verdict === 'correct', text);
}

// The writer of the note answers "Close enough?". If the writer is absent,
// the host answers. If the host is the guesser, the next player answers.
function pickApprover(room: Room, guesser: UserId): UserId {
  const other = (id: UserId) => id !== guesser && isConnected(room.people.get(id));
  const writer = room.notes.get(guesser)?.writerId;
  if (writer && other(writer)) return writer;
  if (other(room.hostId)) return room.hostId;
  return (
    findClockwise(room.seats, guesser, other) ??
    findClockwise(room.seats, guesser, (id) => id !== guesser) ??
    guesser
  );
}

function approve(step: Step, actor: UserId, turn: number, ok: unknown): void {
  const room = step.room;
  if (!requirePhase(step, 'playing')) return;
  const current = room.game!.turn;
  if (!current.pending || current.number !== turn) {
    step.fail('old_turn', 'This guess is over.');
    return;
  }
  if (current.pending.approverId !== actor) {
    step.fail('not_allowed', 'Only the writer can answer.');
    return;
  }
  resolveGuess(step, ok === true, current.pending.text);
}

// Ends the turn of the active player after a guess.
function resolveGuess(step: Step, correct: boolean, text: string): void {
  const room = step.room;
  const game = room.game!;
  const active = game.turn.activeId;
  const stats = game.stats.get(active)!;
  stats.questions += 1;
  recordQuestion(room);
  game.guesses.push({ turn: game.turn.number, userId: active, text, correct });
  game.turn.pending = null;
  if (correct) {
    game.finished.push(active);
    step.emit({ kind: 'correct', userId: active, text: room.notes.get(active)?.text ?? text });
    if (openPlayers(room).length < 2) {
      endGame(step);
      return;
    }
  } else {
    stats.wrongGuesses += 1;
    step.emit({ kind: 'wrong', userId: active, text });
  }
  advanceTurn(step, active);
}

// True when the writer of the note of `target` can give a hint now.
export function hintDue(room: Room, target: UserId): boolean {
  const stats = room.game?.stats.get(target);
  return (
    room.phase === 'playing' &&
    room.settings.hints &&
    stats !== undefined &&
    stats.hint === null &&
    stats.wrongGuesses >= room.settings.hintAfter &&
    !isFinished(room, target)
  );
}

function giveHint(step: Step, actor: UserId, target: unknown, value: unknown): void {
  const room = step.room;
  if (typeof target !== 'string' || room.notes.get(target)?.writerId !== actor) {
    step.fail('not_allowed', 'Only the writer of this note can give a hint.');
    return;
  }
  if (!hintDue(room, target)) {
    step.fail('not_allowed', 'A hint is not possible now.');
    return;
  }
  const text = cleanText(value, MAX_HINT_LENGTH);
  if (!text) {
    step.fail('bad_text', `Write 1 to ${MAX_HINT_LENGTH} characters.`);
    return;
  }
  room.game!.stats.get(target)!.hint = text;
  step.emit({ kind: 'hint', userId: target, text });
}

// Ends the game. The players who did not guess share the last place.
function endGame(step: Step): void {
  const room = step.room;
  const game = room.game!;
  const finished = game.finished.filter((id) => room.seats.includes(id));
  const last = finished.length + 1;
  room.results = [
    ...finished.map((id, i) => ({ id, place: i + 1 })),
    ...openPlayers(room).map((id) => ({ id, place: last })),
  ];
  game.turn.pending = null;
  game.turn.endsAt = null;
  room.phase = 'ended';
  step.change();
}

// Starts the next round. Spectators take the free seats.
function playAgain(step: Step): void {
  const room = step.room;
  for (const person of room.people.values()) {
    if (person.role === 'spectator' && room.seats.length < MAX_PLAYERS) {
      person.role = 'player';
      room.seats.push(person.id);
    }
  }
  room.round += 1;
  if (room.seats.length < MIN_PLAYERS) {
    room.phase = 'lobby';
    room.game = null;
    room.results = null;
    room.notes.clear();
    step.change();
    return;
  }
  startRound(step);
}
