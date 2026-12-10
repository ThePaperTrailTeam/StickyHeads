import type { ClientMessage } from '@sticky-heads/shared';
import { apply, createRoom, join, type Outcome } from '../src/game/room.js';
import type { Room } from '../src/game/types.js';

export function profile(id: string) {
  return { id, name: id.toUpperCase(), avatarUrl: `https://cdn.example/${id}.png` };
}

// A room in the lobby with the given players, in this seat order.
// The first player is the host.
export function lobby(ids: string[], now = 0): Room {
  const room = createRoom('instance-1');
  for (const id of ids) join(room, profile(id), now);
  return room;
}

export function act(room: Room, actor: string, msg: ClientMessage, now = 0): Outcome {
  const out = apply(room, actor, msg, now, () => 0);
  if (out.error) throw new Error(`${actor} ${msg.t}: ${out.error.code}`);
  return out;
}

// A room in the play phase. Each player writes `Name of <target>`.
export function playing(ids: string[], now = 0): Room {
  const room = lobby(ids, now);
  act(room, ids[0]!, { t: 'start' }, now);
  ids.forEach((id, i) => {
    const target = ids[(i + 1) % ids.length]!;
    act(room, id, { t: 'write', text: `Name of ${target}` }, now);
  });
  return room;
}
