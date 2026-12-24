/* Tidebound: running the world away from the picture.
   Runner owns a Sim and steps it on its own clock. It normally lives in a worker built from the source of the files in src/sim, so
   the game still opens straight from disk. Link is the page's side: it starts the Runner, sends the player's hands, and keeps the
   last few snapshots so that the view can play them back smoothly. */
(function (g) {
  function part(root) {
    'use strict';
    const TB = root.TB,
      { Sim, N, NN = N * N, A, AA = A * A, CAP, ACTS, clamp } = TB,
      TPS = 10,
      P_LEN = 13,
      BAGS = ['', 'basket', 'fish', 'meat', 'grain', 'wood'],
      u8 = v => (v <= 0 ? 0 : v >= 1 ? 255 : v * 255);

    class Runner {
      constructor(post) {
        this.post = post;
        this.speed = 0;
        this.acc = 0;
        this.last = 0;
        this.held = null;
        this.sel = null;
        this.pool = [];
        this.tGround = this.tSlow = this.tSnap = this.tH = -1e9;
        this.sim = null;
      }
      get(n) {
        const k = this.pool.findIndex(b => b.byteLength === n);
        return k >= 0 ? this.pool.splice(k, 1)[0] : new ArrayBuffer(n);
      }
      on(m) {
        const s = this.sim;
        switch (m.k) {
          case 'new':
            this.start(new Sim(m.seed, (v, text) => this.post({ k: 'progress', v, text })));
            break;
          case 'load':
            try {
              this.start(m.old ? Sim.adopt(m.data) : Sim.load(m.data));
            } catch (e) {
              this.post({ k: 'bad', why: String((e && e.stack) || e) });
            }
            break;
          case 'speed':
            this.speed = m.v;
            this.acc = Math.min(this.acc, 1);
            break;
          case 'hold':
            if (!m.h) this.held = null;
            else if (TB.TOOLS[m.h.tool].tap) {
              if (s) {
                s.hold(m.h);
                this.moved = 1;
              }
            } else if (this.held && this.held.tool === m.h.tool) Object.assign(this.held, m.h);
            else this.held = { ...m.h };
            break; // a tap acts at once, even while time stands still

          case 'watch':
            this.sel = m.sel;
            this.tSlow = -1e9;
            break;
          case 'buf':
            if (this.pool.length < 24) this.pool.push(...m.b);
            break;
          case 'save':
            if (s)
              this.post({
                k: 'save',
                data: s.save(),
                id: m.id,
                meta: { t: s.t, ch: s.story.ch, pop: s.people.length, name: s.villages[0] ? s.villages[0].name : '' },
              });
            break;
          case 'cmd':
            if (s) this.command(m.name, m.args || []);
            break;
        }
      }
      command(name, a) {
        // the few things the tutorial and the interface may ask of the world directly
        const s = this.sim,
          v = s.villages[0];
        if (name === 'grace') s.grace = a[0];
        else if (name === 'pray' && v) {
          v.prayer = { k: 'rain', t: s.t, b: 9 };
          s.emit('pray', { x: v.x, z: v.z, p: 'rain', name: v.name });
        } else if (name === 'strike') {
          s.last = {};
          s.strike(a[0], a[1], 1);
        } else if (name === 'sway') s.sway = Math.max(s.sway, a[0]);
        else if (name === 'fear') {
          for (const p of s.people) p.hb = Math.max(p.hb, a[0]);
          for (const q of s.villages) q.hb = Math.max(q.hb, a[0]);
        } else if (name === 'cloud') {
          const i = s.ai(a[0], a[1]);
          s.C[i] = Math.max(s.C[i], a[2]);
        } else if (name === 'free') s.story.quiet = 1;
        else if (name === 'run') {
          for (let k = 0; k < a[0]; k++) s.step();
          if (!a[1]) s.events.length = 0;
        }
      }
      start(sim) {
        this.sim = sim;
        this.held = null;
        this.sel = null;
        this.acc = 0;
        this.tGround = this.tSlow = this.tH = -1e9;
        sim.events.length = 0;
        sim.dirtyH = 1;
        this.post({
          k: 'init',
          seed: sim.seed,
          props: sim.props,
          isles: sim.isles,
          city: sim.city,
          bells: sim.story.bells,
          sights: sim.sights.map(q => ({ k: q.k, x: q.x, z: q.z })),
          line: sim.line,
          line2: sim.line2,
          chron: sim.chron.slice(-200),
          t: sim.t,
        });
        this.snap(performance.now(), true);
      }
      beat(now) {
        // called often; steps as many ticks as are due, then reports. While the player holds a tool, time runs at 1x
        const s = this.sim;
        if (!s) return;
        const dt = Math.min(0.25, (now - (this.last || now)) / 1000);
        this.last = now;
        const sp = this.held ? 1 : this.speed;
        this.acc += dt * TPS * sp;
        const t0 = performance.now();
        let n = 0;
        while (this.acc >= 1 && performance.now() - t0 < 45) {
          this.acc--;
          if (this.held) {
            s.hold(this.held);
          }
          s.step();
          n++;
        }
        if (this.acc > 3) this.acc = 0;
        this.load = (this.load || 0) * 0.9 + ((performance.now() - t0) / Math.max(1, n || 1)) * 0.1;
        if (n) this.moved = 1;
        if ((this.moved && now - this.tSnap > 44) || now - this.tSnap > 400) {
          this.snap(now);
          this.moved = 0;
        }
      }
      snap(now, first) {
        const s = this.sim,
          m = {
            k: 'snap',
            t: s.t,
            sl: s.sl,
            sp: this.held ? 1 : this.speed,
            wx: s.wx || 0,
            wz: s.wz || 0,
            day: s.day,
            yt: (s.t % TB.YEAR) / TB.YEAR,
            ev: s.events.splice(0),
            sway: s.sway,
            cap: s.cap,
            ms: this.load,
            tempest: s.tempest,
          },
          tr = [];
        this.tSnap = now;
        const arr = (T, n) => {
          const a = new T(this.get(n * T.BYTES_PER_ELEMENT));
          tr.push(a.buffer);
          return a;
        };
        m.water = this.surface(arr(Float32Array, NN), (m.flow = arr(Uint8Array, NN * 4)));
        m.air = this.sky(arr(Uint8Array, AA * 4), (m.wind = arr(Uint8Array, AA * 4)));
        this.agents(m, tr);
        if (first || now - this.tGround > 220) {
          this.tGround = now;
          m.g1 = arr(Uint8Array, NN * 4);
          m.g2 = arr(Uint8Array, NN * 4);
          m.g3 = arr(Uint8Array, NN * 4);
          this.ground(m.g1, m.g2, m.g3);
        }
        if (first || now - this.tH > 480) {
          this.tH = now;
          const H = arr(Float32Array, NN);
          H.set(s.H);
          m.H = H;
        }
        if (first || now - this.tSlow > 330) {
          this.tSlow = now;
          this.slow(m);
        }
        this.post(m, tr);
      }
      surface(Y, F) {
        // water level everywhere, carried a little way up the shore so the waterline is a clean cut through the ground
        const { H, d, fr, fl, fd, fu, seaMask } = this.sim,
          W = 0.012;
        for (let z = 0, i = 0, o = 0; z < N; z++)
          for (let x = 0; x < N; x++, i++, o += 4) {
            const D = d[i];
            if (D > W) {
              Y[i] = H[i] + D;
              const q = 0.5 / (D + 0.15),
                vx = (fr[i] - fl[i]) * q,
                vz = (fd[i] - fu[i]) * q;
              F[o] = clamp(128 + vx * 420, 0, 255);
              F[o + 1] = clamp(128 + vz * 420, 0, 255);
              F[o + 2] = seaMask[i] ? 255 : 0;
              F[o + 3] = Math.min(255, D * 40);
              continue;
            }
            let n = 0,
              y = 0,
              vx = 0,
              vz = 0;
            if (x > 0 && x < N - 1 && z > 0 && z < N - 1)
              for (const j of [i + 1, i - 1, i + N, i - N, i + N + 1, i + N - 1, i - N + 1, i - N - 1])
                if (d[j] > W) {
                  n++;
                  y += H[j] + d[j];
                  vx += fr[j] - fl[j];
                  vz += fd[j] - fu[j];
                }
            Y[i] = n ? Math.min(y / n, H[i] - 0.015) : H[i] - 0.45;
            F[o] = n ? clamp(128 + (vx / n) * 300, 0, 255) : 128;
            F[o + 1] = n ? clamp(128 + (vz / n) * 300, 0, 255) : 128;
            F[o + 2] = seaMask[i] ? 255 : 0;
            F[o + 3] = 0;
          }
        return Y;
      }
      sky(P, W) {
        const { C, R, mist, T, U, V, heat } = this.sim;
        for (let i = 0, o = 0; i < AA; i++, o += 4) {
          P[o] = u8(C[i] / 1.8);
          P[o + 1] = u8(R[i] / 0.0045);
          P[o + 2] = u8(mist[i]);
          P[o + 3] = clamp((T[i] + 24) * 4, 0, 255);
          W[o] = clamp(128 + U[i] * 96, 0, 255);
          W[o + 1] = clamp(128 + V[i] * 96, 0, 255);
          W[o + 2] = clamp(128 + heat[i] * 7.9, 0, 255);
          W[o + 3] = 0;
        }
        return P;
      }
      ground(a, b, c) {
        const { G, W, M, snow, fire, ash, field, crop, path_, salt, lava, F, sp, built } = this.sim;
        for (let i = 0, o = 0; i < NN; i++, o += 4) {
          a[o] = u8(G[i]);
          a[o + 1] = u8(W[i]);
          a[o + 2] = u8(M[i] / CAP);
          a[o + 3] = u8(snow[i] * 2.2);
          b[o] = u8(fire[i]);
          b[o + 1] = u8(ash[i]);
          b[o + 2] = field[i] ? 60 + crop[i] * 195 : 0;
          b[o + 3] = u8(path_[i]);
          c[o] = u8(salt[i]);
          c[o + 1] = u8(lava[i] * 2.5);
          c[o + 2] = sp[i] * 40;
          c[o + 3] = u8(built[i]);
        }
      }
      agents(m, tr) {
        const s = this.sim,
          L = s.story.listener,
          P = new Float32Array(s.people.length * P_LEN),
          hue = new Map(s.villages.map(v => [v.id, v.hue]));
        let o = 0;
        for (const p of s.people) {
          const T = p.task,
            walk = T && T.k < T.path.length ? 1 : 0;
          P[o] = p.id;
          P[o + 1] = p.x;
          P[o + 2] = p.z;
          P[o + 3] = p.boat ? 8 : ACTS.indexOf(T ? (T.act === 'go' ? p.act : T.act) : 'gather');
          P[o + 4] = p.age;
          P[o + 5] = walk;
          P[o + 6] = T && T.bag ? BAGS.indexOf(T.bag) : 0;
          P[o + 7] = hue.get(p.v) || 0;
          P[o + 8] = p.boat || 0;
          P[o + 9] =
            (p.sung ? 1 : 0) + (T && T.haul >= 0 ? 2 : 0) + (L && L.id === p.id ? 4 : 0) + (p.hunger >= 1 || p.hp < 0.45 ? 8 : 0);
          P[o + 10] = p.v;
          P[o + 11] = p.face[0];
          P[o + 12] = p.face[1];
          o += P_LEN;
        }
        const B = l => {
            const a = new Float32Array(l.length * 7);
            let k = 0;
            for (const b of l) {
              a[k] = b.id;
              a[k + 1] = b.x;
              a[k + 2] = b.z;
              a[k + 3] = b.run > 0 || b.prey ? 1 : 0;
              a[k + 4] = b.g.size;
              a[k + 5] = b.g.coat;
              a[k + 6] = Math.min(1, 0.45 + b.age / 700);
              k += 7;
            }
            return a;
          },
          O = new Float32Array(s.boats.length * 9);
        o = 0;
        for (const b of s.boats) {
          O[o] = b.id;
          O[o + 1] = b.x;
          O[o + 2] = b.z;
          O[o + 3] = b.a;
          O[o + 4] = b.sp;
          O[o + 5] = b.big;
          O[o + 6] = b.crew.length;
          O[o + 7] = b.hull;
          O[o + 8] = (b.st === 'moored' || b.st === 'ashore' ? 0 : 1) + (b.cargo >= 0 ? 2 : 0);
          o += 9;
        }
        m.people = P;
        m.deer = B(s.grazers);
        m.fox = B(s.foxes);
        m.boats = O;
        tr.push(P.buffer, m.deer.buffer, m.fox.buffer, O.buffer);
        const D = s.deep;
        m.deep = [D.x, D.z, D.h || 0, D.up, D.st];
        m.spout = s.spout ? [s.spout.x, s.spout.z, s.spout.t] : null;
        m.bells = s.story.bells.map(b => [b.x, b.z, b.st, b.by || 0, b.boat || 0, b.seen || 0]);
        m.erupt = [s.erupt ? Math.max(0, s.erupt.left) : 0, s.erupt ? s.erupt.ash : 0, s.magma];
        m.aurora = s.auroraT || 0;
      }
      slow(m) {
        const s = this.sim,
          r = q => q && { x: q.x, z: q.z, a: q.a };
        m.story = s.storyView();
        m.season = s.season;
        m.year = s.year;
        m.pop = s.people.length;
        m.herds = s.grazers.length;
        m.foxes = s.foxes.length;
        m.villages = s.villages.map(v => ({
          id: v.id,
          name: v.name,
          x: v.x,
          z: v.z,
          h: s.hAt(v.x, v.z),
          pop: v.pop,
          food: v.food,
          wood: v.wood,
          hb: v.hb,
          faith: v.faith,
          deep: v.deep,
          hue: v.hue,
          prayer: v.prayer ? { k: v.prayer.k, t: v.prayer.t, x: v.prayer.x || 0 } : null,
          creed: v.creed,
          cw: v.cw,
          craft: v.craft,
          isle: v.isle,
          fields: v.fields.length,
          shrine: r(v.shrine),
          granary: r(v.granary),
          mill: r(v.mill),
          dock: r(v.dock),
          plan: v.plan ? { k: v.plan.k, x: v.plan.x, z: v.plan.z, n: v.plan.n, need: v.plan.need } : null,
          stilts: v.craft.stilts >= 1,
        }));
        m.huts = s.huts.map(h => [h.id, h.x, h.z, h.a, h.v, h.hp]);
        m.hist = s.hist.length;
        const q = this.sel;
        if (!q) return;
        const id = +q.slice(1);
        if (q[0] === 'p') {
          const p = s.person(id);
          if (p) {
            const v = s.vil(p.v);
            m.sel = {
              k: 'p',
              id,
              name: p.name,
              age: p.age,
              v: p.v,
              vname: v ? v.name : '',
              x: p.x,
              z: p.z,
              hp: p.hp,
              hunger: p.hunger,
              faith: p.faith,
              deep: p.deep,
              hb: p.hb,
              tr: p.tr,
              b: p.b,
              why: p.why,
              mem: p.mem.slice(-7),
              act: p.boat ? 'sail' : p.task ? p.task.act : 'gather',
              bag: p.task && p.task.bag,
              kid: p.kid,
              face: p.face,
              kids: s.people.filter(c => c.kid === p.name).map(c => ({ id: c.id, name: c.name })),
              listener: s.story.listener && s.story.listener.id === id,
              sung: p.sung || 0,
              t: s.t,
            };
          } else m.sel = { k: 'gone', id };
        } else if (q[0] === 'v') {
          const v = s.vil(id);
          if (v) {
            const who = {};
            for (const p of s.people)
              if (p.v === id) {
                const a = p.boat ? 'sail' : p.task ? p.task.act : 'gather';
                who[a] = (who[a] || 0) + 1;
              }
            m.sel = {
              k: 'v',
              ...m.villages.find(w => w.id === id),
              regard: v.regard,
              b: v.b,
              cw: v.cw,
              who,
              born: v.born,
              floods: v.floods,
              kept: v.kept || 0,
              people: s.people
                .filter(p => p.v === id)
                .slice(0, 40)
                .map(p => ({ id: p.id, name: p.name, age: p.age | 0, face: p.face })),
              bells: s.story.bells.filter(b => b.v === id && b.st === 'home').length,
              boats: s.boats.filter(b => b.v === id).length,
              tenets: Object.keys(v.creed)
                .filter(k => v.creed[k] && k !== 'high' && k !== 'deep')
                .map(k => ({ a: k, s: v.creed[k], text: s.tenet(k, v.creed[k], v.cw[k]) })),
              t: s.t,
              T: s.temp(v.x, v.z),
              rain: s.R[s.ai(v.x, v.z)],
            };
          } else m.sel = { k: 'gone', id };
        } else if (q[0] === 'd' || q[0] === 'f') {
          const b = (q[0] === 'd' ? s.grazers : s.foxes).find(c => c.id === id);
          m.sel = b
            ? {
                k: q[0],
                id,
                x: b.x,
                z: b.z,
                g: b.g,
                gen: b.gen,
                e: b.e,
                age: b.age,
                first: s.hist[0],
                n: (q[0] === 'd' ? s.grazers : s.foxes).length,
              }
            : { k: 'gone', id };
        } else if (q[0] === 'b') {
          const b = s.boats.find(c => c.id === id);
          m.sel = b
            ? {
                k: 'b',
                id,
                x: b.x,
                z: b.z,
                big: b.big,
                hull: b.hull,
                sp: b.sp,
                st: b.st,
                goal: b.goal && { k: b.goal.k, x: b.goal.x, z: b.goal.z },
                crew: b.crew
                  .map(i => {
                    const p = s.person(i);
                    return p && { id: p.id, name: p.name };
                  })
                  .filter(Boolean),
                vname: (s.vil(b.v) || {}).name || '',
              }
            : { k: 'gone', id };
        } else if (q[0] === 'h') m.sel = { k: 'h', hist: s.hist };
      }
    }

    /* The page's side. */
    class Link {
      constructor(on) {
        this.on = on;
        this.q = [];
        this.play = 0;
        this.speed = 0;
        this.local = null;
        const boot = m => {
          if (m.k === 'snap') this.take(m);
          this.on(m);
        };
        try {
          if (g.TB_NOWORKER) throw 0;
          const src =
            g.TB_SRC.map(f => `(${f})(self);`).join('\n') +
            `\nconst R = new TB.Runner((m, t) => postMessage(m, t || [])); onmessage = e => R.on(e.data); setInterval(() => R.beat(performance.now()), 12);`;
          this.w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
          this.w.onmessage = e => boot(e.data);
          this.w.onerror = e => this.on({ k: 'bad', why: e.message });
          this.post = (m, t) => this.w.postMessage(m, t || []);
        } catch (e) {
          const R = (this.local = new Runner(m => boot(m)));
          this.post = m => R.on(m);
        }
      }
      take(m) {
        this.q.push(m);
        if (this.q.length === 1) this.play = m.t;
        if (this.q.length > 8) this.q.splice(0, this.q.length - 4);
        this.last = m;
      }
      setSpeed(v) {
        this.speed = v;
        this.post({ k: 'speed', v });
      }
      /* Advance the playhead. It trails the newest snapshot slightly, so there is nearly always a next one to blend toward. */
      frame(dt) {
        if (this.local) this.local.beat(performance.now());
        const q = this.q;
        if (!q.length) return null;
        const n = q[q.length - 1],
          gap = q.length > 1 ? n.t - q[q.length - 2].t : 0,
          rate = (n.sp || 0) * TPS,
          goal = n.t - Math.max(gap, rate * 0.05) * 0.9;
        this.play += rate * dt;
        const e = goal - this.play;
        if (Math.abs(e) > Math.max(30, rate * 1.5)) this.play = goal;
        else this.play += e * Math.min(1, dt * 3);
        if (this.play > n.t) this.play = n.t;
        while (q.length > 2 && this.play >= q[1].t) this.recycle(q.shift());
        if (q.length === 2 && q[0].t === q[1].t) this.recycle(q.shift());
        const a = q[0],
          b = q[1] || a;
        return { a, b, k: b.t > a.t ? clamp((this.play - a.t) / (b.t - a.t), 0, 1) : 1 };
      }
      recycle(m) {
        if (!this.w) return;
        const b = [];
        for (const k of ['water', 'flow', 'air', 'wind']) if (m[k] && m[k].buffer.byteLength) b.push(m[k].buffer);
        this.post({ k: 'buf', b }, b);
      }
      stop() {
        if (this.w) this.w.terminate();
      }
    }
    Object.assign(TB, { Runner, Link, P_LEN, BAGS, TPS });
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
