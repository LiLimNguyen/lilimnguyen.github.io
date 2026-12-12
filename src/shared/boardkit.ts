// Shared machinery for the turn-based board games: whose turn it is, the
// computer opponent, the status line, scoring a game and starting the next one.
// A game supplies its rules (pure functions on an immutable state) and draws
// the board itself on the canvas this kit provides.
import "./boardkit.css";
import { PLAYERS, Shell, Stage2D, loop, type Side } from "./shell";
import { tone } from "./sound";

export type Outcome = Side | "draw" | null;

export interface Rules<S, M> {
  start(first: Side): S;
  /** Whose move it is. Games with extra turns simply keep the same side. */
  turn(s: S): Side;
  moves(s: S): M[];
  apply(s: S, m: M): S;
  /** null while the game goes on. */
  outcome(s: S): Outcome;
  /** Heuristic value of s for side p (higher is better for p). */
  value(s: S, p: Side): number;
  /** Search depth for Easy, Normal and Hard. */
  depth: [number, number, number];
  /** Chance the computer plays a random move, per level. */
  blunder?: [number, number, number];
  /** A game can replace the search with its own player. */
  choose?(s: S, level: number): M;
  /** Best moves first: makes the search much faster. */
  order?(s: S, moves: M[]): M[];
}

export interface KitOptions<S, M> {
  shell: Shell;
  rules: Rules<S, M>;
  /** Draw everything; called every frame. */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void;
  /** Called after a move is applied: run its animation, resolve when done. */
  animate?(prev: S, next: S, m: M): Promise<void> | void;
  /** Called when a new game begins (fresh board). */
  reset?(): void;
  /** Text under the win banner, e.g. "Most discs". */
  winReason?(s: S, winner: Side): string;
  /** Status line override, e.g. "Blue: 23 · Red: 18". */
  extraStatus?(s: S): string;
  /** Pause before the next game starts, ms. */
  nextDelay?: number;
}

export class BoardKit<S, M> {
  state: S;
  readonly stage: Stage2D;
  /** True while an animation runs or the computer thinks: ignore input. */
  busy = false;
  over = false;
  private starter: Side = 0;
  private gen = 0;
  private statusEl: HTMLElement;
  private o: KitOptions<S, M>;

  constructor(o: KitOptions<S, M>) {
    this.o = o;
    const root = document.createElement("div");
    root.className = "bk";
    root.innerHTML = `<div class="bk-status" aria-live="polite"></div><div class="bk-host"></div>`;
    o.shell.stage.appendChild(root);
    this.statusEl = root.querySelector(".bk-status")!;
    this.stage = new Stage2D(root.querySelector(".bk-host")!);
    this.state = o.rules.start(0);
    o.shell.onStart = () => {
      this.gen++;
      this.starter = o.shell.vsCpu ? o.shell.humanSide : 0;
      this.newGame();
    };
    loop(() => {
      if (!this.stage.w) return;
      this.stage.begin();
      this.stage.ctx.clearRect(0, 0, this.stage.w, this.stage.h);
      o.draw(this.stage.ctx, this.stage.w, this.stage.h, performance.now());
    });
    this.render();
    // Automated checks drive the game through this (only with #debug in the address).
    if (location.hash === "#debug") (window as unknown as { __kit: unknown }).__kit = this;
  }

  get shell() {
    return this.o.shell;
  }
  get turn(): Side {
    return this.o.rules.turn(this.state);
  }
  /** May the person at the screen move right now? */
  get humanTurn() {
    return this.shell.live && !this.busy && !this.over && !this.shell.isCpu(this.turn);
  }
  legal(): M[] {
    return this.o.rules.moves(this.state);
  }

  /** A person plays m (if it is their turn and m is legal). */
  play(m: M, same: (a: M, b: M) => boolean = (a, b) => JSON.stringify(a) === JSON.stringify(b)) {
    if (!this.humanTurn) return false;
    const found = this.legal().find((x) => same(x, m));
    if (found === undefined) return false;
    void this.commit(found);
    return true;
  }

  render() {
    const sh = this.shell;
    sh.setTurn(this.over || !sh.running ? null : this.turn);
    if (!sh.running && !sh.matchOver) {
      this.statusEl.innerHTML = "";
      return;
    }
    const p = this.turn;
    const extra = this.o.extraStatus ? `<span class="bk-extra">${this.o.extraStatus(this.state)}</span>` : "";
    let who: string;
    if (this.over || !sh.running) who = "";
    else if (sh.isCpu(p)) who = "Computer is thinking…";
    else who = sh.vsCpu ? "Your turn" : `${PLAYERS[p].name}'s turn`;
    this.statusEl.innerHTML = (who ? `<span class="bk-who"><i style="--dc:${PLAYERS[p].color}"></i>${who}</span>` : "") + extra;
  }

  private newGame() {
    this.state = this.o.rules.start(this.starter);
    this.over = false;
    this.busy = false;
    this.o.reset?.();
    this.render();
    this.maybeCpu();
  }

  private async commit(m: M) {
    const myGen = this.gen;
    const prev = this.state;
    this.state = this.o.rules.apply(prev, m);
    this.busy = true;
    this.render();
    await this.o.animate?.(prev, this.state, m);
    if (myGen !== this.gen) return;
    this.busy = false;
    const out = this.o.rules.outcome(this.state);
    if (out !== null) {
      this.over = true;
      this.render();
      let matchOver = false;
      if (out === "draw") {
        this.shell.banner("Draw", "var(--ink-2)", "Nobody wins this one");
        tone({ freq: 440, type: "triangle", gain: 0.1, decay: 0.4 });
      } else matchOver = this.shell.point(out, this.o.winReason?.(this.state, out));
      if (!matchOver)
        window.setTimeout(() => {
          if (myGen !== this.gen || !this.shell.running) return;
          this.starter = (1 - this.starter) as Side;
          this.newGame();
        }, this.o.nextDelay ?? 2200);
      return;
    }
    this.render();
    this.maybeCpu();
  }

  private maybeCpu() {
    const sh = this.shell;
    if (!sh.running || this.over || !sh.isCpu(this.turn)) return;
    const myGen = this.gen;
    this.busy = true;
    this.render();
    const started = performance.now();
    // Let the "thinking" line paint before searching.
    window.setTimeout(() => {
      if (myGen !== this.gen || !sh.running) return;
      const wait = () => {
        if (myGen !== this.gen) return;
        if (sh.paused) return void window.setTimeout(wait, 200);
        const m = this.think();
        const spent = performance.now() - started;
        window.setTimeout(() => {
          if (myGen !== this.gen) return;
          if (sh.paused) return void window.setTimeout(() => void this.commit(m), 300);
          void this.commit(m);
        }, Math.max(0, 520 - spent));
      };
      wait();
    }, 60);
  }

  private think(): M {
    const r = this.o.rules;
    const lvl = this.shell.settings.level;
    const s = this.state;
    if (r.choose) return r.choose(s, lvl);
    const moves = r.moves(s);
    if (moves.length === 1) return moves[0];
    if (Math.random() < (r.blunder ?? [0.3, 0.08, 0])[lvl]) return moves[Math.floor(Math.random() * moves.length)];
    return search(r, s, r.depth[lvl], [250, 600, 1100][lvl]);
  }
}

/** Iterative-deepening minimax with alpha-beta, stopping at a time budget. */
export function search<S, M>(r: Rules<S, M>, root: S, maxDepth: number, budgetMs: number): M {
  const me = r.turn(root);
  const deadline = performance.now() + budgetMs;
  let nodes = 0;
  let timeUp = false;
  const order = (s: S, ms: M[]) => (r.order ? r.order(s, ms) : ms);

  const mm = (s: S, depth: number, a: number, b: number): number => {
    if ((++nodes & 1023) === 0 && performance.now() > deadline) timeUp = true;
    if (timeUp) return 0;
    const out = r.outcome(s);
    if (out !== null) return out === "draw" ? 0 : out === me ? 1e6 + depth : -1e6 - depth;
    if (depth === 0) return r.value(s, me);
    const maxing = r.turn(s) === me;
    let best = maxing ? -Infinity : Infinity;
    for (const m of order(s, r.moves(s))) {
      const v = mm(r.apply(s, m), depth - 1, a, b);
      if (maxing) {
        if (v > best) best = v;
        if (best > a) a = best;
      } else {
        if (v < best) best = v;
        if (best < b) b = best;
      }
      if (a >= b) break;
    }
    return best;
  };

  let moves = order(root, r.moves(root));
  let bestMove = moves[0];
  for (let d = 1; d <= maxDepth; d++) {
    let bestV = -Infinity;
    let candidate = bestMove;
    const scored: [M, number][] = [];
    for (const m of moves) {
      const v = mm(r.apply(root, m), d - 1, bestV, Infinity) + Math.random() * 0.01;
      if (timeUp) break;
      scored.push([m, v]);
      if (v > bestV) {
        bestV = v;
        candidate = m;
      }
    }
    if (timeUp && d > 1) break;
    bestMove = candidate;
    // Search the best moves first next round.
    moves = [...scored.sort((x, y) => y[1] - x[1]).map((x) => x[0]), ...moves.filter((m) => !scored.some((x) => x[0] === m))];
    if (timeUp || bestV >= 1e6) break;
  }
  return bestMove;
}

/** Ease-out over ms, resolving when done; returns a progress getter. */
export function tween(ms: number): { p: () => number; done: Promise<void> } {
  const t0 = performance.now();
  const p = () => Math.min(1, (performance.now() - t0) / ms);
  return { p, done: new Promise((res) => window.setTimeout(res, ms)) };
}
export const wait = (ms: number) => new Promise<void>((res) => window.setTimeout(res, ms));
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
