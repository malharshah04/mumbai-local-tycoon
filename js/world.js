// Everything you see: the line, the city, the stations, the trains and the weather.
import * as THREE from '../vendor/three.module.js';
import { at, STATIONS, LAT, LAST, N, PLAT, THROAT, LOW, CREEK, S_MIN, S_MAX, TRACKS, DIR } from './line.js';
import { SIG, TYPES, CAR } from './sim.js';
import * as P from './paint.js';

const CHUNK = 500, RAIL_Y = 0.5;
const rng = seed => { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const smooth = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const mix = (a, b, u) => a + (b - a) * u;
const C = new THREE.Color();

// How far the sea is to the west of the line, by distance along it.
const SHORE = [[-600, 420], [0, 480], [1000, 150], [2300, 170], [3300, 620], [5600, 800], [8000, 1300], [11000, 1100], [12700, 420], [14400, 1200], [18000, 2400], [36000, 3200]];
const shore = s => { for (let i = 1; i < SHORE.length; i++) if (s < SHORE[i][0]) { const [a, x] = SHORE[i - 1], [b, y] = SHORE[i]; return mix(x, y, (s - a) / (b - a)) + Math.sin(s / 170) * 14; } return 3200; };
const nearStation = s => { let b = STATIONS[0]; for (const st of STATIONS) if (Math.abs(st.s - s) < Math.abs(b.s - s)) b = st; return b; };

// Collects triangles in the local space of a chunk.
class Geo {
  constructor(o) { this.o = o; this.p = []; this.u = []; this.c = []; this.i = []; }
  v(x, y, z, u = 0, w = 0, c = C) { this.p.push(x - this.o.x, y, z - this.o.z); this.u.push(u, w); this.c.push(c.r, c.g, c.b); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // A band along the line. lat can be a number or a function of s.
  band(s0, s1, step, la, lb, ya, yb, us = 1, vs = 1, col = C) {
    const f = x => typeof x === 'function' ? x : () => x; la = f(la); lb = f(lb);
    const n = Math.max(1, Math.ceil((s1 - s0) / step)); let p;
    for (let k = 0; k <= n; k++) {
      const s = s0 + (s1 - s0) * k / n, A = at(s, la(s)), ax = A.x, az = A.z, B = at(s, lb(s), {});
      const q = [this.v(ax, ya, az, 0, s / vs, col), this.v(B.x, yb, B.z, us, s / vs, col)];
      if (p) this.quad(p[0], p[1], q[1], q[0]); p = q;
    }
  }
  // A box standing at s, lat with its long side along the line.
  box(s, lat, y, len, wid, hei, col, us = 0, turn = 0) {
    const O = at(s, lat), cs = Math.cos(turn), sn = Math.sin(turn), tx = O.tx * cs - O.tz * sn, tz = O.tz * cs + O.tx * sn;
    const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [O.x + tx * a * len / 2 - tz * b * wid / 2, O.z + tz * a * len / 2 + tx * b * wid / 2]);
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], l = k % 2 ? len : wid, U = us ? Math.round(l / us) || 1 : 0, V = us ? Math.round(hei / us) || 1 : 0, off = us ? (Math.abs(s * 7 + lat) | 0) % 8 : 0;
      this.quad(this.v(a[0], y, a[1], off / 8, 0, col), this.v(b[0], y, b[1], (off + U) / 8, 0, col), this.v(b[0], y + hei, b[1], (off + U) / 8, V / 8, col), this.v(a[0], y + hei, a[1], off / 8, V / 8, col));
    }
    const top = us ? C.clone().set('#b9b3a8').lerp(col, 0.25) : col, t = c.map(a => this.v(a[0], y + hei, a[1], 0.01, 0.01, top)); this.quad(t[0], t[1], t[2], t[3]);
  }
  mesh(mat, o = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false; return m;
  }
}
const col = h => new THREE.Color(h);
const WALLS = ['#e8d9bd', '#d8b79a', '#c9d3cf', '#e9e2d6', '#d4c3b2', '#b8c6cf', '#e6c9a0', '#cfa78e', '#dfe3de', '#d9cf9f'].map(col);
const SHEDS = ['#2f6ea3', '#3b82b5', '#8a5a3c', '#a8a39a', '#6e7c84', '#b06b3e'].map(col);
const SHIRTS = ['#e8e4da', '#3b6ea5', '#c8503c', '#e3b23c', '#4f8f62', '#d77fa1', '#7b4d9a', '#2e3a4f', '#8fb7c9', '#f0f0f0'].map(col);

export class World {
  constructor(canvas, low) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.3;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(50, 1, 1, 9000); this.scene.add(this.cam);
    this.scene.fog = new THREE.Fog('#cfd8dc', 600, 5200);
    this.sun = new THREE.DirectionalLight('#fff2da', 2.6); this.sky = new THREE.HemisphereLight('#dfe9f2', '#8a8265', 1.5);
    this.scene.add(this.sun, this.sun.target, this.sky);
    Object.assign(this.sun.shadow.camera, { left: -140, right: 140, top: 140, bottom: -140, near: 10, far: 700 }); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.3; this.sun.shadow.mapSize.set(2048, 2048);
    const L = (o) => new THREE.MeshLambertMaterial(o);
    this.m = {
      land: L({ map: P.ground(), vertexColors: true }), ballast: L({ map: P.ballast() }), track: L({ map: P.sleepers(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
      steel: new THREE.MeshStandardMaterial({ color: '#9a9ea3', metalness: 0.75, roughness: 0.38 }), plain: L({ vertexColors: true }), plat: L({ map: P.platform() }),
      wall: L({ map: P.facade(), vertexColors: true, emissiveMap: P.facadeLit(), emissive: '#ffffff', emissiveIntensity: 0 }),
      leaf: L({ vertexColors: true, flatShading: true }), lamp: new THREE.MeshBasicMaterial({ color: '#fff3cf' }), wire: new THREE.LineBasicMaterial({ color: '#2c2f33' }), skin: L({}), 
    };
    this.glow = P.glow();
    this.sprite = (c, k = 1) => new THREE.SpriteMaterial({ map: this.glow, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: k, fog: false });
    this.lampMat = [0, 1, 2].map(k => this.sprite(['#ff2a1c', '#ffc21a', '#2dff7a'][k]));
    this.head = this.sprite('#fff4d2'); this.tailLamp = this.sprite('#ff2a1c'); this.street = this.sprite('#ffd9a0', .8);
    this.skyDome(); this.sea(); this.far(); this.cars(); this.rainLines(); this.cabin(); this.quality(low);
    this.chunks = new Map(); this.origin = new THREE.Vector3(); this.boards = {};
    this.night = 0; this.time = 0;
  }
  quality(low) { this.low = low; this.range = low ? 2200 : 4200; this.r.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.75)); this.r.shadowMap.enabled = !low; this.sun.castShadow = !low; }
  resize(w, h) { this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  // ------------------------------------------------------------ backdrop
  skyDome() {
    this.skyU = { top: { value: col('#5f93c4') }, low: { value: col('#cfd8dc') }, sun: { value: new THREE.Vector3(0, 1, 0) }, glow: { value: col('#ffd9a0') } };
    const m = new THREE.ShaderMaterial({ uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: 'uniform vec3 top,low,sun,glow; varying vec3 d; void main(){ vec3 n=normalize(d); float h=max(n.y,0.); vec3 c=mix(low,top,pow(h,.55)); float s=max(dot(n,normalize(sun)),0.); c+=glow*(pow(s,10.)*.35+pow(s,600.)*3.); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m); this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.scene.add(this.dome);
  }
  sea() {
    this.seaM = new THREE.MeshStandardMaterial({ color: '#4c6f78', roughness: 0.35, metalness: 0.1 });
    this.seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), this.seaM); this.seaMesh.position.y = -3; this.scene.add(this.seaMesh);
    this.water = LOW.map(z => { const o = at(z.s), g = new Geo({ x: o.x, z: o.z }); g.band(z.s - z.half, z.s + z.half, 20, -40, 40, 0, 0); const m = g.mesh(new THREE.MeshStandardMaterial({ color: '#66706a', roughness: 0.08, metalness: 0.45, transparent: true, opacity: 0.88 })); m.position.set(o.x, 0, o.z); m.visible = false; this.scene.add(m); return m; });
  }
  // Landmarks: the hills beyond Borivali, the sea link and the stadium by Churchgate.
  far() {
    const g = new THREE.Group(), r = rng(5), hill = L => new THREE.MeshLambertMaterial({ color: L, flatShading: true });
    for (let k = 0; k < 16; k++) {
      const s = 23500 + k * 800 + r() * 300, o = at(s, 2300 + r() * 1500), h = 130 + r() * 260, geo = new THREE.ConeGeometry(650 + r() * 500, h, 9, 3), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.85 + r() * 0.3), p.getY(i) * (0.85 + r() * 0.25), p.getZ(i) * (0.85 + r() * 0.3));
      const m = new THREE.Mesh(geo, hill(k % 2 ? '#56743f' : '#486836')); m.position.set(o.x, h * 0.42 - 4, o.z); g.add(m);
    }
    const white = new THREE.MeshLambertMaterial({ color: '#d9dcd9' }), cable = new THREE.LineBasicMaterial({ color: '#c9cfd2' });
    const a = at(8600, -2300, {}), b = at(13700, -1350, {}), dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), link = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(26, 3, len), white); deck.position.y = 14; link.add(deck);
    for (const z of [len * 0.1, len * 0.32]) {
      for (const x of [-15, 15]) { const t = new THREE.Mesh(new THREE.BoxGeometry(6, 126, 9), white); t.position.set(x * 0.55, 58, z); t.rotation.z = x > 0 ? 0.11 : -0.11; link.add(t); }
      const pts = []; for (let k = 1; k < 14; k++) for (const d of [-1, 1]) for (const x of [-11, 11]) pts.push(0, 118 - k * 2, z, x, 16, z + d * k * 17);
      link.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), cable));
    }
    for (let z = -len / 2; z < len / 2; z += 60) { const p = new THREE.Mesh(new THREE.BoxGeometry(16, 20, 4), white); p.position.set(0, 4, z); link.add(p); }
    link.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); link.rotation.y = yaw; g.add(link);
    const w = at(640, -190, {}), bowl = new THREE.Mesh(new THREE.CylinderGeometry(95, 74, 26, 40, 1, true), new THREE.MeshLambertMaterial({ color: '#e7ecef', side: 2 })); bowl.position.set(w.x, 13, w.z); g.add(bowl);
    for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + 0.7, p = new THREE.Mesh(new THREE.BoxGeometry(2.4, 62, 2.4), white), l = new THREE.Mesh(new THREE.BoxGeometry(17, 11, 2), this.m.lamp); p.position.set(w.x + Math.cos(t) * 104, 31, w.z + Math.sin(t) * 104); l.position.set(p.position.x, 65, p.position.z); l.lookAt(w.x, 30, w.z); g.add(p, l); }
    this.scene.add(g);
  }

  // ------------------------------------------------------------ one piece of the line
  build(k) {
    const s0 = k * CHUNK, s1 = s0 + CHUNK, o0 = at(s0 + CHUNK / 2), O = { x: o0.x, z: o0.z }, G = new THREE.Group(), r = rng(k * 977 + 13), m = this.m;
    G.position.set(O.x, 0, O.z);
    const inCreek = s => Math.abs(s - CREEK.s) < CREEK.half, creek = s0 < CREEK.s + CREEK.half && s1 > CREEK.s - CREEK.half;
    const spans = creek ? [[s0, Math.max(s0, CREEK.s - CREEK.half)], [Math.min(s1, CREEK.s + CREEK.half), s1]].filter(a => a[1] - a[0] > 1) : [[s0, s1]];
    const land = new Geo(O), bed = new Geo(O), plain = new Geo(O), city = new Geo(O), steel = new Geo(O), track = new Geo(O), plat = new Geo(O), wires = [];
    const green = col('#c4cfa0'), city1 = col('#d8d6d0'), sand = col('#e9dcb9');
    const v = (s, l, y) => { const a = at(s, l); return [a.x - O.x, y, a.z - O.z]; };
    for (const [a, b] of spans) {
      const w = s => -shore(s);
      land.band(a, b, 25, w, s => w(s) + 40, -3.2, -0.2, 2, 20, sand); land.band(a, b, 25, s => w(s) + 40, -30, -0.2, 0, 30, 24, city1);
      land.band(a, b, 25, -30, 30, 0, 0, 3, 20, green); land.band(a, b, 25, 30, 4200, 0, 0, 160, 24, city1);
      bed.band(a, b, 10, -17.5, -15.6, 0, 0.26, 0.5, 4); bed.band(a, b, 10, -15.6, 15.6, 0.26, 0.26, 8, 4); bed.band(a, b, 10, 15.6, 17.5, 0.26, 0, 0.5, 4);
    }
    // Rails and sleepers.
    const line = (a, b, lat) => {
      a = Math.max(a, s0); b = Math.min(b, s1); if (b <= a) return;
      const f = typeof lat === 'function' ? lat : () => lat, st = typeof lat === 'function' ? 5 : 10;
      track.band(a, b, st, s => f(s) - 1.7, s => f(s) + 1.7, 0.29, 0.29, 1, 6);
      for (const g of [-0.84, 0.84]) { steel.band(a, b, st, s => f(s) + g - 0.035, s => f(s) + g + 0.035, RAIL_Y, RAIL_Y); steel.band(a, b, st, s => f(s) + g - 0.035, s => f(s) + g - 0.035, 0.3, RAIL_Y); steel.band(a, b, st, s => f(s) + g + 0.035, s => f(s) + g + 0.035, RAIL_Y, 0.3); }
    };
    const end0 = STATIONS[0].s - PLAT - 8, end1 = STATIONS[LAST].s + PLAT + 8;
    for (const t of TRACKS) line(end0, end1, LAT[t]);
    for (const st of STATIONS) if (st.cross && Math.abs(st.s - s0) < 1600) {
      const x = (dir, a, b) => { const p = st.s + dir * THROAT[0], q = st.s + dir * THROAT[1]; line(Math.min(p, q), Math.max(p, q), s => mix(a, b, smooth((s - p) / (q - p)))); };
      if (st.i === 0) { x(1, LAT.DS, LAT.US); x(1, LAT.US, LAT.DS); x(1, LAT.DF, LAT.UF); x(1, LAT.UF, LAT.DF); } else if (st.i === LAST) { x(-1, LAT.DS, LAT.US); x(-1, LAT.US, LAT.DS); x(-1, LAT.DF, LAT.UF); x(-1, LAT.UF, LAT.DF); } else {
        x(1, LAT.DS, LAT.DF); x(1, LAT.DF, LAT.DS); x(-1, LAT.US, LAT.UF); x(-1, LAT.UF, LAT.US);
        for (const t of ['DS', 'US', 'DF', 'UF']) x(1, LAT[t], 0); line(st.s + THROAT[1], st.s + THROAT[1] + 340, 0);
        const e = st.s + THROAT[1] + 342; if (e > s0 && e < s1) plain.box(e, 0, 0.2, 1, 3, 1.4, col('#c0392b'));
      }
    }
    for (const [s, d] of [[end0, -1], [end1, 1]]) if (s > s0 && s < s1) for (const t of TRACKS) { plain.box(s + d, LAT[t], 0.2, 1.4, 3, 1.6, col('#b83227')); plain.box(s + d * 0.2, LAT[t], 1, 0.3, 2.6, 0.5, col('#f4f0e6')); }
    // Overhead wires on portals.
    for (let s = Math.ceil(s0 / 50) * 50; s < s1; s += 50) {
      const grey = col('#8b9096');
      if (s > end0 - 20 && s < end1 + 20) { for (const l of [-24.2, 24.2]) plain.box(s, l, 0, 0.4, 0.4, 8.2, grey); plain.box(s, 0, 7.7, 0.35, 48.6, 0.55, grey); for (const t of TRACKS) plain.box(s, LAT[t], 6.3, 0.14, 0.14, 1.4, grey); }
      for (const t of TRACKS) { const a = v(s, LAT[t], 6.2), b = v(s + 25, LAT[t], 6.05), c = v(s + 50, LAT[t], 6.2), p = v(s, LAT[t], 7.5), q = v(s + 25, LAT[t], 6.6), e = v(s + 50, LAT[t], 7.5); wires.push(...a, ...b, ...b, ...c, ...p, ...q, ...q, ...e); }
    }
    // The creek bridge.
    if (creek) for (let s = CREEK.s - CREEK.half; s < CREEK.s + CREEK.half; s += 20) if (s >= s0 && s < s1) {
      for (const l of [-10, 10]) { plain.box(s + 10, l, -0.9, 20, 9.4, 0.7, col('#7c8488')); for (const e of [-4.9, 4.9]) { plain.box(s + 10, l + e, 0, 20, 0.35, 0.5, col('#56646c')); plain.box(s + 10, l + e, 2.6, 20, 0.3, 0.3, col('#56646c')); plain.box(s, l + e, 0, 0.35, 0.35, 2.9, col('#56646c')); } }
      plain.box(s, 0, -4, 3, 34, 3.2, col('#b9b2a4'));
    }
    // Stations.
    const lamps = [], people = [];
    for (const st of STATIONS) if (st.s >= s0 && st.s < s1) this.station(st, G, O, plat, plain, lamps, people);
    // Boundary walls, sheds, flats and towers. Denser near stations.
    const stationNear = s => Math.abs(nearStation(s).s - s) < PLAT + 40;
    for (const d of [-1, 1]) {
      for (let s = s0; s < s1; s += 20) if (!stationNear(s) && !inCreek(s + 10) && shore(s) > 60) plain.box(s + 10, d * 27, 0, 20, 0.35, 2, col(['#cfc6b6', '#c3b7a3', '#d9d2c5'][k % 3 < 0 ? 0 : k % 3]));
      let s = s0 + 6;
      while (s < s1 - 8) {
        const w = 9 + r() * 12, depth = 8 + r() * 8, l = d * (36 + r() * 7), ok = !inCreek(s) && !inCreek(s + w) && (d > 0 || shore(s) > 95) && !(stationNear(s) && r() < 0.5) && !(s > 480 && s < 820 && d < 0);
        if (ok) { if (r() < 0.5) plain.box(s + w / 2, l, 0, w, depth, 3 + r() * 3.5, SHEDS[r() * SHEDS.length | 0]); else city.box(s + w / 2, l + d * 2, 0, w, depth + 4, 9.6 + (r() * 5 | 0) * 3.2, WALLS[r() * WALLS.length | 0], 3.2); }
        s += w + 2 + r() * 6;
      }
      // Streets of flats in rows beside the line, then a looser city behind them.
      const rich = s0 > 4500 && s0 < 9500 ? 1.7 : s0 > 20000 ? 1.25 : 1, far = this.low ? 5 : 11;
      const put = (s, l, w, dep, tall) => {
        const h = tall ? (13 + r() * 24 * rich | 0) * 3.2 : (3 + r() * 6 | 0) * 3.2;
        if (Math.abs(s - CREEK.s) < CREEK.half + 25 || (d < 0 && l > shore(s) - 66) || (d < 0 && s > 480 && s < 820)) return;
        city.box(s, d * l, 0, w, dep, h, WALLS[r() * WALLS.length | 0], 3.2, tall ? r() * 0.2 : 0);
        if (r() < 0.6) plain.box(s + w * 0.2, d * l, h, 3.5, 3.5, 2.4, col(r() < 0.5 ? '#3a3f44' : '#e8e6df'));
      };
      for (let q = 0; q < far; q++) {
        const l = 64 + q * 34 + (q >> 1) * 12;
        for (let s = s0 + r() * 12; s < s1 - 10;) { const w = 13 + r() * 14; if (r() < 0.9) put(s + w / 2, l + r() * 3, w, 14 + r() * 9, r() < 0.1 * rich && q > 0); s += w + 3 + r() * 5; }
        if (q % 2) for (const [a, b] of spans) { const e = l + 23; if (d > 0 || Math.min(shore(a), shore(b)) > e + 20) land.band(a, b, 25, Math.min(d * e, d * (e + 9)), Math.max(d * e, d * (e + 9)), 0.06, 0.06, 1, 8, col('#6f6c69')); }
      }
      for (let q = 0; q < (this.low ? 20 : 60); q++) put(s0 + r() * CHUNK, 80 + far * 41 + r() * 900, 16 + r() * 22, 14 + r() * 14, r() < 0.3);
    }
    // Trees.
    const trunks = plain, leaves = [];
    for (let q = 0; q < (this.low ? 40 : 90); q++) {
      const d = r() < 0.5 ? -1 : 1, s = s0 + r() * CHUNK, l = d * (r() < 0.6 ? 29 + r() * 5 : 50 + r() * 300); if (inCreek(s) || (d < 0 && -l > shore(s) - 45) || (stationNear(s) && Math.abs(l) < 40)) continue;
      const h = 4 + r() * 5, a = at(s, l); trunks.box(s, l, 0, 0.4, 0.4, h, col('#5d4733')); leaves.push([a.x - O.x, h + 1, a.z - O.z, 2.2 + r() * 2.2, r()]);
    }
    const lm = new THREE.InstancedMesh(this.leafGeo ||= new THREE.IcosahedronGeometry(1, 1), this.m.leaf0 ||= new THREE.MeshLambertMaterial({ flatShading: true }), leaves.length), M = new THREE.Matrix4();
    leaves.forEach(([x, y, z, q, c], i) => { lm.setMatrixAt(i, M.makeScale(q, q * 0.8, q).setPosition(x, y, z)); lm.setColorAt(i, C.setHSL(0.25 + c * 0.07, 0.38, 0.24 + c * 0.1)); }); lm.castShadow = true; G.add(lm); C.set('#fff');
    // Signals.
    G.sig = [];
    for (const sig of Object.values(SIG)) if (sig.at >= s0 && sig.at < s1) {
      const d = DIR[sig.t], l = LAT[sig.t] - d * 2.75, a = at(sig.at, l), tall = 5.2; plain.box(sig.at, l, 0, 0.22, 0.22, tall, col('#dfe2e4')); plain.box(sig.at + d * 0.1, l, tall, 0.4, 0.8, 2.3, col('#16181a')); plain.box(sig.at, l, 2.2, 0.3, 0.55, 0.8, sig.kind === 'auto' ? col('#f0f0f0') : col('#ffd400'));
      const q = new THREE.Sprite(this.lampMat[0]); q.position.set(a.x - O.x - a.tx * d * 0.35, tall + 1, a.z - O.z - a.tz * d * 0.35); q.scale.setScalar(1.7); G.add(q);
      const disc = new THREE.Mesh(this.discGeo ||= new THREE.CircleGeometry(0.25, 14), (this.discMat ||= ['#ff3020', '#ffc61a', '#35ff80'].map(c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false })))[0]); disc.position.copy(q.position); disc.rotation.y = Math.atan2(-a.tx * d, -a.tz * d); G.add(disc);
      G.sig.push({ sig, q, disc, tall });
    }
    G.add(land.mesh(m.land), bed.mesh(m.ballast), track.mesh(m.track), steel.mesh(m.steel, { receive: false }), plain.mesh(m.plain, { cast: 1 }), city.mesh(m.wall, { cast: 1 }));
    if (plat.p.length) G.add(plat.mesh(m.plat, { cast: 1 }));
    G.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)), m.wire));
    G.lamps = lamps.map(p => { const q = new THREE.Sprite(this.street); q.position.set(...p); q.scale.setScalar(5); q.visible = false; G.add(q); return q; });
    G.people = people; this.scene.add(G); return G;
  }

  station(st, G, O, plat, plain, lamps, people) {
    const a = st.s - PLAT, b = st.s + PLAT, yel = col('#f5c518'), roofs = [col('#8c3b2e'), col('#5d7c8a'), col('#7b8b6f')][st.i % 3], post = col('#4f5d66'), big = st.homes + st.jobs, H = 1.25;
    const local = (s, l, y) => { const p = at(s, l); return [p.x - O.x, y, p.z - O.z]; };
    for (const [l0, l1] of [[-22.8, -14.35], [-5.65, 5.65], [14.35, 22.8]]) {
      plat.band(a, b, 10, l0, l1, H, H, (l1 - l0) / 4, 4); plat.band(a, b, 10, l0, l0, 0, H, 0.3, 4); plat.band(a, b, 10, l1, l1, H, 0, 0.3, 4);
      const edges = l0 < -14.4 && l1 < 0 ? [l1] : l0 > 14 ? [l0] : [l0, l1];
      for (const e of edges) { const q = e === l0 ? 1 : -1; plain.band(a, b, 10, Math.min(e, e + q * 0.5) , Math.max(e, e + q * 0.5), H + 0.02, H + 0.02, 1, 1, yel); }
      const mid = (l0 + l1) / 2, half = Math.min(4.6, (l1 - l0) / 2 - 0.4), r0 = st.s - 118, r1 = st.s + 118;
      plain.band(r0, r1, 12, mid - half, mid, 5, 5.7, 1, 1, roofs); plain.band(r0, r1, 12, mid, mid + half, 5.7, 5, 1, 1, roofs);
      plain.band(r0, r1, 12, mid, mid - half, 5.55, 4.9, 1, 1, col('#d9dcda')); plain.band(r0, r1, 12, mid + half, mid, 4.9, 5.55, 1, 1, col('#d9dcda'));
      for (let s = r0; s <= r1; s += 14.75) { plain.box(s, mid, H, 0.3, 0.3, 4.3, post); plain.box(s, mid, 5, 0.18, half * 2, 0.2, post); if ((s - r0) % 29.5 < 1) lamps.push(local(s + 7, mid, 4.7)); }
      for (let s = a + 30; s < b; s += 62) { plain.box(s, mid, H, 2.6, 0.9, 0.5, col('#39698f')); plain.box(s + 9, mid, H, 0.9, 0.9, 1.1, col('#2e7d5b')); }
      // People have fixed places. The number shown follows the number waiting.
      const r = rng(st.i * 31 + (l0 | 0) * 7 + 400), n = this.low ? 110 : 260;
      for (let k = 0; k < n; k++) { const front = r() < 0.7, e = edges[edges.length > 1 && r() < 0.5 ? 1 : 0], q = e === l0 ? 1 : -1; people.push([a + 6 + r() * (2 * PLAT - 12), front ? e + q * (0.8 + r() * 1.7) : mid + (r() - 0.5) * half * 1.5, H, r(), e < 0 === (l0 < -10) ? 1 : 0, l0 < -10 ? 1 : l0 > 10 ? -1 : 0]); }
      // Name boards at both ends and in the middle.
      const M = this.boards[st.i] ||= new THREE.MeshLambertMaterial({ map: P.board(st), emissive: '#ffffff', emissiveMap: null, emissiveIntensity: 0 });
      M.emissiveMap = M.map; 
      for (const s of [a + 14, st.s - 3, b - 14]) for (const d of [-1, 1]) { const p = at(s, mid), e = new THREE.Mesh(this.boardGeo ||= new THREE.PlaneGeometry(4.8, 1.6), M); e.position.set(p.x - O.x + p.tx * d * 0.12, 3.3, p.z - O.z + p.tz * d * 0.12); e.rotation.y = Math.atan2(p.tx * d, p.tz * d); e.castShadow = false; G.add(e); }
      for (const s of [a + 14, st.s - 3, b - 14]) { plain.box(s, mid - 2.1, H, 0.14, 0.14, 2.9, post); plain.box(s, mid + 2.1, H, 0.14, 0.14, 2.9, post); }
    }
    // Footbridges.
    for (const s of big > 12 ? [st.s - 70, st.s + 74] : [st.s + 40]) {
      const c = col('#a9b4b9'); plain.box(s, 0, 7.9, 4.6, 58, 0.4, c); for (const d of [-1, 1]) { plain.box(s + d * 2.2, 0, 8.3, 0.15, 58, 1.2, col('#4a7a96')); for (const l of [-28, -18.6, 0, 18.6, 28]) plain.box(s + d * 1.9, l, 0, 0.4, 0.4, 8, post); }
      plain.box(s, 0, 11, 5.2, 58, 0.25, roofs); for (const d of [-1, 1]) for (const l of [-29, -18.6, 0, 18.6, 29]) plain.box(s + d * 2.3, l, 8.3, 0.15, 0.15, 2.7, post);
      for (const l of [-18.6, 0, 18.6]) for (let k = 0; k < 11; k++) plain.box(s + 3 + k * 1.1, l, H, 1.1, 2.6, 6.6 - k * 0.6, col('#9a9890'));
    }
    // The station building.
    const T = st.i === 0 ? -1 : 1, L = 32; plain.box(st.s, T * L, 0, 60, 9, 7.5, col(['#e9dcc0', '#d9b48f', '#dfe3dd'][st.i % 3])); plain.box(st.s, T * L, 7.5, 63, 11, 0.6, col('#7a3a2c')); plain.box(st.s, T * L, 8.1, 12, 8, 4, col('#efe6d2')); plain.box(st.s, T * L, 12.1, 13.5, 9.5, 0.6, col('#7a3a2c'));
    for (let k = -3; k <= 3; k++) plain.box(st.s + k * 8, T * (L - 4.4), 0.6, 4, 0.5, 4.6, col('#4a4038'));
  }

  // ------------------------------------------------------------ trains
  cars() {
    this.car = {};
    const body = (w, y0, y1) => { // one coach, along z
      const g = new THREE.BufferGeometry(), p = [], u = [], n = [], i = [], Z = CAR / 2 - 0.35;
      const q = (a, b, c, d, uv, nn) => { const k = p.length / 3; p.push(...a, ...b, ...c, ...d); u.push(...uv); for (let j = 0; j < 4; j++) n.push(...nn); i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
      const U = [0, 0, 1, 0, 1, 1, 0, 1];
      q([w, y0, Z], [w, y0, -Z], [w, y1, -Z], [w, y1, Z], U, [1, 0, 0]); q([-w, y0, -Z], [-w, y0, Z], [-w, y1, Z], [-w, y1, -Z], U, [-1, 0, 0]);
      const sides = i.length, R = 8, N0 = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k < R; k++) { const f = t => { const a = Math.PI * t / R; return [Math.cos(a) * w, y1 + Math.sin(a) * 0.62]; }, [x0, h0] = f(k), [x1, h1] = f(k + 1), a = Math.PI * (k + 0.5) / R; q([x0, h0, Z], [x0, h0, -Z], [x1, h1, -Z], [x1, h1, Z], N0, [Math.cos(a) * 0.6, Math.sin(a), 0]); }
      const roof = i.length - sides;
      for (const d of [1, -1]) q([-w * d, y0, Z * d], [w * d, y0, Z * d], [w * d, y1 + 0.45, Z * d], [-w * d, y1 + 0.45, Z * d], N0, [0, 0, d]);
      const box = (x, y, z, a, b, c) => { const X = a / 2, W = c / 2; for (const d of [1, -1]) { q([d * X + x, y, W * d + z], [d * X + x, y, -W * d + z], [d * X + x, y + b, -W * d + z], [d * X + x, y + b, W * d + z], N0, [d, 0, 0]); q([-X * d + x, y, W * d + z], [X * d + x, y, W * d + z], [X * d + x, y + b, W * d + z], [-X * d + x, y + b, W * d + z], N0, [0, 0, d]); } };
      box(0, 0.62, 0, 2.5, y0 - 0.6, 8); for (const z of [-6.6, 6.6]) { box(0, 0.5, z, 2.2, 0.75, 3.4); } box(0, y0 - 0.15, 0, 0.9, 1.6, CAR);
      const dark = i.length - sides - roof;
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(i);
      g.addGroup(0, sides, 0); g.addGroup(sides, roof, 1); g.addGroup(sides + roof, dark, 2); return g;
    };
    const geo = body(1.62, 1.2, 3.85), roofBox = new THREE.BoxGeometry(1.6, 0.35, 3.2), lit = P.coachLit();
    // The coach texture holds three kinds; the instance picks one.
    const pick = m => { m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind;').replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv.y=(vMapUv.y+2.-kind)/3.;\n#endif\n#ifdef USE_EMISSIVEMAP\n vEmissiveMapUv.y=(vEmissiveMapUv.y+2.-kind)/3.;\n#endif'); }; return m; };
    this.litMats = [];
    for (const t of ['12', '15', 'ac']) {
      const side = pick(new THREE.MeshLambertMaterial({ map: P.coach(t), emissiveMap: lit, emissive: '#ffffff', emissiveIntensity: 0 })); this.litMats.push(side);
      const roof = new THREE.MeshLambertMaterial({ color: '#aeb3b5' }), dark = new THREE.MeshLambertMaterial({ color: '#2a2b2e' }), fg = new THREE.BufferGeometry(), w = 1.62;
      fg.setAttribute('position', new THREE.Float32BufferAttribute([-w, 1, 0, w, 1, 0, w, 2.3, 0.28, -w, 2.3, 0.28, w, 4.3, -0.5, -w, 4.3, -0.5, -w, 1, -0.9, w, 1, -0.9, w, 4.3, -0.9, -w, 4.3, -0.9], 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, .4, 0, .4, 1, 1, 0, 1, 0, 0, 0.02, 0, .02, 1, 0, 1], 2)); fg.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5, 1, 7, 8, 1, 8, 2, 2, 8, 4, 6, 0, 3, 6, 3, 9, 9, 3, 5]); fg.computeVertexNormals();
      const max = 600, cars = new THREE.InstancedMesh(geo.clone(), [side, roof, dark], max), faces = new THREE.InstancedMesh(fg, new THREE.MeshLambertMaterial({ map: P.face(t) }), 120), tops = new THREE.InstancedMesh(roofBox, dark, max);
      const kind = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); cars.geometry.setAttribute('kind', kind);
      for (const m of [cars, faces, tops]) { m.frustumCulled = false; m.count = 0; m.castShadow = true; m.receiveShadow = m === cars; this.scene.add(m); }
      this.car[t] = { cars, faces, tops, kind };
    }
    this.lights = Array.from({ length: 80 }, () => { const s = new THREE.Sprite(this.head); s.visible = false; this.scene.add(s); return s; });
    this.beam = new THREE.SpotLight('#fff1cc', 0, 260, 0.34, 0.6, 1.2); this.scene.add(this.beam, this.beam.target);
    const pg = new THREE.CapsuleGeometry(0.22, 0.85, 2, 6).translate(0, 0.72, 0), hg = new THREE.SphereGeometry(0.15, 7, 6).translate(0, 1.58, 0);
    this.crowd = [pg, hg].map((g, k) => { const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: k ? '#6b4632' : '#fff' }), 4000); m.count = 0; m.frustumCulled = false; m.castShadow = !k; this.scene.add(m); return m; });
  }
  drawTrains(sim, hideCab) {
    const M = new THREE.Matrix4(), F = this.origin, a = {}, b = {}, n = {}; for (const t in this.car) { n[t] = [0, 0]; const c = this.car[t]; for (const m of [c.cars, c.faces, c.tops]) m.position.copy(F); }
    let L = 0; const light = (x, y, z, mat, s) => { const q = this.lights[L++]; if (!q) return; q.visible = true; q.material = mat; q.position.set(x, y, z); q.scale.setScalar(s); };
    for (const T of sim.st.trains) {
      const near = at(T.s, 0, a); if (Math.hypot(near.x - this.focus.x, near.z - this.focus.z) > this.range + 400) continue;
      const c = this.car[T.type], cnt = n[T.type], num = TYPES[T.type].cars;
      for (let k = 0; k < num; k++) {
        const mid = T.s - T.dir * (k * CAR + CAR / 2), s1 = mid + T.dir * 6.6, s2 = mid - T.dir * 6.6; at(s1, sim.lat(T, s1), a); at(s2, sim.lat(T, s2), b);
        let dx = a.x - b.x, dz = a.z - b.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l; const x = (a.x + b.x) / 2 - F.x, z = (a.z + b.z) / 2 - F.z;
        const set = (m, i, f, off, y) => { M.set(dz * f, 0, dx * f, x + dx * off, 0, 1, 0, y, -dx * f, 0, dz * f, z + dz * off, 0, 0, 0, 1); m.setMatrixAt(i, M); };
        const i = cnt[0]++; set(c.cars, i, 1, 0, 0); set(c.tops, i, 1, k % 3 === 1 ? 3 : -4, 4.5); c.kind.setX(i, k === 1 || k === num - 2 || (T.ladies) ? 1 : k === 4 || k === num - 4 ? 2 : 0);
        if (k === 0 && !(hideCab === T.id)) { set(c.faces, cnt[1]++, 1, CAR / 2 + 0.5, 0); }
        if (k === num - 1) set(c.faces, cnt[1]++, -1, -CAR / 2 - 0.5, 0);
        if (k === 0 && hideCab !== T.id) for (const e of [-1, 1]) light(x + F.x + dx * 10.75 - dz * e * 1.05, 1.95, z + F.z + dz * 10.75 + dx * e * 1.05, this.head, 1 + this.night * 3);
        if (k === num - 1) light(x + F.x - dx * 10.75, 1.7, z + F.z - dz * 10.75, this.tailLamp, 1 + this.night);
        if (k === 0 && hideCab === T.id) { c.cars.setMatrixAt(i, M.makeScale(0, 0, 0)); }
      }
    }
    for (; L < this.lights.length; L++) this.lights[L].visible = false;
    for (const t in this.car) { const c = this.car[t]; c.cars.count = c.tops.count = n[t][0]; c.faces.count = n[t][1]; for (const m of [c.cars, c.faces, c.tops]) m.instanceMatrix.needsUpdate = true; c.kind.needsUpdate = true; }
  }
  drawCrowd(sim) {
    const [B, H] = this.crowd, M = new THREE.Matrix4(), F = this.origin; B.position.copy(F); H.position.copy(F); let n = 0;
    for (const [k, G] of this.chunks) if (G.people?.length && G.near) {
      const st = nearStation(k * CHUNK + 250), list = G.people, share = d => Math.min(1, 0.03 + sim.waiting(st.i, d) / (sim.capacity(st.i) * 0.55)), up = share(-1), dn = share(1);
      for (const [s, l, y, r, , side] of list) { if (r > (side > 0 ? dn : side < 0 ? up : (up + dn) / 2) || n >= 4000) continue; const a = at(s, l); M.makeRotationY(r * 50).setPosition(a.x - F.x, y, a.z - F.z); const q = 0.9 + (r * 97 % 1) * 0.2; M.scale(new THREE.Vector3(q, q, q)); B.setMatrixAt(n, M); H.setMatrixAt(n, M); B.setColorAt(n, SHIRTS[(r * 9973 | 0) % SHIRTS.length]); n++; }
    }
    B.count = H.count = n; B.instanceMatrix.needsUpdate = H.instanceMatrix.needsUpdate = true; if (B.instanceColor) B.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------ the driving cab
  cabin() {
    const g = this.cab = new THREE.Group(), dark = new THREE.MeshBasicMaterial({ color: '#2b3033' }), desk = new THREE.MeshBasicMaterial({ color: '#6d7c70' }), black = new THREE.MeshBasicMaterial({ color: '#111416' });
    const add = (w, h, d, x, y, z, m, rx = 0, rz = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.rotation.set(rx, 0, rz); g.add(q); return q; };
    add(4, 0.5, 0.2, 0, 1.02, -1.3, dark); add(0.07, 2.4, 0.1, 0.5, 0, -1.3, dark); add(0.3, 2.6, 0.3, -1.62, 0, -1.25, dark); add(0.3, 2.6, 0.3, 1.72, 0, -1.25, dark);
    add(4, 0.1, 0.95, 0, -0.66, -1.05, desk, 0.16); add(4, 0.8, 0.1, 0, -1.1, -0.62, dark);
    add(0.5, 0.24, 0.06, -0.3, -0.5, -1.25, black, -0.3); add(0.3, 0.2, 0.06, 0.75, -0.5, -1.25, black, -0.3);
    this.handle = new THREE.Group(); this.handle.position.set(-0.62, -0.6, -0.85); const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22), black), knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), new THREE.MeshBasicMaterial({ color: '#b3261e' })); rod.position.y = 0.11; knob.position.y = 0.23; this.handle.add(rod, knob); g.add(this.handle);
    this.wiper = new THREE.Group(); this.wiper.position.set(-0.55, -0.5, -1.42); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 1.05, 0.02), black); arm.position.y = 0.52; this.wiper.add(arm); g.add(this.wiper);
    this.cabMats = [[dark, col('#3a4145')], [desk, col('#7d8d80')], [knob.material, col('#c62a20')]]; g.visible = false; this.cam.add(g);
  }
  rainLines() {
    const n = 5000, p = new Float32Array(n * 6), r = rng(3); for (let i = 0; i < n; i++) { const x = r() * 60 - 30, y = r() * 40, z = r() * 60 - 30; p.set([x, y, z, x, y + 1, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => i % 2), 1));
    this.rainU = { t: { value: 0 }, a: { value: 0 }, v: { value: new THREE.Vector3() }, k: { value: 1 } };
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.rainU, transparent: true, depthWrite: false, fog: false,
      vertexShader: 'attribute float e; uniform float t,k; uniform vec3 v; varying float a; void main(){ vec3 q=position; q.y-=e; q.y=mod(q.y-t*26.,40.)-16.; q.z=mod(q.z-v.z*t+30.,60.)-30.; q.x+=q.y*.12; q+= e*vec3(.1,.9,0.)*k; a=1.-e; gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.); }',
      fragmentShader: 'uniform float a; void main(){ gl_FragColor=vec4(.78,.84,.9,a*.38); }' }));
    this.rain.material.vertexShader = this.rain.material.vertexShader.replace(' varying float a;', '').replace(' a=1.-e;', '');
    this.rain.frustumCulled = false; this.rain.visible = false; this.scene.add(this.rain);
  }

  // ------------------------------------------------------------ every frame
  setFocus(x, z) { this.focus = { x, z }; this.origin.set(Math.round(x / 200) * 200, 0, Math.round(z / 200) * 200); }
  stream(s, dist, all) {
    const reach = Math.min(this.range, 900 + dist * 1.6), a = Math.floor(Math.max(S_MIN, s - reach) / CHUNK), b = Math.floor(Math.min(S_MAX - CHUNK, s + reach) / CHUNK), want = [];
    for (let k = a; k <= b; k++) if (!this.chunks.has(k)) want.push(k);
    want.sort((p, q) => Math.abs(p * CHUNK + 250 - s) - Math.abs(q * CHUNK + 250 - s));
    for (const k of want.slice(0, all ? 99 : 1)) this.chunks.set(k, this.build(k));
    for (const [k, G] of this.chunks) {
      G.near = Math.abs(k * CHUNK + 250 - s) < 1300;
      if (k < a - 2 || k > b + 2) { this.scene.remove(G); G.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.geometry && ![this.boardGeo, this.discGeo].includes(o.geometry) && !o.isSprite) o.geometry.dispose(); }); this.chunks.delete(k); }
    }
  }
  update(sim, view, dt) {
    this.time += dt; const h = sim.st.t / 3600 % 24, R = sim.rain, day = smooth((h - 5.5) / 1.3) * (1 - smooth((h - 18.6) / 1.1)), dusk = Math.max(0, 1 - Math.abs(h - 6.3) / 0.9, 1 - Math.abs(h - 18.8) / 0.9) * (1 - R * 0.8); this.night = 1 - day;
    const ang = (h - 6) / 13 * Math.PI, sun = new THREE.Vector3(Math.cos(ang), Math.max(0.16, Math.sin(ang)), 0.35).normalize(); if (day < 0.05) sun.set(-0.4, 0.8, 0.3).normalize();
    const low = col('#141b2b').lerp(col('#c3d3dc'), day).lerp(col('#f0a878'), dusk * 0.6).lerp(col('#8d979c').multiplyScalar(0.12 + 0.88 * day), R * 0.85), top = col('#070b18').lerp(col('#4d86bd'), day).lerp(col('#7d879a'), dusk * 0.4).lerp(col('#6b757b').multiplyScalar(0.1 + 0.9 * day), R * 0.9);
    this.skyU.top.value.copy(top); this.skyU.low.value.copy(low); this.skyU.sun.value.copy(sun); this.skyU.glow.value.set(day > 0.05 ? '#ffd9a0' : '#8fa4c8').multiplyScalar((0.15 + 0.85 * day) * (1 - R * 0.9));
    const f = this.scene.fog, vis = mix(view.cab ? 2400 : 5200, view.cab ? 420 : 1900, R) * (0.75 + 0.25 * day); f.color.copy(low); f.far = vis + view.dist; f.near = (view.cab ? 60 : 300) + view.dist * 0.6;
    this.sun.intensity = mix(0.35, 2.7, day) * (1 - R * 0.72); this.sun.color.set(day > 0.05 ? '#fff0d6' : '#9db4e0').lerp(col('#ff9c5a'), dusk * 0.5); this.sky.intensity = mix(0.42, 1.55, day) * (1 - R * 0.25);
    this.m.wall.emissiveIntensity = this.night * 0.95; this.litMats.forEach(m => m.emissiveIntensity = this.night * 0.9); for (const k in this.boards) this.boards[k].emissiveIntensity = this.night * 0.45;
    this.m.ballast.color.setScalar(1 - R * 0.38); this.m.track.color.setScalar(1 - R * 0.35); this.m.plat.color.setScalar(1 - R * 0.25); this.m.land.color.setScalar(1 - R * 0.2); this.seaM.color.set('#3f6f7c').lerp(col('#5f6a66'), R);
    this.seaMesh.position.set(this.focus.x, -3, this.focus.z); this.dome.position.copy(this.cam.position);
    const F = new THREE.Vector3(this.focus.x, 0, this.focus.z), q = Math.min(3, Math.max(1, view.dist / 130)); this.sun.target.position.copy(F); this.sun.position.copy(F).addScaledVector(sun, 320);
    if (this.sq !== (q | 0)) { this.sq = q | 0; const c = this.sun.shadow.camera; c.left = c.bottom = -140 * this.sq; c.right = c.top = 140 * this.sq; c.updateProjectionMatrix(); } this.sun.castShadow = !this.low && view.dist < 700;
    this.water.forEach((m, k) => { const d = sim.st.low[k].depth; m.visible = d > 1; m.position.y = 0.05 + d * 0.014; });
    this.rain.visible = R > 0.12 && view.dist < 900; this.rain.position.copy(this.cam.position); if (view.dist > 60) { this.rain.scale.setScalar(Math.min(8, view.dist / 50)); } else this.rain.scale.setScalar(1);
    this.rainU.t.value = this.time % 1000; this.rainU.a.value = Math.min(1, R * 1.4); this.rain.rotation.y = view.yaw || 0; this.rain.rotation.x = Math.min(0.9, (view.v || 0) / 26) ;
    this.cab.visible = !!view.cab; if (view.cab) { this.wiper.rotation.z = R > 0.15 ? 0.75 * Math.sin(this.time * 4.2) : 0.95; this.handle.rotation.x = -(view.notch || 0) * 0.11; for (const [m, c] of this.cabMats) m.color.copy(c).multiplyScalar(0.2 + 0.8 * day * (1 - R * 0.35)); }
    this.beam.intensity = view.cab ? 50 + 900 * Math.max(this.night, R * 0.4) : 0;
    this.sigT = (this.sigT || 0) + dt; if (this.sigT > 0.2) { this.sigT = 0; for (const G of this.chunks.values()) for (const o of G.sig) { const a = sim.aspect(o.sig); o.q.material = this.lampMat[a]; o.disc.material = this.discMat[a]; o.q.position.y = o.disc.position.y = o.tall + 0.55 + [0, 0.6, 1.2][a]; o.q.scale.setScalar(view.cab ? 1.7 : Math.max(2, Math.min(14, view.dist / 45))); } const on = this.night > 0.35; for (const G of this.chunks.values()) for (const l of G.lamps) l.visible = on; }
    this.crowdT = (this.crowdT ?? 9) + dt; if (this.crowdT > 0.4 || this.lastO !== this.origin.x + this.origin.z) { this.crowdT = 0; this.lastO = this.origin.x + this.origin.z; if (view.dist < 700) this.drawCrowd(sim); else this.crowd.forEach(m => m.count = 0); }
    this.drawTrains(sim, view.cab); this.r.render(this.scene, this.cam);
  }
}
