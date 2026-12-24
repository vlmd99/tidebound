/* Tidebound: the herds and the foxes. Hunger, fear, breeding and inheritance; no script tells them where to go. */
(function (g) {
  function part(root) {
    'use strict';
    const TB = root.TB,
      { N, TAU, clamp } = TB,
      HERD_MAX = 190,
      FOX_MAX = 22;

    TB.extend({
      beast(x, z, p, q) {
        const m = k => (p ? clamp((p.g[k] + (q || p).g[k]) / 2 + (this.rnd() - 0.5) * 0.22, 0, 1) : 0.35 + this.rnd() * 0.3);
        return {
          id: this.nid++,
          x,
          z,
          e: 0.7,
          age: p ? 0 : this.rnd() * 400,
          g: { speed: m('speed'), coat: m('coat'), size: m('size'), wary: m('wary') },
          tx: x,
          tz: z,
          gen: p ? p.gen + 1 : 1,
        };
      },
      stockHerds() {
        const home = this.isles[0],
          holm = this.isles.find(i => i.k === 'holm');
        const herd = (list, n, c, r, size) => {
          for (let k = 0, tries = 0; k < n && tries < 4000; tries++) {
            const a = this.rnd() * TAU,
              q = Math.sqrt(this.rnd()) * r,
              cx = c.x + Math.cos(a) * q,
              cz = c.z + Math.sin(a) * q,
              h = this.hAt(cx, cz);
            if (h < 0.8 || h > 8) continue;
            for (let m = 0; m < size && k < n; m++, k++)
              list.push(this.beast(cx + this.rnd() * 5 - 2.5, cz + this.rnd() * 5 - 2.5));
          }
        };
        herd(this.grazers, 66, home, home.r, 6);
        herd(this.grazers, 8, holm, holm.r, 4);
        herd(this.foxes, 7, home, home.r, 1);
      },
      /* One step toward the target, unless that would mean swimming. */
      trot(b, sp) {
        const dx = b.tx - b.x,
          dz = b.tz - b.z,
          l = Math.sqrt(dx * dx + dz * dz);
        if (l < 0.1) return;
        const s = Math.min(l, sp),
          nx = b.x + (dx / l) * s,
          nz = b.z + (dz / l) * s;
        if (this.d[this.idx(nx, nz)] > 0.55 && this.d[this.idx(b.x, b.z)] <= 0.55) {
          b.tx = b.x + (this.rnd() - 0.5) * 8;
          b.tz = b.z + (this.rnd() - 0.5) * 8;
          return;
        }
        b.x = clamp(nx, 2, N - 3);
        b.z = clamp(nz, 2, N - 3);
      },
      beasts() {
        const t = this.t,
          gr = this.grazers,
          fx = this.foxes,
          winter = this.season === 'Winter';
        for (let k = gr.length - 1; k >= 0; k--) {
          const b = gr[k],
            sp = 0.07 + b.g.speed * 0.13;
          this.trot(b, b.run > 0 ? sp * 2 : sp * 0.7);
          if (b.run > 0) b.run--;
          if ((t + b.id) % 10) continue;
          b.age += 10;
          const i = this.idx(b.x, b.z),
            Tc = this.temp(b.x, b.z),
            bite = Math.min(this.G[i], 0.045 + b.g.size * 0.03);
          if (this.d[i] < 0.3) {
            this.G[i] -= bite;
            b.e += bite * 1.15;
          }
          b.e -=
            0.02 +
            b.g.size * 0.01 +
            b.g.speed * 0.008 +
            Math.max(0, 2 - b.g.coat * 9 - Tc) * 0.0016 +
            (Tc > 18 ? b.g.coat * 0.006 : 0); // living, cold, heat
          b.e -=
            (this.d[i] > 0.8 ? 0.1 : 0) +
            (this.fire[i] > 0.1 || this.lava[i] > 0.02 ? 0.5 : 0) +
            Math.max(0, gr.length - 130) * 0.0006;
          b.e = Math.min(1.4, b.e);
          const mate = this.pick(gr);
          let bs = -9;
          for (let q = 0; q < 5; q++) {
            // look at a few places and prefer grass, company and no flames
            const r = q < 4 ? 3 + this.rnd() * 6 : 0,
              an = this.rnd() * TAU,
              x = b.x + Math.cos(an) * r,
              z = b.z + Math.sin(an) * r,
              j = this.idx(x, z);
            const sc =
              this.G[j] * 1.4 -
              this.fire[j] * 5 -
              (this.d[j] > 0.4 ? 4 : 0) -
              Math.max(0, 1 - this.temp(x, z)) * 0.05 -
              (Math.hypot(mate.x - x, mate.z - z) < 14 ? 0 : 0.1);
            if (sc > bs) {
              bs = sc;
              if (!(b.run > 0)) {
                b.tx = x;
                b.tz = z;
              }
            }
          }
          if (b.e <= 0 || b.age > 3600 + (b.id % 900)) {
            gr.splice(k, 1);
            continue;
          }
          if (b.e > 1.1 && b.age > 350 && !winter && gr.length < HERD_MAX && this.rnd() < 0.13) {
            b.e -= 0.5;
            gr.push(this.beast(b.x, b.z, b, Math.hypot(mate.x - b.x, mate.z - b.z) < 30 ? mate : b));
          }
        }
        for (let k = fx.length - 1; k >= 0; k--) {
          const f = fx[k],
            sp = 0.09 + f.g.speed * 0.14,
            pr = f.prey && gr.find(b => b.id === f.prey);
          if (pr) {
            f.tx = pr.x;
            f.tz = pr.z;
          }
          this.trot(f, pr ? sp * 1.5 : sp * 0.5);
          if (pr) {
            const dd = Math.hypot(pr.x - f.x, pr.z - f.z);
            if (dd < 2 + pr.g.wary * 7 && !(pr.run > 0)) {
              pr.run = 26;
              pr.tx = pr.x + (pr.x - f.x) * 4;
              pr.tz = pr.z + (pr.z - f.z) * 4;
            }
            if (dd < 0.5) {
              gr.splice(gr.indexOf(pr), 1);
              f.e = Math.min(2, f.e + 0.75 + pr.g.size * 0.5);
              f.prey = 0;
            } else if (dd > 20 || this.rnd() < 0.006) f.prey = 0;
          }
          if ((t + f.id) % 10) continue;
          f.age += 10;
          const Tc = this.temp(f.x, f.z),
            i = this.idx(f.x, f.z);
          f.e -=
            (gr.length > 20 ? 0.006 : 0.002) +
            f.g.speed * 0.002 +
            Math.max(0, -3 - f.g.coat * 8 - Tc) * 0.001 +
            (this.d[i] > 0.8 ? 0.1 : 0) +
            (this.fire[i] > 0.1 ? 0.3 : 0);
          if (!f.prey && f.e < 0.75 && gr.length > 20) {
            let bd = 13;
            for (const b of gr) {
              const dd = Math.hypot(b.x - f.x, b.z - f.z);
              if (dd < bd) {
                bd = dd;
                f.prey = b.id;
              }
            }
          }
          if (!f.prey && this.rnd() < 0.2) {
            f.tx = f.x + (this.rnd() - 0.5) * 22;
            f.tz = f.z + (this.rnd() - 0.5) * 22;
            if (this.seaMask[this.idx(f.tx, f.tz)]) {
              f.tx = N / 2;
              f.tz = N / 2;
            }
          }
          if (f.e <= 0 || f.age > 4200) {
            fx.splice(k, 1);
            continue;
          }
          if (f.e > 1.35 && f.age > 500 && fx.length < FOX_MAX && gr.length > fx.length * 9 && this.rnd() < 0.06) {
            f.e -= 0.6;
            fx.push(this.beast(f.x, f.z, f, this.pick(fx)));
          }
        }
      },
      /* The island's own news: forests, herds and the traits that breeding has favoured. */
      watch() {
        const g = this.grazers,
          f = this.foxes,
          m = (l, k) => (l.length ? l.reduce((s, b) => s + b.g[k], 0) / l.length : 0),
          c = N / 2;
        let trees = 0,
          n = 0;
        for (let i = 0; i < N * N; i += 5)
          if (!this.seaMask[i]) {
            n++;
            trees += this.W[i];
          }
        this.tree = trees / Math.max(1, n);
        const now = {
          t: this.t,
          pop: this.people.length,
          g: g.length,
          f: f.length,
          tree: +this.tree.toFixed(3),
          coat: +m(g, 'coat').toFixed(3),
          speed: +m(g, 'speed').toFixed(3),
          wary: +m(g, 'wary').toFixed(3),
          high: +this.highShare().toFixed(3),
          sea: +this.sl.toFixed(2),
        };
        this.hist.push(now);
        if (this.hist.length > 900) this.hist = this.hist.filter((h, i) => i % 2 === 0 || i === 0);
        const h0 = this.hist[0];
        if (!f.length) this.once('nofox', 'The last fox is gone. The herds will not know what to do with the quiet.', c, c, 2);
        if (!g.length) this.once('noherd', 'The last of the herds is gone.', c, c, 2);
        const drift = [
          [
            'coat',
            'The herds have grown thicker coats over the generations.',
            'The herds have grown lighter coats over the generations.',
          ],
          [
            'speed',
            'The herds are born faster than they used to be. The foxes saw to that.',
            'The herds have grown slow and unhurried.',
          ],
          [
            'wary',
            'The herds now bolt at a footstep. Only the nervous ones lived to breed.',
            'The herds have forgotten how to be afraid.',
          ],
        ];
        for (const [k, up, dn] of drift) {
          const q = now[k] - h0[k];
          if (g.length > 8 && Math.abs(q) > 0.17) this.once('ev' + k + (q > 0), q > 0 ? up : dn, g[0].x, g[0].z, 2);
        }
        if (this.tree < h0.tree * 0.5) this.once('treedown', 'Half the forest is gone.', c, c, 2);
        if (this.tree > h0.tree * 1.6) this.once('treeup', 'The forest covers more ground than anyone remembers.', c, c, 2);
      },
    });
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
