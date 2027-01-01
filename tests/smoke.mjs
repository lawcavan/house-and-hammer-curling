// Headless smoke test: stubs the DOM/canvas, loads main.js, and plays a
// full 4-end match (scripted red throws + the real AI) to completion.
// Run: node build.mjs && node tests/smoke.mjs
import assert from "node:assert";

const gradient = { addColorStop() {} };
const ctx = new Proxy({}, {
  get(_t, prop) {
    if (prop === "createLinearGradient" || prop === "createRadialGradient") return () => gradient;
    if (prop === "measureText") return () => ({ width: 10 });
    return () => {};
  },
  set() { return true; },
});
function makeEl() {
  return {
    textContent: "", innerHTML: "", className: "", style: {},
    addEventListener() {}, getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 760, height: 980 }),
  };
}
const elements = {};
globalThis.document = { getElementById: (id) => (elements[id] ??= makeEl()) };
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.location = { search: "" };
let frameCb = null;
globalThis.requestAnimationFrame = (cb) => { frameCb = cb; };

await import(new URL("../main.js", import.meta.url));
const game = globalThis.__curling;
assert.ok(game, "game API exposed");
const { state } = game;
state.sound = false;
state.speedMul = 4;

let now = performance.now();
let redThrows = 0;
for (let i = 0; i < 400000 && state.phase !== "matchOver"; i++) {
  if (state.phase === "aim") {
    // Scripted player: mostly draws, sometimes a takeout-weight throw.
    const power = redThrows % 4 === 3 ? 72 : 46 + (redThrows % 3) * 3;
    const angle = -Math.PI / 2 + ((redThrows % 5) - 2) * 0.012;
    game.throwStone("red", angle, game.powerToSpeed(power), (redThrows % 3 - 1) * 0.5);
    redThrows++;
  } else if (state.phase === "endScore") {
    game.continueAfterEnd();
  }
  const cb = frameCb; frameCb = null;
  assert.ok(cb, "animation frame registered");
  now += 16;
  cb(now);
}

assert.equal(state.phase, "matchOver", "match completes");
assert.equal(state.scores.red.length, 4, "4 ends scored for red");
assert.equal(state.scores.yellow.length, 4, "4 ends scored for yellow");
assert.equal(redThrows, 32, "player threw 8 stones x 4 ends");
for (let e = 0; e < 4; e++) {
  assert.ok(state.scores.red[e] === 0 || state.scores.yellow[e] === 0,
    `only one team scores in end ${e + 1}`);
}
const total = (t) => state.scores[t].reduce((a, b) => a + b, 0);
console.log(`SMOKE OK — full match completed. Red ${total("red")} : ${total("yellow")} Yellow.`);
console.log("Ends:", state.scores.red.map((r, i) => `${r}-${state.scores.yellow[i]}`).join("  "));
