import "./four.css";
import { PLAYERS, Shell, type Side } from "../shared/shell";
import { knock, tone } from "../shared/sound";

const COLS = 7;
const ROWS = 6;
const ORDER = [3, 2, 4, 1, 5, 0, 6];

const shell = new Shell({
  id: "four",
  title: "Drop Four",
  pitch: "Drop discs into the grid. First to line up four in a row wins the game.",
  cpu: true,
  targets: [1, 3, 5],
  defaultTarget: 3,
  targetLabel: (n) => (n === 1 ? "One game" : `First to ${n}`),
  howTo: [
    "Take turns dropping a disc into any column. It falls to the lowest free spot.",
    "Connect four of your discs in a line: across, up and down, or diagonally.",
    "Tap or click a column to drop. Keyboard: <kbd>←</kbd> <kbd>→</kbd> then <kbd>Enter</kbd>, or press <kbd>1</kbd>–<kbd>7</kbd>.",
    "Players take turns going first each game.",
  ],
});

// ---------------------------------------------------------------- DOM

const root = document.createElement("div");
root.className = "four";
root.innerHTML = `
  <div class="four-status" aria-live="polite"></div>
  <div class="four-area">
    <div class="four-preview"><div class="disc ghost"></div></div>
    <div class="four-board"><div class="four-discs"></div><div class="four-frame"></div></div>
    <div class="four-cols"></div>
  </div>`;
shell.stage.appendChild(root);
const statusEl = root.querySelector<HTMLElement>(".four-status")!;
const ghost = root.querySelector<HTMLElement>(".ghost")!;
const discsEl = root.querySelector<HTMLElement>(".four-discs")!;
const frame = root.querySelector<HTMLElement>(".four-frame")!;
const colsEl = root.querySelector<HTMLElement>(".four-cols")!;
frame.innerHTML = '<div class="hole"></div>'.repeat(COLS * ROWS);
colsEl.innerHTML = Array.from({ length: COLS }, (_, c) => `<button class="col" data-c="${c}" aria-label="Column ${c + 1}"></button>`).join("");

let cs = 64;
function layout() {
  const r = shell.stage.getBoundingClientRect();
  const statusH = 44;
  cs = Math.floor(Math.min((r.width - 24) / COLS, (r.height - statusH - 28) / (ROWS + 1.15), 92));
  cs = Math.max(cs, 30);
  root.style.setProperty("--cs", cs + "px");
  for (const d of discs.values()) place(d.el, d.c, d.r);
}
new ResizeObserver(layout).observe(shell.stage);

// ---------------------------------------------------------------- state

let cells: (Side | null)[] = []; // c * ROWS + r, r = 0 is the bottom
let heights: number[] = [];
let turn: Side = 0;
let starter: Side = 0;
let hover = 3;
let busy = false; // animating or thinking
let gameOver = false;
const discs = new Map<number, { el: HTMLElement; c: number; r: number }>();
let gen = 0;

function resetBoard() {
  cells = Array(COLS * ROWS).fill(null);
  heights = Array(COLS).fill(0);
  gameOver = false;
}

function place(elm: HTMLElement, c: number, r: number) {
  elm.style.left = `${c * cs}px`;
  elm.style.top = `${(ROWS - 1 - r) * cs}px`;
}

function render() {
  const human = !shell.isCpu(turn);
  ghost.style.setProperty("--dc", PLAYERS[turn].color);
  ghost.style.transform = `translateX(${hover * cs}px)`;
  ghost.classList.toggle("hide", busy || gameOver || !shell.running || !human || heights[hover] >= ROWS);
  colsEl.classList.toggle("off", busy || gameOver || !human);
  shell.setTurn(gameOver || !shell.running ? null : turn);
  if (!shell.running) statusEl.innerHTML = "";
  else if (gameOver) statusEl.innerHTML = "&nbsp;";
  else if (shell.isCpu(turn)) statusEl.innerHTML = `<i style="--dc:${PLAYERS[turn].color}"></i>Computer is thinking…`;
  else statusEl.innerHTML = `<i style="--dc:${PLAYERS[turn].color}"></i>${shell.vsCpu ? "Your turn" : `${PLAYERS[turn].name}'s turn`}`;
}

// ---------------------------------------------------------------- rules

function winLine(c: number, r: number, p: Side, board = cells): number[] | null {
  const dirs = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  for (const [dc, dr] of dirs) {
    const line = [c * ROWS + r];
    for (const s of [1, -1]) {
      let x = c + dc * s;
      let y = r + dr * s;
      while (x >= 0 && x < COLS && y >= 0 && y < ROWS && board[x * ROWS + y] === p) {
        line.push(x * ROWS + y);
        x += dc * s;
        y += dr * s;
      }
    }
    if (line.length >= 4) return line;
  }
  return null;
}

async function drop(c: number) {
  if (busy || gameOver || !shell.running || heights[c] >= ROWS) return;
  busy = true;
  const myGen = gen;
  const p = turn;
  const r = heights[c]++;
  cells[c * ROWS + r] = p;
  const d = document.createElement("div");
  d.className = "disc";
  d.style.setProperty("--dc", PLAYERS[p].color);
  place(d, c, r);
  discsEl.appendChild(d);
  discs.set(c * ROWS + r, { el: d, c, r });
  render();
  const fall = (ROWS - r) * cs;
  const ms = 220 + (ROWS - r) * 55;
  const anim = d.animate(
    [
      { transform: `translateY(${-fall}px)`, easing: "cubic-bezier(.45,0,1,.6)" },
      { transform: "translateY(0)", offset: 0.72, easing: "ease-out" },
      { transform: `translateY(${-cs * 0.16}px)`, offset: 0.86, easing: "ease-in" },
      { transform: "translateY(0)" },
    ],
    { duration: ms },
  );
  window.setTimeout(() => knock({ freq: 700 + r * 60, q: 2.5, gain: 0.55, decay: 0.06, body: 150 }), ms * 0.72);
  await anim.finished.catch(() => {});
  if (myGen !== gen) return;
  const line = winLine(c, r, p);
  if (line) {
    gameOver = true;
    busy = false;
    for (const [k, v] of discs) v.el.classList.toggle(line.includes(k) ? "win" : "dim", true);
    render();
    const over = shell.point(p, "Four in a row");
    if (!over) window.setTimeout(() => nextGame(myGen), 1900);
    return;
  }
  if (heights.every((h) => h >= ROWS)) {
    gameOver = true;
    busy = false;
    render();
    shell.banner("Draw", "var(--ink-2)", "The grid is full");
    tone({ freq: 440, type: "triangle", gain: 0.1, decay: 0.4 });
    window.setTimeout(() => nextGame(myGen), 1900);
    return;
  }
  turn = (1 - p) as Side;
  busy = false;
  render();
  maybeCpu();
}

async function clearDiscs() {
  const all = [...discs.values()];
  discs.clear();
  await Promise.all(
    all.map((d, i) =>
      d.el
        .animate([{ transform: "translateY(0)", opacity: 1 }, { transform: `translateY(${(ROWS + 1) * cs}px)`, opacity: 0 }], {
          duration: 420,
          delay: (d.c * 25 + d.r * 15) % 260,
          easing: "cubic-bezier(.5,0,1,.5)",
          fill: "forwards",
        })
        .finished.catch(() => {})
        .then(() => d.el.remove())
        .then(() => i),
    ),
  );
}

async function nextGame(myGen: number) {
  if (myGen !== gen || !shell.running) return;
  busy = true;
  render();
  await clearDiscs();
  if (myGen !== gen) return;
  starter = (1 - starter) as Side;
  turn = starter;
  resetBoard();
  busy = false;
  render();
  maybeCpu();
}

// ---------------------------------------------------------------- computer

function evaluate(b: (Side | null)[], me: Side): number {
  const opp = 1 - me;
  let s = 0;
  for (let r = 0; r < ROWS; r++) if (b[3 * ROWS + r] === me) s += 3;
  const win = (c: number, r: number, dc: number, dr: number) => {
    let m = 0;
    let o = 0;
    for (let i = 0; i < 4; i++) {
      const v = b[(c + dc * i) * ROWS + r + dr * i];
      if (v === me) m++;
      else if (v === opp) o++;
    }
    if (m && o) return 0;
    if (m === 3) return 6;
    if (m === 2) return 2;
    if (o === 3) return -5;
    if (o === 2) return -2;
    return 0;
  };
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < ROWS; r++) {
      if (c <= COLS - 4) s += win(c, r, 1, 0);
      if (r <= ROWS - 4) s += win(c, r, 0, 1);
      if (c <= COLS - 4 && r <= ROWS - 4) s += win(c, r, 1, 1);
      if (c <= COLS - 4 && r >= 3) s += win(c, r, 1, -1);
    }
  return s;
}

function bestMove(depth: number): number {
  const b = cells.slice();
  const h = heights.slice();
  const me = turn;
  let nodes = 0;
  const wins = (c: number, p: Side) => {
    const r = h[c];
    b[c * ROWS + r] = p;
    const w = !!winLine(c, r, p, b);
    b[c * ROWS + r] = null;
    return w;
  };
  const negamax = (d: number, alpha: number, beta: number, p: Side): number => {
    nodes++;
    for (const c of ORDER) if (h[c] < ROWS && wins(c, p)) return 100000 + d;
    if (d === 0) return evaluate(b, p);
    let best = -Infinity;
    let any = false;
    for (const c of ORDER) {
      if (h[c] >= ROWS) continue;
      any = true;
      b[c * ROWS + h[c]] = p;
      h[c]++;
      const v = -negamax(d - 1, -beta, -alpha, (1 - p) as Side);
      h[c]--;
      b[c * ROWS + h[c]] = null;
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return any ? best : 0;
  };
  for (const c of ORDER) if (h[c] < ROWS && wins(c, me)) return c;
  let bestC = ORDER.find((c) => h[c] < ROWS)!;
  let bestV = -Infinity;
  const scored: [number, number][] = [];
  for (const c of ORDER) {
    if (h[c] >= ROWS) continue;
    b[c * ROWS + h[c]] = me;
    h[c]++;
    const v = -negamax(depth - 1, -Infinity, Infinity, (1 - me) as Side);
    h[c]--;
    b[c * ROWS + h[c]] = null;
    scored.push([c, v]);
    if (v > bestV) {
      bestV = v;
      bestC = c;
    }
  }
  void nodes;
  // Break ties randomly among equally good moves so games vary.
  const ties = scored.filter(([, v]) => v === bestV).map(([c]) => c);
  return ties[Math.floor(Math.random() * ties.length)] ?? bestC;
}

function maybeCpu() {
  if (!shell.running || gameOver || !shell.isCpu(turn)) return;
  busy = true;
  render();
  const myGen = gen;
  const started = performance.now();
  window.setTimeout(() => {
    if (myGen !== gen || !shell.running) return;
    const lvl = shell.settings.level;
    const legal = ORDER.filter((c) => heights[c] < ROWS);
    let c: number;
    if (lvl === 0 && Math.random() < 0.35) c = legal[Math.floor(Math.random() * legal.length)];
    else c = bestMove([2, 5, 8][lvl]);
    // Glide the ghost over to the chosen column, then drop.
    const wait = Math.max(0, 500 - (performance.now() - started));
    window.setTimeout(() => {
      if (myGen !== gen) return;
      hover = c;
      busy = false;
      ghost.classList.remove("hide");
      ghost.style.setProperty("--dc", PLAYERS[turn].color);
      ghost.style.transform = `translateX(${hover * cs}px)`;
      window.setTimeout(() => {
        if (myGen === gen) void drop(c);
      }, 280);
    }, wait);
  }, 60);
}

// ---------------------------------------------------------------- input

colsEl.addEventListener("pointermove", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".col");
  if (b && e.pointerType === "mouse") {
    hover = Number(b.dataset.c);
    render();
  }
});
colsEl.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".col");
  if (!b || shell.isCpu(turn)) return;
  hover = Number(b.dataset.c);
  void drop(hover);
});
document.addEventListener("keydown", (e) => {
  if (!shell.live || busy || gameOver || shell.isCpu(turn)) return;
  if (e.key === "ArrowLeft") hover = (hover + COLS - 1) % COLS;
  else if (e.key === "ArrowRight") hover = (hover + 1) % COLS;
  else if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
    e.preventDefault();
    void drop(hover);
    return;
  } else if (/^[1-7]$/.test(e.key)) {
    hover = Number(e.key) - 1;
    void drop(hover);
    return;
  } else return;
  e.preventDefault();
  render();
});

// ---------------------------------------------------------------- match

shell.onStart = () => {
  gen++;
  for (const d of discs.values()) d.el.remove();
  discs.clear();
  resetBoard();
  starter = shell.vsCpu ? shell.humanSide : 0;
  turn = starter;
  busy = false;
  hover = 3;
  render();
  maybeCpu();
};

resetBoard();
layout();
render();
shell.openMenu();
