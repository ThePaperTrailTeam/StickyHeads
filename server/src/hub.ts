// Connects sockets to rooms. It reads the messages of the clients, runs the
// game rules, and sends each person the new view and the events.

import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '@sticky-heads/shared';
import { createRoom, disconnect, join, tick, apply, type Outcome, type Profile } from './game/room.js';
import { buildView } from './game/view.js';
import type { Room, UserId } from './game/types.js';

export interface Socket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface Identify {
  (accessToken: string): Promise<Profile | null>;
}

// A room with no connected person for this time goes away.
export const ROOM_TTL_MS = 10 * 60_000;
// A socket that sends no hello in this time closes.
export const HELLO_TIMEOUT_MS = 10_000;
export const MAX_MESSAGE_BYTES = 4096;
// More messages than this in one second from one socket are dropped.
export const MAX_MESSAGES_PER_SECOND = 20;

interface Entry {
  room: Room;
  sockets: Map<Socket, UserId>;
  emptySince: number | null;
}

interface Client {
  userId: UserId | null;
  instanceId: string | null;
  openedAt: number;
  windowStart: number;
  count: number;
  pending: boolean;
}

const INSTANCE_ID = /^[\w.:-]{1,128}$/;

export class Hub {
  readonly rooms = new Map<string, Entry>();
  private readonly clients = new Map<Socket, Client>();

  constructor(
    private readonly identify: Identify,
    private readonly clock: () => number = Date.now,
  ) {}

  open(socket: Socket): void {
    const now = this.clock();
    this.clients.set(socket, {
      userId: null,
      instanceId: null,
      openedAt: now,
      windowStart: now,
      count: 0,
      pending: false,
    });
  }

  async message(socket: Socket, data: string): Promise<void> {
    const client = this.clients.get(socket);
    if (!client) return;
    const now = this.clock();
    if (now - client.windowStart >= 1000) {
      client.windowStart = now;
      client.count = 0;
    }
    client.count += 1;
    if (client.count > MAX_MESSAGES_PER_SECOND) return;
    if (data.length > MAX_MESSAGE_BYTES) {
      this.sendError(socket, 'bad_message', 'The message is too large.');
      return;
    }
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data) as ClientMessage;
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') throw new Error('shape');
    } catch {
      this.sendError(socket, 'bad_message', 'The message is not valid JSON.');
      return;
    }

    if (msg.t === 'ping') {
      this.send(socket, { t: 'pong', serverTime: now });
      return;
    }
    if (msg.t === 'hello') {
      await this.hello(socket, client, msg);
      return;
    }
    if (!client.userId || !client.instanceId) {
      this.sendError(socket, 'auth_failed', 'Send hello first.');
      return;
    }
    const entry = this.rooms.get(client.instanceId);
    if (!entry) return;
    const out = apply(entry.room, client.userId, msg, now);
    if (out.error) this.sendError(socket, out.error.code, out.error.message);
    this.publish(entry, out);
  }

  private async hello(
    socket: Socket,
    client: Client,
    msg: Extract<ClientMessage, { t: 'hello' }>,
  ): Promise<void> {
    if (client.userId || client.pending) return;
    if (msg.v !== PROTOCOL_VERSION) {
      this.sendError(socket, 'bad_version', 'Reload the activity to get the new version.');
      socket.close(4000, 'bad version');
      return;
    }
    if (typeof msg.instanceId !== 'string' || !INSTANCE_ID.test(msg.instanceId) || typeof msg.accessToken !== 'string') {
      this.sendError(socket, 'bad_message', 'The hello message is not valid.');
      socket.close(4001, 'bad hello');
      return;
    }
    client.pending = true;
    let profile: Profile | null = null;
    try {
      profile = await this.identify(msg.accessToken);
    } catch {
      profile = null;
    }
    client.pending = false;
    if (!this.clients.has(socket)) return;
    if (!profile) {
      this.sendError(socket, 'auth_failed', 'Discord did not accept your login.');
      socket.close(4003, 'auth failed');
      return;
    }
    client.userId = profile.id;
    client.instanceId = msg.instanceId;
    let entry = this.rooms.get(msg.instanceId);
    if (!entry) {
      entry = { room: createRoom(msg.instanceId), sockets: new Map(), emptySince: null };
      this.rooms.set(msg.instanceId, entry);
    }
    entry.sockets.set(socket, profile.id);
    entry.emptySince = null;
    const now = this.clock();
    this.send(socket, { t: 'welcome', you: profile.id, serverTime: now });
    this.publish(entry, join(entry.room, profile, now), true);
  }

  close(socket: Socket): void {
    const client = this.clients.get(socket);
    this.clients.delete(socket);
    if (!client?.userId || !client.instanceId) return;
    const entry = this.rooms.get(client.instanceId);
    if (!entry) return;
    entry.sockets.delete(socket);
    const now = this.clock();
    this.publish(entry, disconnect(entry.room, client.userId, now));
    if (entry.sockets.size === 0) entry.emptySince = now;
  }

  // Runs the time rules of each room. Call it about once a second.
  tick(): void {
    const now = this.clock();
    for (const [socket, client] of this.clients) {
      if (!client.userId && !client.pending && now - client.openedAt >= HELLO_TIMEOUT_MS) {
        socket.close(4002, 'no hello');
        this.clients.delete(socket);
      }
    }
    for (const [id, entry] of this.rooms) {
      this.publish(entry, tick(entry.room, now));
      if (entry.emptySince !== null && now - entry.emptySince >= ROOM_TTL_MS) {
        this.rooms.delete(id);
      }
    }
  }

  private publish(entry: Entry, out: Outcome, force = false): void {
    for (const event of out.events) {
      for (const socket of entry.sockets.keys()) this.send(socket, { t: 'event', event });
    }
    if (!out.changed && !force) return;
    const views = new Map<UserId, string>();
    for (const [socket, userId] of entry.sockets) {
      let text = views.get(userId);
      if (!text) {
        const msg: ServerMessage = { t: 'view', rev: entry.room.rev, view: buildView(entry.room, userId) };
        text = JSON.stringify(msg);
        views.set(userId, text);
      }
      this.sendRaw(socket, text);
    }
  }

  private send(socket: Socket, msg: ServerMessage): void {
    this.sendRaw(socket, JSON.stringify(msg));
  }

  private sendRaw(socket: Socket, text: string): void {
    try {
      socket.send(text);
    } catch {
      // The socket is closing. The close handler cleans up.
    }
  }

  private sendError(socket: Socket, code: Extract<ServerMessage, { t: 'error' }>['code'], message: string): void {
    this.send(socket, { t: 'error', code, message });
  }
}
