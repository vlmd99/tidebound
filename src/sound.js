/* Tidebound sound. Nothing is recorded: wind, surf, rain and fire are filtered noise, bells are struck partials, and slow chords drift
   underneath, chosen by the chapter and thinned out by the weather. */
(function (g) {
  'use strict';
  const TB = g.TB,
    clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
    hz = m => 440 * Math.pow(2, (m - 69) / 12),
    R = Math.random;
  /* One entry per mood: chords as MIDI notes, the scale that melodies pick from, seconds per chord, brightness. */
  const MOODS = {
    1: {
      ch: [
        [38, 50, 57, 62, 66],
        [43, 50, 59, 62, 69],
        [47, 54, 57, 62, 66],
        [45, 52, 57, 62, 64],
        [40, 55, 59, 62, 66],
        [43, 50, 57, 59, 66],
      ],
      sc: [62, 64, 66, 69, 71, 74, 76, 78, 81],
      len: 11,
      br: 900,
      mel: 1,
    },
    2: {
      ch: [
        [40, 52, 59, 62, 66],
        [36, 52, 55, 59, 66],
        [45, 52, 59, 60, 64],
        [47, 54, 57, 62, 64],
        [38, 50, 57, 64, 66],
      ],
      sc: [64, 66, 67, 71, 74, 76, 78, 83],
      len: 14,
      br: 620,
      mel: 0.7,
    },
    3: {
      ch: [
        [36, 48, 55, 56, 63],
        [37, 49, 53, 60, 63],
        [41, 48, 53, 56, 63],
        [43, 50, 53, 56, 60],
        [36, 48, 51, 55, 62],
      ],
      sc: [60, 61, 63, 67, 68, 72, 75, 79],
      len: 10,
      br: 520,
      mel: 0.55,
    },
    4: {
      ch: [
        [38, 50, 57, 62, 66],
        [42, 50, 57, 61, 69],
        [43, 50, 59, 62, 66],
        [45, 52, 57, 61, 64],
        [38, 54, 57, 62, 69],
      ],
      sc: [62, 66, 69, 71, 74, 78, 81, 86],
      len: 10,
      br: 1300,
      mel: 1.3,
    },
    5: {
      ch: [
        [33, 45, 52, 57, 59],
        [29, 41, 48, 57, 64],
        [38, 45, 50, 53, 60],
      ],
      sc: [57, 60, 64, 69, 71],
      len: 16,
      br: 380,
      mel: 0.35,
    },
  };
  const BELLS = [146.8, 164.8, 196, 220, 261.6],
    PART = [
      [0.5, 0.55, 7],
      [1, 1, 5.5],
      [1.183, 0.55, 4],
      [1.506, 0.4, 3],
      [2, 0.6, 2.6],
      [2.514, 0.28, 1.8],
      [2.662, 0.2, 1.5],
      [3.011, 0.22, 1.2],
      [4.166, 0.16, 0.8],
      [5.43, 0.1, 0.5],
    ];

  class Sound {
    constructor() {
      this.vol = 0.8;
      this.mus = 1;
      this.md = 1;
      this.n = 0;
      this.w = {};
    }
    get now() {
      return this.c.currentTime;
    }
    start(set) {
      if (set) {
        this.vol = set.vol;
        this.mus = set.music;
      }
      if (this.c) {
        if (this.c.state === 'suspended') this.c.resume().catch(() => {});
        return;
      }
      const K = g.AudioContext || g.webkitAudioContext;
      if (!K) return;
      let c;
      try {
        c = this.c = new K();
      } catch (e) {
        return;
      }
      const G = v => {
        const q = c.createGain();
        q.gain.value = v;
        return q;
      };
      this.out = G(this.vol * 0.9);
      const cp = c.createDynamicsCompressor();
      cp.threshold.value = -14;
      cp.ratio.value = 5;
      cp.release.value = 0.3;
      const top = c.createWaveShaper(),
        cv = new Float32Array(1025);
      for (let i = 0; i < 1025; i++) {
        const x = i / 512 - 1,
          m = Math.abs(x);
        cv[i] = Math.sign(x) * (m < 0.7 ? m : 0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28));
      }
      top.curve = cv;
      this.out.connect(cp);
      cp.connect(top);
      top.connect(c.destination); // the last stage rounds off peaks instead of clipping them
      const sr = c.sampleRate,
        buf = (s, fn, ch = 1) => {
          const b = c.createBuffer(ch, Math.floor(sr * s), sr);
          for (let k = 0; k < ch; k++) fn(b.getChannelData(k));
          return b;
        };
      this.white = buf(4, d => {
        for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
      });
      this.brown = buf(5, d => {
        let y = 0;
        for (let i = 0; i < d.length; i++) {
          y = y * 0.985 + (R() * 2 - 1) * 0.12;
          d[i] = y;
        }
        const f = (sr * 0.2) | 0;
        for (let i = 0; i < f; i++) {
          const k = i / f;
          d[i] = d[i] * k + d[d.length - f + i] * (1 - k);
        }
      });
      this.verb = c.createConvolver();
      this.verb.buffer = buf(
        3.4,
        d => {
          let y = 0;
          for (let i = 0; i < d.length; i++) {
            const t = i / d.length;
            y += (R() * 2 - 1 - y) * (0.75 - t * 0.6);
            d[i] = y * Math.pow(1 - t, 2.6) * (i < sr * 0.012 ? 0 : 1);
          }
        },
        2,
      );
      this.wet = G(0.55);
      this.wet.connect(this.verb);
      this.verb.connect(this.out);
      this.music = G(this.mus * 0.8);
      this.music.connect(this.out);
      const send = G(0.6);
      this.music.connect(send);
      send.connect(this.wet);
      const bed = (b, type, f, q, pan = 0) => {
        const s = c.createBufferSource(),
          l = c.createBiquadFilter(),
          v = G(0),
          p = c.createStereoPanner ? c.createStereoPanner() : G(1);
        s.buffer = b;
        s.loop = true;
        l.type = type;
        l.frequency.value = f;
        l.Q.value = q;
        if (p.pan) p.pan.value = pan;
        s.connect(l);
        l.connect(v);
        v.connect(p);
        p.connect(this.out);
        s.start(0, R() * 3);
        return { l, g: v };
      };
      this.surfA = bed(this.brown, 'lowpass', 520, 0.4, -0.35);
      this.surfB = bed(this.white, 'bandpass', 900, 0.35, 0.4);
      this.windA = bed(this.white, 'bandpass', 380, 1.8, -0.2);
      this.windB = bed(this.white, 'bandpass', 760, 3.5, 0.35);
      this.rainA = bed(this.white, 'highpass', 2400, 0.3);
      this.rainB = bed(this.white, 'bandpass', 640, 0.5, 0.1);
      this.fireA = bed(this.brown, 'bandpass', 420, 0.7);
      this.low = bed(this.brown, 'lowpass', 90, 0.8);
      const cr = (this.crick = G(0));
      cr.connect(this.out);
      for (const [f, r, p] of [
        [4300, 13.5, -0.6],
        [4720, 15.2, 0.55],
        [3950, 11.8, 0.1],
      ]) {
        const o = c.createOscillator(),
          a = G(0.5),
          m = c.createOscillator(),
          d = G(0.5),
          e = G(0),
          s = c.createOscillator(),
          sg = G(0.5),
          pn = c.createStereoPanner ? c.createStereoPanner() : G(1);
        o.frequency.value = f;
        m.type = 'square';
        m.frequency.value = r;
        m.connect(d);
        d.connect(a.gain);
        s.type = 'square';
        s.frequency.value = 0.55 + R() * 0.3;
        s.connect(sg);
        sg.connect(e.gain);
        e.gain.value = 0.5;
        if (pn.pan) pn.pan.value = p;
        o.connect(a);
        a.connect(e);
        e.connect(pn);
        pn.connect(cr);
        o.start();
        m.start();
        s.start();
      }
      const dr = (this.drone = G(0));
      dr.connect(this.out);
      dr.connect(this.wet);
      for (const [f, v] of [
        [41.2, 0.6],
        [61.9, 0.3],
        [82.1, 0.16],
      ]) {
        const o = c.createOscillator(),
          a = G(v),
          l = c.createOscillator(),
          lg = G(f * 0.012);
        o.type = 'triangle';
        o.frequency.value = f;
        l.frequency.value = 0.07 + R() * 0.06;
        l.connect(lg);
        lg.connect(o.frequency);
        o.connect(a);
        a.connect(dr);
        o.start();
        l.start();
      }
      this.nextC = this.now + 0.3;
      this.nextN = this.now + 4;
      this.ci = 0;
    }
    level(s) {
      this.vol = s.vol;
      this.mus = s.music;
      if (!this.c) return;
      this.out.gain.setTargetAtTime(s.vol * 0.9, this.now, 0.08);
      this.music.gain.setTargetAtTime(s.music * 0.8, this.now, 0.5);
    }
    mood(n) {
      if (n === this.md) return;
      this.md = MOODS[n] ? n : 1;
      this.ci = 0;
      if (this.c) this.nextC = Math.min(this.nextC, this.now + 1.2);
    }
    set(b, v, t = 0.5) {
      b.g.gain.setTargetAtTime(v, this.now, t);
    }

    /* Called a few times a second with what the weather is like where the camera is looking. */
    update(w) {
      if (!this.c || this.c.state !== 'running') return;
      const t = this.now,
        s = 0.5 + 0.5 * Math.sin(t * 0.62) * Math.sin(t * 0.23 + 1),
        wind = clamp(w.wind, 0, 2);
      this.set(this.surfA, (0.1 + 0.16 * s) * w.sea + w.tempest * 0.13, 0.7);
      this.set(this.surfB, (0.004 + 0.026 * s * s) * w.sea + w.tempest * 0.03, 0.5);
      this.surfB.l.frequency.setTargetAtTime(600 + s * 900, t, 0.5);
      this.set(this.windA, 0.006 + wind * 0.06);
      this.set(this.windB, Math.max(0, wind - 0.35) * 0.035);
      this.windA.l.frequency.setTargetAtTime(280 + wind * 260 + Math.sin(t * 0.8) * 80, t, 0.6);
      this.windB.l.frequency.setTargetAtTime(620 + wind * 380 + Math.sin(t * 1.3) * 160, t, 0.5);
      this.set(this.rainA, w.rain * 0.05);
      this.set(this.rainB, w.rain * 0.055);
      this.set(this.fireA, w.fire * 0.5);
      this.set(this.low, w.tempest * 0.3, 1.5);
      this.crick.gain.setTargetAtTime(
        w.night * clamp(1 - w.rain * 4 - wind * 0.7, 0, 1) * clamp(1.3 - w.sea, 0.3, 1) * 0.007,
        t,
        2,
      );
      this.drone.gain.setTargetAtTime(w.deep * 0.2 + w.tempest * 0.05, t, 1.5);
      if (w.fire > 0.02 && R() < w.fire * 3)
        this.noise({ b: this.white, f: 1200 + R() * 2600, q: 4, v: 0.05, a: 0.001, d: 0.03 + R() * 0.05 });
      if (t > this.nextC) {
        const M = MOODS[this.md],
          C = M.ch[this.ci++ % M.ch.length],
          L = M.len * (0.9 + R() * 0.3);
        this.nextC = t + L;
        if (this.mus) this.pad(C, L, M.br * (1 - w.night * 0.3), 0.064 * (1 - Math.min(0.45, w.rain * 0.45)));
      }
      if (t > this.nextN) {
        const M = MOODS[this.md];
        this.nextN = t + (3 + R() * 7) / M.mel;
        if (this.mus && R() < 1.05 - w.tempest * 0.6) {
          const n = 1 + ((R() * 3.4) | 0),
            i = (R() * (M.sc.length - 3)) | 0;
          for (let k = 0; k < n; k++)
            this.key(
              hz(M.sc[clamp(i + ((R() * 4 - 1) | 0) + k, 0, M.sc.length - 1)]),
              0.042 * (1 - k * 0.15),
              k * (0.32 + R() * 0.12),
            );
        }
      }
    }

    /* ---------- instruments ---------- */
    env(v, a, d, at = 0) {
      const q = this.c.createGain(),
        t = this.now + at;
      q.gain.setValueAtTime(0, t);
      q.gain.linearRampToValueAtTime(v, t + a);
      q.gain.exponentialRampToValueAtTime(0.0002, t + a + d);
      return q;
    }
    osc(type, f, dest, at, dur, det = 0) {
      const o = this.c.createOscillator(),
        t = this.now + at;
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      o.detune.value = det;
      o.connect(dest);
      o.start(t);
      o.stop(t + dur);
      this.n++;
      o.onended = () => {
        this.n--;
        o.disconnect();
      };
      return o;
    }
    noise({ b, type = 'bandpass', f, f2, q = 1, v, a = 0.01, d = 0.4, at = 0, wet = 0 }) {
      if (!this.c || this.n > 90) return;
      const s = this.c.createBufferSource(),
        l = this.c.createBiquadFilter(),
        e = this.env(v, a, d, at),
        t = this.now + at;
      s.buffer = b;
      s.loop = true;
      l.type = type;
      l.Q.value = q;
      l.frequency.setValueAtTime(f, t);
      if (f2) l.frequency.exponentialRampToValueAtTime(f2, t + a + d);
      s.connect(l);
      l.connect(e);
      e.connect(this.out);
      if (wet) {
        const w = this.c.createGain();
        w.gain.value = wet;
        e.connect(w);
        w.connect(this.wet);
      }
      s.start(t, R() * 3);
      s.stop(t + a + d + 0.05);
      this.n++;
      s.onended = () => {
        this.n--;
        e.disconnect();
      };
    }
    pad(C, L, br, v) {
      const c = this.c,
        t = this.now,
        l = c.createBiquadFilter(),
        e = c.createGain();
      l.type = 'lowpass';
      l.Q.value = 0.4;
      l.frequency.setValueAtTime(br * 0.4, t);
      l.frequency.linearRampToValueAtTime(br, t + L * 0.5);
      l.frequency.linearRampToValueAtTime(br * 0.45, t + L * 1.35);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(v, t + L * 0.38);
      e.gain.linearRampToValueAtTime(v * 0.8, t + L * 0.85);
      e.gain.linearRampToValueAtTime(0, t + L * 1.4);
      l.connect(e);
      e.connect(this.music);
      C.forEach((m, i) => {
        const q = c.createGain();
        q.gain.value = i ? 0.5 : 0.8;
        q.connect(l);
        this.osc(i ? 'sawtooth' : 'triangle', hz(m), q, 0, L * 1.42, -6);
        this.osc(i ? 'sawtooth' : 'sine', hz(m), q, 0, L * 1.42, 7);
      });
    }
    key(f, v, at = 0) {
      if (!this.c || this.n > 90) return;
      const e = this.env(v, 0.006, 2.8, at),
        q = this.env(v * 0.5, 0.003, 0.5, at);
      this.osc('sine', f, e, at, 3);
      this.osc('sine', f * 2.001, e, at, 3, 4);
      this.osc('triangle', f * 4.02, q, at, 0.6);
      e.connect(this.music);
      q.connect(this.music);
    }
    pluck(f, v = 0.08, at = 0, d = 1.6) {
      if (!this.c || this.n > 90) return;
      const e = this.env(v, 0.01, d, at);
      this.osc('sine', f, e, at, d + 0.1);
      const q = this.c.createGain();
      q.gain.value = 0.2;
      q.connect(e);
      this.osc('triangle', f * 2.003, q, at, d + 0.1);
      e.connect(this.out);
      e.connect(this.wet);
    }
    bell(i, v = 0.4) {
      if (!this.c) return;
      const f = BELLS[i % 5];
      for (const [r, a, d] of PART) {
        const e = this.env(v * a * 0.3, 0.003, d);
        this.osc('sine', f * r, e, 0, d + 0.1);
        this.osc('sine', f * r * 1.0016, e, 0, d + 0.1);
        e.connect(this.out);
        e.connect(this.wet);
      }
      this.noise({ b: this.white, f: 2600, q: 1.2, v: v * 0.1, a: 0.001, d: 0.06, wet: 0.5 });
    }

    /* ---------- events ---------- */
    tick() {
      this.noise({ b: this.white, f: 2100, q: 5, v: 0.05, a: 0.001, d: 0.035 });
    }
    good() {
      [392, 493.9, 587.3, 784].forEach((f, i) => this.pluck(f, 0.05, i * 0.085, 1.8));
    }
    dull() {
      this.pluck(130.8, 0.08, 0, 0.5);
      this.pluck(123.5, 0.06, 0.1, 0.6);
    }
    creed() {
      [293.7, 440, 587.3, 740].forEach(f => this.pluck(f, 0.04, 0, 3.6));
    }
    shine() {
      [1174.7, 1480, 1760, 2349].forEach((f, i) => this.pluck(f, 0.02, i * 0.055, 2.4));
    }
    fanfare() {
      [
        [293.7, 0],
        [370, 0.13],
        [440, 0.26],
        [587.3, 0.42],
        [740, 0.42],
        [880, 0.42],
      ].forEach(([f, t]) => this.pluck(f, 0.055, t, 3));
    }
    sea() {
      this.noise({ b: this.white, type: 'lowpass', f: 300, f2: 1500, q: 0.5, v: 0.06, a: 0.5, d: 1.2, wet: 0.4 });
    }
    crack(n = 1) {
      for (let k = 0; k < 4; k++)
        this.noise({
          b: this.white,
          f: 500 + R() * 1400,
          q: 3,
          v: 0.16 * n,
          a: 0.001,
          d: 0.07,
          at: k * 0.06 + R() * 0.05,
          wet: 0.3,
        });
    }
    thunder(n = 1) {
      const at = (1 - n) * 1.1,
        f = 500 + n * 2600;
      if (n > 0.4)
        this.noise({ b: this.white, type: 'highpass', f: 1400, q: 0.5, v: 0.3 * n * n, a: 0.001, d: 0.16, at, wet: 0.5 });
      this.noise({ b: this.brown, type: 'lowpass', f, f2: 70, q: 0.4, v: 0.3 + n * 0.85, a: 0.012, d: 2.4, at, wet: 0.7 });
      this.noise({
        b: this.brown,
        type: 'lowpass',
        f: 240,
        f2: 50,
        q: 0.6,
        v: 0.28 + n * 0.3,
        a: 0.5,
        d: 3.6,
        at: at + 0.35,
        wet: 0.6,
      });
    }
    rumble(n = 1) {
      this.noise({ b: this.brown, type: 'lowpass', f: 130, f2: 45, q: 1, v: n * 1.3, a: 0.4, d: 3.4, wet: 0.3 });
    }
    wave(n = 1) {
      this.noise({ b: this.brown, type: 'lowpass', f: 160, f2: 1200, q: 0.3, v: n * 0.7, a: 1.5, d: 3, wet: 0.4 });
      this.noise({ b: this.white, f: 700, f2: 2100, q: 0.4, v: n * 0.14, a: 1.8, d: 3.2, wet: 0.3 });
    }
    wind2(n = 1) {
      this.noise({ b: this.white, f: 240, f2: 1000, q: 2.4, v: n * 0.22, a: 1.6, d: 2.6, wet: 0.4 });
    }
    song() {
      if (!this.c) return;
      [
        [329.6, 0, 2.6],
        [311.1, 2, 2.2],
        [246.9, 3.7, 4],
      ].forEach(([f, at, d]) => {
        for (const [r, v] of [
          [1, 0.05],
          [1.5, 0.018],
          [2.01, 0.012],
        ]) {
          const e = this.c.createGain(),
            t = this.now + at;
          e.gain.setValueAtTime(0, t);
          e.gain.linearRampToValueAtTime(v, t + d * 0.4);
          e.gain.linearRampToValueAtTime(0, t + d);
          const o = this.osc('sine', f * r, e, at, d + 0.1),
            l = this.osc(
              'sine',
              4.6,
              (() => {
                const q = this.c.createGain();
                q.gain.value = f * 0.008;
                q.connect(o.frequency);
                return q;
              })(),
              at,
              d + 0.1,
            );
          o.frequency.linearRampToValueAtTime(f * r * 0.985, t + d);
          void l;
          e.connect(this.out);
          e.connect(this.wet);
        }
      });
    }
    deep() {
      if (!this.c) return;
      const e = this.env(0.5, 1.4, 4.2),
        l = this.c.createBiquadFilter(),
        t = this.now;
      l.type = 'lowpass';
      l.frequency.setValueAtTime(90, t);
      l.frequency.linearRampToValueAtTime(340, t + 1.8);
      l.frequency.linearRampToValueAtTime(70, t + 5.4);
      l.Q.value = 3;
      l.connect(e);
      for (const [f, d] of [
        [36.7, 0],
        [36.7, 11],
        [55.2, -7],
      ]) {
        const o = this.osc('sawtooth', f, l, 0, 5.8, d);
        o.frequency.linearRampToValueAtTime(f * 1.18, t + 2);
        o.frequency.linearRampToValueAtTime(f * 0.8, t + 5.6);
      }
      e.connect(this.out);
      e.connect(this.wet);
      this.rumble(0.6);
    }
    voice(read) {
      if (!this.c || this.n > 70) return;
      const n = read ? 5 : 3,
        f0 = read ? 196 : 233;
      for (let k = 0; k < n; k++) {
        const at = k * (0.15 + R() * 0.05),
          e = this.env(0.05, 0.03, 0.17, at),
          l = this.c.createBiquadFilter(),
          f = f0 * Math.pow(2, ([0, 3, 5, 2, -2][k % 5] / 12) * (0.8 + R() * 0.3));
        l.type = 'bandpass';
        l.Q.value = 5;
        l.frequency.value = [620, 980, 480, 760, 540][k % 5];
        this.osc('sawtooth', f, l, at, 0.24);
        l.connect(e);
        e.connect(this.out);
        e.connect(this.wet);
      }
    }
  }
  TB.Sound = Sound;
})(window);
