/* Tidebound: people. Each one has traits, needs, a memory and beliefs learned by association; villages are what those beliefs add up to. */
(function (g) {
  function part(root) {
    'use strict';
    const TB = root.TB,
      { Sim, N, NN = N * N, RG, YEAR, CAP, TAU, clamp } = TB,
      PEOPLE_MAX = 170,
      VILLAGE_MAX = 14;
    const ACTS = ['forage', 'fish', 'hunt', 'farm', 'fell', 'build', 'offer', 'gather', 'sail', 'seek'];
    const DOING = {
      forage: 'gathering wild food',
      fish: 'fishing',
      hunt: 'hunting',
      farm: 'working the soil',
      fell: 'felling trees',
      build: 'building',
      offer: 'leaving offerings',
      gather: 'sitting together at the fire',
      sail: 'out in a boat',
      seek: 'exploring',
    };
    const SIGN = {
      rain: 'rain',
      warmth: 'warmth',
      quench: 'an end to fires',
      answer: 'an answer',
      lightning: 'lightning',
      flood: 'floods',
      fire: 'fire',
      cold: 'killing cold',
      gale: 'storm winds',
      quake: 'the ground to shake',
      harvest: 'good harvests',
      light: 'a light from the sky',
      bloom: 'flowers',
      slide: 'falling snow',
      eruption: 'fire from the mountain',
      wind: 'a fair wind',
      wave: 'great waves',
      gift: 'gifts from the sea',
      song: 'a voice from the water',
      bell: 'the sound of the bells',
    };
    // What a village can learn, and the hardship that teaches it.
    const CRAFTS = {
      stilts: { name: 'Stilt houses', from: 'floods', gain: 'Homes stand clear of shallow water' },
      granary: { name: 'Granaries', from: 'hunger', gain: 'Stores hold twice as much and stay dry' },
      hearths: { name: 'Stone hearths', from: 'cold', gain: 'Half the firewood, and warm homes' },
      ditches: { name: 'Ditches', from: 'drought and fire', gain: 'Fields keep their water' },
      terraces: { name: 'Terraces', from: 'steep ground', gain: 'Crops grow on slopes' },
      mills: { name: 'Windmills', from: 'gales', gain: 'More food from every harvest' },
      boats: { name: 'Boats', from: 'fishing and wrecks', gain: 'They can fish deep water and cross the sea' },
      longships: { name: 'Longships', from: 'long voyages', gain: 'Ships big enough for a whole village' },
    };
    const SWAY = { gather: 0.45, offer: 1 }; // how far a belief can push someone toward an act; nobody prays or sits until they starve
    const HB = { harvest: 0.12, rain: 0.3, flood: 0.05, warmth: 0.8, lightning: 0.42, light: 0.55, wave: 0.5, gift: 0.5 }; // how strongly each sign speaks about the height of a place

    const ASKED = { rain: 'rain', warmth: 'warmth', quench: 'an end to the fire', wind: 'a wind', growth: 'a harvest' };

    TB.extend({
      /* ---------- names, births, villages ---------- */
      name() {
        const a = [
            'Ma',
            'Te',
            'Ro',
            'Ila',
            'Ne',
            'Oru',
            'Sa',
            'Ke',
            'Vi',
            'Bru',
            'Ani',
            'Lo',
            'Pe',
            'Hal',
            'Yu',
            'Do',
            'Es',
            'Ti',
            'Wen',
            'Ada',
            'Ju',
            'Kir',
            'Sor',
            'Mi',
          ],
          b = ['ra', 'lo', 'ven', 'mi', 'sk', 'na', 'ru', 'del', 'ko', 'wen', 'ta', 'rin', 'sha', 'bo', 'li', 'ne', 'dra', 'vi'];
        return this.pick(a) + this.pick(b) + (this.rnd() < 0.25 ? this.pick(['n', 's', 'a', 'l']) : '');
      },
      placeName(h) {
        const lo = ['mere', 'wick', 'strand', 'haven', 'hythe', 'ness', 'sound', 'staithe'],
          hi = ['fell', 'crest', 'rise', 'holt', 'tor', 'garth', 'scar', 'ridge'],
          first = [
            'Salt',
            'Gull',
            'Low',
            'Stone',
            'Fen',
            'Wether',
            'Kelp',
            'Ash',
            'Rook',
            'Thorn',
            'Heron',
            'Mist',
            'Otter',
            'Sedge',
            'Tern',
            'Wrack',
            'Amber',
            'Drift',
            'Hollow',
            'Plover',
          ];
        for (let q = 0; q < 30; q++) {
          const n = this.pick(first) + this.pick(h > this.line ? hi : lo);
          if (!(this.names = this.names || []).includes(n)) {
            this.names.push(n);
            return n;
          }
        }
        return this.pick(first) + 'ton';
      },
      seedLife() {
        let best = -1e9,
          bi = 0;
        const c = this.city;
        for (let k = 0; k < 7000; k++) {
          // a gentle beach with fresh land behind it, on the side that faces the drowned city
          const x = (60 + this.rnd() * 136) | 0,
            z = (60 + this.rnd() * 136) | 0,
            i = z * N + x,
            h = this.H[i];
          if (h < 1 || h > 2.4 || this.seaMask[i]) continue;
          let s = -this.slope(i) * 4 - Math.abs(h - 1.5),
            sea = 0,
            land = 0;
          for (let q = 0; q < 24; q++) {
            const a = q * 0.262,
              j = this.idx(x + Math.cos(a) * 7, z + Math.sin(a) * 7);
            if (this.seaMask[j]) sea++;
            else land += 1 - this.slope(j);
          }
          s += Math.min(sea, 6) * 0.25 + land * 0.12 - Math.hypot(x - c.x, z - c.z) * 0.012;
          if (s > best) {
            best = s;
            bi = i;
          }
        }
        const x = bi % N,
          z = (bi / N) | 0,
          v = this.settle(x, z, null);
        v.food = 34;
        v.wood = 16;
        for (let q = 0; q < 9; q++) this.addPerson(v, 17 + this.rnd() * 18, null);
        for (let q = 0; q < 3; q++) {
          const s = this.hutSite(v);
          if (s) this.addHut(s.x, s.z, v);
        }
        this.chron.length = 0;
        this.log(`Nine people pull their boats ashore and name the place ${v.name}.`, x, z, 2);
        this.stockHerds();
      },
      addPerson(v, age, par) {
        const t = k => (par ? clamp(par.tr[k] + (this.rnd() - 0.5) * 0.4, 0.05, 1) : 0.15 + this.rnd() * 0.8),
          b = {},
          e = {},
          why = {};
        for (const a of ACTS) {
          b[a] = par ? par.b[a] * 0.8 : 0;
          e[a] = 0;
          if (par && par.why[a]) why[a] = par.why[a];
        }
        const face = [];
        for (let k = 0; k < 7; k++)
          face.push(+(par && this.rnd() < 0.7 ? clamp(par.face[k] + (this.rnd() - 0.5) * 0.15, 0, 1) : this.rnd()).toFixed(2));
        const p = {
          id: this.nid++,
          name: this.name(),
          age,
          v: v.id,
          x: v.x + this.rnd() * 2 - 1,
          z: v.z + this.rnd() * 2 - 1,
          hp: 1,
          hunger: this.rnd() * 0.4,
          faith: par ? par.faith * 0.8 : 0.3,
          deep: par ? par.deep * 0.7 : 0,
          hb: par ? par.hb * 0.85 : 0,
          tr: { devout: t('devout'), bold: t('bold'), curious: t('curious') },
          b,
          why,
          e,
          mem: [],
          task: null,
          act: 'gather',
          kid: par ? par.name : null,
          face,
        };
        this.people.push(p);
        return p;
      },
      addHut(x, z, v) {
        const j = this.idx(x, z);
        this.W[j] = 0;
        this.sp[j] = 0;
        const h = {
          id: this.nid++,
          x,
          z,
          v: v.id,
          hp: 1,
          a: +(Math.atan2(v.z - z, v.x - x) + (this.rnd() - 0.5) * 0.5).toFixed(2),
          t: this.t,
        };
        this.huts.push(h);
        return h;
      },
      isleOf(x, z) {
        let b = this.isles[0],
          bd = 1e9;
        for (const s of this.isles) {
          const q = Math.hypot(x - s.x, z - s.z) / s.r;
          if (q < bd) {
            bd = q;
            b = s;
          }
        }
        return b;
      },
      settle(x, z, from) {
        const v = {
          id: this.nid++,
          name: this.placeName(this.hAt(x, z)),
          x,
          z,
          isle: this.isleOf(x, z).k,
          food: 0,
          wood: 0,
          fields: [],
          regard: from ? from.regard.slice() : new Array(RG * RG).fill(0),
          sites: {},
          prayer: null,
          plan: null,
          shrine: null,
          granary: null,
          mill: null,
          dock: null,
          port: null,
          bell: -1,
          born: this.t,
          floods: 0,
          creed: {},
          cw: {},
          craft: from ? { ...from.craft } : {},
          scouts: 0,
          hue: (this.hues = ((this.hues || 0) + 1) % 8),
          b: {},
          hb: from ? from.hb : 0,
          faith: 0.3,
          deep: from ? from.deep : 0,
          pop: 0,
          nextMove: this.t + 800,
          nextTrip: this.t + 200,
        };
        this.villages.push(v);
        return v;
      },
      clearing(x, z, r) {
        const R = Math.ceil(r);
        for (let b = -R; b <= R; b++)
          for (let a = -R; a <= R; a++)
            if (a * a + b * b <= r * r) {
              const j = this.idx(x + a, z + b);
              if (this.W[j] > 0 && (this.W[j] -= 0.12) < 0.1) {
                this.W[j] = 0;
                this.sp[j] = 0;
              }
            }
      }, // people keep the trees back from their doors
      vil(id) {
        for (const v of this.villages) if (v.id === id) return v;
        return null;
      },
      person(id) {
        for (const p of this.people) if (p.id === id) return p;
        return null;
      },
      highShare() {
        if (!this.people.length) return 0;
        let n = 0;
        for (const p of this.people) {
          const v = this.vil(p.v);
          if (v && this.hAt(v.x, v.z) > this.line + 0.3) n++;
        }
        return n / this.people.length;
      },
      /* Hardship teaches. When a village has been through enough of it, it has learned a craft. */
      learn(v, k, q) {
        const c = v.craft,
          was = c[k] || 0;
        if (was >= 1) return;
        c[k] = Math.min(1, was + q);
        if (c[k] < 1) return;
        const T = {
          stilts: `After too many wet floors, ${v.name} builds its houses on stilts.`,
          granary: `${v.name} has gone hungry for the last time. It raises a granary.`,
          hearths: `${v.name} learns to bank a fire in stone, and sleeps warm.`,
          ditches: `${v.name} digs ditches, so the fields can drink when the sky will not help.`,
          terraces: `${v.name} cuts the hillside into steps and plants them.`,
          mills: `${v.name} is tired of losing roofs to the wind, and puts it to work. A mill goes up.`,
          boats: `${v.name} builds a boat that comes back.`,
          longships: `${v.name} lays a keel as long as a house.`,
        }[k];
        this.log(T, v.x, v.z, 3);
        this.emit('craft', { x: v.x, z: v.z, c: k, v: v.id, name: v.name });
      },

      /* ---------- finding a way ---------- */
      path(x0, z0, x1, z1, max = 5000) {
        // A*, preferring worn roads and gentle ground, avoiding deep water and fire
        const s = this.idx(x0, z0),
          t = this.idx(x1, z1),
          { gs, stamp, from, H, d, comp } = this,
          id = ++this.sid,
          gx = t % N,
          gz = (t / N) | 0,
          heap = [],
          key = [];
        if (s === t) return [];
        if (comp[s] && comp[t] && comp[s] !== comp[t]) return null;
        const push = (i, k) => {
          let c = heap.length;
          heap.push(i);
          key.push(k);
          while (c) {
            const p = (c - 1) >> 1;
            if (key[p] <= k) break;
            heap[c] = heap[p];
            key[c] = key[p];
            c = p;
          }
          heap[c] = i;
          key[c] = k;
        };
        const pop = () => {
          const r = heap[0],
            i = heap.pop(),
            k = key.pop(),
            n = heap.length;
          if (n) {
            let c = 0;
            for (;;) {
              let q = 2 * c + 1;
              if (q >= n) break;
              if (q + 1 < n && key[q + 1] < key[q]) q++;
              if (key[q] >= k) break;
              heap[c] = heap[q];
              key[c] = key[q];
              c = q;
            }
            heap[c] = i;
            key[c] = k;
          }
          return r;
        };
        const h = i => {
          const a = (i % N) - gx,
            b = ((i / N) | 0) - gz;
          return Math.sqrt(a * a + b * b) * 0.7;
        };
        gs[s] = 0;
        stamp[s] = id;
        from[s] = -1;
        push(s, h(s));
        while (heap.length && max--) {
          const i = pop();
          if (i === t) {
            const out = [];
            for (let j = t; j !== s; j = from[j]) out.push(j);
            return out.reverse();
          }
          const x = i % N,
            z = (i / N) | 0;
          for (let k = 0; k < 8; k++) {
            const X = x + [1, -1, 0, 0, 1, 1, -1, -1][k],
              Z = z + [0, 0, 1, -1, 1, -1, 1, -1][k];
            if (X < 1 || Z < 1 || X > N - 2 || Z > N - 2) continue;
            const j = Z * N + X,
              w = d[j];
            if (w > 0.6 && !(d[i] > 0.6)) continue;
            const dh = H[j] - H[i];
            const c =
              gs[i] +
              (k > 3 ? 1.414 : 1) *
                (1 +
                  (dh > 0 ? dh * 2.2 : -dh * 0.6) +
                  (w > 0.1 ? 2 + w * 5 : 0) +
                  this.fire[j] * 25 +
                  (this.lava[j] > 0.01 ? 80 : 0) +
                  this.W[j] * 0.5 +
                  this.snow[j] * 0.4) *
                (1 - 0.35 * this.path_[j]);
            if (stamp[j] !== id || c < gs[j] - 1e-6) {
              stamp[j] = id;
              gs[j] = c;
              from[j] = i;
              push(j, c + h(j));
            }
          }
        }
        return null;
      },
      go(p, act, x, z, work, extra) {
        const path = this.path(p.x, p.z, x, z, extra && extra.far ? 26000 : 5000);
        if (!path) return false;
        if (act !== 'go') p.act = act;
        p.task = { act, x, z, path, k: 0, work, ...extra };
        return true;
      },

      /* ---------- a day in the life ---------- */
      folk() {
        const t = this.t;
        for (let k = this.people.length - 1; k >= 0; k--) {
          const p = this.people[k],
            v = this.vil(p.v),
            i = this.idx(p.x, p.z),
            dep = this.d[i];
          p.age += 6 / YEAR;
          p.hunger += 0.01;
          if (p.hunger >= 1) {
            if (v.food >= 0.6) {
              v.food -= p.age < 12 ? 0.5 : 1;
              p.hunger = 0;
            } else p.hunger = 1;
          }
          const home = Math.abs(p.x - v.x) + Math.abs(p.z - v.z) < 12,
            stilts = v.craft.stilts >= 1 && home && !p.boat && !p.sung;
          let dh = 0.0015,
            why = '';
          if (p.hunger >= 1) {
            dh = -0.0011 * (0.55 + ((p.id * 53) % 100) / 90 + (p.age > 50 ? 0.4 : 0));
            why = 'hunger';
          }
          if ((t + p.id) % 10 === 0) p.T = this.temp(p.x, p.z) + (v.wood > 0.2 && home ? (v.craft.hearths >= 1 ? 13 : 7) : 0);
          if (p.T < -3) {
            dh = -0.0011;
            why = 'cold';
          }
          if (p.out && dh > 0) {
            const raw = p.T < 7 || this.R[this.ai(p.x, p.z)] > 0.0009;
            dh = (this.tempest > 0.3 ? -0.005 : raw ? -0.0022 : -0.0003) * (0.6 + ((p.id * 37) % 100) / 125);
            why = 'exposure';
          }
          if (!p.boat && dep > (stilts ? 1.2 : 0.8)) {
            dh = -0.016;
            why = 'the sea';
          }
          if (this.fire[i] > 0.1) {
            dh = -0.02;
            why = 'fire';
          }
          if (this.lava[i] > 0.03) {
            dh = -0.2;
            why = 'the mountain';
          }
          p.hp = Math.min(1, p.hp + dh);
          if (dh < 0) p.ail = why;
          if (p.hp <= 0 || p.age > 62 + ((p.id * 7) % 19)) {
            this.die(p, k, v);
            continue;
          }
          for (const a of ACTS) p.e[a] *= 0.986;
          if (p.boat) {
            p.e.sail = 1;
            continue;
          }
          if (p.sung) {
            this.sleepwalk(p, v);
            continue;
          }
          const T = p.task;
          if (!T) {
            if ((t + p.id) % 4 === 0) this.decide(p, v);
            continue;
          }
          if (T.k < T.path.length) {
            const j = T.path[T.k],
              x = j % N,
              z = (j / N) | 0,
              dx = x - p.x,
              dz = z - p.z,
              l = Math.sqrt(dx * dx + dz * dz),
              s =
                (0.3 / (1 + Math.max(0, this.H[j] - this.H[i]) + (dep > 0.1 ? 1 : 0))) *
                (p.age > 50 ? 0.8 : 1) *
                (1 + this.path_[i] * 0.3) *
                (T.slow || 1);
            if (this.d[j] > 0.7 && dep < 0.6) {
              p.task = null;
              continue;
            }
            if (l <= s) {
              p.x = x;
              p.z = z;
              T.k++;
              if (this.path_[j] < 1) this.path_[j] = Math.min(1, this.path_[j] + 0.03);
            } else {
              p.x += (dx / l) * s;
              p.z += (dz / l) * s;
            }
          } else if (T.work-- > 0) {
            p.e[T.act] = 1;
            if (T.act === 'gather' && T.work % 12 === 0) this.talk(p);
          } else {
            p.task = null;
            if (T.act !== 'go') this.finish(p, v, T);
          }
        }
      },
      die(p, k, v, how) {
        const old = !how && p.hp > 0;
        this.people.splice(k, 1);
        this.stats.died++;
        if (p.boat) for (const b of this.boats) b.crew = b.crew.filter(q => q !== p.id);
        this.emit('death', { x: p.x, z: p.z, old: old ? 1 : 0 });
        this.log(
          old ? `${p.name} of ${v.name} dies old, at ${p.age | 0}.` : `${p.name} of ${v.name} is lost to ${how || p.ail}.`,
          p.x,
          p.z,
          old ? 0 : 1,
        );
        if (!old && p.ail === 'hunger') this.learn(v, 'granary', 0.3);
        if (!old && p.ail === 'cold') this.learn(v, 'hearths', 0.3);
      },
      decide(p, v) {
        if (this.d[this.idx(p.x, p.z)] > 0.5) {
          // wade for the nearest dry ground
          for (let r = 2; r < 26; r += 2)
            for (let q = 0; q < 10; q++) {
              const a = q * 0.628,
                x = p.x + Math.cos(a) * r,
                z = p.z + Math.sin(a) * r,
                j = this.idx(x, z);
              if (this.d[j] < 0.1 && this.H[j] > this.sl + 0.4) {
                if (!this.go(p, 'go', x, z, 5)) {
                  p.x += Math.cos(a) * 0.6;
                  p.z += Math.sin(a) * 0.6;
                }
                return;
              }
            }
          return;
        }
        if (p.crewOf) {
          // part of a boat's crew: go aboard, or wait where the boat put in
          const b = this.boats.find(q => q.id === p.crewOf);
          if (!b || (b.st !== 'board' && b.st !== 'ashore')) p.crewOf = 0;
          else if (b.st === 'board' && v.port && this.go(p, 'sail', v.port.x, v.port.z, 1, { far: 1, board: b.id })) return;
          else if (b.st === 'ashore') {
            p.task = { act: 'gather', path: [], k: 0, work: 20 };
            return;
          } else p.crewOf = 0;
        }
        if (Math.hypot(p.x - v.x, p.z - v.z) > 24) {
          if (this.go(p, 'go', v.x, v.z, 2, { far: 1 })) return;
          if (this.stranded(p, v)) return;
          p.x += Math.sign(v.x - p.x) * 0.1;
          p.z += Math.sign(v.z - p.z) * 0.1;
          return;
        }
        const near = () => {
          const a = this.rnd() * TAU,
            r = 1 + this.rnd() * 2.2;
          return [v.x + Math.cos(a) * r, v.z + Math.sin(a) * r];
        };
        if (p.age < 12) {
          const [x, z] = near();
          if (!this.go(p, 'gather', x, z, 30)) p.task = { act: 'gather', path: [], k: 0, work: 30 };
          return;
        }
        const n = Math.max(1, v.pop),
          per = v.food / n,
          y = (this.t % YEAR) / YEAR,
          need = clamp(1.7 - per / (y > 0.4 && y < 0.75 ? 7 : 4.5), 0.02, 1.7),
          wood = clamp(1.3 - v.wood / (n * 1.7 + 5), 0, 1.2),
          st = v.sites,
          U = {};
        U.forage = need * (st.forage ? st.forage.y : 0) * 1.1;
        U.fish = need * (st.fish ? st.fish.y : 0) * 1.15;
        U.hunt = need * (st.hunt ? 0.62 : 0);
        U.farm = v.farm ? v.farm.u * (0.5 + need * 0.5) : 0;
        U.fell = st.fell ? wood * 0.8 : 0;
        U.build = v.plan ? (v.plan.k === 'hut' ? 0.95 : 0.72) * (v.wood >= 1 || v.plan.k === 'levee' ? 1 : 0) : 0;
        U.offer = (v.prayer ? 0.75 : 0.1) * (0.3 + p.tr.devout) * (0.6 + p.faith);
        U.gather = need > 1.2 ? 0.08 : 0.16 + (y > 0.75 ? 0.12 : 0);
        U.sail = 0;
        const ebb = this.story.ch === 2,
          goal = v.quest && need < (ebb ? 1.5 : 1.3) && v.scouts < Math.max(1, n * (ebb ? 0.18 : 0.08)) ? v.quest : null;
        U.seek = goal ? goal.u * (0.5 + p.tr.curious) : 0; // a few at a time go looking
        let best = 'gather',
          bs = 0;
        for (const a of ACTS) {
          let u = U[a];
          if (p.b[a] < -0.6 && need < 1.4) u = 0;
          u *= Math.exp((SWAY[a] || 1.7) * p.b[a]) * (0.75 + this.rnd() * 0.5);
          if (u > bs) {
            bs = u;
            best = a;
          }
        }
        let x,
          z,
          w = 26,
          ex;
        if (best === 'farm') {
          x = v.farm.i % N;
          z = (v.farm.i / N) | 0;
          ex = { i: v.farm.i };
        } else if (best === 'build') {
          x = v.plan.x;
          z = v.plan.z;
          w = 30;
        } else if (best === 'offer') {
          const s = v.shrine || v;
          x = s.x + this.rnd() * 2 - 1;
          z = s.z + this.rnd() * 2 - 1;
          w = 24;
        } else if (best === 'gather') {
          [x, z] = near();
          w = 40;
        } else if (best === 'seek') {
          x = goal.x;
          z = goal.z;
          w = 30;
          ex = { far: 1, q: goal.id };
          v.scouts++;
        } else {
          const s = this.pick(st[best].l);
          x = s % N;
          z = (s / N) | 0;
          ex = { i: s };
        }
        if (!this.go(p, best, x, z, w, ex)) {
          if (best === 'seek') v.quest = null;
          p.task = { act: 'gather', path: [], k: 0, work: 12 };
        }
      },
      finish(p, v, T) {
        if (T.board) {
          const b = this.boats.find(q => q.id === T.board);
          if (b && p.crewOf === b.id && (b.st === 'board' || b.st === 'ashore')) this.aboard(b, p);
          return;
        }
        if (T.haul >= 0) {
          this.delivered(p, v, T.haul);
          return;
        }
        const winter = this.season === 'Winter';
        let bring = 0,
          wood = 0,
          what = '';
        if (T.act === 'forage') {
          const i = T.i,
            q = this.G[i] * 0.5 + this.mast(i);
          bring = q * (winter ? 1.1 : 3.6);
          this.G[i] *= 0.75;
          what = 'basket';
        }
        if (T.act === 'fish') {
          const a = this.pick(this.shoal(T.i));
          if (a) {
            const f = Math.min(this.fish[a], 0.16);
            this.fish[a] -= f;
            bring = f * 22;
            what = 'fish';
            if (bring > 1) this.learn(v, 'boats', 0.014 * (0.5 + p.tr.curious));
          }
        }
        if (T.act === 'hunt') {
          let b = null,
            bd = 9;
          for (const q of this.grazers) {
            const dd = Math.hypot(q.x - p.x, q.z - p.z);
            if (dd < bd) {
              bd = dd;
              b = q;
            }
          }
          if (b && this.rnd() < 0.75 - b.g.wary * 0.5) {
            this.grazers.splice(this.grazers.indexOf(b), 1);
            bring = 4 + b.g.size * 4;
            what = 'meat';
          }
          for (const q of this.grazers)
            if (Math.hypot(q.x - p.x, q.z - p.z) < 9) {
              q.run = 30;
              q.tx = q.x + (q.x - p.x) * 3;
              q.tz = q.z + (q.z - p.z) * 3;
            }
        }
        if (T.act === 'farm') {
          const j = T.i;
          if (this.field[j] && this.crop[j] > 0.62) {
            bring = 8 * this.crop[j] * (v.mill ? 1.35 : 1);
            what = 'grain';
            this.crop[j] = 0;
            if ((v.reaped = (v.reaped || 0) + bring) > 24) {
              v.reaped = 0;
              this.sign('harvest', 0.55, v.x, v.z, 10, 0.4);
            }
          } else if (!this.field[j] && !this.seaMask[j]) {
            this.field[j] = 1;
            this.W[j] = 0;
            this.sp[j] = 0;
            this.G[j] = 0;
            this.crop[j] = 0.05;
            v.fields.push(j);
            const s = this.slope(j);
            if (v.craft.terraces >= 1) {
              this.H[j] += (Math.round(this.H[j] / 0.5) * 0.5 - this.H[j]) * 0.7;
              this.built[j] = 0.6;
            } else if (s > 0.28) this.learn(v, 'terraces', 0.05);
          } else {
            this.F[j] = Math.min(1, this.F[j] + 0.05);
            this.crop[j] = Math.min(1, this.crop[j] + 0.04);
          }
        }
        if (T.act === 'fell' && this.W[T.i] > 0.3) {
          this.W[T.i] -= 0.55;
          if (this.W[T.i] < 0.08) {
            this.W[T.i] = 0;
            this.sp[T.i] = 0;
          }
          wood = 2.4;
          what = 'wood';
        }
        if (T.act === 'build' && v.plan) this.raise(v, v.plan);
        if (T.act === 'offer') {
          const lost = p.deep > p.faith + 0.1;
          if (lost) p.deep = Math.min(1, p.deep + 0.012);
          else {
            p.faith = Math.min(1, p.faith + 0.012);
            this.sway = Math.min(this.cap, this.sway + 0.35);
          }
        }
        if (T.act === 'seek') this.arrive(p, v, T.q);
        if (bring || wood) {
          const cap = (v.pop * 14 + 20) * (v.granary ? 2 : 1);
          v.food = Math.min(cap, v.food + bring);
          v.wood = Math.min(v.pop * 3 + 20, v.wood + wood);
          if (this.go(p, 'go', v.x + this.rnd() * 3 - 1.5, v.z + this.rnd() * 3 - 1.5, 3)) p.task.bag = what;
        }
      },
      mast(i) {
        const y = (this.t % YEAR) / YEAR,
          k = this.sp[i];
        return this.W[i] * (k === 1 || k > 3 ? 0.9 : 0.36) * (y > 0.38 && y < 0.78 ? 1.05 : 0.68);
      }, // woods feed people in autumn, and barely otherwise
      /* One more pair of hands on whatever the village is building. */
      raise(v, B) {
        if (B.k === 'levee') {
          for (let a = -1; a < 2; a++)
            for (let b = -1; b < 2; b++) {
              const j = this.idx(B.x + a, B.z + b);
              this.H[j] += a || b ? 0.1 : 0.22;
              this.built[j] = 1;
              this.W[j] = 0;
              this.sp[j] = 0;
            }
          this.dirtyH = 1;
          v.plan = null;
          this.once('levee' + v.id, `Tired of wet floors, ${v.name} starts piling up a sea wall.`, B.x, B.z, 2);
          return;
        }
        if (v.wood < 1) return;
        v.wood--;
        if (++B.n < B.need) return;
        v.plan = null;
        const j = this.idx(B.x, B.z);
        this.W[j] = 0;
        this.sp[j] = 0;
        if (B.k === 'hut') this.addHut(B.x, B.z, v);
        else if (B.k === 'boat' || B.k === 'longship') this.launch(v, B.k === 'longship');
        else {
          v[B.k] = { x: B.x, z: B.z, a: +Math.atan2(v.z - B.z, v.x - B.x).toFixed(2) };
          if (B.k === 'shrine')
            this.log(`${v.name} raises a standing stone, so that whatever moves the weather can find them.`, B.x, B.z, 2);
          this.emit('built', { x: B.x, z: B.z, b: B.k });
        }
      },
      shoal(i) {
        const x = i % N,
          z = (i / N) | 0,
          o = [];
        for (let q = 0; q < 10; q++) {
          const a = this.ai(x + Math.cos(q * 0.63) * 4, z + Math.sin(q * 0.63) * 4);
          if (this.fish[a] > 0.05) o.push(a);
        }
        return o.length ? o : [0];
      },
      talk(p) {
        // beliefs drift toward those of whoever you sit with, more so if they are older and you are timid
        let q = null;
        for (let k = 0; k < 6; k++) {
          const c = this.pick(this.people);
          if (c !== p && c.v === p.v && c.age > 11 && !c.boat && Math.hypot(c.x - p.x, c.z - p.z) < 5) {
            q = c;
            break;
          }
        }
        if (!q) return;
        const w = 0.1 * (1.2 - p.tr.bold) * (q.age > p.age ? 1.3 : 0.8);
        for (const a of ACTS) {
          if (Math.abs(q.b[a]) > Math.abs(p.b[a]) && q.why[a]) p.why[a] = q.why[a];
          p.b[a] += (q.b[a] - p.b[a]) * w;
        }
        p.hb += (q.hb - p.hb) * w;
        p.faith += (q.faith - p.faith) * w;
        p.deep += (q.deep - p.deep) * w;
      },

      /* ---------- signs ----------
         A sign is anything striking that people see. Each witness credits or blames whatever they were lately doing, and the place
         where it happened. That is the whole of their religion; nothing else writes to it. Signs can come from the sky or from the deep. */
      sign(kind, val, x, z, r, str, deep) {
        const key = kind + ((x / 14) | 0) + ',' + ((z / 14) | 0);
        if (this.t - (this.last[key] || -999) < 70) return 0;
        let n = 0,
          shift = 0;
        const elev = clamp((this.hAt(x, z) - this.line) / 1.6, -1, 1),
          seen = new Set();
        const fog = this.mist[this.ai(x, z)];
        if (!deep) r *= 1 - fog * 0.6; // nobody sees far in a fog
        for (const p of this.people) {
          if (p.age < 8 || Math.abs(p.x - x) > r || Math.hypot(p.x - x, p.z - z) > r) continue;
          n++;
          const hb0 = p.hb;
          seen.add(p.v);
          let top = null,
            te = 0.25;
          const lr = str * (0.35 + 0.5 * p.tr.devout);
          for (const a of ACTS) {
            const e = p.e[a];
            if (e < 0.12) continue;
            p.b[a] = clamp(p.b[a] + lr * e * (val - p.b[a]) * 0.75, -1, 1);
            if (e > te) {
              te = e;
              top = a;
            }
          }
          if (top) p.why[top] = kind;
          p.hb = clamp(p.hb + lr * val * elev * (HB[kind] ?? 0.6), -1, 1);
          shift += p.hb - hb0;
          if (deep) p.deep = clamp(p.deep + lr * Math.abs(val) * 0.5, 0, 1);
          else {
            if (val > 0) {
              p.faith = Math.min(1, p.faith + 0.1 * str);
              p.deep = Math.max(0, p.deep - 0.16 * str);
            } else {
              p.faith = clamp(p.faith + (p.tr.devout - 0.8) * 0.12, 0, 1);
              p.deep = Math.max(0, p.deep - 0.05 * str);
            }
          }
          if (p.sung && !deep) this.wake(p, kind);
          p.mem.push({ k: kind, v: val, a: top, t: this.t, x: Math.round(x), z: Math.round(z) });
          if (p.mem.length > 7) p.mem.shift();
          this.emit('feel', { id: p.id, v: val, d: deep ? 1 : 0 });
          if (val < -0.6 && p.task && p.task.act !== 'go' && !p.task.haul && this.rnd() > p.tr.bold * 0.6) p.task = null;
        }
        if (!n) return 0;
        this.last[key] = this.t;
        this.stats.signs++;
        this.emit('sign', { s: kind, v: val, x, z, n, shift: shift / n, d: deep ? 1 : 0 });
        for (const id of seen) {
          const v = this.vil(id),
            cx = x >> 3,
            cz = z >> 3;
          for (let a = -1; a < 2; a++)
            for (let b = -1; b < 2; b++) {
              const X = cx + a,
                Z = cz + b;
              if (X >= 0 && Z >= 0 && X < RG && Z < RG) {
                const j = Z * RG + X;
                v.regard[j] = +clamp(v.regard[j] + val * str * (a || b ? 0.16 : 0.4), -1, 1).toFixed(3);
              }
            }
          if (kind === 'gale') this.learn(v, 'mills', 0.16);
          if (kind === 'fire') this.learn(v, 'ditches', 0.14);
          if (kind === 'quake' || kind === 'slide') this.learn(v, 'terraces', 0.2);
        }
        return n;
      },

      /* ---------- where to live ---------- */
      siteScore(x, z, v) {
        const i = this.idx(x, z),
          h = this.H[i];
        if (this.seaMask[i] || h < this.sl + 0.7 || this.d[i] > 0.05 || this.slope(i) > 0.6 || this.lava[i] > 0.01) return -9;
        let sl = 0,
          green = 0,
          fresh = 0,
          food = 0,
          room = 0;
        for (let q = 0; q < 16; q++) {
          const r = 3 + (q % 4) * 3,
            a = q * 2.4,
            j = this.idx(x + Math.cos(a) * r, z + Math.sin(a) * r),
            k = this.slope(j);
          if (r < 7) sl += k;
          if (r < 10 && k < 0.85 && !this.seaMask[j] && this.H[j] > this.sl + 0.4) room++;
          green += this.W[j] * 0.7 + this.G[j] * 0.5;
          if (this.seaMask[j]) food += 0.13;
          else if (this.d[j] > 0.04) fresh = 0.7;
          food += this.F[j] * 0.12;
        }
        if (room < 4) return -9; // somewhere to put the houses
        return (
          0.7 +
          Math.min(room, 9) * 0.1 -
          sl * 0.28 +
          green * 0.08 +
          fresh +
          food * 0.55 +
          (this.Ta[i] - 11) * 0.11 +
          v.regard[this.ri(x, z)] * 1.6 +
          v.hb * 3 * clamp((h - this.line) / 2, -1, 1) -
          Math.max(0, h - 2.2) * 0.3 * (1 - clamp(v.hb * 1.6, 0, 1)) -
          Math.max(0, h - 10) * 0.25
        );
      },
      hutSite(v, near = 1.8, far = 6) {
        let best = null,
          bs = -5;
        const lim = v.craft.stilts >= 1 || v.craft.terraces >= 1 ? 1 : 0.8,
          out = far + Math.min(4, v.pop / 14),
          taken = (x, z, r) => {
            for (const k of ['shrine', 'granary', 'mill']) if (v[k] && Math.hypot(v[k].x - x, v[k].z - z) < r) return true;
            return (
              this.huts.some(h => Math.abs(h.x - x) < r && Math.hypot(h.x - x, h.z - z) < r) ||
              this.props.some(h => Math.abs(h.x - x) < 1.3 && Math.abs(h.z - z) < 1.3)
            );
          };
        for (let q = 0; q < 80; q++) {
          const a = this.rnd() * TAU,
            r = near + this.rnd() * out,
            x = Math.round(v.x + Math.cos(a) * r),
            z = Math.round(v.z + Math.sin(a) * r),
            i = this.idx(x, z);
          if (
            this.d[i] > 0.03 ||
            this.seaMask[i] ||
            this.H[i] < this.sl + 0.5 ||
            this.slope(i) > lim ||
            this.field[i] ||
            this.lava[i] > 0.01 ||
            taken(x, z, 1.9)
          )
            continue;
          const s = -this.slope(i) * 2 - r * 0.12 + this.H[i] * (0.05 + v.hb * 0.5) + this.rnd() * 0.3;
          if (s > bs) {
            bs = s;
            best = { x, z };
          }
        }
        return best;
      },

      /* ---------- the village council, once every 25 ticks ---------- */
      surf(i) {
        const m = this.seaMask;
        return m[i + 5] || m[i - 5] || m[i + 5 * N] || m[i - 5 * N];
      }, // close enough for a storm to throw waves at
      council() {
        for (let k = this.villages.length - 1; k >= 0; k--) {
          const v = this.villages[k],
            ps = this.people.filter(p => p.v === v.id),
            hs = this.huts.filter(h => h.v === v.id),
            n = (v.pop = ps.length);
          if (!n) {
            this.villages.splice(k, 1);
            for (const h of hs) h.v = 0;
            for (const j of v.fields) this.field[j] = 0;
            for (const b of this.boats) if (b.v === v.id) b.v = 0;
            this.log(`No one lives in ${v.name} any more.`, v.x, v.z, 2);
            continue;
          }
          for (const h of hs) this.clearing(h.x, h.z, 1.7);
          this.clearing(v.x, v.z, 3.4);
          const ad = ps.filter(p => p.age >= 12),
            y = (this.t % YEAR) / YEAR;
          v.scouts = 0;
          for (const p of ps) if (p.task && p.task.act === 'seek') v.scouts++;
          this.creeds(v, ad);
          this.stock(v, n);
          this.scout(v, y);
          this.fields(v, n, hs, y);
          this.damage(v, ps, hs);
          this.plans(v, n, hs);
          this.prayers(v, ps, y);
          this.births(v, n, ad, hs);
          this.leaving(v, n, ps, ad, hs);
        }
        if (this.people.length > this.stats.peak) this.stats.peak = this.people.length;
      },
      creeds(v, ad) {
        // when enough of them agree, it becomes something the village says
        const mean = f => (ad.length ? ad.reduce((s, p) => s + f(p), 0) / ad.length : 0);
        v.hb = mean(p => p.hb);
        v.faith = mean(p => p.faith);
        v.deep = mean(p => p.deep);
        for (const a of ACTS) {
          for (const p of ad) p.b[a] *= 0.993; // what is not repeated fades
          const b = (v.b[a] = mean(p => p.b[a])),
            c = v.creed[a] || 0,
            w = {};
          for (const p of ad) if (p.why[a]) w[p.why[a]] = (w[p.why[a]] || 0) + 1;
          const top = Object.keys(w).sort((q, r) => w[r] - w[q])[0];
          if (Math.abs(b) > 0.34 && Math.sign(b) !== c && top && !(a === 'farm' && top === 'harvest')) {
            v.creed[a] = Math.sign(b);
            v.cw[a] = top;
            this.log(`${v.name} now holds that ${this.tenet(a, Math.sign(b), top)}.`, v.x, v.z, 3);
            this.emit('creed', { x: v.x, z: v.z, v: b });
          } else if (Math.abs(b) < 0.15 && c) {
            v.creed[a] = 0;
            this.log(`${v.name} no longer says that ${this.tenet(a, c, v.cw[a])}.`, v.x, v.z, 1);
          }
        }
        const hc = v.creed.high || 0;
        if (Math.abs(v.hb) > 0.3 && Math.sign(v.hb) !== hc) {
          v.creed.high = Math.sign(v.hb);
          this.log(
            v.hb > 0
              ? `${v.name} has come to think the high ground is safe, and the shore is not.`
              : `${v.name} has come to think the shore is kind, and the heights are not.`,
            v.x,
            v.z,
            3,
          );
        }
        const dc = v.creed.deep || 0;
        if (v.deep > 0.4 && !dc) {
          v.creed.deep = 1;
          this.log(`${v.name} has begun to pray to the sea.`, v.x, v.z, 3);
        } else if (v.deep < 0.2 && dc) {
          v.creed.deep = 0;
          this.log(`${v.name} has turned its back on the sea.`, v.x, v.z, 3);
        }
      },
      tenet(a, s, why) {
        return why === 'silence' ? `${DOING[a]} achieves nothing` : `${DOING[a]} brings ${SIGN[why]}`;
      },
      stock(v, n) {
        const Tv = this.temp(v.x, v.z);
        if (Tv < 4) v.wood = Math.max(0, v.wood - ((n * 0.0045 * (4 - Tv)) / 4) * 25 * (v.craft.hearths >= 1 ? 0.5 : 1));
        v.food *= v.granary ? 0.9992 : 0.998;
        if (v.food < n * 0.7) this.learn(v, 'granary', 0.035);
        if (v.craft.ditches >= 1) for (const j of v.fields) if (this.M[j] < 0.25) this.M[j] += 0.01;
        if (v.food < n * 0.5) {
          // neighbours who have enough send some over
          const c = this.comp[this.idx(v.x, v.z)];
          let b = null,
            bs = 0;
          for (const w of this.villages) {
            const spare = w.food - w.pop * 3.2,
              dd = Math.hypot(w.x - v.x, w.z - v.z);
            if (w !== v && spare > 3 && dd < 70 && this.comp[this.idx(w.x, w.z)] === c && spare - dd * 0.1 > bs) {
              bs = spare - dd * 0.1;
              b = w;
            }
          }
          if (b) {
            const q = Math.min(n * 1.5, (b.food - b.pop * 3.2) * 0.5);
            b.food -= q;
            v.food += q;
            if (this.t > (v.aided || -999) + 500) {
              v.aided = this.t;
              this.log(`${b.name} sends grain to ${v.name}, which has none.`, v.x, v.z, 2);
              this.emit('aid', { x: b.x, z: b.z, tx: v.x, tz: v.z });
            }
          }
        }
      },
      scout(v, y) {
        // who knows where the food is
        const reach = v.food < v.pop * 0.8 ? 27 : 17,
          S = {},
          best = (k, j, q) => (S[k] || (S[k] = [])).push([q, j]),
          pen = j => 1 + 0.8 * v.regard[((j / N) >> 3) * RG + ((j % N) >> 3)];
        for (let q = 0; q < 190; q++) {
          const a = this.rnd() * TAU,
            r = 2 + this.rnd() * reach,
            j = this.idx(v.x + Math.cos(a) * r, v.z + Math.sin(a) * r),
            far = 1 - r * 0.024;
          if (this.d[j] > 0.45) continue;
          if (!this.seaMask[j]) {
            best('forage', j, (this.G[j] * 0.5 + this.mast(j)) * far * pen(j) * (y > 0.75 ? 0.35 : 1));
            if (this.W[j] > 0.45) best('fell', j, this.W[j] * far * pen(j));
          }
          if (this.H[j] < this.sl + 1.6) {
            const f = this.shoal(j);
            if (f[0]) best('fish', j, f.reduce((s, b) => s + this.fish[b], 0) * 0.11 * far * pen(j));
          }
        }
        for (const b of this.grazers) {
          const dd = Math.hypot(b.x - v.x, b.z - v.z);
          if (dd < reach) best('hunt', this.idx(b.x, b.z), 1 - dd * 0.03);
        }
        v.sites = {};
        for (const k in S) {
          const l = S[k].sort((a, b) => b[0] - a[0]).slice(0, 6);
          v.sites[k] = { y: l.reduce((s, q) => s + q[0], 0) / l.length, l: l.map(q => q[1]) };
        }
        this.curiosity(v);
      },
      fields(v, n, hs, y) {
        v.fields = v.fields.filter(j => this.field[j]);
        const ripe = v.fields.filter(j => this.crop[j] > 0.62),
          steep = v.craft.terraces >= 1 ? 1 : 0.4;
        let fa = null;
        if (ripe.length) fa = { i: this.pick(ripe), u: 1.5 };
        else if (y < 0.42 && v.fields.length < n * 1.5) {
          let bs = 0.35,
            bi = -1;
          for (let q = 0; q < 50; q++) {
            const a = this.rnd() * TAU,
              r = 3 + this.rnd() * 7,
              j = this.idx(v.x + Math.cos(a) * r, v.z + Math.sin(a) * r),
              sl = this.slope(j);
            if (
              this.seaMask[j] ||
              this.d[j] > 0.03 ||
              this.field[j] ||
              sl > steep ||
              this.path_[j] > 0.5 ||
              hs.some(h => Math.hypot(h.x - (j % N), h.z - ((j / N) | 0)) < 1.5)
            )
              continue;
            const s = this.F[j] - this.salt[j] * 2 - sl * (steep > 0.5 ? 0.3 : 1) - this.W[j] * 0.3 + this.M[j];
            if (s > bs) {
              bs = s;
              bi = j;
            }
          }
          if (bi >= 0) fa = { i: bi, u: v.fields.length < n * 0.8 ? 1.3 : 0.85 };
        } else if (v.fields.length && y < 0.6) fa = { i: this.pick(v.fields), u: 0.3 };
        v.farm = fa;
      },
      damage(v, ps, hs) {
        const t = this.t,
          av = this.ai(v.x, v.z),
          Tv = this.T[av],
          stilts = v.craft.stilts >= 1;
        let wet = 0;
        for (const h of hs) {
          const j = this.idx(h.x, h.z),
            d = this.d[j] - (stilts ? 1.15 : 0);
          if (this.d[j] > 0.12) wet++;
          if (d > 0.12) h.hp -= d > 0.5 ? 0.09 : 0.025;
          else if (!stilts && this.tempest > 0.3 && this.H[j] < this.sl + 0.35 && this.surf(j)) h.hp -= 0.045;
          else if (h.hp < 1 && v.wood > 2) {
            h.hp = Math.min(1, h.hp + 0.02);
            v.wood -= 0.05;
          }
          if (this.fire[j] > 0.15 || this.fire[j + 1] > 0.3 || this.fire[j - 1] > 0.3) h.hp -= 0.3;
          if (this.lava[j] > 0.03) h.hp = 0;
          if (h.hp <= 0) {
            this.huts.splice(this.huts.indexOf(h), 1);
            this.emit('fall', { x: h.x, z: h.z });
          }
        }
        for (const k of ['shrine', 'granary', 'mill']) {
          const b = v[k];
          if (!b) continue;
          const j = this.idx(b.x, b.z);
          if (this.d[j] > (k === 'granary' ? 2 : 1.2) || this.fire[j] > 0.4 || this.lava[j] > 0.03) {
            b.hp = (b.hp ?? 1) - 0.12;
            if (b.hp <= 0) {
              v[k] = null;
              this.emit('fall', { x: b.x, z: b.z });
            }
          }
        }
        ps.forEach((p, q) => {
          p.out = q >= hs.length * 4 && t - Math.max(v.born, v.influx || 0) > (this.tempest > 0.3 ? 90 : 320) && !p.boat;
        }); // no roof to sleep under
        if (this.d[this.idx(v.x, v.z)] > (stilts ? 1.05 : 0.35)) {
          if (v.food > 8) this.log(`The stores of ${v.name} are under water.`, v.x, v.z, 2);
          v.food *= v.granary ? 0.85 : 0.3;
          v.wood *= 0.3;
        }
        if (wet) {
          v.floods++;
          this.sign('flood', -0.9, v.x, v.z, 9, 0.5);
          this.learn(v, 'stilts', this.story.ch === 1 ? 0.018 : 0.055);
          this.once('fl' + v.id, `Water comes in under the doors of ${v.name}.`, v.x, v.z, 2);
        }
        if (Tv < -3) {
          this.learn(v, 'hearths', 0.02);
          if (this.rnd() < 0.06) this.sign('cold', -0.45, v.x, v.z, 9, 0.3);
        }
        if (Math.hypot(this.U[av], this.V[av]) > 0.85) this.sign('gale', -0.5, v.x, v.z, 10, 0.4);
      },
      plans(v, n, hs) {
        if (v.plan) {
          if (this.d[this.idx(v.plan.x, v.plan.z)] > 0.5) v.plan = null;
          return;
        }
        const at = (k, need, s) => {
            if (s) v.plan = { k, n: 0, need, x: s.x, z: s.z };
          },
          c = v.craft,
          ships = this.boats.filter(b => b.v === v.id);
        const P = v.port;
        if (
          P &&
          this.story.ch === 3 &&
          c.longships >= 1 &&
          v.wood > 3 &&
          ships.filter(b => b.big).length < Math.ceil(n / 15) &&
          this.restless(v)
        )
          return at('longship', 8, P);
        if (P && c.boats >= 1 && v.wood > 5 && !ships.length && n > 4) return at('boat', 4, P);
        if (n > hs.length * 3 - 3) return at('hut', 3, this.hutSite(v));
        if (!v.shrine && v.faith > 0.36) return at('shrine', 4, this.hutSite(v));
        if (c.granary >= 1 && !v.granary && v.wood > 4) return at('granary', 6, this.hutSite(v, 2));
        if (c.mills >= 1 && !v.mill && v.wood > 4 && v.fields.length > 4) return at('mill', 6, this.hutSite(v, 4, 6));
        if (P && c.boats >= 1 && v.wood > 6 && n > 14 && ships.length < 2) return at('boat', 4, P);
        if (v.floods > 3 && v.hb < 0.45 && c.stilts !== 1 && hs.length) {
          const h = this.pick(hs);
          let b = null,
            bh = 1e9;
          for (let q = 0; q < 12; q++) {
            const x = Math.round(h.x + Math.cos(q * 0.52) * 3),
              z = Math.round(h.z + Math.sin(q * 0.52) * 3),
              j = this.idx(x, z);
            if (this.H[j] < bh && this.d[j] < 0.4 && this.H[j] < this.calmSea() + 1.5) {
              bh = this.H[j];
              b = { x, z };
            }
          }
          at('levee', 1, b);
        }
      },
      /* Prayers come out of real need, and count as answered only if the need really changes. */
      prayers(v, ps, y) {
        const t = this.t,
          n = ps.length,
          av = this.ai(v.x, v.z),
          Tv = this.T[av],
          Rv = this.R[av],
          F = v.fields,
          mean = A => (F.length ? F.reduce((s, j) => s + A[j], 0) / F.length : 0);
        const dry = F.length ? mean(this.M) / CAP : this.M[this.idx(v.x, v.z)] / CAP,
          burn = this.near(this.fire, v.x, v.z, 9, 0.2),
          out = this.boats.find(b => b.v === v.id && (b.st === 'go' || b.st === 'back'));
        if (dry < 0.3 && F.length > 3 && y < 0.7) this.learn(v, 'ditches', 0.02);
        if (v.prayer) {
          const Q = v.prayer,
            ok = {
              rain: () => Rv > 0.0008 || dry > Q.b + 0.12,
              warmth: () => Tv > Q.b + 4,
              quench: () => !burn,
              wind: () => !!out && out.sp > 0.36,
              growth: () => mean(this.crop) > Q.b + 0.14,
            }[Q.k]();
          if (ok) {
            for (const p of ps) p.e.offer = Math.max(p.e.offer, 0.9);
            this.last = {};
            this.sign({ quench: 'answer', growth: 'bloom' }[Q.k] || Q.k, 0.95, v.x, v.z, 14, 0.8);
            this.stats.answered++;
            v.kept = (v.kept || 0) + 1;
            this.sway = Math.min(this.cap, this.sway + 9);
            this.log(`${v.name} asked for ${ASKED[Q.k]}, and it came.`, v.x, v.z, 2);
            this.emit('answer', { x: v.x, z: v.z, p: Q.k, name: v.name });
            v.prayer = null;
            v.quiet = t + 300;
          } else if (t - Q.t > 330) {
            for (const p of ps) {
              p.b.offer = clamp(p.b.offer - 0.13, -1, 1);
              p.why.offer = 'silence';
              p.faith *= 0.85;
            }
            v.prayer = null;
            v.quiet = t + 260;
            this.log(`${v.name} asked, and nothing came.`, v.x, v.z, 1);
            this.emit('silence', { x: v.x, z: v.z, name: v.name });
          }
        } else if (t > (v.quiet || 60)) {
          const eager = this.story.ch === 1 && this.story.step === 0 && t > (v.quiet || 60) + 120,
            can = k => this.unlocked(k); // early on they are quick to ask
          const k = burn
            ? 'quench'
            : dry < (eager ? 0.85 : 0.45) && y < 0.72
              ? 'rain'
              : Tv < (eager ? 6 : 1) && (eager || v.wood < n * 0.8 || Tv < -2.5)
                ? 'warmth'
                : out && out.sp < 0.2 && out.path.length > 14 && can('wind') && this.rnd() < 0.3
                  ? 'wind'
                  : can('bloom') && v.food < n * 2 && F.length > 4 && y > 0.1 && y < 0.55 && mean(this.crop) < 0.5
                    ? 'growth'
                    : null;
          if (k) {
            v.prayer = { k, t, b: k === 'rain' ? dry : k === 'growth' ? mean(this.crop) : Tv, x: k === 'wind' ? out.id : 0 };
            this.emit('pray', { x: v.x, z: v.z, p: k, name: v.name });
            this.once(
              'pray' + k,
              {
                rain: `The fields of ${v.name} are drying. Its people ask for rain.`,
                warmth: `Frost settles on ${v.name}. Its people ask for warmth.`,
                quench: `Fire is near ${v.name}. Its people ask for it to end.`,
                wind: `A boat from ${v.name} sits on flat water. Its people ask for wind.`,
                growth: `The stores of ${v.name} are nearly bare. Its people ask for the fields to grow.`,
              }[k],
              v.x,
              v.z,
              2,
            );
          }
        } else if (Rv > 0.0009 && dry < 0.55 && y < 0.7) this.sign('rain', 0.6, v.x, v.z, 9, 0.35);
      },
      births(v, n, ad, hs) {
        if (
          v.food > n * 2.2 &&
          n < hs.length * 3 &&
          ad.length > 1 &&
          this.people.length < PEOPLE_MAX &&
          this.rnd() < (0.1 * Math.min(ad.length, 10)) / 3
        ) {
          const par = this.pick(ad);
          if (par.age < 48) {
            v.food -= 1.5;
            const c = this.addPerson(v, 0, par);
            this.stats.born++;
            this.emit('birth', { x: v.x, z: v.z });
            this.log(`${c.name} is born in ${v.name}, child of ${par.name}.`, v.x, v.z, 0);
          }
        }
      },
      /* Crowding, fear and faith in some other place are what make people move. */
      leaving(v, n, ps, ad, hs) {
        const t = this.t,
          st = this.story;
        if (t < v.nextMove || (ad.length < 4 && n > 2)) return;
        v.nextMove = t + 130;
        const h0 = this.hAt(v.x, v.z),
          c0 = this.comp[this.idx(v.x, v.z)],
          wet = this.d[this.idx(v.x, v.z)] > 0.3,
          crowd = n > 21 && v.food > n * 2.5,
          y = (t % YEAR) / YEAR,
          bold = crowd || (st.ch === 2 && n > 14),
          here = this.siteScore(v.x | 0, v.z | 0, v),
          fear = Math.min(0.9, v.floods * 0.04);
        const afloat = v.port && this.boats.some(q => q.v === v.id && q.st === 'moored' && !q.big),
          apart = st.ch > 2 ? 10 : 13;
        let bs = -9,
          b = null,
          sea = null,
          ss = -9,
          far = null,
          fs = 0.2;
        const roam = st.ch === 2 && n > 13 && ad.length > 8 && t > (st.trek || 0),
          known = roam ? this.sights.filter(q => q.k === 'isle' && q.seen).map(q => q.isle) : []; // with the sea out, an island somebody has seen is only a walk away
        for (let q = 0; q < 260; q++) {
          const x = (8 + this.rnd() * (N - 16)) | 0,
            z = (8 + this.rnd() * (N - 16)) | 0,
            dd = Math.hypot(x - v.x, z - v.z);
          if (dd < 11 || this.villages.some(o => o !== v && Math.hypot(o.x - x, o.z - z) < apart)) continue;
          const by = this.comp[this.idx(x, z)] === c0;
          if (by ? dd > 64 && !roam : !afloat || !bold || dd > 150) continue;
          const s =
            this.siteScore(x, z, v) + fear * clamp((this.hAt(x, z) - h0) / 3, -1, 1) - dd * (by && dd < 64 ? 0.018 : 0.006);
          if (roam && by && s > fs && dd < 130) {
            const k = this.isleOf(x, z).k;
            if (k !== v.isle && known.includes(k)) {
              fs = s;
              far = { x, z };
            }
          }
          if (by && dd > 64) continue;
          if (by) {
            if (s > bs) {
              bs = s;
              b = { x, z };
            }
          } else if (s > ss) {
            ss = s;
            sea = { x, z };
          }
        }
        if (!wet && this.tempest < 0.2 && y > 0.5 && !(st.ch === 1 && t > 7.4 * YEAR)) return; // nobody starts a new village with winter coming
        const room = this.villages.length < VILLAGE_MAX,
          free = ps.filter(p => !p.boat),
          gap = bs > here + 2.4,
          up = b && this.hAt(b.x, b.z) > this.line ? 1 : -1;
        if (
          sea &&
          room &&
          bold &&
          ad.length > 8 &&
          ss > 0.3 &&
          (st.ch === 2 || ss > bs - 0.4) &&
          this.embark(v, 'settle', sea.x, sea.z)
        )
          return;
        if (far && room && this.path(v.x, v.z, far.x, far.z, 40000)) {
          st.trek = t + 420;
          const go = free
              .filter(p => p.age >= 14 && !(p.task && p.task.haul >= 0))
              .sort((p, q) => q.tr.bold + q.tr.curious - p.tr.bold - p.tr.curious)
              .slice(0, Math.min(7, ad.length - 5)),
            w = this.found(far.x, far.z, v, go, 8);
          v.nextMove = t + 500;
          this.log(
            `${go[0].name} leads ${go.length - 1} others out of ${v.name}, across the sea floor, to settle ${w.name}.`,
            far.x,
            far.z,
            3,
          );
          return;
        }
        if (
          (wet || (v.hb > 0.3 && h0 < this.line - 0.2 && (st.ch > 2 ? this.calmSea() > h0 - 1.8 : this.tempest > 0.2))) &&
          this.refuge(v, free, hs, c0, gap ? h0 : -99)
        )
          return; // no site of their own up there: ask to be let in
        if (!b || !(crowd ? bs > 0.9 : bs > here + 1.5 && bs > 0.3) || !this.path(v.x, v.z, b.x, b.z, 26000)) return;
        const all = (n < 9 && !crowd) || (gap && (n < 15 || wet));
        if (!(room || gap || all)) return;
        let go = free;
        if (!all) {
          // the bold and the convinced go; their children go with them; enough hands stay behind
          const k = Math.min(clamp(Math.ceil(ad.length * 0.45), 4, 10), ad.length - 4);
          if (k < 4) return;
          go = free
            .filter(p => p.age >= 12)
            .sort((p, q) => q.tr.bold + q.hb * up - p.tr.bold - p.hb * up)
            .slice(0, k);
          const names = new Set(go.map(p => p.name));
          go = go.concat(free.filter(p => p.age < 12 && names.has(p.kid)));
        }
        const w = this.found(b.x, b.z, v, go, (hs.length ? 5 : 0) + (all ? hs.length * 2 : 0));
        v.nextMove = t + 600;
        if (all) this.dismantle(hs);
        this.log(
          `${all ? 'Everyone' : go[0].name + ' leads ' + (go.length - 1) + ' others'} out of ${v.name} to settle ${w.name}, on ${up > 0 ? 'high' : 'low'} ground.`,
          b.x,
          b.z,
          3,
        );
      },
      dismantle(hs) {
        for (const h of hs) {
          const k = this.huts.indexOf(h);
          if (k >= 0) this.huts.splice(k, 1);
        }
      }, // they take the timbers with them
      refuge(v, free, hs, c0, floor) {
        // one village takes another in
        let b = null,
          bs = -9;
        for (const w of this.villages) {
          const h = this.hAt(w.x, w.z),
            dd = Math.hypot(w.x - v.x, w.z - v.z);
          if (w === v || h < this.line + 0.1 || h < floor || w.pop + free.length > 62 || this.comp[this.idx(w.x, w.z)] !== c0)
            continue;
          const q = w.faith - dd * 0.02 - w.pop * 0.02;
          if (q > bs) {
            bs = q;
            b = w;
          }
        }
        if (!b || !this.path(v.x, v.z, b.x, b.z, 26000)) return false;
        for (const p of free) {
          p.v = b.id;
          p.task = null;
        }
        b.pop += free.length;
        b.influx = this.t;
        b.food += v.food;
        b.wood += v.wood + hs.length * 2;
        v.food = v.wood = 0;
        this.dismantle(hs);
        for (const q of this.boats) if (q.v === v.id) q.v = b.id;
        this.log(`${v.name} is given up. ${b.name} takes its people in.`, b.x, b.z, 3);
        this.emit('found', { x: b.x, z: b.z, name: b.name });
        return true;
      },
      stranded(p, v) {
        // cut off from home by water: join a nearer village, or start one
        const c = this.comp[this.idx(p.x, p.z)];
        if (!c || c === this.comp[this.idx(v.x, v.z)]) return false;
        let b = null,
          bd = 1e9;
        for (const w of this.villages) {
          const dd = Math.hypot(w.x - p.x, w.z - p.z);
          if (w !== v && dd < bd && this.comp[this.idx(w.x, w.z)] === c) {
            bd = dd;
            b = w;
          }
        }
        if (b) {
          p.v = b.id;
          return true;
        }
        p.task = { act: 'gather', path: [], k: 0, work: 30 };
        return true;
      },
      found(x, z, v, go, extra) {
        // some or all of a village starts again somewhere else, taking its share of stores and all of its ideas
        const w = this.settle(x, z, v),
          f = go.length / Math.max(1, v.pop);
        w.food = v.food * f;
        v.food -= w.food;
        w.wood = v.wood * f + extra;
        v.wood *= 1 - f;
        for (const p of go) {
          p.v = w.id;
          p.task = null;
        }
        w.pop = go.length;
        w.creed = { ...v.creed };
        w.cw = { ...v.cw };
        if (f > 0.99) {
          w.bell = v.bell;
          for (const b of this.boats) if (b.v === v.id) b.v = w.id;
        }
        this.emit('found', { x, z, name: w.name });
        return w;
      },
      near(F, x, z, r, th) {
        for (let q = 0; q < 60; q++) {
          const a = q * 2.4,
            s = Math.sqrt(q / 60) * r;
          if (F[this.idx(x + Math.cos(a) * s, z + Math.sin(a) * s)] > th) return true;
        }
        return false;
      },
    });
    Object.assign(TB, { ACTS, DOING, SIGN, CRAFTS, PEOPLE_MAX });
  }
  (g.TB_SRC = g.TB_SRC || []).push(part);
  part(g);
})(typeof window === 'undefined' ? globalThis : window);
