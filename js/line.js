// The Western line: stations, tracks and the curve they lie on.
// s is the distance along the line in metres, growing northwards from Churchgate.

// [English, Hindi, Marathi, latitude, longitude, homes, jobs, fast stop, crossovers]
const RAW = [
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
];

const pts = RAW.map(r => [(r[4] - 72.84) * Math.cos(19.08 * Math.PI / 180) * 111320, -(r[3] - 18.9353) * 110574]);
const ext = (a, b, d) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); return [a[0] + (a[0] - b[0]) / l * d, a[1] + (a[1] - b[1]) / l * d]; };
const knots = [ext(pts[0], pts[1], 700), ...pts, ext(pts.at(-1), pts.at(-2), 1600)];

// A centripetal Catmull-Rom curve through the stations, resampled every STEP metres.
const STEP = 10;
function curve() {
  const k = [ext(knots[0], knots[1], 500), ...knots, ext(knots.at(-1), knots.at(-2), 500)];
  const fine = [], at = [];
  for (let i = 1; i < k.length - 2; i++) {
    const P = [k[i - 1], k[i], k[i + 1], k[i + 2]], t = [0];
    for (let j = 1; j < 4; j++) t[j] = t[j - 1] + Math.sqrt(Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
    at.push(fine.length);
    for (let n = 0; n < 200; n++) {
      const u = t[1] + (t[2] - t[1]) * n / 200;
      const mix = (a, b, ta, tb) => [0, 1].map(c => ((tb - u) * a[c] + (u - ta) * b[c]) / (tb - ta));
      const A1 = mix(P[0], P[1], t[0], t[1]), A2 = mix(P[1], P[2], t[1], t[2]), A3 = mix(P[2], P[3], t[2], t[3]);
      const B1 = mix(A1, A2, t[0], t[2]), B2 = mix(A2, A3, t[1], t[3]);
      fine.push(mix(B1, B2, t[1], t[2]));
    }
  }
  const len = [0];
  for (let i = 1; i < fine.length; i++) len[i] = len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
  const out = []; let j = 0;
  for (let d = 0; d < len.at(-1); d += STEP) {
    while (len[j + 1] < d) j++;
    const f = (d - len[j]) / (len[j + 1] - len[j]);
    out.push([fine[j][0] + (fine[j + 1][0] - fine[j][0]) * f, fine[j][1] + (fine[j + 1][1] - fine[j][1]) * f]);
  }
  return { out, stationAt: at.slice(1).map(i => len[i]) };
}
const C = curve();
const ORIGIN = C.stationAt[0];
export const S_MIN = -600, S_MAX = (C.out.length - 2) * STEP - ORIGIN - 20;

export const STATIONS = RAW.map((r, i) => ({
  i, en: r[0], hi: r[1], mr: r[2], s: C.stationAt[i] - ORIGIN, homes: r[5], jobs: r[6], fast: !!r[7], cross: !!r[8],
}));
export const N = STATIONS.length, LAST = N - 1;

// Position on the centre line: x, z and the unit vector pointing north along the line.
export function at(s, lat = 0, o = {}) {
  const f = Math.max(0, Math.min(C.out.length - 2.001, (s + ORIGIN) / STEP)), i = Math.floor(f), u = f - i;
  const P = C.out, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
  let tx = (c[0] - a[0]) * (1 - u) + (d[0] - b[0]) * u, tz = (c[1] - a[1]) * (1 - u) + (d[1] - b[1]) * u;
  const l = Math.hypot(tx, tz); tx /= l; tz /= l;
  // East of the line is positive lat.
  o.x = b[0] + (c[0] - b[0]) * u - tz * lat; o.z = b[1] + (c[1] - b[1]) * u + tx * lat; o.tx = tx; o.tz = tz;
  return o;
}

// Tracks from west to east. D runs north (down), U runs south (up), S is slow, F is fast.
export const LAT = { DS: -12.5, US: -7.5, C: 0, DF: 7.5, UF: 12.5 };
export const TRACKS = ['DS', 'US', 'DF', 'UF'];
export const DIR = { DS: 1, US: -1, DF: 1, UF: -1 };
export const PLAT = 155;            // half the length of a platform
export const THROAT = [163, 313];   // where the crossovers lie, measured from the station centre
export const CROSS = STATIONS.filter(s => s.cross).map(s => s.i);
export const TURNS = CROSS.filter(i => i > 4);

// Low stretches that flood. from and to are the crossover stations on either side.
const low = (i, from, to) => ({ i, from, to, s: (STATIONS[i].s + STATIONS[i + 1].s) / 2, half: 130 });
export const LOW = [low(5, 4, 8), low(9, 8, 11), low(15, 15, 18)];
export const CREEK = { s: STATIONS[10].s + 800, half: 130 };
