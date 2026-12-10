// The WebSocket connection to the server. It reconnects after a drop and
// sends hello again, so the server restores the seat.

import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type GameEvent,
  type RoomView,
  type ServerMessage,
} from '@sticky-heads/shared';
import type { Session } from './discord.js';

export type Status = 'connecting' | 'open' | 'retrying' | 'failed';

export interface NetHandlers {
  view(view: RoomView): void;
  event(event: GameEvent): void;
  error(message: string): void;
  status(status: Status, detail?: string): void;
}

// Close codes from the server that a reconnect cannot fix.
const FATAL = new Set([4000, 4001, 4003]);

export class Net {
  private ws: WebSocket | null = null;
  private retry = 0;
  private rev = -1;
  // Server time minus local time, in ms.
  offset = 0;

  constructor(private readonly session: Session, private readonly on: NetHandlers) {}

  connect(): void {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}${this.session.apiBase}/api/ws`);
    this.ws = ws;
    this.on.status(this.retry === 0 ? 'connecting' : 'retrying');
    ws.onopen = () => {
      this.retry = 0;
      this.rev = -1;
      ws.send(
        JSON.stringify({
          t: 'hello',
          v: PROTOCOL_VERSION,
          accessToken: this.session.accessToken,
          instanceId: this.session.instanceId,
        } satisfies ClientMessage),
      );
    };
    ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)) as ServerMessage);
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      if (FATAL.has(e.code)) {
        this.on.status('failed', e.reason);
        return;
      }
      this.retry += 1;
      this.on.status('retrying');
      const delay = Math.min(5000, 300 * 2 ** Math.min(this.retry, 5));
      setTimeout(() => this.connect(), delay);
    };
  }

  private receive(msg: ServerMessage): void {
    switch (msg.t) {
      case 'welcome':
        this.offset = msg.serverTime - Date.now();
        this.on.status('open');
        break;
      case 'view':
        if (msg.rev < this.rev) return;
        this.rev = msg.rev;
        this.on.view(msg.view);
        break;
      case 'event':
        this.on.event(msg.event);
        break;
      case 'error':
        this.on.error(msg.message);
        break;
      case 'pong':
        this.offset = msg.serverTime - Date.now();
        break;
    }
  }

  send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  // The current time on the server clock.
  now(): number {
    return Date.now() + this.offset;
  }
}
