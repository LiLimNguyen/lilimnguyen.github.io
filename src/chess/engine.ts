// Stockfish (GPL-3.0) running in a Web Worker, spoken to over UCI.
// One search at a time: callers queue behind each other, and stop() cancels
// whatever is running so a new game or an undo never waits on old thinking.

export interface Level {
  id: number;
  name: string;
  blurb: string;
  skill: number; // Stockfish "Skill Level", 0–20
  depth?: number;
  movetime: number; // ms
  elo?: number; // UCI_Elo when strength is limited by rating
}

export const LEVELS: Level[] = [
  { id: 1, name: "Pip", blurb: "Just learned how the pieces move", skill: 0, depth: 1, movetime: 60 },
  { id: 2, name: "Juniper", blurb: "Plays fast and misses a lot", skill: 2, depth: 2, movetime: 120 },
  { id: 3, name: "Otto", blurb: "Knows the basics, still blunders", skill: 5, depth: 4, movetime: 200 },
  { id: 4, name: "Marisol", blurb: "A solid club player", skill: 8, movetime: 300, elo: 1400 },
  { id: 5, name: "Kasimir", blurb: "Punishes loose pieces", skill: 11, movetime: 450, elo: 1700 },
  { id: 6, name: "Ingrid", blurb: "Strong tournament player", skill: 14, movetime: 650, elo: 2000 },
  { id: 7, name: "Valentin", blurb: "Master strength", skill: 18, movetime: 900, elo: 2400 },
  { id: 8, name: "The Archivist", blurb: "Full engine strength", skill: 20, movetime: 1200 },
];

export interface SearchResult {
  best: string | null; // UCI move, e.g. "e2e4" or "e7e8q"; null when no legal move
  cp: number | null; // centipawns from the side to move
  mate: number | null; // moves to mate from the side to move
}

export class Engine {
  private worker: Worker | null = null;
  private lineHandlers: Array<(line: string) => void> = [];
  private queue: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private searching = false;
  private ready: Promise<void>;
  failed = false;

  constructor(source: string | Promise<string>) {
    this.ready = Promise.resolve(source).then((url) => new Promise<void>((resolve) => {
      try {
        this.worker = new Worker(url);
      } catch {
        this.failed = true;
        resolve();
        return;
      }
      this.worker.onmessage = (e: MessageEvent) => {
        const line = typeof e.data === "string" ? e.data : String(e.data);
        for (const h of [...this.lineHandlers]) h(line);
      };
      this.worker.onerror = () => {
        this.failed = true;
        resolve();
      };
      this.waitFor((l) => l === "uciok").then(() => {
        this.send("setoption name Hash value 16");
        this.send("isready");
        return this.waitFor((l) => l === "readyok");
      }).then(() => resolve());
      this.send("uci");
    })).catch(() => {
      this.failed = true;
    });
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  private waitFor(test: (line: string) => boolean): Promise<string> {
    return new Promise((resolve) => {
      const h = (line: string) => {
        if (test(line)) {
          this.lineHandlers = this.lineHandlers.filter((x) => x !== h);
          resolve(line);
        }
      };
      this.lineHandlers.push(h);
    });
  }

  /** Cancel any queued or running search. Pending callers get null. */
  stop() {
    this.generation++;
    if (this.searching) this.send("stop");
  }

  newGame() {
    this.stop();
    this.queue = this.queue.then(async () => {
      await this.ready;
      this.send("ucinewgame");
      this.send("isready");
      await this.waitFor((l) => l === "readyok");
    });
  }

  /** Best move for `fen` at `level` (or full strength when level is null). */
  search(fen: string, level: Level | null, opts: { depth?: number; movetime?: number } = {}): Promise<SearchResult | null> {
    const gen = this.generation;
    const run = async (): Promise<SearchResult | null> => {
      await this.ready;
      if (this.failed || gen !== this.generation) return null;
      const limited = !!level?.elo;
      this.send(`setoption name Skill Level value ${level ? level.skill : 20}`);
      this.send(`setoption name UCI_LimitStrength value ${limited ? "true" : "false"}`);
      if (limited) this.send(`setoption name UCI_Elo value ${level!.elo}`);
      this.send(`position fen ${fen}`);
      const depth = opts.depth ?? level?.depth;
      const movetime = opts.movetime ?? level?.movetime ?? 800;
      let cp: number | null = null;
      let mate: number | null = null;
      const info = (line: string) => {
        if (!line.startsWith("info") || line.includes(" lowerbound") || line.includes(" upperbound")) return;
        const m = line.match(/ score (cp|mate) (-?\d+)/);
        if (!m) return;
        if (m[1] === "cp") { cp = +m[2]; mate = null; } else { mate = +m[2]; cp = null; }
      };
      this.lineHandlers.push(info);
      this.searching = true;
      this.send(depth ? `go depth ${depth} movetime ${movetime}` : `go movetime ${movetime}`);
      const line = await this.waitFor((l) => l.startsWith("bestmove"));
      this.searching = false;
      this.lineHandlers = this.lineHandlers.filter((x) => x !== info);
      if (gen !== this.generation) return null;
      const best = line.split(/\s+/)[1];
      return { best: best && best !== "(none)" ? best : null, cp, mate };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => null);
    return p;
  }
}
