// The game's screen: camera, panels, the live line map and the driving cab.
import * as THREE from '../vendor/three.module.js';
import { Sim, TYPES, UPGRADES, PUMP, SIGNALS, SIG, DAY_START } from './sim.js';
import { STATIONS, LAST, N, LAT, TRACKS, DIR, LOW, PLAT, THROAT, TURNS, at } from './line.js';
import { World } from './world.js';
import { coach } from './paint.js';
import { t, name, setLang, lang, LANGS, LANG_NAMES, rupees, num, clock, ms } from './text.js';
import * as sound from './audio.js';

const $ = id => document.getElementById(id), SAVE = 'mumbai-local-save', PREF = 'mumbai-local-settings';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* same */ } } };
const pref = Object.assign({ lang: 'en', sound: true, voice: true, low: Math.min(innerWidth, innerHeight) < 600, goals: {}, hideGoals: false }, store.get(PREF));
const savePref = () => store.set(PREF, pref);
setLang(pref.lang); sound.setSound(pref.sound); sound.setVoice(pref.voice);

let saved = store.get(SAVE); if (saved?.v !== 1) saved = null;
let sim = new Sim(), world, mode = 'title', speed = 30, panel = null, sel = { station: 8, train: 0 }, drive = null;
const cam = { s: 1200, lat: 0, yaw: 2.5, pitch: 0.42, dist: 420, train: 0, ride: false };
const SPEEDS = [0, 1, 10, 30, 90];
// The title picture is a moment in the evening rush.
sim.st.t = 17 * 3600; for (const s of sim.st.services) s.due = s.north = sim.st.t;
while (sim.st.t < 17.75 * 3600) sim.tick(10);
sim.events = [];
// A new day 1 opens at sunrise, with the first trains already out.
const newGame = (h = 6.15) => { const g = new Sim(); while (g.st.t < h * 3600) g.tick(10); g.events = []; return g; };

// ------------------------------------------------------------------ small helpers
function toast(text, kind = '', time = 4200) { const d = document.createElement('div'); d.textContent = text; d.className = kind; $('toasts').append(d); while ($('toasts').children.length > 3) $('toasts').firstChild.remove(); setTimeout(() => d.remove(), time); }
const goal = k => { if (!pref.goals[k]) { pref.goals[k] = 1; savePref(); goals(); } };
const typeName = k => t({ 12: 't12', 15: 't15', ac: 'tac' }[k]);
const btn = (act, label, o = {}) => `<button data-act="${act}" ${o.main ? 'class="main"' : ''} ${o.on !== undefined ? `aria-pressed="${!!o.on}"` : ''} ${o.off ? 'disabled' : ''} ${o.label ? `aria-label="${o.label}"` : ''}>${label}</button>`;
const save = () => { if (mode === 'title' || (drive && drive.over)) return; for (const T of sim.st.trains) delete T.tmp; store.set(SAVE, sim.st); };

// ------------------------------------------------------------------ panels
const panels = {
  station() {
    const st = STATIONS[sel.station], i = st.i, n = sim.waiting(i), fill = n / sim.capacity(i), up = sim.st.up[i], hand = !!sim.st.manual[i];
    const pts = key => `<p>${t(key.endsWith('N') ? 'northend' : 'southend')}</p><div class="seg">${[['', 'straight'], ['SF', 'sf'], ['FS', 'fs']].map(([v, k]) => btn(`points:${key}:${v}`, t(k), { on: (sim.st.points[key] || '') === v })).join('')}</div>`;
    return `<header class="board"><h2>${name(st)}<small>${lang() === 'en' ? st.mr : st.en}</small></h2>${btn('close', '✕', { label: t('close') })}</header>
    <div class="two"><div class="fig"><span>${t('south')}</span><b>${num(sim.waiting(i, -1))}</b></div><div class="fig"><span>${t('north')}</span><b>${num(sim.waiting(i, 1))}</b></div></div>
    <div class="bar"><i class="${fill > 0.85 ? 'bad' : ''}" style="width:${Math.min(100, fill * 100).toFixed(0)}%"></i></div>
    <div class="row"><span>${t('full', num(fill * 100))}</span><span>${t('avgwait')}: ${t('min', num(sim.waitTime(i) / 60))}</span></div>
    <h3>${t('signals')}</h3>${box(i)}<div class="acts">${btn('hand', t('byhand'), { on: hand })}</div><p class="mut">${t(hand ? 'handon' : 'auto')}</p>
    ${hand && st.cross && i > 0 && i < LAST ? `<h3>${t('points')}</h3>${pts(i + 'N')}${pts(i + 'S')}` : ''}
    <h3>${t('improve')}</h3>${[['bridge', 'bridge2'], ['wide', 'wide2'], ['stall', 'stall2'], ['long', 'long2']].map(([k, d]) => `<div class="row"><span><b>${t(k)}</b><br><span class="mut">${t(d)}</span></span>${up[k] ? `<span class="ok">${t('built')}</span>` : btn('up:' + k, rupees(UPGRADES[k]), { off: sim.st.cash < UPGRADES[k] })}</div>`).join('')}`;
  },
  train() {
    const T = sim.train(sel.train), head = h => `<header><h2>${h}</h2>${btn('close', '✕', { label: t('close') })}</header>`;
    if (!T) return head(t('train')) + `<p>${t(sel.train ? 'gone' : 'picktrain')}</p>`;
    const s = T.state === 'run' ? sim.nextStop(T) : null, turning = ['shunt', 'sidingIn', 'sidingOut', 'unload'].includes(T.state), cap = TYPES[T.type].cap;
    return head(`${t('train')} ${T.id}`) + `<p><span class="tag ${T.pair}">${t(T.pair === 'S' ? 'slow' : 'fast')}</span> ${typeName(T.type)}, ${name(STATIONS[T.end])}</p>
    <div class="two"><div class="fig"><span>${t('onboard')}</span><b>${num(T.on)}</b></div><div class="fig"><span>${t('kmh')}</span><b>${num(T.v * 3.6)}</b></div></div>
    <div class="bar"><i class="${T.on > cap * 0.9 ? 'bad' : ''}" style="width:${T.on / cap * 100}%"></i></div>
    <p>${turning ? t('shunting') : T.state === 'run' && s ? `${t('next')}: <b>${name(STATIONS[s.i])}</b>` : `${t('standing')}: <b>${name(STATIONS[T.at])}</b>`}</p>
    <p class="${T.late > 120 ? 'bad' : 'ok'}">${T.late > 120 ? t('late', num(T.late / 60)) : t('ontime')}</p>${T.red > 3 ? `<p class="bad">${t('redwait', ms(T.red))}</p>` : ''}
    <div class="acts">${btn('drive', t('takeover'), { main: 1, off: turning || T.state === 'layover' })}${btn('follow', t('follow'), { on: cam.train === T.id && !cam.ride })}${btn('ride', t('ride'), { on: cam.train === T.id && cam.ride })}${btn('order', t(T.pair === 'S' ? 'tofast' : 'toslow'), { off: turning })}</div>${T.order ? `<p class="mut">${t('ordered')}</p>` : ''}`;
  },
  timetable() {
    const st = sim.st, spare = st.fleet.filter(f => !f.svc).length;
    const step = (k, id, v) => `<span class="step">${btn(`svc:${id}:${k}:-1`, '−', { label: '−' })}<b>${v}</b>${btn(`svc:${id}:${k}:1`, '+', { label: '+' })}</span>`;
    return `<header><h2>${t('timetable')}</h2>${btn('close', '✕', { label: t('close') })}</header><p class="mut">${t('spare', spare)}</p>` + st.services.map(s => {
      const n = st.fleet.filter(f => f.svc === s.id).length, need = sim.needs(s);
      return `<div class="svc"><div class="row"><span>${btn(`kind:${s.id}`, t(s.kind === 'S' ? 'slow' : 'fast'), { main: s.kind === 'S' })}</span>${st.services.length > 1 ? btn(`del:${s.id}`, t('delsvc')) : ''}</div>
      <div class="row"><span>${t('turnat')}</span><select id="turn${s.id}" data-turn="${s.id}" aria-label="${t('turnat')}">${TURNS.filter(i => s.kind === 'S' || STATIONS[i].fast).map(i => `<option value="${i}" ${i === s.turn ? 'selected' : ''}>${name(STATIONS[i])}</option>`).join('')}</select></div>
      <div class="row"><span>${t('peak')}</span>${step('peak', s.id, t('min', s.peak))}</div><div class="row"><span>${t('off')}</span>${step('off', s.id, t('min', s.off))}</div><div class="row"><span>${t('trains')}</span>${step('n', s.id, n)}</div>
      <p class="${n < need ? 'bad' : 'ok'}">${n < need ? t('needs', need) : t('enough')}</p></div>`;
    }).join('') + (st.services.length < 6 ? `<div class="acts">${btn('addsvc', t('addsvc'))}</div>` : '');
  },
  shop() {
    return `<header><h2>${t('shop')}</h2>${btn('close', '✕', { label: t('close') })}</header><div class="row"><span>${t('joins')}</span><select id="join" data-join aria-label="${t('joins')}">${sim.st.services.map(s => `<option value="${s.id}" ${s.id === sel.join ? 'selected' : ''}>${name(STATIONS[s.turn])} ${t(s.kind === 'S' ? 'slow' : 'fast')}</option>`).join('')}</select></div>` +
      ['12', '15', 'ac'].map(k => { const y = TYPES[k]; return `<div class="buy"><h3>${typeName(k)}</h3><canvas data-coach="${k}" width="680" height="110"></canvas><p>${t('seats', num(y.cap))}. ${t('costday', rupees(y.day))}. ${t({ 12: 'goodstart', 15: 'long15', ac: 'fare3' }[k])}</p><div class="row"><span class="mut">${t('owned', sim.st.fleet.filter(f => f.type === k).length)}</span>${btn('buy:' + k, t('buy', rupees(y.price)), { main: 1, off: sim.st.cash < y.price })}</div></div>`; }).join('');
  },
  flood() {
    const now = sim.st.t / 3600 - 4;
    return `<header><h2>${t('flood')}</h2>${btn('close', '✕', { label: t('close') })}</header><p>${t('forecast')}</p><div id="fore">${sim.st.rainPlan.slice(0, 22).map((r, k) => `<i class="${Math.floor(now) === k ? 'now' : ''}" style="height:${Math.max(3, r * 100)}%"></i>`).join('')}</div><div class="ends"><span>04:00</span><span>15:00</span><span>01:30</span></div>` +
      LOW.map((z, k) => { const L = sim.st.low[k], on = sim.st.divert[z.from + 'N'] === 'F'; return `<div class="zone"><h3>${t('between', name(STATIONS[z.i]), name(STATIONS[z.i + 1]))}</h3><div class="row"><span class="${L.depth > 20 ? 'bad' : ''}">${t(L.depth > 20 ? 'shut' : L.depth > 5 ? 'crawl' : 'clearw')}</span><b>${t('cm', num(L.depth))}</b></div><div class="bar"><i class="${L.depth > 20 ? 'bad' : ''}" style="width:${L.depth / 0.48}%"></i></div><div class="acts">${btn('divert:' + k, t(on ? 'useslow' : 'usefast'), { on })}${btn('pump:' + k, t('pump', rupees(PUMP)), { off: L.pumps > 1 || sim.st.cash < PUMP })}</div><p class="mut">${t('pumps', L.pumps)}</p></div>`; }).join('');
  },
  settings() {
    return `<header><h2>${t('settings')}</h2>${btn('close', '✕', { label: t('close') })}</header><h3>${t('lang')}</h3><div class="seg">${LANGS.map((l, k) => btn('lang:' + l, LANG_NAMES[k], { on: lang() === l })).join('')}</div>
    <div class="acts">${btn('sound', t('sound'), { on: pref.sound })}${btn('voice', t('voice'), { on: pref.voice })}${btn('low', t('gfx'), { on: pref.low })}${btn('photo', t('photo'))}</div><p class="mut">${t('photo2')}</p><p>${t('saved')}</p><div class="acts">${btn('restart', t('fresh'))}</div>`;
  },
};
// The station's own signal diagram. North is to the right, like the line map.
function box(i) {
  const st = STATIONS[i], X = s => 170 + (s - st.s) / 400 * 160, Y = { DS: 34, US: 62, DF: 98, UF: 126 }, col = ['#ff3b2c', '#ffc21a', '#2fe070'];
  let g = `<rect x="${X(st.s - PLAT)}" y="14" width="124" height="11" fill="#ffd400"/><rect x="${X(st.s - PLAT)}" y="73" width="124" height="14" fill="#ffd400"/><rect x="${X(st.s - PLAT)}" y="136" width="124" height="11" fill="#ffd400"/>`;
  const a = i === 0 ? st.s - 150 : st.s - 420, b = i === LAST ? st.s + 150 : st.s + 420;
  for (const k of TRACKS) g += `<line x1="${X(a)}" x2="${X(b)}" y1="${Y[k]}" y2="${Y[k]}" stroke="#8f86a0" stroke-width="4"/>`;
  if (st.cross) { const c = (d, p, q) => { g += `<line x1="${X(st.s + d * THROAT[0])}" y1="${Y[p]}" x2="${X(st.s + d * THROAT[1])}" y2="${Y[q]}" stroke="#8f86a0" stroke-width="3"/>`; }; if (i === 0 || i === LAST) { const d = i ? -1 : 1; c(d, 'DS', 'US'); c(d, 'US', 'DS'); c(d, 'DF', 'UF'); c(d, 'UF', 'DF'); } else { c(1, 'DS', 'DF'); c(1, 'DF', 'DS'); c(-1, 'US', 'UF'); c(-1, 'UF', 'US'); } }
  for (const T of sim.st.trains) for (const [k, lo, hi] of sim.pieces(T)) if (Y[k] && hi > a && lo < b) g += `<line x1="${X(Math.max(a, lo))}" x2="${X(Math.min(b, hi))}" y1="${Y[k]}" y2="${Y[k]}" stroke="#fff" stroke-width="9" stroke-linecap="round"/>`;
  for (const k of TRACKS) for (const s of SIGNALS[k]) if (s.i === i) { const x = X(s.at), y = Y[k] + (DIR[k] > 0 ? -12 : 12), c = col[sim.aspect(s)]; g += `<g ${sim.st.manual[i] ? `role="button" tabindex="0" data-act="pull:${s.id}"` : ''}><circle cx="${x}" cy="${y}" r="18" fill="transparent"/><path d="M${x} ${y}V${Y[k]}" stroke="#fff" stroke-width="2"/><circle cx="${x}" cy="${y}" r="8" fill="${c}" stroke="#fff" stroke-width="1.5"/></g>`; }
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
  if (!force && (held || p.contains(document.activeElement) && document.activeElement.tagName === 'SELECT')) return;
  const html = panels[panel](); if (html === lastHtml) return; lastHtml = html; if (lastPanel === panel) { const d = document.createElement('template'); d.innerHTML = html; patch(p, d.content); return; }
  lastPanel = panel; p.innerHTML = html;
  for (const c of p.querySelectorAll('[data-coach]')) { const g = c.getContext('2d'), tex = (panels.tex ||= {})[c.dataset.coach] ||= coach(c.dataset.coach).image; g.drawImage(tex, 0, 0, 1024, 160, 0, 4, 680, 100); }
}
function open(k) { panel = panel === k ? null : k; $('panel').scrollTop = 0; nav(); draw(true); }
function nav() { $('nav').innerHTML = btn('go', t('drive'), { main: 1 }) + ['station', 'timetable', 'shop', 'flood', 'settings'].map(k => btn('open:' + k, t(k), { on: panel === k })).join(''); }
function speeds() { $('speed').innerHTML = SPEEDS.map(s => btn('speed:' + s, s ? s + '×' : '❚❚', { on: speed === s, label: s ? `${t('speed')} ${s}` : t('pause') })).join(''); }
function goals() { const G = $('goals'); G.hidden = pref.hideGoals || ['g1', 'g2', 'g3', 'g4'].every(k => pref.goals[k]); G.innerHTML = `<h2>${t('todo')}${btn('hidegoals', t('close'))}</h2><ul>${['g1', 'g2', 'g3', 'g4'].map(k => `<li class="${pref.goals[k] ? 'ok' : ''}">${t(k)}</li>`).join('')}</ul>`; }
function stats() {
  const S = sim.st, r = sim.rain; $('time').textContent = clock(S.t); $('day').innerHTML = `${t('day', S.day)}<br>${S.day <= 31 ? S.day + ' ' + t('july') : ''}`;
  $('stats').innerHTML = [[t('cash'), rupees(S.cash)], [t('rep'), num(S.rep) + '%'], [t('carried'), num(S.stats.carried), 'x'], [t('punct'), num(S.stats.arrived ? S.stats.ontime / S.stats.arrived * 100 : 100) + '%', 'x'], [t(r < 0.12 ? 'dry' : r < 0.35 ? 'light' : r < 0.6 ? 'steady' : 'heavy'), t('metres', num(sim.visibility)), 'x']].map(([a, b, c]) => `<div class="${c || ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('');
}

// ------------------------------------------------------------------ actions
const acts = {
  close() { panel = null; nav(); draw(); }, open, go() { startDrive(); }, hidegoals() { pref.hideGoals = true; savePref(); goals(); },
  speed(v) { speed = +v; speeds(); if (speed > 1 && cam.ride) cam.ride = false; },
  hand() { const i = sel.station, M = sim.st.manual; if (M[i]) { delete M[i]; for (const e of 'NS') delete sim.st.points[i + e]; } else M[i] = 1; },
  points(k, v) { if (!sim.setPoints(k, v)) toast(t('locked'), 'bad'); }, pull(id) { if (!sim.pull(id)) toast(t('locked'), 'bad'); },
  up(k) { if (sim.upgrade(sel.station, k)) sound.click(); else toast(t('nomoney'), 'bad'); },
  drive() { const T = sim.train(sel.train); if (T) startDrive(T); },
  follow() { cam.train = cam.train === sel.train && !cam.ride ? 0 : sel.train; cam.ride = false; }, ride() { const on = !(cam.train === sel.train && cam.ride); cam.train = on ? sel.train : 0; cam.ride = on; if (on) { speed = 1; cam.look = 0; speeds(); } },
  order() { const T = sim.train(sel.train); if (T) sim.order(T); },
  svc(id, k, d) {
    const s = sim.svc(+id), F = sim.st.fleet; d = +d;
    if (k === 'n') { const f = d > 0 ? F.find(x => !x.svc) || null : [...F].reverse().find(x => x.svc === s.id); if (!f) { if (d > 0) open('shop'); return; } f.svc = d > 0 ? s.id : 0; if (d > 0 && f.where === 'N') f.where = 'C'; } else s[k] = Math.max(3, Math.min(60, s[k] + d));
  },
  kind(id) { const s = sim.svc(+id); s.kind = s.kind === 'S' ? 'F' : 'S'; if (s.kind === 'F' && !STATIONS[s.turn].fast) s.turn = LAST; },
  del(id) { sim.st.fleet.forEach(f => { if (f.svc === +id) f.svc = 0; }); sim.st.services = sim.st.services.filter(s => s.id !== +id); }, addsvc() { sim.addService('S', 11, 12, 20); },
  buy(k) { const j = sim.svc(sel.join) ? sel.join : sim.st.services[0].id; if (sim.buy(k, j)) { sound.click(); goal('g2'); toast(typeName(k) + ' ✓', 'good'); } else toast(t('nomoney'), 'bad'); },
  divert(k) { const on = sim.st.divert[LOW[k].from + 'N'] === 'F'; sim.divert(+k, on ? null : 'F'); if (!on && +k === 1) goal('g3'); }, pump(k) { sim.pump(+k); },
  lang(l) { setLang(l); pref.lang = l; savePref(); words(); }, sound() { pref.sound = !pref.sound; sound.setSound(pref.sound); savePref(); }, voice() { pref.voice = !pref.voice; sound.setVoice(pref.voice); savePref(); },
  low() { pref.low = !pref.low; savePref(); world.quality(pref.low); size(); for (const [k, G] of world.chunks) { world.scene.remove(G); world.chunks.delete(k); } world.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); },
  photo() { document.body.classList.add('photo'); }, restart() { modal(`<h2>${t('sure')}</h2><div class="acts">${btn('fresh', t('yes'))}${btn('shut', t('no'), { main: 1 })}</div>`); }, shut() { modal(); },
  fresh() { modal(); store.del(SAVE); saved = null; sim = newGame(); begin(); }, cont() { sim = new Sim(saved); for (const T of sim.st.trains) { T.you = 0; T.notch = 0; } begin(); },
  first() { if (!saved) { acts.cont1(); } else modal(`<h2>${t('sure')}</h2><div class="acts">${btn('fresh', t('yes'))}${btn('shut', t('no'), { main: 1 })}</div>`); }, cont1() { sim = newGame(); begin(); },
  titledrive() { if (saved) acts.cont(); else { sim = newGame(6.5); begin(); } startDrive(); },
  nextday() { modal(); sim.nextDay(); speed = 30; speeds(); save(); }, backline() { modal(); drive = null; }, again() { modal(); drive = null; startDrive(); },
};
function act(e) {
  const b = e.target.closest?.('[data-act]'); if (!b || b.disabled) return;
  const [k, ...a] = b.dataset.act.split(':'); sound.start(); acts[k](...a); if (mode !== 'title') { nav(); draw(true); stats(); }
}
document.addEventListener('click', act);
document.addEventListener('pointerdown', e => { held = !!e.target.closest?.('#panel'); if (document.body.classList.contains('photo') && e.target.id !== 'c') document.body.classList.remove('photo'); }, true);
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => setTimeout(() => held = false, 60), true);
document.addEventListener('change', e => { const d = e.target.dataset; if (d.turn) sim.svc(+d.turn).turn = +e.target.value; else if ('join' in d) sel.join = +e.target.value; else return; e.target.blur(); draw(true); });
function modal(html) { $('modal').hidden = !html; $('modal').innerHTML = html ? `<div role="dialog" aria-modal="true">${html}</div>` : ''; if (html) $('modal').querySelector('.main')?.focus(); }

function begin() { mode = 'play'; document.body.className = ''; cam.s = 1300; cam.yaw = 2.6; cam.pitch = 0.6; cam.dist = 520; cam.train = 0; cam.ride = false; speed = 30; panel = null; goals(); nav(); speeds(); stats(); size(); save(); if (!pref.seen) { pref.seen = 1; savePref(); toast(t('help3d'), '', 7000); } }
function words() {
  document.documentElement.lang = lang(); $('intro').textContent = t('intro');
  $('menu').innerHTML = world ? (saved ? btn('cont', t('cont', saved.day), { main: 1 }) + btn('first', t('fresh')) : btn('cont1', t('play'), { main: 1 })) + btn('titledrive', t('drive')) : `<p id="load">${t('loading')}</p>`;
  $('langs').innerHTML = LANGS.map((l, k) => btn('lang:' + l, LANG_NAMES[k], { on: l === lang() })).join('');
  for (const [id, k] of [['bp', 'power'], ['bb', 'brake'], ['be', 'emergency'], ['bh', 'horn'], ['bl', 'leave'], ['keyhelp', 'keys'], ['marklab', 'mark']]) $(id).textContent = t(k);
  nav(); speeds(); goals(); draw(true); if (mode !== 'title') stats();
}
function report() {
  const S = sim.st.stats, row = (a, b, c = '') => `<tr class="${c}"><td>${a}</td><td>${b}</td></tr>`;
  modal(`<h2>${t('report', sim.st.day)}</h2><p>${t('score')}</p><div class="big">${num(S.score)}</div><p>${S.record ? `<span class="ok">${t('record')}</span>` : t('best', num(sim.st.best))}</p><table>${row(t('carried'), num(S.carried))}${row(t('punct'), num(S.punct * 100) + '%')}${row(t('avgwait'), t('min', num(S.waitN ? S.waitSum / S.waitN / 60 : 0)))}${row(t('gaveup'), num(S.lost))}${row(t('fares'), rupees(S.fares))}${row(t('running'), rupees(-S.run))}${row(t('upkeep'), rupees(-S.upkeep))}${S.other ? row(t('other'), rupees(S.other)) : ''}${row(t('profit'), rupees(S.profit), 'sum')}</table><div class="acts">${btn('nextday', t('nextday'), { main: 1 })}</div>`);
}

// ------------------------------------------------------------------ driving
function startDrive(T) {
  if (!T) { // the next train about to leave a platform with a good run ahead
    const fit = x => x.state === 'dwell' && x.dwell > 8 && Math.abs(x.end - x.at) > 5 && !x.red; const near = list => list.sort((a, b) => Math.abs(b.end - b.at) - Math.abs(a.end - a.at))[0];
    for (let k = 0; k < 900 && !(T = near(sim.st.trains.filter(fit))); k++) { sim.tick(2); if (sim.st.ended) return; } sim.events = [];
  }
  if (!T) return;
  T.you = 1; T.notch = 0; T.spad = 0; T.fast = 0; T.miss = 0; panel = null; draw();
  drive = { id: T.id, stops: 0, off: 0, warn: 0, over: false, told: -1, at: T.at }; cam.ride = false; cam.train = 0; cam.look = 0; cam.nod = 0;
  document.body.className = 'cab'; $('cab').hidden = false; sound.start(); document.activeElement?.blur(); cabHud(T);
}
function endDrive(html, again = true) {
  const T = sim.train(drive.id); if (T) { T.you = 0; T.notch = 0; cam.s = T.s; }
  drive.over = true; $('cab').hidden = true; $('warn').hidden = true; document.body.className = ''; cam.dist = 260; cam.train = T ? T.id : 0; sel.train = T ? T.id : 0; speed = 10; speeds(); sound.update(0, 0, 0, sim.rain, false);
  if (html) modal(html + `<div class="acts">${btn('backline', t('backline'), { main: !again })}${btn('again', t('again'), { main: again })}</div>`); else drive = null;
  stats(); save();
}
const notch = (d, abs) => { const T = drive && !drive.over && sim.train(drive.id); if (!T) return; if (T.state === 'dwell' && T.dwell > 0 && (abs ?? d) > 0) return; T.notch = abs !== undefined ? abs : Math.max(-4, Math.min(4, (T.notch < -4 ? -4 : T.notch) + d)); };
for (const [id, f] of [['bp', () => notch(1)], ['bb', () => notch(-1)], ['be', () => notch(0, -6)], ['bh', sound.horn], ['bl', () => endDrive()]]) $(id).addEventListener('click', f);
addEventListener('keydown', e => {
  if (drive && !drive.over) { const k = e.key.toLowerCase(); if (k === 'w' || k === 'arrowup') notch(1); else if (k === 's' || k === 'arrowdown') notch(-1); else if (k === ' ') notch(0, -6); else if (k === 'h') { if (!e.repeat) sound.horn(); } else if (k === 'escape') endDrive(); else return; e.preventDefault(); return; }
  if (mode !== 'play' || !$('modal').hidden) return;
  if (e.key === 'Escape') { if (document.body.classList.contains('photo')) document.body.classList.remove('photo'); else acts.close(); }
  const g = e.target.closest?.('g[data-act]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
  if (e.target.closest?.('button,select')) return;
  if (e.key === ' ') { acts.speed(speed ? 0 : 30); } const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { cam.train = 0; cam.s += d * cam.dist * 0.3; }
});
$('ticks').innerHTML = Array.from({ length: 13 }, (_, k) => { const a = (-120 + k * 20) * Math.PI / 180, s = Math.sin(a), c = -Math.cos(a); return `<line x1="${100 + s * 88}" y1="${100 + c * 88}" x2="${100 + s * 78}" y2="${100 + c * 78}" stroke-width="3"/>${k % 2 ? '' : `<text x="${100 + s * 64}" y="${105 + c * 64}">${k * 10}</text>`}`; }).join('');
$('notch').innerHTML = [4, 3, 2, 1, 0, -1, -2, -3, -4].map(k => `<i data-n="${k}"></i>`).join('');
function cabHud(T) {
  const v = T.v * 3.6, lim = sim.limit(T) * 3.6, stop = T.state === 'dwell' ? null : sim.nextStop(T), sig = sim.nextSignal(T) || (T.state === 'dwell' && (T.at === 0 || T.at === LAST) ? SIGNALS[(T.dir > 0 ? 'D' : 'U') + T.pair][0] : null);
  $('spd').textContent = Math.round(v); $('limtext').textContent = t('limit', Math.round(lim)); $('needle').style.transform = `rotate(${-120 + Math.min(120, v) * 2}deg)`;
  const p = x => { const a = (-120 + x * 2) * Math.PI / 180; return `${100 + Math.sin(a) * 92} ${100 - Math.cos(a) * 92}`; }; $('lim').setAttribute('d', `M${p(lim)}A92 92 0 0 1 ${p(120)}`);
  for (const i of $('notch').children) { const k = +i.dataset.n, n = Math.max(-4, T.notch); i.className = (k === 0 ? 'z ' : '') + ((k > 0 && k <= n) || (k < 0 && k >= n) ? 'on ' : '') + (k < 0 ? 'b' : ''); }
  const d = sig ? (sig.at - T.s) * T.dir : 0, a = sig ? (d < 900 ? (sim.clear(T, sig, false) ? Math.max(1, sim.aspect(sig)) : 0) : sim.aspect(sig)) : 2;
  $('sig').hidden = !sig; $('sig').firstElementChild.className = 'a' + a; $('sigtext').textContent = t(['red', 'yellow', 'green'][a]); $('sigdist').textContent = t('metres', num(Math.max(0, d)));
  const st = STATIONS[stop ? stop.i : T.at]; $('nextlab').textContent = t(stop ? 'next' : 'standing'); $('nextname').textContent = name(st); $('mark').textContent = stop ? (stop.d > 1000 ? (stop.d / 1000).toFixed(1) + ' km' : t('metres', num(stop.d))) : '–'; $('cablate').textContent = T.late > 120 ? t('late', num(T.late / 60)) : t('ontime');
  let o = ''; if (T.state === 'dwell') o = T.dwell > 0 ? t('doors', Math.ceil(T.dwell)) : a ? t('bell') : t('waitred'); else if (T.v === 0 && a === 0 && d < 200) o = t('waitred'); else if (T.v < 0.1 && T.notch <= 0 && !drive.warn) o = t('keys');
  $('order').textContent = o; if (T.state === 'dwell' && T.dwell <= 0 && !drive.rung) { drive.rung = true; sound.bell(); } if (T.state === 'run') drive.rung = false;
  if (drive.warn && T.v === 0) { drive.warn = 0; $('warn').hidden = true; toast(t('spad2'), 'bad', 6000); }
}
function events() {
  for (const e of sim.events.splice(0)) {
    const mine = drive && !drive.over && e.id === drive.id;
    if (e.type === 'crowd') toast(t('e_crowd', name(STATIONS[e.i])), 'bad');
    else if (e.type === 'flood') { const z = LOW[e.k], a = name(STATIONS[z.i]), b = name(STATIONS[z.i + 1]); toast(t(!e.up ? 'e_dry' : e.s === 2 ? 'e_flood2' : 'e_flood1', a, b), e.s === 2 && e.up ? 'bad' : ''); }
    else if (e.type === 'switch' && (mine || e.id === sel.train) && e.to !== 'C') toast(t('e_switch', e.id, name(STATIONS[e.i])));
    else if (e.type === 'dayend') { if (drive) { drive = null; $('cab').hidden = true; document.body.className = ''; } save(); report(); }
    else if (e.type === 'depart' && (mine || (cam.ride && cam.train === e.id))) { const T = sim.train(e.id), s = T && sim.nextStop(T); if (s) setTimeout(() => sound.announce(STATIONS[s.i]), 2500); }
    else if (mine && e.type === 'stopped') { drive.stops++; drive.off += Math.abs(e.d); toast(Math.abs(e.d) < 1.5 ? t('perfect') : t('stoppedat', Math.abs(e.d).toFixed(1)), 'good'); goal('g4'); }
    else if (mine && e.type === 'overshoot') { toast(t('missed', name(STATIONS[e.i])), 'bad'); }
    else if (mine && e.type === 'spad') { sound.alarm(); if (e.n > 1) endDrive(`<h2>${t('offduty')}</h2><p>${t('offduty2')}</p>${trip()}`); else { drive.warn = 1; $('warn').textContent = t('spad1'); $('warn').hidden = false; } }
    else if (mine && e.type === 'crash') { sound.crash(); endDrive(`<h2>${t('crash')}</h2><p>${t(e.other ? 'crash2' : 'crash3', num(e.v * 3.6), rupees(e.other ? 2e6 : 1e6))}</p>${trip()}`); }
    else if (mine && e.type === 'trip') { endDrive(`<h2>${t('tripdone')}</h2><p>${name(STATIONS[e.i])}</p>${trip()}`); }
  }
}
function trip() { const T = sim.train(drive.id), D = drive, row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`; return `<table>${row(t('stops'), D.stops)}${D.stops ? row(t('avgoff'), t('metres', (D.off / D.stops).toFixed(1))) : ''}${row(t('missedn'), T?.miss || D.miss || 0)}${row(t('overs'), t('sec', num(T?.fast || 0)))}</table>`; }

// ------------------------------------------------------------------ the live line map
const strip = $('strip'), pen = strip.getContext('2d'); let SW = 1180, SH = 150;
const SX = i => 46 + i * (SW - 92) / LAST;
const sx = s => { if (s <= 0) return SX(0) + s / 1200 * 50; for (let i = 1; i < N; i++) if (s < STATIONS[i].s) return SX(i - 1) + (s - STATIONS[i - 1].s) / (STATIONS[i].s - STATIONS[i - 1].s) * (SX(1) - SX(0)); return SX(LAST) + (s - STATIONS[LAST].s) / 1200 * 50; };
const rows = () => { const m = SH / 2; return { DS: m - 20, US: m - 8, C: m, DF: m + 8, UF: m + 20 }; };
function drawStrip() {
  const g = pen, r = devicePixelRatio || 1, Y = rows(), m = SH / 2; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, SW, SH);
  const x0 = sx(cam.s), vw = Math.max(18, cam.dist / 1500 * 60); g.fillStyle = '#ffe98a'; g.fillRect(x0 - vw / 2, 32, vw, SH - 64);
  LOW.forEach((z, k) => { const L = sim.st.low[k]; if (L.depth > 1) { g.fillStyle = L.depth > 20 ? '#3f86c6' : '#a9cdea'; g.fillRect(sx(STATIONS[z.i].s) + 12, m - 27, SX(1) - SX(0) - 24, 54); } });
  for (const t of TRACKS) { g.fillStyle = t[1] === 'S' ? '#5b1d6c' : '#c2468f'; g.fillRect(SX(0) - 12, Y[t] - 1.5, SX(LAST) - SX(0) + 24, 3); }
  for (const s of Object.values(SIG)) { const a = sim.aspect(s); if (a === 2) continue; g.fillStyle = a ? '#e9a800' : '#d02c22'; g.beginPath(); g.arc(sx(s.at), Y[s.t] + (DIR[s.t] > 0 ? -5 : 5), 2.2, 0, 7); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const st of STATIONS) { const x = SX(st.i), up = st.i % 2 === 0, f = sim.waiting(st.i) / sim.capacity(st.i), on = panel === 'station' && sel.station === st.i; g.fillStyle = '#fff'; g.strokeStyle = '#21122a'; g.lineWidth = 2; g.beginPath(); g.roundRect(x - 5, m - 25, 10, 50, 5); g.fill(); g.stroke(); const h = Math.min(1, f) * 46; g.fillStyle = f > 0.85 ? '#d02c22' : '#8a5a9c'; g.beginPath(); g.roundRect(x - 3, m + 23 - h, 6, h, 3); g.fill(); g.font = `${st.cross ? 800 : 600} ${st.cross ? 15 : 14}px Mukta, sans-serif`; const y = up ? 20 : SH - 19, w = g.measureText(name(st)).width; if (on) { g.fillStyle = '#ffd400'; g.fillRect(x - w / 2 - 6, y - 12, w + 12, 23); } g.fillStyle = '#21122a'; g.fillText(name(st), x, y); }
  for (const T of sim.st.trains) { const k = T.path.at(-1).t, x = sx(T.s - T.dir * T.len / 2), y = Y[k], w = 15, you = drive?.id === T.id; g.fillStyle = T.red > 20 ? '#d02c22' : sel.train === T.id || you ? '#ffd400' : '#21122a'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; if (sel.train === T.id) g.strokeStyle = '#21122a'; g.beginPath(); g.moveTo(x - T.dir * w / 2, y - 5); g.lineTo(x + T.dir * (w / 2 - 4), y - 5); g.lineTo(x + T.dir * (w / 2 + 2), y); g.lineTo(x + T.dir * (w / 2 - 4), y + 5); g.lineTo(x - T.dir * w / 2, y + 5); g.closePath(); g.fill(); g.stroke(); }
}
strip.addEventListener('click', e => {
  sound.start(); const b = strip.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, Y = rows(); let best = null, d0 = 15;
  if (Math.abs(y - SH / 2) < 30) for (const T of sim.st.trains) { const d = Math.hypot(sx(T.s - T.dir * T.len / 2) - x, (Y[T.path.at(-1).t] - y) * 0.8); if (d < d0) { d0 = d; best = T; } }
  if (best) { sel.train = best.id; cam.train = best.id; cam.ride = false; if (cam.dist > 700) cam.dist = 320; panel = 'train'; } else { let i = 0; for (let k = 1; k < N; k++) if (Math.abs(SX(k) - x) < Math.abs(SX(i) - x)) i = k; sel.station = i; sel.train = 0; cam.train = 0; cam.ride = false; cam.s = STATIONS[i].s; if (cam.dist > 600 || cam.dist < 120) cam.dist = 330; panel = 'station'; if (i === 8) goal('g1'); }
  nav(); draw(true); drawStrip();
});

// ------------------------------------------------------------------ camera
const C = $('c'), touch = new Map(); let pinch = 0, moved = 0;
C.addEventListener('pointerdown', e => { C.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; });
C.addEventListener('pointermove', e => {
  const p = touch.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
  if (touch.size > 1) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
  if (drive || cam.ride) { cam.look = Math.max(-2.6, Math.min(2.6, (cam.look || 0) - dx * 0.004)); cam.nod = Math.max(-0.5, Math.min(0.5, (cam.nod || 0) - dy * 0.003)); return; }
  if (e.buttons & 2 || e.shiftKey) { pan(dx, dy); return; }
  cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.06, Math.min(1.45, cam.pitch + dy * 0.005));
});
for (const k of ['pointerup', 'pointercancel']) C.addEventListener(k, e => { touch.delete(e.pointerId); pinch = 0; if (moved < 6 && document.body.classList.contains('photo')) document.body.classList.remove('photo'); });
C.addEventListener('contextmenu', e => e.preventDefault());
C.addEventListener('wheel', e => { e.preventDefault(); if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) pan(-(e.deltaX || e.deltaY), 0); else zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: false });
const zoom = k => { cam.dist = Math.max(28, Math.min(1900, cam.dist * k)); };
function pan(dx, dy) { cam.train = 0; const a = at(cam.s), k = cam.dist / innerHeight * 1.1, X = Math.cos(cam.yaw), Z = -Math.sin(cam.yaw), wx = -dx * X * k - dy * Math.sin(cam.yaw) * k, wz = -dx * Z * k - dy * Math.cos(cam.yaw) * k; cam.s = Math.max(-200, Math.min(STATIONS[LAST].s + 300, cam.s + wx * a.tx + wz * a.tz)); cam.lat = Math.max(-500, Math.min(500, cam.lat + wx * -a.tz + wz * a.tx)); }
function size() { const b = strip.parentElement, bars = document.body.className === '', top = bars ? $('top').offsetHeight : 0, w = innerWidth, h = innerHeight - top - (bars ? b.offsetHeight : 0); C.style.top = top + 'px'; C.style.height = h + 'px'; world?.resize(w, h); SW = Math.max(1180, b.clientWidth); SH = innerWidth <= 700 ? 118 : 150; const r = devicePixelRatio || 1; strip.width = SW * r; strip.height = SH * r; }
addEventListener('resize', size); new MutationObserver(size).observe(document.body, { attributeFilter: ['class'] });

let fs = cam.s, fl = 0;
function camera(dt) {
  const K = world.cam, v = { dist: cam.dist, yaw: cam.yaw }, D = drive && !drive.over && sim.train(drive.id);
  if (D || (cam.ride && sim.train(cam.train))) {
    const T = D || sim.train(cam.train), s = T.s - T.dir * (D ? 1.25 : 58), l = sim.lat(T, s), a = at(s, l), f = at(s + T.dir * 12, sim.lat(T, s + T.dir * 12), {}), yaw = Math.atan2(-(f.x - a.x), -(f.z - a.z)), side = D ? -0.32 : 2.15, rx = Math.cos(yaw), rz = -Math.sin(yaw), shake = T.v * 0.00045;
    K.position.set(a.x + rx * side, (D ? 3.05 : 3.3) + Math.sin(world.time * 23) * shake, a.z + rz * side); K.rotation.set((cam.nod || 0) - (D ? 0.03 : 0.02), yaw + (cam.look || 0) * (D ? 0.5 : 1) - (D ? 0 : 0.12), Math.sin(world.time * 7) * shake * 0.3, 'YXZ');
    K.fov = innerWidth < innerHeight ? 74 : 60; K.near = 0.25; K.far = 7000; K.updateProjectionMatrix(); world.setFocus(a.x, a.z); v.dist = 12; v.cab = D ? T.id : 0; v.notch = T.notch; v.v = T.v; v.yaw = yaw; fs = s; cam.s = s;
    if (D) { const b = world.beam; b.position.copy(K.position); b.target.position.set(f.x * 6 - a.x * 5, 0.5, f.z * 6 - a.z * 5); }
    world.stream(s, 1800); return v;
  }
  const F = cam.train && sim.train(cam.train); if (cam.train && !F) cam.train = 0;
  if (F) { cam.s = F.s - F.dir * Math.min(F.len / 2, cam.dist / 3); cam.lat += (sim.lat(F, cam.s) - cam.lat) * 0.1; }
  const jump = Math.abs(cam.s - fs) > 3000, k = F && !jump ? 1 - Math.exp(-dt * 14) : 1 - Math.exp(-dt * 6); fs = jump ? cam.s : fs + (cam.s - fs) * k; fl += ((F ? cam.lat : cam.lat) - fl) * k;
  const a = at(fs, fl), h = Math.sin(cam.pitch) * cam.dist, r = Math.cos(cam.pitch) * cam.dist; 
  // Low down, the camera stays between the boundary walls and out of people's flats.
  const ox = Math.sin(cam.yaw) * r, oz = Math.cos(cam.yaw) * r, e = at(fs + ox * a.tx + oz * a.tz, 0, {}), ac = (a.x + ox - e.x) * -e.tz + (a.z + oz - e.z) * e.tx, room = 25 + Math.max(0, h - 30) * 5, lat = Math.max(-room, Math.min(room, ac)) - ac;
  K.position.set(a.x + ox - e.tz * lat, Math.max(5, h + 3), a.z + oz + e.tx * lat); K.up.set(0, 1, 0); K.lookAt(a.x, 3, a.z); K.fov = 45; K.near = Math.max(0.5, cam.dist / 120); K.far = 9000; K.updateProjectionMatrix();
  // Keep the subject clear of the panel and the line map.
  world.setFocus(a.x, a.z); world.stream(fs, cam.dist, jump || world.first); world.first = false; return v;
}

// ------------------------------------------------------------------ the loop
let last = 0, tick = 0, saveT = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  const D = drive && !drive.over && sim.train(drive.id), stop = !$('modal').hidden || document.hidden;
  if (mode === 'title') { cam.s += dt * 9; cam.yaw = 2.35 + Math.sin(now / 16000) * 0.25; sim.tick(dt); sim.events.length = 0; }
  else if (!stop) { sim.tick(dt * (D ? (D.state === 'dwell' && D.dwell > 6 ? 4 : 1) : speed)); events(); }
  const v = camera(dt); world.update(sim, v, dt);
  const Q = drive && !drive.over && sim.train(drive.id); if (Q) cabHud(Q);
  const R = cam.ride && sim.train(cam.train); sound.update(dt, Q ? Q.v : R ? R.v : 0, Q ? Q.notch > 0 : R ? R.v > 1 : 0, mode === 'title' || stop ? 0 : sim.rain, !!(Q || R) && !stop);
  tick += dt; if (tick > 0.2 && mode === 'play' && !Q) { tick = 0; drawStrip(); stats(); draw(); }
  saveT += dt; if (saveT > 10) { saveT = 0; if (mode === 'play') save(); }
}
addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

words();
Promise.race([document.fonts.load('800 20px Mukta', 'Aम').then(() => document.fonts.load('600 20px Mukta', 'Aम')), new Promise(r => setTimeout(r, 2500))]).catch(() => {}).then(() => requestAnimationFrame(() => setTimeout(() => {
  try { world = new World($('c'), pref.low); } catch (e) { $('menu').innerHTML = `<p>${t('nogl')}</p>`; console.error(e); return; }
  world.first = true; cam.s = 1000; cam.dist = 120; cam.pitch = 0.27; cam.yaw = 2.35; cam.train = (sim.st.trains.find(T => T.dir > 0 && T.state === 'run' && T.v > 12 && T.at < 12) || sim.st.trains[0]).id; fs = cam.s; size(); words(); requestAnimationFrame(frame);
}, 30)));
// For tests and for curious people with the console open.
self.game = { get sim() { return sim; }, cam, acts, startDrive, get drive() { return drive; }, get world() { return world; } };
