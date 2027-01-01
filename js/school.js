// The train school's lessons and tests, and the challenges. Both run in a practice game that is never saved over yours.
import { Game } from './game.js';

const calm = (h, rain = 0, line = 'W') => { const g = new Game(null, { line }); g.co.calm = true; g.only = line; g.co.ev = ''; const s = g.sim; s.st.rainPlan = s.st.rainPlan.map(() => 0); while (s.st.t < h * 3600) s.tick(10); s.st.rainPlan = s.st.rainPlan.map(() => rain); s.st.walk = []; s.events = []; return g; };
// A train standing at a platform with a clear run in front of it.
function ready(g, ok) {
  const s = g.sim, free = T => s.st.trains.every(O => O === T || O.dir !== T.dir || O.path.at(-1).t !== T.path.at(-1).t || (O.s - T.s) * T.dir < 0 || (O.s - T.s) * T.dir > 3200);
  for (let k = 0; k < 4000; k++) { const T = s.st.trains.find(T => T.state === 'dwell' && T.kind !== 'X' && T.dwell > 3 && Math.abs(T.end - T.at) > 4 && ok(T, s) && free(T)); if (T) { T.dwell = 3; s.events = []; return T; } s.tick(2); } return null;
}
const mid = T => T.at > 4 && T.at < 15 && T.pair === 'S';
// Each lesson: where to start, and what to watch. watch returns 'pass', or the reason for failing. d holds the lesson's own notes.
export const LESSONS = [
  { id: 'start', make: () => calm(5.5), pick: mid, watch: (T, d) => { d.top = Math.max(d.top || 0, T.v); return d.top > 11 && T.v === 0 ? 'pass' : d.top > 24 ? 'f_fast' : ''; } },
  { id: 'mark', make: () => calm(5.5), pick: mid, on: (e, d) => { if (e.type === 'stopped') d.r = Math.abs(e.d) <= 3 ? 'pass' : 'f_mark'; if (e.type === 'overshoot') d.r = 'f_over'; }, watch: (T, d) => d.r },
  { id: 'speed', make: () => calm(5.5), pick: mid, on: (e, d) => { if (e.type === 'stopped') d.n = (d.n || 0) + 1; if (e.type === 'overshoot') d.r = 'f_over'; }, watch: (T, d) => d.r || (T.fast > 3 ? 'f_fast' : d.n > 1 ? 'pass' : '') },
  { id: 'signal', make: () => calm(5.5), pick: mid, go: (T, s, d) => { const i = T.at + T.dir, h = s.L.signals[T.path[0].t].find(x => x.i === i && x.kind === 'home'); s.st.manual[i] = 1; d.h = h; }, on: (e, d) => { if (e.type === 'spad') d.r = 'f_red'; if (e.type === 'stopped') d.r = d.open ? 'pass' : 'f_red'; }, watch: (T, d, s, dt) => { const m = (d.h.at - T.s) * T.dir; if (!d.open && T.v === 0 && m > 0 && m < 150 && T.state === 'run') { d.w = (d.w || 0) + dt; if (d.w > 5) { s.pull(d.h.id); delete s.st.manual[d.h.i]; d.open = 1; } } return d.r; } },
  { id: 'points', make: () => calm(5.5), pick: (T, s) => s.L.st[T.at].cross && T.at > 0 && T.at < 15 && T.pair === 'S' && T.dir > 0, go: (T, s) => { s.order(T); }, on: (e, d) => { if (e.type === 'derail') d.r = 'f_derail'; if (e.type === 'switch') d.on = 1; if (e.type === 'spad') d.r = 'f_red'; }, watch: (T, d) => d.r || (T.fast > 2 ? 'f_fast' : d.on && !T.ramps.length ? 'pass' : '') },
  { id: 'rain', make: () => calm(5.5, 1), pick: mid, on: (e, d) => { if (e.type === 'stopped') { d.n = (d.n || 0) + 1; if (Math.abs(e.d) > 6) d.r = 'f_mark'; } if (e.type === 'overshoot') d.r = 'f_over'; if (e.type === 'spad') d.r = 'f_red'; }, watch: (T, d) => d.r || (T.fast > 3 ? 'f_fast' : d.n > 1 ? 'pass' : '') },
  { id: 'horn', make: () => calm(5.5), pick: T => mid(T) && T.at !== 10 && T.at !== 11, go: (T, s, d) => { const n = s.nextStop(T); d.w = s.stray(T.s + T.dir * Math.min(n.d - 120, 620), T.path[0].t, 'people'); if (d.w) { d.w.until = 1e9; d.s = d.w.s; } }, on: (e, d) => { if (e.type === 'hit') d.r = 'f_hit'; }, watch: (T, d) => d.r || ((T.s - d.s) * T.dir > 30 ? 'pass' : '') },
  { id: 'exam', make: () => calm(7.5, 0.35), pick: T => T.at > 2 && T.at < 13 && T.kind === 'S', on: (e, d) => { if (e.type === 'stopped') { d.n = (d.n || 0) + 1; if (Math.abs(e.d) > 5) d.r = 'f_mark'; } if (e.type === 'overshoot') d.r = 'f_over'; if (e.type === 'spad') d.r = 'f_red'; if (e.type === 'hit') d.r = 'f_hit'; }, watch: (T, d) => d.r || (T.fast > 5 ? 'f_fast' : d.n > 3 ? 'pass' : '') },
];
export function lesson(k) { const l = LESSONS[k], g = l.make(), T = ready(g, l.pick), d = {}; if (!T) return null; l.go?.(T, g.sim, d); return { k, l, g, T, d }; }

const at = (g, h) => { while (g.st.t < h * 3600) g.tick(10); for (const s of g.all()) s.events = []; return g; };
const fresh = (ev = '', day = 1) => { const g = new Game(null, { line: 'W' }); g.co.day = day; g.co.ev = ev; for (const s of g.all()) s.startDay(); return g; };
export const CHALLENGES = [
  // Dadar starts packed, and most of the trains have been sent to the sidings. Bring the number waiting right down by ten.
  { id: 'dadar', make: () => { const g = fresh(), s = g.sim; s.st.fleet.forEach((f, k) => { if (k % 5 > 1) f.svc = 0; }); return at(g, 7.5); }, bar: g => Math.min(1, g.sim.st.stats.carried / 2e5), check: g => g.sim.st.stats.carried > 2e5 && g.sim.waiting(8) < 2500 ? 'won' : g.st.t < 36000 ? '' : 'lost' },
  // 1 July: hours of very heavy rain at a high tide.
  { id: 'july', make: () => { const g = fresh(); for (const s of g.all()) s.st.rainPlan = s.st.rainPlan.map((x, k) => k > 2 && k < 7 ? 0.95 : k > 12 && k < 15 ? 0.85 : 0.2); return at(g, 6); }, bar: g => Math.min(1, g.sim.st.rep / 29), check: g => g.ended ? g.sim.st.rep >= 29 ? 'won' : 'lost' : '' },
  { id: 'match', make: () => at(fresh('match', 3), 17), bar: g => g.st.t < 68400 ? 0 : Math.min(1, 2500 / Math.max(1, g.sim.waiting(0) + g.sim.waiting(1))), check: g => g.st.t > 75600 ? 'lost' : g.st.t > 70200 && g.sim.waiting(0) + g.sim.waiting(1) < 2500 ? 'won' : '' },
  // Four things break at once in the rush.
  { id: 'trouble', make: () => { const g = at(fresh(), 8.5), s = g.sim; g.co.calm = true; for (const k of ['signal', 'points', 'wire', 'train']) { const c = s.breakdown(k); if (c) c.until = s.st.t + 7200; } return g; }, bar: g => Math.max(0, 1 - g.sim.st.inc.length / 4), check: g => !g.sim.st.inc.length ? g.st.t < 37800 ? 'won' : 'lost' : g.st.t > 37800 ? 'lost' : '' },
  { id: 'week', week: 7, make: () => at(fresh(), 6), bar: g => (g.co.day - 1 + (g.ended ? 1 : 0)) / 7, check: g => g.co.cash < 0 || g.sim.st.rep < 15 ? 'lost' : g.ended && g.co.day >= 7 ? g.sim.st.rep >= 40 ? 'won' : 'lost' : '' },
];
