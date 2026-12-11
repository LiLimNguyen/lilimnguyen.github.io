import { PLAYERS, Shell, Stage2D, clamp, loop, rand, type Side } from "../shared/shell";
import { TouchPads } from "../shared/controls";
import { knock, tone } from "../shared/sound";

const CELL = 100;
const WT = 8; // wall thickness
const TR = 22; // tank collision radius
const SPEED = 175;
const TURN = 3.3;
const SHELL_R = 5.5;
const SHELL_V = 320;
const SHELL_LIFE = 7;
const MAX_SHELLS = 5;

const shell = new Shell({
  id: "tanks",
  title: "Tank Tussle",
  pitch: "Two tanks, one maze, bouncing shells. Last tank rolling takes the round.",
  cpu: true,
  targets: [3, 5, 7],
  defaultTarget: 5,
  howTo: [
    "Drive through the maze and hit the other tank with a shell. One hit and it's out.",
    "Shells bounce off walls, so you can shoot around corners. Careful: your own shells can hit you too.",
    "You can have five shells in play at once. Each round gets a new maze.",
    "Touch: drag on your half of the screen to drive that way, tap your round button to fire.",
    "Keyboard: Blue drives with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> (the tank goes the way you press) and fires with <kbd>Space</kbd>; Red uses the arrow keys and <kbd>Enter</kbd>.",
  ],
});
const stage = new Stage2D(shell.stage);

interface Tank {
  x: number;
  y: number;
  a: number;
  alive: boolean;
  cd: number;
  recoil: number;
}
interface ShellObj {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  owner: Side;
}
interface Wall {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

let cols = 9;
let rows = 6;
let W = cols * CELL;
let H = rows * CELL;
let walls: Wall[] = [];
// For each cell, open neighbours (used by the computer's route finding).
let open: boolean[][] = [];
const tanks: [Tank, Tank] = [mkTank(), mkTank()];
let shells: ShellObj[] = [];
const sparks: { x: number; y: number; vx: number; vy: number; t: number; c: string; r: number }[] = [];
const treads: { x: number; y: number; a: number; t: number }[] = [];
let roundOver = true;
let shake = 0;
let gen = 0;
let ink = "#1e1c19";

function mkTank(): Tank {
  return { x: 0, y: 0, a: 0, alive: true, cd: 0, recoil: 0 };
}

const pads = new TouchPads(shell.stage, {
  split: () => (stage.h > stage.w ? "v" : "h"),
  human: (p) => !shell.isCpu(p),
  onAction: (p) => {
    if (shell.live) fire(p);
  },
  actionLabel: "FIRE",
});

// ---------------------------------------------------------------- maze

function buildMaze() {
  const portrait = stage.h > stage.w * 1.05;
  const wide = stage.w / Math.max(1, stage.h) > 1.9;
  [cols, rows] = portrait ? [6, 9] : wide ? [11, 6] : [9, 6];
  W = cols * CELL;
  H = rows * CELL;
  // Walls between cells: right[c][r], down[c][r].
  const right = Array.from({ length: cols }, () => Array(rows).fill(true));
  const down = Array.from({ length: cols }, () => Array(rows).fill(true));
  const seen = Array.from({ length: cols }, () => Array(rows).fill(false));
  const stack: [number, number][] = [[0, 0]];
  seen[0][0] = true;
  while (stack.length) {
    const [c, r] = stack[stack.length - 1];
    const nb: [number, number][] = [];
    if (c > 0 && !seen[c - 1][r]) nb.push([c - 1, r]);
    if (c < cols - 1 && !seen[c + 1][r]) nb.push([c + 1, r]);
    if (r > 0 && !seen[c][r - 1]) nb.push([c, r - 1]);
    if (r < rows - 1 && !seen[c][r + 1]) nb.push([c, r + 1]);
    if (!nb.length) {
      stack.pop();
      continue;
    }
    const [nc, nr] = nb[Math.floor(Math.random() * nb.length)];
    if (nc > c) right[c][r] = false;
    else if (nc < c) right[nc][r] = false;
    else if (nr > r) down[c][r] = false;
    else down[c][nr] = false;
    seen[nc][nr] = true;
    stack.push([nc, nr]);
  }
  // Knock out extra walls so the maze has loops and open spaces.
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      if (c < cols - 1 && right[c][r] && Math.random() < 0.38) right[c][r] = false;
      if (r < rows - 1 && down[c][r] && Math.random() < 0.38) down[c][r] = false;
    }
  walls = [];
  const h = WT / 2;
  walls.push({ x0: -h, y0: -h, x1: W + h, y1: h }, { x0: -h, y0: H - h, x1: W + h, y1: H + h }, { x0: -h, y0: -h, x1: h, y1: H + h }, { x0: W - h, y0: -h, x1: W + h, y1: H + h });
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      if (c < cols - 1 && right[c][r]) walls.push({ x0: (c + 1) * CELL - h, y0: r * CELL - h, x1: (c + 1) * CELL + h, y1: (r + 1) * CELL + h });
      if (r < rows - 1 && down[c][r]) walls.push({ x0: c * CELL - h, y0: (r + 1) * CELL - h, x1: (c + 1) * CELL + h, y1: (r + 1) * CELL + h });
    }
  open = [];
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      open[c * rows + r] = [
        c < cols - 1 && !right[c][r], // E
        r < rows - 1 && !down[c][r], // S
        c > 0 && !right[c - 1][r], // W
        r > 0 && !down[c][r - 1], // N
      ];
    }
}

// ---------------------------------------------------------------- view

let s = 1;
let ox = 0;
let oy = 0;
function layout() {
  ink = getComputedStyle(document.body).getPropertyValue("--ink").trim() || "#1e1c19";
  const pad = 14;
  s = Math.min((stage.w - pad * 2) / W, (stage.h - pad * 2) / H);
  ox = (stage.w - W * s) / 2;
  oy = (stage.h - H * s) / 2;
  pads.resize(stage.w, stage.h);
}
stage.onResize = () => {
  // A big change of shape (phone turned) gets a fresh maze that fits.
  const portrait = stage.h > stage.w * 1.05;
  if (portrait !== rows > cols && !roundOver && shell.running) newRound();
  layout();
};

// ---------------------------------------------------------------- rounds

function newRound() {
  buildMaze();
  layout();
  shells = [];
  treads.length = 0;
  const portrait = rows > cols;
  // Blue starts bottom-left, nearest its side of the screen; Red top-right.
  const spots: [number, number][] = [
    [0, rows - 1],
    [cols - 1, 0],
  ];
  for (const p of [0, 1] as Side[]) {
    const t = tanks[p];
    Object.assign(t, mkTank());
    t.x = (spots[p][0] + 0.5) * CELL;
    t.y = (spots[p][1] + 0.5) * CELL;
    t.a = portrait ? (p === 0 ? -Math.PI / 2 : Math.PI / 2) : p === 0 ? 0 : Math.PI;
  }
  roundOver = false;
  spawnGrace = 0.6;
}
let spawnGrace = 0;
const speed = [0, 0];

// ---------------------------------------------------------------- input

const keys = new Set<string>();
document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (!keys.has(k) && shell.live) {
    if (k === " " || k === "q") fire(0);
    if (k === "enter" || k === "/" || k === "m") fire(shell.isCpu(1) ? 0 : 1);
  }
  keys.add(k);
});
document.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

/**
 * Returns [throttle 0..1, turn] for a human tank. Keys and sticks both give a screen
 * direction: the tank turns to face it and drives that way (W up, A left, S down,
 * D right), like most top-down games. It only drives once it roughly faces the
 * direction, so it never slides sideways.
 */
function control(p: Side): [number, number] {
  const t = tanks[p];
  const k = p === 0 ? ["w", "s", "a", "d"] : ["arrowup", "arrowdown", "arrowleft", "arrowright"];
  const both = p === 0 && shell.vsCpu;
  const has = (i: number) => keys.has(k[i]) || (both && keys.has(["arrowup", "arrowdown", "arrowleft", "arrowright"][i]));
  let x = (has(3) ? 1 : 0) - (has(2) ? 1 : 0);
  let y = (has(1) ? 1 : 0) - (has(0) ? 1 : 0);
  let mag = x || y ? 1 : 0;
  const st = pads.sticks[p];
  if (st.active && Math.hypot(st.x, st.y) > 0.15) {
    x = st.x;
    y = st.y;
    mag = Math.min(1, Math.hypot(st.x, st.y));
  }
  if (!mag) return [0, 0];
  let d = Math.atan2(y, x) - t.a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  // Fast, eased turn: quick when far off, gentle when nearly lined up.
  const turn = clamp(d * 5, -1.9, 1.9);
  const facing = Math.cos(d);
  const thr = facing > 0.5 ? mag * ((facing - 0.5) / 0.5) ** 0.6 : 0;
  return [thr, turn];
}

// ---------------------------------------------------------------- collisions

function pushOut(x: number, y: number, r: number): [number, number, number, number] | null {
  // Returns the corrected position and the contact normal for the deepest wall hit.
  let best: [number, number, number, number] | null = null;
  let bestD = 0;
  for (const w of walls) {
    const cx = clamp(x, w.x0, w.x1);
    const cy = clamp(y, w.y0, w.y1);
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.hypot(dx, dy);
    if (d < r) {
      let nx: number;
      let ny: number;
      let pen: number;
      if (d > 0.0001) {
        nx = dx / d;
        ny = dy / d;
        pen = r - d;
      } else {
        // Centre inside the wall: push out along the shallow axis.
        const l = x - w.x0;
        const rr = w.x1 - x;
        const t = y - w.y0;
        const b = w.y1 - y;
        const m = Math.min(l, rr, t, b);
        nx = m === l ? -1 : m === rr ? 1 : 0;
        ny = m === t ? -1 : m === b ? 1 : 0;
        pen = m + r;
      }
      if (pen > bestD) {
        bestD = pen;
        best = [nx, ny, pen, 0];
      }
    }
  }
  return best;
}

function solveTank(t: Tank) {
  for (let i = 0; i < 3; i++) {
    const hit = pushOut(t.x, t.y, TR);
    if (!hit) return;
    t.x += hit[0] * hit[2];
    t.y += hit[1] * hit[2];
  }
}

/** Move a shell one sub-step, bouncing off walls. Returns true if it bounced. */
function moveShell(b: { x: number; y: number; vx: number; vy: number }, dt: number): boolean {
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const hit = pushOut(b.x, b.y, SHELL_R);
  if (!hit) return false;
  const [nx, ny, pen] = hit;
  b.x += nx * pen;
  b.y += ny * pen;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= 2 * vn * nx;
    b.vy -= 2 * vn * ny;
  }
  return true;
}

// ---------------------------------------------------------------- actions

function fire(p: Side) {
  const t = tanks[p];
  if (!t.alive || roundOver || t.cd > 0 || spawnGrace > 0) return;
  if (shells.filter((b) => b.owner === p).length >= MAX_SHELLS) {
    tone({ freq: 180, type: "square", gain: 0.03, decay: 0.08 });
    return;
  }
  const mx = t.x + Math.cos(t.a) * (TR + 8);
  const my = t.y + Math.sin(t.a) * (TR + 8);
  // Don't spawn a shell inside a wall: fire from the tank centre instead.
  const inWall = !!pushOut(mx, my, SHELL_R);
  shells.push({ x: inWall ? t.x : mx, y: inWall ? t.y : my, vx: Math.cos(t.a) * SHELL_V, vy: Math.sin(t.a) * SHELL_V, t: 0, owner: p });
  t.cd = 0.22;
  t.recoil = 1;
  knock({ freq: 1200, q: 1.2, gain: 0.45, decay: 0.08, body: 90 });
}

function explode(p: Side) {
  const t = tanks[p];
  t.alive = false;
  shake = 14;
  for (let i = 0; i < 34; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(60, 420);
    sparks.push({ x: t.x, y: t.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rand(0.4, 0.9), c: i % 3 ? PLAYERS[p].color : "#f2c063", r: rand(4, 10) });
  }
  knock({ freq: 160, q: 0.7, gain: 0.95, decay: 0.45, body: 60 });
  tone({ freq: 90, type: "sawtooth", gain: 0.08, decay: 0.5 });
  if (roundOver) return;
  roundOver = true;
  const g = gen;
  // Give the other tank a moment: a stray shell can still take it out for a draw.
  window.setTimeout(() => {
    if (g !== gen || !shell.running) return;
    const alive = ([0, 1] as Side[]).filter((q) => tanks[q].alive);
    if (alive.length === 1) {
      const over = shell.point(alive[0], "Direct hit");
      if (!over) window.setTimeout(() => g === gen && shell.running && newRound(), 1700);
    } else {
      shell.banner("Both destroyed", "var(--ink-2)", "No point");
      window.setTimeout(() => g === gen && shell.running && newRound(), 1600);
    }
  }, 1100);
}

// ---------------------------------------------------------------- computer

const cpuState = { thr: 0, turn: 0, think: 0, aimA: null as number | null, path: [] as number[] };

function cellOf(x: number, y: number) {
  return clamp(Math.floor(x / CELL), 0, cols - 1) * rows + clamp(Math.floor(y / CELL), 0, rows - 1);
}

function route(from: number, to: number): number[] {
  const prev = new Map<number, number>([[from, -1]]);
  const q = [from];
  while (q.length) {
    const c = q.shift()!;
    if (c === to) break;
    const cc = Math.floor(c / rows);
    const rr = c % rows;
    const nbs = [
      [cc + 1, rr],
      [cc, rr + 1],
      [cc - 1, rr],
      [cc, rr - 1],
    ];
    open[c].forEach((o, i) => {
      if (!o) return;
      const n = nbs[i][0] * rows + nbs[i][1];
      if (!prev.has(n)) {
        prev.set(n, c);
        q.push(n);
      }
    });
  }
  const path: number[] = [];
  let c = to;
  while (c !== -1 && c !== undefined && prev.has(c)) {
    path.unshift(c);
    c = prev.get(c)!;
  }
  return path;
}

/** Trace a shell fired at angle `a`; returns the closest it gets to `target` and whether it risks the shooter. */
function trace(t: Tank, a: number, target: Tank) {
  const b = { x: t.x + Math.cos(a) * (TR + 8), y: t.y + Math.sin(a) * (TR + 8), vx: Math.cos(a) * SHELL_V, vy: Math.sin(a) * SHELL_V };
  let best = Infinity;
  let selfRisk = false;
  const dt = 1 / 60;
  for (let i = 0; i < 160; i++) {
    moveShell(b, dt);
    const d = Math.hypot(b.x - target.x, b.y - target.y);
    if (d < best) best = d;
    if (d < TR) return { best, selfRisk, time: i * dt };
    if (i > 12 && Math.hypot(b.x - t.x, b.y - t.y) < TR + 10) selfRisk = true;
  }
  return { best, selfRisk, time: 99 };
}

function cpu(p: Side, dt: number) {
  const me = tanks[p];
  const op = tanks[(1 - p) as Side];
  const lvl = shell.settings.level;
  const st = cpuState;
  st.think -= dt;
  if (st.think <= 0 && me.alive && op.alive) {
    st.think = [0.32, 0.18, 0.09][lvl];
    // Look for a shot: straight or off the walls.
    st.aimA = null;
    const tries = [10, 18, 28][lvl];
    let bestScore = Infinity;
    for (let i = 0; i < tries; i++) {
      const a = i === 0 ? Math.atan2(op.y - me.y, op.x - me.x) : me.a + rand(-Math.PI, Math.PI);
      const r = trace(me, a, op);
      if (r.best < TR && !r.selfRisk && r.time < [1.2, 2, 2.8][lvl]) {
        let d = a - me.a;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const sc = Math.abs(d) + r.time;
        if (sc < bestScore) {
          bestScore = sc;
          st.aimA = a + rand(-1, 1) * [0.09, 0.04, 0.012][lvl];
        }
      }
    }
    st.path = route(cellOf(me.x, me.y), cellOf(op.x, op.y));
  }
  // Dodge an incoming shell.
  let dodge: [number, number] | null = null;
  for (const b of shells) {
    const dx = me.x - b.x;
    const dy = me.y - b.y;
    const d = Math.hypot(dx, dy);
    const closing = (b.vx * dx + b.vy * dy) / (d || 1);
    if (d < [70, 120, 160][lvl] && closing > SHELL_V * 0.6 && b.t > 0.1) {
      dodge = [-b.vy, b.vx];
      break;
    }
  }
  let wantA: number;
  let thr = 0;
  if (dodge) {
    wantA = Math.atan2(dodge[1], dodge[0]);
    thr = 1;
  } else if (st.aimA !== null) {
    wantA = st.aimA;
    thr = 0;
  } else if (st.path.length > 1) {
    const n = st.path[1];
    const tx = (Math.floor(n / rows) + 0.5) * CELL;
    const ty = ((n % rows) + 0.5) * CELL;
    wantA = Math.atan2(ty - me.y, tx - me.x);
    thr = 1;
  } else {
    wantA = Math.atan2(op.y - me.y, op.x - me.x);
    thr = 0.3;
  }
  let d = wantA - me.a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  st.turn = clamp(d * 4, -1, 1);
  st.thr = thr * Math.max(0, Math.cos(d)) * [0.75, 0.9, 1][lvl];
  if (st.aimA !== null && Math.abs(d) < 0.06 && me.cd <= 0) {
    if (Math.random() < [0.35, 0.6, 0.9][lvl]) fire(p);
    st.think = Math.min(st.think, 0.15);
  }
}

// ---------------------------------------------------------------- update

function step(dt: number) {
  spawnGrace = Math.max(0, spawnGrace - dt);
  for (const p of [0, 1] as Side[]) {
    const t = tanks[p];
    t.cd = Math.max(0, t.cd - dt);
    t.recoil = Math.max(0, t.recoil - dt * 6);
    if (!t.alive) continue;
    let thr: number;
    let turn: number;
    if (shell.isCpu(p)) {
      cpu(p, dt);
      thr = cpuState.thr;
      turn = cpuState.turn;
    } else [thr, turn] = control(p);
    t.a += turn * TURN * dt;
    // Ease speed up and down instead of jumping straight to it.
    const want = thr * SPEED * (thr < 0 ? 0.65 : 1);
    speed[p] += (want - speed[p]) * Math.min(1, dt * (want > speed[p] ? 9 : 14));
    const v = speed[p];
    t.x += Math.cos(t.a) * v * dt;
    t.y += Math.sin(t.a) * v * dt;
    solveTank(t);
    if (Math.abs(v) > 10 && Math.random() < dt * 20) treads.push({ x: t.x, y: t.y, a: t.a, t: 4 });
  }
  // Tanks don't drive through each other.
  const [a, b] = tanks;
  if (a.alive && b.alive) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d < TR * 2 && d > 0) {
      const k = (TR * 2 - d) / 2;
      a.x -= (dx / d) * k;
      a.y -= (dy / d) * k;
      b.x += (dx / d) * k;
      b.y += (dy / d) * k;
      solveTank(a);
      solveTank(b);
    }
  }
  const SUB = 3;
  for (const sh of shells) {
    sh.t += dt;
    for (let i = 0; i < SUB; i++) {
      if (moveShell(sh, dt / SUB)) knock({ freq: 2400, q: 6, gain: 0.12, decay: 0.025 });
      for (const p of [0, 1] as Side[]) {
        const t = tanks[p];
        if (!t.alive) continue;
        if (p === sh.owner && sh.t < 0.15) continue;
        if (Math.hypot(sh.x - t.x, sh.y - t.y) < TR + SHELL_R - 3) {
          sh.t = SHELL_LIFE;
          explode(p);
        }
      }
    }
  }
  shells = shells.filter((x) => x.t < SHELL_LIFE);
  for (const tr of treads) tr.t -= dt;
  while (treads.length && treads[0].t <= 0) treads.shift();
  if (treads.length > 400) treads.splice(0, treads.length - 400);
}

// ---------------------------------------------------------------- drawing

function drawTank(ctx: CanvasRenderingContext2D, p: Side) {
  const t = tanks[p];
  if (!t.alive) return;
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.rotate(t.a);
  ctx.translate(-t.recoil * 4, 0);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.roundRect(-TR + 3, -TR + 5, TR * 2, TR * 2, 7);
  ctx.fill();
  // Treads.
  ctx.fillStyle = "#3a3631";
  ctx.beginPath();
  ctx.roundRect(-TR, -TR, TR * 2, 10, 4);
  ctx.roundRect(-TR, TR - 10, TR * 2, 10, 4);
  ctx.fill();
  // Hull.
  ctx.fillStyle = PLAYERS[p].color;
  ctx.strokeStyle = "#1e1c19";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-TR + 3, -TR + 6, TR * 2 - 6, TR * 2 - 12, 6);
  ctx.fill();
  ctx.stroke();
  // Barrel.
  ctx.fillStyle = "#1e1c19";
  ctx.beginPath();
  ctx.roundRect(0, -4, TR + 12, 8, 3);
  ctx.fill();
  // Turret.
  ctx.fillStyle = PLAYERS[p].color;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.arc(-3, -3, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw() {
  const ctx = stage.ctx;
  stage.begin();
  ctx.clearRect(0, 0, stage.w, stage.h);
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  // Floor.
  ctx.fillStyle = "#f8f3e8";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(30,28,25,0.06)";
  ctx.lineWidth = 2;
  for (let x = CELL / 2; x < W; x += CELL / 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = CELL / 2; y < H; y += CELL / 2) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  // Tread marks.
  ctx.fillStyle = "rgba(30,28,25,0.07)";
  for (const tr of treads) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, tr.t / 2);
    ctx.translate(tr.x, tr.y);
    ctx.rotate(tr.a);
    ctx.fillRect(-3, -TR + 1, 6, 8);
    ctx.fillRect(-3, TR - 9, 6, 8);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  // Walls with a soft drop shadow.
  ctx.fillStyle = "rgba(30,28,25,0.18)";
  for (const w of walls) ctx.fillRect(w.x0 + 4, w.y0 + 5, w.x1 - w.x0, w.y1 - w.y0);
  ctx.fillStyle = ink;
  for (const w of walls) {
    ctx.beginPath();
    ctx.roundRect(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0, 3);
    ctx.fill();
  }
  for (const p of [0, 1] as Side[]) drawTank(ctx, p);
  // Shells.
  for (const sh of shells) {
    ctx.fillStyle = PLAYERS[sh.owner].color;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(sh.x - sh.vx * 0.025, sh.y - sh.vy * 0.025, SHELL_R * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = sh.t > SHELL_LIFE - 1 ? Math.max(0.2, SHELL_LIFE - sh.t) : 1;
    ctx.fillStyle = "#1e1c19";
    ctx.beginPath();
    ctx.arc(sh.x, sh.y, SHELL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const k of sparks) {
    ctx.globalAlpha = clamp(k.t * 2, 0, 1);
    ctx.fillStyle = k.c;
    ctx.beginPath();
    ctx.arc(k.x, k.y, k.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // The ring on each FIRE button shows shells left.
  pads.draw(ctx, PLAYERS.map((p) => p.color), (p) => 1 - shells.filter((b) => b.owner === p).length / MAX_SHELLS);
}

loop((dt) => {
  if (shell.live) step(dt);
  for (const k of sparks) {
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.vx *= 0.92;
    k.vy *= 0.92;
    k.t -= dt;
  }
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t <= 0) sparks.splice(i, 1);
  shake = Math.max(0, shake - dt * 40);
  if (stage.w) draw();
});

shell.onStart = () => {
  gen++;
  pads.reset();
  newRound();
};
shell.onPause = () => pads.reset();

buildMaze();
layout();
newRound();
roundOver = true;
shell.openMenu();
