// Sounds made in code, and station announcements with the browser's own voices.
let A, motor, rain, air, talk, out, on = true, voice = true;
export function start() {
  if (A) { A.resume(); return; }
  try {
    A = new AudioContext(); out = A.createGain(); out.gain.value = on ? 0.7 : 0; out.connect(A.destination);
    const nb = A.createBuffer(1, A.sampleRate * 2, A.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    A.noise = nb;
    const noise = (type, f, q) => { const s = A.createBufferSource(); s.buffer = nb; s.loop = true; const b = A.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = A.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { b, g }; };
    rain = noise('highpass', 1400, 0.3); air = noise('bandpass', 5200, 0.8); talk = noise('bandpass', 520, 0.9); const roll = noise('lowpass', 260, 0.6);
    const mk = (type, det) => { const o = A.createOscillator(), g = A.createGain(); o.type = type; o.detune.value = det; g.gain.value = 0; o.connect(g).connect(out); o.start(); return { o, g }; };
    motor = { a: mk('sawtooth', 0), b: mk('triangle', 7), roll };
  } catch { A = null; }
}
export const setSound = v => { on = v; if (A) out.gain.value = v ? 0.7 : 0; if (!v) speechSynthesis?.cancel(); };
export const setVoice = v => { voice = v; if (!v) try { speechSynthesis.cancel(); } catch { /* no voices here */ } };
let joint = 0;
export function update(dt, v, pull, wet, inside) {
  if (!A) return; const t = A.currentTime, set = (p, x) => p.setTargetAtTime(x, t, 0.12);
  set(rain.g.gain, wet * (inside ? 0.05 : 0.035));
  const k = inside ? 1 : 0;
  set(motor.a.o.frequency, 55 + v * 17); set(motor.b.o.frequency, 110 + v * 34); set(motor.a.g.gain, k * (pull ? 0.028 : 0.004) * Math.min(1, v)); set(motor.b.g.gain, k * (pull ? 0.03 : 0.006) * Math.min(1, v));
  set(motor.roll.g.gain, k * Math.min(0.3, v * 0.012)); set(motor.roll.b.frequency, 160 + v * 14);
  joint += v * dt; if (k && joint > 20 && v > 1) { joint = 0; hit(90, 0.1); setTimeout(() => hit(80, 0.08), 1000 * 2.6 / v); }
}
export function hit(f, g) { if (!A) return; const t = A.currentTime, s = A.createBufferSource(), b = A.createBiquadFilter(), a = A.createGain(); s.buffer = A.noise; b.type = 'bandpass'; b.frequency.value = f * 3; a.gain.setValueAtTime(g * 2.2, t); a.gain.exponentialRampToValueAtTime(0.001, t + 0.09); s.connect(b).connect(a).connect(out); s.start(t, Math.random()); s.stop(t + 0.1); }
function tone(f, at, len, g = 0.12, type = 'sine') { if (!A) return; const t = A.currentTime + at, o = A.createOscillator(), a = A.createGain(); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + 0.03); a.gain.setValueAtTime(g, t + len - 0.06); a.gain.linearRampToValueAtTime(0.0001, t + len); o.connect(a).connect(out); o.start(t); o.stop(t + len); }
export const horn = () => { for (const f of [311, 370, 466]) tone(f, 0, 0.9, 0.07, 'sawtooth'); };
export const bell = () => { for (const k of [0, 0.35]) { tone(1250, k, 0.22, 0.09); tone(2510, k, 0.16, 0.04); } };
export const alarm = () => { for (let k = 0; k < 6; k++) tone(k % 2 ? 700 : 950, k * 0.22, 0.2, 0.12, 'square'); };
export const click = () => tone(520, 0, 0.05, 0.05);
export const chime = () => [659, 523, 587].forEach((f, k) => tone(f, k * 0.28, 0.3, 0.07));
export const crash = () => { for (let k = 0; k < 9; k++) setTimeout(() => hit(40 + Math.random() * 300, 0.5), k * 55); };
export const doors = () => { hit(140, 0.3); setTimeout(() => hit(220, 0.4), 420); };
export const whistle = () => { for (const k of [0, 0.3]) { tone(2350, k, 0.24, 0.07); tone(2440, k, 0.24, 0.05); } };
export const hiss = v => { if (A) air.g.gain.setTargetAtTime(v * 0.25, A.currentTime, 0.08); };
export const murmur = v => { if (A) talk.g.gain.setTargetAtTime(v * 0.05 * (0.8 + Math.random() * 0.4), A.currentTime, 0.5); };
export function hawker() { if (!on || !voice || !('speechSynthesis' in self) || speechSynthesis.speaking) return; try { const V = speechSynthesis.getVoices(), v = V.find(x => x.lang.startsWith('mr')) || V.find(x => x.lang.startsWith('hi')); if (!v) return; const u = new SpeechSynthesisUtterance(['वडा पाव, वडा पाव, गरम वडा पाव', 'चाय, चाय, गरम चाय', 'पेपर, आजचा पेपर'][Math.random() * 3 | 0]); u.voice = v; u.lang = v.lang; u.pitch = 1.25; u.volume = 0.5; speechSynthesis.speak(u); } catch { /* extra */ } }
// Marathi, Hindi, then English, as on the platforms. A language without a voice on this device is skipped.
export function announce(st, kind = 'next') {
  if (!on || !voice || !('speechSynthesis' in self)) return;
  try {
    const V = speechSynthesis.getVoices(), find = l => V.find(v => v.lang.toLowerCase().startsWith(l)), say = kind === 'stand' ? [['mr', 'कृपया पिवळ्या रेषेच्या मागे उभे राहा. रूळ ओलांडू नका.'], ['hi', 'कृपया पीली रेखा के पीछे खड़े रहें। पटरी पार न करें।'], ['en', 'Please stand behind the yellow line. Do not cross the tracks.']] : [['mr', `पुढील स्टेशन, ${st.mr}`], ['hi', `अगला स्टेशन, ${st.hi}`], ['en', `Next station, ${st.en}`]];
    speechSynthesis.cancel(); chime();
    for (const [l, text] of say) { const v = l === 'en' ? V.find(x => x.lang === 'en-IN') || find('en') : find(l); if (!v) continue; const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = 0.92; u.volume = 0.8; speechSynthesis.speak(u); }
  } catch { /* announcements are extra */ }
}
