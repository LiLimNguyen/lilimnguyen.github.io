import "@fontsource/oswald/latin-600.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "../shared/base.css";
import "./home.css";
import { pieceSrc } from "../chess/pieces";
import { registerOfflineApp } from "../shared/offline-app";

// Where the Borderline build is hosted (it needs its own site root).
// Empty until it is online.
const OFFLINE = import.meta.env.MODE === "offline";
const BORDERLINE_URL = OFFLINE ? "" : "https://play-borderline.github.io/";
/** Offline copies are flat files ("chess.html"); the website uses folders ("chess/"). */
const pageHref = (href: string) => (OFFLINE && /^[a-z-]+\/$/.test(href) ? href.slice(0, -1) + ".html" : href);

type Tag = "Strategy" | "2 players" | "Arcade" | "Trivia" | "3D";
interface GameCard {
  id: string;
  name: string;
  blurb: string;
  tags: Tag[];
  players: string;
  href: string; // empty = coming soon
  bg: string;
  art: string; // inline SVG body, viewBox 0 0 160 100
}

const sq = (x: number, y: number, s: number, c: string) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${c}"/>`;
function chessArt() {
  let s = "";
  for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) s += sq(x * 20 - 10, y * 20 + 2, 20, (x + y) % 2 ? "#7a93a6" : "#e9e3d3");
  return `${s}<image href="${pieceSrc("bK")}" x="54" y="10" width="52" height="52"/><image href="${pieceSrc("wN")}" x="96" y="44" width="44" height="44"/><image href="${pieceSrc("wP")}" x="22" y="48" width="38" height="38"/>`;
}

const GAMES: GameCard[] = [
  {
    id: "chess",
    name: "Chess",
    blurb: "Eight computer opponents from first-timer to full engine strength, or pass-and-play with a friend.",
    tags: ["Strategy", "2 players"],
    players: "1–2 players",
    href: "chess/",
    bg: "#7a93a6",
    art: chessArt(),
  },
  {
    id: "borderline",
    name: "Borderline",
    blurb: "Grow a nation across a real world map, build defenses and silos, and outlast the bots.",
    tags: ["Strategy"],
    players: "1 player vs bots",
    href: BORDERLINE_URL,
    bg: "#7fb2c9",
    art: `<path d="M-5 30 Q30 10 60 28 T120 22 T170 34 V105 H-5Z" fill="#c8d98f"/><path d="M-5 62 Q25 44 52 58 T100 54 L96 105 H-5Z" fill="#e8a46f"/><path d="M96 105 L100 54 Q130 44 170 60 V105Z" fill="#b28fd0"/><path d="M60 28 Q80 40 100 54" stroke="#1e1c19" stroke-width="2" fill="none" stroke-dasharray="4 3"/><circle cx="44" cy="74" r="6" fill="#1e1c19"/><circle cx="130" cy="78" r="6" fill="#1e1c19"/><circle cx="84" cy="34" r="6" fill="#1e1c19"/>`,
  },
  {
    id: "pool",
    name: "Pocket Pool",
    blurb: "Eight-ball for two on one screen: line up the cue, set the power, sink your set.",
    tags: ["2 players", "Arcade"],
    players: "2 players",
    href: "pocket-pool/",
    bg: "#2f7d4f",
    art: `<rect x="8" y="10" width="144" height="80" rx="10" fill="#3b9460" stroke="#1e1c19" stroke-width="4"/><circle cx="104" cy="50" r="8" fill="#f2c063"/><circle cx="118" cy="42" r="8" fill="#d9472b"/><circle cx="118" cy="58" r="8" fill="#1e1c19"/><circle cx="132" cy="34" r="8" fill="#5f7fd6"/><circle cx="132" cy="50" r="8" fill="#e89a7c"/><circle cx="132" cy="66" r="8" fill="#8f5fd6"/><circle cx="46" cy="50" r="8" fill="#fff"/><line x1="6" y1="64" x2="36" y2="54" stroke="#c79a5b" stroke-width="5" stroke-linecap="round"/>`,
  },
  {
    id: "stack",
    name: "Stack Duel",
    blurb: "Take turns dropping blocks on a shared tower. Whoever topples it loses.",
    tags: ["2 players", "Arcade"],
    players: "2 players",
    href: "stack-duel/",
    bg: "#f2c063",
    art: `<rect x="50" y="78" width="60" height="14" rx="3" fill="#1e1c19"/><rect x="56" y="64" width="50" height="14" rx="3" fill="#d9472b"/><rect x="62" y="50" width="44" height="14" rx="3" fill="#5f7fd6"/><rect x="58" y="36" width="40" height="14" rx="3" fill="#2f7d4f"/><rect x="70" y="10" width="36" height="14" rx="3" fill="#e89a7c" transform="rotate(8 88 17)"/>`,
  },
  {
    id: "hockey",
    name: "Puck Rush",
    blurb: "Air hockey for two thumbs. First to seven goals takes it.",
    tags: ["2 players", "Arcade"],
    players: "2 players",
    href: "puck-rush/",
    bg: "#8fc1e3",
    art: `<rect x="8" y="8" width="144" height="84" rx="14" fill="#e9f3fa" stroke="#1e1c19" stroke-width="4"/><line x1="80" y1="8" x2="80" y2="92" stroke="#d9472b" stroke-width="3"/><circle cx="80" cy="50" r="16" fill="none" stroke="#d9472b" stroke-width="3"/><circle cx="34" cy="50" r="12" fill="#5f7fd6" stroke="#1e1c19" stroke-width="3"/><circle cx="126" cy="38" r="12" fill="#d9472b" stroke="#1e1c19" stroke-width="3"/><circle cx="98" cy="60" r="6" fill="#1e1c19"/>`,
  },
  {
    id: "four",
    name: "Drop Four",
    blurb: "Drop discs, block your rival, and connect four in a row before they do.",
    tags: ["2 players", "Strategy"],
    players: "1–2 players",
    href: "drop-four/",
    bg: "#5f7fd6",
    art: (() => {
      let s = `<rect x="22" y="8" width="116" height="86" rx="8" fill="#3f5fb8" stroke="#1e1c19" stroke-width="4"/>`;
      const cols = ["", "", "r", "y", "", "", "", "", "r", "y", "y", "", "", "y", "r", "r", "y", "r", "r", "y", "r", "y", "y", "r"];
      for (let i = 0; i < 24; i++) {
        const c = cols[i] === "r" ? "#d9472b" : cols[i] === "y" ? "#f2c063" : "#e9e3d3";
        s += `<circle cx="${38 + (i % 6) * 17}" cy="${24 + Math.floor(i / 6) * 19}" r="7" fill="${c}"/>`;
      }
      return s;
    })(),
  },
  {
    id: "tanks",
    name: "Tank Tussle",
    blurb: "Two tanks, one maze, bouncing shells. Outmaneuver and outshoot your friend.",
    tags: ["2 players", "Arcade"],
    players: "2 players",
    href: "tank-tussle/",
    bg: "#c9a46b",
    art: `<rect x="70" y="14" width="10" height="56" fill="#1e1c19"/><rect x="30" y="70" width="60" height="10" fill="#1e1c19"/><g transform="translate(36 34) rotate(-15)"><rect x="-14" y="-10" width="28" height="20" rx="4" fill="#2f7d4f" stroke="#1e1c19" stroke-width="3"/><rect x="0" y="-3" width="20" height="6" fill="#1e1c19"/></g><g transform="translate(122 64) rotate(160)"><rect x="-14" y="-10" width="28" height="20" rx="4" fill="#d9472b" stroke="#1e1c19" stroke-width="3"/><rect x="0" y="-3" width="20" height="6" fill="#1e1c19"/></g><circle cx="104" cy="30" r="4" fill="#1e1c19"/>`,
  },
  {
    id: "sumo",
    name: "Ring Out",
    blurb: "Bump your rival off the shrinking platform. Last one standing wins the round.",
    tags: ["2 players", "Arcade"],
    players: "2 players",
    href: "ring-out/",
    bg: "#e3828f",
    art: `<ellipse cx="80" cy="58" rx="62" ry="30" fill="#f4efe4" stroke="#1e1c19" stroke-width="4"/><ellipse cx="80" cy="58" rx="40" ry="18" fill="none" stroke="#e3828f" stroke-width="3"/><circle cx="62" cy="48" r="14" fill="#5f7fd6" stroke="#1e1c19" stroke-width="3"/><circle cx="96" cy="52" r="14" fill="#f2c063" stroke="#1e1c19" stroke-width="3"/>`,
  },
  {
    id: "reaction",
    name: "Quick Draw",
    blurb: "Wait for the signal, then tap first. Jump early and the point goes to your rival.",
    tags: ["2 players", "Arcade"],
    players: "2 players",
    href: "quick-draw/",
    bg: "#b7a3e0",
    art: `<rect x="0" y="0" width="80" height="100" fill="#5f7fd6"/><rect x="80" y="0" width="80" height="100" fill="#d9472b"/><circle cx="80" cy="50" r="26" fill="#f2c063" stroke="#1e1c19" stroke-width="4"/><path d="M80 34 V52 L90 60" stroke="#1e1c19" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  },
  {
    id: "flip",
    name: "Flip Side",
    blurb: "Trap your rival's discs between yours to flip them. Most discs when the board fills wins.",
    tags: ["Strategy"],
    players: "1–2 players",
    href: "flip-side/",
    bg: "#3f8f6a",
    art: (() => {
      let s = `<rect x="30" y="6" width="100" height="88" rx="6" fill="#2f7d4f" stroke="#1e1c19" stroke-width="4"/>`;
      const d = ["", "w", "b", "", "b", "b", "w", "w", "w", "b", "b", "", "", "w", "b", ""];
      for (let i = 0; i < 16; i++) if (d[i]) s += `<circle cx="${49 + (i % 4) * 21}" cy="${19 + Math.floor(i / 4) * 21}" r="8" fill="${d[i] === "b" ? "#1e1c19" : "#f4efe4"}" stroke="#1e1c19" stroke-width="2"/>`;
      return s;
    })(),
  },
  {
    id: "draughts",
    name: "Draughts",
    blurb: "Jump diagonally, chain captures and crown your pieces. Capturing is compulsory.",
    tags: ["Strategy"],
    players: "1–2 players",
    href: "draughts/",
    bg: "#c98f5a",
    art: (() => {
      let s = `<rect x="30" y="6" width="100" height="88" rx="4" fill="#f1dcb4" stroke="#1e1c19" stroke-width="4"/>`;
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if ((r + c) % 2) s += `<rect x="${32 + c * 24}" y="${8 + r * 21}" width="24" height="21" fill="#8a5a36"/>`;
      s += `<circle cx="68" cy="18" r="8" fill="#d9472b" stroke="#1e1c19" stroke-width="2"/><circle cx="92" cy="60" r="8" fill="#1e1c19"/><circle cx="44" cy="81" r="8" fill="#1e1c19"/><circle cx="116" cy="39" r="8" fill="#d9472b" stroke="#1e1c19" stroke-width="2"/><path d="M110 36 l3 -4 l3 3 l3 -3 l3 4z" fill="#f2c063"/>`;
      return s;
    })(),
  },
  {
    id: "deepcut",
    name: "Deep Cut",
    blurb: "Rare-answer trivia. Name something nobody else would: the rarer your answer, the bigger the score.",
    tags: ["Trivia"],
    players: "1–2 players",
    href: "deep-cut/",
    bg: "#f2c063",
    art: `<rect x="24" y="16" width="112" height="68" rx="10" fill="#fbf8f1" stroke="#1e1c19" stroke-width="4"/><text x="80" y="47" text-anchor="middle" font-family="Oswald, Arial Narrow, sans-serif" font-weight="700" font-size="18" fill="#1e1c19">NAME A BIRD</text><rect x="36" y="58" width="16" height="16" rx="3" fill="#8c8576"/><rect x="56" y="58" width="16" height="16" rx="3" fill="#5f7fd6"/><rect x="76" y="58" width="16" height="16" rx="3" fill="#2f7d4f"/><rect x="96" y="58" width="16" height="16" rx="3" fill="#c98a12"/><rect x="116" y="58" width="16" height="16" rx="3" fill="#d9472b" stroke="#1e1c19" stroke-width="2.5"/>`,
  },
  {
    id: "hairpin",
    name: "Hairpin",
    blurb: "3D racing on a sunny circuit. Five rivals, three laps, and one very tight hairpin.",
    tags: ["3D", "Arcade"],
    players: "1 player",
    href: "hairpin/",
    bg: "#8fc6e8",
    art: `<path d="M-5 100 L60 40 L100 40 L165 100Z" fill="#55585c"/><path d="M60 40 L100 40" stroke="#f4f1ea" stroke-width="2"/><path d="M80 44 V52 M80 60 V70 M80 80 V96" stroke="#f4f1ea" stroke-width="3"/><path d="M-5 100 L60 40" stroke="#d9472b" stroke-width="6" stroke-dasharray="8 8"/><path d="M165 100 L100 40" stroke="#d9472b" stroke-width="6" stroke-dasharray="8 8"/><g stroke="#1e1c19" stroke-width="3" stroke-linejoin="round"><rect x="58" y="62" width="44" height="22" rx="4" fill="#d9472b"/><rect x="64" y="52" width="32" height="12" rx="3" fill="#b8361d"/><rect x="60" y="82" width="10" height="8" rx="2" fill="#1e1c19"/><rect x="90" y="82" width="10" height="8" rx="2" fill="#1e1c19"/></g><rect x="62" y="68" width="8" height="5" fill="#ff8a7a"/><rect x="90" y="68" width="8" height="5" fill="#ff8a7a"/>`,
  },
  {
    id: "harborview",
    name: "Harborview",
    blurb: "An open 3D city by the sea. Borrow cars, run jobs and taxi fares, race the streets and dodge the police.",
    tags: ["3D"],
    players: "1 player",
    href: "harborview/",
    bg: "#f3c9a1",
    art: `<rect x="0" y="74" width="160" height="26" fill="#3d8fc4"/><g stroke="#1e1c19" stroke-width="3" stroke-linejoin="round"><rect x="14" y="30" width="26" height="46" fill="#9fb4c7"/><rect x="44" y="12" width="30" height="64" fill="#7d8a96"/><rect x="78" y="38" width="22" height="38" fill="#c96f4a"/><rect x="104" y="24" width="28" height="52" fill="#e8d9b5"/><rect x="136" y="46" width="18" height="30" fill="#a6c4a2"/></g><g fill="#1e1c19" opacity="0.55"><rect x="50" y="20" width="6" height="6"/><rect x="62" y="20" width="6" height="6"/><rect x="50" y="34" width="6" height="6"/><rect x="62" y="34" width="6" height="6"/><rect x="50" y="48" width="6" height="6"/><rect x="62" y="48" width="6" height="6"/><rect x="110" y="32" width="6" height="6"/><rect x="122" y="32" width="6" height="6"/><rect x="110" y="46" width="6" height="6"/><rect x="122" y="46" width="6" height="6"/></g><circle cx="132" cy="14" r="8" fill="#ffe2a8"/>`,
  },
  {
    id: "voxel",
    name: "Blockhaven",
    blurb: "A smooth block-building sandbox: dig, build and explore an endless generated world.",
    tags: ["3D"],
    players: "1 player",
    href: "blockhaven/",
    bg: "#9fd3a8",
    art: `<g stroke="#1e1c19" stroke-width="3" stroke-linejoin="round"><path d="M50 40 L80 26 L110 40 L80 54Z" fill="#7fc66b"/><path d="M50 40 L80 54 V86 L50 72Z" fill="#a97a54"/><path d="M110 40 L80 54 V86 L110 72Z" fill="#8a6142"/><path d="M110 58 L130 48 L150 58 L130 68Z" fill="#7fc66b"/><path d="M110 58 L130 68 V88 L110 78Z" fill="#a97a54"/><path d="M150 58 L130 68 V88 L150 78Z" fill="#8a6142"/></g>`,
  },
];

const FILTERS: ("All" | Tag)[] = ["All", "Strategy", "2 players", "Arcade", "Trivia", "3D"];
let filter: "All" | Tag = "All";

function render() {
  const grid = document.getElementById("grid")!;
  const list = GAMES.filter((g) => filter === "All" || g.tags.includes(filter));
  grid.innerHTML = list
    .map((g) => {
      const live = !!g.href;
      const tagName = live ? "a" : "div";
      const attrs = live ? `href="${pageHref(g.href)}"` : `aria-disabled="true"`;
      return `<${tagName} class="game${live ? "" : " soon"}" ${attrs} data-id="${g.id}">
        <div class="art" style="background:${g.bg}"><svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${g.art}</svg>
          ${live ? `<span class="badge play">Play</span>` : `<span class="badge">Coming soon</span>`}</div>
        <div class="info"><h3>${g.name}</h3><p>${g.blurb}</p><span class="meta">${[g.players, ...g.tags.filter((t) => t !== "2 players")].join(" · ")}</span></div>
      </${tagName}>`;
    })
    .join("");
  const nav = document.getElementById("filters")!;
  nav.innerHTML = FILTERS.map((f) => `<button aria-pressed="${f === filter}" data-f="${f}">${f}</button>`).join("");
}

document.getElementById("filters")!.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  filter = b.dataset.f as typeof filter;
  render();
});
render();

registerOfflineApp("sw.js");
