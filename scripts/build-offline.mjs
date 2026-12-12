// Builds the "double-click" copy of Gameroom: every page becomes ONE self-contained
// .html file (code, styles, fonts, images and the chess engine inside), so the
// games run straight from a folder on disk with no web server and no internet.
//
//   npm run build:offline   ->   offline/Gameroom/index.html, chess.html, ...
import { build } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const PAGES = {
  index: "index.html",
  chess: "chess/index.html",
  "drop-four": "drop-four/index.html",
  "puck-rush": "puck-rush/index.html",
  "ring-out": "ring-out/index.html",
  "tank-tussle": "tank-tussle/index.html",
  "quick-draw": "quick-draw/index.html",
  "stack-duel": "stack-duel/index.html",
  "pocket-pool": "pocket-pool/index.html",
  "harborview": "harborview/index.html",
  "hairpin": "hairpin/index.html",
  "deep-cut": "deep-cut/index.html",
  "blockhaven": "blockhaven/index.html",
  "draughts": "draughts/index.html",
  "flip-side": "flip-side/index.html",
};
const OUT = "offline/Gameroom";
const TMP = "offline/.tmp";
const favicon = "data:image/svg+xml;base64," + (await readFile("public/favicon.svg")).toString("base64");

// Pages link to each other as folders online ("../", "chess/"); offline they are files.
const offlineHtml = {
  name: "gameroom-offline-html",
  transformIndexHtml: (html) =>
    html
      .replace(/href="(?:\.\.\/|\.\/)?favicon\.svg"/g, `href="${favicon}"`)
      .replace(/href="\.\.\/"/g, 'href="index.html"'),
};

// The chess engine, embedded as a module so the page needs no extra files.
const ENGINE = "public/chess/engine/stockfish-19-lite-single";
const stockfish = {
  name: "gameroom-stockfish",
  resolveId: (id) => (id === "virtual:stockfish" ? "\0virtual:stockfish" : null),
  load: async (id) =>
    id === "\0virtual:stockfish"
      ? `export const js = ${JSON.stringify(await readFile(`${ENGINE}.js`, "utf8"))};\n` +
        `export const wasmBase64 = "${(await readFile(`${ENGINE}.wasm`)).toString("base64")}";\n`
      : null,
};

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const [name, input] of Object.entries(PAGES)) {
  await build({
    configFile: false,
    mode: "offline",
    base: "./",
    publicDir: false,
    logLevel: "warn",
    plugins: [offlineHtml, stockfish, viteSingleFile({ removeViteModuleLoader: true })],
    build: { outDir: TMP, emptyOutDir: true, target: "es2020", rollupOptions: { input } },
  });
  await copyFile(`${TMP}/${input}`, `${OUT}/${name}.html`);
  console.log(`  ${name}.html`);
}
await rm(TMP, { recursive: true, force: true });
await copyFile("public/chess/engine/STOCKFISH-LICENSE.txt", `${OUT}/STOCKFISH-LICENSE.txt`);
await writeFile(
  `${OUT}/HOW TO PLAY.txt`,
  `GAMEROOM - offline copy

Double-click index.html to open the game list, then pick a game.
Everything is inside these files: no internet and no website needed.
Keep all the .html files together in this folder so the links between them work.

Works in Chrome, Edge, Firefox, Safari and other current browsers.
Settings and saved chess games are remembered in the browser you use.

Games: Chess, Drop Four, Puck Rush, Ring Out, Tank Tussle, Quick Draw,
Stack Duel, Pocket Pool. Credits and licences are at the bottom of index.html.
The chess engine is Stockfish (GPLv3); its licence is in STOCKFISH-LICENSE.txt.
`,
);
console.log(`Done: ${OUT}`);
