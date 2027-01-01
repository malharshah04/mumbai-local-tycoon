// The game's screen: camera, panels, the live line map, the driving cab, and every job you can take.
import * as THREE from '../vendor/three.module.js';
import { TYPES, UPGRADES, PUMP, CREW, CAR, DAY_START } from './sim.js';
import { LINES, LINE_IDS, DIR, PLAT, THROAT } from './line.js';
import { Game, RANKS, BADGES, upgrade } from './game.js';
import { LESSONS, lesson, CHALLENGES } from './school.js';
import { Walk, JOBS, nightJobs, dabba } from './foot.js';
import * as rooms from './rooms.js';
import * as net from './net.js';
import * as scores from './scores.js';
import { World } from './world.js';
import { coach } from './paint.js';
import { t, name, setLang, lang, LANGS, LANG_NAMES, rupees, num, clock, ms } from './text.js';
import * as sound from './audio.js';

const $ = id => document.getElementById(id), SAVE = 'mumbai-local-save', CHSAVE = 'mumbai-local-challenge', PREF = 'mumbai-local-settings';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* same */ } } };
const pref = Object.assign({ lang: 'en', sound: true, voice: true, low: Math.min(innerWidth, innerHeight) < 600, goals: {}, hideGoals: false, name: '' }, store.get(PREF));
const savePref = () => store.set(PREF, pref), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), rnd = a => a[Math.random() * a.length | 0];
setLang(pref.lang); sound.setSound(pref.sound); sound.setVoice(pref.voice);

let saved = store.get(SAVE); if (saved?.v === 1) { try { saved = JSON.parse(JSON.stringify(upgrade(saved).save())); } catch { saved = null; } } else if (saved && !saved.co) saved = null;
// game is what is on screen. own is the player's real game, kept aside during lessons and challenges.
let game = new Game(), own = null, world, mode = 'title', speed = 30, panel = null, sel = { station: 8, train: 0 }, job = null, chal = null, duo = null, replay = null;
const sim = () => game.sim, at = (s, l, q) => game.sim.L.at(s, l, q), stn = i => name(game.sim.L.st[i]), real = () => own || game;
const cam = { s: 1200, lat: 0, yaw: 2.5, pitch: 0.42, dist: 420, train: 0, ride: false };
const SPEEDS = [0, 1, 10, 30, 90];
// The title picture is a moment in the evening rush.
{ const s = sim(); s.st.t = 17 * 3600; for (const v of s.st.services) v.due = v.north = s.st.t; while (s.st.t < 17.75 * 3600) s.tick(10); s.events = []; }
// A new day 1 opens at sunrise, with the first trains already out.
const newGame = (diff = 1, h = 6.15) => { const g = new Game(null, { diff }); while (g.st.t < h * 3600) g.tick(10); for (const s of g.all()) s.events = []; return g; };

// ------------------------------------------------------------------ small helpers
function toast(text, kind = '', time = 4200) { const d = document.createElement('div'); d.textContent = text; d.className = kind; $('toasts').append(d); while ($('toasts').children.length > 3) $('toasts').firstChild.remove(); setTimeout(() => d.remove(), time); }
const goal = k => { if (!pref.goals[k]) { pref.goals[k] = 1; savePref(); goals(); } };
const typeName = k => t({ 12: 't12', 15: 't15', ac: 'tac', old: 'told', ex: 'tex' }[k]);
const btn = (act, label, o = {}) => `<button data-act="${act}" ${o.main ? 'class="main"' : ''} ${o.on !== undefined ? `aria-pressed="${!!o.on}"` : ''} ${o.off ? 'disabled' : ''} ${o.label ? `aria-label="${o.label}"` : ''}>${label}</button>`;
const head = h => `<header><h2>${h}</h2>${btn('close', '✕', { label: t('close') })}</header>`, subhead = h => `<header><h2>${h}</h2>${btn('open:jobs', t('back'))}</header>`;
function save() {
  if (mode === 'title' || duo?.guest || job?.lesson) return;
  for (const g of game.all()) for (const T of g.st.trains) delete T.tmp;
  if (own) { if (chal?.c.week) store.set(CHSAVE, { id: chal.c.id, game: game.save() }); return; } store.set(SAVE, game.save());
}
// Something worth counting towards the next rank was done.
function tally(k, n = 1) { const g = real(); g.count(k, n); if (k === 'fixed' && g.co.tally.fixed >= 10) badge('fixer'); if (k === 'shed' && g.co.tally.shed >= 3) badge('shed'); if (own) store.set(SAVE, own.save()); }
function badge(k) { if (real().badge(k)) { toast(t('newbadge', t('b_' + k)), 'good', 6000); sound.chime(); } }

// ------------------------------------------------------------------ panels
const placeOf = s => { const L = sim().L; let b = L.st[0]; for (const x of L.st) if (Math.abs(x.s - s) < Math.abs(b.s - s)) b = x; return name(b); };
const incName = c => t('in_' + c.kind, c.T);
const panels = {
  station() {
    const S = sim(), L = S.L; sel.station = Math.min(sel.station, L.last); const st = L.st[sel.station], i = st.i, n = S.waiting(i), fill = n / S.capacity(i), up = S.st.up[i], hand = !!S.st.manual[i], mood = S.waitTime(i) / 60 + fill * 6;
    const pts = key => `<p>${t(key.endsWith('N') ? 'northend' : 'southend')}</p><div class="seg">${[['', 'straight'], ['SF', 'sf'], ['FS', 'fs']].map(([v, k]) => btn(`points:${key}:${v}`, t(k), { on: (S.st.points[key] || '') === v })).join('')}</div>`;
    const next = [-1, 1].map(d => S.board2(i, d, 1)[0]).map((r, k) => r ? `<div class="row"><span>${name(L.st[r[1].end])} <span class="mut">${t(r[1].pair === 'S' ? 'slow' : 'fast')}</span></span><b>${r[0] < 0.5 ? t('now') : t('min', Math.ceil(r[0]))}</b></div>` : '').join('');
    return `<header class="board"><h2>${name(st)}<small>${lang() === 'en' ? st.mr : st.en}</small></h2>${btn('close', '✕', { label: t('close') })}</header>
    <div class="two"><div class="fig"><span>${t('towards', stn(0))}</span><b>${num(S.waiting(i, -1))}</b></div><div class="fig"><span>${t('towards', stn(L.last))}</span><b>${num(S.waiting(i, 1))}</b></div></div>
    <div class="bar"><i class="${fill > 0.85 ? 'bad' : ''}" style="width:${Math.min(100, fill * 100).toFixed(0)}%"></i></div>
    <div class="row"><span>${t('full', num(fill * 100))}</span><span>${t('avgwait')}: ${t('min', num(S.waitTime(i) / 60))}</span></div><p class="${mood > 13 ? 'bad' : mood > 8 ? '' : 'ok'}">${t(mood > 13 ? 'mood1' : mood > 8 ? 'mood2' : 'mood3')}</p>
    ${next ? `<h3>${t('nexttr')}</h3>${next}` : ''}<div class="acts">${btn('megaphone', t('megaphone'))}</div>
    <h3>${t('signals')}</h3>${box(i)}<div class="acts">${btn('hand', t('byhand'), { on: hand })}</div><p class="mut">${t(hand ? 'handon' : 'auto')}</p>
    ${hand && st.cross && !L.two && i > 0 && i < L.last ? `<h3>${t('points')}</h3>${pts(i + 'N')}${pts(i + 'S')}` : ''}
    <h3>${t('improve')}</h3>${[['bridge', 'bridge2'], ['wide', 'wide2'], ['stall', 'stall2'], ['long', 'long2']].map(([k, d]) => `<div class="row"><span><b>${t(k)}</b><br><span class="mut">${t(d)}</span></span>${up[k] ? `<span class="ok">${t('built')}</span>` : btn('up:' + k, rupees(UPGRADES[k]), { off: game.co.cash < UPGRADES[k] })}</div>`).join('')}`;
  },
  train() {
    const S = sim(), T = S.train(sel.train);
    if (!T) return head(t('train')) + `<p>${t(sel.train ? 'gone' : 'picktrain')}</p>`;
    const s = T.state === 'run' ? S.nextStop(T) : null, turning = ['shunt', 'sidingIn', 'sidingOut', 'unload'].includes(T.state), cap = TYPES[T.type].cap, busy = turning || T.state === 'layover' || T.state === 'derailed' || T.broken || T.kind === 'X' || T.you || T.guard, view = `${btn('follow', t('follow'), { on: cam.train === T.id && !cam.ride })}${btn('ride', t('ride'), { on: cam.train === T.id && cam.ride })}`, c = S.st.inc.find(c => c.T === T.id);
    if (T.kind === 'X') return head(`${t('tex')} ${T.id}`) + `<p>${t('expass')}</p><div class="two"><div class="fig"><span>${t('next')}</span><b style="font-size:19px">${s ? stn(s.i) : stn(T.at)}</b></div><div class="fig"><span>${t('kmh')}</span><b>${num(T.v * 3.6)}</b></div></div><div class="acts">${view}</div>`;
    return head(`${t('train')} ${T.id}`) + `<p><span class="tag ${T.pair}">${t(T.pair === 'S' ? 'slow' : 'fast')}</span> ${T.ladies ? `<span class="tag L">${t('ladiestag')}</span> ` : ''}${typeName(T.type)}, ${stn(T.end)}</p>
    <div class="two"><div class="fig"><span>${t('onboard')}</span><b>${num(T.on)}</b></div><div class="fig"><span>${t('kmh')}</span><b>${num(T.v * 3.6)}</b></div></div>
    <div class="bar"><i class="${T.on > cap * 0.9 ? 'bad' : ''}" style="width:${T.on / cap * 100}%"></i></div>
    ${c ? `<p class="bad">${incName(c)}. ${t('eta', Math.ceil((c.until - S.st.t) / 60))}</p>` : `<p>${turning ? t('shunting') : T.state === 'run' && s ? `${t('next')}: <b>${stn(s.i)}</b>` : `${t('standing')}: <b>${stn(T.at)}</b>`}</p>`}
    <p class="${T.late > 120 ? 'bad' : 'ok'}">${T.late > 120 ? t('late', num(T.late / 60)) : t('ontime')}</p>${T.red > 3 && !c ? `<p class="bad">${t('redwait', ms(T.red))}</p>` : ''}<p class="mut">${t('wear')}: ${num(T.wear * 100)}%</p>
    <div class="acts">${btn('drive', t('takeover'), { main: 1, off: busy })}${view}${S.L.two ? '' : btn('order', t(T.pair === 'S' ? 'tofast' : 'toslow'), { off: turning })}</div>${T.order ? `<p class="mut">${t('ordered')}</p>` : ''}`;
  },
  timetable() {
    const S = sim(), st = S.st, L = S.L, spare = st.fleet.filter(f => !f.svc).length;
    const step = (k, id, v) => `<span class="step">${btn(`svc:${id}:${k}:-1`, '−', { label: '−' })}<b>${v}</b>${btn(`svc:${id}:${k}:1`, '+', { label: '+' })}</span>`;
    return head(t('timetable')) + `<p class="mut">${t('spare', spare)}</p>` + st.services.map(s => {
      const n = st.fleet.filter(f => f.svc === s.id).length, need = S.needs(s);
      return `<div class="svc"><div class="row"><span>${L.two ? `<b>${t('slow')}</b>` : btn(`kind:${s.id}`, t(s.kind === 'S' ? 'slow' : 'fast'), { main: s.kind === 'S' })}</span>${st.services.length > 1 ? btn(`del:${s.id}`, t('delsvc')) : ''}</div>
      <div class="row"><span>${t('turnat', stn(0))}</span><select id="turn${s.id}" data-turn="${s.id}" aria-label="${t('turnat', stn(0))}">${L.turns.filter(i => s.kind === 'S' || L.st[i].fast).map(i => `<option value="${i}" ${i === s.turn ? 'selected' : ''}>${stn(i)}</option>`).join('')}</select></div>
      <div class="row"><span>${t('peak')}</span>${step('peak', s.id, t('min', s.peak))}</div><div class="row"><span>${t('off')}</span>${step('off', s.id, t('min', s.off))}</div><div class="row"><span>${t('trains')}</span>${step('n', s.id, n)}</div><div class="row"><span>${t('lcoach')}</span>${step('lc', s.id, s.lc || 3)}</div><div class="acts">${btn(`lady:${s.id}`, t('ladies'), { on: s.ladies })}</div>
      <p class="${n < need ? 'bad' : 'ok'}">${n < need ? t('needs', need) : t('enough')}</p></div>`;
    }).join('') + (st.services.length < 6 ? `<div class="acts">${btn('addsvc', t('addsvc'))}</div>` : '');
  },
  shop() {
    const st = sim().st;
    return head(t('shop')) + `<div class="row"><span>${t('joins')}</span><select id="join" data-join aria-label="${t('joins')}">${st.services.map(s => `<option value="${s.id}" ${s.id === sel.join ? 'selected' : ''}>${stn(s.turn)} ${t(s.kind === 'S' ? 'slow' : 'fast')}</option>`).join('')}</select></div>` +
      ['12', '15', 'ac', 'old'].map(k => { const y = TYPES[k]; return `<div class="buy"><h3>${typeName(k)}</h3><canvas data-coach="${k}" width="680" height="110"></canvas><p>${t('seats', num(y.cap))}. ${t('costday', rupees(y.day))}. ${t({ 12: 'goodstart', 15: 'long15', ac: 'fare3', old: 'oldbuy' }[k])}</p><div class="row"><span class="mut">${t('owned', st.fleet.filter(f => f.type === k).length)}</span>${btn('buy:' + k, t('buy', rupees(y.price)), { main: 1, off: game.co.cash < y.price })}</div></div>`; }).join('');
  },
  flood() {
    const S = sim(), now = S.st.t / 3600 - 4, two = S.L.two, shutAt = two ? 40 : 20;
    return head(t('flood')) + `<p>${t('forecast')}</p><div id="fore">${S.st.rainPlan.slice(0, 22).map((r, k) => `<i class="${Math.floor(now) === k ? 'now' : ''}" style="height:${Math.max(3, r * 100)}%"></i>`).join('')}</div><div class="ends"><span>04:00</span><span>15:00</span><span>01:30</span></div>` +
      S.L.low.map((z, k) => { const W = S.st.low[k], on = S.st.divert[z.from + 'N'] === 'F'; return `<div class="zone"><h3>${t('between', stn(z.i), stn(z.i + 1))}</h3><div class="row"><span class="${W.depth > shutAt ? 'bad' : ''}">${t(W.depth > shutAt ? 'shut' : W.depth > 5 ? 'crawl' : 'clearw')}</span><b>${t('cm', num(W.depth))}</b></div><div class="bar"><i class="${W.depth > shutAt ? 'bad' : ''}" style="width:${W.depth / 0.48}%"></i></div><div class="acts">${two ? '' : btn('divert:' + k, t(on ? 'useslow' : 'usefast'), { on })}${btn('pump:' + k, t('pump', rupees(PUMP)), { off: W.pumps > 1 || game.co.cash < PUMP })}</div><p class="mut">${t('pumps', W.pumps)}</p></div>`; }).join('');
  },
  jobs() {
    const w = worst(), row = (k, a, off, ...x) => `<div class="job"><span><b>${t('jb_' + k)}</b><br><span class="mut">${t('jb_' + k + '2', ...x)}</span></span>${btn(a, t(a.startsWith('open') ? 'look' : 'start'), { off, label: `${t('start')}: ${t('jb_' + k)}` })}</div>`;
    return head(t('jobs')) + row('driver', 'go') + row('guard', 'guard') + row('tc', 'tc') + row('dabba', 'dabba') + row('bag', 'bag') + row('shed', 'shed', !w, w ? t('train') : '', w?.id ?? '') + row('engineer', 'open:trouble') + row('ride', 'rideany') + row('school', 'open:school') + row('chal', 'open:chal') + row('two', 'open:two') + row('scores', 'open:scores');
  },
  trouble() {
    const S = sim(), st = S.st;
    return head(t('trouble')) + (st.inc.length ? '' : `<p class="ok">${t('allclear')}</p>`) + st.inc.map(c => `<div class="zone"><h3>${incName(c)}</h3><p>${t('nearst', placeOf(c.s))}. ${t('eta', Math.max(1, Math.ceil((c.until - st.t) / 60)))}</p><div class="acts">${btn('fixme:' + c.id, t('fixme'), { main: 1 })}${btn('crew:' + c.id, t('crew', rupees(CREW)), { off: c.hurried || game.co.cash < CREW })}${btn('show:' + c.s, t('look'))}</div></div>`).join('') +
      st.walk.filter(w => !w.off).map(w => `<div class="zone"><h3>${t('st_' + w.kind)}</h3><p>${t('nearst', placeOf(w.s))}</p><div class="acts">${btn('officer:' + w.id, t('officer'), { main: 1 })}${btn('show:' + w.s, t('look'))}</div></div>`).join('') +
      `<div class="zone"><div class="row"><span>${t('depot')}</span><select id="depot" data-depot aria-label="${t('depot')}">${S.L.cross.map(i => `<option value="${i}" ${i === st.depot ? 'selected' : ''}>${stn(i)}</option>`).join('')}</select></div><p class="mut">${t('depot2')}</p><div class="row"><span>${t('trackst')}</span><b>${num(st.track * 100)}%</b></div><div class="bar"><i class="${st.track < 0.35 ? 'bad' : ''}" style="width:${st.track * 100}%"></i></div></div>`;
  },
  career() {
    const co = game.co, R = RANKS[co.rank];
    return head(t('career')) + `<div class="big2">${t('r_' + (co.rank ? RANKS[co.rank - 1].id : 'trainee'))}</div>` + (R ? `<h3>${t('nextrank', t('r_' + R.id))}</h3>` + Object.entries(R.need).map(([k, n]) => { const v = Math.min(n, game.progress(k)); return `<div class="row"><span>${t('n_' + k)}</span><b class="${v >= n ? 'ok' : ''}">${num(v)} / ${num(n)}</b></div><div class="bar"><i style="width:${v / n * 100}%"></i></div>`; }).join('') : `<p>${t('top')}</p>`) +
      `<h3>${t('badges')}</h3><ul class="badges">${BADGES.map(b => `<li class="${co.badges[b] ? 'got' : ''}">${t('b_' + b)}</li>`).join('')}</ul><div class="acts">${btn('open:scores', t('jb_scores'))}</div>`;
  },
  school() { const done = real().co.school || {}; return subhead(t('jb_school')) + LESSONS.map((l, k) => `<div class="job"><span><b>${k + 1}. ${t('q_' + l.id)}</b> ${done[l.id] ? `<span class="ok">${t('passed')}</span>` : ''}<br><span class="mut">${t('q_' + l.id + '2')}</span></span>${btn('lesson:' + k, t('start'), { main: !done[l.id] && LESSONS.slice(0, k).every(q => done[q.id]), label: `${t('start')}: ${t('q_' + l.id)}` })}</div>`).join(''); },
  chal() {
    const won = real().co.won || {}, kept = store.get(CHSAVE); if (chal) return subhead(t('c_' + chal.c.id)) + `<p>${t('c_' + chal.c.id + '2')}</p><div class="bar"><i style="width:${chal.c.bar(game) * 100}%"></i></div><div class="acts">${btn('leavech', t('leavech'))}</div><p class="mut">${t('practice')}</p>`;
    return subhead(t('jb_chal')) + CHALLENGES.map((c, k) => `<div class="job"><span><b>${t('c_' + c.id)}</b> ${won[c.id] ? `<span class="ok">${t('passed')}</span>` : ''}<br><span class="mut">${t('c_' + c.id + '2')}</span></span>${btn('chal:' + k, kept?.id === c.id ? t('cont', kept.game.co.day) : t('start'), { label: `${t('start')}: ${t('c_' + c.id)}` })}</div>`).join('');
  },
  two() {
    const msgs = a => `<div class="acts msgs">${a.map(k => btn('msg:' + k, t('m' + k))).join('')}</div>`;
    if (duo?.host) return subhead(t('jb_two')) + (duo.train ? `<p class="ok">${t('tw_on', duo.train)}</p><div class="acts">${btn('duoshow', t('follow'))}</div>${msgs([0, 1, 2, 3, 6])}` : duo.code ? `<p>${t('tw_give')}</p><div class="code">${duo.code}</div><p class="mut">${t('tw_wait')}</p>` : `<p>${t('tw_conn')}</p>`) + `<div class="acts">${btn('duoend', t('tw_end'))}</div>`;
    return subhead(t('jb_two')) + `<div class="zone"><h3>${t('tw_host')}</h3><p>${t('tw_host2')}</p><div class="acts">${btn('duohost', t('start'), { main: 1, off: !!own })}</div></div><div class="zone"><h3>${t('tw_join')}</h3><div class="row"><input id="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="${t('tw_code')}" placeholder="${t('tw_code')}">${btn('duojoin', t('tw_go'), { main: 1, off: !!own })}</div></div><p class="mut">${t('tw_note')}</p>`;
  },
  scores() {
    const b = board, best = real().co.best; if (!b) { loadScores(); return subhead(t('jb_scores')) + `<p>${t('tw_conn')}</p>`; }
    return subhead(t('jb_scores')) + (b.list.length ? `<ol class="scores">${b.list.map(r => `<li><span>${esc(r.name)}${r.own ? ` <span class="mut">(${t('sc_own')})</span>` : ''}</span><span class="mut">${t('sc_days', num(r.days))}</span><b>${num(r.score)}</b></li>`).join('')}</ol>` : `<p>${t('sc_empty')}</p>`) +
      `<div class="row"><input id="pname" maxlength="24" autocomplete="nickname" aria-label="${t('sc_name')}" placeholder="${t('sc_name')}" value="${esc(pref.name)}"></div><div class="acts">${btn('addscore', t('sc_add', num(best)), { main: 1, off: !best })}${btn('csv', t('sc_csv'), { off: !b.list.length })}</div>${b.note ? `<p class="${b.note === 'sc_shared' ? 'ok' : 'mut'}">${t(b.note)}</p>` : ''}`;
  },
  settings() {
    return head(t('settings')) + `<h3>${t('lang')}</h3><div class="seg">${LANGS.map((l, k) => btn('lang:' + l, LANG_NAMES[k], { on: lang() === l })).join('')}</div>
    <div class="acts">${btn('sound', t('sound'), { on: pref.sound })}${btn('voice', t('voice'), { on: pref.voice })}${btn('low', t('gfx'), { on: pref.low })}${btn('photo', t('photo'))}</div><p class="mut">${t('photo2')}</p><p>${t('saved')}</p><div class="acts">${btn('first', t('fresh'), { off: !!own || !!duo })}</div>`;
  },
};
let board = null; const loadScores = async note => { board = { list: [], note }; const r = await scores.read(); board = { ...r, note }; if (panel === 'scores') draw(true); };
// The most worn train on this line.
const worst = () => [...sim().st.fleet].sort((a, b) => b.wear - a.wear)[0];
// The station's own signal diagram. North is to the right, like the line map.
function box(i) {
  const L = sim().L, { tracks: TRACKS, last: LAST } = L, two = L.two, st = L.st[i], X = s => 170 + (s - st.s) / 400 * 160, Y = two ? { DS: 62, US: 98 } : { DS: 34, US: 62, DF: 98, UF: 126 }, col = ['#ff3b2c', '#ffc21a', '#2fe070'];
  let g = (two ? [[38, 14], [108, 14]] : [[14, 11], [73, 14], [136, 11]]).map(([y, h]) => `<rect x="${X(st.s - PLAT)}" y="${y}" width="124" height="${h}" fill="#ffd400"/>`).join('');
  const a = i === 0 ? st.s - 150 : st.s - 420, b = i === LAST ? st.s + 150 : st.s + 420;
  for (const k of TRACKS) g += `<line x1="${X(a)}" x2="${X(b)}" y1="${Y[k]}" y2="${Y[k]}" stroke="#8f86a0" stroke-width="4"/>`;
  if (st.cross) { const c = (d, p, q) => { g += `<line x1="${X(st.s + d * THROAT[0])}" y1="${Y[p]}" x2="${X(st.s + d * THROAT[1])}" y2="${Y[q]}" stroke="#8f86a0" stroke-width="3"/>`; }; if (i === 0 || i === LAST) { const d = i ? -1 : 1; c(d, 'DS', 'US'); c(d, 'US', 'DS'); if (!two) { c(d, 'DF', 'UF'); c(d, 'UF', 'DF'); } } else if (!two) { c(1, 'DS', 'DF'); c(1, 'DF', 'DS'); c(-1, 'US', 'UF'); c(-1, 'UF', 'US'); } }
  for (const T of sim().st.trains) for (const [k, lo, hi] of sim().pieces(T)) if (Y[k] && hi > a && lo < b) g += `<line x1="${X(Math.max(a, lo))}" x2="${X(Math.min(b, hi))}" y1="${Y[k]}" y2="${Y[k]}" stroke="#fff" stroke-width="9" stroke-linecap="round"/>`;
  for (const k of TRACKS) for (const s of L.signals[k]) if (s.i === i) { const x = X(s.at), y = Y[k] + (DIR[k] > 0 ? -12 : 12), c = col[sim().aspect(s)]; g += `<g ${sim().st.manual[i] ? `role="button" tabindex="0" data-act="pull:${s.id}"` : ''}><circle cx="${x}" cy="${y}" r="18" fill="transparent"/><path d="M${x} ${y}V${Y[k]}" stroke="#fff" stroke-width="2"/><circle cx="${x}" cy="${y}" r="8" fill="${c}" stroke="#fff" stroke-width="1.5"/></g>`; }
  return `<svg id="box" viewBox="0 0 340 162" aria-label="${t('signals')}">${g}</svg>`;
}
// Changes only what differs, so buttons keep their place, focus and hover while numbers update.
function patch(from, to) {
  const a = [...from.childNodes], b = [...to.childNodes];
  b.forEach((n, i) => {
    const o = a[i]; if (!o) { from.append(n); return; }
    if (o.nodeName !== n.nodeName) { o.replaceWith(n); return; }
    if (o.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; }
    for (const { name: k } of [...o.attributes]) if (!n.hasAttribute(k)) o.removeAttribute(k);
    for (const { name: k, value: v } of n.attributes) if (o.getAttribute(k) !== v) o.setAttribute(k, v);
    if (o.tagName !== 'CANVAS') patch(o, n);
    if (o.tagName === 'SELECT') o.value = n.value;
  });
  a.slice(b.length).forEach(n => n.remove());
}
let held = false, lastHtml = '', lastPanel = '';
function draw(force) {
  const p = $('panel'); p.hidden = !panel; if (!panel) { lastHtml = lastPanel = ''; return; }
  if (!force && (held || p.contains(document.activeElement) && ['SELECT', 'INPUT'].includes(document.activeElement.tagName))) return;
  const html = panels[panel](); if (html === lastHtml) return; lastHtml = html; if (lastPanel === panel) { const d = document.createElement('template'); d.innerHTML = html; patch(p, d.content); } else { lastPanel = panel; p.innerHTML = html; }
  for (const c of p.querySelectorAll('[data-coach]')) { if (c.dataset.done) continue; c.dataset.done = 1; const g = c.getContext('2d'), tex = (panels.tex ||= {})[c.dataset.coach] ||= coach(c.dataset.coach).image; g.drawImage(tex, 0, 0, 1024, 160, 0, 4, 680, 100); }
}
function open(k) { panel = panel === k ? null : k; if (k === 'scores') board = null; $('panel').scrollTop = 0; nav(); draw(true); }
const PANELS = ['jobs', 'station', 'timetable', 'shop', 'trouble', 'flood', 'career', 'settings'];
function nav() { const n = sim().st.inc.length + sim().st.walk.filter(w => !w.off).length, h = btn('go', t('drive'), { main: 1 }) + PANELS.map(k => btn('open:' + k, t(k) + (k === 'trouble' && n ? ` <i class="n">${n}</i>` : ''), { on: panel === k || (k === 'jobs' && ['school', 'chal', 'two', 'scores'].includes(panel)) })).join(''); if (h !== nav.h) $('nav').innerHTML = nav.h = h; }
function tabs() { const h = LINE_IDS.filter(k => !game.only || k === game.cur).map(k => { const g = game.lines[k], n = g.st.inc.length; return btn('line:' + k, t('l' + k) + (n ? ` <i class="n">${n}</i>` : ''), { on: game.cur === k }); }).join('') + (chal ? `<span class="tagch">${t('c_' + chal.c.id)}: ${num(chal.c.bar(game) * 100)}%</span>` : ''); if (h !== tabs.h) $('tabs').innerHTML = tabs.h = h; }
function speeds() { $('speed').innerHTML = duo ? '' : SPEEDS.map(s => btn('speed:' + s, s ? s + '×' : '❚❚', { on: speed === s, label: s ? `${t('speed')} ${s}` : t('pause') })).join(''); }
function goals() { const G = $('goals'), K = ['g1', 'g2', 'g3', 'g4']; G.hidden = !!own || !!duo || pref.hideGoals || K.every(k => pref.goals[k]); G.innerHTML = `<h2>${t('todo')}${btn('hidegoals', t('close'))}</h2><ul>${K.map(k => `<li class="${pref.goals[k] ? 'ok' : ''}">${t(k)}</li>`).join('')}</ul>`; }
function stats() {
  const S = sim(), st = S.st, r = S.rain, ev = game.co.ev; $('time').textContent = clock(st.t); $('day').innerHTML = `${t('day', game.co.day)}<br>${ev ? t('ev_' + ev) : game.co.day <= 31 ? game.co.day + ' ' + t('july') : ''}`;
  const h = [[t('cash'), rupees(game.co.cash)], [t('rep'), num(st.rep) + '%'], [t('carried'), num(st.stats.carried), 'x'], [t('punct'), num(st.stats.arrived ? st.stats.ontime / st.stats.arrived * 100 : 100) + '%', 'x'], [S.fog > 0.3 ? t('foggy') : t(r < 0.12 ? 'dry' : r < 0.35 ? 'light' : r < 0.6 ? 'steady' : 'heavy'), t('metres', num(S.visibility)), 'x']].map(([a, b, c]) => `<div class="${c || ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join(''); if (h !== stats.h) $('stats').innerHTML = stats.h = h; tabs(); nav();
}

// ------------------------------------------------------------------ actions
let forced = '';
const ask = (q, yes) => modal(`<h2>${q}</h2><div class="acts">${btn(yes, t('yes'))}${btn('shut', t('no'), { main: 1 })}</div>`);
const acts = {
  close() { panel = null; nav(); draw(); }, open, go() { startDrive(); }, hidegoals() { pref.hideGoals = true; savePref(); goals(); },
  speed(v) { speed = +v; speeds(); if (speed > 1 && cam.ride) cam.ride = false; },
  line(k) { if (duo) return; setLine(k); },
  hand() { const i = sel.station, S = sim(), M = S.st.manual; if (M[i]) { delete M[i]; for (const e of 'NS') delete S.st.points[i + e]; } else M[i] = 1; },
  points(k, v) { const S = sim(); if (S.setPoints(k, v)) { forced = ''; return; } if (forced === k + v) { forced = ''; S.force(k, v); } else { forced = k + v; toast(t('forceask'), 'bad', 6000); setTimeout(() => forced = '', 6000); } },
  pull(id) { if (!sim().pull(id)) toast(t('locked'), 'bad'); },
  megaphone() { const S = sim(), s = S.L.st[sel.station]; sound.start(); sound.announce(s, 'stand'); if (S.shoo(s.s, 0, 1200)) toast(t('shooed'), 'good'); },
  officer(id) { const S = sim(), w = S.st.walk.find(w => w.id === +id); if (w) { S.shoo(w.s, 0, 5); sound.whistle(); toast(t('shooed'), 'good'); } },
  up(k) { if (sim().upgrade(sel.station, k)) { sound.click(); if (k === 'stall') world.reset(); } else toast(t('nomoney'), 'bad'); },
  drive() { const T = sim().train(sel.train); if (T) startDrive(T); },
  follow() { cam.train = cam.train === sel.train && !cam.ride ? 0 : sel.train; cam.ride = false; }, ride() { const on = !(cam.train === sel.train && cam.ride); cam.train = on ? sel.train : 0; cam.ride = on; if (on) { speed = 1; cam.look = 0; speeds(); } },
  rideany() { const T = sim().st.trains.find(T => T.state === 'run' && T.v > 5 && T.kind !== 'X' && !T.broken && Math.abs(T.end - T.at) > 4); if (!T) return; sel.train = T.id; cam.ride = false; panel = 'train'; acts.ride(); },
  order() { const T = sim().train(sel.train); if (T) sim().order(T); },
  svc(id, k, d) {
    const s = sim().svc(+id), F = sim().st.fleet; d = +d;
    if (k === 'n') { const f = d > 0 ? F.find(x => !x.svc) || null : [...F].reverse().find(x => x.svc === s.id); if (!f) { if (d > 0) open('shop'); return; } f.svc = d > 0 ? s.id : 0; if (d > 0 && f.where === 'N') f.where = 'C'; } else if (k === 'lc') s.lc = Math.max(2, Math.min(5, (s.lc || 3) + d)); else s[k] = Math.max(3, Math.min(90, s[k] + d));
  },
  lady(id) { const s = sim().svc(+id); s.ladies = s.ladies ? 0 : 1; },
  kind(id) { const s = sim().svc(+id), L = sim().L; s.kind = s.kind === 'S' ? 'F' : 'S'; if (s.kind === 'F' && !L.st[s.turn].fast) s.turn = L.last; },
  del(id) { const st = sim().st; st.fleet.forEach(f => { if (f.svc === +id) f.svc = 0; }); st.services = st.services.filter(s => s.id !== +id); }, addsvc() { sim().addService('S', sim().L.turns[1], 12, 20); },
  buy(k) { const S = sim(), j = S.svc(sel.join) ? sel.join : S.st.services[0].id; if (S.buy(k, j)) { sound.click(); goal('g2'); toast(typeName(k) + ' ✓', 'good'); } else toast(t('nomoney'), 'bad'); },
  divert(k) { const S = sim(), on = S.st.divert[S.L.low[k].from + 'N'] === 'F'; S.divert(+k, on ? null : 'F'); if (!on && +k === 1) goal('g3'); }, pump(k) { sim().pump(+k); },
  lang(l) { setLang(l); pref.lang = l; savePref(); words(); }, sound() { pref.sound = !pref.sound; sound.setSound(pref.sound); savePref(); }, voice() { pref.voice = !pref.voice; sound.setVoice(pref.voice); savePref(); },
  low() { pref.low = !pref.low; savePref(); world.quality(pref.low); size(); world.reset(); world.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); },
  photo() { document.body.classList.add('photo'); }, snap() { const a = document.createElement('a'); world.r.render(world.scene, world.cam); $('c').toBlob(b => { if (!b) return; a.href = URL.createObjectURL(b); a.download = 'mumbai-local.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }); },
  unphoto() { document.body.classList.remove('photo'); }, shut() { modal(); },
  first() { if (saved || mode === 'play') ask(t('sure'), 'level'); else acts.level(); },
  level() { modal(`<h2>${t('level')}</h2>${[0, 1, 2].map(k => `<div class="job"><span><b>${t('d' + k)}</b><br><span class="mut">${t('d' + k + k)}</span></span>${btn('fresh:' + k, t('start'), { main: k === 1, label: t('d' + k) })}</div>`).join('')}<div class="acts">${btn('shut', t('back'))}</div>`); },
  fresh(d) { modal(); store.del(SAVE); saved = null; game = newGame(+d); begin(); }, cont() { game = new Game(saved); for (const g of game.all()) for (const T of g.st.trains) { T.you = 0; T.notch = 0; T.guard = 0; } begin(); if (game.ended) endDay(true); },
  ready() { if (mode === 'title') { if (saved) acts.cont(); else { game = newGame(1, 6.5); begin(); } } },
  titledrive() { acts.ready(); startDrive(); }, titleopen(k) { acts.ready(); panel = null; open(k); },
  nextday() { modal(); if (chal && judge()) return; game.nextDay(); world.reset(); speed = 30; speeds(); save(); dayNote(); }, backline() { modal(); leaveJob(); }, again() { modal(); const r = job?.again; leaveJob(); r?.(); },
  fixme(id) { engineer(+id); }, crew(id) { if (!sim().hurry(+id)) toast(t('nomoney'), 'bad'); }, show(s) { cam.train = 0; cam.ride = false; cam.s = +s; cam.lat = 0; cam.dist = 120; cam.pitch = 0.35; },
  guard() { startGuard(); }, tc() { ticketRound(); }, bag() { bagHunt(); }, shed() { carshed(); }, dabba() { dabbaRun(); }, lesson(k) { startLesson(+k); }, chal(k) { startChal(+k); }, leavech() { store.del(CHSAVE); restore(); panel = 'chal'; }, night() { nightShift(); },
  ticket(k) { job.judge?.(+k); }, leavejob() { const j = job; if (!j) return; if (j.walk) j.walk.finish(false); else endDrive(); },
  med(k) { const m = job0.med; if (!m) return; job0.med = null; const S = sim(), c = m.out[+k], best = m.out.reduce((a, b) => b.ride + b.road < a.ride + a.road ? b : a), T = S.train(m.T); if (T) T.medic = c.i; modal(); if (c === best) { S.st.rep = Math.min(100, S.st.rep + 2); toast(t('med_best'), 'good', 7000); } else { S.st.rep = Math.max(0, S.st.rep - (c.ride + c.road - best.ride - best.road > 5 ? 2 : 0)); toast(t('med_ok', stn(best.i)), '', 7000); } },
  inquiry() { modal(); startReplay(); }, rplay() { if (replay) { replay.t = replay.a; replay.on = true; } }, rclose() { endReplay(); },
  duohost() { duoHost(); }, duojoin() { duoJoin($('code').value); }, duoend() { duoEnd(); }, duoshow() { sel.train = cam.train = duo.train; cam.ride = false; cam.dist = 260; }, msg(k) { net.send({ k: 'msg', m: +k }); toast(t(duo.host ? 'from_control' : 'from_driver', t('m' + k))); },
  async addscore() { const n = $('pname').value.trim(), co = real().co; if (!n) { $('pname').focus(); return; } pref.name = n; savePref(); const ok = await scores.add({ name: n, score: Math.round(co.best), days: co.tally.days || 0, carried: Math.round(co.tally.carried || 0), date: new Date().toISOString().slice(0, 10) }); loadScores(ok ? 'sc_shared' : 'sc_local'); },
  csv() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([scores.csv(board.list)], { type: 'text/csv' })); a.download = 'scores.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
};
const job0 = { med: null, medAt: 0 };
function act(e) {
  const b = e.target.closest?.('[data-act]'); if (!b || b.disabled) return;
  const [k, ...a] = b.dataset.act.split(':'); sound.start(); acts[k](...a); if (mode !== 'title') { nav(); draw(true); stats(); }
}
document.addEventListener('click', act);
document.addEventListener('pointerdown', e => { held = !!e.target.closest?.('#panel'); }, true);
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => setTimeout(() => held = false, 60), true);
document.addEventListener('change', e => { const d = e.target.dataset; if (d.turn) sim().svc(+d.turn).turn = +e.target.value; else if ('join' in d) sel.join = +e.target.value; else if ('depot' in d) sim().st.depot = +e.target.value; else return; e.target.blur(); draw(true); });
function modal(html) { $('modal').hidden = !html; $('modal').innerHTML = html ? `<div role="dialog" aria-modal="true">${html}</div>` : ''; if (html) $('modal').querySelector('.main')?.focus(); }

const home = () => { cam.s = 1300; cam.lat = 0; cam.yaw = 2.6; cam.pitch = 0.6; cam.dist = 520; cam.train = 0; cam.ride = false; };
function begin() { mode = 'play'; document.body.className = ''; home(); speed = 30; panel = null; job = null; world.sim = sim(); world.setLine(game.cur); goals(); nav(); speeds(); stats(); size(); save(); dayNote(); if (!pref.seen) { pref.seen = 1; savePref(); toast(t('help3d'), '', 7000); } }
function dayNote() { if (game.co.ev) toast(t('ev2_' + game.co.ev), '', 9000); }
function setLine(k) { if (game.cur === k && world.L === game.sim.L) return; game.cur = k; world.sim = sim(); world.setLine(k); home(); sel.train = 0; sel.station = Math.min(sel.station, sim().L.last); delete sel.join; if (panel === 'train') panel = null; size(); $('line').scrollLeft = 0; drawStrip(); }
// Puts the real game aside while a practice game runs.
function swap(g) { if (!own) { save(); own = game; } game = g; world.sim = sim(); world.setLine(game.cur); home(); sel.train = 0; panel = null; goals(); size(); stats(); }
function restore() { chal = null; if (!own) return; game = own; own = null; world.sim = sim(); world.setLine(game.cur); home(); sel.train = 0; speed = 30; speeds(); goals(); size(); stats(); save(); }
function words() {
  document.documentElement.lang = lang(); $('intro').textContent = t('intro');
  $('menu').innerHTML = world ? (saved ? btn('cont', t('cont', saved.co.day), { main: 1 }) + btn('first', t('fresh')) : btn('level', t('play'), { main: 1 })) + btn('titledrive', t('drive')) + btn('titleopen:school', t('jb_school')) + btn('titleopen:two', t('jb_two')) : `<p id="load">${t('loading')}</p>`;
  $('langs').innerHTML = LANGS.map((l, k) => btn('lang:' + l, LANG_NAMES[k], { on: l === lang() })).join('');
  for (const [id, k] of [['bp', 'power'], ['bb', 'brake'], ['be', 'emergency'], ['bh', 'horn'], ['bl', 'leave'], ['keyhelp', 'keys'], ['marklab', 'mark'], ['walkhelp', 'walkhelp'], ['bw', 'leavejob'], ['gl', 'g_left'], ['gr', 'g_right'], ['gc', 'g_close'], ['gb', 'g_bell'], ['gq', 'leavejob'], ['gopen', 'g_open'], ['snapb', 'snap'], ['unp', 'back'], ['rtitle', 'inquiry'], ['rp', 'play2'], ['rc', 'close']]) $(id).textContent = t(k);
  nav(); speeds(); goals(); draw(true); if (mode !== 'title') stats();
}
function endDay(again) {
  if (job) { const j = job; job = null; clearJob(j); } const first = !again, S = first ? game.report() : null; if (first) game.last = S; save(); report(S); promote();
}
function report(S) {
  const row = (a, b, c = '') => `<tr class="${c}"><td>${a}</td><td>${b}</td></tr>`, after = `<div class="acts">${btn('nextday', t('nextday'), { main: 1 })}${btn('night', t('nightshift'))}</div>`;
  if (!S) { modal(`<h2>${t('report', game.co.day)}</h2>${after}`); return; }
  if (S.carried >= 1e6) badge('lakh10'); if (real().co.clean >= 7) badge('clean7');
  modal(`<h2>${t('report', game.co.day)}</h2><p>${t('score')}</p><div class="big">${num(S.score)}</div><p>${S.record ? `<span class="ok">${t('record')}</span>` : t('best', num(game.co.best))}</p><table><tr><td></td><td class="mut">${t('carried')}</td><td class="mut">${t('profit')}</td></tr>${S.lines.map(([k, s]) => `<tr><td>${t('l' + k)}</td><td>${num(s.carried)}</td><td>${rupees(s.profit)}</td></tr>`).join('')}</table><table>${row(t('carried'), num(S.carried))}${row(t('punct'), num(S.punct * 100) + '%')}${row(t('avgwait'), t('min', num(S.waitN ? S.waitSum / S.waitN / 60 : 0)))}${row(t('gaveup'), num(S.lost))}${row(t('fares'), rupees(S.fares))}${row(t('running'), rupees(-S.run))}${row(t('upkeep'), rupees(-S.upkeep))}${S.other ? row(t('other'), rupees(S.other)) : ''}${row(t('profit'), rupees(S.profit), 'sum')}</table>${after}<p class="mut">${t('night2')}</p>`);
}
function promote() { if (own || duo) return; const R = game.promote(); if (R) { toast(t('promoted', t('r_' + R.id)) + '. ' + t('promoted2', rupees(R.prize)), 'good', 9000); sound.chime(); save(); } }

// ------------------------------------------------------------------ driving
// The next train about to leave a platform with a good run ahead.
function findTrain(extra = () => true) {
  const S = sim(), fit = x => x.state === 'dwell' && x.dwell > 8 && x.kind !== 'X' && !x.broken && !x.you && !x.guard && Math.abs(x.end - x.at) > 5 && x.red < 1 && extra(x), near = list => list.sort((a, b) => Math.abs(b.end - b.at) - Math.abs(a.end - a.at))[0]; let T;
  for (let k = 0; k < 900 && !(T = near(S.st.trains.filter(fit))); k++) { game.tick(2); if (S.st.ended) return null; } for (const g of game.all()) g.events = []; return T;
}
function startDrive(T, L) {
  T ||= findTrain(); if (!T) { toast(t('gone')); return; }
  T.you = 1; T.notch = 0; T.spad = 0; T.fast = 0; T.miss = 0; panel = null; draw();
  job = { kind: 'drive', id: T.id, stops: 0, off: 0, warn: 0, at: T.at, lesson: L, again: L ? () => startLesson(L.k) : () => startDrive() }; cam.ride = false; cam.train = 0; cam.look = 0; cam.nod = 0; rec.length = 0;
  $('bl').hidden = false; document.body.className = 'cab'; $('toasts').replaceChildren(); $('cab').hidden = false; $('task').hidden = !L && !duo; $('task').textContent = L ? t('q_' + L.l.id + '2') : ''; $('msgs').innerHTML = duo?.guest ? [4, 5, 2, 6].map(k => btn('msg:' + k, t('m' + k))).join('') : ''; sound.start(); document.activeElement?.blur(); cabHud(T);
}
const driven = () => job?.kind === 'drive' && !job.over ? sim().train(job.id) : null, guarded = () => job?.kind === 'guard' && !job.over ? sim().train(job.id) : null;
// Clears whatever a job put on the screen.
function clearJob(j) { for (const id of ['cab', 'warn', 'guard', 'walk', 'card', 'task']) $(id).hidden = true; document.body.className = ''; if (j.walk) { j.walk.close(); j.walk.free?.(); } if (j.stuff) { world.scene.remove(j.stuff); } const T = j.id && sim().train(j.id); if (T) { T.you = 0; T.guard = 0; T.notch = 0; } sound.update(0, 0, 0, sim().rain, false); }
function leaveJob() { const j = job; job = null; if (j) clearJob(j); if (duo?.guest) { duoEnd(); return; } if (j?.lesson) restore(); stats(); save(); }
function endDrive(html, more = '', again = true) {
  const j = job, T = sim().train(j.id); j.over = true; clearJob(j); if (T) { cam.s = T.s; cam.dist = 260; cam.train = sel.train = T.id; } speed = 10; speeds();
  if (html) modal(html + `<div class="acts">${btn('backline', t(j.lesson ? 'back' : 'backline'), { main: !again })}${again ? btn('again', t(j.kind === 'guard' ? 'oncemore' : 'again'), { main: 1 }) : ''}${more}</div>`); else leaveJob(); stats(); save();
}
const notch = (d, abs) => { const T = driven(); if (!T) return; if (T.state === 'dwell' && T.dwell > 0 && (abs ?? d) > 0) return; T.notch = abs !== undefined ? abs : Math.max(-4, Math.min(4, (T.notch < -4 ? -4 : T.notch) + d)); if (duo?.guest) net.send({ k: 'in', n: T.notch }); };
const toot = () => { const T = driven(); sound.horn(); if (T) { if (duo?.guest) net.send({ k: 'horn' }); else if (sim().shoo(T.s, T.dir)) toast(t('shooed'), 'good', 2500); } };
for (const [id, f] of [['bp', () => notch(1)], ['bb', () => notch(-1)], ['be', () => notch(0, -6)], ['bh', toot], ['bl', () => endDrive()]]) $(id).addEventListener('click', f);
const WALK = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', d: 'r', arrowleft: 'left', arrowright: 'right', shift: 'run' };
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
  if (job?.walk) { if (!$('modal').hidden || !$('card').hidden) return; if (WALK[k]) job.walk.keys[WALK[k]] = 1; else if (k === 'e' || k === ' ' || k === 'enter') { if (!e.repeat) job.walk.press(true); } else if (k === 'escape') acts.leavejob(); else return; e.preventDefault(); return; }
  if (driven()) { if (k === 'w' || k === 'arrowup') notch(1); else if (k === 's' || k === 'arrowdown') notch(-1); else if (k === ' ') notch(0, -6); else if (k === 'h') { if (!e.repeat) toot(); } else if (k === 'escape') endDrive(); else return; e.preventDefault(); return; }
  if (mode !== 'play' || !$('modal').hidden) return;
  if (k === 'escape') { if (document.body.classList.contains('photo')) acts.unphoto(); else if (replay) endReplay(); else acts.close(); }
  const g = e.target.closest?.('g[data-act]'); if (g && (k === 'enter' || k === ' ')) { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
  if (e.target.closest?.('button,select') || job || replay) return;
  if (k === ' ') { acts.speed(speed ? 0 : 30); } const d = { arrowright: 1, arrowleft: -1 }[k]; if (d) { cam.train = 0; cam.s += d * cam.dist * 0.3; }
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (job?.walk) { if (WALK[k]) job.walk.keys[WALK[k]] = 0; else if (k === 'e' || k === ' ' || k === 'enter') job.walk.press(false); } });
addEventListener('blur', () => { if (job?.walk) { job.walk.keys = {}; job.walk.press(false); } });
$('ticks').innerHTML = Array.from({ length: 13 }, (_, k) => { const a = (-120 + k * 20) * Math.PI / 180, s = Math.sin(a), c = -Math.cos(a); return `<line x1="${100 + s * 88}" y1="${100 + c * 88}" x2="${100 + s * 78}" y2="${100 + c * 78}" stroke-width="3"/>${k % 2 ? '' : `<text x="${100 + s * 64}" y="${105 + c * 64}">${k * 10}</text>`}`; }).join('');
$('notch').innerHTML = [4, 3, 2, 1, 0, -1, -2, -3, -4].map(k => `<i data-n="${k}"></i>`).join('');
function cabHud(T) {
  const S = sim(), L = S.L, v = T.v * 3.6, lim = S.limit(T) * 3.6, stop = T.state === 'dwell' ? null : S.nextStop(T), sig = S.nextSignal(T) || (T.state === 'dwell' && (T.at === 0 || T.at === L.last) ? L.signals[(T.dir > 0 ? 'D' : 'U') + T.pair][0] : null);
  $('spd').textContent = Math.round(v); $('limtext').textContent = t('limit', Math.round(lim)); $('needle').style.transform = `rotate(${-120 + Math.min(120, v) * 2}deg)`;
  const p = x => { const a = (-120 + x * 2) * Math.PI / 180; return `${100 + Math.sin(a) * 92} ${100 - Math.cos(a) * 92}`; }; $('lim').setAttribute('d', `M${p(lim)}A92 92 0 0 1 ${p(120)}`);
  for (const i of $('notch').children) { const k = +i.dataset.n, n = Math.max(-4, T.notch); i.className = (k === 0 ? 'z ' : '') + ((k > 0 && k <= n) || (k < 0 && k >= n) ? 'on ' : '') + (k < 0 ? 'b' : ''); }
  const d = sig ? (sig.at - T.s) * T.dir : 0, a = sig ? (d < 900 ? (S.clear(T, sig, false) ? Math.max(1, S.aspect(sig)) : 0) : S.aspect(sig)) : 2; job.seen = a;
  $('sig').hidden = !sig; $('sig').firstElementChild.className = 'a' + a; $('sigtext').textContent = t(['red', 'yellow', 'green'][a]); $('sigdist').textContent = t('metres', num(Math.max(0, d)));
  const st = L.st[stop ? stop.i : T.at]; $('nextlab').textContent = t(stop ? 'next' : 'standing'); $('nextname').textContent = name(st); $('mark').textContent = stop ? (stop.d > 1000 ? (stop.d / 1000).toFixed(1) + ' km' : t('metres', num(stop.d))) : '–'; $('cablate').textContent = T.late > 120 ? t('late', num(T.late / 60)) : t('ontime');
  let o = ''; if (T.state === 'dwell') o = T.dwell > 0 ? t('doors', Math.ceil(T.dwell)) : a ? t('bell') : t('waitred'); else if (T.v === 0 && a === 0 && d < 200) o = t('waitred'); else if (T.v < 0.1 && T.notch <= 0 && !job.warn) o = t('keys'); const w = S.st.walk.find(w => !w.off && w.t === T.path.at(-1).t && (w.s - T.s) * T.dir > 0 && (w.s - T.s) * T.dir < Math.min(700, S.visibility)); if (w) o = t('st_' + w.kind);
  $('order').textContent = o; $('order').classList.toggle('bad', !!w); if (T.state === 'dwell' && T.dwell <= 0 && !job.rung) { job.rung = true; sound.bell(); } if (T.state === 'run') job.rung = false;
  if (job.warn && T.v === 0) { job.warn = 0; $('warn').hidden = true; toast(t('spad2'), 'bad', 6000); }
}
function trip(T) { const D = job, row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`; return `<table>${row(t('stops'), D.stops)}${D.stops ? row(t('avgoff'), t('metres', (D.off / D.stops).toFixed(1))) : ''}${row(t('missedn'), T?.miss || 0)}${row(t('overs'), t('sec', num(T?.fast || 0)))}</table>`; }
function events() {
  for (const k of LINE_IDS) { const g = game.lines[k], list = g.events.splice(0); if (g === sim()) { if (!duo?.guest) list.forEach(onEvent); } else for (const e of list) { if (e.type === 'incident' && !job) toast(t('e_inc', t('l' + k), incName(e.c)), 'bad'); } }
}
function onEvent(e) {
  const S = sim(), L = S.L, mine = job?.kind === 'drive' && !job.over && e.id === job.id, far = duo?.host && e.id === duo.train; if (far) { net.send({ k: 'ev', e }); if (e.type === 'stopped') tally('stops'); }
  if (mine) job.lesson?.l.on?.(e, job.lesson.d);
  if (e.type === 'crowd') { if (!job) toast(t('e_crowd', stn(e.i)), 'bad'); }
  else if (e.type === 'flood') { const z = L.low[e.k], a = stn(z.i), b = stn(z.i + 1); toast(t(!e.up ? 'e_dry' : e.s === 2 && !L.two ? 'e_flood2' : 'e_flood1', a, b), e.s === 2 && e.up ? 'bad' : ''); }
  else if (e.type === 'switch' && (mine || e.id === sel.train) && e.to[0] !== 'C') toast(t('e_switch', e.id, stn(e.i)));
  else if (e.type === 'incident') { if (e.c.kind !== 'derail') { toast(`${incName(e.c)}. ${t('nearst', placeOf(e.c.s))}`, 'bad', 7000); if (!job && speed > 10) { speed = 10; speeds(); } } }
  else if (e.type === 'fixed') { if (!e.hand) toast(t('e_fixed', incName(e.c)), 'good'); }
  else if (e.type === 'stray') { if (!job) toast(`${t('st_' + e.w.kind)}. ${t('nearst', placeOf(e.w.s))}`, 'bad'); }
  else if (e.type === 'rush') toast(t('e_rush', stn(e.i)), 'bad');
  else if (e.type === 'mega') toast(e.on ? t('e_mega0', stn(e.a), stn(e.b)) : t('e_mega1'), e.on ? 'bad' : 'good', 7000);
  else if (e.type === 'dayend') endDay();
  else if (e.type === 'depart' && (mine || (cam.ride && cam.train === e.id) || (job?.kind === 'guard' && e.id === job.id))) { const T = S.train(e.id), s = T && S.nextStop(T); if (s) setTimeout(() => sound.announce(L.st[s.i]), 2500); }
  else if (mine && e.type === 'stopped') { job.stops++; job.off += Math.abs(e.d); toast(Math.abs(e.d) < 1.5 ? t('perfect') : t('stoppedat', Math.abs(e.d).toFixed(1)), 'good'); if (!job.lesson) { goal('g4'); tally('stops'); } if (Math.abs(e.d) < 0.3) badge('perfect'); }
  else if (mine && e.type === 'overshoot') { toast(t('missed', stn(e.i)), 'bad'); }
  else if (mine && e.type === 'spad') { note('iq_spad', num(S.train(e.id).v * 3.6)); sound.alarm(); if (job.lesson) return; if (e.n > 1) endDrive(`<h2>${t('offduty')}</h2><p>${t('offduty2')}</p>${trip(S.train(e.id))}`); else { job.warn = 1; $('warn').textContent = t('spad1'); $('warn').hidden = false; } }
  else if (mine && e.type === 'crash') { note(e.other ? 'iq_rear' : 'iq_buffer', num(e.v * 3.6)); sound.crash(); endDrive(`<h2>${t('crash')}</h2><p>${t(e.other ? 'crash2' : 'crash3', num(e.v * 3.6), rupees(e.other ? 2e6 : 1e6))}</p>${trip()}`, btn('inquiry', t('seeinq'))); }
  else if (mine && e.type === 'hit') { note('st_' + e.kind); if (job.lesson) return; sound.alarm(); endDrive(`<h2>${t('hit_t')}</h2><p>${t('hit_' + e.kind)}</p>${trip(S.train(e.id))}`); }
  else if (e.type === 'derail') { note(e.why === 'speed' ? 'iq_speed' : 'iq_points', num((rec.at(-1)?.trains.find(T => T.id === e.id)?.v || 0) * 3.6)); if (job?.lesson) return; sound.crash(); const h = `<h2>${t('derail_t')}</h2><p>${t('derail_2', e.id, placeOf(e.c.s))}</p>`, more = btn('inquiry', t('seeinq')); rec.who = e.id; if (mine) endDrive(h, more, false); else { if (job) return; cam.train = 0; cam.s = e.c.s; cam.dist = 130; speed = 1; speeds(); modal(h + `<div class="acts">${btn('shut', t('backline'), { main: 1 })}${more}</div>`); } }
  else if (mine && e.type === 'trip') { if (!job.lesson) tally('trips'); endDrive(`<h2>${t('tripdone')}</h2><p>${stn(e.i)}</p>${trip(S.train(e.id))}`); }
}

// ------------------------------------------------------------------ the accident inquiry
// The last two minutes of every train on this line, twice a second.
const rec = []; rec.notes = [];
const note = (k, ...a) => { rec.notes.push({ t: sim().st.t, k, a }); rec.who = job?.id || rec.who; };
function record() {
  const S = sim(), l = rec.at(-1); if (l && (S.st.t - l.t < 0.5 && S.st.t >= l.t)) return; if (l && (S.st.t < l.t || rec.id !== S.L.id)) { rec.length = 0; rec.notes.length = 0; } rec.id = S.L.id;
  const T0 = job?.id && S.train(job.id); if (T0 && T0.v > S.limit(T0) + 2.5 && !(rec.notes.at(-1)?.k === 'iq_fast' && S.st.t - rec.notes.at(-1).t < 30)) note('iq_fast', num(S.limit(T0) * 3.6));
  rec.push({ t: S.st.t, trains: S.st.trains.map(T => ({ id: T.id, type: T.type, kind: T.kind, dir: T.dir, s: T.s, v: T.v, state: T.state, path: T.path.map(p => ({ ...p })), ramps: T.ramps.map(r => ({ ...r })), ladies: T.ladies, lc: T.lc })) }); if (rec.length > 260) rec.shift(); while (rec.notes.length && rec.notes[0].t < rec[0].t) rec.notes.shift();
}
function startReplay() {
  const j = job; if (j) { job = null; clearJob(j); } if (rec.length < 4) return; const end = rec.at(-1).t + 3, a = Math.max(rec[0].t, end - 45); replay = { a, end, t: a, on: true, who: rec.who, list: rec.slice(), notes: rec.notes.filter(n => n.t >= a), ang: 0 }; panel = null; draw(); document.body.className = 'replay'; $('replay').hidden = false; world.first = true;
  $('rlist').innerHTML = replay.notes.map(n => `<li data-t="${n.t}"><b>${clock(n.t)}:${String(Math.floor(n.t % 60)).padStart(2, '0')}</b> ${t(n.k, ...n.a)}</li>`).join(''); $('rbar').max = end - a;
}
function endReplay() { replay = null; $('replay').hidden = true; document.body.className = ''; stats(); save(); }
$('rbar').addEventListener('input', e => { replay.t = replay.a + +e.target.value; replay.on = false; }); $('rp').addEventListener('click', () => acts.rplay()); $('rc').addEventListener('click', endReplay);
function replayView(dt) {
  const R = replay, S = sim(); if (R.on) { R.t = Math.min(R.end, R.t + dt); $('rbar').value = R.t - R.a; } for (const li of $('rlist').children) li.className = +li.dataset.t <= R.t ? 'on' : '';
  let k = R.list.findIndex(f => f.t > R.t); if (k < 0) k = R.list.length; const A = R.list[Math.max(0, k - 1)], B = R.list[Math.min(R.list.length - 1, k)], u = B.t > A.t ? Math.max(0, Math.min(1, (R.t - A.t) / (B.t - A.t))) : 0, trains = A.trains.map(T => { const N = B.trains.find(x => x.id === T.id); return N && N.dir === T.dir ? { ...T, s: T.s + (N.s - T.s) * u } : T; }), F = Object.create(S, { st: { value: { ...S.st, t: A.t, trains } } });
  const T = trains.find(T => T.id === R.who) || trains[0]; R.ang += dt * 0.07; if (T) { cam.s = T.s; cam.lat = S.lat(T, T.s); } cam.train = 0; cam.dist = 95; cam.pitch = 0.3; cam.yaw = Math.atan2(at(cam.s).tx, at(cam.s).tz) * 1 + Math.PI / 2 + Math.sin(R.ang) * 1.1 + 0.4; return F;
}

// ------------------------------------------------------------------ the guard
function startGuard() {
  const T = findTrain(x => Math.abs(x.end - x.at) > 6); if (!T) { toast(t('gone')); return; } T.guard = 2; panel = null; draw(); cam.ride = false; cam.train = 0; cam.look = 0; cam.nod = 0;
  const stuff = new THREE.Group(), man = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.1, 3, 8), new THREE.MeshLambertMaterial({ color: '#c8503c' })); man.visible = false; man.castShadow = true; stuff.add(man); world.scene.add(stuff);
  job = { kind: 'guard', id: T.id, stops: 0, bad: 0, stuff, man, run: -1, again: startGuard }; document.body.className = 'cab'; $('toasts').replaceChildren(); $('guard').hidden = false; $('task').hidden = false; $('task').textContent = t('g_goal'); sound.start();
}
function guardDo(what, side) {
  const T = guarded(); if (!T) return; const r = sim().guardDo(T, what, side), miss = k => { job.bad++; toast(t(k), 'bad'); };
  if (r === 'wrongside') miss('g_wrong'); else if (r === 'early') miss('g_early'); else if (r === 'doorsfirst') toast(t('g_first'), 'bad'); else if (r === 'opened' || r === 'closed') sound.doors(); else if (r === 'bell') { sound.bell(); job.stops++; if (job.stops >= 5) guardEnd(); }
  if (r === 'closed' && job.run > 0 && job.run < 1) miss('g_early'); if (r === 'opened') job.run = Math.random() < 0.55 ? 0 : -1; if (job?.bad > 2) guardEnd();
}
function guardEnd() { const ok = job.stops >= 5 && job.bad <= 2, j = job; if (ok) badge('guard'); endDrive(`<h2>${t(ok ? 'g_done' : 'offduty')}</h2><table><tr><td>${t('g_stops')}</td><td>${j.stops}</td></tr><tr><td>${t('g_mist')}</td><td>${j.bad}</td></tr></table>`); }
for (const [id, a] of [['gl', ['open', -1]], ['gr', ['open', 1]], ['gc', ['close']], ['gb', ['bell']]]) $(id).addEventListener('click', () => guardDo(...a)); $('gq').addEventListener('click', () => endDrive());
function guardHud(T, dt) {
  const S = sim(), sd = S.side(T), stop = S.nextStop(T); let o = '';
  if (T.state === 'layover' || T.state === 'unload') { guardEnd(); return; }
  if (T.state === 'dwell') {
    if (T.guard === 2 && T.dwell < 9 && job.run >= 0 && job.run < 1) { job.run += dt / 5.5; if (T.dwell < 1) T.dwell = 1; }
    o = T.guard === 1 ? t('g_arrived') : T.guard === 2 ? (job.run > 0 && job.run < 1 ? t('g_runner') : T.dwell > 0 ? t('g_wait', num(T.dwell * 38)) : t('g_ready')) : T.guard === 3 ? t('g_shut') : t('g_rung');
    job.man.visible = job.run > 0 && job.run < 1; if (job.man.visible) { const s = T.s - T.dir * (T.len - 12 + (1 - job.run) * 26) + T.dir * 0, x = S.L.lat[T.path[0].t] + sd * T.dir * (2.3 + (1 - job.run) * 2), a = at(s, x); job.man.position.set(a.x, 2.05 + Math.abs(Math.sin(job.run * 40)) * 0.12, a.z); }
  } else { o = t('g_moving'); job.man.visible = false; }
  $('order').textContent = ''; $('gtext').textContent = o; $('gstat').textContent = `${t('g_stops')}: ${job.stops} / 5   ${t('g_mist')}: ${job.bad}`; $('gname').textContent = T.state === 'dwell' ? stn(T.at) : stop ? stn(stop.i) : ''; $('glab').textContent = t(T.state === 'dwell' ? 'standing' : 'next');
}

// ------------------------------------------------------------------ work on foot
function walkJob(w, o) {
  panel = null; draw(); cam.ride = false; cam.train = 0; job = { kind: 'walk', walk: w, ...o }; document.body.className = 'walk'; $('toasts').replaceChildren(); $('walk').hidden = false; $('wtitle').textContent = o.title; $('card').hidden = true; $('joyk').style.transform = ''; sound.start(); document.activeElement?.blur(); world.first = true;
}
const wopt = () => ({ say: (k, kind = '', ...a) => toast(t(k, ...a), kind, 2600), sfx: k => k === 'hit' ? sound.hit(180, 0.25) : sound[k]?.(), wires: done => wiresCard(done) });
// A place to stand on the line: platforms are higher than the track.
function lineWalk(s, x, o = {}) {
  const S = sim(), L = S.L; return new Walk({ ...wopt(), scene: world.scene, cam: world.cam, at: L.at, z: s, x, yaw: 0, clamp: (X, Z) => [Math.max(-L.bed - 8, Math.min(L.bed + 8, X)), Math.max(s - 320, Math.min(s + 320, Z))], ground: (X, Z) => L.st.some(q => Math.abs(q.s - Z) < PLAT) && L.plats.some(([a, b]) => X > a && X < b) ? 1.25 : (Math.abs(X) < L.bed + 1 ? 0.28 : 0.02) + L.lift(Z), ...o });
}
function engineer(id) {
  const S = sim(), c = S.st.inc.find(c => c.id === id); if (!c || job) return; const L = S.L, lat = L.lat[c.t] ?? 0, side = lat < 0 ? -1 : 1, T = c.T && S.train(c.T); c.until = Math.max(c.until, S.st.t + 1200);
  const s0 = c.kind === 'train' && T ? T.s - T.dir * 30 : c.s - 16, w = lineWalk(s0, side * (L.bed + 1)); w.yaw = -side * 0.5; if (!T && (c.kind === 'train' || c.kind === 'derail')) { w.close(); return; }
  w.end = ok => { const j = job; job = null; clearJob(j); if (ok) { S.fix(c.id, true); tally('fixed'); sound.chime(); toast(t('j_done') + ' ' + t('j_prize', rupees(1e5)), 'good', 6000); } cam.s = c.s; cam.dist = 160; speed = 1; speeds(); stats(); save(); promote(); };
  walkJob(w, { title: incName(c), danger: 1, inc: c.id }); world.hide = c.id; w.run(JOBS[c.kind](w, S, c));
}
function nightShift() {
  modal(); const S = sim(), st = S.st, L = S.L, big = L.cross.filter(i => i > 0 && i < L.last && !L.creeks.some(k => Math.abs(k.s - L.st[i].s) < 900)), i = rnd(big); st.trains = []; st.t = 25.5 * 3600; world.sim = S; const w = lineWalk(L.st[i].s - 150, -L.bed - 1, { limit: 330, clamp: (X, Z) => [Math.max(-L.bed - 8, Math.min(L.bed + 8, X)), Math.max(L.st[i].s - 345, Math.min(L.st[i].s + 345, Z))] }), jobs = nightJobs(w, S, i), n = jobs.length;
  w.end = () => { const j = job; job = null; clearJob(j); const k = w.good; st.track = Math.min(1, st.track + 0.07 * k); if (k >= n - 1) badge('night'); modal(`<h2>${t('nightshift')}</h2><p>${t('night3', k, n)}</p><div class="row"><span>${t('trackst')}</span><b>${num(st.track * 100)}%</b></div><div class="bar"><i style="width:${st.track * 100}%"></i></div><div class="acts">${btn('nextday', t('nextday'), { main: 1 })}</div>`); save(); };
  w.each = () => { st.t = 25.5 * 3600 + Math.min(1, w.t / 330) * 2.75 * 3600; }; walkJob(w, { title: `${t('nightshift')}, ${stn(i)}`, still: 1, clock: 1, count: n }); w.run([jobs]); toast(t('night2'), '', 8000);
}
function dabbaRun() {
  const S = sim(), T = findTrain(x => x.at > 0 && x.at < S.L.last && x.type !== 'ex' && !S.L.creeks.some(k => Math.abs(k.s - S.L.st[x.at].s) < k.half)); if (!T) { toast(t('gone')); return; } const marks = ['#c8202c', '#2f6ed8', '#2f8f4e', '#e3b23c'].sort(() => Math.random() - 0.5), sd = S.side(T) * T.dir, x = S.L.lat[T.path[0].t] + sd * 4.2, w = lineWalk(T.s - T.dir * CAR * 3.5 - T.dir * 6, x, { limit: 60 }); w.yaw = T.dir > 0 ? Math.PI : 0;
  w.end = ok => { const j = job; job = null; clearJob(j); if (ok) { badge('dabba'); S.st.rep = Math.min(100, S.st.rep + 1); game.co.cash += 2e4; S.st.stats.other += 2e4; } else sound.doors(); modal(`<h2>${t('jb_dabba')}</h2><p>${ok ? t('d_done') : t('d_late', w.loaded || 0)}</p><div class="acts">${btn('shut', t('backline'), { main: ok })}${btn('dabba2', t('oncemore'), { main: !ok })}</div>`); stats(); save(); };
  walkJob(w, { title: `${t('jb_dabba')}, ${stn(T.at)}`, still: 1 }); w.spots = dabba(w, S, T, marks); w.total = 0; toast(t('d_goal'), '', 7000);
}
acts.dabba2 = () => { modal(); dabbaRun(); };
function carshed() {
  const S = sim(), f = worst(), w = rooms.shed(wopt(), f.type); w.end = ok => { const j = job; job = null; clearJob(j); if (ok) { f.wear = 0.03; const T = S.train(f.id); if (T) T.wear = 0.03; tally('shed'); sound.chime(); modal(`<h2>${t('s_done', t('train'), f.id)}</h2><p>${t('s_done2')}</p><div class="acts">${btn('shut', t('backline'), { main: 1 })}</div>`); } stats(); save(); promote(); };
  walkJob(w, { title: `${t('jb_shed')}: ${typeName(f.type)} ${f.id}`, room: 1, still: 1 });
}
function ticketRound() {
  const S = sim(), L = S.L, T = S.st.trains.find(T => T.state === 'run' && T.kind !== 'X' && T.dir > 0 && T.end - T.at > 2 && T.at > 1) || { id: 1, at: 4, end: 9, dir: 1 }, day = game.co.day, now = S.st.t, first = Math.random() < 0.4, n = 12, w = rooms.coach(wopt(), n); let right = 0, seen = 0;
  const make = bad => { const k = { from: Math.random() * T.at | 0, to: Math.min(L.last, T.at + 1 + (Math.random() * (T.end - T.at) | 0)), pass: Math.random() < 0.45, cls: first ? 1 : Math.random() < 0.8 ? 2 : 1, day, time: now - 300 - Math.random() * 2400, until: day + 1 + (Math.random() * 20 | 0), bad }; if (bad === 'date') { if (k.pass) k.until = day - 1 - (Math.random() * 5 | 0); else k.time = now - 4500 - Math.random() * 6000; } if (bad === 'far') k.to = Math.max(1, T.at - (Math.random() * 2 | 0)), k.from = Math.min(k.from, k.to - 1); if (bad === 'class') k.cls = 2; return k; };
  const kinds = ['date', 'far', 'none', ...(first ? ['class', 'class'] : ['date']), 'far']; const list = Array.from({ length: n }, (_, k) => make(k < 5 ? kinds[k] : '')).sort(() => Math.random() - 0.5);
  const show = (k, done) => { const c = $('card'); c.hidden = false; c.innerHTML = `<p class="mut">${t(first ? 'tc_first' : 'tc_now', day, clock(now), stn(T.end), stn(T.at))}</p>${k.bad === 'none' ? `<p class="says">${t('tc_none')}</p>` : `<div class="ticket"><b>${t(k.pass ? 'tc_pass' : 'tc_single')}</b><span>${t('tc_class' + k.cls)}</span><strong>${t('between', stn(k.from), stn(k.to))}</strong><span>${k.pass ? t('tc_until', k.until) : t('tc_issued', k.day, clock(k.time))}</span></div>`}<p class="mut">${t('tc_rule')}</p><div class="acts">${btn('ticket:1', t('tc_ok'))}${btn('ticket:0', t('tc_fine'))}</div>`; c.querySelector('button').focus(); job.judge = v => { const ok = !!v === !k.bad; seen++; if (ok) { right++; if (k.bad) { game.co.cash += 250; S.st.stats.other += 250; } } toast(ok ? t('tc_right') : t(k.bad ? 'tc_w_' + k.bad : 'tc_w_ok'), ok ? 'good' : 'bad'); job.judge = null; c.hidden = true; done(); }; };
  w.end = ok => { const j = job; job = null; clearJob(j); if (seen) { if (right >= n - 1) badge('tc'); modal(`<h2>${t('jb_tc')}</h2><p>${t('tc_res', right, seen)}</p><div class="acts">${btn('shut', t('backline'))}${btn('tc2', t('oncemore'), { main: 1 })}</div>`); } stats(); save(); };
  walkJob(w, { title: t('jb_tc'), room: 1, still: 1, count: n }); w.run([w.who.map((p, k) => ({ ...p, r: 1.5, kind: 'card', say: 'tc_ask', open: done => show(list[k], done) }))]);
}
acts.tc2 = () => { modal(); ticketRound(); };
function bagHunt() {
  const w = rooms.coach(wopt(), 9), cs = Object.keys(rooms.BAGS), bands = { yellow: '#ffd400', white: '#f2f2f2', red: '#c8202c' }, all = cs.flatMap(c => Object.keys(bands).filter(b => b !== c).map(b => [c, b])).sort(() => Math.random() - 0.5).slice(0, 8), mine = rnd(all), zs = [-8.3, -6.9, -3.4, -2, 2, 3.4, 6.9, 8.3];
  const spots = all.map(([c, b], k) => { const x = (k % 2 ? 1 : -1) * 1.3, z = zs[k]; w.bag(c, bands[b], x, z); return { x: x * 0.9, z, y: 2.1, r: 1.5, kind: 'try', say: 'bag_ask', k, ok: () => { if (all[k] === mine) { w.spots = []; w.finish(true); return false; } w.say('bag_no', 'bad'); w.spots = w.spots.filter(p => p.k !== k); return false; } }; });
  w.end = ok => { const j = job; job = null; clearJob(j); if (ok) { sim().st.rep = Math.min(100, sim().st.rep + 1); sound.chime(); modal(`<h2>${t('jb_bag')}</h2><p>${t('bag_yes')}</p><div class="acts">${btn('shut', t('backline'), { main: 1 })}</div>`); } stats(); save(); };
  walkJob(w, { title: t('bag_find', t('c_' + mine[0]), t('c_' + mine[1])), room: 1, still: 1 }); w.total = 0; w.spots = spots;
}
// Join each wire on the left to the one of its own colour on the right.
function wiresCard(done) {
  const c = $('card'), W = ['#e0332a', '#f2c21b', '#2f9e44', '#2f6ed8'], a = [...W].sort(() => Math.random() - 0.5), b = [...W].sort(() => Math.random() - 0.5), got = new Set(); let pick = null; c.hidden = false;
  const show = () => { c.innerHTML = `<h3>${t('wiretitle')}</h3><svg viewBox="0 0 320 230" id="wires">${a.map((q, i) => `<rect x="0" y="${14 + i * 54}" width="86" height="36" rx="6" fill="${q}" stroke="${pick === q ? '#21122a' : '#fff'}" stroke-width="5" tabindex="0" role="button" aria-label="${i + 1}" data-w="${q}"/>`).join('')}${b.map((q, i) => `<rect x="234" y="${14 + i * 54}" width="86" height="36" rx="6" fill="${q}" stroke="#fff" stroke-width="5" tabindex="0" role="button" aria-label="${i + 1}" data-v="${q}"/>`).join('')}${[...got].map(q => `<path d="M86 ${32 + a.indexOf(q) * 54}C160 ${32 + a.indexOf(q) * 54} 160 ${32 + b.indexOf(q) * 54} 234 ${32 + b.indexOf(q) * 54}" stroke="${q}" stroke-width="10" fill="none"/>`).join('')}</svg>`; };
  const hit = e => { const d = e.target.dataset; if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return; if (d.w && !got.has(d.w)) pick = d.w; else if (d.v && pick) { if (d.v === pick) { got.add(pick); sound.click(); } else sound.hit(300, 0.4); pick = null; } else return; e.preventDefault(); e.stopPropagation(); show(); if (got.size === 4) setTimeout(() => { c.onclick = c.onkeydown = null; c.hidden = true; if (job) done(); }, 450); }; c.onclick = hit; c.onkeydown = hit; show();
}
// Keeps the walker off the track when a train comes.
function danger(w) {
  const S = sim(); for (const T of S.st.trains) { if (T.state === 'derailed' || T.v < 1) continue; const x = S.lat(T, w.z), d = (w.z - T.s) * T.dir, side = Math.abs(w.x - x); if (side > 2.2 || w.lift > 2) continue; if (d > 0 && d < 260 && !(w.horn > w.t)) { w.horn = w.t + 6; sound.horn(); toast(t('j_train'), 'bad', 3500); } if (d < 7 && d > -T.len && side < 1.9) { w.x = x + (w.x >= x ? 1 : -1) * 2.6; toast(t('j_pulled'), 'bad'); } }
}
function walkHud(w) {
  const p = w.near, n = w.spots.length, q = p || w.spots.reduce((a, s) => !a || Math.hypot(s.x - w.x, s.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? s : a, null); if (!q) return; const d = Math.hypot(q.x - w.x, q.z - w.z);
  $('wtext').textContent = q.say ? t(q.say) : ''; $('wdist').textContent = p ? (job.count ? t('ofdone', job.count - n, job.count) : '') : t('away', Math.ceil(d)); const left = w.limit ? Math.max(0, w.limit - w.t) : 0; $('wtime').textContent = job.clock ? clock(sim().st.t) : w.limit ? ms(left) : '';
  const A = $('wact'); A.disabled = !p; A.querySelector('b').textContent = p ? t(p.kind === 'gauge' ? 'act_gauge' : p.kind === 'crank' ? 'act_crank' : p.kind === 'press' || p.kind === 'try' || p.kind === 'card' ? 'act_press' : 'act_hold') : t('away', Math.ceil(d)); $('wgauge').classList.toggle('g', p?.kind === 'gauge'); $('wgauge').firstElementChild.style.width = Math.min(100, w.val * 100) + '%'; $('wgauge').style.visibility = p && p.kind !== 'press' && p.kind !== 'try' && p.kind !== 'card' ? 'visible' : 'hidden'; if (p?.kind === 'paint' && w.far) $('wdist').textContent = t('s_far');
  if (w.hiss) sound.hiss(Math.max(0, 1 - Math.hypot(w.hiss.x - w.x, w.hiss.z - w.z) / 45) ** 2); else sound.hiss(w.spray ? 0.35 : 0); w.spray = 0;
}
{ const A = $('wact'), dn = e => { e.preventDefault(); A.setPointerCapture?.(e.pointerId); job?.walk?.press(true); }, up = () => job?.walk?.press(false); A.addEventListener('pointerdown', dn); for (const k of ['pointerup', 'pointercancel']) A.addEventListener(k, up); $('bw').addEventListener('click', () => acts.leavejob());
  const J = $('joy'), mv = e => { const b = J.getBoundingClientRect(), r = b.width / 2; let x = (e.clientX - b.left - r) / r, y = (e.clientY - b.top - r) / r; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } if (job?.walk) job.walk.move = [x, y]; $('joyk').style.transform = `translate(${x * r * 0.6}px,${y * r * 0.6}px)`; }; J.addEventListener('pointerdown', e => { J.setPointerCapture(e.pointerId); mv(e); }); J.addEventListener('pointermove', e => { if (J.hasPointerCapture(e.pointerId)) mv(e); }); for (const k of ['pointerup', 'pointercancel']) J.addEventListener(k, () => { if (job?.walk) job.walk.move = [0, 0]; $('joyk').style.transform = ''; }); }

// ------------------------------------------------------------------ school and challenges
function startLesson(k) { const L = lesson(k); if (!L) { toast(t('gone')); return; } swap(L.g); speed = 1; startDrive(L.T, L); }
function lessonWatch(T, dt) {
  const L = job.lesson, r = L.l.watch(T, L.d, sim(), dt); if (!r) return; const ok = r === 'pass', k = L.k; if (ok) { const co = real().co; co.school ||= {}; if (!co.school[L.l.id]) { co.school[L.l.id] = 1; tally('school'); } if (LESSONS.every(q => co.school[q.id])) badge('school'); sound.chime(); }
  const j = job; j.over = true; clearJob(j); modal(`<h2>${t(ok ? 'passed' : 'failed')}</h2><p>${t('q_' + L.l.id)}${ok ? '' : '. ' + t(r)}</p><div class="acts">${btn('lessonback', t('back'))}${ok && k < LESSONS.length - 1 ? btn('nextlesson:' + (k + 1), t('nextlesson'), { main: 1 }) : btn('again', t(ok ? 'again' : 'retry'), { main: 1 })}</div>`);
}
acts.lessonback = () => { modal(); leaveJob(); panel = null; open('school'); promote(); }; acts.nextlesson = k => { modal(); job = null; startLesson(+k); };
function startChal(k) { const c = CHALLENGES[k], kept = store.get(CHSAVE), g = kept?.id === c.id ? new Game(kept.game) : c.make(); g.only = 'W'; swap(g); chal = { c }; speed = 10; speeds(); stats(); toast(t('c_' + c.id + '2'), '', 9000); if (g.ended) endDay(true); }
function judge() {
  const r = chal.c.check(game); if (!r) return false; const c = chal.c, j = job; if (j) { job = null; clearJob(j); } store.del(CHSAVE); const ok = r === 'won', co = own.co; restore(); if (ok) { co.won ||= {}; if (!co.won[c.id]) { co.won[c.id] = 1; tally('challenges'); } if (c.id === 'july') badge('july'); sound.chime(); }
  modal(`<h2>${t(r)}</h2><p>${t('c_' + c.id)}</p><div class="acts">${btn('shut', t('backline'), { main: ok })}${btn('chalagain:' + CHALLENGES.indexOf(c), t('retry'), { main: !ok })}</div>`); promote(); save(); return true;
}
acts.chalagain = k => { modal(); startChal(+k); };

// ------------------------------------------------------------------ two players
function duoHost() {
  duo = { host: 1 }; speed = 1; speeds(); goals(); const fail = () => { if (!duo) return; duoEnd(); toast(t('tw_err'), 'bad'); };
  net.host({ code: c => { duo.code = c; draw(true); }, error: fail, open() {}, close: () => { if (duo) { const T = sim().train(duo.train); if (T) { T.you = 0; T.notch = 0; } duo.train = 0; toast(t('tw_gone'), 'bad'); draw(true); } }, data(m) {
    if (!duo) return; const S = sim(), T = S.train(duo.train);
    if (m.k === 'hello') { const N = findTrain(); if (!N) return; N.you = 1; N.notch = 0; N.spad = 0; N.fast = 0; N.miss = 0; duo.train = N.id; net.send({ k: 'go', line: game.cur, co: { day: game.co.day, ev: game.co.ev, diff: game.co.diff }, id: N.id, st: net.pack(S) }); acts.duoshow(); badge('team'); draw(true); }
    else if (m.k === 'in' && T) T.notch = Math.max(-6, Math.min(4, +m.n || 0)); else if (m.k === 'horn' && T) { sound.horn(); S.shoo(T.s, T.dir); } else if (m.k === 'msg' && m.m >= 0 && m.m < 7) { toast(t('from_driver', t('m' + (m.m | 0)))); sound.chime(); }
  } }).catch(fail);
}
function duoJoin(code) {
  if (!/^[a-z]{5}$/i.test((code || '').trim())) { toast(t('tw_err'), 'bad'); return; } const mine = game; toast(t('tw_conn')); duo = { guest: 1, mine }; const fail = () => { if (!duo) return; duoEnd(); toast(t('tw_err'), 'bad'); };
  net.join(code, { error: fail, open: () => net.send({ k: 'hello' }), close: () => { if (duo) { duoEnd(); toast(t('tw_gone'), 'bad'); } }, data(m) {
    if (!duo) return;
    if (m.k === 'go' && LINES[m.line]) { store.set(SAVE, mine.save()); const g = new Game(null, { line: m.line }); Object.assign(g.co, m.co); g.co.calm = true; g.only = m.line; game = g; net.unpack(g.sim, m.st, 0, 0); world.sim = g.sim; world.setLine(m.line); duo.train = m.id; speed = 1; const T = g.sim.train(m.id); if (T) { startDrive(T); badge('team'); } }
    else if (m.k === 'st' && duo.train) { const T = sim().train(duo.train); net.unpack(sim(), m.st, duo.train, T?.notch || 0); }
    else if (m.k === 'ev') onEvent(m.e); else if (m.k === 'msg' && m.m >= 0 && m.m < 7) { toast(t('from_control', t('m' + (m.m | 0))), '', 6000); sound.chime(); }
  } }).catch(fail);
}
function duoEnd() { const d = duo; duo = null; net.leave(); const j = job; if (j) { job = null; clearJob(j); } if (d?.host) { const T = sim().train(d.train); if (T) { T.you = 0; T.notch = 0; } } if (d?.guest && game !== d.mine) { game = d.mine; world.sim = sim(); world.setLine(game.cur); home(); } speed = 30; speeds(); goals(); draw(true); stats(); save(); }

// ------------------------------------------------------------------ the live line map
const strip = $('strip'), pen = strip.getContext('2d'); let SW = 1180, SH = 150;
const SX = i => 46 + i * (SW - 92) / sim().L.last;
const sx = s => { const L = sim().L; if (s <= 0) return SX(0) + s / 1200 * 50; for (let i = 1; i < L.n; i++) if (s < L.st[i].s) return SX(i - 1) + (s - L.st[i - 1].s) / (L.st[i].s - L.st[i - 1].s) * (SX(1) - SX(0)); return SX(L.last) + (s - L.st[L.last].s) / 1200 * 50; };
const rows = () => { const m = SH / 2; return sim().L.two ? { DS: m - 9, US: m + 9, C: m } : { DS: m - 20, US: m - 8, C: m, DF: m + 8, UF: m + 20 }; };
function drawStrip() {
  const S = sim(), L = S.L, g = pen, r = devicePixelRatio || 1, Y = rows(), m = SH / 2; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, SW, SH);
  const x0 = sx(cam.s), vw = Math.max(18, cam.dist / 1500 * 60); g.fillStyle = '#ffe98a'; g.fillRect(x0 - vw / 2, 32, vw, SH - 64);
  for (const c of L.creeks) { const a = sx(c.s - c.half), b = sx(c.s + c.half), w = Math.max(9, b - a); g.fillStyle = '#9cc7de'; g.fillRect((a + b) / 2 - w / 2, m - 30, w, 60); }
  L.low.forEach((z, k) => { const W = S.st.low[k]; if (W.depth > 1) { g.fillStyle = W.depth > (L.two ? 40 : 20) ? '#3f86c6' : '#a9cdea'; g.fillRect(sx(L.st[z.i].s) + 12, m - 27, SX(1) - SX(0) - 24, 54); } });
  for (const t of L.tracks) { g.fillStyle = t[1] === 'S' ? '#5b1d6c' : '#c2468f'; g.fillRect(SX(0) - 12, Y[t] - 1.5, SX(L.last) - SX(0) + 24, 3); }
  for (const c of S.st.shut) if (c.mega) { g.fillStyle = '#d02c22'; for (const t of c.t) for (let x = sx(c.a); x < sx(c.b); x += 9) g.fillRect(x, Y[t] - 3, 5, 6); }
  for (const s of Object.values(L.sig)) { const a = S.aspect(s); if (a === 2) continue; g.fillStyle = a ? '#e9a800' : '#d02c22'; g.beginPath(); g.arc(sx(s.at), Y[s.t] + (DIR[s.t] > 0 ? -5 : 5), 2.2, 0, 7); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const st of L.st) { const x = SX(st.i), up = st.i % 2 === 0, f = S.waiting(st.i) / S.capacity(st.i), on = panel === 'station' && sel.station === st.i; g.fillStyle = '#fff'; g.strokeStyle = '#21122a'; g.lineWidth = 2; g.beginPath(); g.roundRect(x - 5, m - 25, 10, 50, 5); g.fill(); g.stroke(); const h = Math.min(1, f) * 46; g.fillStyle = f > 0.85 ? '#d02c22' : '#8a5a9c'; g.beginPath(); g.roundRect(x - 3, m + 23 - h, 6, h, 3); g.fill(); g.font = `${st.cross ? 800 : 600} ${st.cross ? 15 : 14}px Mukta, sans-serif`; const y = up ? 20 : SH - 19, w = g.measureText(name(st)).width; if (on) { g.fillStyle = '#ffd400'; g.fillRect(x - w / 2 - 6, y - 12, w + 12, 23); } g.fillStyle = '#21122a'; g.fillText(name(st), x, y); }
  for (const T of S.st.trains) { const k = T.path.at(-1).t, x = sx(T.s - T.dir * T.len / 2), y = Y[k] ?? m, w = 15, you = job?.id === T.id || duo?.train === T.id; g.fillStyle = T.broken || T.state === 'derailed' || T.red > 20 ? '#d02c22' : sel.train === T.id || you ? '#ffd400' : T.kind === 'X' ? '#2e6fb0' : '#21122a'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; if (sel.train === T.id) g.strokeStyle = '#21122a'; g.beginPath(); g.moveTo(x - T.dir * w / 2, y - 5); g.lineTo(x + T.dir * (w / 2 - 4), y - 5); g.lineTo(x + T.dir * (w / 2 + 2), y); g.lineTo(x + T.dir * (w / 2 - 4), y + 5); g.lineTo(x - T.dir * w / 2, y + 5); g.closePath(); g.fill(); g.stroke(); }
  for (const c of [...S.st.inc, ...S.st.walk.filter(w => !w.off)]) { const x = sx(c.s), y = (Y[c.t] ?? m) - 13; g.fillStyle = '#d02c22'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y + 7); g.lineTo(x - 9, y + 7); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = '800 12px Mukta, sans-serif'; g.fillText('!', x, y + 1.5); }
}
strip.addEventListener('click', e => {
  const S = sim(), L = S.L; sound.start(); const b = strip.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, Y = rows(); let best = null, d0 = 15;
  if (Math.abs(y - SH / 2) < 30) for (const T of S.st.trains) { const d = Math.hypot(sx(T.s - T.dir * T.len / 2) - x, ((Y[T.path.at(-1).t] ?? SH / 2) - y) * 0.8); if (d < d0) { d0 = d; best = T; } }
  if (best) { sel.train = best.id; cam.train = best.id; cam.ride = false; if (cam.dist > 700) cam.dist = 320; panel = 'train'; } else { let i = 0; for (let k = 1; k < L.n; k++) if (Math.abs(SX(k) - x) < Math.abs(SX(i) - x)) i = k; sel.station = i; sel.train = 0; cam.train = 0; cam.ride = false; cam.s = L.st[i].s; cam.lat = 0; if (cam.dist > 600 || cam.dist < 120) cam.dist = 330; panel = 'station'; if (L.st[i].en === 'Dadar') goal('g1'); }
  nav(); draw(true); drawStrip();
});

// ------------------------------------------------------------------ camera
const C = $('c'), touch = new Map(); let pinch = 0, moved = 0;
C.addEventListener('pointerdown', e => { C.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; if (job?.walk?.near?.kind === 'paint' && e.pointerType === 'mouse') job.walk.press(true); });
C.addEventListener('pointermove', e => {
  const p = touch.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
  if (job?.walk) { job.walk.look(dx, dy); return; }
  if (touch.size > 1) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
  if (job || cam.ride) { cam.look = Math.max(-2.6, Math.min(2.6, (cam.look || 0) - dx * 0.004)); cam.nod = Math.max(-0.5, Math.min(0.5, (cam.nod || 0) - dy * 0.003)); return; }
  if (e.buttons & 2 || e.shiftKey) { pan(dx, dy); return; }
  cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.06, Math.min(1.45, cam.pitch + dy * 0.005));
});
for (const k of ['pointerup', 'pointercancel']) C.addEventListener(k, e => { touch.delete(e.pointerId); pinch = 0; if (job?.walk) job.walk.press(false); if (moved < 6 && document.body.classList.contains('photo')) acts.unphoto(); });
C.addEventListener('contextmenu', e => e.preventDefault());
C.addEventListener('wheel', e => { e.preventDefault(); if (job) return; if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) pan(-(e.deltaX || e.deltaY), 0); else zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: false });
const zoom = k => { cam.dist = Math.max(28, Math.min(1900, cam.dist * k)); };
function pan(dx, dy) { cam.train = 0; const L = sim().L, a = at(cam.s), k = cam.dist / innerHeight * 1.1, X = Math.cos(cam.yaw), Z = -Math.sin(cam.yaw), wx = -dx * X * k - dy * Math.sin(cam.yaw) * k, wz = -dx * Z * k - dy * Math.cos(cam.yaw) * k; cam.s = Math.max(-200, Math.min(L.st[L.last].s + 300, cam.s + wx * a.tx + wz * a.tz)); cam.lat = Math.max(-500, Math.min(500, cam.lat + wx * -a.tz + wz * a.tx)); }
function size() { const b = $('line'), bars = document.body.className === '', top = bars ? $('top').offsetHeight : 0, w = innerWidth, h = innerHeight - top - (bars ? b.offsetHeight : 0); C.style.top = top + 'px'; C.style.height = h + 'px'; world?.resize(w, h); if (job?.walk?.cam) { job.walk.cam.aspect = w / h; } SW = Math.max(b.clientWidth, sim().L.n * 54); SH = innerWidth <= 700 ? 118 : 150; const r = devicePixelRatio || 1; strip.style.width = SW + 'px'; strip.width = SW * r; strip.height = SH * r; }
addEventListener('resize', size); new MutationObserver(size).observe(document.body, { attributeFilter: ['class'] });

let fs = cam.s, fl = 0;
function camera(dt) {
  const S = sim(), L = S.L, K = world.cam, v = { dist: cam.dist, yaw: cam.yaw, write: !replay && ((T, m) => [`${name(L.st[T.end])} ${t(T.pair === 'S' ? 'slow' : 'fast')}`, m < 0.5 ? t('now') : Math.ceil(m) + "'"]) }, D = driven(), G = guarded(), W = job?.walk;
  if (W) { const q = W.update(dt); if (!job) return v; if (job.room) return { room: W }; if (job.danger) danger(W); K.far = 7000; world.setFocus(q.fx, q.fz); cam.s = fs = W.z; fl = cam.lat = 0; world.stream(W.z, 900, world.first); world.first = false; const b = world.beam; b.position.copy(K.position); b.target.position.copy(K.position).add(new THREE.Vector3(W.dir[0], -0.12, W.dir[1]).multiplyScalar(20)); return Object.assign(v, q); }
  if (D || G || (cam.ride && S.train(cam.train))) {
    const T = D || G || S.train(cam.train), s = G ? S.tail(T) + T.dir * 1.2 : T.s - T.dir * (D ? 1.25 : 58), l = S.lat(T, s), a = at(s, l), f = at(s + T.dir * 12, S.lat(T, s + T.dir * 12), {}), yaw = Math.atan2(-(f.x - a.x), -(f.z - a.z)), side = D ? -0.32 : G ? S.side(T) * 2.05 : 2.15, rx = Math.cos(yaw), rz = -Math.sin(yaw), shake = T.v * 0.00045, y = L.lift(s);
    K.position.set(a.x + rx * side, (D ? 3.05 : 3.3) + y + Math.sin(world.time * 23) * shake, a.z + rz * side); K.rotation.set((cam.nod || 0) - (D ? 0.03 : 0.02) + (L.lift(s + T.dir * 12) - y) / 12, yaw + (cam.look || 0) * (D ? 0.5 : 1) - (D ? 0 : G ? S.side(T) * 0.16 : 0.12), Math.sin(world.time * 7) * shake * 0.3, 'YXZ');
    K.fov = innerWidth < innerHeight ? 74 : 60; K.near = 0.25; K.far = 7000; K.updateProjectionMatrix(); world.setFocus(a.x, a.z); v.dist = 12; v.cab = D ? T.id : 0; v.foot = G ? 1 : 0; v.notch = T.notch; v.v = T.v; v.yaw = yaw; fs = s; cam.s = s;
    if (D || G) { const b = world.beam; b.position.copy(K.position); b.target.position.set(f.x * 6 - a.x * 5, 0.5 + y, f.z * 6 - a.z * 5); }
    world.stream(s, 1800, world.first); world.first = false; return v;
  }
  const F = cam.train && S.train(cam.train); if (cam.train && !F) cam.train = 0;
  if (F) { cam.s = F.s - F.dir * Math.min(F.len / 2, cam.dist / 3); cam.lat += (S.lat(F, cam.s) - cam.lat) * 0.1; }
  const jump = Math.abs(cam.s - fs) > 3000 || world.first, k = F && !jump ? 1 - Math.exp(-dt * 14) : 1 - Math.exp(-dt * 6); fs = jump ? cam.s : fs + (cam.s - fs) * k; fl += (cam.lat - fl) * k;
  const a = at(fs, fl), h = Math.sin(cam.pitch) * cam.dist, r = Math.cos(cam.pitch) * cam.dist, up = L.lift(fs);
  // Low down, the camera stays between the boundary walls and out of people's flats.
  const ox = Math.sin(cam.yaw) * r, oz = Math.cos(cam.yaw) * r, e = at(fs + ox * a.tx + oz * a.tz, 0, {}), ac = (a.x + ox - e.x) * -e.tz + (a.z + oz - e.z) * e.tx, room = 25 + L.off + Math.max(0, h - 30) * 5, lat = Math.max(-room, Math.min(room, ac)) - ac;
  K.position.set(a.x + ox - e.tz * lat, Math.max(5, h + 3) + up, a.z + oz + e.tx * lat); K.up.set(0, 1, 0); K.lookAt(a.x, 3 + up, a.z); K.fov = 45; K.near = Math.max(0.5, cam.dist / 120); K.far = 9000; K.updateProjectionMatrix();
  world.setFocus(a.x, a.z); world.stream(fs, cam.dist, jump); world.first = false; return v;
}

// ------------------------------------------------------------------ the loop
let last = 0, tick = 0, saveT = 0, sendT = 0, slowT = 0;
// Small things checked about once a second.
function slow() {
  if (mode !== 'play') return; if (chal && !replay && $('modal').hidden && !game.ended && judge()) return; if (!job && !duo) promote();
  const S = sim(), h = S.st.t / 3600; if (!own && !duo && !job && !replay && speed && $('modal').hidden && h > 7 && h < 22 && S.st.t > job0.medAt) { if (job0.medAt && S.st.t - job0.medAt < 7200) { const m = game.sick(); if (m) { job0.med = m; modal(`<h2>${t('med', m.T)}</h2><p>${t('med2')}</p>${m.out.map((c, k) => `<div class="job"><span><b>${stn(c.i)}</b><br><span class="mut">${t('med3', c.ride, c.road)}</span></span>${btn('med:' + k, t('medhere'), { label: stn(c.i) })}</div>`).join('')}`); } } job0.medAt = S.st.t + 7200 + Math.random() * 14400; } if (S.st.t < job0.medAt - 30000) job0.medAt = 0;
  // Hawkers and the crowd, when you are close to a busy platform.
  if (!job && cam.dist < 130 && speed === 1) { const i = S.L.st.findIndex(q => Math.abs(q.s - cam.s) < PLAT); if (i >= 0) { sound.murmur(Math.min(1, S.waiting(i) / S.capacity(i) * 1.6)); if (S.st.up[i].stall && Math.random() < 0.12) sound.hawker(); return; } } sound.murmur(0);
}
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  const D = driven(), stop = (!$('modal').hidden && !duo) || (document.hidden && !duo) || !!replay || job?.still;
  if (mode === 'title') { cam.s += dt * 9; cam.yaw = 2.35 + Math.sin(now / 16000) * 0.25; sim().tick(dt); sim().events.length = 0; }
  else if (!stop) { game.tick(dt * (duo || job?.walk ? 1 : D ? (D.state === 'dwell' && D.dwell > 6 ? 4 : 1) : guarded() ? (guarded().state === 'run' && guarded().v > 12 ? 3 : 1) : speed)); if (!duo?.guest) record(); events(); }
  if (job?.inc && !sim().st.inc.some(c => c.id === job.inc)) { const j = job; job = null; clearJob(j); }
  let S = sim(); if (replay) S = replayView(dt); const v = camera(dt); if (v.room) { const c = v.room.cam; world.r.render(v.room.scene, c); } else world.update(S, v, dt);
  const Q = driven(), G = guarded(); if (Q) { cabHud(Q); if (job.lesson && !stop) lessonWatch(Q, dt); } if (G && !stop) guardHud(G, dt); if (job?.walk) walkHud(job.walk); else sound.hiss(0);
  const R = (cam.ride && sim().train(cam.train)) || G; sound.update(dt, Q ? Q.v : R ? R.v : 0, Q ? Q.notch > 0 : R ? R.v > 1 : 0, mode === 'title' || stop || job?.room ? 0 : sim().rain, !!(Q || R) && !stop);
  tick += dt; if (tick > 0.2 && mode === 'play' && !job && !replay) { tick = 0; drawStrip(); stats(); draw(); } slowT += dt; if (slowT > 1) { slowT = 0; slow(); }
  if (duo?.host && duo.train) { sendT += dt; if (sendT > 1) { sendT = 0; net.send({ k: 'st', st: net.pack(sim()) }); } }
  saveT += dt; if (saveT > 15) { saveT = 0; if (mode === 'play') save(); }
}
addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

words();
Promise.race([document.fonts.load('800 20px Mukta', 'Aम').then(() => document.fonts.load('600 20px Mukta', 'Aम')), new Promise(r => setTimeout(r, 2500))]).catch(() => {}).then(() => requestAnimationFrame(() => setTimeout(() => {
  try { world = new World($('c'), pref.low); } catch (e) { $('menu').innerHTML = `<p>${t('nogl')}</p>`; console.error(e); return; }
  const st = sim().st; world.first = true; cam.s = 1000; cam.dist = 120; cam.pitch = 0.27; cam.yaw = 2.35; cam.train = (st.trains.find(T => T.dir > 0 && T.state === 'run' && T.v > 12 && T.at < 12 && T.kind !== 'X') || st.trains[0]).id; fs = cam.s; size(); words(); requestAnimationFrame(frame);
}, 30)));
// For tests and for curious people with the console open.
self.game = { get g() { return game; }, get sim() { return sim(); }, cam, acts, startDrive, get drive() { return job; }, get job() { return job; }, get world() { return world; }, get duo() { return duo; }, get replay() { return replay; }, set speed(v) { speed = v; } };
