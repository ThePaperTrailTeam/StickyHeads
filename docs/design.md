# Sticky Heads: design proposal

Status: approved on 2026-12-10, with the decisions in section 0.

Sticky Heads is a Discord Activity. The players sit in a circle. Each player
has a sticky note on the forehead with a name on it. A player sees all the
notes except the note on the own forehead. The players ask Yes or No
questions in voice and try to find their own name.

## 0. Decisions of the user

- The player before you in the circle picks your name. The rule is the
  same in each round.
- Each turn has one Yes or No question, then a guess or a pass.
- The Activity URL is `stickyheads.130.61.124.214.sslip.io`.
- The repository is public, with the GPL-3.0 licence.
- The server uses no bot token.

## 1. Architecture

```
Discord client (iframe, <client_id>.discordsays.com)
   |  /.proxy/...  (Discord URL mapping "/" -> stickyheads host)
   v
Caddy on `front` (public HTTPS, ports 80 and 443)
   |  reverse_proxy 100.66.240.112:3000 over Tailscale
   v
Docker container `stickyheads` on `monitor` (port 3000, Tailscale IP only)
   - serves the built client (static files)
   - POST /api/token   (OAuth2 code exchange, uses the client secret)
   - GET  /api/health  (for Uptime Kuma)
   - WS   /api/ws      (the game)
```

- One Node process serves the client and the server. Caddy then has one
  upstream, and Discord needs one URL mapping (`/`).
- The container binds `100.66.240.112:3000` only. No port opens on the
  public security list `mc-sl`.
- The client secret is in `/opt/stickyheads/.env` on the VM (mode 600).
  The repository holds `.env.example` with empty values only.
- All state is in memory. A restart of the server stops the running games.
  This is acceptable for a party game.

## 2. Project structure

npm workspaces. TypeScript everywhere. Vitest for the tests.

```
StickyHeads/
  package.json              workspaces: shared, server, client
  tsconfig.base.json
  .env.example              DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, PORT
  shared/
    src/protocol.ts         all message types and the RoomView type
    src/settings.ts         categories, limits, default settings
  server/
    src/index.ts            HTTP server, static files, WS upgrade
    src/auth.ts             /api/token, and the check of an access token
    src/hub.ts              sockets -> rooms, send views, timers
    src/game/room.ts        the reducer: (room, actor, message, now) -> result
    src/game/circle.ts      seats, writer assignment, rotation, close the circle
    src/game/view.ts        the redacted view for one viewer
    src/game/match.ts       guess normalisation and fuzzy match
    test/                   room, circle, view, match, hub tests
  client/
    index.html
    vite.config.ts          dev proxy /.proxy/api -> localhost:3000
    src/main.ts             start: SDK ready, authorize, token, authenticate
    src/discord.ts          Embedded App SDK wrapper, participants
    src/net.ts              WS client, reconnect with backoff
    src/store.ts            the last RoomView, and change listeners
    src/ui/circle.ts        seats on a circle, avatars, notes
    src/ui/note.ts          the sticky note element
    src/ui/lobby.ts  writing.ts  turn.ts  guess.ts  end.ts
    src/ui/confetti.ts      small canvas confetti, no external library
    src/style.css
  deploy/
    Dockerfile              node:22-bookworm-slim, multi-stage, arm64
    compose.yml             restart unless-stopped, env_file, port binding
    Caddyfile.site          the site block for `front`
  docs/
    design.md               this file
```

The start code follows `discord/getting-started-activity`: `DiscordSDK`,
`ready()`, `authorize()` with the `identify` scope, `POST /.proxy/api/token`,
then `authenticate()`.

## 3. Identity and rooms

- The room key is the Activity `instanceId` from the SDK.
- The first WS message is `hello` with the access token. The server calls
  `GET https://discord.com/api/users/@me` with that token. The user id and
  the avatar come from Discord, not from the client.
- A user can have more than one socket (two devices). All of them get the
  same view.
- "Auto-join from the voice channel": each person who opens the Activity
  joins the room at once. The lobby does not show voice members that did not
  open the Activity, because that needs the `rpc.voice.read` scope, which
  Discord must approve.

## 4. WebSocket protocol

JSON text frames. Each message has a `t` field. The protocol version is in
`hello`. The server is the only authority. The client sends intents, and
the server sends the full redacted view after each change.

### Client to server

| `t` | Fields | Who | Phase |
|---|---|---|---|
| `hello` | `v`, `accessToken`, `instanceId` | anyone | any |
| `settings` | `category`, `customCategory?`, `turnSeconds`, `hints`, `hintAfter` | host | lobby |
| `shuffle` | | host | lobby, ended |
| `start` | | host | lobby |
| `write` | `text` (1 to 40 characters) | player | writing |
| `ask` | `turn`, `text` (optional question, for the history) | active player | playing |
| `vote` | `turn`, `answer`: `yes`, `no` or `maybe` | player, not active | playing |
| `guess` | `turn`, `text` | active player | playing |
| `pass` | `turn` | active player | playing |
| `approve` | `turn`, `ok`: boolean | the writer (see 6) | playing |
| `hint` | `target`, `text` | the writer of that note | playing |
| `end` | | host | playing |
| `again` | | host | ended |
| `ping` | | anyone | any |

`turn` is the turn number. The server ignores a vote, guess or pass for an
old turn. This stops a late tap from acting on the next turn.

### Server to client

| `t` | Fields | When |
|---|---|---|
| `welcome` | `you`, `serverTime` | after a good `hello` |
| `view` | `rev`, `view: RoomView` | after each change, and on connect |
| `event` | `kind`, data | moments for animation and sound: `correct`, `wrong`, `pass`, `hint`, `hostChanged`, `left` |
| `error` | `code`, `message` | a refused intent (for example `not_your_turn`) |
| `pong` | `serverTime` | reply to `ping` |

The full view is small (12 seats at most), so a diff is not necessary. A
reconnect gets the same `view` as all the other clients. This makes the
restore of state simple.

### RoomView (what one viewer gets)

```ts
interface RoomView {
  phase: 'lobby' | 'writing' | 'playing' | 'ended';
  you: string;                     // user id of the viewer
  youAre: 'player' | 'spectator';
  hostId: string;
  settings: Settings;
  round: number;
  seats: SeatView[];               // clockwise order
  spectators: PersonView[];
  writing?: {
    target: string | null;         // the player you write for
    submitted: string[];           // user ids that sent a note
    waitingFor: string[];          // user ids that did not send a note
  };
  turn?: {
    number: number;
    activeId: string;
    endsAt: number | null;         // server time in ms
    tally: { yes: number; no: number; maybe: number };
    voters: string[];              // who voted, not what they voted
    myVote: 'yes' | 'no' | 'maybe' | null;
    pending: { text: string; approverId: string } | null;
  };
  results?: ResultRow[];           // phase 'ended' only
}

interface SeatView extends PersonView {
  connected: boolean;
  note: string | null;             // see the rule below
  writerId: string | null;
  place: number | null;            // finish position
  questions: number;
  wrongGuesses: number;
  hint: string | null;
}
```

The rule for `note`, in `view.ts`:

- Your own seat, before you guess it: `"???"`.
- Your own seat, after you guess it: the text.
- Any other seat: the text.
- A spectator sees all the notes.
- In the lobby and the writing phase: `null` for all seats, except the note
  that you wrote yourself.

`view.ts` builds the view from the room for one viewer. No other code sends
room data. A test serialises the view of each player and checks that the
JSON does not contain the text of the own note.

## 5. Server state model

```ts
type UserId = string;
type Phase = 'lobby' | 'writing' | 'playing' | 'ended';

interface Room {
  instanceId: string;
  phase: Phase;
  hostId: UserId;
  seats: UserId[];                 // the circle, clockwise, 2 to 12
  people: Map<UserId, Person>;     // players and spectators
  settings: Settings;
  round: number;                   // 0, 1, 2, ... ; counts the rounds
  writing: WritingState | null;
  game: GameState | null;
  results: ResultRow[] | null;
  rev: number;                     // goes up by 1 on each change
  emptySince: number | null;       // delete the room 10 min after this
}

interface Person {
  id: UserId;
  name: string;                    // global name from Discord
  avatarUrl: string;
  role: 'player' | 'spectator';
  sockets: number;                 // open sockets
  disconnectedAt: number | null;
}

interface Settings {
  category: CategoryId;            // anyone, famous, fictional, animals, ...
  customCategory: string | null;
  turnSeconds: 0 | 30 | 60 | 90 | 120;   // 0 = no timer
  hints: boolean;
  hintAfter: number;               // wrong guesses, 1 to 5
}

interface Note { text: string; writerId: UserId }

interface WritingState {
  assign: Map<UserId, UserId>;     // writer -> target
  notes: Map<UserId, Note>;        // target -> note
}

interface GameState {
  notes: Map<UserId, Note>;        // target -> note
  turn: Turn;
  finished: UserId[];              // in finish order
  stats: Map<UserId, Stats>;
}

interface Turn {
  number: number;
  activeId: UserId;
  endsAt: number | null;
  votes: Map<UserId, 'yes' | 'no' | 'maybe'>;
  pending: { text: string; approverId: UserId; endsAt: number } | null;
}

interface Stats { questions: number; wrongGuesses: number; hint: string | null }
```

The rules in `room.ts` change the room in place and return what happened:

```ts
apply(room, actorId, message, now) -> { changed, events, error }
tick(room, now) -> { changed, events, error }
```

They do not read the clock, use the network or start a timer. `hub.ts`
calls `tick` once a second for each room, and sends the views and the
events. The tests call `apply` and `tick` directly with a room that the
test builds.

### Histories

- `GameState.questions` holds the question history of each player: the
  turn, the question text if the player typed one, and the tally. Only that
  player gets it, in `RoomView.myQuestions`.
- `GameState.guesses` holds all guesses with the result. All people get it,
  in `RoomView.guesses`.

## 6. Game rules

### Lobby

- The seats are in join order. The host can shuffle them.
- The host sets the category, the turn timer, and the hints.
- The host starts when 2 to 12 players are present.
- A 13th person joins as a spectator.

### Writing

- The player in seat `i` writes for the seat `i + 1` (the next seat
  clockwise). So the player before you picks your name, and this continues
  round the circle. The rule is the same in each round.
- For new pairs in the next round, the host shuffles the seats on the end
  screen before "Play again".
- The screen shows the target with the avatar, and "Waiting for: A, B".
- A player can change the note until the last note arrives.
- When all the notes are in, the play phase starts.

### Turns

- The first player is the seat after the host. The turn then goes clockwise
  and skips the players that guessed their name or have no connection.
- The active player asks one question in voice. The other players (also
  the finished players) tap Yes, No or Maybe. All players see the tally.
- The active player then guesses or passes. A guess or a pass ends the
  turn. `questions` goes up by 1 for each turn.
- When the timer ends, the turn counts as a pass.

### Guesses

`match.ts` makes both strings simple: Unicode NFD, remove the accents,
lower case, remove punctuation, join the spaces, and remove a first "the".

- Equal, or a small typo (edit distance 1 for 4 to 7 letters, 2 for 8 or
  more letters): correct.
- A full word of the name ("einstein" for "Albert Einstein"), or a distance
  of one more than the typo limit: close. The writer gets "Close enough?"
  with Yes and No. After 20 seconds with no answer, the guess is wrong.
- Other text: wrong.

If the writer is not connected, the host approves. If the host is the
guesser, the next connected player clockwise approves.

Correct: confetti for all, the note shows on the own screen, and the player
gets the next finish position. The player stays in the circle and votes.

Wrong: `wrongGuesses` goes up by 1. With hints on, when `wrongGuesses`
reaches `hintAfter`, the writer gets a box to type a hint. The hint shows
under the note of the guesser.

### End

- The game ends when only one player has not guessed. That player gets the
  last position, and the note shows.
- The host can also end the game. The players that did not guess share the
  last position.
- The scoreboard shows the position, the name, the note, the questions, and
  the wrong guesses.
- "Play again" (host) starts the writing phase of the next round. The
  spectators become players if there are free seats.

## 7. Edge cases

| Case | What the server does |
|---|---|
| A socket closes | The person stays in the seat, `connected: false`. The turn skips them. |
| Reconnect within 60 s | The person gets the seat back and gets the current view. |
| No reconnect after 60 s | The person leaves. See "leaves" below. |
| A player leaves in the lobby | The seat goes away. |
| A player leaves in writing | The circle closes. The writer of the player that left now writes for the target of that player. |
| A player leaves in play | The seat goes away. The notes that the player wrote stay. If the player was active, the turn goes to the next player. |
| Fewer than 2 players are not finished | The game ends. |
| The host leaves | The next connected seat clockwise becomes host. |
| A late joiner in writing or play | Joins as a spectator and sees all notes. |
| The room has no sockets for 10 min | The server deletes the room. |
| Two devices for one user | Both sockets get the same view. The user counts once. |

## 8. UI

- One circle layout for all phases. The avatars sit on an ellipse that fits
  the screen. On a narrow screen in portrait, the circle becomes a grid of
  cards in seat order.
- The sticky note is yellow, rotated a little, with large hand-style text
  (a system font, no external font). The text shrinks to fit two lines.
- The active player has a glow ring and a "YOUR TURN" bar at the bottom of
  their own screen.
- The buttons are at least 48 px high. Yes, No and Maybe are three large
  buttons at the bottom.
- Discord avatars load from `cdn.discordapp.com`, which the Activity CSP
  permits.

## 9. Deployment

1. Build the image on the VM: `docker compose --env-file .env -f
   deploy/compose.yml up -d --build` in `/opt/stickyheads`. The game ran on
   `minecraft` (arm64) first. Since 2026-12-10 it runs on `monitor`
   (x86_64), and the image builds there.
2. Add the site block to `/etc/caddy/Caddyfile` on `front`, and to
   `micro/Caddyfile` in OracleMinecraft:

   ```
   stickyheads.130.61.124.214.sslip.io {
   	reverse_proxy 100.66.240.112:3000
   }
   ```

3. In the Discord Developer Portal: URL mapping `/` to
   `stickyheads.130.61.124.214.sslip.io`, and the OAuth2 redirect
   `https://127.0.0.1`.
4. `/api/health` is ready for an uptime monitor. Uptime Kuma is removed,
   so no monitor checks it now.

The work does not touch Crafty, `/opt/crafty`, `idle-keeper.service`,
Tailscale Serve, or the security list `mc-sl`.

## 10. Commit plan

Each line is one commit or a small group of commits.

1. Workspace setup, TypeScript, Vitest.
2. Shared protocol types and settings.
3. `match.ts` with tests.
4. `circle.ts` with tests.
5. `room.ts`: lobby, then writing, then turns, then guesses, then end. One
   commit for each step, each with its tests.
6. `view.ts` with the redaction tests.
7. `auth.ts` and `hub.ts` with tests.
8. Client: start and SDK, then the network, then one commit for each screen.
9. Docker and Caddy files.
10. README and docs (separate commits).
