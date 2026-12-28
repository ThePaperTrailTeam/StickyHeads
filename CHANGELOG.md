# Changelog

Each section lists the changes of one release.

## Unreleased

### Server

- The server answers 400 to a URL that is not valid, and continues.
- A static file that the server cannot read closes only that response.

## 1.0.0

The first release. It has all the features of the design. The game runs as
a verified Discord Activity, and players can find it in the Activities list
of any server.

### Game

- A lobby with a seat for each person who opens the Activity, 2 to 12
  players. Later players watch and get a seat in the next round.
- Host settings: the category (six categories and a custom one), the turn
  timer, and the hints. The host can shuffle the seats.
- A writing phase. The player before you picks your name, and the screen
  shows who still writes.
- A play phase with one yes or no question for each turn, Yes, No and Maybe
  votes from the other players, and a live tally.
- Guesses with a fuzzy match: case, accents, punctuation and small typos do
  not count. For a close guess, the writer of the note decides.
- A hint from the writer after a number of wrong guesses.
- Confetti and a finish place for a correct guess. A player who got the name
  keeps on voting.
- A scoreboard with the places, the notes, the questions and the wrong
  guesses, and "Play again".
- A question history that only you see, and a guess history that all
  players see.

### Server

- A server that controls the game. The client sends what a player wants to
  do, and the server checks it.
- Each player gets a view of the room without the name on the own note. A
  test checks this for each player.
- A seat stays for 60 seconds after a lost connection, and the view comes
  back on reconnect. The turn skips an absent player. When the host leaves,
  the next player in the circle becomes the host.
- One room for each Activity instance. The game keeps no data after a room
  ends.
- The Discord login with the `identify` scope, and the Discord profile
  pictures.

### Look and sound

- Sticky notes, avatars on the rim of a felt table, and a wood background.
- A layout that fits the window on desktop and on phones, with a bottom
  action bar on phones.
- A calm lofi loop that the browser makes, with a button to turn it off.
- An app icon, an Activity cover, a launch background and a banner.

### Deploy

- A Docker image and a compose file. The container listens on a Tailscale
  address only, and Caddy publishes it over HTTPS.
- A Terms of Service and a Privacy Policy page.
