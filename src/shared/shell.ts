// The frame every two-player game shares: top bar with the score, the start
// menu (mode, difficulty, match length, how to play), pause, round banners and
// the match-over card. Games own only their stage and their rules.

import "@fontsource/oswald/latin-600.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./base.css";
import "./shell.css";
import { chord, setSoundEnabled, soundEnabled, tone, unlockAudio } from "./sound";
import { registerOfflineApp } from "./offline-app";

// Every two-player game page lives one folder down from the site root.
registerOfflineApp("../sw.js");

/** Link back to the game list: a folder online, a file in the offline copy. */
const HOME_HREF = import.meta.env.MODE === "offline" ? "index.html" : "../";

export type Mode = "2p" | "cpu";
export type Side = 0 | 1;

export const PLAYERS = [
  { name: "Blue", color: "#2f6fd0", light: "#dce7fb" },
  { name: "Red", color: "#d9472b", light: "#fbe0d9" },
] as const;

export interface ShellOptions {
  id: string;
  title: string;
  pitch: string;
  howTo: string[];
  cpu?: boolean;
  targets: number[];
  defaultTarget: number;
  targetLabel?: (n: number) => string;
  /** In vs-computer mode, which side the human plays. Default 0 (Blue). */
  humanSide?: Side;
}

export interface MatchSettings {
  mode: Mode;
  level: number; // 0 easy, 1 normal, 2 hard
  target: number;
}

const LEVELS = ["Easy", "Normal", "Hard"];
const SOUND_KEY = "gameroom.sound";

const ICONS = {
  back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`,
  help: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>`,
};

const el = <T extends HTMLElement = HTMLElement>(html: string): T => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
};

export class Shell {
  readonly stage: HTMLElement;
  readonly opts: ShellOptions;
  settings: MatchSettings;
  score: [number, number] = [0, 0];
  paused = false;
  /** True between Start and the end of the match. */
  running = false;
  matchOver = false;

  /** Called when a new match starts (from the menu or Rematch). */
  onStart: (s: MatchSettings) => void = () => {};
  /** Called when the game is paused or resumed. */
  onPause: (paused: boolean) => void = () => {};

  private bar: HTMLElement;
  private chips: HTMLElement[] = [];
  private dialogs: Record<string, HTMLElement> = {};
  private openId: string | null = null;
  private bannerEl: HTMLElement;
  private bannerTimer = 0;

  constructor(opts: ShellOptions) {
    this.opts = opts;
    this.settings = this.loadPrefs();
    try {
      const s = localStorage.getItem(SOUND_KEY);
      if (s !== null) setSoundEnabled(s === "1");
    } catch {
      /* ignore */
    }
    document.body.classList.add("duel-page");

    this.bar = el(`<header class="site-bar duel-bar">
      <a class="back-link" href="${HOME_HREF}" aria-label="All games">${ICONS.back}<span>Games</span></a>
      <span class="brand">${opts.title}</span>
      <div class="scoreboard" aria-live="polite"></div>
      <button class="icon-btn" data-act="sound" aria-label="Sound"></button>
      <button class="icon-btn" data-act="pause" aria-label="Pause">${ICONS.pause}</button>
    </header>`);
    document.body.appendChild(this.bar);
    const sb = this.bar.querySelector(".scoreboard")!;
    for (const i of [0, 1] as Side[]) {
      const chip = el(`<div class="chip" style="--pc:${PLAYERS[i].color}"><i></i><span class="nm"></span><b>0</b></div>`);
      sb.appendChild(chip);
      this.chips.push(chip);
    }
    sb.insertBefore(el(`<span class="dash">–</span>`), this.chips[1]);

    this.stage = el(`<main class="duel-stage"></main>`);
    document.body.appendChild(this.stage);
    this.bannerEl = el(`<div class="banner" hidden></div>`);
    this.stage.appendChild(this.bannerEl);

    this.buildMenu();
    this.buildPause();
    this.buildOver();
    this.renderSound();
    this.renderChips();

    this.bar.querySelector('[data-act="pause"]')!.addEventListener("click", () => this.pause());
    this.bar.querySelector('[data-act="sound"]')!.addEventListener("click", () => {
      setSoundEnabled(!soundEnabled());
      try {
        localStorage.setItem(SOUND_KEY, soundEnabled() ? "1" : "0");
      } catch {
        /* ignore */
      }
      this.renderSound();
      if (soundEnabled()) tone({ freq: 660, type: "triangle", gain: 0.1, decay: 0.15 });
    });
    document.addEventListener("pointerdown", unlockAudio, { capture: true });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || (e.key.toLowerCase() === "p" && !this.openId)) {
        if (this.openId === "pause") this.resume();
        else if (!this.openId) this.pause();
        else if (this.openId === "menu" && this.running) this.closeDialog();
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.pause();
    });
  }

  // ------------------------------------------------------------ public API

  get vsCpu() {
    return this.settings.mode === "cpu";
  }
  get humanSide(): Side {
    return this.opts.humanSide ?? 0;
  }
  /** Display name for a side ("Blue", "You", "Computer"). */
  name(p: Side): string {
    if (!this.vsCpu) return PLAYERS[p].name;
    return p === this.humanSide ? "You" : "Computer";
  }
  isCpu(p: Side) {
    return this.vsCpu && p !== this.humanSide;
  }
  /** Is gameplay live (not paused, no dialog, match running)? */
  get live() {
    return this.running && !this.paused && !this.openId;
  }

  openMenu() {
    this.renderMenu();
    this.openDialog("menu");
  }

  /** Award a point. Returns true when this point ends the match. */
  point(p: Side, sub?: string): boolean {
    this.score[p]++;
    this.renderChips();
    const chip = this.chips[p];
    chip.classList.remove("bump");
    void chip.offsetWidth;
    chip.classList.add("bump");
    const over = this.score[p] >= this.settings.target;
    if (over) {
      this.running = false;
      this.matchOver = true;
      window.setTimeout(() => this.showOver(p), 1100);
      this.banner(this.vsCpu ? (this.isCpu(p) ? "Computer wins" : "You win!") : `${PLAYERS[p].name} wins!`, PLAYERS[p].color, sub);
    } else {
      this.banner(this.vsCpu ? (this.isCpu(p) ? "Computer scores" : "Point to you") : `Point ${PLAYERS[p].name}`, PLAYERS[p].color, sub);
      chord(this.isCpu(p) ? [392, 330] : [523, 659], { gap: 0.08, gain: 0.08, decay: 0.3 });
    }
    return over;
  }

  /** Show a big transient message over the stage. */
  banner(text: string, color = "var(--ink)", sub?: string, ms = 1400) {
    window.clearTimeout(this.bannerTimer);
    this.bannerEl.hidden = false;
    this.bannerEl.innerHTML = `<b style="--bc:${color}">${text}</b>${sub ? `<span>${sub}</span>` : ""}`;
    this.bannerEl.classList.remove("show");
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add("show");
    this.bannerTimer = window.setTimeout(() => {
      this.bannerEl.hidden = true;
    }, ms);
  }
  hideBanner() {
    window.clearTimeout(this.bannerTimer);
    this.bannerEl.hidden = true;
  }

  /** Highlight whose turn it is (turn-based games), or null for none. */
  setTurn(p: Side | null) {
    this.chips.forEach((c, i) => c.classList.toggle("turn", p === i));
  }

  pause() {
    if (!this.running || this.paused || this.openId) return;
    this.paused = true;
    this.onPause(true);
    this.openDialog("pause");
  }
  resume() {
    if (!this.paused) return;
    this.closeDialog();
    this.paused = false;
    this.onPause(false);
  }

  // ------------------------------------------------------------ internals

  private start() {
    unlockAudio();
    this.savePrefs();
    this.score = [0, 0];
    this.running = true;
    this.matchOver = false;
    this.paused = false;
    this.hideBanner();
    this.closeDialog();
    this.renderChips();
    chord([392, 523, 659], { gap: 0.07, gain: 0.09, decay: 0.35 });
    this.onStart(this.settings);
  }

  private loadPrefs(): MatchSettings {
    const d: MatchSettings = { mode: this.opts.cpu ? "cpu" : "2p", level: 1, target: this.opts.defaultTarget };
    try {
      const s = JSON.parse(localStorage.getItem(`gameroom.${this.opts.id}.prefs`) ?? "{}");
      const m = { ...d, ...s } as MatchSettings;
      if (!this.opts.cpu) m.mode = "2p";
      if (!this.opts.targets.includes(m.target)) m.target = d.target;
      return m;
    } catch {
      return d;
    }
  }
  private savePrefs() {
    try {
      localStorage.setItem(`gameroom.${this.opts.id}.prefs`, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  private renderChips() {
    this.chips.forEach((c, i) => {
      c.querySelector(".nm")!.textContent = this.name(i as Side);
      c.querySelector("b")!.textContent = String(this.score[i]);
    });
  }
  private renderSound() {
    const b = this.bar.querySelector('[data-act="sound"]')!;
    b.innerHTML = soundEnabled() ? ICONS.soundOn : ICONS.soundOff;
    b.setAttribute("aria-label", soundEnabled() ? "Mute sound" : "Turn sound on");
  }

  private dialog(id: string, inner: string): HTMLElement {
    const d = el(`<div class="dialog" hidden><div class="card duel-card" role="dialog" aria-modal="true" tabindex="-1">${inner}</div></div>`);
    document.body.appendChild(d);
    this.dialogs[id] = d;
    return d;
  }
  private openDialog(id: string) {
    if (this.openId) this.dialogs[this.openId].hidden = true;
    this.openId = id;
    this.dialogs[id].hidden = false;
    this.dialogs[id].querySelector<HTMLElement>(".card")!.focus({ preventScroll: true });
  }
  private closeDialog() {
    if (this.openId) this.dialogs[this.openId].hidden = true;
    this.openId = null;
  }

  private buildMenu() {
    const o = this.opts;
    const label = o.targetLabel ?? ((n: number) => `First to ${n}`);
    const d = this.dialog(
      "menu",
      `<h2>${o.title}</h2><p class="sub">${o.pitch}</p>
      ${o.cpu ? `<div class="seg" data-k="mode"><button data-v="cpu">Vs computer</button><button data-v="2p">Two players</button></div>` : ""}
      ${o.cpu ? `<div class="lvl"><span class="field-label">Difficulty</span><div class="seg" data-k="level">${LEVELS.map((l, i) => `<button data-v="${i}">${l}</button>`).join("")}</div></div>` : ""}
      <span class="field-label">Match</span>
      <div class="seg" data-k="target">${o.targets.map((t) => `<button data-v="${t}">${label(t)}</button>`).join("")}</div>
      <details class="howto"><summary>${ICONS.help}<span>How to play</span></summary><ul>${o.howTo.map((h) => `<li>${h}</li>`).join("")}</ul></details>
      <button class="btn primary big start">Start</button>`,
    );
    d.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".seg button");
      if (!b) return;
      const k = b.parentElement!.dataset.k as keyof MatchSettings;
      const v = b.dataset.v!;
      if (k === "mode") this.settings.mode = v as Mode;
      else this.settings[k] = Number(v);
      this.renderMenu();
      this.renderChips();
    });
    d.querySelector(".start")!.addEventListener("click", () => this.start());
    d.addEventListener("pointerdown", (e) => {
      if (e.target === d && this.running) {
        this.closeDialog();
        if (this.paused) this.resume();
      }
    });
  }
  private renderMenu() {
    const d = this.dialogs.menu;
    for (const seg of d.querySelectorAll<HTMLElement>(".seg")) {
      const k = seg.dataset.k as keyof MatchSettings;
      for (const b of seg.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(String(this.settings[k]) === b.dataset.v));
    }
    const lvl = d.querySelector<HTMLElement>(".lvl");
    if (lvl) lvl.hidden = this.settings.mode !== "cpu";
    const det = d.querySelector("details")!;
    // Open the rules the first time someone visits.
    try {
      if (!localStorage.getItem(`gameroom.${this.opts.id}.seen`)) {
        det.open = true;
        localStorage.setItem(`gameroom.${this.opts.id}.seen`, "1");
      }
    } catch {
      /* ignore */
    }
  }

  private buildPause() {
    const d = this.dialog(
      "pause",
      `<h2>Paused</h2><p class="sub">Take a breather.</p>
      <div class="stack"><button class="btn primary big" data-a="resume">Resume</button>
      <button class="btn" data-a="restart">Restart match</button>
      <button class="btn" data-a="menu">Change settings</button></div>`,
    );
    d.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
      if (a === "resume") this.resume();
      if (a === "restart") this.start();
      if (a === "menu") this.openMenu();
    });
    d.addEventListener("pointerdown", (e) => {
      if (e.target === d) this.resume();
    });
  }

  private buildOver() {
    const d = this.dialog(
      "over",
      `<div class="over-badge"></div><h2 class="over-title"></h2><p class="sub over-score"></p>
      <div class="stack"><button class="btn primary big" data-a="rematch">Rematch</button>
      <button class="btn" data-a="menu">Change settings</button>
      <a class="btn" href="${HOME_HREF}">All games</a></div>`,
    );
    d.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
      if (a === "rematch") this.start();
      if (a === "menu") this.openMenu();
    });
  }
  private showOver(p: Side) {
    const d = this.dialogs.over;
    const badge = d.querySelector<HTMLElement>(".over-badge")!;
    badge.style.background = PLAYERS[p].color;
    badge.textContent = this.score[p] + "–" + this.score[p === 0 ? 1 : 0];
    d.querySelector(".over-title")!.textContent = this.vsCpu ? (this.isCpu(p) ? "The computer wins" : "You win!") : `${PLAYERS[p].name} wins!`;
    d.querySelector(".over-score")!.textContent = this.vsCpu
      ? this.isCpu(p)
        ? "So close. Run it back?"
        : `Beat the computer on ${LEVELS[this.settings.level]}.`
      : `${PLAYERS[p === 0 ? 1 : 0].name} gets the next one.`;
    if (this.vsCpu && this.isCpu(p)) chord([440, 370, 294], { gap: 0.14, gain: 0.1, decay: 0.55 });
    else chord([523, 659, 784, 1047], { gap: 0.1, gain: 0.12, decay: 0.6 });
    this.openDialog("over");
  }
}

// ------------------------------------------------------------ canvas helpers

/** A canvas that fills its host and keeps itself sharp on any screen. */
export class Stage2D {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  w = 0;
  h = 0;
  dpr = 1;
  onResize: () => void = () => {};

  constructor(host: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "duel-canvas";
    host.prepend(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    this.resize();
  }
  resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + "px";
    this.canvas.style.height = this.h + "px";
    this.onResize();
  }
  /** Reset the transform to CSS pixels. */
  begin() {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
}

/** requestAnimationFrame loop with a clamped delta in seconds. */
export function loop(frame: (dt: number) => void) {
  let last = 0;
  let id = 0;
  const tick = (t: number) => {
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
    last = t;
    frame(dt);
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
