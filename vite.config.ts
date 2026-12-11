import { defineConfig } from "vite";

// Multi-page site: the portal home page plus one page per game.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    target: "es2020",
    rollupOptions: {
      input: {
        home: "index.html",
        chess: "chess/index.html",
        four: "drop-four/index.html",
        hockey: "puck-rush/index.html",
        sumo: "ring-out/index.html",
        tanks: "tank-tussle/index.html",
        quick: "quick-draw/index.html",
        stack: "stack-duel/index.html",
        pool: "pocket-pool/index.html",
      },
    },
  },
});
