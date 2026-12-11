declare module "virtual:stockfish" {
  /** Stockfish worker script (text). */
  export const js: string;
  /** Stockfish WebAssembly binary, base64. */
  export const wasmBase64: string;
}
