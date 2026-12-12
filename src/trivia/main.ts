import "@fontsource/oswald/latin-600.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "../shared/base.css";
import "./trivia.css";
import { PROMPTS, TIER_COLOURS, TIER_NAMES, TIER_POINTS, type Prompt } from "./bank";
import { matcher, type Answer } from "./match";
import { chord, knock, setSoundEnabled, soundEnabled, tone, unlockAudio } from "../shared/sound";
import { registerOfflineApp } from "../shared/offline-app";

registerOfflineApp("../sw.js");
const HOME_HREF = import.meta.env.MODE === "offline" ? "index.html" : "../";
const SAVE_KEY = "gameroom.deepcut.v1";
const ROUNDS = 7;
const SECONDS = 25;
const LAUNCH = Math.floor(Date.UTC(2026, 11, 1) / 86400000) - 1;
const SQUARES = ["⬜", "🟦", "🟩", "🟨", "🟥"];
const NAMES = ["Blue", "Red"];

type Mode = "daily" | "practice" | "duel";
interface Pick {
  answer: Answer | null;
  guess: string;
}
interface Round {
  prompt: Prompt;
  picks: Pick[]; // one per player
}
interface Save {
  sound: boolean;
  streak: number;
  lastDay: number;
  best: number;
  played: number;
  daily?: { day: number; score: number; grid: string; rows: [string, string, number][] };
}

const save: Save = { sound: true, streak: 0, lastDay: -1, best: 0, played: 0, ...JSON.parse(localStorage.getItem(SAVE_KEY) || "{}") };
const store = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
setSoundEnabled(save.sound);

const today = () => {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
};
function seeded(seed: number) {
  let s = seed * 9301 + 49297;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5;
    s ^= s >>> 13;
    return ((s >>> 0) % 100000) / 100000;
  };
}
function pickPrompts(rnd: () => number) {
  const pool = PROMPTS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, ROUNDS);
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------------------------------------------------------------- page

document.body.innerHTML = `
<header class="site-bar">
  <a class="back-link" href="${HOME_HREF}">‹ Games</a>
  <span class="brand">Deep Cut</span>
  <span class="spacer"></span>
  <button class="icon-btn dc-sound" aria-label="Sound"></button>
</header>
<main class="dc" id="dc"></main>`;
const root = document.getElementById("dc")!;
const soundBtn = document.querySelector<HTMLButtonElement>(".dc-sound")!;
const SPEAKER_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>`;
const SPEAKER_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>`;
const drawSound = () => {
  soundBtn.innerHTML = soundEnabled() ? SPEAKER_ON : SPEAKER_OFF;
  soundBtn.setAttribute("aria-pressed", String(soundEnabled()));
};
soundBtn.onclick = () => {
  save.sound = !soundEnabled();
  setSoundEnabled(save.sound);
  store();
  drawSound();
};
drawSound();

let mode: Mode = "daily";
let rounds: Round[] = [];
let at = 0;
let player = 0;
let timer = 0;
let deadline = 0;
let paused = false;
let remaining = SECONDS * 1000;

const score = (p: number) => rounds.reduce((s, r) => s + (r.picks[p]?.answer ? TIER_POINTS[r.picks[p].answer!.tier] : 0), 0);

// ---------------------------------------------------------------- start screen

function home() {
  stopTimer();
  const day = today();
  const doneToday = save.daily?.day === day;
  root.innerHTML = `
  <section class="dc-hero">
    <h1>Deep Cut</h1>
    <p class="dc-tag">Name something nobody else would.</p>
    <ol class="dc-rules">
      <li><b>${ROUNDS} prompts</b>, ${SECONDS} seconds each, like “Name a bird”.</li>
      <li>Any right answer counts, but the <b>rarer</b> it is, the more it scores.</li>
      <li>Wrong guesses cost nothing. Keep typing until the clock runs out.</li>
    </ol>
    <div class="dc-ladder">${TIER_NAMES.map((n, i) => `<span style="--c:${TIER_COLOURS[i]}"><b>${TIER_POINTS[i]}</b>${n}</span>`).join("")}</div>
    <div class="dc-modes">
      <button class="btn primary big" data-m="daily">${doneToday ? "See today's result" : "Today's seven"}</button>
      <button class="btn big" data-m="practice">Practice</button>
      <button class="btn big" data-m="duel">Pass &amp; play · 2 players</button>
    </div>
    <p class="dc-stats">${save.played ? `Streak <b>${save.streak}</b> · Best <b>${save.best}</b> · Played <b>${save.played}</b>` : "A new set of seven every day."}</p>
  </section>`;
  root.querySelectorAll<HTMLButtonElement>("[data-m]").forEach((b) => {
    b.onclick = () => {
      unlockAudio();
      const m = b.dataset.m as Mode;
      if (m === "daily" && save.daily?.day === today()) return dailyResult();
      start(m);
    };
  });
}

function start(m: Mode) {
  mode = m;
  const rnd = m === "daily" ? seeded(today()) : Math.random;
  rounds = pickPrompts(rnd).map((prompt) => ({ prompt, picks: [] }));
  at = 0;
  player = 0;
  ask();
}

// ---------------------------------------------------------------- one prompt

function progress(shown = at) {
  return `<div class="dc-progress" aria-label="Prompt ${at + 1} of ${ROUNDS}">${rounds
    .map((r, i) => {
      const a = r.picks[0]?.answer;
      const cls = i < shown ? "done" : i === at ? "now" : "";
      return `<i class="${cls}" style="${i < shown && a ? `--c:${TIER_COLOURS[a.tier]}` : ""}"></i>`;
    })
    .join("")}</div>`;
}

function scoreline() {
  if (mode !== "duel") return `<div class="dc-score"><span>Score</span><b>${score(0)}</b></div>`;
  return `<div class="dc-score duel"><span class="p0">Blue <b>${score(0)}</b></span><span class="p1">Red <b>${score(1)}</b></span></div>`;
}

function ask() {
  const r = rounds[at];
  if (mode === "duel" && !document.querySelector(".dc-handoff.ready")) {
    // Hand the device over before the prompt is shown.
    root.innerHTML = `${progress()}<section class="dc-handoff">
      <p class="dc-who p${player}">${NAMES[player]}'s turn</p>
      <p>${player === 0 ? "Red, look away" : "Blue, look away"} until ${NAMES[player]} has answered.</p>
      <button class="btn primary big dc-go">I'm ${NAMES[player]}, show the prompt</button>
    </section>`;
    root.querySelector<HTMLButtonElement>(".dc-go")!.onclick = () => {
      root.querySelector(".dc-handoff")!.classList.add("ready");
      ask();
    };
    root.querySelector<HTMLButtonElement>(".dc-go")!.focus();
    return;
  }
  const m = matcher(r.prompt);
  const tried = new Set<string>();
  root.innerHTML = `
  <div class="dc-top">${progress()}${scoreline()}</div>
  <section class="dc-card">
    ${mode === "duel" ? `<p class="dc-who p${player}">${NAMES[player]} answers</p>` : ""}
    <h2 class="dc-ask">${esc(r.prompt.ask)}</h2>
    <div class="dc-clock" role="timer"><i></i><span></span></div>
    <form class="dc-form" autocomplete="off">
      <input class="dc-input" type="text" inputmode="text" enterkeyhint="go" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="40" placeholder="Type an answer" aria-label="Your answer" />
      <button class="btn primary" type="submit">Go</button>
    </form>
    <p class="dc-note" aria-live="polite">&nbsp;</p>
    <div class="dc-tries"></div>
    <div class="dc-foot"><button class="dc-link dc-skip" type="button">Give up on this one</button><button class="dc-link dc-pause" type="button">Pause</button></div>
  </section>`;
  const input = root.querySelector<HTMLInputElement>(".dc-input")!;
  const note = root.querySelector<HTMLElement>(".dc-note")!;
  const triesEl = root.querySelector<HTMLElement>(".dc-tries")!;
  const card = root.querySelector<HTMLElement>(".dc-card")!;
  input.focus();
  const taken = mode === "duel" && player === 1 ? r.picks[0]?.answer : null;

  root.querySelector<HTMLFormElement>(".dc-form")!.onsubmit = (e) => {
    e.preventDefault();
    if (paused) return;
    const guess = input.value.trim();
    if (!guess) return;
    const hit = m.find(guess);
    input.value = "";
    if (!hit) {
      const key = guess.toLowerCase();
      if (!tried.has(key)) {
        tried.add(key);
        triesEl.insertAdjacentHTML("beforeend", `<s>${esc(guess)}</s>`);
      }
      note.textContent = "Not on our list. Try another!";
      card.classList.remove("shake");
      void card.offsetWidth;
      card.classList.add("shake");
      knock({ freq: 140, gain: 0.25, decay: 0.12 });
      return;
    }
    if (taken && hit.id === taken.id) {
      note.textContent = `Blue already said ${hit.name}. Find a different one!`;
      card.classList.remove("shake");
      void card.offsetWidth;
      card.classList.add("shake");
      knock({ freq: 160, gain: 0.25, decay: 0.12 });
      return;
    }
    answered({ answer: hit, guess });
  };
  root.querySelector<HTMLButtonElement>(".dc-skip")!.onclick = () => answered({ answer: null, guess: "" });
  root.querySelector<HTMLButtonElement>(".dc-pause")!.onclick = () => togglePause();
  remaining = SECONDS * 1000;
  startTimer(() => answered({ answer: null, guess: "" }));
}

function togglePause() {
  const btn = root.querySelector<HTMLButtonElement>(".dc-pause");
  const card = root.querySelector<HTMLElement>(".dc-card");
  if (!btn || !card) return;
  paused = !paused;
  card.classList.toggle("paused", paused);
  btn.textContent = paused ? "Resume" : "Pause";
  const input = root.querySelector<HTMLInputElement>(".dc-input")!;
  input.disabled = paused;
  if (paused) {
    remaining = Math.max(0, deadline - performance.now());
  } else {
    deadline = performance.now() + remaining;
    input.focus();
  }
}

function startTimer(onEnd: () => void) {
  stopTimer();
  paused = false;
  deadline = performance.now() + remaining;
  const bar = root.querySelector<HTMLElement>(".dc-clock i")!;
  const label = root.querySelector<HTMLElement>(".dc-clock span")!;
  const clock = root.querySelector<HTMLElement>(".dc-clock")!;
  let lastSec = -1;
  const tick = () => {
    const left = paused ? remaining : Math.max(0, deadline - performance.now());
    bar.style.transform = `scaleX(${left / (SECONDS * 1000)})`;
    const sec = Math.ceil(left / 1000);
    if (sec !== lastSec) {
      label.textContent = String(sec);
      clock.classList.toggle("low", sec <= 5);
      if (sec <= 5 && sec > 0 && lastSec !== -1 && !paused) tone({ freq: 880, gain: 0.06, decay: 0.06 });
      lastSec = sec;
    }
    if (left <= 0 && !paused) {
      timer = 0;
      onEnd();
      return;
    }
    timer = requestAnimationFrame(tick);
  };
  timer = requestAnimationFrame(tick);
}
function stopTimer() {
  if (timer) cancelAnimationFrame(timer);
  timer = 0;
  paused = false;
}

function answered(pick: Pick) {
  stopTimer();
  rounds[at].picks[player] = pick;
  if (pick.answer) {
    const t = pick.answer.tier;
    chord([392, 494, 587, 784].slice(0, 2 + Math.min(2, t)).map((f) => f * (1 + t * 0.06)), { gap: 0.06, gain: 0.08, decay: 0.3 });
  } else tone({ freq: 220, type: "triangle", gain: 0.1, decay: 0.4 });
  if (mode === "duel" && player === 0) {
    player = 1;
    ask();
    return;
  }
  reveal();
}

// ---------------------------------------------------------------- reveal

function examples(r: Round, exclude: Set<number>) {
  const m = matcher(r.prompt);
  const rnd = seeded(at * 31 + r.prompt.id.length);
  const from = (tiers: number[], n: number) =>
    m.answers
      .filter((a) => tiers.includes(a.tier) && !exclude.has(a.id))
      .map((a) => [rnd(), a] as const)
      .sort((x, y) => x[0] - y[0])
      .slice(0, n)
      .map(([, a]) => a);
  return { common: m.answers.filter((a) => a.tier === 0 && !exclude.has(a.id)).slice(0, 4), deep: from([3, 4], 4), total: m.answers.length };
}

function chip(a: Answer | null) {
  if (!a) return `<span class="dc-chip none">No answer · 0</span>`;
  return `<span class="dc-chip" style="--c:${TIER_COLOURS[a.tier]}">${TIER_NAMES[a.tier]} · +${TIER_POINTS[a.tier]}</span>`;
}

function reveal() {
  player = 0;
  const r = rounds[at];
  const ex = examples(r, new Set(r.picks.filter((p) => p.answer).map((p) => p.answer!.id)));
  const last = at === ROUNDS - 1;
  const picks = r.picks
    .map((p, i) => {
      const who = mode === "duel" ? `<span class="dc-who p${i}">${NAMES[i]}</span>` : "";
      const said = p.answer ? `<b class="dc-said">${esc(p.answer.name)}</b>` : `<b class="dc-said none">No answer</b>`;
      return `<div class="dc-pick">${who}${said}${chip(p.answer)}${p.answer ? meter(p.answer.tier) : ""}</div>`;
    })
    .join("");
  root.innerHTML = `
  <div class="dc-top">${progress(at + 1)}${scoreline()}</div>
  <section class="dc-card dc-reveal">
    <h2 class="dc-ask small">${esc(r.prompt.ask)}</h2>
    ${picks}
    <div class="dc-others">
      <p><span>Everyone's first thought</span>${ex.common.map((a) => esc(a.name)).join(", ")}</p>
      <p><span>Deep cuts you could have had</span>${ex.deep.map((a) => esc(a.name)).join(", ")}</p>
      <p class="dc-count">${ex.total} answers on the list.</p>
    </div>
    <button class="btn primary big dc-next">${last ? "See results" : "Next prompt"}</button>
  </section>`;
  const next = root.querySelector<HTMLButtonElement>(".dc-next")!;
  next.focus();
  next.onclick = () => {
    if (last) return finish();
    at++;
    ask();
  };
}

function meter(tier: number) {
  return `<span class="dc-meter" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<i class="${i <= tier ? "on" : ""}" style="--c:${TIER_COLOURS[tier]}"></i>`).join("")}</span>`;
}

// ---------------------------------------------------------------- results

function grid(p: number) {
  return rounds.map((r) => (r.picks[p]?.answer ? SQUARES[r.picks[p].answer!.tier] : "⬛")).join("");
}

function finish() {
  const s0 = score(0);
  if (mode === "daily") {
    const day = today();
    save.streak = save.lastDay === day - 1 ? save.streak + 1 : save.lastDay === day ? save.streak : 1;
    save.lastDay = day;
    save.best = Math.max(save.best, s0);
    save.played++;
    save.daily = {
      day,
      score: s0,
      grid: grid(0),
      rows: rounds.map((r) => [r.prompt.ask, r.picks[0]?.answer?.name ?? "", r.picks[0]?.answer?.tier ?? -1]),
    };
    store();
    return dailyResult(true);
  }
  if (mode === "practice") {
    save.best = Math.max(save.best, s0);
    store();
  }
  const rows = rounds
    .map((r) => {
      const cells = r.picks.map((p) => `<td>${p.answer ? `${esc(p.answer.name)} ${chip(p.answer)}` : `<span class="dc-dim">—</span>`}</td>`).join("");
      return `<tr><th>${esc(r.prompt.ask.replace(/^Name (a|an) /, ""))}</th>${cells}</tr>`;
    })
    .join("");
  let headline = `${s0} points`;
  if (mode === "duel") {
    const s1 = score(1);
    headline = s0 === s1 ? `It's a tie, ${s0} each` : `${s0 > s1 ? "Blue" : "Red"} wins, ${Math.max(s0, s1)} to ${Math.min(s0, s1)}`;
    chord([523, 659, 784, 1047], { gap: 0.09, gain: 0.08, decay: 0.5 });
  } else chord([523, 659, 784], { gap: 0.09, gain: 0.08, decay: 0.5 });
  root.innerHTML = `
  <section class="dc-card dc-final">
    <p class="dc-kicker">${mode === "duel" ? "Pass & play" : "Practice"} · ${ROUNDS} prompts</p>
    <h2 class="dc-big">${headline}</h2>
    <p class="dc-grid">${grid(0)}${mode === "duel" ? `<br>${grid(1)}` : ""}</p>
    <table class="dc-table">${mode === "duel" ? `<thead><tr><th></th><td class="p0">Blue</td><td class="p1">Red</td></tr></thead>` : ""}<tbody>${rows}</tbody></table>
    <div class="dc-actions">
      <button class="btn primary big dc-again">Play again</button>
      <button class="btn big dc-home">Menu</button>
    </div>
  </section>`;
  root.querySelector<HTMLButtonElement>(".dc-again")!.onclick = () => start(mode);
  root.querySelector<HTMLButtonElement>(".dc-home")!.onclick = home;
}

function dailyResult(fresh = false) {
  stopTimer();
  const d = save.daily!;
  const verdict = d.score >= 450 ? "Legendary digging." : d.score >= 300 ? "Seriously deep." : d.score >= 180 ? "Nicely done." : "Tomorrow's another seven.";
  const rows = d.rows
    .map(([ask, name, tier]) => `<tr><th>${esc(ask.replace(/^Name (a|an) /, ""))}</th><td>${name ? `${esc(name)} ${chip({ name, tier, id: 0 })}` : `<span class="dc-dim">—</span>`}</td></tr>`)
    .join("");
  const share = `Deep Cut · #${d.day - LAUNCH}\n${d.grid}\n${d.score} points`;
  root.innerHTML = `
  <section class="dc-card dc-final">
    <p class="dc-kicker">Today's seven${fresh ? "" : " · already played"}</p>
    <h2 class="dc-big">${d.score} points</h2>
    <p class="dc-verdict">${verdict}</p>
    <p class="dc-grid">${d.grid}</p>
    <p class="dc-stats">Streak <b>${save.streak}</b> · Best <b>${save.best}</b> · Next set in <b class="dc-countdown"></b></p>
    <table class="dc-table"><tbody>${rows}</tbody></table>
    <div class="dc-actions">
      <button class="btn primary big dc-copy">Copy result</button>
      <button class="btn big dc-practice">Practice</button>
      <button class="btn big dc-home">Menu</button>
    </div>
  </section>`;
  const cd = root.querySelector<HTMLElement>(".dc-countdown")!;
  const upd = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const s = Math.max(0, Math.floor((next - now.getTime()) / 1000));
    cd.textContent = `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
  };
  upd();
  const iv = setInterval(() => (cd.isConnected ? upd() : clearInterval(iv)), 20000);
  const copy = root.querySelector<HTMLButtonElement>(".dc-copy")!;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(share);
      copy.textContent = "Copied!";
    } catch {
      copy.textContent = "Couldn't copy";
    }
    setTimeout(() => (copy.textContent = "Copy result"), 1800);
  };
  root.querySelector<HTMLButtonElement>(".dc-practice")!.onclick = () => start("practice");
  root.querySelector<HTMLButtonElement>(".dc-home")!.onclick = home;
  if (fresh) chord([523, 659, 784, 1047], { gap: 0.09, gain: 0.08, decay: 0.5 });
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden && timer && !paused) togglePause();
});

home();
