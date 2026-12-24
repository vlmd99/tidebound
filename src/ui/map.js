/* Tidebound interface: the small map, and the pictures of the island kept for the time-lapse at the end. */
(function (g) {
  'use strict';
  const TB = g.TB,
    { N, clamp } = TB,
    M = 128,
    S = N / M;

  /* Paint the island from above into a 128 by 128 image. */
  function paint(img, H, W, a, b, c, line) {
    const D = img.data;
    for (let z = 0, o = 0; z < M; z++)
      for (let x = 0; x < M; x++, o += 4) {
        const i = z * S * N + x * S,
          k = i * 4,
          h = H[i],
          w = W ? W[i] : 0,
          dep = w - h;
        let r, gr, bl;
        const e = H[Math.min(N * N - 1, i + S)] - H[Math.max(0, i - S * N)],
          sh = clamp(1 + e * -0.14, 0.62, 1.3);
        if (dep > 0.06) {
          const d = clamp(dep / 6, 0, 1);
          r = 74 - 62 * d;
          gr = 158 - 104 * d;
          bl = 160 - 66 * d;
          if (c[k + 0] < 90 && h > 0.4) {
            r = 70;
            gr = 140;
            bl = 170;
          }
        } else {
          const G = a[k] / 255,
            T = a[k + 1] / 255,
            sn = clamp(a[k + 3] / 130, 0, 1),
            sa = clamp((0.9 - (h - (line ? 0 : 0))) * 0.8, 0, 1);
          r = 164 - 74 * G;
          gr = 146 - 6 * G;
          bl = 100 - 48 * G;
          r += (206 - r) * sa * (1 - G * 0.6);
          gr += (184 - gr) * sa * (1 - G * 0.6);
          bl += (132 - bl) * sa * (1 - G * 0.6);
          const rk = clamp((h - 9) / 7, 0, 1);
          r += (128 - r) * rk;
          gr += (122 - gr) * rk;
          bl += (118 - bl) * rk;
          r += (44 - r) * T * 0.85;
          gr += (88 - gr) * T * 0.85;
          bl += (46 - bl) * T * 0.85;
          if (b[k + 2] > 40) {
            r = 206;
            gr = 172;
            bl = 78;
          }
          const as = (b[k + 1] / 255) * 0.7;
          r *= 1 - as;
          gr *= 1 - as;
          bl *= 1 - as;
          r = (r + (240 - r) * sn) * sh;
          gr = (gr + (245 - gr) * sn) * sh;
          bl = (bl + (250 - bl) * sn) * sh;
        }
        if (b[k] > 40) {
          r = 255;
          gr = 130;
          bl = 40;
        }
        if (c[k + 1] > 30) {
          r = 255;
          gr = 90;
          bl = 30;
        }
        D[o] = r;
        D[o + 1] = gr;
        D[o + 2] = bl;
        D[o + 3] = 255;
      }
    return img;
  }

  class MiniMap {
    constructor(canvas) {
      this.c = canvas;
      this.x = canvas.getContext('2d');
      this.b = document.createElement('canvas');
      this.b.width = this.b.height = M;
      this.bx = this.b.getContext('2d');
      this.img = this.bx.createImageData(M, M);
      this.t = 0;
      this.reel = [];
      this.gap = 90;
      this.next = 0;
      this.pulse = 0;
    }
    reset(reel) {
      this.reel = reel || [];
      this.gap = 90;
      this.next = this.reel.length ? this.reel[this.reel.length - 1].t + this.gap : 0;
      this.fresh = 0;
    }
    /* Called with the land as the view holds it. Keeps one small picture every so often. */
    land(L, t, line, pop, sl) {
      if (!L.g1 || !L.water1) return;
      paint(this.img, L.H, L.water1, L.g1, L.g2, L.g3, line);
      this.bx.putImageData(this.img, 0, 0);
      this.fresh = 1;
      if (t >= this.next) {
        const d = this.img.data,
          p = new Uint16Array(M * M);
        for (let i = 0; i < p.length; i++) p[i] = ((d[i * 4] >> 3) << 11) | ((d[i * 4 + 1] >> 2) << 5) | (d[i * 4 + 2] >> 3);
        this.reel.push({ t, pop, sl, p });
        this.next = t + this.gap;
        if (this.reel.length > 260) {
          this.reel = this.reel.filter((q, i) => i % 2 === 0);
          this.gap *= 2;
        }
      }
    }
    draw(dt, s) {
      this.pulse += dt;
      const c = this.c,
        x = this.x,
        r = Math.min(2, g.devicePixelRatio || 1),
        W = c.clientWidth;
      if (!W || !this.fresh) return;
      const P = Math.round(W * r);
      if (c.width !== P) c.width = c.height = P;
      x.imageSmoothingEnabled = true;
      x.drawImage(this.b, 0, 0, P, P);
      const k = P / N,
        dot = (px, pz, q, f, st) => {
          x.beginPath();
          x.arc(px * k, pz * k, q * r, 0, 7);
          x.fillStyle = f;
          x.fill();
          if (st) {
            x.lineWidth = 1.2 * r;
            x.strokeStyle = st;
            x.stroke();
          }
        };
      for (const v of s.villages)
        dot(v.x, v.z, 2.4 + Math.min(3, v.pop * 0.05), v.h > s.line + 0.2 ? '#ffd27a' : '#ff8a73', '#0c3438');
      for (const b of s.boats) dot(b[0], b[1], 1.5, '#fff', '#0c3438');
      for (const b of s.bells) {
        const [bx, bz] = b;
        x.save();
        x.translate(bx * k, bz * k);
        x.rotate(Math.PI / 4);
        x.fillStyle = b[2] === 'home' ? '#ffe9b0' : '#e0a94a';
        x.strokeStyle = '#3a2408';
        x.lineWidth = 1.2 * r;
        const q = 3 * r;
        x.fillRect(-q, -q, q * 2, q * 2);
        x.strokeRect(-q, -q, q * 2, q * 2);
        x.restore();
      }
      for (const m of s.marks) {
        const q = (this.pulse * 0.9) % 1;
        x.beginPath();
        x.arc(m.x * k, m.z * k, (3 + q * 9) * r, 0, 7);
        x.strokeStyle = m.c || '#fff';
        x.globalAlpha = 1 - q;
        x.lineWidth = 2 * r;
        x.stroke();
        x.globalAlpha = 1;
        dot(m.x, m.z, 2.6, m.c || '#fff', '#0c3438');
      }
      if (s.look) {
        const { x: lx, z: lz, yaw, dist } = s.look,
          q = dist * 0.52,
          a = [
            [-0.62, -1],
            [0.62, -1],
            [0.34, 0.62],
            [-0.34, 0.62],
          ].map(([i, j]) => [
            (lx + (i * Math.cos(yaw) + j * Math.sin(yaw)) * q) * k,
            (lz + (-i * Math.sin(yaw) + j * Math.cos(yaw)) * q) * k,
          ]);
        x.beginPath();
        a.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
        x.closePath();
        x.strokeStyle = '#fff';
        x.lineWidth = 1.5 * r;
        x.stroke();
      }
    }
  }
  /* Play the kept pictures back on a canvas. */
  function replay(canvas, reel, onFrame) {
    canvas.width = canvas.height = M;
    const x = canvas.getContext('2d'),
      img = x.createImageData(M, M);
    let i = 0,
      on = true;
    const show = k => {
      const p = reel[k].p,
        d = img.data;
      for (let q = 0, o = 0; q < p.length; q++, o += 4) {
        const v = p[q];
        d[o] = (v >> 11) * 8.2;
        d[o + 1] = ((v >> 5) & 63) * 4.05;
        d[o + 2] = (v & 31) * 8.2;
        d[o + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      onFrame && onFrame(reel[k], k / (reel.length - 1));
    };
    const tick = () => {
      if (!on || !canvas.isConnected) return;
      show(i);
      if (++i >= reel.length) {
        i = 0;
        setTimeout(tick, 1800);
      } else setTimeout(tick, 70);
    };
    if (reel.length > 1) tick();
    return {
      stop() {
        on = false;
      },
      seek(k) {
        on = false;
        show(clamp(Math.round(k * (reel.length - 1)), 0, reel.length - 1));
      },
    };
  }
  Object.assign(TB, { MiniMap, replay });
})(window);
