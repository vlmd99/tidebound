/* Tidebound: brings an island saved by the second version into this one. The old island, its people and what they believe become the
   home island of a new archipelago. If they had already seen the Great Tide through, their story carries on with the second chapter. */
(function (g) {
  function part(root) {
    'use strict';
    const TB = root.TB,
      { Sim, N, YEAR, RG, smooth, ACTS } = TB,
      M = 128,
      OFF = (N - M) / 2,
      C = (N - 1) / 2;
    const bytes = b => {
      const s = atob(b),
        u = new Uint8Array(s.length);
      for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i);
      return u;
    };
    const grid = v => {
      const u = bytes(v.b);
      if (v.u) return u;
      const a = new Int16Array(u.buffer),
        f = new Float32Array(a.length);
      for (let i = 0; i < f.length; i++) f[i] = (a[i] / 32767) * v.m;
      return f;
    };
    const over = i => (((i / M) | 0) + OFF) * N + (i % M) + OFF; // an old cell in the new grid

    Sim.adopt = function (saved, progress) {
      const o = typeof saved === 'string' ? JSON.parse(saved) : saved,
        F = {};
      for (const k of ['H', 'M', 'salt', 'snow', 'F', 'G', 'W', 'ash', 'Ta', 'crop', 'd', 'sp', 'field', 'seaMask'])
        F[k] = grid(o[k]);
      if (F.H.length !== M * M || !Array.isArray(o.people)) throw new Error('Not a Tidebound island');
      const s = new Sim(o.seed, progress),
        H = s.H;
      for (const k of ['people', 'villages', 'huts', 'grazers', 'foxes', 'boats', 'names', 'chron']) s[k] = [];

      // clear the new home island away and set the old one down in its place
      const mine = (x, z) =>
        Math.hypot(x - C, z - C) < 88 && s.isles.every(i => i.k === 'home' || Math.hypot(x - i.x, z - i.z) > i.r * 1.25);
      for (let z = 0; z < N; z++)
        for (let x = 0; x < N; x++) {
          const i = z * N + x,
            k =
              1 -
              smooth(
                50,
                61,
                Math.max(Math.abs(x - C), Math.abs(z - C)) +
                  1.6 * Math.sin(x * 0.23 + z * 0.09) +
                  1.6 * Math.sin(z * 0.19 - x * 0.07),
              );
          if (!k && !mine(x, z)) continue;
          const low = mine(x, z) ? Math.min(H[i], -2.3) : H[i];
          if (H[i] > low) {
            s.G[i] = s.W[i] = s.snow[i] = 0;
            s.sp[i] = 0;
          }
          H[i] = low;
          if (!k) continue;
          const j = (z - OFF) * M + x - OFF;
          H[i] = low + (Math.max(F.H[j], F.H[j] < -1.5 ? low : -99) - low) * k;
          for (const q of ['M', 'salt', 'snow', 'F', 'G', 'W', 'ash', 'Ta', 'crop']) s[q][i] = F[q][j];
          s.sp[i] = F.sp[j];
          s.field[i] = F.field[j];
          if (s.sp[i] === 4) s.sp[i] = 1;
        }
      for (let i = 0; i < N * N; i++) s.d[i] = Math.max(0, -H[i]);
      s.sl = 0;
      s.flood(0);
      for (let j = 0; j < M * M; j++) {
        const i = over(j);
        if (!F.seaMask[j] && !s.seaMask[i]) s.d[i] = F.d[j];
        if (s.seaMask[i]) {
          s.G[i] = s.W[i] = 0;
          s.sp[i] = s.field[i] = 0;
          s.salt[i] = 1;
        }
      }
      s.springs = (o.springs || []).map(over).concat(s.springs.filter(i => Math.hypot((i % N) - C, ((i / N) | 0) - C) > 70));

      // the bell in the home hills moves with its stones; anything left buried by the change goes
      const b = s.story.bells.find(q => q.where === 'home');
      let best = -1e9,
        bx = b.x,
        bz = b.z;
      for (let q = 0; q < 6000; q++) {
        const x = OFF + 8 + ((s.rnd() * 112) | 0),
          z = OFF + 8 + ((s.rnd() * 112) | 0),
          i = z * N + x,
          h = H[i];
        if (h < 6 || s.seaMask[i] || s.field[i] || s.d[i] > 0.1) continue;
        const v = -Math.abs(h - 8.8) - s.slope(i) * 4;
        if (v > best) {
          best = v;
          bx = x;
          bz = z;
        }
      }
      s.props = s.props.filter(p => {
        if (Math.hypot(p.x - b.x, p.z - b.z) < 3.6) {
          p.x += bx - b.x;
          p.z += bz - b.z;
          return true;
        }
        return !mine(p.x, p.z) || H[s.idx(p.x, p.z)] < -0.5;
      });
      b.x = bx;
      b.z = bz;

      // the people, and everything they have concluded so far
      s.t = o.t;
      const ids = new Map(),
        spot = q => q && { x: q.x + OFF, z: q.z + OFF, a: 0 };
      for (const v of o.villages) {
        const w = s.settle(v.x + OFF, v.z + OFF, null);
        ids.set(v.id, w);
        s.names = s.names.filter(n => n !== w.name);
        s.names.push(v.name);
        Object.assign(w, {
          name: v.name,
          food: v.food,
          wood: v.wood,
          hb: v.hb,
          faith: v.faith,
          born: v.born,
          floods: v.floods || 0,
          creed: { ...v.creed },
          cw: { ...(v.cw || {}) },
          shrine: spot(v.shrine),
          fields: (v.fields || []).map(over).filter(i => !s.seaMask[i]),
          isle: 'home',
          nextMove: s.t + 500,
        });
        (v.regard || []).forEach((q, i) => {
          w.regard[(((i / 16) | 0) + 8) * RG + (i % 16) + 8] = q;
        });
      }
      for (const h of o.huts) {
        const v = ids.get(h.v);
        if (v) s.addHut(h.x + OFF, h.z + OFF, v).hp = h.hp;
      }
      for (const p of o.people) {
        const v = ids.get(p.v);
        if (!v) continue;
        const q = s.addPerson(v, p.age, null);
        Object.assign(q, {
          name: p.name,
          hp: p.hp,
          hunger: p.hunger,
          faith: p.faith,
          hb: p.hb,
          x: p.x + OFF,
          z: p.z + OFF,
          kid: p.kid || null,
          tr: { ...q.tr, ...p.tr },
          mem: (p.mem || []).map(m => ({ ...m })),
        });
        for (const a of ACTS)
          if (p.b && p.b[a] !== undefined) {
            q.b[a] = p.b[a];
            if (p.why && p.why[a]) q.why[a] = p.why[a];
          }
      }
      const face = new Map(s.people.map(p => [p.name, p.face]));
      for (const p of s.people) {
        const f = p.kid && face.get(p.kid);
        if (f) p.face = f.map((v, i) => +Math.min(1, Math.max(0, v * 0.75 + p.face[i] * 0.25)).toFixed(2));
      }
      for (const v of s.villages) v.pop = s.people.filter(p => p.v === v.id).length;
      s.stockHerds();
      s.chron = (o.chron || []).slice(-160).map(e => ({ ...e, x: (e.x ?? M / 2) + OFF, z: (e.z ?? M / 2) + OFF, w: e.w || 1 }));
      Object.assign(s.stats, o.stats);
      s.over = null;

      // where the story stands
      const S = s.story,
        one = TB.CHAPTERS[1],
        n = Math.min(one.length, o.goal || 0);
      S.t0 = Math.round((o.grace || 0) * YEAR);
      s.begin();
      s.sway = o.sway ?? 60;
      S.done = one.slice(0, n).map(q => q.id);
      S.when = S.done.map((q, i) => (o.goalAt || [])[i] ?? s.t);
      S.step = n;
      if (o.over && s.people.length) {
        S.done = one.map(q => q.id);
        S.step = one.length;
        s.flags.spring1 = s.flags.spring2 = s.flags.g1 = s.flags.g0 = 1;
        s.log('The sea has been quiet for a while. Then, one morning, it starts to go out.', C, C, 3);
        s.open(2);
      }
      s.sl = s.seaLevel();
      s.flood(s.sl);
      s.coarse();
      s.activate();
      s.regions();
      s.dirtyH = 1;
      return s;
    };
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
