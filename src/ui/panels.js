/* Tidebound interface: everything that can be read in the side panel. Each function takes plain data and returns HTML. */
(function (g) {
  'use strict';
  const TB = g.TB,
    { YEAR, ACTS, DOING, SIGN, CRAFTS, CODEX, CAP, N, clamp, portrait } = TB,
    SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'),
    cap = s => (s ? s[0].toUpperCase() + s.slice(1) : ''),
    people = n => (n === 1 ? '1 person' : `${n} people`),
    when = t => `${SEASONS[Math.floor((t % YEAR) / (YEAR / 4))]}, year ${Math.floor(t / YEAR) + 1}`;
  const DO = { ...DOING, gather: 'sitting together', farm: 'tilling the soil', forage: 'foraging', sail: 'sailing' },
    WANT = {
      rain: 'rain',
      warmth: 'warmth',
      quench: 'the fire to end',
      wind: 'a wind for their boat',
      growth: 'the fields to grow',
    };
  const meter = (n, v, mid, tone) => {
    v = clamp(v || 0, mid ? -1 : 0, 1);
    const s = mid
      ? v < 0
        ? `left:${50 + v * 50}%;width:${-v * 50}%;background:var(--red)`
        : `left:50%;width:${v * 50}%;background:var(--gold)`
      : `left:0;width:${v * 100}%${tone ? `;background:var(--${tone})` : ''}`;
    return `<div class="row"><span>${n}</span><div class="m${mid ? ' mid' : ''}"><i style="${s}"></i></div></div>`;
  };
  const tenets = v => {
    const l = (v.tenets || []).map(q => `<li class="${q.s > 0 ? 'good' : 'bad'}">${esc(cap(q.text))}.</li>`),
      c = v.creed || {};
    if (c.deep) l.unshift('<li class="sea">The sea hears us. The sky does not.</li>');
    if (c.high)
      l.unshift(
        `<li class="${c.high > 0 ? 'good' : 'bad'}">${c.high > 0 ? 'High ground is safe. The shore is not.' : 'The shore is kind. The heights are not.'}</li>`,
      );
    return `<ul>${l.join('') || '<li>Nothing settled yet.</li>'}</ul>`;
  };
  const safe = hb => meter(hb > 0.1 ? 'High ground' : hb < -0.1 ? 'The shore' : 'Undecided', hb, 1);
  const crafts = c =>
    Object.keys(CRAFTS)
      .filter(k => (c[k] || 0) > 0.05)
      .map(
        k =>
          `<li${c[k] >= 1 ? ' class="good"' : ''}>${c[k] >= 1 ? `<b>${CRAFTS[k].name}.</b> ${CRAFTS[k].gain}.` : `${CRAFTS[k].name}: ${Math.round(c[k] * 100)}% of the way, from ${CRAFTS[k].from}.`}</li>`,
      )
      .join('');

  const P = {
    log: s =>
      s.chron
        .filter(e => e.w > 0)
        .slice(-90)
        .reverse()
        .map(e => `<button class="log w${e.w}" data-go="${e.x},${e.z}"><small>${when(e.t)}</small>${esc(e.text)}</button>`)
        .join('') || '<p class="pad">Nothing has happened yet.</p>',
    creed: s =>
      `<div class="who"><p>Nobody told them any of this. Each village worked it out from what it saw while it was busy with something else.</p>${
        s.villages
          .map(v => {
            const l = ACTS.filter(a => v.creed[a]).map(a => ({
              s: v.creed[a],
              text: TB.Sim.prototype.tenet(a, v.creed[a], v.cw && v.cw[a]),
            }));
            return `<section><h3><button data-sel="v${v.id}">${esc(v.name)}</button></h3><p>${people(v.pop)}, ${v.h > s.story.line + 0.2 ? 'above' : 'below'} the red line</p>${tenets({ tenets: l, creed: v.creed })}</section>`;
          })
          .join('') || '<p>No one is left to believe anything.</p>'
      }</div>`,
    codex: s => {
      const c = s.story.codex,
        n = Object.keys(c).length;
      return `<div class="who"><p>Weather does more than anyone has told you. ${n} of ${Object.keys(CODEX).length} found. Each one lets you hold a little more sway.</p><ul class="codex">${Object.keys(
        CODEX,
      )
        .map(k =>
          c[k] !== undefined
            ? `<li class="on"><b>${CODEX[k][0]}</b>${CODEX[k][1]}<small>${when(c[k])}</small></li>`
            : `<li><b>Not found yet</b>${CODEX[k][2]}</li>`,
        )
        .join('')}</ul></div>`;
    },
    story: s => {
      const st = s.story,
        L = st.listener,
        W = {
          city: 'The drowned city',
          home: 'The high woods',
          cinder: 'Cinder, the black mountain',
          rime: 'Rime, the cold island',
          spire: 'The Spire',
        },
        B = {
          lost: 'nobody has seen it',
          found: 'seen, waiting to be fetched',
          moving: 'on its way',
          boat: 'at sea',
          home: 'hung',
        };
      return `<div class="who">${L ? `<div class="face-row">${portrait(L.face, { age: L.age || 30, hood: 1, size: 84 })}<div><h3>${esc(L.name)}</h3><p>The Listener. Keeps count of the weather, and talks to it.${st.line_ > 1 ? ` The ${['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'][st.line_] || st.line_ + 'th'} to do it.` : ''}</p><div class="chips"><button data-sel="p${L.id}">Find them</button></div></div></div>` : ''}
        ${st.ch > 1 ? `<h4>The five bells</h4><ul>${st.bells.map(b => `<li${b.st === 'home' ? ' class="good"' : ''}><button class="link" data-sel="B${b.id}">${W[b.where]}</button>: ${b.st === 'home' ? 'hung in ' + esc((s.villages.find(v => v.id === b.v) || {}).name || 'an empty village') : B[b.st] || b.st}</li>`).join('')}</ul>` : ''}
        ${st.frags.length ? `<h4>What is written on them</h4>${st.frags.map(f => `<blockquote>${esc(f.text)}</blockquote>`).join('')}` : ''}<h4>So far</h4><ul><li>${s.stats.answered || 0} prayers answered</li><li>${s.stats.born || 0} people born, ${s.stats.died || 0} buried</li><li>${s.stats.taken || 0} lost to the voice in the water</li><li>${Math.round(st.cap)} sway at most, from trust, goals, bells and discoveries</li></ul></div>`;
    },
  };

  const I = {
    p: (q, s) => {
      const b = ACTS.filter(a => Math.abs(q.b[a]) > 0.06).sort((x, y) => Math.abs(q.b[y]) - Math.abs(q.b[x])),
        hue = (s.villages.find(v => v.id === q.v) || {}).hue;
      return `<div class="who"><div class="face-row">${portrait(q.face, { age: q.age, hue, hood: q.listener, size: 92 })}<div><h3>${esc(q.name)}</h3><p>${q.age | 0} years old${q.kid ? `, child of ${esc(q.kid)}` : ''}. ${q.sung ? 'Asleep, and walking toward the water.' : q.age < 12 ? 'A child, listening to everything.' : q.act === 'go' ? 'On the way back.' : `Now ${DOING[q.act]}.`}</p></div></div>${q.sung ? '<p class="warn">Any sign from you will wake them. Light is quickest.</p>' : ''}
        <div class="chips"><button data-follow="${q.id}">${s.follow === q.id ? 'Stop following' : 'Follow'}</button><button data-sel="v${q.v}">${esc(q.vname)}</button></div>${meter('Health', q.hp)}${meter('Fed', 1 - q.hunger)}${meter('Faith in you', q.faith, 0, 'gold')}${q.deep > 0.04 ? meter('Faith in the sea', q.deep, 0, 'sea') : ''}
        <h4>What ${esc(q.name)} has concluded</h4>${b.map(a => meter(cap(DO[a]), q.b[a], 1)).join('') || '<p>Nothing yet. They have seen no signs.</p>'}<h4>Where it is safe to live</h4>${safe(q.hb)}
        <h4>What they remember</h4><ul>${
          q.mem
            .slice()
            .reverse()
            .map(
              m =>
                `<li class="${m.v > 0 ? 'good' : 'bad'}">${cap(SIGN[m.k] || m.k)}${m.a ? ' while ' + (DOING[m.a] || 'exploring') : ''}, ${when(m.t).toLowerCase()}</li>`,
            )
            .join('') || '<li>Only the boats, and the crossing.</li>'
        }</ul>
        <h4>Temperament</h4>${meter('Devout', q.tr.devout)}${meter('Bold', q.tr.bold)}${meter('Curious', q.tr.curious)}${
          q.kids.length
            ? `<h4>Children</h4><div class="chips">${q.kids
                .slice(0, 12)
                .map(c => `<button data-sel="p${c.id}">${esc(c.name)}</button>`)
                .join('')}</div>`
            : ''
        }</div>`;
    },
    v: (q, s) => {
      const line = s.story.line,
        hh = q.h,
        who = Object.keys(q.who || {})
          .sort((a, b) => q.who[b] - q.who[a])
          .slice(0, 5),
        extra = [
          q.shrine && 'a shrine',
          q.granary && 'a granary',
          q.mill && 'a windmill',
          q.dock && 'a landing stage',
          q.boats && (q.boats === 1 ? 'one boat' : q.boats + ' boats'),
          q.bells && (q.bells === 1 ? 'a bell' : q.bells + ' bells'),
        ].filter(Boolean);
      return `<div class="who"><h3>${esc(q.name)}</h3><p>${people(q.pop)}. ${hh > line + 0.2 ? `It stands ${(hh - line).toFixed(1)} spans above the red line.` : `The red line is ${(line - hh).toFixed(1)} spans above its doorsteps.`}${extra.length ? ` It has ${extra.length > 1 ? extra.slice(0, -1).join(', ') + ' and ' + extra[extra.length - 1] : extra[0]}.` : ''}</p>${q.prayer ? `<p class="warn">Asking for ${WANT[q.prayer.k]}.</p>` : ''}${meter('Food', q.food / (q.pop * (q.granary ? 16 : 9) + 1))}${meter('Wood', q.wood / (q.pop * 2 + 5))}${meter('Faith in you', q.faith, 0, 'gold')}${q.deep > 0.04 ? meter('Faith in the sea', q.deep, 0, 'sea') : ''}
        <h4>What ${esc(q.name)} believes</h4>${tenets(q)}<h4>Where it is safe to live</h4>${safe(q.hb)}<h4>What it knows</h4><ul>${crafts(q.craft) || '<li>Nothing it did not bring with it.</li>'}</ul><h4>Today</h4><ul>${who.map(a => `<li>${q.who[a]} ${DOING[a] || 'busy'}</li>`).join('')}</ul>
        <h4>People</h4><div class="folk">${(q.people || []).map(p => `<button data-sel="p${p.id}" title="${esc(p.name)}, ${p.age}">${portrait(p.face, { age: p.age, hue: q.hue, size: 44 })}<span>${esc(p.name)}</span></button>`).join('')}</div></div>`;
    },
    beast: q =>
      `<div class="who"><h3>${q.k === 'd' ? 'Tarn deer' : 'Fox'}</h3><p>Generation ${q.gen}, one of ${q.n}. What it was born with, it passes on with small changes, so the ${q.k === 'd' ? 'herd' : 'pack'} drifts toward whatever survives here.</p>${meter('Energy', q.e / 1.3)}<h4>What it was born with</h4>${meter('Speed', q.g.speed)}${meter('Warm coat', q.g.coat)}${meter('Size', q.g.size)}${meter('Wariness', q.g.wary)}</div>`,
    b: q =>
      `<div class="who"><h3>${q.big ? 'Longship' : 'Fishing boat'}</h3><p>${q.vname ? `Out of ${esc(q.vname)}. ` : ''}${q.crew.length ? { fish: 'Fishing.', visit: 'Carrying news and goods to another village.', seek: 'Looking for land nobody has seen.', bell: 'Fetching a bell.', settle: 'Carrying people to a new home.', flee: 'Making for the edge of the world.' }[q.goal && q.goal.k] || 'At sea.' : 'Moored, and empty.'} ${q.crew.length && q.sp < 0.16 ? 'There is no wind, so they are rowing. Drag Wind behind it.' : ''}</p>${meter('Hull', q.hull)}${meter('Speed', q.sp / 0.6)}${q.crew.length ? `<h4>Aboard</h4><div class="chips">${q.crew.map(p => `<button data-sel="p${p.id}">${esc(p.name)}</button>`).join('')}</div>` : ''}</div>`,
    bell: (q, s) => {
      const b = s.story.bells[q.id];
      return `<div class="who"><h3>A bell of the first city</h3><p>${{ lost: 'Bronze, older than anyone here, and lying where it fell. Nobody has seen it yet.', found: 'Somebody has seen it. When enough hands are free, they will come for it.', moving: 'A dozen hands and a sledge. It is slow going, and hills are slower.', boat: 'Aboard a boat, sitting very low in the water.', home: 'Hung, and rung on the first day of every season.' }[b.st] || ''}</p>${b.st === 'found' && s.story.ch > 1 ? '<p>It can be carried over land or by boat. If the sea is in the way, a road of raised seabed will do.</p>' : ''}</div>`;
    },
    place: q =>
      `<div class="who"><h3>${q.kind}</h3><p>${q.why}</p>${q.rows.map(r => meter(r[0], r[1])).join('')}<p>${q.note}</p></div>`,
    gone: () => '<div class="who"><p>Gone. The rest of the island carries on without them.</p></div>',
  };

  /* What is at one spot on the ground, worked out from the picture data the view already has. */
  function place(x, z, L, s) {
    const i = Math.round(z) * N + Math.round(x),
      k = i * 4,
      h = L.H[i],
      a = L.g1,
      b = L.g2,
      c = L.g3,
      w = L.water1[i],
      dep = w - h,
      sea = s.sl > h && dep > 0.05,
      line = s.story.line,
      T = s.tempAt(x, z),
      R = s.rainAt(x, z),
      m = a[k + 2] / 255,
      tree = a[k + 1] / 255,
      salt = c[k] / 255,
      sp = Math.round(c[k + 2] / 40);
    if (sea)
      return {
        kind: dep < 0.7 ? 'Tidal flat' : dep < 3 ? 'Shallow sea' : 'Deep water',
        why: `${dep.toFixed(1)} spans deep.`,
        rows: [],
        note: 'Fish gather in the shallows, and more of them where rivers bring soil down.',
      };
    const kind =
      c[k + 1] > 20
        ? 'Lava'
        : b[k + 2] > 50
          ? 'Field'
          : dep > 0.06
            ? 'River'
            : tree > 0.3
              ? ['', 'Broadleaf wood', 'Pine wood', 'Saltwood', 'Palms', 'Blossom grove'][sp] || 'Wood'
              : h < s.sl + 0.6
                ? 'Shore'
                : a[k + 3] > 60
                  ? 'Snowfield'
                  : a[k] > 90
                    ? 'Grassland'
                    : 'Bare ground';
    return {
      kind,
      why:
        (c[k + 1] > 20
          ? 'New rock, still moving.'
          : salt > 0.4
            ? 'The sea has salted this soil. Rain will wash it clean in time.'
            : m < 0.25
              ? 'Too dry for much to grow.'
              : T < 2
                ? 'Too cold for much to grow right now.'
                : 'Good ground.') + (h > line ? ' Above the red line.' : ' Below the red line.'),
      rows: [
        ['Moisture', m],
        ['Salt', salt],
        ['Trees', tree],
        ['Grass', a[k] / 255],
      ],
      note: `${T.toFixed(0)}°C${R > 0.1 ? (T < 0 ? ', snowing' : ', raining') : ''}. ${h.toFixed(1)} spans above the first tide.`,
    };
  }
  Object.assign(TB, { Panels: P, Inspect: I, place, when, esc, capital: cap, WANT, SEASONS });
})(window);
