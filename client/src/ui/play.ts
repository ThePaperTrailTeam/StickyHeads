// The play phase: questions, votes, guesses, approvals and hints.

import { MAX_GUESS_LENGTH, MAX_HINT_LENGTH, MAX_QUESTION_LENGTH, type RoomView } from '@sticky-heads/shared';
import { esc, nameOf } from './dom.js';

export interface Drafts {
  get(key: string): string;
}

function tally(view: RoomView): string {
  const t = view.turn!.tally;
  return `<div class="tally">
    <span class="tally-yes">Yes <b>${t.yes}</b></span>
    <span class="tally-no">No <b>${t.no}</b></span>
    <span class="tally-maybe">Maybe <b>${t.maybe}</b></span>
  </div>`;
}

export function playCenter(view: RoomView): string {
  const turn = view.turn!;
  const who = turn.activeId === view.you ? 'Your turn' : `${esc(nameOf(view, turn.activeId))} asks`;
  const timer = turn.endsAt ? `<span class="timer" data-ends="${turn.endsAt}"></span>` : '';
  const question = turn.question ? `<div class="center-question">"${esc(turn.question)}"</div>` : '';
  return `<div class="center-sub">Turn ${turn.number} ${timer}</div>
    <div class="center-title">${who}</div>
    ${question}
    ${tally(view)}`;
}

function approvalPanel(view: RoomView): string {
  const turn = view.turn!;
  const p = turn.pending!;
  const seat = view.seats.find((s) => s.id === turn.activeId);
  return `<div class="panel panel-ask">
    <h2>Close enough?</h2>
    <p>${esc(nameOf(view, turn.activeId))} guessed <b>${esc(p.text)}</b>. The note says <b>${esc(seat?.note ?? '')}</b>.</p>
    <div class="row">
      <button class="btn btn-yes" data-action="approve" data-ok="1">Yes, count it</button>
      <button class="btn btn-no" data-action="approve" data-ok="0">No</button>
    </div>
    <p class="muted"><span class="timer" data-ends="${p.endsAt}"></span> left. No answer counts as no.</p>
  </div>`;
}

function myTurnPanel(view: RoomView, drafts: Drafts): string {
  const turn = view.turn!;
  if (turn.pending) {
    return `<div class="panel panel-turn">
      <h2>Your guess: ${esc(turn.pending.text)}</h2>
      <p class="waiting">Waiting for ${esc(nameOf(view, turn.pending.approverId))} to say if it is close enough.</p>
    </div>`;
  }
  return `<div class="panel panel-turn">
    <div class="your-turn">Your turn</div>
    <p class="muted">Ask one yes or no question out loud. Then guess or pass.</p>
    <form class="row" data-form="ask">
      <input name="text" data-key="ask" maxlength="${MAX_QUESTION_LENGTH}" autocomplete="off" placeholder="Type your question for your notes (optional)" value="${esc(drafts.get('ask'))}">
      <button class="btn" type="submit">Save</button>
    </form>
    <form class="row" data-form="guess">
      <input name="text" data-key="guess" maxlength="${MAX_GUESS_LENGTH}" autocomplete="off" placeholder="Who are you?" value="${esc(drafts.get('guess'))}">
      <button class="btn btn-primary" type="submit">Guess</button>
    </form>
    <div class="row"><button class="btn btn-wide" data-action="pass">Pass</button></div>
  </div>`;
}

function votePanel(view: RoomView): string {
  const turn = view.turn!;
  const mine = turn.myVote;
  const btn = (answer: 'yes' | 'no' | 'maybe', label: string) =>
    `<button class="btn btn-vote btn-${answer} ${mine === answer ? 'picked' : ''}" data-action="vote" data-answer="${answer}" aria-pressed="${mine === answer}">${label}</button>`;
  const finished = view.seats.find((s) => s.id === view.you)?.place;
  return `<div class="panel">
    ${finished ? `<p class="ok">You got it. Keep answering for the others.</p>` : ''}
    <p class="muted">Answer the question of ${esc(nameOf(view, turn.activeId))}.</p>
    <div class="votes">${btn('yes', 'Yes')}${btn('no', 'No')}${btn('maybe', 'Maybe')}</div>
  </div>`;
}

function hintPanels(view: RoomView, drafts: Drafts): string {
  return view.seats
    .filter((s) => s.askHint)
    .map(
      (s) => `<div class="panel panel-ask">
      <h2>Give ${esc(s.name)} a hint</h2>
      <p class="muted">${esc(s.name)} has ${s.wrongGuesses} wrong guesses. The note says <b>${esc(s.note ?? '')}</b>.</p>
      <form class="row" data-form="hint" data-target="${esc(s.id)}">
        <input name="text" data-key="hint-${esc(s.id)}" maxlength="${MAX_HINT_LENGTH}" autocomplete="off" placeholder="Lives in a swamp" value="${esc(drafts.get(`hint-${s.id}`))}">
        <button class="btn btn-primary" type="submit">Send hint</button>
      </form>
    </div>`,
    )
    .join('');
}

export function playPanel(view: RoomView, drafts: Drafts): string {
  const turn = view.turn!;
  const parts: string[] = [];
  if (turn.pending && turn.pending.approverId === view.you) parts.push(approvalPanel(view));
  if (view.youAre === 'spectator') {
    parts.push(`<div class="panel"><p class="muted">You watch this round. You see all the notes. You get a seat in the next round.</p></div>`);
  } else if (turn.activeId === view.you) {
    parts.push(myTurnPanel(view, drafts));
  } else {
    parts.push(votePanel(view));
  }
  parts.push(hintPanels(view, drafts));
  if (view.hostId === view.you) {
    parts.push(`<div class="row row-end"><button class="btn btn-small" data-action="end">End the game</button></div>`);
  }
  return parts.join('');
}
