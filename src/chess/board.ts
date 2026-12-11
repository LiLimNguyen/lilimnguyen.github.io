import type { Color, PieceSymbol, Square } from "chess.js";

export interface BoardPiece {
  type: PieceSymbol;
  color: Color;
}
/** chess.js board(): rank 8 first, file a first. */
export type Grid = (BoardPiece | null)[][];

export interface BoardState {
  grid: Grid;
  orientation: Color;
  lastMove: { from: Square; to: Square } | null;
  check: Square | null;
  /** Side the user may move right now, or null when the board is locked. */
  movable: Color | null;
  dests: Map<Square, Square[]>;
}

export interface MoveAnim {
  from: Square;
  to: Square;
  rook?: { from: Square; to: Square };
  epCapture?: Square;
}

export interface BoardOptions {
  pieceUrl: (p: BoardPiece) => string;
  onMove: (from: Square, to: Square) => void;
  onIllegal?: () => void;
  showDests: () => boolean;
  showCoords: () => boolean;
}

const FILES = "abcdefgh";
const ANIM_MS = 170;

function toXY(sq: Square, o: Color) {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return o === "w" ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
}
function toSq(x: number, y: number, o: Color): Square {
  return (o === "w" ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1)) as Square;
}
function pieceAt(grid: Grid, sq: Square): BoardPiece | null {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]);
  return grid[8 - r][f];
}
const code = (p: BoardPiece) => p.color + p.type;

interface Drag {
  from: Square;
  el: HTMLImageElement;
  id: number;
  x0: number;
  y0: number;
  moved: boolean;
  wasSelected: boolean;
}

export class Board {
  readonly el: HTMLDivElement;
  private squaresEl: HTMLDivElement;
  private marksEl: HTMLDivElement;
  private coordsEl: HTMLDivElement;
  private piecesEl: HTMLDivElement;
  private arrowsEl: SVGSVGElement;
  private promoEl: HTMLDivElement;
  private pieces = new Map<Square, HTMLImageElement>();
  private state: BoardState | null = null;
  private orientation: Color | null = null;
  private selected: Square | null = null;
  private hover: Square | null = null;
  private drag: Drag | null = null;
  private arrow: { from: Square; to: Square } | null = null;

  constructor(host: HTMLElement, private opts: BoardOptions) {
    this.el = document.createElement("div");
    this.el.className = "cb";
    this.el.innerHTML = `<div class="cb-squares"></div><div class="cb-marks"></div><div class="cb-coords"></div><div class="cb-pieces"></div>
      <svg class="cb-arrows" viewBox="0 0 8 8" aria-hidden="true"><defs><marker id="cb-head" markerWidth="4" markerHeight="4" refX="2.05" refY="2" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L4,2 L0,4 Z" fill="currentColor"/></marker></defs><g></g></svg>
      <div class="cb-promo" hidden></div>`;
    this.squaresEl = this.el.querySelector(".cb-squares")!;
    this.marksEl = this.el.querySelector(".cb-marks")!;
    this.coordsEl = this.el.querySelector(".cb-coords")!;
    this.piecesEl = this.el.querySelector(".cb-pieces")!;
    this.arrowsEl = this.el.querySelector(".cb-arrows")!;
    this.promoEl = this.el.querySelector(".cb-promo")!;
    host.appendChild(this.el);
    this.el.addEventListener("pointerdown", this.onDown);
    this.el.addEventListener("pointermove", this.onMoveEvt);
    this.el.addEventListener("pointerup", this.onUp);
    this.el.addEventListener("pointercancel", this.onCancel);
    this.el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  /** Redraw for a new position. Pass `anim` when stepping one move forward. */
  set(state: BoardState, anim?: MoveAnim) {
    const flipped = this.orientation !== state.orientation;
    this.state = state;
    if (flipped) {
      this.orientation = state.orientation;
      this.buildSquares();
    }
    if (this.selected && (!state.movable || !state.dests.has(this.selected))) this.selected = null;
    if (this.drag) this.cancelDrag();

    const fresh = new Set<HTMLImageElement>();
    if (anim && !flipped) {
      const moving = this.pieces.get(anim.from);
      const victim = this.pieces.get(anim.to) ?? (anim.epCapture ? this.pieces.get(anim.epCapture) : undefined);
      if (victim && victim !== moving) {
        this.removePiece(victim, ANIM_MS * 0.6);
        this.pieces.delete(anim.epCapture && !this.pieces.get(anim.to) ? anim.epCapture : anim.to);
      }
      if (anim.epCapture) this.pieces.delete(anim.epCapture);
      if (moving) {
        this.pieces.delete(anim.from);
        this.pieces.set(anim.to, moving);
      }
      if (anim.rook) {
        const rook = this.pieces.get(anim.rook.from);
        if (rook) {
          this.pieces.delete(anim.rook.from);
          this.pieces.set(anim.rook.to, rook);
        }
      }
    }
    // Reconcile every square with the grid (covers promotion, jumps, flips).
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const sq = toSq(x, y, "w");
        const want = pieceAt(state.grid, sq);
        const have = this.pieces.get(sq);
        if (!want) {
          if (have) {
            this.removePiece(have, 0);
            this.pieces.delete(sq);
          }
          continue;
        }
        if (!have) {
          const img = document.createElement("img");
          img.className = "pc";
          img.draggable = false;
          img.alt = "";
          img.src = this.opts.pieceUrl(want);
          img.dataset.code = code(want);
          this.piecesEl.appendChild(img);
          this.pieces.set(sq, img);
          fresh.add(img);
        } else if (have.dataset.code !== code(want)) {
          have.src = this.opts.pieceUrl(want);
          have.dataset.code = code(want);
        }
      }
    }
    const instant = !anim || flipped;
    for (const [sq, img] of this.pieces) {
      if (instant || fresh.has(img)) img.classList.add("still");
      this.place(img, sq);
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const img of this.pieces.values()) img.classList.remove("still");
    }));
    this.drawMarks();
    this.drawArrow();
  }

  setArrow(a: { from: Square; to: Square } | null) {
    this.arrow = a;
    this.drawArrow();
  }

  deselect() {
    this.selected = null;
    this.drawMarks();
  }

  /** Show the promotion picker on `to`; resolves with the chosen piece or null. */
  pickPromotion(to: Square, color: Color): Promise<PieceSymbol | null> {
    const o = this.orientation ?? "w";
    const { x, y } = toXY(to, o);
    const down = y === 0;
    const types: PieceSymbol[] = ["q", "n", "r", "b"];
    this.promoEl.innerHTML = "";
    this.promoEl.hidden = false;
    return new Promise((resolve) => {
      const done = (v: PieceSymbol | null) => {
        this.promoEl.hidden = true;
        this.promoEl.innerHTML = "";
        resolve(v);
      };
      const shade = document.createElement("button");
      shade.className = "cb-promo-shade";
      shade.setAttribute("aria-label", "Cancel promotion");
      shade.addEventListener("click", () => done(null));
      this.promoEl.appendChild(shade);
      types.forEach((t, i) => {
        const b = document.createElement("button");
        b.className = "cb-promo-pick";
        b.style.left = `${x * 12.5}%`;
        b.style.top = `${(down ? y + i : y - i) * 12.5}%`;
        b.setAttribute("aria-label", { q: "Queen", n: "Knight", r: "Rook", b: "Bishop" }[t as "q"]);
        b.innerHTML = `<img alt="" src="${this.opts.pieceUrl({ type: t, color })}">`;
        b.addEventListener("click", () => done(t));
        this.promoEl.appendChild(b);
      });
    });
  }

  // ---------- drawing ----------

  private buildSquares() {
    const o = this.orientation!;
    let html = "";
    let coords = "";
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const sq = toSq(x, y, o);
        const light = (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 1;
        html += `<div class="sq ${light ? "l" : "d"}"></div>`;
        if (x === 0 || y === 7) {
          let c = "";
          if (x === 0) c += `<span class="rank">${sq[1]}</span>`;
          if (y === 7) c += `<span class="file">${sq[0]}</span>`;
          coords += `<div class="co ${light ? "l" : "d"}" style="left:${x * 12.5}%;top:${y * 12.5}%">${c}</div>`;
        }
      }
    }
    this.squaresEl.innerHTML = html;
    this.coordsEl.innerHTML = coords;
    this.el.classList.toggle("no-coords", !this.opts.showCoords());
  }

  refreshOptions() {
    this.el.classList.toggle("no-coords", !this.opts.showCoords());
    this.drawMarks();
  }

  private place(img: HTMLElement, sq: Square) {
    const { x, y } = toXY(sq, this.orientation ?? "w");
    img.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  private removePiece(img: HTMLElement, delay: number) {
    img.classList.add("gone");
    window.setTimeout(() => img.remove(), delay + 120);
  }

  private mark(sq: Square, cls: string) {
    const { x, y } = toXY(sq, this.orientation ?? "w");
    const light = (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 1;
    return `<div class="mk ${cls} ${light ? "l" : "d"}" style="left:${x * 12.5}%;top:${y * 12.5}%"></div>`;
  }

  private drawMarks() {
    const s = this.state;
    if (!s) return;
    let html = "";
    if (s.lastMove) html += this.mark(s.lastMove.from, "last") + this.mark(s.lastMove.to, "last");
    if (s.check) html += this.mark(s.check, "check");
    if (this.selected) {
      html += this.mark(this.selected, "sel");
      if (this.opts.showDests()) {
        for (const d of s.dests.get(this.selected) ?? []) {
          html += this.mark(d, pieceAt(s.grid, d) ? "dest cap" : "dest");
        }
      }
      if (this.hover && this.hover !== this.selected && (s.dests.get(this.selected) ?? []).includes(this.hover)) {
        html += this.mark(this.hover, "hover");
      }
    }
    this.marksEl.innerHTML = html;
  }

  private drawArrow() {
    const g = this.arrowsEl.querySelector("g")!;
    if (!this.arrow || !this.orientation) {
      g.innerHTML = "";
      return;
    }
    const a = toXY(this.arrow.from, this.orientation);
    const b = toXY(this.arrow.to, this.orientation);
    const ax = a.x + 0.5, ay = a.y + 0.5, bx = b.x + 0.5, by = b.y + 0.5;
    const len = Math.hypot(bx - ax, by - ay);
    const ex = bx - ((bx - ax) / len) * 0.32;
    const ey = by - ((by - ay) / len) * 0.32;
    g.innerHTML = `<line x1="${ax}" y1="${ay}" x2="${ex}" y2="${ey}" stroke="currentColor" stroke-width="0.17" stroke-linecap="round" marker-end="url(#cb-head)"/>`;
  }

  // ---------- input ----------

  private squareFromPoint(cx: number, cy: number): Square | null {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor(((cx - r.left) / r.width) * 8);
    const y = Math.floor(((cy - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return toSq(x, y, this.orientation ?? "w");
  }

  private canPick(sq: Square) {
    const s = this.state;
    if (!s || !s.movable) return false;
    const p = pieceAt(s.grid, sq);
    return !!p && p.color === s.movable;
  }

  private isDest(from: Square, to: Square) {
    return (this.state?.dests.get(from) ?? []).includes(to);
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.state || this.drag) return;
    if ((e.target as HTMLElement).closest(".cb-promo")) return;
    const sq = this.squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    e.preventDefault();
    if (this.selected && this.selected !== sq && this.isDest(this.selected, sq)) {
      const from = this.selected;
      this.selected = null;
      this.hover = null;
      this.opts.onMove(from, sq);
      return;
    }
    if (this.canPick(sq)) {
      const el = this.pieces.get(sq);
      const wasSelected = this.selected === sq;
      this.selected = sq;
      this.drawMarks();
      if (el) {
        this.drag = { from: sq, el, id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, wasSelected };
        try {
          this.el.setPointerCapture(e.pointerId);
        } catch {
          /* pointer already released */
        }
      }
      return;
    }
    if (this.selected) {
      if (this.state.movable && pieceAt(this.state.grid, sq)?.color !== this.state.movable) this.opts.onIllegal?.();
      this.selected = null;
      this.drawMarks();
    }
  };

  private onMoveEvt = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
    d.moved = true;
    const r = this.el.getBoundingClientRect();
    const size = r.width / 8;
    d.el.classList.add("dragging");
    const px = e.clientX - r.left - size / 2;
    const py = e.clientY - r.top - size / 2;
    d.el.style.transform = `translate(${(px / size) * 100}%, ${(py / size) * 100}%) scale(1.12)`;
    const over = this.squareFromPoint(e.clientX, e.clientY);
    if (over !== this.hover) {
      this.hover = over;
      this.drawMarks();
    }
  };

  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    const target = this.squareFromPoint(e.clientX, e.clientY);
    d.el.classList.remove("dragging");
    this.hover = null;
    if (d.moved) {
      if (target && target !== d.from && this.isDest(d.from, target)) {
        d.el.classList.add("still");
        this.place(d.el, target);
        this.selected = null;
        this.drawMarks();
        this.opts.onMove(d.from, target);
        return;
      }
      if (target && target !== d.from) this.opts.onIllegal?.();
      this.place(d.el, d.from);
      if (target !== d.from) this.selected = null;
      this.drawMarks();
      return;
    }
    if (d.wasSelected) {
      this.selected = null;
      this.drawMarks();
    }
  };

  private onCancel = (e: PointerEvent) => {
    if (this.drag && e.pointerId === this.drag.id) this.cancelDrag();
  };

  private cancelDrag() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    d.el.classList.remove("dragging");
    this.place(d.el, d.from);
    this.hover = null;
    this.drawMarks();
  }
}
