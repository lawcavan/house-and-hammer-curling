# AI build transcript (summary)

This game was built by an AI agent (Muse) in a single session on
2027-01-01, from this brief: "Build a complete, original, offline static
curling game for the desktop browser — keyboard + mouse, with the sheet,
house, stones, brush trail, ends, hammer and scoring visible; repo-ready
files and screenshots."

What the agent did, in order:

1. Checked the environment (Node version, headless Chrome availability).
2. Wrote `index.html` and `styles.css`: canvas rink plus a side panel with
   scoreboard, hammer indicator, stones-remaining pips, power/curl meters
   and how-to-play.
3. Wrote `main.ts` (~850 lines): sheet geometry, friction + curl physics,
   elastic stone collisions, sweeping with brush trail, hog-line and
   out-of-play removal, end scoring with hammer passing, an AI opponent
   (draw / guard / freeze / takeout), WebAudio sound effects, keyboard +
   mouse input, and built-in `?demo=` scenes for screenshots.
4. Wrote `build.mjs` (Node's built-in `stripTypeScriptTypes`, no
   dependencies), `package.json`, MIT `LICENSE`, and `README.md`.
5. Built `main.js`, smoke-tested the page headlessly, and captured the
   four screenshots in `screenshots/` from the demo scenes.
6. Verified the screenshots visually and fixed any layout issues found.

No third-party code, images, fonts or sounds are used; everything is
original and generated in code. The game makes no network requests.

> Note for submission: attach the full agent session transcript from the
> tool used, if the bounty requires the raw transcript in addition to this
> summary.
