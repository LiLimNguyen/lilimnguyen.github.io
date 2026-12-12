// Keyboard and touch controls for the driving games.
import { idle, type DriveInput } from "./car";

export const isTouch = matchMedia("(pointer: coarse)").matches;

export interface Pad {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  hand: boolean;
}

export class Controls {
  keys = new Set<string>();
  pad: Pad = { left: false, right: false, gas: false, brake: false, hand: false };
  /** Analog steering from the touch wheel, -1..1, or null when not touching it. */
  wheel: number | null = null;
  readonly el: HTMLElement;
  private actions = new Map<string, () => void>();

  constructor(host: HTMLElement, extra: { id: string; label: string; aria: string }[] = []) {
    this.el = document.createElement("div");
    this.el.className = "dv-touch";
    this.el.hidden = !isTouch;
    this.el.innerHTML = `
      <div class="dv-steer">
        <button class="dv-pad" data-k="left" aria-label="Steer left"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
        <button class="dv-pad" data-k="right" aria-label="Steer right"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button>
      </div>
      <div class="dv-pedals">
        ${extra.map((x) => `<button class="dv-pad dv-extra" data-a="${x.id}" aria-label="${x.aria}">${x.label}</button>`).join("")}
        <button class="dv-pad dv-hand" data-k="hand" aria-label="Handbrake">DRIFT</button>
        <button class="dv-pad dv-brake" data-k="brake" aria-label="Brake and reverse">BRAKE</button>
        <button class="dv-pad dv-gas" data-k="gas" aria-label="Accelerate">GAS</button>
      </div>`;
    host.appendChild(this.el);

    const held = new Map<number, HTMLElement>();
    const set = (b: HTMLElement, on: boolean) => {
      const k = b.dataset.k as keyof Pad | undefined;
      if (k) this.pad[k] = on;
      b.classList.toggle("down", on);
    };
    this.el.addEventListener("pointerdown", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>(".dv-pad");
      if (!b) return;
      e.preventDefault();
      if (b.dataset.a) {
        b.classList.add("down");
        setTimeout(() => b.classList.remove("down"), 140);
        this.actions.get(b.dataset.a)?.();
        return;
      }
      b.setPointerCapture?.(e.pointerId);
      held.set(e.pointerId, b);
      set(b, true);
    });
    // Sliding a thumb from one pedal to the next switches between them.
    this.el.addEventListener("pointermove", (e) => {
      const cur = held.get(e.pointerId);
      if (!cur) return;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".dv-pad");
      if (over && over !== cur && over.dataset.k && over.parentElement === cur.parentElement) {
        set(cur, false);
        set(over, true);
        held.set(e.pointerId, over);
      }
    });
    const up = (e: PointerEvent) => {
      const b = held.get(e.pointerId);
      if (b) set(b, false);
      held.delete(e.pointerId);
    };
    this.el.addEventListener("pointerup", up);
    this.el.addEventListener("pointercancel", up);
    this.el.addEventListener("contextmenu", (e) => e.preventDefault());

    addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement)?.closest?.("input, select, textarea")) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.actions.get("key:" + e.code)?.();
      this.keys.add(e.code);
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.clear());
  }

  on(action: string, fn: () => void) {
    this.actions.set(action, fn);
  }
  onKey(codes: string[], fn: () => void) {
    for (const c of codes) this.actions.set("key:" + c, fn);
  }

  clear() {
    this.keys.clear();
    for (const k of Object.keys(this.pad) as (keyof Pad)[]) this.pad[k] = false;
    this.el.querySelectorAll(".down").forEach((b) => b.classList.remove("down"));
  }

  has(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  /** Car input. WASD and the arrows both drive. */
  drive(): DriveInput {
    const inp = idle();
    const left = this.has("KeyA", "ArrowLeft") || this.pad.left;
    const right = this.has("KeyD", "ArrowRight") || this.pad.right;
    inp.steer = (right ? 1 : 0) - (left ? 1 : 0);
    inp.throttle = this.has("KeyW", "ArrowUp") || this.pad.gas ? 1 : 0;
    inp.brake = this.has("KeyS", "ArrowDown") || this.pad.brake ? 1 : 0;
    inp.handbrake = this.has("Space") || this.pad.hand;
    return inp;
  }

  /** Walking input as a screen-relative direction (x right, y forward). */
  walk() {
    let x = (this.has("KeyD", "ArrowRight") ? 1 : 0) - (this.has("KeyA", "ArrowLeft") ? 1 : 0);
    let y = (this.has("KeyW", "ArrowUp") ? 1 : 0) - (this.has("KeyS", "ArrowDown") ? 1 : 0);
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    return { x, y, run: this.has("ShiftLeft", "ShiftRight") };
  }
}
