// On-screen controls for two players sharing one touch screen: each player
// owns half of the screen. A finger anywhere in your half becomes a floating
// joystick; your round action button sits in your half's corner.

import type { Side } from "./shell";

export interface Stick {
  x: number; // -1..1
  y: number;
  active: boolean;
  ox: number; // joystick centre, screen px
  oy: number;
  px: number; // finger, screen px
  py: number;
}

export interface PadsOptions {
  /** Which half belongs to whom: "v" = top/bottom (Blue bottom), "h" = left/right (Blue left). */
  split: () => "v" | "h";
  /** Sides that take touch input (the computer's side does not). */
  human: (p: Side) => boolean;
  /** Called when a player presses their action button. */
  onAction: (p: Side) => void;
  actionLabel: string;
}

export class TouchPads {
  sticks: [Stick, Stick] = [this.blank(), this.blank()];
  /** Show on-screen controls (true once the screen is touched). */
  visible = false;
  private owners = new Map<number, { side: Side; kind: "stick" | "button" }>();
  private pressed: [number, number] = [0, 0];
  private w = 0;
  private h = 0;

  constructor(
    private el: HTMLElement,
    private o: PadsOptions,
  ) {
    el.addEventListener("pointerdown", this.down);
    el.addEventListener("pointermove", this.move);
    el.addEventListener("pointerup", this.up);
    el.addEventListener("pointercancel", this.up);
  }

  private blank(): Stick {
    return { x: 0, y: 0, active: false, ox: 0, oy: 0, px: 0, py: 0 };
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  /** Radius of the action button and its centre for a side. */
  button(p: Side) {
    const r = Math.max(34, Math.min(52, Math.min(this.w, this.h) * 0.085));
    const m = r + 18;
    if (this.o.split() === "v") {
      if (!this.o.human(1) || p === 0) return { x: this.w - m, y: this.h - m, r };
      return { x: m, y: m, r };
    }
    if (!this.o.human(1) || p === 0) return { x: m, y: this.h - m, r };
    return { x: this.w - m, y: this.h - m, r };
  }

  private sideAt(x: number, y: number): Side {
    if (!this.o.human(1)) return 0;
    if (!this.o.human(0)) return 1;
    if (this.o.split() === "v") return y > this.h / 2 ? 0 : 1;
    return x < this.w / 2 ? 0 : 1;
  }

  private local(e: PointerEvent) {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return; // desktop uses the keyboard
    this.visible = true;
    const { x, y } = this.local(e);
    const side = this.sideAt(x, y);
    if (!this.o.human(side)) return;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const b = this.button(side);
    if (Math.hypot(x - b.x, y - b.y) < b.r * 1.35) {
      this.owners.set(e.pointerId, { side, kind: "button" });
      this.pressed[side] = performance.now();
      this.o.onAction(side);
      return;
    }
    const s = this.sticks[side];
    if (s.active) return; // one stick finger per player
    this.owners.set(e.pointerId, { side, kind: "stick" });
    Object.assign(s, { active: true, ox: x, oy: y, px: x, py: y, x: 0, y: 0 });
  };

  private move = (e: PointerEvent) => {
    const o = this.owners.get(e.pointerId);
    if (!o || o.kind !== "stick") return;
    const { x, y } = this.local(e);
    const s = this.sticks[o.side];
    const R = this.radius();
    let dx = x - s.ox;
    let dy = y - s.oy;
    const d = Math.hypot(dx, dy);
    // Let the base trail the finger so the stick never "runs out".
    if (d > R) {
      s.ox = x - (dx / d) * R;
      s.oy = y - (dy / d) * R;
      dx = x - s.ox;
      dy = y - s.oy;
    }
    s.px = x;
    s.py = y;
    const m = Math.hypot(dx, dy) / R;
    const dead = 0.12;
    if (m < dead) {
      s.x = s.y = 0;
    } else {
      const k = Math.min(1, (m - dead) / (1 - dead)) / (m || 1);
      s.x = (dx / R) * k;
      s.y = (dy / R) * k;
    }
  };

  private up = (e: PointerEvent) => {
    const o = this.owners.get(e.pointerId);
    if (!o) return;
    this.owners.delete(e.pointerId);
    if (o.kind === "stick") Object.assign(this.sticks[o.side], this.blank());
  };

  reset() {
    this.owners.clear();
    this.sticks = [this.blank(), this.blank()];
  }

  radius() {
    return Math.max(40, Math.min(70, Math.min(this.w, this.h) * 0.11));
  }

  draw(ctx: CanvasRenderingContext2D, colors: readonly string[], ready: (p: Side) => number) {
    if (!this.visible) return;
    const R = this.radius();
    for (const p of [0, 1] as Side[]) {
      if (!this.o.human(p)) continue;
      const s = this.sticks[p];
      if (s.active) {
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = colors[p];
        ctx.beginPath();
        ctx.arc(s.ox, s.oy, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(s.ox + s.x * R, s.oy + s.y * R, R * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      const b = this.button(p);
      const k = ready(p); // 0..1 cooldown progress
      const held = performance.now() - this.pressed[p] < 120;
      ctx.globalAlpha = k >= 1 ? 0.9 : 0.45;
      ctx.fillStyle = colors[p];
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (held ? 0.9 : 1), 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(30,28,25,0.85)";
      ctx.stroke();
      if (k < 1) {
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#fff";
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r - 6, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      // Red sits across the table in portrait: turn their label to face them.
      if (p === 1 && this.o.split() === "v" && this.o.human(0)) ctx.rotate(Math.PI);
      ctx.fillStyle = "#fff";
      ctx.font = `700 ${Math.round(b.r * 0.36)}px Oswald, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.o.actionLabel, 0, 1);
      ctx.restore();
    }
  }
}
