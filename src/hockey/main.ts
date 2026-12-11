import { PLAYERS, Shell, Stage2D, clamp, loop, rand, type Side } from "../shared/shell";
import { knock } from "../shared/sound";

// Table units. Side 0 (Blue) defends the bottom goal, side 1 (Red) the top.
const TW = 600;
const TL = 1000;
const GOAL = 210;
const PR = 27; // puck radius
const MR = 44; // mallet radius
const MAX_PUCK = 2100;
const MAX_MALLET = 3000;

const shell = new Shell({
  id: "hockey",
  title: "Puck Rush",
  pitch: "Air hockey for two thumbs. Slam the puck into your rival's goal.",
  cpu: true,
  targets: [3, 5, 7],
  defaultTarget: 5,
  howTo: [
    "Drag your mallet around your half of the table and hit the puck into the far goal.",
    "On a phone or tablet each player uses their own end of the screen. Both can play at once.",
    "With a mouse, Blue just moves the mouse. Keyboard: Blue <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>, Red the arrow keys.",
    "Fast swings hit harder. After a goal, the player who conceded gets the puck.",
  ],
});
const stage = new Stage2D(shell.stage);

// ---------------------------------------------------------------- state

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
const puck: Body = { x: TW / 2, y: TL / 2, vx: 0, vy: 0 };
const mallets: (Body & { tx: number; ty: number })[] = [
  { x: TW / 2, y: TL - 120, vx: 0, vy: 0, tx: TW / 2, ty: TL - 120 },
  { x: TW / 2, y: 120, vx: 0, vy: 0, tx: TW / 2, ty: 120 },
];
let frozen = 0; // seconds the puck stays put after a goal
let flash: { side: Side; t: number } | null = null;
let shake = 0;
const trail: { x: number; y: number }[] = [];
const sparks: { x: number; y: number; vx: number; vy: number; t: number; c: string }[] = [];
let lastHitSound = 0;

function resetPositions(serveTo: Side | null) {
  mallets[0].x = mallets[0].tx = TW / 2;
  mallets[0].y = mallets[0].ty = TL - 120;
  mallets[1].x = mallets[1].tx = TW / 2;
  mallets[1].y = mallets[1].ty = 120;
  for (const m of mallets) m.vx = m.vy = 0;
  puck.x = TW / 2 + (serveTo === null ? 0 : rand(-60, 60));
  puck.y = serveTo === null ? TL / 2 : serveTo === 0 ? TL * 0.68 : TL * 0.32;
  puck.vx = puck.vy = 0;
  trail.length = 0;
  frozen = 0.9;
}

// ---------------------------------------------------------------- view mapping

let s = 1;
let ox = 0;
let oy = 0;
let land = false; // table drawn sideways: Blue on the left
let ink = "#1e1c19";
function layoutView() {
  ink = getComputedStyle(document.body).getPropertyValue("--ink").trim() || "#1e1c19";
  land = stage.w > stage.h * 1.05;
  const pad = 18;
  const vw = land ? TL : TW;
  const vh = land ? TW : TL;
  s = Math.min((stage.w - pad * 2) / (vw + 60), (stage.h - pad * 2) / (vh + 60));
  ox = (stage.w - vw * s) / 2;
  oy = (stage.h - vh * s) / 2;
}
stage.onResize = layoutView;
layoutView();

function toTable(sx: number, sy: number) {
  if (land) return { x: (sy - oy) / s, y: TL - (sx - ox) / s };
  return { x: (sx - ox) / s, y: (sy - oy) / s };
}

// ---------------------------------------------------------------- input

const owner = new Map<number, Side>();
const keys = new Set<string>();

function sideAt(sx: number, sy: number): Side {
  return toTable(sx, sy).y > TL / 2 ? 0 : 1;
}
function aim(p: Side, sx: number, sy: number) {
  const t = toTable(sx, sy);
  mallets[p].tx = t.x;
  mallets[p].ty = t.y;
}
shell.stage.addEventListener("pointerdown", (e) => {
  if (!shell.live) return;
  const r = shell.stage.getBoundingClientRect();
  const sx = e.clientX - r.left;
  const sy = e.clientY - r.top;
  const p = sideAt(sx, sy);
  if (shell.isCpu(p)) return;
  owner.set(e.pointerId, p);
  try {
    shell.stage.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  aim(p, sx, sy);
});
shell.stage.addEventListener("pointermove", (e) => {
  const r = shell.stage.getBoundingClientRect();
  const sx = e.clientX - r.left;
  const sy = e.clientY - r.top;
  let p = owner.get(e.pointerId);
  // A mouse steers Blue without holding a button.
  if (p === undefined && e.pointerType === "mouse") p = 0;
  if (p === undefined || shell.isCpu(p)) return;
  aim(p, sx, sy);
});
const drop = (e: PointerEvent) => owner.delete(e.pointerId);
shell.stage.addEventListener("pointerup", drop);
shell.stage.addEventListener("pointercancel", drop);
document.addEventListener("keydown", (e) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
});
document.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

const keyRamp = [0, 0];
function keyDrive(p: Side, dt: number) {
  const k = p === 0 ? ["w", "s", "a", "d"] : ["arrowup", "arrowdown", "arrowleft", "arrowright"];
  const arrows = ["arrowup", "arrowdown", "arrowleft", "arrowright"];
  const has = (i: number) => keys.has(k[i]) || (p === 0 && shell.vsCpu && keys.has(arrows[i]));
  let dx = 0;
  let dy = 0;
  if (has(0)) dy -= 1;
  if (has(1)) dy += 1;
  if (has(2)) dx -= 1;
  if (has(3)) dx += 1;
  const ramp = keyRamp[p];
  if (!dx && !dy) {
    keyRamp[p] = 0;
    return;
  }
  // Start a little slower and reach full speed over about 0.15 s, for fine control.
  keyRamp[p] = Math.min(1, ramp + dt * 7);
  // Keys follow the screen: when the table is sideways, up/down move along it.
  if (land) [dx, dy] = [dy, -dx];
  const len = Math.hypot(dx, dy);
  const m = mallets[p];
  const v = 1100 * (0.35 + 0.65 * keyRamp[p]);
  m.tx = m.x + (dx / len) * v * dt * 4;
  m.ty = m.y + (dy / len) * v * dt * 4;
}

// ---------------------------------------------------------------- computer

let cpuThink = 0;
let cpuTarget = { x: TW / 2, y: 120 };
function cpuDrive(p: Side, dt: number) {
  const lvl = shell.settings.level;
  cpuThink -= dt;
  if (cpuThink <= 0) {
    cpuThink = [0.16, 0.08, 0.03][lvl];
    const m = mallets[p];
    const dir = p === 1 ? 1 : -1; // direction towards the opponent goal
    const homeY = p === 1 ? 110 : TL - 110;
    const inMyHalf = p === 1 ? puck.y < TL / 2 + 30 : puck.y > TL / 2 - 30;
    if (inMyHalf && frozen <= 0) {
      const goal = { x: TW / 2 + rand(-60, 60), y: p === 1 ? TL : 0 };
      let ax = puck.x - goal.x;
      let ay = puck.y - goal.y;
      const l = Math.hypot(ax, ay) || 1;
      ax /= l;
      ay /= l;
      const behind = (m.y - puck.y) * dir < -10; // mallet sits between its goal and the puck
      const lead = [0.02, 0.06, 0.1][lvl];
      const px = puck.x + puck.vx * lead;
      const py = puck.y + puck.vy * lead;
      if (behind) cpuTarget = { x: px - ax * 8, y: py - ay * 8 };
      else cpuTarget = { x: px + ax * (PR + MR + 12), y: py + ay * (PR + MR + 12) };
    } else {
      const track = [0.35, 0.55, 0.75][lvl];
      cpuTarget = { x: TW / 2 + (puck.x - TW / 2) * track, y: homeY };
    }
  }
  const m = mallets[p];
  m.tx = cpuTarget.x;
  m.ty = cpuTarget.y;
}

// ---------------------------------------------------------------- physics

function moveMallet(p: Side, dt: number) {
  const m = mallets[p];
  const speed = shell.isCpu(p) ? [650, 1050, 1550][shell.settings.level] : MAX_MALLET;
  const minY = p === 0 ? TL / 2 + MR * 0.4 : MR;
  const maxY = p === 0 ? TL - MR : TL / 2 - MR * 0.4;
  const tx = clamp(m.tx, MR, TW - MR);
  const ty = clamp(m.ty, minY, maxY);
  let dx = tx - m.x;
  let dy = ty - m.y;
  const d = Math.hypot(dx, dy);
  const maxStep = speed * dt;
  if (d > maxStep) {
    dx = (dx / d) * maxStep;
    dy = (dy / d) * maxStep;
  }
  m.vx = dt > 0 ? dx / dt : 0;
  m.vy = dt > 0 ? dy / dt : 0;
  m.x += dx;
  m.y += dy;
}

function hitSound(speed: number, wall: boolean) {
  const now = performance.now();
  if (now - lastHitSound < 45) return;
  lastHitSound = now;
  const g = clamp(speed / 1500, 0.15, 0.9);
  if (wall) knock({ freq: 600, q: 2, gain: g * 0.6, decay: 0.05, body: 120 });
  else knock({ freq: 1500 + speed * 0.3, q: 3, gain: g, decay: 0.05, body: 220 });
}

function burst(x: number, y: number, c: string, n = 10) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(150, 520);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rand(0.25, 0.55), c });
  }
}

function step(dt: number) {
  for (const p of [0, 1] as Side[]) moveMallet(p, dt);
  if (frozen > 0) return;
  const SUB = 4;
  const h = dt / SUB;
  for (let i = 0; i < SUB; i++) {
    puck.x += puck.vx * h;
    puck.y += puck.vy * h;
    // Side rails.
    if (puck.x < PR) {
      puck.x = PR;
      if (puck.vx < 0) {
        hitSound(-puck.vx, true);
        puck.vx = -puck.vx * 0.88;
      }
    } else if (puck.x > TW - PR) {
      puck.x = TW - PR;
      if (puck.vx > 0) {
        hitSound(puck.vx, true);
        puck.vx = -puck.vx * 0.88;
      }
    }
    // End rails, open at the goal mouth.
    const inMouth = Math.abs(puck.x - TW / 2) < GOAL / 2 - PR * 0.3;
    if (!inMouth) {
      if (puck.y < PR) {
        puck.y = PR;
        if (puck.vy < 0) {
          hitSound(-puck.vy, true);
          puck.vy = -puck.vy * 0.88;
        }
      } else if (puck.y > TL - PR) {
        puck.y = TL - PR;
        if (puck.vy > 0) {
          hitSound(puck.vy, true);
          puck.vy = -puck.vy * 0.88;
        }
      }
    } else if (puck.y < -PR) {
      return goal(0);
    } else if (puck.y > TL + PR) {
      return goal(1);
    }
    // Mallets.
    for (const p of [0, 1] as Side[]) {
      const m = mallets[p];
      const dx = puck.x - m.x;
      const dy = puck.y - m.y;
      const d = Math.hypot(dx, dy);
      if (d < PR + MR && d > 0) {
        const nx = dx / d;
        const ny = dy / d;
        puck.x = m.x + nx * (PR + MR);
        puck.y = m.y + ny * (PR + MR);
        const rvx = puck.vx - m.vx;
        const rvy = puck.vy - m.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          puck.vx -= 1.9 * vn * nx;
          puck.vy -= 1.9 * vn * ny;
          hitSound(-vn, false);
          if (-vn > 900) {
            burst(puck.x - nx * PR, puck.y - ny * PR, PLAYERS[p].color, 7);
            shake = Math.min(6, -vn / 400);
          }
        }
      }
    }
    const sp = Math.hypot(puck.vx, puck.vy);
    if (sp > MAX_PUCK) {
      puck.vx *= MAX_PUCK / sp;
      puck.vy *= MAX_PUCK / sp;
    }
  }
  const damp = Math.exp(-0.28 * dt);
  puck.vx *= damp;
  puck.vy *= damp;
}

function goal(scorer: Side) {
  flash = { side: scorer, t: 1 };
  shake = 12;
  burst(puck.x, clamp(puck.y, 0, TL), PLAYERS[scorer].color, 26);
  const over = shell.point(scorer, "Goal!");
  puck.vx = puck.vy = 0;
  puck.y = scorer === 0 ? -400 : TL + 400;
  frozen = 9999;
  if (!over)
    window.setTimeout(() => {
      if (!shell.running) return;
      resetPositions((1 - scorer) as Side);
    }, 1300);
}

// ---------------------------------------------------------------- drawing

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function draw() {
  const ctx = stage.ctx;
  stage.begin();
  ctx.clearRect(0, 0, stage.w, stage.h);
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  if (land) {
    ctx.translate(TL, 0);
    ctx.rotate(Math.PI / 2);
  }
  // Now draw in table units, Blue's goal at the bottom (y = TL).
  // Rails.
  rr(ctx, -26, -26, TW + 52, TL + 52, 46);
  ctx.fillStyle = ink;
  ctx.fill();
  // Ice.
  rr(ctx, 0, 0, TW, TL, 26);
  const g = ctx.createLinearGradient(0, 0, 0, TL);
  g.addColorStop(0, "#fbe9e4");
  g.addColorStop(0.5, "#f7f5f0");
  g.addColorStop(1, "#e6eefb");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Air holes.
  ctx.fillStyle = "rgba(30,28,25,0.07)";
  for (let y = 30; y < TL; y += 40) for (let x = 30 + ((y / 40) % 2) * 20; x < TW; x += 40) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  // Goal flash.
  if (flash) {
    ctx.fillStyle = PLAYERS[flash.side].color;
    ctx.globalAlpha = flash.t * 0.35;
    ctx.fillRect(0, 0, TW, TL);
    ctx.globalAlpha = 1;
  }
  // Markings.
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(217,71,43,0.55)";
  ctx.beginPath();
  ctx.moveTo(0, TL / 2);
  ctx.lineTo(TW, TL / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(TW / 2, TL / 2, 80, 0, Math.PI * 2);
  ctx.stroke();
  for (const p of [0, 1] as Side[]) {
    ctx.strokeStyle = PLAYERS[p].color;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(TW / 2, p === 0 ? TL : 0, GOAL / 2 + 30, p === 0 ? Math.PI : 0, p === 0 ? Math.PI * 2 : Math.PI);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // Goal mouths.
  for (const p of [0, 1] as Side[]) {
    ctx.fillStyle = PLAYERS[p].color;
    const y = p === 0 ? TL : -26;
    rr(ctx, TW / 2 - GOAL / 2, y, GOAL, 26, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    rr(ctx, TW / 2 - GOAL / 2 + 8, p === 0 ? TL + 4 : -22, GOAL - 16, 14, 5);
    ctx.fill();
  }
  // Trail.
  for (let i = 0; i < trail.length; i++) {
    const t = trail[i];
    ctx.globalAlpha = (i / trail.length) * 0.25;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(t.x, t.y, PR * (0.5 + (i / trail.length) * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Puck.
  if (puck.y > -PR * 2 && puck.y < TL + PR * 2) {
    const blink = frozen > 0 && frozen < 5 && Math.floor(frozen * 8) % 2 === 0;
    ctx.globalAlpha = blink ? 0.45 : 1;
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.arc(puck.x + 4, puck.y + 5, PR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1e1c19";
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, PR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f2c063";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, PR - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Mallets.
  for (const p of [0, 1] as Side[]) {
    const m = mallets[p];
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.arc(m.x + 5, m.y + 7, MR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PLAYERS[p].color;
    ctx.beginPath();
    ctx.arc(m.x, m.y, MR, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#1e1c19";
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.arc(m.x, m.y, MR * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PLAYERS[p].color;
    ctx.beginPath();
    ctx.arc(m.x, m.y, MR * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.arc(m.x - MR * 0.12, m.y - MR * 0.14, MR * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sparks.
  for (const k of sparks) {
    ctx.globalAlpha = clamp(k.t * 2.5, 0, 1);
    ctx.fillStyle = k.c;
    ctx.fillRect(k.x - 4, k.y - 4, 8, 8);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Hint text before the first touch.
  if (shell.running && idleHint > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, idleHint);
    ctx.fillStyle = ink;
    ctx.font = `600 ${Math.round(clamp(stage.w / 26, 14, 22))}px Inter, sans-serif`;
    ctx.textAlign = "center";
    const msg = shell.vsCpu ? "Drag your blue mallet" : "Each player drags their own mallet";
    ctx.fillText(msg, stage.w / 2, land ? stage.h - 8 : stage.h - 6);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- loop

let idleHint = 0;
loop((dt) => {
  if (shell.live) {
    for (const p of [0, 1] as Side[]) {
      if (shell.isCpu(p)) cpuDrive(p, dt);
      else keyDrive(p, dt);
    }
    step(dt);
    if (frozen > 0 && frozen < 9000) frozen = Math.max(0, frozen - dt);
    if (Math.hypot(puck.vx, puck.vy) > 500) trail.push({ x: puck.x, y: puck.y });
    else if (trail.length) trail.shift();
    while (trail.length > 10) trail.shift();
    if (owner.size || Math.hypot(mallets[0].vx, mallets[0].vy) > 50) idleHint = Math.max(0, idleHint - dt * 2);
  }
  for (const k of sparks) {
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.vx *= 0.9;
    k.vy *= 0.9;
    k.t -= dt;
  }
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t <= 0) sparks.splice(i, 1);
  if (flash) {
    flash.t -= dt * 1.6;
    if (flash.t <= 0) flash = null;
  }
  shake = Math.max(0, shake - dt * 40);
  draw();
});

shell.onStart = () => {
  resetPositions(Math.random() < 0.5 ? 0 : 1);
  owner.clear();
  idleHint = 3;
  shell.banner("Face off!", "var(--ink)", undefined, 900);
};
shell.onPause = (p) => {
  if (p) owner.clear();
};

resetPositions(null);
shell.openMenu();
