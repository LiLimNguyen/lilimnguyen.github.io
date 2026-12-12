// Creates <slug>/index.html for a game and registers it with both builds.
//   node scripts/add-page.mjs <slug> <src folder> "<Title>" "<description>"
import { mkdir, readFile, writeFile } from "node:fs/promises";
const [slug, src, title, desc] = process.argv.slice(2);
if (!slug || !src || !title || !desc) throw new Error("usage: add-page.mjs slug src title description");
await mkdir(slug, { recursive: true });
await writeFile(
  `${slug}/index.html`,
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#f2ecdf" />
    <title>${title} · Gameroom</title>
    <meta name="description" content="${desc}" />
    <link rel="icon" href="../favicon.svg" type="image/svg+xml" />
  </head>
  <body>
    <script type="module" src="../src/${src}/main.ts"></script>
  </body>
</html>
`,
);
let v = await readFile("vite.config.ts", "utf8");
if (!v.includes(`"${slug}/index.html"`)) {
  v = v.replace(/(\n\s*)pool: "pocket-pool\/index.html",/, `$&$1"${slug}": "${slug}/index.html",`);
  await writeFile("vite.config.ts", v);
}
let o = await readFile("scripts/build-offline.mjs", "utf8");
if (!o.includes(`"${slug}/index.html"`)) {
  o = o.replace(/(\n\s*)"pocket-pool": "pocket-pool\/index.html",/, `$&$1"${slug}": "${slug}/index.html",`);
  await writeFile("scripts/build-offline.mjs", o);
}
console.log("added", slug);
