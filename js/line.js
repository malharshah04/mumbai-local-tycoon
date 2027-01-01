// The four lines: stations, tracks and the curve each one lies on.
// s is the distance along a line in metres, growing away from its first station.

// [English, Hindi, Marathi, latitude, longitude, homes, jobs, fast stop, crossovers]
const WEST = [
  ['Churchgate', 'चर्चगेट', 'चर्चगेट', 18.9353, 72.8272, 1, 12, 1, 1],
  ['Marine Lines', 'मरीन लाइन्स', 'मरीन लाईन्स', 18.9457, 72.8238, 2, 5, 0, 0],
  ['Charni Road', 'चर्नी रोड', 'चर्नी रोड', 18.9518, 72.8182, 2, 4, 0, 0],
  ['Grant Road', 'ग्रांट रोड', 'ग्रँट रोड', 18.9640, 72.8161, 3, 4, 0, 0],
  ['Mumbai Central', 'मुंबई सेंट्रल', 'मुंबई सेंट्रल', 18.9696, 72.8193, 3, 5, 1, 1],
  ['Mahalaxmi', 'महालक्ष्मी', 'महालक्ष्मी', 18.9825, 72.8242, 2, 5, 0, 0],
  ['Lower Parel', 'लोअर परेल', 'लोअर परळ', 18.9955, 72.8302, 2, 9, 0, 0],
  ['Prabhadevi', 'प्रभादेवी', 'प्रभादेवी', 19.0076, 72.8359, 2, 6, 0, 0],
  ['Dadar', 'दादर', 'दादर', 19.0186, 72.8430, 6, 9, 1, 1],
  ['Matunga Road', 'माटुंगा रोड', 'माटुंगा रोड', 19.0281, 72.8468, 2, 2, 0, 0],
  ['Mahim', 'माहिम', 'माहीम', 19.0408, 72.8470, 3, 2, 0, 0],
  ['Bandra', 'बांद्रा', 'वांद्रे', 19.0544, 72.8406, 5, 9, 1, 1],
  ['Khar Road', 'खार रोड', 'खार रोड', 19.0692, 72.8400, 3, 3, 0, 0],
  ['Santacruz', 'सांताक्रूज़', 'सांताक्रूझ', 19.0818, 72.8415, 5, 4, 0, 0],
  ['Vile Parle', 'विले पार्ले', 'विलेपार्ले', 19.0995, 72.8440, 5, 4, 0, 0],
  ['Andheri', 'अंधेरी', 'अंधेरी', 19.1197, 72.8464, 10, 10, 1, 1],
  ['Jogeshwari', 'जोगेश्वरी', 'जोगेश्वरी', 19.1363, 72.8489, 7, 3, 0, 0],
  ['Ram Mandir', 'राम मंदिर', 'राम मंदिर', 19.1510, 72.8502, 3, 2, 0, 0],
  ['Goregaon', 'गोरेगांव', 'गोरेगाव', 19.1649, 72.8493, 8, 5, 0, 1],
  ['Malad', 'मलाड', 'मालाड', 19.1870, 72.8489, 10, 4, 0, 0],
  ['Kandivali', 'कांदिवली', 'कांदिवली', 19.2041, 72.8517, 10, 2, 0, 0],
  ['Borivali', 'बोरीवली', 'बोरिवली', 19.2291, 72.8570, 14, 3, 1, 1],
  ['Dahisar', 'दहिसर', 'दहिसर', 19.2505, 72.8593, 5, 1, 0, 0],
  ['Mira Road', 'मीरा रोड', 'मीरा रोड', 19.2812, 72.8560, 7, 1, 0, 0],
  ['Bhayandar', 'भाईंदर', 'भाईंदर', 19.3114, 72.8527, 8, 1.5, 1, 1],
  ['Naigaon', 'नायगांव', 'नायगाव', 19.3515, 72.8465, 3, 0.5, 0, 0],
  ['Vasai Road', 'वसई रोड', 'वसई रोड', 19.3826, 72.8322, 7, 2, 1, 1],
  ['Nallasopara', 'नालासोपारा', 'नालासोपारा', 19.4173, 72.8189, 9, 1, 0, 0],
  ['Virar', 'विरार', 'विरार', 19.4549, 72.8118, 10, 1.5, 1, 1],
  ['Vaitarna', 'वैतरणा', 'वैतरणा', 19.5186, 72.8502, 0.5, 0.2, 0, 0],
  ['Saphale', 'सफाले', 'सफाळे', 19.5763, 72.8218, 0.9, 0.2, 0, 0],
  ['Kelve Road', 'केलवे रोड', 'केळवे रोड', 19.6233, 72.7908, 0.5, 0.2, 0, 0],
  ['Palghar', 'पालघर', 'पालघर', 19.6977, 72.7724, 2, 0.8, 1, 1],
  ['Umroli', 'उमरोली', 'उमरोळी', 19.7553, 72.7607, 0.4, 0.1, 0, 0],
  ['Boisar', 'बोईसर', 'बोईसर', 19.7986, 72.7613, 1.8, 1, 1, 0],
  ['Vangaon', 'वानगांव', 'वाणगाव', 19.8829, 72.7638, 0.5, 0.1, 0, 0],
  ['Dahanu Road', 'डहाणू रोड', 'डहाणू रोड', 19.9914, 72.7431, 1.4, 0.5, 1, 1],
];
const CSMT = ['CSMT', 'सीएसएमटी', 'सीएसएमटी', 18.9402, 72.8356, 1, 12, 1, 1];
const CENTRAL = [
  CSMT,
  ['Masjid', 'मस्जिद', 'मस्जिद', 18.9515, 72.8382, 1, 5, 0, 0],
  ['Sandhurst Road', 'सैंडहर्स्ट रोड', 'सँडहर्स्ट रोड', 18.9612, 72.8397, 2, 3, 0, 0],
  ['Byculla', 'भायखला', 'भायखळा', 18.9768, 72.8328, 4, 4, 1, 1],
  ['Chinchpokli', 'चिंचपोकली', 'चिंचपोकळी', 18.9868, 72.8330, 2, 2, 0, 0],
  ['Currey Road', 'करी रोड', 'करी रोड', 18.9941, 72.8330, 2, 5, 0, 0],
  ['Parel', 'परेल', 'परळ', 19.0094, 72.8376, 3, 7, 0, 0],
  ['Dadar', 'दादर', 'दादर', 19.0186, 72.8440, 6, 9, 1, 1],
  ['Matunga', 'माटुंगा', 'माटुंगा', 19.0275, 72.8501, 2, 2, 0, 0],
  ['Sion', 'सायन', 'शीव', 19.0465, 72.8635, 4, 3, 0, 0],
  ['Kurla', 'कुर्ला', 'कुर्ला', 19.0654, 72.8795, 7, 7, 1, 1],
  ['Vidyavihar', 'विद्याविहार', 'विद्याविहार', 19.0795, 72.8970, 2, 3, 0, 0],
  ['Ghatkopar', 'घाटकोपर', 'घाटकोपर', 19.0862, 72.9081, 9, 7, 1, 1],
  ['Vikhroli', 'विक्रोली', 'विक्रोळी', 19.1113, 72.9280, 5, 5, 0, 0],
  ['Kanjurmarg', 'कांजुरमार्ग', 'कांजूरमार्ग', 19.1293, 72.9285, 4, 4, 0, 0],
  ['Bhandup', 'भांडुप', 'भांडुप', 19.1432, 72.9377, 7, 2, 0, 0],
  ['Nahur', 'नाहुर', 'नाहूर', 19.1545, 72.9465, 2, 1, 0, 0],
  ['Mulund', 'मुलुंड', 'मुलुंड', 19.1718, 72.9563, 8, 3, 0, 0],
  ['Thane', 'ठाणे', 'ठाणे', 19.1860, 72.9759, 13, 8, 1, 1],
  ['Kalva', 'कलवा', 'कळवा', 19.1956, 72.9965, 4, 0.7, 0, 0],
  ['Mumbra', 'मुंब्रा', 'मुंब्रा', 19.1902, 73.0230, 5, 0.7, 0, 0],
  ['Diva', 'दिवा', 'दिवा', 19.1889, 73.0430, 6, 0.5, 0, 0],
  ['Kopar', 'कोपर', 'कोपर', 19.2105, 73.0770, 2, 0.3, 0, 0],
  ['Dombivli', 'डोंबिवली', 'डोंबिवली', 19.2183, 73.0868, 13, 2, 1, 0],
  ['Thakurli', 'ठाकुर्ली', 'ठाकुर्ली', 19.2260, 73.0980, 3, 0.3, 0, 0],
  ['Kalyan', 'कल्याण', 'कल्याण', 19.2354, 73.1299, 13, 3, 1, 1],
];
const TRANS = [
  ['GTB Nagar', 'जीटीबी नगर', 'जीटीबी नगर', 19.0379, 72.8642, 3, 2, 0, 0],
  ['Chunabhatti', 'चूनाभट्टी', 'चुनाभट्टी', 19.0517, 72.8690, 3, 1, 0, 0],
  ['Kurla', 'कुर्ला', 'कुर्ला', 19.0654, 72.8795, 7, 7, 0, 1],
  ['Tilak Nagar', 'तिलक नगर', 'टिळक नगर', 19.0660, 72.8897, 3, 2, 0, 0],
  ['Chembur', 'चेंबूर', 'चेंबूर', 19.0626, 72.9010, 7, 3, 0, 0],
  ['Govandi', 'गोवंडी', 'गोवंडी', 19.0553, 72.9151, 8, 1, 0, 0],
  ['Mankhurd', 'मानखुर्द', 'मानखुर्द', 19.0483, 72.9319, 6, 1, 0, 1],
  ['Vashi', 'वाशी', 'वाशी', 19.0631, 72.9988, 7, 7, 0, 1],
  ['Sanpada', 'सानपाड़ा', 'सानपाडा', 19.0659, 73.0093, 3, 2, 0, 0],
  ['Juinagar', 'जुईनगर', 'जुईनगर', 19.0559, 73.0182, 3, 2, 0, 0],
  ['Nerul', 'नेरुल', 'नेरूळ', 19.0336, 73.0182, 6, 3, 0, 0],
  ['Seawoods', 'सीवुड्स', 'सीवूड्स', 19.0220, 73.0190, 4, 2, 0, 0],
  ['CBD Belapur', 'सीबीडी बेलापुर', 'सीबीडी बेलापूर', 19.0189, 73.0390, 4, 6, 0, 1],
  ['Kharghar', 'खारघर', 'खारघर', 19.0262, 73.0595, 7, 2, 0, 0],
  ['Mansarovar', 'मानसरोवर', 'मानसरोवर', 19.0166, 73.0805, 3, 0.5, 0, 0],
  ['Khandeshwar', 'खांदेश्वर', 'खांदेश्वर', 19.0074, 73.0948, 4, 0.5, 0, 0],
  ['Panvel', 'पनवेल', 'पनवेल', 18.9911, 73.1208, 10, 3, 0, 1],
];
const HARBOUR = [
  CSMT, CENTRAL[1], CENTRAL[2],
  ['Dockyard Road', 'डॉकयार्ड रोड', 'डॉकयार्ड रोड', 18.9665, 72.8443, 2, 3, 0, 0],
  ['Reay Road', 'रे रोड', 'रे रोड', 18.9773, 72.8443, 2, 2, 0, 0],
  ['Cotton Green', 'कॉटन ग्रीन', 'कॉटन ग्रीन', 18.9865, 72.8433, 2, 2, 0, 0],
  ['Sewri', 'शिवड़ी', 'शिवडी', 18.9990, 72.8545, 3, 2, 0, 0],
  ['Vadala Road', 'वडाला रोड', 'वडाळा रोड', 19.0164, 72.8589, 5, 4, 0, 1],
  ...TRANS,
];
const GOREGAON = [
  ...[18, 17, 16, 15, 14, 13, 12, 11, 10].map(i => WEST[i]),
  ["King's Circle", 'किंग्स सर्कल', 'किंग्ज सर्कल', 19.0319, 72.8577, 3, 2, 0, 0],
  ...TRANS,
];

export const PLAT = 155;            // half the length of a platform
export const THROAT = [163, 313];   // where the crossovers lie, measured from the station centre
// Tracks are named by direction and pair: D runs away from the first station, U towards it, S is slow, F is fast.
export const DIR = { DS: 1, US: -1, DF: 1, UF: -1 };
const FOUR = { tracks: ['DS', 'US', 'DF', 'UF'], lat: { DS: -12.5, US: -7.5, CS: -2.6, CF: 2.6, DF: 7.5, UF: 12.5 }, plats: [[-22.8, -14.35], [-5.65, 5.65], [14.35, 22.8]], bed: 15.6, off: 0 };
const TWO = { tracks: ['DS', 'US'], lat: { DS: -2.5, US: 2.5, CS: 7.5 }, plats: [[-12.8, -4.35], [4.35, 12.8]], bed: 9.4, off: -10 };

const STEP = 10;
const ext = (a, b, d) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); return [a[0] + (a[0] - b[0]) / l * d, a[1] + (a[1] - b[1]) / l * d]; };
// A centripetal Catmull-Rom curve through the stations, resampled every STEP metres.
function curve(raw) {
  const pts = raw.map(r => [(r[4] - 72.84) * Math.cos(19.08 * Math.PI / 180) * 111320, -(r[3] - 18.9353) * 110574]);
  const knots = [ext(pts[0], pts[1], 700), ...pts, ext(pts.at(-1), pts.at(-2), 1600)], k = [ext(knots[0], knots[1], 500), ...knots, ext(knots.at(-1), knots.at(-2), 500)], fine = [], at = [];
  for (let i = 1; i < k.length - 2; i++) {
    const P = [k[i - 1], k[i], k[i + 1], k[i + 2]], t = [0];
    for (let j = 1; j < 4; j++) t[j] = t[j - 1] + Math.sqrt(Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
    at.push(fine.length);
    for (let n = 0; n < 200; n++) {
      const u = t[1] + (t[2] - t[1]) * n / 200, mix = (a, b, ta, tb) => [0, 1].map(c => ((tb - u) * a[c] + (u - ta) * b[c]) / (tb - ta));
      const A1 = mix(P[0], P[1], t[0], t[1]), A2 = mix(P[1], P[2], t[1], t[2]), A3 = mix(P[2], P[3], t[2], t[3]);
      fine.push(mix(mix(A1, A2, t[0], t[2]), mix(A2, A3, t[1], t[3]), t[1], t[2]));
    }
  }
  const len = [0]; for (let i = 1; i < fine.length; i++) len[i] = len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
  const out = []; let j = 0;
  for (let d = 0; d < len.at(-1); d += STEP) { while (len[j + 1] < d) j++; const f = (d - len[j]) / (len[j + 1] - len[j]); out.push([fine[j][0] + (fine[j + 1][0] - fine[j][0]) * f, fine[j][1] + (fine[j + 1][1] - fine[j][1]) * f]); }
  return { out, stationAt: at.slice(1).map(i => len[i]) };
}

function make(id, raw, o) {
  const C = curve(raw), origin = C.stationAt[0], P = C.out, L = { id, ...(o.two ? TWO : FOUR), ...o };
  L.st = raw.map((r, i) => ({ i, en: r[0], hi: r[1], mr: r[2], s: C.stationAt[i] - origin, homes: r[5], jobs: r[6], fast: !!r[7], cross: !!r[8] }));
  L.n = raw.length; L.last = L.n - 1; L.min = -600; L.max = (P.length - 2) * STEP - origin - 20;
  L.cross = L.st.filter(s => s.cross).map(s => s.i); L.turns = L.cross.filter(i => i > 2);
  // Position beside the centre line, and the unit vector along it. Positive lat is to the right of increasing s.
  L.at = (s, lat = 0, q = {}) => {
    const f = Math.max(0, Math.min(P.length - 2.001, (s + origin) / STEP)), i = Math.floor(f), u = f - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    let tx = (c[0] - a[0]) * (1 - u) + (d[0] - b[0]) * u, tz = (c[1] - a[1]) * (1 - u) + (d[1] - b[1]) * u; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    q.x = b[0] + (c[0] - b[0]) * u - tz * lat; q.z = b[1] + (c[1] - b[1]) * u + tx * lat; q.tx = tx; q.tz = tz; return q;
  };
  // Low stretches that flood. from and to are the crossover stations on either side.
  L.low = o.floods.map(i => ({ i, from: [...L.cross].reverse().find(c => c <= i), to: L.cross.find(c => c > i), s: (L.st[i].s + L.st[i + 1].s) / 2, half: 130 }));
  L.creeks = o.water.map(([i, u, half, name]) => ({ s: L.st[i].s + (L.st[i + 1].s - L.st[i].s) * u, half, name }));
  const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  if (o.fly) { const a = L.st[o.fly].s + 330, b = L.st[o.fly + 1].s - 330; L.fly = { a, b, mid: (a + b) / 2, h: 9 }; }
  L.lift = s => L.fly && s > L.fly.a && s < L.fly.b ? L.fly.h * sm((s - L.fly.a) / 370) * sm((L.fly.b - s) / 370) : 0;
  return L;
}
// west and east give how far the sea lies on each side of the line, as [s, metres].
const DRY = [[0, 9e3]];
export const LINES = {
  W: make('W', WEST, { floods: [5, 9, 15], water: [[10, 0.48, 130, 'mahim'], [24, 0.5, 700, 'vasai'], [28, 0.72, 260, 'vaitarna']], coast: [[[-600, 420], [0, 480], [1000, 150], [2300, 170], [3300, 620], [5600, 800], [8000, 1300], [11000, 1100], [12700, 420], [14400, 1200], [18000, 2400], [36000, 3200]], DRY], rural: 62500, hills: [23500, 1], link: 1, stadium: 640, people: 0.82 }),
  C: make('C', CENTRAL, { floods: [9, 10, 15], water: [[18, 0.55, 150, 'thane']], coast: [DRY, [[-600, 900], [0, 800], [2400, 1100], [4000, 2600], [6000, 9000]]], rural: 1e9, hills: [33000, 1], people: 1 }),
  H: make('H', HARBOUR, { two: 1, floods: [5, 9, 10], water: [[14, 0.52, 900, 'vashi']], coast: [DRY, [[-600, 900], [0, 800], [3000, 420], [5500, 420], [8000, 600], [9500, 1500], [11500, 9000]]], rural: 1e9, hills: [38000, 1], people: 0.62 }),
  G: make('G', GOREGAON, { two: 1, even: 1, fly: 6, floods: [2, 9, 11], water: [[7, 0.52, 130, 'mahim'], [16, 0.52, 900, 'vashi']], coast: [DRY, [[0, 3000], [9000, 2400], [12000, 1200], [14000, 420], [15000, 1400], [17000, 9000]]], rural: 1e9, hills: [42000, 1], people: 0.5 }),
};
export const LINE_IDS = ['W', 'C', 'H', 'G'];
