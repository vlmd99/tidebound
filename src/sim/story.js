/* Tidebound: the clock, the three chapters, their goals and endings, and the one villager who suspects you are there.
   Goals only read the world. The story moves the sea; everything else follows from that. */
(function (g) {
  function part(root) {
    'use strict';
    const TB = root.TB,
      { Sim, N, YEAR, GREAT, TAU, clamp, smooth, CRAFTS } = TB,
      Y = YEAR;
    const above = s => s.villages.filter(v => s.hAt(v.x, v.z) > s.line + 0.3),
      living = (s, vs) => {
        let n = 0;
        for (const v of vs) n += v.pop;
        return n;
      },
      safe = s => living(s, above(s)),
      dry = s =>
        living(
          s,
          s.villages.filter(v => s.hAt(v.x, v.z) + (v.craft.stilts >= 1 ? 1.2 : 0) > s.line + 0.2),
        );

    /* ---------- goals ---------- */
    const ONE = [
      {
        id: 'trust',
        title: 'Win their trust',
        what: 'prayers answered',
        need: 2,
        val: s => s.stats.answered,
        how: 'When a village asks for something, give it to them. Trust is where your sway comes from.',
        gift: ['wind'],
        got: 'You can now move the wind.',
      },
      {
        id: 'grow',
        title: 'Help them grow',
        what: 'people',
        need: 15,
        val: s => s.people.length,
        how: 'Rain on the fields in spring and summer. When the stores are full, children follow.',
        gift: ['light'],
        got: 'You can now send down light. People will come and see where it falls.',
      },
      {
        id: 'shore',
        title: 'Turn them against the shore',
        what: 'sure the shore is dangerous',
        pct: 1,
        need: 100,
        val: s => (Math.max(0, ...s.villages.map(v => v.hb)) / 0.45) * 100,
        how: 'Call lightning down on a village below the red line: fill a cloud with Rain, then Warm the ground beneath it. Shine Light on the hills to show them somewhere better.',
        gift: ['chill'],
        got: 'You can now chill the air.',
      },
      {
        id: 'climb',
        title: 'Settle the high ground',
        what: 'people above the red line',
        need: 8,
        val: safe,
        how: 'Frightened people look for a better home by themselves. Rain on a slope above the line makes it green, and Light there draws them.',
        gift: ['raise', 'lower'],
        got: 'You can now raise and lower the land.',
      },
      {
        id: 'heights',
        title: 'Make the heights worth it',
        what: 'fields above the red line',
        need: 16,
        val: s => {
          let n = 0;
          for (const v of above(s)) n += v.fields.length;
          return n;
        },
        how: 'Water the high village and keep its winters mild. Good signs up there spread the word.',
        gift: ['bloom'],
        got: 'You can now make things bloom.',
      },
      {
        id: 'rest',
        title: 'Bring the rest up',
        what: 'people safe above the line',
        need: 30,
        val: safe,
        how: 'Storm the villages that still sit below the line, and answer prayers in the ones above it.',
        gift: ['bolt'],
        got: 'You can now throw lightning by hand.',
      },
      {
        id: 'stock',
        title: 'Stock up for the flood',
        what: 'food stored above the line',
        need: 260,
        val: s => above(s).reduce((n, v) => n + v.food, 0),
        how: 'The sea will take every low field. Good harvests up high are what will feed people through it.',
        got: 'You can hold more sway.',
      },
      {
        id: 'tide',
        title: 'Ride out the Great Tide',
        what: '',
        need: 1,
        val: s => (s.t > s.story.t0 + 8.97 * Y ? 1 : 0),
        how: 'The sea will rise to the red line, stay for months, then fall. Keep everyone fed and warm until it does.',
        got: '',
      },
    ];
    const TWO = [
      {
        id: 'look',
        title: 'See what the sea left',
        what: 'ruins and wrecks explored',
        need: 5,
        val: s => s.sights.filter(q => q.seen && (q.k === 'ruin' || q.k === 'wreck')).length,
        how: 'The curious will walk out over the sea floor once they are fed. Shine Light where you want them to look.',
        gift: ['swell'],
        got: 'You can now push the sea.',
      },
      {
        id: 'bells',
        title: 'Bring home the five bells',
        what: 'bells hung in a village',
        need: 5,
        val: s => s.story.bells.filter(b => b.hung).length,
        how: 'One is in the drowned city, one in the high woods, three on other islands. People fetch a bell once somebody has seen it. Blow their boats along, or raise the seabed into a road.',
        got: 'You can hold more sway.',
      },
      {
        id: 'cross',
        title: 'Cross the water',
        what: 'people living on another island',
        need: 5,
        val: s =>
          living(
            s,
            s.villages.filter(v => v.isle !== 'home'),
          ),
        how: 'Once somebody has seen another island, a well-fed village of fourteen or more will send people to live there: on foot while the sea is out, by boat after that. Light shows them where to look.',
        got: 'You can hold more sway.',
      },
      {
        id: 'songs',
        title: 'Answer the voice in the water',
        what: 'sleepwalkers turned back',
        need: 4,
        val: s => s.story.woken || 0,
        how: 'At night something sings, and somebody walks toward it. Any sign from you wakes them: Light is quickest.',
        got: 'You can hold more sway.',
      },
      {
        id: 'craft',
        title: 'Let hardship teach them',
        what: 'crafts learned',
        need: 5,
        val: s => crafts(s).length,
        how: 'Floods teach stilts, hunger teaches granaries, cold teaches hearths, drought teaches ditches, gales teach mills. Boats that visit spread what they know.',
        got: 'You can hold more sway.',
      },
    ];
    const ringing = s =>
      s.story.bells.filter(b => {
        const v = b.st === 'home' && s.vil(b.v);
        return v && s.hAt(v.x, v.z) > s.line - 0.2 && v.faith > 0.38 && v.deep < 0.4;
      }).length;
    const WAYS = [
      {
        id: 'ring',
        title: 'Ring it back to sleep',
        what: 'bells above the new line, in villages that trust you',
        need: 5,
        val: ringing,
        how: 'All five bells must hang above the new red line, in villages that trust you more than the sea. Sound only carries over deep water, so the sea has to be halfway up as well. Then take your hands off the weather, and let them ring.',
        note: s => (ringing(s) >= 5 && !s.carries() ? 'Waiting for deeper water to carry the sound' : ''),
      },
      {
        id: 'sail',
        title: 'Sail away',
        what: 'people over the horizon',
        need: 0,
        val: s => s.story.sailed || 0,
        how: "A village builds longships and leaves if it sits below the new line, if home has come to frighten it, or if it has learned to love sailing. Lightning does the one, Wind in a boat's sails the other. Then blow the longships over the edge of the map.",
        note: s => {
          const n = s.boats.filter(b => b.big).length;
          return n ? `${n} ${n === 1 ? 'longship' : 'longships'} afloat` : '';
        },
      },
      {
        id: 'stand',
        title: 'Stand and hold',
        what: 'people clear of the new line',
        need: 0,
        val: dry,
        how: 'Get enough of them above the new red line, or on stilts just under it, with food, and keep them alive until it breathes in again.',
      },
    ];
    const RING = 220; // ticks of quiet the bells need
    const crafts = s => Object.keys(CRAFTS).filter(k => s.villages.some(v => v.craft[k] >= 1));
    const FRAGMENTS = [
      'We came in nine boats. The weather was kind to us. We thought it was ours.',
      'It answered when we asked. So we asked for everything.',
      'We gave the sea our dead, and then our offerings, and then our names. Something under it began to listen.',
      'Now when it breathes in, the water leaves. When it breathes out, the water comes back for us.',
      'Five bells put it to sleep once. We stopped ringing them the year the weather stopped answering. If you are the weather, and you are reading this through them: answer.',
    ];

    /* ---------- the Listener ---------- */
    const SAY = {
      first: [
        'Somebody has to keep count of the weather. It may as well be me.',
        'My grandmother said the sky has moods. I say moods belong to somebody.',
      ],
      answer: [
        'We asked, and it rained. I am not saying anything. I am only counting.',
        'That is twice now. Twice is not luck.',
        'Thank you. I feel foolish saying it to a cloud. Thank you.',
        'I have stopped looking up when I ask. I know where you are. You are everywhere.',
      ],
      silence: [
        'Nothing. Were we too quiet, or were you busy?',
        'They are saying nobody is there. I told them to give you time.',
      ],
      lightning: [
        'That was close. Was that for us? What did we do?',
        'I have marked the place where it struck. You never strike without a reason. Do you?',
      ],
      light: ['Did everyone see that? Tell me everyone saw that.', 'You could have put that light anywhere. You put it there.'],
      flood: ['The water was in my house. It has never been in my house.', 'The sea is learning the way to our doors.'],
      high: ['From up here you can see how small the beach was.'],
      craft: [
        'We did not know how to do that last year. I suppose we have you to thank, and I suppose I am angry about it.',
        'Everything we know, we learned the hard way. Is that how you teach?',
      ],
      tide: [
        'Every spring the high mark is higher. I have been cutting notches in the pier.',
        'The notches are under water now.',
      ],
      great: ['Here it comes. Stay with us. Please stay with us.'],
      after: ['It is going down. We are still here. You are still here.'],
      ebb: ['It has not stopped. The sea is still going out. I can see things standing on the bottom.'],
      ruin: ['Doors. Steps. A street. They were people like us, and they were here first.'],
      bell: [
        'There is writing on it. I can read it. That frightens me more than if I could not.',
        'Another one. Whoever cut these letters was in a hurry.',
      ],
      gift: ['The fish came up onto the sand by themselves. That was not you, was it?'],
      song: ['Someone is singing out there, and they know our names. Wake them. Please, wake them.'],
      taken: ['I heard the door. I thought it was the wind. I thought it was you.'],
      woken: ['You called them back. I saw the light, and then I saw them turn round.'],
      waking: ['It was never the tide. It was breathing.'],
      rise: ['I saw its back. It took a long time to go past.'],
      driven: ['It felt that. It knows about you now.'],
      ready: ['Five bells, and all of us on the ropes. If you are the weather, be still for one minute, and listen.'],
      birth: ['Another child. They will never know a time before you.'],
      eruption: ['The mountain is on fire. If that is you, stop. If it is not you, help.'],
      calm: [
        'A quiet year. I find I do not trust it.',
        'I talk to you more than I talk to my family. They have noticed.',
        'What are you like, when you are not being weather?',
      ],
    };
    const ASKS = [
      ['light', 'If you can hear me, put a light on {p}. Just once. I will be watching.'],
      ['rain', 'I told them you listen. Rain on {p}, only there, and they will have to believe me.'],
      ['wind', 'Send a wind across {p}. A strong one. I want to feel it and know.'],
      ['warm', 'It is always cold on {p}. Could you make it warm there, for a day?'],
    ];

    TB.extend({
      get cap() {
        const s = this.story;
        return (
          60 +
          7 * Math.min(8, s.done.length) +
          5 * Math.max(0, s.done.length - 8) +
          2 * Object.keys(s.codex).length +
          5 * s.bells.filter(b => b.hung).length
        );
      },
      initStory() {
        this.sway = 60;
        this.story = {
          ch: 1,
          t0: 0,
          step: 0,
          done: [],
          when: [],
          bells: [],
          frags: [],
          codex: {},
          listener: null,
          line: [],
          ask: null,
          nextAsk: 900,
          ending: 'none',
          sailed: 0,
          woken: 0,
          need: 0,
          quiet: 0,
          hold: 0,
          start: 0,
        };
        this.flags = {};
      },
      keys(list) {
        this.tide = list.map(([y, l]) => [this.story.t0 + y * Y, l]);
      },
      begin() {
        this.keys([
          [0, 0],
          [2.85, 0.1],
          [3.1, 1],
          [3.25, 1],
          [3.5, 0.15],
          [5.55, 0.3],
          [5.85, 1.9],
          [6, 1.9],
          [6.3, 0.35],
          [7.75, 0.7],
          [7.95, 0.8],
          [8.25, GREAT],
          [8.65, GREAT],
          [8.97, 0.4],
        ]);
        this.initSights();
        this.initDeep();
      },

      /* ---------- one tick of everything ---------- */
      step() {
        const t = ++this.t;
        this.sl = this.seaLevel(); // the sea does not rise quietly
        const near = this.calmSea() - (this.line - 1.6);
        this.tempest += ((near > 0 && this.story.ending === 'none' ? Math.min(1, near / 1.2) : 0) - this.tempest) * 0.01;
        if (this.grace) {
          for (const k of this.tide) k[0]++;
          this.story.t0++;
        }
        if (this.swellT > 0 && --this.swellT === 0) this.activate();
        if (t % 5 === 0) {
          this.flood(this.sl);
          this.activate();
        }
        this.water();
        if (t % 2 === 0) this.air();
        this.veg(t & 7);
        if (t % 10 === 0) this.coarse();
        if (t % 25 === 12) this.regions();
        if (t % 4 === 0) this.erode();
        if (t % 3 === 0) this.volcano();
        if (this.spout) this.spoutStep();
        this.beasts();
        this.folk();
        this.voyages();
        if (t % 25 === 0) {
          this.council();
          this.bells();
          this.harbours();
          this.errands();
          this.watchDig();
        }
        if (t % 2 === 0) this.deepStep();
        if (t % 60 === 0) this.watch();
        if (t % 10 === 0) this.chapter();
        let f = 0;
        for (const p of this.people) f += p.faith;
        this.sway = Math.min(this.cap, this.sway + 0.05 + Math.min(0.32, f * 0.0022));
        if (this.auroraT > 0) this.auroraT--;
      },

      /* ---------- chapters ---------- */
      goals() {
        const s = this.story;
        return s.ch === 1 ? ONE : s.ch === 2 ? TWO : s.ch === 3 ? WAYS : [];
      },
      unlocked(tool) {
        const s = this.story;
        if (tool === 'look' || tool === 'rain' || tool === 'warm') return true;
        for (const G of [...ONE, ...TWO])
          if (G.gift && G.gift.includes(tool))
            return s.done.includes(G.id) || (G === TWO[0] && s.ch > 2) || (ONE.includes(G) && s.ch > 1);
        return true;
      },
      chapter() {
        const s = this.story,
          t = this.t,
          y = (t - s.t0) / Y,
          c = N / 2,
          n = this.people.length;
        this.listen();
        if (!n && s.ending === 'none') {
          this.finale('lost');
          return;
        }
        if (
          s.ch < 3 &&
          t > (s.nextBoat || YEAR * 0.9) &&
          n < (s.ch === 1 ? 6 + 2.4 * Math.min(y, 7) : 16) &&
          !(s.ch === 1 && y > 7.6)
        )
          this.newcomers();
        if (s.ch === 1) {
          const G = ONE[s.step];
          if (G && G.val(this) >= G.need && (G.id !== 'tide' || y > 8.9)) this.reach(G);
          if (y > 2.95) this.once('spring1', 'The spring tide comes in further than it ever has.', c, c, 2);
          if (y > 5.7) this.once('spring2', 'The sea takes the whole beach, and stays for a month.', c, c, 2);
          if (y > 7) {
            this.once('g1', 'The tide tables no longer add up. One year until the Great Tide.', c, c, 3);
          }
          if (y > 7.9 && !this.flags.g0) {
            this.once('g0', 'The Great Tide begins to rise.', c, c, 3);
            this.emit('great', {});
            this.say('great', 1);
            s.before = n;
          }
          if (y > 9) {
            this.log(`The water goes back down. ${n} people are left to see it.`, c, c, 3);
            this.open(2);
          }
        } else if (s.ch === 2) {
          for (const G of TWO) if (!s.done.includes(G.id) && G.val(this) >= G.need) this.reach(G);
          if (y > 0.3 && t % 50 === 0) for (const v of this.villages) this.learn(v, 'boats', 0.06); // a sea floor full of wrecks is a good teacher
          if (y > 2.1 && !this.flags.erupt2) {
            this.flags.erupt2 = 1;
            this.awaken(300, 0);
            this.say('eruption', 1);
          }
          const k = this.tide,
            due = k[k.length - 2][0];
          if (TWO.every(G => s.done.includes(G.id)) && due - t > 0.3 * Y) {
            k[k.length - 2][0] = t + 0.2 * Y;
            k[k.length - 1][0] = t + 0.7 * Y;
            this.once('soon', 'Far out, the water has started to turn.', c, c, 3);
          }
          if (due - t < Y && due > t) this.once('turn', 'One year until the sea comes back.', c, c, 3);
          if (t > k[k.length - 1][0]) this.open(3);
        } else if (s.ch === 3) {
          const ways = WAYS.map(w => w.val(this));
          if (ways[0] >= 5 && this.carries()) {
            // the weather has to hold still while they ring
            if (!s.hold) this.say('ready', 1);
            s.hold = t - (this.handsT ?? -99) > 12 ? s.hold + 10 : 10;
            if (s.hold % 40 === 0) {
              const b = s.bells[(s.hold / 40 - 1) % 5];
              this.emit('toll', { id: b.id, x: b.x, z: b.z });
            }
            if (s.hold > RING) return this.finale('ring');
          } else s.hold = 0;
          if (s.sailed >= s.need) return this.finale('sail');
          for (const v of this.villages) {
            v.craft.boats = Math.max(v.craft.boats || 0, y > 0.3 ? 1 : 0);
            if (v.craft.boats >= 1) this.learn(v, 'longships', 0.0022);
            const big = this.boats.find(b => b.v === v.id && b.big && b.st === 'moored');
            if (big && v.port && v.pop > 3 && t > (v.nextFlee || 0) && this.restless(v)) {
              v.nextFlee = t + 60;
              this.flee(v);
            }
          }
          if (y > 4.6) {
            if (n >= s.need) this.finale('stand');
            else this.finale('few');
          }
        } else if (s.ch === 4) s.quiet = 1;
      },
      carries() {
        return this.calmSea() > 0.7 + (this.line - 0.7) * 0.45;
      },
      restless(v) {
        return this.hAt(v.x, v.z) < this.line - 0.2 || (v.b.sail || 0) > 0.12 || v.regard[this.ri(v.x, v.z)] < -0.45;
      }, // who would rather take their chances at sea
      newcomers() {
        // a struggling island is not left alone for ever
        const s = this.story,
          v = this.villages.slice().sort((a, b) => b.pop - a.pop)[0];
        if (!v || this.tempest > 0.2) return;
        s.nextBoat = this.t + YEAR * 1.1;
        const L = this.landing(v.x, v.z, 60) || v,
          k = 4 + ((this.rnd() * 2) | 0);
        for (let q = 0; q < k; q++) {
          const p = this.addPerson(v, 17 + this.rnd() * 12, null);
          p.x = L.x + this.rnd() - 0.5;
          p.z = L.z + this.rnd() - 0.5;
        }
        v.food += k * 4;
        v.wood += 7;
        this.log(
          `A boat comes in below ${v.name} with ${['', '', '', '', 'four', 'five', 'six'][k]} people in it. They had nearly given up looking for land.`,
          L.x,
          L.z,
          3,
        );
        this.emit('newcomers', { x: L.x, z: L.z, n: k, name: v.name });
      },
      flee(v) {
        // pick the edge of the map the wind already favours, and go
        const P = v.port,
          w = this.waters()[this.ai(P.wx, P.wz)];
        let b = null,
          bs = -1e9;
        for (let q = 0; q < 24; q++) {
          const a = (q / 24) * TAU,
            x = clamp(N / 2 + Math.cos(a) * 200, 5, N - 6),
            z = clamp(N / 2 + Math.sin(a) * 200, 5, N - 6),
            l = Math.hypot(x - P.wx, z - P.wz);
          if (this.waters()[this.ai(x, z)] !== w) continue;
          const sc = (((x - P.wx) * this.wx + (z - P.wz) * this.wz) / l) * 60 - l;
          if (sc > bs) {
            bs = sc;
            b = { x, z };
          }
        }
        if (b && this.embark(v, 'flee', b.x, b.z))
          this.log(`${v.name} loads a longship and points it at the horizon.`, P.x, P.z, 2);
      },
      reach(G) {
        const s = this.story;
        s.done.push(G.id);
        s.when.push(this.t);
        if (s.ch === 1) s.step++;
        this.sway = Math.min(this.cap, this.sway + 25);
        this.emit('goal', { id: G.id, title: G.title, got: G.got || '', gift: G.gift || [] });
        if (G.id === 'climb') this.say('high', 1);
      },
      open(n) {
        const s = this.story,
          t = this.t;
        s.ch = n;
        s.t0 = t;
        s.start = this.people.length;
        if (n === 2) {
          this.tide = [
            [t, this.calmSea()],
            [t + 0.5 * Y, -3.1],
            [t + 4.5 * Y, -3.1],
            [t + 5.1 * Y, 0.7],
          ];
          for (const b of s.bells) b.free = 1;
          s.nextAsk = t + 700;
          this.say('ebb', 1);
        }
        if (n === 3) {
          const L = (this.line = this.line2),
            k = [[t, this.calmSea()]];
          for (let y = 1; y <= 4; y++) {
            const a = 0.7 + ((L - 0.7) * (y - 1)) / 4,
              b = 0.7 + ((L - 0.7) * y) / 4;
            k.push([t + (y - 0.5) * Y, a], [t + (y - 0.06) * Y, b]);
          }
          k.push([t + 4.6 * Y, L]);
          this.tide = k;
          s.need = Math.max(12, Math.round(s.start * 0.5));
          this.deep.next = t + 500;
          for (const p of this.people) p.hb *= 0.45; // the ground they were taught to trust is no longer high enough
          this.say('waking', 1);
        }
        this.emit('chapter', { n, line: this.line, need: s.need });
        this.log(['', 'The Landing', 'The Long Ebb', 'The Waking'][n] + '.', N / 2, N / 2, 3);
      },
      finale(e) {
        const s = this.story,
          t = this.t,
          n = this.people.length;
        if (s.ending !== 'none') return;
        s.ending = e;
        s.endAt = t;
        s.endCh = s.ch;
        s.endPop = n;
        s.quiet = 1;
        const T = {
          ring: 'Five bells, rung together. Something under the sea turns over, and the water goes with it.',
          sail: 'They left the way they came, in boats, with the wind behind them.',
          stand: 'No bell rang. Nobody sailed. They simply would not be moved.',
          few: 'The water goes down at last. There are not many left to watch it.',
          lost: 'The sea kept them. Somewhere under it, someone is carving this down.',
        };
        if (e !== 'lost') {
          this.tide = [
            [t, this.calmSea()],
            [t + 0.12 * Y, this.calmSea()],
            [t + 0.9 * Y, 0],
          ];
          s.ch = 4;
        }
        this.log(T[e], N / 2, N / 2, 3);
        this.emit('ending', {
          e,
          pop: n,
          sailed: s.sailed || 0,
          ring: s.bells.filter(b => b.st === 'home').map(b => [b.x, b.z]),
          epi: this.epilogue(e),
        });
      },
      epilogue(e) {
        // what is left of it all, in their own terms
        const s = this.story,
          out = [],
          vs = this.villages.slice().sort((a, b) => b.pop - a.pop),
          v = vs[0],
          names = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);
        if (e === 'sail')
          out.push(
            `${s.sailed} people went over the horizon.${this.people.length ? ` ${this.people.length} stayed, and told the story from this side.` : ''}`,
          );
        if (vs.length)
          out.push(
            `${this.people.length} people live in ${names([...vs.slice(0, 4).map(q => q.name), ...(vs.length > 4 ? ['other places'] : [])])}.`,
          );
        if (v) {
          const c = Object.keys(v.creed)
            .filter(k => v.creed[k] && k !== 'high' && k !== 'deep')
            .slice(0, 2)
            .map(k => this.tenet(k, v.creed[k], v.cw[k]));
          if (c.length) out.push(`In ${v.name} they still teach that ${names(c)}. None of it was ever true. All of it was you.`);
        }
        const k = crafts(this);
        if (k.length)
          out.push(
            `They know ${names(k.map(q => CRAFTS[q].name.toLowerCase()))}, because at one time or another they needed to.`,
          );
        if (s.line.length > 1)
          out.push(`${s.line.length} people kept watch for you, one after another: ${names(s.line.slice(-5).map(q => q.name))}.`);
        else if (s.line.length) out.push(`${s.line[0].name} kept watch for you the whole time.`);
        if (this.stats.taken)
          out.push(
            this.stats.taken > 1
              ? `${this.stats.taken} people walked into the water and were not turned back.`
              : 'One of them walked into the water and was not turned back.',
          );
        if (s.asked) out.push(`You answered the Listener ${s.heard || 0} of the ${s.asked} times they asked if you were there.`);
        return out;
      },

      /* ---------- the Listener: a villager who keeps count of the weather, and talks to it ---------- */
      listen() {
        const s = this.story,
          t = this.t;
        let p = s.listener && this.person(s.listener.id);
        if (!p) {
          const was = s.listener;
          let b = null,
            bs = -1;
          for (const q of this.people) {
            if (q.age < 15 || q.age > 48) continue;
            const k = q.tr.devout + q.faith * 0.6 + (was && q.kid === was.name ? 0.7 : 0);
            if (k > bs) {
              bs = k;
              b = q;
            }
          }
          if (!b) return;
          p = b;
          s.listener = { id: p.id, name: p.name, face: p.face, since: t };
          s.line.push({ id: p.id, name: p.name, since: t });
          if (was) {
            this.log(`${was.name} is gone. ${p.name} takes up the listening.`, p.x, p.z, 2);
            this.emit('say', {
              who: p.name,
              id: p.id,
              face: p.face,
              text: `${was.name} taught me how to listen. I am ${p.name}. I hope you do not mind the change.`,
            });
            s.said = t;
          } else if (t > 40) this.say('first');
        }
        s.listener.age = p.age | 0;
        s.listener.v = p.v;
        for (const e of this.events) {
          if (e.heard) continue;
          e.heard = 1;
          const k =
            e.k === 'sign'
              ? e.s === 'lightning'
                ? 'lightning'
                : e.s === 'light'
                  ? 'light'
                  : e.s === 'flood'
                    ? 'flood'
                    : e.s === 'eruption'
                      ? 'eruption'
                      : ''
              : e.k === 'answer'
                ? 'answer'
                : ['silence', 'craft', 'gift', 'song', 'taken', 'woken', 'rise', 'birth'].includes(e.k)
                  ? e.k
                  : e.k === 'seen' && e.s === 'ruin'
                    ? 'ruin'
                    : e.k === 'dive' && s.driven
                      ? 'driven'
                      : '';
          if (k) this.say(k);
          if (e.k === 'bell' && e.st === 'home' && e.first) {
            const f = FRAGMENTS[s.frags.length];
            if (f) {
              s.frags.push({ text: f, bell: e.id, t });
              this.emit('frag', { n: s.frags.length, text: f, who: p.name, face: p.face });
              this.say('bell');
            }
          }
        }
        if (this.flags.spring1 && s.ch === 1) {
          if (!this.flags.sayTide) {
            this.flags.sayTide = 1;
            this.say('tide', 1);
          }
        }
        if (t - (s.said || 0) > 1500 && this.rnd() < 0.01) this.say('calm');
        // now and then they ask for proof
        const A = s.ask;
        if (A) {
          if (t - A.t > 620) {
            s.ask = null;
            p.faith *= 0.9;
            this.emit('askover', { ok: 0 });
          } else if (A.done) {
            s.ask = null;
            s.heard = (s.heard || 0) + 1;
            p.faith = 1;
            this.sway = Math.min(this.cap, this.sway + 18);
            this.last = {};
            const v = this.vil(p.v);
            if (v) this.sign('answer', 0.7, v.x, v.z, 14, 0.7);
            this.emit('askover', { ok: 1, x: A.x, z: A.z });
            this.emit('say', {
              who: p.name,
              id: p.id,
              face: p.face,
              text: this.pick([
                'There. There! Did you see? I asked, and there it was.',
                'You heard me. All this time, you heard me.',
                'I am going to sit down for a moment.',
                'I knew it. I knew it, I knew it.',
              ]),
            });
            s.said = t;
          }
        } else if (t > s.nextAsk && s.ending === 'none' && !this.grace && s.ch < 3) {
          s.nextAsk = t + 1300 + this.rnd() * 500;
          const v = this.vil(p.v),
            o = ASKS.filter(q => this.unlocked(q[0]));
          if (v && o.length) {
            const [tool, line] = this.pick(o);
            for (let q = 0; q < 40; q++) {
              const a = this.rnd() * TAU,
                r = 10 + this.rnd() * 14,
                x = Math.round(v.x + Math.cos(a) * r),
                z = Math.round(v.z + Math.sin(a) * r),
                i = this.idx(x, z),
                h = this.H[i];
              if (this.seaMask[i] || this.d[i] > 0.2) continue;
              const place =
                h > 9
                  ? 'the high rocks'
                  : h < 1.2
                    ? 'the far end of the beach'
                    : this.W[i] > 0.3
                      ? 'that stand of trees'
                      : this.slope(i) > 0.6
                        ? 'the steep hillside'
                        : 'that meadow';
              s.ask = { k: tool, x, z, t };
              s.asked = (s.asked || 0) + 1;
              const text = line.replace('{p}', place);
              s.ask.text = text;
              this.emit('ask', { tool, x, z, text, who: p.name, face: p.face, id: p.id });
              s.said = t;
              break;
            }
          }
        }
      },
      touched(tool, x, z) {
        const A = this.story.ask;
        if (A && !A.done && A.k === tool && Math.hypot(A.x - x, A.z - z) < 7) {
          A.n = (A.n || 0) + 1;
          if (A.n > (tool === 'light' ? 0 : 14)) A.done = 1;
        }
      },
      say(k, force) {
        const s = this.story,
          t = this.t,
          L = SAY[k];
        if (!L || !s.listener || (!force && t - (s.said || -999) < 300)) return;
        const n = (s['n_' + k] = (s['n_' + k] || 0) + 1);
        if (n > L.length && !force && k !== 'calm') return;
        s.said = t;
        this.emit('say', { who: s.listener.name, id: s.listener.id, face: s.listener.face, text: L[(n - 1) % L.length] });
      },

      /* What the interface needs to know about the story, as plain data. */
      storyView() {
        const s = this.story,
          t = this.t,
          G = this.goals(),
          list = [];
        if (s.ch === 1) {
          const q = G[s.step];
          if (q) list.push(q);
        } else list.push(...G);
        const goals = list.map(q => ({
          id: q.id,
          title: q.title,
          what: q.what,
          how: q.how,
          need: s.ch === 3 && !q.need ? s.need : q.need,
          pct: q.pct || 0,
          val: q.val(this),
          note: q.note ? q.note(this) : '',
          done: s.done.includes(q.id),
        }));
        let next = null;
        for (let i = 1; i < this.tide.length; i++)
          if (this.tide[i][0] > t && Math.abs(this.tide[i][1] - this.tide[i - 1][1]) > 0.5) {
            next = {
              t: Math.max(0, this.tide[i - 1][0] - t),
              to: this.tide[i][1],
              rising: this.tide[i][1] > this.tide[i - 1][1],
            };
            break;
          }
        const end = s.ch === 1 ? 8 : s.ch === 2 ? (this.tide[this.tide.length - 2][0] - s.t0) / Y : 4,
          D = this.deep;
        return {
          ch: s.ch,
          y: (t - s.t0) / Y,
          end,
          goals,
          total: s.ch === 1 ? ONE.length : G.length,
          step: s.step,
          next,
          line: this.line,
          line2: this.line2,
          cap: this.cap,
          sway: this.sway,
          ending: s.ending,
          need: s.need,
          sailed: s.sailed || 0,
          frags: s.frags,
          codex: s.codex,
          listener: s.listener,
          line_: s.line.length,
          ask: s.ask,
          bells: s.bells.map(b => ({ id: b.id, where: b.where, st: b.st, x: b.x, z: b.z, by: b.by, v: b.v, boat: b.boat || 0 })),
          crafts: crafts(this),
          safe: safe(this),
          tools: Object.keys(TB.TOOLS).filter(k => this.unlocked(k)),
          stats: this.stats,
          deep: D && s.ch === 3 ? { st: D.st, up: D.up } : null,
          hush: s.ch === 3 && s.hold ? Math.min(1, s.hold / RING) : 0,
          sights: this.sights.map(q => (q.seen ? 1 : 0)),
        };
      },
    });
    Object.assign(TB, { CHAPTERS: { 1: ONE, 2: TWO, 3: WAYS }, FRAGMENTS, safeCount: safe, craftsOf: crafts });
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
