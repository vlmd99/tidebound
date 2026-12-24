/* Tidebound: the player's hands. Every tool only pushes on a physical field; what the push means is up to the people who see it. */
(function (g) {
  function part(root) {
    'use strict';
    const TB = root.TB,
      { Sim, N, A, CAP, clamp } = TB;
    // cost is per tick while held, or once per use when `tap` is set
    const TOOLS = {
      look: { name: 'Look', cost: 0 },
      rain: { name: 'Rain', cost: 0.5 },
      warm: { name: 'Warm', cost: 0.42 },
      wind: { name: 'Wind', cost: 0.4, drag: 1 },
      light: { name: 'Light', cost: 12, tap: 1 },
      chill: { name: 'Chill', cost: 0.42 },
      raise: { name: 'Raise', cost: 1.05 },
      lower: { name: 'Lower', cost: 1.05 },
      bloom: { name: 'Bloom', cost: 0.7 },
      bolt: { name: 'Bolt', cost: 15, tap: 1 },
      swell: { name: 'Swell', cost: 0.8, drag: 1 },
    };
    // Things the weather can do that nobody tells you about.
    const CODEX = {
      storm: ['Thunderhead', 'A full cloud over hot ground throws lightning.', 'Rain, then something from below.'],
      snow: ['Snowfall', 'Rain falling through freezing air settles as snow.', 'Cold first. Then a cloud.'],
      wildfire: ['Wildfire', 'Lightning in dry wood starts a fire, and the wind carries it.', 'A dry summer and one bad spark.'],
      quenched: ['Cloudburst', 'Heavy rain puts out a fire.', 'What a fire fears.'],
      seeds: ['Seeds on the wind', 'A gust through a wood plants trees far downwind.', 'Trees cannot walk, but they can travel.'],
      river: [
        'A river turned',
        'Water follows the lowest way down, and you can move the lowest way.',
        'Dig beside running water.',
      ],
      lake: ['A new lake', 'A hollow in the land fills and stays full.', 'Somewhere for the rain to rest.'],
      bridge: ['Land from the sea', 'Raise the seabed far enough and it becomes a shore.', 'The sea has a floor.'],
      avalanche: ['Avalanche', 'Deep snow on a steep slope comes down when it warms.', 'Spring comes too fast to a steep place.'],
      volcano: [
        'The mountain wakes',
        'Heat the crater on Cinder for long enough and it answers.',
        'One island is only sleeping.',
      ],
      newland: ['New land', 'Lava reaching the sea cools into rock that was not there before.', 'Where fire meets water.'],
      fog: ['Sea fog', 'Cold air on warm water hides everything. Signs do not carry through it.', 'Chill the open sea.'],
      rainbow: ['Rainbow', 'Light through falling rain.', 'Two tools, one sky.'],
      fullsail: ['Full sail', 'A gust behind a boat sends it flying.', 'Boats have something you can push.'],
      spout: ['Waterspout', 'Wind turning in a circle over warm sea lifts the water off its bed.', 'Stir the air above the sea.'],
      blossom: [
        'Blossom grove',
        'A wood that is blessed again and again learns to flower.',
        'Be generous to one group of trees.',
      ],
      aurora: ['Northern lights', 'Bitter cold on a clear night sets the sky moving.', 'Freeze the night.'],
    };

    TB.extend({
      disc(x, z, r, f) {
        const X = x / 2,
          Z = z / 2;
        for (let j = Math.max(0, (Z - r) | 0); j <= Math.min(A - 1, Z + r); j++)
          for (let i = Math.max(0, (X - r) | 0); i <= Math.min(A - 1, X + r); i++) {
            const q = 1 - Math.hypot(i - X, j - Z) / r;
            if (q > 0) f(j * A + i, q * q * (3 - 2 * q));
          }
      },
      pour(x, z, q = 1) {
        this.disc(x, z, 5, (a, w) => {
          this.C[a] += 0.085 * w * q;
          this.Q[a] += 0.05 * w * q;
        });
      },
      warm(x, z, s) {
        this.disc(x, z, 5, (a, w) => {
          this.heat[a] = clamp(this.heat[a] + s * 1.1 * w, -16, 16);
        });
      },
      blow(x, z, dx, dz) {
        this.disc(x, z, 8, (a, w) => {
          this.gx[a] = clamp(this.gx[a] + dx * w, -1.1, 1.1);
          this.gz[a] = clamp(this.gz[a] + dz * w, -1.1, 1.1);
        });
      },
      sculpt(x, z, s) {
        const r = 4.5,
          c = this.idx(x, z),
          wasSea = this.seaMask[c],
          top = 24;
        for (let j = Math.max(3, (z - r) | 0); j <= Math.min(N - 4, z + r); j++)
          for (let i = Math.max(3, (x - r) | 0); i <= Math.min(N - 4, x + r); i++) {
            const q = 1 - Math.hypot(i - x, j - z) / r;
            if (q > 0) {
              const k = j * N + i;
              this.H[k] = clamp(this.H[k] + s * 0.11 * q * q * (3 - 2 * q), -9, top);
              if (s > 0) this.G[k] *= 0.985;
            }
          }
        this.dirtyH = 1;
        if (wasSea && this.H[c] > this.sl + 0.35) this.discover('bridge', x, z);
        if (s < 0)
          this.dug = {
            x,
            z,
            t: this.t,
            d: this.dug && this.t - this.dug.t < 8 ? this.dug.d : this.d[c],
            f: this.dug && this.t - this.dug.t < 8 ? this.dug.f : this.flow[c],
          };
        if (this.people.some(p => Math.abs(p.x - x) < 7 && Math.hypot(p.x - x, p.z - z) < 7))
          this.sign('quake', -0.7, x, z, 9, 0.5);
      },
      shine(x, z) {
        // a shaft of light: the plainest good sign there is, and the curious will come and look
        this.heardLight = { x, z, t: this.t };
        this.last = {};
        this.emit('light', { x, z });
        const a = this.ai(x, z);
        this.C[a] = Math.max(0, this.C[a] - 0.1);
        if (this.R[a] > 0.0006) this.discover('rainbow', x, z);
        const n = this.sign('light', 0.8, x, z, 13, 0.75);
        if (this.story.ch === 3 && this.deep)
          this.deep.lure = Math.hypot(this.deep.x - x, this.deep.z - z) < 70 && this.seaMask[this.idx(x, z)] ? this.t + 420 : 0;
        return n;
      },
      thunder(x, z) {
        this.last = {};
        const i = this.idx(x, z);
        if (this.strikeDeep(x, z)) {
          this.emit('bolt', { x, z });
          return;
        }
        this.emit('bolt', { x, z });
        if (this.seaMask[i]) {
          this.sign('lightning', -0.9, x, z, 13, 0.8);
          return;
        }
        if (this.fuel(i) > 0.25 && this.M[i] < CAP * 0.8) this.fire[i] = 0.5;
        this.sign('lightning', -1, x, z, 13, 0.9);
      },
      bless(x, z) {
        // growth, where there is anything to grow
        const r = 5.5;
        let wood = 0,
          n = 0;
        for (let j = Math.max(3, (z - r) | 0); j <= Math.min(N - 4, z + r); j++)
          for (let i = Math.max(3, (x - r) | 0); i <= Math.min(N - 4, x + r); i++) {
            const q = 1 - Math.hypot(i - x, j - z) / r,
              k = j * N + i;
            if (q <= 0 || this.seaMask[k] || this.d[k] > 0.3) continue;
            n++;
            const w = q * 0.02;
            this.ash[k] *= 0.95;
            this.F[k] = Math.min(1, this.F[k] + w * 0.3);
            this.salt[k] *= 1 - w;
            if (this.field[k]) this.crop[k] = Math.min(1, this.crop[k] + w * 0.7);
            else this.G[k] = Math.min(1, this.G[k] + w);
            if (this.sp[k] && this.W[k] > 0.05) {
              this.W[k] = Math.min(1, this.W[k] + w * 0.8);
              if (this.W[k] > 0.7) {
                wood++;
                if (this.sp[k] === 1 && this.rnd() < 0.004 * q) {
                  this.sp[k] = 5;
                  this.discover('blossom', x, z);
                }
              }
            }
          }
        if (n && this.t % 40 === 0) this.sign('bloom', 0.5, x, z, 10, 0.45);
        return wood;
      },
      swell(x, z, dx, dz) {
        const l = Math.hypot(dx, dz);
        if (l < 0.02 || !this.seaMask[this.idx(x, z)]) return;
        this.surge(x, z, dx, dz, Math.min(0.16, l * 0.28));
      },
      /* One tick of a held tool. Returns false when the player has nothing left to spend. */
      hold(h) {
        const T = TOOLS[h.tool];
        if (!T || !T.cost) return true;
        const { x, z } = h,
          a = this.ai(x, z);
        if (T.tap) {
          if (h.used) return true;
          h.used = 1;
        }
        if (this.sway < T.cost) {
          this.emit('spent', {});
          return false;
        }
        if (T.drag && !(Math.abs(h.dx) + Math.abs(h.dz) > 0.01)) return true;
        this.sway -= T.cost;
        this.handsT = this.t;
        this.touched(h.tool, x, z);
        this.stats[h.tool] = (this.stats[h.tool] || 0) + 1;
        switch (h.tool) {
          case 'rain':
            this.pour(x, z);
            if (this.T[a] < 0 && this.R[a] > 0.0005 && !this.seaMask[this.idx(x, z)]) this.discover('snow', x, z);
            break;
          case 'warm':
            this.warm(x, z, 1);
            break;
          case 'chill':
            this.warm(x, z, -1);
            if (this.seaMask[this.idx(x, z)] && this.mist[a] > 0.45) this.discover('fog', x, z);
            if (this.night && this.T[a] < -7 && this.C[a] < 0.25) {
              this.discover('aurora', x, z);
              this.auroraT = 500;
            }
            break;
          case 'wind':
            this.blow(x, z, h.dx, h.dz);
            this.twist(x, z);
            h.dx *= 0.9;
            h.dz *= 0.9;
            break;
          case 'swell':
            this.swell(x, z, h.dx, h.dz);
            h.dx *= 0.9;
            h.dz *= 0.9;
            break;
          case 'raise':
            this.sculpt(x, z, 1);
            break;
          case 'lower':
            this.sculpt(x, z, -1);
            break;
          case 'bloom':
            this.bless(x, z);
            break;
          case 'light':
            this.shine(x, z);
            break;
          case 'bolt':
            this.thunder(x, z);
            break;
        }
        return true;
      },
      twist(x, z) {
        // wind going round and round over warm water picks the water up
        const X = clamp(x >> 1, 5, A - 6),
          Z = clamp(z >> 1, 5, A - 6),
          i = Z * A + X,
          c = Math.abs(this.gz[i + 3] - this.gz[i - 3] - (this.gx[i + 3 * A] - this.gx[i - 3 * A]));
        if (c > 1.15 && !this.spout && this.Ha[i] < 0.02 && this.T[i] > 9) {
          this.spout = { x: X * 2, z: Z * 2, t: 260 };
          this.emit('spout', { x, z });
          this.discover('spout', x, z);
        }
      },
      spoutStep() {
        const s = this.spout;
        if (!s) return;
        if (--s.t <= 0) {
          this.spout = null;
          return;
        }
        const a = this.ai(s.x, s.z);
        s.x = clamp(s.x + this.U[a] * 0.5 + this.gx[a] * 0.3, 6, N - 7);
        s.z = clamp(s.z + this.V[a] * 0.5 + this.gz[a] * 0.3, 6, N - 7);
        if (this.seaMask[this.idx(s.x, s.z)]) {
          s.fish = Math.min(1, (s.fish || 0) + this.fish[a] * 0.01);
          this.fish[a] *= 0.99;
          this.C[a] = Math.min(1.5, this.C[a] + 0.05);
          return;
        }
        s.t -= 2;
        if (s.t % 25 < 3) this.sign('gale', -0.4, s.x, s.z, 7, 0.4);
        if (s.fish > 0.3)
          for (const v of this.villages)
            if (Math.hypot(v.x - s.x, v.z - s.z) < 8) {
              v.food += 14 * s.fish;
              s.fish = 0;
              this.last = {};
              this.sign('harvest', 0.7, v.x, v.z, 10, 0.6);
              this.once('fishrain' + v.id, `It rains fish on ${v.name}. Nobody is going to believe this.`, v.x, v.z, 3);
            }
      },
      watchDig() {
        const D = this.dug;
        if (!D || this.t - D.t < 60) return;
        const i = this.idx(D.x, D.z);
        if (!this.seaMask[i]) {
          if (this.flow[i] > 0.03 && D.f < 0.012) this.discover('river', D.x, D.z);
          if (this.d[i] > 0.9 && D.d < 0.3) this.discover('lake', D.x, D.z);
        }
        if (this.t - D.t > 420) this.dug = null;
      },
      discover(k, x, z) {
        const st = this.story;
        if (!CODEX[k] || st.codex[k]) return;
        st.codex[k] = this.t;
        this.emit('codex', { c: k, x, z });
        this.log(`Discovered: ${CODEX[k][0].toLowerCase()}. ${CODEX[k][1]}`, x, z, 2);
        this.sway = Math.min(this.cap, this.sway + 15);
      },
    });
    Object.assign(TB, { TOOLS, CODEX });
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
