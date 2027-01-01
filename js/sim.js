// The rules of the railway. Nothing here draws anything, so it also runs in Node for the tests.
import { LINES, DIR, PLAT, THROAT } from './line.js';

export const DAY_START = 4 * 3600, LAST_TRAIN = 24.25 * 3600, DAY_END = 25.5 * 3600;
export const TYPES = {
  12: { cars: 12, cap: 3000, price: 4e6, day: 130000, km: 110, fare: 1 },
  15: { cars: 15, cap: 3800, price: 5.5e6, day: 160000, km: 135, fare: 1 },
  ac: { cars: 12, cap: 2800, price: 7.5e6, day: 190000, km: 160, fare: 3 },
  old: { cars: 12, cap: 2700, price: 2e6, day: 105000, km: 140, fare: 1, frail: 2.6 }, // cheap, tired, and always breaking down
  ex: { cars: 15, cap: 1, price: 0, day: 0, km: 0, fare: 0 },                          // long-distance trains that only pass through
};
// What each line starts with: [kind, where it turns, minutes in rush hour, other times, [type, how many]...]
const START = {
  W: [['S', 21, 6, 12, ['12', 7], ['old', 2]], ['F', 21, 10, 20, ['15', 2], ['12', 2]], ['S', 15, 10, 20, ['12', 4]], ['F', 28, 12, 24, ['12', 6], ['ac', 1]], ['F', 36, 60, 90, ['12', 3]]],
  C: [['S', 18, 7, 14, ['12', 6], ['old', 3]], ['F', 25, 10, 20, ['12', 6], ['15', 2]], ['S', 25, 20, 30, ['12', 5]]],
  H: [['S', 24, 9, 18, ['12', 8], ['old', 3]], ['S', 15, 14, 24, ['12', 4]]],
  G: [['S', 26, 14, 22, ['12', 7], ['old', 2]]],
};
const EXPRESS = [4, 21, 32]; // where the express trains stop on the way to Dahanu Road
export const CREW = 3e5;     // price of a second repair crew
export const CAR = 20;
export const UPGRADES = { bridge: 1.2e6, wide: 1.5e6, stall: 3e5, long: 2e6 };
export const PUMP = 8e5;
const ACC = 0.6, BRAKE = 0.8;
const STOP = 145;                    // the front of the train stops this far past the station centre
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pairOf = t => t[1];            // 'S' or 'F'
const trackFor = (dir, pair) => (dir > 0 ? 'D' : 'U') + pair;

export const fare = (L, i, j) => { const km = Math.abs(L.st[i].s - L.st[j].s) / 1000; return km <= 10 ? 5 : km <= 20 ? 10 : km <= 40 ? 15 : km <= 70 ? 20 : 30; };

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- signals
// Each signal guards the track from itself to the next signal on the same track.
function signals(L) {
  L.signals = {}; L.sig = {};
  for (const t of L.tracks) {
    const d = DIR[t], order = d > 0 ? L.st : [...L.st].reverse(), list = [];
    order.forEach((st, k) => {
      if (k > 0) list.push({ at: st.s - d * (st.cross ? 325 : 200), kind: 'home', i: st.i });
      if (k < order.length - 1) {
        const next = order[k + 1], a = st.s + d * 163, b = next.s - d * (next.cross ? 325 : 200);
        list.push({ at: a, kind: 'starter', i: st.i });
        const n = Math.max(1, Math.floor(Math.abs(b - a) / (Math.abs(b - a) > 3000 ? 900 : 520)));
        for (let j = 1; j < n; j++) list.push({ at: a + (b - a) * j / n, kind: 'auto', i: -1 });
      }
    });
    list.forEach((s, k) => { s.k = k; s.id = t + k; s.t = t; s.end = list[k + 1] ? list[k + 1].at : s.at + d * 700; L.sig[s.id] = s; });
    L.signals[t] = list;
  }
  L.within = (t, a, b) => L.signals[t].filter(s => Math.min(s.at, s.end) < b && Math.max(s.at, s.end) > a).map(s => s.id);
  // The signals that must stay red when a low stretch is under water.
  L.lowSig = L.low.map(z => new Set(L.tracks.flatMap(t => L.within(t, z.s - z.half, z.s + z.half))));
}
Object.values(LINES).forEach(signals);

// The running time a driver aims for, in seconds.
const runTime = (L, i, j, pair) => Math.abs(L.st[i].s - L.st[j].s) / (pair === 'S' ? 19.5 : 25);

export class Sim {
  // id is the line, co the company that all lines share: money, day, difficulty and the day's event.
  constructor(id, co, saved) {
    this.L = LINES[id]; this.co = co; this.events = []; this.cache = new Map();
    if (saved) this.st = saved; else this.newGame(id);
  }

  newGame(id) {
    const L = this.L;
    this.st = {
      t: DAY_START, rep: 55, nextId: 1, fleet: [], services: [], trains: [], locks: {}, roads: { 0: {}, [L.last]: {} }, siding: {},
      sig: {}, manual: {}, points: {}, divert: {}, up: L.st.map(() => ({})), low: L.low.map(() => ({ depth: 0, pumps: 0, state: 0 })),
      wait: L.st.map(() => new Array(L.n).fill(0)), age: L.st.map(() => [0, 0]), stats: null, over: L.st.map(() => false),
      inc: [], walk: [], incId: 1, shut: [], jam: {}, depot: L.cross[L.cross.length >> 1], track: 0.6, xp: 0,
    };
    const q = rng(id.charCodeAt(0));
    for (const [kind, turn, peak, off, ...sets] of START[id]) { const n = this.addService(kind, turn, peak, off); for (const [type, k] of sets) for (let j = 0; j < k; j++) this.addTrain(type, n, type === 'old' ? 0.5 + q() * 0.4 : 0.1 + q() * 0.35); }
    this.startDay();
  }
  addService(kind, turn, peak, off) {
    const id = Math.max(0, ...this.st.services.map(s => s.id)) + 1;
    this.st.services.push({ id, kind, turn, peak, off, ladies: 0, lc: 3, due: this.st.t, north: this.st.t, claim: 0 });
    return id;
  }
  addTrain(type, svc, wear = 0) { this.st.fleet.push({ id: this.st.nextId++, type, svc, where: 'C', wear }); }

  startDay() {
    const st = this.st;
    st.t = DAY_START; st.trains = []; st.locks = {}; st.roads = { 0: {}, [this.L.last]: {} }; st.siding = {}; st.inc = []; st.walk = []; st.shut = []; st.jam = {}; st.divert = {}; st.xn = DAY_START + 1500;
    for (const s of Object.values(st.sig)) s.c = 0;
    st.stats = { carried: 0, fares: 0, other: 0, run: 0, ontime: 0, arrived: 0, lost: 0, waitSum: 0, waitN: 0, spad: 0, fixed: 0, broke: 0 };
    st.wait.forEach(w => w.fill(0)); st.age.forEach(a => a.fill(0));
    st.low.forEach(z => { z.depth = 0; z.state = 0; });
    const count = {};
    for (const f of st.fleet) { count[f.svc] = (count[f.svc] || 0) + 1; f.where = count[f.svc] % 2 ? 'C' : 'N'; }
    st.services.forEach((s, k) => { s.due = DAY_START + 120 + k * 200; s.north = DAY_START + 100 + k * 240; s.claim = 0; });
    const day = this.co.day, ev = this.co.ev, r = rng(day * 7919 + 11), w = [];
    // The monsoon: at least one heavy spell every day, usually near a rush hour.
    const heavy = day === 1 ? 8.5 : 7 + r() * 12;
    for (let h = 4; h <= 27; h++) w.push(clamp(r() * 0.45 - 0.12, 0, 1));
    const top = (day === 1 ? 0.85 : ev === 'fog' || ev === 'newyear' ? 0.12 : 0.6 + 0.4 * r()) * [0.82, 1, 1.12][this.co.diff], width = 1.3 + r() * 1.5;
    w.forEach((x, k) => { w[k] = Math.max(x, top * Math.exp(-(((k + 4 - heavy) / width) ** 2))); });
    if (ev === 'fog' || ev === 'newyear') w.forEach((x, k) => w[k] = Math.min(x, 0.12));
    st.rainPlan = w.map(x => Math.min(1, x)); st.ended = false;
  }

  get rain() { const h = clamp(this.st.t / 3600 - 4, 0, 22.99), i = Math.floor(h), p = this.st.rainPlan; return p[i] + (p[i + 1] - p[i]) * (h - i); }
  // Winter fog lies on the line until the sun is well up.
  get fog() { if (this.co.ev !== 'fog') return 0; const h = this.st.t / 3600; return h < 8.5 ? 1 : h < 10.5 ? 1 - (h - 8.5) / 2 : h > 23 ? 0.6 : 0; }
  get visibility() { return Math.round((3000 - 2600 * this.rain) * (1 - 0.94 * this.fog)); }
  isPeak(t = this.st.t) { const h = t / 3600; return (h > 7 && h < 11.5) || (h > 16.5 && h < 21.5); }
  train(id) { return this.st.trains.find(t => t.id === id); }
  svc(id) { return this.st.services.find(s => s.id === id); }
  emit(type, data = {}) { this.events.push({ type, ...data }); }

  // -------------------------------------------------------------- where a train is
  len(T) { return TYPES[T.type].cars * CAR; }
  tail(T) { return T.s - T.dir * T.len; }
  // The stretches of each track under the train: [track, low s, high s].
  pieces(T) {
    const out = [], tail = this.tail(T);
    for (let k = T.path.length - 1, front = T.s; k >= 0; k--) {
      const p = T.path[k];
      if (k && (front - p.from) * T.dir <= 0) continue; // a route set ahead of the train
      const a = k === 0 ? tail : p.from, from = (a - tail) * T.dir < 0 ? tail : a;
      out.push([p.t, Math.min(from, front), Math.max(from, front)]);
      if ((p.from - tail) * T.dir <= 0) break;
      front = p.from;
    }
    return out;
  }
  // Sideways position of the point of the train at s.
  lat(T, s) {
    let x = this.L.lat[T.path[0].t] ?? 0;
    for (const r of T.ramps) {
      const u = clamp((s - r.a) / (r.b - r.a), 0, 1), e = u * u * (3 - 2 * u);
      x = r.x0 + (r.x1 - r.x0) * e;
      if (u < 1) break;
    }
    return x;
  }
  busy(track, a, b, except) {
    const lo = Math.min(a, b) + 1, hi = Math.max(a, b) - 1;
    for (const T of this.st.trains) {
      if (T.id === except) continue;
      for (const [t, x, y] of this.cache.get(T.id) || this.pieces(T)) if (t === track && y > lo && x < hi) return true;
    }
    return false;
  }

  // -------------------------------------------------------------- locks on the crossovers
  lockFree(key, tracks, id) { const L = this.st.locks[key]; return !L || tracks.every(t => !L[t] || L[t] === id); }
  lock(key, tracks, T, until) {
    const L = this.st.locks[key] ||= {};
    for (const t of tracks) L[t] = T.id;
    T.locks.push({ key, tracks, until });
  }
  freeLocks(T) {
    const tail = this.tail(T);
    T.locks = T.locks.filter(l => {
      if ((tail - l.until) * T.dir < 0) return true;
      for (const t of l.tracks) if (this.st.locks[l.key]?.[t] === T.id) delete this.st.locks[l.key][t];
      return false;
    });
  }

  // -------------------------------------------------------------- signals
  sigState(id) { return this.st.sig[id] ||= { p: 0, c: 0 }; }
  isManual(sig) { return sig.kind !== 'auto' && !!this.st.manual[sig.i]; }
  shutAt(sig) { return this.st.shut.some(c => c.sig ? c.sig === sig.id : c.t.includes(sig.t) && Math.min(sig.at, sig.end) < c.b && Math.max(sig.at, sig.end) > c.a); }
  flooded(sig) { return this.shutAt(sig) || this.L.lowSig.some((l, k) => l.has(sig.id) && this.st.low[k].depth > (this.L.two ? 40 : pairOf(sig.t) === 'S' ? 20 : 45)); }

  // Which track a train takes after this signal.
  target(T, sig) {
    const st = this.L.st[sig.i];
    if (sig.kind !== 'starter' || !st.cross) return sig.t;
    if (T.turning) return 'C' + pairOf(sig.t);
    if (sig.i === 0 || sig.i === this.L.last) return sig.t;
    if (this.st.jam[sig.i + (T.dir > 0 ? 'N' : 'S')]) return sig.t;
    const pts = this.st.points[sig.i + (T.dir > 0 ? 'N' : 'S')];
    if (this.st.manual[sig.i] || pts) return trackFor(T.dir, pts === 'SF' ? 'F' : pts === 'FS' ? 'S' : pairOf(sig.t));
    return trackFor(T.dir, this.st.divert[sig.i + (T.dir > 0 ? 'N' : 'S')] || T.pair);
  }
  routeLocks(sig, to) {
    const D = sig.t[0], all = D === 'D' ? ['DS', 'US', 'DF'] : ['US', 'DF', 'UF'];
    if (to === sig.t) return [sig.t];
    if (to[0] === 'C') return sig.t === 'DS' ? ['DS', 'US'] : ['DF'];
    return all;
  }
  // Can this train pass the signal now? With take it also locks the route, and then the signal is its own.
  clear(T, sig, take) {
    const S = this.sigState(sig.id), st = this.st;
    if (S.c === T.id) return true;
    if (S.c && this.train(S.c)) return false;
    if (this.flooded(sig) || (this.isManual(sig) && !S.p)) return false;
    const cross = sig.i >= 0 && this.L.st[sig.i].cross;
    if (sig.kind === 'home' && (sig.i === 0 || sig.i === this.L.last)) {
      const pair = pairOf(sig.t), key = sig.i + 'E' + pair, roads = st.roads[sig.i];
      const road = [sig.t, trackFor(-T.dir, pair)].find(r => !roads[r]);
      if (!road || !this.lockFree(key, ['x'], T.id)) return false;
      if (take) { S.c = T.id; roads[road] = T.id; T.road = road; this.lock(key, ['x'], T, this.L.st[sig.i].s - T.dir * (PLAT + 5)); }
      return true;
    }
    const to = this.target(T, sig);
    if (to[0] === 'C') {
      if (st.siding[sig.i + to]) return false;
    } else if (this.busy(to, sig.at, to === sig.t ? sig.end : this.L.signals[to].find(s => (s.at - sig.at) * T.dir > 1).at, T.id)) return false;
    if (cross) {
      const end = sig.i + ((sig.kind === 'starter') === (T.dir > 0) ? 'N' : 'S'), need = this.routeLocks(sig, to);
      if (!this.lockFree(end, need, T.id)) return false;
      if (take) {
        this.lock(end, need, T, this.L.st[sig.i].s + T.dir * (sig.kind === 'starter' ? THROAT[1] : -THROAT[0]));
        if (to[0] === 'C') st.siding[sig.i + to] = T.id;
      }
    }
    if (take) { S.c = T.id; S.to = to; }
    return true;
  }
  // What the lamp shows: 0 red, 1 yellow, 2 green.
  aspect(sig, deep = true) {
    const S = this.sigState(sig.id), own = S.c && this.train(S.c);
    let ok;
    if (own) ok = true;
    else if (this.flooded(sig) || (this.isManual(sig) && !S.p)) ok = false;
    else if (sig.kind === 'home' && (sig.i === 0 || sig.i === this.L.last)) {
      const r = this.st.roads[sig.i], p = pairOf(sig.t);
      ok = (!r['D' + p] || !r['U' + p]) && this.lockFree(sig.i + 'E' + p, ['x'], 0);
    } else {
      ok = !this.busy(sig.t, sig.at, sig.end, 0);
      if (ok && sig.i >= 0 && this.L.st[sig.i].cross) ok = this.lockFree(sig.i + ((sig.kind === 'starter') === (DIR[sig.t] > 0) ? 'N' : 'S'), [sig.t], 0);
    }
    if (!ok) return 0;
    if (!deep) return 2;
    const next = this.L.signals[sig.t][sig.k + 1];
    return next && this.aspect(next, false) ? 2 : 1;
  }
  // The first signal on a track more than gap metres ahead. The lists are in running order.
  ahead(track, s, dir, gap) {
    const A = this.L.signals[track]; let lo = 0, hi = A.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((A[m].at - s) * dir > gap) hi = m; else lo = m + 1; } return A[lo] || null;
  }
  nextSignal(T, track = T.path.at(-1).t) {
    if (DIR[track] !== T.dir) return null; // in the siding, or on the other road of a terminus
    return this.ahead(track, T.s, T.dir, 0.5);
  }

  // -------------------------------------------------------------- calling points
  calls(T, i) { return i === T.end || (T.kind === 'X' ? EXPRESS.includes(i) : T.kind === 'S' || this.L.st[i].fast || (this.L.id === 'W' && i > 21)); }
  // The next station where the train stops, and the distance to its stopping mark.
  nextStop(T) {
    if (T.state === 'shunt') return { i: T.shunt, d: (T.mark - T.s) * T.dir };
    for (let i = T.at + T.dir; i >= 0 && i < this.L.n; i += T.dir) if (this.calls(T, i)) return { i, d: (this.L.st[i].s + T.dir * STOP - T.s) * T.dir };
    return null;
  }

  spawn(f, svc, where) {
    const pair = svc.kind === 'X' ? 'F' : svc.kind, north = where === 'N', i = north ? svc.turn : 0;
    const T = {
      id: f.id, type: f.type, len: TYPES[f.type].cars * CAR, svc: svc.id, kind: svc.kind, pair, dir: north ? -1 : 1,
      v: 0, load: new Array(this.L.n).fill(0), on: 0, state: 'dwell', dwell: 60, at: i, end: north ? 0 : svc.turn, locks: [], ramps: [],
      hold: 0, late: 0, sched: 0, wear: f.wear || 0, ladies: svc.ladies && this.isPeak() ? 1 : 0, lc: svc.lc || 3, turning: false, you: 0, notch: 0, spad: 0, km: 0,
      red: 0, sigId: null, shunt: null, mark: 0, road: null, order: null, broken: 0, guard: 0, medic: null, slowDoor: 0, fast: 0, miss: 0, acc: 0, from: 0, s: 0, path: null,
    };
    const c = this.L.st[i].s;
    if (i === 0 || i === this.L.last) {
      const roads = this.st.roads[i], home = trackFor(T.dir, pair), road = [home, trackFor(-T.dir, pair)].find(r => !roads[r]);
      if (!road) return null;
      roads[road] = T.id; T.road = road; T.s = c + T.dir * STOP; T.path = [{ t: road, from: T.s - T.dir * T.len }];
    } else {
      if (this.st.siding[i + 'C' + pair]) return null;
      this.st.siding[i + 'C' + pair] = T.id; T.s = c + THROAT[1] + 15; T.path = [{ t: 'C' + pair, from: T.s + T.len }]; T.state = 'sidingOut'; T.dwell = 30;
    }
    f.where = 'L'; this.st.trains.push(T); this.cache.set(T.id, this.pieces(T));
    this.plan(T);
    return T;
  }
  plan(T) { T.sched = this.st.t + T.dwell; T.from = T.at; T.late = 0; }
  // Seconds late against the plan at station i.
  lateness(T, i) {
    let stops = 0; for (let k = T.from + T.dir; k !== i && k >= 0 && k < this.L.n; k += T.dir) if (this.calls(T, k)) stops++;
    return this.st.t - (T.sched + runTime(this.L, T.from, i, T.kind) + stops * 45 + 60);
  }
  remove(T, where) {
    const st = this.st;
    for (const L of Object.values(st.locks)) for (const k in L) if (L[k] === T.id) delete L[k];
    for (const R of Object.values(st.roads)) for (const k in R) if (R[k] === T.id) delete R[k];
    for (const k in st.siding) if (st.siding[k] === T.id) delete st.siding[k];
    for (const s of Object.values(st.sig)) if (s.c === T.id) s.c = 0;
    for (const s of st.services) if (s.claim === T.id) s.claim = 0;
    st.trains = st.trains.filter(x => x !== T);
    const f = st.fleet.find(x => x.id === T.id); if (f) { f.where = where; f.wear = T.wear; }
  }

  dispatch() {
    const st = this.st, t = st.t;
    if (this.L.id === 'W' && t > st.xn && t < 23 * 3600) { // an express each way, about every 40 minutes
      st.xp++; const id = 900 + st.xp % 90, go = w => this.spawn({ type: 'ex', id: id + (w === 'N' ? 100 : 0) }, { id: 0, kind: 'X', turn: this.L.last }, w); if ([go('C'), go('N')].some(Boolean)) { /* on its way */ } st.xn = t + 2400;
    }
    for (const s of st.services) {
      const gap = (this.isPeak() ? s.peak : s.off) * 60;
      if (s.due > t + gap) s.due = t + gap;
      if (t < LAST_TRAIN && !s.claim && s.due <= t + 60) {
        const f = st.fleet.find(x => x.svc === s.id && x.where === 'C');
        const T = f && this.spawn(f, s, 'C'); if (T) s.claim = T.id;
      }
      if (s.north <= t) {
        const f = st.fleet.find(x => x.svc === s.id && x.where === 'N');
        if (f && this.spawn(f, s, 'N')) s.north = t + gap;
      }
    }
  }

  // -------------------------------------------------------------- passengers
  demand(dt) {
    const st = this.st, h = st.t / 3600;
    const bump = (c, w) => Math.exp(-(((h - c) / w) ** 2));
    const south = 0.3 + 2.3 * bump(9, 1.5) + 0.5 * bump(18.5, 2), north = 0.3 + 2.3 * bump(19, 1.9) + 0.45 * bump(9.5, 2);
    const ev = this.co.ev, late = (ev === 'newyear' || ev === 'ganpati') && h > 20 ? 2.4 : 1, match = ev === 'match' && this.L.id === 'W';
    const night = late > 1 ? 1 : h < 5 ? 0.25 : h > 23.3 ? 0.25 : h > 22.3 ? 0.55 : 1;
    const k = 0.0023 * this.L.people * (ev === 'sunday' ? 0.6 : ev === 'ganpati' ? 1.25 : 1) * late * (0.55 + st.rep / 110) * (1 + 0.03 * Math.min(25, this.co.day - 1)) * night * dt;
    for (let i = 0; i < this.L.n; i++) {
      const a = this.L.st[i], W = st.wait[i];
      for (let j = 0; j < this.L.n; j++) {
        if (i === j) continue;
        const b = this.L.st[j], go = h < 14 ? a.homes * b.jobs : a.jobs * b.homes, back = h < 14 ? a.jobs * b.homes : a.homes * b.jobs;
        const near = Math.min(1, Math.abs(i - j) / 4);
        W[j] += k * near * (0.85 * go + 0.15 * back) * (this.L.even ? (south + north) / 2 : j < i ? south : north) * 1.15;
        if (match && ((j < 2 && h > 12.5 && h < 14.5) || (i < 2 && h > 17.5 && h < 19.5))) W[j] += k * 90 * Math.min(6, (j < 2 ? a : b).homes);
      }
      for (const d of [0, 1]) {
        let n = 0; for (let j = d ? i + 1 : 0; j < (d ? this.L.n : i); j++) n += W[j];
        st.age[i][d] += n * dt;
        const avg = n > 1 ? st.age[i][d] / n : 0;
        if (avg > 840 && n > 1) { // after about 14 minutes people give up
          const f = Math.min(0.5, dt / 60 * 0.025 * (avg / 840) ** 2);
          for (let j = d ? i + 1 : 0; j < (d ? this.L.n : i); j++) W[j] *= 1 - f;
          st.age[i][d] *= 1 - f; st.stats.lost += n * f; st.rep -= n * f * 0.000014;
        }
      }
      const n = this.waiting(i), cap = this.capacity(i), over = n > cap;
      if (over) { const f = Math.min(0.3, dt / 60 * 0.1); for (let j = 0; j < this.L.n; j++) W[j] *= 1 - f; st.age[i][0] *= 1 - f; st.age[i][1] *= 1 - f; st.stats.lost += n * f; st.rep -= n * f * 0.000025; }
      if (over && !st.over[i]) this.emit('crowd', { i }); 
      st.over[i] = over || (st.over[i] && n > cap * 0.7);
    }
    st.rep = clamp(st.rep, 0, 100);
  }
  waiting(i, d) { const W = this.st.wait[i]; let n = 0; for (let j = 0; j < this.L.n; j++) if (d === undefined || (d > 0 ? j > i : j < i)) n += W[j]; return n; }
  waitTime(i) { const n = this.waiting(i); return n > 5 ? (this.st.age[i][0] + this.st.age[i][1]) / n : 0; }
  capacity(i) { return (4200 + 320 * (this.L.st[i].homes + this.L.st[i].jobs)) * (this.st.up[i].wide ? 1.6 : 1); }
  alight(T, i) {
    const n = i === T.end ? T.on : T.load[i];
    if (i === T.end) T.load.fill(0); else T.load[i] = 0;
    T.on -= n; if (T.on < 1) T.on = 0;
    this.st.stats.carried += n;
    if (this.st.up[i].stall) { this.co.cash += n * 0.35; this.st.stats.other += n * 0.35; }
    return n;
  }
  board(T, i) {
    const st = this.st, W = st.wait[i], ty = TYPES[T.type], d = T.dir > 0 ? 1 : 0, room = ty.cap * (T.ladies ? 1 : 1 - Math.abs(T.lc / 12 - 0.25) * 0.7) - T.on, js = [];
    let want = 0, all = 0;
    for (let j = i + T.dir; j >= 0 && j < this.L.n; j += T.dir) { all += W[j]; if (this.calls(T, j)) { js.push(j); want += W[j]; } if (j === T.end) break; }
    if (want < 0.5) return 0;
    if (T.kind === 'X') return 0;
    const f = Math.min(T.ladies ? 0.35 : ty.fare > 1 ? 0.5 : 1, room / want);
    const avg = all ? st.age[i][d] / Math.max(1, this.waiting(i, T.dir)) : 0;
    let n = 0, money = 0;
    for (const j of js) { const m = W[j] * f; W[j] -= m; T.load[j] += m; n += m; money += m * fare(this.L, i, j) * ty.fare; }
    st.age[i][d] = Math.max(0, st.age[i][d] - n * avg);
    st.stats.waitSum += n * avg; st.stats.waitN += n; st.rep += T.ladies ? n * 0.000012 : n * (avg < 420 ? 0.000016 : avg < 660 ? 0.000003 : -0.000007);
    T.on += n; this.co.cash += money; st.stats.fares += money;
    return n;
  }
  exchange(T, i) {
    const moved = this.alight(T, i) + (T.end === i ? 0 : this.board(T, i)), ty = TYPES[T.type];
    const doors = ty.cars === 15 && !this.st.up[i].long ? 12 : ty.cars;
    const rate = doors * 4.2 * (this.st.up[i].bridge ? 1.35 : 1) * (ty.fare > 1 ? 0.8 : 1) * (T.on > ty.cap * 0.9 ? 0.65 : 1);
    return clamp(18 + moved / rate, 20, 110);
  }

  // -------------------------------------------------------------- driving
  limit(T) {
    const t = T.path.at(-1).t;
    let v = (t[0] === 'C' ? 30 : pairOf(t) === 'F' ? 100 : 80) * (1 - 0.3 * this.rain);
    if (T.ramps.length && (T.ramps.at(-1).b - this.tail(T)) * T.dir > -5) v = Math.min(v, 45);
    this.L.low.forEach((z, k) => { const d = this.depth(k, t); if (d > 5 && (T.s - (z.s - T.dir * z.half)) * T.dir > -60 && (this.tail(T) - (z.s + T.dir * z.half)) * T.dir < 0) v = Math.min(v, 25); });
    if (!T.you) for (const w of this.st.walk) { const d = (w.s - T.s) * T.dir; if (w.t === t && !w.off && d > -30 && d < 320) v = Math.min(v, 22); }
    return v / 3.6;
  }
  depth(k, t) { return this.st.low[k].depth * (t && pairOf(t) === 'F' ? 0.45 : 1); }

  // How far the train may go before it must stand, and how fast it may be at each restriction.
  authority(T, look) {
    const stop = this.nextStop(T);
    let room = stop ? stop.d : 1e9, why = 'stop', v = 1e9;
    let track = T.path.at(-1).t;
    if (DIR[track] !== T.dir) return { room, why, v };
    for (let sig = this.nextSignal(T); sig; sig = this.L.signals[track][sig.k + 1]) {
      const d = (sig.at - T.s) * T.dir;
      if (d > look || d > room) break;
      if (!this.clear(T, sig, true)) { const r = d - 8; if (r < room) { room = r; why = 'signal'; T.sigId = sig.id; } break; }
      const S = this.st.sig[sig.id];
      const swing = sig.kind === 'home' ? (T.road && (sig.i === 0 || sig.i === this.L.last) && T.road !== sig.t) : S.to && S.to !== sig.t;
      if (swing) { v = Math.min(v, Math.sqrt(12.5 ** 2 + 2 * BRAKE * Math.max(0, d))); break; }
    }
    if (T.spad) for (const O of this.st.trains) if (O !== T) for (const [t, lo, hi] of this.pieces(O)) { // past a red signal: keep clear of the train ahead
      const d = T.dir > 0 ? lo - T.s : T.s - hi; if (t === track && d > -5 && d - 25 < room) { room = Math.max(0, d - 25); why = 'signal'; }
    }
    this.L.low.forEach((z, k) => { if (this.depth(k, track) > 5) { const d = (z.s - T.dir * z.half - T.s) * T.dir; if (d > 0) v = Math.min(v, Math.sqrt(6.9 ** 2 + 2 * BRAKE * d)); } });
    return { room, why, v };
  }

  // The front of the train goes past a signal.
  pass(T, sig) {
    const S = this.sigState(sig.id), ok = S.c === T.id || this.clear(T, sig, true);
    if (!ok) {
      T.spad++; this.st.stats.spad++; this.emit('spad', { id: T.id, n: T.spad });
      if (sig.kind === 'home' && (sig.i === 0 || sig.i === this.L.last)) T.road = sig.t;
      return;
    }
    const to = S.to || sig.t, dir = T.dir;
    if (sig.kind === 'home' && (sig.i === 0 || sig.i === this.L.last)) {
      if (T.road !== sig.t) this.ramp(T, T.road, this.L.st[sig.i].s - dir * THROAT[1], this.L.st[sig.i].s - dir * THROAT[0]);
    } else if (to !== sig.t) {
      this.ramp(T, to, this.L.st[sig.i].s + dir * THROAT[0], this.L.st[sig.i].s + dir * THROAT[1]);
      this.emit('switch', { id: T.id, to, i: sig.i });
      if (T.order && pairOf(to) === T.order) T.order = null;
    }
    S.c = 0; S.p = 0; S.to = null;
  }
  ramp(T, to, a, b) {
    const t = T.path.at(-1).t;
    T.path.push({ t: to, from: a }); T.ramps.push({ a, b, x0: this.L.lat[t], x1: this.L.lat[to] });
  }
  reverse(T) {
    const t = T.path.at(-1).t; T.s = this.tail(T); T.dir *= -1; T.v = 0;
    T.path = [{ t, from: T.s - T.dir * T.len }]; T.ramps = [];
  }

  step(T, dt) {
    const st = this.st;
    if (T.state === 'derailed') return;
    if (T.broken) { T.v = Math.max(0, T.v - 1.1 * dt); if (!T.v || T.state !== 'run') { T.red = (T.red || 0) + dt; return; } }
    if (T.state === 'dwell') {
      if (T.guard) { // the guard opens the doors, shuts them and gives the bell
        if (T.guard === 1) { T.slowDoor = (T.slowDoor || 0) + dt; return; }
        T.dwell -= dt; if (T.guard < 4) return;
      } else T.dwell -= dt;
      if (T.dwell > 0 && T.guard !== 4) return;
      if (T.you) { if (T.notch <= 0) return; } else if (!this.canStart(T)) { T.hold += dt; T.red = (T.red || 0) + dt; return; }
      this.leave(T);
    }
    if (T.state === 'layover') { // standing at the end of the line
      T.dwell -= dt; if (T.dwell > 0) return;
      this.turnBack(T); return;
    }
    if (T.state === 'unload') { T.dwell -= dt; if (T.dwell > 0) return; T.turning = true; if (!this.clear(T, this.nextSignal(T), true)) { T.red = (T.red || 0) + dt; return; } T.state = 'shunt'; T.shunt = T.at; T.mark = this.L.st[T.at].s + THROAT[1] + 15 + T.len; }
    if (T.state === 'sidingIn') { T.dwell -= dt; if (T.dwell > 0) return; this.reverse(T); T.turning = false; T.state = 'sidingOut'; T.dwell = 5; return; }
    if (T.state === 'sidingOut') {
      T.dwell -= dt; if (T.dwell > 0) return;
      const to = 'U' + pairOf(T.path[0].t), c = this.L.st[T.at].s, end = T.at + 'N', need = to === 'US' ? ['US'] : ['DF', 'UF'];
      const home = this.L.signals[to].find(s => s.kind === 'home' && s.i === T.at);
      if (!this.lockFree(end, need, T.id) || this.sigState(home.id).c || this.busy(to, home.at, home.end, T.id)) { T.red = (T.red || 0) + dt; return; }
      this.lock(end, need, T, c + THROAT[0]);
      this.ramp(T, to, c + THROAT[1], c + THROAT[0]);
      T.state = 'shunt'; T.shunt = T.at; T.mark = c - STOP; T.end = 0;
    }

    // Choose a speed.
    const stop = this.nextStop(T), lim = this.limit(T);
    let why = '';
    if (T.broken) { /* it is coasting to a stand */ } else if (T.you) {
      const a = T.notch > 0 ? T.notch / 4 * ACC * (1 - T.v / 33) : T.notch < 0 ? (T.notch < -4 ? -1.35 : T.notch / 4 * 1.0) * (1 - 0.25 * this.rain) : 0;
      T.v = Math.max(0, T.v + (a - (T.v > 0 ? 0.012 : 0)) * dt);
      if (T.v < 0.05 && T.notch <= 0) T.v = 0;
      if (T.v > lim + 1.5) T.fast = (T.fast || 0) + dt;
      const sig = this.nextSignal(T);
      if (sig && (sig.at - T.s) * T.dir < 900) this.clear(T, sig, true);
    } else {
      const A = this.authority(T, T.v * T.v / (2 * BRAKE) + 90); why = A.why;
      const want = Math.min(lim, A.v, Math.sqrt(2 * BRAKE * 0.92 * Math.max(0, A.room)));
      T.v = clamp(want, T.v - 1.1 * dt, T.v + ACC * (1 - 0.4 * T.v / 30) * dt);
      if (A.room < 0.5) T.v = 0;
      if (T.v < 0.15 && why === 'signal') { T.red = (T.red || 0) + dt; }
      else if (T.v > 3 && T.state === 'run') T.red = 0;
      const dd = T.v * dt; if (dd > A.room && A.room > 0) T.v = A.room / dt;
    }
    const before = T.s; T.s += T.dir * T.v * dt; T.km += T.v * dt / 1000;
    const cost = T.v * dt / 1000 * TYPES[T.type].km; this.co.cash -= cost; st.stats.run += cost; T.wear = Math.min(1, T.wear + T.v * dt * 7e-7);
    if (DIR[T.path.at(-1).t] === T.dir) {
      let sig = this.ahead(T.path.at(-1).t, before, T.dir, 0); if (sig && (T.s - sig.at) * T.dir < 0) sig = null;
      // Coming out of the siding the train is already past the home signal.
      if (sig) this.pass(T, sig);
    }
    if (T.you && T.v > 17.5 && T.ramps.some(q => (T.s - q.a) * T.dir > 20 && (T.s - q.b) * T.dir < 0)) { this.derail(T, 'speed'); return; }
    this.freeLocks(T);
    const tail = this.tail(T);
    while (T.path.length > 1 && (T.path[1].from - tail) * T.dir < 0 && T.ramps.length && (T.ramps[0].b - tail) * T.dir < 0) { T.path.shift(); T.ramps.shift(); }
    if (T.path[0].t[0] !== 'C') for (const k in st.siding) if (st.siding[k] === T.id && !T.turning && T.state !== 'sidingOut') delete st.siding[k];
    if (T.road && T.state === 'run' && (T.at === 0 || T.at === this.L.last)) { const c = this.L.st[T.at].s; if ((tail - c) * T.dir > THROAT[0]) { delete st.roads[T.at][T.road]; T.road = null; } }

    if (T.you) this.hazards(T);
    if (!st.trains.includes(T)) return;
    if (!stop) return;
    const d = (stop.i === T.shunt && T.state === 'shunt' ? (T.mark - T.s) : (this.L.st[stop.i].s + T.dir * STOP - T.s)) * T.dir;
    if (T.you) {
      if (d < -14) { this.emit('overshoot', { id: T.id, i: stop.i }); T.at = stop.i; st.rep -= 0.2; T.miss = (T.miss || 0) + 1; return; }
      if (T.v === 0 && d < 14 && T.notch <= 0) { T.acc = Math.abs(d); this.emit('stopped', { id: T.id, i: stop.i, d }); this.arrive(T, stop.i); }
    } else if (T.v < 0.3 && d < 1.2) { T.v = 0; this.arrive(T, stop.i); }
  }
  canStart(T) { const s = this.nextSignal(T); if (T.at === 0 || T.at === this.L.last) return this.startTerminal(T); return !s || (s.at - T.s) * T.dir > 60 || this.clear(T, s, true); }
  // Leaving a terminus: the throat and the first block must be free.
  startTerminal(T) {
    const i = T.at, c = this.L.st[i].s, to = trackFor(T.dir, T.pair), key = i + 'E' + T.pair, sig = this.L.signals[to][0];
    if (T.gone) return true;
    if (this.isManual(sig) && !this.sigState(sig.id).p) return false;
    if (!this.lockFree(key, ['x'], T.id) || this.flooded(sig) || this.busy(to, sig.at, sig.end, T.id)) return false;
    const S = this.sigState(sig.id); if (S.c && S.c !== T.id && this.train(S.c)) return false;
    this.lock(key, ['x'], T, c + T.dir * THROAT[1]); S.c = T.id; S.to = to;
    return true;
  }
  leave(T) {
    const i = T.at;
    if (i === 0 || i === this.L.last) {
      const to = trackFor(T.dir, T.pair), c = this.L.st[i].s, t = T.path.at(-1).t;
      if (T.you) this.startTerminal(T);
      if (t !== to) this.ramp(T, to, c + T.dir * THROAT[0], c + T.dir * THROAT[1]);
      if (t !== to && !(this.sigState(this.L.signals[to][0].id).c === T.id)) { /* passing it will count as a red signal */ }
      const s = this.svc(T.svc); if (s && s.claim === T.id) { s.claim = 0; s.due = this.st.t + (this.isPeak() ? s.peak : s.off) * 60; }
    }
    if (T.end !== i) this.board(T, i);
    T.state = 'run'; T.hold = 0; if (T.guard) T.guard = 1; this.emit('depart', { id: T.id, i });
  }
  arrive(T, i) {
    const st = this.st;
    if (T.state === 'shunt' && T.path.at(-1).t[0] === 'C') { T.state = 'sidingIn'; T.dwell = 45; T.red = 0; return; }
    const started = T.state === 'shunt';
    T.at = i; T.red = 0; T.state = 'dwell'; T.shunt = null;
    if (started) { T.dwell = this.exchange(T, i); this.plan(T); this.emit('arrive', { id: T.id, i }); return; }
    const late = this.lateness(T, i); T.late = Math.max(0, late);
    st.stats.arrived++; if (late < 180) st.stats.ontime++; else st.rep -= 0.004;
    T.dwell = this.exchange(T, i); if (T.medic === i) { T.medic = null; T.dwell += 90; } this.emit('arrive', { id: T.id, i, end: i === T.end });
    if (i === T.end) { T.state = i === 0 || i === this.L.last ? 'layover' : 'unload'; if (T.you) { this.emit('trip', { id: T.id, i }); } }
  }
  turnBack(T) {
    const st = this.st, s = this.svc(T.svc), f = st.fleet.find(x => x.id === T.id);
    if (T.kind === 'X') { this.co.cash += 60000; st.stats.other += 60000; this.remove(T, 'C'); return; }
    if (T.at === 0) {
      const claimed = s && s.claim && s.claim !== T.id;
      if (!s || !f || f.svc !== s.id || st.t >= LAST_TRAIN || claimed || s.due > st.t + 150) { this.remove(T, 'C'); return; }
      s.claim = T.id; T.dwell = Math.max(25, s.due - st.t); T.end = s.turn;
    } else { T.dwell = 40; T.end = 0; }
    this.reverse(T); T.state = 'dwell'; if (s && T.at === 0) { T.ladies = s.ladies && this.isPeak() ? 1 : 0; T.lc = s.lc || 3; } T.pair = pairOf(T.path[0].t); if (s && T.at === 0) { T.kind = s.kind; }
    T.dwell = Math.max(T.dwell, this.exchangeStart(T)); this.plan(T);
  }
  exchangeStart(T) { const n = this.board(T, T.at); return clamp(20 + n / 50, 20, 90); }

  // Things that can go wrong when a person is driving.
  hazards(T) {
    const x = this.lat(T, T.s);
    for (const w of this.st.walk) if (!w.off && w.t === T.path.at(-1).t && Math.abs(w.s - T.s) < 6 && T.v > 1.5) { this.st.walk = this.st.walk.filter(q => q !== w); this.st.rep = Math.max(0, this.st.rep - 8); this.emit('hit', { id: T.id, kind: w.kind, v: T.v }); T.you = 0; T.notch = 0; T.dwell = 0; return; }
    for (const O of this.st.trains) {
      if (O === T) continue;
      const a = this.tail(O), lo = Math.min(a, O.s), hi = Math.max(a, O.s);
      if (T.s > lo && T.s < hi && Math.abs(this.lat(O, T.s) - x) < 3) { this.emit('crash', { id: T.id, other: O.id, v: T.v }); this.st.rep = Math.max(0, this.st.rep - 12); this.co.cash -= 2e6; this.st.stats.other -= 2e6; this.remove(O, 'C'); this.remove(T, 'C'); return; }
    }
    const end = T.dir > 0 ? this.L.st[this.L.last].s + PLAT + 4 : this.L.st[0].s - PLAT - 4;
    if ((T.s - end) * T.dir > 0 && T.at !== (T.dir > 0 ? this.L.last : 0)) { this.emit('crash', { id: T.id, other: 0, v: T.v }); this.co.cash -= 1e6; this.st.stats.other -= 1e6; this.remove(T, 'C'); }
  }

  // -------------------------------------------------------------- the clock
  tick(dt) {
    const st = this.st; if (st.ended) return;
    for (; dt > 0; dt -= 0.5) {
      const h = Math.min(0.5, dt); st.t += h;
      this.cache = new Map(st.trains.map(T => [T.id, this.pieces(T)]));
      for (const T of [...st.trains]) { this.step(T, h); if (st.trains.includes(T)) this.cache.set(T.id, this.pieces(T)); else this.cache.delete(T.id); }
      this.slow = (this.slow || 0) + h;
      if (this.slow >= 5) { this.demand(this.slow); this.water(this.slow); this.dispatch(); this.trouble(this.slow); this.slow = 0; }
      if (st.t > DAY_END) { this.endDay(); return; }
    }
  }
  water(dt) {
    const r = this.rain, h = this.st.t / 3600, tide = 1 + 0.35 * Math.sin((h + this.co.day * 0.8) / 12.4 * 2 * Math.PI);
    this.st.low.forEach((z, k) => {
      z.depth = clamp(z.depth + (Math.max(0, r - 0.35) * 40 * tide * (k === 1 ? 1.15 : k === 0 ? 0.9 : 1) - 8 - z.pumps * 5) * dt / 3600 * 2.2, 0, 48);
      const s = z.depth > 20 ? 2 : z.depth > 5 ? 1 : 0;
      if (s !== z.state) { this.emit('flood', { k, s, up: s > z.state }); z.state = s; }
    });
  }
  endDay() {
    const st = this.st, S = st.stats; st.ended = true;
    S.upkeep = st.fleet.reduce((a, f) => a + TYPES[f.type].day, 0) + this.L.n * 30000; this.co.cash -= S.upkeep;
    S.profit = S.fares + S.other - S.run - S.upkeep;
    S.punct = S.arrived ? S.ontime / S.arrived : 1;
    S.score = Math.max(0, Math.round(S.carried / 100 * (0.5 + S.punct / 2) + S.profit / 2000 - S.lost / 200));
    for (const T of st.trains) { const f = st.fleet.find(x => x.id === T.id); if (f) f.wear = T.wear; }
    // Overnight the carshed looks after the three most worn trains on each line.
    [...st.fleet].sort((a, b) => b.wear - a.wear).slice(0, 3).forEach(f => f.wear *= 0.5); st.track = Math.max(0.2, st.track - 0.08);
    this.emit('dayend');
  }

  // -------------------------------------------------------------- trouble on the line
  // Breakdowns are likelier with worn trains, tired track and heavy rain.
  trouble(dt) {
    const st = this.st, h = st.t / 3600;
    for (const c of [...st.inc]) if (st.t > c.until) this.fix(c.id, false);
    st.walk = st.walk.filter(w => st.t < (w.off ? w.off + 9 : w.until));
    if (!this.co.calm && h > 6 && h < 22 && st.walk.length < 2 && Math.random() < dt / 3600 * 0.8) this.stray();
    if (this.co.calm || h < 6 || h > 23 || st.inc.length > 1 || Math.random() > dt / 3600 * 0.3 * [0.5, 1, 1.7][this.co.diff] * (1.4 - st.track) * (1 + this.rain)) return;
    const k = Math.random(); this.breakdown(k < 0.45 ? 'train' : k < 0.7 ? 'signal' : k < 0.86 ? 'points' : 'wire');
  }
  // People taking a short cut over the tracks, or cattle out in the countryside.
  stray(s, t, kind) {
    const L = this.L, i = 1 + Math.random() * (L.n - 3) | 0; s ??= L.st[i].s + 300 + Math.random() * 500; kind ??= s > L.rural - 9000 && Math.random() < 0.75 ? 'cattle' : 'people'; if (L.lift(s) > 0 || L.creeks.some(c => Math.abs(c.s - s) < c.half + 60)) return null;
    const w = { id: this.st.incId++, s, kind, t: t || L.tracks[Math.random() * L.tracks.length | 0], until: this.st.t + 420, off: 0 }; this.st.walk.push(w); this.emit('stray', { w }); return w;
  }
  // The horn, an officer's whistle or the loudspeaker sends them off the line.
  shoo(s, dir, reach = 600) { let n = 0; for (const w of this.st.walk) if (!w.off && (dir ? (w.s - s) * dir > 0 && (w.s - s) * dir < reach : Math.abs(w.s - s) < reach)) { w.off = this.st.t; n++; } return n; }
  // The next trains at a station in one direction, with the minutes to wait.
  board2(i, dir, n = 2) {
    const c = this.L.st[i].s + dir * STOP, out = [];
    for (const T of this.st.trains) { if (T.dir !== dir || T.kind === 'X' || (T.end - i) * dir <= 0 || !this.calls(T, i)) continue; const d = (c - T.s) * dir; if (T.state === 'run' && d > -3) out.push([d / (T.pair === 'S' ? 11 : 15) / 60, T]); else if (T.at === i && T.state === 'dwell') out.push([0, T]); }
    return out.sort((a, b) => a[0] - b[0]).slice(0, n);
  }

  // -------------------------------------------------------------- the guard's work
  // Which side the platform is on, seen in the direction of travel: -1 left, 1 right.
  side(T) { const x = this.L.lat[T.path[0].t], p = this.L.plats.reduce((a, q) => { const d = Math.min(Math.abs(q[0] - x), Math.abs(q[1] - x)); return d < a[0] ? [d, (q[0] + q[1]) / 2 > x ? 1 : -1] : a; }, [99, 0])[1]; return p * T.dir; }
  guardDo(T, what, side) {
    if (T.state !== 'dwell') return 'moving';
    if (what === 'open') { if (T.guard !== 1) return ''; if (side !== this.side(T)) { this.st.rep -= 0.5; return 'wrongside'; } T.guard = 2; return 'opened'; }
    if (what === 'close') { if (T.guard !== 2) return ''; const early = T.dwell > 0; if (early) { this.st.rep -= 0.3; } T.guard = 3; return early ? 'early' : 'closed'; }
    if (T.guard !== 3) return T.guard === 4 ? '' : 'doorsfirst'; T.guard = 4; return 'bell';
  }

  eta(s, kind) { return (10 + Math.abs(this.L.st[this.st.depot].s - s) / 1000 * 1.1) * 60 * ({ derail: 2.2, wire: 1.5 }[kind] || 1); }
  incident(kind, s, o) { const c = { id: this.st.incId++, kind, s, from: this.st.t, until: this.st.t + this.eta(s, kind), ...o }; this.st.inc.push(c); this.st.stats.broke++; this.emit('incident', { c }); return c; }
  breakdown(kind) {
    const st = this.st, L = this.L, pick = a => a[Math.random() * a.length | 0];
    if (kind === 'train') {
      const list = st.trains.filter(t => t.state === 'run' && !t.you && !t.guard && t.kind !== 'X' && !t.broken), sum = list.reduce((a, t) => a + (0.1 + t.wear) * (TYPES[t.type].frail || 1), 0); let q = Math.random() * sum;
      const T = list.find(t => (q -= (0.1 + t.wear) * (TYPES[t.type].frail || 1)) <= 0); if (!T) return null;
      const c = this.incident('train', T.s, { T: T.id, t: T.path.at(-1).t }); T.broken = c.id; return c;
    }
    const t = pick(L.tracks);
    if (kind === 'signal') { const g = pick(L.signals[t].filter(x => x.kind === 'auto')); const c = this.incident('signal', g.at, { t, sig: g.id }); st.shut.push({ inc: c.id, sig: g.id }); return c; }
    if (kind === 'points') { const i = pick(L.cross.slice(1, -1)), key = i + pick(['N', 'S']); const c = this.incident('points', L.st[i].s + (key.endsWith('N') ? 1 : -1) * 190, { t, key, i }); st.jam[key] = c.id; return c; }
    const i = 1 + Math.random() * (L.n - 3) | 0, s = (L.st[i].s + L.st[i + 1].s) / 2, c = this.incident('wire', s, { t }); st.shut.push({ inc: c.id, t: [t], a: s - 60, b: s + 60 }); return c;
  }
  derail(T, why) {
    if (T.state === 'derailed') return; const you = T.you; T.state = 'derailed'; T.v = 0; T.you = 0; T.guard = 0; T.broken = 0; this.st.rep = Math.max(0, this.st.rep - 8);
    const c = this.incident('derail', T.s - T.dir * 20, { T: T.id, t: T.path.at(-1).t, why }); this.emit('derail', { id: T.id, why, you, c });
  }
  // hand is true when the player did the repair.
  fix(id, hand) {
    const st = this.st, c = st.inc.find(x => x.id === id); if (!c) return; st.inc = st.inc.filter(x => x !== c); st.shut = st.shut.filter(x => x.inc !== id);
    for (const k in st.jam) if (st.jam[k] === id) delete st.jam[k];
    const T = c.T && this.train(c.T);
    if (T && c.kind === 'train') { T.broken = 0; T.wear *= 0.6; } if (T && c.kind === 'derail') { T.wear = 1; this.remove(T, 'R'); this.co.cash -= 8e5; st.stats.other -= 8e5; }
    if (hand) { st.stats.fixed++; st.rep = Math.min(100, st.rep + 1.5); this.co.cash += 1e5; st.stats.other += 1e5; } this.emit('fixed', { c, hand });
  }
  hurry(id) { const c = this.st.inc.find(x => x.id === id); if (!c || c.hurried || !this.spend(CREW)) return false; c.hurried = 1; c.until = this.st.t + (c.until - this.st.t) * 0.4; return true; }
  // Moving the points under a train puts it on the ground.
  force(key, v) {
    for (const id of new Set(Object.values(this.st.locks[key] || {}))) { const T = this.train(id); if (T && T.ramps.some(q => (T.s - q.a) * T.dir > 0 && (this.tail(T) - q.b) * T.dir < 0)) this.derail(T, 'points'); }
    if (v) this.st.points[key] = v; else delete this.st.points[key];
  }
  megaBlock(on) {
    const L = this.L, st = this.st; if (L.two) return; const a = L.cross[2], b = L.cross[4]; st.shut = st.shut.filter(c => !c.mega);
    if (on) { st.shut.push({ mega: 1, t: ['DF', 'UF'], a: L.st[a].s + 500, b: L.st[b].s - 500 }); st.divert[a + 'N'] = 'S'; st.divert[b + 'S'] = 'S'; } else { delete st.divert[a + 'N']; delete st.divert[b + 'S']; }
    return [a, b];
  }

  // -------------------------------------------------------------- orders from the player
  spend(n) { if (this.co.cash < n) return false; this.co.cash -= n; return true; }
  // Trains a service needs to keep its rush-hour interval.
  needs(s) { let n = 0; for (let i = 1; i <= s.turn; i++) if (this.calls({ kind: s.kind, end: s.turn }, i)) n++; return Math.ceil((2 * (runTime(this.L, 0, s.turn, s.kind) + n * 45) + 420) / (s.peak * 60)); }
  buy(type, svc) { if (!this.spend(TYPES[type].price)) return false; this.addTrain(type, svc); return true; }
  upgrade(i, what) { if (this.st.up[i][what] || !this.spend(UPGRADES[what])) return false; this.st.up[i][what] = 1; return true; }
  pump(k) { if (this.st.low[k].pumps >= 2 || !this.spend(PUMP)) return false; this.st.low[k].pumps++; return true; }
  // Change a train to the other pair of tracks at its next crossover.
  order(T) { // a change just before a station means a new platform, and people have to run
    if (this.L.two) return; const n = this.nextStop(T); if (T.state === 'run' && n && n.d < 500) { this.st.rep -= 0.3; this.emit('rush', { i: n.i }); }
    T.pair = T.pair === 'S' ? 'F' : 'S'; T.order = T.pair; }
  divert(k, pair) {
    const z = this.L.low[k];
    for (const [key] of [[z.from + 'N'], [z.to + 'S']]) if (pair) this.st.divert[key] = pair; else delete this.st.divert[key];
  }
  setPoints(key, v) {
    const L = this.st.locks[key]; if (L && Object.keys(L).length) return false;
    if (v) this.st.points[key] = v; else delete this.st.points[key]; return true;
  }
  pull(id) { const S = this.sigState(id); if (S.c && this.train(S.c)) return false; S.p = S.p ? 0 : 1; return true; }
}
