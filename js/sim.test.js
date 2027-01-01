// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, upgrade, eventOn } from './game.js';
import { LESSONS, lesson, CHALLENGES } from './school.js';
import { merge } from './scores.js';
import { pack, unpack } from './net.js';
import { LINE_IDS } from './line.js';

Math.random = (a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(7); // the same luck on every run
const make = (id = 'W', o = {}) => { const g = new Game(null, { line: id }); g.co.calm = !o.trouble; if (o.day) { g.co.day = o.day; g.co.ev = eventOn(o.day); g.sim.startDay(); } return g.sim; };

const until = (g, h) => { while (g.st.t < h * 3600 && !g.st.ended) g.tick(1); };
const overlap = g => { for (const A of g.st.trains) for (const B of g.st.trains) if (A.id < B.id) for (const a of g.pieces(A)) for (const b of g.pieces(B)) if (a[0] === b[0] && a[0][0] !== 'C' && a[1] < b[2] - 1 && b[1] < a[2] - 1) return `${A.id} ${B.id}`; };
// A careful driver for the train the player is in.
function drive(g, T, obey = true) {
  const s = g.nextStop(T), sig = g.nextSignal(T), lim = g.limit(T) - 1;
  let room = s ? s.d : 1e9;
  if (obey && sig && !g.clear(T, sig, false)) room = Math.min(room, (sig.at - T.s) * T.dir - 15);
  const swing = T.ramps.length || T.pair !== T.path.at(-1).t[1] ? 12 : 99, want = Math.min(lim, swing, Math.sqrt(1.1 * Math.max(0, room)));
  T.notch = room < 2 ? -4 : T.v > want + 0.5 ? -4 : T.v < want - 0.3 ? 4 : 0;
}

for (const id of LINE_IDS) test(`line ${id}: a whole day with no two trains on the same piece of track`, () => {
  const g = make(id); while (!g.st.ended) { g.tick(15); assert.equal(overlap(g), undefined); }
  assert.ok(g.st.stats.carried > 200000, String(g.st.stats.carried)); assert.ok(g.st.trains.every(t => (t.red || 0) < 2400), 'no train is stuck');
});

test('a Sunday with a mega block and breakdowns still has no overlaps, and every fault is cleared', () => {
  const g = make('C', { day: 7, trouble: true }), co = g.co; let blocked = false, n = 0;
  while (!g.st.ended) { const h = g.st.t / 3600; g.tick(15); if (h < 11 && g.st.t >= 39600) { g.megaBlock(true); blocked = true; } if (blocked && g.st.t >= 54000) { g.megaBlock(false); blocked = false; } assert.equal(overlap(g), undefined); for (const e of g.events.splice(0)) if (e.type === 'incident') n++; }
  assert.equal(co.ev, 'sunday'); assert.ok(n > 0); assert.ok(g.st.inc.every(c => c.until > g.st.t - 10));
});

test('a game can be saved and loaded in the middle of a day', () => {
  const a = new Game(); a.co.calm = true; until(a.sim, 7); const b = new Game(JSON.parse(JSON.stringify(a.save()))); a.sim.slow = b.sim.slow = 0; until(a.sim, 7.5); until(b.sim, 7.5);
  assert.equal(JSON.stringify(a.sim.st), JSON.stringify(b.sim.st));
});

test('a save from the first version opens with its money and upgrades', () => {
  const g = upgrade({ v: 1, day: 4, cash: 5e7, rep: 61, up: [{}, { wide: 1 }], low: [{ pumps: 1 }], fleet: [] }); assert.equal(g.co.day, 4); assert.equal(g.co.cash, 5e7); assert.equal(g.lines.W.st.up[1].wide, 1); assert.equal(g.lines.W.st.low[0].pumps, 1);
});

test('a train can be moved between the slow and fast tracks', () => {
  const g = make(); until(g, 6); const T = g.st.trains.find(t => t.pair === 'S' && t.state === 'run' && t.dir > 0 && t.at < 7 && t.end > 14); g.order(T);
  for (let i = 0; i < 3000 && !T.path.some(p => p.t === 'DF'); i++) g.tick(1); assert.ok(T.path.some(p => p.t === 'DF'));
});

test('a signal worked by hand holds trains until it is pulled', () => {
  const g = make(); g.st.manual[5] = true; until(g, 5.5); const home = g.L.signals.DS.find(s => s.i === 5 && s.kind === 'home');
  assert.ok(g.st.trains.every(t => !(t.dir > 0 && t.path[0].t === 'DS' && t.s > home.at && t.at < 5))); assert.ok(g.st.trains.some(t => t.sigId === home.id && t.red > 60));
  g.pull(home.id); g.tick(60); assert.ok(g.st.trains.some(t => t.s > home.at && t.dir > 0 && t.at <= 5));
});

test('a diverted stretch moves slow trains to the fast tracks and back', () => {
  const g = make(); until(g, 6); g.divert(1, 'F'); until(g, 7.5);
  for (let i = 0; i < 1200; i++) { g.tick(1); for (const T of g.st.trains) if (T.pair === 'S') for (const p of g.pieces(T)) if (p[0][1] === 'S') assert.ok(!(p[1] > g.L.st[9].s && p[2] < g.L.st[10].s)); }
});

test('a person who obeys the signals can drive to the end of the line', () => {
  const g = make('G'); until(g, 5); let T; while (!(T = g.st.trains.find(t => t.dir > 0 && t.state === 'dwell'))) g.tick(1); const seen = []; T.you = 1;
  for (let i = 0; i < 60000 && !seen.includes('trip'); i++) { drive(g, T); g.tick(0.25); g.events.splice(0).forEach(e => e.id === T.id && seen.push(e.type)); }
  assert.ok(seen.includes('trip')); assert.ok(!seen.includes('spad')); assert.ok(!seen.includes('overshoot'));
});

test('ignoring a red signal gives a warning and then a crash', () => {
  const g = make(); until(g, 8.5); const T = g.st.trains.find(t => t.dir > 0 && t.state === 'run' && t.kind !== 'X' && !t.ramps.length && g.st.trains.some(o => o !== t && o.dir > 0 && o.path[0].t === t.path[0].t && o.s > t.s && o.s - t.s < 2600)), seen = []; T.you = 1;
  for (let i = 0; i < 6000 && !seen.includes('crash') && !seen.includes('derail'); i++) { T.notch = 4; g.tick(0.25); g.events.splice(0).forEach(e => e.id === T.id && seen.push(e.type)); }
  assert.ok(seen.indexOf('spad') >= 0 && seen.indexOf('spad') < seen.indexOf('crash'), seen.join());
});

test('moving the track under a train derails it, and a repair clears the line', () => {
  const g = make(); until(g, 7); g.divert(1, 'F'); let T;
  for (let i = 0; i < 6000 && !T; i++) { g.tick(1); T = g.st.trains.find(t => !t.you && t.ramps.some(q => Math.abs(q.b - g.L.st[8].s) < 320 && (t.s - q.a) * t.dir > 20 && (g.tail(t) - q.b) * t.dir < 0) && t.dir > 0 && t.path.length > 1); }
  assert.ok(T); g.force('8N', 'SF'); assert.equal(T.state, 'derailed'); const c = g.st.inc.find(c => c.kind === 'derail'); g.fix(c.id, true); assert.ok(!g.train(T.id)); assert.equal(g.st.inc.length, 0);
});

test('a guard opens the doors on the platform side, shuts them, and rings before the train leaves', () => {
  const g = make(); until(g, 6.5); const T = g.st.trains.find(t => t.state === 'run' && t.kind === 'S' && t.end - t.at > 5 && t.dir > 0); T.guard = 1;
  while (T.state === 'run') g.tick(1); g.tick(120); assert.equal(T.state, 'dwell'); assert.equal(g.guardDo(T, 'open', -g.side(T)), 'wrongside'); assert.equal(g.guardDo(T, 'open', g.side(T)), 'opened'); assert.equal(g.guardDo(T, 'bell'), 'doorsfirst');
  while (T.dwell > 0) g.tick(1); assert.equal(g.guardDo(T, 'close'), 'closed'); g.tick(60); assert.equal(T.state, 'dwell'); assert.equal(g.guardDo(T, 'bell'), 'bell'); g.tick(240); assert.equal(T.guard, 1);
});

test('people on the track leave when the horn sounds, and stop the trip when it does not', () => {
  for (const horn of [true, false]) { const L = lesson(6), g = L.g.sim, T = L.T; T.you = 1; let r = ''; for (let i = 0; i < 4000 && !r; i++) { drive(g, T); if (horn && L.d.s && Math.abs(L.d.s - T.s) < 400) g.shoo(T.s, T.dir); g.tick(0.25); for (const e of g.events.splice(0)) L.l.on(e, L.d); r = L.l.watch(T, L.d, g, 0.25) || ''; } assert.equal(r, horn ? 'pass' : 'f_hit'); }
});

test('every school lesson can be passed by careful driving', () => {
  LESSONS.forEach((l, k) => { const L = lesson(k), g = L.g.sim, T = L.T; assert.ok(T, l.id); T.you = 1; let r = '', brake = false;
    for (let i = 0; i < 9000 && !r; i++) { drive(g, T); if (l.id === 'start') { brake ||= T.v > 13; T.notch = brake ? -4 : 4; } if (L.d.s) g.shoo(T.s, T.dir, 400); g.tick(0.25); for (const e of g.events.splice(0)) if (e.id === T.id) l.on?.(e, L.d); r = l.watch(T, L.d, g, 0.25) || ''; }
    assert.equal(r, 'pass', l.id); });
});

test('challenges start undecided', () => { for (const c of CHALLENGES) { const g = c.make(); assert.equal(c.check(g), '', c.id); assert.ok(c.bar(g) >= 0 && c.bar(g) <= 1); } });

test('the end of the day adds up all four lines and the career moves on', () => {
  const g = new Game(); g.co.calm = true; for (const s of g.all()) { s.st.stats.carried = 60000; s.endDay(); } const r = g.report(); assert.equal(r.carried, 240000); g.count('stops'); assert.equal(g.promote().id, 'master'); g.nextDay(); assert.equal(g.co.day, 2); assert.equal(g.st.ended, false);
});

test('the line can be sent to a second player', () => {
  const a = make(); until(a, 7); const b = make(); unpack(b, pack(a), 0, 0); assert.equal(b.st.trains.length, a.st.trains.length); assert.ok(Math.abs(b.waiting(8) - a.waiting(8)) < 3); b.tick(5); const T = b.st.trains[0]; assert.ok(a.train(T.id));
});

test('the leaderboard shows the highest score first and each score once', () => { const A = { name: 'Asha', score: 9 }, B = { name: 'Ravi', score: 20 }, C = { name: 'asha', score: 5 }; assert.deepEqual(merge([A], [B, C]), [{ ...B, own: 1 }, A]); });
