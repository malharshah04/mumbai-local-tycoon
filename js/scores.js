// The leaderboard, highest score first. The online server keeps the shared one. Without it, scores stay in this browser.
import { SERVER } from './config.js';
const KEY = 'mumbai-local-scores';
const mine = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
export const merge = (shared, own) => [...shared, ...own.filter(m => !shared.some(x => x.name.toLowerCase() === m.name.toLowerCase() && x.score >= m.score)).map(m => ({ ...m, own: 1 }))].sort((a, b) => b.score - a.score).slice(0, 50);
export async function read() {
  let list = []; if (SERVER) try { const r = await fetch(SERVER + '/scores', { cache: 'no-store' }); if (r.ok) list = await r.json(); } catch { /* offline */ }
  return { list: merge(list, mine()) };
}
// Returns true when the shared leaderboard took the score.
export async function add(row) {
  let ok = false; if (SERVER) try { ok = (await fetch(SERVER + '/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) })).ok; } catch { /* kept here instead */ }
  if (!ok) try { localStorage.setItem(KEY, JSON.stringify([...mine().filter(m => m.name !== row.name || m.score > row.score), row].sort((a, b) => b.score - a.score).slice(0, 20))); } catch { /* private window */ } return ok;
}
