/* Tidebound view: everything that lives or was built. Shapes are made here from simple solids and moved in the vertex shader. */
(function (g) {
  'use strict';
  const TB = g.TB,
    T = g.THREE,
    { N, clamp, smooth, P_LEN } = TB,
    { U, mat, rng, Mesh, pool, lin, u } = TB.gl,
    TAU = Math.PI * 2,
    HALF = Math.PI / 2;
  const DYES = ['#8f3a26', '#2c4a78', '#b98a2c', '#4f6d33', '#6d3d5c', '#2a6e6c', '#a65a28', '#56616f'],
    face = a => HALF - a; // the simulation measures angles from +x; models face +z

  const HEAD = /* glsl */ `
    attribute vec3 color;
    attribute float part;
    attribute vec4 iP, iQ, iC;
    varying vec3 vW, vN, vC, vO;
    varying float vE, vT, vH;
    uniform vec3 uDye[8];
    uniform float uBig;
    vec2 rot(vec2 v, float a) {
      float c = cos(a), s = sin(a);
      return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
    }
    void turn(inout vec3 q, inout vec3 n, vec3 o, float a) {
      q -= o;
      q.yz = rot(q.yz, a);
      q += o;
      n.yz = rot(n.yz, a);
    }
    void roll(inout vec3 q, inout vec3 n, vec3 o, float a) {
      q -= o;
      q.xy = rot(q.xy, a);
      q += o;
      n.xy = rot(n.xy, a);
    }
    vec3 dye(float h) { return uDye[int(mod(h + .5, 8.))]; }
    void place(vec3 q, vec3 n, vec3 c, float em, bool off) {
      float a = iP.w, s = sin(a), k = cos(a);
      vec3 w = vec3(q.x * k + q.z * s, q.y, q.z * k - q.x * s);
      vN = vec3(n.x * k + n.z * s, n.y, n.z * k - n.x * s);
      vW = iP.xyz + w;
      vC = c;
      vE = em;
      vO = position;
      vT = part;
      vH = iQ.y;
      gl_Position = off ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(vW, 1.);
    }
  `;
  const SOLID_F = /* glsl */ `
    varying vec3 vW, vN, vC, vO;
    varying float vE, vT, vH;
    uniform float uSnowy, uWake;
    void main() {
      vec3 n = normalize(vN);
      if (!gl_FrontFacing) n = -n;
      vec3 c = vC, em = vec3(0.);
      vec4 l = land(vW.xz);
      float up = vW.y - l.x, ao = mix(.5, 1., smoothstep(-.05, .9, up)) * (.35 + .65 * l.a);
      FRAG float sn = texture(tG1, cell(vW.xz)).a * uSnowy;
      c = mix(c, vec3(.84, .89, .95), smoothstep(.12, .5, sn) * smoothstep(.3, .75, n.y));
      float wet = airAt(vW.xz).g;
      c *= 1. - wet * .25 * uSnowy;
      vec3 v = normalize(uCam - vW);
      vec3 col = lit(c, n, vW, ao, ign(gl_FragCoord.xy)) + em;
      col += uSunCol * pow(1. - max(dot(n, v), 0.), 3.) * max(dot(n, uSun), 0.) * .16 * c;
      gl_FragColor = vec4(fogged(lined(col, vec3(vW.x, land(vW.xz).x, vW.z)), vW), 1.);
    }
  `;
  const dyes = u(DYES.map(h => new T.Color(h)));
  const solid = (M, max, body, o = {}) => {
    const m = mat({
        vert:
          HEAD +
          'void main() { int pt = int(part + .5); vec3 q = position, n = normal, col = color; float em = 0.; bool off = false; ' +
          body +
          ' place(q, n, col, em, off); }',
        frag: SOLID_F.replace('FRAG', o.frag || ''),
        uniforms: { uDye: dyes, uSnowy: u(o.snow ?? 1), uBig: u(1), ...o.uniforms },
        side: o.side ?? T.FrontSide,
      }),
      p = pool(M.build(true), m, max, ['iP', 'iQ', 'iC']);
    p.userData.cast = 1;
    return p;
  };
  /* One thing at two levels of detail: `far` replaces `near` beyond `limit`. */
  class Levels {
    constructor(near, far, limit) {
      this.near = near;
      this.far = pool(far.build(true), near.material, near.userData.max, ['iP', 'iQ', 'iC']);
      this.far.userData.cast = 1;
      this.each = [this.near, this.far];
      this.limit = limit;
      this.o = 0;
    }
    begin() {
      this.buf = this.each.map(m => m.begin());
      return this;
    }
    /* Where to write the next one, at offset `o`. Nothing, if it is out of sight; `r` is how far it and its shadow reach. */
    put(gfx, x, y, z, r) {
      for (const p of gfx.sides) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return null;
      const e = gfx.eye,
        d = this.limit * gfx.q.lod,
        l = (x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2 < d * d ? 0 : 1,
        m = this.each[l];
      if (m.k >= m.userData.max) return null;
      this.o = m.k++ * 4;
      return this.buf[l];
    }
    end() {
      for (const m of this.each) m.end();
    }
  }

  /* ---------- extra solids ---------- */
  Mesh.prototype.tris = function (P, idx) {
    const G = new T.BufferGeometry();
    G.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        idx.flatMap(i => P[i]),
        3,
      ),
    );
    G.computeVertexNormals();
    return this.add(G);
  };
  Mesh.prototype.gable = function (w, h, d) {
    const a = w / 2,
      b = d / 2;
    return this.tris(
      [
        [-a, 0, b],
        [a, 0, b],
        [0, h, b],
        [-a, 0, -b],
        [a, 0, -b],
        [0, h, -b],
      ],
      [0, 1, 2, 4, 3, 5],
    );
  };
  Mesh.prototype.roof = function (w, h, d, th, y, over = 0.16) {
    const L = Math.hypot(w / 2, h),
      t = Math.atan2(h, w / 2),
      l = L + over;
    for (const s of [-1, 1]) {
      const m = l / 2 - 0.02;
      this.at(s * Math.cos(t) * m, y + h - Math.sin(t) * m + th * 0.4, 0, 0, 0, -s * t).box(l, th, d + over * 1.6);
    }
    return this.at(0, y + h + th * 0.55, 0, HALF).cyl(th * 0.75, th * 0.75, d + over * 1.7, 6);
  };

  /* ---------- a person; far: the same one with fewer sides and no fine detail ---------- */
  function personMesh(far) {
    const M = new Mesh(far ? 0.5 : 1);
    M.color('#5b4330');
    for (const s of [-1, 1]) {
      M.part(s < 0 ? 6 : 7)
        .color('#4a3727')
        .at(s * 0.058, 0.17, 0)
        .cyl(0.042, 0.036, 0.34, 6, 1);
      if (!far)
        M.color('#33261c')
          .at(s * 0.058, 0.02, 0.022)
          .box(0.07, 0.05, 0.13);
    }
    M.part(1)
      .color('#ffffff')
      .at()
      .lathe(
        [
          [0.001, 0.27],
          [0.155, 0.27],
          [0.165, 0.3],
          [0.13, 0.43],
          [0.115, 0.55],
          [0.12, 0.62],
          [0.07, 0.68],
          [0.001, 0.69],
        ],
        10,
      );
    M.part(19).color('#6b4a2b').at(0, 0.445, 0).cyl(0.135, 0.137, 0.035, 10, 1);
    for (const s of [-1, 1]) {
      M.part(s < 0 ? 4 : 5)
        .color('#ffffff')
        .at(s * 0.135, 0.52, 0, 0, 0, s * 0.1)
        .cyl(0.043, 0.034, 0.24, 6, 1);
      if (!far)
        M.part(s < 0 ? 24 : 25)
          .color('#ffffff')
          .at(s * 0.152, 0.375, 0)
          .ball(0.034, 6, 5);
    }
    M.part(2).color('#ffffff').at(0, 0.795, 0.005, 0, 0, 0, 1, 1.08, 1).ball(0.112, 12, 9);
    if (!far) {
      M.at(0, 0.785, 0.114).ball(0.018, 5, 4);
      M.part(18).color('#1c1512').at(-0.042, 0.805, 0.102).ball(0.0135, 5, 4);
      M.at(0.042, 0.805, 0.102).ball(0.0135, 5, 4);
    }
    M.part(3).color('#ffffff').at(0, 0.822, -0.022, -0.35, 0, 0, 1.06, 0.98, 1.08).cap(0.116, 12, 7, 1.75);
    M.part(8).color('#c9a560').at(0, 0.9, 0).cone(0.21, 0.11, 12); // straw hat, the Listener's hood
    M.part(9).color('#d8d2c2').at(0, 0.815, -0.02, -0.2, 0, 0, 1.18, 1.16, 1.2).cap(0.118, 12, 8, 1.9);
    M.part(10).color('#a07a44').at(0, 0.5, -0.17).cyl(0.105, 0.08, 0.2, 9);
    M.color('#7f8f3c').at(0, 0.605, -0.17).ball(0.085, 7, 5); // a basket on the back
    M.part(11).color('#a9b9c4').at(0.155, 0.3, 0.07, 0, 0, 0, 0.32, 1.1, 0.6).ball(0.1, 7, 6);
    M.at(0.155, 0.19, 0.07, 0, 0, 0, 0.3, 0.6, 0.9).cone(0.07, 0.09, 4);
    M.part(12).color('#8a3f2c').at(0, 0.72, -0.08, 0, 0, HALF).cyl(0.055, 0.055, 0.34, 7);
    M.part(13).color('#7a5633');
    for (const [x, y] of [
      [0.12, 0.7],
      [0.18, 0.71],
      [0.15, 0.76],
    ])
      M.at(x, y, 0, HALF).cyl(0.03, 0.03, 0.56, 6, far);
    M.part(20).color('#7a5a38').at(0.155, 0.37, 0.2, HALF).cyl(0.014, 0.014, 0.62, 5, 1);
    M.color('#5e6468').at(0.155, 0.31, 0.49, 0).box(0.1, 0.13, 0.025); // hoe
    M.part(21).color('#7a5a38').at(0.155, 0.37, 0.14, HALF).cyl(0.015, 0.015, 0.4, 5, 1);
    M.color('#6f777c').at(0.155, 0.37, 0.32).box(0.03, 0.15, 0.08); // axe
    M.part(22).color('#80603c').at(0.155, 0.37, 0.12, HALF).cyl(0.012, 0.012, 1.05, 5, 1);
    M.color('#8d969a').at(0.155, 0.37, 0.68, HALF).cone(0.028, 0.11, 5, 1); // spear
    M.part(23).color('#80603c').at(0.155, 0.48, 0.36, 0.95).cyl(0.008, 0.013, 0.95, 5, 1);
    if (!far) M.color('#d8dde0').at(0.155, 0.5, 0.745).cyl(0.003, 0.003, 0.52, 3, 1); // rod and line
    M.part(16).color('#6a5136').at(0.155, 0.55, 0.06).cyl(0.016, 0.018, 1.15, 6, 1);
    M.color('#d9b35a').at(0.155, 1.16, 0.06).ball(0.045, 7, 6);
    M.part(17).color('#3d3226').at(-0.165, 0.27, 0.06).box(0.05, 0.09, 0.05);
    return M;
  }
  const PERSON = /* glsl */ `
    float sc = iQ.x, ph = iQ.z, mv = iQ.w;
    int act = int(iQ.y + .5), bag = int(mod(iC.w, 8.) + .5), fl = int(iC.w / 8. + .02);
    bool sung = (fl & 1) > 0, haul = (fl & 2) > 0, lst = (fl & 4) > 0, ill = (fl & 8) > 0, old = (fl & 16) > 0;
    float T = uTime * 1.1 + iP.w * 7. + iC.y * 20.;
    float la = 0., ra = 0., ll = 0., rl = 0., lean = 0., drop = 0., lz = .1, rz = .1;
    int tool = 0;
    bool still = mv < .5;
    if (!still) {
      float s = sin(ph);
      ll = s * .75;
      rl = -s * .75;
      la = -s * .6;
      ra = s * .6;
      drop = -abs(s) * .03;
      lean = .07;
      if (act == 2) {
        ra = -1.5;
        tool = 22;
        lean = .2;
      }
      if (haul) { lean = .5; la = ra = .9; }
      if (bag == 5) ra = -2.6;
      if (sung) { la = ra = -1.1 + sin(T) * .06; lean = -.06; }
    } else if (act == 0) {
      lean = .85;
      la = -.5 + sin(T * 3.) * .35;
      ra = -.5 - sin(T * 3.) * .35;
    } else if (act == 1) {
      ra = -.75 + sin(T * .9) * .08;
      la = -.6;
      lean = -.05;
      tool = 23;
    } else if (act == 2) {
      ra = -1.9;
      la = -1.2;
      tool = 22;
      lean = .1;
    } else if (act == 3) {
      float s = sin(T * 2.6), k = s > 0. ? s : s * .3;
      ra = la = -1. - k * 1.1;
      lean = .42 - k * .3;
      tool = 20;
    } else if (act == 4) {
      float s = sin(T * 3.4), k = max(s, -.2);
      ra = la = -1.1 - k;
      lean = .25 - k * .2;
      tool = 21;
    } else if (act == 5) {
      float s = abs(sin(T * 4.));
      ra = -1.2 - s * .8;
      la = -.9;
      lean = .18;
      tool = 21;
    } else if (act == 6) {
      ra = la = -2.5 + sin(T * 1.2) * .18;
      lz = rz = .28;
      drop = -.17;
      ll = rl = 1.5;
      lean = -.12 + sin(T * 1.2) * .08;
    } else if (act == 7) {
      drop = -.235;
      ll = rl = -1.5;
      la = ra = -.75 + sin(T * .8) * .05;
      lean = .1 + sin(T * .7) * .03;
    } else if (act == 8) {
      drop = -.235;
      ll = rl = -1.45;
      float s = sin(T * 1.6);
      la = ra = -1.15 + s * .35;
      lean = .12 + s * .22;
    } else {
      ra = -2.1;
      rz = -.35;
      la = 0.;
      lean = .04;
    }
    if (ill) { lean += .22; }
    if (lst) {
      if (still && act != 6) {
        drop = 0.;
        ll = rl = 0.;
        la = -.5;
        ra = -.55;
        lean = 0.;
      }
      tool = 16;
      if (still) ra = -.25;
    }
    if (pt == 1 || pt == 4 || pt == 5) col = lst ? vec3(.66, .62, .52) : dye(iC.x) * (pt == 1 ? 1. : .82) * (.85 + iC.z * .4);
    if (pt == 2 || pt == 24 || pt == 25) col = mix(mix(vec3(.13, .065, .035), vec3(.42, .23, .13), smoothstep(0., .55, iC.y)),
        vec3(.72, .46, .32), smoothstep(.5, 1., iC.y));
    if (pt == 3) col = old ? vec3(.62, .6, .56) : iC.z < .45 ? vec3(.03, .02, .018) : iC.z < .75 ? vec3(.12, .06, .03) :
        iC.z < .9 ? vec3(.3, .11, .035) : vec3(.55, .38, .16);
    if (sung) col = mix(col, vec3(.25, .5, .6), .35);
    bool hat = act == 3 && !lst;
    off = (pt == 8 && !hat) || (pt == 9 && !lst) || (pt == 3 && (lst || hat)) || (pt == 10 && bag != 1 && bag != 4) ||
        (pt == 11 && bag != 2) || (pt == 12 && bag != 3) || (pt == 13 && bag != 5) || (pt >= 20 && pt <= 23 && pt != tool) ||
        (pt == 16 && !lst) || (pt == 17 && (uNight < .4 || still));
    if (pt == 6) turn(q, n, vec3(-.058, .34, 0.), ll);
    else if (pt == 7) turn(q, n, vec3(.058, .34, 0.), rl);
    else {
      bool right = pt == 5 || pt == 25 || pt == 11 || (pt >= 20 && pt <= 23) || pt == 16, left = pt == 4 || pt == 24 || pt == 17;
      if (right) {
        if (pt == 16) { turn(q, n, vec3(.155, .4, .06), .55); }
        turn(q, n, vec3(.125, .63, 0.), ra);
        roll(q, n, vec3(.125, .63, 0.), rz);
      }
      if (left) { turn(q, n, vec3(-.125, .63, 0.), la); roll(q, n, vec3(-.125, .63, 0.), -lz); }
      turn(q, n, vec3(0., .34, 0.), lean);
    }
    if (pt == 17) em = 2.2 * uNight;
    if (pt == 16 && position.y > 1.1) em = .5 + uNight;
    if (sc < .75 && (pt == 2 || pt == 3 || pt == 18)) { q = (q - vec3(0., .7, 0.)) * 1.22 + vec3(0., .7, 0.); }
    q.y += drop;
    q *= sc * .64 * uBig;
  `;

  /* ---------- houses and what stands around them ---------- */
  function hutMesh(v, far) {
    const M = new Mesh(far ? 0.6 : 1),
      daub = ['#c9b48c', '#bfa77f', '#d2c1a0'][v],
      wood = '#5a4128',
      stone = '#7d766a';
    M.part(4).color('#5c452c');
    for (const [x, z] of [
      [-0.5, -0.36],
      [0.5, -0.36],
      [-0.5, 0.36],
      [0.5, 0.36],
      [0, 0.42],
      [0, -0.42],
    ])
      M.at(x, -0.5, z).cyl(0.045, 0.055, 1.25, 6, 1);
    M.color('#6b5135').at(0, 0.02, 0).box(1.62, 0.06, 1.28);
    M.at(0.18, -0.27, 0.82, -0.62).box(0.3, 0.04, 0.78);
    if (v === 0) {
      M.part(0).color(stone).at(0, 0.05, 0).cyl(0.63, 0.68, 0.16, 14);
      M.part(1).color(daub).at(0, 0.37, 0).cyl(0.56, 0.59, 0.56, 14);
      M.color(wood);
      for (let k = 0; k < 7; k++) {
        const a = ((k + 0.5) / 7) * TAU;
        M.at(Math.sin(a) * 0.575, 0.37, Math.cos(a) * 0.575).cyl(0.03, 0.035, 0.58, 5, 1);
      }
      M.part(2).color('#a98a52').at(0, 0.98, 0).cone(0.98, 0.86, 16);
      M.color('#8f7341').at(0, 1.33, 0).cone(0.3, 0.32, 10);
      M.color('#7a5f35').at(0, 0.585, 0).cyl(0.985, 0.93, 0.07, 16);
      M.part(0).color('#3d2a1a').at(0, 0.33, 0.57).box(0.27, 0.46, 0.08);
      M.part(3).color('#ffd9a0').at(0.4, 0.42, 0.425, 0, 0.75).box(0.16, 0.14, 0.05);
      M.at(-0.4, 0.42, 0.425, 0, -0.75).box(0.16, 0.14, 0.05);
    } else if (v === 1) {
      M.part(0).color(stone).at(0, 0.05, 0).box(1.56, 0.16, 1.08);
      M.part(1).color(daub).at(0, 0.39, 0).box(1.42, 0.56, 0.94);
      M.at(0, 0.67, 0, 0, HALF).gable(0.94, 0.52, 1.42);
      M.color(wood);
      for (const x of [-0.71, -0.24, 0.24, 0.71]) for (const z of [-0.47, 0.47]) M.at(x, 0.39, z).box(0.06, 0.6, 0.06);
      for (const z of [-0.475, 0.475]) {
        M.at(0, 0.66, z).box(1.5, 0.06, 0.05);
        if (far) continue;
        M.at(-0.475, 0.39, z, 0, 0, 0.75).box(0.05, 0.56, 0.04);
        M.at(0.475, 0.39, z, 0, 0, -0.75).box(0.05, 0.56, 0.04);
      }
      M.part(2).color('#9d8049');
      {
        const K = new Mesh();
        K.roof(0.94, 0.54, 1.46, 0.11, 0.68);
        const q = new T.BufferGeometry();
        q.setAttribute('position', new T.Float32BufferAttribute(K.p, 3));
        q.setAttribute('normal', new T.Float32BufferAttribute(K.n, 3));
        q.setIndex(K.i);
        M.at(0, 0, 0, 0, HALF).add(q);
      }
      M.part(0).color('#3d2a1a').at(0, 0.33, 0.48).box(0.26, 0.46, 0.05);
      M.color(stone).at(0.5, 1.02, -0.24).box(0.2, 0.72, 0.2);
      M.part(3).color('#ffd9a0').at(0.46, 0.44, 0.475).box(0.17, 0.16, 0.04);
      M.at(-0.46, 0.44, 0.475).box(0.17, 0.16, 0.04);
      M.at(0.715, 0.44, 0).box(0.04, 0.16, 0.18);
    } else {
      M.part(0).color(stone).at(-0.1, 0.09, 0).box(1.06, 0.24, 1.06);
      M.part(1).color(daub).at(-0.1, 0.56, 0).box(0.92, 0.74, 0.92);
      M.color(wood);
      for (const [x, z] of [
        [-0.56, -0.46],
        [0.36, -0.46],
        [-0.56, 0.46],
        [0.36, 0.46],
      ])
        M.at(x, 0.56, z).box(0.07, 0.76, 0.07);
      for (const s of [-1, 1]) {
        M.at(-0.1, 0.56, s * 0.465).box(0.96, 0.05, 0.04);
        M.at(-0.1 + s * 0.465, 0.56, 0).box(0.04, 0.05, 0.96);
      }
      M.part(2)
        .color('#a58850')
        .at(-0.1, 1.26, 0, 0, Math.PI / 4)
        .cone(0.94, 0.72, 4);
      M.color('#7a5f35').at(-0.1, 0.915, 0).box(1.32, 0.06, 1.32);
      M.part(1).color(daub).at(0.62, 0.32, 0.02).box(0.5, 0.44, 0.72);
      M.part(2).color('#96793f').at(0.66, 0.62, 0.02, 0, 0, -0.42).box(0.72, 0.08, 0.88);
      M.part(0).color('#3d2a1a').at(-0.1, 0.4, 0.47).box(0.26, 0.46, 0.05);
      M.color(stone).at(-0.38, 1.4, -0.22).box(0.17, 0.5, 0.17);
      M.part(3).color('#ffd9a0').at(-0.36, 0.72, 0.47).box(0.14, 0.14, 0.04);
      M.at(0.18, 0.72, 0.47).box(0.14, 0.14, 0.04);
      M.at(-0.575, 0.66, 0.1).box(0.04, 0.14, 0.16);
    }
    M.part(8).color('#6e4f2f');
    if (v === 0) {
      M.at(0.78, 0.14, 0.34).cyl(0.12, 0.105, 0.28, 9);
      M.color('#54402a').at(0.78, 0.22, 0.34).cyl(0.124, 0.124, 0.03, 9);
    } else if (v === 1) {
      for (const [y, x] of far
        ? []
        : [
            [0.05, -0.1],
            [0.05, 0],
            [0.05, 0.1],
            [0.13, -0.05],
            [0.13, 0.05],
            [0.21, 0],
          ])
        M.at(-0.94, y + 0.02, x * 1.05, 0, 0, HALF).cyl(0.045, 0.045, 0.34, 6);
    } else {
      for (const x of [-0.32, 0.32]) M.at(-0.82, 0.3, x).cyl(0.022, 0.025, 0.64, 5);
      M.at(-0.82, 0.58, 0, HALF).cyl(0.014, 0.014, 0.72, 4);
      M.color('#a9b2b5');
      for (const x of far ? [] : [-0.2, -0.07, 0.06, 0.19]) M.at(-0.82, 0.47, x, 0, 0, 0, 0.35, 1, 0.7).ball(0.075, 5, 5);
    }
    M.part(6)
      .color('#ffffff')
      .at(v === 0 ? 0.26 : v === 1 ? 0.235 : 0.2, v === 2 ? 0.52 : 0.42, v === 0 ? 0.6 : v === 1 ? 0.505 : 0.505)
      .box(0.13, 0.3, 0.015);
    M.part(5).color('#8a6a42');
    for (const [x, z] of [
      [-0.86, -0.72],
      [0.86, -0.72],
      [-0.86, 0.72],
      [0.86, 0.72],
    ])
      M.at(x, 0.75, z).cyl(0.028, 0.03, 1.6, 5, 1);
    for (const y of [0.62, 1.2]) {
      for (const z of [-0.72, 0.72]) M.at(0, y, z, 0, 0, HALF).cyl(0.022, 0.022, 1.86, 5, 1);
      for (const x of [-0.86, 0.86]) M.at(x, y, 0, HALF).cyl(0.022, 0.022, 1.56, 5, 1);
    }
    return M;
  }
  const HUT = /* glsl */ `
    float hp = iQ.y, st = iQ.z, seed = iQ.w;
    off = (pt == 4 && st < .5) || (pt == 5 && hp > .97) || (pt == 8 && st > .5);
    if (pt == 6) {
      col = dye(iC.x);
      vec2 wd = (textureLod(tWind, cell(iP.xz), 0.).xy - .502) * 2.65;
      float d = clamp(.95 - position.y * .0, 0., 1.);
      q.z += sin(uTime * 3. + seed * 20. + position.y * 9.) * .03 * (.4 + length(wd));
    }
    if (pt == 1) col *= .88 + .24 * fract(seed * 7.3);
    if (pt == 2) col *= mix(vec3(.85, .82, .8), vec3(1.12, 1.04, .95), fract(seed * 3.7));
    if (pt == 3) em = iC.y;
    if (pt != 5) { float g = clamp(iC.z, 0., 1.); q.y *= g; }
    q.y += st * .72 * (pt == 4 ? 1. : 1.);
    q *= iQ.x;
  `;
  const HUT_F = /* glsl */ `
    float pr = vH;
    if (vT < 2.5 && vO.y > pr * 1.75 + .02) discard;
    if (vT > 1.5 && vT < 2.5) {
      float a = texture(tNoise, vec2((vO.x + vO.z) * .55 + vO.y * .05, vO.y * .22) * 1.3).a, b = texture(tNoise, vO.xz * .3 +
          vO.y * .4).r;
      c *= .62 + a * .5 + b * .3;
      ao *= mix(.72, 1., smoothstep(.55, 1.2, vO.y));
    } else if (vT > .5 && vT < 1.5) {
      c *= .8 + .4 * texture(tNoise, vec2(vO.x + vO.z, vO.y) * .35).r;
      ao *= mix(1., .6, smoothstep(.45, .68, vO.y));
    }
    if (vT > 2.5 && vT < 3.5) { em = vec3(2.6, 1.25, .38) * vE * uFlick; c *= mix(.25, 1., vE); }
  `;

  function shrineMesh() {
    const M = new Mesh();
    M.part(0).color('#8b857a');
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU,
        h = 0.55 + ((k * 37) % 5) * 0.09;
      M.at(Math.sin(a) * 0.85, h / 2 - 0.04, Math.cos(a) * 0.85, 0.06 * ((k % 3) - 1), a + 0.2, 0.05 * (k % 2)).box(
        0.22,
        h,
        0.15,
      );
    }
    M.color('#9a9284').at(0, 0.1, 0).cyl(0.34, 0.4, 0.24, 9);
    M.color('#a59c8c').at(0, 0.25, 0).cyl(0.42, 0.42, 0.07, 9);
    M.part(3).color('#ffc46a').at(0, 0.33, 0).ball(0.09, 7, 5);
    M.part(0).color('#5b4229').at(0, 0.95, -0.5).cyl(0.03, 0.04, 2, 6);
    M.part(6).color('#fff');
    for (let k = 0; k < 5; k++) M.at(0.02, 1.82 - k * 0.001, -0.5 + 0.1 + k * 0.16).box(0.012, 0.26 - k * 0.03, 0.17);
    M.part(9).color('#d9a441');
    M.at(0.18, 0.32, 0.1).ball(0.05, 6, 4);
    M.color('#a5542f').at(-0.14, 0.32, 0.14).ball(0.055, 6, 4);
    M.color('#7d9a4a').at(0.05, 0.31, -0.2).ball(0.05, 6, 4);
    return M;
  }
  const SHRINE = /* glsl */ `
    if (pt == 6) {
      col = mix(dye(iC.x), vec3(.75, .68, .5), step(.5, fract((position.z + .5) * 3.1)));
      vec2 wd = (textureLod(tWind, cell(iP.xz), 0.).xy - .502) * 2.65;
      float k = position.z + .5;
      q.x += sin(uTime * 4. - k * 9.) * k * .13;
      q.y -= k * k * .35 * (1. - min(length(wd), 1.));
    }
    if (pt == 3) em = .6 + 1.6 * uNight;
    q.y *= clamp(iC.z, 0., 1.);
    q *= iQ.x;
  `;
  function granaryMesh() {
    const M = new Mesh();
    M.part(0).color('#77706a');
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      M.at(Math.sin(a) * 0.5, 0.16, Math.cos(a) * 0.5).cyl(0.07, 0.09, 0.34, 6);
      M.at(Math.sin(a) * 0.5, 0.33, Math.cos(a) * 0.5).cyl(0.14, 0.14, 0.04, 8);
    }
    M.color('#6b5135').at(0, 0.38, 0).cyl(0.72, 0.72, 0.07, 14);
    M.part(1).color('#c2ab80').at(0, 0.78, 0).cyl(0.64, 0.6, 0.74, 14);
    M.color('#5a4128');
    for (const y of [0.52, 0.8, 1.06]) M.at(0, y, 0).cyl(0.65, 0.65, 0.045, 14);
    M.part(2).color('#a98a52').at(0, 1.55, 0).cone(1.0, 0.86, 16);
    M.color('#7a5f35').at(0, 1.13, 0).cyl(1.0, 0.95, 0.06, 16);
    M.part(0).color('#3d2a1a').at(0, 0.76, 0.6).box(0.3, 0.42, 0.1);
    M.color('#7a5a38').at(0, 0.3, 0.92, -0.9).box(0.22, 0.03, 0.62);
    return M;
  }
  function millMesh() {
    const M = new Mesh();
    M.part(0).color('#8a8174').at(0, 0.3, 0).cyl(0.66, 0.76, 0.66, 12);
    M.part(1).color('#cbb893').at(0, 1.3, 0).cyl(0.46, 0.64, 1.4, 12);
    M.part(0).color('#5a4128').at(0, 2, 0).cyl(0.52, 0.5, 0.07, 12);
    M.part(2).color('#8c6f3f').at(0, 2.32, 0).cone(0.6, 0.62, 12);
    M.part(0).color('#3d2a1a').at(0, 0.32, 0.72).box(0.3, 0.52, 0.08);
    M.part(3).color('#ffd9a0').at(0, 1.25, 0.57).box(0.16, 0.2, 0.05);
    M.part(7).color('#5a4128').at(0, 2.05, 0.62, HALF).cyl(0.06, 0.06, 0.42, 7);
    for (let k = 0; k < 4; k++) {
      const a = k * HALF,
        c = Math.cos(a),
        s = Math.sin(a);
      M.color('#6b5135')
        .at(-s * 0.68, 2.05 + c * 0.68, 0.8, 0, 0, a)
        .box(0.05, 1.36, 0.04);
      M.color('#d9cba8')
        .at(-s * 0.78 + c * 0.15, 2.05 + c * 0.78 + s * 0.15, 0.81, 0, 0, a)
        .box(0.27, 1.02, 0.015);
    }
    return M;
  }
  const MILL = /* glsl */ `
    if (pt == 7) roll(q, n, vec3(0., 2.05, 0.), iQ.w);
    if (pt == 3) em = iC.y;
    q.y *= clamp(iC.z, 0., 1.);
    q *= iQ.x;
  `;
  function dockMesh() {
    const M = new Mesh();
    M.part(0).color('#7a5f41');
    for (let k = 0; k < 13; k++)
      M.at((((k * 7) % 3) - 1) * 0.02, 0.3 + ((k * 5) % 3) * 0.006, k * 0.3 - 0.3, 0, (((k * 3) % 5) - 2) * 0.02).box(
        0.92,
        0.05,
        0.26,
      );
    M.color('#5a452e');
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) M.at(s * 0.42, -0.6, k * 0.86 - 0.1).cyl(0.055, 0.06, 2.1, 6);
    M.color('#6e5232').at(0.3, 0.42, 2.6).cyl(0.12, 0.11, 0.24, 9);
    M.at(-0.3, 0.4, 3.2).box(0.24, 0.2, 0.22);
    return M;
  }
  function plotMesh() {
    const M = new Mesh();
    M.part(5).color('#8a6a42');
    for (const [x, z] of [
      [-0.7, -0.6],
      [0.7, -0.6],
      [-0.7, 0.6],
      [0.7, 0.6],
    ])
      M.at(x, 0.7, z).cyl(0.03, 0.035, 1.5, 5);
    for (const z of [-0.6, 0.6]) M.at(0, 1.3, z, 0, 0, HALF).cyl(0.025, 0.025, 1.6, 5);
    M.part(0).color('#6b5135').at(0, 0.06, 0).box(1.5, 0.1, 1.2);
    M.part(9).color('#7a5633');
    for (let k = 0; k < 4; k++) M.at(1.1, 0.06 + (k > 2 ? 0.1 : 0), (k % 3) * 0.12 - 0.1, 0, 0, HALF).cyl(0.05, 0.05, 0.7, 6);
    M.color('#8b8478').at(-1.05, 0.08, 0.2).rock(0.17);
    M.at(-1.2, 0.06, -0.1).rock(0.13);
    return M;
  }
  function hearthMesh() {
    const M = new Mesh();
    M.part(0).color('#7b756b');
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      M.at(Math.sin(a) * 0.36, 0.04, Math.cos(a) * 0.36, k, k * 2).rock(0.1);
    }
    M.color('#3a291b');
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      M.at(Math.sin(a) * 0.12, 0.1, Math.cos(a) * 0.12, 1.1 * Math.cos(a), 0, -1.1 * Math.sin(a)).cyl(0.035, 0.045, 0.36, 5);
    }
    M.color('#6a5036');
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + 0.5;
      M.at(Math.sin(a) * 0.95, 0.09, Math.cos(a) * 0.95, HALF, 0, a + HALF).cyl(0.09, 0.09, 0.6, 7);
    }
    return M;
  }

  /* ---------- ruins of the first city, and its bells ---------- */
  function ruins() {
    const S = '#a49c8b',
      D = '#8c8575',
      K = {
        post: new Mesh(),
        column: new Mesh(),
        stump: new Mesh(),
        wall: new Mesh(),
        arch: new Mesh(),
        house: new Mesh(),
        block: new Mesh(),
        wreck: new Mesh(),
      };
    K.post.color(D).at(0, 0.55, 0, 0, 0.2, 0.03).box(0.34, 1.3, 0.26);
    K.post.color(S).at(0, 1.22, 0, 0, 0.2, 0.03).box(0.4, 0.1, 0.32);
    const col = (m, h, cap) => {
      m.color(D).at(0, 0.1, 0).box(0.86, 0.24, 0.86);
      m.color(S)
        .at(0, h / 2 + 0.2, 0)
        .cyl(0.27, 0.32, h, 12);
      for (let k = 1; k < h * 2; k++)
        m.color(D)
          .at(0, k * 0.5 + 0.2, 0)
          .cyl(0.325 - k * 0.008, 0.325 - k * 0.008, 0.03, 12);
      if (cap) {
        m.color(S)
          .at(0, h + 0.26, 0)
          .cyl(0.44, 0.3, 0.2, 12);
        m.at(0, h + 0.42, 0).box(0.92, 0.14, 0.92);
      }
    };
    col(K.column, 2.7, 1);
    col(K.stump, 1);
    K.stump.color(S).at(0.75, 0.22, 0.35, HALF, 0.5).cyl(0.26, 0.28, 0.9, 12);
    K.wall.color(S);
    for (const [x, h] of [
      [-1.05, 1.5],
      [-0.35, 1.15],
      [0.35, 1.35],
      [1.05, 0.6],
    ])
      K.wall.at(x, h / 2, 0, 0, 0, 0).box(0.69, h, 0.34);
    K.wall.color(D).at(0.2, 0.1, 0.6, 0.4, 0.3).box(0.5, 0.3, 0.36);
    K.arch.color(S);
    for (const s of [-1, 1]) K.arch.at(s * 0.95, 0.95, 0).box(0.4, 1.9, 0.44);
    for (let k = 0; k < 7; k++) {
      const a = ((k + 0.5) / 7) * Math.PI;
      if (k === 2) continue;
      K.arch.at(Math.cos(a) * 0.95, 1.9 + Math.sin(a) * 0.95, 0, 0, 0, a).box(0.42, 0.45, 0.46);
    }
    K.house.color(S);
    for (const [x, z, w, d, h] of [
      [-1.1, 0, 0.3, 2.2, 1.5],
      [1.1, 0.1, 0.3, 2, 1.1],
      [0, -1.05, 2.2, 0.3, 1.7],
      [-0.7, 1.05, 0.8, 0.3, 0.9],
    ])
      K.house.at(x, h / 2, z).box(w, h, d);
    K.house.color(D).at(0, 0.06, 0).box(2.5, 0.14, 2.4);
    K.house.at(0.3, 0.3, 0.3, 0.6, 0.4, 0.3).box(0.9, 0.16, 0.7);
    K.block.color(D).at(0, 0.2, 0, 0.1, 0.4, 0.08).box(0.7, 0.5, 0.55);
    K.block.color(S).at(0.5, 0.12, 0.3, 0, 1).box(0.4, 0.3, 0.35);
    K.wreck.color('#5b4a37');
    for (let k = 0; k < 9; k++) {
      const t = (k / 8) * 2 - 1,
        w = 0.62 * Math.sqrt(1 - t * t * 0.85);
      for (const s of [-1, 1]) {
        K.wreck.at(s * w * 0.8, 0.3, t * 1.7, 0, 0, s * -0.42).box(0.07, 0.78 - Math.abs(t) * 0.15, 0.09);
      }
    }
    K.wreck.color('#4a3b2b').at(0, 0.02, 0).box(0.16, 0.14, 3.7);
    for (const s of [-1, 1]) K.wreck.at(s * 0.42, 0.1, 0.2, 0, 0, s * 0.9).box(0.05, 0.42, 2.5);
    K.wreck.at(0.1, 0.75, -0.4, 0.5, 0, 0.7).cyl(0.05, 0.07, 2.2, 6);
    return K;
  }
  const RUIN_F = /* glsl */ `
    float nz = texture(tNoise, vec2(vW.x + vW.z, vW.y) * .22).r, n2 = texture(tNoise, vW.xz * .4 + vW.y * .3).g;
    c *= .6 + nz * .75;
    float alg = smoothstep(1.2, -.6, vW.y - .1 + (n2 - .5) * 1.8) * .75;
    c = mix(c, vec3(.075, .12, .055) * (.7 + n2), alg * (.45 + .55 * smoothstep(.1, .8, n.y)));
    c = mix(c, vec3(.5, .52, .46), smoothstep(.72, .85, n2) * smoothstep(1.4, .2, vW.y) * .5);
    c = mix(c, vec3(.09, .15, .035), smoothstep(.45, .8, n.y) * smoothstep(1.2, 2.4, vW.y) * smoothstep(.45, .65, nz));
  `;
  function bellMesh() {
    const M = new Mesh();
    M.part(1)
      .color('#8d6a34')
      .at()
      .lathe(
        [
          [0.001, 0.98],
          [0.1, 0.97],
          [0.2, 0.9],
          [0.27, 0.74],
          [0.31, 0.5],
          [0.36, 0.28],
          [0.46, 0.1],
          [0.52, 0],
          [0.47, -0.01],
          [0.4, 0.08],
          [0.001, 0.5],
        ],
        18,
      );
    M.color('#b98d49').at(0, 0.11, 0).cyl(0.47, 0.49, 0.05, 18);
    M.at(0, 0.66, 0).cyl(0.3, 0.305, 0.035, 18);
    M.color('#6b5230').at(0, 1.03, 0, 0, 0, 0, 1, 0.8, 0.5);
    M.add(new T.TorusGeometry(0.12, 0.035, 6, 10));
    M.part(2).color('#4a4036').at(0, 0.02, 0).ball(0.1, 7, 6);
    return M;
  }
  function frameMesh() {
    const M = new Mesh();
    M.part(0).color('#5e452b');
    for (const s of [-1, 1]) {
      M.at(s * 0.78, 0.9, 0, 0, 0, s * 0.06).box(0.14, 1.9, 0.16);
      M.at(s * 0.8, 0.42, 0.32, 0.62).box(0.1, 0.92, 0.1);
      M.at(s * 0.8, 0.42, -0.32, -0.62).box(0.1, 0.92, 0.1);
    }
    M.at(0, 1.78, 0).box(1.8, 0.16, 0.18);
    M.part(2).color('#8f7341');
    {
      const K = new Mesh();
      K.roof(0.8, 0.34, 1.9, 0.07, 1.86, 0.1);
      const q = new T.BufferGeometry();
      q.setAttribute('position', new T.Float32BufferAttribute(K.p, 3));
      q.setAttribute('normal', new T.Float32BufferAttribute(K.n, 3));
      q.setIndex(K.i);
      M.at(0, 0, 0, 0, HALF).add(q);
    }
    M.part(0).color('#847c70').at(0, 0.03, 0).box(2.1, 0.12, 1.2);
    return M;
  }

  /* ---------- animals ---------- */
  function deerMesh(far) {
    const M = new Mesh(far ? 0.55 : 1);
    M.part(1).color('#fff').at(0, 0.52, 0, 0, 0, 0, 0.72, 0.8, 1.35).ball(0.23, 10, 8);
    M.at(0, 0.7, 0.32, 0.75).cyl(0.065, 0.1, 0.34, 7, 1);
    M.part(2).at(0, 0.87, 0.46, 0.35, 0, 0, 0.75, 0.8, 1.35).ball(0.095, 8, 6);
    if (!far) M.color('#2a1c12').at(0, 0.845, 0.585).ball(0.026, 5, 4);
    M.part(9).color('#d9ccb2').at(0, 0.55, -0.31).ball(0.055, 6, 5);
    M.part(2).color('#fff');
    for (const s of [-1, 1]) {
      if (!far) M.at(s * 0.09, 0.95, 0.4, 0, 0, s * -0.9, 0.5, 1, 0.3).cone(0.045, 0.14, 5);
      M.part(8)
        .color('#6d5337')
        .at(s * 0.07, 1.06, 0.38, -0.25, 0, s * -0.35)
        .cyl(0.012, 0.018, 0.3, 4, 1);
      if (!far) {
        M.at(s * 0.145, 1.18, 0.42, 0.5, 0, s * -0.7).cyl(0.008, 0.012, 0.18, 4);
        M.at(s * 0.1, 1.08, 0.44, 0.9, 0, 0).cyl(0.008, 0.012, 0.14, 4);
      }
      M.part(2).color('#fff');
    }
    for (const [k, x, z] of [
      [4, -0.08, 0.22],
      [5, 0.08, 0.22],
      [6, -0.08, -0.22],
      [7, 0.08, -0.22],
    ]) {
      M.part(k).color('#8a7a68').at(x, 0.22, z).cyl(0.034, 0.02, 0.46, 5, 1);
    }
    return M;
  }
  const DEER = /* glsl */ `
    float s = sin(iQ.z) * iQ.w;
    float run = iQ.y;
    if (pt >= 4 && pt <= 7) {
      float o = pt == 4 || pt == 7 ? 1. : -1.;
      if (run > .5) o = pt < 6 ? 1. : -1.;
      turn(q, n, vec3(0., .45, pt < 6 ? .22 : -.22), s * o * (.55 + run * .5));
    }
    bool eat = iQ.w < .3 && fract(iC.w * 7.1 + uTime * .03) < .6;
    if (eat && (pt == 2 || pt == 8 || (pt == 1 && position.y > .62 && position.z > .2))) {
      turn(q, n, vec3(0., .6, .2), 1.25);
    }
    off = pt == 8 && (iC.w < .5 || iC.z < .85);
    if (pt == 1 || pt == 2) col = mix(mix(vec3(.2, .11, .055), vec3(.36, .2, .09), iC.x), vec3(.55, .47, .36), smoothstep(.75,
        1., iC.x)) * (position.y < .43 ? 1.35 : 1.);
    q.y += abs(s) * run * .09;
    q *= iQ.x * iC.z * .82 * uBig;
  `;
  function foxMesh(far) {
    const M = new Mesh(far ? 0.55 : 1);
    M.part(1).color('#fff').at(0, 0.27, 0, 0, 0, 0, 0.7, 0.8, 1.6).ball(0.13, 9, 7);
    M.part(2).at(0, 0.38, 0.25, 0, 0, 0, 0.9, 0.85, 1.1).ball(0.09, 8, 6);
    M.at(0, 0.355, 0.35, HALF).cone(0.045, 0.12, 6);
    if (!far) M.color('#17110d').at(0, 0.355, 0.41).ball(0.016, 4, 4);
    M.color('#fff');
    if (!far) for (const s of [-1, 1]) M.at(s * 0.055, 0.475, 0.23).cone(0.032, 0.09, 4);
    M.part(9).at(0, 0.3, -0.36, 1.25, 0, 0, 1, 1.5, 1).ball(0.085, 7, 6);
    M.color('#eee4d2').at(0, 0.345, -0.49).ball(0.05, 6, 5);
    for (const [k, x, z] of [
      [4, -0.05, 0.13],
      [5, 0.05, 0.13],
      [6, -0.05, -0.13],
      [7, 0.05, -0.13],
    ])
      M.part(k).color('#2b1c13').at(x, 0.11, z).cyl(0.021, 0.016, 0.24, 5, 1);
    return M;
  }
  const FOX = /* glsl */ `
    float s = sin(iQ.z) * iQ.w;
    if (pt >= 4 && pt <= 7) turn(q, n, vec3(0., .23, pt < 6 ? .13 : -.13), s * (pt == 4 || pt == 7 ? .8 : -.8));
    if (pt == 1 || pt == 2 || (pt == 9 && color.g > .95)) col = mix(vec3(.48, .15, .035), vec3(.45, .42, .4),
        iC.x) * (position.y < .23 ? 1.5 : 1.);
    if (pt == 9) q.y += sin(iQ.z * .5) * .03;
    q *= iQ.x * iC.z * uBig;
  `;
  function gullMesh() {
    const M = new Mesh();
    M.part(1).color('#e9ebea').at(0, 0, 0, 0, 0, 0, 0.7, 0.65, 1.8).ball(0.07, 7, 5);
    M.color('#d49a35').at(0, 0, 0.145, HALF).cone(0.014, 0.05, 4);
    for (const s of [-1, 1]) {
      M.part(s < 0 ? 4 : 5)
        .color('#dfe3e4')
        .tris(
          [
            [s * 0.03, 0.01, 0.05],
            [s * 0.26, 0.01, 0.03],
            [s * 0.26, 0.01, -0.06],
            [s * 0.03, 0.01, -0.05],
          ],
          s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2],
        );
      M.part(s < 0 ? 6 : 7)
        .color('#5a6166')
        .tris(
          [
            [s * 0.26, 0.01, 0.03],
            [s * 0.5, 0.01, -0.06],
            [s * 0.26, 0.01, -0.06],
          ],
          s > 0 ? [0, 1, 2] : [0, 2, 1],
        );
    }
    return M;
  }
  const GULL = /* glsl */ `
    float f = sin(iQ.z) * iQ.w;
    if (pt == 4 || pt == 6) roll(q, n, vec3(-.03, 0., 0.), -f * .55);
    if (pt == 5 || pt == 7) roll(q, n, vec3(.03, 0., 0.), f * .55);
    if (pt == 6 || pt == 7) q.y += f * -.05;
    roll(q, n, vec3(0.), iQ.y);
    q *= iQ.x;
  `;

  /* ---------- boats ---------- */
  function hull(M, L, W, H, n, c1, c2) {
    // planked shell lofted from ribs
    const P = [],
      I = [],
      S = 8;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * 2 - 1,
        w = W * Math.pow(1 - Math.pow(Math.abs(t), 2.4), 0.62) + 0.012,
        y0 = Math.pow(Math.abs(t), 3) * H * 0.85;
      for (let s = 0; s <= S; s++) {
        const a = (s / S - 0.5) * Math.PI,
          sx = Math.sin(a),
          cy = Math.cos(a);
        P.push([sx * w, y0 + H * (1 - Math.pow(cy, 0.75)) + (s === 0 || s === S ? 0.02 : 0), t * L]);
      }
    }
    for (let k = 0; k < n; k++)
      for (let s = 0; s < S; s++) {
        const a = k * (S + 1) + s,
          b = a + S + 1;
        M.color(s % 2 ? c1 : c2).tris([P[a], P[b], P[a + 1], P[b + 1]], [0, 1, 2, 1, 3, 2, 0, 2, 1, 1, 2, 3]);
      }
  }
  function boatMesh(big) {
    const M = new Mesh();
    M.part(1);
    if (!big) {
      hull(M, 0.92, 0.34, 0.3, 10, '#7d5a36', '#8a6540');
      M.color('#6b4d2d').at(0, 0.2, 0.25).box(0.6, 0.035, 0.14);
      M.at(0, 0.2, -0.35).box(0.56, 0.035, 0.14);
      M.color('#5c4329').at(0, 0.85, 0.1).cyl(0.018, 0.026, 1.4, 6);
      M.part(2).color('#e6dcc3');
      const P = [],
        I = [],
        S = 6;
      for (let y = 0; y <= S; y++)
        for (let x = 0; x <= S; x++) {
          const v = y / S,
            k = x / S;
          P.push([(k - 0.5) * 0.9 * (1 - v * 0.45), 0.42 + v * 1.0, 0.12]);
        }
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const a = y * (S + 1) + x;
          I.push(a, a + 1, a + S + 1, a + 1, a + S + 2, a + S + 1);
        }
      M.tris(P, I);
    } else {
      hull(M, 2.5, 0.62, 0.52, 16, '#5f4327', '#70502f');
      M.color('#4c3620').at(0, 0.26, 0).box(1.04, 0.04, 3.5);
      for (const s of [-1, 1]) {
        M.color('#5f4327')
          .at(0, 0.92, s * 2.52, s * -0.5)
          .box(0.1, 0.8, 0.13);
        M.at(0, 1.33, s * 2.62, s * 0.5).box(0.09, 0.32, 0.12);
      }
      M.at(0, 1.44, 2.78, 0.2).box(0.11, 0.13, 0.3);
      for (let k = 0; k < 9; k++)
        for (const s of [-1, 1]) {
          M.part(k % 2 ? 6 : 1)
            .color('#b9a27a')
            .at(s * (0.61 - Math.pow(Math.abs(k - 4) / 4, 3) * 0.16), 0.5, (k - 4) * 0.4, 0, 0, HALF)
            .cyl(0.15, 0.15, 0.04, 10);
        }
      M.part(1).color('#4c3620').at(0, 1.6, 0.1).cyl(0.045, 0.06, 2.9, 7);
      M.at(0, 2.86, 0.12, 0, 0, HALF).cyl(0.03, 0.03, 2.3, 6);
      for (let y = 0; y < 8; y++) {
        const S = 10,
          P = [],
          I = [];
        for (let j = 0; j < 2; j++)
          for (let x = 0; x <= S; x++) {
            const v = (y + j) / 8,
              k = x / S;
            P.push([(k - 0.5) * 2.15 * (1 - (1 - v) * 0.1), 0.95 + v * 1.9, 0.14]);
          }
        for (let x = 0; x < S; x++) I.push(x, x + 1, x + S + 1, x + 1, x + S + 2, x + S + 1);
        M.part(y % 2 ? 2 : 3)
          .color('#e6dcc3')
          .tris(P, I);
      }
    }
    M.part(8).color('#7a5a38');
    for (let k = 0; k < (big ? 6 : 2); k++)
      for (const s of [-1, 1])
        M.at(s * (big ? 0.95 : 0.5), big ? 0.34 : 0.24, big ? (k - 2.5) * 0.55 : k * 0.5 - 0.3, 0, 0, s * -1.25).cyl(
          0.014,
          0.02,
          big ? 1.3 : 0.8,
          4,
        );
    return M;
  }
  const BOAT = /* glsl */ `
    float set = iQ.z, big = iC.y;
    off = ((pt == 2 || pt == 3) && set < .02);
    if (pt == 2 || pt == 3) {
      float y0 = big > .5 ? .95 : .42, y1 = big > .5 ? 2.85 : 1.42, k = clamp((position.y - y0) / (y1 - y0), 0., 1.),
          w = position.x / (big > .5 ? 1.08 : .45);
      float b = (1. - w * w * .8) * sin(k * 3.14159) * (big > .5 ? .62 : .3) * set * (.9 + .1 * sin(uTime * 2.3 + iP.x));
      q.z += b;
      n = normalize(vec3(-w * .5, (k - .5) * -.5, 1.));
      q.y = mix(y1, q.y, set);
      if (pt == 3) col = dye(iC.x);
    }
    if (pt == 6) col = dye(iC.x);
    if (pt == 8) {
      off = iC.z < .5;
      float s = sin(uTime * 1.76 + position.z * .8);
      q.z += s * .12 * abs(position.x);
      q.y += cos(uTime * 1.76 + position.z * .8) * .07 * abs(position.x);
    }
    q *= iQ.x;
    roll(q, n, vec3(0.), sin(uTime * 1.3 + iQ.w) * .05);
    turn(q, n, vec3(0.), sin(uTime * 1.05 + iQ.w * 1.7) * .035);
    if (iC.w > .5) roll(q, n, vec3(0.), .28);
  `;

  /* ---------- the Sleeper ---------- */
  function sleeperGeo() {
    const G = new Mesh(),
      n = 64,
      S = 20,
      L = 17,
      P = [],
      R = rng(77),
      prof = t =>
        t < 0.12
          ? 0.12 + t * 4.2
          : t < 0.55
            ? 0.62 + Math.sin(((t - 0.12) / 0.43) * HALF) * 0.38
            : Math.max(0.05, 1 - Math.pow((t - 0.55) / 0.45, 1.45) * 0.96),
      quad = []; // from snout (t 0) to tail (t 1)
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        r = 3.3 * prof(t);
      for (let s = 0; s < S; s++) {
        const a = (s / S) * TAU,
          bump = 1 + 0.035 * Math.sin(a * 5 + k * 0.9) + 0.03 * Math.sin(k * 1.7 + a * 2);
        P.push([Math.sin(a) * r * 1.12 * bump, Math.cos(a) * r * (Math.cos(a) > 0 ? 0.86 : 0.66) * bump, L * (1 - t * 2.05)]);
      }
    }
    const g0 = new T.BufferGeometry(),
      I = [];
    for (let k = 0; k < n; k++)
      for (let s = 0; s < S; s++) {
        const a = k * S + s,
          b = k * S + ((s + 1) % S),
          c = a + S,
          d = b + S;
        I.push(a, c, b, b, c, d);
      }
    g0.setAttribute('position', new T.Float32BufferAttribute(P.flat(), 3));
    g0.setIndex(I);
    g0.computeVertexNormals();
    G.part(1).color('#26343a').at().add(g0, 0.25);
    G.part(2).color('#3a464a');
    for (let k = 0; k < 22; k++) {
      const t = 0.16 + (k / 22) * 0.74,
        r = 3.3 * prof(t) * 0.86,
        z = L * (1 - t * 2.05),
        h = 0.5 + prof(t) * 1.1;
      G.at(((k % 2) - 0.5) * 0.5, r + h * 0.28, z, -0.5, 0, ((k % 2) - 0.5) * 0.3, 1, 1, 0.45).cone(0.62 * prof(t) + 0.2, h, 5);
    }
    for (const s of [-1, 1]) {
      G.part(s < 0 ? 4 : 5)
        .color('#2b393f')
        .at(s * 4.6, -1.1, 5.4, 0.1, s * -0.55, s * -0.16, 1, 0.13, 0.42)
        .ball(3.1, 12, 8);
      G.part(6)
        .at(s * 1.9, 0.1, -L * 1.06, 0, s * 0.6, 0, 1, 0.1, 0.5)
        .ball(2.1, 10, 7);
    }
    G.part(3).color('#bff6ff');
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) G.at(s * (1.75 + k * 0.34), 0.55 + k * 0.16, L - 3.4 - k * 1.15).ball(0.2 - k * 0.03, 8, 6);
      for (let k = 0; k < 26; k++) {
        const t = 0.2 + (k / 26) * 0.68,
          r = 3.3 * prof(t),
          a = s * (1.28 + Math.sin(k * 1.9) * 0.16);
        G.at(Math.sin(a) * r * 1.13, Math.cos(a) * r * 0.84, L * (1 - t * 2.05)).ball(0.07 + R() * 0.1, 5, 4);
      }
    } // eyes, and lights along its sides
    G.part(7).color('#a49c8b');
    for (const [x, z, h, t] of [
      [-0.6, 3.2, 1.5, 0.1],
      [0.8, 2.2, 1, -0.12],
      [-0.3, 0.8, 2, 0.05],
      [0.9, -0.6, 0.7, 0.3],
      [-1, -1.6, 1.3, -0.1],
    ]) {
      G.at(x, 2.75 + h / 2, z, t, 0, t * 0.7).cyl(0.17, 0.2, h, 9);
      G.at(x, 2.8, z).box(0.55, 0.3, 0.55);
    }
    return G; // part of the city it carried off
  }
  const SLEEPER = /* glsl */ `
    float z = position.z, k = clamp((9. - z) / 27., 0., 1.), w = uTime * .55;
    float sx = sin(w - z * .16) * k * 2.1, sy = sin(w * .8 - z * .13) * k * .7;
    if (pt == 4 || pt == 5) {
      float s = pt == 4 ? -1. : 1.;
      float a = abs(q.x) - 1.6;
      q.y += sin(w * 1.1) * a * .28;
    }
    if (pt == 6) q.y += sin(w - .9) * 1.1;
    q.x += sx;
    q.y += sy;
    if (pt == 3) em = 1.;
    q *= iQ.x;
  `;
  const SLEEPER_F = /* glsl */ `
    float a = texture(tNoise, vO.xz * .06 + vO.y * .05).r, b = texture(tNoise, vO.zx * .21 + vO.y * .17).b;
    if (vT < 6.5) {
      c *= .55 + a * .8;
      c = mix(c, vec3(.35, .38, .34), smoothstep(.2, .05, b) * .4);
      c = mix(c, vec3(.05, .09, .05), smoothstep(.55, .8, a) * smoothstep(.2, .9, n.y) * .7);
    }
    float pulse = .55 + .45 * sin(uTime * .9 + vO.z * .35);
    if (vT > 2.5 && vT < 3.5) em = vec3(.35, 1.6, 1.9) * (.5 + pulse) * (.6 + uNight * 1.8) * uWake;
    ao = .8;
  `;

  /* ---------- soft things: flames, puffs, rings, ribbons ---------- */
  const OVER = { depth: false, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide };
  const FLAME_V = /* glsl */ `
    attribute vec4 iP, iQ;
    varying vec2 vU;
    varying vec4 vQ;
    varying vec3 vW;
    void main() {
      vU = position.xy;
      vQ = iQ;
      vec3 f = normalize(vec3(uCam.x - iP.x, 0., uCam.z - iP.z)), r = vec3(f.z, 0., -f.x);
      vec2 wd = (textureLod(tWind, cell(iP.xz), 0.).xy - .502) * 2.65;
      float y = position.y;
      vW = iP.xyz + (r * position.x * .55 + vec3(wd.x, 0., wd.y) * y * y * .7 + vec3(0., y * 1.25, 0.)) * iP.w + f * .12;
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
    }
  `;
  const FLAME_F = /* glsl */ `
    varying vec2 vU;
    varying vec4 vQ;
    varying vec3 vW;
    uniform sampler2D tDepth;
    uniform vec2 uRes;
    void main() {
      if (texture(tDepth, gl_FragCoord.xy / uRes).r < gl_FragCoord.z) discard;
      float t = uTime * .62 + vQ.x * 9.;
      float n = texture(tNoise, vec2(vU.x * .13 + vQ.x, vU.y * .17 - t * .45)).r * .65 + texture(tNoise, vec2(vU.x * .3 - vQ.x,
          vU.y * .33 - t * .9)).g * .35;
      float w = mix(.85, .08, pow(vU.y, .85));
      float d = abs(vU.x + (n - .5) * 1.5 * vU.y) / w;
      float a = smoothstep(1., .15, d) * smoothstep(1.02, .35, vU.y + (n - .5) * 1.1) * smoothstep(0., .06, vU.y);
      vec3 c = mix(vec3(2.6, .42, .03), vec3(5., 2.5, .55), smoothstep(.25, .95, a)) * a;
      vec4 o = vec4(c * vQ.y * uFlick, a * .25);
      o.rgb *= exp(-distance(vW, uCam) * uFog);
      gl_FragColor = o;
    }
  `;
  const PUFF_V = /* glsl */ `
    attribute vec4 iP, iQ, iC;
    varying vec2 vU;
    varying vec4 vC;
    varying float vK, vR;
    varying vec3 vW;
    uniform mat4 uViewI;
    void main() {
      float c = cos(iQ.y), s = sin(iQ.y);
      vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
      vU = position.xy;
      vC = iC;
      vK = iQ.x;
      vR = iQ.z;
      vW = iP.xyz + (uViewI[0].xyz * p.x + uViewI[1].xyz * p.y) * iP.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
    }
  `;
  const PUFF_F = /* glsl */ `
    varying vec2 vU;
    varying vec4 vC;
    varying float vK, vR;
    varying vec3 vW;
    uniform sampler2D tDepth;
    uniform vec2 uRes, uNF;
    float lz(float d) {
      float z = d * 2. - 1.;
      return 2. * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x));
    }
    void main() {
      float r = length(vU);
      if (r > 1.) discard;
      float sc = lz(texture(tDepth, gl_FragCoord.xy / uRes).r), me = lz(gl_FragCoord.z), soft = clamp((sc - me) * 1.6, 0., 1.);
      if (sc < me) discard;
      vec3 c;
      float a;
      if (vK < .5) {
        float n = texture(tNoise, vU * .11 + vR).r, n5 = texture(tNoise, vU * .29 - vR * 1.7).r;
        a = smoothstep(1., .1, r + (n - .5) * .9 + (n5 - .5) * .5) * vC.a * soft;
        float up = (vU.y * .35 + .65) * (.55 + n5 * .9);
        c = vC.rgb * (uSunCol * .5 * up * cloudShade(vW) + uAmb * .9 * (.7 + n5 * .6) + glowAt(vW) * exp(-max(0., vW.y -
            land(vW.xz).x) * .2) * (.4 + n5 * 1.2));
        c = fogged(c, vW) * a;
      }
      // smoke, dust, spray
      else if (vK < 1.5) {
        a = pow(1. - r, 2.) * vC.a;
        c = vC.rgb * a * exp(-me * uFog * .6);
        a = 0.;
      }
      // sparks and glows
      else {
        vec2 q = abs(vU);
        a = smoothstep(.55, .35, max(q.x * 1.6, q.y)) * vC.a * soft;
        c = fogged(vC.rgb * (uSunCol * .55 + uAmb), vW) * a;
      }
      // petals, leaves, ash flakes
      gl_FragColor = vec4(c, a);
    }
  `;
  const RING_V = /* glsl */ `
    attribute vec4 iP, iC;
    varying vec4 vC;
    varying vec3 vR;
    varying float vA;
    void main() {
      float r = iP.z * position.y, a = position.x;
      vec2 p = iP.xy + vec2(cos(a), sin(a)) * r;
      float y = max(land(p).x, waterAt(p)) + .1;
      vC = iC;
      vR = vec3(position.y, iP.w, iP.z);
      vA = a;
      gl_Position = projectionMatrix * viewMatrix * vec4(p.x, y, p.y, 1.);
      gl_Position.z -= .0006 * gl_Position.w;
    }
  `;
  const RING_F = /* glsl */ `
    varying vec4 vC;
    varying vec3 vR;
    varying float vA;
    uniform sampler2D tDepth;
    uniform vec2 uRes;
    void main() {
      float r = vR.x, k = vR.y, w = fwidth(r) * 1.3;
      float a;
      if (k < .5) {
        a = smoothstep(1. - w * 2.6, 1. - w * 1.4, r) * smoothstep(1.001, 1. - w * .4, r) + .1 * smoothstep(1., .2, 1. -
            r) * step(r, 1.);
      } else if (k < 1.5) {
        float R = max(vR.z, .1), t = smoothstep(1. - min(.45, (1.1 + R * .035) / R), 1., r);
        a = t * t * smoothstep(1., 1. - max(w, .1 / R), r) * mix(.9, .4, smoothstep(6., 34., R));
      } else {
        float d = step(.45, fract(vA * 3.8197 + uTime * .25));
        a = smoothstep(1. - w * 3., 1. - w * 1.6, r) * smoothstep(1.001, 1. - w * .4, r) * d + .08 * smoothstep(1., 0., r);
      }
      if (texture(tDepth, gl_FragCoord.xy / uRes).r < gl_FragCoord.z - .0005) a *= .25;
      gl_FragColor = vec4(vC.rgb * (1.1 - uNight * .35), 1.) * a * vC.a;
      gl_FragColor.a *= .65;
    }
  `;

  Object.assign(TB, {
    Shapes: {
      DYES,
      face,
      solid,
      Levels,
      OVER,
      personMesh,
      PERSON,
      hutMesh,
      HUT,
      HUT_F,
      shrineMesh,
      SHRINE,
      granaryMesh,
      millMesh,
      MILL,
      dockMesh,
      plotMesh,
      hearthMesh,
      ruins,
      RUIN_F,
      bellMesh,
      frameMesh,
      deerMesh,
      DEER,
      foxMesh,
      FOX,
      gullMesh,
      GULL,
      boatMesh,
      BOAT,
      sleeperGeo,
      SLEEPER,
      SLEEPER_F,
      FLAME_V,
      FLAME_F,
      PUFF_V,
      PUFF_F,
      RING_V,
      RING_F,
    },
  });
})(window);
