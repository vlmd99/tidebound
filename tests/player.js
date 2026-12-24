/* A simple player for the tests. It uses the same tools, at the same prices, as a person does.
   aim: 'teach' plays the first chapter; 'ring', 'sail' and 'stand' go on to try for one of the three endings. */
const { YEAR, TOOLS } = globalThis.TB;

module.exports = function player(s, aim) {
  let r = s.seed * 7919 + 13;
  const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const can = tool => s.unlocked(tool);
  const use = (tool, x, z, dx = 0, dz = 0) =>
    can(tool) && s.sway >= TOOLS[tool].cost + 1 && s.hold({ tool, x: Math.round(x), z: Math.round(z), dx, dz });
  const height = v => s.hAt(v.x, v.z);

  /* The best place above the red line that this village could walk to. */
  function highGround(v) {
    let best = null,
      score = -9;
    for (let q = 0; q < 60; q++) {
      const a = rnd() * 6.28,
        d = 10 + rnd() * 35,
        x = Math.round(v.x + Math.cos(a) * d),
        z = Math.round(v.z + Math.sin(a) * d);
      if (x < 4 || z < 4 || x > 251 || z > 251 || s.comp[s.idx(x, z)] !== s.comp[s.idx(v.x, v.z)] || s.hAt(x, z) < s.line + 0.6)
        continue;
      const c = s.siteScore(x, z, v);
      if (c > score) {
        score = c;
        best = { x, z };
      }
    }
    return best;
  }

  function answer(v, t) {
    const k = v.prayer.k;
    if (k === 'warmth') use('warm', v.x, v.z);
    else if (k === 'growth') use('bloom', v.x + ((t / 2) % 5) - 2, v.z + ((t / 2) % 7) - 3);
    else if (k !== 'wind') use('rain', v.x, v.z);
  }

  function push(boat) {
    const c = boat.path[Math.min(boat.path.length - 1, boat.k + 3)];
    if (c === undefined) return;
    const dx = (c % 128) * 2 + 1 - boat.x,
      dz = ((c / 128) | 0) * 2 + 1 - boat.z,
      l = Math.hypot(dx, dz) || 1;
    use('wind', boat.x, boat.z, (dx / l) * 0.5, (dz / l) * 0.5);
  }

  return function turn() {
    const t = s.t,
      st = s.story,
      last = st.ch === 3;
    if (aim === 'ring' && last && st.hold) return; // hands off while the bells ring

    // wake anybody the Sleeper is calling, and answer the Listener's tests
    for (const p of s.people)
      if (p.sung && t - p.sungAt > 25 && t - (p.lit || 0) > 20) {
        p.lit = t;
        use('light', p.x, p.z);
      }
    const ask = st.ask;
    if (ask && s.sway > 30 && !ask.done && !(ask.k === 'light' && t % 60)) use(ask.k, ask.x, ask.z, 0.6, 0.2);

    // blow boats along, unless everybody is meant to stay
    const spare = last && aim === 'sail' ? 15 : 40;
    if (!(last && aim !== 'sail') && t % 3 === 0)
      for (const b of s.boats) if ((b.st === 'go' || b.st === 'back') && b.crew.length && s.sway > (b.big ? 6 : spare)) push(b);

    if (last && s.deep.up > 0.6 && t % 20 === 0) use('bolt', s.deep.x, s.deep.z);
    if (last && aim === 'sail' && t % 150 === 0 && s.sway > 45) {
      const v = s.villages.find(q => q.pop > 4 && !s.restless(q));
      if (v) use('bolt', v.x, v.z); // make staying feel worse than leaving
    }
    if (t % 2) return;

    const phase = t % 240;
    for (const v of s.villages) {
      if (s.sway < 14) break;
      const h = height(v);
      if (v.prayer) answer(v, t);
      else if (h < s.line && s.year > 1 && v.hb < 0.6 && s.sway > 30) {
        // storms teach that the low ground is dangerous
        if (can('bolt')) {
          if (t % 160 === 0) use('bolt', v.x + 3, v.z + 2);
        } else if (phase < 34) use('rain', v.x, v.z);
        else if (phase < 64) use('warm', v.x, v.z);
      }
      if (h < s.line + 0.3 && s.sway > 45 && t % 300 === 0) {
        const b = can('light') && highGround(v);
        if (b) use('light', b.x, b.z);
      }
      if (st.ch === 2 && s.sway > 60 && t % 400 === 0) {
        const q = s.sights.find(
          o => !o.seen && (o.k === 'ruin' || o.k === 'wreck') && s.comp[s.idx(o.x, o.z)] === s.comp[s.idx(v.x, v.z)],
        );
        if (q && Math.hypot(q.x - v.x, q.z - v.z) < 58) use('light', q.x, q.z);
      }
      if (v.deep > 0.3 && s.sway > 50 && t % 90 === 0) use('light', v.x, v.z);
      if (v.faith < 0.45 && s.sway > 50 && t % 120 === 0 && h > s.line) use('light', v.x, v.z);
      if (s.sway > 70 && v.fields.length && t % 4 === 0 && (t % YEAR) / YEAR < 0.55 && v.food < v.pop * 8) {
        use(can('bloom') && t % 8 ? 'bloom' : 'rain', v.x + ((t / 2) % 5) - 2, v.z + ((t / 2) % 7) - 3);
      }
    }
  };
};
