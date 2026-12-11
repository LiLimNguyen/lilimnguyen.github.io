import "@fontsource/oswald/latin-600.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "../shared/base.css";
import "./chess.css";

import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";
import { Board, type BoardPiece, type BoardState, type MoveAnim } from "./board";
import { Engine, LEVELS, type Level } from "./engine";
import { pieceSrc } from "./pieces";
import { registerOfflineApp } from "../shared/offline-app";
import { chord, knock, setSoundEnabled, tone, unlockAudio } from "../shared/sound";

// ---------------------------------------------------------------- types

type Mode = "cpu" | "local";
type ColorPref = "w" | "b" | "r";
type Reason = "checkmate" | "stalemate" | "repetition" | "insufficient" | "fifty" | "agreement" | "resign" | "time";

interface TimeControl {
  id: string;
  label: string;
  base: number; // seconds
  inc: number; // seconds
}
interface Result {
  winner: Color | null;
  reason: Reason;
}
interface Settings {
  board: string;
  sound: boolean;
  dests: boolean;
  coords: boolean;
}
interface Game {
  mode: Mode;
  levelId: number;
  colorPref: ColorPref;
  user: Color; // cpu mode: the human's side
  autoflip: boolean;
  tc: string;
  moves: string[]; // UCI
  clock: { w: number; b: number } | null; // ms remaining
  result: Result | null;
}

const TCS: TimeControl[] = [
  { id: "none", label: "No clock", base: 0, inc: 0 },
  { id: "1+0", label: "1 min", base: 60, inc: 0 },
  { id: "3+2", label: "3 | 2", base: 180, inc: 2 },
  { id: "5+0", label: "5 min", base: 300, inc: 0 },
  { id: "10+0", label: "10 min", base: 600, inc: 0 },
  { id: "15+10", label: "15 | 10", base: 900, inc: 10 },
  { id: "30+0", label: "30 min", base: 1800, inc: 0 },
];
const THEMES = [
  { id: "slate", name: "Slate", l: "#e9e3d3", d: "#7a93a6" },
  { id: "walnut", name: "Walnut", l: "#eed8b6", d: "#a97a54" },
  { id: "moss", name: "Moss", l: "#ebecd0", d: "#6f8f5a" },
  { id: "coral", name: "Coral", l: "#f2e1d3", d: "#c9826b" },
  { id: "ink", name: "Ink", l: "#dcdcdc", d: "#5e6470" },
];
const BOT_LOOK: Record<number, { piece: PieceSymbol; bg: string; rating: string }> = {
  1: { piece: "p", bg: "#9fd3a8", rating: "~250" },
  2: { piece: "p", bg: "#f2c063", rating: "~600" },
  3: { piece: "n", bg: "#8fc1e3", rating: "~900" },
  4: { piece: "b", bg: "#e89a7c", rating: "1400" },
  5: { piece: "n", bg: "#b7a3e0", rating: "1700" },
  6: { piece: "r", bg: "#7fc6b4", rating: "2000" },
  7: { piece: "q", bg: "#e3828f", rating: "2400" },
  8: { piece: "k", bg: "#3a3631", rating: "3000+" },
};
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START_COUNT: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const SETTINGS_KEY = "gameroom.chess.settings";
const GAME_KEY = "gameroom.chess.game";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const other = (c: Color): Color => (c === "w" ? "b" : "w");
const colorName = (c: Color) => (c === "w" ? "White" : "Black");
const pieceUrl = (p: BoardPiece) => pieceSrc(`${p.color}${p.type.toUpperCase()}`);
const levelById = (id: number): Level => LEVELS.find((l) => l.id === id) ?? LEVELS[2];
const tcById = (id: string): TimeControl => TCS.find((t) => t.id === id) ?? TCS[0];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- settings

function loadSettings(): Settings {
  const d: Settings = { board: "slate", sound: true, dests: true, coords: true };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") };
  } catch {
    return d;
  }
}
const settings = loadSettings();
function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage full or blocked */
  }
}
function applySettings() {
  document.documentElement.dataset.board = settings.board;
  setSoundEnabled(settings.sound);
}
applySettings();

// ---------------------------------------------------------------- sounds

const sfx = {
  move: () => knock({ freq: 950, q: 3, gain: 0.55, decay: 0.05, body: 190 }),
  capture: () => {
    knock({ freq: 1600, q: 2.2, gain: 0.75, decay: 0.07, body: 150 });
    knock({ freq: 700, q: 3, gain: 0.35, decay: 0.05, delay: 0.035 });
  },
  castle: () => {
    knock({ freq: 950, q: 3, gain: 0.5, decay: 0.05, body: 190 });
    knock({ freq: 820, q: 3, gain: 0.45, decay: 0.05, body: 170, delay: 0.09 });
  },
  check: () => tone({ freq: 880, type: "triangle", gain: 0.12, decay: 0.22, delay: 0.03 }),
  promote: () => chord([523, 659, 784], { gap: 0.06, gain: 0.1, decay: 0.3 }),
  illegal: () => tone({ freq: 150, type: "square", gain: 0.04, decay: 0.12 }),
  start: () => chord([392, 523, 659], { gap: 0.07, gain: 0.09, decay: 0.35 }),
  win: () => chord([523, 659, 784, 1047], { gap: 0.1, gain: 0.12, decay: 0.6 }),
  loss: () => chord([440, 370, 294], { gap: 0.14, gain: 0.1, decay: 0.55 }),
  draw: () => chord([440, 554], { gap: 0.12, gain: 0.1, decay: 0.5 }),
  tick: () => tone({ freq: 1250, type: "sine", gain: 0.05, decay: 0.05 }),
};
function soundFor(m: Move, after: Chess) {
  if (after.isCheckmate()) return; // the game-over sound covers it
  if (m.promotion) sfx.promote();
  else if (m.flags.includes("k") || m.flags.includes("q")) sfx.castle();
  else if (m.captured) sfx.capture();
  else sfx.move();
  if (after.inCheck()) sfx.check();
}

// ---------------------------------------------------------------- state

let game: Game = newGameState("cpu", 3, "w", false, "none");
let chess = new Chess(); // live position
let history: Move[] = []; // verbose moves played
let fens: string[] = [chess.fen()]; // fens[i] = position after i plies
let ply = 0; // ply shown on the board
let flipped = false;
let hint: { from: Square; to: Square } | null = null;
let thinking = false;
let clockStart = 0; // performance.now() when the running clock last started
let lastTickSecond = -1;
let searchToken = 0;
let autoSide: Color = "w"; // local autoflip: the side the board currently faces

// Online the engine is a plain file next to the page. The offline (double-click)
// build carries it inside the page instead, because browsers refuse to start a
// worker from a file on disk.
const engine = new Engine(
  import.meta.env.MODE === "offline" ? import("./offline-engine").then((m) => m.engineWorkerUrl()) : "engine/stockfish-19-lite-single.js",
);

function newGameState(mode: Mode, levelId: number, colorPref: ColorPref, autoflip: boolean, tc: string): Game {
  const user: Color = colorPref === "r" ? (Math.random() < 0.5 ? "w" : "b") : colorPref;
  const t = tcById(tc);
  return {
    mode,
    levelId,
    colorPref,
    user,
    autoflip,
    tc,
    moves: [],
    clock: t.base ? { w: t.base * 1000, b: t.base * 1000 } : null,
    result: null,
  };
}

function saveGame() {
  try {
    localStorage.setItem(GAME_KEY, JSON.stringify(game));
  } catch {
    /* ignore */
  }
}

function rebuild() {
  chess = new Chess();
  history = [];
  fens = [chess.fen()];
  for (const u of game.moves) {
    const m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    history.push(m);
    fens.push(chess.fen());
  }
  ply = history.length;
  autoSide = chess.turn();
}

const isOver = () => !!game.result;
const live = () => ply === history.length;
const turn = () => chess.turn();
const botTurn = () => game.mode === "cpu" && !isOver() && turn() !== game.user;
const level = () => levelById(game.levelId);
const clocksRunning = () => !!game.clock && !isOver() && history.length > 0;

function orientation(): Color {
  let base: Color = "w";
  if (game.mode === "cpu") base = game.user;
  else if (game.autoflip) base = autoSide;
  return flipped ? other(base) : base;
}

// ---------------------------------------------------------------- board

const board = new Board($("board-host"), {
  pieceUrl,
  onMove: (from, to) => void userMove(from, to),
  onIllegal: () => sfx.illegal(),
  showDests: () => settings.dests,
  showCoords: () => settings.coords,
});

function positionAt(i: number) {
  return i === history.length ? chess : new Chess(fens[i]);
}

function kingSquare(c: Chess, color: Color): Square | null {
  const grid = c.board();
  for (const row of grid) for (const p of row) if (p && p.type === "k" && p.color === color) return p.square;
  return null;
}

function boardState(): BoardState {
  const pos = positionAt(ply);
  const movable: Color | null =
    live() && !isOver() && !thinking && (game.mode === "local" || turn() === game.user) ? turn() : null;
  const dests = new Map<Square, Square[]>();
  if (movable) {
    for (const m of chess.moves({ verbose: true })) {
      const list = dests.get(m.from) ?? [];
      if (!list.includes(m.to)) list.push(m.to);
      dests.set(m.from, list);
    }
  }
  const last = ply > 0 ? history[ply - 1] : null;
  return {
    grid: pos.board(),
    orientation: orientation(),
    lastMove: last ? { from: last.from, to: last.to } : null,
    check: pos.inCheck() ? kingSquare(pos, pos.turn()) : null,
    movable,
    dests,
  };
}

function animFor(m: Move, reverse = false): MoveAnim {
  const a: MoveAnim = reverse ? { from: m.to, to: m.from } : { from: m.from, to: m.to };
  if (m.flags.includes("k") || m.flags.includes("q")) {
    const r = m.color === "w" ? "1" : "8";
    const rf = (m.flags.includes("k") ? "h" : "a") + r;
    const rt = (m.flags.includes("k") ? "f" : "d") + r;
    a.rook = reverse ? { from: rt as Square, to: rf as Square } : { from: rf as Square, to: rt as Square };
  }
  if (!reverse && m.flags.includes("e")) a.epCapture = (m.to[0] + m.from[1]) as Square;
  return a;
}

function redraw(anim?: MoveAnim) {
  board.set(boardState(), anim);
  board.setArrow(live() ? hint : null);
  renderPlayers();
  renderStatus();
  renderMoves();
  renderButtons();
  $("review").hidden = live() || isOver();
}

// ---------------------------------------------------------------- moving

async function userMove(from: Square, to: Square) {
  unlockAudio();
  if (!live() || isOver() || thinking) return;
  const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return;
  let promotion: PieceSymbol | undefined;
  if (legal.some((m) => m.promotion)) {
    const pick = await board.pickPromotion(to, turn());
    if (!pick) {
      redraw();
      return;
    }
    promotion = pick;
  }
  play(`${from}${to}${promotion ?? ""}`, true);
}

function play(uci: string, byUser: boolean) {
  const mover = turn();
  const wasRunning = clocksRunning();
  const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  // Clocks: charge the mover for time spent, then add the increment.
  if (game.clock) {
    if (wasRunning) {
      game.clock[mover] -= performance.now() - clockStart;
      game.clock[mover] += tcById(game.tc).inc * 1000;
    }
    clockStart = performance.now();
  }
  history.push(m);
  fens.push(chess.fen());
  game.moves.push(m.from + m.to + (m.promotion ?? ""));
  ply = history.length;
  hint = null;
  checkEnd();
  // A dragged piece is already sitting on its target, so the slide is a no-op for it.
  redraw(animFor(m));
  soundFor(m, chess);
  saveGame();
  if (isOver()) finish();
  else if (botTurn()) void botMove();
  else if (game.mode === "local" && game.autoflip && byUser) {
    const side = turn();
    window.setTimeout(() => {
      if (turn() === side && autoSide !== side) {
        autoSide = side;
        redraw();
      }
    }, 420);
  }
}

function checkEnd() {
  if (chess.isCheckmate()) game.result = { winner: other(turn()), reason: "checkmate" };
  else if (chess.isStalemate()) game.result = { winner: null, reason: "stalemate" };
  else if (chess.isInsufficientMaterial()) game.result = { winner: null, reason: "insufficient" };
  else if (chess.isThreefoldRepetition()) game.result = { winner: null, reason: "repetition" };
  else if (chess.isDrawByFiftyMoves()) game.result = { winner: null, reason: "fifty" };
}

async function botMove() {
  const token = ++searchToken;
  thinking = true;
  redraw();
  const lv = level();
  const started = performance.now();
  let movetime = lv.movetime;
  if (game.clock) movetime = Math.max(60, Math.min(movetime, game.clock[turn()] / 30));
  const res = await engine.search(chess.fen(), lv, { movetime });
  if (token !== searchToken) return;
  let best = res?.best ?? null;
  if (!best) best = fallbackMove();
  // Give weaker bots a human-ish pause so replies don't feel instant.
  const minDelay = 380 + (lv.id <= 3 ? 250 + Math.random() * 450 : Math.random() * 200);
  const spent = performance.now() - started;
  if (spent < minDelay) await sleep(minDelay - spent);
  if (token !== searchToken) return;
  thinking = false;
  if (!best || isOver()) {
    redraw();
    return;
  }
  play(best, false);
}

function fallbackMove(): string | null {
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return null;
  const caps = moves.filter((m) => m.captured);
  const pool = caps.length && Math.random() < 0.7 ? caps : moves;
  const m = pool[Math.floor(Math.random() * pool.length)];
  return m.from + m.to + (m.promotion ?? "");
}

function cancelThinking() {
  searchToken++;
  thinking = false;
  engine.stop();
}

// ---------------------------------------------------------------- game end

function finish() {
  cancelThinking();
  stopClockLoop();
  saveGame();
  redraw();
  const r = game.result!;
  if (r.winner === null) sfx.draw();
  else if (game.mode === "cpu" && r.winner !== game.user) sfx.loss();
  else sfx.win();
  window.setTimeout(showOver, r.reason === "checkmate" ? 650 : 250);
}

const REASON_TEXT: Record<Reason, string> = {
  checkmate: "by checkmate",
  stalemate: "by stalemate",
  repetition: "by threefold repetition",
  insufficient: "by insufficient material",
  fifty: "by the 50-move rule",
  agreement: "by agreement",
  resign: "by resignation",
  time: "on time",
};

function resultTitle(r: Result): string {
  if (r.winner === null) return "Draw";
  if (game.mode === "cpu") return r.winner === game.user ? "You won!" : `${level().name} won`;
  return `${colorName(r.winner)} wins`;
}
function resultReason(r: Result): string {
  if (r.reason === "resign") {
    const loser = colorName(other(r.winner!));
    if (game.mode === "cpu") return r.winner === game.user ? `${level().name} resigned` : "You resigned";
    return `${loser} resigned`;
  }
  if (r.reason === "time" && r.winner === null) return "Time ran out, but there was no way to checkmate";
  return REASON_TEXT[r.reason];
}
const scoreText = (r: Result) => (r.winner === null ? "½–½" : r.winner === "w" ? "1–0" : "0–1");

function showOver() {
  const r = game.result;
  if (!r) return;
  const badge = $("over-badge");
  const outcome = r.winner === null ? "draw" : game.mode === "cpu" && r.winner !== game.user ? "loss" : "win";
  badge.className = `over-badge ${outcome}`;
  const king: BoardPiece = { type: "k", color: r.winner ?? "w" };
  badge.innerHTML = `<img alt="" src="${pieceUrl(king)}">`;
  $("over-title").textContent = resultTitle(r);
  $("over-reason").textContent = resultReason(r);
  openDialog("over");
}

// ---------------------------------------------------------------- clocks

let clockTimer = 0;
function startClockLoop() {
  if (clockTimer) return;
  clockTimer = window.setInterval(tickClock, 100);
}
function stopClockLoop() {
  if (clockTimer) window.clearInterval(clockTimer);
  clockTimer = 0;
}
function remaining(c: Color): number {
  if (!game.clock) return 0;
  let t = game.clock[c];
  if (clocksRunning() && turn() === c) t -= performance.now() - clockStart;
  return Math.max(0, t);
}
function tickClock() {
  if (!game.clock || isOver()) return;
  renderClocks();
  if (!clocksRunning()) return;
  const c = turn();
  const left = remaining(c);
  const sec = Math.ceil(left / 1000);
  const mine = game.mode === "local" || c === game.user;
  if (mine && sec <= 10 && sec !== lastTickSecond && left > 0) {
    lastTickSecond = sec;
    sfx.tick();
  }
  if (left <= 0) {
    game.clock[c] = 0;
    const winner = other(c);
    game.result = { winner: hasMatingMaterial(winner) ? winner : null, reason: "time" };
    finish();
  }
}
function hasMatingMaterial(c: Color): boolean {
  const pieces = chess.board().flat().filter((p) => p && p.color === c && p.type !== "k");
  if (pieces.length === 0) return false;
  if (pieces.length === 1 && (pieces[0]!.type === "n" || pieces[0]!.type === "b")) return false;
  return true;
}
function fmtClock(ms: number): string {
  if (ms < 10000) {
    const s = Math.floor(ms / 1000);
    const t = Math.floor((ms % 1000) / 100);
    return `0:0${s}.${t}`;
  }
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
function renderClocks() {
  for (const c of ["w", "b"] as Color[]) {
    const el = document.querySelector<HTMLElement>(`.clock[data-c="${c}"]`);
    if (!el || !game.clock) continue;
    const left = remaining(c);
    el.textContent = fmtClock(left);
    el.classList.toggle("on", clocksRunning() && turn() === c);
    el.classList.toggle("low", left < 20000);
    el.classList.toggle("flag", isOver() && game.result?.reason === "time" && left <= 0);
  }
}

// ---------------------------------------------------------------- rendering

const USER_SVG = `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2"/><path d="M3.5 21c.8-4.6 4.2-7 8.5-7s7.7 2.4 8.5 7z"/></svg>`;

function avatarHtml(c: Color): string {
  if (game.mode === "cpu" && c !== game.user) {
    const look = BOT_LOOK[game.levelId];
    return `<div class="avatar" style="background:${look.bg}"><img alt="" src="${pieceUrl({ type: look.piece, color: game.levelId === 8 ? "w" : "b" })}"></div>`;
  }
  if (game.mode === "cpu") return `<div class="avatar you">${USER_SVG}</div>`;
  return `<div class="avatar" style="background:${c === "w" ? "#f4efe4" : "#2b2824"}"><img alt="" src="${pieceUrl({ type: "k", color: c })}"></div>`;
}

function nameHtml(c: Color): string {
  if (game.mode === "cpu" && c !== game.user) {
    const dots = thinking ? `<span class="thinking" aria-label="thinking"><i></i><i></i><i></i></span>` : "";
    return `${level().name}<small>${BOT_LOOK[game.levelId].rating}</small>${dots}`;
  }
  if (game.mode === "cpu") return `You<small>${colorName(c)}</small>`;
  return colorName(c);
}

function takenHtml(c: Color): string {
  // Pieces `c` has captured = opponent pieces missing from the shown position.
  const pos = positionAt(ply);
  const count: Record<Color, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  const mat = { w: 0, b: 0 };
  for (const p of pos.board().flat()) {
    if (!p) continue;
    count[p.color][p.type]++;
    mat[p.color] += VALUE[p.type];
  }
  const opp = other(c);
  let html = "";
  for (const t of ["p", "n", "b", "r", "q"] as PieceSymbol[]) {
    const missing = Math.max(0, START_COUNT[t] - count[opp][t]);
    if (!missing) continue;
    html += `<span class="grp">${`<img alt="" src="${pieceUrl({ type: t, color: opp })}">`.repeat(missing)}</span>`;
  }
  const adv = mat[c] - mat[opp];
  if (adv > 0) html += `<span class="adv">+${adv}</span>`;
  return html;
}

function renderPlayers() {
  const o = orientation();
  const slots: [HTMLElement, Color][] = [
    [$("p-top"), other(o)],
    [$("p-bottom"), o],
  ];
  for (const [el, c] of slots) {
    el.innerHTML = `${avatarHtml(c)}<div class="who"><span class="name">${nameHtml(c)}</span><span class="taken">${takenHtml(c)}</span></div>${
      game.clock ? `<div class="clock" data-c="${c}"></div>` : ""
    }`;
  }
  renderClocks();
}

function renderStatus() {
  let big = "";
  let small = "";
  let alert = false;
  const r = game.result;
  if (r) {
    big = resultTitle(r);
    small = `${resultReason(r)[0].toUpperCase()}${resultReason(r).slice(1)} · ${scoreText(r)}`;
  } else if (game.mode === "cpu") {
    if (thinking || turn() !== game.user) {
      big = `${level().name} is thinking…`;
      small = chess.inCheck() ? "You gave check" : `Playing ${colorName(other(game.user))}`;
    } else {
      big = chess.inCheck() ? "Check! Your move" : "Your move";
      alert = chess.inCheck();
      small = history.length ? `Move ${Math.floor(history.length / 2) + 1}` : "Drag or tap a piece to move";
    }
  } else {
    big = chess.inCheck() ? `Check! ${colorName(turn())} to move` : `${colorName(turn())} to move`;
    alert = chess.inCheck();
    small = history.length ? `Move ${Math.floor(history.length / 2) + 1} · two players` : "Two players on one device";
  }
  if (!live()) small = `Viewing move ${ply} of ${history.length}`;
  $("status").innerHTML = `<span class="big${alert ? " alert" : ""}">${big}</span><span class="small">${small}</span>`;
}

let renderedMoves = -1;
let renderedPly = -1;
let renderedResult = "";
function renderMoves() {
  const resultKey = game.result ? scoreText(game.result) : "";
  if (renderedMoves === history.length && renderedPly === ply && renderedResult === resultKey) return;
  renderedMoves = history.length;
  renderedPly = ply;
  renderedResult = resultKey;
  const ol = $("moves");
  if (!history.length) {
    ol.innerHTML = `<li><span class="empty">${isOver() ? "No moves played" : "Moves will appear here"}</span></li>`;
    return;
  }
  let html = "";
  for (let i = 0; i < history.length; i += 2) {
    const a = history[i];
    const b = history[i + 1];
    const btn = (m: Move, n: number) => `<button class="mv${ply === n ? " cur" : ""}" data-ply="${n}">${m.san}</button>`;
    html += `<li><span class="no">${i / 2 + 1}.</span>${btn(a, i + 1)}${b ? btn(b, i + 2) : "<span></span>"}</li>`;
  }
  if (game.result) html += `<li><span class="result">${scoreText(game.result)}</span></li>`;
  ol.innerHTML = html;
  const cur = ol.querySelector<HTMLElement>(".mv.cur");
  const wrap = ol.parentElement!;
  const target = cur ?? (live() ? ol.lastElementChild : null);
  if (target instanceof HTMLElement) {
    const wr = wrap.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    if (wrap.scrollWidth > wrap.clientWidth + 2) wrap.scrollLeft += tr.left - wr.left - wr.width / 2 + tr.width / 2;
    else if (tr.top < wr.top || tr.bottom > wr.bottom) wrap.scrollTop += tr.top - wr.top - wr.height / 2;
  }
  if (!cur && live()) {
    wrap.scrollTop = wrap.scrollHeight;
    wrap.scrollLeft = wrap.scrollWidth;
  }
}

function renderButtons() {
  ($("nav-first") as HTMLButtonElement).disabled = ply === 0;
  ($("nav-prev") as HTMLButtonElement).disabled = ply === 0;
  ($("nav-next") as HTMLButtonElement).disabled = live();
  ($("nav-last") as HTMLButtonElement).disabled = live();
  ($("btn-undo") as HTMLButtonElement).disabled = !canUndo();
  const hintBtn = $("btn-hint") as HTMLButtonElement;
  hintBtn.disabled = isOver() || !live() || thinking || botTurn();
  hintBtn.classList.toggle("on", !!hint);
  ($("btn-resign") as HTMLButtonElement).disabled = isOver() || (game.mode === "cpu" && history.length < 1);
  ($("btn-draw") as HTMLButtonElement).disabled = isOver() || history.length < 2;
  $("btn-draw").hidden = false;
}

// ---------------------------------------------------------------- actions

function canUndo(): boolean {
  if (!history.length) return false;
  if (game.result && (game.result.reason === "time" || game.result.reason === "resign" || game.result.reason === "agreement")) return false;
  if (game.mode === "cpu") {
    // Need at least one of the user's own moves to take back.
    return history.some((m) => m.color === game.user);
  }
  return true;
}

function undo() {
  if (!canUndo()) return;
  cancelThinking();
  let n = 1;
  if (game.mode === "cpu") {
    // Back to the user's turn: drop the bot reply (if any) and the user's move.
    n = turn() === game.user ? 2 : 1;
    if (n === 2 && history.length < 2) n = history.length;
  }
  game.moves.splice(game.moves.length - n, n);
  game.result = null;
  rebuild();
  hint = null;
  if (game.clock) clockStart = performance.now();
  if (game.clock) startClockLoop();
  closeDialog("over");
  saveGame();
  redraw();
  sfx.move();
  if (botTurn()) void botMove();
}

let hintToken = 0;
async function showHint() {
  if (hint) {
    hint = null;
    redraw();
    return;
  }
  if (isOver() || !live() || thinking || botTurn()) return;
  const token = ++hintToken;
  const fenAt = chess.fen();
  const btn = $("btn-hint") as HTMLButtonElement;
  btn.classList.add("on");
  const res = await engine.search(fenAt, null, { movetime: 700 });
  if (token !== hintToken || chess.fen() !== fenAt) return;
  const best = res ? res.best : engine.failed ? fallbackMove() : null;
  if (!best) {
    redraw();
    return;
  }
  hint = { from: best.slice(0, 2) as Square, to: best.slice(2, 4) as Square };
  redraw();
}

function goto(n: number) {
  n = Math.max(0, Math.min(history.length, n));
  if (n === ply) return;
  const prev = ply;
  ply = n;
  let anim: MoveAnim | undefined;
  if (n === prev + 1) anim = animFor(history[prev]);
  else if (n === prev - 1) anim = animFor(history[n], true);
  board.deselect();
  redraw(anim);
  if (n === prev + 1) soundFor(history[prev], positionAt(n));
  else sfx.move();
}

/** Two taps to confirm destructive buttons. */
const armed = new Map<HTMLElement, number>();
function confirmTap(btn: HTMLElement, label: string, action: () => void) {
  const span = btn.querySelector("span")!;
  if (armed.has(btn)) {
    window.clearTimeout(armed.get(btn));
    armed.delete(btn);
    btn.classList.remove("confirm");
    span.textContent = label;
    action();
    return;
  }
  btn.classList.add("confirm");
  span.textContent = "Sure?";
  armed.set(
    btn,
    window.setTimeout(() => {
      armed.delete(btn);
      btn.classList.remove("confirm");
      span.textContent = label;
    }, 3000),
  );
}

function resign() {
  if (isOver()) return;
  const loser = game.mode === "cpu" ? game.user : turn();
  game.result = { winner: other(loser), reason: "resign" };
  finish();
}

async function offerDraw() {
  if (isOver()) return;
  if (game.mode === "local") {
    game.result = { winner: null, reason: "agreement" };
    finish();
    return;
  }
  // The bot accepts only when it is not ahead and the game has gone on a while.
  const bot = other(game.user);
  if (history.length < 20) {
    toast(`${level().name} wants to keep playing.`);
    return;
  }
  const wasThinking = thinking;
  if (wasThinking) return;
  const fenAt = chess.fen();
  const res = await engine.search(fenAt, null, { movetime: 400 });
  if (chess.fen() !== fenAt || isOver()) return;
  let botScore = 0;
  if (res?.mate != null) botScore = res.mate > 0 ? 10000 : -10000;
  else if (res?.cp != null) botScore = res.cp;
  if (turn() !== bot) botScore = -botScore;
  if (botScore <= 25) {
    game.result = { winner: null, reason: "agreement" };
    finish();
  } else {
    toast(`${level().name} declines the draw.`);
  }
}

let toastTimer = 0;
function toast(text: string) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = text;
  document.body.appendChild(el);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.add("out");
    window.setTimeout(() => el.remove(), 320);
  }, 2200);
}

// ---------------------------------------------------------------- starting games

function startGame(g: Game) {
  cancelThinking();
  hintToken++;
  game = g;
  rebuild();
  flipped = false;
  hint = null;
  lastTickSecond = -1;
  renderedMoves = -1;
  engine.newGame();
  clockStart = performance.now();
  if (game.clock && !isOver()) startClockLoop();
  else stopClockLoop();
  saveGame();
  closeDialog("setup");
  closeDialog("over");
  redraw();
  if (botTurn()) void botMove();
}

function loadSavedGame(): Game | null {
  try {
    const g = JSON.parse(localStorage.getItem(GAME_KEY) ?? "null") as Game | null;
    if (!g || !Array.isArray(g.moves)) return null;
    // Validate by replaying.
    const c = new Chess();
    for (const u of g.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return g;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- dialogs

let openId: string | null = null;
let lastFocus: HTMLElement | null = null;
function openDialog(id: string) {
  if (openId && openId !== id) closeDialog(openId);
  lastFocus = document.activeElement as HTMLElement | null;
  $(id).hidden = false;
  openId = id;
  // Focus the card (not a button) so keyboard users start inside the dialog
  // without a focus ring flashing on the first button.
  const card = $(id).querySelector<HTMLElement>(".card")!;
  card.tabIndex = -1;
  card.focus({ preventScroll: true });
}
function closeDialog(id: string) {
  if ($(id).hidden) return;
  $(id).hidden = true;
  if (openId === id) openId = null;
  lastFocus?.focus?.({ preventScroll: true });
}
for (const id of ["setup", "over", "settings"]) {
  $(id).addEventListener("pointerdown", (e) => {
    if (e.target === $(id) && (id !== "setup" || canResume())) closeDialog(id);
  });
}

// Setup dialog state.
const draft = { mode: "cpu" as Mode, levelId: 3, colorPref: "w" as ColorPref, tc: "none", autoflip: false };

function canResume() {
  return history.length > 0 && !isOver();
}

function renderSetup() {
  $("resume").hidden = !canResume();
  for (const b of $("mode-seg").querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.mode === draft.mode));
  $("cpu-opts").hidden = draft.mode !== "cpu";
  $("local-opts").hidden = draft.mode !== "local";
  ($("opt-autoflip") as HTMLInputElement).checked = draft.autoflip;
  for (const b of $("color-seg").querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.color === draft.colorPref));
  for (const b of $("bots").querySelectorAll<HTMLButtonElement>(".bot")) b.setAttribute("aria-pressed", String(Number(b.dataset.id) === draft.levelId));
  const blurb = $("bots").parentElement!.querySelector(".bot-blurb");
  if (blurb) blurb.textContent = `${levelById(draft.levelId).name}: ${levelById(draft.levelId).blurb}`;
  for (const b of $("tc-seg").querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.tc === draft.tc));
}

function buildSetup() {
  $("bots").innerHTML = LEVELS.map((l) => {
    const look = BOT_LOOK[l.id];
    return `<button class="bot" data-id="${l.id}" aria-pressed="false" title="${l.blurb}">
      <div class="avatar" style="background:${look.bg}"><img alt="" src="${pieceUrl({ type: look.piece, color: l.id === 8 ? "w" : "b" })}"></div>
      <b>${l.name}</b><span>${look.rating}</span></button>`;
  }).join("");
  const blurb = document.createElement("p");
  blurb.className = "bot-blurb";
  $("bots").after(blurb);
  $("tc-seg").innerHTML = TCS.map((t) => `<button data-tc="${t.id}" aria-pressed="false">${t.label}</button>`).join("");

  $("mode-seg").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (b?.dataset.mode) draft.mode = b.dataset.mode as Mode;
    renderSetup();
  });
  $("color-seg").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (b?.dataset.color) draft.colorPref = b.dataset.color as ColorPref;
    renderSetup();
  });
  $("bots").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".bot");
    if (b) draft.levelId = Number(b.dataset.id);
    renderSetup();
  });
  $("tc-seg").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (b?.dataset.tc) draft.tc = b.dataset.tc;
    renderSetup();
  });
  $("opt-autoflip").addEventListener("change", (e) => {
    draft.autoflip = (e.target as HTMLInputElement).checked;
  });
  $("btn-start").addEventListener("click", () => {
    unlockAudio();
    startGame(newGameState(draft.mode, draft.levelId, draft.colorPref, draft.autoflip, draft.tc));
    sfx.start();
  });
  $("btn-resume").addEventListener("click", () => closeDialog("setup"));
}

function openSetup() {
  draft.mode = game.mode;
  draft.levelId = game.levelId;
  draft.colorPref = game.colorPref;
  draft.tc = game.tc;
  draft.autoflip = game.autoflip;
  renderSetup();
  openDialog("setup");
}

function buildSettings() {
  $("themes").innerHTML = THEMES.map(
    (t) => `<button class="theme" data-theme="${t.id}" aria-pressed="false"><i style="background:conic-gradient(${t.d} 0 25%, ${t.l} 0 50%, ${t.d} 0 75%, ${t.l} 0)"></i>${t.name}</button>`,
  ).join("");
  $("themes").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".theme");
    if (!b) return;
    settings.board = b.dataset.theme!;
    saveSettings();
    applySettings();
    renderSettings();
  });
  const bind = (id: string, key: "sound" | "dests" | "coords") => {
    $(id).addEventListener("change", (e) => {
      settings[key] = (e.target as HTMLInputElement).checked;
      saveSettings();
      applySettings();
      board.refreshOptions();
      if (key === "sound" && settings.sound) sfx.move();
    });
  };
  bind("opt-sound", "sound");
  bind("opt-dests", "dests");
  bind("opt-coords", "coords");
  $("btn-settings-done").addEventListener("click", () => closeDialog("settings"));
}
function renderSettings() {
  for (const b of $("themes").querySelectorAll<HTMLButtonElement>(".theme")) b.setAttribute("aria-pressed", String(b.dataset.theme === settings.board));
  ($("opt-sound") as HTMLInputElement).checked = settings.sound;
  ($("opt-dests") as HTMLInputElement).checked = settings.dests;
  ($("opt-coords") as HTMLInputElement).checked = settings.coords;
}

// ---------------------------------------------------------------- wiring

buildSetup();
buildSettings();

$("btn-new").addEventListener("click", openSetup);
$("btn-new-top").addEventListener("click", openSetup);
$("btn-settings").addEventListener("click", () => {
  renderSettings();
  openDialog("settings");
});
$("btn-undo").addEventListener("click", undo);
$("btn-hint").addEventListener("click", () => void showHint());
$("btn-flip").addEventListener("click", () => {
  flipped = !flipped;
  redraw();
});
$("btn-resign").addEventListener("click", () => confirmTap($("btn-resign"), "Resign", resign));
$("btn-draw").addEventListener("click", () => confirmTap($("btn-draw"), "Draw", () => void offerDraw()));
$("nav-first").addEventListener("click", () => goto(0));
$("nav-prev").addEventListener("click", () => goto(ply - 1));
$("nav-next").addEventListener("click", () => goto(ply + 1));
$("nav-last").addEventListener("click", () => goto(history.length));
$("btn-live").addEventListener("click", () => goto(history.length));
$("moves").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".mv");
  if (b) goto(Number(b.dataset.ply));
});
$("btn-rematch").addEventListener("click", () => {
  unlockAudio();
  startGame(newGameState(game.mode, game.levelId, game.colorPref, game.autoflip, game.tc));
  sfx.start();
});
$("btn-over-new").addEventListener("click", () => {
  closeDialog("over");
  openSetup();
});
$("btn-review").addEventListener("click", () => closeDialog("over"));

document.addEventListener("pointerdown", unlockAudio, { capture: true });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openId) {
    if (openId !== "setup" || canResume()) closeDialog(openId);
    return;
  }
  if (openId || e.metaKey || e.altKey) return;
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (e.ctrlKey && e.key.toLowerCase() === "z") {
    e.preventDefault();
    undo();
    return;
  }
  if (e.ctrlKey) return;
  switch (e.key) {
    case "ArrowLeft":
      e.preventDefault();
      goto(ply - 1);
      break;
    case "ArrowRight":
      e.preventDefault();
      goto(ply + 1);
      break;
    case "ArrowUp":
    case "Home":
      e.preventDefault();
      goto(0);
      break;
    case "ArrowDown":
    case "End":
      e.preventDefault();
      goto(history.length);
      break;
    case "f":
      flipped = !flipped;
      redraw();
      break;
    case "h":
      void showHint();
      break;
    case "n":
      openSetup();
      break;
  }
});
// Swipe left/right on the move strip area is handled by native scrolling;
// keep the clocks honest when the tab comes back.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) renderClocks();
});

// ---------------------------------------------------------------- boot

const saved = loadSavedGame();
if (saved && saved.moves.length && !saved.result) {
  startGame(saved);
} else {
  // Show a fresh board behind the setup dialog; nobody moves until Start.
  const prefs = saved ?? game;
  startGame({ ...newGameState(prefs.mode, prefs.levelId, "w", prefs.autoflip, prefs.tc), colorPref: prefs.colorPref });
  openSetup();
}

registerOfflineApp("../sw.js");
