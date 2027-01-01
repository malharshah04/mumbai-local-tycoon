// The rules of the railway. Nothing here draws anything, so it also runs in Node for the tests.
import { STATIONS, N, LAST, LAT, TRACKS, DIR, PLAT, THROAT, CROSS, LOW } from './line.js';

export const DAY_START = 4 * 3600, LAST_TRAIN = 24.25 * 3600, DAY_END = 25.5 * 3600;
export const TYPES = {
  12: { cars: 12, cap: 3000, price: 4e6, day: 130000, km: 110, fare: 1 },
  15: { cars: 15, cap: 3800, price: 5.5e6, day: 160000, km: 135, fare: 1 },
  ac: { cars: 12, cap: 2800, price: 7.5e6, day: 190000, km: 160, fare: 3 },
};
export const CAR = 20;
export const UPGRADES = { bridge: 1.2e6, wide: 1.5e6, stall: 3e5, long: 2e6 };
export const PUMP = 8e5;
const ACC = 0.6, BRAKE = 0.8;
const STOP = 145;                    // the front of the train stops this far past the station centre
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pairOf = t => t[1];            // 'S' or 'F'
const trackFor = (dir, pair) => (dir > 0 ? 'D' : 'U') + pair;

export const fare = (i, j) => { const km = Math.abs(STATIONS[i].s - STATIONS[j].s) / 1000; return km <= 10 ? 5 : km <= 20 ? 10 : 15; };

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- signals
// Each signal guards the track from itself to the next signal on the same track.
export const SIGNALS = {}, SIG = {};
for (const t of TRACKS) {
  const d = DIR[t], order = d > 0 ? STATIONS : [...STATIONS].reverse(), list = [];
  order.forEach((st, k) => {
    if (k > 0) list.push({ at: st.s - d * (st.cross ? 325 : 200), kind: 'home', i: st.i });
    if (k < order.length - 1) {
      const next = order[k + 1], a = st.s + d * 163, b = next.s - d * (next.cross ? 325 : 200);
      list.push({ at: a, kind: 'starter', i: st.i });
      const n = Math.max(1, Math.floor(Math.abs(b - a) / 520));
      for (let j = 1; j < n; j++) list.push({ at: a + (b - a) * j / n, kind: 'auto', i: -1 });
    }
  });
  list.forEach((s, k) => { s.k = k; s.id = t + k; s.t = t; s.end = list[k + 1] ? list[k + 1].at : s.at + d * 700; SIG[s.id] = s; });
  SIGNALS[t] = list;
}
// The signal that must stay red when a low stretch is under water.
const lowSignals = LOW.map(z => TRACKS.map(t => SIGNALS[t].filter(s => Math.min(s.at, s.end) < z.s + z.half && Math.max(s.at, s.end) > z.s - z.half).map(s => s.id)).flat());

// The running time a driver aims for, in seconds.
const runTime = (i, j, pair) => Math.abs(STATIONS[i].s - STATIONS[j].s) / (pair === 'S' ? 19.5 : 25);

export class Sim {
  constructor(saved) {
    if (saved) this.st = saved; else this.newGame();
    this.events = [];
  }

  newGame() {
    this.st = {
      v: 1, day: 1, t: DAY_START, cash: 1.2e7, rep: 55, nextId: 1,
      fleet: [], services: [], trains: [], locks: {}, roads: { 0: {}, [LAST]: {} }, siding: {},
      sig: {}, manual: {}, points: {}, divert: {}, up: STATIONS.map(() => ({})),
      low: LOW.map(() => ({ depth: 0, pumps: 0, state: 0 })),
      wait: STATIONS.map(() => new Array(N).fill(0)), age: STATIONS.map(() => [0, 0]),
      stats: null, best: 0, history: [], spad: 0, over: STATIONS.map(() => false),
    };
    this.addService('S', LAST, 6, 12); this.addService('F', LAST, 10, 20); this.addService('S', 15, 10, 20);
    for (let k = 0; k < 9; k++) this.addTrain('12', 1);
    for (let k = 0; k < 5; k++) this.addTrain('12', 2);
    for (let k = 0; k < 4; k++) this.addTrain('12', 3);
    this.startDay();
  }
  addService(kind, turn, peak, off) {
    const id = Math.max(0, ...this.st.services.map(s => s.id)) + 1;
    this.st.services.push({ id, kind, turn, peak, off, due: this.st.t, north: this.st.t, claim: 0 });
    return id;
  }
  addTrain(type, svc) { this.st.fleet.push({ id: this.st.nextId++, type, svc, where: 'C' }); }

  startDay() {
    const st = this.st;
    st.t = DAY_START; st.trains = []; st.locks = {}; st.roads = { 0: {}, [LAST]: {} }; st.siding = {};
    for (const s of Object.values(st.sig)) s.c = 0;
    st.stats = { carried: 0, fares: 0, other: 0, run: 0, ontime: 0, arrived: 0, lost: 0, waitSum: 0, waitN: 0, spad: 0 };
    st.wait.forEach(w => w.fill(0)); st.age.forEach(a => a.fill(0));
    st.low.forEach(z => { z.depth = 0; z.state = 0; });
    const count = {};
    for (const f of st.fleet) { count[f.svc] = (count[f.svc] || 0) + 1; f.where = count[f.svc] % 2 ? 'C' : 'N'; }
    st.services.forEach((s, k) => { s.due = DAY_START + 120 + k * 200; s.north = DAY_START + 100 + k * 240; s.claim = 0; });
    const r = rng(st.day * 7919 + 11), w = [];
    // The monsoon: at least one heavy spell every day, usually near a rush hour.
    const heavy = st.day === 1 ? 8.5 : 7 + r() * 12;
    for (let h = 4; h <= 27; h++) w.push(clamp(r() * 0.45 - 0.12, 0, 1));
    const top = st.day === 1 ? 0.85 : 0.6 + 0.4 * r(), width = 1.3 + r() * 1.5;
    w.forEach((x, k) => { w[k] = Math.max(x, top * Math.exp(-(((k + 4 - heavy) / width) ** 2))); });
    st.rainPlan = w; st.ended = false;
  }

  get rain() { const h = clamp(this.st.t / 3600 - 4, 0, 22.99), i = Math.floor(h), p = this.st.rainPlan; return p[i] + (p[i + 1] - p[i]) * (h - i); }
  get visibility() { return Math.round(3000 - 2600 * this.rain); }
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
    let x = LAT[T.path[0].t] ?? 0;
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
  flooded(sig) { return lowSignals.some((l, k) => l.includes(sig.id) && this.st.low[k].depth > (pairOf(sig.t) === 'S' ? 20 : 45)); }

  // Which track a train takes after this signal.
  target(T, sig) {
    const st = STATIONS[sig.i];
    if (sig.kind !== 'starter' || !st.cross) return sig.t;
    if (T.turning) return 'C';
    if (sig.i === 0 || sig.i === LAST) return sig.t;
    const pts = this.st.points[sig.i + (T.dir > 0 ? 'N' : 'S')];
    if (this.st.manual[sig.i] || pts) return trackFor(T.dir, pts === 'SF' ? 'F' : pts === 'FS' ? 'S' : pairOf(sig.t));
    return trackFor(T.dir, this.st.divert[sig.i + (T.dir > 0 ? 'N' : 'S')] || T.pair);
  }
  routeLocks(sig, to) {
    const D = sig.t[0], all = D === 'D' ? ['DS', 'US', 'DF'] : ['US', 'DF', 'UF'];
    if (to === sig.t) return [sig.t];
    if (to === 'C') return sig.t === 'DS' ? ['DS', 'US'] : ['DF'];
    return all;
  }
  // Can this train pass the signal now? With take it also locks the route, and then the signal is its own.
  clear(T, sig, take) {
    const S = this.sigState(sig.id), st = this.st;
    if (S.c === T.id) return true;
    if (S.c && this.train(S.c)) return false;
    if (this.flooded(sig) || (this.isManual(sig) && !S.p)) return false;
    const cross = sig.i >= 0 && STATIONS[sig.i].cross;
    if (sig.kind === 'home' && (sig.i === 0 || sig.i === LAST)) {
      const pair = pairOf(sig.t), key = sig.i + 'E' + pair, roads = st.roads[sig.i];
      const road = [sig.t, trackFor(-T.dir, pair)].find(r => !roads[r]);
      if (!road || !this.lockFree(key, ['x'], T.id)) return false;
      if (take) { S.c = T.id; roads[road] = T.id; T.road = road; this.lock(key, ['x'], T, STATIONS[sig.i].s - T.dir * PLAT); }
      return true;
    }
    const to = this.target(T, sig);
    if (to === 'C') {
      if (st.siding[sig.i]) return false;
    } else if (this.busy(to, sig.at, to === sig.t ? sig.end : SIGNALS[to].find(s => (s.at - sig.at) * T.dir > 1).at, T.id)) return false;
    if (cross) {
      const end = sig.i + ((sig.kind === 'starter') === (T.dir > 0) ? 'N' : 'S'), need = this.routeLocks(sig, to);
      if (!this.lockFree(end, need, T.id)) return false;
      if (take) {
        this.lock(end, need, T, STATIONS[sig.i].s + T.dir * (sig.kind === 'starter' ? THROAT[1] : -THROAT[0]));
        if (to === 'C') st.siding[sig.i] = T.id;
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
    else if (sig.kind === 'home' && (sig.i === 0 || sig.i === LAST)) {
      const r = this.st.roads[sig.i], p = pairOf(sig.t);
      ok = (!r['D' + p] || !r['U' + p]) && this.lockFree(sig.i + 'E' + p, ['x'], 0);
    } else {
      ok = !this.busy(sig.t, sig.at, sig.end, 0);
      if (ok && sig.i >= 0 && STATIONS[sig.i].cross) ok = this.lockFree(sig.i + ((sig.kind === 'starter') === (DIR[sig.t] > 0) ? 'N' : 'S'), [sig.t], 0);
    }
    if (!ok) return 0;
    if (!deep) return 2;
    const next = SIGNALS[sig.t][sig.k + 1];
    return next && this.aspect(next, false) ? 2 : 1;
  }
  nextSignal(T, track = T.path.at(-1).t) {
    if (DIR[track] !== T.dir) return null; // in the siding, or on the other road of a terminus
    return SIGNALS[track].find(s => (s.at - T.s) * T.dir > 0.5) || null;
  }

  // -------------------------------------------------------------- calling points
  calls(T, i) { return i === T.end || (T.kind === 'S' ? true : STATIONS[i].fast); }
  // The next station where the train stops, and the distance to its stopping mark.
  nextStop(T) {
    if (T.state === 'shunt') return { i: T.shunt, d: (T.mark - T.s) * T.dir };
    for (let i = T.at + T.dir; i >= 0 && i < N; i += T.dir) if (this.calls(T, i)) return { i, d: (STATIONS[i].s + T.dir * STOP - T.s) * T.dir };
    return null;
  }

  spawn(f, svc, where) {
    const pair = svc.kind, north = where === 'N', i = north ? svc.turn : 0;
    const T = {
      id: f.id, type: f.type, len: TYPES[f.type].cars * CAR, svc: svc.id, kind: svc.kind, pair, dir: north ? -1 : 1,
      v: 0, load: new Array(N).fill(0), on: 0, state: 'dwell', dwell: 60, at: i, end: north ? 0 : svc.turn, locks: [], ramps: [],
      hold: 0, late: 0, sched: 0, turning: false, you: 0, notch: 0, spad: 0, km: 0,
    };
    const c = STATIONS[i].s;
    if (i === 0 || i === LAST) {
      const roads = this.st.roads[i], home = trackFor(T.dir, pair), road = [home, trackFor(-T.dir, pair)].find(r => !roads[r]);
      if (!road) return null;
      roads[road] = T.id; T.road = road; T.s = c + T.dir * STOP; T.path = [{ t: road, from: T.s - T.dir * T.len }];
    } else {
      if (this.st.siding[i]) return null;
      this.st.siding[i] = T.id; T.s = c + THROAT[1] + 15; T.path = [{ t: 'C', from: T.s + T.len }]; T.state = 'sidingOut'; T.dwell = 30;
    }
    f.where = 'L'; this.st.trains.push(T); this.cache.set(T.id, this.pieces(T));
    this.plan(T);
    return T;
  }
  plan(T) { T.sched = this.st.t + T.dwell; T.from = T.at; T.late = 0; }
  // Seconds late against the plan at station i.
  lateness(T, i) {
    let stops = 0; for (let k = T.from + T.dir; k !== i && k >= 0 && k < N; k += T.dir) if (this.calls(T, k)) stops++;
    return this.st.t - (T.sched + runTime(T.from, i, T.kind) + stops * 45 + 60);
  }
  remove(T, where) {
    const st = this.st;
    for (const L of Object.values(st.locks)) for (const k in L) if (L[k] === T.id) delete L[k];
    for (const R of Object.values(st.roads)) for (const k in R) if (R[k] === T.id) delete R[k];
    for (const k in st.siding) if (st.siding[k] === T.id) delete st.siding[k];
    for (const s of Object.values(st.sig)) if (s.c === T.id) s.c = 0;
    for (const s of st.services) if (s.claim === T.id) s.claim = 0;
    st.trains = st.trains.filter(x => x !== T);
    const f = st.fleet.find(x => x.id === T.id); if (f) f.where = where;
  }

  dispatch() {
    const st = this.st, t = st.t;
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
    const night = h < 5 ? 0.25 : h > 23.3 ? 0.25 : h > 22.3 ? 0.55 : 1;
    const k = 0.0023 * (0.55 + st.rep / 110) * (1 + 0.03 * (st.day - 1)) * night * dt;
    for (let i = 0; i < N; i++) {
      const a = STATIONS[i], W = st.wait[i];
      for (let j = 0; j < N; j++) {
        if (i === j) continue;
        const b = STATIONS[j], go = h < 14 ? a.homes * b.jobs : a.jobs * b.homes, back = h < 14 ? a.jobs * b.homes : a.homes * b.jobs;
        const near = Math.min(1, Math.abs(i - j) / 4);
        W[j] += k * near * (0.85 * go + 0.15 * back) * (j < i ? south : north) * 1.15;
      }
      for (const d of [0, 1]) {
        let n = 0; for (let j = d ? i + 1 : 0; j < (d ? N : i); j++) n += W[j];
        st.age[i][d] += n * dt;
        const avg = n > 1 ? st.age[i][d] / n : 0;
        if (avg > 840 && n > 1) { // after about 14 minutes people give up
          const f = Math.min(0.5, dt / 60 * 0.025 * (avg / 840) ** 2);
          for (let j = d ? i + 1 : 0; j < (d ? N : i); j++) W[j] *= 1 - f;
          st.age[i][d] *= 1 - f; st.stats.lost += n * f; st.rep -= n * f * 0.00003;
        }
      }
      const n = this.waiting(i), cap = this.capacity(i), over = n > cap;
      if (over) { const f = Math.min(0.3, dt / 60 * 0.1); for (let j = 0; j < N; j++) W[j] *= 1 - f; st.age[i][0] *= 1 - f; st.age[i][1] *= 1 - f; st.stats.lost += n * f; st.rep -= n * f * 0.00004; }
      if (over && !st.over[i]) this.emit('crowd', { i }); 
      st.over[i] = over || (st.over[i] && n > cap * 0.7);
    }
    st.rep = clamp(st.rep, 0, 100);
  }
  waiting(i, d) { const W = this.st.wait[i]; let n = 0; for (let j = 0; j < N; j++) if (d === undefined || (d > 0 ? j > i : j < i)) n += W[j]; return n; }
  waitTime(i) { const n = this.waiting(i); return n > 5 ? (this.st.age[i][0] + this.st.age[i][1]) / n : 0; }
  capacity(i) { return (4200 + 320 * (STATIONS[i].homes + STATIONS[i].jobs)) * (this.st.up[i].wide ? 1.6 : 1); }
  alight(T, i) {
    const n = i === T.end ? T.on : T.load[i];
    if (i === T.end) T.load.fill(0); else T.load[i] = 0;
    T.on -= n; if (T.on < 1) T.on = 0;
    this.st.stats.carried += n;
    if (this.st.up[i].stall) { this.st.cash += n * 0.35; this.st.stats.other += n * 0.35; }
    return n;
  }
  board(T, i) {
    const st = this.st, W = st.wait[i], ty = TYPES[T.type], d = T.dir > 0 ? 1 : 0, room = ty.cap - T.on, js = [];
    let want = 0, all = 0;
    for (let j = i + T.dir; j >= 0 && j < N; j += T.dir) { all += W[j]; if (this.calls(T, j)) { js.push(j); want += W[j]; } if (j === T.end) break; }
    if (want < 0.5) return 0;
    const f = Math.min(ty.fare > 1 ? 0.5 : 1, room / want);
    const avg = all ? st.age[i][d] / Math.max(1, this.waiting(i, T.dir)) : 0;
    let n = 0, money = 0;
    for (const j of js) { const m = W[j] * f; W[j] -= m; T.load[j] += m; n += m; money += m * fare(i, j) * ty.fare; }
    st.age[i][d] = Math.max(0, st.age[i][d] - n * avg);
    st.stats.waitSum += n * avg; st.stats.waitN += n; st.rep += n * (avg < 420 ? 0.000007 : avg < 660 ? 0 : -0.000008);
    T.on += n; st.cash += money; st.stats.fares += money;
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
    let v = (t === 'C' ? 30 : pairOf(t) === 'F' ? 100 : 80) * (1 - 0.3 * this.rain);
    if (T.ramps.length && (T.ramps.at(-1).b - this.tail(T)) * T.dir > -5) v = Math.min(v, 45);
    LOW.forEach((z, k) => { const d = this.depth(k, t); if (d > 5 && (T.s - (z.s - T.dir * z.half)) * T.dir > -60 && (this.tail(T) - (z.s + T.dir * z.half)) * T.dir < 0) v = Math.min(v, 25); });
    return v / 3.6;
  }
  depth(k, t) { return this.st.low[k].depth * (t && pairOf(t) === 'F' ? 0.45 : 1); }

  // How far the train may go before it must stand, and how fast it may be at each restriction.
  authority(T, look) {
    const stop = this.nextStop(T);
    let room = stop ? stop.d : 1e9, why = 'stop', v = 1e9;
    let track = T.path.at(-1).t;
    if (DIR[track] !== T.dir) return { room, why, v };
    for (let sig = this.nextSignal(T); sig; sig = SIGNALS[track][sig.k + 1]) {
      const d = (sig.at - T.s) * T.dir;
      if (d > look || d > room) break;
      if (!this.clear(T, sig, true)) { const r = d - 8; if (r < room) { room = r; why = 'signal'; T.sigId = sig.id; } break; }
      const S = this.st.sig[sig.id];
      const swing = sig.kind === 'home' ? (T.road && (sig.i === 0 || sig.i === LAST) && T.road !== sig.t) : S.to && S.to !== sig.t;
      if (swing) { v = Math.min(v, Math.sqrt(12.5 ** 2 + 2 * BRAKE * Math.max(0, d))); break; }
    }
    if (T.spad) for (const O of this.st.trains) if (O !== T) for (const [t, lo, hi] of this.pieces(O)) { // past a red signal: keep clear of the train ahead
      const d = T.dir > 0 ? lo - T.s : T.s - hi; if (t === track && d > -5 && d - 25 < room) { room = Math.max(0, d - 25); why = 'signal'; }
    }
    LOW.forEach((z, k) => { if (this.depth(k, track) > 5) { const d = (z.s - T.dir * z.half - T.s) * T.dir; if (d > 0) v = Math.min(v, Math.sqrt(6.9 ** 2 + 2 * BRAKE * d)); } });
    return { room, why, v };
  }

  // The front of the train goes past a signal.
  pass(T, sig) {
    const S = this.sigState(sig.id), ok = S.c === T.id || this.clear(T, sig, true);
    if (!ok) {
      T.spad++; this.st.stats.spad++; this.emit('spad', { id: T.id, n: T.spad });
      if (sig.kind === 'home' && (sig.i === 0 || sig.i === LAST)) T.road = sig.t;
      return;
    }
    const to = S.to || sig.t, dir = T.dir;
    if (sig.kind === 'home' && (sig.i === 0 || sig.i === LAST)) {
      if (T.road !== sig.t) this.ramp(T, T.road, STATIONS[sig.i].s - dir * THROAT[1], STATIONS[sig.i].s - dir * THROAT[0]);
    } else if (to !== sig.t) {
      this.ramp(T, to, STATIONS[sig.i].s + dir * THROAT[0], STATIONS[sig.i].s + dir * THROAT[1]);
      this.emit('switch', { id: T.id, to, i: sig.i });
      if (T.order && pairOf(to) === T.order) T.order = null;
    }
    S.c = 0; S.p = 0; S.to = null;
  }
  ramp(T, to, a, b) {
    const t = T.path.at(-1).t;
    T.path.push({ t: to, from: a }); T.ramps.push({ a, b, x0: LAT[t], x1: LAT[to] });
  }
  reverse(T) {
    const t = T.path.at(-1).t; T.s = this.tail(T); T.dir *= -1; T.v = 0;
    T.path = [{ t, from: T.s - T.dir * T.len }]; T.ramps = [];
  }

  step(T, dt) {
    const st = this.st;
    if (T.state === 'dwell') {
      T.dwell -= dt;
      if (T.dwell > 0) return;
      if (T.you) { if (T.notch <= 0) return; } else if (!this.canStart(T)) { T.hold += dt; T.red = (T.red || 0) + dt; return; }
      this.leave(T);
    }
    if (T.state === 'layover') { // standing at the end of the line
      T.dwell -= dt; if (T.dwell > 0) return;
      this.turnBack(T); return;
    }
    if (T.state === 'unload') { T.dwell -= dt; if (T.dwell > 0) return; T.turning = true; if (!this.clear(T, this.nextSignal(T), true)) { T.red = (T.red || 0) + dt; return; } T.state = 'shunt'; T.shunt = T.at; T.mark = STATIONS[T.at].s + THROAT[1] + 15 + T.len; }
    if (T.state === 'sidingIn') { T.dwell -= dt; if (T.dwell > 0) return; this.reverse(T); T.turning = false; T.state = 'sidingOut'; T.dwell = 5; return; }
    if (T.state === 'sidingOut') {
      T.dwell -= dt; if (T.dwell > 0) return;
      const to = 'U' + T.pair, c = STATIONS[T.at].s, end = T.at + 'N', need = T.pair === 'S' ? ['US'] : ['DF', 'UF'];
      const home = SIGNALS[to].find(s => s.kind === 'home' && s.i === T.at);
      if (!this.lockFree(end, need, T.id) || this.sigState(home.id).c || this.busy(to, home.at, home.end, T.id)) { T.red = (T.red || 0) + dt; return; }
      this.lock(end, need, T, c + THROAT[0]);
      this.ramp(T, to, c + THROAT[1], c + THROAT[0]);
      T.state = 'shunt'; T.shunt = T.at; T.mark = c - STOP; T.end = 0;
    }

    // Choose a speed.
    const stop = this.nextStop(T), lim = this.limit(T);
    let why = '';
    if (T.you) {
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
    const cost = T.v * dt / 1000 * TYPES[T.type].km; st.cash -= cost; st.stats.run += cost;
    if (DIR[T.path.at(-1).t] === T.dir) {
      let sig = SIGNALS[T.path.at(-1).t].find(s => (s.at - before) * T.dir > 0 && (T.s - s.at) * T.dir >= 0);
      // Coming out of the siding the train is already past the home signal.
      if (sig) this.pass(T, sig);
    }
    this.freeLocks(T);
    const tail = this.tail(T);
    while (T.path.length > 1 && (T.path[1].from - tail) * T.dir < 0 && T.ramps.length && (T.ramps[0].b - tail) * T.dir < 0) { T.path.shift(); T.ramps.shift(); }
    if (T.path[0].t !== 'C') for (const k in st.siding) if (st.siding[k] === T.id && !T.turning && T.state !== 'sidingOut') delete st.siding[k];
    if (T.road && T.state === 'run' && (T.at === 0 || T.at === LAST)) { const c = STATIONS[T.at].s; if ((tail - c) * T.dir > THROAT[0]) { delete st.roads[T.at][T.road]; T.road = null; } }

    if (T.you) this.hazards(T);
    if (!st.trains.includes(T)) return;
    if (!stop) return;
    const d = (stop.i === T.shunt && T.state === 'shunt' ? (T.mark - T.s) : (STATIONS[stop.i].s + T.dir * STOP - T.s)) * T.dir;
    if (T.you) {
      if (d < -14) { this.emit('overshoot', { id: T.id, i: stop.i }); T.at = stop.i; st.rep -= 0.2; T.miss = (T.miss || 0) + 1; return; }
      if (T.v === 0 && d < 14 && T.notch <= 0) { T.acc = Math.abs(d); this.emit('stopped', { id: T.id, i: stop.i, d }); this.arrive(T, stop.i); }
    } else if (T.v < 0.3 && d < 1.2) { T.v = 0; this.arrive(T, stop.i); }
  }
  canStart(T) { const s = this.nextSignal(T); if (T.at === 0 || T.at === LAST) return this.startTerminal(T); return !s || (s.at - T.s) * T.dir > 60 || this.clear(T, s, true); }
  // Leaving a terminus: the throat and the first block must be free.
  startTerminal(T) {
    const i = T.at, c = STATIONS[i].s, to = trackFor(T.dir, T.pair), key = i + 'E' + T.pair, sig = SIGNALS[to][0];
    if (T.gone) return true;
    if (this.isManual(sig) && !this.sigState(sig.id).p) return false;
    if (!this.lockFree(key, ['x'], T.id) || this.flooded(sig) || this.busy(to, sig.at, sig.end, T.id)) return false;
    const S = this.sigState(sig.id); if (S.c && S.c !== T.id && this.train(S.c)) return false;
    this.lock(key, ['x'], T, c + T.dir * THROAT[1]); S.c = T.id; S.to = to;
    return true;
  }
  leave(T) {
    const i = T.at;
    if (i === 0 || i === LAST) {
      const to = trackFor(T.dir, T.pair), c = STATIONS[i].s, t = T.path.at(-1).t;
      if (T.you) this.startTerminal(T);
      if (t !== to) this.ramp(T, to, c + T.dir * THROAT[0], c + T.dir * THROAT[1]);
      if (t !== to && !(this.sigState(SIGNALS[to][0].id).c === T.id)) { /* passing it will count as a red signal */ }
      const s = this.svc(T.svc); if (s && s.claim === T.id) { s.claim = 0; s.due = this.st.t + (this.isPeak() ? s.peak : s.off) * 60; }
    }
    if (T.end !== i) this.board(T, i);
    T.state = 'run'; T.hold = 0; this.emit('depart', { id: T.id, i });
  }
  arrive(T, i) {
    const st = this.st;
    if (T.state === 'shunt' && T.path.at(-1).t === 'C') { T.state = 'sidingIn'; T.dwell = 45; T.red = 0; return; }
    const started = T.state === 'shunt';
    T.at = i; T.red = 0; T.state = 'dwell'; T.shunt = null;
    if (started) { T.dwell = this.exchange(T, i); this.plan(T); this.emit('arrive', { id: T.id, i }); return; }
    const late = this.lateness(T, i); T.late = Math.max(0, late);
    st.stats.arrived++; if (late < 180) st.stats.ontime++; else st.rep -= 0.004;
    T.dwell = this.exchange(T, i); this.emit('arrive', { id: T.id, i, end: i === T.end });
    if (i === T.end) { T.state = i === 0 || i === LAST ? 'layover' : 'unload'; if (T.you) { this.emit('trip', { id: T.id, i }); } }
  }
  turnBack(T) {
    const st = this.st, s = this.svc(T.svc), f = st.fleet.find(x => x.id === T.id);
    if (T.at === 0) {
      const claimed = s && s.claim && s.claim !== T.id;
      if (!s || !f || f.svc !== s.id || st.t >= LAST_TRAIN || claimed || s.due > st.t + 150) { this.remove(T, 'C'); return; }
      s.claim = T.id; T.dwell = Math.max(25, s.due - st.t); T.end = s.turn;
    } else { T.dwell = 40; T.end = 0; }
    this.reverse(T); T.state = 'dwell'; T.pair = pairOf(T.path[0].t); if (s && T.at === 0) { T.kind = s.kind; }
    T.dwell = Math.max(T.dwell, this.exchangeStart(T)); this.plan(T);
  }
  exchangeStart(T) { const n = this.board(T, T.at); return clamp(20 + n / 50, 20, 90); }

  // Things that can go wrong when a person is driving.
  hazards(T) {
    const x = this.lat(T, T.s);
    for (const O of this.st.trains) {
      if (O === T) continue;
      const a = this.tail(O), lo = Math.min(a, O.s), hi = Math.max(a, O.s);
      if (T.s > lo && T.s < hi && Math.abs(this.lat(O, T.s) - x) < 3) { this.emit('crash', { id: T.id, other: O.id, v: T.v }); this.st.rep = Math.max(0, this.st.rep - 12); this.st.cash -= 2e6; this.st.stats.other -= 2e6; this.remove(O, 'C'); this.remove(T, 'C'); return; }
    }
    const end = T.dir > 0 ? STATIONS[LAST].s + PLAT + 4 : STATIONS[0].s - PLAT - 4;
    if ((T.s - end) * T.dir > 0 && T.at !== (T.dir > 0 ? LAST : 0)) { this.emit('crash', { id: T.id, other: 0, v: T.v }); this.st.cash -= 1e6; this.st.stats.other -= 1e6; this.remove(T, 'C'); }
  }

  // -------------------------------------------------------------- the clock
  tick(dt) {
    const st = this.st; if (st.ended) return;
    for (; dt > 0; dt -= 0.5) {
      const h = Math.min(0.5, dt); st.t += h;
      this.cache = new Map(st.trains.map(T => [T.id, this.pieces(T)]));
      for (const T of [...st.trains]) { this.step(T, h); if (st.trains.includes(T)) this.cache.set(T.id, this.pieces(T)); else this.cache.delete(T.id); }
      this.slow = (this.slow || 0) + h;
      if (this.slow >= 5) { this.demand(this.slow); this.water(this.slow); this.dispatch(); this.slow = 0; }
      if (st.t > DAY_END) { this.endDay(); return; }
    }
  }
  water(dt) {
    const r = this.rain, h = this.st.t / 3600, tide = 1 + 0.35 * Math.sin((h + this.st.day * 0.8) / 12.4 * 2 * Math.PI);
    this.st.low.forEach((z, k) => {
      z.depth = clamp(z.depth + (Math.max(0, r - 0.35) * 40 * tide * (k === 1 ? 1.15 : k === 0 ? 0.9 : 1) - 8 - z.pumps * 5) * dt / 3600 * 2.2, 0, 48);
      const s = z.depth > 20 ? 2 : z.depth > 5 ? 1 : 0;
      if (s !== z.state) { this.emit('flood', { k, s, up: s > z.state }); z.state = s; }
    });
  }
  endDay() {
    const st = this.st, S = st.stats; st.ended = true;
    S.upkeep = st.fleet.reduce((a, f) => a + TYPES[f.type].day, 0) + N * 30000; st.cash -= S.upkeep;
    S.profit = S.fares + S.other - S.run - S.upkeep;
    S.punct = S.arrived ? S.ontime / S.arrived : 1;
    S.score = Math.max(0, Math.round(S.carried / 100 * (0.5 + S.punct / 2) + S.profit / 2000 - S.lost / 200));
    S.record = S.score > st.best; st.best = Math.max(st.best, S.score);
    st.history.push({ day: st.day, score: S.score, carried: Math.round(S.carried), punct: S.punct, profit: Math.round(S.profit) });
    this.emit('dayend');
  }
  nextDay() { this.st.day++; this.startDay(); }

  // -------------------------------------------------------------- orders from the player
  spend(n) { if (this.st.cash < n) return false; this.st.cash -= n; return true; }
  // Trains a service needs to keep its rush-hour interval.
  needs(s) { let n = 0; for (let i = 1; i <= s.turn; i++) if (s.kind === 'S' || STATIONS[i].fast || i === s.turn) n++; return Math.ceil((2 * (runTime(0, s.turn, s.kind) + n * 45) + 420) / (s.peak * 60)); }
  buy(type, svc) { if (!this.spend(TYPES[type].price)) return false; this.addTrain(type, svc); return true; }
  upgrade(i, what) { if (this.st.up[i][what] || !this.spend(UPGRADES[what])) return false; this.st.up[i][what] = 1; return true; }
  pump(k) { if (this.st.low[k].pumps >= 2 || !this.spend(PUMP)) return false; this.st.low[k].pumps++; return true; }
  // Change a train to the other pair of tracks at its next crossover.
  order(T) { T.pair = T.pair === 'S' ? 'F' : 'S'; T.order = T.pair; }
  divert(k, pair) {
    const z = LOW[k];
    for (const [key] of [[z.from + 'N'], [z.to + 'S']]) if (pair) this.st.divert[key] = pair; else delete this.st.divert[key];
  }
  setPoints(key, v) {
    const L = this.st.locks[key]; if (L && Object.keys(L).length) return false;
    if (v) this.st.points[key] = v; else delete this.st.points[key]; return true;
  }
  pull(id) { const S = this.sigState(id); if (S.c && this.train(S.c)) return false; S.p = S.p ? 0 : 1; return true; }
}
Sim.prototype.cache = new Map();
