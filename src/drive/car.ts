// Arcade car handling, low-poly car models, a chase camera and an engine
// sound, shared by Hairpin (racing) and Harborview (open city).
import * as THREE from "three";
import { audioContext } from "../shared/sound";

export interface DriveInput {
  throttle: number; // 0..1
  brake: number; // 0..1 (brake, then reverse)
  steer: number; // -1 left .. 1 right
  handbrake: boolean;
}
export const idle = (): DriveInput => ({ throttle: 0, brake: 0, steer: 0, handbrake: false });

export interface CarSpec {
  top: number; // top speed, m/s
  accel: number;
  grip: number;
  turn: number;
}
export const SPECS: Record<string, CarSpec> = {
  sport: { top: 46, accel: 15, grip: 9, turn: 2.35 },
  hatch: { top: 36, accel: 12, grip: 8, turn: 2.5 },
  van: { top: 30, accel: 8, grip: 6.5, turn: 1.9 },
  police: { top: 48, accel: 16, grip: 9, turn: 2.4 },
  taxi: { top: 38, accel: 12, grip: 8, turn: 2.4 },
};

const tmp = new THREE.Vector3();

export class Car {
  x = 0;
  z = 0;
  heading = 0; // forward = (sin h, cos h)
  vx = 0;
  vz = 0;
  steer = 0; // smoothed
  spin = 0; // yaw rate
  speed = 0; // signed forward speed
  slip = 0; // sideways speed, for tyre squeal and smoke
  offroad = false;
  radius = 1.15;
  readonly mesh = new THREE.Group();
  private body = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private fronts: THREE.Object3D[] = [];
  private roll = 0;
  private pitch = 0;
  private brakeMat: THREE.MeshLambertMaterial;
  lightBar?: THREE.Mesh[];

  constructor(
    public spec: CarSpec,
    colour: number,
    kind: "sport" | "hatch" | "van" | "police" | "taxi" = "sport",
  ) {
    const { group, wheels, fronts, brake, bar } = buildCar(colour, kind);
    this.body.add(group);
    this.mesh.add(this.body);
    for (const w of wheels) this.mesh.add(w);
    this.wheels = wheels;
    this.fronts = fronts;
    this.brakeMat = brake;
    this.lightBar = bar;
  }

  get fx() {
    return Math.sin(this.heading);
  }
  get fz() {
    return Math.cos(this.heading);
  }

  place(x: number, z: number, heading: number) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = this.vz = this.spin = this.speed = this.slip = this.steer = 0;
    this.sync(0);
  }

  update(dt: number, inp: DriveInput) {
    const s = this.spec;
    // Steering eases in, and eases back faster: precise but not twitchy.
    const want = THREE.MathUtils.clamp(inp.steer, -1, 1);
    const rate = Math.abs(want) < Math.abs(this.steer) || want * this.steer < 0 ? 9 : 5.5;
    this.steer += (want - this.steer) * Math.min(1, dt * rate);

    const fx = this.fx;
    const fz = this.fz;
    let vf = this.vx * fx + this.vz * fz; // forward speed
    let vl = this.vx * fz - this.vz * fx; // sideways speed
    const top = this.offroad ? s.top * 0.45 : s.top;

    if (inp.throttle > 0) {
      const room = Math.max(0, 1 - vf / top);
      vf += inp.throttle * s.accel * (0.35 + 0.65 * room) * dt * (vf < 0 ? 2.2 : 1);
    }
    if (inp.brake > 0) {
      if (vf > 0.6) vf -= inp.brake * 30 * dt;
      else vf = Math.max(-top * 0.3, vf - inp.brake * s.accel * 0.7 * dt);
    }
    if (inp.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 9 * dt);
    // Air and rolling drag; much more on grass.
    vf -= vf * (this.offroad ? 1.3 : 0.12) * dt + Math.sign(vf) * Math.min(Math.abs(vf), (inp.throttle ? 0 : 2.2) * dt);
    if (vf > top) vf += (top - vf) * Math.min(1, dt * 2);

    // Tyres kill sideways slide; the handbrake lets the rear step out.
    const grip = inp.handbrake ? s.grip * 0.18 : s.grip * (this.offroad ? 0.6 : 1);
    vl *= Math.exp(-grip * dt);
    this.slip = vl;

    // Turn rate grows with speed at first, then tightens less at high speed.
    const a = Math.abs(vf);
    const turn = this.steer * s.turn * Math.min(1, a / 7) * (1 - 0.42 * Math.min(1, a / s.top)) * Math.sign(vf || 1);
    const yaw = turn * (inp.handbrake ? 1.5 : 1);
    this.spin += (yaw - this.spin) * Math.min(1, dt * 10);
    this.heading -= this.spin * dt; // steering right turns toward -x (screen right when facing +z)

    const nfx = Math.sin(this.heading);
    const nfz = Math.cos(this.heading);
    this.vx = nfx * vf + nfz * vl;
    this.vz = nfz * vf - nfx * vl;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.speed = vf;

    // Body lean for feel.
    this.roll += (-this.spin * a * 0.006 - this.roll) * Math.min(1, dt * 6);
    const pitchWant = inp.brake && vf > 1 ? 0.035 : inp.throttle ? -0.02 : 0;
    this.pitch += (pitchWant - this.pitch) * Math.min(1, dt * 5);
    this.brakeMat.emissiveIntensity = inp.brake && vf > 0.5 ? 1 : 0.25;
    this.sync(dt);
  }

  /** Bounce off something: n is the unit normal pointing away from it. */
  bounce(nx: number, nz: number, push: number, restitution = 0.35) {
    this.x += nx * push;
    this.z += nz * push;
    const into = this.vx * nx + this.vz * nz;
    if (into < 0) {
      this.vx -= (1 + restitution) * into * nx;
      this.vz -= (1 + restitution) * into * nz;
      // Scrub speed along the wall too.
      this.vx *= 0.92;
      this.vz *= 0.92;
    }
    return -into;
  }

  sync(dt: number) {
    this.mesh.position.set(this.x, 0, this.z);
    this.mesh.rotation.y = this.heading;
    this.body.rotation.set(this.pitch, 0, this.roll);
    const roll = (this.speed * dt) / 0.36;
    for (const w of this.wheels) (w.children[0] as THREE.Object3D).rotation.x += roll;
    for (const f of this.fronts) f.rotation.y = -this.steer * 0.5;
  }

  /** Point ahead of the car, for the camera and AI. */
  ahead(d: number, out = tmp) {
    return out.set(this.x + this.fx * d, 0, this.z + this.fz * d);
  }
}

// ---------------------------------------------------------------- models

const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 14).rotateZ(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.3, 8).rotateZ(Math.PI / 2);
const tyreMat = new THREE.MeshLambertMaterial({ color: 0x1d1d1f });
const hubMat = new THREE.MeshLambertMaterial({ color: 0xc8c8cc });
const glassMat = new THREE.MeshLambertMaterial({ color: 0x24313f, emissive: 0x0b1118 });
const lightMat = new THREE.MeshLambertMaterial({ color: 0xfff6d8, emissive: 0xfff2c2, emissiveIntensity: 0.6 });

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function buildCar(colour: number, kind: string) {
  const group = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color: colour });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2a2826 });
  const brake = new THREE.MeshLambertMaterial({ color: 0x7a1010, emissive: 0xff2010, emissiveIntensity: 0.25 });
  let bar: THREE.Mesh[] | undefined;
  const len = kind === "van" ? 4.6 : kind === "hatch" ? 3.7 : 4.2;
  const wid = kind === "van" ? 2.0 : 1.85;
  if (kind === "van") {
    group.add(box(wid, 1.5, len, paint, 0, 1.25, 0));
    group.add(box(wid * 0.96, 0.55, 0.06, glassMat, 0, 1.55, len / 2 - 0.02));
    group.add(box(wid + 0.02, 0.2, len + 0.02, dark, 0, 0.55, 0));
  } else {
    const low = kind === "sport" || kind === "police";
    group.add(box(wid, 0.55, len, paint, 0, 0.72, 0));
    const ch = low ? 0.5 : 0.62;
    const cl = kind === "hatch" ? len * 0.62 : len * 0.5;
    const cz = kind === "hatch" ? -len * 0.1 : -len * 0.05;
    group.add(box(wid * 0.86, ch, cl, paint, 0, 0.98 + ch / 2, cz));
    group.add(box(wid * 0.88, ch * 0.78, cl * 0.98, glassMat, 0, 0.98 + ch / 2, cz));
    group.add(box(wid * 0.84, 0.06, cl * 0.9, paint, 0, 0.98 + ch + 0.02, cz));
    group.add(box(wid + 0.02, 0.18, len + 0.04, dark, 0, 0.5, 0));
    if (kind === "taxi") group.add(box(0.7, 0.22, 0.32, new THREE.MeshLambertMaterial({ color: 0xffe066, emissive: 0x332a00 }), 0, 1.72, cz));
    if (kind === "police") {
      const red = new THREE.MeshLambertMaterial({ color: 0xff3030, emissive: 0xff0000, emissiveIntensity: 0.3 });
      const blue = new THREE.MeshLambertMaterial({ color: 0x3050ff, emissive: 0x0030ff, emissiveIntensity: 0.3 });
      const r = box(0.5, 0.16, 0.3, red, -0.3, 1.58, cz);
      const b = box(0.5, 0.16, 0.3, blue, 0.3, 1.58, cz);
      group.add(r, b);
      bar = [r, b];
      group.add(box(wid + 0.03, 0.22, len * 0.5, new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }), 0, 0.78, 0.2));
    }
    if (kind === "sport") group.add(box(wid * 0.9, 0.06, 0.35, dark, 0, 1.12, -len / 2 + 0.2)); // spoiler
  }
  group.add(box(0.36, 0.16, 0.05, lightMat, -wid / 2 + 0.3, 0.8, len / 2 + 0.01));
  group.add(box(0.36, 0.16, 0.05, lightMat, wid / 2 - 0.3, 0.8, len / 2 + 0.01));
  group.add(box(0.36, 0.14, 0.05, brake, -wid / 2 + 0.3, 0.8, -len / 2 - 0.01));
  group.add(box(0.36, 0.14, 0.05, brake, wid / 2 - 0.3, 0.8, -len / 2 - 0.01));
  const wheels: THREE.Object3D[] = [];
  const fronts: THREE.Object3D[] = [];
  const axle = len / 2 - 0.75;
  for (const [sx, sz] of [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ]) {
    const holder = new THREE.Group();
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(wheelGeo, tyreMat), new THREE.Mesh(hubGeo, hubMat));
    holder.add(spin);
    holder.position.set(sx * (wid / 2 - 0.08), 0.36, sz * axle);
    wheels.push(holder);
    if (sz > 0) fronts.push(holder);
  }
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { group, wheels, fronts, brake, bar };
}

// ---------------------------------------------------------------- camera

export class ChaseCam {
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private ready = false;
  back = 7.5;
  up = 3.1;
  constructor(public cam: THREE.PerspectiveCamera) {}
  reset() {
    this.ready = false;
  }
  update(car: Car, dt: number, lookBack = false) {
    const sp = Math.abs(car.speed);
    const dir = lookBack ? -1 : 1;
    // Follow the direction of travel a little, so drifts swing the view.
    const vel = Math.hypot(car.vx, car.vz);
    let hx = car.fx;
    let hz = car.fz;
    if (vel > 4 && car.speed > 0) {
      hx = hx * 0.75 + (car.vx / vel) * 0.25;
      hz = hz * 0.75 + (car.vz / vel) * 0.25;
    }
    const back = this.back + sp * 0.04;
    const want = new THREE.Vector3(car.x - hx * back * dir, this.up + sp * 0.015, car.z - hz * back * dir);
    const lookAt = new THREE.Vector3(car.x + hx * 6 * dir, 1.1, car.z + hz * 6 * dir);
    if (!this.ready || lookBack) {
      this.pos.copy(want);
      this.look.copy(lookAt);
      this.ready = !lookBack;
    } else {
      const k = 1 - Math.exp(-dt * 7);
      this.pos.lerp(want, k);
      this.look.lerp(lookAt, 1 - Math.exp(-dt * 12));
    }
    this.cam.position.copy(this.pos);
    this.cam.lookAt(this.look);
    const fov = 62 + Math.min(14, sp * 0.3);
    if (Math.abs(this.cam.fov - fov) > 0.05) {
      this.cam.fov += (fov - this.cam.fov) * Math.min(1, dt * 3);
      this.cam.updateProjectionMatrix();
    }
  }
}

// ---------------------------------------------------------------- engine sound

export class EngineSound {
  private osc?: OscillatorNode;
  private osc2?: OscillatorNode;
  private gain?: GainNode;
  private filter?: BiquadFilterNode;
  private squeal?: GainNode;
  start() {
    const c = audioContext();
    if (!c || this.osc) return;
    this.gain = c.createGain();
    this.gain.gain.value = 0;
    this.filter = c.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 600;
    this.osc = c.createOscillator();
    this.osc.type = "sawtooth";
    this.osc2 = c.createOscillator();
    this.osc2.type = "square";
    this.osc.connect(this.filter);
    this.osc2.connect(this.filter);
    this.filter.connect(this.gain).connect(c.destination);
    // Tyre squeal: filtered noise.
    const len = c.sampleRate;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1800;
    bp.Q.value = 6;
    this.squeal = c.createGain();
    this.squeal.gain.value = 0;
    src.connect(bp).connect(this.squeal).connect(c.destination);
    this.osc.start();
    this.osc2.start();
    src.start();
  }
  update(speed: number, top: number, throttle: number, slip: number) {
    const c = audioContext();
    if (!c || !this.osc || !this.gain || !this.filter || !this.osc2 || !this.squeal) {
      if (this.gain) this.gain.gain.value = 0;
      if (this.squeal) this.squeal.gain.value = 0;
      return;
    }
    const r = Math.min(1, Math.abs(speed) / top);
    // Fake gears: rpm climbs and drops back as speed rises.
    const gears = 5;
    const g = Math.min(gears - 1, Math.floor(r * gears));
    const inGear = r * gears - g;
    const rpm = 0.25 + inGear * 0.6 + g * 0.04;
    const f = 45 + rpm * 120;
    const t = c.currentTime;
    this.osc.frequency.setTargetAtTime(f, t, 0.04);
    this.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    this.filter.frequency.setTargetAtTime(300 + rpm * 900 + throttle * 400, t, 0.05);
    this.gain.gain.setTargetAtTime(0.035 + throttle * 0.03 + r * 0.02, t, 0.08);
    const sq = Math.max(0, Math.min(1, (Math.abs(slip) - 3) / 6));
    this.squeal.gain.setTargetAtTime(sq * 0.05, t, 0.05);
  }
  silence() {
    const c = audioContext();
    if (this.gain && c) this.gain.gain.setTargetAtTime(0, c.currentTime, 0.05);
    if (this.squeal && c) this.squeal.gain.setTargetAtTime(0, c.currentTime, 0.05);
  }
}
