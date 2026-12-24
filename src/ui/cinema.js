/* Tidebound interface: short scenes. The camera moves, the bars close in, a few words appear. Every scene can be skipped. */
(function (g) {
  'use strict';
  const TB = g.TB,
    { N } = TB,
    $ = q => document.querySelector(q),
    C = (N - 1) / 2;

  class Cinema {
    constructor(game) {
      this.game = game;
      this.shots = null;
      this.i = 0;
      this.t = 0;
      $('#film button').onclick = () => this.skip();
    }
    get on() {
      return !!this.shots;
    }
    /* A shot: { from, to, time, text, title, sub, enter }. `from` cuts there first; `to` glides. */
    play(shots, done) {
      if (this.on) this.skip();
      this.shots = shots;
      this.done = done;
      this.i = -1;
      this.keep = { ...this.game.view.want };
      document.body.classList.add('film');
      $('#film').hidden = false;
      this.next();
    }
    next() {
      const s = this.shots[++this.i],
        v = this.game.view;
      if (!s) return this.finish();
      this.t = 0;
      if (s.from) v.set(s.from);
      if (s.to) this.game.still ? v.set(s.to) : v.go(s.to, s.glide || s.time);
      if (s.enter) s.enter();
      const T = $('#film h2'),
        P = $('#film p'),
        box = $('#film .words');
      box.classList.remove('on');
      clearTimeout(this.w);
      this.w = setTimeout(
        () => {
          T.textContent = s.title || '';
          P.textContent = s.text || '';
          T.hidden = !s.title;
          P.hidden = !s.text;
          if (s.title || s.text) box.classList.add('on');
        },
        this.i ? 420 : 150,
      );
    }
    update(dt) {
      if (!this.on) return;
      this.t += dt;
      if (this.t > this.shots[this.i].time - 0.5) $('#film .words').classList.remove('on');
      if (this.t > this.shots[this.i].time) this.next();
    }
    skip() {
      if (this.on) this.finish();
    }
    finish() {
      const d = this.done;
      this.shots = null;
      this.done = null;
      this.game.view.dayLock = null;
      clearTimeout(this.w);
      $('#film').hidden = true;
      $('#film .words').classList.remove('on');
      document.body.classList.remove('film');
      this.game.view.fly = null;
      Object.assign(this.game.view.want, this.game.view.look);
      if (d) d();
    }
  }

  /* The scenes themselves. */
  const Scenes = {
    opening(G) {
      const { city: c, isles } = G.info,
        v = G.S.villages[0] || { x: C, z: C },
        a = c.a,
        home = isles[0],
        toV = Math.atan2(v.x - home.x, v.z - home.z);
      return [
        {
          from: { x: c.x, z: c.z, dist: 40, pitch: 0.3, yaw: a + 2.7 },
          to: { x: c.x, z: c.z, dist: 26, pitch: 0.42, yaw: a + 2.1 },
          time: 5,
          text: 'The last people to live here drowned.',
        },
        {
          to: { x: (c.x * 2 + v.x) / 3, z: (c.z * 2 + v.z) / 3, dist: 60, pitch: 0.35, yaw: toV + 0.5 },
          time: 4.2,
          text: 'You were not listening.',
        },
        {
          to: { x: v.x, z: v.z, dist: 34, pitch: 0.42, yaw: toV + 0.2 },
          time: 5.2,
          text: 'This morning, nine more pulled their boats ashore.',
        },
        {
          to: { x: v.x, z: v.z, dist: 26, pitch: 0.5, yaw: toV - 0.3 },
          time: 5.4,
          text: "You are the weather. You can't speak to them. You can only happen to them.",
        },
        {
          to: { x: home.x, z: home.z, dist: 175, pitch: 0.55, yaw: toV - 0.5 },
          time: 5,
          title: 'The Landing',
          text: 'Chapter one',
        },
      ];
    },
    tide(G) {
      const v = G.S.villages.slice().sort((a, b) => a.h - b.h)[0] || { x: C, z: C },
        d = Math.atan2(v.x - C, v.z - C);
      return [
        {
          from: { x: v.x, z: v.z, dist: 44, pitch: 0.24, yaw: d + Math.PI },
          to: { x: v.x, z: v.z, dist: 60, pitch: 0.32, yaw: d + Math.PI - 0.35 },
          time: 5.6,
          title: 'The Great Tide',
          text: 'It comes in, and it does not stop at the beach.',
        },
      ];
    },
    ebb(G) {
      const c = G.info.city,
        v = G.S.villages[0] || { x: C, z: C };
      return [
        // half a year goes by in these few seconds, so that the water can be seen leaving
        {
          from: { x: (v.x + c.x * 2) / 3, z: (v.z + c.z * 2) / 3, dist: 74, pitch: 0.34, yaw: c.a + 0.4 },
          to: { x: (v.x + c.x * 2) / 3, z: (v.z + c.z * 2) / 3, dist: 66, pitch: 0.32, yaw: c.a + 0.9 },
          time: 6,
          text: 'The sea went out. Then it kept going.',
          enter: () => {
            G.view.dayLock = 0.4;
            G.setSpeed(8);
          },
        },
        {
          to: { x: c.x, z: c.z, dist: 52, pitch: 0.34, yaw: c.a + 2.2 },
          time: 6,
          text: 'There was something standing on the bottom.',
        },
        {
          to: { x: c.x, z: c.z, dist: 30, pitch: 0.3, yaw: c.a + 2.9 },
          time: 5.6,
          title: 'The Long Ebb',
          text: 'Chapter two',
          enter: () => G.setSpeed(1),
        },
      ];
    },
    waking(G) {
      const D = G.view.stage.deepAt || { x: 20, z: 20 },
        a = Math.atan2(D.x - C, D.z - C),
        show = u => () => {
          G.view.stage.peek = u;
        };
      return [
        {
          from: { x: D.x, z: D.z, dist: 62, pitch: 0.5, yaw: a + 0.8 },
          to: { x: D.x, z: D.z, dist: 50, pitch: 0.42, yaw: a + 1.2 },
          time: 5.4,
          text: 'It was never the tide.',
          enter: () => {
            show(0.55)();
            G.view.dayLock = 0.74;
          },
        },
        {
          to: { x: D.x, z: D.z, dist: 36, pitch: 0.3, yaw: a + 1.7 },
          time: 5.4,
          text: 'It was breathing.',
          enter: () => {
            show(1)();
            G.snd.deep();
          },
        },
        {
          to: { x: C, z: C, dist: 230, pitch: 0.5, yaw: a + 2.1 },
          time: 5.6,
          title: 'The Waking',
          text: 'Chapter three. The line has moved.',
          enter: () => {
            show(0)();
            G.view.lineOn = 1;
          },
        },
      ];
    },
    ending(G, e) {
      const vs = G.S.villages,
        v = vs.slice().sort((a, b) => b.pop - a.pop)[0] || { x: C, z: C },
        W = { x: C, z: C, dist: 260, pitch: 0.42, yaw: G.view.look.yaw + 0.9 };
      if (e.e === 'ring')
        return [
          ...e.ring
            .slice(0, 5)
            .map((b, i) => ({
              to: { x: b[0], z: b[1], dist: 32, pitch: 0.52, yaw: G.view.look.yaw + 0.5 * (i + 1) },
              glide: 1.9,
              time: 2.6,
              text: ['One.', 'Two.', 'Three.', 'Four.', 'Five.'][i],
              enter: () => setTimeout(() => G.ringBell(b[0], b[1], i), 1500),
            })),
          {
            to: W,
            time: 8,
            text: 'Under the sea, something turned over in its sleep, and the water went with it.',
            enter: () => G.setSpeed(8),
          },
        ];
      if (e.e === 'sail')
        return [
          {
            to: { x: v.x, z: v.z, dist: 60, pitch: 0.22, yaw: G.view.look.yaw + 0.3 },
            time: 4.4,
            text: 'They left the way they came.',
          },
          { to: { ...W, pitch: 0.24 }, time: 6.6, text: 'In boats, with the wind behind them. The wind was you.' },
        ];
      if (e.e === 'stand')
        return [
          {
            to: { x: v.x, z: v.z, dist: 44, pitch: 0.34, yaw: G.view.look.yaw + 0.5 },
            time: 5,
            text: 'No bell rang. Nobody sailed.',
          },
          {
            to: W,
            time: 6.4,
            text: 'They simply would not be moved, and in the end it was the sea that went.',
            enter: () => G.setSpeed(8),
          },
        ];
      if (e.e === 'few')
        return [
          {
            to: { x: v.x, z: v.z, dist: 40, pitch: 0.34, yaw: G.view.look.yaw + 0.5 },
            time: 5.4,
            text: 'The water went down at last. There were not many left to watch it.',
          },
          { to: W, time: 5, text: 'It is enough to start again. It was nine, the first time.' },
        ];
      const c = G.info.city;
      return [
        { to: { ...W, dist: 200 }, time: 5, text: 'The sea kept them.' },
        {
          to: { x: c.x, z: c.z, dist: 36, pitch: 0.3, yaw: c.a + 2.4 },
          time: 6,
          text: 'Somewhere under it, there is another city now.',
        },
      ];
    },
  };
  Object.assign(TB, { Cinema, Scenes });
})(window);
