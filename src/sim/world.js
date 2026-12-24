/* Tidebound: the physical world.
   Land fields sit on a 256x256 grid (H height, d water depth, M soil water and so on). Air fields sit on a 128x128 grid.
   Nothing in src/sim draws anything, so all of it runs unchanged in a worker, in the page, or in Node. */
(function (g) {
  function part(root) {
    'use strict';
    const N = 256,
      NN = N * N,
      A = 128,
      AA = A * A,
      RG = 32,
      YEAR = 1200,
      CAP = 0.5,
      GREAT = 3.6,
      TAU = 6.283185;
    const LAND = [
      'H',
      'd',
      'fr',
      'fl',
      'fd',
      'fu',
      'M',
      'salt',
      'snow',
      'F',
      'G',
      'W',
      'fire',
      'ash',
      'Ta',
      'crop',
      'built',
      'path_',
      'lava',
    ];
    const AIR = ['T', 'Q', 'C', 'R', 'U', 'V', 'gx', 'gz', 'heat', 'fish', 'mist'];
    const BYTES = ['sp', 'field', 'seaMask'];

    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const smooth = (a, b, v) => {
      v = clamp((v - a) / (b - a), 0, 1);
      return v * v * (3 - 2 * v);
    };
    const bell = (v, mid, w) => {
      v = (v - mid) / w;
      return Math.max(-0.6, 1 - v * v);
    };
    // Saturation humidity by temperature, looked up instead of computed: the air asks for it 16,000 times a step.
    const QS = new Float32Array(1400);
    for (let i = 0; i < QS.length; i++) QS[i] = 0.3 * Math.exp(0.062 * (i / 10 - 60));
    const qsat = T => QS[clamp(((T + 60) * 10) | 0, 0, 1399)];

    class Sim {
      constructor(seed, progress) {
        this.ver = 3;
        this.seed = seed >>> 0;
        this.rs = (this.seed ^ 0x9e3779b9) >>> 0;
        this.t = 0;
        for (const k of LAND) this[k] = new Float32Array(NN);
        for (const k of AIR) this[k] = new Float32Array(AA);
        for (const k of BYTES) this[k] = new Uint8Array(NN);
        this.scratch();
        this.people = [];
        this.villages = [];
        this.huts = [];
        this.grazers = [];
        this.foxes = [];
        this.boats = [];
        this.nid = 1;
        this.chron = [];
        this.events = [];
        this.last = {};
        this.flags = {};
        this.hist = [];
        this.over = null;
        this.wa = this.rnd() * TAU;
        this.wet = 0.5;
        this.swellT = 0;
        this.erupt = null;
        this.magma = 0;
        this.heardLight = null;
        this.tide = [
          [0, 0],
          [8 * YEAR, 0.8],
        ];
        this.sl = 0;
        this.line = GREAT;
        this.line2 = 8;
        this.tempest = 0;
        this.stats = { born: 0, died: 0, signs: 0, answered: 0, peak: 0, saved: 0, taken: 0 };
        this.initStory();
        this.terrain(progress || (() => {}));
        this.seedLife();
        this.begin();
      }
      /* Working arrays that never need saving. */
      scratch() {
        for (const k of ['Ha', 'b1', 'b2', 'b3', 'b4', 'b5', 'lift']) this[k] = new Float32Array(AA);
        this.flow = new Float32Array(NN);
        this.on = new Uint8Array(NN);
        this.act = new Int32Array(NN);
        this.rim = new Int32Array(NN);
        this.nAct = this.nRim = 0;
        this.gs = new Float32Array(NN);
        this.stamp = new Int32Array(NN);
        this.from = new Int32Array(NN);
        this.sid = 0;
        this.comp = new Int32Array(NN);
        this.stack = new Int32Array(NN);
        this.deepA = new Uint8Array(AA);
        this.dirtyH = 1;
        this.wc = this.sgs = this.sfr = this.sst = null; // remade when boats need them
      }

      /* ---------- small helpers ---------- */
      rnd() {
        let t = (this.rs = (this.rs + 0x6d2b79f5) >>> 0);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      }
      pick(a) {
        return a[Math.floor(this.rnd() * a.length)];
      }
      idx(x, z) {
        return clamp(Math.round(z), 0, N - 1) * N + clamp(Math.round(x), 0, N - 1);
      }
      ai(x, z) {
        return clamp(z >> 1, 0, A - 1) * A + clamp(x >> 1, 0, A - 1);
      }
      ri(x, z) {
        return clamp(z >> 3, 0, RG - 1) * RG + clamp(x >> 3, 0, RG - 1);
      }
      temp(x, z) {
        return this.T[this.ai(x, z)];
      }
      hAt(x, z) {
        return this.H[this.idx(x, z)];
      }
      slope(i) {
        const x = i % N,
          z = (i / N) | 0,
          H = this.H;
        if (x < 1 || z < 1 || x > N - 2 || z > N - 2) return 0;
        const a = H[i + 1] - H[i - 1],
          b = H[i + N] - H[i - N];
        return Math.sqrt(a * a + b * b) / 2;
      }
      get year() {
        return this.t / YEAR;
      }
      get season() {
        return ['Spring', 'Summer', 'Autumn', 'Winter'][Math.floor((this.t % YEAR) / (YEAR / 4))];
      }
      /* The level the story asks of the sea, before the daily tide. this.tide is a list of [tick, level]. */
      calmSea(t = this.t) {
        const k = this.tide;
        if (t <= k[0][0]) return k[0][1];
        for (let i = 1; i < k.length; i++)
          if (t < k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * smooth(k[i - 1][0], k[i][0], t);
        return k[k.length - 1][1];
      }
      seaLevel() {
        return this.calmSea() + 0.3 * (0.65 + 0.35 * Math.sin(this.t / 95)) * Math.sin((this.t / 150) * TAU);
      }
      log(text, x, z, w = 1) {
        const e = { t: this.t, text, x, z, w };
        this.chron.push(e);
        if (this.chron.length > 500) this.chron.splice(60, 1);
        this.events.push({ k: 'log', ...e });
      }
      once(k, ...a) {
        if (!this.flags[k]) {
          this.flags[k] = 1;
          this.log(...a);
        }
      }
      emit(k, o) {
        this.events.push({ k, ...o });
      }

      /* ---------- making the archipelago ---------- */
      terrain(progress) {
        const S = this,
          H = S.H,
          R = () => S.rnd();
        const P = new Float32Array(257 * 257);
        for (let i = 0; i < P.length; i++) P[i] = R();
        const vn = (x, y) => {
          const X = Math.floor(x),
            Y = Math.floor(y),
            a = x - X,
            b = y - Y,
            u = a * a * (3 - 2 * a),
            v = b * b * (3 - 2 * b);
          const i = (Y & 255) * 257 + (X & 255),
            t = P[i] + (P[i + 1] - P[i]) * u,
            q = P[i + 257] + (P[i + 258] - P[i + 257]) * u;
          return t + (q - t) * v;
        };
        const fbm = (x, y, o) => {
          let s = 0,
            a = 0.5,
            n = 0;
          for (let i = 0; i < o; i++) {
            s += a * vn(x, y);
            n += a;
            a *= 0.5;
            x = x * 2.03 + 17;
            y = y * 2.03 + 31;
          }
          return s / n;
        };
        const ridged = (x, y, o) => {
          let s = 0,
            a = 0.5,
            n = 0;
          for (let i = 0; i < o; i++) {
            const q = 1 - Math.abs(vn(x, y) * 2 - 1);
            s += a * q * q;
            n += a;
            a *= 0.5;
            x = x * 2.05 + 13;
            y = y * 2.05 + 29;
          }
          return s / n;
        };

        // Layout: a home island in the middle, five others around it, and a drowned city on the shelf between two of them.
        const C = 127.5,
          turn = R() * TAU,
          ca = Math.cos(turn),
          sa = Math.sin(turn),
          phi = R() * TAU,
          a0 = R() * TAU,
          slots = [];
        for (let k = 0; k < 5; k++) slots.push(a0 + (k * TAU) / 5 + (R() - 0.5) * 0.3);
        const north = slots.reduce((b, a) => (Math.sin(a) < Math.sin(b) ? a : b)),
          rest = ['cinder', 'spire', 'holm', 'skerry'];
        for (let i = 3; i > 0; i--) {
          const j = Math.floor(R() * (i + 1));
          [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        const RAD = { rime: 23, cinder: 22, holm: 24, skerry: 21, spire: 11 };
        const isles = (S.isles = [{ k: 'home', x: C, z: C, r: 54 }]);
        for (const a of slots) {
          const k = a === north ? 'rime' : rest.pop(),
            r = RAD[k],
            D = 117 - r - R() * 3;
          isles.push({ k, x: C + Math.cos(a) * D, z: C + Math.sin(a) * D, r, a });
        }
        const gaps = slots.map((a, i) => a + ((slots[(i + 1) % 5] - a + TAU) % TAU) / 2),
          ga = gaps[Math.floor(R() * 5)];
        const city = { x: C + Math.cos(ga) * 80, z: C + Math.sin(ga) * 80, a: ga },
          bumps = [],
          sk = isles.find(i => i.k === 'skerry');
        for (let k = 0; k < 8; k++) {
          const a = (k * TAU) / 7 + R(),
            D = k ? 7 + R() * 12 : 0;
          bumps.push({ x: sk.x + Math.cos(a) * D, z: sk.z + Math.sin(a) * D, r: 4.8 + R() * 3, h: 1.3 + R() * 1.9 });
        }
        const home = [];
        for (let z = 0; z < N; z++)
          for (let x = 0; x < N; x++) {
            const dx = x - C,
              dz = z - C,
              w1 = fbm(x / 40, z / 40, 4) - 0.5,
              w2 = fbm(x / 40 + 90, z / 40 + 40, 4) - 0.5,
              i = z * N + x;
            const wx = dx / 112 + w1 * 0.5,
              wz = dz / 112 + w2 * 0.5,
              r = Math.sqrt(wx * wx + wz * wz),
              u = wx * ca + wz * sa,
              v = -wx * sa + wz * ca,
              body = 1 - smooth(0.32, 0.64, r);
            // the sea floor: a shallow shelf around every island, deep water between
            let shelf = Math.max(1 - smooth(0.6, 0.84, r), 1 - smooth(14, 23, Math.hypot(x - city.x, z - city.z)));
            for (const s of isles)
              if (s.k !== 'home')
                shelf = Math.max(shelf, 1 - smooth(s.r * 0.9, s.r * 1.55, Math.hypot(x - s.x, z - s.z) + (w1 + w2) * 22));
            shelf *= 1 - smooth(101, 117, Math.max(Math.abs(dx), Math.abs(dz)) + (w1 + w2) * 14); // no shelf runs off the edge of the map
            const bed = -2.6 + (fbm(x / 15 + 3, z / 15 + 8, 4) - 0.5) * 2.4,
              deep = -8.4 + (fbm(x / 23, z / 23 + 70, 3) - 0.5) * 2,
              floor = deep + (bed - deep) * shelf;
            let h = floor;
            if (body > 0) {
              const sp = u + 0.19 + 0.09 * Math.sin(v * 7 + phi),
                spine = Math.exp((-sp * sp) / 0.017 - (v * v) / 0.16),
                hill = Math.exp(-((u - 0.3) ** 2) / 0.014 - (v + 0.12) ** 2 / 0.024);
              const bench =
                  Math.exp(-((u - 0.03) ** 2) / 0.018 - (v - 0.19) ** 2 / 0.034) +
                  0.85 * Math.exp(-((u + 0.08) ** 2) / 0.016 - (v + 0.33) ** 2 / 0.02),
                lake = Math.exp(-((u - 0.15) ** 2) / 0.003 - (v - 0.02) ** 2 / 0.005);
              const top =
                1.7 +
                spine * (6 + 13 * ridged(x / 24, z / 24, 5)) +
                hill * 4.8 +
                bench * 4.8 +
                (fbm(x / 21, z / 21, 5) - 0.5) * 4.6 -
                lake * 2;
              h = floor + (top - floor) * body;
              if (h > 0) home.push(i);
            }
            for (const s of isles) {
              if (s.k === 'home') continue;
              const ex = x - s.x,
                ez = z - s.z,
                q = Math.sqrt(ex * ex + ez * ez);
              if (q > s.r + 26) continue;
              const e = q + (w1 + w2) * 18 + (fbm(x / 10, z / 10, 3) - 0.5) * 5,
                L = 1 - smooth(s.r * 0.45, s.r * 1.1, e),
                n = fbm(x / 11 + 60, z / 11 + 20, 4) - 0.5;
              if (L <= 0 && s.k !== 'skerry') continue;
              let top;
              if (s.k === 'cinder') {
                const ec = q + (e - q) * smooth(3, 14, q);
                top = 1.6 + 13.5 * Math.exp((-ec * ec) / 60) - 5.5 * Math.exp((-q * q) / 5) + n * 2.2 * smooth(1, 7, q);
              } else if (s.k === 'rime') top = 2.6 + (4 + 11 * ridged(x / 13, z / 13, 4)) * Math.exp((-e * e) / 130) + n * 2;
              else if (s.k === 'holm') top = 1.8 + 8 * smooth(s.r * 0.68, s.r * 0.42, e) + n * 2.4;
              else if (s.k === 'spire') top = 1.4 + 15 * Math.exp(-((q / 3.6) ** 4)) + 2.6 * Math.exp((-q * q) / 30) + n * 1.5;
              else {
                for (const b of bumps)
                  h = Math.max(
                    h,
                    floor + (b.h + n * 1.6 - floor) * Math.exp(-((x - b.x) ** 2 + (z - b.z) ** 2) / (b.r * b.r * 1.5)),
                  );
                continue;
              }
              h = Math.max(h, floor + (top - floor) * L);
            }
            const e = Math.max(Math.abs(dx), Math.abs(dz));
            if (e > 119) h = Math.min(h, -8.4);
            H[i] = h;
          }
        // Whatever the noise did, the home island keeps the same share of beach, bench and peak, so every seed is fair.
        home.sort((a, b) => H[a] - H[b]);
        const PC = [
          [0, 0],
          [0.2, 1],
          [0.4, 2.3],
          [0.55, 3.8],
          [0.7, 5.6],
          [0.82, 8.2],
          [0.92, 11.2],
          [0.98, 16],
          [1, 21],
        ];
        home.forEach((i, n) => {
          const p = n / home.length;
          let k = 1;
          while (PC[k][0] < p) k++;
          const want = PC[k - 1][1] + ((PC[k][1] - PC[k - 1][1]) * (p - PC[k - 1][0])) / (PC[k][0] - PC[k - 1][0]);
          H[i] += (want - H[i]) * 0.75;
        });
        for (let z = 1; z < N - 1; z++)
          for (let x = 1; x < N - 1; x++) {
            // some coasts are cliffs, the rest are beaches
            const i = z * N + x,
              cliff = smooth(0.5, 0.6, fbm(x / 44 + 11, z / 44 + 5, 2));
            if (H[i] > -0.3) H[i] += cliff * 1.7 * smooth(-0.3, 0.7, H[i]);
            if (H[i] > -1.3 && H[i] < 1) H[i] *= 0.62 + 0.38 * cliff;
          }
        progress(0.25, 'Raising the islands');

        // Ten thousand years of rain: droplets run downhill, cut valleys and drop their silt.
        const land = [];
        for (let i = 0; i < NN; i++) if (H[i] > 0.4) land.push(i);
        const tough = new Float32Array(NN).fill(1);
        for (let i = 0; i < NN; i++) {
          const x = i % N,
            z = (i / N) | 0;
          for (const s of isles)
            if (s.k !== 'home' && Math.hypot(x - s.x, z - s.z) < s.r + 4)
              tough[i] = { spire: 0.06, holm: 0.07, rime: 0.13, cinder: 0.11, skerry: 0.3 }[s.k];
        }
        const DROPS = land.length * 7;
        for (let k = 0; k < DROPS; k++) {
          const st = land[Math.floor(R() * land.length)];
          let x = (st % N) + R(),
            z = ((st / N) | 0) + R(),
            dx = 0,
            dz = 0,
            w = 1,
            s = 0,
            v = 1;
          for (let n = 0; n < 70; n++) {
            const X = x | 0,
              Z = z | 0,
              i = Z * N + X,
              a = x - X,
              b = z - Z;
            if (H[i] < -0.5) break;
            const gx = (H[i + 1] - H[i]) * (1 - b) + (H[i + N + 1] - H[i + N]) * b,
              gz = (H[i + N] - H[i]) * (1 - a) + (H[i + N + 1] - H[i + 1]) * a;
            dx = dx * 0.12 - gx * 0.88;
            dz = dz * 0.12 - gz * 0.88;
            const l = Math.sqrt(dx * dx + dz * dz);
            if (l < 1e-5) break;
            dx /= l;
            dz /= l;
            const h0 = H[i] * (1 - a) * (1 - b) + H[i + 1] * a * (1 - b) + H[i + N] * (1 - a) * b + H[i + N + 1] * a * b;
            x += dx;
            z += dz;
            if (x < 2 || z < 2 || x > N - 3 || z > N - 3) break;
            const X2 = x | 0,
              Z2 = z | 0,
              j = Z2 * N + X2,
              a2 = x - X2,
              b2 = z - Z2;
            const dh =
                H[j] * (1 - a2) * (1 - b2) + H[j + 1] * a2 * (1 - b2) + H[j + N] * (1 - a2) * b2 + H[j + N + 1] * a2 * b2 - h0,
              cap = Math.max(-dh, 0.01) * v * w * 3.2;
            if (s > cap || dh > 0) {
              const q = dh > 0 ? Math.min(dh, s) : (s - cap) * 0.3;
              s -= q;
              H[i] += q * (1 - a) * (1 - b);
              H[i + 1] += q * a * (1 - b);
              H[i + N] += q * (1 - a) * b;
              H[i + N + 1] += q * a * b;
            } else {
              const q = Math.min((cap - s) * 0.12, -dh * 0.5) * tough[i],
                c = q * 0.25,
                e = q * 0.125,
                f = q * 0.0625;
              s += q;
              H[i] -= c;
              H[i + 1] -= e;
              H[i - 1] -= e;
              H[i + N] -= e;
              H[i - N] -= e;
              H[i + N + 1] -= f;
              H[i + N - 1] -= f;
              H[i - N + 1] -= f;
              H[i - N - 1] -= f;
            }
            v = Math.sqrt(Math.max(0.05, v * v - dh * 1.2));
            w *= 0.98;
          }
          if (k % 15000 === 0) progress(0.25 + (0.35 * k) / DROPS, 'Letting the rain carve them');
        }
        // Loose ground slumps, the surf evens out the beaches, and specks of land wash away.
        for (let q = 0; q < 6; q++)
          for (let z = 2; z < N - 2; z++)
            for (let i = z * N + 2, e = z * N + N - 2; i < e; i++) {
              let b = i;
              for (const j of [i + 1, i - 1, i + N, i - N]) if (H[j] < H[b]) b = j;
              const lim = tough[i] < 0.1 ? 4 : tough[i] < 0.2 ? 1.2 : 1.5,
                m = H[i] - H[b] - lim;
              if (m > 0) {
                H[i] -= m * 0.3;
                H[b] += m * 0.3;
              }
              if (H[i] > -1.3 && H[i] < 0.9) H[i] += ((H[i + 1] + H[i - 1] + H[i + N] + H[i - N]) / 4 - H[i]) * 0.55;
            }
        {
          const seen = new Uint8Array(NN),
            st = this.stack;
          for (let s = N * 2; s < NN - N * 2; s++) {
            if (seen[s] || H[s] <= 0) continue;
            let n = 0,
              m = 0;
            st[n++] = s;
            seen[s] = 1;
            while (m < n) {
              const i = st[m++];
              for (const j of [i + 1, i - 1, i + N, i - N])
                if (!seen[j] && H[j] > 0) {
                  seen[j] = 1;
                  st[n++] = j;
                }
            }
            if (n < 14) for (let q = 0; q < n; q++) H[st[q]] = -0.5;
          }
        }
        // The mouth of the volcano, which the rain would otherwise have filled in.
        {
          const c = isles.find(q => q.k === 'cinder'),
            cx = Math.round(c.x),
            cz = Math.round(c.z);
          for (let z = -4; z <= 4; z++)
            for (let x = -4; x <= 4; x++) {
              const q = Math.hypot(x, z) / 3.5;
              if (q < 1) H[(cz + z) * N + cx + x] -= 2.7 * (1 - q * q);
            }
        }
        // The second red line is drawn so that a fair share of high ground is left above it.
        {
          const hs = [];
          for (let i = 0; i < NN; i++) if (H[i] > 3.6 && Math.hypot((i % N) - C, ((i / N) | 0) - C) < 70) hs.push(H[i]);
          hs.sort((a, b) => b - a);
          S.line2 = clamp((hs[380] || 6.5) - 0.2, 5.8, 7.6);
        }
        S.placeRuins(isles, city, R);

        // Water, climate and first growth
        for (let i = 0; i < NN; i++) S.d[i] = Math.max(0, -H[i]);
        S.sl = 0;
        S.flood(0);
        S.coarse();
        for (let a = 0; a < AA; a++) {
          S.T[a] = 12 - S.Ha[a] * 0.85 + S.lat((a / A) | 0);
          S.Q[a] = 0.6;
          S.fish[a] = S.Ha[a] <= 0.05 ? 0.6 : 0;
        }
        const vent = isles.find(q => q.k === 'cinder');
        for (let i = 0; i < NN; i++) {
          const x = i % N,
            z = (i / N) | 0,
            h = H[i],
            sl = S.slope(i);
          S.Ta[i] = 13 - Math.max(0, h) * 0.85 + S.lat(z >> 1);
          S.salt[i] = S.seaMask[i] ? 1 : h < 0.5 ? 0.3 : 0;
          if (S.seaMask[i]) {
            S.M[i] = CAP;
            S.F[i] = 0.5;
            continue;
          }
          S.M[i] = 0.24 + 0.1 * vn(x / 9, z / 9);
          S.F[i] = clamp(0.75 - sl * 0.7 - h * 0.03 + (vn(x / 11 + 50, z / 11) - 0.5) * 0.5, 0.05, 1);
          S.G[i] = clamp(0.85 - sl * 0.5 - Math.max(0, h - 8) * 0.1, 0, 1);
          if (Math.hypot(x - vent.x, z - vent.z) < 6) {
            S.ash[i] = 0.8;
            S.G[i] = 0;
            continue;
          }
          const n = fbm(x / 15 + 7, z / 15 + 3, 3),
            T = S.Ta[i];
          if (h > 0.7 && h < 10 && n > 0.5 && sl < 1.1 && R() < 0.78) {
            S.W[i] = 0.3 + R() * 0.7;
            S.sp[i] = T < 8.5 + n * 2 ? 2 : 1;
          } else if (h > 0.3 && h < 1.7 && T > 14.2 && n > 0.42 && R() < 0.3) {
            S.W[i] = 0.4 + R() * 0.5;
            S.sp[i] = 4;
          } else if (h > 0.05 && h < 0.6 && n > 0.54) {
            S.W[i] = 0.5;
            S.sp[i] = 3;
          }
        }
        S.springs = [];
        for (let k = 0; k < 40000 && S.springs.length < 11; k++) {
          const i = S.pick(land);
          if (
            H[i] > 4.5 &&
            H[i] < 11 &&
            S.slope(i) < 1.6 &&
            H[i] < (H[i + 1] + H[i - 1] + H[i + N] + H[i - N]) / 4 &&
            S.springs.every(j => Math.hypot((j % N) - (i % N), (j - i) / N) > 17)
          )
            S.springs.push(i);
        }
        S.activate();
        for (let k = 0; k < 420; k++) {
          S.water();
          if (k % 100 === 0) progress(0.62 + (0.2 * k) / 420, 'Filling the rivers');
        }
        S.flow.fill(0);
        for (let k = 0; k < 150; k++) {
          S.t = k * 2;
          S.air();
          if (k % 40 === 0) progress(0.82 + (0.16 * k) / 150, 'Waiting for the weather');
        }
        S.t = 0;
        S.regions();
        progress(1, 'Ready');
      }
      lat(z) {
        return (z / (A - 1) - 0.5) * 7;
      } // colder to the north, warmer to the south

      /* The first people's city, their five bells, and what is left of their roads. */
      placeRuins(isles, city, R) {
        const H = this.H,
          props = (this.props = []),
          bells = this.story.bells,
          add = (k, x, z, a = R() * TAU, s = 1) =>
            props.push({ k, x: +x.toFixed(2), z: +z.toFixed(2), a: +a.toFixed(2), s: +s.toFixed(2) });
        const level = (cx, cz, r, h, soft) => {
          for (let z = Math.floor(cz - r); z <= cz + r; z++)
            for (let x = Math.floor(cx - r); x <= cx + r; x++) {
              const q = Math.hypot(x - cx, z - cz) / r,
                i = this.idx(x, z);
              if (q < 1) H[i] += (h - H[i]) * (1 - smooth(soft, 1, q));
            }
        };
        level(city.x, city.z, 15, -2.15, 0.7);
        level(city.x, city.z, 5.5, -1.7, 0.75);
        // a road of standing stones from the city to the home island
        const back = city.a + Math.PI,
          rx = Math.cos(back),
          rz = Math.sin(back);
        for (let q = 6; q < 40; q += 1) {
          const x = city.x + rx * q,
            z = city.z + rz * q,
            i = this.idx(x, z);
          if (H[i] > 0.4) break;
          for (let s = -1; s <= 1; s++) {
            const j = this.idx(x - rz * s, z + rx * s);
            H[j] = Math.max(H[j], -2.2);
          }
          if (q % 3 === 0) {
            add('post', x - rz * 1.7, z + rx * 1.7, back, 0.8 + R() * 0.5);
            if (R() < 0.7) add('post', x + rz * 1.7, z - rx * 1.7, back, 0.7 + R() * 0.5);
          }
        }
        for (let k = 0; k < 12; k++) {
          const a = (k * TAU) / 12;
          add(R() < 0.3 ? 'stump' : 'column', city.x + Math.cos(a) * 4.4, city.z + Math.sin(a) * 4.4, a, 0.9 + R() * 0.35);
        }
        for (let k = 0; k < 46; k++) {
          const a = R() * TAU,
            q = 6 + R() * 7.5,
            x = city.x + Math.cos(a) * q,
            z = city.z + Math.sin(a) * q;
          if (Math.abs(Math.sin(a - back)) * q < 2 && Math.cos(a - back) > 0) continue;
          add(
            this.pickW(R, [
              ['wall', 4],
              ['column', 2],
              ['stump', 2],
              ['arch', 1.2],
              ['house', 2.4],
              ['block', 2],
            ]),
            x,
            z,
            (Math.round(a / (TAU / 8)) * TAU) / 8,
            0.8 + R() * 0.5,
          );
        }
        const out = city.a;
        for (let k = 0; k < 9; k++) {
          const s = (k - 4) * 2.1;
          add(
            'wreck',
            city.x + Math.cos(out) * (13.5 + R() * 2.5) - Math.sin(out) * s,
            city.z + Math.sin(out) * (13.5 + R() * 2.5) + Math.cos(out) * s,
            out + (R() - 0.5),
            0.9 + R() * 0.3,
          );
        }
        const bell = (x, z, where, lift) => {
          x = Math.round(x);
          z = Math.round(z);
          const h = H[this.idx(x, z)] + (lift || 0);
          level(x, z, 3.4, h, 0.55);
          bells.push({ id: bells.length, x, z, where, st: 'lost', v: 0, by: 0, goal: 0, hung: 0 });
          if (where !== 'city')
            for (let k = 0; k < 6; k++) {
              const a = (k * TAU) / 6 + R();
              add(
                this.pickW(R, [
                  ['stump', 2],
                  ['block', 1],
                  ['column', 1],
                ]),
                x + Math.cos(a) * 2.9,
                z + Math.sin(a) * 2.9,
                a,
                0.7 + R() * 0.3,
              );
            }
        };
        bell(city.x, city.z, 'city');
        const seek = (s, lo, hi, rad) => {
          let b = -1e9,
            bx = s.x,
            bz = s.z;
          for (let k = 0; k < 3000; k++) {
            const a = R() * TAU,
              q = Math.sqrt(R()) * rad,
              x = Math.round(s.x + Math.cos(a) * q),
              z = Math.round(s.z + Math.sin(a) * q),
              i = this.idx(x, z),
              h = H[i];
            if (h < lo || h > hi) continue;
            const sc = h * 0.3 - this.slope(i) * 3 - q * 0.02;
            if (sc > b) {
              b = sc;
              bx = x;
              bz = z;
            }
          }
          return [bx, bz];
        };
        const by = k => isles.find(i => i.k === k);
        bell(...seek(by('home'), 7.5, 10.5, 44), 'home');
        bell(...seek(by('cinder'), 3, 7, 10), 'cinder');
        bell(...seek(by('rime'), 5, 9.5, 12), 'rime');
        bell(by('spire').x, by('spire').z, 'spire');
        this.city = city;
      }
      pickW(R, l) {
        let s = 0;
        for (const q of l) s += q[1];
        let r = R() * s;
        for (const q of l) if ((r -= q[1]) < 0) return q[0];
        return l[0][0];
      }

      /* ---------- bookkeeping passes ---------- */
      coarse() {
        // height above the sea on the air grid, and where a boat can float
        const s = this.sl,
          H = this.H,
          d = this.d;
        for (let z = 0; z < A; z++)
          for (let x = 0; x < A; x++) {
            const i = z * 2 * N + x * 2,
              a = z * A + x;
            this.Ha[a] = Math.max(s, (H[i] + H[i + 1] + H[i + N] + H[i + N + 1]) / 4) - s;
            this.deepA[a] = d[i] > 0.6 && d[i + 1] > 0.6 && d[i + N] > 0.6 && d[i + N + 1] > 0.6 ? 1 : 0;
          }
      }
      flood(s) {
        // which cells are joined to the open sea
        const m = this.seaMask,
          st = this.stack,
          H = this.H;
        m.fill(0);
        let n = 0;
        st[n++] = 0;
        m[0] = 1;
        while (n) {
          const i = st[--n],
            x = i % N;
          if (x < N - 1 && !m[i + 1] && H[i + 1] < s) {
            m[i + 1] = 1;
            st[n++] = i + 1;
          }
          if (x > 0 && !m[i - 1] && H[i - 1] < s) {
            m[i - 1] = 1;
            st[n++] = i - 1;
          }
          if (i + N < NN && !m[i + N] && H[i + N] < s) {
            m[i + N] = 1;
            st[n++] = i + N;
          }
          if (i >= N && !m[i - N] && H[i - N] < s) {
            m[i - N] = 1;
            st[n++] = i - N;
          }
        }
      }
      regions() {
        // label land that can be walked across, so nobody plans a walk over the sea
        const c = this.comp,
          st = this.stack,
          d = this.d;
        c.fill(0);
        let id = 0;
        for (let s = N; s < NN - N; s++) {
          if (c[s] || d[s] > 0.6) continue;
          id++;
          let n = 0;
          st[n++] = s;
          c[s] = id;
          while (n) {
            const i = st[--n];
            for (let k = 0; k < 8; k++) {
              const j = i + [1, -1, N, -N, N + 1, N - 1, -N + 1, -N - 1][k],
                x = j % N;
              if (j < N || j >= NN - N || x < 1 || x > N - 2 || c[j] || d[j] > 0.6) continue;
              c[j] = id;
              st[n++] = j;
            }
          }
        }
      }
      activate() {
        // only land and shallows need the water solver; the open sea is simply at sea level
        const lim = this.sl - (this.swellT > 0 ? 12 : 2.2),
          { H, d, on, act, rim } = this;
        let n = 0,
          m = 0;
        on.fill(0);
        for (let z = 2; z < N - 2; z++)
          for (let i = z * N + 2, e = z * N + N - 2; i < e; i++)
            if (H[i] > lim) {
              on[i] = 1;
              act[n++] = i;
            }
        for (let k = 0; k < n; k++) {
          const i = act[k];
          if (!on[i + 1]) {
            on[i + 1] = 2;
            rim[m++] = i + 1;
          }
          if (!on[i - 1]) {
            on[i - 1] = 2;
            rim[m++] = i - 1;
          }
          if (!on[i + N]) {
            on[i + N] = 2;
            rim[m++] = i + N;
          }
          if (!on[i - N]) {
            on[i - N] = 2;
            rim[m++] = i - N;
          }
        }
        this.nAct = n;
        this.nRim = m;
        const s = this.sl;
        for (let i = 0; i < NN; i++)
          if (on[i] !== 1) {
            d[i] = s > H[i] ? s - H[i] : 0;
            this.fr[i] = this.fl[i] = this.fd[i] = this.fu[i] = 0;
          }
      }

      /* ---------- water: pipes between neighbouring cells, soil that soaks it up, springs that give it back ---------- */
      water() {
        const { H, d, fr, fl, fd, fu, flow, M, seaMask, snow, R, T, salt, W, act, rim, nAct, nRim, on } = this,
          s = this.sl,
          big = this.swellT > 0,
          pull = big ? 0.012 : 0.12;
        for (let k = 0; k < nRim; k++) {
          const i = rim[k];
          d[i] = s > H[i] ? s - H[i] : 0;
        }
        const flux = i => {
          const di = d[i];
          if (di < 1e-5) {
            fr[i] = fl[i] = fd[i] = fu[i] = 0;
            return;
          }
          const h = H[i] + di,
            fric = di < 0.5 ? 0.8 : 0.97,
            k = di > 4 ? 0.4 / di : 0.1;
          let a = fr[i] * fric + k * (h - H[i + 1] - d[i + 1]),
            b = fl[i] * fric + k * (h - H[i - 1] - d[i - 1]),
            c = fd[i] * fric + k * (h - H[i + N] - d[i + N]),
            e = fu[i] * fric + k * (h - H[i - N] - d[i - N]);
          if (a < 0) a = 0;
          if (b < 0) b = 0;
          if (c < 0) c = 0;
          if (e < 0) e = 0;
          const sum = a + b + c + e,
            lim = di * 0.4;
          if (sum > lim) {
            const q = lim / sum;
            a *= q;
            b *= q;
            c *= q;
            e *= q;
          }
          fr[i] = a;
          fl[i] = b;
          fd[i] = c;
          fu[i] = e;
        };
        for (let k = 0; k < nAct; k++) flux(act[k]);
        for (let k = 0; k < nRim; k++) {
          const i = rim[k],
            x = i % N;
          if (x > 0 && x < N - 1 && i >= N && i < NN - N) flux(i);
        }
        const t = this.t,
          wetK = 0.00036;
        for (let k = 0; k < nAct; k++) {
          const i = act[k],
            out = fr[i] + fl[i] + fd[i] + fu[i],
            inn = fr[i - 1] + fl[i + 1] + fd[i - N] + fu[i + N];
          let di = d[i] + inn - out;
          flow[i] += ((out + inn) * 0.5 - flow[i]) * 0.1;
          if (seaMask[i]) {
            const lv = s - H[i];
            d[i] = Math.max(0, di + (lv - di) * pull);
            M[i] = CAP;
            salt[i] += (1 - salt[i]) * 0.01;
            snow[i] = 0;
            continue;
          }
          const x = i % N,
            z = (i / N) | 0,
            a = (z >> 1) * A + (x >> 1),
            r = R[a],
            Tc = T[a];
          if (r > 0) {
            if (Tc < 0) snow[i] = Math.min(1.2, snow[i] + r * 2);
            else di += r;
          }
          if (snow[i] > 0 && Tc > 0.5) {
            const m = Math.min(snow[i], 0.0011 * Tc);
            snow[i] -= m;
            di += m * 0.5;
          }
          if (di > 0) {
            const q = Math.min(di, (CAP - M[i]) * 0.05);
            if (q > 0) {
              M[i] += q;
              di -= q;
              salt[i] *= 1 - q * 1.2;
            }
            if (di > 0.001) salt[i] *= 0.9995;
          }
          M[i] -= Math.min(M[i], wetK * Math.max(0.05, Tc / 14) * (M[i] / CAP) * (1 + 0.4 * W[i]));
          if (((x + z + t) & 3) === 0 && M[i] > 0.1) {
            // ground water creeps downhill and rises again as springs
            const j = (t >> 2) & 1 ? ((t >> 3) & 1 ? i + 1 : i - 1) : (t >> 3) & 1 ? i + N : i - N,
              g = H[i] - H[j];
            if (g > 0.02 && on[j] === 1) {
              const q = (Math.min(0.004, 0.006 * g) * (M[i] - 0.1)) / CAP;
              M[i] -= q;
              if (seaMask[j]) d[j] += q;
              else {
                M[j] += q;
                if (M[j] > CAP) {
                  d[j] += M[j] - CAP;
                  M[j] = CAP;
                }
              }
            }
          }
          d[i] = di > 1e-5 ? di - Math.min(di, (0.00006 * Math.max(0, Tc)) / 10) : 0;
        }
        for (const j of this.springs) d[j] += 0.075;
      }
      erode() {
        // running water carries soil down to the flats and out to sea; steep ground slumps
        const { H, d, flow, seaMask, W, G, act } = this;
        for (let k = 0; k < 1500; k++) {
          let i = act[Math.floor(this.rnd() * this.nAct)];
          if (seaMask[i]) continue;
          const sl = this.slope(i);
          if (d[i] > 0.02 && flow[i] > 0.004) {
            const e = Math.min(
              0.02,
              flow[i] * sl * 0.12 * (1 - 0.8 * Math.max(W[i], G[i] * 0.6)) * (this.built[i] > 0 ? 0.2 : 1),
            );
            if (e < 2e-5) continue;
            H[i] -= e;
            this.F[i] *= 1 - e * 2;
            for (let n = 0; n < 14 && !seaMask[i]; n++) {
              let b = i,
                bv = H[i] + d[i];
              for (const j of [i + 1, i - 1, i + N, i - N])
                if (j > 0 && j < NN && H[j] + d[j] < bv) {
                  bv = H[j] + d[j];
                  b = j;
                }
              if (b === i) break;
              i = b;
              if (n > 3 && this.slope(i) < 0.1) break;
            }
            H[i] += e;
            if (!seaMask[i]) this.F[i] = Math.min(1, this.F[i] + e * 6);
            else {
              const a = this.ai(i % N, (i / N) | 0);
              this.fish[a] = Math.min(1.3, this.fish[a] + e * 8);
            }
          } else if (sl > 1.7 && this.built[i] < 0.5) {
            let b = i;
            for (const j of [i + 1, i - 1, i + N, i - N]) if (H[j] < H[b]) b = j;
            const q = (H[i] - H[b] - 1.6) * 0.1;
            if (q > 0) {
              H[i] -= q;
              H[b] += q;
            }
          }
          if (this.snow[i] > 0.25 && sl > 0.9 && this.temp(i % N, (i / N) | 0) > 1.5) this.avalanche(i);
        }
      }
      avalanche(i) {
        if (this.t - (this.lastSlide || -999) < 60) return;
        this.lastSlide = this.t;
        const x0 = i % N,
          z0 = (i / N) | 0;
        let m = 0;
        for (let n = 0; n < 16; n++) {
          let b = i;
          for (const j of [i + 1, i - 1, i + N, i - N, i + N + 1, i - N - 1, i + N - 1, i - N + 1])
            if (this.H[j] < this.H[b]) b = j;
          m += this.snow[i] * 0.8;
          this.snow[i] *= 0.2;
          this.W[i] *= 0.3;
          if (b === i || this.seaMask[b]) break;
          i = b;
        }
        this.snow[i] = Math.min(1.2, this.snow[i] + m * 0.4);
        this.emit('slide', { x: x0, z: z0, x2: i % N, z2: (i / N) | 0 });
        this.sign('slide', -0.8, i % N, (i / N) | 0, 10, 0.5);
        this.discover('avalanche', x0, z0);
      }

      /* ---------- air: wind, heat, vapour, cloud and rain ---------- */
      air() {
        const { T, Q, C, R, U, V, gx, gz, heat, Ha, b1, b2, b3, b4, b5, lift, mist, M, W } = this,
          y = (this.t % YEAR) / YEAR;
        this.wa += (this.rnd() - 0.5) * 0.03;
        this.wet = clamp(this.wet + (this.rnd() - 0.5) * 0.05 + (0.5 - this.wet) * 0.006 + this.tempest * 0.02, 0, 1);
        const ws = 0.2 + 0.1 * Math.sin(this.t / 130) + (y > 0.7 ? 0.1 : 0) + this.tempest * 0.22,
          wx = (this.wx = Math.cos(this.wa) * ws),
          wz = (this.wz = Math.sin(this.wa) * ws),
          base = 13 + 8 * Math.sin(TAU * (y - 0.125)) - this.gloom();
        for (let z = 0, i = 0; z < A; z++)
          for (let x = 0; x < A; x++, i++) {
            const l = x ? i - 1 : i,
              r = x < A - 1 ? i + 1 : i,
              u = z ? i - A : i,
              w = z < A - 1 ? i + A : i,
              hx = (Ha[r] - Ha[l]) * 0.25,
              hz = (Ha[w] - Ha[u]) * 0.25;
            let a = wx + gx[i],
              b = wz + gz[i];
            const up = a * hx + b * hz,
              hh = hx * hx + hz * hz + 0.15;
            if (up > 0) {
              const q = (up / hh) * 0.75;
              a -= q * hx;
              b -= q * hz;
            } // air bends round high ground
            a += (T[r] - T[l]) * 0.006;
            b += (T[w] - T[u]) * 0.006; // and is drawn toward warmth
            U[i] += (a - U[i]) * 0.2;
            V[i] += (b - V[i]) * 0.2;
            lift[i] = up * 1.1 + heat[i] * 0.012 + (Ha[i] > 0.02 && T[i] > 17 ? (T[i] - 17) * 0.035 : 0);
          }
        for (let z = 1; z < A - 1; z++)
          for (let i = z * A + 1, e = z * A + A - 1; i < e; i++) {
            const q = lift[i] - (U[i + 1] - U[i - 1] + V[i + A] - V[i - A]) * 0.7;
            lift[i] = q < -0.25 ? -0.25 : q > 0.5 ? 0.5 : q;
          }
        for (let z = 0, i = 0; z < A; z++)
          for (let x = 0; x < A; x++, i++) {
            let X = x - U[i],
              Z = z - V[i];
            X = X < 0 ? 0 : X > A - 1.001 ? A - 1.001 : X;
            Z = Z < 0 ? 0 : Z > A - 1.001 ? A - 1.001 : Z;
            const a = X | 0,
              b = Z | 0,
              p = X - a,
              q = Z - b,
              j = b * A + a,
              w0 = (1 - p) * (1 - q),
              w1 = p * (1 - q),
              w2 = (1 - p) * q,
              w3 = p * q;
            b1[i] = T[j] * w0 + T[j + 1] * w1 + T[j + A] * w2 + T[j + A + 1] * w3;
            b2[i] = Q[j] * w0 + Q[j + 1] * w1 + Q[j + A] * w2 + Q[j + A + 1] * w3;
            b3[i] = C[j] * w0 + C[j + 1] * w1 + C[j + A] * w2 + C[j + A + 1] * w3;
            b4[i] = heat[j] * w0 + heat[j + 1] * w1 + heat[j + A] * w2 + heat[j + A + 1] * w3;
            b5[i] = mist[j] * w0 + mist[j + 1] * w1 + mist[j + A] * w2 + mist[j + A + 1] * w3;
          }
        const seaT0 = 13 + 5 * Math.sin(TAU * (y - 0.2)) - this.gloom() * 0.5;
        for (let z = 0, i = 0; z < A; z++) {
          const lat = this.lat(z),
            seaT = seaT0 + lat;
          for (let x = 0; x < A; x++, i++) {
            const hot = (heat[i] = (b4[i] * 0.3 + heat[i] * 0.7) * 0.992),
              sea = Ha[i] < 0.02,
              edge = x < 2 || z < 2 || x > A - 3 || z > A - 3,
              li = z * 2 * N + x * 2;
            const te = (sea ? seaT : base + lat - Ha[i] * 0.85) + hot - Math.min(3, C[i] * 2);
            T[i] = b1[i] + (te - b1[i]) * (sea ? 0.06 : 0.1);
            let qv = b2[i],
              c = b3[i];
            const Ti = T[i],
              qs = qsat(Ti);
            if (edge) {
              qv = qsat(seaT) * (0.7 + 0.55 * this.wet);
              c = Math.max(0, this.wet - 0.6) * 1.5;
            }
            const wind = Math.sqrt(U[i] * U[i] + V[i] * V[i]);
            if (qs > qv) qv += (qs - qv) * (sea ? 0.012 * (0.5 + wind * 2) : ((0.009 * M[li]) / CAP) * (0.6 + W[li]));
            const sat = qs * (1 - lift[i]);
            if (qv > sat) {
              const k = (qv - sat) * 0.22;
              qv -= k;
              c += k;
            } else {
              const k = Math.min(c, (sat - qv) * 0.022);
              c -= k;
              qv += k;
            }
            const r = c > 0.3 ? (c - 0.3) * 0.035 : 0;
            c -= r;
            R[i] = Math.min(r * 0.5, 0.0045);
            Q[i] = qv;
            C[i] = c > 1.8 ? 1.8 : c;
            gx[i] *= 0.988;
            gz[i] *= 0.988;
            // sea fog: cold air lying on warmer water; heat and wind clear it
            let mi = b5[i] * (0.994 - wind * 0.02);
            if (sea && Ti < seaT - 5) mi += 0.012;
            if (hot > 0.4) mi *= 1 - Math.min(0.09, hot * 0.02);
            mist[i] = mi < 0.002 ? 0 : mi > 1 ? 1 : mi;
            // (the tutorial holds lightning back until it has explained it)
            if (c > 0.55 && Ti > 12 && !edge && this.grace !== 1 && this.rnd() < (c - 0.5) * (Ti - 11 + Math.max(0, hot) * 2.5) * 0.0009)
              this.strike(x * 2 + this.rnd() * 2, z * 2 + this.rnd() * 2, hot > 1);
          }
        }
        const f = this.fish,
          H = this.H;
        for (let k = 0; k < 1100; k++) {
          const i = ((1 + this.rnd() * (A - 2)) | 0) * A + ((1 + this.rnd() * (A - 2)) | 0);
          if (Ha[i] > 0.02) {
            f[i] = 0;
            continue;
          }
          const dep = this.sl - H[((i / A) | 0) * 2 * N + (i % A) * 2],
            cap = Math.max(0.12, 1 - 0.15 * Math.max(0, dep - 1.5));
          f[i] += f[i] * (cap - f[i]) * 0.05 + 0.0008;
          const j = i + [1, -1, A, -A][(this.rnd() * 4) | 0];
          if (Ha[j] <= 0.02) {
            const q = (f[i] - f[j]) * 0.2;
            f[i] -= q;
            f[j] += q;
          }
        }
      }
      gloom() {
        return this.erupt && this.erupt.ash > 0 ? Math.min(4, this.erupt.ash * 4) : 0;
      } // ash in the sky dims the sun
      strike(x, z, called) {
        let b = this.idx(x, z);
        for (let k = 0; k < 10; k++) {
          const j = this.idx(x + this.rnd() * 6 - 3, z + this.rnd() * 6 - 3);
          if (this.H[j] + this.W[j] > this.H[b] + this.W[b]) b = j;
        }
        x = b % N;
        z = (b / N) | 0;
        this.emit('bolt', { x, z });
        if (called) this.discover('storm', x, z);
        if (this.seaMask[b]) return;
        if (this.fuel(b) > 0.25 && this.M[b] < CAP * 0.85) {
          this.fire[b] = 0.5;
          if (called) this.discover('wildfire', x, z);
        }
        this.sign('lightning', -1, x, z, 13, 0.8);
      }

      /* ---------- plants and fire ---------- */
      fuel(i) {
        return this.W[i] + this.G[i] * 0.35;
      }
      veg(ph) {
        const { H, M, salt, F, G, W, sp, Ta, T, R, fire, ash, crop, field, seaMask, d, snow, built, path_, lava } = this,
          s = this.calmSea();
        for (let i = ph; i < NN; i += 8) {
          if (seaMask[i]) {
            if (!W[i] && !G[i] && !field[i]) {
              ash[i] = 0;
              fire[i] = 0;
              continue;
            }
            if (sp[i] !== 3 || d[i] > 0.9) {
              W[i] *= 0.97;
              if (W[i] < 0.02) {
                W[i] = 0;
                sp[i] = 0;
              }
            }
            G[i] = G[i] < 0.01 ? 0 : G[i] * 0.9;
            fire[i] = 0;
            field[i] = 0;
            crop[i] = 0;
            ash[i] = 0;
            if (sp[i] !== 3) continue;
          }
          if (lava[i] > 0.01) continue;
          const x = i % N,
            z = (i / N) | 0;
          if (x < 2 || z < 2 || x > N - 3 || z > N - 3) continue;
          const a = (z >> 1) * A + (x >> 1),
            Tc = T[a],
            m = M[i] / CAP,
            sa = salt[i],
            sl = this.slope(i);
          Ta[i] += (Tc - Ta[i]) * 0.007;
          ash[i] *= 0.992;
          if (built[i] > 0) built[i] *= 0.9992;
          path_[i] *= 0.9975;
          if (sa > 0.002 && !seaMask[i]) salt[i] = sa * (1 - 0.0035 - 0.01 * m - Math.min(0.03, R[a] * 9)); // rain and time wash the salt out
          const drown = d[i] > 0.25 && sp[i] !== 3 ? 1 : 0,
            live = Tc > 3 ? Math.min(1, (Tc - 3) / 8) : 0;
          const gs =
            clamp((m - 0.15) * 2.4, -0.5, 1) * clamp(1 - sa * 2.2, -1, 1) * (0.35 + F[i] * 0.8) * (1 - 0.75 * W[i]) - sl * 0.25;
          if (field[i]) {
            G[i] *= 0.8;
            const cs = live * bell(m, 0.55, 0.5) * (0.3 + F[i]) * (1 - sa * 2.5);
            crop[i] = clamp(crop[i] + (cs > 0 ? cs * 0.02 : -0.006) - (snow[i] > 0.1 || Tc < -1 ? 0.02 : 0) - drown * 0.03, 0, 1);
            F[i] = Math.max(0.05, F[i] - (cs > 0 ? 0.0006 : 0));
          } else
            G[i] = clamp(
              G[i] + (gs > G[i] * 0.8 ? 0.05 * live * (gs - G[i] * 0.8 + 0.05) : (gs - G[i]) * 0.012) - drown * 0.05,
              0,
              1,
            );
          if (W[i] < 0.03 && G[i] < 0.05 && gs > 0.1) G[i] += 0.003;
          if (sp[i]) {
            const k = sp[i];
            let su;
            if (k === 1 || k === 5) su = Math.min(bell(Ta[i], 14, 8), clamp((m - 0.2) * 3, -0.6, 1), 1 - sa * 3);
            else if (k === 2) su = Math.min(bell(Ta[i], 6, 8), clamp((m - 0.13) * 3.5, -0.6, 1), 1 - sa * 3);
            else if (k === 3) su = Math.min(bell(Ta[i], 14, 9), bell(H[i] - s, 0.25, 0.75));
            else su = Math.min(bell(Ta[i], 18, 6), bell(H[i] - s, 1.1, 1.7), 1 - sa);
            if (drown) su = -0.6;
            su *= su > 0 ? (0.45 + F[i] * 0.6) * (0.25 + live) : 1;
            W[i] = clamp(W[i] + (su > 0 ? 0.022 * su * (1.05 - W[i]) * (W[i] + 0.12) * 2 : 0.02 * su), 0, 1);
            F[i] = Math.min(1, F[i] + W[i] * 0.0006 + G[i] * 0.0002);
            if (W[i] <= 0.015) {
              W[i] = 0;
              sp[i] = 0;
            } else if (W[i] > 0.55 && this.rnd() < 0.014 * live) {
              // seed on the wind
              const u = this.U[a] * 26,
                v = this.V[a] * 26,
                q = this.rnd(),
                j = this.idx(x + u * q + (this.rnd() - 0.5) * 5, z + v * q + (this.rnd() - 0.5) * 5);
              if (
                !sp[j] &&
                !field[j] &&
                (!seaMask[j] || k === 3) &&
                !(built[j] > 0.3) &&
                path_[j] < 0.5 &&
                this.slope(j) < 1.25 &&
                this.rnd() < 0.7
              ) {
                sp[j] = k;
                W[j] = 0.05;
                if (Math.abs(this.gx[a]) + Math.abs(this.gz[a]) > 0.5) this.discover('seeds', j % N, (j / N) | 0);
              }
            }
          } else F[i] = Math.min(1, F[i] + G[i] * 0.0002);
          if (fire[i] > 0) {
            const f = this.fuel(i),
              was = fire[i];
            fire[i] = clamp(was + (f > 0.08 ? 0.12 : -0.35) - m * 0.12 - R[a] * 45, 0, 1);
            W[i] *= 0.88;
            G[i] *= 0.6;
            crop[i] *= 0.6;
            ash[i] = 1;
            F[i] = Math.min(1, F[i] + 0.008);
            if (!fire[i] && f > 0.2 && R[a] > 0.001) this.discover('quenched', x, z);
            if (fire[i] > 0.2)
              for (let k = 0; k < 2; k++) {
                const an = this.rnd() * TAU,
                  cx = Math.cos(an),
                  cz = Math.sin(an),
                  j = this.idx(x + cx * 1.5, z + cz * 1.5),
                  al = cx * this.U[a] + cz * this.V[a];
                if (
                  !fire[j] &&
                  this.fuel(j) > 0.22 &&
                  !seaMask[j] &&
                  this.rnd() < clamp((1 - (M[j] / CAP) * 1.25) * (0.55 + al * 1.6), 0, 0.9)
                )
                  fire[j] = 0.3;
              }
            if (this.rnd() < 0.06) this.sign('fire', -0.9, x, z, 7, 0.6);
          } else if (m < 0.16 && Tc > 21 && this.fuel(i) > 0.5 && this.rnd() < 0.000006) fire[i] = 0.4;
        }
      }

      /* ---------- the volcano: rock that flows, burns, and cools into new land ---------- */
      volcano() {
        const { H, lava, d } = this,
          e = this.erupt,
          c = this.isles.find(i => i.k === 'cinder'),
          cx = Math.round(c.x),
          cz = Math.round(c.z);
        const hot = this.heat[this.ai(cx, cz)];
        this.magma = Math.max(0, this.magma + (hot > 3 ? (hot - 3) * 0.0006 : -0.0004));
        if (this.magma > 1 && !(e && e.left > 0)) this.awaken(260, 1);
        for (let z = -6; z <= 6; z++)
          for (let x = -6; x <= 6; x++) {
            const k = 1 - (x * x + z * z) / 37,
              i = (cz + z) * N + cx + x;
            if (k <= 0 || this.seaMask[i]) continue;
            this.ash[i] = Math.max(this.ash[i], 0.2 + 0.65 * k);
            this.W[i] *= 1 - 0.06 * k;
            this.G[i] *= 1 - 0.08 * k;
            if (this.W[i] < 0.06) this.W[i] = this.sp[i] = 0;
          } // nothing grows near the mouth
        if (!e) return;
        if (e.ash > 0) e.ash -= 0.0006;
        if (e.left > 0) {
          e.left -= 3;
          e.ash = Math.min(1, e.ash + 0.012);
          for (let q = 0; q < 4; q++) {
            const j = this.idx(cx + this.rnd() * 3 - 1.5, cz + this.rnd() * 3 - 1.5);
            lava[j] += 0.34;
          }
          this.C[this.ai(cx, cz)] = Math.min(1.6, this.C[this.ai(cx, cz)] + 0.06);
          if (this.rnd() < 0.03) this.sign('eruption', -0.9, cx, cz, 46, 0.5);
          if (this.rnd() < 0.1) this.emit('rumble', { x: cx, z: cz });
        }
        let any = 0;
        for (let z = Math.max(2, cz - 34); z < Math.min(N - 2, cz + 34); z++)
          for (let i = z * N + Math.max(2, cx - 34), end = z * N + Math.min(N - 2, cx + 34); i < end; i++) {
            const L = lava[i];
            if (L < 0.004) {
              if (L) {
                H[i] += L;
                lava[i] = 0;
              }
              continue;
            }
            any = 1;
            let b = i,
              bv = H[i] + L;
            for (const j of [i + 1, i - 1, i + N, i - N]) {
              const q = H[j] + lava[j];
              if (q < bv) {
                bv = q;
                b = j;
              }
            }
            const df = H[i] + L - bv;
            if (b !== i && df > 0.1 && L > 0.05) {
              const q = Math.min(L * 0.6, (df - 0.08) * 0.3);
              lava[i] -= q;
              lava[b] += q;
            }
            const wet = d[i] > 0.05,
              cool = Math.min(lava[i], lava[i] * (wet ? 0.05 : 0.006) + (wet ? 0.004 : 0.0009));
            lava[i] -= cool;
            H[i] += cool * 0.95;
            if (wet) {
              const a = this.ai(i % N, z);
              this.C[a] = Math.min(1.4, this.C[a] + 0.012);
              if (this.seaMask[i] && H[i] > this.sl - 0.1) this.discover('newland', i % N, z);
              if (this.rnd() < 0.02) this.emit('steam', { x: i % N, z });
            }
            this.W[i] = this.G[i] = this.crop[i] = this.snow[i] = 0;
            this.sp[i] = this.field[i] = 0;
            this.ash[i] = 1;
            this.F[i] = Math.min(1, this.F[i] + 0.004);
            this.M[i] *= 0.97;
            for (const j of [i + 1, i - 1, i + N, i - N])
              if (!this.fire[j] && this.fuel(j) > 0.2 && this.rnd() < 0.2) this.fire[j] = 0.5;
          }
        if (any) this.dirtyH = 1;
        else if (e.left <= 0 && e.ash <= 0) this.erupt = null;
      }
      awaken(ticks, called) {
        const c = this.isles.find(i => i.k === 'cinder');
        this.erupt = { left: ticks, ash: this.erupt ? this.erupt.ash : 0 };
        this.magma = 0;
        this.emit('erupt', { x: c.x, z: c.z });
        this.sign('eruption', -0.9, c.x, c.z, 60, 0.5);
        this.log('The mountain on Cinder splits open.', c.x, c.z, 3);
        if (called) this.discover('volcano', c.x, c.z);
      }

      /* ---------- saving ---------- */
      save() {
        // plain values stay as they are; big arrays become 16-bit
        const o = {},
          skip = new Set([
            'Ha',
            'b1',
            'b2',
            'b3',
            'b4',
            'b5',
            'lift',
            'flow',
            'on',
            'act',
            'rim',
            'gs',
            'stamp',
            'from',
            'comp',
            'stack',
            'deepA',
            'events',
            'fr',
            'fl',
            'fd',
            'fu',
            'wc',
            'wcT',
            'sgs',
            'sfr',
            'sst',
          ]);
        for (const k of Object.keys(this)) {
          if (skip.has(k)) continue;
          const v = this[k];
          if (v instanceof Float32Array) {
            let m = 1e-6;
            for (let i = 0; i < v.length; i++) {
              const q = Math.abs(v[i]);
              if (q > m) m = q;
            }
            const a = new Int16Array(v.length);
            for (let i = 0; i < a.length; i++) a[i] = (v[i] / m) * 32767;
            o[k] = { m, a };
          } else if (v instanceof Uint8Array) o[k] = { u: v.slice() };
          else o[k] = typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
        }
        return o;
      }
      static load(o) {
        const s = Object.create(Sim.prototype);
        for (const k in o) {
          const v = o[k];
          if (v && v.a && v.m) {
            const f = new Float32Array(v.a.length);
            for (let i = 0; i < f.length; i++) f[i] = (v.a[i] / 32767) * v.m;
            s[k] = f;
          } else if (v && v.u) s[k] = new Uint8Array(v.u);
          else s[k] = v;
        }
        for (const k of [...LAND, 'on']) if (!s[k]) s[k] = new Float32Array(NN);
        for (const k of AIR) if (!s[k]) s[k] = new Float32Array(AA);
        s.events = [];
        s.scratch();
        s.flood(s.sl);
        s.coarse();
        s.activate();
        s.regions();
        return s;
      }
    }
    root.TB = {
      Sim,
      extend: o => Object.defineProperties(Sim.prototype, Object.getOwnPropertyDescriptors(o)),
      N,
      A,
      RG,
      YEAR,
      GREAT,
      CAP,
      TAU,
      clamp,
      smooth,
      bell,
      qsat,
    };
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
