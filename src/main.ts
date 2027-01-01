// House & Hammer — an original, fully offline curling game.
// Entry point (TypeScript, erasable types only so Node 22+ can strip them).
// Build with `node build.mjs`, then open index.html. No network, no assets.

type Team = "red" | "yellow";
type Phase = "aim" | "charging" | "moving" | "aiWait" | "endScore" | "matchOver";

interface TrailMark { x: number; y: number; a: number; w: number }
interface Stone {
  id: number; team: Team; x: number; y: number; vx: number; vy: number;
  angle: number; spin: number; active: boolean; touched: boolean;
  alpha: number; trail: TrailMark[];
}

// ---- Sheet geometry (canvas pixels) ----
const W = 760, H = 980;
const SHEET_L = 92, SHEET_R = 668, SHEET_T = 34, SHEET_B = 946;
const CENTER_X = (SHEET_L + SHEET_R) / 2;          // 380
const HOUSE_Y = 196;                                // tee / button
const HOUSE_R = 148;
const HACK_Y = 876;
const HOG_FAR = 372, HOG_NEAR = 742;
const STONE_R = 16;
const FRICTION = 52;                                // px/s^2 deceleration
const STONES_PER_END = 8;
const TOTAL_ENDS = 4;

const canvas = document.getElementById("rink") as HTMLCanvasElement;
const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

const params = new URLSearchParams(location.search);
const DEMO = params.get("demo") || "";

interface GameState {
  phase: Phase; end: number; hammer: Team; order: Team[]; throwIndex: number;
  stones: Stone[]; scores: Record<Team, number[]>; aimAngle: number;
  power: number; chargeDir: number; spin: number; message: string;
  movingStone: Stone | null; aiTimer: number; sweeping: boolean;
  aiSweep: boolean; speedMul: number; sound: boolean; endSummary: string;
  brushPhase: number; nextId: number; lastScorer: Team | null;
}

const state: GameState = {
  phase: "aim", end: 1, hammer: "red", order: [], throwIndex: 0,
  stones: [], scores: { red: [], yellow: [] },
  aimAngle: -Math.PI / 2, power: 0, chargeDir: 1, spin: 0,
  message: "", movingStone: null, aiTimer: 0, sweeping: false,
  aiSweep: false, speedMul: 1, sound: true, endSummary: "",
  brushPhase: 0, nextId: 1, lastScorer: null,
};

const other = (t: Team): Team => (t === "red" ? "yellow" : "red");
const teamName = (t: Team): string => (t === "red" ? "You" : "Computer");
const distToButton = (s: Stone): number => Math.hypot(s.x - CENTER_X, s.y - HOUSE_Y);

// Ice pebble texture, generated once (deterministic seed for stable screenshots).
const pebbles: { x: number; y: number; r: number; a: number }[] = [];
{
  let seed = 1234567;
  const rnd = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 2600; i++) {
    pebbles.push({ x: SHEET_L + rnd() * (SHEET_R - SHEET_L), y: SHEET_T + rnd() * (SHEET_B - SHEET_T), r: 0.6 + rnd() * 1.5, a: 0.05 + rnd() * 0.12 });
  }
}

// ---- Sound (WebAudio, no assets) ----
let audio: AudioContext | null = null;
function beep(freq: number, dur: number, gain: number, type: OscillatorType): void {
  if (!state.sound) return;
  try {
    if (!audio) audio = new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch { /* audio unavailable: stay silent */ }
}
const clickSound = (strength: number): void => beep(1400 + strength * 900, 0.07, Math.min(0.22, 0.05 + strength * 0.2), "triangle");

// ---- Match flow ----
function buildOrder(): Team[] {
  const first = other(state.hammer);
  const order: Team[] = [];
  for (let i = 0; i < STONES_PER_END * 2; i++) order.push(i % 2 === 0 ? first : state.hammer);
  return order;
}

function startEnd(): void {
  state.stones = [];
  state.order = buildOrder();
  state.throwIndex = 0;
  state.movingStone = null;
  state.power = 0; state.spin = 0; state.aimAngle = -Math.PI / 2;
  beginTurn();
}

function resetMatch(): void {
  state.end = 1; state.hammer = "red";
  state.scores = { red: [], yellow: [] };
  state.lastScorer = null;
  startEnd();
  setMessage("New match. You hold the hammer in end 1 — last stone is yours.");
}

function currentTeam(): Team { return state.order[state.throwIndex]; }

function beginTurn(): void {
  state.power = 0; state.chargeDir = 1;
  const team = currentTeam();
  const left = STONES_PER_END - Math.floor(state.throwIndex / 2);
  if (team === "yellow") {
    state.phase = "aiWait"; state.aiTimer = 0.9;
    setMessage(`Computer to throw (${left} stone${left === 1 ? "" : "s"} left this end)…`);
  } else {
    state.phase = "aim";
    setMessage(left === 1 && state.hammer === "red"
      ? "Last stone of the end — the hammer is yours. Make it count."
      : `Your throw (${left} stone${left === 1 ? "" : "s"} left). Aim, hold to charge, release.`);
  }
  updatePanel();
}

function setMessage(m: string): void { state.message = m; el("message").textContent = m; }

function throwStone(team: Team, angle: number, speed: number, spin: number): void {
  const stone: Stone = {
    id: state.nextId++, team, x: CENTER_X, y: HACK_Y,
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    angle: 0, spin, active: true, touched: false, alpha: 1, trail: [],
  };
  state.stones.push(stone);
  state.movingStone = stone;
  state.phase = "moving";
  state.aiSweep = team === "yellow" && Math.random() < 0.55;
  beep(320, 0.12, 0.05, "sine");
  if (team === "red") setMessage("Away it goes — hold mouse / Space to sweep!");
  updatePanel();
}

function powerToSpeed(power: number): number { return 168 + power * 2.85; } // 168..453 px/s
function speedForDistance(d: number): number { return Math.sqrt(2 * FRICTION * Math.max(0, d)); }

// ---- AI opponent ----
function aiThrow(): void {
  const inHouse = state.stones.filter(s => s.active && distToButton(s) <= HOUSE_R + STONE_R);
  const reds = inHouse.filter(s => s.team === "red").sort((a, b) => distToButton(a) - distToButton(b));
  const yellows = inHouse.filter(s => s.team === "yellow").sort((a, b) => distToButton(a) - distToButton(b));
  const err = (): number => (Math.random() + Math.random() - 1); // -1..1, centred
  let targetX = CENTER_X, targetY = HOUSE_Y, extra = 0, verb = "draws to the button";

  if (reds.length && (!yellows.length || distToButton(reds[0]) < distToButton(yellows[0]))) {
    // Red is shot stone: take it out (or freeze onto it if it is buried near button).
    const t = reds[0];
    targetX = t.x; targetY = t.y;
    if (distToButton(t) < 34 && Math.random() < 0.45) { extra = -STONE_R * 1.6; verb = "freezes onto your shot stone"; }
    else { extra = 150 + Math.random() * 90; verb = "plays the takeout"; }
  } else if (yellows.length && state.throwIndex < STONES_PER_END * 2 - 2) {
    // Yellow is shot: put a guard in front of the house.
    targetX = CENTER_X + (Math.random() * 90 - 45); targetY = HOUSE_Y + HOUSE_R + 74;
    verb = "puts up a guard";
  } else if (yellows.length) {
    targetX = CENTER_X + (Math.random() * 70 - 35); targetY = HOUSE_Y + 26;
    verb = "draws in for a second point";
  }
  const spin = (Math.random() * 1.4 - 0.7);
  // Compensate for curl: aim off to the opposite side of the bend.
  const aimX = targetX - spin * 46 + err() * 13;
  const angle = Math.atan2(targetY - HACK_Y, aimX - CENTER_X) + err() * 0.004;
  const dist = Math.hypot(targetX - CENTER_X, targetY - HACK_Y) + extra;
  const speed = speedForDistance(dist) * (1 + err() * 0.028);
  setMessage(`Computer ${verb}…`);
  throwStone("yellow", angle, speed, spin);
}

// ---- Physics ----
function stepStone(s: Stone, dt: number, sweeping: boolean): void {
  const speed = Math.hypot(s.vx, s.vy);
  if (speed <= 0) return;
  const ux = s.vx / speed, uy = s.vy / speed;
  // Curl: lateral acceleration, stronger as the stone slows. Sweeping straightens it.
  const curl = s.spin * 17 * Math.max(0, 1 - speed / 520) * (sweeping ? 0.45 : 1);
  s.vx += -uy * curl * dt;
  s.vy += ux * curl * dt;
  const decel = FRICTION * (sweeping ? 0.52 : 1);
  const ns = Math.max(0, speed - decel * dt);
  if (ns === 0) { s.vx = 0; s.vy = 0; }
  else { const k = ns / speed; s.vx *= k; s.vy *= k; }
  s.x += s.vx * dt; s.y += s.vy * dt;
  s.angle += s.spin * dt * 1.6;
}

function collide(a: Stone, b: Stone): void {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy), min = STONE_R * 2;
  if (d === 0 || d >= min) return;
  const nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
  const along = rvx * nx + rvy * ny;
  if (along >= 0) return;
  const rest = 0.92, impulse = -(1 + rest) * along / 2;
  a.vx -= impulse * nx; a.vy -= impulse * ny;
  b.vx += impulse * nx; b.vy += impulse * ny;
  a.touched = true; b.touched = true;
  clickSound(Math.min(1, Math.abs(along) / 260));
}

function updatePhysics(dt: number): void {
  const sub = 4, sdt = dt / sub;
  for (let i = 0; i < sub; i++) {
    for (const s of state.stones) {
      if (!s.active) continue;
      const isThrown = s === state.movingStone;
      const sweeping = isThrown && ((s.team === "red" && state.sweeping) || (s.team === "yellow" && state.aiSweep));
      stepStone(s, sdt, sweeping);
    }
    const act = state.stones.filter(s => s.active);
    for (let i = 0; i < act.length; i++)
      for (let j = i + 1; j < act.length; j++) collide(act[i], act[j]);
  }
  // Brush trail behind a swept stone.
  const m = state.movingStone;
  if (m && m.active && Math.hypot(m.vx, m.vy) > 12) {
    const sweeping = (m.team === "red" && state.sweeping) || (m.team === "yellow" && state.aiSweep);
    if (sweeping) {
      state.brushPhase += dt * 26;
      m.trail.push({ x: m.x, y: m.y - 26, a: 0.55, w: 30 + Math.sin(state.brushPhase) * 8 });
      if (m.trail.length > 90) m.trail.shift();
    }
  }
  for (const s of state.stones) for (const t of s.trail) t.a -= dt * 0.16;
}

function allStopped(): boolean {
  return state.stones.every(s => !s.active || Math.hypot(s.vx, s.vy) < 3.5);
}

function finishThrow(): void {
  const thrown = state.movingStone;
  for (const s of state.stones) {
    if (!s.active) continue;
    const out = s.x < SHEET_L + STONE_R * 0.4 || s.x > SHEET_R - STONE_R * 0.4 || s.y < SHEET_T + 4;
    const hogged = s === thrown && !s.touched && s.y > HOG_FAR;
    if (out || hogged) {
      s.active = false;
      if (hogged) setMessage("Hogged! The stone never crossed the far hog line, so it comes off.");
      else if (s === thrown) setMessage("That one slid out of play.");
    }
    s.vx = 0; s.vy = 0;
  }
  state.movingStone = null;
  state.sweeping = false;
  state.throwIndex++;
  if (state.throwIndex >= STONES_PER_END * 2) scoreEnd();
  else beginTurn();
  updatePanel();
}

function scoreEnd(): void {
  const inHouse = state.stones.filter(s => s.active && distToButton(s) <= HOUSE_R + STONE_R * 0.6)
    .sort((a, b) => distToButton(a) - distToButton(b));
  let scorer: Team | null = null, points = 0;
  if (inHouse.length) {
    scorer = inHouse[0].team;
    for (const s of inHouse) { if (s.team === scorer) points++; else break; }
  }
  state.scores.red.push(scorer === "red" ? points : 0);
  state.scores.yellow.push(scorer === "yellow" ? points : 0);
  state.lastScorer = scorer;
  if (scorer) {
    state.endSummary = scorer === "red"
      ? `You score ${points} in end ${state.end}!`
      : `Computer scores ${points} in end ${state.end}.`;
    state.hammer = other(scorer); // scoring team gives up the hammer
  } else {
    state.endSummary = `Blank end — nobody scores. ${teamName(state.hammer)} keep${state.hammer === "red" ? "" : "s"} the hammer.`;
  }
  if (state.end >= TOTAL_ENDS) {
    state.phase = "matchOver";
    const r = total("red"), y = total("yellow");
    state.endSummary += r > y ? `  Final: you win ${r}–${y}. 🏆`
      : y > r ? `  Final: computer wins ${y}–${r}.`
      : `  Final: ${r}–${y}, an honourable draw.`;
  } else {
    state.phase = "endScore";
  }
  setMessage(state.endSummary);
  beep(scorer === "red" ? 880 : 440, 0.25, 0.08, "sine");
  updatePanel();
}

function total(t: Team): number { return state.scores[t].reduce((a, b) => a + b, 0); }

function continueAfterEnd(): void {
  if (state.phase === "matchOver") { resetMatch(); return; }
  if (state.phase !== "endScore") return;
  state.end++;
  startEnd();
  setMessage(`End ${state.end}. Hammer: ${teamName(state.hammer)}.`);
}

// ---- Drawing ----
function drawSheet(): void {
  // Surround / boards
  ctx.fillStyle = "#0a2e42"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#123f59"; ctx.fillRect(14, 14, W - 28, H - 28);
  ctx.save();
  ctx.translate(38, H / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = "rgba(220,238,246,.75)"; ctx.font = "bold 25px Georgia"; ctx.textAlign = "center";
  ctx.fillText("C U R L I N G   C L U B", 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(W - 38, H / 2); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = "rgba(220,238,246,.75)"; ctx.font = "bold 25px Georgia"; ctx.textAlign = "center";
  ctx.fillText("H O U S E  &  H A M M E R", 0, 0);
  ctx.restore();

  // Ice
  const ice = ctx.createLinearGradient(0, SHEET_T, 0, SHEET_B);
  ice.addColorStop(0, "#eef6fa"); ice.addColorStop(0.5, "#dcecf4"); ice.addColorStop(1, "#e8f2f7");
  ctx.fillStyle = ice;
  ctx.beginPath(); ctx.roundRect(SHEET_L, SHEET_T, SHEET_R - SHEET_L, SHEET_B - SHEET_T, 14); ctx.fill();
  ctx.strokeStyle = "#9db9c9"; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(SHEET_L, SHEET_T, SHEET_R - SHEET_L, SHEET_B - SHEET_T, 14); ctx.clip();
  for (const p of pebbles) {
    ctx.fillStyle = `rgba(120,160,185,${p.a})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  // House rings
  const rings: [number, string][] = [[HOUSE_R, "#1d6fb8"], [HOUSE_R * 0.68, "#ffffff"], [HOUSE_R * 0.38, "#d63a2f"], [HOUSE_R * 0.15, "#ffffff"]];
  for (const [r, c] of rings) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(CENTER_X, HOUSE_Y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(30,60,80,.35)"; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.fillStyle = "#10222e"; ctx.beginPath(); ctx.arc(CENTER_X, HOUSE_Y, 4, 0, Math.PI * 2); ctx.fill();
  // Lines
  ctx.strokeStyle = "rgba(16,60,90,.55)"; ctx.lineWidth = 2;
  line(SHEET_L, HOUSE_Y, SHEET_R, HOUSE_Y);                       // tee line
  line(SHEET_L, SHEET_T + 26, SHEET_R, SHEET_T + 26);             // back line
  ctx.strokeStyle = "rgba(16,60,90,.35)";
  line(CENTER_X, SHEET_T, CENTER_X, SHEET_B);                     // centre line
  ctx.strokeStyle = "#d63a2f"; ctx.lineWidth = 7;
  line(SHEET_L, HOG_FAR, SHEET_R, HOG_FAR);                       // far hog line
  line(SHEET_L, HOG_NEAR, SHEET_R, HOG_NEAR);                     // near hog line
  ctx.fillStyle = "rgba(214,58,47,.85)"; ctx.font = "bold 15px Georgia"; ctx.textAlign = "left";
  ctx.fillText("HOG LINE", SHEET_L + 10, HOG_FAR - 10);
  ctx.fillStyle = "rgba(16,60,90,.7)";
  ctx.fillText("BACK LINE", SHEET_L + 10, SHEET_T + 20);
  // Hack
  ctx.fillStyle = "#33424e";
  ctx.beginPath(); ctx.roundRect(CENTER_X - 26, HACK_Y + 14, 52, 12, 5); ctx.fill();
  ctx.fillStyle = "rgba(16,60,90,.7)"; ctx.textAlign = "center";
  ctx.fillText("HACK", CENTER_X, HACK_Y + 48);
  ctx.restore();
}
function line(x1: number, y1: number, x2: number, y2: number): void {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function drawStone(s: Stone): void {
  ctx.save();
  ctx.globalAlpha = s.alpha;
  // Shadow
  ctx.fillStyle = "rgba(20,45,65,.28)";
  ctx.beginPath(); ctx.ellipse(s.x + 3, s.y + 5, STONE_R, STONE_R * 0.82, 0, 0, Math.PI * 2); ctx.fill();
  // Granite body
  const g = ctx.createRadialGradient(s.x - 6, s.y - 7, 3, s.x, s.y, STONE_R + 2);
  g.addColorStop(0, "#fdfdfd"); g.addColorStop(0.55, "#cfd8dc"); g.addColorStop(1, "#7e939e");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#546e7a"; ctx.lineWidth = 1.6; ctx.stroke();
  // Coloured band + handle (rotates with curl, so spin is visible)
  ctx.strokeStyle = s.team === "red" ? "#d63a2f" : "#e8a812";
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R - 4.5, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  ctx.strokeStyle = s.team === "red" ? "#a02318" : "#9c6d04";
  ctx.lineWidth = 4.5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
  ctx.fillStyle = s.team === "red" ? "#d63a2f" : "#e8a812";
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawBrush(s: Stone): void {
  const speed = Math.hypot(s.vx, s.vy);
  const ux = speed > 1 ? s.vx / speed : 0, uy = speed > 1 ? s.vy / speed : -1;
  const sway = Math.sin(state.brushPhase) * 15;
  const bx = s.x + ux * 34 - uy * sway, by = s.y + uy * 34 + ux * sway;
  ctx.save();
  ctx.translate(bx, by); ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2);
  // Brush head with bristles
  ctx.fillStyle = "#e8a812";
  ctx.beginPath(); ctx.roundRect(-24, -6, 48, 12, 5); ctx.fill();
  ctx.strokeStyle = "rgba(90,60,10,.8)"; ctx.lineWidth = 1.4;
  for (let i = -22; i <= 22; i += 4) { ctx.beginPath(); ctx.moveTo(i, 6); ctx.lineTo(i + sway * 0.12, 13); ctx.stroke(); }
  // Handle angling away
  ctx.strokeStyle = "#8a5a2b"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(26, -64); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "rgba(11,111,164,.92)"; ctx.font = "bold 19px Georgia"; ctx.textAlign = "center";
  ctx.fillText("SWEEP! SWEEP!", s.x, s.y - 58);
}

function drawAim(): void {
  if (state.phase !== "aim" && state.phase !== "charging") return;
  if (currentTeam() !== "red") return;
  // Preview stone at the hack
  drawStone({ id: 0, team: "red", x: CENTER_X, y: HACK_Y, vx: 0, vy: 0, angle: 0, spin: state.spin, active: true, touched: false, alpha: 0.95, trail: [] });
  // Simulated path (friction + curl, no collisions)
  const power = state.phase === "charging" ? state.power : 47;
  const speed = powerToSpeed(power);
  let x = CENTER_X, y = HACK_Y, vx = Math.cos(state.aimAngle) * speed, vy = Math.sin(state.aimAngle) * speed;
  const ghost: Stone = { id: -1, team: "red", x, y, vx, vy, angle: 0, spin: state.spin, active: true, touched: false, alpha: 1, trail: [] };
  ctx.fillStyle = "rgba(11,111,164,.75)";
  let steps = 0;
  while (Math.hypot(ghost.vx, ghost.vy) > 6 && steps < 900) {
    stepStone(ghost, 1 / 60, false);
    steps++;
    if (steps % 9 === 0) { ctx.beginPath(); ctx.arc(ghost.x, ghost.y, 3.2, 0, Math.PI * 2); ctx.fill(); }
    if (ghost.y < SHEET_T || ghost.x < SHEET_L || ghost.x > SHEET_R) break;
  }
  // Predicted stopping point
  ctx.strokeStyle = "#0b6fa4"; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(ghost.x, ghost.y, STONE_R, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ghost.x - 7, ghost.y); ctx.lineTo(ghost.x + 7, ghost.y);
  ctx.moveTo(ghost.x, ghost.y - 7); ctx.lineTo(ghost.x, ghost.y + 7);
  ctx.stroke();
  ctx.fillStyle = "rgba(11,111,164,.95)"; ctx.font = "italic 15px Georgia"; ctx.textAlign = "center";
  ctx.fillText(state.phase === "charging" ? "release to throw" : "hold mouse / Space to charge", CENTER_X, HACK_Y + 64);
}

function drawOverlay(): void {
  if (state.phase !== "endScore" && state.phase !== "matchOver") return;
  ctx.fillStyle = "rgba(8,28,41,.68)"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#f4f8fa";
  ctx.beginPath(); ctx.roundRect(110, 400, W - 220, 190, 18); ctx.fill();
  ctx.fillStyle = "#10222e"; ctx.textAlign = "center";
  ctx.font = "bold 30px Georgia";
  ctx.fillText(state.phase === "matchOver" ? "Match complete" : `End ${state.end} complete`, CENTER_X, 458);
  ctx.font = "20px Georgia";
  wrapText(state.endSummary, CENTER_X, 498, W - 300, 27);
  ctx.font = "italic 17px Georgia"; ctx.fillStyle = "#0b6fa4";
  ctx.fillText(state.phase === "matchOver" ? "Press Enter for a new match" : "Press Enter for the next end", CENTER_X, 566);
}
function wrapText(text: string, x: number, y: number, maxW: number, lh: number): void {
  const words = text.split(" "); let row = "", yy = y;
  for (const w of words) {
    if (ctx.measureText(row + " " + w).width > maxW && row) { ctx.fillText(row, x, yy); row = w; yy += lh; }
    else row = row ? row + " " + w : w;
  }
  if (row) ctx.fillText(row, x, yy);
}

function draw(): void {
  drawSheet();
  // Brush trails (polished ice streaks)
  for (const s of state.stones) {
    for (const t of s.trail) {
      if (t.a <= 0) continue;
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.6, t.a)})`;
      ctx.beginPath(); ctx.ellipse(t.x, t.y, t.w / 2, 9, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  const sorted = [...state.stones].filter(s => s.active).sort((a, b) => a.y - b.y);
  for (const s of sorted) drawStone(s);
  const m = state.movingStone;
  if (m && m.active && state.phase === "moving" &&
      ((m.team === "red" && state.sweeping) || (m.team === "yellow" && state.aiSweep))) drawBrush(m);
  drawAim();
  drawOverlay();
}

// ---- Side panel ----
function updatePanel(): void {
  const banner = el("turnBanner");
  if (state.phase === "matchOver") banner.textContent = "Match complete";
  else if (state.phase === "endScore") banner.textContent = `End ${state.end} complete`;
  else {
    const t = currentTeam();
    banner.textContent = `End ${state.end} · ${t === "red" ? "Your throw" : "Computer's throw"}${state.throwIndex === STONES_PER_END * 2 - 1 ? " (hammer)" : ""}`;
    banner.className = "turn-banner" + (t === "yellow" ? " cpu" : "");
  }
  if (state.phase === "endScore" || state.phase === "matchOver") banner.className = "turn-banner";

  let html = "<tr><th></th>" + Array.from({ length: TOTAL_ENDS }, (_, i) => `<th>${i + 1}</th>`).join("") + "<th>Total</th></tr>";
  for (const t of ["red", "yellow"] as Team[]) {
    html += `<tr><td class="team ${t}-text">${t === "red" ? "You" : "Computer"}${state.hammer === t ? " 🔨" : ""}</td>`;
    for (let i = 0; i < TOTAL_ENDS; i++) html += `<td>${state.scores[t][i] ?? "–"}</td>`;
    html += `<td><b>${total(t)}</b></td></tr>`;
  }
  el("scoreboard").innerHTML = html;
  el("hammerLine").textContent = `🔨 Hammer: ${teamName(state.hammer)} (${state.hammer}) — throws last`;
  const thrown = (t: Team): number => state.order.slice(0, state.throwIndex).filter(x => x === t).length;
  el("redStones").textContent = "●".repeat(STONES_PER_END - thrown("red")) + "○".repeat(thrown("red"));
  el("yellowStones").textContent = "●".repeat(STONES_PER_END - thrown("yellow")) + "○".repeat(thrown("yellow"));
  el("continueBtn").className = (state.phase === "endScore" || state.phase === "matchOver") ? "primary" : "primary hidden";
  el("continueBtn").textContent = state.phase === "matchOver" ? "New match ▸" : "Next end ▸";
}

function updateMeters(): void {
  el("powerFill").style.width = `${state.power}%`;
  el("powerValue").textContent = `${Math.round(state.power)}%`;
  const spin = state.spin;
  const fill = el("spinFill");
  if (spin >= 0) { fill.style.left = "50%"; fill.style.width = `${spin * 50}%`; }
  else { fill.style.left = `${50 + spin * 50}%`; fill.style.width = `${-spin * 50}%`; }
  el("spinValue").textContent = Math.abs(spin) < 0.05 ? "straight"
    : spin > 0 ? `curls right ${Math.round(spin * 100)}%` : `curls left ${Math.round(-spin * 100)}%`;
}

// ---- Input ----
function canvasPos(ev: PointerEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * (W / r.width), y: (ev.clientY - r.top) * (H / r.height) };
}
canvas.addEventListener("pointermove", (ev: PointerEvent) => {
  if (state.phase !== "aim" && state.phase !== "charging") return;
  const p = canvasPos(ev);
  let a = Math.atan2(p.y - HACK_Y, p.x - CENTER_X);
  const min = -Math.PI / 2 - 0.42, max = -Math.PI / 2 + 0.42;
  a = Math.max(min, Math.min(max, a));
  state.aimAngle = a;
});
function pressStart(): void {
  if (DEMO) return;
  if (state.phase === "aim" && currentTeam() === "red") {
    state.phase = "charging"; state.power = 0; state.chargeDir = 1;
  } else if (state.phase === "moving" && state.movingStone?.team === "red") {
    state.sweeping = true;
  }
}
function pressEnd(): void {
  if (state.phase === "charging") {
    throwStone("red", state.aimAngle, powerToSpeed(state.power), state.spin);
  }
  state.sweeping = false;
}
canvas.addEventListener("pointerdown", (ev: PointerEvent) => { ev.preventDefault(); pressStart(); });
window.addEventListener("pointerup", pressEnd);
window.addEventListener("keydown", (ev: KeyboardEvent) => {
  if (ev.code === "Space") { ev.preventDefault(); if (!ev.repeat) pressStart(); }
  else if (ev.key === "a" || ev.key === "A" || ev.key === "ArrowLeft") state.spin = Math.max(-1, state.spin - 0.2);
  else if (ev.key === "d" || ev.key === "D" || ev.key === "ArrowRight") state.spin = Math.min(1, state.spin + 0.2);
  else if (ev.key === "Enter") continueAfterEnd();
  else if (ev.key === "f" || ev.key === "F") toggleSpeed();
  else if (ev.key === "m" || ev.key === "M") toggleSound();
});
window.addEventListener("keyup", (ev: KeyboardEvent) => { if (ev.code === "Space") pressEnd(); });

function toggleSpeed(): void {
  state.speedMul = state.speedMul === 1 ? 2.2 : 1;
  el("speedBtn").textContent = `Speed: ${state.speedMul === 1 ? "1×" : "2.2×"}`;
}
function toggleSound(): void {
  state.sound = !state.sound;
  el("soundBtn").textContent = `Sound: ${state.sound ? "on" : "off"}`;
}
el("newMatchBtn").addEventListener("click", () => resetMatch());
el("continueBtn").addEventListener("click", () => continueAfterEnd());
el("speedBtn").addEventListener("click", toggleSpeed);
el("soundBtn").addEventListener("click", toggleSound);

// ---- Demo scenes for screenshots (?demo=aim|sweep|house|sheet) ----
function demoStone(team: Team, x: number, y: number, angle = 0.6): Stone {
  return { id: state.nextId++, team, x, y, vx: 0, vy: 0, angle, spin: 0, active: true, touched: true, alpha: 1, trail: [] };
}
function setupDemo(kind: string): void {
  resetMatch();
  if (kind === "sheet") {
    // Computer (throwing first, you hold the hammer) opened with a guard.
    state.stones = [demoStone("yellow", CENTER_X - 24, HOUSE_Y + HOUSE_R + 70, 0.8)];
    state.throwIndex = 1; state.phase = "aim";
    state.aimAngle = -Math.PI / 2 + 0.03; state.spin = 0.4;
    setMessage("End 1. Computer guards the house — your throw. Aim, hold to charge, release.");
    updatePanel();
    return;
  }
  state.end = 2; state.scores = { red: [2], yellow: [1] }; state.hammer = "red";
  state.order = buildOrder();
  if (kind === "aim") {
    state.stones = [
      demoStone("yellow", CENTER_X + 18, HOUSE_Y - 26, 0.4),
      demoStone("red", CENTER_X - 58, HOUSE_Y + 44, 1.2),
      demoStone("yellow", CENTER_X + 84, HOUSE_Y + 66, 2.1),
      demoStone("red", CENTER_X - 30, HOUSE_Y + HOUSE_R + 66, 0.9), // guard
    ];
    state.throwIndex = 13; state.phase = "charging"; state.power = 58;
    state.aimAngle = -Math.PI / 2 - 0.035; state.spin = 0.6;
    setMessage("Yellow sits shot. Charge a takeout — release to throw.");
  } else if (kind === "sweep") {
    const runner = demoStone("red", CENTER_X + 26, 520, 1.4);
    runner.vy = -190; runner.spin = 0.7;
    for (let i = 0; i < 26; i++) {
      runner.trail.push({ x: CENTER_X + 26 - i * 0.7 + Math.sin(i * 1.7) * 7, y: 520 + 30 + i * 11, a: 0.42 - i * 0.013, w: 34 });
    }
    state.stones = [
      demoStone("yellow", CENTER_X - 12, HOUSE_Y + 10, 0.3),
      demoStone("red", CENTER_X + 66, HOUSE_Y - 52, 1.8),
      demoStone("yellow", CENTER_X - 92, HOUSE_Y + 58, 2.6),
      runner,
    ];
    state.throwIndex = 9; state.phase = "moving"; state.movingStone = runner;
    state.sweeping = true; state.brushPhase = 2.2;
    setMessage("Sweeping! The brush polishes the ice — farther and straighter.");
  } else if (kind === "house") {
    state.stones = [
      demoStone("red", CENTER_X + 10, HOUSE_Y - 14, 0.5),
      demoStone("red", CENTER_X - 44, HOUSE_Y + 38, 1.1),
      demoStone("yellow", CENTER_X + 78, HOUSE_Y + 30, 2.0),
      demoStone("red", CENTER_X - 104, HOUSE_Y - 40, 2.8),
      demoStone("yellow", CENTER_X + 30, HOUSE_Y + 104, 0.2),
    ];
    state.throwIndex = 16; state.phase = "endScore";
    state.scores = { red: [2, 2], yellow: [1, 0] };
    state.hammer = "yellow";
    state.endSummary = "You score 2 in end 2! The hammer passes to the computer.";
    setMessage(state.endSummary);
  }
  updatePanel();
}

// ---- Main loop ----
let last = performance.now();
function frame(now: number): void {
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!DEMO) {
    dt *= state.speedMul;
    if (state.phase === "charging") {
      state.power += state.chargeDir * dt * 78;
      if (state.power >= 100) { state.power = 100; state.chargeDir = -1; }
      if (state.power <= 0) { state.power = 0; state.chargeDir = 1; }
    } else if (state.phase === "aiWait") {
      state.aiTimer -= dt;
      if (state.aiTimer <= 0) aiThrow();
    } else if (state.phase === "moving") {
      updatePhysics(dt);
      if (allStopped()) finishThrow();
    }
  }
  updateMeters();
  draw();
  requestAnimationFrame(frame);
}

if (DEMO) setupDemo(DEMO);
else resetMatch();
updatePanel();
requestAnimationFrame(frame);

// Exposed for automated smoke tests.
(window as unknown as { __curling: unknown }).__curling = { state, resetMatch, scoreEnd, throwStone, powerToSpeed, speedForDistance, continueAfterEnd };
