// Harborview's city: a seeded street grid with downtown towers, houses,
// parks and a waterfront, built as a handful of merged meshes.
import * as THREE from "three";

export const P = 72; // distance between road centres
export const ROAD = 16;
export const GRID = 8; // blocks per side
export const SIZE = GRID * P;
export const HALF = ROAD / 2;
export const WATER_Z = -19;
export const EDGE = { x0: -56, x1: SIZE + 56, z0: WATER_Z + 0.6, z1: SIZE + 56 };

export type Kind = "tower" | "mid" | "house" | "park" | "lot" | "station";
export interface Block {
  bx: number;
  bz: number;
  kind: Kind;
  boxes: [number, number, number, number][]; // x0 x1 z0 z1
  trees: [number, number][];
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rand = rng(20261212);

export const blocks: Block[][] = [];
for (let bx = 0; bx < GRID; bx++) {
  blocks[bx] = [];
  for (let bz = 0; bz < GRID; bz++) {
    const dc = Math.hypot(bx - 3.5, bz - 4.5);
    let kind: Kind = dc < 2 ? "tower" : dc < 3.4 ? "mid" : "house";
    const r = rand();
    if (r < 0.12) kind = "park";
    else if (r < 0.19) kind = "lot";
    if ((bx === 3 && bz === 3) || (bx === 6 && bz === 6) || (bx === 1 && bz === 6)) kind = "park";
    if (bx === 1 && bz === 1) kind = "station";
    if (bx === 4 && bz === 0) kind = "lot";
    blocks[bx][bz] = { bx, bz, kind, boxes: [], trees: [] };
  }
}

export const blockAt = (x: number, z: number) => {
  const bx = Math.floor(x / P);
  const bz = Math.floor(z / P);
  return bx >= 0 && bz >= 0 && bx < GRID && bz < GRID ? blocks[bx][bz] : null;
};

/** Is this point on a road (not a block's sidewalk or inside it)? */
export function onRoad(x: number, z: number) {
  const mx = ((x % P) + P) % P;
  const mz = ((z % P) + P) % P;
  return mx < HALF || mx > P - HALF || mz < HALF || mz > P - HALF;
}

// ---------------------------------------------------------------- geometry helper

class Bucket {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  quad(p: number[][], n: number[], uv: number[][], c = [1, 1, 1]) {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[k]);
      this.nor.push(...n);
      this.uv.push(...uv[k]);
      this.col.push(...c);
    }
  }
  /** Four walls and a roof; wall UVs in metres / tile. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, walls: Bucket, tile: number, uOff = 0, c = [1, 1, 1]) {
    const dx = (x1 - x0) / tile;
    const dz = (z1 - z0) / tile;
    const v0 = y0 / tile;
    const v1 = y1 / tile;
    walls.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[uOff, v0], [uOff + dx, v0], [uOff + dx, v1], [uOff, v1]], c);
    walls.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[uOff, v0], [uOff + dx, v0], [uOff + dx, v1], [uOff, v1]], c);
    walls.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[uOff, v0], [uOff + dz, v0], [uOff + dz, v1], [uOff, v1]], c);
    walls.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[uOff, v0], [uOff + dz, v0], [uOff + dz, v1], [uOff, v1]], c);
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[x0 / tile, z1 / tile], [x1 / tile, z1 / tile], [x1 / tile, z0 / tile], [x0 / tile, z0 / tile]], c);
  }
  mesh(mat: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

// ---------------------------------------------------------------- textures

function tex(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, aniso = 4) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, base: string, amt: number, n: number) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = Math.random() * amt - amt / 2;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 100})` : `rgba(0,0,0,${-v / 100})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}
/** One storey, 4 m wide: wall with a window. */
function facade(wall: string, frame: string, glass: string, style: "tall" | "wide" | "house") {
  return tex(64, 64, (g) => {
    speckle(g, 64, 64, wall, 10, 300);
    g.fillStyle = frame;
    if (style === "wide") {
      g.fillRect(0, 14, 64, 34);
      g.fillStyle = glass;
      g.fillRect(0, 17, 64, 28);
      g.fillStyle = frame;
      g.fillRect(30, 17, 4, 28);
    } else if (style === "tall") {
      g.fillRect(14, 8, 36, 46);
      g.fillStyle = glass;
      g.fillRect(17, 11, 30, 40);
      g.fillStyle = "rgba(255,255,255,0.25)";
      g.fillRect(19, 13, 8, 36);
    } else {
      g.fillRect(18, 16, 28, 30);
      g.fillStyle = glass;
      g.fillRect(21, 19, 22, 24);
      g.fillStyle = frame;
      g.fillRect(31, 19, 2, 24);
      g.fillRect(21, 30, 22, 2);
    }
  });
}

export interface CityMeshes {
  group: THREE.Group;
  water: THREE.Mesh;
  coinSpots: [number, number][];
  jobSpots: { courier: [number, number][]; race: [number, number]; taxi: [number, number] };
  parking: [number, number, number][]; // x z heading
  station: [number, number];
  spawn: [number, number, number];
}

export function buildCity(maxAniso: number): CityMeshes {
  const group = new THREE.Group();
  const lambert = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial(o);

  const styles = [
    { m: facade("#c96f4a", "#5a3324", "#2c3e50", "house"), tile: 4 },
    { m: facade("#e8d9b5", "#8c7a5a", "#34495e", "house"), tile: 4 },
    { m: facade("#9fb4c7", "#4a5a6a", "#1f3346", "tall"), tile: 4 },
    { m: facade("#d8d4cc", "#77736b", "#23384f", "wide"), tile: 4 },
    { m: facade("#7d8a96", "#3c4650", "#16283a", "tall"), tile: 4 },
    { m: facade("#f2c9a0", "#a0704a", "#2c3e50", "house"), tile: 4 },
    { m: facade("#a6c4a2", "#55704f", "#22384a", "house"), tile: 4 },
  ];
  const wallBuckets = styles.map(() => new Bucket());
  const roofs = new Bucket();
  const pavers = new Bucket();
  const lawns = new Bucket();
  const curbs = new Bucket();

  const roofTex = tex(64, 64, (g) => speckle(g, 64, 64, "#8a8780", 20, 900));
  const paverTex = tex(128, 128, (g) => {
    speckle(g, 128, 128, "#c9c2b2", 14, 1800);
    g.strokeStyle = "rgba(0,0,0,0.12)";
    g.lineWidth = 2;
    for (let i = 0; i <= 128; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 128);
      g.moveTo(0, i);
      g.lineTo(128, i);
      g.stroke();
    }
  });
  const grassTex = tex(128, 128, (g) => speckle(g, 128, 128, "#6fae55", 30, 4000));
  const asphaltTex = tex(128, 128, (g) => speckle(g, 128, 128, "#4d5054", 22, 3000));
  const curbTex = tex(32, 32, (g) => speckle(g, 32, 32, "#a8a395", 10, 100));
  for (const t of [paverTex, grassTex, asphaltTex, roofTex]) t.anisotropy = maxAniso;

  const coinSpots: [number, number][] = [];
  const parking: [number, number, number][] = [];
  const treeSpots: [number, number, number][] = [];
  const lampSpots: [number, number][] = [];
  let station: [number, number] = [P * 1.5, P * 1.5];

  for (let bx = 0; bx < GRID; bx++)
    for (let bz = 0; bz < GRID; bz++) {
      const b = blocks[bx][bz];
      const x0 = bx * P + HALF;
      const x1 = (bx + 1) * P - HALF;
      const z0 = bz * P + HALF;
      const z1 = (bz + 1) * P - HALF;
      // Raised sidewalk around the block, lawn or paving inside.
      const top = b.kind === "park" ? lawns : pavers;
      curbs.box(x0, x1, 0, 0.14, z0, z1, curbs, 1);
      top.quad([[x0, 0.141, z1], [x1, 0.141, z1], [x1, 0.141, z0], [x0, 0.141, z0]], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]]);
      if (b.kind === "park") pavers.quad([[x0 + 4, 0.15, z1 - 4], [x1 - 4, 0.15, z1 - 4], [x1 - 4, 0.15, z1 - 7], [x0 + 4, 0.15, z1 - 7]], [0, 1, 0], [[0, 0], [10, 0], [10, 1], [0, 1]]);
      lampSpots.push([x0 + 1, z0 + 1], [x1 - 1, z1 - 1]);
      const ix0 = x0 + 4;
      const ix1 = x1 - 4;
      const iz0 = z0 + 4;
      const iz1 = z1 - 4;
      if (b.kind === "park") {
        // Trees scattered, a fountain and a path.
        for (let k = 0; k < 18; k++) {
          const x = ix0 + rand() * (ix1 - ix0);
          const z = iz0 + rand() * (iz1 - iz0);
          if (Math.hypot(x - (x0 + x1) / 2, z - (z0 + z1) / 2) < 9) continue;
          if (z > iz1 - 6) continue;
          treeSpots.push([x, z, 0.8 + rand() * 0.6]);
          b.trees.push([x, z]);
        }
        const cx = (x0 + x1) / 2;
        const cz = (z0 + z1) / 2;
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.3, 0.7, 24), lambert({ color: 0xd8d4cc }));
        ring.position.set(cx, 0.35, cz);
        const pool = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.1, 24), lambert({ color: 0x4aa3d8, emissive: 0x0a2a40 }));
        pool.position.set(cx, 0.66, cz);
        const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 2.2, 10), lambert({ color: 0xd8d4cc }));
        spout.position.set(cx, 1.1, cz);
        ring.castShadow = spout.castShadow = true;
        group.add(ring, pool, spout);
        b.boxes.push([cx - 4, cx + 4, cz - 4, cz + 4]);
        coinSpots.push([cx + 7, cz + 7]);
        continue;
      }
      if (b.kind === "lot") {
        // Car park: lines on asphalt and a row of parked cars.
        curbs.quad([[ix0, 0.15, iz1], [ix1, 0.15, iz1], [ix1, 0.15, iz0], [ix0, 0.15, iz0]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.45, 0.46, 0.48]);
        for (let k = 0; k < 6; k++) {
          const x = ix0 + 5 + k * 7;
          if (rand() < 0.6) parking.push([x, iz0 + 6, 0]);
          if (rand() < 0.5) parking.push([x, iz1 - 6, Math.PI]);
        }
        coinSpots.push([(ix0 + ix1) / 2, (iz0 + iz1) / 2]);
        continue;
      }
      // Buildings on a 2x2 (or 1x1 for towers) set of lots.
      const lots: [number, number, number, number][] = [];
      if (b.kind === "tower" && rand() < 0.6) lots.push([ix0, ix1, iz0, iz1]);
      else {
        const mx = (ix0 + ix1) / 2 + (rand() - 0.5) * 8;
        const mz = (iz0 + iz1) / 2 + (rand() - 0.5) * 8;
        lots.push([ix0, mx - 2, iz0, mz - 2], [mx + 2, ix1, iz0, mz - 2], [ix0, mx - 2, mz + 2, iz1], [mx + 2, ix1, mz + 2, iz1]);
        // The alley gap often hides a token.
        if (rand() < 0.35) coinSpots.push([mx, mz]);
      }
      for (const [lx0, lx1, lz0, lz1] of lots) {
        const inset = b.kind === "house" ? 2 + rand() * 3 : rand() * 2;
        const ax0 = lx0 + inset;
        const ax1 = lx1 - inset * (0.5 + rand());
        const az0 = lz0 + inset;
        const az1 = lz1 - inset * (0.5 + rand());
        if (ax1 - ax0 < 6 || az1 - az0 < 6) continue;
        let h: number;
        let si: number;
        if (b.kind === "station") {
          h = 8;
          si = 3;
          station = [(x0 + x1) / 2, z0 - 2];
        } else if (b.kind === "tower") {
          h = 4 * Math.round(10 + rand() * 18);
          si = [2, 3, 4][Math.floor(rand() * 3)];
        } else if (b.kind === "mid") {
          h = 4 * Math.round(4 + rand() * 6);
          si = [0, 1, 3, 5, 6][Math.floor(rand() * 5)];
        } else {
          h = 4 * Math.round(1 + rand() * 2);
          si = [0, 1, 5, 6][Math.floor(rand() * 4)];
        }
        const shade = 0.88 + rand() * 0.12;
        roofs.box(ax0, ax1, 0, h, az0, az1, wallBuckets[si], 4, Math.floor(rand() * 4) * 0.25, [shade, shade, shade]);
        b.boxes.push([ax0, ax1, az0, az1]);
        if (h > 12 && rand() < 0.7) {
          const cx = (ax0 + ax1) / 2;
          const cz = (az0 + az1) / 2;
          roofs.box(cx - 2, cx + 2, h, h + 2.5, cz - 2, cz + 2, roofs, 4);
        }
        if (b.kind === "house" && rand() < 0.5) {
          treeSpots.push([lx1 - 1.5, lz1 - 1.5, 0.7]);
          b.trees.push([lx1 - 1.5, lz1 - 1.5]);
        }
      }
      if (b.kind === "station") {
        // Blue "police" stripe and sign.
        const sign = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 0.4), lambert({ color: 0x2f6fd0, emissive: 0x0a1f40 }));
        sign.position.set(station[0], 6, z0 + 4 - 0.4);
        group.add(sign);
      }
    }

  // Waterfront promenade and the outer greens.
  pavers.quad([[-56, 0.141, -HALF], [SIZE + 56, 0.141, -HALF], [SIZE + 56, 0.141, WATER_Z], [-56, 0.141, WATER_Z]], [0, 1, 0], [[-14, 0], [(SIZE + 56) / 4, 0], [(SIZE + 56) / 4, 3], [-14, 3]]);
  curbs.box(-56, SIZE + 56, 0, 0.14, WATER_Z, -HALF, curbs, 1);
  const railing = new THREE.Mesh(new THREE.BoxGeometry(SIZE + 112, 0.12, 0.12), lambert({ color: 0x2a2826 }));
  railing.position.set(SIZE / 2, 1.1, WATER_Z + 0.3);
  group.add(railing);
  for (let x = -54; x < SIZE + 56; x += 4) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), railing.material);
    post.position.set(x, 0.6, WATER_Z + 0.3);
    group.add(post);
  }
  for (let i = 0; i < 6; i++) coinSpots.push([40 + i * 100, WATER_Z + 3]);
  for (let k = 0; k < 160; k++) {
    // Trees around the edges of town.
    const side = k % 3;
    const t = rand();
    const d = HALF + 8 + rand() * 38;
    const [x, z] = side === 0 ? [-d, t * SIZE] : side === 1 ? [SIZE + d, t * SIZE] : [t * (SIZE + 100) - 50, SIZE + d];
    treeSpots.push([x, z, 0.9 + rand() * 0.6]);
  }
  coinSpots.push([-30, SIZE / 2], [SIZE + 30, SIZE / 3], [SIZE / 2, SIZE + 30]);

  const vc = { vertexColors: true };
  wallBuckets.forEach((b, i) => {
    const t = styles[i].m;
    t.anisotropy = maxAniso;
    group.add(b.mesh(lambert({ map: t, ...vc })));
  });
  group.add(roofs.mesh(lambert({ map: roofTex, ...vc })));
  const pv = pavers.mesh(lambert({ map: paverTex, ...vc }));
  pv.castShadow = false;
  const lw = lawns.mesh(lambert({ map: grassTex, ...vc }));
  lw.castShadow = false;
  const cb = curbs.mesh(lambert({ map: curbTex, ...vc }));
  cb.castShadow = false;
  group.add(pv, lw, cb);

  // Ground: asphalt under the streets, grass beyond.
  asphaltTex.repeat.set((SIZE + 16) / 6, (SIZE + 16) / 6);
  const streets = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 16, SIZE + 16).rotateX(-Math.PI / 2), lambert({ map: asphaltTex }));
  streets.position.set(SIZE / 2, 0, SIZE / 2);
  streets.receiveShadow = true;
  const gtex = grassTex.clone();
  gtex.repeat.set(200, 200);
  gtex.needsUpdate = true;
  // Grass sits well below the streets (no flicker) and stops at the sea wall.
  const field = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), lambert({ map: gtex }));
  field.position.set(SIZE / 2, -0.25, WATER_Z + 800);
  field.receiveShadow = true;
  group.add(streets, field);

  // Road markings: one quad per stretch between junctions.
  const markTex = tex(512, 128, (g) => {
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = "#f2c063";
    for (let x = 40; x < 470; x += 48) g.fillRect(x, 61, 26, 6);
    g.fillStyle = "rgba(244,241,234,0.9)";
    g.fillRect(0, 6, 512, 3);
    g.fillRect(0, 119, 512, 3);
    for (let y = 12; y < 118; y += 14) {
      g.fillRect(4, y, 22, 8);
      g.fillRect(486, y, 22, 8);
    }
  });
  markTex.wrapS = markTex.wrapT = THREE.ClampToEdgeWrapping;
  const marks = new Bucket();
  for (let k = 0; k <= GRID; k++)
    for (let c = 0; c < GRID; c++) {
      const a = c * P + HALF;
      const e = (c + 1) * P - HALF;
      const s = k * P;
      const y = 0.012;
      marks.quad([[a, y, s + HALF], [e, y, s + HALF], [e, y, s - HALF], [a, y, s - HALF]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      marks.quad([[s - HALF, y, a], [s - HALF, y, e], [s + HALF, y, e], [s + HALF, y, a]], [0, 1, 0], [[0, 1], [1, 1], [1, 0], [0, 0]]);
    }
  const mk = marks.mesh(lambert({ map: markTex, transparent: true, depthWrite: false }));
  mk.castShadow = false;
  group.add(mk);

  // Trees (instanced) and street lamps.
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 2.6, 6).translate(0, 1.3, 0), lambert({ color: 0x6e4b2c }), treeSpots.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.3, 0).translate(0, 4, 0), lambert({ color: 0xffffff, flatShading: true }), treeSpots.length);
  const m4 = new THREE.Matrix4();
  const greens = [0x4f9a45, 0x3f8f3a, 0x5aa33f, 0x6aaa48, 0x3a7a3a];
  treeSpots.forEach(([x, z, s], i) => {
    m4.makeRotationY(rand() * 6).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0.14, z);
    trunk.setMatrixAt(i, m4);
    crown.setMatrixAt(i, m4);
    crown.setColorAt(i, new THREE.Color(greens[i % greens.length]));
  });
  trunk.castShadow = crown.castShadow = true;
  group.add(trunk, crown);
  const lampGeo = new THREE.CylinderGeometry(0.09, 0.12, 6, 6).translate(0, 3, 0);
  const lamps = new THREE.InstancedMesh(lampGeo, lambert({ color: 0x3a3a3e }), lampSpots.length);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.2, 0.9).translate(0, 6, 0), lambert({ color: 0xfff1c4, emissive: 0xffe08a, emissiveIntensity: 0.4 }), lampSpots.length);
  lampSpots.forEach(([x, z], i) => {
    m4.makeTranslation(x, 0.14, z);
    lamps.setMatrixAt(i, m4);
    heads.setMatrixAt(i, m4);
  });
  group.add(lamps, heads);

  // The harbour.
  const waterTex = tex(128, 128, (g) => {
    speckle(g, 128, 128, "#3d8fc4", 26, 2500);
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 2;
    for (let y = 8; y < 128; y += 16) {
      g.beginPath();
      for (let x = 0; x <= 128; x += 8) g.lineTo(x, y + Math.sin(x / 10 + y) * 2);
      g.stroke();
    }
  });
  waterTex.repeat.set(120, 60);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1200).rotateX(-Math.PI / 2), lambert({ map: waterTex, color: 0xffffff }));
  water.position.set(SIZE / 2, -0.6, WATER_Z - 600);
  group.add(water);
  const sea = new THREE.Mesh(new THREE.BoxGeometry(SIZE + 112, 0.8, 0.5), lambert({ color: 0x8c8576 }));
  sea.position.set(SIZE / 2, -0.25, WATER_Z);
  group.add(sea);
  for (let i = 0; i < 5; i++) {
    const boat = new THREE.Group();
    const hullCol = [0xf4f1ea, 0xd9472b, 0x2f6fd0][i % 3];
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 9), lambert({ color: hullCol }));
    hull.position.y = 0.2;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 3), lambert({ color: 0xf4f1ea }));
    cabin.position.set(0, 1.4, -0.8);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7), lambert({ color: 0x2a2826 }));
    mast.position.set(0, 4, 1);
    boat.add(hull, cabin, mast);
    boat.position.set(60 + i * 110 + rand() * 30, -0.4, WATER_Z - 18 - rand() * 50);
    boat.rotation.y = rand() * 0.6 - 0.3;
    boat.userData.bob = rand() * 6;
    boat.name = "boat";
    group.add(boat);
  }

  const courier: [number, number][] = [
    [P * 2 + HALF + 2, P * 0 + 12],
    [P * 6 - HALF - 2, P * 4 + 12],
    [P * 1 + 12, P * 7 - HALF - 2],
  ];
  return {
    group,
    water,
    coinSpots,
    jobSpots: { courier, race: [P * 4 + 20, WATER_Z + 6], taxi: [P * 5 + 12, P * 2 + HALF + 2] },
    parking,
    station,
    spawn: [P * 3 + 20, P * 1 - HALF - 2.5, Math.PI / 2],
  };
}

/** Push a circle out of any building or fountain it overlaps. Returns the push normal, or null. */
export function collide(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number; depth: number } | null {
  const bx0 = Math.floor((x - r - 1) / P);
  const bx1 = Math.floor((x + r + 1) / P);
  const bz0 = Math.floor((z - r - 1) / P);
  const bz1 = Math.floor((z + r + 1) / P);
  let hit: { x: number; z: number; nx: number; nz: number; depth: number } | null = null;
  for (let bx = bx0; bx <= bx1; bx++)
    for (let bz = bz0; bz <= bz1; bz++) {
      const b = bx >= 0 && bz >= 0 && bx < GRID && bz < GRID ? blocks[bx][bz] : null;
      if (!b) continue;
      for (const [x0, x1, z0, z1] of b.boxes) {
        const cx = Math.max(x0, Math.min(x, x1));
        const cz = Math.max(z0, Math.min(z, z1));
        let dx = x - cx;
        let dz = z - cz;
        let d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d < 1e-6) {
          // Centre is inside: push out along the shortest side.
          const opts = [
            [x - x0, -1, 0],
            [x1 - x, 1, 0],
            [z - z0, 0, -1],
            [z1 - z, 0, 1],
          ].sort((a, c) => a[0] - c[0])[0];
          dx = opts[1];
          dz = opts[2];
          d = 0;
          const depth = opts[0] + r;
          x += dx * depth;
          z += dz * depth;
          hit = { x, z, nx: dx, nz: dz, depth };
          continue;
        }
        const nx = dx / d;
        const nz = dz / d;
        const depth = r - d;
        x += nx * depth;
        z += nz * depth;
        hit = { x, z, nx, nz, depth };
      }
      for (const [tx, tz] of b.trees) {
        const dx = x - tx;
        const dz = z - tz;
        const d = Math.hypot(dx, dz);
        const rr = r + 0.4;
        if (d < rr && d > 1e-6) {
          x += (dx / d) * (rr - d);
          z += (dz / d) * (rr - d);
          hit = { x, z, nx: dx / d, nz: dz / d, depth: rr - d };
        }
      }
    }
  // Town edges and the sea wall.
  if (x < EDGE.x0 + r) hit = { x: EDGE.x0 + r, z, nx: 1, nz: 0, depth: EDGE.x0 + r - x };
  if (x > EDGE.x1 - r) hit = { x: EDGE.x1 - r, z, nx: -1, nz: 0, depth: x - EDGE.x1 + r };
  if (z < EDGE.z0 + r) hit = { x: hit?.x ?? x, z: EDGE.z0 + r, nx: 0, nz: 1, depth: EDGE.z0 + r - z };
  if (z > EDGE.z1 - r) hit = { x: hit?.x ?? x, z: EDGE.z1 - r, nx: 0, nz: -1, depth: z - EDGE.z1 + r };
  return hit;
}
