import { PLAYERS, Shell, Stage2D, clamp, loop, rand, type Side } from "../shared/shell";
import { TouchPads } from "../shared/controls";
import { knock, tone } from "../shared/sound";

const R0 = 400; // starting platform radius (world units)
const RMIN = 165;
const BR = 44; // ball radius
const ACC = 1150;
const DRAG = 1.7;
const DASH = 720;
const DASH_CD = 1.4;
const SHRINK_AFTER = 7;
const SHRINK_TIME = 28;

const shell = new Shell({
  id: "sumo",
  title: "Ring Out",
  pitch: "Shove your rival off the platform before it shrinks under you both.",
  cpu: true,
  targets: [3, 5, 7],
  defaultTarget: 3,
  howTo: [
    "Steer your ball around the platform and bump the other one off the edge.",
    "Dash for a big shove, then wait for it to recharge. Dashing into someone hits much harder.",
    "The platform starts shrinking a few seconds into each round, so it can't last forever.",
    "Touch: drag anywhere on your half of the screen to steer, tap your round button to dash.",
    "Keyboard: Blue <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> and <kbd>Space</kbd>, Red the arrow keys and <kbd>Enter</kbd>.",
  ],
});
const stage = new Stage2D(shell.stage);

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: number;
  cd: number; // dash cooldown left
  dashT: number; // time left in a dash
  fall: number; // 0 = on the platform; >0 falling progress
  squash: number;
}
const balls: [Ball, Ball] = [mk(), mk()];
function mk(): Ball {
  return { x: 0, y: 0, vx: 0, vy: 0, face: 0, cd: 0, dashT: 0, fall: 0, squash: 0 };
}

let radius = R0;
let roundT = 0;
let countdown = 0;
let roundOver = true;
let lastCount = 0;
const sparks: { x: number; y: number; vx: number; vy: number; t: number; c: string }[] = [];
const ghosts: { x: number; y: number; t: number; c: string }[] = [];

const pads = new TouchPads(shell.stage, {
  split: () => (stage.h > stage.w ? "v" : "h"),
  human: (p) => !shell.isCpu(p),
  onAction: (p) => {
    if (shell.live) dash(p);
  },
  actionLabel: "DASH",
});

// ---------------------------------------------------------------- view

let s = 1;
let ink = "#1e1c19";
let gen = 0;
let cx = 0;
let cy = 0;
function layout() {
  ink = getComputedStyle(document.body).getPropertyValue("--ink").trim() || "#1e1c19";
  s = Math.min(stage.w, stage.h) / (2 * R0 + 170);
  cx = stage.w / 2;
  cy = stage.h / 2;
  pads.resize(stage.w, stage.h);
}
stage.onResize = layout;
layout();

// ---------------------------------------------------------------- rounds

function newRound() {
  const vertical = stage.h > stage.w;
  const d = R0 * 0.55;
  for (const p of [0, 1] as Side[]) {
    const b = balls[p];
    Object.assign(b, mk());
    const sign = p === 0 ? 1 : -1;
    // Blue starts nearest its own half of the screen.
    if (vertical) {
      b.y = sign * d;
      b.face = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    } else {
      b.x = -sign * d;
      b.face = sign > 0 ? 0 : Math.PI;
    }
  }
  radius = R0;
  roundT = 0;
  countdown = 2.4;
  lastCount = 4;
  roundOver = false;
}

function dash(p: Side) {
  const b = balls[p];
  if (b.cd > 0 || b.fall > 0 || countdown > 0 || roundOver) return;
  const [ix, iy] = input(p);
  let dx = ix;
  let dy = iy;
  if (!dx && !dy) {
    dx = Math.cos(b.face);
    dy = Math.sin(b.face);
  }
  const l = Math.hypot(dx, dy);
  b.vx += (dx / l) * DASH;
  b.vy += (dy / l) * DASH;
  b.cd = DASH_CD;
  b.dashT = 0.28;
  b.squash = 1;
  tone({ freq: 220, type: "sawtooth", gain: 0.05, decay: 0.15 });
  knock({ freq: 400, q: 1, gain: 0.3, decay: 0.12 });
}

// ---------------------------------------------------------------- input

const keys = new Set<string>();
document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (!keys.has(k) && shell.live) {
    if (k === " ") dash(0);
    if (k === "enter" || k === "/") dash(shell.isCpu(1) ? 0 : 1);
  }
  keys.add(k);
});
document.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

const cpuIn: [number, number] = [0, 0];
function input(p: Side): [number, number] {
  if (shell.isCpu(p)) return cpuIn;
  const k = p === 0 ? ["w", "s", "a", "d"] : ["arrowup", "arrowdown", "arrowleft", "arrowright"];
  let x = 0;
  let y = 0;
  if (keys.has(k[0])) y -= 1;
  if (keys.has(k[1])) y += 1;
  if (keys.has(k[2])) x -= 1;
  if (keys.has(k[3])) x += 1;
  // In vs-computer mode the arrows steer Blue too.
  if (p === 0 && shell.vsCpu) {
    if (keys.has("arrowup")) y -= 1;
    if (keys.has("arrowdown")) y += 1;
    if (keys.has("arrowleft")) x -= 1;
    if (keys.has("arrowright")) x += 1;
  }
  const st = pads.sticks[p];
  if (st.active) {
    x += st.x;
    y += st.y;
  }
  const l = Math.hypot(x, y);
  return l > 1 ? [x / l, y / l] : [x, y];
}

// ---------------------------------------------------------------- computer

let cpuTimer = 0;
function cpu(p: Side, dt: number) {
  const lvl = shell.settings.level;
  cpuTimer -= dt;
  if (cpuTimer > 0) return;
  cpuTimer = [0.22, 0.12, 0.05][lvl];
  const me = balls[p];
  const op = balls[(1 - p) as Side];
  const myD = Math.hypot(me.x, me.y);
  let tx: number;
  let ty: number;
  const danger = radius * [0.6, 0.7, 0.74][lvl];
  if (myD > danger) {
    // Get back towards the middle, sidestepping the rival.
    tx = -me.x;
    ty = -me.y;
  } else {
    // Aim at a point just past the rival, on the far side from the centre: pushes them outwards.
    const od = Math.hypot(op.x, op.y) || 1;
    const lead = [0.05, 0.12, 0.18][lvl];
    const px = op.x + op.vx * lead + (op.x / od) * 30;
    const py = op.y + op.vy * lead + (op.y / od) * 30;
    tx = px - me.x;
    ty = py - me.y;
  }
  const l = Math.hypot(tx, ty) || 1;
  const k = [0.72, 0.88, 1][lvl];
  cpuIn[0] = (tx / l) * k;
  cpuIn[1] = (ty / l) * k;
  const dx = op.x - me.x;
  const dy = op.y - me.y;
  const dist = Math.hypot(dx, dy);
  const odist = Math.hypot(op.x, op.y);
  const aligned = (cpuIn[0] * dx + cpuIn[1] * dy) / (dist || 1) > 0.85;
  if (me.cd <= 0 && dist < 230 && aligned && odist > myD * 0.8 && Math.random() < [0.25, 0.55, 0.9][lvl]) dash(p);
}

// ---------------------------------------------------------------- physics

function burst(x: number, y: number, c: string, n: number) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(120, 460);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rand(0.25, 0.6), c });
  }
}

function step(dt: number) {
  if (countdown > 0) {
    countdown -= dt;
    const n = Math.ceil(countdown / 0.8);
    if (n !== lastCount && n > 0) {
      lastCount = n;
      tone({ freq: 520, type: "triangle", gain: 0.1, decay: 0.15 });
    }
    if (countdown <= 0) tone({ freq: 880, type: "triangle", gain: 0.12, decay: 0.3 });
    return;
  }
  roundT += dt;
  if (!roundOver && roundT > SHRINK_AFTER) radius = Math.max(RMIN, R0 - ((roundT - SHRINK_AFTER) / SHRINK_TIME) * (R0 - RMIN));

  for (const p of [0, 1] as Side[]) {
    const b = balls[p];
    b.cd = Math.max(0, b.cd - dt);
    b.dashT = Math.max(0, b.dashT - dt);
    b.squash = Math.max(0, b.squash - dt * 4);
    if (b.fall > 0) {
      b.fall += dt * 1.6;
      b.x += b.vx * dt * 0.5;
      b.y += b.vy * dt * 0.5;
      continue;
    }
    if (shell.isCpu(p)) cpu(p, dt);
    const [ix, iy] = input(p);
    b.vx += ix * ACC * dt;
    b.vy += iy * ACC * dt;
    const damp = Math.exp(-DRAG * dt);
    b.vx *= damp;
    b.vy *= damp;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (Math.hypot(ix, iy) > 0.2) {
      const want = Math.atan2(iy, ix);
      let d = want - b.face;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      b.face += d * Math.min(1, dt * 12);
    }
    if (b.dashT > 0 && Math.random() < 0.7) ghosts.push({ x: b.x, y: b.y, t: 0.25, c: PLAYERS[p].color });
  }

  // Ball against ball.
  const a = balls[0];
  const b = balls[1];
  if (!a.fall && !b.fall) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d < BR * 2 && d > 0) {
      const nx = dx / d;
      const ny = dy / d;
      const ma = a.dashT > 0 ? 2.4 : 1;
      const mb = b.dashT > 0 ? 2.4 : 1;
      const overlap = BR * 2 - d;
      a.x -= nx * overlap * (mb / (ma + mb));
      a.y -= ny * overlap * (mb / (ma + mb));
      b.x += nx * overlap * (ma / (ma + mb));
      b.y += ny * overlap * (ma / (ma + mb));
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        const e = 1.25;
        const j = (-(1 + e) * vn) / (1 / ma + 1 / mb);
        a.vx -= (j / ma) * nx;
        a.vy -= (j / ma) * ny;
        b.vx += (j / mb) * nx;
        b.vy += (j / mb) * ny;
        const hard = -vn;
        a.squash = b.squash = Math.min(1, hard / 600);
        knock({ freq: 300 + Math.min(hard, 900) * 0.6, q: 1.5, gain: clamp(hard / 900, 0.2, 0.9), decay: 0.09, body: 110 });
        if (hard > 350) {
          burst((a.x + b.x) / 2, (a.y + b.y) / 2, "#f2c063", Math.min(18, Math.round(hard / 50)));
          shake = Math.min(10, hard / 90);
        }
      }
    }
  }

  // Edges.
  if (!roundOver) {
    const out = ([0, 1] as Side[]).filter((p) => !balls[p].fall && Math.hypot(balls[p].x, balls[p].y) > radius + BR * 0.15);
    for (const p of out) {
      balls[p].fall = 0.001;
      tone({ freq: 500, type: "sine", gain: 0.12, decay: 0.6 });
      tone({ freq: 250, type: "sine", gain: 0.1, decay: 0.7, delay: 0.1 });
    }
    if (out.length) {
      roundOver = true;
      const winner = out.length === 2 ? null : ((1 - out[0]) as Side);
      const g = gen;
      const later = (ms: number, f: () => void) => window.setTimeout(() => g === gen && shell.running && f(), ms);
      later(350, () => {
        if (winner === null) {
          shell.banner("Both out!", "var(--ink-2)", "No point");
          later(1500, newRound);
          return;
        }
        const over = shell.point(winner, "Ring out");
        if (!over) later(1700, newRound);
      });
    }
  }
}

// ---------------------------------------------------------------- drawing

let shake = 0;
function draw() {
  const ctx = stage.ctx;
  stage.begin();
  ctx.clearRect(0, 0, stage.w, stage.h);
  pads.resize(stage.w, stage.h);
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  // Water ripples.
  ctx.strokeStyle = "rgba(47,111,208,0.10)";
  ctx.lineWidth = 6;
  const tt = performance.now() / 1000;
  for (let i = 0; i < 5; i++) {
    const r = R0 + 40 + ((tt * 30 + i * 60) % 300);
    ctx.globalAlpha = 1 - (r - R0 - 40) / 300;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Falling balls go under the platform.
  for (const p of [0, 1] as Side[]) if (balls[p].fall) drawBall(ctx, p);

  // Old edge, faint.
  if (radius < R0) {
    ctx.setLineDash([14, 14]);
    ctx.strokeStyle = "rgba(30,28,25,0.25)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, R0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Platform.
  ctx.fillStyle = "rgba(30,28,25,0.22)";
  ctx.beginPath();
  ctx.ellipse(14, 22, radius, radius, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f0d3a0";
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = ink;
  ctx.stroke();
  const warn = radius < R0 && radius > RMIN;
  ctx.lineWidth = 14;
  ctx.strokeStyle = warn && Math.floor(tt * 4) % 2 ? "#d9472b" : "#c99a5b";
  ctx.beginPath();
  ctx.arc(0, 0, radius - 20, 0, Math.PI * 2);
  ctx.stroke();
  // Start lines.
  ctx.strokeStyle = "rgba(30,28,25,0.35)";
  ctx.lineWidth = 6;
  const vertical = stage.h > stage.w;
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    if (vertical) {
      ctx.moveTo(-50, sgn * 60);
      ctx.lineTo(50, sgn * 60);
    } else {
      ctx.moveTo(sgn * 60, -50);
      ctx.lineTo(sgn * 60, 50);
    }
    ctx.stroke();
  }

  for (const g of ghosts) {
    ctx.globalAlpha = g.t * 1.4;
    ctx.fillStyle = g.c;
    ctx.beginPath();
    ctx.arc(g.x, g.y, BR * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const p of [0, 1] as Side[]) if (!balls[p].fall) drawBall(ctx, p);
  for (const k of sparks) {
    ctx.globalAlpha = clamp(k.t * 2.5, 0, 1);
    ctx.fillStyle = k.c;
    ctx.fillRect(k.x - 5, k.y - 5, 10, 10);
  }
  ctx.globalAlpha = 1;

  if (countdown > 0 && shell.running) {
    const n = Math.ceil(countdown / 0.8);
    const f = (countdown / 0.8) % 1;
    ctx.save();
    ctx.scale(1 + f * 0.4, 1 + f * 0.4);
    ctx.globalAlpha = Math.min(1, f * 3);
    ctx.fillStyle = ink;
    ctx.font = "700 150px Oswald, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(n), 0, 6);
    ctx.restore();
  }
  ctx.restore();
  pads.draw(ctx, PLAYERS.map((p) => p.color), (p) => 1 - balls[p].cd / DASH_CD);
}

function drawBall(ctx: CanvasRenderingContext2D, p: Side) {
  const b = balls[p];
  const sc = b.fall ? Math.max(0, 1 - b.fall) : 1;
  if (sc <= 0) return;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(sc, sc);
  ctx.globalAlpha = sc;
  if (!b.fall) {
    ctx.fillStyle = "rgba(30,28,25,0.25)";
    ctx.beginPath();
    ctx.ellipse(6, 10, BR, BR * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const sp = Math.hypot(b.vx, b.vy);
  const ang = Math.atan2(b.vy, b.vx);
  const stretch = Math.min(0.18, sp / 4000) + b.squash * 0.12;
  ctx.rotate(ang);
  ctx.scale(1 + stretch, 1 - stretch);
  ctx.rotate(-ang);
  ctx.fillStyle = PLAYERS[p].color;
  ctx.beginPath();
  ctx.arc(0, 0, BR, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#1e1c19";
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.beginPath();
  ctx.arc(-BR * 0.3, -BR * 0.35, BR * 0.3, 0, Math.PI * 2);
  ctx.fill();
  // Eyes look where the ball is heading.
  const fx = Math.cos(b.face);
  const fy = Math.sin(b.face);
  for (const side of [-1, 1]) {
    const ex = fx * BR * 0.38 - fy * side * BR * 0.32;
    const ey = fy * BR * 0.38 + fx * side * BR * 0.32;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex, ey, BR * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1e1c19";
    ctx.beginPath();
    ctx.arc(ex + fx * BR * 0.07, ey + fy * BR * 0.07, BR * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- loop

loop((dt) => {
  if (shell.live) step(dt);
  for (const k of sparks) {
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.vx *= 0.9;
    k.vy *= 0.9;
    k.t -= dt;
  }
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t <= 0) sparks.splice(i, 1);
  for (const g of ghosts) g.t -= dt;
  for (let i = ghosts.length - 1; i >= 0; i--) if (ghosts[i].t <= 0) ghosts.splice(i, 1);
  shake = Math.max(0, shake - dt * 40);
  if (stage.w) draw();
});

shell.onStart = () => {
  gen++;
  pads.reset();
  newRound();
};
shell.onPause = () => pads.reset();

newRound();
countdown = 0;
shell.openMenu();
