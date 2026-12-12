// Blockhaven's block textures, painted in code as 16x16 pixel art (no image files).
// Atlas layout: 4 x 4 tiles, numbered left to right, top to bottom.

export const TILE = 16;
export const GRID = 4;

let s = 12345;
const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

type Px = (x: number, y: number) => [number, number, number, number?];
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const vary = (c: [number, number, number], k: number): [number, number, number] => c.map((v) => Math.max(0, Math.min(255, v + k))) as [number, number, number];
const noisy = (base: string, amt: number): Px => {
  const c = hex(base);
  return () => vary(c, (rnd() - 0.5) * amt);
};

const grassTop = noisy("#6fb04a", 36);
const dirt = noisy("#8a5f3c", 30);
const stone = noisy("#8d8d8f", 26);
const sand = noisy("#e3d09a", 22);
const snow = noisy("#f4f7fb", 12);

const tiles: Px[] = [
  grassTop,
  (x, y) => {
    // Grass side: dirt with a ragged green fringe.
    const edge = 3 + ((x * 7 + 3) % 3 === 0 ? 1 : 0) + (x % 5 === 0 ? 1 : 0);
    return y < edge ? grassTop(x, y) : dirt(x, y);
  },
  dirt,
  (x, y) => {
    const c = stone(x, y) as [number, number, number];
    return (x * 3 + y * 5) % 11 === 0 ? vary(c, -30) : c;
  },
  sand,
  (_x, y) => [...vary(hex("#3a7fd0"), (rnd() - 0.5) * 18 + (y % 4 === 0 ? 10 : 0)), 200] as [number, number, number, number],
  (x) => vary(hex("#6e4b2c"), (x % 4 === 0 ? -22 : 0) + (rnd() - 0.5) * 16), // log side: bark stripes
  (x, y) => {
    const r = Math.hypot(x - 7.5, y - 7.5);
    return r > 6.8 ? vary(hex("#6e4b2c"), (rnd() - 0.5) * 16) : vary(hex("#b98b58"), Math.floor(r) % 2 ? -14 : 6);
  },
  () => (rnd() < 0.12 ? [0, 0, 0, 0] : [...vary(hex("#3f8f3a"), (rnd() - 0.5) * 50), 255] as [number, number, number, number]),
  (x, y) => vary(hex("#b88a55"), (y % 4 === 3 ? -38 : 0) + ((y >> 2) % 2 ? (x === 5 ? -28 : 0) : x === 12 ? -28 : 0) + (rnd() - 0.5) * 12),
  (x, y) => {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const glint = (x - y === 3 || x - y === 4) && x > 4 && x < 12;
    return edge ? [200, 225, 235, 255] : glint ? [255, 255, 255, 150] : [190, 225, 240, 40];
  },
  (x, y) => {
    const row = y >> 2;
    const mortar = y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7;
    return mortar ? vary(hex("#d8d0c0"), (rnd() - 0.5) * 10) : vary(hex("#b4553c"), (rnd() - 0.5) * 24);
  },
  snow,
  (x, y) => (y < 4 - (x % 3 === 0 ? 1 : 0) ? snow(x, y) : dirt(x, y)),
  (x, y) => {
    // Cobblestone: rounded stones with dark joints.
    const cx = (x + (y >> 2) * 3) % 6;
    const joint = cx === 0 || y % 5 === 0;
    return joint ? vary(hex("#5d5d60"), (rnd() - 0.5) * 10) : vary(hex("#9a9a9c"), (rnd() - 0.5) * 30);
  },
];

/** The whole atlas as a canvas. */
export function makeAtlas(): HTMLCanvasElement {
  s = 12345;
  const c = document.createElement("canvas");
  c.width = c.height = TILE * GRID;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(c.width, c.height);
  tiles.forEach((px, t) => {
    const ox = (t % GRID) * TILE;
    const oy = Math.floor(t / GRID) * TILE;
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const [r, g, b, a = 255] = px(x, y);
        const i = ((oy + y) * c.width + ox + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
        img.data[i + 3] = a;
      }
  });
  ctx.putImageData(img, 0, 0);
  return c;
}

/** A small isometric picture of a block, for the hotbar. */
export function blockIcon(atlas: HTMLCanvasElement, tiles: [number, number, number], size = 48): string {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const src = (t: number) => [(t % GRID) * TILE, Math.floor(t / GRID) * TILE] as const;
  const h = size / 2;
  const q = size / 4;
  const face = (t: number, m: [number, number, number, number, number, number], dark: number) => {
    ctx.save();
    ctx.setTransform(...m);
    const [sx, sy] = src(t);
    ctx.drawImage(atlas, sx, sy, TILE, TILE, 0, 0, 1, 1);
    ctx.fillStyle = `rgba(0,0,0,${dark})`;
    ctx.fillRect(0, 0, 1, 1);
    ctx.restore();
  };
  face(tiles[0], [h, q, -h, q, h, 0], 0); // top
  face(tiles[1], [h, q, 0, h, 0, q], 0.22); // left
  face(tiles[1], [h, -q, 0, h, h, h], 0.38); // right
  return c.toDataURL();
}
