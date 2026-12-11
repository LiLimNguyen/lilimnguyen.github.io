import "./quick.css";
import { PLAYERS, Shell, rand, type Side } from "../shared/shell";
import { chord, knock, tone } from "../shared/sound";

const shell = new Shell({
  id: "quick",
  title: "Quick Draw",
  pitch: "Wait for green, then tap first. Jump the gun and the point goes to your rival.",
  cpu: true,
  targets: [3, 5, 7],
  defaultTarget: 5,
  howTo: [
    "Each player has their own half of the screen. Hold your finger just above it.",
    "When the light turns <b>green</b>, tap your half as fast as you can. Fastest tap wins the point.",
    "Tap before green, or on a <b>yellow</b> fake-out, and your rival gets the point.",
    "Keyboard: Blue <kbd>A</kbd> or <kbd>Space</kbd>, Red <kbd>L</kbd> or <kbd>Enter</kbd>.",
  ],
});

const root = document.createElement("div");
root.className = "qd";
root.innerHTML = `
  <button class="pad" data-p="1" style="--pc:${PLAYERS[1].color}"><div class="pad-in"><b class="who"></b><span class="msg"></span><small class="best"></small></div></button>
  <div class="signal"><div class="lamp"></div></div>
  <button class="pad" data-p="0" style="--pc:${PLAYERS[0].color}"><div class="pad-in"><b class="who"></b><span class="msg"></span><small class="best"></small></div></button>`;
shell.stage.appendChild(root);
const pads = [root.querySelector<HTMLElement>('[data-p="0"]')!, root.querySelector<HTMLElement>('[data-p="1"]')!];
const lamp = root.querySelector<HTMLElement>(".lamp")!;

new ResizeObserver(() => {
  const r = shell.stage.getBoundingClientRect();
  root.dataset.split = r.height > r.width ? "v" : "h";
}).observe(shell.stage);

type Phase = "idle" | "wait" | "fake" | "go" | "done";
let phase: Phase = "idle";
let goAt = 0;
let timers: number[] = [];
let round = 0;
let best: [number, number] = [Infinity, Infinity];

function later(ms: number, f: () => void) {
  timers.push(window.setTimeout(f, ms));
}
function clearTimers() {
  timers.forEach((t) => window.clearTimeout(t));
  timers = [];
}

function setPad(p: Side, msg: string, state = "") {
  const el = pads[p];
  el.querySelector(".who")!.textContent = shell.name(p);
  el.querySelector(".msg")!.innerHTML = msg;
  el.querySelector(".best")!.textContent = best[p] < Infinity ? `Best ${Math.round(best[p])} ms` : "";
  el.dataset.state = state;
}
function setLamp(state: "off" | "go" | "fake" | "ready") {
  lamp.dataset.state = state;
}

function startRound() {
  clearTimers();
  round++;
  phase = "wait";
  setLamp("ready");
  for (const p of [0, 1] as Side[]) setPad(p, shell.isCpu(p) ? "Ready…" : "Wait for <b>green</b>", "wait");
  tone({ freq: 330, type: "triangle", gain: 0.06, decay: 0.2 });
  const delay = rand(1500, 4200);
  // From the second round on, sometimes flash a yellow fake-out first.
  if (round > 1 && Math.random() < 0.35) {
    const fakeAt = rand(700, delay - 500);
    later(fakeAt, () => {
      if (phase !== "wait") return;
      phase = "fake";
      setLamp("fake");
      tone({ freq: 620, type: "square", gain: 0.05, decay: 0.12 });
      cpuFakeOut();
      later(420, () => {
        if (phase === "fake") {
          phase = "wait";
          setLamp("ready");
        }
      });
    });
  }
  later(delay, go);
}

function go() {
  if (phase !== "wait") return;
  phase = "go";
  goAt = performance.now();
  setLamp("go");
  for (const p of [0, 1] as Side[]) setPad(p, "TAP!", "go");
  tone({ freq: 1046, type: "square", gain: 0.09, decay: 0.18 });
  for (const p of [0, 1] as Side[]) {
    if (!shell.isCpu(p)) continue;
    const lvl = shell.settings.level;
    const rt = [rand(330, 470), rand(250, 340), rand(195, 250)][lvl];
    later(rt, () => tap(p, goAt + rt));
  }
}

function cpuFakeOut() {
  for (const p of [0, 1] as Side[]) {
    if (!shell.isCpu(p)) continue;
    if (Math.random() < [0.2, 0.08, 0.02][shell.settings.level]) later(rand(180, 320), () => tap(p, performance.now()));
  }
}

function tap(p: Side, t: number) {
  if (!shell.live && !shell.isCpu(p)) return;
  if (!shell.running) return;
  if (phase === "wait" || phase === "fake") {
    // False start: point to the other player.
    phase = "done";
    clearTimers();
    setLamp("off");
    const o = (1 - p) as Side;
    setPad(p, "Too early!", "early");
    setPad(o, "Wins it", "win");
    knock({ freq: 200, q: 1, gain: 0.6, decay: 0.2, body: 70 });
    finishRound(o, `${shell.name(p)} jumped the gun`);
    return;
  }
  if (phase !== "go") return;
  phase = "done";
  clearTimers();
  const ms = Math.max(0, t - goAt);
  best[p] = Math.min(best[p], ms);
  const o = (1 - p) as Side;
  setPad(p, `${Math.round(ms)} ms`, "win");
  setPad(o, "Too slow", "lose");
  setLamp("off");
  chord([784, 1047], { gap: 0.05, gain: 0.08, decay: 0.25 });
  finishRound(p, `${Math.round(ms)} ms`);
}

function finishRound(winner: Side, sub: string) {
  const over = shell.point(winner, sub);
  if (!over) later(2000, startRound);
}

for (const p of [0, 1] as Side[]) {
  pads[p].addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (shell.isCpu(p)) return;
    if (shell.live) tap(p, e.timeStamp || performance.now());
  });
}
// In vs-computer mode, a tap anywhere on the computer's half still counts for you.
pads[1].addEventListener("pointerdown", (e) => {
  if (shell.isCpu(1) && shell.live) tap(0, e.timeStamp || performance.now());
});
document.addEventListener("keydown", (e) => {
  if (e.repeat || !shell.live) return;
  const k = e.key.toLowerCase();
  if (k === " " || k === "a") {
    e.preventDefault();
    tap(0, performance.now());
  } else if (k === "enter" || k === "l") {
    e.preventDefault();
    tap(shell.isCpu(1) ? 0 : 1, performance.now());
  }
});

shell.onStart = () => {
  clearTimers();
  round = 0;
  best = [Infinity, Infinity];
  startRound();
};
shell.onPause = (paused) => {
  if (paused) {
    clearTimers();
    phase = "idle";
    setLamp("off");
    for (const p of [0, 1] as Side[]) setPad(p, "Paused");
  } else if (shell.running) {
    round--;
    startRound();
  }
};

setLamp("off");
for (const p of [0, 1] as Side[]) setPad(p, "");
shell.openMenu();
