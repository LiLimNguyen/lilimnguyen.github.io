import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// iPad/iPhone "Add to Home Screen": every page gets the app icon and full-screen tags,
// with paths that work from both the home page and the game folders.
const homeScreenTags = (): Plugin => ({
  name: "gameroom-home-screen-tags",
  transformIndexHtml: {
    order: "post",
    handler(html, ctx) {
      const up = ctx.path.split("/").length > 2 ? "../" : "./";
      // One manifest link per page, pointing at the site root.
      html = html.replace(/\s*<link rel="manifest"[^>]*>/g, "");
      const tags = [
        `<link rel="apple-touch-icon" href="${up}icons/apple-touch-icon.png" />`,
        `<meta name="apple-mobile-web-app-capable" content="yes" />`,
        `<meta name="mobile-web-app-capable" content="yes" />`,
        `<meta name="apple-mobile-web-app-title" content="Gameroom" />`,
        `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`,
      ];
      tags.push(`<link rel="manifest" href="${up}manifest.webmanifest" />`);
      return html.replace("</head>", `    ${tags.join("\n    ")}\n  </head>`);
    },
  },
});

// The PWA plugin adds its own manifest link with a page-relative path, which is wrong
// for pages inside a game folder. Keep only the link added above.
const dropPluginManifestLink = (): Plugin => ({
  name: "gameroom-drop-plugin-manifest-link",
  apply: "build",
  enforce: "post",
  generateBundle(_opts, bundle) {
    for (const file of Object.values(bundle))
      if (file.type === "asset" && file.fileName.endsWith(".html"))
        file.source = String(file.source).replace(/\s*<link rel="manifest" href="[^"]*">/g, "");
  },
});

// Multi-page site: the portal home page plus one page per game.
export default defineConfig({
  base: "./",
  plugins: [
    homeScreenTags(),
    dropPluginManifestLink(),
    // Offline support: a service worker stores every game on the device on the first
    // visit, so the Home Screen app keeps working with no internet.
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: {
        name: "Gameroom",
        short_name: "Gameroom",
        description:
          "Free games for one or two players: chess, pool, air hockey and more.",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "any",
        background_color: "#f2ecdf",
        theme_color: "#f2ecdf",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{html,js,css,svg,png,wasm,woff2}"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: null,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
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
        "harborview": "harborview/index.html",
        "hairpin": "hairpin/index.html",
        "deep-cut": "deep-cut/index.html",
        "blockhaven": "blockhaven/index.html",
        "draughts": "draughts/index.html",
        "flip-side": "flip-side/index.html",
      },
    },
  },
});
