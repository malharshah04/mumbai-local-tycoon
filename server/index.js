// The online server: one shared leaderboard, and a room for each two-player game.
// It runs on Cloudflare's free plan. If a daily free limit is reached it stops answering until the next day, and never charges.
import { DurableObject } from 'cloudflare:workers';

const SITES = [/^https:\/\/malharshah04\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/]; // pages that may use this server
const TOP = 50, KEEP = 500, CODE = /^[A-HJ-NP-Z]{5}$/, BIGGEST = 200_000;

// Checks one score and returns it, or null.
export function clean(r) {
  if (!r || typeof r !== 'object' || typeof r.name !== 'string') return null;
  const name = [...r.name.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 24).join('').trim(), whole = (v, top) => Number.isSafeInteger(v) && v >= 0 && v <= top;
  if (!name || !whole(r.score, 1e6) || !r.score || !whole(r.days, 1e5) || !whole(r.carried, (r.days + 1) * 2e7)) return null;
  return { name, score: r.score, days: r.days, carried: r.carried };
}

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.last = new Map();
    this.sql.exec('CREATE TABLE IF NOT EXISTS scores (name TEXT PRIMARY KEY COLLATE NOCASE, score INTEGER, days INTEGER, carried INTEGER, date TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS best ON scores (score DESC)');
  }
  top() { return this.list ||= this.sql.exec('SELECT * FROM scores ORDER BY score DESC, date LIMIT ?', TOP).toArray(); }
  // Each name keeps its best score. One address can add a score every ten seconds; addresses are not saved.
  add(r, who) {
    const now = Date.now(); if (now - (this.last.get(who) || 0) < 10_000) return 429;
    if (this.last.size > 1000) this.last.clear(); this.last.set(who, now);
    this.sql.exec(`INSERT INTO scores VALUES (?, ?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET score = excluded.score, days = excluded.days, carried = excluded.carried, date = excluded.date WHERE excluded.score > score`, r.name, r.score, r.days, r.carried, new Date().toISOString().slice(0, 10));
    this.sql.exec('DELETE FROM scores WHERE name IN (SELECT name FROM scores ORDER BY score DESC LIMIT -1 OFFSET ?)', KEEP);
    this.list = null; return 201;
  }
}

// Passes messages between the control room and the driver. Nothing is stored.
export class Room extends DurableObject {
  fetch(req) {
    const role = new URL(req.url).searchParams.get('role'), there = r => this.ctx.getWebSockets(r).some(w => w.readyState === 1);
    const [client, ws] = Object.values(new WebSocketPair()), no = why => { ws.accept(); ws.close(4000, why); return new Response(null, { status: 101, webSocket: client }); };
    if (role === 'host' ? there('host') : role !== 'guest' || !there('host') || there('guest')) return no(role === 'host' ? 'taken' : 'no room');
    this.ctx.acceptWebSocket(ws, [role]); ws.send('{"k":"ready"}');
    if (role === 'guest') for (const h of this.ctx.getWebSockets('host')) h.send('{"k":"joined"}');
    return new Response(null, { status: 101, webSocket: client });
  }
  other(ws) { return this.ctx.getWebSockets(this.ctx.getTags(ws)[0] === 'host' ? 'guest' : 'host'); }
  webSocketMessage(ws, m) { if (typeof m !== 'string' || m.length > BIGGEST) { ws.close(1009, 'too big'); return; } for (const o of this.other(ws)) try { o.send(m); } catch { /* it has gone */ } }
  webSocketClose(ws) { const host = this.ctx.getTags(ws)[0] === 'host'; for (const o of this.other(ws)) try { o.send('{"k":"left"}'); if (host) o.close(1000, 'left'); } catch { /* it has gone */ } try { ws.close(1000); } catch { /* closed already */ } }
  webSocketError(ws) { this.webSocketClose(ws); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '', known = SITES.some(s => s.test(origin));
    const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', Vary: 'Origin', ...(known && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type' }) } });
    if (req.method === 'OPTIONS') return reply({}, 200);
    const board = () => env.BOARD.get(env.BOARD.idFromName('main'));
    if (url.pathname === '/scores' && req.method === 'GET') return reply(await board().top());
    if (!known) return reply({ error: 'unknown site' }, 403);
    if (url.pathname === '/scores' && req.method === 'POST') {
      if (+(req.headers.get('Content-Length') ?? 1e9) > 1000) return reply({ error: 'too big' }, 413);
      let r = null; try { r = clean(await req.json()); } catch { /* not JSON */ } if (!r) return reply({ error: 'not a score' }, 400);
      const status = await board().add(r, req.headers.get('CF-Connecting-IP') || ''); return reply({ ok: status === 201 }, status);
    }
    const code = url.pathname.match(/^\/room\/(.+)$/)?.[1];
    if (code && CODE.test(code) && req.headers.get('Upgrade') === 'websocket') return env.ROOM.get(env.ROOM.idFromName(code)).fetch(req);
    return reply({ error: 'not found' }, 404);
  },
};
