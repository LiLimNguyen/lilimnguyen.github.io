// Builds chunk meshes off the main thread so the game never stutters while the
// world loads. Keeps its own copy of every chunk it has touched (edits applied).
import { AIR, BLOCKS, CS, H, LEAVES, WATER, generate, idx, key } from "./world";

type Edits = Record<string, number>; // "x,y,z" -> block
let seed = 1;
let edits: Edits = {};
const chunks = new Map<string, Uint8Array>();

function chunk(cx: number, cz: number): Uint8Array {
  const k = key(cx, cz);
  let d = chunks.get(k);
  if (!d) {
    d = generate(cx, cz, seed);
    const x0 = cx * CS;
    const z0 = cz * CS;
    for (const [p, b] of Object.entries(edits)) {
      const [x, y, z] = p.split(",").map(Number);
      if (x >= x0 && x < x0 + CS && z >= z0 && z < z0 + CS) d[idx(x - x0, y, z - z0)] = b;
    }
    chunks.set(k, d);
  }
  return d;
}

// Face corners: [x, y, z, u, v], wound so faces point outwards.
const FACES: { n: [number, number, number]; c: number[][]; shade: number; tile: 0 | 1 | 2 }[] = [
  { n: [-1, 0, 0], c: [[0, 1, 0, 0, 1], [0, 0, 0, 0, 0], [0, 1, 1, 1, 1], [0, 0, 1, 1, 0]], shade: 0.78, tile: 1 },
  { n: [1, 0, 0], c: [[1, 1, 1, 0, 1], [1, 0, 1, 0, 0], [1, 1, 0, 1, 1], [1, 0, 0, 1, 0]], shade: 0.78, tile: 1 },
  { n: [0, -1, 0], c: [[1, 0, 1, 1, 0], [0, 0, 1, 0, 0], [1, 0, 0, 1, 1], [0, 0, 0, 0, 1]], shade: 0.55, tile: 2 },
  { n: [0, 1, 0], c: [[0, 1, 1, 1, 1], [1, 1, 1, 0, 1], [0, 1, 0, 1, 0], [1, 1, 0, 0, 0]], shade: 1, tile: 0 },
  { n: [0, 0, -1], c: [[1, 0, 0, 0, 0], [0, 0, 0, 1, 0], [1, 1, 0, 0, 1], [0, 1, 0, 1, 1]], shade: 0.88, tile: 1 },
  { n: [0, 0, 1], c: [[0, 0, 1, 0, 0], [1, 0, 1, 1, 0], [0, 1, 1, 0, 1], [1, 1, 1, 1, 1]], shade: 0.88, tile: 1 },
];
const AO = [0.5, 0.68, 0.84, 1];
const T = 4; // atlas is T x T tiles
const INSET = 0.002;

function mesh(cx: number, cz: number) {
  const me = chunk(cx, cz);
  const near = new Map<string, Uint8Array>();
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) near.set(key(dx, dz), chunk(cx + dx, cz + dz));
  const get = (x: number, y: number, z: number) => {
    if (y < 0) return 3;
    if (y >= H) return AIR;
    const dx = x < 0 ? -1 : x >= CS ? 1 : 0;
    const dz = z < 0 ? -1 : z >= CS ? 1 : 0;
    return near.get(key(dx, dz))![idx(x - dx * CS, y, z - dz * CS)];
  };
  const opaqueSolid = (b: number) => b !== AIR && !BLOCKS[b].see;
  const out = { solid: newBuf(), water: newBuf() };
  for (let y = 0; y < H; y++)
    for (let z = 0; z < CS; z++)
      for (let x = 0; x < CS; x++) {
        const b = me[idx(x, y, z)];
        if (b === AIR) continue;
        const info = BLOCKS[b];
        const buf = b === WATER ? out.water : out.solid;
        for (const f of FACES) {
          const nb = get(x + f.n[0], y + f.n[1], z + f.n[2]);
          if (b === WATER) {
            if (nb !== AIR && !(nb !== WATER && BLOCKS[nb].see && nb !== LEAVES)) continue;
          } else if (nb !== AIR && (nb === b || !BLOCKS[nb].see)) continue;
          const tile = info.tiles[f.tile];
          const u0 = (tile % T) / T;
          const v0 = 1 - (Math.floor(tile / T) + 1) / T;
          const base = buf.n;
          const ao: number[] = [];
          const ox = x + f.n[0];
          const oy = y + f.n[1];
          const oz = z + f.n[2];
          // Water's top sits a little low when nothing is above it.
          const sink = b === WATER && f.n[1] === 1 && get(x, y + 1, z) !== WATER ? 0.12 : 0;
          for (const c of f.c) {
            let a = 3;
            if (b !== WATER) {
              // Ambient occlusion: darken corners tucked against solid blocks.
              const s = [0, 1, 2].filter((ax) => f.n[ax] === 0);
              const d1 = [0, 0, 0];
              const d2 = [0, 0, 0];
              d1[s[0]] = c[s[0]] ? 1 : -1;
              d2[s[1]] = c[s[1]] ? 1 : -1;
              const s1 = opaqueSolid(get(ox + d1[0], oy + d1[1], oz + d1[2])) ? 1 : 0;
              const s2 = opaqueSolid(get(ox + d2[0], oy + d2[1], oz + d2[2])) ? 1 : 0;
              const cc = opaqueSolid(get(ox + d1[0] + d2[0], oy + d1[1] + d2[1], oz + d1[2] + d2[2])) ? 1 : 0;
              a = s1 && s2 ? 0 : 3 - (s1 + s2 + cc);
            }
            ao.push(a);
            const light = Math.round(255 * f.shade * AO[a]);
            buf.pos.push(x + c[0], y + c[1] - (c[1] ? sink : 0), z + c[2]);
            buf.uv.push(u0 + INSET + c[3] * (1 / T - 2 * INSET), v0 + INSET + c[4] * (1 / T - 2 * INSET));
            buf.col.push(light, light, light);
          }
          buf.n += 4;
          // Split the quad along the brighter diagonal so shading stays smooth.
          if (ao[0] + ao[3] > ao[1] + ao[2]) buf.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
          else buf.idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
        }
      }
  const pack = (b: ReturnType<typeof newBuf>) => ({
    pos: new Float32Array(b.pos),
    uv: new Float32Array(b.uv),
    col: new Uint8Array(b.col),
    idx: new Uint32Array(b.idx),
  });
  const solid = pack(out.solid);
  const water = pack(out.water);
  const data = me.slice();
  (self as unknown as Worker).postMessage({ type: "chunk", cx, cz, data, solid, water }, [
    data.buffer,
    ...[solid, water].flatMap((m) => [m.pos.buffer, m.uv.buffer, m.col.buffer, m.idx.buffer]),
  ]);
}
function newBuf() {
  return { pos: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[], n: 0 };
}

self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === "init") {
    seed = m.seed;
    edits = m.edits;
    chunks.clear();
  } else if (m.type === "chunk") mesh(m.cx, m.cz);
  else if (m.type === "edit") {
    edits[`${m.x},${m.y},${m.z}`] = m.b;
    const cx = Math.floor(m.x / CS);
    const cz = Math.floor(m.z / CS);
    chunk(cx, cz)[idx(m.x - cx * CS, m.y, m.z - cz * CS)] = m.b;
    for (const [dx, dz] of m.remesh as [number, number][]) mesh(cx + dx, cz + dz);
  } else if (m.type === "drop") {
    // Forget far-away chunks to keep memory flat on long walks.
    const keep = new Set((m.keep as string[]) ?? []);
    for (const k of chunks.keys()) if (!keep.has(k)) chunks.delete(k);
  }
};
