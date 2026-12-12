import { BoardKit, wait, type Rules } from "../shared/boardkit";
import { PLAYERS, Shell, type Side } from "../shared/shell";
import { knock, tone } from "../shared/sound";

// Draughts on the dark squares of an 8x8 board. Blue starts at the bottom and moves up.
// Captures are compulsory, jumps chain, and a man reaching the far row is crowned.

type Move = { path: number[]; caps: number[] };
// Board cell: 0 empty; 1 Blue man, 2 Blue king; -1 Red man, -2 Red king.
type State = { b: Int8Array; turn: Side; quiet: number; last: Move | null };

const own = (v: number, p: Side) => (p === 0 ? v > 0 : v < 0);
const isKing = (v: number) => Math.abs(v) === 2;
const rc = (i: number) => [i >> 3, i & 7];
const at = (r: number, c: number) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1);

function dirsFor(v: number) {
  if (isKing(v)) return [-1, 1];
  return v > 0 ? [-1] : [1];
}

function jumps(b: Int8Array, from: number, v: number, p: Side, path: number[], caps: number[], out: Move[]) {
  const [r, c] = rc(from);
  let found = false;
  for (const dr of dirsFor(v))
    for (const dc of [-1, 1]) {
      const mid = at(r + dr, c + dc);
      const to = at(r + 2 * dr, c + 2 * dc);
      if (mid < 0 || to < 0 || b[to] !== 0 || b[mid] === 0 || own(b[mid], p) || caps.includes(mid)) continue;
      found = true;
      const crowned = !isKing(v) && (p === 0 ? r + 2 * dr === 0 : r + 2 * dr === 7);
      const nb = b.slice();
      nb[to] = v;
      nb[from] = 0;
      if (crowned) out.push({ path: [...path, to], caps: [...caps, mid] });
      else jumps(nb, to, v, p, [...path, to], [...caps, mid], out);
    }
  if (!found && caps.length) out.push({ path, caps });
}

function movesFor(s: State): Move[] {
  const caps: Move[] = [];
  const steps: Move[] = [];
  for (let i = 0; i < 64; i++) {
    const v = s.b[i];
    if (!v || !own(v, s.turn)) continue;
    jumps(s.b, i, v, s.turn, [i], [], caps);
    if (caps.length) continue;
    const [r, c] = rc(i);
    for (const dr of dirsFor(v))
      for (const dc of [-1, 1]) {
        const to = at(r + dr, c + dc);
        if (to >= 0 && s.b[to] === 0) steps.push({ path: [i, to], caps: [] });
      }
  }
  return caps.length ? caps : steps;
}

const rules: Rules<State, Move> = {
  start(first) {
    const b = new Int8Array(64);
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        if ((r + c) % 2 === 0) continue;
        if (r < 3) b[r * 8 + c] = -1;
        if (r > 4) b[r * 8 + c] = 1;
      }
    return { b, turn: first, quiet: 0, last: null };
  },
  turn: (s) => s.turn,
  moves: movesFor,
  apply(s, m) {
    const b = s.b.slice();
    const from = m.path[0];
    const to = m.path[m.path.length - 1];
    let v = b[from];
    b[from] = 0;
    for (const c of m.caps) b[c] = 0;
    const row = to >> 3;
    if (!isKing(v) && ((v > 0 && row === 0) || (v < 0 && row === 7))) v *= 2;
    b[to] = v;
    const quiet = m.caps.length || !isKing(s.b[from]) ? 0 : s.quiet + 1;
    return { b, turn: (1 - s.turn) as Side, quiet, last: m };
  },
  outcome(s) {
    if (!movesFor(s).length) return (1 - s.turn) as Side;
    if (s.quiet >= 50) return "draw";
    return null;
  },
  value(s, p) {
    let v = 0;
    for (let i = 0; i < 64; i++) {
      const x = s.b[i];
      if (!x) continue;
      const [r, c] = rc(i);
      let w = isKing(x) ? 175 : 100 + (x > 0 ? 7 - r : r) * 4;
      if (c >= 2 && c <= 5 && r >= 2 && r <= 5) w += 6;
      if (!isKing(x) && ((x > 0 && r === 7) || (x < 0 && r === 0))) w += 8; // home row guard
      v += (own(x, p) ? 1 : -1) * w;
    }
    return v;
  },
  order: (_s, ms) => [...ms].sort((a, b) => b.caps.length - a.caps.length),
  depth: [2, 5, 9],
  blunder: [0.3, 0.05, 0],
};

const shell = new Shell({
  id: "draughts",
  title: "Draughts",
  pitch: "Jump your rival's pieces, crown your own and leave them with no moves.",
  cpu: true,
  targets: [1, 2, 3],
  defaultTarget: 2,
  targetLabel: (n) => (n === 1 ? "One game" : `First to ${n}`),
  howTo: [
    "Pieces move one square diagonally forward onto an empty dark square.",
    "Jump over an enemy piece next to you onto the empty square behind it to capture it. If you can capture, you must, and a jump can chain into more jumps.",
    "Reach the far row and your piece is crowned: kings move and capture backwards too.",
    "You win when your rival has no pieces or no legal moves. Fifty king moves without a capture is a draw.",
    "Tap a piece, then where it should go. Keyboard: arrow keys and <kbd>Enter</kbd> to pick up and place.",
  ],
});

// ---------------------------------------------------------------- view

let sel = -1;
let cursor = 44;
let keyMode = false;
let anim: { piece: number; path: number[]; t0: number; hop: number; caps: number[]; capT: number[] } | null = null;
const HOP = 170;

function geom(w: number, h: number) {
  const size = Math.min(w - 40, h - 40, 640);
  return { x: (w - size) / 2, y: (h - size) / 2, cs: size / 8, size };
}
const destFrom = (i: number) => kit.legal().filter((m) => m.path[0] === i);
const movable = () => new Set(kit.legal().map((m) => m.path[0]));

const kit = new BoardKit<State, Move>({
  shell,
  rules,
  extraStatus(s) {
    const n = (p: Side) => s.b.reduce((k, v) => k + (v && own(v, p) ? 1 : 0), 0);
    return `<b style="color:${PLAYERS[0].color}">${n(0)}</b> · <b style="color:${PLAYERS[1].color}">${n(1)}</b>`;
  },
  winReason: (s) => (s.b.some((v) => v && own(v, s.turn)) ? "No moves left" : "Every piece taken"),
  reset() {
    sel = -1;
    anim = null;
  },
  async animate(prev, _next, m) {
    sel = -1;
    const t0 = performance.now();
    anim = { piece: prev.b[m.path[0]], path: m.path, t0, hop: HOP, caps: m.caps, capT: m.caps.map((_, k) => t0 + (k + 0.5) * HOP) };
    for (let k = 1; k < m.path.length; k++)
      window.setTimeout(() => knock({ freq: m.caps.length ? 600 : 850, q: 2, gain: 0.5, decay: 0.05, body: 140 }), k * HOP - 20);
    await wait((m.path.length - 1) * HOP + 60);
    const crowned = !isKing(prev.b[m.path[0]]) && isKing(_next.b[m.path[m.path.length - 1]]);
    if (crowned) tone({ freq: 880, type: "triangle", gain: 0.1, decay: 0.3 });
    anim = null;
  },
  draw(ctx, w, h, now) {
    const { x, y, cs, size } = geom(w, h);
    ctx.fillStyle = "#1e1c19";
    ctx.beginPath();
    ctx.roundRect(x - 12 + 5, y - 12 + 6, size + 24, size + 24, 14);
    ctx.fill();
    ctx.fillStyle = "#6b4a33";
    ctx.beginPath();
    ctx.roundRect(x - 12, y - 12, size + 24, size + 24, 14);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1e1c19";
    ctx.stroke();
    const s = kit.state;
    const mov = kit.humanTurn ? movable() : new Set<number>();
    const dests = sel >= 0 && kit.humanTurn ? destFrom(sel) : [];
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const i = r * 8 + c;
        ctx.fillStyle = (r + c) % 2 ? "#8a6a4c" : "#efe6d2";
        if (s.last && !anim && s.last.path.includes(i)) ctx.fillStyle = "#a88a52";
        ctx.fillRect(x + c * cs, y + r * cs, cs, cs);
      }
    for (const m of dests) {
      const t = m.path[m.path.length - 1];
      ctx.fillStyle = "rgba(242,192,99,0.85)";
      ctx.beginPath();
      ctx.arc(x + (t & 7) * cs + cs / 2, y + (t >> 3) * cs + cs / 2, cs * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    const piece = (cx: number, cy: number, v: number, alpha = 1, hl = false) => {
      const r = cs * 0.38;
      const col = PLAYERS[v > 0 ? 0 : 1].color;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.arc(cx + 2, cy + 5, r, 0, Math.PI * 2);
      ctx.fill();
      const layers = isKing(v) ? 2 : 1;
      for (let k = 0; k < layers; k++) {
        const yy = cy - k * cs * 0.1;
        ctx.fillStyle = "#1e1c19";
        ctx.beginPath();
        ctx.arc(cx, yy + cs * 0.05, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(cx, yy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#1e1c19";
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,0.3)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, yy, r * 0.66, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (isKing(v)) {
        const yy = cy - cs * 0.1;
        const k = r * 0.55;
        ctx.fillStyle = "#f2c063";
        ctx.strokeStyle = "#1e1c19";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - k, yy + k * 0.5);
        ctx.lineTo(cx - k, yy - k * 0.4);
        ctx.lineTo(cx - k * 0.5, yy);
        ctx.lineTo(cx, yy - k * 0.6);
        ctx.lineTo(cx + k * 0.5, yy);
        ctx.lineTo(cx + k, yy - k * 0.4);
        ctx.lineTo(cx + k, yy + k * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      if (hl) {
        ctx.strokeStyle = "#f2c063";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy - (isKing(v) ? cs * 0.1 : 0), r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    const centre = (i: number) => [x + (i & 7) * cs + cs / 2, y + (i >> 3) * cs + cs / 2];
    for (let i = 0; i < 64; i++) {
      const v = s.b[i];
      if (anim && anim.path[anim.path.length - 1] === i) continue;
      if (!v) continue;
      const [cx, cy] = centre(i);
      const pulse = mov.has(i) && sel < 0 ? 0.5 + 0.5 * Math.sin(now / 260) : 0;
      piece(cx, cy, v, 1, sel === i);
      if (pulse && !keyMode) {
        ctx.strokeStyle = `rgba(242,192,99,${0.25 + pulse * 0.4})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, cs * 0.44, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (anim) {
      // Captured pieces fade as they are jumped.
      anim.caps.forEach((c, k) => {
        const t = (now - anim!.capT[k]) / 200;
        if (t < 1) {
          const [cx, cy] = centre(c);
          const prevV = -Math.sign(anim!.piece) || 1;
          piece(cx, cy, prevV, Math.max(0, 1 - Math.max(0, t)));
        }
      });
      const tt = (now - anim.t0) / anim.hop;
      const k = Math.min(anim.path.length - 2, Math.floor(tt));
      const f = Math.min(1, tt - k);
      const [ax, ay] = centre(anim.path[k]);
      const [bx, by] = centre(anim.path[k + 1]);
      const e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
      const hop = anim.caps.length ? Math.sin(f * Math.PI) * cs * 0.35 : 0;
      piece(ax + (bx - ax) * e, ay + (by - ay) * e - hop, anim.piece);
    }
    if (keyMode && kit.humanTurn) {
      ctx.strokeStyle = "#f2c063";
      ctx.lineWidth = 3;
      ctx.strokeRect(x + (cursor & 7) * cs + 3, y + (cursor >> 3) * cs + 3, cs - 6, cs - 6);
    }
  },
});

function tapCell(i: number) {
  if (!kit.humanTurn) return;
  const v = kit.state.b[i];
  if (v && own(v, kit.turn)) {
    if (movable().has(i)) {
      sel = sel === i ? -1 : i;
      knock({ freq: 1200, q: 3, gain: 0.15, decay: 0.03 });
    } else {
      sel = -1;
      // A capture elsewhere is compulsory: show which pieces can move.
      knock({ freq: 200, q: 1, gain: 0.15, decay: 0.05 });
    }
    return;
  }
  if (sel < 0) return;
  const options = destFrom(sel).filter((m) => m.path[m.path.length - 1] === i);
  if (!options.length) {
    sel = -1;
    return;
  }
  options.sort((a, b) => b.caps.length - a.caps.length);
  kit.play(options[0], (a, b) => a === b);
}

kit.stage.canvas.addEventListener("pointerdown", (e) => {
  keyMode = false;
  const r = kit.stage.canvas.getBoundingClientRect();
  const { x, y, cs } = geom(kit.stage.w, kit.stage.h);
  const c = Math.floor((e.clientX - r.left - x) / cs);
  const rr = Math.floor((e.clientY - r.top - y) / cs);
  if (c >= 0 && c < 8 && rr >= 0 && rr < 8) tapCell(rr * 8 + c);
});
document.addEventListener("keydown", (e) => {
  if (!kit.humanTurn) return;
  const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (d) {
    e.preventDefault();
    keyMode = true;
    const i = at((cursor >> 3) + d[0], (cursor & 7) + d[1]);
    if (i >= 0) cursor = i;
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    if (keyMode) tapCell(cursor);
    keyMode = true;
  }
});

shell.openMenu();
