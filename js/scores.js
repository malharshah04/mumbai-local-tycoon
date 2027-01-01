// The leaderboard. Scores live in one plain file, scores.csv, highest first.
// server.py can write to that file. A page that only serves files, such as GitHub Pages, can read it but not change it.
import { SCORE_SERVER } from './config.js';
const KEY = 'mumbai-local-scores';
const mine = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
// One line of CSV. Names may be quoted.
const cells = l => [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].map(m => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));
export const parse = text => text.split(/\r?\n/).slice(1).filter(Boolean).map(l => { const [name, score, days, carried, date] = cells(l); return { name, score: +score || 0, days: +days || 0, carried: +carried || 0, date }; });
export async function read() {
  let list = [], shared = false; try { const r = await fetch(SCORE_SERVER + 'scores.csv', { cache: 'no-store' }); if (r.ok) { list = parse(await r.text()); shared = true; } } catch { /* offline */ }
  for (const m of mine()) if (!list.some(x => x.name === m.name && x.score === m.score)) list.push({ ...m, own: 1 });
  return { list: list.sort((a, b) => b.score - a.score).slice(0, 50), shared };
}
// Returns true when the shared file took the score.
export async function add(row) {
  let ok = false; try { const r = await fetch(SCORE_SERVER + 'score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) }); ok = r.ok; } catch { /* kept here instead */ }
  if (!ok) try { localStorage.setItem(KEY, JSON.stringify([...mine(), row].sort((a, b) => b.score - a.score).slice(0, 20))); } catch { /* private window */ } return ok;
}
export const csv = list => 'name,score,days,carried,date\n' + list.map(r => [`"${String(r.name).replace(/"/g, '""')}"`, r.score, r.days, r.carried, r.date].join(',')).join('\n') + '\n';
