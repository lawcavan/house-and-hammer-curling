# House & Hammer — Curling

[![make.fun bounty](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125) [![rank](https://make.fun/badge/best-curling-game-20261228-2125/lawcavan/house-and-hammer-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125) [![reward](https://make.fun/badge/best-curling-game-20261228-2125/lawcavan/house-and-hammer-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)


An original, complete curling game that runs **fully offline** in a desktop
browser. No network, no external assets, no dependencies: the ice, stones,
brush and sounds are all drawn/generated in code.

![Aiming a takeout](screenshots/01-aim-takeout.png)

## Play

Open `index.html` in any modern desktop browser. That's it.

To rebuild the JavaScript from the TypeScript source (Node 22+):

```sh
node build.mjs   # main.ts -> main.js, using Node's built-in type stripping
```

## The match

- You (red) vs the computer (yellow), **4 ends, 8 stones each per end**.
- **Hammer**: the team with the hammer throws the last stone of the end.
  Scoring gives the hammer away; a blank end keeps it. The scoreboard shows
  who holds it (🔨).
- **Scoring**: only the team with the stone closest to the button scores —
  one point for every one of its stones nearer the button than the
  opponent's best.
- **Hog line**: a thrown stone that stops short of the far hog line without
  touching another stone is removed. Stones sliding out of the sheet are
  removed too.
- The computer draws, guards, freezes and plays takeouts depending on who
  is shot stone.

## Controls (keyboard + mouse)

| Input | Action |
|---|---|
| Mouse move | Aim (dotted line previews path and stopping point) |
| Hold mouse / Space | Charge power (bar ping-pongs; white tick = draw weight) |
| Release | Throw |
| A / D or ← / → | Set curl — the stone bends more as it slows |
| Hold mouse / Space while your stone slides | **Sweep** — farther, straighter, with a visible brush and polished-ice trail |
| F | Fast-forward 2.2× |
| M | Mute |
| Enter | Next end / new match |

## Physics

- Ice friction decelerates stones; sweeping cuts friction roughly in half
  and reduces curl.
- Curl is a lateral acceleration that grows as the stone slows, so late
  bend is where shots are won and lost — the handle rotation shows the spin.
- Stone-on-stone collisions are elastic (restitution 0.92) with positional
  separation, so takeouts, freezes, guards and runbacks behave sensibly.

## Screenshots

| | |
|---|---|
| ![Sheet](screenshots/04-full-sheet.png) | ![Sweeping](screenshots/02-sweeping.png) |
| The full sheet: house, hog lines, hack | Sweeping a draw home, brush trail on the ice |
| ![Aim](screenshots/01-aim-takeout.png) | ![End score](screenshots/03-end-score.png) |
| Charging a takeout, path preview | End scored — hammer passes over |

Demo scenes used for the screenshots are built in: open
`index.html?demo=sheet`, `?demo=aim`, `?demo=sweep` or `?demo=house`.

## Files

- `index.html` — page shell and side panel (scoreboard, meters, help)
- `styles.css` — layout and panel styling
- `main.ts` — the whole game (TypeScript, erasable types only)
- `main.js` — built output, committed so the game plays with zero build step
- `build.mjs` — dependency-free build via Node's `stripTypeScriptTypes`
- `screenshots/` — the four screenshots above
- `TRANSCRIPT.md` — AI build transcript summary

## License

MIT — see `LICENSE`.
