/* Tidebound view: puts the living things on the ground. Reads two snapshots of the world and blends between them. */
(function (g) {
  'use strict';
  const TB = g.TB,
    T = g.THREE,
    { N, A, clamp, smooth, P_LEN } = TB,
    { U, mat, rng, pool, tex, u } = TB.gl,
    S = TB.Shapes,
    TAU = Math.PI * 2,
    HALF = Math.PI / 2,
    NN = N * N;
  const turnTo = (a, b, k) => {
      let d = b - a;
      while (d > Math.PI) d -= TAU;
      while (d < -Math.PI) d += TAU;
      return a + d * k;
    },
    hsh = i => {
      let h = Math.imul(i + 11, 374761393);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };

  class Stage {
    constructor(gfx, scene, over, land, sky) {
      this.gfx = gfx;
      this.land = land;
      this.sky = sky;
      this.over = over;
      this.time = 0;
      const add = (m, to = scene) => {
          to.add(m);
          return m;
        },
        s = S.solid,
        two = (near, far, limit) => {
          const l = new S.Levels(near, far, limit);
          l.each.forEach(m => add(m));
          return l;
        };
      this.rec = new Map();
      this.units = [];
      this.fires = [];
      this.burn = [];
      this.lava = [];
      this.rings = [];
      this.floor = 0;
      this.people = two(
        s(S.personMesh(), 200, S.PERSON, { snow: 0, frag: 'if (vT > 15.5 && vT < 17.5) em = vec3(2.4, 1.35, .45) * vE;' }),
        S.personMesh(1),
        30,
      );
      const prog = { frag: S.HUT_F };
      this.huts = [0, 1, 2].map(k => two(s(S.hutMesh(k), 90, S.HUT, prog), S.hutMesh(k, 1), 74));
      this.shrines = add(s(S.shrineMesh(), 16, S.SHRINE, { frag: 'if (vT > 2.5 && vT < 3.5) em = vec3(2.6, 1.4, .5) * vE;' }));
      this.stores = add(s(S.granaryMesh(), 16, S.MILL, prog));
      this.mills = add(s(S.millMesh(), 16, S.MILL, prog));
      this.docks = add(s(S.dockMesh(), 16, 'q *= iQ.x;'));
      this.plots = add(s(S.plotMesh(), 16, 'q *= iQ.x;'));
      this.hearths = add(s(S.hearthMesh(), 16, 'q *= iQ.x;', { snow: 0 }));
      const R = S.ruins();
      this.ruins = {};
      for (const k in R) this.ruins[k] = add(s(R[k], 80, 'q *= iQ.x;', { frag: S.RUIN_F }));
      this.bells = add(
        s(
          S.bellMesh(),
          8,
          'float sw = iQ.z; turn(q, n, vec3(0., 1.02, 0.), sw); if (iQ.y > 0.) roll(q, n, vec3(0.), iQ.y); q *= iQ.x;',
          {
            snow: 0.5,
            frag: 'float nz = texture(tNoise, vO.xy * .7 + vO.z).r; c = mix(c, vec3(.12, .3, .22), smoothstep(.45, .75, nz) * .55); vec3 rv = reflect(-normalize(uCam - vW), n); em = skyCol(rv) * vec3(.55, .4, .2) * .5 + uSunCol * vec3(1., .75, .4) * pow(max(dot(rv, uSun), 0.), 24.) * 1.4;',
          },
        ),
      );
      this.frames = add(s(S.frameMesh(), 8, 'q *= iQ.x;'));
      this.deer = two(s(S.deerMesh(), 200, S.DEER, { snow: 0 }), S.deerMesh(1), 32);
      this.fox = two(s(S.foxMesh(), 30, S.FOX, { snow: 0 }), S.foxMesh(1), 28);
      this.gulls = add(s(S.gullMesh(), 90, S.GULL, { snow: 0, side: T.DoubleSide }));
      this.boats = [0, 1].map(b => add(s(S.boatMesh(b), 24, S.BOAT, { snow: 0, side: T.DoubleSide })));
      this.wake = u(0);
      this.sleeper = add(s(S.sleeperGeo(), 1, S.SLEEPER, { snow: 0, frag: S.SLEEPER_F, uniforms: { uWake: this.wake } }));
      this.big = [this.people, this.deer, this.fox].map(l => l.near.material.uniforms.uBig);
      // soft things
      const W = gfx.waterU,
        quad = (P, I) => {
          const G = new T.InstancedBufferGeometry();
          G.setAttribute('position', new T.Float32BufferAttribute(P, 3));
          G.setIndex(I);
          return G;
        };
      const one = { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
      this.flames = add(
        pool(
          quad([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]),
          mat({ vert: S.FLAME_V, frag: S.FLAME_F, uniforms: { tDepth: W.tDepth, uRes: W.uRes }, ...S.OVER, ...one }),
          260,
          ['iP', 'iQ'],
        ),
        over,
      );
      this.flames.renderOrder = 4;
      this.viewI = u(new T.Matrix4());
      this.PM = 1300;
      this.puffs = add(
        pool(
          quad([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]),
          mat({
            vert: S.PUFF_V,
            frag: S.PUFF_F,
            uniforms: { tDepth: W.tDepth, uRes: W.uRes, uNF: W.uNF, uViewI: this.viewI },
            ...S.OVER,
            ...one,
          }),
          this.PM,
          ['iP', 'iQ', 'iC'],
        ),
        over,
      );
      this.puffs.renderOrder = 6;
      this.P = new Float32Array(this.PM * 16);
      this.pn = 0;
      {
        const P = [],
          I = [],
          n = 176,
          R = [0, 0.5, 0.72, 0.84, 0.91, 0.95, 0.98, 1],
          m = R.length;
        for (let k = 0; k <= n; k++) for (const r of R) P.push((k / n) * TAU, r, 0);
        for (let k = 0; k < n; k++)
          for (let r = 0; r < m - 1; r++) {
            const a = k * m + r;
            I.push(a, a + 1, a + m, a + 1, a + m + 1, a + m);
          }
        this.ringM = add(
          pool(
            quad(P, I),
            mat({ vert: S.RING_V, frag: S.RING_F, uniforms: { tDepth: W.tDepth, uRes: W.uRes }, ...S.OVER, ...one }),
            40,
            ['iP', 'iC'],
          ),
          over,
        );
        this.ringM.renderOrder = 5;
      }
      this.ribbons(over);
      this.glowD = new Uint8Array(128 * 128);
      this.glowF = new Float32Array(128 * 128);
      this.glow = tex(this.glowD, 128, 128, { format: T.RedFormat, flat: 1, clamp: 1 });
      this.glow.unpackAlignment = 1;
      U.tGlow.value = this.glow;
      U.uGlowCol.value.setRGB(1.25, 0.58, 0.2);
      this.glowT = 0;
      this.cursor = { on: 0, x: 0, z: 0, r: 4, c: [1, 1, 1], style: 0 };
      this.marks = [];
      this.flock();
    }
    ribbons(over) {
      // strands of air: points carried by the wind field
      const n = (this.RN = 54),
        L = (this.RL = 18),
        G = new T.BufferGeometry(),
        I = [];
      this.rPos = new T.BufferAttribute(new Float32Array(n * L * 6), 3);
      this.rA = new T.BufferAttribute(new Float32Array(n * L * 4), 2);
      this.rPos.setUsage(T.DynamicDrawUsage);
      this.rA.setUsage(T.DynamicDrawUsage);
      for (let r = 0; r < n; r++)
        for (let k = 0; k < L - 1; k++) {
          const a = (r * L + k) * 2;
          I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      G.setAttribute('position', this.rPos);
      G.setAttribute('qa', this.rA);
      G.setIndex(I);
      const W = this.gfx.waterU;
      this.rib = new T.Mesh(
        G,
        mat({
          vert: /* glsl */ `
            attribute vec2 qa;
            varying vec2 vQ;
            varying vec3 vW;
            void main() {
              vQ = qa;
              vW = position;
              gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
            }
          `,
          frag: /* glsl */ `
            varying vec2 vQ;
            varying vec3 vW;
            uniform sampler2D tDepth;
            uniform vec2 uRes;
            void main() {
              if (texture(tDepth, gl_FragCoord.xy / uRes).r < gl_FragCoord.z) discard;
              float a = vQ.y * (1. - vQ.x * vQ.x);
              gl_FragColor = vec4((uAmb * .7 + uSunCol * .3 + .06) * a, a * .3);
            }
          `,
          uniforms: { tDepth: W.tDepth, uRes: W.uRes },
          ...S.OVER,
          blending: T.CustomBlending,
          blendSrc: T.OneFactor,
          blendDst: T.OneMinusSrcAlphaFactor,
        }),
      );
      this.rib.frustumCulled = false;
      this.rib.renderOrder = 7;
      over.add(this.rib);
      this.rs = Array.from({ length: n }, () => ({ t: 9, life: 0, p: new Float32Array(L * 3) }));
      this.windOn = 0;
    }
    flock() {
      const R = rng(4);
      this.gu = Array.from({ length: 52 }, (_, i) => ({
        f: i % 7,
        a: R() * TAU,
        r: 2.5 + R() * 8,
        h: 5 + R() * 8,
        s: 0.5 + R() * 0.5,
        p: R() * TAU,
        sc: 0.8 + R() * 0.5,
        dx: (R() - 0.5) * 9,
        dz: (R() - 0.5) * 9,
      }));
      this.fl = Array.from({ length: 7 }, () => null);
    }

    /* The world has been made or loaded. */
    init(m) {
      this.props = m.props;
      this.info = m;
      this.rec.clear();
      this.pn = 0;
      this.rings.length = 0;
      this.fl.fill(null);
      this.v = [];
      this.hut = [];
      this.setProps();
      this.born = this.time;
    }
    setProps() {
      if (!this.props) return;
      const L = this.land,
        by = {};
      for (const p of this.props) (by[p.k] = by[p.k] || []).push(p);
      for (const k in this.ruins) {
        const l = by[k] || [],
          m = this.ruins[k];
        m.fill(l.length, (i, o, P, Q, C) => {
          const p = l[i];
          P[o] = p.x;
          P[o + 1] = L.hAt(p.x, p.z) - 0.08;
          P[o + 2] = p.z;
          P[o + 3] = S.face(p.a);
          Q[o] = p.s * (k === 'column' ? 1.05 : 1);
          Q[o + 1] = Q[o + 2] = Q[o + 3] = 0;
          C[o] = C[o + 1] = C[o + 2] = C[o + 3] = 0;
        });
      }
    }

    get(id, x, z, y) {
      let r = this.rec.get(id);
      if (!r) this.rec.set(id, (r = { x, z, y, a: hsh(id) * TAU, ph: hsh(id + 5) * 9, mv: 0, t: this.time, seen: 0 }));
      r.seen = this.frameN;
      return r;
    }
    /* Move a walker: position from the snapshots, heading and stride from how far it actually went. */
    walk(r, x, z, y, dt) {
      const dx = x - r.x,
        dz = z - r.z,
        d = Math.hypot(dx, dz);
      if (d > 6) {
        r.x = x;
        r.z = z;
        r.y = y;
        return 0;
      }
      const v = dt > 0 ? d / dt : 0;
      r.mv += ((v > 0.12 ? 1 : 0) - r.mv) * Math.min(1, dt * 9);
      if (v > 0.06) r.a = turnTo(r.a, Math.atan2(dx, dz), Math.min(1, dt * 9));
      r.x = x;
      r.z = z;
      r.y += (y - r.y) * Math.min(1, dt * 14 + (Math.abs(y - r.y) > 1 ? 1 : 0));
      r.ph += d * 11;
      return v;
    }

    frame(dt, f, cam, focus, dist) {
      this.time += dt;
      this.frameN = (this.frameN || 0) + 1;
      const { a, b, k } = f,
        L = this.land,
        far = 1 + smooth(38, 130, dist) * 0.8;
      this.dist = dist;
      this.focus = focus;
      for (const q of this.big) q.value = far;
      this.viewI.value.copy(cam.matrixWorld);
      const V = this.units;
      V.length = 0;
      this.frameP = cam.position;
      if (b.villages && b !== this.vb) {
        this.vb = b;
        this.v = b.villages;
        this.hut = b.huts;
        this.vmap = new Map(b.villages.map(v => [v.id, v]));
      }
      this.sail(a, b, k, dt, V);
      this.folk(a, b, k, dt, V);
      this.beasts(a, b, k, dt, V);
      this.town(dt, b);
      this.deepOne(a, b, k, dt);
      this.fly(dt);
      this.blaze(dt);
      this.puff(dt);
      this.air(dt);
      this.lights(dt);
      this.circles(dt);
      if (this.frameN % 600 === 0) for (const [id, r] of this.rec) if (this.frameN - r.seen > 300) this.rec.delete(id);
    }
    pair(a, b, key, n) {
      // where each of b's rows was in a
      const A0 = a[key],
        B0 = b[key],
        c = b['_' + key];
      if (c && c.a === a) return c.m;
      const m = new Int32Array(B0.length / n),
        at = new Map();
      for (let i = 0; i < A0.length; i += n) at.set(A0[i], i);
      for (let i = 0; i < m.length; i++) m[i] = at.has(B0[i * n]) ? at.get(B0[i * n]) : -1;
      b['_' + key] = { a, m };
      return m;
    }
    folk(a, b, k, dt, V) {
      const n = P_LEN,
        A0 = a.people,
        B0 = b.people,
        m = this.pair(a, b, 'people', n),
        L = this.land,
        G = this.people.begin();
      let cnt = 0;
      const seats = this.seats || (this.seats = new Map());
      seats.clear();
      for (let i = 0; i < m.length && cnt < 200; i++) {
        const q = i * n,
          j = m[i],
          id = B0[q];
        let x = B0[q + 1],
          z = B0[q + 2];
        if (j >= 0) {
          const x0 = A0[j + 1],
            z0 = A0[j + 2];
          if (Math.abs(x - x0) + Math.abs(z - z0) < 6) {
            x = x0 + (x - x0) * k;
            z = z0 + (z - z0) * k;
          }
        }
        const boat = B0[q + 8],
          act = B0[q + 3],
          age = B0[q + 4];
        let y, r;
        if (boat) {
          const bt = this.bt && this.bt.get(boat);
          if (!bt) continue;
          const s = seats.get(boat) || 0;
          seats.set(boat, s + 1);
          const row = bt.big ? (s >> 1) % 7 : s % 4,
            side = bt.big ? (s & 1 ? 0.3 : -0.3) : 0,
            l = bt.big ? (row - 3) * 0.55 : [-0.32, 0.3, 0.02, 0.6][row],
            c = Math.cos(bt.a),
            w = Math.sin(bt.a);
          x = bt.x + side * c + l * w;
          z = bt.z - side * w + l * c;
          y = bt.y + 0.12;
          r = this.get(id, x, z, y);
          r.x = x;
          r.z = z;
          r.y = y;
          r.a = bt.a + (bt.big ? 0 : Math.PI * (row === 0 ? 0 : 1));
          r.mv = 0;
        } else {
          const wy = L.wAt(x, z),
            gy = L.hAt(x, z);
          y = wy > gy + 0.02 ? Math.max(gy, wy - 0.3) : gy;
          r = this.get(id, x, z, y);
          this.walk(r, x, z, y, dt);
          if (r.mv < 0.5 && act === 7 && this.vmap) {
            const v = this.vmap.get(B0[q + 10]);
            if (v && Math.hypot(v.x - x, v.z - z) < 4.5) r.a = turnTo(r.a, Math.atan2(v.x - x, v.z - z), Math.min(1, dt * 4));
          }
        }
        const flag = B0[q + 9],
          sc = age < 14 ? 0.5 + (age / 14) * 0.42 : 0.92 + hsh(id) * 0.14;
        const w = G.put(this.gfx, x, r.y, z, 3);
        if (w) {
          const [P, Q, C] = w,
            o = G.o;
          P[o] = x;
          P[o + 1] = r.y;
          P[o + 2] = z;
          P[o + 3] = r.a;
          Q[o] = sc;
          Q[o + 1] = act < 0 ? 7 : act;
          Q[o + 2] = r.ph;
          Q[o + 3] = r.mv > 0.5 ? 1 : 0;
          C[o] = B0[q + 7];
          C[o + 1] = B0[q + 11];
          C[o + 2] = B0[q + 12];
          C[o + 3] = B0[q + 6] + 8 * ((flag & 15) + (age > 52 ? 16 : 0));
        }
        cnt++;
        V.push({ k: 'p', id, x, y: r.y + 0.35 * sc, z, s: 0.5, r });
        if (flag & 1 && Math.random() < dt * 5)
          this.emit(1, x, r.y + 0.5, z, { v: 0.15, up: 0.25, life: 2.2, size: 0.07, c: [0.3, 1.1, 1.3], a: 0.8 });
      }
      G.end();
    }
    beasts(a, b, k, dt, V) {
      for (const [key, G, d] of [
        ['deer', this.deer, 'd'],
        ['fox', this.fox, 'f'],
      ]) {
        const A0 = a[key],
          B0 = b[key],
          m = this.pair(a, b, key, 7);
        G.begin();
        for (let i = 0; i < m.length; i++) {
          const q = i * 7,
            j = m[i],
            id = B0[q];
          let x = B0[q + 1],
            z = B0[q + 2];
          if (j >= 0) {
            x = A0[j + 1] + (x - A0[j + 1]) * k;
            z = A0[j + 2] + (z - A0[j + 2]) * k;
          }
          const y = this.land.hAt(x, z),
            r = this.get(id, x, z, y);
          this.walk(r, x, z, y, dt);
          V.push({ k: d, id, x, y: r.y + 0.4, z, s: d === 'd' ? 0.5 : 0.35, r });
          const w = G.put(this.gfx, x, r.y, z, 3);
          if (!w) continue;
          const [P, Q, C] = w,
            o = G.o;
          P[o] = x;
          P[o + 1] = r.y;
          P[o + 2] = z;
          P[o + 3] = r.a;
          Q[o] = B0[q + 4];
          Q[o + 1] = B0[q + 3];
          Q[o + 2] = r.ph * 0.8;
          Q[o + 3] = r.mv;
          C[o] = B0[q + 5];
          C[o + 1] = 0;
          C[o + 2] = B0[q + 6];
          C[o + 3] = hsh(id);
        }
        G.end();
      }
    }
    sail(a, b, k, dt, V) {
      const A0 = a.boats,
        B0 = b.boats,
        m = this.pair(a, b, 'boats', 9),
        at = (this.bt = new Map()),
        buf = this.boats.map(q => q.begin()),
        n = [0, 0];
      for (let i = 0; i < m.length; i++) {
        const q = i * 9,
          j = m[i],
          id = B0[q],
          big = B0[q + 5] ? 1 : 0;
        let x = B0[q + 1],
          z = B0[q + 2],
          h = S.face(B0[q + 3]);
        if (j >= 0) {
          x = A0[j + 1] + (x - A0[j + 1]) * k;
          z = A0[j + 2] + (z - A0[j + 2]) * k;
        }
        const gy = this.land.hAt(x, z),
          wy = this.land.wAt(x, z),
          aground = wy < gy + 0.12,
          y = aground ? gy + 0.02 : wy - (big ? 0.2 : 0.1),
          r = this.get(id, x, z, y);
        r.a = turnTo(r.a, h, Math.min(1, dt * 3));
        r.set = r.set || 0;
        const under = B0[q + 8] & 1;
        r.set += ((under && !aground ? 1 : 0) - r.set) * Math.min(1, dt * 1.2);
        const sp = Math.hypot(x - r.x, z - r.z) / Math.max(dt, 0.001);
        r.x = x;
        r.z = z;
        r.y += (y - r.y) * Math.min(1, dt * 7);
        at.set(id, { x, y: r.y, z, a: r.a, big, r });
        if (n[big] >= 24) continue;
        const [P, Q, C] = buf[big],
          o = n[big]++ * 4;
        P[o] = x;
        P[o + 1] = r.y;
        P[o + 2] = z;
        P[o + 3] = r.a;
        Q[o] = big ? 1 : 1.05;
        Q[o + 1] = 0;
        Q[o + 2] = r.set;
        Q[o + 3] = hsh(id) * 9;
        C[o] = this.hueOf(id, b);
        C[o + 1] = big;
        C[o + 2] = under && B0[q + 6] > 0 && B0[q + 4] < 0.16 ? 1 : 0;
        C[o + 3] = aground && !B0[q + 6] ? 1 : 0;
        V.push({ k: 'b', id, x, y: r.y + 0.5, z, s: big ? 1.6 : 0.9, r });
        if (sp > 0.25 && sp < 20 && Math.random() < dt * 14)
          for (const s of [-1, 1])
            this.emit(
              0,
              x - Math.sin(r.a) * (big ? 2.2 : 0.8) + Math.cos(r.a) * s * 0.25,
              wy + 0.03,
              z - Math.cos(r.a) * (big ? 2.2 : 0.8) - Math.sin(r.a) * s * 0.25,
              { v: 0.08, up: 0, life: 2.4, size: big ? 0.22 : 0.13, grow: 0.28, c: [0.95, 1, 1], a: 0.32 },
            );
      }
      this.boats.forEach((q, i) => {
        q.k = n[i];
        q.end();
      });
    }
    hueOf(id, b) {
      const s = b.people;
      for (let i = 0; i < s.length; i += P_LEN)
        if (s[i + 8] === id) {
          this.rec.get(id).hue = s[i + 7];
          break;
        }
      return this.rec.get(id).hue || 0;
    }
    town(dt, b) {
      const L = this.land,
        t = this.time,
        night = U.uNight.value;
      this.huts.forEach(m => m.begin());
      this.live = this.live || new Set();
      const live = new Set();
      for (const [id, x, z, a, v, hp] of this.hut) {
        live.add(id);
        const y = L.hAt(x, z),
          r = this.get(id, x, z, y);
        if (r.g === undefined) r.g = t - this.born < 3 ? 1 : 0;
        r.g = Math.min(1, r.g + dt * 0.9);
        r.y = y;
        const vv = this.vmap && this.vmap.get(v),
          q = Math.floor(hsh(id + 9) * 3),
          s = hsh(id);
        const G = this.huts[q],
          at = G.put(this.gfx, x, y, z, 6),
          up = vv && vv.stilts ? 1 : 0;
        if (at) {
          const [P, Q, C] = at,
            o = G.o,
            e = 1 - Math.pow(1 - r.g, 3);
          P[o] = x;
          P[o + 1] = y - 0.03;
          P[o + 2] = z;
          P[o + 3] = S.face(a);
          Q[o] = 1.02 + s * 0.16;
          Q[o + 1] = hp;
          Q[o + 2] = up;
          Q[o + 3] = s;
          C[o] = vv ? vv.hue : 0;
          C[o + 1] = smooth(0.2, 0.65, night - s * 0.3) * (vv && vv.pop ? 1 : 0);
          C[o + 2] = e + Math.sin(e * Math.PI) * 0.08;
          C[o + 3] = 0;
        }
        if (
          vv &&
          vv.pop &&
          q > 0 &&
          Math.random() < dt * (night > 0.5 ? 1.1 : 0.5) &&
          Math.abs(x - this.focus.x) + Math.abs(z - this.focus.z) < 90
        ) {
          const c = Math.cos(S.face(a)),
            w = Math.sin(S.face(a)),
            ox = q === 1 ? 0.5 : -0.38,
            oz = q === 1 ? -0.24 : -0.22;
          this.emit(0, x + (ox * c + oz * w) * 1.1, y + 1.75 + up * 0.75, z + (oz * c - ox * w) * 1.1, {
            v: 0.05,
            up: 0.42,
            life: 4.5,
            size: 0.12,
            grow: 0.22,
            c: [0.75, 0.74, 0.73],
            a: 0.26,
            wind: 1,
          });
        }
      }
      for (const id of this.live)
        if (!live.has(id)) {
          const r = this.rec.get(id);
          if (r)
            this.burst(0, r.x, r.y + 0.5, r.z, 22, {
              v: 1.1,
              up: 0.7,
              life: 1.8,
              size: 0.35,
              grow: 0.5,
              c: [0.5, 0.42, 0.32],
              a: 0.6,
            });
        }
      this.live = live;
      this.huts.forEach(m => m.end());
      const V = this.v,
        put = (m, key, fn) => {
          const [P, Q, C] = m.begin();
          let i = 0;
          for (const v of V) {
            const q = v[key];
            if (!q || i >= m.userData.max) continue;
            const o = i++ * 4,
              y = L.hAt(q.x, q.z),
              r = this.get(-(v.id * 10 + key.length), q.x, q.z, y);
            if (r.g === undefined) r.g = t - this.born < 3 ? 1 : 0;
            if (r.x !== q.x || r.z !== q.z) {
              r.x = q.x;
              r.z = q.z;
              r.g = 0;
            }
            r.g = Math.min(1, r.g + dt * 0.8);
            P[o] = q.x;
            P[o + 1] = y - 0.03;
            P[o + 2] = q.z;
            P[o + 3] = q.a === undefined ? Math.atan2(v.x - q.x, v.z - q.z) : S.face(q.a);
            Q[o] = 1;
            Q[o + 1] = 1;
            Q[o + 2] = 0;
            Q[o + 3] = 0;
            C[o] = v.hue;
            C[o + 1] = night;
            C[o + 2] = 1 - Math.pow(1 - r.g, 3);
            C[o + 3] = 0;
            fn && fn(v, q, o, P, Q, r);
          }
          m.k = i;
          m.end();
        };
      put(this.shrines, 'shrine', (v, q, o, P, Q) => {
        Q[o] = 1.05 + v.faith * 0.25;
      });
      put(this.stores, 'granary', (v, q, o, P, Q) => {
        Q[o] = 1.1;
      });
      put(this.mills, 'mill', (v, q, o, P, Q, r) => {
        const w = this.windAt(q.x, q.z);
        r.spin = (r.spin || 0) + dt * (0.35 + Math.hypot(w[0], w[1]) * 3.2);
        Q[o] = 1.15;
        Q[o + 3] = r.spin;
        P[o + 3] = Math.atan2(-w[0], -w[1]);
      });
      put(this.docks, 'dock', (v, q, o, P) => {
        P[o + 1] = Math.max(L.hAt(q.x, q.z), U.uSea.value) - 0.05;
      });
      put(this.plots, 'plan');
      {
        const [P, Q, C] = this.hearths.begin();
        let i = 0;
        this.fires.length = 0;
        for (const v of V) {
          const y = L.hAt(v.x, v.z),
            wet = L.wAt(v.x, v.z) > y + 0.1;
          if (i < 16) {
            const o = i++ * 4;
            P[o] = v.x;
            P[o + 1] = y;
            P[o + 2] = v.z;
            P[o + 3] = v.id;
            Q[o] = 1.05;
            Q[o + 1] = Q[o + 2] = Q[o + 3] = 0;
            C[o] = v.hue;
          }
          if (!wet && v.pop) this.fires.push([v.x, y + 0.06, v.z, 0.85 + Math.min(0.5, v.pop * 0.012), 1, v.id]);
        }
        this.hearths.k = i;
        this.hearths.end();
      }
      // the bells
      const B = b.bells || [],
        [P, Q, C] = this.bells.begin(),
        [P2, Q2, C2] = this.frames.begin();
      let nb = 0,
        nf = 0;
      B.forEach((q, i) => {
        let [x, z, st, by, boat] = q,
          y = L.hAt(x, z),
          tilt = 0,
          sc = 1,
          home = st === 'home';
        const bt = boat && this.bt && this.bt.get(boat),
          r = this.get(-900 - i, x, z, y);
        if (bt) {
          x = bt.x;
          z = bt.z;
          y = bt.y + 0.25;
          sc = 0.8;
        } else if (st === 'lost') {
          tilt = 0.62 + i * 0.13;
          y -= 0.12;
        } else if (st === 'moving') {
          tilt = 1.35;
          y += 0.22;
          sc = 0.85;
          r.x += (x - r.x) * Math.min(1, dt * 5);
          r.z += (z - r.z) * Math.min(1, dt * 5);
          x = r.x;
          z = r.z;
        } else if (home) {
          y += 0.62;
        } else tilt = 0.5;
        r.ring = Math.max(0, (r.ring || 0) - dt * 0.22);
        const o = nb++ * 4;
        P[o] = x;
        P[o + 1] = y;
        P[o + 2] = z;
        P[o + 3] = i * 1.3;
        Q[o] = home ? 0.92 : 1.02 * sc;
        Q[o + 1] = tilt;
        Q[o + 2] = home ? Math.sin(t * 5.2) * r.ring * 0.65 : 0;
        Q[o + 3] = 0;
        C[o] = C[o + 1] = C[o + 2] = C[o + 3] = 0;
        if (home) {
          const e = nf++ * 4;
          P2[e] = x;
          P2[e + 1] = y - 0.66;
          P2[e + 2] = z;
          P2[e + 3] = i * 1.3;
          Q2[e] = 1;
          Q2[e + 1] = Q2[e + 2] = Q2[e + 3] = 0;
          C2[e] = 0;
        } else if (Math.random() < dt * 1.6 && (st !== 'lost' || q[5]))
          this.emit(1, x + (Math.random() - 0.5) * 0.7, y + 0.3 + Math.random() * 0.7, z + (Math.random() - 0.5) * 0.7, {
            v: 0.05,
            up: 0.3,
            life: 1.6,
            size: 0.05,
            c: [1.6, 1.1, 0.45],
            a: 0.9,
          });
        this.units.push({ k: 'bell', id: i, x, y: y + 0.5, z, s: 0.7 });
      });
      this.bells.k = nb;
      this.bells.end();
      this.frames.k = nf;
      this.frames.end();
    }
    ring(i) {
      const r = this.rec.get(-900 - i);
      if (r) r.ring = 1;
    }
    deepOne(a, b, k, dt) {
      const d = b.deep,
        e = a.deep,
        r = this.get(-777, d[0], d[1], 0),
        x = e[0] + (d[0] - e[0]) * k,
        z = e[1] + (d[1] - e[1]) * k,
        up = e[3] + (d[3] - e[3]) * k,
        sea = U.uSea.value;
      if (r.up === undefined) {
        r.up = up;
        r.x = x;
        r.z = z;
        r.a = S.face(d[2]);
      }
      const mvx = x - r.x,
        mvz = z - r.z;
      r.x = x;
      r.z = z;
      r.up += (Math.max(up, this.peek || 0) - r.up) * Math.min(1, dt * (this.peek ? 0.9 : 1.5)); // peek: a scene may show it early
      r.a = turnTo(r.a, S.face(d[2]), Math.min(1, dt * 0.5));
      this.wake.value += ((d[4] === 'sleep' ? 0.25 : 1) - this.wake.value) * Math.min(1, dt);
      const [P, Q, C] = this.sleeper.begin();
      P[0] = x;
      P[1] = Math.max(sea - 6.4 + r.up * 6, Math.min(this.land.hAt(x, z) + 2.6, sea - 0.9)) + Math.sin(this.time * 0.5) * 0.15;
      P[2] = z;
      P[3] = r.a;
      Q[0] = 1;
      Q[1] = Q[2] = Q[3] = 0;
      C[0] = 0;
      const out = Math.max(Math.abs(x - N / 2), Math.abs(z - N / 2)) > 150;
      this.sleeper.k = out ? 0 : 1;
      this.sleeper.end();
      this.deepAt = { x, z, up: r.up, st: d[4] };
      if (r.up > 0.55 && Math.random() < dt * 40) {
        const q = Math.random() * TAU,
          l = 3 + Math.random() * 3;
        this.emit(0, x + Math.cos(q) * l, sea + 0.1, z + Math.sin(q) * l, {
          v: 0.5,
          up: 0.9,
          life: 1.8,
          size: 0.5,
          grow: 0.6,
          c: [0.95, 1, 1],
          a: 0.4,
        });
      }
    }
    fly(dt) {
      // gulls keep to the shore nearest the camera
      const L = this.land,
        F = this.focus,
        sea = U.uSea.value,
        night = U.uNight.value,
        [P, Q, C] = this.gulls.begin();
      let n = 0;
      for (let k = 0; k < 7; k++) {
        let q = this.fl[k];
        if (!q || Math.hypot(q.x - F.x, q.z - F.z) > 85) {
          q = null;
          for (let e = 0; e < 12 && !q; e++) {
            const a = Math.random() * TAU,
              r = 12 + Math.random() * 60,
              x = F.x + Math.cos(a) * r,
              z = F.z + Math.sin(a) * r;
            if (x < 4 || z < 4 || x > N - 5 || z > N - 5) continue;
            const h = L.hAt(x, z);
            if (Math.abs(h - sea) < 1.3) q = { x, z, tx: x, tz: z, y: 0 };
          }
          this.fl[k] = q;
        }
        if (!q) continue;
        q.x += Math.cos(this.time * 0.07 + k) * dt * 0.8;
        q.z += Math.sin(this.time * 0.06 + k * 2) * dt * 0.8;
        q.y += (Math.max(sea, L.hAt(q.x, q.z)) - q.y) * Math.min(1, dt);
      }
      if (night < 0.75)
        for (const g of this.gu) {
          const q = this.fl[g.f];
          if (!q) continue;
          const s = g.s * (0.55 / Math.sqrt(g.r));
          g.a += dt * s * 2.4;
          g.p += dt * (6 + Math.sin(this.time * 0.7 + g.dx) * 5);
          const gx = q.x + g.dx + Math.cos(g.a) * g.r,
            gy = q.y + g.h + Math.sin(this.time * 0.6 + g.dx) * 0.8,
            gz = q.z + g.dz + Math.sin(g.a) * g.r,
            cam = this.frameP;
          if (Math.hypot(gx - cam.x, gy - cam.y, gz - cam.z) < Math.min(26, this.dist * 0.62)) continue;
          const o = n++ * 4,
            gl = clamp(0.5 + Math.sin(this.time * 0.5 + g.dz) * 1.1, 0.06, 1);
          P[o] = gx;
          P[o + 1] = gy;
          P[o + 2] = gz;
          P[o + 3] = -g.a;
          Q[o] = g.sc * (1 + smooth(40, 120, this.dist));
          Q[o + 1] = -0.35;
          Q[o + 2] = g.p;
          Q[o + 3] = gl;
          C[o] = 0;
        }
      this.gulls.k = n;
      this.gulls.end();
    }
    windAt(x, z) {
      const W = this.windA;
      if (!W || !W.length) return [0, 0];
      const i = (clamp((z / 2) | 0, 0, A - 1) * A + clamp((x / 2) | 0, 0, A - 1)) * 4;
      return [(W[i] - 128) / 96, (W[i + 1] - 128) / 96];
    }
    /* Burning cells, picked out of the ground bytes when they arrive. */
    *setGround(m) {
      const f = m.g2,
        l = m.g3,
        B = [],
        V = [];
      for (let z = 0, i = 0, o = 0; z < N; z++) {
        for (let x = 0; x < N; x++, i++, o += 4) {
          if (f[o] > 24) B.push(x, z, f[o] / 255);
          if (l[o + 1] > 40 && i & 1) V.push(x, z, l[o + 1] / 255);
        }
        if (z % 64 === 63) yield;
      }
      this.burn = B;
      this.lava = V;
      this.setProps();
    }
    blaze(dt) {
      const [P, Q] = this.flames.begin(),
        L = this.land,
        B = this.burn,
        F = this.focus;
      let n = 0;
      const put = (x, y, z, s, h, id) => {
        if (n >= 260) return;
        const o = n++ * 4;
        P[o] = x;
        P[o + 1] = y;
        P[o + 2] = z;
        P[o + 3] = s;
        Q[o] = hsh(id);
        Q[o + 1] = h;
        Q[o + 2] = Q[o + 3] = 0;
      };
      for (const f of this.fires) {
        put(f[0], f[1], f[2], f[3], 0.75, f[5]);
        put(f[0] + 0.1, f[1], f[2] + 0.06, f[3] * 0.7, 0.6, f[5] + 3);
        if (Math.random() < dt * 5)
          this.emit(1, f[0], f[1] + 0.4, f[2], { v: 0.22, up: 1.1, life: 1.5, size: 0.035, c: [3, 1.1, 0.2], a: 0.9, wind: 1 });
        if (Math.random() < dt * 1.6)
          this.emit(0, f[0], f[1] + 0.9, f[2], {
            v: 0.06,
            up: 0.7,
            life: 4.5,
            size: 0.16,
            grow: 0.3,
            c: [0.55, 0.53, 0.5],
            a: 0.3,
            wind: 1,
          });
      }
      const st = Math.max(1, Math.ceil(B.length / 3 / 200)) * 3;
      for (let k = 0; k < B.length; k += st) {
        const x = B[k],
          z = B[k + 1],
          h = B[k + 2],
          id = x * 7 + z * 13,
          X = x + hsh(id) - 0.5,
          Z = z + hsh(id + 1) - 0.5;
        put(X, L.hAt(X, Z) - 0.05, Z, 1 + h * 1.7, 0.5 + h * 0.6, id);
        if (Math.random() < dt * (st > 3 ? 2.4 : 1.2))
          this.emit(0, X, L.hAt(X, Z) + 1.6, Z, {
            v: 0.15,
            up: 1.5,
            life: 5.5,
            size: 0.5,
            grow: 0.75,
            c: [0.12, 0.11, 0.105],
            a: 0.5,
            wind: 1.3,
          });
        if (Math.random() < dt * 1.4)
          this.emit(1, X, L.hAt(X, Z) + 1, Z, { v: 0.5, up: 1.9, life: 2.2, size: 0.05, c: [3.4, 1.1, 0.16], a: 1, wind: 1 });
      }
      this.flames.k = n;
      this.flames.end();
      const V = this.lava;
      for (let q = 0; q < 3 && V.length; q++)
        if (Math.random() < dt * 12) {
          const k = (((Math.random() * V.length) / 3) | 0) * 3;
          this.emit(1, V[k], L.hAt(V[k], V[k + 1]) + 0.2, V[k + 1], {
            v: 0.4,
            up: 1.6,
            life: 1.6,
            size: 0.06,
            c: [4, 1.2, 0.15],
            a: 1,
          });
          this.emit(0, V[k], L.hAt(V[k], V[k + 1]) + 0.5, V[k + 1], {
            v: 0.1,
            up: 0.9,
            life: 4,
            size: 0.4,
            grow: 0.6,
            c: [0.2, 0.18, 0.17],
            a: 0.35,
            wind: 1,
          });
        }
      const E = this.erupt,
        vent = E && this.info.isles.find(i => i.k === 'cinder');
      if (vent && !(E[0] > 0) && Math.random() < dt * (1.6 + 9 * (E[2] || 0)))
        this.emit(0, vent.x + (Math.random() - 0.5) * 1.6, L.hAt(vent.x, vent.z) + 0.3, vent.z + (Math.random() - 0.5) * 1.6, {
          v: 0.25,
          up: 1.5 + (E[2] || 0) * 1.4,
          life: 7,
          size: 0.55,
          grow: 0.5,
          c: [0.42, 0.41, 0.42],
          a: 0.3 + 0.3 * (E[2] || 0),
          wind: 0.9,
          drag: 0.2,
        });
      if (E && E[0] > 0) {
        const c = vent;
        if (c) {
          const y = L.hAt(c.x, c.z);
          for (let q = 0; q < 3; q++)
            if (Math.random() < dt * 26)
              this.emit(0, c.x + (Math.random() - 0.5) * 2, y + 0.5, c.z + (Math.random() - 0.5) * 2, {
                v: 0.7,
                up: 4.6,
                life: 9,
                size: 1.1,
                grow: 1.5,
                c: [0.13, 0.115, 0.11],
                a: 0.8,
                wind: 1.2,
                drag: 0.25,
              });
          if (Math.random() < dt * 30)
            this.emit(1, c.x, y + 0.4, c.z, {
              v: 2.6,
              up: 7 + Math.random() * 3,
              life: 3,
              size: 0.13,
              c: [5, 1.4, 0.2],
              a: 1,
              g: 5,
            });
        }
      }
    }
    /* ---------- particles: position, velocity, life, span, size, growth, colour, alpha, kind ---------- */
    emit(kind, x, y, z, o = {}) {
      if (this.pn >= this.PM) return;
      const P = this.P,
        i = this.pn++ * 16,
        v = o.v || 0,
        a = Math.random() * TAU,
        r = Math.sqrt(Math.random()) * v;
      P[i] = x;
      P[i + 1] = y;
      P[i + 2] = z;
      P[i + 3] = Math.cos(a) * r + (o.vx || 0);
      P[i + 4] = (o.up || 0) * (0.7 + Math.random() * 0.6);
      P[i + 5] = Math.sin(a) * r + (o.vz || 0);
      P[i + 6] = 0;
      P[i + 7] = (o.life || 1) * (0.7 + Math.random() * 0.6);
      P[i + 8] = (o.size || 0.1) * (0.7 + Math.random() * 0.6);
      P[i + 9] = o.grow || 0;
      const c = o.c || [1, 1, 1];
      P[i + 10] = c[0];
      P[i + 11] = c[1];
      P[i + 12] = c[2];
      P[i + 13] = o.a ?? 1;
      P[i + 14] = kind + (o.wind ? 10 * Math.round(o.wind * 5) : 0);
      P[i + 15] = o.g ?? (kind === 2 ? 0.5 : 0);
    }
    burst(kind, x, y, z, n, o) {
      for (let k = 0; k < n; k++)
        this.emit(
          kind,
          x + (Math.random() - 0.5) * (o.w || 0.6),
          y + Math.random() * (o.h || 0.3),
          z + (Math.random() - 0.5) * (o.w || 0.6),
          o,
        );
    }
    puff(dt) {
      const P = this.P,
        [X, Q, C] = this.puffs.begin();
      let n = this.pn,
        w = 0,
        o = 0;
      for (let k = 0; k < n; k++) {
        const i = k * 16,
          l = P[i + 6] + dt,
          L = P[i + 7];
        if (l >= L) continue;
        const kd = P[i + 14] % 10,
          wn = ((P[i + 14] / 10) | 0) / 5;
        if (wn) {
          const f = this.windAt(P[i], P[i + 2]),
            e = Math.min(1, dt * 1.4);
          P[i + 3] += (f[0] * 2.6 * wn - P[i + 3]) * e;
          P[i + 5] += (f[1] * 2.6 * wn - P[i + 5]) * e;
        }
        P[i + 4] -= P[i + 15] * dt;
        if (kd !== 1 || wn) P[i + 4] *= 1 - Math.min(0.9, dt * 0.22);
        P[i] += P[i + 3] * dt;
        P[i + 1] += P[i + 4] * dt;
        P[i + 2] += P[i + 5] * dt;
        P[i + 6] = l;
        P[i + 8] += P[i + 9] * dt;
        const j = w * 16;
        if (j !== i) for (let e = 0; e < 16; e++) P[j + e] = P[i + e];
        const t = l / L,
          fade = Math.min(1, t * 7) * (kd === 1 ? 1 - t * t : Math.pow(1 - t, 1.3));
        X[o] = P[j];
        X[o + 1] = P[j + 1];
        X[o + 2] = P[j + 2];
        X[o + 3] = P[j + 8] * (kd === 1 ? 1 - t * 0.5 : 1);
        Q[o] = kd;
        Q[o + 1] = L * 40 + l * (kd === 2 ? 3 : 0.25);
        Q[o + 2] = L * 7.7;
        Q[o + 3] = 0;
        C[o] = P[j + 10];
        C[o + 1] = P[j + 11];
        C[o + 2] = P[j + 12];
        C[o + 3] = P[j + 13] * fade;
        w++;
        o += 4;
      }
      this.pn = w;
      this.puffs.k = w;
      this.puffs.end();
    }
    air(dt) {
      // ribbons of wind, strongest while the player is moving the air
      const F = this.focus,
        L = this.RL,
        P = this.rPos.array,
        Q = this.rA.array,
        cam = this.frameP,
        g = U.uGust.value,
        show = clamp(this.windOn + smooth(0.22, 0.7, g) * 0.5, 0, 1) * clamp(1.2 - U.uNight.value * 0.4, 0, 1);
      this.rib.visible = show > 0.02;
      if (!this.rib.visible) return;
      const R = clamp(this.dist * 0.75, 12, 60);
      let i = 0,
        j = 0;
      const w = clamp(this.dist * 0.0011, 0.018, 0.09);
      for (const r of this.rs) {
        r.t += dt;
        if (r.t > r.life) {
          const near = this.windOn > 0.3 && Math.random() < 0.7 && this.cursor.on,
            x = (near ? this.cursor.x : F.x) + (Math.random() - 0.5) * (near ? 13 : R * 2),
            z = (near ? this.cursor.z : F.z) + (Math.random() - 0.5) * (near ? 13 : R * 2),
            h = 0.7 + Math.random() * 4.5;
          r.t = 0;
          r.life = 1.6 + Math.random() * 1.8;
          let X = x,
            Z = z,
            Y = -1;
          const p = r.p,
            ph = Math.random() * 9;
          for (let k = 0; k < L; k++) {
            const f = this.windAt(X, Z),
              l = Math.hypot(f[0], f[1]) || 0.001,
              st = 0.5 + Math.min(1, l) * 0.55;
            const gy = Math.max(this.land.hAt(X, Z), U.uSea.value);
            Y = Y < 0 ? gy : Y + (gy - Y) * 0.35;
            p[k * 3] = X;
            p[k * 3 + 1] = Y + h + Math.sin(k * 0.5 + ph) * 0.22;
            p[k * 3 + 2] = Z;
            X += (f[0] / l) * st + Math.sin(k * 0.6 + ph) * 0.1;
            Z += (f[1] / l) * st + Math.cos(k * 0.55 + ph) * 0.1;
          }
          r.s = clamp(l2(this.windAt(x, z)) * 2.2, 0.1, 1);
        }
        const e = r.t / r.life,
          p = r.p;
        for (let k = 0; k < L; k++) {
          const q = Math.min(k, L - 2) * 3,
            dx = p[q + 3] - p[q],
            dy = p[q + 4] - p[q + 1],
            dz = p[q + 5] - p[q + 2],
            x = p[k * 3],
            y = p[k * 3 + 1],
            z = p[k * 3 + 2];
          let sx = dy * (z - cam.z) - dz * (y - cam.y),
            sy = dz * (x - cam.x) - dx * (z - cam.z),
            sz = dx * (y - cam.y) - dy * (x - cam.x);
          const l = Math.hypot(sx, sy, sz) || 1,
            u0 = k / (L - 1),
            a = Math.exp(-Math.pow((u0 - e * 1.5 + 0.25) * 4.2, 2)) * r.s * show;
          sx *= w / l;
          sy *= w / l;
          sz *= w / l;
          P[i] = x - sx;
          P[i + 1] = y - sy;
          P[i + 2] = z - sz;
          P[i + 3] = x + sx;
          P[i + 4] = y + sy;
          P[i + 5] = z + sz;
          i += 6;
          Q[j] = -1;
          Q[j + 1] = a;
          Q[j + 2] = 1;
          Q[j + 3] = a;
          j += 4;
        }
      }
      this.rPos.needsUpdate = this.rA.needsUpdate = true;
    }
    lights(dt) {
      // warm light on the ground around fires, windows and lava
      this.glowT -= dt;
      if (this.glowT > 0) return;
      this.glowT = 0.16;
      const G = this.glowF,
        D = this.glowD;
      G.fill(0);
      const sp = (x, z, r, a) => {
        const X = x / 2,
          Z = z / 2,
          R = r / 2,
          x0 = Math.max(0, (X - R) | 0),
          x1 = Math.min(127, (X + R + 1) | 0),
          z0 = Math.max(0, (Z - R) | 0),
          z1 = Math.min(127, (Z + R + 1) | 0);
        for (let j = z0; j <= z1; j++)
          for (let i = x0; i <= x1; i++) {
            const d = Math.hypot(i + 0.25 - X, j + 0.25 - Z) / R;
            if (d < 1) G[j * 128 + i] += a * (1 - d) * (1 - d);
          }
      };
      for (const f of this.fires) sp(f[0], f[2], 9, 1.15);
      const B = this.burn,
        s1 = Math.max(1, (B.length / 3 / 160) | 0) * 3;
      for (let k = 0; k < B.length; k += s1) sp(B[k], B[k + 1], 9, B[k + 2] * 0.7);
      const V = this.lava,
        s2 = Math.max(1, (V.length / 3 / 160) | 0) * 3;
      for (let k = 0; k < V.length; k += s2) sp(V[k], V[k + 1], 8, V[k + 2] * 0.6);
      if (this.sky.beamT > 0) sp(this.sky.beam.position.x, this.sky.beam.position.z, 14, 1.4);
      for (const h of this.hut) sp(h[1], h[2], 4.5, 0.38);
      for (let i = 0; i < D.length; i++) D[i] = Math.min(255, G[i] * 170);
      this.glow.needsUpdate = true;
    }
    ringAt(x, z, r, c, life = 1.2, style = 1, grow = 1) {
      this.rings.push({ x, z, r, c, life, t: 0, style, grow });
      if (this.rings.length > 24) this.rings.shift();
    }
    circles(dt) {
      const [P, C] = this.ringM.begin();
      let n = 0;
      const put = (x, z, r, c, a, s) => {
        if (n >= 40 || a <= 0.01) return;
        const o = n++ * 4;
        P[o] = x;
        P[o + 1] = z;
        P[o + 2] = r;
        P[o + 3] = s;
        C[o] = c[0];
        C[o + 1] = c[1];
        C[o + 2] = c[2];
        C[o + 3] = a;
      };
      const c = this.cursor;
      c.a = (c.a || 0) + ((c.on ? 1 : 0) - (c.a || 0)) * Math.min(1, dt * 10);
      put(c.x, c.z, c.r, c.c, c.a * 0.95, c.style);
      for (let k = this.rings.length - 1; k >= 0; k--) {
        const r = this.rings[k];
        r.t += dt;
        const e = r.t / r.life;
        if (e >= 1) {
          this.rings.splice(k, 1);
          continue;
        }
        put(r.x, r.z, r.r * (r.grow ? 0.15 + 0.85 * (1 - Math.pow(1 - e, 2.2)) : 1), r.c, (1 - e) * 0.9, r.style);
      }
      for (const m of this.marks) put(m.x, m.z, m.r * (1 + Math.sin(this.time * 3) * 0.04), m.c, m.a ?? 0.8, m.style ?? 2);
      this.ringM.k = n;
      this.ringM.end();
    }
  }
  const l2 = v => Math.hypot(v[0], v[1]);
  TB.Stage = Stage;
})(window);
