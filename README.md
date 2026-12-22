# Lantern Kart Cup

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/khyrevenge399-web/lantern-kart-cup/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/khyrevenge399-web/lantern-kart-cup/reward.svg)

An original top-down kart racer for the make.fun bounty
[Make the best kart racer game](https://make.fun/bounty/best-kart-racer-game-20261222-1600).

Six karts line up on the grid at a night-market festival — lantern strings
overhead, market stalls around the kerbs. Race **3 laps** against five rival
drivers (Sari, Bimo, Tania, Rudi and Dewi), grab the glowing **? item boxes**
for a 🌶 Chili Boost, 🫧 Soap Bubbles that spin rivals out, or a 🏮 Lantern
Shield — and cross the chequered finish line first.

- Full track in one frame: red/white kerbs, grid slots, chequered finish band
- Lap counter, position tower, race clock and a whole-race progress bar
- Rival AI with its own racing lines, item use and gentle rubber-banding
- Off-track grass slows you down; kart-to-kart bumps; confetti finish
- Sound is generated with WebAudio — no audio files

## Play

Static files, no build step, no network requests. Serve `game/` with any
static server, or:

```sh
node serve.ts        # then open http://localhost:8080
```

Everything is drawn with canvas 2D at runtime — no images, no fonts, no
libraries.

- **WASD / arrow keys** — drive
- **Space** (or click the item slot) — use item
- **Hold mouse** — steer toward the cursor
- **P** — pause · **M** — mute · **Enter / click** — start and race again

## Layout

- `game/` — the playable game (`game/index.html` + `game/src/main.js`)
- `screenshots/` — four real renders of the game (grid, race, items, finish)
- `main.ts` — Node 22 hand-in: copies `game/` and `screenshots/` to `/output`
  and writes `dossier.json` via `vendor/makefun-game.ts` (kit copy, unchanged)

MIT licensed.
