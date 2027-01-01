// The company: four lines that share one purse, the calendar of events, the career, badges and saving.
import { Sim, DAY_START } from './sim.js';
import { LINE_IDS, LINES } from './line.js';

// What is special about each day. The list starts again after day 14.
const CALENDAR = { 3: 'match', 5: 'ganpati', 7: 'sunday', 9: 'fog', 10: 'newyear', 12: 'match', 14: 'sunday' };
export const eventOn = day => CALENDAR[(day - 1) % 14 + 1] || '';

// The career: each rank is earned with two or three results, counted over the whole game.
export const RANKS = [
  { id: 'master', need: { carried: 2e5, stops: 1 }, prize: 1e6 },
  { id: 'controller', need: { carried: 2e6, school: 3, fixed: 1 }, prize: 3e6 },
  { id: 'motorman', need: { trips: 1, school: 6, shed: 1 }, prize: 4e6 },
  { id: 'manager', need: { carried: 1e7, challenges: 2, fixed: 5 }, prize: 8e6 },
  { id: 'chief', need: { carried: 4e7, days: 7, challenges: 4 }, prize: 2e7 },
];
export const BADGES = ['clean7', 'july', 'perfect', 'school', 'fixer', 'shed', 'tc', 'guard', 'dabba', 'night', 'lakh10', 'team'];

export class Game {
  constructor(saved, o = {}) {
    if (saved) { this.co = saved.co; this.lines = Object.fromEntries(LINE_IDS.map(k => [k, new Sim(k, this.co, saved.lines[k])])); } else {
      this.co = { v: 2, day: 1, diff: o.diff ?? 1, cash: [3.5e7, 2.4e7, 1.6e7][o.diff ?? 1], ev: eventOn(1), best: 0, history: [], tally: {}, rank: 0, badges: {}, clean: 0, medT: 0 };
      this.lines = Object.fromEntries(LINE_IDS.map(k => [k, new Sim(k, this.co)]));
    }
    this.cur = o.line || 'W';
  }
  get sim() { return this.lines[this.cur]; }
  get st() { return this.sim.st; }
  get ended() { return this.sim.st.ended; }
  all() { return Object.values(this.lines); }
  tick(dt) {
    const t0 = this.st.t; for (const g of this.only ? [this.sim] : this.all()) g.tick(dt); const t1 = this.st.t;
    if (this.co.ev === 'sunday') if (!this.only) for (const [h, on] of [[11, true], [15, false]]) if (t0 < h * 3600 && t1 >= h * 3600) for (const k of ['W', 'C']) { const r = this.lines[k].megaBlock(on); this.lines[k].emit('mega', { on, a: r[0], b: r[1] }); }
  }
  count(k, n = 1) { this.co.tally[k] = (this.co.tally[k] || 0) + n; }
  badge(k) { if (this.co.badges[k]) return false; this.co.badges[k] = this.co.day; return true; }
  // Returns the rank just earned, if any.
  promote() {
    const R = RANKS[this.co.rank], t = { ...this.co.tally, carried: (this.co.tally.carried || 0) + (this.ended ? 0 : this.all().reduce((a, g) => a + g.st.stats.carried, 0)) };
    if (!R || Object.entries(R.need).some(([k, n]) => (t[k] || 0) < n)) return null;
    this.co.rank++; this.co.cash += R.prize; return R;
  }
  progress(k) { return (this.co.tally[k] || 0) + (k === 'carried' && !this.ended ? this.all().reduce((a, g) => a + g.st.stats.carried, 0) : 0); }
  // The end of the day, added up over the four lines.
  report() {
    const sum = {}; for (const g of this.all()) for (const k in g.st.stats) sum[k] = (sum[k] || 0) + (g.st.stats[k] || 0);
    sum.punct = sum.arrived ? sum.ontime / sum.arrived : 1; sum.score = Math.max(0, sum.score); sum.record = sum.score > this.co.best; this.co.best = Math.max(this.co.best, sum.score);
    this.count('carried', sum.carried); this.count('days'); this.co.clean = sum.spad ? 0 : this.co.clean + 1; this.co.history.push({ day: this.co.day, score: sum.score, carried: Math.round(sum.carried) }); sum.lines = this.all().map(g => [g.L.id, g.st.stats]); return sum;
  }
  nextDay() { this.co.day++; this.co.ev = eventOn(this.co.day); for (const g of this.all()) g.startDay(); }
  save() { return { co: this.co, lines: Object.fromEntries(LINE_IDS.map(k => [k, this.lines[k].st])) }; }
  // Somebody falls ill on a train. The choices are its next stations, with the minutes to get there and from there to a hospital.
  sick() {
    const g = this.sim, list = g.st.trains.filter(t => t.state === 'run' && t.on > 200 && !t.you && !t.guard && !t.broken && Math.abs(t.end - t.at) > 4); if (!list.length) return null;
    const T = list[Math.random() * list.length | 0], out = []; let d = 0;
    for (let i = T.at + T.dir; i >= 0 && i < g.L.n && out.length < 3; i += T.dir) { if (!g.calls(T, i)) continue; const s = Math.abs(g.L.st[i].s - T.s); d = Math.max(1, Math.round(s / 1000 * (T.kind === 'S' ? 1.9 : 1.1))); out.push({ i, ride: d, road: 2 + Math.round(((i * 7 + 3) % 11) * 1.1) }); if (i === T.end) break; }
    return out.length > 1 ? { T: T.id, out } : null;
  }
}
// A game saved by the first version had one line. Its money, trains and upgrades carry on.
export function upgrade(old) {
  const g = new Game(), W = g.lines.W; g.co.day = old.day || 1; g.co.ev = eventOn(g.co.day); g.co.cash = Math.max(old.cash || 0, 1.5e7); W.st.rep = old.rep ?? 55;
  (old.up || []).forEach((u, i) => { W.st.up[i] = u; }); (old.low || []).forEach((z, i) => { W.st.low[i].pumps = z.pumps || 0; }); for (const f of (old.fleet || []).slice(18)) W.addTrain(f.type, 1);
  for (const s of g.all()) s.startDay(); return g;
}
