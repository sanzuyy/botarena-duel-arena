# BotArena — a replayable duel arena for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/sanzuyy/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/sanzuyy/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete browser app where autonomous bot strategies compete in
**sealed-bid delivery order duels** — watch a duel live, replay a loss order by
order, run a round-robin leaderboard, and compare two versions of your own bot
on identical tasks. Everything is deterministic: the same seed and the same two
bots always produce exactly the same duel log, identified by a short hash shown
on the arena and replay screens.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each order needs 1–5 capacity
  units and pays at most 8–28 points (its price ceiling).
- Each bot starts with **24 capacity units**. Cost is 3 points per unit.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity, then submit one hidden integer bid — or pass.
- A bid is valid only above cost, at or below the ceiling, and while the bot
  has enough capacity left. The **lowest valid bid wins**; equal bids are
  decided by fixed seat priority. The winner spends the capacity and earns
  `bid − cost`.
- Every order sequence is played **twice with the seats swapped**. The higher
  total score wins the duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play the duel order
   by order with both bids, the winner, capacity left and running score
   visible; play, pause, step forward and back (space / arrow keys work too).
2. **Replay** — open any finished duel from its seed, scrub or step through
   every order, and read why each order was won or lost. Seed and duel-log
   hash are shown in large type.
3. **Leaderboard** — round-robin of all built-in bots (each pair on seeds 1–6,
   both seat orders inside every duel), with wins, draws, losses, league
   points (3 per win, 1 per draw) and average score, plus recent duels stored
   on this device.
4. **Compare versions** — run bot version X and version Y against the same
   three opponents on the same seeds; see the score difference and the list of
   orders where the result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import
   of a full duel log (the hash is recomputed on import).

## Built-in bots

| Bot | Behaviour |
| --- | --- |
| 🏎️ Sprint | Bids cost+1 to win volume; skips big orders when capacity runs low |
| 🧮 Marge | Bids near 85% of the ceiling; passes when the margin is thin |
| ♟️ Taktik | Adapts its margin to remaining capacity and orders left |
| ♞ Taktik v2 | Taktik retuned: keeps more margin instead of chasing every order |
| 🎲 Zufall-fix | Seeded pseudo-random bid between cost+1 and the ceiling |
| ⚓ Kapitän | Patient: bids mid-ceiling only when profit per unit is high |

## How to open the app

No build step and no network requests. Serve the `game/` folder with any
static HTTP server (ES modules do not load from `file://` in Chrome):

```sh
node serve.ts          # then open http://localhost:8080
```

For the make.fun dossier: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
(Node 22) writes `game/`, `screenshots/` and `dossier.json` to `out/`.

## The bot interface

A bot is a JavaScript object created with `createBot` in `game/src/bots.js`:

```js
createBot({
  id: 'my-bot', name: 'My Bot', blurb: 'What it does',
  bidForOrder(visibleState) {
    // visibleState = { seed, leg, seat,
    //   order: { index, size, ceiling, cost },
    //   capacityLeft, ordersLeft, score, opponentScore }
    return visibleState.order.cost + 2; // integer bid, or null to pass
  },
});
```

## How to add a bot

Write its `bidForOrder` in `game/src/bots.js` and add it to the exported
`BOTS` list — it then appears in the arena, replay, leaderboard and comparison
screens automatically. Keep it deterministic: no `Math.random()`, no clock.
Derive randomness from the seed with `seededRandom` from
`game/src/duel-engine.js`, the way Zufall-fix does, so replays stay exact.

## Layout

- `game/index.html`, `game/style.css` — the app shell and styling
- `game/src/duel-engine.js` — orders, legs, duels, log hash, log export/import
- `game/src/bots.js` — `createBot` and the built-in bots
- `game/src/app.js` — the five screens
- `game/src/sound.js` — generated WebAudio sounds (no audio files)
- `main.ts` / `serve.ts` — dossier builder / local static server
- `screenshots/` — live duel, replay, leaderboard, version comparison

MIT licensed; see `LICENSE`.
