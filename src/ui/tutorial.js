/* Tidebound interface: the tutorial, one idea at a time. Each step waits for the player, and the story's clock stands still until it ends.
   A step may have: text, btn (a control to pulse), at (a place in the world to point to), run (let time pass),
   tools / show (what is visible so far), enter, tick (returns 0..1 progress; 1 finishes it) or next (a button label). */
(function (g) {
  'use strict';
  const TB = g.TB,
    { clamp, DOING, N } = TB,
    $ = q => document.querySelector(q);
  class Tutorial {
    constructor(G) {
      this.G = G;
      this.i = -1;
      this.held = 0;
      this.wait = 0;
      this.steps = this.script();
      document.body.classList.add('learn');
      G.cmd('grace', 1);
      G.setTool('look');
      G.select(null);
      this.go(0);
    }
    get v() {
      return this.G.S.villages[0];
    }
    script() {
      const G = this.G,
        S = G.S,
        V = () => this.v,
        vAt = () => V() && [V().x, V().z, 2.4],
        cloud = () => {
          const a = G.airAt(V().x, V().z);
          return a ? (a[0] / 255) * 1.8 : 0;
        },
        some = () => {
          let b = null,
            bs = -1e9;
          for (const u of G.view.stage.units) {
            if (u.k !== 'p') continue;
            const q = G.view.project(u.x, u.y, u.z);
            let s = q.y - Math.abs(q.x - G.view.w / 2) * 0.6 - (q.y > G.view.h * 0.8 ? 900 : 0);
            for (const h of G.view.stage.hut) {
              const a = G.view.project(h[1], G.view.ground(h[1], h[2]) + 0.7, h[2]);
              if (a.y > q.y - 12 && Math.hypot(a.x - q.x, a.y - q.y) < G.view.h * 0.11) s -= 400;
            }
            if (q.ok && s > bs) {
              bs = s;
              b = u;
            }
          }
          return b;
        }; // whoever stands nearest the camera, so no roof is in the way
      let pan = 0,
        zoom = 0,
        last = null,
        p0 = null,
        base = 0;
      const touch = matchMedia('(hover:none)').matches;
      const who = () => {
        const p = S.sel && S.sel.k === 'p' ? S.sel : null;
        return p;
      };
      return [
        {
          text: () => `This is your island. <b>Drag</b> to move around it, and <b>${touch ? 'pinch' : 'scroll'}</b> to zoom.`,
          tools: ['look'],
          run: 1,
          bar: 1,
          enter: () => {
            const q = G.info.isles[0];
            G.view.go(
              {
                x: (V().x * 2 + q.x) / 3,
                z: (V().z * 2 + q.z) / 3,
                dist: 74,
                pitch: 0.52,
                yaw: Math.atan2(V().x - q.x, V().z - q.z) - 0.5,
              },
              G.still ? 0.01 : 2.2,
            );
          },
          tick: () => {
            const w = G.view.want;
            if (G.view.fly) {
              last = null;
              return 0;
            }
            if (last) {
              pan += Math.hypot(w.x - last.x, w.z - last.z);
              zoom += Math.abs(Math.log(w.dist / last.dist));
            }
            last = { ...w };
            return Math.min(1, pan / 16) * 0.5 + Math.min(1, zoom / 0.3) * 0.5;
          },
          ok: "That's it.",
        },
        {
          text: () => 'These are your people. <b>Tap one of them.</b>',
          run: 1,
          enter: () => {
            G.fly(V().x, V().z, 24);
            p0 = null;
          },
          at: () => {
            if (G.view.fly) return null;
            if (!p0 || !G.view.unit(p0.id, 'p')) p0 = some();
            const r = p0 && G.view.unit(p0.id, 'p');
            return r ? [r.x, r.z, 1.1] : vAt();
          },
          tick: () => {
            const s = S.sel;
            if (s && s.k === 'p') {
              this.pid = s.id;
              return 1;
            }
            return 0;
          },
          ok: 'Good.',
        },
        {
          text: () =>
            "Here is everything this person thinks. They have no beliefs yet, because nothing has happened to them. <b>You can't talk to them. You can only change the weather.</b>",
          next: 'Next',
        },
        {
          text: () => `${TB.esc(V().name)} is asking for rain. <b>Pick Rain.</b>`,
          tools: ['look', 'rain'],
          btn: '[data-t=rain]',
          enter: () => {
            G.select(null);
            G.fly(V().x, V().z, 40);
            G.cmd('pray');
          },
          tick: () => (G.tool === 'rain' ? 1 : 0),
          ok: '',
        },
        {
          text: () => '<b>Press and hold on the village</b> until the rain reaches the ground.',
          btn: () => (G.tool === 'rain' ? null : '[data-t=rain]'),
          at: vAt,
          run: 1,
          bar: 1,
          show: ['sway'],
          enter: () => {
            this.held = 0;
            base = S.stats.answered || 0;
            this.again = 0;
          },
          tick: () => {
            const got = (S.stats.answered || 0) > 0;
            if (!V().prayer && !got && (this.again += 1) > 120) {
              this.again = 0;
              G.cmd('pray');
            }
            return got && this.held >= 20 ? 1 : Math.min(0.95, this.held / 28);
          },
          ok: 'They asked, and it rained.',
        },
        {
          text: () => {
            const p = who(),
              m = p && p.mem[p.mem.length - 1];
            return `${p ? TB.esc(p.name) : 'Someone'} saw the rain come${m && m.a ? ' while ' + (DOING[m.a] || 'exploring') : ''}, and now believes <b>the two are linked</b>. That is how everyone here learns.`;
          },
          enter: () => {
            G.setTool('look');
            G.select('p' + this.pid);
          },
          live: 1,
          next: 'Next',
        },
        {
          text: () =>
            `Now the danger. In eight years the sea will rise to <b>the red line</b>, and ${TB.esc(V().name)} is below it. <b>Everything washed in red will be under water.</b> Tap the gauge on the left whenever you want to see this again.`,
          show: ['staff', 'map'],
          enter: () => {
            G.select(null);
            G.view.lineOn = 1;
            G.view.go({ x: G.info.isles[0].x, z: G.info.isles[0].z, dist: 125, pitch: 0.5 }, 2);
          },
          next: 'Next',
        },
        {
          text: () =>
            "They won't leave on their own. A thunderstorm will make them afraid of the shore. <b>Hold Rain over the village</b> until the cloud is full.",
          btn: () => (G.tool === 'rain' ? null : '[data-t=rain]'),
          at: vAt,
          run: 1,
          bar: 1,
          enter: () => {
            G.view.lineOn = 0;
            G.fly(V().x, V().z, 52);
            this.held = 0;
          },
          tick: () => clamp(Math.min(cloud() / 1.05, this.held / 18), 0, 1),
          ok: 'The cloud is full.',
        },
        {
          text: () => '<b>Pick Warm</b> and hold it under the cloud. Rising heat turns rain into lightning.',
          tools: ['look', 'rain', 'warm'],
          btn: () => (G.tool === 'warm' ? null : '[data-t=warm]'),
          at: vAt,
          run: 1,
          bar: 1,
          enter: () => {
            G.cmd('grace', 2);
            this.held = 0;
            this.bolt = 0;
            this.kept = 0;
          },
          tick: () => {
            if (this.held > 34 && !this.bolt) {
              G.cmd('strike', V().x + 3, V().z + 2);
              this.held = 0;
            }
            if (!this.held && (this.kept += 1) % 30 === 0) G.cmd('cloud', V().x, V().z, 1.1);
            if (this.bolt) G.cmd('fear', 0.2);
            return this.bolt ? 1 : Math.min(0.95, this.held / 36);
          },
          ok: 'Lightning.',
        },
        {
          text: () =>
            'Look at <b>Where it is safe to live</b>. It has moved toward high ground. Enough fear and they will leave the shore. But fear costs trust, so answer their prayers too.',
          enter: () => {
            G.setTool('look');
            G.select('p' + this.pid);
            this.scroll = 1;
          },
          live: 1,
          next: 'Next',
        },
        {
          text: () =>
            'Your goal is always shown <b>at the top</b>, and finishing one gives you a new power. Speed up time when things are quiet. The eight years start now.',
          show: ['goals', 'top', 'clock', 'rail'],
          enter: () => {
            G.select(null);
            G.fly(V().x, V().z, 60);
          },
          next: 'Begin year one',
        },
      ];
    }
    get step() {
      return this.steps[this.i];
    }
    go(i) {
      this.i = i;
      const s = this.step;
      if (!s) return this.end();
      this.done = false;
      for (const t of s.show || []) document.body.classList.add('show-' + t);
      if (s.tools) this.tools = s.tools;
      if (s.enter) s.enter();
      const el = $('#lesson');
      el.hidden = false;
      this.html = '';
      this.write(s.text());
      $('#lesson .next').hidden = !s.next;
      $('#lesson .next').textContent = s.next || '';
      $('#lesson .prog').hidden = !s.bar;
      el.classList.toggle('low', i === this.steps.length - 1);
      $('#lesson .n').textContent = `Step ${i + 1} of ${this.steps.length}`;
      $('#lesson .skip').hidden = false;
      el.classList.remove('ok');
      this.bar(0);
      document.querySelectorAll('#tools button').forEach(b => {
        b.hidden = !this.tools.includes(b.dataset.t);
      });
    }
    write(h) {
      if (h !== this.html) $('#lesson p').innerHTML = this.html = h;
    }
    bar(v) {
      $('#lesson .prog i').style.transform = `scaleX(${v})`;
    }
    next() {
      if (this.step && this.step.next) this.go(this.i + 1);
    }
    get runs() {
      return !!this.step && !!this.step.run && !this.done;
    }
    event(e) {
      if (e.k === 'bolt') this.bolt = 1;
    }
    update(dt) {
      // called every frame
      const s = this.step,
        G = this.G;
      if (!s) return;
      if (!this.v) return this.end();
      if ((this.sw = (this.sw || 0) + dt) > 0.5) {
        this.sw = 0;
        G.cmd('sway', 45);
      }
      const h = G.hold;
      if (h && this.runs && h.tool === (this.i === 8 ? 'warm' : 'rain') && Math.hypot(h.x - this.v.x, h.z - this.v.z) < 11)
        this.held += dt * 10;
      if (s.live) {
        this.write(s.text());
        if (this.scroll) {
          const t = [...document.querySelectorAll('#panel h4')].find(q => /safe to live/.test(q.textContent));
          if (t) {
            $('#panel').scrollTop = t.offsetTop - $('#panel').offsetTop - 40;
            this.scroll = 0;
          }
        }
      }
      if (s.tick && !this.done) {
        const v = s.tick();
        this.bar(v);
        if (v >= 1) {
          this.done = true;
          this.wait = s.ok ? 1.7 : 0.15;
          if (s.ok) {
            this.write(s.ok);
            $('#lesson').classList.add('ok');
            G.snd.good();
          }
        }
      } else if (this.done && (this.wait -= dt) < 0) return this.go(this.i + 1);
      const b = this.done ? null : typeof s.btn === 'function' ? s.btn() : s.btn;
      document.querySelectorAll('#tools button').forEach(q => q.classList.toggle('pulse', !!b && q.matches(b)));
      const pt = $('#point'),
        w = !this.done && !b && s.at && s.at(),
        q = w && G.view.project(w[0], G.view.ground(w[0], w[1]) + w[2], w[1]);
      pt.hidden = !(q && q.ok);
      if (q) pt.style.transform = `translate(${q.x}px,${q.y}px)`;
    }
    end() {
      const G = this.G;
      this.i = 99;
      G.cmd('grace', 0);
      G.view.lineOn = 0;
      $('#lesson').hidden = $('#point').hidden = true;
      document.body.classList.remove('learn', ...['sway', 'staff', 'goals', 'top', 'clock', 'map', 'rail'].map(k => 'show-' + k));
      document.querySelectorAll('#tools button').forEach(q => {
        q.classList.remove('pulse');
        q.hidden = false;
      });
      G.taught();
    }
  }
  TB.Tutorial = Tutorial;
})(window);
