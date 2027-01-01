// Work done on foot, in first person: the walking itself, the hand work, and the jobs out on the line.
// A job is a list of steps. A step is one spot, or a list of spots that can be done in any order.
import * as THREE from '../vendor/three.module.js';
import { PLAT, THROAT, DIR } from './line.js';
import { CAR } from './sim.js';

const mats = {}, mat = c => mats[c] ||= new THREE.MeshLambertMaterial({ color: c });
const ring = () => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.strokeStyle = '#21122a'; g.lineWidth = 26; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.stroke(); g.strokeStyle = '#ffd400'; g.lineWidth = 15; g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
let RING;

export class Walk {
  // at(s, lat) gives a place and the direction of the line there, as in line.js. ground gives the height of the floor.
  constructor(o) {
    Object.assign(this, { x: 0, z: 0, yaw: 0, pitch: -0.05, y: 0, lift: 0, eye: 1.68, keys: {}, move: [0, 0], held: false, val: 0, carry: null, spots: [], queue: [], t: 0, limit: 0, good: 0, over: false, clamp: (x, z) => [x, z], ground: () => 0, say() {}, sfx() {}, end() {} }, o);
    this.y = this.ground(this.x, this.z); this.group = new THREE.Group(); this.scene.add(this.group); RING ||= ring();
    this.ringMat = new THREE.SpriteMaterial({ map: RING, depthTest: false, transparent: true, fog: false, toneMapped: false }); this.rings = Array.from({ length: 14 }, () => { const s = new THREE.Sprite(this.ringMat); s.visible = false; s.renderOrder = 9; this.group.add(s); return s; });
    this.hand = new THREE.Group(); this.cam.add(this.hand); if (!this.cam.parent) this.scene.add(this.cam);
  }
  place(x, z, y, q = {}) { const a = this.at(z, x, q); return new THREE.Vector3(a.x, y, a.z); }
  // A box at a place on the line, turned with it: width across, height, length along.
  box(w, h, l, c, x, z, y = 0, g = this.group) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), typeof c === 'string' ? mat(c) : c), a = this.at(z, x); m.position.set(a.x, y + h / 2, a.z); m.rotation.y = Math.atan2(a.tx, a.tz); m.castShadow = true; g.add(m); return m; }
  // What the player is holding.
  hold3(c, w = 0.3, h = 0.25, l = 0.35) { this.hand.clear(); if (!c) { this.carry = null; return; } const m = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, h * 0.55, l * 0.55), new THREE.MeshLambertMaterial({ color: c })); m.position.set(0.44, -0.44, -1); m.rotation.set(0.2, 0.3, 0); this.hand.add(m); this.carry = c; }
  run(steps) { this.queue = steps; this.total = steps.length; this.next(); }
  next() { const s = this.queue.shift(); if (!s) { this.finish(true); return; } this.spots = Array.isArray(s) ? [...s] : [s]; this.val = 0; this.spots.forEach(p => p.start?.()); }
  finish(ok) { if (this.over) return; this.over = true; this.end(ok, this); }
  close() { this.scene.remove(this.group); this.group.traverse(o => o.geometry?.dispose()); this.hand.clear(); this.cam.remove(this.hand); }
  done(p) { this.sfx('click'); this.good++; this.val = 0; this.held = false; this.spots = this.spots.filter(q => q !== p); p.done?.(); if (!this.spots.length && !this.over) this.next(); }
  get near() { let b = null, d0 = 99; for (const p of this.spots) { const d = Math.hypot(p.x - this.x, p.z - this.z); if (d < (p.r || 2.4) && d < d0) { d0 = d; b = p; } } return b; }
  // The action key or button went down or up.
  press(on) {
    const p = this.near; if (on === this.held) return; this.held = on; if (!p) return;
    if (on) { if (p.kind === 'press') this.done(p); else if (p.kind === 'try') { if (p.ok()) this.done(p); } else if (p.kind === 'crank') { this.val += 1 / p.n; this.sfx('hit'); if (this.val >= 1) this.done(p); } else if (p.kind === 'card') { this.held = false; p.open(() => this.done(p)); } } else if (p.kind === 'gauge') {
      if (this.val > 0.72 && this.val < 0.9) { p.got = (p.got || 0) + 1; p.each?.(p.got); this.val = 0; this.sfx('click'); if (p.got >= (p.n || 1)) this.done(p); else this.say('j_again', 'good'); } else { this.say(this.val >= 0.9 ? 'j_toomuch' : 'j_toolittle', 'bad'); this.val = 0; }
    }
  }
  look(dx, dy) { this.yaw -= dx * 0.005; this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch + dy * 0.004)); }
  update(dt) {
    const K = this.keys, turn = (K.right ? 1 : 0) - (K.left ? 1 : 0); this.yaw += turn * dt * 1.9; this.t += dt;
    let f = (K.f ? 1 : 0) - (K.b ? 1 : 0) - this.move[1], r = (K.r ? 1 : 0) - (K.l ? 1 : 0) + this.move[0]; const m = Math.hypot(f, r), sp = (K.run ? 7.5 : 4.6) * dt / Math.max(1, m);
    if (!this.lift || this.lift < 0.2) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), old = [this.x, this.z]; [this.x, this.z] = this.clamp(this.x + (s * f + c * r) * sp, this.z + (c * f - s * r) * sp, old); this.step = (this.step || 0) + (m > 0.1 ? Math.hypot(this.x - old[0], this.z - old[1]) : 0); }
    this.y += (this.ground(this.x, this.z) - this.y) * Math.min(1, dt * 9);
    const p = this.near; this.cur = p;
    if (p && this.held) {
      if (p.kind === 'hold' || p.kind === 'climb') { this.val += dt / p.n; if (p.kind === 'climb') this.lift = p.from + (p.to - p.from) * Math.min(1, this.val); p.live?.(dt, this); if (this.val >= 1) this.done(p); }
      if (p.kind === 'gauge') { this.val += dt * 0.62; if (this.val > 1) { this.val = 1; this.press(false); } }
      if (p.kind === 'paint') { p.live(dt, this); if (this.val >= 1) this.done(p); }
    } else if (p && (p.kind === 'hold' || p.kind === 'climb') && this.val > 0) { if (p.kind === 'hold') this.val = Math.max(0, this.val - dt * 0.15); }
    if (!p) this.held = false; if (p !== this.was) { if (p?.kind !== 'paint') this.val = 0; this.was = p; }
    if (this.limit && this.t > this.limit) this.finish(false);
    this.each?.(dt);
    const a = this.at(this.z, this.x), e = this.y + this.lift + this.eye + Math.sin((this.step || 0) * 3.2) * 0.035, c = this.cam, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch), dx = a.tx * cy - a.tz * sy, dz = a.tz * cy + a.tx * sy; this.dir = [dx, dz];
    c.position.set(a.x, e, a.z); c.up.set(0, 1, 0); c.lookAt(a.x + dx * cp, e + Math.sin(this.pitch), a.z + dz * cp); const port = innerWidth < innerHeight; c.fov = port ? 78 : 66; c.near = 0.12; c.far = 7000; c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.rings.forEach((g, i) => { const q = this.spots[i]; g.visible = !!q && !q.quiet; if (!g.visible) return; const v = this.place(q.x, q.z, this.ground(q.x, q.z) + (q.y ?? 1.2)), d = v.distanceTo(c.position); g.position.copy(v); g.scale.setScalar(Math.max(0.12, d * 0.045) * (1 + 0.14 * Math.sin(this.t * 5))); this.ringMat.opacity = 1; });
    return { dist: 12, foot: 1, yaw: Math.atan2(-dx, -dz), v: 0, fx: a.x, fz: a.z, s: this.z };
  }
}

// ------------------------------------------------------------------ jobs on the line
// Each takes the walk, the sim and the incident, builds what is needed and returns its steps.
const shade = (w, g) => { const m = new THREE.Mesh(g, mat('#2c2f33')); w.group.add(m); return m; };
const line = (w, a, b, c = '#d8a12c') => { const g = new THREE.BufferGeometry().setFromPoints([a, b]), m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: c })); w.group.add(m); return m; };
const van = (w, x, z) => { w.box(1.1, 0.75, 1.9, '#f07a1c', x, z, 0.35); w.box(1.14, 0.14, 1.94, '#f4f1ea', x, z, 0.8); return { x, z, y: 1 }; };

export const JOBS = {
  signal(w, sim, c) {
    const g = sim.L.sig[c.sig], x = sim.L.lat[g.t] - DIR[g.t] * 2.75, s = g.at; const v = van(w, w.x - Math.sign(w.x) * 2.4, w.z + 5); const pad = w.box(0.9, 1.1, 0.5, '#aeb6bb', x + Math.sign(x) * 0.1, s + 1.3, 0.3);
    return [{ ...v, kind: 'press', say: 'j_tools', done: () => w.hold3('#c0392b', 0.34, 0.2, 0.2) }, { x, z: s + 1.3, y: 0.9, kind: 'card', say: 'j_wires', open: w.wires }, { x, z: s - 0.6, y: 2, kind: 'climb', n: 1.6, from: 0, to: 3.1, say: 'j_climb', done: () => w.hold3('#fff3c0', 0.14, 0.14, 0.14) }, { x, z: s - 0.6, y: 5.6, kind: 'hold', n: 3, say: 'j_lamp', done: () => w.hold3() }, { x, z: s - 0.6, y: 1, kind: 'climb', n: 1.4, from: 3.1, to: 0, say: 'j_down' }, { x, z: s + 1.3, y: 0.9, kind: 'gauge', n: 2, say: 'j_testsig', done: () => { pad.material = mat('#2f8f4e'); } }];
  },
  wire(w, sim, c) {
    const x = sim.L.lat[c.t], s = c.s, up = sim.L.lift(s), v = van(w, w.x - Math.sign(w.x) * 2.4, w.z + 5), mast = Math.sign(x || 1) * (24.2 + sim.L.off - 1.2), cut = [line(w, w.place(x, s - 9, 6.1 + up), w.place(x + 0.7, s - 2.2, 2.7 + up)), line(w, w.place(x, s + 9, 6.1 + up), w.place(x - 0.5, s + 2, 3.1 + up))]; let earth;
    w.box(2, 0.3, 3, '#ffd400', x, s, 0.5); for (const a of [-0.8, 0.8]) for (const b of [-1.3, 1.3]) w.box(0.1, 2.6, 0.1, '#ffd400', x + a, s + b, 0.8); w.box(2, 0.12, 3, '#8b9096', x, s, 3.2);
    return [{ ...v, kind: 'press', say: 'j_pole', done: () => w.hold3('#35a46a', 0.07, 1.1, 0.07) }, { x: mast, z: Math.round(s / 50) * 50, y: 1.3, kind: 'hold', n: 3, say: 'j_earth', done: () => { w.hold3(); earth = w.box(0.1, 6, 0.1, '#35a46a', mast, Math.round(s / 50) * 50 + 0.6); } }, { x, z: s, y: 1.4, kind: 'climb', n: 2, from: 0, to: 2.9, say: 'j_tower' }, { x, z: s, y: 5.4, kind: 'gauge', n: 3, say: 'j_tension', each: k => { const e = cut[k > 1 ? 1 : 0]; e.geometry.setFromPoints([w.place(x, s + (k > 1 ? 9 : -9), 6.1 + up), w.place(x, s, [0, 4.6, 5.3, 6.05][k] + up)]); }, done: () => cut.forEach((e, i) => e.geometry.setFromPoints([w.place(x, s + (i ? 9 : -9), 6.1 + up), w.place(x, s, 6.05 + up)])) }, { x, z: s, y: 5.4, kind: 'hold', n: 3, say: 'j_clamp' }, { x, z: s, y: 1.4, kind: 'climb', n: 1.6, from: 2.9, to: 0, say: 'j_down' }, { x: mast, z: Math.round(s / 50) * 50, y: 1.3, kind: 'hold', n: 1.5, say: 'j_unearth', done: () => earth?.removeFromParent() }];
  },
  points(w, sim, c) {
    const x = sim.L.lat[c.t], v = van(w, w.x - Math.sign(w.x) * 2.4, w.z + 5), dz = c.key.endsWith('N') ? 1 : -1, s = c.s, rocks = [0, 1, 2].map(k => { const p = { x: x + [0.6, -0.7, 0.5][k], z: s + k * 2.4 * dz, y: 0.35 }; const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34), mat('#6b6258')); m.position.copy(w.place(p.x, p.z, 0.55)); w.group.add(m); return { ...p, kind: 'hold', n: 1.6, say: 'j_stones', done: () => m.removeFromParent() }; });
    const mx = x - 2.1, blade = w.box(0.12, 0.16, 7, '#c9ced2', x + 0.55, s + 3 * dz, 0.42); w.box(0.8, 0.45, 1.5, '#4b5563', mx, s, 0.3);
    return [{ ...v, kind: 'press', say: 'j_tools', done: () => w.hold3('#8b9096', 0.08, 0.08, 0.8) }, rocks, { x: mx, z: s, y: 0.8, kind: 'crank', n: 16, say: 'j_crank', done: () => { blade.position.copy(w.place(x + 0.78, s + 3 * dz, 0.5)); w.hold3('#2f9e44', 0.14, 0.24, 0.14); } }, [0, 1].map(k => ({ x: x + 0.8, z: s + (1 + k * 3.4) * dz, y: 0.4, kind: 'hold', n: 1.4, say: 'j_grease' })), { x: mx, z: s, y: 0.8, kind: 'gauge', n: 2, say: 'j_testpts' }];
  },
  train(w, sim, c) {
    const T = sim.train(c.T), x = sim.lat(T, T.s) + Math.sign(w.x) * 2.35, v = van(w, w.x - Math.sign(w.x) * 2.4, w.z + 5), bad = 1 + Math.random() * 5 | 0, z = k => T.s - T.dir * k * CAR, tries = [1, 2, 3, 4, 5].map(k => ({ x, z: z(k), y: 0.9, kind: 'try', say: 'j_leak', k, ok: () => { if (k === bad) { w.spots = []; w.hiss = null; w.sfx('click'); return true; } w.say('j_notthis'); w.spots = w.spots.filter(p => p.k !== k); return false; } }));
    w.hiss = { x, z: z(bad) }; for (let k = 1; k < 6; k++) w.box(0.16, 0.16, 1.2, '#1c1d1f', x - Math.sign(w.x) * 0.4, z(k), 0.8);
    return [tries, { ...v, kind: 'press', say: 'j_hose', done: () => w.hold3('#1c1d1f', 0.12, 0.12, 0.8) }, { x, z: z(bad), y: 0.9, kind: 'hold', n: 3, say: 'j_fithose', done: () => { w.hold3(); w.box(0.18, 0.18, 1.2, '#d8432f', x - Math.sign(w.x) * 0.4, z(bad), 0.8); } }, { x, z: z(0) - T.dir * 2, y: 1.5, kind: 'gauge', n: 2, say: 'j_air' }];
  },
  derail(w, sim, c) {
    const T = sim.train(c.T), d = T.dir, x0 = sim.lat(T, T.s), sx = Math.sign(w.x) || 1, v = van(w, w.x - sx * 2.4, w.z + 5), ez = T.s + d * 24, x = x0 + sx * 2.6; T.rail = 1;
    const eng = new THREE.Group(); w.group.add(eng); w.box(3, 2.9, 14, '#ffd400', x0, ez + d * 4, 1, eng); w.box(3.05, 0.5, 14.05, '#c0392b', x0, ez + d * 4, 1.5, eng); w.box(2.7, 0.8, 13, '#2a2b2e', x0, ez + d * 4, 0.35, eng); w.box(3.1, 1, 2, '#27313a', x0, ez - d * 2, 2.6, eng);
    const ramp = k => { const z = T.s - d * (5 + k * 14); return [{ x: v.x, z: v.z + 2.5 + k, y: 0.5, kind: 'press', say: 'j_ramp', start: () => w.box(0.5, 0.25, 1, '#e8862a', v.x, v.z + 2.5 + k, 0.3), done: () => w.hold3('#e8862a', 0.5, 0.2, 0.3) }, { x, z, y: 0.5, kind: 'hold', n: 2, say: 'j_setramp', done: () => { w.hold3(); w.box(0.5, 0.3, 1.2, '#e8862a', x - sx * 0.7, z, 0.3); } }]; };
    return [...ramp(0), ...ramp(1), { x: x0 + sx * 2, z: ez - d * 6, y: 1, kind: 'hold', n: 2.5, say: 'j_chain', done: () => w.box(0.16, 0.16, 15, '#8b9096', x0, T.s + d * 9, 0.9) }, { x: x0 + sx * 2.6, z: ez - d * 2, y: 1.6, kind: 'gauge', n: 3, say: 'j_pull', each: k => { T.rail = 1 - k / 3; T.s += d * 1.2; eng.position.add(w.place(0, T.s + d * 1.2, 0).sub(w.place(0, T.s, 0))); w.sfx('horn'); } }];
  },
};
// The night shift: small jobs on both sides of a station, in any order, before the first train.
export function nightJobs(w, sim, i) {
  const L = sim.L, c = L.st[i].s, T = L.tracks, pick = a => a[Math.random() * a.length | 0], out = [], ok = s => !L.creeks.some(k => Math.abs(k.s - s) < k.half + 20) && !(L.lift(s) > 0);
  const add = (kind, n, say, x, z, y, more = {}) => { if (ok(z)) out.push({ kind, n, say, x, z, y, ...more }); };
  for (let k = 0; k < 3; k++) { const t = pick(T), z = c + (k % 2 ? 1 : -1) * (165 + Math.random() * 60), m = w.box(0.3, 0.3, 0.3, '#b5562c', L.lat[t] + 0.95, z, 0.4); add('hold', 2.2, 'n_bolt', L.lat[t] + 0.95, z, 0.5, { done: () => { m.material = mat('#9aa3ab'); } }); }
  for (const d of [-1, 1]) { const z = c + d * 178, x = L.lat[T[0]] - 2.1; w.box(0.8, 0.45, 1.5, '#4b5563', x, z, 0.3); add('crank', 10, 'n_points', x, z, 0.8); }
  const g = L.sig[Object.keys(L.sig).find(k => L.sig[k].i === i)]; if (g) add('card', 0, 'n_signal', L.lat[g.t] - DIR[g.t] * 2.75, g.at, 1.4, { open: w.wires });
  const dx = (L.bed + 3.5) * (Math.random() < 0.5 ? -1 : 1); w.box(1.4, 0.5, 2.4, '#5b4a3a', dx, c - 190, 0); add('hold', 3, 'n_drain', dx, c - 190, 0.5);
  const p = L.plats[0], mx = (p[0] + p[1]) / 2; add('hold', 2.5, 'n_lamp', mx, c + 40, 2.2); add('gauge', 2, 'n_wire', L.lat[T[1]], c + 205, 1.6); return out;
}
// Dabbawala: crates with this train's mark go into the luggage coach before the doors close.
export function dabba(w, sim, T, marks) {
  const s0 = T.s - T.dir * CAR * 3.5, x = sim.L.lat[T.path[0].t], sd = sim.side(T) * T.dir, edge = x + sd * 1.85, back = x + sd * 5.4, mine = marks[0]; let left = 6;
  w.box(0.08, 1.9, 1.5, mine, x + sd * 1.66, s0, 1.45); const door = { x: edge + sd * 0.5, z: s0, y: 1.2, r: 2, kind: 'try', say: 'd_load', ok: () => { if (w.carry === mine) { left--; w.loaded = 6 - left; w.hold3(); w.sfx('hit'); if (!left) { w.finish(true); return false; } } else { w.wrong = (w.wrong || 0) + 1; w.say('d_wrong', 'bad'); w.hold3(); } w.spots = crates(); return false; } };
  const box = Array.from({ length: 10 }, (_, k) => { const c = k < 6 ? mine : marks[1 + k % (marks.length - 1)]; return { c, k: Math.random() }; }).sort((a, b) => a.k - b.k).map((b, k) => { const z = s0 - T.dir * (9 + (k % 5) * 1.7), X = back + sd * (k > 4 ? 1.6 : 0), g = new THREE.Group(); w.group.add(g); w.box(0.9, 0.5, 1.2, '#a9793f', X, z, 1.25, g); w.box(0.96, 0.34, 1.26, b.c, X, z, 1.33, g); for (let q = 0; q < 3; q++) w.box(0.22, 0.3, 0.22, '#c9ced2', X, z - 0.35 + q * 0.35, 1.72, g); return { x: X, z, y: 0.5, r: 1.7, kind: 'try', say: 'd_take', g, c: b.c }; });
  const crates = () => box.filter(b => !b.gone).map(b => ({ ...b, quiet: false, ok: () => { b.gone = 1; b.g.removeFromParent(); w.hold3(b.c, 0.5, 0.28, 0.4); w.spots = [door]; return false; } }));
  return crates();
}
