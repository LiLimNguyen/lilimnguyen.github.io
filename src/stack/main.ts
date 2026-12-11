import Matter from "matter-js";
import { PLAYERS, Shell, Stage2D, clamp, loop, rand, type Side } from "../shared/shell";
import { knock, tone } from "../shared/sound";

const { Engine, Bodies, Composite, Body } = Matter;

const BASE_W = 300;
const SWING = 175;
const BASE_TOP = 0; // world y of the base's top surface (y grows downwards)
const VIEW_W = 620;
const TURN_TIME = 10;

const shell = new Shell({
  id: "stack",
  title: "Stack Duel",
  pitch: "Take turns dropping blocks on one shared tower. Whoever makes something fall loses the round.",
  cpu: true,
  targets: [3, 5, 7],
  defaultTarget: 3,
  howTo: [
    "A block swings along the crane at the top. Tap anywhere, or press <kbd>Space</kbd>, to let it go.",
    "Players take turns adding to the same tower. Every block gets a new shape.",
    "If any block falls off the platform after your drop, your rival wins the round.",
    "The crane speeds up as the tower grows, and blocks keep a bit of its swing when dropped.",
    "You have 10 seconds per turn before the block drops by itself.",
  ],
});
const stage = new Stage2D(shell.stage);

// ---------------------------------------------------------------- shapes

interface Shape {
  name: string;
  make: (x: number, y: number) => Matter.Body;
  w: number;
  h: number;
  weight: number;
}
const opts = () => ({ friction: 0.9, frictionStatic: 1.2, restitution: 0.02, density: 0.0018, slop: 0.02 });
const SHAPES: Shape[] = [
  { name: "brick", w: 130, h: 44, weight: 5, make: (x, y) => Bodies.rectangle(x, y, 130, 44, { ...opts(), chamfer: { radius: 6 } }) },
  { name: "plank", w: 210, h: 26, weight: 3, make: (x, y) => Bodies.rectangle(x, y, 210, 26, { ...opts(), chamfer: { radius: 5 } }) },
  { name: "cube", w: 72, h: 72, weight: 4, make: (x, y) => Bodies.rectangle(x, y, 72, 72, { ...opts(), chamfer: { radius: 8 } }) },
  { name: "pillar", w: 40, h: 118, weight: 2, make: (x, y) => Bodies.rectangle(x, y, 40, 118, { ...opts(), chamfer: { radius: 6 } }) },
  { name: "wedge", w: 120, h: 60, weight: 2, make: (x, y) => Bodies.trapezoid(x, y, 120, 60, 0.5, { ...opts(), chamfer: { radius: 5 } }) },
  { name: "ball", w: 66, h: 66, weight: 1, make: (x, y) => Bodies.circle(x, y, 33, { ...opts(), friction: 0.6 }) },
  { name: "slab", w: 96, h: 56, weight: 3, make: (x, y) => Bodies.rectangle(x, y, 96, 56, { ...opts(), chamfer: { radius: 10 } }) },
];
function pickShape(count: number): Shape {
  // Balls and pillars only once the tower has a few blocks.
  const pool = SHAPES.filter((s) => count >= 3 || (s.name !== "ball" && s.name !== "pillar"));
  const total = pool.reduce((a, s) => a + s.weight, 0);
  let r = Math.random() * total;
  for (const s of pool) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return pool[0];
}

// ---------------------------------------------------------------- world

const engine = Engine.create({ gravity: { x: 0, y: 1, scale: 0.0011 }, positionIterations: 10, velocityIterations: 8 });
let base: Matter.Body;
interface Block {
  body: Matter.Body;
  owner: Side;
  shape: Shape;
  blink: number;
}
let blocks: Block[] = [];
let turn: Side = 0;
let phase: "aim" | "drop" | "over" = "over";
let craneT = 0;
let turnLeft = TURN_TIME;
let current: Shape = SHAPES[0];
let ghost: Matter.Body = SHAPES[0].make(0, 0);
let settleT = 0;
let dropT = 0;
let camY = -300;
let gen = 0;
let ink = "#1e1c19";
const splashes: { x: number; y: number; t: number }[] = [];

function resetWorld() {
  Composite.clear(engine.world, false);
  base = Bodies.rectangle(0, BASE_TOP + 60, BASE_W, 120, { isStatic: true, friction: 1, chamfer: { radius: 8 } });
  Composite.add(engine.world, base);
  blocks = [];
  camY = camTarget();
}

/** Keep the crane near the top; while the tower is short, centre crane-to-water in view. */
function camTarget() {
  const viewH = stage.h / s;
  const top = craneY() - 90;
  const bottom = BASE_TOP + 200;
  return bottom - top < viewH ? (top + bottom) / 2 - viewH / 2 : top;
}

function towerTop(): number {
  let top = BASE_TOP;
  for (const b of blocks) top = Math.min(top, b.body.bounds.min.y);
  return top;
}
function craneY() {
  return Math.min(towerTop(), BASE_TOP) - 260;
}
function craneSpeed() {
  return Math.min(3.1, 1.35 + blocks.length * 0.07);
}
function craneX(t = craneT) {
  return Math.sin(t * craneSpeed()) * SWING;
}

function newTurn() {
  phase = "aim";
  turnLeft = TURN_TIME;
  current = pickShape(blocks.length);
  ghost = current.make(0, 0);
  craneT = rand(0, 10);
  shell.setTurn(turn);
  if (shell.isCpu(turn)) planCpu();
}

function release() {
  if (phase !== "aim") return;
  const x = craneX();
  const y = craneY() + 70 + current.h / 2;
  const body = current.make(x, y);
  // Blocks keep a little of the crane's swing.
  const vx = Math.cos(craneT * craneSpeed()) * craneSpeed() * SWING * 0.3;
  Body.setVelocity(body, { x: vx / 60, y: 0 });
  Composite.add(engine.world, body);
  blocks.push({ body, owner: turn, shape: current, blink: 0 });
  phase = "drop";
  settleT = 0;
  dropT = 0;
  tone({ freq: 520, type: "triangle", gain: 0.06, decay: 0.12 });
}

function lose(loser: Side, why: string) {
  if (phase === "over") return;
  phase = "over";
  shell.setTurn(null);
  const winner = (1 - loser) as Side;
  const g = gen;
  window.setTimeout(() => {
    if (g !== gen || !shell.running) return;
    const over = shell.point(winner, why);
    if (!over)
      window.setTimeout(() => {
        if (g !== gen || !shell.running) return;
        startRound(loser);
      }, 1900);
  }, 500);
}

function startRound(first: Side) {
  resetWorld();
  turn = first;
  newTurn();
}

// ---------------------------------------------------------------- computer

let cpuPlan: { at: number } | null = null;
function planCpu() {
  const lvl = shell.settings.level;
  // Aim over the middle of the tower's top layer.
  const top = towerTop();
  const near = blocks.filter((b) => b.body.bounds.min.y < top + 50);
  let target = 0;
  if (near.length) target = near.reduce((a, b) => a + b.body.position.x, 0) / near.length;
  target = clamp(target, -BASE_W / 2 + 30, BASE_W / 2 - 30);
  target += rand(-1, 1) * [48, 22, 8][lvl];
  // The block keeps some sideways speed: aim a touch upstream of where it should land.
  const think = rand(0.9, 2.2);
  const sp = craneSpeed();
  let best = craneT + think;
  let bestErr = Infinity;
  for (let t = craneT + think; t < craneT + think + 6; t += 0.01) {
    const x = Math.sin(t * sp) * SWING;
    const v = Math.cos(t * sp) * sp * SWING * 0.3;
    const err = Math.abs(x + v * [0.1, 0.35, 0.45][lvl] - target);
    if (err < bestErr) {
      bestErr = err;
      best = t;
    }
    if (err < 2) break;
  }
  cpuPlan = { at: best };
}

// ---------------------------------------------------------------- input

shell.stage.addEventListener("pointerdown", () => {
  if (shell.live && phase === "aim" && !shell.isCpu(turn)) release();
});
document.addEventListener("keydown", (e) => {
  if (!shell.live || e.repeat) return;
  if (e.key === " " || e.key === "Enter" || e.key === "ArrowDown") {
    e.preventDefault();
    if (phase === "aim" && !shell.isCpu(turn)) release();
  }
});

// ---------------------------------------------------------------- update

let acc = 0;
let lastImpact = 0;
Matter.Events.on(engine, "collisionStart", (ev) => {
  for (const pr of ev.pairs) {
    const sp = Math.hypot(pr.bodyA.velocity.x - pr.bodyB.velocity.x, pr.bodyA.velocity.y - pr.bodyB.velocity.y);
    const now = performance.now();
    if (sp > 1.2 && now - lastImpact > 60) {
      lastImpact = now;
      knock({ freq: 500 + Math.random() * 300, q: 2, gain: clamp(sp / 12, 0.15, 0.7), decay: 0.07, body: 120 });
    }
  }
});

function update(dt: number) {
  if (phase === "aim") {
    craneT += dt;
    turnLeft -= dt;
    if (shell.isCpu(turn) && cpuPlan && craneT >= cpuPlan.at) {
      cpuPlan = null;
      release();
    } else if (turnLeft <= 0) release();
  }
  acc += dt;
  while (acc >= 1 / 60) {
    Engine.update(engine, 1000 / 60);
    acc -= 1 / 60;
  }
  for (const b of blocks) b.blink = Math.max(0, b.blink - dt);
  if (Math.random() < dt * 0.5 && blocks.length) blocks[Math.floor(Math.random() * blocks.length)].blink = 0.15;

  if (phase === "drop" || phase === "aim") {
    // Anything below the platform has fallen off.
    for (const b of blocks) {
      const p = b.body.position;
      if (p.y > BASE_TOP + 140 || Math.abs(p.x) > 520) {
        splashes.push({ x: clamp(p.x, -300, 300), y: BASE_TOP + 150, t: 1 });
        tone({ freq: 300, type: "sine", gain: 0.1, decay: 0.5 });
        const dropper = phase === "drop" ? turn : ((1 - turn) as Side);
        lose(dropper, "The tower dropped a block");
        return;
      }
    }
  }
  if (phase === "drop") {
    dropT += dt;
    const moving = blocks.some((b) => b.body.speed > 0.25 || Math.abs(b.body.angularVelocity) > 0.01);
    settleT = moving ? 0 : settleT + dt;
    if ((settleT > 0.5 && dropT > 0.7) || dropT > 5) {
      turn = (1 - turn) as Side;
      newTurn();
    }
  }
  // Camera: keep the crane in view.
  camY += (camTarget() - camY) * Math.min(1, dt * 3);
  for (const s of splashes) s.t -= dt;
  while (splashes.length && splashes[0].t <= 0) splashes.shift();
}

// ---------------------------------------------------------------- drawing

let s = 1;
function layout() {
  ink = getComputedStyle(document.body).getPropertyValue("--ink").trim() || "#1e1c19";
  s = Math.min(stage.w / VIEW_W, stage.h / 760);
}
stage.onResize = layout;
layout();

function bodyPath(ctx: CanvasRenderingContext2D, b: Matter.Body) {
  ctx.beginPath();
  if (b.circleRadius) {
    ctx.arc(b.position.x, b.position.y, b.circleRadius, 0, Math.PI * 2);
    return;
  }
  const v = b.vertices;
  ctx.moveTo(v[0].x, v[0].y);
  for (let i = 1; i < v.length; i++) ctx.lineTo(v[i].x, v[i].y);
  ctx.closePath();
}

function face(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, size: number, scared: boolean, blink: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const e = size * 0.16;
  for (const sx of [-1, 1]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    if (blink) ctx.ellipse(sx * size * 0.22, -size * 0.06, e, e * 0.2, 0, 0, Math.PI * 2);
    else ctx.arc(sx * size * 0.22, -size * 0.06, e * (scared ? 1.3 : 1), 0, Math.PI * 2);
    ctx.fill();
    if (!blink) {
      ctx.fillStyle = "#1e1c19";
      ctx.beginPath();
      ctx.arc(sx * size * 0.22, -size * 0.06 + (scared ? -e * 0.3 : e * 0.2), e * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = "#1e1c19";
  ctx.lineWidth = Math.max(2, size * 0.05);
  ctx.beginPath();
  if (scared) ctx.arc(0, size * 0.18, size * 0.08, 0, Math.PI * 2);
  else ctx.arc(0, size * 0.1, size * 0.1, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

function draw() {
  const ctx = stage.ctx;
  stage.begin();
  ctx.clearRect(0, 0, stage.w, stage.h);
  // Sky bands that drift as the tower climbs.
  const bandH = 140;
  const off = (-camY * 0.3) % (bandH * 2);
  for (let y = -bandH * 2 + off; y < stage.h; y += bandH * 2) {
    ctx.fillStyle = "rgba(47,111,208,0.05)";
    ctx.fillRect(0, y, stage.w, bandH);
  }
  ctx.save();
  ctx.translate(stage.w / 2, 0);
  ctx.scale(s, s);
  ctx.translate(0, -camY);

  // Water below the platform.
  const waterY = BASE_TOP + 150;
  ctx.fillStyle = "rgba(47,111,208,0.18)";
  ctx.fillRect(-2000, waterY, 4000, 2000);
  ctx.strokeStyle = "rgba(47,111,208,0.35)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  const tt = performance.now() / 600;
  for (let x = -1000; x <= 1000; x += 20) ctx.lineTo(x, waterY + Math.sin(x / 40 + tt) * 4);
  ctx.stroke();
  for (const sp of splashes) {
    ctx.globalAlpha = sp.t;
    ctx.strokeStyle = "rgba(47,111,208,0.8)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, (1 - sp.t) * 120 + 20, (1 - sp.t) * 24 + 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Pedestal.
  ctx.fillStyle = "rgba(30,28,25,0.2)";
  ctx.fillRect(-BASE_W / 2 + 8, BASE_TOP + 8, BASE_W, 150);
  ctx.fillStyle = "#c99a5b";
  ctx.beginPath();
  ctx.roundRect(-BASE_W / 2, BASE_TOP, BASE_W, 150, [10, 10, 0, 0]);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.fillStyle = "rgba(30,28,25,0.12)";
  for (let y = BASE_TOP + 30; y < BASE_TOP + 150; y += 30) ctx.fillRect(-BASE_W / 2 + 6, y, BASE_W - 12, 4);

  // Height marks.
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.font = "600 18px Inter, sans-serif";
  ctx.textAlign = "left";
  for (let h = 100; h < 3000; h += 100) {
    const y = BASE_TOP - h;
    ctx.fillRect(-300, y, 18, 3);
    ctx.fillText(`${h / 100}m`, -278, y + 6);
  }
  ctx.globalAlpha = 1;

  // Blocks.
  for (const b of blocks) {
    const body = b.body;
    ctx.fillStyle = PLAYERS[b.owner].color;
    bodyPath(ctx, body);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#1e1c19";
    ctx.stroke();
    ctx.save();
    bodyPath(ctx, body);
    ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(body.bounds.min.x, body.bounds.min.y, body.bounds.max.x - body.bounds.min.x, 10);
    ctx.restore();
    const size = Math.min(b.shape.w, b.shape.h, 70);
    face(ctx, body.position.x, body.position.y, body.angle, size, body.speed > 6, b.blink > 0);
  }

  // Crane.
  if (phase !== "over" || blocks.length === 0) {
    const cy = craneY();
    ctx.fillStyle = ink;
    ctx.fillRect(-235, cy - 6, 470, 12);
    for (let x = -230; x < 235; x += 40) ctx.fillRect(x, cy - 16, 6, 26);
    if (phase === "aim") {
      const x = craneX();
      ctx.fillStyle = "#f2c063";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(x - 30, cy - 18, 60, 30, 6);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, cy + 12);
      ctx.lineTo(x, cy + 70);
      ctx.stroke();
      // Hanging block, drawn as a ghost of the real shape.
      const by = cy + 70 + current.h / 2;
      Body.setPosition(ghost, { x, y: by });
      ctx.fillStyle = PLAYERS[turn].color;
      bodyPath(ctx, ghost);
      ctx.fill();
      ctx.stroke();
      face(ctx, x, by, 0, Math.min(current.w, current.h, 70), false, false);
      // Drop guide.
      ctx.setLineDash([8, 10]);
      ctx.strokeStyle = PLAYERS[turn].color;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, by + current.h / 2 + 6);
      ctx.lineTo(x, towerTop() - 4);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();

  // Turn and timer.
  if (shell.running && phase === "aim") {
    const label = shell.isCpu(turn) ? "Computer's turn" : shell.vsCpu ? "Your turn: tap to drop" : `${PLAYERS[turn].name}: tap to drop`;
    ctx.font = `700 ${Math.round(clamp(stage.w / 22, 15, 22))}px Inter, sans-serif`;
    const tw = ctx.measureText(label).width + 56;
    const x = stage.w / 2 - tw / 2;
    ctx.fillStyle = PLAYERS[turn].color;
    ctx.beginPath();
    ctx.roundRect(x, 12, tw, 40, 20);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 16, 33);
    // Timer ring.
    const k = clamp(turnLeft / TURN_TIME, 0, 1);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x + tw - 22, 32, 10, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
    ctx.stroke();
  }
  // Height readout.
  ctx.fillStyle = ink;
  ctx.font = `700 ${Math.round(clamp(stage.w / 26, 14, 20))}px Oswald, sans-serif`;
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(`${((BASE_TOP - towerTop()) / 100).toFixed(1)} m · ${blocks.length} ${blocks.length === 1 ? "block" : "blocks"}`, stage.w - 14, stage.h - 14);
}

loop((dt) => {
  if (shell.live) update(dt);
  if (stage.w) draw();
});

shell.onStart = () => {
  gen++;
  cpuPlan = null;
  startRound(shell.vsCpu ? shell.humanSide : 0);
};

resetWorld();
shell.openMenu();
