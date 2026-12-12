import "@fontsource/oswald/latin-600.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "../shared/base.css";
import "./voxel.css";
import * as THREE from "three";
import MesherWorker from "./mesher.worker.ts?worker&inline";
import { AIR, BLOCKS, CS, H, HOTBAR, SEA, WATER, clearOfTrees, heightAt, idx, key } from "./world";
import { blockIcon, makeAtlas } from "./textures";
import { knock, setSoundEnabled, unlockAudio } from "../shared/sound";
import { registerOfflineApp } from "../shared/offline-app";
import { requireWebGL } from "../shared/webgl";

registerOfflineApp("../sw.js");
const HOME_HREF = import.meta.env.MODE === "offline" ? "index.html" : "../";
if (!requireWebGL("Blockhaven", "blockhaven/", HOME_HREF)) throw new Error("WebGL is not available here");
const SAVE_KEY = "gameroom.blockhaven.v1";
const touch = matchMedia("(pointer: coarse)").matches;

// ---------------------------------------------------------------- page

document.body.classList.add("bh-body");
document.body.innerHTML = `
<div class="bh">
  <canvas class="bh-view"></canvas>
  <div class="bh-cross" aria-hidden="true"></div>
  <a class="bh-back" href="${HOME_HREF}" aria-label="All games">‹ Games</a>
  <button class="bh-pause-btn" aria-label="Pause">II</button>
  <div class="bh-hotbar" role="listbox" aria-label="Blocks"></div>
  <div class="bh-touch" hidden>
    <div class="bh-stick"><i></i></div>
    <button class="bh-btn bh-jump" aria-label="Jump">▲</button>
    <button class="bh-btn bh-dig" aria-label="Break block">⛏</button>
    <button class="bh-btn bh-place" aria-label="Place block">■</button>
  </div>
  <div class="bh-menu">
    <div class="bh-card">
      <h1>Blockhaven</h1>
      <p class="bh-sub">Dig, build and explore a world that goes on forever.</p>
      <button class="bh-play">Play</button>
      <ul class="bh-help">${
        touch
          ? "<li>Left stick: walk. Drag the right side: look around.</li><li>⛏ breaks the block in the middle of the screen, ■ places one. ▲ jumps.</li><li>Tap the bar at the bottom to choose a block.</li>"
          : "<li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk, mouse looks around, <kbd>Space</kbd> jumps, <kbd>Shift</kbd> sprints.</li><li>Left click breaks a block, right click places one.</li><li><kbd>1</kbd>–<kbd>9</kbd> or the mouse wheel choose a block. <kbd>Esc</kbd> pauses.</li>"
      }</ul>
      <div class="bh-row">
        <label class="bh-sound"><input type="checkbox" checked /> Sound</label>
        <button class="bh-new">New world</button>
      </div>
    </div>
  </div>
</div>`;
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>(".bh-view");
const menu = $(".bh-menu");
const hotbarEl = $(".bh-hotbar");

// ---------------------------------------------------------------- save

type Save = { seed: number; edits: Record<string, number>; p?: [number, number, number, number, number]; slot?: number };
function load(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null");
    if (s && typeof s.seed === "number") return s;
  } catch {
    /* no storage */
  }
  return { seed: Math.floor(Math.random() * 1e9), edits: {} };
}
let save = load();
let saveTimer = 0;
function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    save.p = [player.x, player.y, player.z, yaw, pitch];
    save.slot = slot;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      /* storage full or blocked: keep playing */
    }
  }, 400);
}

// ---------------------------------------------------------------- three.js

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
const scene = new THREE.Scene();
const SKY = new THREE.Color("#9fd0ea");
scene.background = SKY;
const VIEW = touch ? 4 : 6; // chunks
scene.fog = new THREE.Fog(SKY, (VIEW - 1.5) * CS * 0.7, (VIEW - 0.5) * CS);
const camera = new THREE.PerspectiveCamera(72, 1, 0.08, VIEW * CS * 1.5);

const atlasCanvas = makeAtlas();
const atlas = new THREE.CanvasTexture(atlasCanvas);
atlas.magFilter = THREE.NearestFilter;
atlas.minFilter = THREE.NearestFilter;
atlas.colorSpace = THREE.SRGBColorSpace;
const solidMat = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 });
const waterMat = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide });

// Soft clouds drifting overhead.
const clouds = new THREE.Group();
{
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, fog: false });
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(8 + Math.random() * 22, 2, 6 + Math.random() * 16);
    m.position.set((Math.random() - 0.5) * 400, H + 10 + Math.random() * 6, (Math.random() - 0.5) * 400);
    clouds.add(m);
  }
  scene.add(clouds);
}

const outline = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: "#1e1c19", transparent: true, opacity: 0.7 }),
);
outline.visible = false;
scene.add(outline);

// ---------------------------------------------------------------- chunks

type Chunk = { data: Uint8Array; solid?: THREE.Mesh; water?: THREE.Mesh };
const chunks = new Map<string, Chunk>();
const pending = new Set<string>();
const worker = new MesherWorker();
worker.postMessage({ type: "init", seed: save.seed, edits: save.edits });

function geometry(m: { pos: Float32Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array }) {
  if (!m.idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(m.col, 3, true));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.computeBoundingSphere();
  return g;
}
worker.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type !== "chunk") return;
  const k = key(m.cx, m.cz);
  pending.delete(k);
  const old = chunks.get(k);
  for (const mesh of [old?.solid, old?.water]) {
    if (!mesh) continue;
    scene.remove(mesh);
    mesh.geometry.dispose();
  }
  const c: Chunk = { data: m.data };
  const place = (g: THREE.BufferGeometry | null, mat: THREE.Material) => {
    if (!g) return undefined;
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(m.cx * CS, 0, m.cz * CS);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    return mesh;
  };
  c.solid = place(geometry(m.solid), solidMat);
  c.water = place(geometry(m.water), waterMat);
  if (c.water) c.water.renderOrder = 1;
  chunks.set(k, c);
};

function block(x: number, y: number, z: number): number {
  if (y < 0) return 3;
  if (y >= H) return AIR;
  const cx = Math.floor(x / CS);
  const cz = Math.floor(z / CS);
  const c = chunks.get(key(cx, cz));
  if (!c) return y <= heightAt(Math.floor(x), Math.floor(z), save.seed) ? 3 : AIR; // not loaded yet: pretend solid ground
  return c.data[idx(Math.floor(x) - cx * CS, Math.floor(y), Math.floor(z) - cz * CS)];
}
const solidAt = (x: number, y: number, z: number) => BLOCKS[block(x, y, z)].solid;

let lastStream = "";
function stream() {
  const pcx = Math.floor(player.x / CS);
  const pcz = Math.floor(player.z / CS);
  const here = `${pcx},${pcz}`;
  // Ask for missing chunks nearest first, a few at a time.
  const want: [number, number, number][] = [];
  for (let dz = -VIEW; dz <= VIEW; dz++)
    for (let dx = -VIEW; dx <= VIEW; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > VIEW + 0.5) continue;
      const k = key(pcx + dx, pcz + dz);
      if (!chunks.has(k) && !pending.has(k)) want.push([pcx + dx, pcz + dz, d]);
    }
  want.sort((a, b) => a[2] - b[2]);
  for (const [cx, cz] of want.slice(0, Math.max(0, 3 - pending.size))) {
    pending.add(key(cx, cz));
    worker.postMessage({ type: "chunk", cx, cz });
  }
  if (here === lastStream) return;
  lastStream = here;
  // Drop chunks well out of sight.
  const keep: string[] = [];
  for (const [k, c] of chunks) {
    const [cx, cz] = k.split(",").map(Number);
    if (Math.hypot(cx - pcx, cz - pcz) > VIEW + 2.5) {
      for (const mesh of [c.solid, c.water]) {
        if (!mesh) continue;
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      chunks.delete(k);
    } else keep.push(k);
  }
  const workerKeep: string[] = [];
  for (const k of keep) {
    const [cx, cz] = k.split(",").map(Number);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) workerKeep.push(key(cx + dx, cz + dz));
  }
  worker.postMessage({ type: "drop", keep: workerKeep });
}

function setBlock(x: number, y: number, z: number, b: number) {
  const cx = Math.floor(x / CS);
  const cz = Math.floor(z / CS);
  const c = chunks.get(key(cx, cz));
  if (!c || y < 1 || y >= H) return;
  const lx = x - cx * CS;
  const lz = z - cz * CS;
  c.data[idx(lx, y, lz)] = b;
  save.edits[`${x},${y},${z}`] = b;
  const remesh: [number, number][] = [[0, 0]];
  if (lx === 0) remesh.push([-1, 0]);
  if (lx === CS - 1) remesh.push([1, 0]);
  if (lz === 0) remesh.push([0, -1]);
  if (lz === CS - 1) remesh.push([0, 1]);
  worker.postMessage({ type: "edit", x, y, z, b, remesh });
  persist();
}

// ---------------------------------------------------------------- player

const player = { x: 0.5, y: 0, z: 0.5, vx: 0, vy: 0, vz: 0, ground: false, inWater: false };
let yaw = 0;
let pitch = 0;
const W2 = 0.3;
const HT = 1.8;
const EYE = 1.62;
function spawn() {
  if (save.p) {
    [player.x, player.y, player.z, yaw, pitch] = save.p;
    return;
  }
  // Walk out from the origin until we find dry land.
  for (let r = 0; r < 400; r += 4) {
    const a = r * 0.7;
    const x = Math.floor(Math.cos(a) * r);
    const z = Math.floor(Math.sin(a) * r);
    const h = heightAt(x, z, save.seed);
    if (h > SEA + 1 && h < 50 && clearOfTrees(x, z, save.seed)) {
      player.x = x + 0.5;
      player.z = z + 0.5;
      player.y = h + 1.01;
      return;
    }
  }
}
spawn();

function collides(x: number, y: number, z: number) {
  for (let by = Math.floor(y); by <= Math.floor(y + HT - 0.001); by++)
    for (let bz = Math.floor(z - W2); bz <= Math.floor(z + W2 - 0.001); bz++)
      for (let bx = Math.floor(x - W2); bx <= Math.floor(x + W2 - 0.001); bx++) if (solidAt(bx, by, bz)) return true;
  return false;
}

const keys = new Set<string>();
const stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
let jumpHeld = false;
let walkPhase = 0;

function physics(dt: number) {
  const loaded = chunks.has(key(Math.floor(player.x / CS), Math.floor(player.z / CS)));
  if (!loaded) return; // hold still until the ground under us exists
  player.inWater = block(player.x, player.y + 0.6, player.z) === WATER;
  let fx = 0;
  let fz = 0;
  if (keys.has("w")) fz -= 1;
  if (keys.has("s")) fz += 1;
  if (keys.has("a")) fx -= 1;
  if (keys.has("d")) fx += 1;
  fx += stick.x;
  fz += stick.y;
  const len = Math.hypot(fx, fz);
  if (len > 1) {
    fx /= len;
    fz /= len;
  }
  const sprint = keys.has("shift") && !player.inWater;
  const speed = player.inWater ? 3 : sprint ? 6.8 : 4.6;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const wantX = (fx * cos + fz * sin) * speed;
  const wantZ = (-fx * sin + fz * cos) * speed;
  // Ease towards the wanted speed: quick on the ground, floaty in the air.
  const grip = player.ground ? 14 : player.inWater ? 4 : 3;
  player.vx += (wantX - player.vx) * Math.min(1, dt * grip);
  player.vz += (wantZ - player.vz) * Math.min(1, dt * grip);
  if (player.inWater) {
    player.vy += (jumpHeld ? 9 : -9) * dt;
    player.vy *= Math.exp(-dt * 3);
  } else {
    player.vy -= 28 * dt;
    if (jumpHeld && player.ground) {
      player.vy = 8.6;
      player.ground = false;
    }
  }
  player.vy = Math.max(player.vy, -40);
  // Move one axis at a time so we slide along walls.
  const stepX = player.vx * dt;
  if (!collides(player.x + stepX, player.y, player.z)) player.x += stepX;
  else {
    if (touch && player.ground && !collides(player.x + stepX, player.y + 1.05, player.z)) player.vy = 8; // auto-jump on touch
    player.vx = 0;
  }
  const stepZ = player.vz * dt;
  if (!collides(player.x, player.y, player.z + stepZ)) player.z += stepZ;
  else {
    if (touch && player.ground && !collides(player.x, player.y + 1.05, player.z + stepZ)) player.vy = 8;
    player.vz = 0;
  }
  const stepY = player.vy * dt;
  player.ground = false;
  if (!collides(player.x, player.y + stepY, player.z)) player.y += stepY;
  else {
    if (player.vy < 0) {
      player.ground = true;
      player.y = Math.floor(player.y + stepY) + 1;
      if (player.vy < -14) knock({ freq: 160, q: 1, gain: 0.3, decay: 0.08, body: 60 });
    } else player.y = Math.floor(player.y + stepY + HT) - HT - 0.001;
    player.vy = 0;
  }
  if (player.y < -20) {
    save.p = undefined;
    spawn();
  }
  const moving = Math.hypot(player.vx, player.vz);
  if (player.ground && moving > 0.5) {
    const before = Math.floor(walkPhase / Math.PI);
    walkPhase += dt * moving * 2.1;
    if (Math.floor(walkPhase / Math.PI) !== before) knock({ freq: 300 + Math.random() * 120, q: 0.8, gain: 0.05, decay: 0.04, body: 90 });
  }
}

// ---------------------------------------------------------------- aiming

let target: { x: number; y: number; z: number; px: number; py: number; pz: number } | null = null;
const dir = new THREE.Vector3();
function aim() {
  camera.getWorldDirection(dir);
  const ox = camera.position.x;
  const oy = camera.position.y;
  const oz = camera.position.z;
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);
  const sx = Math.sign(dir.x);
  const sy = Math.sign(dir.y);
  const sz = Math.sign(dir.z);
  const tdx = Math.abs(1 / dir.x);
  const tdy = Math.abs(1 / dir.y);
  const tdz = Math.abs(1 / dir.z);
  let tx = (sx > 0 ? x + 1 - ox : ox - x) * tdx;
  let ty = (sy > 0 ? y + 1 - oy : oy - y) * tdy;
  let tz = (sz > 0 ? z + 1 - oz : oz - z) * tdz;
  let px = x;
  let py = y;
  let pz = z;
  for (let i = 0; i < 40; i++) {
    const b = block(x, y, z);
    if (b !== AIR && b !== WATER) {
      target = { x, y, z, px, py, pz };
      outline.position.set(x + 0.5, y + 0.5, z + 0.5);
      outline.visible = true;
      return;
    }
    px = x;
    py = y;
    pz = z;
    const t = Math.min(tx, ty, tz);
    if (t > 6) break;
    if (t === tx) {
      x += sx;
      tx += tdx;
    } else if (t === ty) {
      y += sy;
      ty += tdy;
    } else {
      z += sz;
      tz += tdz;
    }
  }
  target = null;
  outline.visible = false;
}

// Little cubes that burst out when a block breaks.
const bits: { m: THREE.Mesh; vx: number; vy: number; vz: number; t: number }[] = [];
const bitGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
function burst(x: number, y: number, z: number, b: number) {
  const tile = BLOCKS[b].tiles[1];
  const g = atlasCanvas.getContext("2d")!.getImageData((tile % 4) * 16 + 7, Math.floor(tile / 4) * 16 + 7, 1, 1).data;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(`rgb(${g[0]},${g[1]},${g[2]})`) });
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(bitGeo, mat);
    m.position.set(x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.6, z + 0.2 + Math.random() * 0.6);
    scene.add(m);
    bits.push({ m, vx: (Math.random() - 0.5) * 4, vy: Math.random() * 4 + 1, vz: (Math.random() - 0.5) * 4, t: 0.7 + Math.random() * 0.3 });
  }
}

let slot = save.slot ?? 0;
function dig() {
  if (!target) return;
  const b = block(target.x, target.y, target.z);
  if (target.y <= 0) return;
  burst(target.x, target.y, target.z, b);
  // Water next to the hole flows in.
  const wet = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    [0, 1, 0],
  ].some(([dx, dy, dz]) => block(target!.x + dx, target!.y + dy, target!.z + dz) === WATER);
  setBlock(target.x, target.y, target.z, wet ? WATER : AIR);
  knock({ freq: 420 + Math.random() * 200, q: 1.2, gain: 0.35, decay: 0.06, body: 110 });
  aim();
}
function place() {
  if (!target) return;
  const { px, py, pz } = target;
  const b = HOTBAR[slot];
  // Never build inside yourself.
  const inside =
    px + 1 > player.x - W2 && px < player.x + W2 && pz + 1 > player.z - W2 && pz < player.z + W2 && py + 1 > player.y && py < player.y + HT;
  if (inside || (block(px, py, pz) !== AIR && block(px, py, pz) !== WATER)) return;
  setBlock(px, py, pz, b);
  knock({ freq: 700, q: 2, gain: 0.35, decay: 0.05, body: 160 });
  aim();
}

// ---------------------------------------------------------------- hotbar

hotbarEl.innerHTML = HOTBAR.map(
  (b, i) =>
    `<button class="bh-slot" role="option" data-i="${i}" aria-label="${BLOCKS[b].name}"><img alt="" src="${blockIcon(atlasCanvas, BLOCKS[b].tiles)}"><span>${i + 1}</span></button>`,
).join("");
const slotName = document.createElement("div");
slotName.className = "bh-slot-name";
document.querySelector(".bh")!.appendChild(slotName);
let nameTimer = 0;
function pick(i: number) {
  slot = (i + HOTBAR.length) % HOTBAR.length;
  hotbarEl.querySelectorAll<HTMLElement>(".bh-slot").forEach((el, k) => el.setAttribute("aria-selected", String(k === slot)));
  slotName.textContent = BLOCKS[HOTBAR[slot]].name;
  slotName.classList.add("show");
  window.clearTimeout(nameTimer);
  nameTimer = window.setTimeout(() => slotName.classList.remove("show"), 900);
  persist();
}
pick(slot);
hotbarEl.addEventListener("pointerdown", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".bh-slot");
  if (b) {
    e.stopPropagation();
    pick(Number(b.dataset.i));
  }
});

// ---------------------------------------------------------------- input

let playing = false;
function setPlaying(on: boolean) {
  playing = on;
  menu.hidden = on;
  if (!on) {
    keys.clear();
    jumpHeld = false;
    persist();
  }
}
$(".bh-play").addEventListener("click", () => {
  unlockAudio();
  if (!touch) canvas.requestPointerLock?.()?.catch?.(() => {});
  setPlaying(true);
  if (touch) $(".bh-touch").hidden = false;
});
$(".bh-pause-btn").addEventListener("click", () => {
  if (document.pointerLockElement) document.exitPointerLock();
  setPlaying(false);
});
$<HTMLInputElement>(".bh-sound input").addEventListener("change", (e) => setSoundEnabled((e.target as HTMLInputElement).checked));
let newArmed = false;
$(".bh-new").addEventListener("click", (e) => {
  const btn = e.currentTarget as HTMLButtonElement;
  if (!newArmed) {
    newArmed = true;
    btn.textContent = "Tap again: your world will be replaced";
    window.setTimeout(() => {
      newArmed = false;
      btn.textContent = "New world";
    }, 3000);
    return;
  }
  save = { seed: Math.floor(Math.random() * 1e9), edits: {} };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    /* ignore */
  }
  location.reload();
});
document.addEventListener("pointerlockchange", () => {
  if (!document.pointerLockElement && playing && !touch) setPlaying(false);
});
canvas.addEventListener("click", () => {
  if (!touch && playing && !document.pointerLockElement) canvas.requestPointerLock?.()?.catch?.(() => {});
});
document.addEventListener("mousemove", (e) => {
  if (!playing || document.pointerLockElement !== canvas) return;
  yaw -= e.movementX * 0.0024;
  pitch = Math.max(-1.55, Math.min(1.55, pitch - e.movementY * 0.0024));
});
canvas.addEventListener("mousedown", (e) => {
  if (!playing || document.pointerLockElement !== canvas) return;
  if (e.button === 0) dig();
  if (e.button === 2) place();
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("wheel", (e) => playing && pick(slot + Math.sign(e.deltaY)), { passive: true });
document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "escape" && playing) return setPlaying(false);
  if (!playing) return;
  if (k === " ") {
    jumpHeld = true;
    e.preventDefault();
  }
  if (/^[1-9]$/.test(k)) pick(Number(k) - 1);
  keys.add(k === "arrowup" ? "w" : k === "arrowdown" ? "s" : k === "arrowleft" ? "a" : k === "arrowright" ? "d" : k);
});
document.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (k === " ") jumpHeld = false;
  keys.delete(k === "arrowup" ? "w" : k === "arrowdown" ? "s" : k === "arrowleft" ? "a" : k === "arrowright" ? "d" : k);
});
window.addEventListener("blur", () => keys.clear());
document.addEventListener("visibilitychange", () => document.hidden && playing && setPlaying(false));

// Touch: a floating stick on the left half, look by dragging on the right half.
const stickEl = $(".bh-stick");
const knob = stickEl.querySelector("i")!;
const looks = new Map<number, { x: number; y: number }>();
canvas.addEventListener("pointerdown", (e) => {
  if (!touch || !playing || e.pointerType === "mouse") return;
  if (e.clientX < innerWidth * 0.42 && stick.id < 0) {
    stick.id = e.pointerId;
    stick.ox = e.clientX;
    stick.oy = e.clientY;
    stickEl.style.transform = `translate(${e.clientX - 60}px, ${e.clientY - 60}px)`;
    stickEl.classList.add("on");
  } else looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId === stick.id) {
    const dx = e.clientX - stick.ox;
    const dy = e.clientY - stick.oy;
    const l = Math.hypot(dx, dy);
    const m = Math.min(l, 50);
    stick.x = l ? (dx / l) * (m / 50) : 0;
    stick.y = l ? (dy / l) * (m / 50) : 0;
    knob.style.transform = `translate(${stick.x * 40}px, ${stick.y * 40}px)`;
    return;
  }
  const l = looks.get(e.pointerId);
  if (!l) return;
  yaw -= (e.clientX - l.x) * 0.0062;
  pitch = Math.max(-1.55, Math.min(1.55, pitch - (e.clientY - l.y) * 0.0062));
  l.x = e.clientX;
  l.y = e.clientY;
});
const endTouch = (e: PointerEvent) => {
  if (e.pointerId === stick.id) {
    stick.id = -1;
    stick.x = stick.y = 0;
    knob.style.transform = "";
    stickEl.classList.remove("on");
  }
  looks.delete(e.pointerId);
};
canvas.addEventListener("pointerup", endTouch);
canvas.addEventListener("pointercancel", endTouch);
const holdButton = (sel: string, down: () => void, up = () => {}, repeat = 0) => {
  const el = $(sel);
  let timer = 0;
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.classList.add("down");
    down();
    if (repeat) timer = window.setInterval(down, repeat);
  });
  const release = () => {
    el.classList.remove("down");
    window.clearInterval(timer);
    up();
  };
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("pointerleave", release);
};
holdButton(".bh-jump", () => (jumpHeld = true), () => (jumpHeld = false));
holdButton(".bh-dig", () => playing && dig(), undefined, 260);
holdButton(".bh-place", () => playing && place(), undefined, 320);

// ---------------------------------------------------------------- loop

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

let last = performance.now();
let bob = 0;
let cloudDrift = 200;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  stream();
  if (playing) {
    // Small fixed steps keep collisions solid even at low frame rates.
    const n = Math.ceil(dt / 0.012);
    for (let i = 0; i < n; i++) physics(dt / n);
  }
  const moving = player.ground ? Math.min(1, Math.hypot(player.vx, player.vz) / 4.6) : 0;
  bob += (moving - bob) * Math.min(1, dt * 8);
  camera.position.set(player.x, player.y + EYE + Math.sin(walkPhase * 2) * 0.045 * bob, player.z);
  camera.rotation.set(pitch, yaw, Math.sin(walkPhase) * 0.004 * bob, "YXZ");
  const under = block(camera.position.x, camera.position.y, camera.position.z) === WATER;
  scene.background = under ? new THREE.Color("#2a5d8f") : SKY;
  (scene.fog as THREE.Fog).color.copy(scene.background as THREE.Color);
  (scene.fog as THREE.Fog).far = under ? 18 : (VIEW - 0.5) * CS;
  (scene.fog as THREE.Fog).near = under ? 1 : (VIEW - 1.5) * CS * 0.7;
  cloudDrift = (cloudDrift + dt * 1.2) % 400;
  clouds.position.set(player.x + cloudDrift - 200, 0, player.z);
  aim();
  for (let i = bits.length - 1; i >= 0; i--) {
    const p = bits[i];
    p.t -= dt;
    p.vy -= 18 * dt;
    p.m.position.x += p.vx * dt;
    p.m.position.y += p.vy * dt;
    p.m.position.z += p.vz * dt;
    p.m.rotation.x += dt * 6;
    if (p.t <= 0) {
      scene.remove(p.m);
      bits.splice(i, 1);
    }
  }
  renderer.render(scene, camera);
  if (playing && Math.floor(now / 5000) !== Math.floor((now - dt * 1000) / 5000)) persist();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Automated checks can read the state (only with #debug in the address).
if (location.hash === "#debug")
  (window as unknown as Record<string, unknown>).__bh = {
    get player() {
      return player;
    },
    get chunks() {
      return chunks.size;
    },
    get target() {
      return target;
    },
    look(y: number, p: number) {
      yaw = y;
      pitch = p;
    },
    dig,
    place,
  };
