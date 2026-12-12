// The 3D games need WebGL. Some embedded viewers switch it off: rather than a
// blank screen, explain and point to the full website, where it works.
const SITE = "https://lilimnguyen.github.io/";

export function requireWebGL(title: string, path: string, home: string) {
  let ok = false;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    ok = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    ok = false;
  }
  if (ok) return true;
  document.body.className = "";
  document.body.innerHTML = `
  <main style="min-height:100vh;display:grid;place-items:center;padding:20px;font-family:var(--font-body)">
    <div style="max-width:440px;padding:26px 24px;background:var(--panel);border:3px solid var(--ink);border-radius:18px;box-shadow:6px 6px 0 var(--ink);color:var(--ink)">
      <h1 style="margin:0 0 8px;font:700 40px/1 var(--font-display);text-transform:uppercase">${title}</h1>
      <p style="margin:0 0 18px;color:var(--ink-2);line-height:1.5">${title} is a 3D game, and this window doesn't allow 3D graphics (WebGL). Open it on the Gameroom website instead, where it runs in any modern browser.</p>
      <a class="btn primary big" style="width:100%" href="${SITE}${path}" target="_blank" rel="noopener">Play on the website</a>
      <p style="margin:14px 0 0;text-align:center"><a href="${home}" style="color:var(--ink-2);font-weight:600">‹ All games</a></p>
    </div>
  </main>`;
  return false;
}
