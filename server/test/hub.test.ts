import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@sticky-heads/shared';
import { HELLO_TIMEOUT_MS, Hub, ROOM_TTL_MS, type Socket } from '../src/hub.js';
import { LEAVE_AFTER_MS } from '../src/game/room.js';

class FakeSocket implements Socket {
  sent: ServerMessage[] = [];
  closed: number | null = null;
  send(data: string) {
    this.sent.push(JSON.parse(data) as ServerMessage);
  }
  close(code?: number) {
    this.closed = code ?? 1000;
  }
  last<T extends ServerMessage['t']>(t: T) {
    return [...this.sent].reverse().find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined;
  }
}

function setup() {
  let now = 1000;
  const identify = async (token: string) =>
    token.startsWith('ok:') ? { id: token.slice(3), name: token.slice(3), avatarUrl: '' } : null;
  const hub = new Hub(identify, () => now);
  async function connect(user: string, instanceId = 'inst') {
    const s = new FakeSocket();
    hub.open(s);
    await hub.message(s, JSON.stringify({ t: 'hello', v: 1, accessToken: `ok:${user}`, instanceId }));
    return s;
  }
  return { hub, connect, advance: (ms: number) => (now += ms) };
}

const send = (hub: Hub, s: Socket, msg: object) => hub.message(s, JSON.stringify(msg));

describe('Hub', () => {
  it('welcomes a user and sends the view of the room', async () => {
    const { connect } = setup();
    const a = await connect('a');
    expect(a.last('welcome')).toMatchObject({ you: 'a' });
    expect(a.last('view')!.view.seats.map((s) => s.id)).toEqual(['a']);
  });

  it('puts the users of one instance in one room, and other instances apart', async () => {
    const { hub, connect } = setup();
    const a = await connect('a');
    await connect('b');
    await connect('c', 'other');
    expect(a.last('view')!.view.seats.map((s) => s.id)).toEqual(['a', 'b']);
    expect(hub.rooms.size).toBe(2);
  });

  it('closes a socket with a bad token', async () => {
    const { hub } = setup();
    const s = new FakeSocket();
    hub.open(s);
    await send(hub, s, { t: 'hello', v: 1, accessToken: 'bad', instanceId: 'inst' });
    expect(s.last('error')!.code).toBe('auth_failed');
    expect(s.closed).toBe(4003);
  });

  it('closes a socket with an old protocol version', async () => {
    const { hub } = setup();
    const s = new FakeSocket();
    hub.open(s);
    await send(hub, s, { t: 'hello', v: 99, accessToken: 'ok:a', instanceId: 'inst' });
    expect(s.closed).toBe(4000);
  });

  it('refuses game messages before hello and broken JSON', async () => {
    const { hub } = setup();
    const s = new FakeSocket();
    hub.open(s);
    await send(hub, s, { t: 'start' });
    expect(s.last('error')!.code).toBe('auth_failed');
    await hub.message(s, '{nope');
    expect(s.last('error')!.code).toBe('bad_message');
  });

  it('sends an error only to the socket that made it', async () => {
    const { hub, connect } = setup();
    const a = await connect('a');
    const b = await connect('b');
    await send(hub, b, { t: 'start' });
    expect(b.last('error')!.code).toBe('not_host');
    expect(a.last('error')).toBeUndefined();
  });

  it('sends each player a view without the own note', async () => {
    const { hub, connect } = setup();
    const a = await connect('a');
    const b = await connect('b');
    await send(hub, a, { t: 'start' });
    await send(hub, a, { t: 'write', text: 'HIDDEN-B' });
    await send(hub, b, { t: 'write', text: 'HIDDEN-A' });
    expect(a.last('view')!.view.phase).toBe('playing');
    expect(JSON.stringify(a.sent)).not.toContain('HIDDEN-A');
    expect(JSON.stringify(b.sent)).not.toContain('HIDDEN-B');
  });

  it('sends events to all sockets of the room', async () => {
    const { hub, connect } = setup();
    const a = await connect('a');
    const b = await connect('b');
    await send(hub, a, { t: 'start' });
    await send(hub, a, { t: 'write', text: 'X' });
    await send(hub, b, { t: 'write', text: 'Y' });
    await send(hub, b, { t: 'pass', turn: 1 });
    expect(a.last('event')!.event).toEqual({ kind: 'pass', userId: 'b' });
  });

  it('restores the seat on a reconnect', async () => {
    const { hub, connect, advance } = setup();
    const a = await connect('a');
    const b = await connect('b');
    hub.close(b);
    expect(a.last('view')!.view.seats.find((s) => s.id === 'b')!.connected).toBe(false);
    advance(LEAVE_AFTER_MS - 1);
    hub.tick();
    const b2 = await connect('b');
    expect(b2.last('view')!.view.seats.map((s) => s.id)).toEqual(['a', 'b']);
    advance(10);
    hub.tick();
    expect(a.last('view')!.view.seats.find((s) => s.id === 'b')!.connected).toBe(true);
  });

  it('closes a socket that sends no hello', () => {
    const { hub, advance } = setup();
    const s = new FakeSocket();
    hub.open(s);
    advance(HELLO_TIMEOUT_MS);
    hub.tick();
    expect(s.closed).toBe(4002);
  });

  it('deletes a room some time after the last socket closed', async () => {
    const { hub, connect, advance } = setup();
    const a = await connect('a');
    hub.close(a);
    advance(ROOM_TTL_MS);
    hub.tick();
    expect(hub.rooms.size).toBe(0);
  });

  it('answers a ping', async () => {
    const { hub } = setup();
    const s = new FakeSocket();
    hub.open(s);
    await send(hub, s, { t: 'ping' });
    expect(s.last('pong')).toBeDefined();
  });
});
