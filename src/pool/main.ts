import "./pool.css";
import { PLAYERS, Shell, Stage2D, clamp, loop, rand, type Side } from "../shared/shell";
import { knock, tone } from "../shared/sound";

// Table units: x along the length (0 = head end, where you break from), y across.
const L = 1000;
const W = 500;
const R = 12; // ball radius
const RAIL = 38;
const CORNER_MOUTH = 34;
const SIDE_MOUTH = 26;
const MAX_SPEED = 1700;
const HEAD_X = L * 0.25;
const FOOT = { x: L * 0.73, y: W / 2 };

const shell = new Shell({
  id: "pool",
  title: "Pocket Pool",
  pitch: "Eight-ball for two. Sink your seven, then the 8 to win the rack.",
  cpu: true,
  targets: [1, 2, 3],
  defaultTarget: 2,
  targetLabel: (n) => (n === 1 ? "One rack" : `First to ${n}`),
  howTo: [
    "Drag anywhere on the table to aim. The guide shows where the cue ball and the ball you hit will go.",
    "Pull the power bar down and let go to shoot. Keyboard: <kbd>←</kbd><kbd>→</kbd> aim (hold <kbd>Shift</kbd> for fine), <kbd>↑</kbd><kbd>↓</kbd> power, <kbd>Space</kbd> shoot.",
    "The first ball you sink after the break decides your group: solids (1–7) or stripes (9–15).",
    "Sink one of yours to keep shooting. Clear your group, then call the 8 by sinking it to win.",
    "Fouls give your rival ball in hand (drag the cue ball anywhere): sinking the cue ball, missing every ball, or hitting the wrong group first.",
    "Sinking the 8 too early, or the cue ball with it, loses the rack.",
  ],
});

// ---------------------------------------------------------------- DOM

const stageHost = document.createElement("div");
stageHost.className = "pool-table-host";
shell.stage.appendChild(stageHost);
const stage = new Stage2D(stageHost);
const hud = document.createElement("div");
hud.className = "pool-hud";
hud.innerHTML = `<div class="pp" data-p="0"></div><div class="pool-msg" aria-live="polite"></div><div class="pp" data-p="1"></div>`;
shell.stage.appendChild(hud);
const power = document.createElement("div");
power.className = "pool-power";
power.innerHTML = `<div class="track"><div class="fill"></div><div class="knob"></div></div><span>Pull</span>`;
shell.stage.appendChild(power);
const msgEl = hud.querySelector<HTMLElement>(".pool-msg")!;

// ---------------------------------------------------------------- balls

interface Ball {
  n: number; // 0 = cue ball
  x: number;
  y: number;
  vx: number;
  vy: number;
  down: boolean;
  sink: number; // pocket animation progress
  px: number;
  py: number;
  spin: number;
}
const COLORS = ["#f8f6ef", "#f2c12e", "#2f5fc4", "#d6402a", "#6a3fa0", "#ef7d22", "#2f8a4f", "#8a2b2b", "#1e1c19"];
const colorOf = (n: number) => COLORS[n > 8 ? n - 8 : n];
const isSolid = (n: number) => n >= 1 && n <= 7;
const isStripe = (n: number) => n >= 9 && n <= 15;
type Group = "solids" | "stripes";

let balls: Ball[] = [];
const cue = () => balls[0];

const POCKETS = [
  { x: -6, y: -6, r: CORNER_MOUTH },
  { x: L / 2, y: -14, r: SIDE_MOUTH },
  { x: L + 6, y: -6, r: CORNER_MOUTH },
  { x: -6, y: W + 6, r: CORNER_MOUTH },
  { x: L / 2, y: W + 14, r: SIDE_MOUTH },
  { x: L + 6, y: W + 6, r: CORNER_MOUTH },
];
// Cushion segments, broken at the pockets. Ends act as the pocket jaws.
const CUSHIONS: [number, number, number, number][] = [
  [CORNER_MOUTH, 0, L / 2 - SIDE_MOUTH, 0],
  [L / 2 + SIDE_MOUTH, 0, L - CORNER_MOUTH, 0],
  [CORNER_MOUTH, W, L / 2 - SIDE_MOUTH, W],
  [L / 2 + SIDE_MOUTH, W, L - CORNER_MOUTH, W],
  [0, CORNER_MOUTH, 0, W - CORNER_MOUTH],
  [L, CORNER_MOUTH, L, W - CORNER_MOUTH],
];

function rack() {
  balls = [];
  balls.push(mkBall(0, HEAD_X, W / 2));
  // Triangle: 8 in the middle, a solid and a stripe in the back corners.
  const order: number[] = [];
  const rest = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15].sort(() => Math.random() - 0.5);
  const solid = rest.find(isSolid)!;
  const stripe = rest.find(isStripe)!;
  const others = rest.filter((n) => n !== solid && n !== stripe);
  let k = 0;
  for (let row = 0; row < 5; row++)
    for (let i = 0; i <= row; i++) {
      if (row === 2 && i === 1) order.push(8);
      else if (row === 4 && i === 0) order.push(solid);
      else if (row === 4 && i === 4) order.push(stripe);
      else order.push(others[k++]);
    }
  let idx = 0;
  const dx = R * 2 * Math.cos(Math.PI / 6) + 0.3;
  for (let row = 0; row < 5; row++)
    for (let i = 0; i <= row; i++) {
      const x = FOOT.x + row * dx;
      const y = FOOT.y + (i - row / 2) * (R * 2 + 0.4);
      balls.push(mkBall(order[idx++], x + rand(-0.2, 0.2), y + rand(-0.2, 0.2)));
    }
}
function mkBall(n: number, x: number, y: number): Ball {
  return { n, x, y, vx: 0, vy: 0, down: false, sink: 0, px: 0, py: 0, spin: Math.random() * 6 };
}

// ---------------------------------------------------------------- game state

let turn: Side = 0;
let breaker: Side = 0;
let groups: [Group | null, Group | null] = [null, null];
let phase: "aim" | "roll" | "over" = "over";
let ballInHand = false;
let kitchenOnly = false; // ball in hand restricted behind the head string (the break)
let isBreak = true;
let aimA = 0;
let pow = 0;
let shot = { firstHit: -1, potted: [] as number[], cushionAfter: false };
let gen = 0;
let message = "";

function setMessage(m: string) {
  message = m;
  msgEl.textContent = m;
}

function remaining(p: Side): number[] {
  const g = groups[p];
  if (!g) return [];
  return balls.filter((b) => !b.down && (g === "solids" ? isSolid(b.n) : isStripe(b.n))).map((b) => b.n);
}
function onEight(p: Side) {
  return groups[p] !== null && remaining(p).length === 0;
}
function legalTargets(p: Side): number[] {
  const live = balls.filter((b) => b.n !== 0 && !b.down);
  if (onEight(p)) return [8];
  const g = groups[p];
  if (!g) return live.filter((b) => b.n !== 8).map((b) => b.n);
  return live.filter((b) => (g === "solids" ? isSolid(b.n) : isStripe(b.n))).map((b) => b.n);
}

function startRack(first: Side) {
  rack();
  breaker = first;
  turn = first;
  groups = [null, null];
  isBreak = true;
  ballInHand = true;
  kitchenOnly = true;
  aimA = 0;
  pow = 0;
  beginTurn();
}

function beginTurn() {
  phase = "aim";
  pow = 0;
  shell.setTurn(turn);
  renderHud();
  drawPower();
  if (!message) setMessage(isBreak ? `${shell.name(turn)} to break` : `${shell.name(turn)} to shoot`);
  if (shell.isCpu(turn)) planCpu();
}

function shoot() {
  if (phase !== "aim" || pow < 0.03) return;
  const v = pow * MAX_SPEED;
  const c = cue();
  c.vx = Math.cos(aimA) * v;
  c.vy = Math.sin(aimA) * v;
  shot = { firstHit: -1, potted: [], cushionAfter: false };
  phase = "roll";
  ballInHand = false;
  kitchenOnly = false;
  knock({ freq: 1700, q: 2, gain: clamp(pow * 1.2, 0.2, 0.9), decay: 0.05, body: 200 });
  pow = 0;
  drawPower();
  setMessage("");
}

function endShot() {
  const p = turn;
  const o = (1 - p) as Side;
  const potted = shot.potted;
  const cueDown = potted.includes(0);
  const eightDown = potted.includes(8);
  const wasOnEight = onEight(p);
  let foul = "";
  if (shot.firstHit === -1) foul = "No ball hit";
  else if (!isBreak) {
    const g = groups[p];
    if (wasOnEight && shot.firstHit !== 8) foul = "Hit the wrong ball first";
    else if (!wasOnEight && g && shot.firstHit !== 8 && (g === "solids") !== isSolid(shot.firstHit)) foul = "Hit the wrong group first";
    else if (!wasOnEight && shot.firstHit === 8) foul = "Hit the 8 first";
  }
  if (cueDown) foul = "Scratch";

  // The 8-ball decides the rack.
  if (eightDown) {
    if (isBreak) {
      // Sunk on the break: spot it and carry on.
      const e = balls.find((b) => b.n === 8)!;
      Object.assign(e, { down: false, sink: 0, vx: 0, vy: 0 });
      placeFree(e, FOOT.x, FOOT.y);
    } else {
      const win = wasOnEight && !foul;
      return rackOver(win ? p : o, win ? "Sank the 8" : !wasOnEight ? "8-ball sunk too early" : "Fouled on the 8");
    }
  }

  // Groups are decided by the first ball sunk on a clean shot after the break.
  if (!groups[p] && !foul && !isBreak) {
    const first = potted.find((n) => n !== 0 && n !== 8);
    if (first !== undefined) {
      const g: Group = isSolid(first) ? "solids" : "stripes";
      groups[p] = g;
      groups[o] = g === "solids" ? "stripes" : "solids";
      setMessage(`${shell.name(p)}: ${g}`);
    }
  }
  const mine = potted.filter((n) => n !== 0 && n !== 8 && (!groups[p] || (groups[p] === "solids") === isSolid(n)));
  if (cueDown) {
    const c = cue();
    Object.assign(c, { down: false, sink: 0, vx: 0, vy: 0 });
    placeFree(c, HEAD_X, W / 2);
  }
  const wasBreak = isBreak;
  isBreak = false;
  if (foul) {
    turn = o;
    ballInHand = true;
    setMessage(`Foul: ${foul.toLowerCase()}. ${shell.name(o)} has ball in hand`);
    tone({ freq: 196, type: "square", gain: 0.05, decay: 0.25 });
  } else if (mine.length || (wasBreak && potted.some((n) => n !== 0))) {
    if (!message) setMessage(`${shell.name(p)} shoots again`);
  } else {
    turn = o;
    setMessage(`${shell.name(o)} to shoot`);
  }
  beginTurn();
}

function rackOver(winner: Side, why: string) {
  phase = "over";
  shell.setTurn(null);
  renderHud();
  setMessage(why);
  const over = shell.point(winner, why);
  const g = gen;
  if (!over)
    window.setTimeout(() => {
      if (g !== gen || !shell.running) return;
      setMessage("");
      startRack((1 - breaker) as Side);
    }, 2200);
}

function placeFree(b: Ball, x: number, y: number) {
  // Nudge a re-spotted ball until it isn't touching anything.
  for (let i = 0; i < 200; i++) {
    const tx = x + (i ? rand(-1, 1) * i : 0);
    const ty = y + (i ? rand(-1, 1) * i * 0.5 : 0);
    if (validSpot(b, tx, ty, false)) {
      b.x = tx;
      b.y = ty;
      return;
    }
  }
}
function validSpot(b: Ball, x: number, y: number, kitchen: boolean) {
  if (x < R || x > L - R || y < R || y > W - R) return false;
  if (kitchen && x > HEAD_X) return false;
  return balls.every((o) => o === b || o.down || Math.hypot(o.x - x, o.y - y) >= R * 2 + 0.5);
}

// ---------------------------------------------------------------- physics

let lastClick = 0;
function click(speed: number, freq: number, gain = 1) {
  const now = performance.now();
  if (now - lastClick < 25) return;
  lastClick = now;
  knock({ freq, q: 3, gain: clamp((speed / 1200) * gain, 0.08, 0.8), decay: 0.04, body: freq / 8 });
}

function physics(dt: number) {
  const SUB = 8;
  const h = dt / SUB;
  for (let s = 0; s < SUB; s++) {
    for (const b of balls) {
      if (b.down) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      // Pockets.
      for (const p of POCKETS) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < p.r - 4) {
          b.down = true;
          b.px = p.x;
          b.py = p.y;
          b.vx = b.vy = 0;
          shot.potted.push(b.n);
          knock({ freq: 260, q: 1.5, gain: 0.6, decay: 0.15, body: 90 });
          tone({ freq: 150, type: "sine", gain: 0.12, decay: 0.2, delay: 0.05 });
          break;
        }
      }
      if (b.down) continue;
      // Cushions.
      for (const [x0, y0, x1, y1] of CUSHIONS) {
        const ex = x1 - x0;
        const ey = y1 - y0;
        const t = clamp(((b.x - x0) * ex + (b.y - y0) * ey) / (ex * ex + ey * ey), 0, 1);
        const cx = x0 + ex * t;
        const cy = y0 + ey * t;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const d = Math.hypot(dx, dy);
        if (d < R && d > 0) {
          const nx = dx / d;
          const ny = dy / d;
          b.x = cx + nx * R;
          b.y = cy + ny * R;
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            b.vx -= 1.78 * vn * nx;
            b.vy -= 1.78 * vn * ny;
            click(-vn, 420, 0.8);
            if (shot.firstHit !== -1) shot.cushionAfter = true;
          }
        }
      }
      // Never escape the table through a gap in the maths.
      if (b.x < -40 || b.x > L + 40 || b.y < -40 || b.y > W + 40) {
        b.down = true;
        b.px = clamp(b.x, 0, L);
        b.py = clamp(b.y, 0, W);
        shot.potted.push(b.n);
      }
    }
    // Ball against ball.
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.down) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.down) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const ov = (2 * R - d) / 2;
        a.x -= nx * ov;
        a.y -= ny * ov;
        b.x += nx * ov;
        b.y += ny * ov;
        const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (vn > 0) {
          const j2 = vn * 0.97;
          a.vx -= j2 * nx;
          a.vy -= j2 * ny;
          b.vx += j2 * nx;
          b.vy += j2 * ny;
          if (shot.firstHit === -1 && (a.n === 0 || b.n === 0)) shot.firstHit = a.n === 0 ? b.n : a.n;
          click(vn, 2600);
        }
      }
    }
  }
  // Cloth friction: a steady roll-out plus a little drag.
  let moving = false;
  for (const b of balls) {
    if (b.down) {
      b.sink = Math.min(1, b.sink + dt * 4);
      continue;
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      const ns = Math.max(0, sp - 150 * dt) * Math.exp(-0.35 * dt);
      if (ns < 3) {
        b.vx = b.vy = 0;
      } else {
        b.vx *= ns / sp;
        b.vy *= ns / sp;
        moving = true;
      }
      b.spin += (sp * dt) / R;
    }
  }
  return moving;
}

// ---------------------------------------------------------------- aiming maths

/** Where the cue ball first touches a ball along `a`, and what happens next. */
function predict(a: number) {
  const c = cue();
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let best = Infinity;
  let hit: Ball | null = null;
  for (const b of balls) {
    if (b.n === 0 || b.down) continue;
    // Ray vs circle of radius 2R around b.
    const fx = c.x - b.x;
    const fy = c.y - b.y;
    const bq = fx * dx + fy * dy;
    const cq = fx * fx + fy * fy - 4 * R * R;
    const disc = bq * bq - cq;
    if (disc < 0) continue;
    const t = -bq - Math.sqrt(disc);
    if (t > 0 && t < best) {
      best = t;
      hit = b;
    }
  }
  // Distance to a cushion along the ray.
  let wallT = Infinity;
  if (dx > 0) wallT = Math.min(wallT, (L - R - c.x) / dx);
  if (dx < 0) wallT = Math.min(wallT, (R - c.x) / dx);
  if (dy > 0) wallT = Math.min(wallT, (W - R - c.y) / dy);
  if (dy < 0) wallT = Math.min(wallT, (R - c.y) / dy);
  if (!hit || best > wallT) return { gx: c.x + dx * wallT, gy: c.y + dy * wallT, hit: null as Ball | null };
  const gx = c.x + dx * best;
  const gy = c.y + dy * best;
  return { gx, gy, hit };
}

// ---------------------------------------------------------------- computer

let cpuPlan: { a: number; p: number; t: number; place?: { x: number; y: number } } | null = null;

function clearPath(x0: number, y0: number, x1: number, y1: number, ignore: number[]) {
  const ex = x1 - x0;
  const ey = y1 - y0;
  const len2 = ex * ex + ey * ey;
  for (const b of balls) {
    if (b.down || ignore.includes(b.n)) continue;
    const t = clamp(((b.x - x0) * ex + (b.y - y0) * ey) / len2, 0, 1);
    if (Math.hypot(b.x - (x0 + ex * t), b.y - (y0 + ey * t)) < R * 2 - 0.5) return false;
  }
  return true;
}

function bestShotFrom(cx: number, cy: number, p: Side) {
  let best: { a: number; p: number; score: number } | null = null;
  for (const n of legalTargets(p)) {
    const b = balls.find((x) => x.n === n)!;
    for (const pk of POCKETS) {
      // Aim the object ball at a point just inside the pocket mouth.
      const tx = clamp(pk.x, 4, L - 4);
      const ty = clamp(pk.y, 4, W - 4);
      const ox = tx - b.x;
      const oy = ty - b.y;
      const od = Math.hypot(ox, oy);
      const gx = b.x - (ox / od) * R * 2;
      const gy = b.y - (oy / od) * R * 2;
      const cx2 = gx - cx;
      const cy2 = gy - cy;
      const cd = Math.hypot(cx2, cy2);
      if (cd < 1) continue;
      const cut = Math.acos(clamp((cx2 * ox + cy2 * oy) / (cd * od), -1, 1));
      if (cut > 1.25) continue;
      if (!clearPath(cx, cy, gx, gy, [0, n])) continue;
      if (!clearPath(b.x, b.y, tx, ty, [0, n])) continue;
      // Side pockets punish sharp angles.
      const sideAngle = pk.r === SIDE_MOUTH ? Math.abs(oy) / od : 1;
      if (sideAngle < 0.55) continue;
      const score = cut * 2.2 + (cd + od) / 600;
      const p2 = clamp(0.28 + (cd + od * 1.4) / 1900 + cut * 0.12, 0.3, 0.95);
      if (!best || score < best.score) best = { a: Math.atan2(cy2, cx2), p: p2, score };
    }
  }
  return best;
}

function planCpu() {
  const lvl = shell.settings.level;
  const c = cue();
  let place: { x: number; y: number } | undefined;
  let shotPlan = isBreak ? { a: Math.atan2(FOOT.y - c.y + rand(-4, 4), FOOT.x - c.x), p: 0.97, score: 0 } : null;
  if (ballInHand && !isBreak) {
    // Try spots around the table and take the easiest shot.
    let bestScore = Infinity;
    for (let i = 0; i < 60; i++) {
      const x = rand(R * 2, (kitchenOnly ? HEAD_X : L) - R * 2);
      const y = rand(R * 2, W - R * 2);
      if (!validSpot(c, x, y, kitchenOnly)) continue;
      const sh = bestShotFrom(x, y, turn);
      if (sh && sh.score < bestScore) {
        bestScore = sh.score;
        place = { x, y };
        shotPlan = sh;
      }
    }
  }
  if (!shotPlan) shotPlan = bestShotFrom(c.x, c.y, turn);
  if (!shotPlan) {
    // No clean pot: roll gently into one of our own balls.
    const targets = legalTargets(turn).map((n) => balls.find((b) => b.n === n)!);
    const t = targets.find((b) => clearPath(c.x, c.y, b.x, b.y, [0, b.n])) ?? targets[0];
    shotPlan = t ? { a: Math.atan2(t.y - c.y, t.x - c.x), p: 0.45, score: 9 } : { a: rand(0, Math.PI * 2), p: 0.5, score: 9 };
  }
  const err = [0.05, 0.02, 0.006][lvl];
  cpuPlan = { a: shotPlan.a + rand(-err, err), p: clamp(shotPlan.p + rand(-0.08, 0.08) * (2 - lvl), 0.2, 1), t: 0, place };
}

function cpuStep(dt: number) {
  if (!cpuPlan || phase !== "aim") return;
  cpuPlan.t += dt;
  const c = cue();
  if (cpuPlan.place && cpuPlan.t > 0.5) {
    c.x += (cpuPlan.place.x - c.x) * Math.min(1, dt * 6);
    c.y += (cpuPlan.place.y - c.y) * Math.min(1, dt * 6);
    if (Math.hypot(cpuPlan.place.x - c.x, cpuPlan.place.y - c.y) < 1) {
      c.x = cpuPlan.place.x;
      c.y = cpuPlan.place.y;
      cpuPlan.place = undefined;
    }
    return;
  }
  if (cpuPlan.t < 0.9) return;
  let d = cpuPlan.a - aimA;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  aimA += d * Math.min(1, dt * 5);
  if (Math.abs(d) < 0.002 && cpuPlan.t > 1.6) {
    pow = Math.min(cpuPlan.p, pow + dt * 1.4);
    drawPower();
    if (pow >= cpuPlan.p) {
      cpuPlan = null;
      shoot();
    }
  }
}

// ---------------------------------------------------------------- view

let s = 1;
let ox = 0;
let oy = 0;
let portrait = false;
function layout() {
  portrait = stage.h > stage.w;
  const tw = (portrait ? W : L) + RAIL * 2;
  const th = (portrait ? L : W) + RAIL * 2;
  s = Math.min(stage.w / tw, stage.h / th) * 0.98;
  ox = (stage.w - (portrait ? W : L) * s) / 2;
  oy = (stage.h - (portrait ? L : W) * s) / 2;
}
stage.onResize = layout;
function applyView(ctx: CanvasRenderingContext2D) {
  // Portrait: the head end (where you break from) sits at the bottom, nearest you.
  if (portrait) ctx.transform(0, -s, s, 0, ox, oy + L * s);
  else ctx.transform(s, 0, 0, s, ox, oy);
}
function toTable(sx: number, sy: number) {
  if (portrait) return { x: L - (sy - oy) / s, y: (sx - ox) / s };
  return { x: (sx - ox) / s, y: (sy - oy) / s };
}

// ---------------------------------------------------------------- input

let dragMode: "aim" | "place" | null = null;
let dragId = -1;
stage.canvas.addEventListener("pointerdown", (e) => {
  if (!shell.live || phase !== "aim" || shell.isCpu(turn)) return;
  const r = stage.canvas.getBoundingClientRect();
  const t = toTable(e.clientX - r.left, e.clientY - r.top);
  const c = cue();
  dragId = e.pointerId;
  stage.canvas.setPointerCapture(e.pointerId);
  if (ballInHand && Math.hypot(t.x - c.x, t.y - c.y) < R * 3.2) dragMode = "place";
  else {
    dragMode = "aim";
    aimAt(t.x, t.y);
  }
});
stage.canvas.addEventListener("pointermove", (e) => {
  const r = stage.canvas.getBoundingClientRect();
  const t = toTable(e.clientX - r.left, e.clientY - r.top);
  if (dragMode && e.pointerId === dragId) {
    if (dragMode === "place") {
      const x = clamp(t.x, R, (kitchenOnly ? HEAD_X : L) - R);
      const y = clamp(t.y, R, W - R);
      if (validSpot(cue(), x, y, kitchenOnly)) {
        cue().x = x;
        cue().y = y;
      }
    } else aimAt(t.x, t.y);
  } else if (e.pointerType === "mouse" && shell.live && phase === "aim" && !shell.isCpu(turn) && !powerDrag) {
    aimAt(t.x, t.y);
  }
});
const endDrag = (e: PointerEvent) => {
  if (e.pointerId === dragId) {
    dragMode = null;
    dragId = -1;
  }
};
stage.canvas.addEventListener("pointerup", endDrag);
stage.canvas.addEventListener("pointercancel", endDrag);

function aimAt(x: number, y: number) {
  const c = cue();
  if (Math.hypot(x - c.x, y - c.y) < R) return;
  aimA = Math.atan2(y - c.y, x - c.x);
}

let powerDrag = false;
power.addEventListener("pointerdown", (e) => {
  if (!shell.live || phase !== "aim" || shell.isCpu(turn)) return;
  powerDrag = true;
  power.setPointerCapture(e.pointerId);
  setPowerFrom(e);
});
power.addEventListener("pointermove", (e) => {
  if (powerDrag) setPowerFrom(e);
});
power.addEventListener("pointerup", () => {
  if (!powerDrag) return;
  powerDrag = false;
  if (pow > 0.03) shoot();
  else {
    pow = 0;
    drawPower();
  }
});
power.addEventListener("pointercancel", () => {
  powerDrag = false;
  pow = 0;
  drawPower();
});
function setPowerFrom(e: PointerEvent) {
  const tr = power.querySelector(".track")!.getBoundingClientRect();
  pow = clamp((e.clientY - tr.top) / tr.height, 0, 1);
  drawPower();
}
function drawPower() {
  power.style.setProperty("--pow", String(pow));
  power.classList.toggle("off", phase !== "aim" || shell.isCpu(turn));
}

const keys = new Set<string>();
document.addEventListener("keydown", (e) => {
  const k = e.key;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === " " && shell.live && phase === "aim" && !shell.isCpu(turn)) {
    if (pow < 0.03) pow = 0.5;
    shoot();
  }
});
document.addEventListener("keyup", (e) => keys.delete(e.key));
function keyAim(dt: number) {
  const fine = keys.has("Shift") ? 0.12 : 1;
  const flip = portrait ? -1 : 1;
  if (keys.has("ArrowLeft")) aimA -= 1.4 * dt * fine * flip;
  if (keys.has("ArrowRight")) aimA += 1.4 * dt * fine * flip;
  if (keys.has("ArrowDown")) {
    pow = clamp(pow + dt * 0.7, 0, 1);
    drawPower();
  }
  if (keys.has("ArrowUp")) {
    pow = clamp(pow - dt * 0.7, 0, 1);
    drawPower();
  }
}

// ---------------------------------------------------------------- HUD

function ballChip(n: number, small = false) {
  const c = colorOf(n);
  const stripe = isStripe(n);
  return `<i class="bc${small ? " sm" : ""}${stripe ? " st" : ""}" style="--bc:${c}"></i>`;
}
function renderHud() {
  for (const p of [0, 1] as Side[]) {
    const el = hud.querySelector<HTMLElement>(`.pp[data-p="${p}"]`)!;
    const g = groups[p];
    let balls_ = "";
    if (g) {
      const all = g === "solids" ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
      const left = remaining(p);
      balls_ = all.map((n) => `<span class="${left.includes(n) ? "" : "gone"}">${ballChip(n, true)}</span>`).join("");
      if (!left.length) balls_ = `<span>${ballChip(8, true)}</span><b>on the 8</b>`;
    } else balls_ = `<em>open table</em>`;
    el.style.setProperty("--pc", PLAYERS[p].color);
    el.classList.toggle("on", phase !== "over" && turn === p && shell.running);
    el.innerHTML = `<span class="nm">${shell.name(p)}</span><span class="bl">${balls_}</span>`;
  }
}

// ---------------------------------------------------------------- drawing

let ink = "#1e1c19";
function drawBall(ctx: CanvasRenderingContext2D, b: Ball, alpha = 1) {
  let x = b.x;
  let y = b.y;
  let r = R;
  if (b.down) {
    if (b.sink >= 1) return;
    x = b.x + (b.px - b.x) * b.sink;
    y = b.y + (b.py - b.y) * b.sink;
    r = R * (1 - b.sink * 0.6);
    alpha *= 1 - b.sink;
  }
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.arc(x + 2.5, y + 3, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  if (isStripe(b.n)) {
    ctx.fillStyle = "#f8f6ef";
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = colorOf(b.n);
    // The band shifts a little as the ball rolls.
    const off = Math.sin(b.spin) * r * 0.25;
    ctx.fillRect(x - r, y - r * 0.55 + off, r * 2, r * 1.1);
  } else {
    ctx.fillStyle = colorOf(b.n);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  if (b.n > 0) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x + Math.cos(b.spin) * r * 0.15, y + Math.sin(b.spin * 0.7) * r * 0.15, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x + Math.cos(b.spin) * r * 0.15, y + Math.sin(b.spin * 0.7) * r * 0.15);
    if (portrait) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "#1e1c19";
    ctx.font = `700 ${r * 0.72}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(b.n), 0, 0.5);
    ctx.restore();
  }
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.arc(x - r * 0.35, y - r * 0.4, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function draw() {
  const ctx = stage.ctx;
  stage.begin();
  ctx.clearRect(0, 0, stage.w, stage.h);
  ctx.save();
  applyView(ctx);
  // Rails and pockets.
  ctx.fillStyle = "rgba(30,28,25,0.25)";
  ctx.beginPath();
  ctx.roundRect(-RAIL + 6, -RAIL + 8, L + RAIL * 2, W + RAIL * 2, 30);
  ctx.fill();
  ctx.fillStyle = "#7a4a2b";
  ctx.beginPath();
  ctx.roundRect(-RAIL, -RAIL, L + RAIL * 2, W + RAIL * 2, 30);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.fillStyle = "#f2c063";
  for (const [x, y] of [
    [L * 0.125, -RAIL / 2],
    [L * 0.25, -RAIL / 2],
    [L * 0.375, -RAIL / 2],
    [L * 0.625, -RAIL / 2],
    [L * 0.75, -RAIL / 2],
    [L * 0.875, -RAIL / 2],
    [L * 0.125, W + RAIL / 2],
    [L * 0.25, W + RAIL / 2],
    [L * 0.375, W + RAIL / 2],
    [L * 0.625, W + RAIL / 2],
    [L * 0.75, W + RAIL / 2],
    [L * 0.875, W + RAIL / 2],
    [-RAIL / 2, W * 0.25],
    [-RAIL / 2, W * 0.5],
    [-RAIL / 2, W * 0.75],
    [L + RAIL / 2, W * 0.25],
    [L + RAIL / 2, W * 0.5],
    [L + RAIL / 2, W * 0.75],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Cloth.
  const g = ctx.createRadialGradient(L / 2, W / 2, 50, L / 2, W / 2, L * 0.6);
  g.addColorStop(0, "#2f8f5a");
  g.addColorStop(1, "#237347");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L, W);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(HEAD_X, 0);
  ctx.lineTo(HEAD_X, W);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.beginPath();
  ctx.arc(FOOT.x, FOOT.y, 3, 0, Math.PI * 2);
  ctx.fill();
  // Cushion lips.
  ctx.strokeStyle = "#1f6a40";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (const [x0, y0, x1, y1] of CUSHIONS) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
  for (const p of POCKETS) {
    ctx.fillStyle = "#141210";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r - 6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Kitchen hint while placing on the break.
  if (phase === "aim" && ballInHand && kitchenOnly) {
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(0, 0, HEAD_X, W);
  }

  for (const b of balls) if (b.down) drawBall(ctx, b);
  for (const b of balls) if (!b.down) drawBall(ctx, b);

  // Aim guide and cue.
  if (phase === "aim" && shell.running) {
    const c = cue();
    const pr = predict(aimA);
    const human = !shell.isCpu(turn);
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(pr.gx, pr.gy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(pr.gx, pr.gy, R, 0, Math.PI * 2);
    ctx.stroke();
    if (pr.hit) {
      const nx = pr.hit.x - pr.gx;
      const ny = pr.hit.y - pr.gy;
      const nl = Math.hypot(nx, ny);
      const legal = legalTargets(turn).includes(pr.hit.n);
      ctx.strokeStyle = legal ? "rgba(255,255,255,0.9)" : "rgba(255,90,70,0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pr.hit.x, pr.hit.y);
      ctx.lineTo(pr.hit.x + (nx / nl) * 90, pr.hit.y + (ny / nl) * 90);
      ctx.stroke();
      // Cue ball carries on at a right angle to the contact line.
      const dx = Math.cos(aimA);
      const dy = Math.sin(aimA);
      const dot = (dx * nx + dy * ny) / nl;
      let tx = dx - (nx / nl) * dot;
      let ty = dy - (ny / nl) * dot;
      const tl = Math.hypot(tx, ty);
      if (tl > 0.05) {
        tx /= tl;
        ty /= tl;
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pr.gx, pr.gy);
        ctx.lineTo(pr.gx + tx * 50 * tl, pr.gy + ty * 50 * tl);
        ctx.stroke();
      }
      if (!legal) {
        ctx.strokeStyle = "rgba(255,90,70,0.95)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pr.hit.x, pr.hit.y, R + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Cue stick, pulled back with power.
    const back = 18 + pow * 90;
    const sx = c.x - Math.cos(aimA) * (R + back);
    const sy = c.y - Math.sin(aimA) * (R + back);
    const ex = sx - Math.cos(aimA) * 420;
    const ey = sy - Math.sin(aimA) * 420;
    const grad = ctx.createLinearGradient(sx, sy, ex, ey);
    grad.addColorStop(0, "#f4efe4");
    grad.addColorStop(0.03, "#5aa0d8");
    grad.addColorStop(0.05, "#e9cf9a");
    grad.addColorStop(0.7, "#c59457");
    grad.addColorStop(0.72, "#1e1c19");
    grad.addColorStop(1, "#3a2416");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.lineCap = "butt";
    // Ball-in-hand ring.
    if (ballInHand && human) {
      const t = performance.now() / 400;
      ctx.strokeStyle = "rgba(242,192,99,0.95)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -t * 6;
      ctx.beginPath();
      ctx.arc(c.x, c.y, R + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- loop

loop((dt) => {
  if (shell.live) {
    if (phase === "roll") {
      const moving = physics(dt);
      if (!moving) endShot();
    } else if (phase === "aim") {
      if (shell.isCpu(turn)) cpuStep(dt);
      else keyAim(dt);
    }
    for (const b of balls) if (b.down && b.sink < 1) b.sink = Math.min(1, b.sink + dt * 4);
  }
  if (stage.w) draw();
});

shell.onStart = () => {
  gen++;
  cpuPlan = null;
  setMessage("");
  ink = getComputedStyle(document.body).getPropertyValue("--ink").trim() || ink;
  startRack(shell.vsCpu ? shell.humanSide : 0);
  drawPower();
};

// Test hook: lets automated checks read and set the table (only with #debug in the URL).
if (location.hash === "#debug")
  (window as unknown as Record<string, unknown>).__pool = {
    get balls() { return balls; },
    get state() { return { turn, groups, phase, ballInHand, isBreak }; },
    toScreen(x: number, y: number) {
      const r = stage.canvas.getBoundingClientRect();
      return portrait ? { x: r.left + ox + y * s, y: r.top + oy + (L - x) * s } : { x: r.left + ox + x * s, y: r.top + oy + y * s };
    },
    setup(list: { n: number; x: number; y: number }[], g: [Group | null, Group | null]) {
      for (const b of balls) b.down = true, b.sink = 1;
      for (const it of list) Object.assign(balls.find((b) => b.n === it.n)!, { x: it.x, y: it.y, down: false, sink: 0, vx: 0, vy: 0 });
      groups = g; isBreak = false; ballInHand = false; kitchenOnly = false;
      renderHud();
    },
  };

rack();
layout();
renderHud();
drawPower();
shell.openMenu();
void message;
