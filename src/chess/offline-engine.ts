// Offline build only: Stockfish's script and WebAssembly are embedded in the page
// (see scripts/build-offline.mjs) and started as an in-memory worker. Browsers block
// loading files from disk, so the worker answers the engine's request for its .wasm
// from memory instead of the network.
import { js, wasmBase64 } from "virtual:stockfish";

const WASM_NAME = "gameroom-stockfish.wasm";

export async function engineWorkerUrl(): Promise<string> {
  const shim = `(() => {
  const b = atob(${JSON.stringify(wasmBase64)});
  const bytes = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
  const realFetch = self.fetch && self.fetch.bind(self);
  self.fetch = (url, opts) =>
    String(url).indexOf(${JSON.stringify(WASM_NAME)}) !== -1
      ? Promise.resolve(new Response(bytes, { headers: { "Content-Type": "application/wasm" } }))
      : realFetch(url, opts);
})();
`;
  const jsUrl = URL.createObjectURL(new Blob([shim, js], { type: "text/javascript" }));
  // The engine script reads the location of its .wasm from the part after "#".
  return `${jsUrl}#${WASM_NAME}`;
}
