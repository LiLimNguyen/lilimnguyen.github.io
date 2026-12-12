import { BoardKit, easeOut, wait, type Rules } from "../shared/boardkit";
import { PLAYERS, Shell, type Side } from "../shared/shell";
import { knock } from "../shared/sound";

// Flip Side: place a disc so it traps a line of the other colour between two of yours;
// the trapped discs flip. Most discs when nobody can move wins.

const N = 8;
const PASS = -1;
type State = { b: Int8Array; turn: Side; last: number };

const DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];
const flipsFor = (b: Int8Array, i: number, p: Side): number[] => {
  if (b[i] !== -1) return [];
  const out: number[] = [];
  const r0 = i >> 3;
  const c0 = i & 7;
  for (const d of DIRS) {
    const dr = Math.sign(Math.round(d / 8));
    const dc = d - dr * 8;
    let r = r0 + dr;
    let c = c0 + dc;
    const line: number[] = [];
    while (r >= 0 && r < N && c >= 0 && c < N && b[r * 8 + c] === 1 - p) {
      line.push(r * 8 + c);
      r += dr;
      c += dc;
    }
    if (line.length && r >= 0 && r < N && c >= 0 && c < N && b[r * 8 + c] === p) out.push(...line);
  }
  return out;
};
const movesFor = (b: Int8Array, p: Side) => {
  const m: number[] = [];
  for (let i = 0; i < 64; i++) if (b[i] === -1 && flipsFor(b, i, p).length) m.push(i);
  return m;
};
const count = (b: Int8Array, p: Side) => b.reduce((n, v) => n + (v === p ? 1 : 0), 0);

// Corners are gold, the squares next to them are poison.
const W = [
  120, -20, 20, 5, 5, 20, -20, 120, -20, -40, -5, -5, -5, -5, -40, -20, 20, -5, 15, 3, 3, 15, -5, 20, 5, -5, 3, 3, 3, 3, -5, 5, 5, -5, 3, 3,
  3, 3, -5, 5, 20, -5, 15, 3, 3, 15, -5, 20, -20, -40, -5, -5, -5, -5, -40, -20, 120, -20, 20, 5, 5, 20, -20, 120,
];

const rules: Rules<State, number> = {
  start(first) {
    const b = new Int8Array(64).fill(-1);
    b[27] = b[36] = 1;
    b[28] = b[35] = 0;
    return { b, turn: first, last: -1 };
  },
  turn: (s) => s.turn,
  moves(s) {
    const m = movesFor(s.b, s.turn);
    if (m.length) return m;
    return movesFor(s.b, (1 - s.turn) as Side).length ? [PASS] : [];
  },
  apply(s, m) {
    const b = s.b.slice();
    if (m !== PASS) {
      for (const i of flipsFor(b, m, s.turn)) b[i] = s.turn;
      b[m] = s.turn;
    }
    return { b, turn: (1 - s.turn) as Side, last: m };
  },
  outcome(s) {
    if (movesFor(s.b, 0).length || movesFor(s.b, 1).length) return null;
    const a = count(s.b, 0);
    const c = count(s.b, 1);
    return a === c ? "draw" : a > c ? 0 : 1;
  },
  value(s, p) {
    let v = 0;
    const filled = 64 - s.b.reduce((n, x) => n + (x === -1 ? 1 : 0), 0);
    for (let i = 0; i < 64; i++) if (s.b[i] !== -1) v += (s.b[i] === p ? 1 : -1) * (filled > 52 ? 10 : W[i]);
    const mob = movesFor(s.b, p).length - movesFor(s.b, (1 - p) as Side).length;
    return v + mob * (filled > 52 ? 0 : 8);
  },
  order: (_s, ms) => [...ms].sort((a, b) => W[b] - W[a]),
  depth: [1, 3, 6],
  blunder: [0.35, 0.06, 0],
};

const shell = new Shell({
  id: "flip",
  title: "Flip Side",
  pitch: "Trap your rival's discs between two of yours to flip them. Own the most discs at the end.",
  cpu: true,
  targets: [1, 2, 3],
  defaultTarget: 2,
  targetLabel: (n) => (n === 1 ? "One game" : `First to ${n}`),
  howTo: [
    "Place a disc so that one or more lines of your rival's discs sit between it and another of your discs. Those discs flip to your colour.",
    "Lines count in all eight directions. Dots show where you can play.",
    "If you have no move, your turn is skipped. When neither player can move, the most discs wins.",
    "Corners can never be flipped, so they are worth fighting for.",
    "Tap a square to play. Keyboard: arrow keys and <kbd>Enter</kbd>.",
  ],
});

// ---------------------------------------------------------------- view

let flipAnim = new Map<number, { t0: number; from: Side }>();
let dropAnim: { i: number; t0: number } | null = null;
let cursor = 19;
let keyMode = false;

function geom(w: number, h: number) {
  const size = Math.min(w - 44, h - 44, 640);
  return { x: (w - size) / 2, y: (h - size) / 2, cs: size / N, size };
}

const kit = new BoardKit<State, number>({
  shell,
  rules,
  extraStatus: (s) =>
    `<b style="color:${PLAYERS[0].color}">${count(s.b, 0)}</b> · <b style="color:${PLAYERS[1].color}">${count(s.b, 1)}</b>`,
  winReason: (s, p) => `${count(s.b, p)} to ${count(s.b, (1 - p) as Side)}`,
  reset() {
    flipAnim = new Map();
    dropAnim = null;
  },
  async animate(prev, next, m) {
    if (m === PASS) {
      shell.banner("No move", PLAYERS[prev.turn].color, `${shell.name(prev.turn)} must pass`, 1100);
      await wait(1100);
      return;
    }
    const now = performance.now();
    dropAnim = { i: m, t0: now };
    knock({ freq: 900, q: 2, gain: 0.5, decay: 0.05, body: 160 });
    const flipped = [];
    for (let i = 0; i < 64; i++) if (prev.b[i] !== -1 && prev.b[i] !== next.b[i]) flipped.push(i);
    // Flip outward from the new disc, a ripple.
    const r0 = m >> 3;
    const c0 = m & 7;
    flipped.sort((a, b) => Math.hypot((a >> 3) - r0, (a & 7) - c0) - Math.hypot((b >> 3) - r0, (b & 7) - c0));
    flipped.forEach((i, k) => {
      flipAnim.set(i, { t0: now + 120 + k * 55, from: prev.b[i] as Side });
      window.setTimeout(() => knock({ freq: 1300 + k * 40, q: 3, gain: 0.25, decay: 0.03, body: 300 }), 200 + k * 55);
    });
    await wait(120 + flipped.length * 55 + 300);
  },
  draw(ctx, w, h, now) {
    const { x, y, cs, size } = geom(w, h);
    const ink = "#1e1c19";
    ctx.fillStyle = "rgba(30,28,25,0.9)";
    ctx.beginPath();
    ctx.roundRect(x - 10 + 5, y - 10 + 6, size + 20, size + 20, 16);
    ctx.fill();
    ctx.fillStyle = "#1f6f5c";
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 10, size + 20, size + 20, 16);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    ctx.stroke();
    for (let r = 0; r < N; r++)
      for (let c = 0; c < N; c++) {
        ctx.fillStyle = (r + c) % 2 ? "#2a8069" : "#2d866e";
        ctx.fillRect(x + c * cs, y + r * cs, cs, cs);
      }
    ctx.strokeStyle = "rgba(10,40,32,0.55)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= N; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * cs, y);
      ctx.lineTo(x + i * cs, y + size);
      ctx.moveTo(x, y + i * cs);
      ctx.lineTo(x + size, y + i * cs);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(10,40,32,0.6)";
    for (const [r, c] of [
      [2, 2],
      [2, 6],
      [6, 2],
      [6, 6],
    ]) {
      ctx.beginPath();
      ctx.arc(x + c * cs, y + r * cs, cs * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    const s = kit.state;
    // Hints for the person whose turn it is.
    if (kit.humanTurn) {
      const legal = movesFor(s.b, s.turn);
      ctx.globalAlpha = 0.75 + 0.2 * Math.sin(now / 300);
      ctx.fillStyle = "rgba(242,236,223,0.35)";
      ctx.strokeStyle = PLAYERS[s.turn].color;
      ctx.lineWidth = 3;
      for (const i of legal) {
        ctx.beginPath();
        ctx.arc(x + (i & 7) * cs + cs / 2, y + (i >> 3) * cs + cs / 2, cs * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 64; i++) {
      if (s.b[i] === -1) continue;
      const cx = x + (i & 7) * cs + cs / 2;
      const cy = y + (i >> 3) * cs + cs / 2;
      let color = PLAYERS[s.b[i]].color;
      let sx = 1;
      let lift = 0;
      const f = flipAnim.get(i);
      if (f) {
        const t = (now - f.t0) / 260;
        if (t < 0) color = PLAYERS[f.from].color;
        else if (t < 1) {
          sx = Math.abs(Math.cos(t * Math.PI));
          lift = Math.sin(t * Math.PI) * cs * 0.12;
          if (t < 0.5) color = PLAYERS[f.from].color;
        } else flipAnim.delete(i);
      }
      let scale = 1;
      if (dropAnim && dropAnim.i === i) {
        const t = Math.min(1, (now - dropAnim.t0) / 220);
        scale = 0.6 + 0.4 * easeOut(t) + Math.sin(t * Math.PI) * 0.08;
      }
      const r = cs * 0.4 * scale;
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 4, r * sx, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(cx, cy - lift, r * sx, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.25 * sx, cy - lift - r * 0.3, r * 0.35 * sx, r * 0.22, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (s.last >= 0) {
      ctx.fillStyle = "#f2ecdf";
      ctx.beginPath();
      ctx.arc(x + (s.last & 7) * cs + cs / 2, y + (s.last >> 3) * cs + cs / 2, cs * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    if (keyMode && kit.humanTurn) {
      ctx.strokeStyle = "#f2c063";
      ctx.lineWidth = 3;
      ctx.strokeRect(x + (cursor & 7) * cs + 3, y + (cursor >> 3) * cs + 3, cs - 6, cs - 6);
    }
  },
});

kit.stage.canvas.addEventListener("pointerdown", (e) => {
  keyMode = false;
  const r = kit.stage.canvas.getBoundingClientRect();
  const { x, y, cs } = geom(kit.stage.w, kit.stage.h);
  const c = Math.floor((e.clientX - r.left - x) / cs);
  const rr = Math.floor((e.clientY - r.top - y) / cs);
  if (c < 0 || c >= N || rr < 0 || rr >= N) return;
  if (!kit.play(rr * 8 + c) && kit.humanTurn) knock({ freq: 200, q: 1, gain: 0.15, decay: 0.05 });
});
document.addEventListener("keydown", (e) => {
  if (!kit.humanTurn) return;
  const d = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (d !== undefined) {
    e.preventDefault();
    keyMode = true;
    const c = (cursor & 7) + (d === -1 ? -1 : d === 1 ? 1 : 0);
    const r = (cursor >> 3) + (d === -8 ? -1 : d === 8 ? 1 : 0);
    if (c >= 0 && c < N && r >= 0 && r < N) cursor = r * 8 + c;
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    if (keyMode) kit.play(cursor);
    keyMode = true;
  }
});

shell.openMenu();
