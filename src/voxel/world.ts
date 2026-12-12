// Blockhaven's world: block types, seeded terrain generation and chunk layout.
// Shared by the page and the meshing worker, so both build identical worlds.

export const CS = 16; // chunk size in x and z
export const H = 96; // world height
export const SEA = 30;

export const AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  SAND = 4,
  WATER = 5,
  LOG = 6,
  LEAVES = 7,
  PLANKS = 8,
  GLASS = 9,
  BRICK = 10,
  SNOW = 11,
  COBBLE = 12;

/** Atlas tiles for [top, side, bottom], and how the block behaves. */
export const BLOCKS: { name: string; tiles: [number, number, number]; solid: boolean; see: boolean }[] = [];
const def = (id: number, name: string, tiles: [number, number, number], solid = true, see = false) =>
  (BLOCKS[id] = { name, tiles, solid, see });
def(AIR, "Air", [0, 0, 0], false, true);
def(GRASS, "Grass", [0, 1, 2]);
def(DIRT, "Dirt", [2, 2, 2]);
def(STONE, "Stone", [3, 3, 3]);
def(SAND, "Sand", [4, 4, 4]);
def(WATER, "Water", [5, 5, 5], false, true);
def(LOG, "Log", [7, 6, 7]);
def(LEAVES, "Leaves", [8, 8, 8], true, true);
def(PLANKS, "Planks", [9, 9, 9]);
def(GLASS, "Glass", [10, 10, 10], true, true);
def(BRICK, "Brick", [11, 11, 11]);
def(SNOW, "Snow", [12, 13, 2]);
def(COBBLE, "Cobblestone", [14, 14, 14]);

export const HOTBAR = [GRASS, DIRT, STONE, COBBLE, PLANKS, LOG, GLASS, BRICK, SAND];

export const idx = (x: number, y: number, z: number) => (y * CS + z) * CS + x;
export const key = (cx: number, cz: number) => `${cx},${cz}`;

// ---------------------------------------------------------------- noise

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}
function smooth(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, seed: number, oct: number) {
  let s = 0;
  let amp = 1;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    s += smooth(x * f, y * f, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm; // 0..1
}

export function heightAt(x: number, z: number, seed: number) {
  const cont = fbm(x / 260, z / 260, seed, 3); // land vs sea
  const hills = fbm(x / 70, z / 70, seed + 7, 4);
  const ridge = 1 - Math.abs(fbm(x / 150, z / 150, seed + 13, 4) * 2 - 1);
  const mount = Math.max(0, cont - 0.52) * 2.2 * ridge ** 2;
  return Math.floor(SEA - 9 + cont * 22 + hills * 9 + mount * 46);
}
/** Trees grow in woods and stand alone on open grass. */
export const treeAt = (x: number, z: number, seed: number) => {
  const woods = fbm(x / 90, z / 90, seed + 31, 2);
  const chance = 0.0025 + Math.max(0, woods - 0.5) * 0.09;
  return hash(x, z, seed + 999) < chance;
};
/** True when no tree trunk or canopy covers this column. */
export const clearOfTrees = (x: number, z: number, seed: number) => {
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (treeAt(x + dx, z + dz, seed)) return false;
  return true;
};

/** Generate one chunk's blocks (no edits applied). */
export function generate(cx: number, cz: number, seed: number): Uint8Array {
  const d = new Uint8Array(CS * CS * H);
  const x0 = cx * CS;
  const z0 = cz * CS;
  const hts: number[] = [];
  for (let z = 0; z < CS; z++)
    for (let x = 0; x < CS; x++) {
      const h = Math.min(H - 8, heightAt(x0 + x, z0 + z, seed));
      hts.push(h);
      const beach = h <= SEA + 1;
      const snowy = h > 64 + hash(x0 + x, z0 + z, seed + 5) * 4;
      for (let y = 0; y <= Math.max(h, SEA); y++) {
        let b = AIR;
        if (y <= h) {
          if (y === h) b = beach ? SAND : snowy ? SNOW : h > 58 ? STONE : GRASS;
          else if (y > h - 4) b = beach ? SAND : h > 58 && !snowy ? STONE : DIRT;
          else b = STONE;
        } else if (y <= SEA) b = WATER;
        d[idx(x, y, z)] = b;
      }
    }
  // Trees: look two blocks past the edges so canopies cross chunk borders cleanly.
  for (let z = -2; z < CS + 2; z++)
    for (let x = -2; x < CS + 2; x++) {
      const wx = x0 + x;
      const wz = z0 + z;
      if (!treeAt(wx, wz, seed)) continue;
      const h = heightAt(wx, wz, seed);
      if (h <= SEA + 1 || h > 56) continue;
      const tall = 4 + Math.floor(hash(wx, wz, seed + 3) * 3);
      const put = (px: number, py: number, pz: number, b: number, soft: boolean) => {
        if (px < 0 || px >= CS || pz < 0 || pz >= CS || py < 0 || py >= H) return;
        const i = idx(px, py, pz);
        if (soft && d[i] !== AIR) return;
        d[i] = b;
      };
      for (let ly = tall - 2; ly <= tall + 1; ly++) {
        const r = ly >= tall ? 1 : 2;
        for (let dz = -r; dz <= r; dz++)
          for (let dx = -r; dx <= r; dx++) {
            if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && hash(wx + dx, wz + dz + ly, seed) < 0.6) continue;
            put(x + dx, h + ly, z + dz, LEAVES, true);
          }
      }
      for (let ly = 1; ly <= tall; ly++) put(x, h + ly, z, LOG, false);
    }
  return d;
}
