// Run with: node --test js/sim.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, SIGNALS } from './sim.js';
import { STATIONS, LAST } from './line.js';

const until = (g, h) => { while (g.st.t < h * 3600 && !g.st.ended) g.tick(1); };
const overlap = g => { for (const A of g.st.trains) for (const B of g.st.trains) if (A.id < B.id) for (const a of g.pieces(A)) for (const b of g.pieces(B)) if (a[0] === b[0] && a[0] !== 'C' && a[1] < b[2] - 1 && b[1] < a[2] - 1) return `${A.id} ${B.id}`; };
// A careful driver for the train the player is in.
function drive(g, T, obey = true) {
  const s = g.nextStop(T), sig = g.nextSignal(T), lim = g.limit(T) - 1;
  let room = s ? s.d : 1e9;
  if (obey && sig && !g.clear(T, sig, false)) room = Math.min(room, (sig.at - T.s) * T.dir - 15);
  const want = Math.min(lim, Math.sqrt(1.1 * Math.max(0, room)));
  T.notch = room < 2 ? -4 : T.v > want + 0.5 ? -4 : T.v < want - 0.3 ? 4 : 0;
}

test('a whole day runs with no two trains on the same piece of track', () => {
  const g = new Sim();
  while (!g.st.ended) { g.tick(10); assert.equal(overlap(g), undefined); }
  assert.ok(g.st.stats.carried > 300000);
  assert.ok(g.st.trains.every(t => (t.red || 0) < 1800), 'no train is stuck');
});

test('a game can be saved and loaded in the middle of a day', () => {
  const a = new Sim(); until(a, 8);
  const b = new Sim(JSON.parse(JSON.stringify(a.st)));
  a.slow = b.slow = 0; until(a, 9); until(b, 9);
  assert.equal(JSON.stringify(a.st), JSON.stringify(b.st));
});

test('a train can be moved between the slow and fast tracks', () => {
  const g = new Sim(); until(g, 6);
  const T = g.st.trains.find(t => t.pair === 'S' && t.state === 'run' && t.dir > 0 && t.at < 7 && t.end === LAST);
  g.order(T); for (let i = 0; i < 3000 && !T.path.some(p => p.t === 'DF'); i++) g.tick(1);
  assert.ok(T.path.some(p => p.t === 'DF'));
});

test('a signal worked by hand holds trains until it is pulled', () => {
  const g = new Sim(); g.st.manual[5] = true; until(g, 5.5);
  const home = SIGNALS.DS.find(s => s.i === 5 && s.kind === 'home');
  assert.ok(g.st.trains.every(t => !(t.dir > 0 && t.path[0].t === 'DS' && t.s > home.at && t.at < 5)));
  assert.ok(g.st.trains.some(t => t.sigId === home.id && t.red > 60));
  g.pull(home.id); g.tick(60);
  assert.ok(g.st.trains.some(t => t.s > home.at && t.dir > 0 && t.at <= 5));
});

test('a diverted stretch moves slow trains to the fast tracks and back', () => {
  const g = new Sim(); until(g, 6); g.divert(1, 'F'); until(g, 7.5);
  for (let i = 0; i < 1200; i++) { g.tick(1); for (const T of g.st.trains) if (T.pair === 'S') for (const p of g.pieces(T)) if (p[0][1] === 'S') assert.ok(!(p[1] > STATIONS[9].s && p[2] < STATIONS[10].s)); }
});

test('a person who obeys the signals can drive to the end of the line', () => {
  const g = new Sim(); until(g, 5);
  const T = g.st.trains.find(t => t.at === 0 && t.state === 'dwell') || g.st.trains.find(t => t.dir > 0 && t.state === 'dwell'), seen = [];
  T.you = 1;
  for (let i = 0; i < 40000 && !seen.includes('trip'); i++) { drive(g, T); g.tick(0.25); g.events.splice(0).forEach(e => seen.push(e.type)); }
  assert.ok(seen.includes('trip')); assert.ok(!seen.includes('spad')); assert.ok(!seen.includes('overshoot'));
});

test('ignoring a red signal gives a warning and then a crash', () => {
  const g = new Sim(); until(g, 8.5);
  const T = g.st.trains.find(t => t.dir > 0 && t.state === 'run' && g.st.trains.some(o => o !== t && o.dir > 0 && o.path[0].t === t.path[0].t && o.s > t.s && o.s - t.s < 2600)), seen = [];
  T.you = 1;
  for (let i = 0; i < 6000 && !seen.includes('crash'); i++) { T.notch = 4; g.tick(0.25); g.events.splice(0).forEach(e => seen.push(e.type)); }
  assert.ok(seen.indexOf('spad') >= 0 && seen.indexOf('spad') < seen.indexOf('crash'));
});
