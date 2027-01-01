// Textures drawn in code, so the game needs no image files.
import * as THREE from '../vendor/three.module.js';

export const FONT = '"Mukta", "Noto Sans Devanagari", sans-serif';
function canvas(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const rnd = (() => { let a = 7; return () => (a = a * 16807 % 2147483647) / 2147483647; })();
const speckle = (g, w, h, n, cols, size = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[rnd() * cols.length | 0]; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * size, 1 + rnd() * size); } };

export const ballast = () => canvas(256, 256, (g, w, h) => { g.fillStyle = '#7d7468'; g.fillRect(0, 0, w, h); speckle(g, w, h, 5200, ['#93897a', '#675f55', '#a59b8b', '#544e47', '#81776a'], 4); }, { repeat: 1 });
// One track, 3.4 m wide, 6 m long with ten sleepers.
export const sleepers = () => canvas(256, 512, (g, w, h) => {
  g.fillStyle = '#756c60'; g.fillRect(0, 0, w, h); speckle(g, w, h, 6000, ['#8c8273', '#5d564d', '#9a907f', '#4d4741'], 4);
  for (let i = 0; i < 10; i++) { const y = i * 51.2 + 12; g.fillStyle = '#3d3934'; g.fillRect(24, y + 3, w - 48, 24); g.fillStyle = '#b1aa9d'; g.fillRect(24, y, w - 48, 22); g.fillStyle = '#988f82'; g.fillRect(24, y + 15, w - 48, 7); }
  g.fillStyle = 'rgba(70,45,28,.28)'; g.fillRect(52, 0, 20, h); g.fillRect(184, 0, 20, h); // rust beside the rails
}, { repeat: 1 });
export const ground = () => canvas(256, 256, (g, w, h) => { g.fillStyle = '#b3aa98'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2600, ['#a89f8c', '#bdb5a4', '#9c9a80', '#8f9a72', '#c4bcab'], 8); }, { repeat: 1 });
export const platform = () => canvas(256, 256, (g, w, h) => { g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2500, ['#aba497', '#c5bfb4', '#a19a8d'], 3); g.strokeStyle = 'rgba(90,84,75,.45)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.strokeRect(i * 64, 0, 64, h); g.strokeRect(0, i * 64, w, 64); } }, { repeat: 1 });

// Eight by eight windows, 3.2 m each. lit says which are on at night.
const LIT = Array.from({ length: 64 }, () => rnd() < 0.42 ? ['#ffd48a', '#fff0c8', '#ffe1a0', '#cfe4ff'][rnd() * 4 | 0] : null);
export const facade = () => canvas(512, 512, (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); speckle(g, w, h, 900, ['#eee', '#e2e0dc'], 9);
  for (let i = 0; i < 64; i++) { const x = i % 8 * 64, y = (i >> 3) * 64; g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, y + 58, 64, 6); g.fillStyle = '#4c5962'; g.fillRect(x + 15, y + 14, 34, 32); g.fillStyle = '#7f929d'; g.fillRect(x + 15, y + 14, 34, 9); g.fillStyle = '#d9d6cf'; g.fillRect(x + 31, y + 14, 2, 32); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + 11, y + 46, 42, 5); if (i % 5 === 2) { g.fillStyle = ['#b5483a', '#3f6f9b', '#c99a3a'][i % 3]; g.fillRect(x + 12, y + 47, 12, 9); g.fillRect(x + 29, y + 47, 9, 11); } }
}, { repeat: 1 });
export const facadeLit = () => canvas(512, 512, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); LIT.forEach((c, i) => { if (c) { g.fillStyle = c; g.fillRect(i % 8 * 64 + 15, (i >> 3) * 64 + 14, 34, 32); } }); }, { repeat: 1 });

export const LIVERY = {
  12: { base: '#f3f1f4', band: '#7a2a86', line: '#c2468f', door: '#5f1e6c' },
  15: { base: '#f4f4f0', band: '#1f7f86', line: '#f2b632', door: '#155c62' },
  old: { base: '#e9d9a6', band: '#7b3f24', line: '#b5562c', door: '#5d2c18' },
  ex: { base: '#c8322c', band: '#8f1f1c', line: '#d9d6cf', door: '#8f1f1c' },
  ac: { base: '#c9d0d6', band: '#1c4f96', line: '#d9352c', door: '#aab4bd' },
};
// The side of one coach, 20 m by 2.7 m. kind: 0 general, 1 ladies, 2 first class.
function side(g, w, h, L, ac, kind) {
  g.fillStyle = L.base; g.fillRect(0, 0, w, h);
  g.fillStyle = L.band; g.fillRect(0, h * 0.62, w, h * 0.26); g.fillStyle = L.line; g.fillRect(0, h * 0.56, w, h * 0.045);
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, h * 0.94, w, h * 0.06);
  const doors = [0.1, 0.366, 0.634, 0.9];
  const win = (x0, x1) => { const n = Math.max(1, Math.round((x1 - x0) / 46)), s = (x1 - x0) / n; for (let i = 0; i < n; i++) { const x = x0 + i * s + 4; g.fillStyle = '#2b333b'; g.fillRect(x, h * 0.19, s - 8, h * 0.33); g.fillStyle = '#6b7f8c'; g.fillRect(x + 2, h * 0.21, s - 12, h * 0.1); if (!ac) { g.fillStyle = 'rgba(235,235,235,.55)'; for (let k = 1; k < 4; k++) g.fillRect(x, h * (0.19 + k * 0.083), s - 8, 1.5); } } };
  doors.forEach((d, k) => {
    const x = d * w, dw = w * 0.03;
    if (k) win(doors[k - 1] * w + dw + 8, x - dw - 8);
    if (ac === 2) { if (k % 3 === 0) { g.fillStyle = L.door; g.fillRect(x - dw * 0.7, h * 0.1, dw * 1.4, h * 0.84); g.fillStyle = '#27313a'; g.fillRect(x - 8, h * 0.2, 16, h * 0.22); } } else if (ac) { g.fillStyle = L.door; g.fillRect(x - dw, h * 0.1, dw * 2, h * 0.86); g.fillStyle = '#27313a'; g.fillRect(x - dw + 5, h * 0.2, dw - 9, h * 0.38); g.fillRect(x + 4, h * 0.2, dw - 9, h * 0.38); g.fillStyle = '#555'; g.fillRect(x - 1, h * 0.1, 2, h * 0.86); }
    else { // open doorways with people standing in them
      g.fillStyle = '#211c22'; g.fillRect(x - dw, h * 0.08, dw * 2, h * 0.88);
      for (let i = 0; i < 3; i++) { const px = x - dw + 7 + i * dw * 0.62, sh = ['#3e78a8', '#c9533f', '#e0c27a', '#5c9a6c', '#d6d6d6', '#8a5a9c'][(k * 3 + i + kind) % 6]; g.fillStyle = sh; g.fillRect(px - 2, h * 0.42, dw * 0.55, h * 0.3); g.fillStyle = '#2d3040'; g.fillRect(px, h * 0.7, dw * 0.42, h * 0.25); g.fillStyle = '#7a4f35'; g.beginPath(); g.arc(px + dw * 0.22, h * 0.33, h * 0.075, 0, 7); g.fill(); g.fillStyle = '#17120f'; g.fillRect(px + dw * 0.02, h * 0.24, dw * 0.4, h * 0.06); }
      g.fillStyle = '#d8d8d8'; g.fillRect(x - 1.5, h * 0.08, 3, h * 0.88);
    }
    if (kind && ac !== 2) { g.save(); g.beginPath(); g.rect(x + dw + 2, h * 0.08, 16, h * 0.86); g.rect(x - dw - 18, h * 0.08, 16, h * 0.86); g.clip(); g.fillStyle = kind === 1 ? '#2f9e57' : '#f2f2f2'; g.fillRect(0, 0, w, h); g.strokeStyle = kind === 1 ? '#fff' : '#d12f2f'; g.lineWidth = 6; for (let y = -40; y < h + 40; y += 15) { g.beginPath(); g.moveTo(x - 90, y); g.lineTo(x + 90, y + 100); g.stroke(); } g.restore(); }
  });
  win(4, doors[0] * w - w * 0.03 - 6); win(doors[3] * w + w * 0.03 + 6, w - 4);
}
// All three coach kinds stacked in one texture.
export const coach = type => canvas(1024, 480, (g, w, h) => { for (let k = 0; k < 3; k++) { g.save(); g.translate(0, k * 160); g.beginPath(); g.rect(0, 0, w, 160); g.clip(); side(g, w, 160, LIVERY[type], type === 'ex' ? 2 : type === 'ac' ? 1 : 0, k); g.restore(); } });
export const coachLit = () => canvas(512, 240, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let k = 0; k < 3; k++) { g.fillStyle = '#ffedc0'; g.globalAlpha = .9; g.fillRect(0, k * 80 + 16, w, 24); g.globalAlpha = .45; for (const d of [0.1, 0.366, 0.634, 0.9]) g.fillRect(d * w - 15, k * 80 + 8, 30, 66); } g.globalAlpha = 1; });
export const face = type => canvas(256, 256, (g, w, h) => {
  const L = LIVERY[type];
  g.fillStyle = type === 'ac' ? L.band : L.base; g.fillRect(0, 0, w, h);
  g.fillStyle = L.band; g.fillRect(0, h * 0.6, w, h * 0.25); g.fillStyle = L.line; g.fillRect(0, h * 0.56, w, 9);
  if (type !== 'ac') { g.fillStyle = '#ffd21c'; g.fillRect(0, h * 0.86, w, h * 0.14); }
  g.fillStyle = '#12181d'; g.beginPath(); g.roundRect(20, 46, w - 40, 88, 12); g.fill();
  g.fillStyle = '#44606f'; g.beginPath(); g.moveTo(34, 124); g.lineTo(84, 56); g.lineTo(122, 56); g.lineTo(72, 124); g.fill();
  g.fillStyle = '#12181d'; g.fillRect(126, 46, 4, 88);
  g.fillStyle = '#100b06'; g.fillRect(58, 12, 140, 28); g.fillStyle = '#ffb01f'; g.font = `600 22px ${FONT}`; g.textAlign = 'center'; g.fillText({ ac: 'AC LOCAL', 15: 'FAST 15', old: 'SLOW 12', ex: 'EXPRESS' }[type] || 'SLOW 12', 128, 34);
  for (const x of [44, 212]) { g.fillStyle = '#333'; g.beginPath(); g.arc(x, 178, 15, 0, 7); g.fill(); g.fillStyle = '#fffbe6'; g.beginPath(); g.arc(x, 178, 11, 0, 7); g.fill(); g.fillStyle = '#c22'; g.beginPath(); g.arc(x, 206, 6, 0, 7); g.fill(); }
});
export const board = st => canvas(768, 256, (g, w, h) => {
  g.fillStyle = '#ffd400'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = '#111'; g.textAlign = 'center';
  const fit = (t, y, s, b) => { g.font = `${b} ${s}px ${FONT}`; const k = Math.min(1, (w - 70) / g.measureText(t).width); g.font = `${b} ${s * k}px ${FONT}`; g.fillText(t, w / 2, y); };
  fit(st.mr, 84, 72, 800); fit(st.hi, 148, 58, 600); fit(st.en.toUpperCase(), 222, 68, 800);
});
export const glow = () => canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.18, 'rgba(255,255,255,.75)'); r.addColorStop(.5, 'rgba(255,255,255,.16)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });

// The electric engine of an express train, in the same three-row layout as a coach.
export const loco = () => canvas(1024, 480, (g, w, h) => { for (let k = 0; k < 3; k++) { const y = k * 160; g.fillStyle = '#f2efe6'; g.fillRect(0, y, w, 160); g.fillStyle = '#c8322c'; g.fillRect(0, y + 78, w, 52); g.fillStyle = '#2b2f33'; for (const x of [30, w - 110]) g.fillRect(x, y + 24, 80, 44); for (let i = 0; i < 9; i++) { g.fillStyle = '#8c9094'; g.fillRect(170 + i * 78, y + 22, 58, 46); g.fillStyle = '#5f6367'; for (let j = 0; j < 6; j++) g.fillRect(170 + i * 78, y + 25 + j * 7, 58, 3); } g.fillStyle = '#fff'; g.font = '800 34px Mukta, sans-serif'; g.textAlign = 'center'; g.fillText('WAP-7', w / 2, y + 116); } });
// The next-train board on a platform: a live canvas.
export function led() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 176; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.write = rows => { const g = c.getContext('2d'); g.fillStyle = '#0d0a08'; g.fillRect(0, 0, 640, 176); rows.forEach((r, i) => { const y = 74 + i * 76; g.fillStyle = i ? '#ffae2b' : '#ff6a2b'; g.font = `600 52px ${FONT}`; g.textAlign = 'left'; const k = Math.min(1, 440 / g.measureText(r[0]).width); g.font = `600 ${52 * k}px ${FONT}`; g.fillText(r[0], 22, y); g.textAlign = 'right'; g.font = `600 52px ${FONT}`; g.fillText(r[1], 618, y); }); t.needsUpdate = true; };
  t.write([]); return t;
}
