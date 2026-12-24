/* Tidebound interface: input, the heads-up display, what each event looks and sounds like, saving, and the main loop. */
(function (g) {
  'use strict';
  const TB = g.TB,
    { YEAR, TOOLS, CODEX, SIGN, CRAFTS, N, clamp, esc, when, portrait, capital } = TB,
    $ = q => document.querySelector(q),
    $$ = q => document.querySelectorAll(q),
    touch = matchMedia('(hover:none)').matches,
    still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = {
    look: '<path d="M7.5 11.5V6a1.5 1.5 0 013 0v5V4.5a1.5 1.5 0 013 0V11V6a1.5 1.5 0 013 0v7c0 4.200-2.200 7.5-6 7.5-3.200 0-4.600-2-6-5l-1.400-3c-.5-1.300 1-2.200 2-1.200z"/>',
    rain: '<path d="M7 14.5a4 4 0 01-.2-8 5.300 5.300 0 0110-.6 4.300 4.300 0 01.2 8.600z" fill="currentColor" fill-opacity=".25"/><path d="M8 17.5l-1 3M12.200 17.5l-1 3M16.400 17.5l-1 3"/>',
    warm: '<circle cx="12" cy="12" r="4.200" fill="currentColor" fill-opacity=".3"/><path d="M12 2.800v2.400M12 18.800v2.400M2.800 12h2.400M18.800 12h2.400M5.5 5.5l1.700 1.700M16.800 16.800l1.700 1.700M18.5 5.5l-1.700 1.700M7.200 16.800l-1.700 1.700"/>',
    wind: '<path d="M3 8.5h11.5a2.800 2.800 0 10-2.700-3.600M3 12.5h15.5a3 3 0 11-2.900 3.800M3 16.5h7.5a2.200 2.200 0 11-2 3"/>',
    light:
      '<path d="M9 3h6l4 18H5z" fill="currentColor" fill-opacity=".28" stroke="none"/><path d="M9 3L5 21M15 3l4 18M7.5 17.5h9"/>',
    chill:
      '<path d="M12 2.800v18.400M4 7.400l16 9.200M20 7.400L4 16.600M9.400 4.600L12 7l2.600-2.400M9.400 19.400L12 17l2.600 2.400"/>',
    raise:
      '<path d="M2.800 20l6-8.5 3.800 4.5 2.900-3.600L21.200 20z" fill="currentColor" fill-opacity=".28"/><path d="M12 8V2.5M9.300 5L12 2.5 14.700 5"/>',
    lower: '<path d="M2.800 13.5h5l4.200 6.5 4.200-6.5h5" /><path d="M12 3v7.5M9.300 8L12 10.5 14.700 8"/>',
    bloom:
      '<circle cx="12" cy="9.5" r="2"/><path d="M12 7.5c-1.800-4.5 1.800-4.5 0 0zM14 9.5c4.5-1.800 4.5 1.800 0 0zM10 9.5c-4.5-1.800-4.5 1.800 0 0zM12 11.5c-1.800 4.200 1.800 4.200 0 0zM12 12v9M12 18c-3.5.5-5-1-5.5-3 3-.3 5 .6 5.5 3zM12 17c3 .3 4.600-1 5-3-2.800-.2-4.600.8-5 3z"/>',
    bolt: '<path d="M13.5 2.5L5.5 13.5h5l-1.5 8 9-12h-5.5z" fill="currentColor" fill-opacity=".28"/>',
    swell:
      '<path d="M2.5 17.5c3.5 0 5-1.5 6.5-6 1.300-4 5-6.5 8.5-4.5 2.600 1.5 2.5 5-.2 5.200-1.700.1-2.300-1.700-1-2.5M2.5 20.800c3 0 3-1.5 6-1.5s3 1.5 6 1.5 3-1.5 6-1.5"/>',
    quench: '<path d="M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-2 1-3 2-4 .5 2 1.5 2 2 2 0-3 0-6 2-9z"/>',
    bell: '<path d="M12 3.5a1.5 1.5 0 011.5 1.5c3 .8 4 3.5 4 6.5 0 3.5 1 4.5 2 6h-15c1-1.5 2-2.5 2-6 0-3 1-5.700 4-6.5A1.5 1.5 0 0112 3.5zM10 20.5h4"/>',
    book: '<path d="M4 5c3-1.5 6-1 8 .8 2-1.800 5-2.300 8-.8v14c-3-1.300-6-1-8 .8-2-1.800-5-2.100-8-.8zM12 6v13.5"/>',
    mind: '<path d="M4.5 11a7.5 6.5 0 1113 4.300L19 20l-4.800-2.300A7.5 6.5 0 014.5 11zM9 11h.1M12 11h.1M15 11h.1"/>',
    star: '<path d="M12 3.5l2.5 5.600 6 .6-4.5 4 1.300 6L12 16.600l-5.300 3.100 1.300-6-4.5-4 6-.6z"/>',
    scroll: '<path d="M7 4h11v13a3 3 0 01-3 3H6a3 3 0 003-3V6.5A2.5 2.5 0 004 6.5V9h5M12 8.5h3.5M12 12h3.5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    song: '<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
    wave: '<path d="M2.5 9c3 0 3-2 6.300-2s3.200 2 6.300 2 3.200-2 6.400-2M2.5 14c3 0 3-2 6.300-2s3.200 2 6.300 2 3.200-2 6.400-2M2.5 19c3 0 3-2 6.300-2s3.200 2 6.300 2 3.200-2 6.400-2"/>',
    ear: '<path d="M7 10a5 5 0 0110 0c0 3.5-3 4-3 7a3 3 0 01-5.5 1.5M10 10.5a2 2 0 014 0"/>',
    arch: '<path d="M4.5 20.5V11a7.5 7.5 0 0115 0v9.5h-4V12a3.5 3.5 0 00-7 0v8.5zM2.5 20.5h19"/>',
    boat: '<path d="M3 15.5h18l-2.800 5H5.800z" fill="currentColor" fill-opacity=".28"/><path d="M11 3v9.5H4.800C6.5 9.5 8.5 6 11 3zM14 5.5c2 2 3.5 4.5 4 7h-4z"/>',
    hammer: '<path d="M13.5 3.5l7 7-2.700 2.700-2-2-8.800 8.800a2.100 2.100 0 01-3-3l8.800-8.800-2-2z"/>',
    stilts: '<path d="M3.5 11L12 4l8.5 7M6 9.5V15h12V9.5M7.5 15v6M16.5 15v6M12 15v6"/>',
  };
  const TINT = {
      look: '#effaf6',
      rain: '#8fdcff',
      warm: '#ffb36b',
      wind: '#e4f3f5',
      light: '#ffe49a',
      chill: '#bcd9ff',
      raise: '#e3c795',
      lower: '#c9b48c',
      bloom: '#ffb3cf',
      bolt: '#d9ccff',
      swell: '#7fe3d4',
    },
    LIST = Object.keys(TOOLS),
    RAD = { rain: 10, warm: 10, chill: 10, wind: 15, light: 13, raise: 4.5, lower: 4.5, bloom: 5.5, bolt: 13, swell: 8 },
    rgb = h => {
      const c = new g.THREE.Color(h);
      return [c.r, c.g, c.b];
    };
  const PRAY = {
    rain: ['rain', 'Rain?'],
    warmth: ['warm', 'Warmth?'],
    quench: ['rain', 'Fire!'],
    wind: ['wind', 'Wind?'],
    growth: ['bloom', 'Growth?'],
  };

  /* ---------- state: S is the newest news from the simulation, G is what other files may use ---------- */
  const S = {
    t: 0,
    sl: 0,
    chron: [],
    villages: [],
    boats: [],
    bells: [],
    story: {
      ch: 1,
      goals: [],
      codex: {},
      frags: [],
      bells: [],
      tools: ['look', 'rain', 'warm'],
      sway: 60,
      cap: 60,
      line: 3.6,
      stats: {},
    },
    stats: {},
    sel: null,
    marks: [],
    follow: 0,
    pop: 9,
  };
  const G = {
    S,
    still,
    get tut() {
      return tut;
    },
    get link() {
      return link;
    },
    get sel() {
      return sel;
    },
    get speed() {
      return speed;
    },
    get loaded() {
      return loaded;
    },
    get sheet() {
      return sheet;
    },
    info: null,
    view: null,
    snd: new TB.Sound(),
    tool: 'look',
    hold: null,
    cmd: (name, ...args) => link && link.post({ k: 'cmd', name, args }),
    airAt(x, z) {
      const d = view.ab && view.ab.air;
      if (!d || !d.length) return null;
      const i = (clamp((z / 2) | 0, 0, TB.A - 1) * TB.A + clamp((x / 2) | 0, 0, TB.A - 1)) * 4;
      return d.subarray(i, i + 4);
    },
  };
  S.tempAt = (x, z) => {
    const a = G.airAt(x, z);
    return a ? a[3] / 4 - 24 : 10;
  };
  S.rainAt = (x, z) => {
    const a = G.airAt(x, z);
    return a ? a[1] / 255 : 0;
  };
  let link,
    view,
    map,
    film,
    tut = null,
    speed = 1,
    playing = false,
    tab = 'log',
    sel = null,
    last = 0,
    hover = null,
    frames = 0,
    ended = false,
    sheet = 'intro',
    set = { q: 'auto', vol: 0.8, music: 1 },
    lastSave = 0,
    seed = 1,
    loaded = false,
    dirtyPanel = true;
  const say = (t, big) => {
    if (sayQ.length < 4) sayQ.push([t, big]);
  };
  const sayQ = [];
  let sayT = 0,
    saying = 0;

  /* ---------- keeping the game between visits ---------- */
  const store = {
    db: null,
    open() {
      return (
        this.p ||
        (this.p = new Promise(ok => {
          try {
            const r = indexedDB.open('tidebound', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('kv');
            r.onsuccess = () => {
              this.db = r.result;
              ok();
            };
            r.onerror = r.onblocked = () => ok();
            setTimeout(ok, 1500);
          } catch (e) {
            ok();
          }
        }))
      );
    },
    async get(k) {
      await this.open();
      if (!this.db) return null;
      return new Promise(ok => {
        try {
          const r = this.db.transaction('kv').objectStore('kv').get(k);
          r.onsuccess = () => ok(r.result ?? null);
          r.onerror = () => ok(null);
        } catch (e) {
          ok(null);
        }
      });
    },
    async set(k, v) {
      await this.open();
      if (!this.db) return false;
      return new Promise(ok => {
        try {
          const t = this.db.transaction('kv', 'readwrite');
          t.objectStore('kv').put(v, k);
          t.oncomplete = () => ok(true);
          t.onerror = t.onabort = () => ok(false);
        } catch (e) {
          ok(false);
        }
      });
    },
    prefs() {
      try {
        Object.assign(set, JSON.parse(localStorage.getItem('tidebound.set') || '{}'));
      } catch (e) {
        /* storage may be blocked */
      }
    },
    keep() {
      try {
        localStorage.setItem('tidebound.set', JSON.stringify(set));
      } catch (e) {
        /* the choice lasts for this visit */
      }
    },
  };
  function save() {
    if (!link || !loaded || (!playing && sheet === 'intro') || tut) return;
    lastSave = performance.now();
    link.post({ k: 'save', id: 1 });
  }

  /* ---------- news from the simulation ---------- */
  function hear(m) {
    if (m.k === 'progress') {
      $('#load span').textContent = m.text || 'Shaping the islands';
      $('#load i').style.transform = `scaleX(${m.v})`;
    } else if (m.k === 'init') begin0(m);
    else if (m.k === 'snap') take(m);
    else if (m.k === 'save') {
      store.set(m.id === 2 ? 'earlier' : 'save', {
        v: 3,
        data: m.data,
        meta: m.meta,
        reel: map.reel,
        chron: S.chron.slice(-300),
        at: Date.now(),
      });
    } else if (m.k === 'bad') {
      console.error('Simulation: ' + m.why);
      if (!loaded) {
        fresh();
      }
    }
  }
  function take(m) {
    S.t = m.t;
    S.sl = m.sl;
    S.boats = pairs(m.boats, 9);
    S.bells = m.bells;
    S.day = m.day;
    S.sway = m.sway;
    S.cap = m.cap;
    S.deep = m.deep;
    S.tempest = m.tempest;
    if (m.story) {
      S.story = m.story;
      S.villages = m.villages;
      S.pop = m.pop;
      S.herds = m.herds;
      S.foxes = m.foxes;
      S.stats = m.story.stats || {};
      if (m.sel !== undefined) {
        S.sel = m.sel;
      }
      dirtyPanel = true;
    }
    if (m.ev.length) for (const e of m.ev) event(e);
  }
  const pairs = (a, n) => {
    const o = [];
    for (let i = 0; i < a.length; i += n) o.push([a[i + 1], a[i + 2], a[i], a[i + 6]]);
    return o;
  };
  function begin0(m) {
    // a world is ready, new or loaded
    G.info = m;
    seed = m.seed;
    S.chron = (keepChron || m.chron || []).slice();
    keepChron = null;
    S.sel = null;
    sel = null;
    S.follow = 0;
    view.follow = null;
    view.init(m);
    map.reset(keepReel);
    keepReel = null;
    ended = false;
    alerts.clear();
    $('#alerts').replaceChildren();
    for (const e of labs.values()) e.remove();
    labs.clear();
    speech.q.length = 0;
    hush();
    goalH = '';
    const v = { x: m.isles[0].x, z: m.isles[0].z };
    view.set({ ...v, dist: 128, pitch: 0.4, yaw: 0.7 });
    warm.then(() => {
      loaded = true;
      $('#load').hidden = true;
      $('#intro .act').hidden = false;
      const f = waiting;
      waiting = null;
      if (f) f();
    });
  }
  let warm = null, // settles once the shaders are ready
    keepReel = null,
    keepChron = null,
    waiting = null;
  const newSeed = () => 1 + Math.floor(Math.random() * 99999);
  const keepOld = () => {
    if (loaded && !tut && S.t > YEAR / 2) link.post({ k: 'save', id: 2 });
  }; // the islands you leave can be gone back to, once
  async function goBack() {
    const e = await store.get('earlier');
    if (!e || !e.data) return;
    keepOld();
    open('intro');
    loaded = false;
    waiting = () => start(false);
    $('#load').hidden = false;
    $('#intro .act').hidden = true;
    keepReel = e.reel;
    keepChron = e.chron;
    link.post({ k: 'load', data: e.data });
  }
  function fresh(n, then) {
    keepOld();
    loaded = false;
    waiting = then || null;
    $('#load').hidden = false;
    $('#load i').style.transform = 'scaleX(0)';
    link.post({ k: 'new', seed: n || newSeed() });
  }

  /* ---------- heads-up display ---------- */
  function hud() {
    const s = S.story,
      y = when(S.t),
      sm = view.w < 500,
      yr = q =>
        q >= YEAR
          ? Math.round(q / YEAR) === 1
            ? 'a year'
            : Math.round(q / YEAR) + ' years'
          : Math.max(1, Math.round((q / YEAR) * 12)) + (Math.round((q / YEAR) * 12) === 1 ? ' month' : ' months');
    let u = '';
    if (s.ending !== 'none') u = 'Free play';
    else if (s.ch === 1) {
      const q = (8 - s.y) * YEAR;
      u = q <= 0 ? 'The Great Tide is here' : sm ? `Great Tide in ${yr(q)}` : `${yr(q)} until the Great Tide`;
    } else if (s.ch === 2) {
      const q = (s.end - s.y) * YEAR;
      u = q <= 0 ? 'The sea is coming back' : sm ? `Sea returns in ${yr(q)}` : `${yr(q)} until the sea comes back`;
    } else {
      const q = (4 - s.y) * YEAR;
      u = q <= 0 ? 'The sea is at the new line' : sm ? `New line in ${yr(q)}` : `The sea reaches the new line in ${yr(q)}`;
    }
    document.body.dataset.ch = s.ending !== 'none' ? 4 : s.ch;
    if (seasonWas && seasonWas !== y && speed <= 3 && !film.on)
      S.bells.forEach((b, i) => {
        if (s.bells[i].st === 'home')
          setTimeout(() => {
            view.stage.ring(i);
            view.stage.ringAt(b[0], b[1], 16, [1.1, 0.85, 0.4], 2.4);
            G.snd.bell(i, 0.05 + 0.16 * near(b[0], b[1]));
          }, i * 640);
      });
    seasonWas = y;
    text('#season', y);
    text('#until', capital(u));
    const c = `<span><b>${S.pop}</b> people</span><span><b>${s.safe || 0}</b> above the line</span>`;
    html('#counts', c);
    const w = $('#sway');
    const sw = `Sway ${Math.floor(S.sway)} of ${Math.round(S.cap)}`,
      k = clamp(S.sway / S.cap, 0, 1);
    w.firstElementChild.style.transform = `scaleX(${k})`;
    w.lastElementChild.style.clipPath = `inset(0 ${((1 - k) * 100).toFixed(1)}% 0 0)`;
    text('#sway span', sw);
    text('#sway .ink', sw);
    w.classList.toggle('low', S.sway < 15);
    goals();
    staff();
    locks();
    const hu = $('#hush');
    hu.hidden = !(s.hush > 0 && s.ending === 'none') || film.on;
    document.body.classList.toggle('hushed', !hu.hidden);
    if (!hu.hidden) hu.style.setProperty('--p', s.hush.toFixed(3));
    const a = S.day * Math.PI * 2 - Math.PI / 2,
      nt = S.day < 0.22 || S.day > 0.78;
    $('#dial .orb').setAttribute('transform', `translate(${22 + Math.cos(a - Math.PI) * -14} ${22 + Math.sin(a) * -14 * -1})`);
    $('#dial').classList.toggle('night', nt);
  }
  const text = (q, v) => {
      const e = $(q);
      if (e._v !== v) e.textContent = e._v = v;
    },
    html = (q, v) => {
      const e = typeof q === 'string' ? $(q) : q;
      if (e._v !== v) e.innerHTML = e._v = v;
    };
  let seasonWas = '',
    goalH = '',
    openGoal = null,
    picked = null,
    card = '';
  const GI = {
    look: 'arch',
    bells: 'bell',
    cross: 'boat',
    songs: 'song',
    craft: 'hammer',
    ring: 'bell',
    sail: 'boat',
    stand: 'stilts',
  };
  /* Chapter one has one goal at a time. Later chapters show all of theirs as rings that fill up, with the chosen one spelled out below. */
  function goals() {
    const s = S.story,
      L = s.goals || [],
      el = $('#goals');
    el.hidden = !L.length || s.ending !== 'none';
    if (el.hidden) return;
    const many = L.length > 1;
    let q = many ? L.find(g => g.id === picked) : L[0];
    if (many && (!q || (q.done && q.id !== picked))) q = L.find(g => !g.done) || L[0];
    if (card !== q.id) {
      card = q.id;
      openGoal = !many && view.w > 820 ? q.id : null;
    }
    const v = clamp(q.val, 0, q.need || 1),
      n = q.done
        ? 'Done'
        : q.pct
          ? `${Math.floor(v)}% of ${q.need}% ${q.what}`
          : q.what
            ? `${Math.floor(v)} of ${q.need} ${q.what}`
            : '',
      on = openGoal === q.id,
      k = g => (g.done ? 1 : clamp(g.val / (g.need || 1), 0, 1));
    html(
      el,
      (many
        ? `<h2>${s.ch === 2 ? 'The Long Ebb' : 'Three ways out'}</h2><div class="rings">${L.map(g => `<button data-pick="${g.id}" class="${g === q ? 'on' : ''}${g.done ? ' done' : ''}" style="--p:${k(g).toFixed(2)}" title="${g.title}" aria-label="${g.title}, ${g.done ? 'done' : Math.round(k(g) * 100) + '%'}">${svg(IC[GI[g.id]] || IC.star)}</button>`).join('')}</div>`
        : '') +
        `<button class="goal${q.done ? ' done' : ''}" data-goal="${q.id}" aria-expanded="${on}"><b>${q.title}</b><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>${n ? `<small>${n}</small>` : ''}${q.note ? `<small class="note">${q.note}</small>` : ''}${on ? `<span class="how">${q.how}</span>` : ''}${many ? '' : `<span class="prog"><i style="transform:scaleX(${(v / (q.need || 1)).toFixed(3)})"></i></span>`}</button>`,
    );
  }
  $('#goals').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pick) {
      const same = picked === b.dataset.pick;
      picked = card = b.dataset.pick;
      openGoal = same && openGoal ? null : picked;
    } else openGoal = openGoal ? null : b.dataset.goal;
    goals();
    G.snd.tick();
  };
  let gauge = 0; // how far down the screen the gauge reaches
  function staff() {
    // how high each home stands against the sea
    const e = $('#staff svg'),
      H = e.clientHeight,
      W = e.clientWidth,
      s = S.story;
    gauge = H && H + (view.w < 821 ? 260 : 138);
    if (!H) return;
    const line = s.line,
      top = Math.max(11, line + 5),
      bot = -3.6,
      Y = h => H * (1 - (clamp(h, bot, top) - bot) / (top - bot)),
      sea = Y(S.sl),
      ln = Y(line);
    let h = `<rect x="0" y="0" width="14" height="${H}" rx="7" fill="#0c3438" opacity=".85"/><rect x="0" y="${sea.toFixed(1)}" width="14" height="${(H - sea).toFixed(1)}" rx="5" fill="#4fd0c4"/>`;
    for (let i = -2; i <= top; i += 2)
      h += `<rect x="0" y="${Y(i).toFixed(1)}" width="6" height="1.5" fill="#effaf6" opacity=".55"/>`;
    const rows = {};
    for (const v of S.villages) {
      const q = Math.round(Y(v.h) / 8);
      (rows[q] = rows[q] || []).push(v);
    }
    for (const q in rows)
      rows[q].slice(0, 5).forEach((v, i) => {
        const y = q * 8,
          r = 3 + Math.min(4, v.pop * 0.08);
        h += `<path d="M${21 + i * 15 - r + 5} ${y + r}v${-r}l${r} ${-r} ${r} ${r}v${r}z" fill="${v.h > line + 0.2 ? '#ffd27a' : '#ff6a55'}"/>`;
      });
    h += `<rect x="0" y="${ln - 1}" width="${W}" height="2" fill="#ff6a55"/><text x="${W}" y="${ln - 6}" text-anchor="end" style="fill:#ffb3a6">${s.ch > 2 ? 'New line' : 'Red line'}</text><text x="20" y="${Math.min(H - 2, Math.max(sea + 5, ln + 15))}">Sea</text>`;
    if (e._h !== h) e.innerHTML = e._h = h;
  }

  /* The gauge doubles as a switch: it washes everything below the line in red. */
  let lineWant = 0;
  const showLine = () => {
    lineWant = lineWant ? 0 : 1;
    $('#staff').setAttribute('aria-pressed', !!lineWant);
    G.snd.tick();
  };
  $('#staff').onclick = showLine;

  /* ---------- tools ---------- */
  $('#tools').innerHTML = LIST.map(
    (t, i) => `<button data-t="${t}" style="--c:${TINT[t]}">${svg(IC[t])}<span>${TOOLS[t].name}</span></button>`,
  ).join('');
  $$('#rail [data-i], #clock [data-i], .ico[data-i]').forEach(b => {
    b.innerHTML = svg(IC[b.dataset.i]) + b.innerHTML;
  });
  const has = t => (S.story.tools || []).includes(t),
    GIFT = {};
  for (const c of [1, 2]) for (const q of TB.CHAPTERS[c]) for (const t of q.gift || []) GIFT[t] = q.title;
  let lockH = '';
  function locks() {
    const h = (S.story.tools || []).join();
    if (h === lockH) return;
    lockH = h;
    $$('#tools button').forEach((b, i) => {
      const t = b.dataset.t,
        ok = has(t);
      b.classList.toggle('locked', !ok);
      b.setAttribute('aria-disabled', !ok);
      b.title = ok ? `${TOOLS[t].name} (${'1234567890-'[i]})` : `Unlocked by the goal "${GIFT[t]}"`;
    });
    if (!has(G.tool)) setTool('look');
  }
  function setTool(t) {
    if (!TOOLS[t]) return;
    if (!has(t)) {
      say(`${TOOLS[t].name} is unlocked by the goal "${GIFT[t]}".`);
      return;
    }
    if (t !== G.tool) G.snd.tick();
    G.tool = t;
    $$('#tools button').forEach(b => {
      b.classList.toggle('on', b.dataset.t === t);
      b.setAttribute('aria-pressed', b.dataset.t === t);
    });
    $('#world').classList.toggle('tool', t !== 'look');
    drop();
  }
  function setSpeed(v) {
    speed = v;
    $$('#clock [data-sp]').forEach(b => {
      b.classList.toggle('on', +b.dataset.sp === v);
      b.setAttribute('aria-pressed', +b.dataset.sp === v);
    });
  }
  $('#tools').onclick = e => {
    const b = e.target.closest('button');
    if (b) setTool(b.dataset.t);
  };
  $('#clock').onclick = e => {
    const b = e.target.closest('[data-sp]');
    if (b) {
      setSpeed(+b.dataset.sp);
      G.snd.tick();
    }
  };

  /* ---------- the side panel ---------- */
  function panel() {
    const el = $('#panel'),
      y = el.scrollTop;
    dirtyPanel = false;
    $$('.tabs [data-tab]').forEach(b => b.classList.toggle('on', !sel && b.dataset.tab === tab));
    if (!document.body.classList.contains('open')) return;
    let h = '';
    S.follow = S.follow || 0;
    if (sel) {
      if (sel[0] === 'B') h = TB.Inspect.bell({ id: +sel.slice(1) }, S);
      else if (sel[0] === 't') {
        const [x, z] = sel.slice(1).split(',').map(Number);
        h = TB.Inspect.place(TB.place(x, z, view.land, S));
      } else {
        const q = S.sel;
        if (!q || (q.k !== 'gone' && q.k + q.id !== sel)) return;
        h = q.k === 'gone' ? TB.Inspect.gone() : q.k === 'd' || q.k === 'f' ? TB.Inspect.beast(q) : TB.Inspect[q.k](q, S);
      }
    } else h = TB.Panels[tab](S);
    h = h.replace(/pf\d+/g, m => m);
    if (el._k !== h.replace(/pf\d+h?/g, '')) {
      el._k = h.replace(/pf\d+h?/g, '');
      el.innerHTML = h;
      el.scrollTop = y;
    }
  }
  function select(k, openIt = true) {
    sel = k || null;
    S.follow = 0;
    view.follow = null;
    S.sel = null;
    if (link) link.post({ k: 'watch', sel: sel && 'pvdfb'.includes(sel[0]) ? sel : null });
    $('#panel').scrollTop = 0;
    $('#panel')._k = '';
    if (openIt) document.body.classList.toggle('open', !!sel || (document.body.classList.contains('open') && !tut));
    if (!sel && tut) document.body.classList.remove('open');
    dirtyPanel = true;
    panel();
  }
  function openTab(t) {
    tab = t;
    const same = document.body.classList.contains('open') && !sel && $('.tabs .on') && $('.tabs .on').dataset.tab === t;
    sel = null;
    select(null, false);
    document.body.classList.toggle('open', !same);
    badge(t, 0);
    panel();
  }
  const badge = (t, on) => {
    const b = $(`#rail [data-tab="${t}"]`);
    if (b) b.classList.toggle('new', !!on && !(document.body.classList.contains('open') && tab === t));
  };
  $('#rail').onclick = e => {
    const b = e.target.closest('[data-tab]');
    if (b) openTab(b.dataset.tab);
    else if (e.target.closest('#mapB')) document.body.classList.toggle('mapped');
  };
  $('#side').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tab) {
      select(null, false);
      tab = d.tab;
      badge(tab, 0);
      panel();
    } else if (b.id === 'shut') {
      document.body.classList.remove('open');
      select(null, false);
    } else if (d.go) {
      const [x, z] = d.go.split(',').map(Number);
      fly(x, z, 70);
    } else if (d.sel) {
      const k = d.sel[0],
        id = +d.sel.slice(1);
      select(d.sel);
      const u =
        k === 'v'
          ? S.villages.find(v => v.id === id)
          : k === 'B'
            ? { x: S.bells[id][0], z: S.bells[id][1] }
            : view.unit(id, k === 'p' ? 'p' : k);
      if (u) fly(u.x, u.z, 48);
    } else if (d.follow) {
      const id = +d.follow;
      S.follow = S.follow === id ? 0 : id;
      view.follow = S.follow ? () => view.unit(id, 'p') : null;
      if (S.follow) view.want.dist = Math.min(view.want.dist, 24);
      panel();
    }
  };
  const fly = (x, z, d) => view.go({ x, z, dist: d && view.want.dist > d ? d : view.want.dist }, 1.3);

  /* ---------- names over villages, and people who need something ---------- */
  const labs = new Map(),
    hidden = q =>
      q.y < 40 ||
      (q.y < 128 && (q.x < 330 || Math.abs(q.x - view.w / 2) < 250)) ||
      (saying && q.y < 285 && q.y > 120 && Math.abs(q.x - view.w / 2) < 310) ||
      (q.x < 150 && q.y < gauge); // under the texts along the top
  let used = []; // where names stand on the screen right now
  const clash = (list, x, y, w, h) => list.find(u => Math.abs(u.x - x) < (u.w + w) / 2 && y > u.y - u.h - 2 && y - h < u.y + 2);

  function labels() {
    const box = $('#labels'),
      seen = new Set(),
      put = [],
      far = view.look.dist;
    for (const v of S.villages) {
      seen.add(v.id);
      let e = labs.get(v.id);
      if (!e) {
        e = document.createElement('div');
        e.className = 'lab';
        e.innerHTML = '<button class="ask" hidden></button><b></b>';
        e.querySelector('b').textContent = v.name;
        e.querySelector('b').onclick = () => select('v' + v.id);
        e.querySelector('.ask').onclick = () => answer(v.id);
        box.append(e);
        labs.set(v.id, e);
      }
      const q = view.project(v.x, view.ground(v.x, v.z) + 3.1 + far * 0.012, v.z),
        on = q.ok && q.x > -60 && q.x < view.w + 60 && q.y < view.h + 40 && !hidden(q) && (far < 210 || v.prayer);
      if (on) put.push({ v, e, x: q.x, y: q.y, w: v.prayer ? 112 : v.name.length * 8 + 6, h: v.prayer ? 68 : 20 });
      else e.style.display = 'none';
      const a = e.firstChild,
        k = v.prayer ? v.prayer.k : '';
      if (a._k !== k) {
        a._k = k;
        a.hidden = !k;
        if (k) {
          a.innerHTML = svg(IC[k === 'quench' ? 'quench' : PRAY[k][0]]) + PRAY[k][1];
          a.classList.toggle('urgent', k === 'quench');
        }
      }
      e.classList.toggle('low', v.h < S.story.line + 0.2 && S.tempest > 0.1);
    }
    for (const [k, e] of labs)
      if (!seen.has(k)) {
        e.remove();
        labs.delete(k);
      }
    put.sort((a, b) => (b.v.prayer ? 1 : 0) - (a.v.prayer ? 1 : 0) || b.y - a.y);
    used = [];
    for (const p of put) {
      // prayers first; a name that finds no room is left out
      let hit = null;
      for (let k = 0; k < 4; k++) {
        hit = clash(used, p.x, p.y, p.w, p.h);
        if (!hit) break;
        p.y = hit.y - hit.h - 3;
      }
      const ok = !hit && !hidden(p);
      p.e.style.display = ok || p.v.prayer ? '' : 'none';
      if (!ok && !p.v.prayer) continue;
      used.push(p);
      p.e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
  function answer(id) {
    const v = S.villages.find(q => q.id === id),
      p = v && v.prayer;
    if (!p) return;
    const t = PRAY[p.k][0];
    if (has(t)) setTool(t);
    const b = p.k === 'wind' && view.unit(p.x, 'b');
    fly(b ? b.x : v.x, b ? b.z : v.z, 52);
  }
  /* Alerts: things worth looking at now. Each can be clicked to go there. */
  const alerts = new Map();
  function alert(key, o) {
    let a = alerts.get(key);
    if (!a) {
      const e = document.createElement('button');
      e.className = 'alert';
      e.onclick = () => {
        const p = a.at ? a.at() : a;
        if (p) {
          view.go({ x: p.x, z: p.z, dist: Math.min(view.want.dist, a.dist || 46) }, 1.2);
          if (a.tool && has(a.tool)) setTool(a.tool);
        }
      };
      a = { e };
      alerts.set(key, a);
      $('#alerts').append(e);
      while ($('#alerts').children.length > (view.h < 800 ? 3 : 4)) $('#alerts').firstChild.remove();
    }
    Object.assign(a, o, { t: o.life || 14 });
    a.e.className = 'alert ' + (o.tone || '');
    a.e.innerHTML =
      svg(IC[o.icon] || IC.star) + `<span><b>${esc(o.title)}</b>${o.text ? `<small>${esc(o.text)}</small>` : ''}</span>`;
  }
  const unalert = k => {
    const a = alerts.get(k);
    if (a) {
      a.e.remove();
      alerts.delete(k);
    }
  };

  /* ---------- the Listener speaks ---------- */
  const speech = { q: [], t: 0, on: null };
  const hush = () => {
    $('#speech').classList.remove('on');
    speech.on = null;
  };
  function speak(e) {
    if (speech.q.length > 3) speech.q.shift();
    speech.q.push(e);
  }
  function speechStep(dt) {
    if (speech.on) {
      speech.t -= dt;
      if (speech.t <= 0) {
        hush();
        speech.t = 0.5;
      }
      return;
    }
    if ((speech.t -= dt) > 0 || film.on || tut) return;
    const e = speech.q.shift();
    if (!e) return;
    speech.on = e;
    speech.t = e.read ? 13 : 4.5 + e.text.length * 0.055;
    $('#speech').innerHTML =
      portrait(e.face, { hood: !e.read || 1, age: 34, size: 76 }) +
      `<span><b>${esc(e.who)}${e.read ? ' reads the bell' : e.ask ? ' asks' : ''}</b><q>${esc(e.text)}</q></span>`;
    $('#speech').className = 'on' + (e.read ? ' read' : '') + (e.ask ? ' asks' : '');
    G.snd.voice(e.read);
  }
  $('#speech').onclick = () => {
    const e = speech.on;
    if (!e) return;
    if (e.ask) {
      fly(e.x, e.z, 46);
      if (has(e.ask)) setTool(e.ask);
    } else {
      const u = view.unit(e.id, 'p');
      if (u) {
        select('p' + e.id);
        fly(u.x, u.z, 26);
      }
    }
    speech.t = Math.min(speech.t, 1.2);
  };

  /* ---------- what a sign did to the people who saw it ---------- */
  const floats = [];
  function float(e) {
    if (e.s === 'harvest' || floats.length > 4) return;
    const d = document.createElement('div'),
      m = e.d
        ? 'They look to the sea'
        : Math.abs(e.shift) < 0.008
          ? `${e.n} ${e.n === 1 ? 'person' : 'people'} took it as a ${e.v > 0 ? 'good' : 'bad'} sign`
          : e.shift > 0
            ? 'High ground feels safer to them'
            : 'The shore feels safer to them';
    d.className = 'float ' + (e.d ? 'sea' : e.shift < -0.008 || (e.v < 0 && e.shift < 0.008) ? 'bad' : 'good');
    d.innerHTML = `<b>${esc(capital(SIGN[e.s] || e.s))}</b><br>${esc(m)}`;
    d.style.opacity = 0;
    $('#floats').append(d);
    floats.push({ d, x: e.x, z: e.z, t: 0 });
  }
  function moveFloats(dt) {
    const put = [];
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      if (f.t > 3.6) {
        f.d.remove();
        floats.splice(i, 1);
        continue;
      }
      const q = view.project(f.x, view.ground(f.x, f.z) + 5, f.z),
        w = (f.w = f.w || f.d.offsetWidth),
        y0 = q.y - f.t * 9;
      let y = y0;
      for (let k = 0; k < 5; k++) {
        const hit = clash(used, q.x, y, w, 42) || clash(put, q.x, y, w, 42);
        if (!hit) break;
        y = hit.y - hit.h - 4;
      }
      put.push({ x: q.x, y, w, h: 42 });
      const o = y0 - y;
      f.o = f.o === undefined ? o : f.o + (o - f.o) * Math.min(1, dt * 7);
      f.d.style.transform = `translate(${q.x.toFixed(1)}px,${(y0 - f.o).toFixed(1)}px) translate(-50%,-100%)`;
      f.d.style.opacity = q.ok && !hidden({ x: q.x, y }) ? Math.min(1, f.t * 5, (3.6 - f.t) * 1.5) : 0;
    }
  }

  /* ---------- events ---------- */
  const GOLD = [2.2, 1.5, 0.5],
    RED = [2, 0.4, 0.25],
    AQUA = [0.4, 1.7, 1.9];
  let spentT = 0,
    quiet = 0;
  const near = (x, z) => clamp(1.3 - Math.hypot(x - view.look.x, z - view.look.z) / (40 + view.look.dist), 0, 1),
    gy = (x, z) => view.ground(x, z);
  function event(e) {
    const st = view.stage,
      sky = view.sky,
      snd = G.snd,
      y = e.x !== undefined ? gy(e.x, e.z) : 0,
      n = e.x !== undefined ? near(e.x, e.z) : 1;
    if (tut) tut.event(e);
    if (quiet && e.k !== 'log') return;
    switch (e.k) {
      case 'log':
        S.chron.push({ t: e.t, text: e.text, x: e.x, z: e.z, w: e.w });
        if (S.chron.length > 600) S.chron.splice(80, 1);
        if (e.w > 2 && !tut && !/^The (Landing|Long Ebb|Waking)\.$/.test(e.text)) {
          say(e.text);
          badge('log', 1);
        }
        break;
      case 'bolt':
        sky.bolt(e.x, y, e.z);
        st.burst(1, e.x, y + 0.2, e.z, 26, { v: 3.4, up: 3.2, life: 0.8, size: 0.07, c: [3, 3, 4.5], g: 7 });
        st.burst(0, e.x, y + 0.3, e.z, 8, { v: 0.8, up: 0.9, life: 2, size: 0.4, grow: 0.7, c: [0.3, 0.28, 0.26], a: 0.6 });
        if (still) sky.flash.value *= 0.3;
        else view.shake(0.5 * n);
        snd.thunder(n);
        break;
      case 'light':
        sky.shaft(e.x, y, e.z);
        st.ringAt(e.x, e.z, 13, [1.6, 1.3, 0.6], 2.2);
        snd.shine();
        break;
      case 'answer':
        st.burst(1, e.x, y + 0.4, e.z, 60, { v: 1.8, up: 2.3, life: 2.4, size: 0.07, c: GOLD, w: 7, h: 0.5 });
        st.ringAt(e.x, e.z, 12, GOLD, 1.8);
        snd.good();
        break;
      case 'sign':
        float(e);
        st.ringAt(e.x, e.z, 9, e.d ? AQUA : e.v > 0 ? [1, 0.85, 0.4] : [1, 0.35, 0.25], 1.3);
        e.d ? snd.sea() : e.v > 0 ? snd.pluck(660, 0.05) : snd.pluck(165, 0.07);
        break;
      case 'feel': {
        const u = view.unit(e.id, 'p');
        if (u)
          st.burst(1, u.x, u.y + 0.5, u.z, 5, {
            v: 0.2,
            up: 0.8,
            life: 1.3,
            size: 0.06,
            c: e.d ? AQUA : e.v > 0 ? GOLD : RED,
            w: 0.2,
          });
        break;
      }
      case 'creed':
        st.ringAt(e.x, e.z, 7, e.v > 0 ? GOLD : RED, 2);
        snd.creed();
        badge('creed', 1);
        break;
      case 'birth':
        st.burst(1, e.x, y + 0.5, e.z, 10, { v: 0.4, up: 1, life: 1.6, size: 0.05, c: [1.8, 1.4, 1.1] });
        snd.pluck(784, 0.04 * n);
        snd.pluck(988, 0.03 * n, 0.12);
        break;
      case 'death':
        st.burst(1, e.x, y + 0.4, e.z, 9, { v: 0.1, up: 1.3, life: 3.2, size: 0.07, c: [0.9, 1.05, 1.3], w: 0.3 });
        snd.pluck(147, 0.06 * n, 0, 2.6);
        break;
      case 'craft':
        say(`${e.name} has learned something: ${CRAFTS[e.c].name.toLowerCase()}.`);
        alert('craft' + e.v + e.c, {
          icon: 'star',
          title: CRAFTS[e.c].name,
          text: `${e.name}, from ${CRAFTS[e.c].from}`,
          x: e.x,
          z: e.z,
          life: 16,
        });
        st.ringAt(e.x, e.z, 9, GOLD, 2);
        snd.good();
        break;
      case 'built':
        st.burst(0, e.x, y + 0.2, e.z, 16, { v: 1, up: 0.5, life: 1.6, size: 0.3, grow: 0.5, c: [0.6, 0.52, 0.4], a: 0.5 });
        break;
      case 'fall':
        st.burst(0, e.x, y + 0.4, e.z, 20, { v: 1.2, up: 0.8, life: 2, size: 0.35, grow: 0.6, c: [0.5, 0.42, 0.32], a: 0.6 });
        snd.crack(n);
        break;
      case 'bell':
        bell(e);
        break;
      case 'toll':
        ringBell(e.x, e.z, e.id);
        break;
      case 'frag':
        speak({ who: e.who, face: e.face, text: e.text, read: 1 });
        badge('story', 1);
        break;
      case 'song':
        alert('song' + e.id, {
          icon: 'song',
          tone: 'sea',
          title: `${e.name} is walking into the sea`,
          text: 'Any sign from you will wake them',
          at: () => view.unit(e.id, 'p'),
          id: e.id,
          tool: has('light') ? 'light' : 'rain',
          life: 60,
          dist: 34,
          song: 1,
        });
        snd.song();
        if (speed > 1) setSpeed(1);
        break;
      case 'woken':
        unalert('song' + e.id);
        st.burst(1, e.x, y + 0.5, e.z, 30, { v: 0.8, up: 1.5, life: 2, size: 0.06, c: GOLD });
        snd.good();
        break;
      case 'taken':
        unalertAt(e.name);
        st.burst(0, e.x, S.sl + 0.1, e.z, 12, { v: 0.5, up: 0.3, life: 2, size: 0.3, grow: 0.5, c: [0.8, 0.95, 1], a: 0.5 });
        snd.sea();
        break;
      case 'rise':
        alert('rise', {
          icon: 'wave',
          tone: 'bad',
          title: 'It is coming up',
          text: 'Strike it with a Bolt, or draw it off with Light',
          at: () => S.deep && { x: S.deep[0], z: S.deep[1] },
          tool: 'bolt',
          life: 11,
          dist: 60,
        });
        snd.deep();
        view.shake(0.5);
        if (speed > 1) setSpeed(1);
        break;
      case 'wave':
        st.ringAt(e.x, e.z, 26, [1, 1.3, 1.4], 2.6);
        view.shake(0.9 * n + 0.2);
        snd.wave(1);
        unalert('rise');
        break;
      case 'dive':
        st.ringAt(e.x, e.z, 14, [0.7, 1.2, 1.3], 2);
        st.burst(0, e.x, S.sl + 0.1, e.z, 30, {
          v: 3,
          up: 1.8,
          life: 1.8,
          size: 0.5,
          grow: 0.7,
          c: [0.95, 1, 1],
          a: 0.5,
          w: 6,
          g: 2,
        });
        snd.wave(0.5 * n);
        unalert('rise');
        break;
      case 'erupt':
        view.shake(1);
        snd.rumble(1);
        alert('erupt', { icon: 'quench', tone: 'bad', title: 'Cinder is erupting', x: e.x, z: e.z, life: 16, dist: 90 });
        break;
      case 'rumble':
        view.shake(0.4 * n + 0.1);
        snd.rumble(0.4);
        break;
      case 'steam':
        if (Math.random() < 0.3)
          st.emit(0, e.x, y + 0.3, e.z, { v: 0.2, up: 1.5, life: 4, size: 0.5, grow: 0.9, c: [0.95, 0.97, 1], a: 0.5, wind: 1 });
        break;
      case 'slide': {
        for (let k = 0; k < 26; k++) {
          const q = Math.random(),
            x = e.x + (e.x2 - e.x) * q,
            z = e.z + (e.z2 - e.z) * q;
          st.emit(0, x, gy(x, z) + 0.3, z, { v: 1.4, up: 0.7, life: 2.6, size: 0.5, grow: 0.9, c: [0.95, 0.97, 1], a: 0.6 });
        }
        snd.rumble(0.3 * n);
        break;
      }
      case 'spout':
        snd.wind2(n);
        break;
      case 'codex':
        if (tut) break;
        alert('codex', {
          icon: 'star',
          tone: 'gold',
          title: 'Discovered: ' + CODEX[e.c][0].toLowerCase(),
          text: CODEX[e.c][1],
          x: e.x,
          z: e.z,
          life: 12,
        });
        badge('codex', 1);
        snd.shine();
        if (e.c === 'rainbow') sky.bowAt(e.x, e.z);
        break;
      case 'goal':
        goalDone(e);
        break;
      case 'great':
        great();
        break;
      case 'chapter':
        chapter(e.n);
        break;
      case 'ending':
        ending(e);
        break;
      case 'say':
        speak(e);
        break;
      case 'ask':
        speak({ ...e, ask: e.tool });
        alert('ask', {
          icon: 'ear',
          tone: 'gold',
          title: `${e.who} is asking for proof`,
          text: `${TOOLS[e.tool].name}, at the marked place`,
          x: e.x,
          z: e.z,
          tool: e.tool,
          life: 62,
          ask: 1,
        });
        break;
      case 'askover':
        unalert('ask');
        if (e.ok) {
          st.burst(1, e.x, y + 0.3, e.z, 40, { v: 1.2, up: 2, life: 2.2, size: 0.06, c: GOLD, w: 5 });
          snd.good();
        }
        break;
      case 'gift':
        alert('gift', {
          icon: 'wave',
          tone: 'sea',
          title: 'A gift from the sea',
          text: `${e.name} thinks it is loved`,
          x: e.x,
          z: e.z,
        });
        snd.sea();
        break;
      case 'aid':
        st.ringAt(e.tx, e.tz, 6, GOLD, 1.6);
        break;
      case 'escaped':
        snd.good();
        break;
      case 'wreck':
        snd.crack(n);
        break;
      case 'sail':
        snd.pluck(330, 0.04 * n);
        break;
      case 'newcomers':
        alert('new', {
          icon: 'boat',
          tone: 'gold',
          title: 'A boat from somewhere else',
          text: `${e.n} people have come to live in ${e.name}`,
          x: e.x,
          z: e.z,
          life: 18,
        });
        st.ringAt(e.x, e.z, 10, GOLD, 2);
        snd.good();
        break;
      case 'spent':
        if (S.t - spentT > 25) {
          spentT = S.t;
          say('Your sway is spent. It comes back with time and faith.');
          $('#sway').animate?.([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], {
            duration: 90,
            iterations: 3,
          });
          snd.dull();
        }
        break;
    }
  }
  function unalertAt(name) {
    for (const [k, a] of alerts) if (a.song && a.title.startsWith(name + ' ')) unalert(k);
  }
  function bell(e) {
    if (e.who === 'The sea') {
      alert('bell' + e.id, {
        icon: 'bell',
        tone: 'bad',
        title: 'The sea has taken a bell',
        text: 'It has washed up on the shore',
        x: e.x,
        z: e.z,
        life: 18,
      });
      G.snd.sea();
    } else if (e.st === 'found') {
      alert('bell' + e.id, {
        icon: 'bell',
        tone: 'gold',
        title: `${e.who} has seen a bell`,
        text: S.story.ch > 1 ? 'They will fetch it when hands are free' : 'It is too heavy to move, for now',
        x: e.x,
        z: e.z,
        life: 18,
      });
      G.snd.bell(e.id, 0.25);
    } else if (e.st === 'moving') {
      alert('bell' + e.id, {
        icon: 'bell',
        tone: 'gold',
        title: 'A bell is on the move',
        text: `${e.who} and the others are hauling it home`,
        at: () => ({ x: S.bells[e.id][0], z: S.bells[e.id][1] }),
        life: 18,
      });
    } else if (e.st === 'home') {
      ringBell(e.x, e.z, e.id);
      alert('bell' + e.id, { icon: 'bell', tone: 'gold', title: `${e.name} hangs a bell`, x: e.x, z: e.z, life: 16 });
    }
    badge('story', 1);
  }
  function ringBell(x, z, i) {
    view.stage.ring(S.bells.findIndex(b => Math.hypot(b[0] - x, b[1] - z) < 1));
    for (let k = 0; k < 4; k++) setTimeout(() => view.stage.ringAt(x, z, 18 + k * 16, [1.5, 1.1, 0.45], 3), k * 420);
    G.snd.bell(i, 0.5);
  }
  G.ringBell = ringBell;
  const NEWS = {
    wind: 'Drag across the land or the sea to push the air. It carries clouds, seeds, fire and boats.',
    light: 'Tap to send down a shaft of light. Everyone near it takes it as a good sign, and the curious walk over to see.',
    chill: 'Hold to cool the air. Rain turns to snow, snow waters the slopes in spring, and cold air on the sea makes fog.',
    raise: 'Turn a river, lift a village, or build a road across the sea floor. Costly, and people fear shaking ground.',
    bloom: 'Hold it over fields and woods to make them grow. Also cures burnt and salted soil.',
    bolt: 'Tap to throw lightning where you like. No cloud needed. It starts fires.',
    swell: 'Drag across the sea to push the water itself.',
  };
  function goalDone(e) {
    const c = $('#news');
    G.snd.fanfare();
    badge('story', 1);
    const t = e.gift.filter(q => NEWS[q])[0];
    c.innerHTML = `<b>${esc(e.title)}: done</b><p>${esc(e.got)}</p>${e.gift.length ? `<div class="gift">${e.gift.map(q => `<i style="--c:${TINT[q]}">${svg(IC[q])}</i>`).join('')}<p>${NEWS[t] || ''}</p></div>` : ''}<button class="go">${e.gift.length ? 'Got it' : 'Good'}</button>`;
    if (!e.got && !e.gift.length) return;
    c.hidden = false;
    c.classList.add('on');
    clearTimeout(goalDone.t);
    goalDone.t = setTimeout(
      () => {
        c.hidden = true;
      },
      e.gift.length ? 24000 : 9000,
    );
    c.querySelector('button').onclick = () => {
      c.hidden = true;
      if (e.gift[0]) setTool(e.gift[0]);
      refocus();
    };
    const v = S.villages[0];
    if (v) view.stage.burst(1, v.x, gy(v.x, v.z) + 0.5, v.z, 80, { v: 2.4, up: 3, life: 2.8, size: 0.07, c: GOLD, w: 8 });
    lockH = '';
  }
  function chapter(n) {
    save();
    const s = n === 2 ? 'ebb' : 'waking';
    view.lineOn = 0;
    if (tut || quiet) return;
    const sp = speed || 1;
    setSpeed(1);
    film.play(TB.Scenes[s](G), () => {
      setSpeed(sp);
      view.stage.peek = 0;
    });
    G.snd.mood(n);
  }
  function great() {
    if (tut || quiet || film.on) return;
    const sp = speed;
    setSpeed(1);
    film.play(TB.Scenes.tide(G), () => setSpeed(Math.min(sp || 1, 1)));
    G.snd.rumble(0.5);
  }
  function ending(e) {
    G.ended = e;
    ended = true;
    setSpeed(1);
    G.snd.mood(e.e === 'lost' ? 5 : 4);
    save();
    film.play(TB.Scenes.ending(G, e), () => {
      setSpeed(1);
      finish(e);
    });
  }

  /* ---------- the last page ---------- */
  function finish(e) {
    const T = {
        ring: 'It sleeps',
        sail: 'Over the horizon',
        stand: 'They would not be moved',
        few: 'A few were left',
        lost: 'The islands are quiet',
      },
      h = S.reel;
    $('#end h2').textContent = T[e.e] || 'The end';
    const L = S.story,
      big = [
        [e.e === 'sail' ? e.sailed : e.pop, e.e === 'sail' ? 'sailed away' : 'came through it'],
        [S.stats.answered || 0, 'prayers answered'],
        [S.stats.born || 0, 'born here'],
        [Object.keys(L.codex).length + ' of ' + Object.keys(CODEX).length, 'discoveries'],
      ];
    $('#endB').innerHTML =
      `<div class="endgrid"><div>${(e.epi || []).map(p => `<p>${esc(p)}</p>`).join('')}<div class="big">${big.map(b => `<div><b>${b[0]}</b>${b[1]}</div>`).join('')}</div></div><figure><canvas id="reel" aria-label="The islands over the years"></canvas><figcaption></figcaption></figure></div>`;
    open('end');
    if (map.reel.length > 1)
      TB.replay($('#reel'), map.reel, (q, k) => {
        $('#end figcaption').textContent = `${when(q.t)}: ${q.pop} people`;
      });
    else $('#end figure').hidden = true;
  }

  /* ---------- pointer, wheel and keys ---------- */
  const cv = $('#world'),
    P = new Map();
  let pinch = null,
    moved = 0;
  const live = () => playing && !film.on,
    drop = () => {
      if (G.hold) {
        G.hold = null;
        link && link.post({ k: 'hold', h: null });
      }
    },
    refocus = () => cv.focus({ preventScroll: true });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    if (!live()) return;
    try {
      cv.setPointerCapture(e.pointerId);
    } catch (q) {
      /* pointer already gone */
    }
    refocus();
    P.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button });
    moved = 0;
    if (P.size === 2) {
      drop();
      pinch = null;
      return;
    }
    hover = { x: e.clientX, y: e.clientY };
    const T = TOOLS[G.tool];
    if (e.button !== 0 || G.tool === 'look' || e.shiftKey) return;
    const p = view.pick(e.clientX, e.clientY);
    if (!p) return;
    if (tut && !tut.tools.includes(G.tool)) return;
    if (T.tap) {
      link.post({ k: 'hold', h: { tool: G.tool, x: p.x, z: p.z, dx: 0, dz: 0 } });
      return;
    }
    G.hold = { tool: G.tool, x: p.x, z: p.z, dx: 0, dz: 0, at: performance.now() };
  });
  cv.addEventListener('pointermove', e => {
    hover = { x: e.clientX, y: e.clientY };
    const p = P.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (!live()) return;
    if (P.size === 2) {
      const [a, b] = [...P.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y),
        an = Math.atan2(a.y - b.y, a.x - b.x),
        mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2;
      if (pinch) {
        view.zoom(pinch.d / Math.max(20, d));
        let q = an - pinch.an;
        q -= Math.round(q / 6.2832) * 6.2832;
        view.want.yaw += q;
        view.pan(mx - pinch.mx, my - pinch.my);
      }
      pinch = { d, an, mx, my };
      return;
    }
    if (p.b === 2 || p.b === 1) view.turn(dx, dy);
    else if (G.tool === 'look' || e.shiftKey) {
      if (moved > 4) {
        view.pan(dx, dy);
        if (S.follow) {
          S.follow = 0;
          view.follow = null;
          dirtyPanel = true;
        }
      }
    }
  });
  const up = e => {
    const p = P.get(e.pointerId);
    P.delete(e.pointerId);
    pinch = null;
    drop();
    if (p && e.type === 'pointerup' && live() && G.tool === 'look' && moved < 7 && p.b === 0) choose(e.clientX, e.clientY);
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse') hover = null;
  });
  cv.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      if (live()) view.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0017), e.clientX, e.clientY);
    },
    { passive: false },
  );
  function choose(x, y) {
    const u = view.near(x, y, (touch ? 34 : 26) * (tut ? 2 : 1)); // easier to hit while learning
    let k = null;
    if (u) k = u.k === 'bell' ? 'B' + u.id : u.k + u.id;
    else {
      const p = view.pick(x, y);
      if (p) {
        const h = view.stage.hut.find(q => Math.hypot(q[1] - p.x, q[2] - p.z) < 1.8),
          v = h ? S.villages.find(q => q.id === h[4]) : S.villages.find(q => Math.hypot(q.x - p.x, q.z - p.z) < 2.2);
        k = v ? 'v' + v.id : 't' + p.x.toFixed(1) + ',' + p.z.toFixed(1);
      }
    }
    if (tut && !(k && k[0] === 'p')) return;
    G.snd.tick();
    select(k);
  }
  const keys = new Set();
  addEventListener('keydown', e => {
    if (/INPUT|SELECT/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (film.on) {
      if (k === 'escape' || k === ' ' || k === 'enter') {
        e.preventDefault();
        film.skip();
      }
      return;
    }
    if (!playing) {
      if (k === 'escape' && !$('#menu').hidden) close();
      return;
    }
    const i = '1234567890-'.indexOf(k);
    if (i >= 0 && LIST[i]) {
      if (!tut || tut.tools.includes(LIST[i])) setTool(LIST[i]);
    } else if (k === ' ' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      setSpeed(speed ? 0 : 1);
    } else if (k === 'h') document.body.classList.toggle('clean');
    else if (k === 'l') showLine();
    else if (k === 'm') document.body.classList.toggle('mapped');
    else if (k === 'escape') {
      if (document.body.classList.contains('clean')) document.body.classList.remove('clean');
      else if (sel || document.body.classList.contains('open')) {
        document.body.classList.remove('open');
        select(null, false);
      } else if (G.tool !== 'look') setTool('look');
      else openMenu();
    } else keys.add(k);
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => {
    keys.clear();
    drop();
  });
  addEventListener('click', e => {
    if (playing && e.detail && e.target.closest('#clock,#dock,#goals,#alerts')) refocus();
  });
  $('#map').addEventListener('pointerdown', e => {
    const go = q => {
      const r = $('#map').getBoundingClientRect();
      view.go(
        {
          x: clamp((q.clientX - r.left) / r.width, 0, 1) * N,
          z: clamp((q.clientY - r.top) / r.height, 0, 1) * N,
          dist: Math.min(view.want.dist, 120),
        },
        0.7,
      );
    };
    go(e);
  });

  /* ---------- the tool in hand, once per frame ---------- */
  const DRAG = { wind: [0.16, 0.05, 0.03], swell: [0.62, 0.12, 0.2] };
  function brush(dt) {
    const c = view.stage.cursor,
      t = G.tool,
      H = G.hold,
      st = view.stage;
    c.on = 0;
    view.stage.windOn += ((t === 'wind' && playing ? 1 : 0) - view.stage.windOn) * Math.min(1, dt * 3);
    if (!live() || t === 'look' || !hover || (touch && !P.size)) {
      if (H && !live()) drop();
      return;
    }
    const p = view.pick(hover.x, hover.y);
    if (!p) return;
    c.on = 1;
    c.x = p.x;
    c.z = p.z;
    c.r = RAD[t];
    c.c = rgb(TINT[t]).map(v => v * 1.2);
    c.style = TOOLS[t].tap ? 2 : 0;
    if (!H) return;
    if (TOOLS[t].drag) {
      const l = Math.hypot(p.x - H.px, p.z - H.pz) || 0;
      if (H.px === undefined) {
        H.px = p.x;
        H.pz = p.z;
      } else if (l > 0.12) {
        const [mx, a, b] = DRAG[t],
          m = Math.min(mx, a + l * b);
        H.dx = ((p.x - H.px) / l) * m;
        H.dz = ((p.z - H.pz) / l) * m;
        H.px = p.x;
        H.pz = p.z;
        H.push = 1;
      } else {
        H.dx *= 0.9;
        H.dz *= 0.9;
      }
    }
    H.x = p.x;
    H.z = p.z;
    if ((H.n = (H.n || 0) + dt) > 0.045 || !H.sent) {
      H.n = 0;
      H.sent = 1;
      link.post({ k: 'hold', h: { tool: t, x: p.x, z: p.z, dx: H.dx, dz: H.dz } });
    }
    if (S.sway < 1) return;
    const r = RAD[t],
      q = () => {
        const a = Math.random() * 6.283,
          d = Math.sqrt(Math.random()) * r;
        return [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d];
      },
      many = n => {
        let k = n * dt;
        k = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
        return k;
      };
    if (t === 'warm')
      for (let k = many(46); k--;) {
        const [x, z] = q();
        st.emit(1, x, gy(x, z) + 0.1, z, { v: 0.1, up: 1.5, life: 1.7, size: 0.05, c: [2, 1, 0.35], a: 0.7 });
      }
    else if (t === 'chill')
      for (let k = many(52); k--;) {
        const [x, z] = q();
        st.emit(1, x, gy(x, z) + 3 + Math.random() * 3, z, {
          v: 0.3,
          up: -1.1,
          life: 2.2,
          size: 0.05,
          c: [1, 1.35, 1.9],
          a: 0.75,
        });
      }
    else if (t === 'rain')
      for (let k = many(22); k--;) {
        const [x, z] = q();
        st.emit(0, x, 19 + Math.random() * 3, z, {
          v: 0.4,
          up: 0.3,
          life: 2.4,
          size: 1.3,
          grow: 0.8,
          c: [0.8, 0.85, 0.92],
          a: 0.22,
        });
      }
    else if (t === 'bloom')
      for (let k = many(40); k--;) {
        const [x, z] = q(),
          w = Math.random() < 0.5;
        st.emit(w ? 2 : 1, x, gy(x, z) + 0.1, z, {
          v: 0.35,
          up: 1.1,
          life: 2.2,
          size: w ? 0.07 : 0.045,
          c: w ? [1, 0.62, 0.75] : [1.2, 1.8, 0.6],
          a: 0.9,
          g: w ? 0.35 : 0,
        });
      }
    else if (t === 'raise' || t === 'lower') {
      for (let k = many(26); k--;) {
        const [x, z] = q();
        st.emit(0, x, gy(x, z) + 0.1, z, { v: 0.6, up: 0.8, life: 1.4, size: 0.22, grow: 0.5, c: [0.62, 0.52, 0.38], a: 0.5 });
      }
      view.shakeA = Math.max(view.shakeA, still ? 0 : 0.1);
    } else if (t === 'swell' && H.push)
      for (let k = many(30); k--;) {
        const [x, z] = q();
        st.emit(0, x, S.sl + 0.15, z, {
          v: 0.4,
          vx: H.dx * 9,
          vz: H.dz * 9,
          up: 0.9,
          life: 1.2,
          size: 0.16,
          grow: 0.3,
          c: [0.95, 1, 1],
          a: 0.5,
          g: 1.6,
        });
      }
  }

  /* ---------- pages over the game ---------- */
  function open(id) {
    sheet = id;
    if (id !== 'intro') save();
    playing = false;
    drop();
    for (const q of ['intro', 'menu', 'end']) $('#' + q).hidden = q !== id;
    $('#veil').className = id;
    $('#veil').hidden = false;
    document.body.classList.add('veiled');
  }
  function close() {
    $('#veil').hidden = true;
    document.body.classList.remove('pre', 'veiled');
    playing = true;
    sheet = '';
    refocus();
  }
  function openMenu() {
    $('#seed').value = seed;
    open('menu');
    const b = $('#mOld');
    b.hidden = true;
    store.get('earlier').then(e => {
      if (e && e.meta) {
        b.textContent = `Your earlier islands (${e.meta.pop} people, year ${Math.floor(e.meta.t / YEAR) + 1})`;
        b.hidden = false;
      }
    });
  }
  function start(teach) {
    G.snd.start(set);
    G.snd.mood(S.story.ending !== 'none' ? 4 : S.story.ch);
    close();
    quiet = 0;
    locks();
    setTool('look');
    const v = S.villages[0];
    if (S.t > 5 || !v) {
      if (v) fly(v.x, v.z, 90);
      setSpeed(1);
      return;
    }
    G.cmd('grace', 1);
    setSpeed(0);
    film.play(TB.Scenes.opening(G), () => {
      if (teach) {
        tut = new TB.Tutorial(G);
      } else {
        G.cmd('grace', 0);
        view.go({ x: v.x, z: v.z, dist: 60, pitch: 0.55 }, 1.6);
        setSpeed(1);
      }
    });
  }
  G.taught = () => {
    tut = null;
    lockH = '';
    locks();
    setTool('look');
    setSpeed(1);
    hud();
    save();
  };
  $('#begin').onclick = () => (S.t > 5 ? fresh(0, () => start(true)) : start(true));
  $('#quick').onclick = () => (S.t > 5 ? fresh(0, () => start(false)) : start(false));
  $('#resume').onclick = () => start(false);
  $('#mTut').onclick = () => {
    open('intro');
    fresh(0, () => start(true));
  };
  $('#menuB').onclick = openMenu;
  $('#mOld').onclick = goBack;
  $('#mBack').onclick = close;
  $('#eGo').onclick = close;
  $('#eNew').onclick = () => {
    open('intro');
    fresh(0, () => start(false));
  };
  $('#lesson .next').onclick = () => tut && tut.next();
  $('#lesson .skip').onclick = () => tut && tut.end();
  $('#mNew').onsubmit = e => {
    e.preventDefault();
    const n = parseInt($('#seed').value, 10);
    open('intro');
    fresh(n && n !== seed ? n : newSeed(), () => start(false));
  };
  const applySet = () => {
    $$('[name=q]').forEach(r => {
      r.checked = r.value === set.q;
    });
    $('#vol').value = set.vol;
    $('#mus').checked = !!set.music;
    G.snd.level(set);
  };
  $('#menu').addEventListener('input', e => {
    const t = e.target;
    if (t.name === 'q') {
      set.q = t.value;
      tier();
    } else if (t.id === 'vol') set.vol = +t.value;
    else if (t.id === 'mus') set.music = t.checked ? 1 : 0;
    else return;
    G.snd.start(set);
    G.snd.level(set);
    store.keep();
  });
  function guess() {
    const r = view ? view.gfx.r : null;
    let n = '';
    try {
      const c = r ? r.getContext() : document.createElement('canvas').getContext('webgl2'),
        x = c.getExtension('WEBGL_debug_renderer_info');
      n = x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : '';
    } catch (e) {
      /* no hint available */
    }
    G.gpu = n;
    return /swiftshader|llvmpipe|software|basic render/i.test(n) || (touch && Math.min(screen.width, screen.height) < 500)
      ? 'low'
      : /intel|uhd|iris|vega|radeon\(tm\) graphics|mali|adreno|apple gpu/i.test(n) || touch
        ? 'medium'
        : 'high';
  }
  function tier() {
    change(set.q === 'auto' ? guess() : set.q);
    view.gfx.fixed = 0;
  }
  const ORDER = ['low', 'medium', 'high'],
    sized = t => (set.size && set.size[t]) || [1, 0]; // the size of picture that ran smoothly last time
  let easy = 0,
    fell = null,
    next = ''; // the quality level being made ready
  function change(t, size = sized(t)) {
    next = t;
    return view.prep(t).then(() => {
      if (next !== t) return;
      next = '';
      if (view.gfx.tier !== t) view.setTier(t, size);
    });
  }
  function tune(dt) {
    if (g.TB_MANUAL || document.hidden) return;
    const x = view.gfx;
    if (x.pace(dt)) {
      set.size = { ...set.size, [x.tier]: [x.scale, x.pc.bad].map(q => +q.toFixed(3)) };
      store.keep();
    }
    if (set.q !== 'auto' || next) return;
    if (x.slow > 1) {
      const { tier, ms } = x,
        i = ORDER.indexOf(tier);
      x.slow = 0;
      easy = -1e9;
      if (i > 0) change(ORDER[i - 1]).then(() => (fell = { from: tier, ms, t: 8 }));
    } else if (fell && (fell.t -= dt) < 0) {
      if (x.ms > fell.ms * 0.95) {
        // no faster, so something else sets the pace, such as a battery saver. Then it may as well look good.
        view.setTier(fell.from);
        x.fixed = 1;
      }
      fell = null;
    } else if (playing && x.scale >= 1 && x.ms < 9.5 && (easy += dt) > 20 && x.tier === 'medium') {
      easy = -1e9;
      change('high');
    }
  }

  /* ---------- the loop ---------- */
  let landT = 0;
  function loop(dt) {
    frames++;
    if (!loaded) return;
    const run = film.on ? 1 : !playing ? (sheet === 'end' ? 0.5 : 0) : tut ? (tut.runs ? 1 : 0) : speed;
    if (link.speed !== run) link.setSpeed(run);
    const f = link.frame(dt);
    if (keys.size && live()) {
      const k = dt * 620,
        q = c => keys.has(c);
      if (q('a') || q('arrowleft')) view.pan(k, 0);
      if (q('d') || q('arrowright')) view.pan(-k, 0);
      if (q('w') || q('arrowup')) view.pan(0, k);
      if (q('s') || q('arrowdown')) view.pan(0, -k);
      if (q('q')) view.turn(k * 0.35, 0);
      if (q('e')) view.turn(-k * 0.35, 0);
    }
    view.gfx.focusAmt = film.on || !playing ? 1 : 0.5;
    view.peer = film.on || !playing ? 0 : 1;
    view.orbit = !playing && !still ? 0.025 : 0;
    const wide = view.w > 900;
    view.offX = (!playing && sheet === 'intro' && wide ? view.w * 0.14 : 0) + 0;
    brush(dt);
    if (!tut && !film.on) view.lineOn = playing ? lineWant : 0;
    film.update(dt);
    marks();
    view.frame(dt, f);
    if (tut && playing && !film.on) tut.update(dt);
    speechStep(dt);
    if (playing) {
      labels();
      moveFloats(dt);
    }
    for (const [k, a] of alerts) {
      if (!film.on) a.t -= dt;
      const gone = a.song && a.t < 50 && !view.unit(a.id, 'p');
      if (a.t <= 0 || gone) unalert(k);
    }
    if (frames % 8 === 0 && playing) hud();
    if (dirtyPanel && frames % 6 === 0) panel();
    landT += dt;
    if (landT > 0.9) {
      landT = 0;
      map.land(view.land, S.t, S.story.line, S.pop, S.sl);
    }
    if (frames % 5 === 0 && playing)
      map.draw(dt * 5, {
        villages: S.villages,
        boats: S.boats,
        bells: S.bells.filter(b => b[5] || b[2] !== 'lost'),
        line: S.story.line,
        marks: S.marks,
        look: view.look,
      });
    toast(dt);
    if (frames % 20 === 0) ambience();
    if (playing && performance.now() - lastSave > 30000 && !film.on) save();
    tune(dt);
  }
  function marks() {
    const m = view.stage.marks;
    m.length = 0;
    S.marks.length = 0;
    if (sel) {
      const id = +sel.slice(1),
        u =
          sel[0] === 'v'
            ? S.villages.find(v => v.id === id)
            : sel[0] === 'p' || sel[0] === 'd' || sel[0] === 'f' || sel[0] === 'b'
              ? view.unit(id, sel[0])
              : sel[0] === 'B' && S.bells[id]
                ? { x: S.bells[id][0], z: S.bells[id][1] }
                : null;
      if (u)
        m.push({
          x: u.x,
          z: u.z,
          r: sel[0] === 'v' ? 7 : sel[0] === 'b' ? 2.4 : sel[0] === 'B' ? 1.6 : 0.7,
          c: [1, 0.85, 0.5],
          a: 0.8,
          style: 0,
        });
    }
    for (const a of alerts.values()) {
      if (!a.ask && !a.song && a.tone !== 'bad') continue;
      const p = a.at ? a.at() : a;
      if (!p) continue;
      const c = a.ask ? [1.6, 1.2, 0.4] : a.song ? [0.4, 1.6, 1.8] : [2, 0.5, 0.3];
      m.push({ x: p.x, z: p.z, r: a.ask ? 6.5 : a.song ? 2.2 : 12, c, a: 0.9, style: 2 });
      S.marks.push({ x: p.x, z: p.z, c: a.ask ? '#ffd27a' : a.song ? '#7fe3f4' : '#ff6a55' });
    }
  }
  function toast(dt) {
    sayT -= dt;
    const el = $('#say');
    if (film.on) return;
    if (sayT < 0 && sayQ.length) {
      el.textContent = sayQ.shift()[0];
      el.classList.add('on');
      sayT = 3 + el.textContent.length * 0.045;
    } else if (sayT < 0.7) el.classList.remove('on');
    saying = el.classList.contains('on');
  }
  function ambience() {
    const L = view.look,
      a = G.airAt(L.x, L.z),
      w = view.stage.windAt(L.x, L.z),
      z = clamp(70 / L.dist, 0.25, 1.5),
      sea = clamp(1.4 - Math.abs(view.land.hAt(L.x, L.z) - S.sl) * 0.25, 0.15, 1);
    G.snd.update({
      wind: Math.hypot(w[0], w[1]) * z + S.tempest * 0.5 || 0,
      rain: (a ? a[1] / 255 : 0) * z,
      fire: Math.min(1, view.stage.burn.length / 60) * z,
      sea: sea * z,
      night: S.day < 0.2 || S.day > 0.8 ? 1 : 0,
      deep: S.deep ? S.deep[3] : 0,
      tempest: S.tempest || 0,
    });
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
    last = now;
    loop(dt);
  }

  async function boot() {
    document.body.classList.add('pre', 'veiled');
    store.prefs();
    const fail = t => {
      $('#load').innerHTML = `<span>${t}</span>`;
      $('#load').hidden = false;
    };
    if (!g.THREE) return fail('The 3D library did not load. Check your connection and reload the page.');
    try {
      const t = set.q === 'auto' ? guess() : set.q;
      view = G.view = new TB.View(cv, t, sized(t));
    } catch (e) {
      console.error(e);
      return fail('This browser could not start 3D graphics. Tidebound needs WebGL 2.');
    }
    if (still) view.shake = () => {};
    warm = Promise.race([view.warm().catch(() => {}), new Promise(ok => setTimeout(ok, 15000))]);
    map = new TB.MiniMap($('#map'));
    film = G.film = new TB.Cinema(G);
    Object.assign(G, { setTool, setSpeed, select, fly, loop, start, open, close, map, event, alert, fresh, save, store });
    TB.game = G;
    applySet();
    link = new TB.Link(hear);
    addEventListener('resize', () => view.resize());
    addEventListener('pagehide', save);
    cv.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      save();
      setSpeed(0);
      open('intro');
      $('#intro .act').hidden = true;
      fail('Your graphics driver stopped. Reload the page to carry on. Your islands are saved.');
    });
    addEventListener('visibilitychange', () => {
      if (document.hidden) save();
    });
    const q = new URLSearchParams(location.search),
      n = +q.get('seed');
    let old = null;
    const had = n ? null : await store.get('save');
    if (!had && !n)
      try {
        old = localStorage.getItem('tidebound.save.1');
      } catch (e) {
        /* no old game to find */
      }
    const back = (n, t) => {
      const p = document.querySelectorAll('#intro > p');
      p[0].textContent = `Your islands are as you left them: ${n} people, in the ${when(t).toLowerCase().replace(', ', ' of ')}.`;
      p[1].textContent = 'You are still the weather. They have not stopped talking to you.';
    };
    if (had && had.data) {
      if (had.meta) back(had.meta.pop, had.meta.t);
      keepReel = had.reel;
      keepChron = had.chron;
      $('#resume').hidden = false;
      $('#intro').classList.add('has');
      waiting = null;
      link.post({ k: 'load', data: had.data });
    } else if (old) {
      $('#resume').hidden = false;
      $('#intro').classList.add('has');
      const o = JSON.parse(old);
      if (o.people) back(o.people.length, o.t);
      link.post({ k: 'load', data: o, old: 1 });
    } else fresh(n);
    if (!g.TB_MANUAL) requestAnimationFrame(frame);
  }
  boot();
})(window);
