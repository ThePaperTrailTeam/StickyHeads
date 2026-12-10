// The app shell. It renders the view of the server and sends the actions
// of the user. Each new view renders the page again. Text in the input
// fields stays, because the app keeps a draft of each field.

import type { ClientMessage, GameEvent, RoomView, TurnSeconds, CategoryId } from '@sticky-heads/shared';
import type { Net, Status } from '../net.js';
import { renderTable } from './circle.js';
import { confetti } from './confetti.js';
import { esc, nameOf } from './dom.js';
import { endCenter, endPanel } from './end.js';
import { historyPanel } from './history.js';
import { lobbyCenter, lobbyPanel } from './lobby.js';
import { playCenter, playPanel } from './play.js';
import { writingCenter, writingPanel } from './writing.js';

const COMPACT_WIDTH = 640;

export class App {
  private view: RoomView | null = null;
  private status: Status = 'connecting';
  private statusDetail = '';
  private net: Net | null = null;
  private readonly drafts = new Map<string, string>();
  private lastTurn = 0;
  private shell = '';
  private readonly slotHtml = new Map<string, string>();

  constructor(private readonly root: HTMLElement) {
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('submit', (e) => this.onSubmit(e));
    root.addEventListener('change', (e) => this.onChange(e));
    root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.key) this.drafts.set(el.dataset.key, el.value);
    });
    window.addEventListener('resize', () => this.render());
    setInterval(() => this.updateTimers(), 250);
  }

  attach(net: Net): void {
    this.net = net;
  }

  setStatus(status: Status, detail = ''): void {
    this.status = status;
    this.statusDetail = detail;
    this.render();
  }

  setView(view: RoomView): void {
    // A new turn clears the fields of the old turn.
    const turn = view.turn?.number ?? 0;
    if (turn !== this.lastTurn) {
      this.drafts.delete('ask');
      this.drafts.delete('guess');
      this.lastTurn = turn;
    }
    if (view.phase !== 'writing') this.drafts.delete('write');
    this.view = view;
    this.render();
  }

  onEvent(event: GameEvent): void {
    const view = this.view;
    if (!view) return;
    const who = nameOf(view, event.userId);
    switch (event.kind) {
      case 'correct':
        confetti();
        this.toast(event.userId === view.you ? `You got it: ${event.text}` : `${who} got it: ${event.text}`, 'good');
        break;
      case 'wrong':
        this.toast(`${who} guessed ${event.text}. Wrong.`, 'bad');
        break;
      case 'close':
        this.toast(`${who} guessed ${event.text}. Close enough?`, 'info');
        break;
      case 'pass':
        this.toast(`${who} passed.`, 'info');
        break;
      case 'hint':
        this.toast(event.userId === view.you ? `Hint for you: ${event.text}` : `${who} got a hint.`, 'info');
        break;
      case 'hostChanged':
        this.toast(event.userId === view.you ? 'You are the host now.' : `${who} is the host now.`, 'info');
        break;
      case 'left':
        this.toast('A player left. The circle closed.', 'info');
        break;
    }
  }

  error(message: string): void {
    this.toast(message, 'bad');
  }

  private send(msg: ClientMessage): void {
    this.net?.send(msg);
  }

  private toast(text: string, kind: 'good' | 'bad' | 'info'): void {
    let box = document.querySelector('.toasts');
    if (!box) {
      box = document.createElement('div');
      box.className = 'toasts';
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => el.classList.add('toast-out'), 3200);
    setTimeout(() => el.remove(), 3600);
    while (box.children.length > 4) box.firstElementChild?.remove();
  }

  // Replaces only the parts of the page whose HTML changed. A button that
  // did not change stays the same element, so a tap on it is not lost when
  // a new view arrives.
  private render(): void {
    const focus = this.saveFocus();
    const parts = this.parts();
    const shell = parts.shell;
    if (this.shell !== shell) {
      this.root.innerHTML = shell;
      this.shell = shell;
      this.slotHtml.clear();
    }
    for (const [name, html] of Object.entries(parts.slots)) {
      const slot = this.root.querySelector<HTMLElement>(`[data-slot="${name}"]`);
      if (slot && this.slotHtml.get(name) !== html) {
        slot.innerHTML = html;
        this.slotHtml.set(name, html);
      }
    }
    this.restoreFocus(focus);
    this.updateTimers();
  }

  private parts(): { shell: string; slots: Record<string, string> } {
    const view = this.view;
    if (!view) return { shell: this.html(), slots: {} };
    const myTurn = view.turn?.activeId === view.you;
    const shell = `<div data-slot="banner"></div><div class="layout ${myTurn ? 'my-turn' : ''} phase-${view.phase} role-${view.youAre}">
      <main class="stage" data-slot="stage"></main>
      <aside class="side"><div data-slot="panel" class="slot"></div><div data-slot="history" class="slot"></div></aside>
    </div>`;
    return { shell, slots: this.slots(view) };
  }

  private slots(view: RoomView): Record<string, string> {
    const compact = window.innerWidth < COMPACT_WIDTH;
    let center = '';
    let panel = '';
    switch (view.phase) {
      case 'lobby':
        center = lobbyCenter(view);
        panel = lobbyPanel(view);
        break;
      case 'writing':
        center = writingCenter(view);
        panel = writingPanel(view, this.drafts.get('write') ?? '');
        break;
      case 'playing':
        center = playCenter(view);
        panel = playPanel(view, { get: (k) => this.drafts.get(k) ?? '' });
        break;
      case 'ended':
        center = endCenter(view);
        panel = endPanel(view);
        break;
    }
    const spectators = view.spectators.length
      ? `<p class="spectators"><b>Watching</b> ${view.spectators.map((s) => esc(s.name)).join(', ')}</p>`
      : '';
    return {
      banner: this.status === 'retrying' ? '<div class="banner">Connection lost. Trying again...</div>' : '',
      stage: renderTable(view, center, compact) + spectators,
      panel,
      history: historyPanel(view),
    };
  }

  private html(): string {
    const view = this.view;
    if (!view) {
      const text =
        this.status === 'failed'
          ? `Could not join the game. ${esc(this.statusDetail)}`
          : this.status === 'retrying'
            ? 'Connection lost. Trying again...'
            : 'Joining the game...';
      return `<div class="splash"><div class="note note-splash note-hidden"><span class="note-text">???</span></div><div class="wordmark"><span>Sticky</span> Heads</div><p>${text}</p></div>`;
    }
    return '';
  }

  private updateTimers(): void {
    const now = this.net?.now() ?? Date.now();
    for (const el of this.root.querySelectorAll<HTMLElement>('.timer[data-ends]')) {
      const left = Math.max(0, Math.ceil((Number(el.dataset.ends) - now) / 1000));
      el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      el.classList.toggle('timer-low', left <= 10);
    }
  }

  private saveFocus(): { key: string; start: number | null; end: number | null } | null {
    const el = document.activeElement as HTMLInputElement | null;
    if (!el || !this.root.contains(el) || !el.dataset.key) return null;
    return { key: el.dataset.key, start: el.selectionStart, end: el.selectionEnd };
  }

  private restoreFocus(saved: { key: string; start: number | null; end: number | null } | null): void {
    if (!saved) return;
    const el = this.root.querySelector<HTMLInputElement>(`[data-key="${CSS.escape(saved.key)}"]`);
    if (!el) return;
    el.focus();
    if (saved.start !== null) el.setSelectionRange(saved.start, saved.end);
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el || el instanceof HTMLSelectElement || el instanceof HTMLInputElement) return;
    const turn = this.view?.turn?.number ?? 0;
    switch (el.dataset.action) {
      case 'shuffle':
        this.send({ t: 'shuffle' });
        break;
      case 'start':
        this.send({ t: 'start' });
        break;
      case 'vote':
        this.send({ t: 'vote', turn, answer: el.dataset.answer as 'yes' | 'no' | 'maybe' });
        break;
      case 'pass':
        this.send({ t: 'pass', turn });
        break;
      case 'approve':
        this.send({ t: 'approve', turn, ok: el.dataset.ok === '1' });
        break;
      case 'end':
        if (confirmInline(el, 'Click again to end the game')) this.send({ t: 'end' });
        break;
      case 'again':
        this.send({ t: 'again' });
        break;
    }
  }

  private onChange(e: Event): void {
    const el = e.target as HTMLElement;
    if (el.dataset.action === 'settings' || el.dataset.actionChange === 'settings') this.sendSettings();
  }

  private sendSettings(): void {
    const form = this.root.querySelector<HTMLFormElement>('[data-form="settings"]');
    if (!form) return;
    const data = new FormData(form);
    const category = String(data.get('category')) as CategoryId;
    let custom = (data.get('customCategory') as string | null)?.trim() || null;
    if (category === 'custom' && !custom) custom = 'Anything';
    this.send({
      t: 'settings',
      category,
      customCategory: custom,
      turnSeconds: Number(data.get('turnSeconds')) as TurnSeconds,
      hints: data.get('hints') === 'on',
      hintAfter: Number(data.get('hintAfter') ?? this.view?.settings.hintAfter ?? 3),
    });
  }

  private onSubmit(e: Event): void {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const input = form.querySelector<HTMLInputElement>('input[name="text"]');
    const text = input?.value.trim() ?? '';
    const turn = this.view?.turn?.number ?? 0;
    if (!text) return;
    switch (form.dataset.form) {
      case 'write':
        this.send({ t: 'write', text });
        break;
      case 'ask':
        this.send({ t: 'ask', turn, text });
        break;
      case 'guess':
        this.send({ t: 'guess', turn, text });
        this.drafts.delete('guess');
        if (input) input.value = '';
        break;
      case 'hint':
        this.send({ t: 'hint', target: form.dataset.target ?? '', text });
        this.drafts.delete(input?.dataset.key ?? '');
        break;
    }
  }
}

// A second click within 3 seconds confirms. This avoids a browser dialog.
function confirmInline(el: HTMLElement, text: string): boolean {
  if (el.dataset.armed === '1') return true;
  el.dataset.armed = '1';
  const old = el.textContent;
  el.textContent = text;
  setTimeout(() => {
    el.dataset.armed = '';
    el.textContent = old;
  }, 3000);
  return false;
}
