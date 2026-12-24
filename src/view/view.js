/* Tidebound view: the camera, and the order in which a frame is made. */
(function (g) {
  'use strict';
  const TB = g.TB,
    T = g.THREE,
    { N, clamp, smooth } = TB,
    { U } = TB.gl,
    C0 = (N - 1) / 2,
    TAU = Math.PI * 2;

  class View {
    constructor(canvas, tier, size) {
      const G = (this.gfx = new TB.Gfx(canvas, tier, size));
      this.canvas = canvas;
      const A = TB.A;
      this.air = [0, 1, 2].map(() => TB.gl.tex(new Uint8Array(A * A * 4), A, A, { flat: 1, clamp: 1 }));
      this.amix = new TB.gl.Blend(A, A, T.HalfFloatType, TB.gl.MIX);
      this.cam = new T.PerspectiveCamera(32, 1, 0.5, 2400);
      this.land = new TB.Land(G, G.scene, G.water);
      this.sky = new TB.Sky(G, G.scene, G.over);
      this.stage = new TB.Stage(G, G.scene, G.over, this.land, this.sky);
      G.casters();
      this.land.setMSAA(G.q.msaa > 0);
      this.look = { x: C0, z: C0, dist: 90, pitch: 0.62, yaw: 0.6 };
      this.want = { ...this.look };
      this.y = 2;
      this.shakeA = 0;
      this.t = 0;
      this.fly = null;
      this.tray = 0;
      this.v3 = new T.Vector3();
      this.ready = 0;
      this.lineOn = 0;
      this.focusV = new T.Vector3();
      this.lens = 0;
      this.bars = 0;
      this.season = 0;
      this.ash = 0;
      this.peer = 1;
      this.peerA = 0;
      this.todo = [];
      this.resize();
    }
    setTier(t, size) {
      this.gfx.setTier(t, size);
      this.land.setMSAA(this.gfx.q.msaa > 0);
    }
    /* Builds what another quality level draws with, so that changing to it does not hold up the picture. */
    prep(t) {
      const { gfx, land, sky } = this,
        q = TB.TIERS[t],
        soft = q.msaa > 0;
      return gfx.build(this.cam, [sky.cloudM[q.cloud], ...(soft === land.msaa ? [] : land.twins(soft))]);
    }
    warm() {
      const { gfx, land, sky } = this;
      return gfx.warm(this.cam, [land.bakeM, land.wmix.m, land.fmix.m, this.amix.m, sky.cloudM[gfx.q.cloud]]);
    }
    resize() {
      const c = this.canvas,
        w = c.clientWidth || innerWidth,
        h = c.clientHeight || innerHeight;
      this.w = w;
      this.h = h;
      this.gfx.resize(w, h, Math.min(g.devicePixelRatio || 1, 2));
      this.cam.aspect = w / h;
      this.cam.fov = w < h ? 46 : 32;
      this.cam.updateProjectionMatrix();
    }
    init(m) {
      this.stage.init(m);
      this.isInit = this.isNew = 1;
      this.todo.length = 0;
      this.snap = null;
      U.uLine.value = m.line;
    }

    /* ---------- camera ---------- */
    bound(o) {
      const m = N * 0.5 + 40;
      o.x = clamp(o.x, C0 - m, C0 + m);
      o.z = clamp(o.z, C0 - m, C0 + m);
      o.dist = clamp(o.dist, 7, 330);
      o.pitch = clamp(o.pitch, 0.16, 1.45);
      return o;
    }
    pan(dx, dy) {
      const k = this.want.dist * 0.00125 * (900 / this.h),
        s = Math.sin(this.want.yaw),
        c = Math.cos(this.want.yaw),
        y = dy / Math.max(0.45, Math.sin(this.want.pitch));
      this.want.x -= (dx * c + y * s) * k;
      this.want.z -= (-dx * s + y * c) * k;
      this.fly = null;
      this.bound(this.want);
    }
    turn(dx, dy) {
      this.want.yaw -= dx * 0.0052;
      this.want.pitch += dy * 0.004;
      this.fly = null;
      this.bound(this.want);
    }
    zoom(f, mx, my) {
      const w = this.want,
        d0 = w.dist;
      w.dist *= f;
      this.bound(w);
      if (mx !== undefined && f < 1) {
        const p = this.pick(mx, my);
        if (p) {
          const k = 1 - w.dist / d0;
          w.x += (p.x - w.x) * k;
          w.z += (p.z - w.z) * k;
        }
      }
      this.fly = null;
    }
    go(o, time = 1.6) {
      const a = { ...this.look },
        b = this.bound({ ...this.want, ...o });
      while (b.yaw - a.yaw > Math.PI) b.yaw -= TAU;
      while (b.yaw - a.yaw < -Math.PI) b.yaw += TAU;
      const far = Math.hypot(b.x - a.x, b.z - a.z);
      this.fly = { a, b, t: 0, T: time, lift: Math.min(0.8, far / 260) };
      this.want = { ...b };
      return time;
    }
    set(o) {
      Object.assign(this.want, o);
      this.bound(this.want);
      Object.assign(this.look, this.want);
      this.fly = null;
      this.y = this.ground(this.look.x, this.look.z);
    }
    ground(x, z) {
      return Math.max(this.land.hAt(x, z), U.uSea.value);
    }
    shake(a) {
      this.shakeA = Math.min(1.4, this.shakeA + a);
    }
    camera(dt) {
      const L = this.look,
        W = this.want,
        F = this.fly;
      if (F) {
        F.t += dt;
        const e = clamp(F.t / F.T, 0, 1),
          k = e * e * e * (e * (e * 6 - 15) + 10);
        for (const q of ['x', 'z', 'pitch', 'yaw']) L[q] = F.a[q] + (F.b[q] - F.a[q]) * k;
        L.dist =
          Math.exp(Math.log(F.a.dist) + (Math.log(F.b.dist) - Math.log(F.a.dist)) * k) * (1 + Math.sin(k * Math.PI) * F.lift);
        if (e >= 1) this.fly = null;
      } else {
        const k = 1 - Math.exp(-dt * 9);
        L.x += (W.x - L.x) * k;
        L.z += (W.z - L.z) * k;
        L.dist += (W.dist - L.dist) * k;
        L.pitch += (W.pitch - L.pitch) * k;
        let d = W.yaw - L.yaw;
        L.yaw += d * k;
      }
      if (this.follow) {
        const q = this.follow();
        if (q) {
          W.x += (q.x - W.x) * Math.min(1, dt * 4);
          W.z += (q.z - W.z) * Math.min(1, dt * 4);
        }
      }
      if (this.orbit) W.yaw += dt * this.orbit;
      const y = this.ground(L.x, L.z) + 0.4;
      this.y += (y - this.y) * (1 - Math.exp(-dt * 5));
      const c = this.cam,
        cp = Math.cos(L.pitch) * L.dist,
        sp = Math.sin(L.pitch) * L.dist;
      this.focusV.set(L.x, this.y, L.z);
      c.position.set(L.x + Math.sin(L.yaw) * cp, this.y + sp, L.z + Math.cos(L.yaw) * cp);
      const gy = this.ground(c.position.x, c.position.z) + 1.3;
      if (c.position.y < gy) c.position.y = gy;
      this.shakeA *= Math.exp(-dt * 2.6);
      if (this.shakeA > 0.004) {
        const s = this.shakeA * L.dist * 0.012,
          t = this.t * 31;
        c.position.x += Math.sin(t) * s;
        c.position.y += Math.sin(t * 1.3 + 1) * s;
        c.position.z += Math.cos(t * 0.9) * s;
      }
      c.lookAt(this.focusV);
      const o = this.tray,
        w = this.w,
        h = this.h;
      if (o || this.offX) c.setViewOffset(w, h, -(this.offX || 0), o, w, h);
      else c.clearViewOffset();
      c.updateMatrixWorld();
      this.gfx.aim(c);
      U.uCam.value.copy(c.position);
    }
    /* Where on the ground (or the sea) does this pixel point? */
    ray(mx, my) {
      const c = this.cam,
        v = this.v3
          .set((mx / this.w) * 2 - 1, 1 - (my / this.h) * 2, 0.5)
          .unproject(c)
          .sub(c.position)
          .normalize();
      return { o: c.position, d: v.clone() };
    }
    pick(mx, my) {
      const { o, d } = this.ray(mx, my),
        L = this.land,
        sea = U.uSea.value;
      let t = o.y > 32 && d.y < 0 ? (32 - o.y) / d.y : 0,
        p = t;
      const top = (x, z) => (x < 0 || z < 0 || x > N - 1 || z > N - 1 ? sea : Math.max(L.hAt(x, z), sea, L.wAt(x, z)));
      for (let k = 0; k < 420; k++) {
        const x = o.x + d.x * t,
          y = o.y + d.y * t,
          z = o.z + d.z * t,
          h = top(x, z);
        if (y <= h) {
          let a = p,
            b = t;
          for (let e = 0; e < 9; e++) {
            const m = (a + b) / 2;
            if (o.y + d.y * m <= top(o.x + d.x * m, o.z + d.z * m)) b = m;
            else a = m;
          }
          const X = o.x + d.x * b,
            Z = o.z + d.z * b;
          return X < 1 || Z < 1 || X > N - 2 || Z > N - 2
            ? { x: clamp(X, 1, N - 2), z: clamp(Z, 1, N - 2), y: sea, out: 1 }
            : { x: X, z: Z, y: top(X, Z) };
        }
        p = t;
        t += Math.max(0.12, (y - h) * 0.42);
        if (t > 1400) break;
      }
      return null;
    }
    project(x, y, z) {
      const v = this.v3.set(x, y, z).project(this.cam);
      return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, ok: v.z < 1 && v.z > -1 };
    }
    /* The living thing or building nearest to a point on the screen. */
    near(mx, my, r = 26) {
      let b = null,
        bd = 1e9;
      for (const q of this.stage.units) {
        const p = this.project(q.x, q.y, q.z);
        if (!p.ok) continue;
        const rad = clamp(((q.s * this.h) / this.look.dist) * 1.2, 9, 60),
          d = Math.hypot(p.x - mx, p.y - my) / Math.max(1, rad / r);
        const w = d * (q.k === 'p' ? 0.8 : q.k === 'b' || q.k === 'bell' ? 0.9 : 1);
        if (w < r && w < bd) {
          bd = w;
          b = q;
        }
      }
      return b;
    }
    unit(id, k) {
      return this.stage.units.find(q => q.id === id && (!k || q.k === k));
    }

    /* ---------- one frame ---------- */
    frame(dt, f) {
      if (!f || !this.isInit) return;
      const { a, b, k } = f;
      this.t += dt;
      U.uTime.value = (U.uTime.value + dt) % 3600;
      for (const s of a === b ? [b] : [a, b]) if (s !== this.sa && s !== this.sb) this.arrive(s);
      this.chores(dt * 70);
      this.sa = a;
      this.sb = b;
      const lerp = (p, q) => p + (q - p) * k;
      U.uSea.value = lerp(a.sl, b.sl);
      this.land.setWater(a, b, k);
      this.setAir(a, b, k);
      const wx = lerp(a.wx, b.wx),
        wz = lerp(a.wz, b.wz);
      U.uWind.value.set(wx || 0.05, wz || 0.02);
      const w = Math.hypot(wx, wz);
      U.uGust.value += (clamp(w * 0.55 + b.tempest * 0.75, 0.08, 1.3) - U.uGust.value) * Math.min(1, dt);
      const run = Math.max(0.25, Math.min(3, b.sp || 0));
      U.uDrift.value.x += wx * dt * run * 2.2;
      U.uDrift.value.y += wz * dt * run * 2.2;
      if (U.uDrift.value.length() > 4000) U.uDrift.value.set(0, 0);
      U.uSeason.value = this.season = b.yt;
      const day = lerp(a.day, b.day < a.day - 0.5 ? b.day + 1 : b.day) % 1;
      this.day = day;
      this.ash +=
        ((b.erupt && b.erupt[0] > 0 ? 0.5 : 0) + (b.erupt ? Math.min(0.5, b.erupt[1] || 0) : 0) - this.ash) *
        Math.min(1, dt * 0.3);
      this.stage.erupt = b.erupt;
      U.uLineOn.value += (this.lineOn - U.uLineOn.value) * Math.min(1, dt * 4);
      this.camera(dt);
      const L = this.look,
        cl = this.cloudNear(L.x, L.z);
      this.sky.light(this.dayLock ?? day, cl, this.ash, dt);
      const c = this.stage.cursor,
        lens = U.uLens.value;
      this.lens += ((c.on ? 1 : 0.35) - this.lens) * Math.min(1, dt * 3);
      const lx = c.on ? c.x : L.x,
        lz = c.on ? c.z : L.z;
      lens.set(
        lens.x + (lx - lens.x) * Math.min(1, dt * 7),
        this.y,
        lens.z + (lz - lens.z) * Math.min(1, dt * 7),
        (5 + L.dist * 0.16) * this.lens + 0.1,
      );
      this.peerA += (this.peer * (1 - smooth(36, 58, L.dist)) - this.peerA) * Math.min(1, dt * 3);
      U.uPeer.value.set(this.focusV.x, this.focusV.y + 0.6, this.focusV.z, this.peerA);
      this.stage.frame(dt, f, this.cam, this.focusV, L.dist);
      this.sky.frame(dt, b, this.focusV, L.dist, this.cam, b.spout, b.aurora);
      this.land.frame(this.cam, this.focusV, L.dist, this.gfx.q);
      this.gfx.shadows(this.focusV, Math.pow(1.25, Math.round(Math.log(clamp(L.dist * 0.92 + 9, 24, 190)) / Math.log(1.25))));
      this.gfx.render(this.cam, this.sky, this.cam.position.distanceTo(this.focusV), L.dist);
      this.frames = (this.frames || 0) + 1;
    }
    /* New data from the world. Taking it all in at once would hold up a frame, so it becomes chores. */
    arrive(s) {
      const { land, stage, todo } = this,
        add = (kind, work) => {
          if (todo.some(q => q.kind === kind)) this.chores(1e6);
          todo.push({ kind, work });
        };
      if (s.villages) land.yards(s.villages, s.huts, s.bells || []);
      if (s.H) add('heights', land.setH(s.H));
      if (s.g1) {
        add('ground', land.setGround(s));
        add('fires', stage.setGround(s));
      }
      if (s.H && this.isNew) {
        this.isNew = 0;
        this.chores(1e6);
      }
    }
    /* A little of the waiting work in every frame, for at most this many milliseconds. */
    chores(ms) {
      const q = this.todo,
        end = performance.now() + ms;
      while (q.length && performance.now() < end) if (q[0].work.next().done) q.shift();
    }
    setAir(a, b, k) {
      const t = this.air;
      const up = (q, d) => {
        q.image.data = d;
        q.needsUpdate = true;
      };
      if (this.aa !== a) {
        if (this.ab === a) {
          [t[0], t[1]] = [t[1], t[0]];
        } else up(t[0], a.air);
        this.aa = a;
        this.ab = null;
      }
      if (this.ab !== b) {
        up(t[1], b.air);
        up(t[2], b.wind);
        this.sky.setAir(b.air);
        this.ab = b;
        this.stage.windA = b.wind;
      }
      U.tAir.value = this.amix.run(this.gfx, t[0], t[1], k);
      U.tWind.value = t[2];
    }
    cloudNear(x, z) {
      const d = this.ab && this.ab.air,
        A = TB.A;
      if (!d || !d.length) return 0;
      let s = 0,
        n = 0;
      const X = clamp((x / 2) | 0, 10, A - 11),
        Z = clamp((z / 2) | 0, 10, A - 11);
      for (let j = -9; j <= 9; j += 3)
        for (let i = -9; i <= 9; i += 3) {
          s += d[((Z + j) * A + X + i) * 4];
          n++;
        }
      return clamp((s / n / 255) * 1.5, 0, 1);
    }
  }
  TB.View = View;
})(window);
