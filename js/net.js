// Two players over the internet: one runs the control room, the other drives.
// With the online server set in config.js, a room there passes the messages. Without it, PeerJS introduces the browsers and they talk directly.
import { SERVER } from './config.js';
const PREFIX = 'mumbai-local-tycoon-';
let peer, conn, ws;
const load = () => self.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
const options = () => self.PEER_OPTIONS || {}; // the tests point this at their own server
function wire(c, on) { conn = c; c.on('open', () => on.open()); c.on('data', m => on.data(m)); c.on('close', () => on.close()); c.on('error', () => on.close()); }
// Joins a room on the online server.
function room(code, role, on) {
  const w = ws = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/room/${code}?role=${role}`); let ready = false;
  w.onmessage = e => { if (w !== ws) return; const m = JSON.parse(e.data); if (m.k === 'ready') { ready = true; if (role === 'host') on.code(code); else on.open(); } else if (m.k === 'joined') on.open(); else if (m.k === 'left') on.close(); else on.data(m); };
  w.onclose = () => { if (w !== ws) return; ws = null; if (ready && role === 'guest') on.close(); else on.error('closed'); };
}
export async function host(on) {
  const code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join(''); if (SERVER) { leave(); room(code, 'host', on); return; }
  await load(); leave(); peer = new Peer(PREFIX + code, options()); peer.on('open', () => on.code(code)); peer.on('error', e => on.error(e.type)); peer.on('connection', c => { if (conn?.open) { c.close(); return; } wire(c, on); });
}
export async function join(code, on) {
  code = code.trim().toUpperCase(); if (SERVER) { leave(); if (/^[A-Z]{5}$/.test(code)) room(code, 'guest', on); else on.error('code'); return; }
  await load(); leave(); peer = new Peer(options()); peer.on('open', () => wire(peer.connect(PREFIX + code, { reliable: true }), on)); peer.on('error', e => on.error(e.type));
}
export const send = m => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else if (conn?.open) conn.send(m); };
export function leave() { const p = peer, w = ws; conn = null; peer = null; ws = null; p?.destroy(); w?.close(); }
// The state of the line, small enough to send every second. Passenger tables become one number each way.
export function pack(sim) { const st = sim.st; return JSON.stringify({ ...st, wait: null, age: null, fleet: [], services: [], rainPlan: st.rainPlan, w: sim.L.st.map(s => [sim.waiting(s.i, -1) | 0, sim.waiting(s.i, 1) | 0]), trains: st.trains.map(t => ({ ...t, load: 0 })) }, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v); }
export function unpack(sim, text, mine, notch) {
  const st = JSON.parse(text), n = sim.L.n; st.wait = st.w.map(([a, b], i) => { const r = new Array(n).fill(0); if (i) r[i - 1] = a; if (i < n - 1) r[i + 1] = b; return r; }); st.age = st.w.map(() => [0, 0]); for (const t of st.trains) t.load = new Array(n).fill(0);
  const N = st.trains.find(t => t.id === mine), O = sim.st.trains.find(t => t.id === mine); if (N && O && N.state === O.state && N.dir === O.dir && Math.abs(N.s - O.s) < 12) { N.s = O.s + (N.s - O.s) * 0.25; N.v = O.v + (N.v - O.v) * 0.3; } if (N) N.notch = notch; sim.st = st; sim.cache = new Map(st.trains.map(t => [t.id, sim.pieces(t)]));
}
