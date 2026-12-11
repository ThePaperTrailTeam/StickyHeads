<div align="center">

<img src="docs/banner.png" alt="Sticky Heads: the title in yellow and white letters beside three smiling heads with sticky notes. The middle note says three question marks." width="760">

### Everyone knows who you are. Except you.

_A "who am I?" party game as a Discord Activity_

**Sticky Heads puts a sticky note on the forehead of each player in your
voice channel.** You see the name on every note except your own. Ask one
yes or no question out loud on your turn, then guess or pass. The first
player to guess the own name wins.

| 2 to 12 | 1 | 0 |
|:---:|:---:|:---:|
| players | question for each turn | names that reach your screen before you guess |

![Discord](https://img.shields.io/badge/discord-activity-5865f2?style=for-the-badge&logo=discord&logoColor=ffffff)
![TypeScript](https://img.shields.io/badge/typescript-5.9-3178c6?style=for-the-badge&logo=typescript&logoColor=ffffff)
![Vite](https://img.shields.io/badge/vite-8-646cff?style=for-the-badge&logo=vite&logoColor=ffffff)
![Node](https://img.shields.io/badge/node-22-417e38?style=for-the-badge&logo=nodedotjs&logoColor=ffffff)
[![GPL-3.0 licence](https://img.shields.io/badge/gpl--3.0_licence-3a3f47?style=for-the-badge)](LICENSE)
[![Release](https://img.shields.io/github/v/release/ThePaperTrailTeam/StickyHeads?style=for-the-badge&label=release&color=16181c)](https://github.com/ThePaperTrailTeam/StickyHeads/releases/latest)

<p align="center">
  <a href="#how-to-play"><b>How to play</b></a> |
  <a href="#overview"><b>Overview</b></a> |
  <a href="#run-it-locally"><b>Run it locally</b></a> |
  <a href="#deploy"><b>Deploy</b></a> |
  <a href="docs/design.md"><b>Design</b></a>
</p>

</div>

---

> [!NOTE]
> **The first release is out.** Sticky Heads is a verified Discord
> Activity. Start it from the Activities menu in a voice channel. See the
> [release page](https://github.com/ThePaperTrailTeam/StickyHeads/releases/latest).
> [CHANGELOG.md](CHANGELOG.md) lists the changes of each release.

---

## How to play

1. **Lobby.** Start the Activity in a voice channel. Each person who opens
   it gets a seat in the circle. The host sets the category, the turn
   timer and the hints, and can shuffle the seats.
2. **Write.** The player before you in the circle picks your name. You
   pick the name of the player after you. The screen shows who is still
   writing.
3. **Play.** Each player has a note on the forehead. Your own note shows
   `???`. On your turn, ask one yes or no question out loud. The other
   players tap Yes, No or Maybe, and all players see the tally.
4. **Guess or pass.** Type your guess, or pass. Small typos and accents
   count. When a guess is close (for example only the last name), the
   writer of your note decides. After some wrong guesses, the writer can
   give you a hint.
5. **Win.** A correct guess gives you the next place, and confetti. You
   keep answering for the other players. The game ends when only one player
   has not guessed. The scoreboard shows the places, the notes and the questions.
6. **Play again.** The host starts a new round. Shuffle the seats first to
   get a new writer.

Your questions and their answers go into a history that only you see. All
guesses go into a history that all players see.

## Overview

```
Discord client (iframe)
   |  /.proxy/...  URL mapping "/" -> stickyheads.130.61.124.214.sslip.io
   v
Caddy on `front` (public HTTPS)
   |  reverse_proxy over Tailscale
   v
Docker container on `monitor` (Node 22)
   - the built client
   - POST /api/token   OAuth2 code exchange
   - GET  /api/health  health check
   - WS   /api/ws      the game
```

- The server is the authority. A client sends what the player wants to do.
  The server checks it and sends each person a new view of the room.
- One room exists for each Activity instance.
- The server never sends a player the own note before that player guesses
  it. `server/src/game/view.ts` builds each view, and a test checks this
  for each player.
- A player that loses the connection keeps the seat for 60 seconds. When
  the host leaves, the next player in the circle becomes the host. A late
  player watches and gets a seat in the next round.

| Folder | What it holds |
|---|---|
| `shared/` | The message types and the settings, for the client and the server |
| `server/` | The game rules, the views, the Discord login and the WebSocket hub |
| `client/` | The Vite client with the Discord Embedded App SDK |
| `deploy/` | The Docker image, the compose file and the Caddy site |
| `art/` | The app icon and the Activity cover, with the SVG sources |
| `docs/` | The design of the game, the protocol and the state |

## Run it locally

You need Node 22 or later.

```bash
npm install
```

```bash
npm test
```

```bash
npm run build -w client
```

```bash
ALLOW_DEV_LOGIN=1 npm run dev -w server
```

Open `http://localhost:3000/?room=test&name=Ann` and, in more tabs, the
same address with other names. `ALLOW_DEV_LOGIN=1` lets a browser tab join
without Discord. Do not turn it on for a public server.

For hot reload of the client, also run `npm run dev -w client` and open
port 5173.

## Deploy

1. Copy the repository to `/opt/stickyheads` on the server.
2. Make `/opt/stickyheads/.env` from `.env.example`. Put the Client Secret
   from the OAuth2 page of the Discord Developer Portal in it, and set
   `BIND_IP` to the Tailscale address of the server. Run `chmod 600 .env`.
   The secret never goes into the repository.
3. Build and start the container (the server needs the Docker Compose
   plugin):

   ```bash
   docker compose --env-file .env -f deploy/compose.yml up -d --build
   ```

4. Add `deploy/Caddyfile.site` to the Caddy configuration of the public
   server, and reload Caddy.
5. In the Discord Developer Portal, set the URL mapping `/` to the public
   host, and add the OAuth2 redirect `https://127.0.0.1`. Then turn on
   Activities.

## Terms and privacy

The game service has a
[Terms of Service](https://stickyheads.130.61.124.214.sslip.io/terms) and a
[Privacy Policy](https://stickyheads.130.61.124.214.sslip.io/privacy). The
sources are in `client/public/`. The game keeps no data after a game ends.

## Licence

GPL-3.0. See [LICENSE](LICENSE).
