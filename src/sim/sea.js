/* Tidebound: everything that crosses the water. Boats and voyages, the bells and who carries them, and the thing underneath. */
(function (g) {
  function part(root) {
    'use strict';
    const TB = root.TB,
      { Sim, N, NN = N * N, A, AA = A * A, YEAR, TAU, clamp } = TB,
      CREW = { fish: 2, visit: 2, seek: 3, bell: 3, settle: 6, flee: 16 };
    const NIGHT = p => p > 0.8 || p < 0.2;

    TB.extend({
      get day() {
        return (this.t / 950 + 0.32) % 1;
      }, // 0 is midnight
      get night() {
        return NIGHT(this.day);
      },

      /* ---------- places worth finding ---------- */
      initSights() {
        const S = (this.sights = []),
          add = (k, x, z, o) => S.push({ id: S.length, k, x: Math.round(x), z: Math.round(z), seen: 0, ...o });
        for (const b of this.story.bells) add('bell', b.x, b.z, { bell: b.id });
        for (const i of this.isles) if (i.k !== 'home') add('isle', i.x, i.z, { isle: i.k });
        const by = (k, n) => this.props.filter(p => p.k === k).slice(0, n);
        by('wreck', 4).forEach(p => add('wreck', p.x, p.z));
        by('house', 6).forEach(p => add('ruin', p.x, p.z));
        by('arch', 3).forEach(p => add('ruin', p.x, p.z));
      },
      curiosity(v) {
        // what the curious ones of a village are wondering about
        const c0 = this.comp[this.idx(v.x, v.z)],
          L = this.heardLight,
          dl = L ? Math.hypot(L.x - v.x, L.z - v.z) : 0;
        v.quest = null;
        const lit =
            L &&
            !L.seen &&
            this.t - L.t < 420 &&
            dl > 11 &&
            dl < (this.story.ch === 2 ? 95 : 60) &&
            this.comp[this.idx(L.x, L.z)] === c0,
          shows = lit && this.sights.some(s => !s.seen && Math.hypot(s.x - L.x, s.z - L.z) < 9); // a light that falls on something new is worth more than any other errand
        if (shows) {
          v.quest = { id: 'light', x: L.x, z: L.z, u: 1.8 };
          return;
        }
        for (const b of this.story.bells)
          if (b.goal === v.id && this.comp[this.idx(b.x, b.z)] === c0 && this.d[this.idx(b.x, b.z)] < 0.5) {
            v.quest = { id: 'b' + b.id, x: b.x, z: b.z, u: 1.7 };
            return;
          }
        if (lit && this.t - L.t < 200) {
          v.quest = { id: 'light', x: L.x, z: L.z, u: 1.25 };
          return;
        }
        const ebb = this.story.ch === 2;
        let bs = 0;
        for (const s of this.sights) {
          if (s.seen) continue;
          const i = this.idx(s.x, s.z),
            dd = Math.hypot(s.x - v.x, s.z - v.z);
          if (this.comp[i] !== c0 || this.d[i] > 0.4 || dd > (ebb ? 130 : 46)) continue;
          const u = (ebb ? 1.2 : 0.42) - dd * (ebb ? 0.003 : 0.004) + this.rnd() * (ebb ? 0.3 : 0);
          if (u > bs) {
            bs = u;
            v.quest = { id: s.id, x: s.x, z: s.z, u };
          }
        }
      },
      arrive(p, v, q) {
        // someone has reached the thing they set out to see
        if (typeof q === 'string' && q[0] === 'b') {
          this.haul(p, v, this.story.bells[+q.slice(1)]);
          return;
        }
        if (q === 'light') {
          if (this.heardLight && Math.hypot(this.heardLight.x - p.x, this.heardLight.z - p.z) < 6) this.heardLight.seen = 1;
          for (const s of this.sights) if (!s.seen && Math.hypot(s.x - p.x, s.z - p.z) < 9) this.see(s, p, v);
          p.mem.push({ k: 'light', v: 0.8, a: 'seek', t: this.t, x: Math.round(p.x), z: Math.round(p.z) });
          const e = clamp((this.hAt(p.x, p.z) - this.line) / 1.6, -1, 1);
          p.hb = clamp(p.hb + 0.3 * e, -1, 1);
          p.faith = Math.min(1, p.faith + 0.08);
          v.regard[this.ri(p.x, p.z)] = clamp(v.regard[this.ri(p.x, p.z)] + 0.25, -1, 1);
          this.go(p, 'go', v.x, v.z, 2, { far: 1 });
          return;
        }
        const s = this.sights[q];
        if (s) {
          this.see(s, p, v);
          this.go(p, 'go', v.x, v.z, 2, { far: 1 });
        }
      },
      see(s, p, v) {
        if (s.seen) return;
        s.seen = this.t;
        this.emit('seen', { x: s.x, z: s.z, s: s.k, isle: s.isle || '', bell: s.bell ?? -1 });
        if (s.k === 'bell') {
          const b = this.story.bells[s.bell];
          if (b.st === 'lost') {
            b.st = 'found';
            this.log(`${p.name} of ${v.name} finds a bronze bell, older than any tree near it.`, s.x, s.z, 3);
            this.emit('bell', { id: b.id, st: 'found', x: b.x, z: b.z, who: p.name });
          }
        }
        if (s.k === 'wreck') {
          this.learn(v, 'boats', 0.4);
          v.wood += 5;
          this.log(`${p.name} finds the ribs of a ship on the sea floor and brings the good wood home.`, s.x, s.z, 2);
        }
        if (s.k === 'ruin') {
          let k = 'stilts',
            kb = -1;
          for (const q of ['stilts', 'granary', 'hearths', 'ditches', 'terraces', 'mills']) {
            const c = v.craft[q] || 0;
            if (c < 1 && c + this.rnd() * 0.3 > kb) {
              kb = c + this.rnd() * 0.3;
              k = q;
            }
          }
          this.learn(v, k, 0.45); // the drowned people had already solved most of it
          this.once(
            'ruin1',
            `${p.name} walks through a doorway nobody alive has used. Someone lived here before the sea did.`,
            s.x,
            s.z,
            3,
          );
          this.story.ruins = (this.story.ruins || 0) + 1;
        }
        if (s.k === 'isle') {
          if (this.story.ch > 1)
            for (const q of this.sights)
              if (q.k === 'bell' && !q.seen && Math.hypot(q.x - s.x, q.z - s.z) < 26) this.see(q, p, v);
          const T = {
            cinder: 'a black mountain that breathes smoke',
            rime: 'an island where the snow never quite leaves',
            holm: 'a green table of rock, high above any tide',
            spire: 'a needle of stone with something bronze on top',
            skerry: 'a scatter of low islands, loud with birds',
          }[s.isle];
          this.log(`${p.name} of ${v.name} comes home with word of ${T}.`, s.x, s.z, 3);
        }
      },

      /* ---------- the bells ---------- */
      bells() {
        const st = this.story;
        for (const s of this.sights)
          if (!s.seen)
            for (const p of this.people)
              if (!p.boat && Math.abs(p.x - s.x) < 4.5 && Math.abs(p.z - s.z) < 4.5) {
                const v = this.vil(p.v);
                if (v) this.see(s, p, v);
                break;
              } // nobody walks past a ship on the sea floor
        for (const b of st.bells) {
          const home = b.v && this.vil(b.v);
          if (b.st === 'home' && !home) {
            b.st = 'found';
            b.v = 0;
          }
          if (b.st === 'home' && this.d[this.idx(b.x, b.z)] > 0.9) {
            b.st = 'found';
            b.v = 0;
            const L = this.landing(b.x, b.z, 60);
            if (L) {
              b.x = L.x;
              b.z = L.z;
            }
            this.log(`The sea takes the ${this.bellName(b)} off its post in ${home.name}.`, b.x, b.z, 3);
            this.emit('bell', { id: b.id, st: 'found', x: b.x, z: b.z, who: 'The sea' });
          }
          if (b.st === 'boat') {
            const q = this.boats.find(o => o.id === b.boat);
            if (q && q.cargo === b.id) {
              b.x = q.x;
              b.z = q.z;
            } else {
              b.st = 'found';
              const L = this.landing(b.x, b.z, 60);
              if (L) {
                b.x = L.x;
                b.z = L.z;
              }
            }
          }
          if (b.st === 'moving') {
            const p = this.person(b.by);
            if (!p || (!p.boat && !(p.task && p.task.haul === b.id))) {
              b.st = 'found';
              b.by = 0;
            } else {
              b.x = p.x;
              b.z = p.z;
            }
          }
          b.goal = 0;
          const move = b.st === 'found' || (b.st === 'home' && st.ch === 3 && this.hAt(home.x, home.z) < this.line - 0.2);
          if (!move || (st.ch < 2 && !b.free)) continue;
          let bs = 0.3;
          for (const v of this.villages) {
            const up = this.hAt(v.x, v.z) > this.line + 0.2;
            if (v.id === b.v || v.pop < 4 || (b.st === 'home' && !up)) continue;
            const q = v.faith + (up ? 1.2 : 0) - v.deep * 0.6 - Math.hypot(v.x - b.x, v.z - b.z) * 0.006;
            if (q > bs) {
              bs = q;
              b.goal = v.id;
            }
          }
        }
      },
      haul(p, v, b) {
        // a bell is heavy: whoever gets there first leads, others lend a shoulder
        if (Math.hypot(p.x - b.x, p.z - b.z) > 3 || (b.st !== 'moving' && b.goal !== v.id && !p.crewOf)) return;
        if (b.st === 'moving') {
          const L = this.person(b.by);
          if (L && L.task && L.id !== p.id && L.task.path) {
            L.task.slow = Math.min(0.9, L.task.slow + 0.2);
            p.task = {
              act: 'seek',
              x: v.x,
              z: v.z,
              path: L.task.path.slice(L.task.k),
              k: 0,
              work: 0,
              slow: L.task.slow,
              help: 1,
            };
            p.act = 'seek';
          }
          return;
        }
        const boat = p.crewOf && this.boats.find(q => q.id === p.crewOf),
          to = boat && boat.st === 'ashore' ? boat.goal.land : v;
        if (!this.go(p, 'seek', to.x, to.z, 0, { far: 1, slow: 0.5, haul: b.id })) return;
        if (b.st === 'home') this.log(`${v.name} comes to carry the bell to higher ground.`, b.x, b.z, 2);
        b.st = 'moving';
        b.by = p.id;
        b.v = 0;
        this.emit('bell', { id: b.id, st: 'moving', x: b.x, z: b.z, who: p.name });
      },
      delivered(p, v, id) {
        // the end of a haul: either home, or down to a waiting boat
        const b = this.story.bells[id],
          boat = p.crewOf && this.boats.find(q => q.id === p.crewOf);
        if (boat && boat.st === 'ashore') {
          boat.cargo = id;
          this.aboard(boat, p);
          b.st = 'boat';
          b.boat = boat.id;
          b.by = 0;
          boat.wait = Math.min(boat.wait, 40);
          return;
        }
        const s = this.hutSite(v, 1.5, 4) || v,
          first = !b.hung;
        b.st = 'home';
        b.v = v.id;
        b.by = 0;
        b.x = s.x;
        b.z = s.z;
        b.hung = 1;
        this.last = {};
        this.sign('bell', 0.6, v.x, v.z, 14, 0.6);
        if (first) {
          this.log(`The ${this.bellName(b)} hangs in ${v.name}. It has not rung for longer than anyone can count.`, v.x, v.z, 3);
          this.emit('bell', { id, st: 'home', x: b.x, z: b.z, name: v.name, first: 1 });
        }
      },
      bellName(b) {
        return {
          city: 'bell of the drowned city',
          home: 'bell of the high woods',
          cinder: 'bell of Cinder',
          rime: 'bell of Rime',
          spire: 'bell of the Spire',
        }[b.where];
      },

      /* ---------- harbours and routes ---------- */
      waters() {
        // label the separate bodies of navigable water
        if (this.wc && this.t - this.wcT < 40) return this.wc;
        const c = this.wc || (this.wc = new Int16Array(AA)),
          st = this.stack,
          D = this.deepA;
        this.wcT = this.t;
        c.fill(0);
        let id = 0;
        for (let s = A; s < AA - A; s++) {
          if (c[s] || !D[s]) continue;
          id++;
          let n = 0;
          st[n++] = s;
          c[s] = id;
          while (n) {
            const i = st[--n],
              x = i % A;
            for (const j of [x < A - 1 ? i + 1 : -1, x > 0 ? i - 1 : -1, i + A, i - A])
              if (j > 0 && j < AA && D[j] && !c[j]) {
                c[j] = id;
                st[n++] = j;
              }
          }
        }
        this.ocean = c[4 * A + 4];
        return c;
      },
      landing(x, z, R, water) {
        // the nearest place where a boat can touch land that connects to (x, z)
        const wc = this.waters(),
          c0 = this.comp[this.idx(x, z)];
        for (let r = 2; r < R; r += 1.5)
          for (let q = 0, n = Math.ceil(r * 3); q < n; q++) {
            const a = (q / n) * TAU + r,
              wx = x + Math.cos(a) * r,
              wz = z + Math.sin(a) * r;
            if (wx < 4 || wz < 4 || wx > N - 5 || wz > N - 5) continue;
            const w = wc[this.ai(wx, wz)];
            if (!w || (water && w !== water)) continue;
            for (let e = 1; e < 6; e += 0.7) {
              const lx = Math.round(wx - Math.cos(a) * e),
                lz = Math.round(wz - Math.sin(a) * e),
                j = this.idx(lx, lz);
              if (this.d[j] < 0.35 && this.comp[j] === c0) return { x: lx, z: lz, wx, wz, w };
            }
          }
        return null;
      },
      seaway(x0, z0, x1, z1) {
        // A* for hulls
        const W = A,
          s = this.ai(x0, z0),
          t = this.ai(x1, z1),
          D = this.deepA,
          gs = this.sgs || (this.sgs = new Float32Array(AA)),
          from = this.sfr || (this.sfr = new Int32Array(AA)),
          st = this.sst || (this.sst = new Int32Array(AA)),
          id = (this.ssid = (this.ssid || 0) + 1),
          open = [[], [], []];
        const tx = t % W,
          tz = (t / W) | 0,
          buckets = new Map();
        let lo = 0;
        const push = (i, k) => {
            k = Math.floor(k * 2);
            if (!buckets.has(k)) buckets.set(k, []);
            buckets.get(k).push(i);
            if (k < lo) lo = k;
          },
          h = i => Math.hypot((i % W) - tx, ((i / W) | 0) - tz);
        gs[s] = 0;
        st[s] = id;
        from[s] = -1;
        lo = Math.floor(h(s) * 2);
        push(s, h(s));
        for (let guard = 0; guard < 60000; guard++) {
          while (!buckets.has(lo) || !buckets.get(lo).length) {
            buckets.delete(lo);
            if (!buckets.size) return null;
            lo++;
            if (lo > 4000) return null;
          }
          const i = buckets.get(lo).pop();
          if (i === t) {
            const o = [];
            for (let j = t; j !== s && j >= 0; j = from[j]) o.push(j);
            return o.reverse();
          }
          const x = i % W,
            z = (i / W) | 0;
          for (let k = 0; k < 8; k++) {
            const X = x + [1, -1, 0, 0, 1, 1, -1, -1][k],
              Z = z + [0, 0, 1, -1, 1, -1, 1, -1][k];
            if (X < 0 || Z < 0 || X >= W || Z >= W) continue;
            const j = Z * W + X;
            if (!D[j] && j !== t) continue;
            let c = gs[i] + (k > 3 ? 1.414 : 1);
            if (X > 0 && X < W - 1 && Z > 0 && Z < W - 1 && !(D[j + 1] && D[j - 1] && D[j + W] && D[j - W])) c += 1.2;
            if (st[j] !== id || c < gs[j] - 1e-6) {
              st[j] = id;
              gs[j] = c;
              from[j] = i;
              push(j, c + h(j));
            }
          }
        }
        return null;
      },
      launch(v, big) {
        const P = v.port || v,
          b = {
            id: this.nid++,
            v: v.id,
            x: P.wx ?? P.x,
            z: P.wz ?? P.z,
            a: this.rnd() * TAU,
            sp: 0,
            hull: 1,
            big: big ? 1 : 0,
            st: 'moored',
            crew: [],
            goal: null,
            path: [],
            k: 0,
            wait: 0,
            cargo: -1,
            trips: 0,
          };
        this.boats.push(b);
        this.emit('built', { x: b.x, z: b.z, b: big ? 'longship' : 'boat' });
        if (big) this.log(`A longship slides into the water below ${v.name}.`, b.x, b.z, 3);
        return b;
      },
      harbours() {
        for (const v of this.villages) {
          if (!(v.craft.boats >= 1)) {
            v.port = null;
            continue;
          }
          const w = this.waters(),
            P = v.port,
            ok =
              P &&
              this.d[this.idx(P.x, P.z)] < 0.4 &&
              w[this.ai(P.wx, P.wz)] === this.ocean &&
              Math.hypot(P.x - v.x, P.z - v.z) < 95;
          if (!ok) {
            v.port = this.landing(v.x, v.z, 90, this.ocean);
            if (v.port) v.port.a = +Math.atan2(v.port.wz - v.port.z, v.port.wx - v.port.x).toFixed(2);
          }
          if (v.port && (!v.dock || Math.hypot(v.dock.x - v.port.x, v.dock.z - v.port.z) > 4) && v.wood > 3) {
            v.wood -= 2;
            v.dock = { x: v.port.x, z: v.port.z, a: v.port.a };
            this.W[this.idx(v.dock.x, v.dock.z)] = 0;
          }
          let n = 0;
          if (v.port)
            for (const b of this.boats)
              if (b.v === v.id && b.st === 'moored') {
                const s = (n++ - 1) * 2.4,
                  tx = P2(v.port, s)[0],
                  tz = P2(v.port, s)[1],
                  q = Math.hypot(tx - b.x, tz - b.z);
                if (q > 0.3) {
                  const m = Math.min(1, q > 14 ? 1 : 0.2);
                  b.x += (tx - b.x) * m;
                  b.z += (tz - b.z) * m;
                }
                b.a = v.port.a + 1.57;
                if (b.hull < 1 && v.wood > 1) {
                  b.hull = Math.min(1, b.hull + 0.05);
                  v.wood -= 0.1;
                }
              }
        }
        function P2(p, s) {
          const dx = Math.cos(p.a),
            dz = Math.sin(p.a);
          return [p.wx + dx * 1 - dz * s, p.wz + dz * 1 + dx * s];
        }
        for (const b of this.boats)
          if (!b.v && b.st === 'moored') {
            const o = this.villages.find(v => v.craft.boats >= 1 && v.port && this.boats.filter(q => q.v === v.id).length < 3);
            if (o) b.v = o.id;
          }
      },

      /* ---------- voyages ---------- */
      embark(v, k, x, z, extra = {}) {
        const big = k === 'flee',
          b = this.boats.find(q => q.v === v.id && q.st === 'moored' && !!q.big === big),
          P = v.port;
        if (!b || !P) return false;
        const w = this.waters()[this.ai(P.wx, P.wz)];
        let to = { wx: x, wz: z, land: null };
        if (k === 'bell' && this.d[this.idx(x, z)] > 0.6) {
          if (this.waters()[this.ai(x, z)] !== w) return false;
          extra.dive = 1;
        } else if (k !== 'fish' && k !== 'flee') {
          const L = this.landing(x, z, 34, w);
          if (!L) return false;
          to = { wx: L.wx, wz: L.wz, land: { x: L.x, z: L.z } };
        }
        const path = this.seaway(P.wx, P.wz, to.wx, to.wz);
        if (!path || !path.length) return false;
        const free = this.people.filter(
            p =>
              p.v === v.id &&
              p.age > 13 &&
              !p.boat &&
              !p.sung &&
              !(p.task && (p.task.haul >= 0 || p.task.help)) &&
              p.b.sail > -0.7,
          ),
          want = CREW[k];
        if (free.length < Math.min(want, 2)) return false;
        free.sort(
          (p, q) =>
            q.tr.bold + q.b.sail + (k === 'settle' ? q.hb * 0.5 : 0) - p.tr.bold - p.b.sail - (k === 'settle' ? p.hb * 0.5 : 0),
        );
        let who = free.slice(0, Math.min(want, k === 'settle' ? clamp(free.length - 4, 4, 6) : want));
        if (big) who = this.people.filter(p => p.v === v.id && !p.boat && !p.sung).slice(0, want);
        b.st = 'board';
        b.wait = 300;
        b.goal = { k, x, z, ...to, ...extra };
        b.path = path;
        b.k = 0;
        b.crew = [];
        b.call = who.map(p => p.id);
        b.from = v.id;
        for (const p of who) {
          p.crewOf = b.id;
          if (!this.go(p, 'sail', P.x, P.z, 1, { far: 1, board: b.id })) p.crewOf = 0;
        }
        return true;
      },
      aboard(b, p) {
        if (!b.crew.includes(p.id)) b.crew.push(p.id);
        p.boat = b.id;
        p.task = null;
        p.act = 'sail';
        p.x = b.x;
        p.z = b.z;
      },
      ashore(b, L) {
        for (const id of b.crew) {
          const p = this.person(id);
          if (!p) continue;
          p.boat = 0;
          p.x = L.x + this.rnd() - 0.5;
          p.z = L.z + this.rnd() - 0.5;
          p.task = null;
        }
        b.crew = [];
      },
      voyages() {
        for (let n = this.boats.length - 1; n >= 0; n--) {
          const b = this.boats[n],
            G = b.goal,
            v = this.vil(b.v) || this.vil(b.from);
          if (b.st === 'board') {
            const here = b.crew.length,
              due = b.call.filter(id => {
                const p = this.person(id);
                return p && !p.boat && p.crewOf === b.id;
              }).length;
            b.wait--;
            if (here && (!due || b.wait < 0)) {
              b.st = 'go';
              for (const id of b.call) {
                const p = this.person(id);
                if (p && !p.boat) p.crewOf = 0;
              }
              this.emit('sail', { x: b.x, z: b.z, g: G.k });
            } else if (b.wait < -30 || !v) {
              b.st = 'moored';
              this.free(b);
            }
            continue;
          }
          if (b.st === 'moored') continue;
          const a = this.ai(b.x, b.z),
            i = this.idx(b.x, b.z);
          if (b.st === 'go' || b.st === 'back') {
            const c = b.path[b.k];
            if (c === undefined) {
              this.arrived(b, v);
              continue;
            }
            const tx = (c % A) * 2 + 1,
              tz = ((c / A) | 0) * 2 + 1,
              dx = tx - b.x,
              dz = tz - b.z,
              l = Math.sqrt(dx * dx + dz * dz) || 1;
            if (l < 1.2) {
              b.k++;
              continue;
            }
            const ux = dx / l,
              uz = dz / l,
              wind = this.U[a] * ux + this.V[a] * uz,
              gust = this.gx[a] * ux + this.gz[a] * uz,
              aim =
                clamp(0.13 + (wind > 0 ? wind * 0.62 : wind * 0.28), 0.05, 0.75) *
                (this.d[i] < 0.4 ? 0.3 : 1) *
                (1 - this.mist[a] * 0.5);
            b.sp += (aim - b.sp) * 0.08;
            b.x += ux * b.sp;
            b.z += uz * b.sp;
            b.run = (b.run || 0) * 0.996 + (b.sp > 0.34 ? 0.004 : 0);
            let da = Math.atan2(uz, ux) - b.a;
            da = Math.atan2(Math.sin(da), Math.cos(da));
            b.a += da * 0.12;
            if (b.sp > 0.42 && gust > 0.3) {
              this.discover('fullsail', b.x, b.z);
              if (this.rnd() < 0.02) this.sign('wind', 0.5, b.x, b.z, 3, 0.5);
            }
            if (b.k % 8 === 7 && this.rnd() < 0.05) {
              const L = G.land || G,
                W = b.st === 'go' ? [G.wx, G.wz] : v && v.port ? [v.port.wx, v.port.wz] : null,
                p = W && this.seaway(b.x, b.z, W[0], W[1]);
              if (p) {
                b.path = p;
                b.k = 0;
              }
            }
          } else if (b.st === 'ashore') {
            b.wait--;
            b.sp *= 0.9;
            const due = b.call.filter(id => {
              const p = this.person(id);
              return p && p.crewOf === b.id && !p.boat;
            });
            for (const id of due) {
              const p = this.person(id);
              if (b.wait < 60 || (G.k !== 'bell' && b.wait < 140)) {
                if (!p.task || (p.task.act !== 'sail' && !(p.task.haul >= 0)))
                  this.go(p, 'sail', G.land.x, G.land.z, 1, { far: 1, board: b.id });
              }
            }
            if ((!due.length && b.crew.length) || b.wait < -260) {
              if (!b.crew.length) {
                b.st = 'moored';
                b.v = 0;
                this.free(b);
                continue;
              }
              this.homeward(b, v);
            }
            continue;
          } else if (b.st === 'fishing') {
            b.wait--;
            b.sp *= 0.9;
            b.a += 0.01;
            if (b.wait % 15 === 0) {
              const f = Math.min(this.fish[a], 0.13);
              this.fish[a] -= f;
              b.catch = (b.catch || 0) + f * 26;
            }
            if (b.wait < 0) this.homeward(b, v);
          } else if (b.st === 'diving') {
            b.sp *= 0.9;
            const q = this.story.bells[G.bell];
            if (--b.wait < 0) {
              if (q.st === 'found') {
                b.cargo = q.id;
                q.st = 'boat';
                q.boat = b.id;
                this.log(`They let down ropes and draw the ${this.bellName(q)} up out of the sea.`, b.x, b.z, 3);
              }
              this.homeward(b, v);
            }
          }
          for (const id of b.crew) {
            const p = this.person(id);
            if (p) {
              p.x = b.x;
              p.z = b.z;
            }
          }
          const blow = Math.sqrt(this.U[a] ** 2 + this.V[a] ** 2),
            rough = Math.max(0, this.C[a] - 0.95) * 0.006 + Math.max(0, blow - 0.8) * 0.006 + (this.d[i] < 0.12 ? 0.004 : 0);
          if (rough > 0) {
            b.hull -= rough;
            if (b.hull <= 0) this.wreck(b, n, v);
          }
        }
      },
      free(b) {
        for (const p of this.people) if (p.crewOf === b.id) p.crewOf = 0;
        b.goal = null;
        b.call = [];
      },
      homeward(b, v) {
        const P = v && v.port,
          p = P && this.seaway(b.x, b.z, P.wx, P.wz);
        if (p) {
          b.path = p;
          b.k = 0;
          b.st = 'back';
          return;
        }
        const L = this.landing(b.x, b.z, 60);
        if (L) {
          b.st = 'back';
          b.path = [];
          b.k = 0;
        } else b.st = 'back';
      },
      arrived(b, v) {
        const G = b.goal,
          lead = this.person(b.crew[0]);
        b.trips++;
        if (!lead) {
          b.st = 'moored';
          b.v = 0;
          this.free(b);
          return;
        }
        if (b.st === 'go') {
          if (G.k === 'fish') {
            b.st = 'fishing';
            b.wait = 110;
            return;
          }
          if (G.dive) {
            b.st = 'diving';
            b.wait = 170;
            return;
          }
          if (G.k === 'flee') {
            this.escape(b);
            return;
          }
          for (const s of this.sights)
            if (!s.seen && Math.hypot(s.x - G.x, s.z - G.z) < 26 && (s.k === 'isle' || s.k === 'bell'))
              this.see(s, lead, v || { name: 'the sea', craft: {} });
          if (G.k === 'settle' && v) {
            const crew = b.crew.map(id => this.person(id)).filter(Boolean);
            this.ashore(b, G.land);
            const w = this.found(G.x, G.z, v, crew, 8);
            b.v = w.id;
            b.st = 'moored';
            this.free(b);
            this.learn(w, 'longships', 0.3);
            this.log(`${lead.name} and ${crew.length - 1} others cross the water and start again at ${w.name}.`, w.x, w.z, 3);
            return;
          }
          this.ashore(b, G.land);
          b.st = 'ashore';
          b.wait = G.k === 'bell' ? 700 : 260;
          if (G.k === 'bell') {
            const q = this.story.bells[G.bell];
            for (const id of b.call) {
              const p = this.person(id);
              if (p && p.crewOf === b.id) this.go(p, 'seek', q.x, q.z, 3, { far: 1, q: 'b' + q.id });
            }
          } else if (G.k === 'visit') {
            const w = this.villages.find(o => o.id === G.to);
            if (w && v) this.trade(v, w, lead);
            for (const id of b.call) {
              const p = this.person(id);
              if (p && w) this.go(p, 'gather', w.x + this.rnd() * 3 - 1.5, w.z + this.rnd() * 3 - 1.5, 40, { far: 1 });
            }
          } else
            for (const id of b.call) {
              const p = this.person(id),
                an = this.rnd() * TAU;
              if (p) this.go(p, 'seek', G.land.x + Math.cos(an) * 6, G.land.z + Math.sin(an) * 6, 30, { q: -1 });
            }
          return;
        }
        // home again
        if (b.run > 0.12) {
          const w = Math.min(0.4, b.run * 1.1);
          for (const q of b.crew) {
            const p = this.person(q);
            if (p) {
              p.b.sail = clamp(p.b.sail + w, -1, 1);
              p.why.sail = 'wind';
            }
          }
          if (v) {
            this.sign('wind', 0.5, v.x, v.z, 8, 0.25);
            this.log(
              `A boat runs home to ${v.name} with the wind behind it. The crew will not stop talking about it.`,
              b.x,
              b.z,
              1,
            );
          }
        }
        b.run = 0;
        const P = v && v.port;
        if (!P) {
          const L = this.landing(b.x, b.z, 60);
          if (L) {
            this.ashore(b, L);
            b.st = 'moored';
            this.free(b);
          }
          return;
        }
        const carrier = b.cargo >= 0 ? lead : null,
          id = b.cargo;
        if (b.catch) {
          v.food = Math.min((v.pop * 14 + 20) * (v.granary ? 2 : 1), v.food + b.catch);
          b.catch = 0;
        }
        this.learn(v, 'longships', 0.035 + Math.hypot(G.wx - P.wx, G.wz - P.wz) * 0.0012);
        this.ashore(b, P);
        b.st = 'moored';
        b.cargo = -1;
        this.free(b);
        if (carrier) {
          const q = this.story.bells[id];
          q.st = 'found';
          q.x = P.x;
          q.z = P.z;
          if (this.go(carrier, 'seek', v.x, v.z, 0, { far: 1, slow: 0.6, haul: id })) {
            q.st = 'moving';
            q.by = carrier.id;
          }
        }
      },
      trade(v, w, p) {
        // a visit carries goods, crafts and opinions
        for (const k of new Set([...Object.keys(v.craft), ...Object.keys(w.craft)])) {
          const a = v.craft[k] || 0,
            b = w.craft[k] || 0;
          if (a > b + 0.1) this.learn(w, k, 0.45);
          else if (b > a + 0.1) this.learn(v, k, 0.45);
        }
        const f = (v.food / Math.max(1, v.pop) - w.food / Math.max(1, w.pop)) * 0.25 * Math.min(v.pop, w.pop);
        v.food = Math.max(0, v.food - f);
        w.food = Math.max(0, w.food + f);
        const m = (this.vil(v.id).hb + w.hb) / 2;
        for (const q of this.people) if (q.v === w.id || q.v === v.id) q.hb += (m - q.hb) * 0.06;
        this.log(`A boat from ${v.name} puts in at ${w.name}. ${p.name} trades news for bread.`, w.x, w.z, 1);
        this.story.trades = (this.story.trades || 0) + 1;
        this.emit('trade', { x: w.x, z: w.z });
      },
      wreck(b, n, v) {
        this.boats.splice(n, 1);
        this.emit('wreck', { x: b.x, z: b.z });
        const L = this.landing(b.x, b.z, 12);
        let lost = 0;
        for (const id of b.crew.slice()) {
          const k = this.people.findIndex(p => p.id === id);
          if (k < 0) continue;
          const p = this.people[k];
          p.boat = 0;
          p.crewOf = 0;
          if (L && this.rnd() < 0.75) {
            p.x = L.x;
            p.z = L.z;
            p.hp = 0.5;
            p.b.sail -= 0.3;
            p.why.sail = 'gale';
          } else {
            lost++;
            this.die(p, k, this.vil(p.v) || { name: 'the boats' }, 'the storm at sea');
          }
        }
        if (b.cargo >= 0) {
          const q = this.story.bells[b.cargo];
          q.st = 'found';
          const M = L || this.landing(b.x, b.z, 60);
          if (M) {
            q.x = M.x;
            q.z = M.z;
          }
        }
        this.free(b);
        if (v) {
          this.learn(v, 'longships', 0.25);
          this.log(`A boat from ${v.name} breaks up in the storm.${lost ? '' : ' Everyone swims ashore.'}`, b.x, b.z, 2);
        }
      },
      errands() {
        // each village with an idle boat looks for a reason to use it
        const st = this.story;
        for (const v of this.villages) {
          if (this.t < v.nextTrip || !v.port || v.pop < 5) continue;
          v.nextTrip = this.t + 90;
          const a = this.ai(v.port.wx, v.port.wz);
          if (this.C[a] > 1 || Math.abs(this.U[a]) + Math.abs(this.V[a]) > 1.3) continue;
          if (!this.boats.some(b => b.v === v.id && b.st === 'moored' && !b.big)) continue;
          const wait = q => {
              v.nextTrip = this.t + q;
            },
            c0 = this.comp[this.idx(v.x, v.z)];
          const bell = st.bells.find(
            b =>
              b.goal === v.id &&
              b.st !== 'boat' &&
              b.st !== 'moving' &&
              this.comp[this.idx(b.x, b.z)] !== c0 &&
              !this.boats.some(q => q.goal && q.goal.bell === b.id),
          );
          if (bell && this.embark(v, 'bell', bell.x, bell.z, { bell: bell.id })) {
            wait(200);
            this.log(`A boat leaves ${v.name} to fetch the ${this.bellName(bell)}.`, v.port.x, v.port.z, 2);
            continue;
          }
          const s = this.sights
            .filter(q => !q.seen && (q.k === 'isle' || (q.k === 'bell' && st.ch > 1)) && this.comp[this.idx(q.x, q.z)] !== c0)
            .sort((p, q) => Math.hypot(p.x - v.x, p.z - v.z) - Math.hypot(q.x - v.x, q.z - v.z))[0];
          if (s && this.rnd() < (st.ch > 1 ? 0.8 : 0.3) && this.embark(v, 'seek', s.x, s.z)) {
            wait(st.ch > 1 ? 160 : 420);
            continue;
          }
          const w = this.villages.filter(o => o !== v && o.pop > 2);
          if (w.length && this.rnd() < 0.3) {
            const o = this.pick(w);
            if (this.embark(v, 'visit', o.x, o.z, { to: o.id })) {
              wait(700);
              continue;
            }
          }
          if (v.food < v.pop * 11) {
            let bi = -1,
              bf = 0.5;
            for (let q = 0; q < 50; q++) {
              const an = this.rnd() * TAU,
                r = 6 + this.rnd() * 26,
                i = this.ai(v.port.wx + Math.cos(an) * r, v.port.wz + Math.sin(an) * r);
              if (this.deepA[i] && this.fish[i] - r * 0.006 > bf) {
                bf = this.fish[i] - r * 0.006;
                bi = i;
              }
            }
            if (bi >= 0 && this.embark(v, 'fish', (bi % A) * 2 + 1, ((bi / A) | 0) * 2 + 1)) wait(150);
          }
        }
      },

      /* ---------- the Sleeper ----------
         Its breath is the tide. It cannot be fought, only answered: it teaches people with signs of its own. */
      initDeep() {
        const c = this.city,
          a = c.a + 0.5;
        this.deep = {
          x: clamp(N / 2 + Math.cos(a) * 122, 10, N - 10),
          z: clamp(N / 2 + Math.sin(a) * 122, 10, N - 10),
          a,
          up: 0,
          st: 'sleep',
          next: 0,
          tx: 0,
          tz: 0,
          driven: 0,
          lure: 0,
          tgt: null,
        };
      },
      deepStep() {
        const D = this.deep,
          st = this.story,
          t = this.t;
        D.a += 0.002;
        if (st.ending && st.ending !== 'none') {
          D.up *= 0.98;
          D.st = 'sleep';
          return;
        }
        if (st.ch === 1) {
          const r = 112,
            a = D.a * 0.3 + this.city.a;
          D.x += (N / 2 + Math.cos(a) * r - D.x) * 0.01;
          D.z += (N / 2 + Math.sin(a) * r - D.z) * 0.01;
          return;
        }
        if (st.ch === 2) {
          if (t > st.t0 + 420 && t > D.next && !st.quiet) {
            D.next = t + 380 - Math.min(140, (t - st.t0) * 0.03);
            if (this.night && this.rnd() < 0.85) this.song();
            else this.gift();
          }
          return;
        }
        // chapter three: it moves
        const sp = D.st === 'drift' ? 0.3 + Math.min(0.2, (t - st.t0) * 0.00004) : 0.05;
        if (D.st === 'flee') {
          const a = Math.atan2(D.z - N / 2, D.x - N / 2),
            r = Math.hypot(D.z - N / 2, D.x - N / 2);
          D.h = a;
          D.up *= 0.95;
          if (r < 116) {
            D.x += Math.cos(a) * 0.7;
            D.z += Math.sin(a) * 0.7;
          } else D.st = 'sleep';
        } else if (D.st === 'sleep') {
          D.up *= 0.96;
          if (t > D.next) {
            D.st = 'drift';
            this.choose();
          }
        } else if (D.st === 'drift') {
          if (D.lure > t && this.heardLight) {
            D.tx = this.heardLight.x;
            D.tz = this.heardLight.z;
          }
          const dx = D.tx - D.x,
            dz = D.tz - D.z,
            l = Math.hypot(dx, dz),
            nx = D.x + (dx / (l || 1)) * sp,
            nz = D.z + (dz / (l || 1)) * sp,
            dep = this.sl - this.hAt(nx, nz);
          D.h = Math.atan2(dz, dx);
          if (l > 7 && dep > 2.2) {
            D.x = nx;
            D.z = nz;
          } else {
            D.st = 'rise';
            D.next = t + (D.lure > t ? 70 : 110);
            this.emit('rise', { x: D.x, z: D.z });
            if (D.lure > t) st.lured = (st.lured || 0) + 1;
          }
          D.up += (0.25 - D.up) * 0.03;
        } else if (D.st === 'rise') {
          D.up += (1 - D.up) * 0.04;
          if (t > D.next) {
            if (!(D.lure > t)) {
              const T = D.tgt || { x: D.tx, z: D.tz };
              this.surge(D.x, D.z, T.x - D.x, T.z - D.z, 1.5 + Math.min(0.8, (t - st.t0) * 0.0002));
              this.emit('wave', { x: D.x, z: D.z, tx: T.x, tz: T.z });
              this.sign('wave', -0.8, T.x, T.z, 12, 0.5, 1);
            }
            this.sink(330);
          }
        }
        if (t % 12 === 0 && D.up > 0.3)
          for (const b of this.boats) if (b.crew.length && Math.hypot(b.x - D.x, b.z - D.z) < 5) b.hull -= 0.12;
        if (D.st === 'drift' && t > D.next && !st.quiet) {
          D.next = t + 420;
          if (this.night) this.song();
        }
      },
      choose() {
        // it goes where it is prayed to least
        const D = this.deep,
          L = [];
        for (const v of this.villages) {
          const h = this.hAt(v.x, v.z);
          L.push([
            v,
            (this.sl + 3 - h) * 0.5 -
              v.deep * 2 +
              this.story.bells.filter(b => b.v === v.id && b.st === 'home').length * 0.7 +
              this.rnd(),
          ]);
        }
        for (const b of this.boats) if (b.crew.length > 5) L.push([b, 3 + this.rnd()]);
        L.sort((a, b) => b[1] - a[1]);
        const T = L[0] && L[0][0];
        if (!T) return;
        D.tgt = { x: T.x, z: T.z };
        const P = this.landing(T.x, T.z, 70) || { wx: T.x, wz: T.z };
        D.tx = P.wx;
        D.tz = P.wz;
      },
      sink(rest) {
        const D = this.deep;
        D.st = 'sleep';
        D.next = this.t + rest;
        D.tgt = null;
        this.emit('dive', { x: D.x, z: D.z });
      },
      strikeDeep(x, z) {
        const D = this.deep;
        if (this.story.ch < 3 || Math.hypot(D.x - x, D.z - z) > 11 || D.up < 0.15) return false;
        this.story.driven = (this.story.driven || 0) + 1;
        this.sink(560);
        D.st = 'flee';
        this.log('The bolt finds it, and it goes down.', x, z, 2);
        return true;
      },
      surge(x, z, dx, dz, amp) {
        // a hill of water with somewhere to go
        const l = Math.hypot(dx, dz) || 1,
          ux = dx / l,
          uz = dz / l,
          R = 9;
        if (this.swellT <= 0) {
          this.swellT = 130;
          this.activate();
        }
        this.swellT = Math.max(this.swellT, 130);
        for (let j = Math.max(3, (z - R) | 0); j <= Math.min(N - 4, z + R); j++)
          for (let i = Math.max(3, (x - R) | 0); i <= Math.min(N - 4, x + R); i++) {
            const px = i - x,
              pz = j - z,
              al = px * ux + pz * uz,
              ac = -px * uz + pz * ux,
              w = Math.exp((-al * al) / 9 - (ac * ac) / 50),
              k = j * N + i;
            if (w < 0.02 || !this.seaMask[k]) continue;
            const q = amp * w;
            this.d[k] += q;
            const m = q * 0.55;
            if (ux > 0) this.fr[k] += m * ux;
            else this.fl[k] -= m * ux;
            if (uz > 0) this.fd[k] += m * uz;
            else this.fu[k] -= m * uz;
          }
      },
      gift() {
        // fish heaped on the beach, for nothing, from no one
        const L = this.villages.map(v => [v, this.landing(v.x, v.z, 26)]).filter(q => q[1]);
        if (!L.length) return;
        const [v, P] = this.pick(L),
          a0 = this.ai(P.wx, P.wz);
        for (const o of [0, 1, -1, A, -A]) this.fish[a0 + o] = 1.3;
        v.food += 9;
        if (this.sign('gift', 0.6, P.x, P.z, 20, 0.55, 1)) {
          this.once(
            'gift1',
            `The beach below ${v.name} is silver with fish. Nobody caught them. The sea simply gave them up.`,
            P.x,
            P.z,
            3,
          );
          this.emit('gift', { x: P.x, z: P.z, name: v.name });
        }
      },
      song() {
        // someone hears their name from the water, and goes
        const R = 14 + Math.min(26, (this.t - this.story.t0) * 0.012),
          L = [];
        for (const p of this.people) {
          if (p.age < 14 || p.boat || p.sung || (p.task && p.task.haul >= 0)) continue;
          const v = this.vil(p.v),
            P = v.port || (v.shoreT > this.t - 300 ? v.shore : ((v.shoreT = this.t), (v.shore = this.landing(v.x, v.z, 48))));
          if (!P || Math.hypot(P.x - p.x, P.z - p.z) > R) continue;
          L.push([p, P, p.deep * 2 - p.faith + this.rnd() * 0.8]);
        }
        if (!L.length) return;
        L.sort((a, b) => b[2] - a[2]);
        const [p, P] = L[0],
          path = this.path(p.x, p.z, P.x, P.z, 26000);
        if (!path) return;
        const steps = 6;
        for (let q = 1; q <= steps; q++) path.push(this.idx(P.x + ((P.wx - P.x) * q) / steps, P.z + ((P.wz - P.z) * q) / steps));
        p.sung = 1;
        p.task = { act: 'gather', path, k: 0, work: 0 };
        p.sungAt = this.t;
        this.story.sung = (this.story.sung || 0) + 1;
        this.emit('song', { id: p.id, x: p.x, z: p.z, name: p.name });
        this.once('song1', `In the night ${p.name} gets up, leaves the door open, and walks toward the water.`, p.x, p.z, 3);
      },
      sleepwalk(p, v) {
        const T = p.task,
          i = this.idx(p.x, p.z);
        if (!T || !T.path || T.k >= T.path.length || this.d[i] > 1.1) {
          const k = this.people.indexOf(p);
          this.stats.taken++;
          this.emit('taken', { x: p.x, z: p.z, name: p.name });
          for (const q of this.people) if (q.v === p.v) q.deep = Math.min(1, q.deep + 0.04);
          this.die(p, k, v, 'the voice in the water');
          return;
        }
        const j = T.path[T.k],
          x = j % N,
          z = (j / N) | 0,
          dx = x - p.x,
          dz = z - p.z,
          l = Math.sqrt(dx * dx + dz * dz),
          s = 0.1;
        if (l <= s) {
          p.x = x;
          p.z = z;
          T.k++;
        } else {
          p.x += (dx / l) * s;
          p.z += (dz / l) * s;
        }
      },
      wake(p, kind) {
        p.sung = 0;
        p.task = null;
        p.deep = Math.max(0, p.deep - 0.4);
        p.faith = Math.min(1, p.faith + 0.25);
        this.stats.saved++;
        this.story.woken = (this.story.woken || 0) + 1;
        this.emit('woken', { id: p.id, x: p.x, z: p.z, name: p.name });
        this.log(`${p.name} stops with the water at their knees, looks up, and comes home.`, p.x, p.z, 2);
      },
      escape(b) {
        // over the edge of the world
        const st = this.story;
        for (const id of b.crew) {
          const k = this.people.findIndex(p => p.id === id);
          if (k >= 0) {
            this.people.splice(k, 1);
            st.sailed = (st.sailed || 0) + 1;
          }
        }
        const n = this.boats.indexOf(b);
        if (n >= 0) this.boats.splice(n, 1);
        this.emit('escaped', { x: b.x, z: b.z, n: b.crew.length });
        this.log(`A longship goes over the horizon with ${b.crew.length} people in it.`, b.x, b.z, 3);
      },
    });
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
