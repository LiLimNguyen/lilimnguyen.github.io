import "@fontsource/oswald/latin-600.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "../shared/base.css";
import "../drive/drive.css";
import "./city.css";
import * as THREE from "three";
import { Car, ChaseCam, EngineSound, SPECS, idle, type DriveInput } from "../drive/car";
import { Controls, isTouch } from "../drive/controls";
import { audioContext, chord, knock, setSoundEnabled, tone, unlockAudio } from "../shared/sound";
import { registerOfflineApp } from "../shared/offline-app";
import { requireWebGL } from "../shared/webgl";
import { GRID, HALF, P, SIZE, WATER_Z, buildCity, collide, onRoad, rand } from "./world";

registerOfflineApp("../sw.js");
const HOME_HREF = import.meta.env.MODE === "offline" ? "index.html" : "../";
if (!requireWebGL("Harborview", "harborview/", HOME_HREF)) throw new Error("WebGL is not available here");
const SAVE_KEY = "gameroom.harborview.v1";

interface Save {
  sound: boolean;
  cash: number;
  coins: number[];
  jobs: number;
  started: boolean;
}
const fresh = (): Save => ({ sound: true, cash: 0, coins: [], jobs: 0, started: false });
let save: Save = { ...fresh(), ...JSON.parse(localStorage.getItem(SAVE_KEY) || "{}") };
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
    <div class="dv-hud">
      <div class="dv-panel hv-cash">$<b class="c-cash">0</b></div>
      <div class="hv-stars" aria-label="Police attention"></div>
      <div class="dv-panel hv-job" hidden></div>
    </div>
    <button class="dv-chip c-pause" aria-label="Pause">II</button>
  </div>
  <canvas class="dv-map" width="300" height="300"></canvas>
  <div class="dv-speed" hidden><b class="c-kmh">0</b><span>KM/H</span></div>
  <div class="hv-hint" hidden></div>
  <div class="hv-foot" hidden>
    <div class="hv-stick"><i></i></div>
    <button class="dv-pad hv-enter" aria-label="Get in the car" hidden>ENTER</button>
  </div>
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
const cashEl = $(".c-cash");
const starsEl = $(".hv-stars");
const jobEl = $(".hv-job");
const hintEl = $(".hv-hint");
const footUi = $(".hv-foot");
const enterBtn = $(".hv-enter");
const stickEl = $(".hv-stick");
const speedEl = $(".dv-speed");
const kmh = $(".c-kmh");
const mapEl = $<HTMLCanvasElement>(".dv-map");
const mapCtx = mapEl.getContext("2d")!;
const controls = new Controls($(".dv"), [{ id: "exit", label: "EXIT", aria: "Get out of the car" }]);

let toastTimer = 0;
function toast(msg: string, ms = 2400) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), ms);
}
function big(text: string, ms = 1400) {
  centre.textContent = text;
  centre.hidden = false;
  centre.classList.remove("pop");
  void centre.offsetWidth;
  centre.classList.add("pop");
  setTimeout(() => centre.textContent === text && (centre.hidden = true), ms);
}
const money = (n: number) => n.toLocaleString("en-US");

// ---------------------------------------------------------------- scene

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.shadowMap.enabled = !isTouch;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const SKY = 0xc9dce6;
scene.background = new THREE.Color(0xa8cfe8);
scene.fog = new THREE.Fog(SKY, 160, 520);
const camera = new THREE.PerspectiveCamera(64, 1, 0.3, 1200);
const chase = new ChaseCam(camera);
scene.add(new THREE.HemisphereLight(0xffe9d2, 0x6a7a5a, 1.2));
const sun = new THREE.DirectionalLight(0xffd9a8, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 500 });
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target);
// A warm low sun over the sea.
const SUN_DIR = new THREE.Vector3(-0.55, 0.62, -0.56).normalize();
const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: 0xffe2a8, fog: false }));
scene.add(sunDisc);

const city = buildCity(renderer.capabilities.getMaxAnisotropy());
scene.add(city.group);
const boats = city.group.children.filter((c) => c.name === "boat");

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// ---------------------------------------------------------------- people

interface Person {
  g: THREE.Group;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  phase: number;
}
const pmat = new Map<number, THREE.MeshLambertMaterial>();
const mat = (c: number) => pmat.get(c) ?? (pmat.set(c, new THREE.MeshLambertMaterial({ color: c })), pmat.get(c)!);
function person(shirt: number, pants: number, skin: number, hair: number): Person {
  const g = new THREE.Group();
  const add = (parent: THREE.Object3D, w: number, h: number, d: number, c: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  add(g, 0.5, 0.62, 0.28, shirt, 0, 1.17, 0);
  add(g, 0.3, 0.3, 0.3, skin, 0, 1.65, 0);
  add(g, 0.32, 0.1, 0.32, hair, 0, 1.83, -0.01);
  add(g, 0.32, 0.18, 0.06, hair, 0, 1.72, -0.15);
  const legs: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 0.13, 0.86, 0);
    add(hip, 0.2, 0.86, 0.22, pants, 0, -0.43, 0);
    g.add(hip);
    legs.push(hip);
    const sh = new THREE.Group();
    sh.position.set(s * 0.33, 1.42, 0);
    add(sh, 0.14, 0.6, 0.16, shirt, 0, -0.27, 0);
    add(sh, 0.13, 0.12, 0.14, skin, 0, -0.62, 0);
    g.add(sh);
    arms.push(sh);
  }
  return { g, legs, arms, phase: Math.random() * 6 };
}
function animate(p: Person, speed: number, dt: number) {
  p.phase += dt * (2 + speed * 1.9);
  const a = Math.min(1, speed / 3.5) * 0.7;
  const s = Math.sin(p.phase);
  p.legs[0].rotation.x = s * a;
  p.legs[1].rotation.x = -s * a;
  p.arms[0].rotation.x = -s * a * 0.9;
  p.arms[1].rotation.x = s * a * 0.9;
  p.g.children[0].position.y = 1.17 + Math.abs(Math.cos(p.phase)) * a * 0.06;
}
const SHIRTS = [0xd9472b, 0x2f6fd0, 0xf2c063, 0x2f7d4f, 0x8f5fd6, 0xe88a3c, 0xf4f1ea, 0x3a3f4a, 0x5fb3b3];
const PANTS = [0x2a3550, 0x3a3f4a, 0x6e4b2c, 0x1e1c19, 0x8c8576];
const SKINS = [0xf1c9a5, 0xe0ac84, 0xc68a5e, 0x8d5a3b, 0x5c3a24];
const HAIR = [0x2a2018, 0x5a3a20, 0xd8b060, 0x1e1c19, 0x9a4a2a, 0xbbbbbb];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// ---------------------------------------------------------------- player

const hero = person(0xe88a3c, 0x2a3550, 0xe0ac84, 0x2a2018);
scene.add(hero.g);
const me = { x: 0, z: 0, h: 0, vx: 0, vz: 0, mode: "foot" as "foot" | "car", car: null as Vehicle | null };
let camYaw = 0;
let camPitch = 0.32;

// ---------------------------------------------------------------- vehicles

type Node = [number, number];
interface Route {
  a: Node;
  b: Node;
  c: Node;
  cruise: number;
  blocked: number;
  reverse: number;
}
interface Vehicle {
  car: Car;
  kind: "sport" | "hatch" | "van" | "police" | "taxi";
  role: "parked" | "traffic" | "police" | "player";
  route?: Route;
  stuck: number;
}
const vehicles: Vehicle[] = [];
const CAR_COLOURS = [0xd9472b, 0x2f6fd0, 0xf4f1ea, 0x3a3f4a, 0x2f7d4f, 0x8f5fd6, 0xe0d6c0, 0x9aa4ad, 0x7a2f3a, 0x5fb3b3];
const LANE = 3.6;

function makeVehicle(kind: Vehicle["kind"], role: Vehicle["role"], x: number, z: number, h: number) {
  const colour = kind === "taxi" ? 0xf2c063 : kind === "police" ? 0x1e2a44 : kind === "van" ? pick([0xf4f1ea, 0x2f6fd0, 0xd9472b, 0x9aa4ad]) : pick(CAR_COLOURS);
  const car = new Car({ ...SPECS[kind] }, colour, kind);
  car.place(x, z, h);
  if (kind === "van") car.radius = 1.3;
  scene.add(car.mesh);
  const v: Vehicle = { car, kind, role, stuck: 0 };
  vehicles.push(v);
  return v;
}
function removeVehicle(v: Vehicle) {
  scene.remove(v.car.mesh);
  vehicles.splice(vehicles.indexOf(v), 1);
}
const nodePos = (n: Node) => [n[0] * P, n[1] * P] as const;
function neighbours(n: Node): Node[] {
  const out: Node[] = [];
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const x = n[0] + dx;
    const z = n[1] + dz;
    if (x >= 0 && z >= 0 && x <= GRID && z <= GRID) out.push([x, z]);
  }
  return out;
}
const same = (a: Node, b: Node) => a[0] === b[0] && a[1] === b[1];
function nextNode(from: Node, at: Node, goal?: [number, number]): Node {
  const opts = neighbours(at).filter((n) => !same(n, from));
  if (!opts.length) return from;
  if (goal) {
    opts.sort((p, q) => Math.hypot(p[0] * P - goal[0], p[1] * P - goal[1]) - Math.hypot(q[0] * P - goal[0], q[1] * P - goal[1]));
    return opts[0];
  }
  const straight = opts.find((n) => n[0] - at[0] === at[0] - from[0] && n[1] - at[1] === at[1] - from[1]);
  if (straight && Math.random() < 0.55) return straight;
  return pick(opts);
}
function lanePoint(a: Node, b: Node, t: number, lane: number) {
  const [ax, az] = nodePos(a);
  const [bx, bz] = nodePos(b);
  const L = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / L;
  const dz = (bz - az) / L;
  // Right-hand side of the road, as seen by the driver.
  return [ax + dx * t - dz * lane, az + dz * t + dx * lane, L] as const;
}

function spawnTraffic(kind: Vehicle["kind"] = pick(["hatch", "hatch", "sport", "van", "taxi", "hatch"]), role: "traffic" | "police" = "traffic", minD = 45, maxD = 150) {
  for (let tries = 0; tries < 20; tries++) {
    const a: Node = [Math.floor(Math.random() * (GRID + 1)), Math.floor(Math.random() * (GRID + 1))];
    const b = pick(neighbours(a));
    const t = 10 + Math.random() * (P - 20);
    const [x, z] = lanePoint(a, b, t, LANE);
    const d = Math.hypot(x - me.x, z - me.z);
    if (d < minD || d > maxD) continue;
    if (vehicles.some((v) => Math.hypot(v.car.x - x, v.car.z - z) < 12)) continue;
    const [ax, az] = nodePos(a);
    const [bx, bz] = nodePos(b);
    const v = makeVehicle(kind, role, x, z, Math.atan2(bx - ax, bz - az));
    v.route = { a, b, c: nextNode(a, b), cruise: role === "police" ? 40 : 9 + Math.random() * 4, blocked: 0, reverse: 0 };
    return v;
  }
  return null;
}

function aiDrive(v: Vehicle, dt: number): DriveInput {
  const c = v.car;
  const r = v.route!;
  const inp = idle();
  const chasing = v.role === "police";
  const prey = me.mode === "car" && me.car ? me.car.car : me;
  let [sx, sz] = nodePos(r.a);
  let [ex, ez] = nodePos(r.b);
  let L = Math.hypot(ex - sx, ez - sz);
  let dx = (ex - sx) / L;
  let dz = (ez - sz) / L;
  let s = (c.x - sx) * dx + (c.z - sz) * dz;
  if (s > L - 5) {
    r.a = r.b;
    r.b = r.c;
    r.c = nextNode(r.a, r.b, chasing ? [prey.x, prey.z] : undefined);
    [sx, sz] = nodePos(r.a);
    [ex, ez] = nodePos(r.b);
    L = Math.hypot(ex - sx, ez - sz);
    dx = (ex - sx) / L;
    dz = (ez - sz) / L;
    s = (c.x - sx) * dx + (c.z - sz) * dz;
  }
  const sp = Math.max(0, c.speed);
  const look = 7 + sp * 0.5;
  let tx: number;
  let tz: number;
  const lane = chasing ? 1.2 : LANE;
  if (s + look <= L) [tx, tz] = lanePoint(r.a, r.b, s + look, lane);
  else [tx, tz] = lanePoint(r.b, r.c, s + look - L, lane);
  const toTarget = Math.hypot(prey.x - c.x, prey.z - c.z);
  if (chasing && toTarget < 40) {
    tx = prey.x;
    tz = prey.z;
  }
  const want = Math.atan2(tx - c.x, tz - c.z);
  const diff = Math.atan2(Math.sin(want - c.heading), Math.cos(want - c.heading));
  inp.steer = THREE.MathUtils.clamp(-diff * 2.4, -1, 1);
  // Pace: slow for turns, stop for anything in the way.
  let goal = r.cruise;
  const turning = (r.c[0] - r.b[0]) * dx * P + (r.c[1] - r.b[1]) * dz * P < P * 0.5;
  if (turning && L - s < 26) goal = Math.min(goal, chasing ? 14 : 6.5);
  if (chasing && toTarget < 40) goal = Math.min(goal, 6 + toTarget * 0.8);
  if (!chasing) {
    const ahead = (ox: number, oz: number, wide = 2.6) => {
      const rx = ox - c.x;
      const rz = oz - c.z;
      const f = rx * c.fx + rz * c.fz;
      const side = Math.abs(rx * c.fz - rz * c.fx);
      if (f > 0 && f < 18 && side < wide) goal = Math.min(goal, Math.max(0, (f - 7) * 0.8));
    };
    for (const o of vehicles) if (o !== v && Math.hypot(o.car.x - c.x, o.car.z - c.z) < 20) ahead(o.car.x, o.car.z);
    if (me.mode === "foot") ahead(me.x, me.z, 2);
    for (const p of peds) if (p.state !== "down") ahead(p.x, p.z, 1.6);
  }
  if (goal < 0.5 && sp < 0.5) r.blocked += dt;
  else r.blocked = 0;
  if (r.blocked > 4) goal = 6; // nudge through a jam
  if (r.reverse > 0) {
    r.reverse -= dt;
    inp.brake = 1;
    inp.steer = -inp.steer;
    return inp;
  }
  if (sp < goal - 0.5) inp.throttle = Math.min(1, (goal - sp) / 3 + 0.3);
  else if (sp > goal + 1) inp.brake = Math.min(1, (sp - goal) / 5);
  if (sp < 0.6 && inp.throttle > 0) v.stuck += dt;
  else v.stuck = Math.max(0, v.stuck - dt);
  if (v.stuck > 1.6) {
    r.reverse = 1.1;
    v.stuck = 0;
  }
  return inp;
}

// ---------------------------------------------------------------- pedestrians

interface Ped {
  p: Person;
  x: number;
  z: number;
  h: number;
  bx: number;
  bz: number;
  t: number;
  dir: number;
  speed: number;
  state: "walk" | "dodge" | "down" | "flee" | "wait";
  timer: number;
  vx: number;
  vz: number;
}
const peds: Ped[] = [];
function perimeter(bx: number, bz: number, t: number) {
  const x0 = bx * P + HALF + 1.6;
  const x1 = (bx + 1) * P - HALF - 1.6;
  const z0 = bz * P + HALF + 1.6;
  const z1 = (bz + 1) * P - HALF - 1.6;
  const w = x1 - x0;
  const per = w * 4;
  t = ((t % per) + per) % per;
  if (t < w) return [x0 + t, z0];
  if (t < 2 * w) return [x1, z0 + t - w];
  if (t < 3 * w) return [x1 - (t - 2 * w), z1];
  return [x0, z1 - (t - 3 * w)];
}
function spawnPed(near = true, at?: [number, number]) {
  const bx = at ? Math.floor(at[0] / P) : THREE.MathUtils.clamp(Math.floor(me.x / P) + Math.floor(Math.random() * 5) - 2, 0, GRID - 1);
  const bz = at ? Math.floor(at[1] / P) : THREE.MathUtils.clamp(Math.floor(me.z / P) + Math.floor(Math.random() * 5) - 2, 0, GRID - 1);
  const t = Math.random() * 400;
  const [x, z] = at ?? perimeter(bx, bz, t);
  if (near && !at && Math.hypot(x - me.x, z - me.z) < 25) return null;
  const p = person(pick(SHIRTS), pick(PANTS), pick(SKINS), pick(HAIR));
  scene.add(p.g);
  const ped: Ped = { p, x, z, h: 0, bx, bz, t, dir: Math.random() < 0.5 ? 1 : -1, speed: 1.2 + Math.random() * 0.5, state: "walk", timer: 0, vx: 0, vz: 0 };
  peds.push(ped);
  return ped;
}
function updatePed(d: Ped, dt: number) {
  let moving = 0;
  if (d.state === "walk") {
    d.t += d.dir * d.speed * dt;
    const [x, z] = perimeter(d.bx, d.bz, d.t);
    const dx = x - d.x;
    const dz = z - d.z;
    const m = Math.hypot(dx, dz);
    if (m > 3) {
      // Find the path again after being knocked off it.
      d.x += (dx / m) * d.speed * dt;
      d.z += (dz / m) * d.speed * dt;
      d.t -= d.dir * d.speed * dt;
    } else {
      d.x = x;
      d.z = z;
    }
    if (m > 1e-3) d.h = Math.atan2(dx, dz);
    moving = d.speed;
    // Hop out of the way of anything coming fast.
    for (const v of vehicles) {
      const c = v.car;
      const sp = Math.hypot(c.vx, c.vz);
      if (sp < 4) continue;
      const rx = d.x - c.x;
      const rz = d.z - c.z;
      const dist = Math.hypot(rx, rz);
      if (dist > 11) continue;
      const along = (rx * c.vx + rz * c.vz) / sp;
      const side = (rx * c.vz - rz * c.vx) / sp;
      if (along > 0 && Math.abs(side) < 2.6) {
        const s = side >= 0 ? 1 : -1;
        d.vx = (c.vz / sp) * s * 7;
        d.vz = (-c.vx / sp) * s * 7;
        d.state = "dodge";
        d.timer = 0.4;
        if (Math.random() < 0.5) tone({ freq: 700 + Math.random() * 200, gain: 0.03, decay: 0.12 });
        break;
      }
    }
  } else if (d.state === "dodge" || d.state === "flee") {
    d.x += d.vx * dt;
    d.z += d.vz * dt;
    moving = Math.hypot(d.vx, d.vz);
    if (moving > 0.1) d.h = Math.atan2(d.vx, d.vz);
    d.timer -= dt;
    if (d.timer <= 0) d.state = "walk";
  } else if (d.state === "wait") {
    // Waiting for a taxi: wave.
    animate(d.p, 0, dt);
    d.p.arms[1].rotation.x = -2.7 + Math.sin(performance.now() / 160) * 0.3;
    d.p.g.position.set(d.x, 0.14, d.z);
    return;
  } else {
    d.timer -= dt;
    d.p.g.rotation.x = Math.max(0, Math.min(1.35, d.timer * 2)) * -1;
    if (d.timer <= 0) {
      d.state = "walk";
      d.p.g.rotation.x = 0;
    }
  }
  const hit = collide(d.x, d.z, 0.35);
  if (hit) {
    d.x = hit.x;
    d.z = hit.z;
  }
  d.p.g.position.set(d.x, onRoad(d.x, d.z) ? 0 : 0.14, d.z);
  d.p.g.rotation.y = d.h;
  animate(d.p, moving, dt);
}

// ---------------------------------------------------------------- heat

let heat = 0;
let evade = 0;
let bust = 0;
let heatCool = 0;
let spawnCool = 0;
let crashMeter = 0;
function addHeat(n: number, why?: string) {
  if (heatCool > 0 && n < 2) return;
  const before = heat;
  heat = Math.min(5, heat + n);
  heatCool = 2.5;
  evade = 0;
  if (heat > before) {
    if (why) toast(why);
    tone({ freq: 520, type: "square", gain: 0.05, decay: 0.2 });
  }
}
function drawStars() {
  starsEl.innerHTML = heat ? Array.from({ length: 5 }, (_, i) => `<span class="${i < heat ? "on" : ""}">★</span>`).join("") : "";
  starsEl.classList.toggle("flash", heat > 0 && evade > 3);
}

// ---------------------------------------------------------------- jobs, tokens, markers

interface Job {
  kind: "courier" | "race" | "taxi";
  targets: [number, number][];
  stage: number;
  time: number;
  reward: number;
  waiting?: boolean; // taxi: passenger not yet aboard
  passenger?: Ped;
}
let job: Job | null = null;
let taxiCool = 0;

function markerMesh(colour: number, r = 4, h = 26) {
  const g = new THREE.Group();
  const col = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, h, 28, 1, true),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
  );
  col.position.y = h / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.5, r, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  ring.position.y = 0.2;
  g.add(col, ring);
  return g;
}
const target = markerMesh(0xf2c063, 5, 40);
target.visible = false;
scene.add(target);
const starts: { kind: "courier" | "race"; x: number; z: number; m: THREE.Group }[] = [];
for (const [x, z] of city.jobSpots.courier) {
  const m = markerMesh(0x3fbf6a, 2.2, 6);
  m.position.set(x, 0.14, z);
  scene.add(m);
  starts.push({ kind: "courier", x, z, m });
}
{
  const [x, z] = city.jobSpots.race;
  const m = markerMesh(0xe88a3c, 2.2, 6);
  m.position.set(x, 0.14, z);
  scene.add(m);
  starts.push({ kind: "race", x, z, m });
}
const RACE: Node[] = [[4, 0], [4, 2], [6, 2], [6, 5], [3, 5], [3, 7], [0, 7], [0, 3], [2, 3], [2, 0]];

const coinGeo = new THREE.CylinderGeometry(0.9, 0.9, 0.18, 20).rotateX(Math.PI / 2);
const coinMat = new THREE.MeshLambertMaterial({ color: 0xf2c063, emissive: 0x806010 });
const coins = city.coinSpots.map(([x, z], i) => {
  const m = new THREE.Mesh(coinGeo, coinMat);
  m.position.set(x, 1.3, z);
  m.castShadow = true;
  m.visible = !save.coins.includes(i);
  scene.add(m);
  return m;
});
const TOTAL_COINS = coins.length;

function randomSidewalk(minD: number, maxD: number): [number, number] {
  for (let k = 0; k < 60; k++) {
    const bx = Math.floor(Math.random() * GRID);
    const bz = Math.floor(Math.random() * GRID);
    const side = Math.floor(Math.random() * 4);
    const t = 10 + Math.random() * (P - ROAD_EDGE_PAD);
    const x0 = bx * P + HALF + 2;
    const z0 = bz * P + HALF + 2;
    const x1 = (bx + 1) * P - HALF - 2;
    const z1 = (bz + 1) * P - HALF - 2;
    const pt: [number, number] = side === 0 ? [x0 + t * 0.7, z0] : side === 1 ? [x1, z0 + t * 0.7] : side === 2 ? [x0 + t * 0.7, z1] : [x0, z0 + t * 0.7];
    const d = Math.hypot(pt[0] - me.x, pt[1] - me.z);
    if (d >= minD && d <= maxD) return pt;
  }
  return [P * 4 + HALF + 2, P * 4 + 20];
}
const ROAD_EDGE_PAD = 30;

function startJob(kind: "courier" | "race") {
  if (me.mode !== "car") {
    toast(kind === "race" ? "Street race: you'll need a car. Borrow one first!" : "Courier job: you'll need wheels. Grab a car first!");
    return;
  }
  if (kind === "courier") {
    const dest = randomSidewalk(180, 360);
    const d = Math.hypot(dest[0] - me.x, dest[1] - me.z);
    job = { kind, targets: [dest], stage: 0, time: Math.round(d / 10 + 25), reward: Math.round(60 + d * 0.4) };
    big("DELIVERY!", 1200);
    toast("Get the parcel to the yellow marker before time runs out.");
  } else {
    job = { kind, targets: RACE.map((n) => [n[0] * P, n[1] * P] as [number, number]), stage: 0, time: 80, reward: 300 };
    big("RACE!", 1200);
    toast("Hit every checkpoint before the clock runs out.");
  }
  chord([523, 659, 784], { gap: 0.07, gain: 0.08, decay: 0.3 });
}
function jobDone(bonus = 0) {
  if (!job) return;
  const pay = job.reward + bonus;
  save.cash += pay;
  save.jobs++;
  store();
  big(`+$${money(pay)}`, 1600);
  chord([523, 659, 784, 1047], { gap: 0.08, gain: 0.09, decay: 0.5 });
  job = null;
}
function jobFail(msg: string) {
  toast(msg);
  tone({ freq: 196, type: "triangle", gain: 0.12, decay: 0.5 });
  if (job?.passenger) releasePassenger(job.passenger);
  job = null;
}
function releasePassenger(p: Ped) {
  p.p.g.visible = true;
  p.state = "walk";
}

function updateJobs(dt: number) {
  const inTaxi = me.mode === "car" && me.car?.kind === "taxi";
  const px = me.mode === "car" ? me.car!.car.x : me.x;
  const pz = me.mode === "car" ? me.car!.car.z : me.z;
  const slow = me.mode === "car" ? Math.abs(me.car!.car.speed) < 3 : true;
  // Taxi fares come to you while you drive a taxi.
  taxiCool -= dt;
  if (inTaxi && !job && taxiCool <= 0) {
    const spot = randomSidewalk(60, 170);
    const ped = spawnPed(false, spot)!;
    ped.state = "wait";
    ped.h = Math.atan2(me.x - spot[0], me.z - spot[1]);
    ped.p.g.rotation.y = ped.h;
    job = { kind: "taxi", targets: [spot], stage: 0, time: 60, reward: 0, waiting: true, passenger: ped };
    toast("Taxi: someone needs a ride. Pick them up at the marker.");
  }
  if (job?.kind === "taxi" && !inTaxi) {
    if (job.passenger) releasePassenger(job.passenger);
    job = null;
  }
  if (!job) {
    for (const s of starts) {
      s.m.visible = true;
      if (Math.hypot(px - s.x, pz - s.z) < 3.5 && slow) startJob(s.kind);
    }
    target.visible = false;
    return;
  }
  for (const s of starts) s.m.visible = false;
  job.time -= dt;
  const [tx, tz] = job.targets[job.stage];
  target.visible = true;
  target.position.set(tx, 0, tz);
  (target.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.color.setHex(job.kind === "race" ? 0xe88a3c : 0xf2c063);
  if (job.time <= 0) return jobFail(job.kind === "taxi" ? "Too slow! The passenger got another ride." : "Out of time!");
  const near = Math.hypot(px - tx, pz - tz) < (job.kind === "race" ? 9 : 6);
  if (!near) return;
  if (job.kind === "race") {
    job.stage++;
    tone({ freq: 660 + job.stage * 40, gain: 0.08, decay: 0.15 });
    if (job.stage >= job.targets.length) jobDone(Math.round(job.time * 6));
    return;
  }
  if (job.kind === "courier") return jobDone(Math.round(job.time * 2));
  if (!slow) return;
  if (job.waiting && job.passenger) {
    // Passenger hops in; pick a destination.
    job.passenger.p.g.visible = false;
    job.waiting = false;
    const dest = randomSidewalk(150, 360);
    const d = Math.hypot(dest[0] - px, dest[1] - pz);
    job.targets = [dest];
    job.time = Math.round(d / 9 + 20);
    job.reward = Math.round(40 + d * 0.35);
    toast("Passenger aboard! Drive them to the marker.");
    chord([660, 880], { gap: 0.06, gain: 0.07, decay: 0.2 });
    return;
  }
  const p = job.passenger!;
  p.x = tx;
  p.z = tz;
  p.bx = Math.floor(tx / P);
  p.bz = Math.floor(tz / P);
  releasePassenger(p);
  taxiCool = 3;
  jobDone(Math.round(job.time * 2));
}

// ---------------------------------------------------------------- getting in and out

function nearestCar(r = 3.6) {
  let best: Vehicle | null = null;
  let bd = r;
  for (const v of vehicles) {
    const d = Math.hypot(v.car.x - me.x, v.car.z - me.z);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}
function enterCar() {
  if (me.mode !== "foot") return;
  const v = nearestCar();
  if (!v) return;
  if (v.role === "traffic" || v.role === "police") {
    // The driver hops out, unimpressed.
    const side = -1;
    const ped = spawnPed(false, [v.car.x + v.car.fz * side * 2, v.car.z - v.car.fx * side * 2])!;
    ped.state = "flee";
    ped.timer = 3;
    ped.vx = v.car.fz * side * 3.2;
    ped.vz = -v.car.fx * side * 3.2;
    addHeat(v.role === "police" ? 2 : 1, v.role === "police" ? "You took a police car. Bold." : "The owner wasn't done with that car!");
  }
  v.role = "player";
  v.route = undefined;
  v.car.vx = v.car.vz = 0;
  me.mode = "car";
  me.car = v;
  hero.g.visible = false;
  chase.reset();
  engine.start();
  knock({ freq: 180, gain: 0.2, decay: 0.08 });
  controls.clear();
  updateUi();
}
function exitCar() {
  if (me.mode !== "car" || !me.car) return;
  const c = me.car.car;
  if (Math.abs(c.speed) > 6) return toast("Slow down before you jump out!", 1400);
  me.car.role = "parked";
  // Step out on the driver's side.
  const x = c.x - c.fz * 1.9;
  const z = c.z + c.fx * 1.9;
  me.x = x;
  me.z = z;
  me.h = c.heading;
  me.vx = me.vz = 0;
  camYaw = c.heading;
  me.mode = "foot";
  me.car = null;
  hero.g.visible = true;
  engine.silence();
  knock({ freq: 180, gain: 0.2, decay: 0.08 });
  controls.clear();
  updateUi();
}
controls.on("exit", exitCar);
controls.onKey(["KeyE", "KeyF", "Enter"], () => {
  if (paused) return;
  if (me.mode === "foot") enterCar();
  else exitCar();
});
enterBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  enterCar();
});

function updateUi() {
  const inCar = me.mode === "car";
  controls.el.hidden = !isTouch || !inCar || paused;
  footUi.hidden = !isTouch || inCar || paused;
  speedEl.hidden = !inCar || paused;
}

// ---------------------------------------------------------------- foot controls (mouse, touch stick, look)

const stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };
const look = { id: -1, x: 0, y: 0 };
canvas.addEventListener("pointerdown", (e) => {
  if (paused) return;
  unlockAudio();
  if (e.pointerType === "mouse") {
    if (!isTouch && me.mode === "foot") canvas.requestPointerLock?.()?.catch?.(() => {});
    return;
  }
  if (me.mode === "foot" && e.clientX < innerWidth * 0.45 && stick.id < 0) {
    stick.id = e.pointerId;
    stick.ox = e.clientX;
    stick.oy = e.clientY;
    stick.x = stick.y = 0;
    stickEl.classList.add("on");
    stickEl.style.transform = `translate(${e.clientX - 60}px, ${e.clientY - 60}px)`;
  } else if (look.id < 0) {
    look.id = e.pointerId;
    look.x = e.clientX;
    look.y = e.clientY;
  }
});
addEventListener("pointermove", (e) => {
  if (e.pointerId === stick.id) {
    const dx = e.clientX - stick.ox;
    const dy = e.clientY - stick.oy;
    const m = Math.hypot(dx, dy);
    const k = m > 50 ? 50 / m : 1;
    stick.x = (dx * k) / 50;
    stick.y = (-dy * k) / 50;
    (stickEl.firstElementChild as HTMLElement).style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  } else if (e.pointerId === look.id) {
    camYaw -= (e.clientX - look.x) * 0.007;
    camPitch = THREE.MathUtils.clamp(camPitch + (e.clientY - look.y) * 0.005, -0.1, 1.2);
    look.x = e.clientX;
    look.y = e.clientY;
  }
});
const endPointer = (e: PointerEvent) => {
  if (e.pointerId === stick.id) {
    stick.id = -1;
    stick.x = stick.y = 0;
    stickEl.classList.remove("on");
    (stickEl.firstElementChild as HTMLElement).style.transform = "";
  }
  if (e.pointerId === look.id) look.id = -1;
};
addEventListener("pointerup", endPointer);
addEventListener("pointercancel", endPointer);
addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas || me.mode !== "foot") return;
  camYaw -= e.movementX * 0.0032;
  camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * 0.0026, -0.1, 1.2);
});

function walk(dt: number) {
  const k = controls.walk();
  let ix = k.x;
  let iy = k.y;
  let run = k.run;
  if (stick.id >= 0) {
    ix = stick.x;
    iy = stick.y;
    run = Math.hypot(ix, iy) > 0.85;
  }
  // Screen-relative: W walks where the camera looks, A and D sidestep.
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  const rx = -fz;
  const rz = fx;
  const sp = run ? 7.2 : 4.3;
  const wx = (fx * iy + rx * ix) * sp;
  const wz = (fz * iy + rz * ix) * sp;
  const k2 = Math.min(1, dt * 12);
  me.vx += (wx - me.vx) * k2;
  me.vz += (wz - me.vz) * k2;
  me.x += me.vx * dt;
  me.z += me.vz * dt;
  const hit = collide(me.x, me.z, 0.4);
  if (hit) {
    me.x = hit.x;
    me.z = hit.z;
  }
  for (const v of vehicles) {
    const dx = me.x - v.car.x;
    const dz = me.z - v.car.z;
    const d = Math.hypot(dx, dz);
    const min = v.car.radius + 0.45;
    if (d < min && d > 1e-4) {
      me.x += (dx / d) * (min - d);
      me.z += (dz / d) * (min - d);
    }
  }
  const speed = Math.hypot(me.vx, me.vz);
  if (speed > 0.3) {
    const want = Math.atan2(me.vx, me.vz);
    me.h += Math.atan2(Math.sin(want - me.h), Math.cos(want - me.h)) * Math.min(1, dt * 12);
  }
  hero.g.position.set(me.x, onRoad(me.x, me.z) ? 0 : 0.14, me.z);
  hero.g.rotation.y = me.h;
  animate(hero, speed, dt);
}

const camPos = new THREE.Vector3();
function footCamera(dt: number) {
  const dist = 6;
  const head = new THREE.Vector3(me.x, 1.7, me.z);
  const want = new THREE.Vector3(me.x - Math.sin(camYaw) * dist * Math.cos(camPitch), 1.7 + dist * Math.sin(camPitch), me.z - Math.cos(camYaw) * dist * Math.cos(camPitch));
  // Pull in so walls never block the view.
  for (let k = 1; k <= 8; k++) {
    const t = k / 8;
    const x = head.x + (want.x - head.x) * t;
    const z = head.z + (want.z - head.z) * t;
    if (collide(x, z, 0.3)) {
      want.set(head.x + (want.x - head.x) * (t - 0.14), want.y, head.z + (want.z - head.z) * (t - 0.14));
      break;
    }
  }
  camPos.lerp(want, Math.min(1, dt * 14));
  camera.position.copy(camPos);
  camera.lookAt(head);
  if (Math.abs(camera.fov - 62) > 0.1) {
    camera.fov += (62 - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
}

// ---------------------------------------------------------------- sounds

const engine = new EngineSound();
let siren: { osc: OscillatorNode; gain: GainNode } | null = null;
function sirenUpdate(near: number) {
  const c = audioContext();
  if (!c) return;
  if (!siren) {
    const osc = c.createOscillator();
    osc.type = "triangle";
    const gain = c.createGain();
    gain.gain.value = 0;
    osc.connect(gain).connect(c.destination);
    osc.start();
    siren = { osc, gain };
  }
  const t = c.currentTime;
  siren.osc.frequency.setTargetAtTime(Math.sin(t * 5) > 0 ? 880 : 660, t, 0.02);
  const g = paused || near > 140 ? 0 : 0.045 * (1 - near / 140);
  siren.gain.gain.setTargetAtTime(g, t, 0.1);
}

// ---------------------------------------------------------------- world step

function step(dt: number) {
  heatCool -= dt;
  spawnCool -= dt;
  crashMeter = Math.max(0, crashMeter - dt * 4);
  const px = me.mode === "car" ? me.car!.car.x : me.x;
  const pz = me.mode === "car" ? me.car!.car.z : me.z;

  if (me.mode === "foot") walk(dt);

  // Keep the streets populated around the player.
  const trafficWant = isTouch ? 12 : 18;
  const traffic = vehicles.filter((v) => v.role === "traffic");
  if (traffic.length < trafficWant && spawnCool <= 0) {
    spawnTraffic();
    spawnCool = 0.25;
  }
  const police = vehicles.filter((v) => v.role === "police");
  if (police.length < Math.min(4, heat) && spawnCool <= 0) {
    const v = spawnTraffic("police", "police", 50, 120);
    if (v) v.car.spec = { ...SPECS.police, top: SPECS.police.top * (0.82 + heat * 0.05) };
    spawnCool = 1.5;
  }
  for (const v of vehicles.slice()) {
    const d = Math.hypot(v.car.x - px, v.car.z - pz);
    if ((v.role === "traffic" && d > 220) || (v.role === "police" && (d > 260 || (heat === 0 && d > 90))) || (v.role === "parked" && d > 330 && !v.route && vehicles.length > 40)) removeVehicle(v);
  }
  const pedWant = isTouch ? 16 : 26;
  if (peds.length < pedWant) spawnPed();
  for (const d of peds.slice()) {
    if (Math.hypot(d.x - px, d.z - pz) > 170 && d !== job?.passenger) {
      scene.remove(d.p.g);
      peds.splice(peds.indexOf(d), 1);
    }
  }

  // Drive everything.
  for (const v of vehicles) {
    const c = v.car;
    let inp: DriveInput;
    if (v.role === "player") inp = autopilot ? aiDriveTo(v) : controls.drive();
    else if (v.role === "traffic" || v.role === "police") inp = aiDrive(v, dt);
    else {
      // Parked cars only roll to a stop.
      if (Math.abs(c.vx) + Math.abs(c.vz) < 0.05) continue;
      inp = { ...idle(), brake: 1 };
    }
    c.offroad = !onRoad(c.x, c.z) && (c.z > WATER_Z + 1 && (c.x < -HALF || c.x > SIZE + HALF || c.z > SIZE + HALF));
    c.update(dt, inp);
    const hit = collide(c.x, c.z, c.radius);
    if (hit) {
      c.x = hit.x;
      c.z = hit.z;
      const imp = c.bounce(hit.nx, hit.nz, 0, 0.3);
      if (v.role === "player" && imp > 4) knock({ freq: 80, gain: Math.min(0.5, imp / 25), decay: 0.18 });
    }
    c.mesh.position.y = onRoad(c.x, c.z) ? 0 : 0.14;
    if (v.car.lightBar) {
      const on = Math.sin(performance.now() / 90) > 0;
      (v.car.lightBar[0].material as THREE.MeshLambertMaterial).emissiveIntensity = on ? 1.6 : 0.1;
      (v.car.lightBar[1].material as THREE.MeshLambertMaterial).emissiveIntensity = on ? 0.1 : 1.6;
    }
  }
  // Bumps between cars.
  for (let i = 0; i < vehicles.length; i++)
    for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i];
      const b = vehicles[j];
      const dx = b.car.x - a.car.x;
      const dz = b.car.z - a.car.z;
      const min = a.car.radius + b.car.radius + 0.6;
      if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
      const dist = Math.hypot(dx, dz);
      if (dist >= min || dist < 1e-4) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const push = (min - dist) / 2;
      a.car.x -= nx * push;
      a.car.z -= nz * push;
      b.car.x += nx * push;
      b.car.z += nz * push;
      const rel = (b.car.vx - a.car.vx) * nx + (b.car.vz - a.car.vz) * nz;
      if (rel < 0) {
        const imp = rel * 0.7;
        a.car.vx += nx * imp;
        a.car.vz += nz * imp;
        b.car.vx -= nx * imp;
        b.car.vz -= nz * imp;
        const mine = a.role === "player" || b.role === "player";
        if (mine && -rel > 3) {
          knock({ freq: 110, gain: Math.min(0.45, -rel / 20), decay: 0.12 });
          const other = a.role === "player" ? b : a;
          // Only your fault if you drove into them.
          const mineCar = a.role === "player" ? a.car : b.car;
          const toward = (mineCar.vx * nx + mineCar.vz * nz) * (a.role === "player" ? 1 : -1);
          if (other.role === "police" && toward > 5) addHeat(1, "You rammed a police car!");
          else if (other.role !== "police" && -rel > 7 && toward > 4) {
            crashMeter += -rel;
            if (crashMeter > 40) {
              addHeat(1, "Reckless driving! The police are interested.");
              crashMeter = 0;
            }
          }
        }
      }
    }
  // Pedestrians.
  for (const d of peds) {
    if (!d.p.g.visible) continue;
    updatePed(d, dt);
    if (me.mode === "car" && d.state !== "down") {
      const c = me.car!.car;
      const dist = Math.hypot(d.x - c.x, d.z - c.z);
      if (dist < c.radius + 0.5 && Math.hypot(c.vx, c.vz) > 2.5) {
        d.state = "down";
        d.timer = 2.2;
        d.x += (d.x - c.x) / dist;
        d.z += (d.z - c.z) / dist;
        addHeat(1, "Hey! Watch where you're driving!");
        knock({ freq: 200, gain: 0.15, decay: 0.08 });
      }
    }
  }

  // Police: chase, catch, lose them.
  let nearest = Infinity;
  for (const v of vehicles) if (v.role === "police") nearest = Math.min(nearest, Math.hypot(v.car.x - px, v.car.z - pz));
  if (heat > 0) {
    if (nearest > 60) {
      evade += dt;
      if (evade > 9 + heat * 3) {
        heat--;
        evade = 0;
        if (heat === 0) toast("You lost them. Heat's off.");
      }
    } else evade = 0;
    const still = me.mode === "foot" ? Math.hypot(me.vx, me.vz) < 5 : Math.abs(me.car!.car.speed) < 2.5;
    if (nearest < 7 && still) bust += dt;
    else bust = Math.max(0, bust - dt * 2);
    if (bust > 1.8) busted();
  } else bust = 0;
  sirenUpdate(nearest);

  // Tokens.
  coins.forEach((m, i) => {
    if (!m.visible) return;
    if (Math.hypot(m.position.x - px, m.position.z - pz) < (me.mode === "car" ? 3.6 : 2)) {
      m.visible = false;
      save.coins.push(i);
      save.cash += 25;
      store();
      chord([988, 1319], { gap: 0.05, gain: 0.08, decay: 0.25 });
      if (save.coins.length === TOTAL_COINS) {
        save.cash += 1000;
        store();
        big("ALL TOKENS!", 2000);
        toast("Every token in Harborview found. +$1,000!");
      } else toast(`Token ${save.coins.length} of ${TOTAL_COINS}! +$25`, 1600);
    }
  });
  updateJobs(dt);
}

function busted() {
  bust = 0;
  heat = 0;
  const fine = Math.min(save.cash, Math.max(50, Math.round(save.cash * 0.1)));
  save.cash -= fine;
  store();
  big("BUSTED", 1800);
  toast(fine ? `Fined $${money(fine)}. Drive nicely now.` : "Let off with a warning. Drive nicely now.");
  tone({ freq: 196, type: "square", gain: 0.08, decay: 0.6 });
  if (job) jobFail("Job lost.");
  if (me.mode === "car") {
    me.car!.role = "parked";
    me.car = null;
    me.mode = "foot";
    hero.g.visible = true;
    engine.silence();
  }
  for (const v of vehicles.slice()) if (v.role === "police") removeVehicle(v);
  me.x = city.station[0];
  me.z = city.station[1] + 5;
  me.vx = me.vz = 0;
  camYaw = 0;
  updateUi();
}

// Debug: let the player's car follow the road network.
let autopilot = false;
function aiDriveTo(v: Vehicle) {
  if (!v.route) {
    const a: Node = [Math.round(v.car.x / P), Math.round(v.car.z / P)];
    v.route = { a, b: neighbours(a)[0], c: a, cruise: 14, blocked: 0, reverse: 0 };
    v.route.c = nextNode(a, v.route.b);
  }
  return aiDrive(v, 1 / 120);
}

// ---------------------------------------------------------------- menus

let paused = true;
function mainMenu() {
  paused = true;
  engine.silence();
  if (document.pointerLockElement) document.exitPointerLock();
  const cont = save.started;
  card.innerHTML = `
    <h1>Harborview</h1>
    <p class="dv-sub">An open city by the sea. Borrow cars, run courier jobs and taxi fares, race the streets, hunt down hidden tokens, and keep the police off your tail.</p>
    ${cont ? `<p class="dv-sub hv-progress">$${money(save.cash)} · ${save.coins.length}/${TOTAL_COINS} tokens · ${save.jobs} jobs done</p>` : ""}
    <button class="btn primary big" data-a="play">${cont ? "Continue" : "Play"}</button>
    ${cont ? `<button class="btn big" data-a="new">New game</button>` : ""}
    <div class="dv-opts"><label class="switch-row dv-opt">Sound <input type="checkbox" class="switch c-sound" ${save.sound ? "checked" : ""} /></label></div>
    <ul class="dv-help">${
      isTouch
        ? "<li>On foot: drag on the left to walk, drag on the right to look. Tap ENTER next to a car to drive.</li><li>Driving: arrows steer, GAS and BRAKE on the right, EXIT to get out.</li>"
        : "<li>On foot: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk, <kbd>Shift</kbd> run, mouse looks (click the view).</li><li><kbd>E</kbd> get in or out of a car. Driving: <kbd>W</kbd>/<kbd>S</kbd> gas and brake, <kbd>A</kbd>/<kbd>D</kbd> steer, <kbd>Space</kbd> handbrake, <kbd>C</kbd> look back.</li>"
    }<li>Green markers are courier jobs, orange is a street race. Drive a yellow taxi to pick up fares.</li></ul>`;
  menu.hidden = false;
  updateUi();
}
function pauseMenu() {
  if (paused) return;
  paused = true;
  engine.silence();
  if (document.pointerLockElement) document.exitPointerLock();
  card.innerHTML = `<h2>Paused</h2><p class="dv-sub">$${money(save.cash)} · ${save.coins.length}/${TOTAL_COINS} tokens · ${save.jobs} jobs done</p>
    <button class="btn primary big" data-a="resume">Resume</button>
    <button class="btn big" data-a="menu">Main menu</button>`;
  menu.hidden = false;
  updateUi();
}
function resume() {
  paused = false;
  menu.hidden = true;
  controls.clear();
  last = performance.now();
  if (me.mode === "car") engine.start();
  updateUi();
}
card.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  unlockAudio();
  const a = b.dataset.a;
  if (a === "play" || a === "resume") {
    if (!save.started) {
      save.started = true;
      store();
      setTimeout(() => toast(isTouch ? "Walk to a car and tap ENTER to drive." : "Walk up to a car and press E to drive.", 3500), 600);
    }
    resume();
    if (!isTouch && me.mode === "foot") canvas.requestPointerLock?.()?.catch?.(() => {});
  }
  if (a === "menu") mainMenu();
  if (a === "new") {
    if (b.dataset.sure) {
      save = { ...fresh(), sound: save.sound, started: true };
      store();
      coins.forEach((m) => (m.visible = true));
      job = null;
      heat = 0;
      placePlayer();
      resume();
    } else {
      b.dataset.sure = "1";
      b.textContent = "Tap again to start over";
    }
  }
});
card.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (!t.classList.contains("c-sound")) return;
  save.sound = t.checked;
  setSoundEnabled(save.sound);
  store();
});
$(".c-pause").addEventListener("click", () => (paused ? resume() : pauseMenu()));
controls.onKey(["Escape", "KeyP"], () => (paused ? resume() : pauseMenu()));
document.addEventListener("pointerlockchange", () => {
  if (!document.pointerLockElement && !paused && !isTouch && me.mode === "foot") pauseMenu();
});
document.addEventListener("visibilitychange", () => document.hidden && pauseMenu());

// ---------------------------------------------------------------- setup

function placePlayer() {
  for (const v of vehicles.slice()) removeVehicle(v);
  const [x, z, h] = city.spawn;
  me.x = x;
  me.z = z;
  me.h = h;
  me.mode = "foot";
  me.car = null;
  hero.g.visible = true;
  camYaw = h;
  for (const [px, pz, ph] of city.parking) makeVehicle(pick(["hatch", "sport", "van", "hatch"]), "parked", px, pz, ph);
  // A sports car by the spawn point and a taxi at the stand.
  makeVehicle("sport", "parked", P * 3 + 30, P - 6.2, Math.PI / 2);
  makeVehicle("taxi", "parked", city.jobSpots.taxi[0] + 8, P * 2 + 6.2, -Math.PI / 2);
  for (let k = 0; k < 24; k++) {
    // Cars parked along the kerbs.
    const a: Node = [Math.floor(rand() * (GRID + 1)), Math.floor(rand() * (GRID + 1))];
    const b = neighbours(a)[Math.floor(rand() * neighbours(a).length)];
    const [cx, cz] = lanePoint(a, b, 14 + rand() * (P - 28), 6.3);
    const [ax, az] = nodePos(a);
    const [bx, bz] = nodePos(b);
    if (vehicles.some((v) => Math.hypot(v.car.x - cx, v.car.z - cz) < 8)) continue;
    makeVehicle(rand() < 0.15 ? "taxi" : pick(["hatch", "sport", "van", "hatch"]), "parked", cx, cz, Math.atan2(bx - ax, bz - az));
  }
  camPos.set(me.x - Math.sin(camYaw) * 6, 4, me.z - Math.cos(camYaw) * 6);
}
placePlayer();

// ---------------------------------------------------------------- frame

let last = performance.now();
let mapTimer = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) {
    let left = dt;
    while (left > 1e-4) {
      const h = Math.min(1 / 90, left);
      step(h);
      left -= h;
    }
  }
  const t = now / 1000;
  const px = me.mode === "car" ? me.car!.car.x : me.x;
  const pz = me.mode === "car" ? me.car!.car.z : me.z;
  if (paused && !save.started) {
    // Slow aerial drift over the city behind the title.
    const a = t * 0.05;
    camera.position.set(SIZE / 2 + Math.cos(a) * 260, 120, SIZE / 2 + Math.sin(a) * 260);
    camera.lookAt(SIZE / 2, 0, SIZE / 2);
  } else if (me.mode === "car") chase.update(me.car!.car, dt, controls.has("KeyC"));
  else footCamera(dt);
  sun.position.set(px + SUN_DIR.x * 220, SUN_DIR.y * 220, pz + SUN_DIR.z * 220);
  sun.target.position.set(px, 0, pz);
  sunDisc.position.set(camera.position.x + SUN_DIR.x * 900, camera.position.y + SUN_DIR.y * 900 * 0.35, camera.position.z + SUN_DIR.z * 900);
  sunDisc.lookAt(camera.position);
  for (const c of coins) if (c.visible) {
    c.rotation.y = t * 2.4;
    c.position.y = 1.3 + Math.sin(t * 3 + c.position.x) * 0.15;
  }
  for (const b of boats) {
    b.position.y = -0.4 + Math.sin(t * 1.3 + b.userData.bob) * 0.12;
    b.rotation.z = Math.sin(t * 1.1 + b.userData.bob) * 0.04;
  }
  const wm = (city.water.material as THREE.MeshLambertMaterial).map!;
  wm.offset.set(t * 0.004, t * 0.002);
  if (target.visible) (target.children[1] as THREE.Mesh).scale.setScalar(1 + Math.sin(t * 4) * 0.06);

  // HUD.
  cashEl.textContent = money(save.cash);
  drawStars();
  if (job) {
    const mm = Math.max(0, Math.ceil(job.time));
    const what = job.kind === "courier" ? "Deliver the parcel" : job.kind === "race" ? `Checkpoint ${job.stage + 1} of ${job.targets.length}` : job.waiting ? "Pick up the passenger" : "Drop off the passenger";
    jobEl.hidden = false;
    jobEl.innerHTML = `${what} · <b class="${mm <= 10 ? "low" : ""}">${Math.floor(mm / 60)}:${String(mm % 60).padStart(2, "0")}</b>`;
  } else jobEl.hidden = true;
  if (me.mode === "car") kmh.textContent = String(Math.round(Math.abs(me.car!.car.speed) * 3.6));
  const near = me.mode === "foot" && !paused ? nearestCar() : null;
  enterBtn.hidden = !near;
  hintEl.hidden = !near || isTouch;
  if (near && !isTouch) hintEl.innerHTML = `<kbd>E</kbd> ${near.role === "traffic" ? "Borrow this car" : near.role === "police" ? "Take the police car" : near.kind === "taxi" ? "Drive the taxi" : "Get in"}`;
  if (!paused && me.mode === "car") engine.update(me.car!.car.speed, me.car!.car.spec.top, controls.drive().throttle, me.car!.car.slip);
  mapTimer -= dt;
  if (mapTimer <= 0) {
    drawMap(px, pz);
    mapTimer = 1 / 20;
  }
  renderer.render(scene, camera);
}

function drawMap(px: number, pz: number) {
  const g = mapCtx;
  const S = 1.05; // px per metre
  const heading = me.mode === "car" ? me.car!.car.heading : camYaw;
  g.save();
  g.clearRect(0, 0, 300, 300);
  g.beginPath();
  g.roundRect(0, 0, 300, 300, 24);
  g.clip();
  g.fillStyle = "#7fae6a";
  g.fillRect(0, 0, 300, 300);
  // Heading-up: the direction you face points to the top of the map.
  const hc = Math.cos(heading);
  const hs = Math.sin(heading);
  g.translate(150, 150);
  g.transform(-hc * S, -hs * S, hs * S, -hc * S, 0, 0);
  g.translate(-px, -pz);
  g.fillStyle = "#3d8fc4";
  g.fillRect(-600, WATER_Z - 800, SIZE + 1200, 800);
  g.fillStyle = "#c9c2b2";
  g.fillRect(-56, WATER_Z, SIZE + 112, -HALF - WATER_Z);
  g.fillStyle = "#5b5e63";
  g.fillRect(-HALF, -HALF, SIZE + ROADW, SIZE + ROADW);
  for (let bx = 0; bx < GRID; bx++)
    for (let bz = 0; bz < GRID; bz++) {
      g.fillStyle = "#d8d2c4";
      g.fillRect(bx * P + HALF, bz * P + HALF, P - ROADW, P - ROADW);
    }
  g.fillStyle = "#9a948a";
  for (const s of starts)
    if (s.m.visible) {
      g.fillStyle = s.kind === "race" ? "#e88a3c" : "#3fbf6a";
      g.beginPath();
      g.arc(s.x, s.z, 9, 0, Math.PI * 2);
      g.fill();
    }
  g.fillStyle = "#f2c063";
  coins.forEach((m) => {
    if (!m.visible) return;
    g.beginPath();
    g.arc(m.position.x, m.position.z, 4, 0, Math.PI * 2);
    g.fill();
  });
  for (const v of vehicles)
    if (v.role === "police") {
      g.fillStyle = Math.sin(performance.now() / 120) > 0 ? "#ff3030" : "#3050ff";
      g.beginPath();
      g.arc(v.car.x, v.car.z, 7, 0, Math.PI * 2);
      g.fill();
    }
  g.restore();
  // Job target: on the map, or an arrow at the edge.
  if (target.visible) {
    const dx = target.position.x - px;
    const dz = target.position.z - pz;
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    let mx = (-c * dx + s * dz) * S;
    let my = (-s * dx - c * dz) * S;
    const lim = 132;
    const m = Math.max(Math.abs(mx), Math.abs(my));
    if (m > lim) {
      mx *= lim / m;
      my *= lim / m;
    }
    mapCtx.fillStyle = job?.kind === "race" ? "#e88a3c" : "#f2c063";
    mapCtx.strokeStyle = "#1e1c19";
    mapCtx.lineWidth = 3;
    mapCtx.beginPath();
    mapCtx.arc(150 + mx, 150 + my, 9, 0, Math.PI * 2);
    mapCtx.fill();
    mapCtx.stroke();
  }
  // You: an arrow pointing up.
  g.fillStyle = "#fff";
  g.strokeStyle = "#1e1c19";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(150, 136);
  g.lineTo(160, 160);
  g.lineTo(150, 154);
  g.lineTo(140, 160);
  g.closePath();
  g.fill();
  g.stroke();
}
const ROADW = 16;

mainMenu();
requestAnimationFrame(frame);

if (location.hash === "#debug")
  (window as unknown as Record<string, unknown>).__city = {
    me,
    get vehicles() {
      return vehicles;
    },
    get peds() {
      return peds;
    },
    get job() {
      return job;
    },
    get heat() {
      return heat;
    },
    set heat(n: number) {
      heat = n;
    },
    enter: enterCar,
    exit: exitCar,
    auto(on: boolean) {
      autopilot = on;
    },
    sim(seconds: number) {
      for (let k = 0; k < seconds * 90; k++) step(1 / 90);
    },
    teleport(x: number, z: number) {
      if (me.mode === "car") me.car!.car.place(x, z, me.car!.car.heading);
      else {
        me.x = x;
        me.z = z;
      }
    },
    startJob,
    save: () => save,
    camera,
    scene,
  };
