import "@fontsource/oswald/latin-600.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "../shared/base.css";
import "../drive/drive.css";
import * as THREE from "three";
import { Car, ChaseCam, EngineSound, SPECS, idle, type DriveInput } from "../drive/car";
import { Controls, isTouch } from "../drive/controls";
import { chord, knock, setSoundEnabled, tone, unlockAudio } from "../shared/sound";
import { registerOfflineApp } from "../shared/offline-app";
import { requireWebGL } from "../shared/webgl";

registerOfflineApp("../sw.js");
const HOME_HREF = import.meta.env.MODE === "offline" ? "index.html" : "../";
if (!requireWebGL("Hairpin", "hairpin/", HOME_HREF)) throw new Error("WebGL is not available here");
const SAVE_KEY = "gameroom.hairpin.v1";
const COLOURS = [0xd9472b, 0x2f6fd0, 0xf2c063, 0x2f7d4f, 0x8f5fd6, 0xf4f1ea];
const RIVALS = [
  { name: "Ines", colour: 0x2f6fd0 },
  { name: "Marlo", colour: 0xf2c063 },
  { name: "Juno", colour: 0x2f7d4f },
  { name: "Tasha", colour: 0x8f5fd6 },
  { name: "Okon", colour: 0xe88a3c },
];
const W = 15; // road width
const WALL = W / 2 + 5;

interface Save {
  sound: boolean;
  level: number;
  laps: number;
  colour: number;
  bestLap?: number;
  bestRace: Record<string, number>;
}
const save: Save = { sound: true, level: 1, laps: 3, colour: 0, bestRace: {}, ...JSON.parse(localStorage.getItem(SAVE_KEY) || "{}") };
const store = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
setSoundEnabled(save.sound);

// ---------------------------------------------------------------- page

document.body.classList.add("dv-body");
if (isTouch) document.body.classList.add("touch");
document.body.innerHTML = `
<div class="dv">
  <canvas class="dv-view"></canvas>
  <div class="dv-bar">
    <a class="dv-chip" href="${HOME_HREF}">‹ Games</a>
    <div class="dv-hud dv-panel" hidden>
      <div class="dv-big"><span class="r-pos">1</span><small class="r-of"></small></div>
      <div class="dv-small"><span class="r-lap"></span> · <span class="r-time">0:00.00</span></div>
    </div>
    <button class="dv-chip r-pause" aria-label="Pause">II</button>
  </div>
  <canvas class="dv-map" width="300" height="300" hidden></canvas>
  <div class="dv-speed" hidden><b class="r-kmh">0</b><span>KM/H</span></div>
  <div class="dv-center" hidden></div>
  <div class="dv-toast"></div>
  <div class="dv-menu"><div class="dv-card"></div></div>
</div>`;
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>(".dv-view");
const menu = $(".dv-menu");
const card = $(".dv-card");
const centre = $(".dv-center");
const toastEl = $(".dv-toast");
const hud = $(".dv-hud");
const mapEl = $<HTMLCanvasElement>(".dv-map");
const speedEl = $(".dv-speed");
const controls = new Controls($(".dv"));

let toastTimer = 0;
function toast(msg: string, ms = 1800) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), ms);
}
function big(text: string, ms = 900) {
  centre.textContent = text;
  centre.hidden = false;
  centre.classList.remove("pop");
  void centre.offsetWidth;
  centre.classList.add("pop");
  if (ms) setTimeout(() => centre.textContent === text && (centre.hidden = true), ms);
}

// ---------------------------------------------------------------- scene

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.shadowMap.enabled = !isTouch;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const SKY = 0xa9d4f0;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 160, 620);
const camera = new THREE.PerspectiveCamera(64, 1, 0.3, 900);
const chase = new ChaseCam(camera);
scene.add(new THREE.HemisphereLight(0xe8f4ff, 0x5a7a3a, 1.25));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
sun.position.set(80, 140, 60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 400 });
scene.add(sun, sun.target);

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// ---------------------------------------------------------------- textures

function canvasTex(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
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
const asphalt = canvasTex(256, 256, (g) => {
  speckle(g, 256, 256, "#55585c", 22, 9000);
  g.fillStyle = "#f4f1ea";
  g.fillRect(8, 0, 6, 256);
  g.fillRect(242, 0, 6, 256);
  g.fillRect(126, 0, 4, 120);
});
const kerbTex = canvasTex(64, 64, (g) => {
  g.fillStyle = "#d9472b";
  g.fillRect(0, 0, 64, 32);
  g.fillStyle = "#f4f1ea";
  g.fillRect(0, 32, 64, 32);
});
const grassTex = canvasTex(256, 256, (g) => {
  speckle(g, 256, 256, "#6aa84f", 30, 12000);
  g.fillStyle = "rgba(255,255,255,0.05)";
  g.fillRect(0, 0, 256, 128);
});
grassTex.repeat.set(160, 160);
const wallTex = canvasTex(64, 32, (g) => {
  g.fillStyle = "#f4f1ea";
  g.fillRect(0, 0, 64, 32);
  g.fillStyle = "#2f6fd0";
  g.fillRect(0, 0, 32, 32);
});
const checker = canvasTex(64, 64, (g) => {
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? "#111" : "#f8f8f8";
      g.fillRect(x * 8, y * 8, 8, 8);
    }
});

// ---------------------------------------------------------------- track

const SHAPE = [[0, 0], [0, 150], [20, 230], [90, 270], [170, 250], [200, 180], [250, 130], [340, 140], [440, 165], [540, 175], [590, 160], [595, 125], [555, 108], [470, 95], [420, 60], [430, -10], [380, -60], [290, -50], [230, -90], [130, -110], [40, -80]];
const curve = new THREE.CatmullRomCurve3(
  SHAPE.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  true,
  "centripetal",
);
const LENGTH = curve.getLength();
const N = Math.round(LENGTH / 2);
const DS = LENGTH / N;
const P = curve.getSpacedPoints(N).slice(0, N);
const T: THREE.Vector3[] = [];
const R: THREE.Vector3[] = []; // right-hand normals
for (let i = 0; i < N; i++) {
  const t = P[(i + 1) % N].clone().sub(P[(i - 1 + N) % N]).normalize();
  T.push(t);
  R.push(new THREE.Vector3(-t.z, 0, t.x));
}
// Speed each corner allows, with braking room before it.
const limit: number[] = [];
{
  const safe = P.map((_, i) => {
    const a = T[(i - 4 + N) % N];
    const b = T[(i + 4) % N];
    const ang = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
    const k = ang / (8 * DS);
    return Math.min(60, Math.sqrt(24 / Math.max(k, 1e-4)));
  });
  for (let i = 0; i < N; i++) limit[i] = safe[i];
  for (let pass = 0; pass < 2; pass++)
    for (let i = N - 1; i >= 0; i--) limit[i] = Math.min(safe[i], Math.sqrt(limit[(i + 1) % N] ** 2 + 2 * 16 * DS));
}

function strip(inner: number, outer: number, y: number, mat: THREE.Material, vScale: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const p = P[i % N];
    const r = R[i % N];
    pos.push(p.x + r.x * inner, y, p.z + r.z * inner, p.x + r.x * outer, y, p.z + r.z * outer);
    const v = (i * DS) / vScale;
    uv.push(0, v, 1, v);
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  scene.add(m);
  return m;
}
const road = strip(-W / 2, W / 2, 0.02, new THREE.MeshLambertMaterial({ map: asphalt }), 14);
road.material.side = THREE.DoubleSide;
for (const s of [-1, 1]) {
  const k = strip(s * (W / 2), s * (W / 2 + 1.4), 0.04, new THREE.MeshLambertMaterial({ map: kerbTex, side: THREE.DoubleSide }), 3);
  k.receiveShadow = true;
  // Run-off: lighter gravel band.
  strip(s * (W / 2 + 1.4), s * (WALL - 0.2), 0.015, new THREE.MeshLambertMaterial({ color: 0xc9b98f, side: THREE.DoubleSide }), 10);
}
// Barriers: a vertical ribbon on each side.
for (const s of [-1, 1]) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const p = P[i % N];
    const r = R[i % N];
    const x = p.x + r.x * s * WALL;
    const z = p.z + r.z * s * WALL;
    pos.push(x, 0, z, x, 1.1, z);
    uv.push((i * DS) / 6, 0, (i * DS) / 6, 1);
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: wallTex, side: THREE.DoubleSide }));
  m.castShadow = true;
  scene.add(m);
}
const grass = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: grassTex }));
grass.position.set(300, 0, 80);
grass.receiveShadow = true;
scene.add(grass);

// Start line, gantry and grandstand.
{
  const p = P[0];
  const ang = Math.atan2(T[0].x, T[0].z);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(W, 2.4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: checker }));
  checker.repeat.set(W / 2.4, 1);
  line.position.set(p.x, 0.05, p.z);
  line.rotation.y = ang;
  scene.add(line);
  const gantry = new THREE.Group();
  const post = new THREE.MeshLambertMaterial({ color: 0x2a2826 });
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), post);
    m.position.set(s * (W / 2 + 2), 3.5, 0);
    m.castShadow = true;
    gantry.add(m);
  }
  const banner = canvasTex(512, 64, (g) => {
    g.fillStyle = "#d9472b";
    g.fillRect(0, 0, 512, 64);
    g.fillStyle = "#fff";
    g.font = "bold 44px Oswald, Arial Narrow, sans-serif";
    g.textAlign = "center";
    g.fillText("HAIRPIN  ·  START  ·  FINISH", 256, 48);
  }, false);
  const b = new THREE.Mesh(new THREE.BoxGeometry(W + 5, 1.6, 0.4), [post, post, post, post, new THREE.MeshLambertMaterial({ map: banner }), new THREE.MeshLambertMaterial({ map: banner })]);
  b.position.y = 6.6;
  b.castShadow = true;
  gantry.add(b);
  gantry.position.set(p.x, 0, p.z);
  gantry.rotation.y = ang;
  scene.add(gantry);
  // Grandstand along the start straight, on the left.
  const crowd = canvasTex(256, 64, (g) => {
    g.fillStyle = "#3a3f4a";
    g.fillRect(0, 0, 256, 64);
    const cols = ["#d9472b", "#2f6fd0", "#f2c063", "#f4f1ea", "#2f7d4f", "#e88a3c"];
    for (let i = 0; i < 900; i++) {
      g.fillStyle = cols[i % cols.length];
      g.fillRect(Math.random() * 256, Math.random() * 64, 3, 4);
    }
  });
  crowd.repeat.set(6, 1);
  const stand = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(60, 1.2, 2.2), [
      new THREE.MeshLambertMaterial({ color: 0x8c8576 }),
      new THREE.MeshLambertMaterial({ color: 0x8c8576 }),
      new THREE.MeshLambertMaterial({ map: crowd }),
      new THREE.MeshLambertMaterial({ color: 0x8c8576 }),
      new THREE.MeshLambertMaterial({ map: crowd }),
      new THREE.MeshLambertMaterial({ color: 0x8c8576 }),
    ]);
    step.position.set(0, 0.6 + k * 1.2, k * 2.2);
    step.castShadow = true;
    stand.add(step);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(62, 0.4, 16), new THREE.MeshLambertMaterial({ color: 0xf4f1ea }));
  roof.position.set(0, 10, 5);
  roof.castShadow = true;
  stand.add(roof);
  const i = 40;
  const q = P[i];
  stand.position.set(q.x - R[i].x * (WALL + 3), 0, q.z - R[i].z * (WALL + 3));
  stand.rotation.y = Math.atan2(-R[i].x, -R[i].z);
  scene.add(stand);
}

// Trees and distant hills, kept clear of the circuit.
function nearTrack(x: number, z: number, d: number) {
  for (let i = 0; i < N; i += 3) if ((P[i].x - x) ** 2 + (P[i].z - z) ** 2 < d * d) return true;
  return false;
}
{
  const spots: [number, number, number][] = [];
  let tries = 0;
  while (spots.length < 520 && tries++ < 6000) {
    const x = -260 + Math.random() * 1120;
    const z = -360 + Math.random() * 860;
    if (!nearTrack(x, z, WALL + 8)) spots.push([x, z, 0.7 + Math.random() * 0.8]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.45, 3, 6).translate(0, 1.5, 0), new THREE.MeshLambertMaterial({ color: 0x6e4b2c }), spots.length);
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 6.5, 7).translate(0, 5.6, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), spots.length);
  const m = new THREE.Matrix4();
  const greens = [0x3f8f3a, 0x2f7d4f, 0x4f9a45, 0x5aa33f, 0x3a7a3a];
  spots.forEach(([x, z, s], i) => {
    m.makeScale(s, s, s).setPosition(x, 0, z);
    trunk.setMatrixAt(i, m);
    crown.setMatrixAt(i, m);
    crown.setColorAt(i, new THREE.Color(greens[i % greens.length]));
  });
  trunk.castShadow = crown.castShadow = !isTouch;
  scene.add(trunk, crown);
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x7fa77a });
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2;
    const r = 700 + Math.random() * 150;
    const h = 60 + Math.random() * 90;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(120 + Math.random() * 80, h, 9), hillMat);
    hill.position.set(300 + Math.cos(a) * r, h / 2 - 4, 80 + Math.sin(a) * r);
    scene.add(hill);
  }
}

// Minimap background, drawn once.
const mapBg = document.createElement("canvas");
mapBg.width = mapBg.height = 300;
let mapScale = 1;
let mapOx = 0;
let mapOz = 0;
{
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of P) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  mapScale = 250 / Math.max(x1 - x0, z1 - z0);
  mapOx = 150 - ((x0 + x1) / 2) * mapScale;
  mapOz = 150 - ((z0 + z1) / 2) * mapScale;
  const g = mapBg.getContext("2d")!;
  g.lineJoin = "round";
  g.beginPath();
  P.forEach((p, i) => (i ? g.lineTo(...mapXY(p.x, p.z)) : g.moveTo(...mapXY(p.x, p.z))));
  g.closePath();
  g.strokeStyle = "#1e1c19";
  g.lineWidth = 14;
  g.stroke();
  g.strokeStyle = "#f4f1ea";
  g.lineWidth = 8;
  g.stroke();
  const [sx, sz] = mapXY(P[0].x, P[0].z);
  g.fillStyle = "#d9472b";
  g.fillRect(sx - 6, sz - 3, 12, 6);
}
function mapXY(x: number, z: number): [number, number] {
  return [mapOx + x * mapScale, 300 - (mapOz + z * mapScale)];
}

// ---------------------------------------------------------------- racers

interface Racer {
  car: Car;
  name: string;
  you: boolean;
  idx: number;
  prog: number; // samples travelled, unwrapped
  lane: number;
  skill: number;
  finished: number; // race time, 0 while racing
  lapStart: number;
  bestLap: number;
  wrong: number;
  stuck: number;
  laps: number;
  colour: number;
}
let racers: Racer[] = [];
let you!: Racer;

function nearest(x: number, z: number, hint: number, span = 30) {
  let best = hint;
  let bd = Infinity;
  const from = span >= N ? 0 : hint - span;
  const to = span >= N ? N : hint + span;
  for (let j = from; j < to; j++) {
    const i = ((j % N) + N) % N;
    const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}
const lateral = (x: number, z: number, i: number) => (x - P[i].x) * R[i].x + (z - P[i].z) * R[i].z;

function setupRace() {
  for (const r of racers) scene.remove(r.car.mesh);
  const level = save.level;
  const skills = [0.78, 0.9, 0.985][level];
  const grid: Racer[] = [];
  const order = [0, 1, 2, 3, 4];
  const youSlot = 4;
  let rival = 0;
  for (let slot = 0; slot < 6; slot++) {
    const isYou = slot === youSlot;
    const info = isYou ? { name: "You", colour: COLOURS[save.colour] } : RIVALS[order[rival++]];
    const car = new Car({ ...SPECS.sport }, info.colour, "sport");
    const i = (N - 5 - slot * 4) % N;
    const side = slot % 2 ? 1 : -1;
    const x = P[i].x + R[i].x * side * 3.4;
    const z = P[i].z + R[i].z * side * 3.4;
    car.place(x, z, Math.atan2(T[i].x, T[i].z));
    scene.add(car.mesh);
    grid.push({
      car,
      name: info.name,
      you: isYou,
      idx: i,
      prog: i - N,
      lane: side * 2.4,
      skill: isYou ? 1 : skills * (0.97 + slot * 0.012),
      finished: 0,
      lapStart: 0,
      bestLap: 0,
      wrong: 0,
      stuck: 0,
      laps: 0,
      colour: info.colour,
    });
  }
  racers = grid;
  you = racers[youSlot];
  chase.reset();
}

function aiInput(r: Racer, dt: number): DriveInput {
  const c = r.car;
  const inp = idle();
  const sp = Math.max(0, c.speed);
  const look = Math.round((7 + sp * 0.42) / DS);
  const ti = (r.idx + look) % N;
  // Stay in a lane; swing out if someone is close ahead in it.
  let lane = r.lane;
  for (const o of racers) {
    if (o === r) continue;
    const dx = o.car.x - c.x;
    const dz = o.car.z - c.z;
    const ahead = dx * c.fx + dz * c.fz;
    const side = dx * c.fz - dz * c.fx;
    if (ahead > 0 && ahead < 12 && Math.abs(side) < 2.6) lane = side > 0 ? -3.6 : 3.6;
  }
  lane = THREE.MathUtils.clamp(lane, -W / 2 + 2, W / 2 - 2);
  const tx = P[ti].x + R[ti].x * lane;
  const tz = P[ti].z + R[ti].z * lane;
  const want = Math.atan2(tx - c.x, tz - c.z);
  let diff = want - c.heading;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  inp.steer = THREE.MathUtils.clamp(-diff * 2.6, -1, 1);
  // Pace: the corner speed ahead, scaled by skill, with a little catch-up.
  let target = limit[(r.idx + Math.round(6 / DS)) % N] * r.skill;
  if (save.level < 2) {
    const gap = (you.prog - r.prog) * DS;
    target *= 1 + THREE.MathUtils.clamp(gap / 400, -0.06, 0.05);
  }
  if (sp < target - 1) inp.throttle = 1;
  else if (sp > target + 2) inp.brake = Math.min(1, (sp - target) / 6);
  else inp.throttle = 0.4;
  // Unstick from walls.
  if (sp < 2 && raceClock > 2) r.stuck += dt;
  else r.stuck = Math.max(0, r.stuck - dt);
  if (r.stuck > 2.2) {
    respawn(r);
    r.stuck = 0;
  }
  return inp;
}

function respawn(r: Racer) {
  const i = r.idx;
  r.car.place(P[i].x + R[i].x * r.lane * 0.5, P[i].z + R[i].z * r.lane * 0.5, Math.atan2(T[i].x, T[i].z));
  if (r.you) chase.reset();
}

// ---------------------------------------------------------------- race state

type Phase = "menu" | "countdown" | "race" | "done";
let phase: Phase = "menu";
let paused = true;
let raceClock = 0;
let countdown = 0;
const engine = new EngineSound();
let lookBack = false;
let autopilot = false;

const fmt = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
};
const ord = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");

function standings() {
  return racers.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finished - b.finished;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.prog - a.prog;
  });
}

function startRace() {
  unlockAudio();
  setupRace();
  phase = "countdown";
  countdown = 3.6;
  raceClock = 0;
  lastBeep = 4;
  paused = false;
  menu.hidden = true;
  hud.hidden = false;
  mapEl.hidden = false;
  speedEl.hidden = false;
  engine.start();
  controls.clear();
}

let lastBeep = 4;
function step(dt: number) {
  if (phase === "countdown") {
    countdown -= dt;
    const n = Math.ceil(countdown - 0.6);
    if (n < lastBeep && n >= 1 && n <= 3) {
      lastBeep = n;
      big(String(n), 700);
      tone({ freq: 440, gain: 0.12, decay: 0.25 });
    }
    if (countdown <= 0.6) {
      phase = "race";
      big("GO!", 800);
      tone({ freq: 880, gain: 0.14, decay: 0.45 });
    }
  }
  const racing = phase === "race" || phase === "done";
  if (racing) raceClock += dt;

  for (const r of racers) {
    let inp: DriveInput;
    if (!racing) inp = idle();
    else if (r.you && !r.finished && !autopilot) inp = controls.drive();
    else inp = aiInput(r, dt);
    if (r.you && r.finished) inp = { ...aiInput(r, dt), throttle: 0.3 };
    const c = r.car;
    c.update(dt, inp);
    // Where on the track are we?
    const ni = nearest(c.x, c.z, r.idx);
    let d = ni - r.idx;
    if (d < -N / 2) d += N;
    if (d > N / 2) d -= N;
    r.idx = ni;
    r.prog += d;
    const lat = lateral(c.x, c.z, ni);
    c.offroad = Math.abs(lat) > W / 2 + 1.4;
    const lim = WALL - c.radius;
    if (Math.abs(lat) > lim) {
      const s = Math.sign(lat);
      const hit = c.bounce(-R[ni].x * s, -R[ni].z * s, Math.abs(lat) - lim, 0.25);
      if (r.you && hit > 4) knock({ freq: 90, gain: Math.min(0.5, hit / 30), decay: 0.15 });
    }
    // Wrong way?
    if (r.you && racing) {
      const fw = c.vx * T[ni].x + c.vz * T[ni].z;
      r.wrong = fw < -4 ? r.wrong + dt : 0;
      if (r.wrong > 1.2 && !toastEl.classList.contains("show")) toast("Wrong way! Turn around", 1200);
    }
    // Laps: prog counts track samples travelled since the start line.
    if (racing && !r.finished) {
      const completed = Math.floor(r.prog / N);
      if (completed >= 1 && completed > r.laps) {
        const lapTime = raceClock - r.lapStart;
        r.lapStart = raceClock;
        r.laps = completed;
        if (!r.bestLap || lapTime < r.bestLap) r.bestLap = lapTime;
        if (r.you) lapDone(completed, lapTime);
        if (completed >= save.laps) {
          r.finished = raceClock;
          if (r.you) finish();
        }
      }
    }
  }
  // Car-to-car bumps.
  for (let i = 0; i < racers.length; i++)
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i].car;
      const b = racers[j].car;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      const min = a.radius + b.radius + 0.5;
      if (dist < min && dist > 0.001) {
        const nx = dx / dist;
        const nz = dz / dist;
        const push = (min - dist) / 2;
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        if (rel < 0) {
          const imp = rel * 0.75;
          a.vx += nx * imp;
          a.vz += nz * imp;
          b.vx -= nx * imp;
          b.vz -= nz * imp;
          if ((racers[i].you || racers[j].you) && -rel > 3) knock({ freq: 120, gain: Math.min(0.4, -rel / 25), decay: 0.1 });
        }
      }
    }
}

function lapDone(n: number, t: number) {
  if (n < save.laps) {
    toast(`Lap ${n}: ${fmt(t)}${n === save.laps - 1 ? " · Final lap!" : ""}`, 2200);
    chord([660, 880], { gap: 0.07, gain: 0.07, decay: 0.25 });
  }
  if (!save.bestLap || t < save.bestLap) {
    save.bestLap = t;
    store();
    if (n < save.laps) setTimeout(() => toast(`New best lap! ${fmt(t)}`, 1800), 2300);
  }
}

function finish() {
  phase = "done";
  const pos = standings().indexOf(you) + 1;
  big(pos === 1 ? "WINNER!" : ord(pos), 2200);
  if (pos === 1) chord([523, 659, 784, 1047], { gap: 0.1, gain: 0.1, decay: 0.7 });
  else chord([440, 554, 659], { gap: 0.1, gain: 0.08, decay: 0.5 });
  const key = `${save.laps}`;
  const isBest = !save.bestRace[key] || raceClock < save.bestRace[key];
  if (isBest) save.bestRace[key] = raceClock;
  store();
  setTimeout(() => results(pos, isBest), 2600);
}

function results(pos: number, isBest: boolean) {
  if (phase !== "done") return;
  const rows = standings()
    .map((r, i) => {
      const t = r.finished ? fmt(r.finished) : `+${Math.max(1, Math.round(((you.prog - r.prog) * DS) / 30))}s (est.)`;
      return `<tr class="${r.you ? "you" : ""}"><td>${i + 1}. ${r.name}</td><td>${t}</td></tr>`;
    })
    .join("");
  card.innerHTML = `
    <h2>${pos === 1 ? "You won!" : `You finished ${ord(pos)}`}</h2>
    <p class="dv-sub">Race time ${fmt(you.finished)}${isBest ? " · new record!" : ""} · Best lap ${fmt(you.bestLap)}</p>
    <table class="dv-table">${rows}</table>
    <button class="btn primary big" data-a="again">Race again</button>
    <button class="btn big" data-a="menu">Change settings</button>`;
  menu.hidden = false;
  paused = true;
  engine.silence();
}

// ---------------------------------------------------------------- menus

function seg(name: string, opts: string[], cur: number) {
  return `<div class="seg" role="group" data-seg="${name}">${opts.map((o, i) => `<button aria-pressed="${i === cur}" data-v="${i}">${o}</button>`).join("")}</div>`;
}
function mainMenu() {
  phase = "menu";
  paused = true;
  hud.hidden = mapEl.hidden = speedEl.hidden = true;
  centre.hidden = true;
  engine.silence();
  const best = save.bestRace[`${save.laps}`];
  card.innerHTML = `
    <h1>Hairpin</h1>
    <p class="dv-sub">A sunny circuit, five rivals and one very tight hairpin.${save.bestLap ? `<br>Best lap <b>${fmt(save.bestLap)}</b>${best ? ` · Best ${save.laps}-lap race <b>${fmt(best)}</b>` : ""}` : ""}</p>
    <div class="dv-opts">
      <div class="dv-opt">Rivals ${seg("level", ["Easy", "Normal", "Hard"], save.level)}</div>
      <div class="dv-opt">Laps ${seg("laps", ["3", "5"], save.laps === 5 ? 1 : 0)}</div>
      <div class="dv-opt">Your car <div class="dv-swatches">${COLOURS.map((c, i) => `<button aria-pressed="${i === save.colour}" data-c="${i}" style="background:#${c.toString(16).padStart(6, "0")}" aria-label="Colour ${i + 1}"></button>`).join("")}</div></div>
      <label class="switch-row dv-opt">Sound <input type="checkbox" class="switch r-sound" ${save.sound ? "checked" : ""} /></label>
    </div>
    <button class="btn primary big" data-a="race">Race</button>
    <ul class="dv-help">${
      isTouch
        ? "<li>Arrows steer, GAS and BRAKE on the right (hold BRAKE to reverse). DRIFT slides the back out.</li>"
        : "<li><kbd>W</kbd> or <kbd>↑</kbd> accelerate, <kbd>S</kbd> or <kbd>↓</kbd> brake and reverse, <kbd>A</kbd> <kbd>D</kbd> or <kbd>←</kbd> <kbd>→</kbd> steer.</li><li><kbd>Space</kbd> drift, <kbd>C</kbd> look back, <kbd>R</kbd> back onto the track, <kbd>Esc</kbd> pause.</li>"
    }</ul>`;
  menu.hidden = false;
}
function pauseMenu() {
  if (phase === "menu" || phase === "done" || paused) return;
  paused = true;
  engine.silence();
  card.innerHTML = `<h2>Paused</h2><p class="dv-sub">Lap ${Math.min(save.laps, Math.max(1, Math.floor(you.prog / N) + 1))} of ${save.laps} · ${fmt(raceClock)}</p>
    <button class="btn primary big" data-a="resume">Resume</button>
    <button class="btn big" data-a="again">Restart race</button>
    <button class="btn big" data-a="menu">Quit to menu</button>`;
  menu.hidden = false;
}
function resume() {
  menu.hidden = true;
  paused = false;
  controls.clear();
  last = performance.now();
}

card.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const b = t.closest<HTMLButtonElement>("button");
  if (!b) return;
  unlockAudio();
  const segEl = b.closest<HTMLElement>("[data-seg]");
  if (segEl) {
    const v = Number(b.dataset.v);
    if (segEl.dataset.seg === "level") save.level = v;
    if (segEl.dataset.seg === "laps") save.laps = v ? 5 : 3;
    store();
    return mainMenu();
  }
  if (b.dataset.c) {
    save.colour = Number(b.dataset.c);
    store();
    return mainMenu();
  }
  const a = b.dataset.a;
  if (a === "race" || a === "again") startRace();
  if (a === "menu") mainMenu();
  if (a === "resume") resume();
});
card.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.classList.contains("r-sound")) {
    save.sound = t.checked;
    setSoundEnabled(save.sound);
    store();
    if (save.sound) engine.start();
  }
});
$(".r-pause").addEventListener("click", () => (paused && phase !== "menu" && phase !== "done" ? resume() : pauseMenu()));
controls.onKey(["Escape", "KeyP"], () => (paused ? phase !== "menu" && phase !== "done" && resume() : pauseMenu()));
controls.onKey(["KeyR"], () => {
  if (!paused && phase === "race" && !you.finished) respawn(you);
});
document.addEventListener("visibilitychange", () => document.hidden && pauseMenu());

// ---------------------------------------------------------------- frame

const hudPos = $(".r-pos");
const hudOf = $(".r-of");
const hudLap = $(".r-lap");
const hudTime = $(".r-time");
const kmh = $(".r-kmh");
const mapCtx = mapEl.getContext("2d")!;
let last = performance.now();
let idleSpin = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) {
    // Fixed physics steps for steady handling at any frame rate.
    let left = dt;
    while (left > 1e-4) {
      const h = Math.min(1 / 120, left);
      step(h);
      left -= h;
    }
  }
  lookBack = controls.has("KeyC");
  if (phase === "menu") {
    // Slow orbit of the start line behind the menu.
    idleSpin += dt * 0.08;
    const p = P[30];
    camera.position.set(p.x + Math.cos(idleSpin) * 62, 26, p.z + Math.sin(idleSpin) * 62);
    camera.lookAt(p.x, 2, p.z);
    if (racers.length === 0) setupRace();
  } else {
    chase.update(you.car, dt, lookBack);
    sun.position.set(you.car.x + 80, 140, you.car.z + 60);
    sun.target.position.set(you.car.x, 0, you.car.z);
    const st = standings();
    hudPos.textContent = ord(st.indexOf(you) + 1);
    hudOf.textContent = ` / ${racers.length}`;
    const lap = Math.min(save.laps, Math.max(1, Math.floor(you.prog / N) + 1));
    hudLap.textContent = `Lap ${lap}/${save.laps}`;
    hudTime.textContent = fmt(you.finished || raceClock);
    kmh.textContent = String(Math.round(Math.abs(you.car.speed) * 3.6));
    if (!paused) engine.update(you.car.speed, you.car.spec.top, controls.drive().throttle, you.car.slip);
    drawMap();
  }
  renderer.render(scene, camera);
}

function drawMap() {
  mapCtx.clearRect(0, 0, 300, 300);
  mapCtx.drawImage(mapBg, 0, 0);
  for (const r of racers) {
    const [x, y] = mapXY(r.car.x, r.car.z);
    mapCtx.beginPath();
    mapCtx.arc(x, y, r.you ? 11 : 8, 0, Math.PI * 2);
    mapCtx.fillStyle = "#" + r.colour.toString(16).padStart(6, "0");
    mapCtx.fill();
    mapCtx.lineWidth = r.you ? 4 : 2.5;
    mapCtx.strokeStyle = "#1e1c19";
    mapCtx.stroke();
  }
}

mainMenu();
requestAnimationFrame(frame);

if (location.hash === "#debug")
  (window as unknown as Record<string, unknown>).__race = {
    get you() {
      return you;
    },
    get racers() {
      return racers;
    },
    get phase() {
      return phase;
    },
    get clock() {
      return raceClock;
    },
    sim(seconds: number) {
      for (let k = 0; k < seconds * 120; k++) step(1 / 120);
    },
    N,
    auto(on: boolean) {
      autopilot = on;
      you.skill = 0.95;
    },
    finishNow() {
      for (const r of racers) r.laps = save.laps - 1;
      you.prog = save.laps * N - 3;
    },
  };
