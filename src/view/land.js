/* Tidebound view: the ground, the water on it, and everything that grows. */
(function (g) {
  'use strict';
  const TB = g.TB,
    T = g.THREE,
    { N, clamp } = TB,
    { U, mat, screenMat, tex, rng, Mesh, pool, u } = TB.gl,
    NN = N * N,
    CH = 32,
    NC = N / CH,
    TAU = Math.PI * 2;

  /* ---------- a grid patch with a skirt that hides the seams between levels of detail ---------- */
  function patch(seg, skirt) {
    const p = [],
      id = [],
      n = seg + 1,
      step = CH / seg;
    for (let z = 0; z <= seg; z++) for (let x = 0; x <= seg; x++) p.push(x * step, 0, z * step);
    for (let z = 0; z < seg; z++)
      for (let x = 0; x < seg; x++) {
        const a = z * n + x;
        if ((x + z) & 1) id.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
        else id.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
    if (skirt) {
      const edge = [];
      for (let k = 0; k < seg; k++) edge.push(k);
      for (let k = 0; k < seg; k++) edge.push(k * n + seg);
      for (let k = seg; k > 0; k--) edge.push(seg * n + k);
      for (let k = seg; k > 0; k--) edge.push(k * n);
      const b = p.length / 3,
        m = edge.length;
      for (const e of edge) p.push(p[e * 3], -skirt, p[e * 3 + 2]);
      for (let k = 0; k < m; k++) {
        const a = edge[k],
          c = edge[(k + 1) % m],
          d = b + k,
          e = b + ((k + 1) % m);
        id.push(a, c, d, c, e, d);
      }
    }
    const G = new T.InstancedBufferGeometry();
    G.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    G.setIndex(id);
    const o = new T.InstancedBufferAttribute(new Float32Array(NC * NC * 4), 4);
    o.setUsage(T.DynamicDrawUsage);
    G.setAttribute('chunk', o);
    G.instanceCount = 0;
    return G;
  }

  /* ---------- the bake: heights become a smooth surface with normals and openness, once per change ---------- */
  const BAKE = /* glsl */ `
    uniform sampler2D tH;
    float h(ivec2 p) { return texelFetch(tH, clamp(p, ivec2(0), ivec2(${N - 1})), 0).r; }
    vec4 w(float t) {
      float a = t * t, b = a * t;
      return vec4(-.5 * t + a - .5 * b, 1. - 2.5 * a + 1.5 * b, .5 * t + 2. * a - 1.5 * b, -.5 * a + .5 * b);
    }
    vec4 dw(float t) {
      float a = t * t;
      return vec4(-.5 + 2. * t - 1.5 * a, -5. * t + 4.5 * a, .5 + 4. * t - 4.5 * a, -t + 1.5 * a);
    }
    void main() {
      vec2 p = vUv * SIZE - .5, f = fract(p);
      ivec2 i = ivec2(floor(p));
      vec4 wx = w(f.x), wz = w(f.y), dx = dw(f.x), dz = dw(f.y);
      float H = 0., X = 0., Z = 0.;
      for (int b = 0; b < 4; b++) {
        vec4 r = vec4(h(i + ivec2(-1, b - 1)), h(i + ivec2(0, b - 1)), h(i + ivec2(1, b - 1)), h(i + ivec2(2, b - 1)));
        H += dot(r, wx) * wz[b];
        X += dot(r, dx) * wz[b];
        Z += dot(r, wx) * dz[b];
      }
      float o = 0.;
      for (int k = 0; k < 12; k++) {
        float a = float(k) * .5236 + hash(p) * .5, m = 0.;
        for (int s = 0; s < 4; s++) {
          float r = 1.3 + float(s * s) * 1.9;
          vec2 q = p + vec2(cos(a), sin(a)) * r;
          m = max(m, (h(ivec2(q + .5)) - H) / r);
        }
        o += 1. - m / sqrt(1. + m * m);
      }
      gl_FragColor = vec4(H, -X, -Z, o / 12.);
    }
  `;

  /* ---------- ground ---------- */
  const GROUND_V = /* glsl */ `
    attribute vec4 chunk;
    varying vec3 vW;
    varying float vSkirt;
    void main() {
      vec2 p = position.xz + chunk.xy;
      p = clamp(p, 0., SIZE - 1.);
      vec4 l = land(p);
      vSkirt = position.y;
      vW = vec3(p.x, l.x + position.y, p.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
    }
  `;
  const GROUND_F = /* glsl */ `
    varying vec3 vW;
    varying float vSkirt;
    uniform float uDetail;
    vec4 tri(vec3 w, vec3 n, float f) {
      vec3 b = abs(n);
      b *= b;
      b *= b;
      b /= b.x + b.y + b.z;
      return texture(tNoise, w.zy * f) * b.x + texture(tNoise, w.xz * f) * b.y + texture(tNoise, w.xy * f) * b.z;
    }
    // so that nothing smears down a cliff
    // stone: beds laid down flat, stains running down them, and cracks up close
    vec3 rock(vec3 w, vec3 n, vec4 n2, float near) {
      vec3 b = abs(n);
      b *= b;
      b /= b.x + b.y + b.z;
      float al = w.x + w.z;
      vec4 k = tri(w, n, .11);
      float str = texture(tNoise, vec2(w.z * .15, w.y * .028)).r * b.x + texture(tNoise, vec2(w.x * .15, w.y * .028)).r * b.z +
          .5 * b.y;
      float y = w.y + (k.r - .5) * 1.7;
      vec4 bd = texture(tNoise, vec2(al * .012, y * .2));
      float band = smoothstep(.4, .62, bd.r), seam = smoothstep(.06, 0., abs(bd.g - .5)) * (1. - b.y);
      vec3 c = mix(vec3(.125, .115, .11), vec3(.31, .285, .25), clamp(k.g * .55 + band * .32 + (str - .5) * .8 + .05, 0., 1.));
      c = mix(c, vec3(.2, .17, .125), n2.g * .3) * (1. - seam * .32);
      if (near > .01) {
        float f = tri(w, n, .52).r, cr = texture(tNoise, vec2(al * .3, w.y * .09)).b;
        c *= mix(1., (.8 + f * .4) * (1. - .5 * smoothstep(.04, 0., abs(cr - .5)) * smoothstep(.42, .6, k.b) * (1. - b.y)), near);
      }
      return c;
    }
    void main() {
      vec2 p = vW.xz;
      vec4 l = land(p);
      vec3 n = landN(l);
      float slope = 1. - n.y, y = vW.y, dist = distance(vW, uCam);
      vec2 q = cell(p);
      vec4 n1 = texture(tNoise, p * .0117), n2 = texture(tNoise, p * .053 + .3), n3 = texture(tNoise, p * .23 + .7);
      float near = smoothstep(70., 18., dist);
      vec4 n4 = near > 0. ? texture(tNoise, p * .92) : vec4(.5);
      vec2 jit = (n3.rg - .5) * 1.1 / SIZE;
      vec4 g1 = texture(tG1, q + jit), g2 = texture(tG2, q + jit * .5), g3 = texture(tG3, q + jit);
      float cr = g2.b;
      // small bumps: noise used as height
      float amp = mix(.35, 1., clamp(slope * 2.2, 0., 1.));
      vec2 e = vec2(.35, 0.);
      float b0 = n3.r;
      vec2 bump = vec2(texture(tNoise, (p + e) * .23 + .7).r - b0, texture(tNoise, (p + e.yx) * .23 + .7).r - b0) * -1.15 * amp;
      float cliff = smoothstep(.1, .24, slope);
      if (cliff > .01) {
        vec4 t3 = tri(vW * vec3(1., .36, 1.), n, .2);
        n3 = mix(n3, t3, cliff);
        bump = mix(bump, (t3.ba - .5) * 1.05, cliff);
      }
      if (near > 0.) bump += (n4.ba - .5) * .16 * near * amp;
      float wet = g1.b, grass = g1.r, wood = g1.g, snow = g1.a, salt = g3.r, ty = tempAt(p);
      // soil, sand, grass, forest floor
      vec3 soil = mix(vec3(.25, .185, .115), vec3(.125, .09, .058), wet) * (.75 + n3.g * .5);
      soil = mix(soil, vec3(.3, .275, .235), smoothstep(.62, .8, n3.r + (n4.b - .5) * .3 * near) * .55 * (1. - cliff));
      soil = mix(soil, mix(vec3(.1, .12, .035), vec3(.24, .2, .08), n2.r), smoothstep(.42, .7, n2.g) * .4);
      vec3 c = soil;
      float shore = y - uSea;
      vec3 sand = mix(vec3(.47, .365, .22), vec3(.56, .46, .3), n2.r) * (.86 + n3.a * .2);
      float beach = smoothstep(1.7, .7, shore + (n2.r - .5) * 1.1) * smoothstep(.5, .22, slope);
      c = mix(c, sand, beach);
      float dry = clamp(.75 - wet * 1.1 + (n1.g - .5) * .6, 0., 1.), autumn = smoothstep(.42, .6, uSeason) * (1. -
          smoothstep(.95, 1., uSeason)), cold = smoothstep(7., -2., ty);
      vec3 lush = mix(vec3(.075, .165, .028), vec3(.14, .235, .045), n2.g), pale = mix(vec3(.27, .27, .08), vec3(.36, .31, .12),
          n2.r);
      vec3 gr = mix(lush, pale, clamp(dry * .75 + autumn * .35 + cold * .4, 0., 1.));
      gr *= .72 + .5 * n3.r + (n4.a - .5) * .35 * near;
      gr = mix(gr, gr * vec3(.62, .75, .7), n1.r * .55);
      float cover = smoothstep(.12, .5, grass + (n3.r - .5) * .5) * (1. - beach * .75);
      c = mix(c, gr, cover);
      vec3 floorC = mix(vec3(.075, .085, .03), vec3(.16, .11, .045), clamp(autumn + n3.g * .4, 0., 1.));
      c = mix(c, floorC * (.7 + n3.r * .6), smoothstep(.25, .8, wood + (n2.r - .5) * .4) * .8);
      // rock on steep and high ground
      float rk = smoothstep(.24, .4, slope + (n2.g - .5) * .16 + smoothstep(11., 19., y) * .16);
      rk = max(rk, cliff * (1. - cover) * .8);
      vec3 rc = slope > .13 || y > 10. ? rock(vW, n, n2, near) : vec3(.2);
      c = mix(c, rc, rk);
      // the sea floor, wet or bare
      float bed = clamp(smoothstep(.35, .7, salt) * smoothstep(1.2, .3, shore + n2.r * .5) + smoothstep(.1, -.4, shore), 0., 1.);
      vec3 mud = mix(vec3(.6, .5, .34), vec3(.4, .36, .25), n2.g * .8 + n3.r * .3);
      float weed = smoothstep(.6, .75, n1.g + (n3.r - .5) * .3) * smoothstep(-.2, -1.2, y);
      mud = mix(mud, vec3(.09, .12, .05), weed * .85);
      float ripple = sin((p.x * .8 + p.y * .6 + n2.r * 5.) * 3.4);
      mud *= .93 + .09 * ripple * near;
      mud = mix(mud, rc * .8, smoothstep(.16, .32, slope));
      c = mix(c, mud, bed);
      // fields: rows that green, then turn gold
      if (cr > .12) {
        vec2 id = floor(p + .5);
        float dir = hash(floor(id / 5.));
        vec2 rot = dir > .5 ? p : p.yx;
        float row = abs(fract(rot.x * 2.6) - .5) * 2.;
        float gw = clamp((cr - .235) / .765, 0., 1.);
        vec3 crop = mix(vec3(.16, .3, .05), vec3(.72, .5, .13), smoothstep(.45, .95, gw));
        vec3 fc = mix(vec3(.17, .11, .065), crop, smoothstep(.75 - gw * .8, .95 - gw * .5, row + (n3.r - .5) * .4) * step(.04,
            gw));
        c = mix(c, fc * (.8 + n3.g * .4), smoothstep(.14, .3, cr));
      }
      float road = smoothstep(.22, .55, g2.a + (n3.r - .5) * .3) * (1. - cliff * .85);
      c = mix(c, vec3(.34, .255, .165) * (.8 + n3.g * .4), road * .82 * (1. - bed));
      float wall = smoothstep(.35, .7, g3.a) * (1. - rk);
      c = mix(c, vec3(.3, .25, .18) * (.75 + n3.b * .5), wall * .55 * step(cr, .12));
      // burnt, wet, snowed on
      c = mix(c, vec3(.028, .025, .024) * (.7 + n3.r), smoothstep(.15, .7, g2.g + (n3.r - .5) * .4) * .9);
      vec4 air = airAt(p);
      float w0 = waterAt(p), wash = smoothstep(.34 + n2.r * .18, .0, y - max(w0, uSea));
      float damp = clamp(max(wash, max(air.g * 1.6, wet * .35)), 0., 1.);
      c *= 1. - damp * .42;
      float sn = smoothstep(.1, .55, snow * (1.25 - slope * 1.9) + (n3.r - .5) * mix(.32, .12, cliff) + (n2.r - .5) * .2);
      c = mix(c, vec3(.82, .87, .93), sn);
      bump *= 1. - sn * .6;
      vec3 N3 = normalize(n + vec3(bump.x, 0., bump.y));
      float seed = ign(gl_FragCoord.xy), ao = l.a * l.a * (.55 + .45 * smoothstep(1., .3, wood));
      vec3 col = lit(c, N3, vW, ao, seed);
      // a wet or icy surface catches the sky
      vec3 v = normalize(uCam - vW), hv = normalize(v + uSun);
      float gl = damp * (1. - sn) * .3;
      if (gl + sn > .02) {
        float sp = pow(max(dot(N3, hv), 0.), mix(24., 90., gl)) * (gl * .8 + sn * .12);
        col += uSunCol * sp * shadowAt(vW, n, seed) + skyCol(reflect(-v, N3)) * gl * pow(1. - max(dot(N3, v), 0.), 4.) * .5;
      }
      // light bent by waves onto the bed
      float deep = w0 - y;
      if (deep > .02) {
        float ct = uTime * .05;
        vec2 cp = p * .11;
        float a = texture(tNoise, cp + vec2(ct, ct * .6)).b, b = texture(tNoise, cp * 1.31 - vec2(ct * .7, ct)).b;
        float ca = pow(1. - abs(a - b), 9.);
        col += c * uSunCol * ca * .85 * smoothstep(130., 25., dist) * smoothstep(.02, .3, deep) * exp(-deep * .55) * shadowAt(vW,
            n, seed) * max(uSun.y, 0.) * uClear;
      }
      // fire and lava make their own light
      float lv = g3.g;
      if (lv > .02) {
        float cr2 = texture(tNoise, p * .21 + vec2(uTime * .004, 0.)).b, hot = smoothstep(.1, .8, lv * 1.4 - cr2 * .75 + .2);
        col = mix(col * .4 + vec3(.012), vec3(4.2, .95, .12) * (.35 + hot * 1.7), hot * smoothstep(.02, .2, lv));
      }
      float fr = g2.r;
      if (fr > .03) {
        float k = texture(tNoise, p * .4 + uTime * .09).r;
        col += vec3(3., .8, .12) * smoothstep(.45, .9, fr * .6 + k * .6) * fr * uFlick;
      }
      col = lined(col, vW);
      if (uLineOn > .01) {
        float dl = abs(y - uLine), aw = fwidth(y) * 1.6 + .02;
        float ln = smoothstep(aw, 0., dl) * uLineOn * step(-.4, shore);
        col = mix(col, vec3(1.5, .16, .07) * (.35 + .65 * uClear), ln * .9);
      }
      gl_FragColor = vec4(fogged(col, vW), 1.);
    }
  `;

  /* ---------- water ---------- */
  const WATER_V = /* glsl */ `
    attribute vec4 chunk;
    varying vec3 vW;
    varying float vFar, vCrest;
    void main() {
      vec2 p = position.xz * chunk.z + chunk.xy;
      bool far = p.x < 0. || p.y < 0. || p.x > SIZE - 1. || p.y > SIZE - 1.;
      float y = far ? uSea : waterAt(p), dep = far ? 9. : y - land(p).x;
      vFar = far ? 1. : 0.;
      float k = clamp(dep * .22, 0., 1.) * (.045 + uGust * .16), s = 0.;
      vec2 w = normalize(uWind + .001);
      s += sin(dot(p, w) * .42 - uTime * 1.25) * .55;
      s += sin(dot(p, vec2(w.y, -w.x) * .7 + w * .5) * .71 - uTime * 1.7 + 1.3) * .32;
      s += sin(dot(p, w * .6 - vec2(w.y, -w.x) * .8) * 1.13 - uTime * 2.3 + 4.) * .18;
      vCrest = s;
      y += s * k;
      vW = vec3(p.x, y, p.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
    }
  `;
  const WATER_F = /* glsl */ `
    varying vec3 vW;
    varying float vFar, vCrest;
    uniform sampler2D tScene, tDepth;
    uniform vec2 uRes, uNF;
    uniform mat4 uProj, uViewM;
    uniform float uSSR;
    float lz(float d) {
      float z = d * 2. - 1.;
      return 2. * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x));
    }
    vec3 rip(vec2 p, vec2 v) {
      // ripples carried by the current: two phases that hand over to each other
      float t = uTime * .55, a = fract(t), b = fract(t + .5), m = abs(a - .5) * 2.;
      vec2 s = p * .19;
      vec4 x = texture(tRip, s - v * a * .32 + floor(t) * .37), y = texture(tRip, s - v * b * .32 + .5 + floor(t + .5) * .61),
          z = texture(tRip, p * .043 + uDrift * .018), w = texture(tRip, p * .47 - uDrift * .05);
      vec2 n = (mix(x.xy, y.xy, m) + z.zw * 1.35 + w.zw * .55 - 1.45) ;
      return vec3(n, 0.);
    }
    void main() {
      vec2 suv = gl_FragCoord.xy / uRes;
      float mine = lz(gl_FragCoord.z), sd = lz(texture(tDepth, suv).r);
      if (sd < mine - .015) discard;
      float dist = distance(vW, uCam);
      vec2 p = vW.xz;
      bool far = vFar > .5;
      vec4 l = far ? vec4(-9., 0., 0., 1.) : land(p);
      float eb = far ? 1. : smoothstep(20., 0., min(min(p.x, p.y), SIZE - 1. - max(p.x, p.y))), dep = mix(max(vW.y - l.x, 0.),
          9., eb);
      vec4 fl = far ? vec4(.5, .5, 1., 1.) : mix(texture(tF0, cell(p)), texture(tF1, cell(p)), uWMix);
      vec2 vel = (fl.xy - .502) * 5.;
      float speed = length(vel);
      vec3 v = normalize(uCam - vW);
      float calm = smoothstep(.0, .6, dep), storm = clamp(uGust * 1.6, .2, 1.4);
      vec2 r = rip(p, vel).xy * (.16 + storm * .2 + min(speed, 2.) * .16) * mix(.5, 1., calm);
      r *= 1. / (1. + dist * .006);
      if (!far) {
        vec2 e = vec2(1., 0.);
        vec2 gd = vec2(waterAt(p + e) - waterAt(p - e), waterAt(p + e.yx) - waterAt(p - e.yx));
        r -= clamp(gd * .5, -.7, .7) * step(.03, dep);
      }
      vec3 n = normalize(vec3(r.x, 1., r.y));
      // look through it
      vec2 off = n.xz * min(.035, dep * .05) * vec2(uRes.y / uRes.x, 1.) * clamp(18. / dist, .15, 1.);
      vec2 ruv = clamp(suv + off, .001, .999);
      float rd = lz(texture(tDepth, ruv).r);
      if (rd < mine) { ruv = suv; rd = sd; }
      float thick = max(rd - mine, 0.), col1 = min(thick, dep * 2.2 + .4);
      col1 = mix(col1, 30., eb);
      vec3 bed = texture(tScene, ruv).rgb;
      float sil = clamp(fl.z < .5 ? speed * .25 + .1 : 0., 0., .6);
      vec3 absb = mix(vec3(.62, .17, .13), vec3(.5, .34, .4), sil);
      vec3 tr = exp(-absb * col1 * .82);
      float up = max(uSun.y, 0.);
      float shade = cloudShade(vW);
      vec3 scat = mix(vec3(.012, .16, .19), vec3(.004, .045, .1), smoothstep(1., 6.5, dep)) + vec3(.06, .08, .05) * sil;
      vec3 body = scat * (uSunCol * (.25 + .75 * up) * (.45 + .55 * shade) + uAmb * .85);
      vec3 c = bed * tr + body * (1. - tr);
      // light through the crests
      c += vec3(.02, .16, .14) * uSunCol * max(vCrest, 0.) * .22 * pow(max(dot(-v, uSun) * .5 + .5, 0.), 3.) * smoothstep(1., 4.,
          dep);
      float fr = .02 + .98 * pow(1. - max(dot(n, v), 0.), 5.);
      vec3 rf = reflect(-v, n);
      rf.y = abs(rf.y);
      vec3 sky = skyCol(rf);
      vec4 air = airAt(p);
      sky = mix(sky, uSkyH * .75, air.r * .5);
      if (uSSR > .5 && !far) {
        vec3 q = vW;
        float st = .5;
        bool hit = false;
        vec2 huv;
        for (int i = 0; i < 14; i++) {
          q += rf * st;
          st *= 1.28;
          vec4 cp = uProj * uViewM * vec4(q, 1.);
          huv = cp.xy / cp.w * .5 + .5;
          if (huv.x < 0. || huv.x > 1. || huv.y > 1. || huv.y < 0.) break;
          float z = lz(texture(tDepth, huv).r);
          if (z < cp.w && z > cp.w - st * 2.4 - .3) { hit = true; break; }
        }
        if (hit) {
          float ed = smoothstep(0., .1, huv.x) * smoothstep(1., .9, huv.x) * smoothstep(1., .85, huv.y);
          sky = mix(sky, texture(tScene, huv).rgb, ed * .9);
        }
      }
      c = mix(c, sky, fr * mix(.55, 1., smoothstep(0., .25, dep)));
      float sh = shadowAt(vW, vec3(0., 1., 0.), ign(gl_FragCoord.xy)) * shade;
      vec3 hv = normalize(v + uSun);
      float gs = max(dot(n, hv), 0.);
      float gt = mix(smoothstep(.6, .97, texture(tNoise, p * .83 + uTime * vec2(.021, -.017)).a), .22, smoothstep(40., 150.,
          dist));
      c += uSunCol * uClear * sh * (pow(gs, 420.) * (.5 + 7. * gt) + pow(gs, 60.) * .1) * mix(.35, 1., smoothstep(.15, 1.6,
          dep)) * smoothstep(0., .2, dep); // glitter, not glare
      // foam: along the shore, where rivers run hard, and on breaking crests
      vec4 fn = texture(tNoise, p * .21 + uDrift * .02 - vel * .02), f2 = texture(tNoise, p * .055 + vec2(uTime * .006, 0.));
      float lap = sin(uTime * .9 + f2.r * 9. + dep * 7.) * .5 + .5;
      float edge = smoothstep(.5, .02, dep) * fl.z;
      float shoal = exp(-dot(l.yz, l.yz) * 30.);
      float foam = (smoothstep(.62, .95, edge * (.62 + lap * .4) + fn.r * .34) + smoothstep(.1, .0,
          dep) * fl.z * .55 * smoothstep(.3, .6, fn.g)) * (1. - shoal * .72);
      foam += smoothstep(1.15, 2.2, speed + fn.r * .8) * .7 * (1. - fl.z * .4) * smoothstep(.02, .12, dep);
      foam += smoothstep(.62, .9, vCrest * .4 + storm * .34 + (fn.r - .5) * .7 + (f2.g - .5) * .3) * smoothstep(1.5, 4.,
          dep) * smoothstep(.55, 1.1, storm);
      if (!far) {
        float cv = waterAt(p) * 4. - waterAt(p + vec2(1.5, 0.)) - waterAt(p - vec2(1.5, 0.)) - waterAt(p + vec2(0., 1.5)) -
            waterAt(p - vec2(0., 1.5));
        foam += smoothstep(.12, .5, cv + (fn.r - .5) * .2) * smoothstep(.1, .3, dep) * smoothstep(.25, .7, speed);
      }
      foam = clamp(foam, 0., 1.) * (.55 + .45 * fn.g);
      c = mix(c, vec3(.86, .92, .94) * (uSunCol * (.2 + .8 * up) * sh * .8 + uAmb), foam * .85);
      c += glowAt(vW) * (.12 + fr);
      if (air.g > .03) {
        vec2 cp = floor(p * 2.2);
        float t = fract(uTime * 1.4 + hash(cp));
        float rr = length(fract(p * 2.2) - .5);
        c += uAmb * .35 * smoothstep(.06, .0, abs(rr - t * .45)) * (1. - t) * air.g * smoothstep(60., 20., dist);
      }
      float a = smoothstep(.0, .05, dep + .012);
      c = mix(bed, c, a);
      if (dep < .001 && !far) discard;
      gl_FragColor = vec4(fogged(c, vW), 1.);
    }
  `;

  /* ---------- grass ---------- */
  function grassGeo() {
    const p = [],
      n = [],
      q = [],
      id = [],
      R = rng(11);
    for (let b = 0; b < 9; b++) {
      const a = R() * TAU,
        r = Math.sqrt(R()) * 0.34,
        h = 0.17 + R() * 0.2,
        w = 0.014 + R() * 0.01,
        cx = Math.cos(a) * r,
        cz = Math.sin(a) * r,
        d = R() * TAU,
        dx = Math.cos(d) * w,
        dz = Math.sin(d) * w,
        lx = (R() - 0.5) * 0.22,
        lz = (R() - 0.5) * 0.22,
        k = p.length / 3;
      for (const [t, s] of [
        [0, 1],
        [0.5, 0.8],
        [1, 0],
      ]) {
        const y = h * t,
          bx = cx + lx * t * t,
          bz = cz + lz * t * t;
        p.push(bx - dx * s, y, bz - dz * s);
        if (t < 1) p.push(bx + dx * s, y, bz + dz * s);
        for (let e = 0; e < (t < 1 ? 2 : 1); e++) {
          n.push(-dz * 8, 0.8, dx * 8);
          q.push(t, R());
        }
      }
      id.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
    }
    const G = new T.InstancedBufferGeometry();
    G.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    G.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    G.setAttribute('uv', new T.Float32BufferAttribute(q, 2));
    G.setIndex(id);
    return G;
  }
  const GRASS_V = /* glsl */ `
    attribute vec2 slot;
    uniform vec4 uField;
    varying vec3 vW, vN, vC;
    varying float vT;
    void main() {
      // slots wrap around the camera so the same blades always stand in the same place
      float S = uField.z;
      vec2 b = slot * S, o = uField.xy, p = b + floor((o - b) / S + .5) * S;
      vec2 h = vec2(hash(p + .3), hash(p.yx + 7.1));
      p += (h - .5) * uField.w;
      vec4 l = land(p), g1 = textureLod(tG1, cell(p), 0.), g2 = textureLod(tG2, cell(p), 0.);
      float w0 = waterAt(p);
      vec4 n1 = textureLod(tNoise, p * .0117, 0.), n2 = textureLod(tNoise, p * .053 + .3, 0.);
      float d = distance(p, o) / S * 2., slope = 1. - landN(l).y, crop = step(.13, g2.b), k = smoothstep(.2, .7, g1.r + (h.x -
          .5) * .4) * (1. - g1.g * .45) * (1. - smoothstep(.2, .5, g2.a)) * smoothstep(.42, .25, slope) * smoothstep(.25, .6,
          l.x - uSea) * (1. - smoothstep(.2, .7, g2.g)) * (1. - smoothstep(.25, .7, g1.a));
      float cg = clamp((g2.b - .235) / .765, 0., 1.);
      k = mix(k, .35 + cg * 1.25, crop) * smoothstep(1., .72, d);
      if (k < .12 || l.x < w0 + .02 || p.x < 1. || p.y < 1. || p.x > SIZE - 2. || p.y > SIZE - 2.) {
        gl_Position = vec4(2., 2., 2., 1.);
        return;
      }
      float a = h.y * 6.283, t = uv.x;
      vec3 q = position;
      q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz;
      q *= (.55 + h.x * .75) * min(k * 1.15, 1.35);
      vec4 wv = textureLod(tWind, cell(p), 0.);
      vec2 wd = (wv.xy - .502) * 2.65;
      float gust = textureLod(tNoise, p * .02 - uDrift * .06, 0.).r;
      float bend = t * t * (.12 + length(wd) * .75) * (.35 + gust * 1.3);
      q.xz += (normalize(wd + .001) * bend + vec2(sin(uTime * 2.6 + p.x * 1.7 + p.y), cos(uTime * 2.2 +
          p.y * 1.9)) * .035 * t) * (.5 + q.y);
      q.y *= 1. - bend * .45;
      float dry = clamp(.75 - g1.b * 1.1 + (n1.g - .5) * .6, 0., 1.), au = smoothstep(.42, .6, uSeason) * (1. - smoothstep(.95,
          1., uSeason)), cold = smoothstep(7., -2., tempAt(p));
      vec3 gr = mix(mix(vec3(.08, .175, .028), vec3(.15, .255, .048), n2.g), mix(vec3(.28, .28, .08), vec3(.38, .33, .125),
          n2.r), clamp(dry * .75 + au * .35 + cold * .4, 0., 1.));
      gr = mix(gr, gr * vec3(.62, .75, .7), n1.r * .55);
      gr = mix(gr, mix(vec3(.18, .34, .05), vec3(.8, .56, .14), smoothstep(.45, .95, cg)), crop);
      float fw = step(.955, hash(p + 3.)) * step(.45, 1. - uSeason) * step(.8, t) * (1. - crop);
      vec3 fc = hash(p + 9.) < .33 ? vec3(.9, .75, .15) : hash(p + 9.) < .66 ? vec3(.85, .85, .9) : vec3(.6, .22, .55);
      vC = mix(gr * (.5 + t * .85), fc, fw);
      vN = normalize(mix(landN(l), vec3(normal.x, 1., normal.z), .28));
      vT = t;
      vW = vec3(p.x + q.x, l.x + q.y, p.y + q.z);
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
    }
  `;
  const GRASS_F = /* glsl */ `
    varying vec3 vW, vN, vC;
    varying float vT;
    void main() {
      vec4 l = land(vW.xz);
      vec3 v = normalize(uCam - vW);
      float sd = ign(gl_FragCoord.xy);
      vec3 c = lit(vC, normalize(vN), vW, l.a * l.a * (.45 + .55 * vT), sd);
      c += vC * uSunCol * pow(max(dot(-v, uSun), 0.), 3.) * vT * .8 * cloudShade(vW);
      gl_FragColor = vec4(fogged(lined(c, vec3(vW.x, l.x, vW.z)), vW), 1.);
    }
  `;

  /* ---------- trees ---------- */
  function treeGeo(kind, lod) {
    // kind: 1 broadleaf, 2 pine, 3 mangrove, 4 palm, 5 blossom
    const R = rng(kind * 31 + 5),
      P = [],
      Nn = [],
      Q = [],
      K = [],
      I = [];
    const quad = (c, ax, ay, n, sheet, sway, shade) => {
      const b = P.length / 3;
      for (const [s, t] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        P.push(c[0] + ax[0] * s + ay[0] * t, c[1] + ax[1] * s + ay[1] * t, c[2] + ax[2] * s + ay[2] * t);
        Nn.push(...n);
        Q.push((sheet + s * 0.5 + 0.5) / 4, t * 0.5 + 0.5);
        K.push(1, sway, shade);
      }
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const norm = v => {
        const l = Math.hypot(...v) || 1;
        return v.map(q => q / l);
      },
      cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const tube = (a, b, r0, r1, s, y0) => {
      const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]),
        x = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
        z = cross(d, x),
        q = P.length / 3;
      for (let e = 0; e < 2; e++)
        for (let k = 0; k <= s; k++) {
          const t = (k / s) * TAU,
            c = Math.cos(t),
            w = Math.sin(t),
            n = [x[0] * c + z[0] * w, x[1] * c + z[1] * w, x[2] * c + z[2] * w],
            o = e ? b : a,
            r = e ? r1 : r0;
          P.push(o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r);
          Nn.push(...n);
          Q.push(0, 0);
          K.push(0, o[1] * 0.12, 0.6 + 0.4 * e);
        }
      for (let k = 0; k < s; k++) I.push(q + k, q + k + s + 1, q + k + 1, q + k + 1, q + k + s + 1, q + k + s + 2);
    };
    const blob = (c, rx, ry, m, size, sheet) => {
        for (let k = 0; k < m; k++) {
          const y = 1 - ((k + 0.5) / m) * 2,
            r = Math.sqrt(1 - y * y),
            a = k * 2.39996 + R() * 0.5,
            n = [Math.cos(a) * r, y, Math.sin(a) * r],
            q = 0.62 + R() * 0.3,
            o = [c[0] + n[0] * rx * q, c[1] + n[1] * ry * q, c[2] + n[2] * rx * q],
            f = norm([n[0] + (R() - 0.5) * 0.9, n[1] * 0.7 + (R() - 0.2) * 0.7, n[2] + (R() - 0.5) * 0.9]),
            t = R() * TAU,
            u0 = norm(cross(f, [Math.cos(t), Math.sin(t) * 0.3, Math.sin(t)])),
            v0 = cross(f, u0),
            s = size * (0.75 + R() * 0.5);
          quad(
            o,
            u0.map(e => e * s),
            v0.map(e => e * s),
            norm([n[0], n[1] * 0.9 + 0.35, n[2]]),
            sheet,
            0.35 + o[1] * 0.2,
            0.58 + 0.42 * (n[1] * 0.5 + 0.5),
          );
        }
      },
      L = lod ? 0.45 : 1;
    if (kind === 1 || kind === 5) {
      const s = kind === 5 ? 3 : 0;
      tube([0, -0.2, 0], [0.06, 1.05, 0.03], 0.13, 0.08, lod ? 4 : 6);
      if (!lod) {
        tube([0.05, 0.8, 0], [0.5, 1.45, 0.2], 0.06, 0.025, 4);
        tube([0.05, 0.85, 0], [-0.42, 1.5, -0.22], 0.055, 0.025, 4);
      }
      blob([0.04, 1.72, 0], 0.82, 0.68, Math.round(20 * L), lod ? 0.66 : 0.46, s);
      blob([0.42, 1.42, 0.3], 0.48, 0.4, Math.round(9 * L), lod ? 0.52 : 0.38, s);
      blob([-0.42, 1.5, -0.24], 0.5, 0.42, Math.round(9 * L), lod ? 0.52 : 0.38, s);
    } else if (kind === 2) {
      tube([0, -0.2, 0], [0, 2.5, 0], 0.1, 0.015, lod ? 3 : 5);
      const tiers = lod ? 6 : 9;
      for (let k = 0; k < tiers; k++) {
        const f = k / (tiers - 1),
          y = 0.42 + f * 2.2,
          r = (1 - f) * 0.9 + 0.15,
          m = lod ? 5 : 6;
        for (let e = 0; e < m; e++) {
          const a = (e / m) * TAU + k * 1.1 + R() * 0.3,
            d = [Math.cos(a), 0, Math.sin(a)],
            o = [d[0] * r * 0.5, y - r * 0.16, d[2] * r * 0.5],
            ay = norm([d[0], -0.42, d[2]]).map(q => q * r * 0.62),
            ax = [-d[2] * r * 0.6, 0, d[0] * r * 0.6];
          quad(
            o,
            ax,
            ay.map(q => -q),
            norm([d[0] * 0.9, 0.75, d[2] * 0.9]),
            1,
            0.15 + y * 0.16,
            0.5 + 0.5 * f,
          );
        }
      }
      quad([0, 2.66, 0], [0.17, 0, 0], [0, -0.3, 0], [0, 1, 0.3], 1, 0.6, 1);
      quad([0, 2.66, 0], [0, 0, 0.17], [0, -0.3, 0], [0.3, 1, 0], 1, 0.6, 1);
    } else if (kind === 3) {
      for (let k = 0; k < (lod ? 3 : 6); k++) {
        const a = (k / (lod ? 3 : 6)) * TAU;
        tube([Math.cos(a) * 0.42, -0.5, Math.sin(a) * 0.42], [0, 0.6, 0], 0.035, 0.05, 3);
      }
      tube([0, 0.5, 0], [0.05, 1, 0], 0.07, 0.05, 4);
      blob([0, 1.18, 0], 0.85, 0.4, Math.round(22 * L), lod ? 0.55 : 0.4, 0);
    } else {
      const bend = [0.42, 0, 0.1];
      tube([0, -0.2, 0], [0.14, 1.1, 0.03], 0.1, 0.075, lod ? 4 : 6);
      tube([0.14, 1.1, 0.03], [bend[0], 2.3, bend[2]], 0.075, 0.06, lod ? 4 : 6);
      const m = lod ? 7 : 11;
      for (let k = 0; k < m; k++) {
        const a = (k / m) * TAU + R() * 0.3,
          d = [Math.cos(a), 0, Math.sin(a)],
          dr = 0.2 + R() * 0.5,
          ax = norm([d[0], 0.34 - dr, d[2]]).map(q => q * 0.58),
          s = [-d[2] * 0.3, 0.04, d[0] * 0.3];
        quad(
          [bend[0] + ax[0] * 0.92, 2.3 + ax[1] * 0.92 + 0.05, bend[2] + ax[2] * 0.92],
          ax,
          s,
          [d[0] * 0.4, 0.9, d[2] * 0.4],
          2,
          0.9,
          0.9,
        );
      }
    }
    const G = new T.InstancedBufferGeometry();
    G.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    G.setAttribute('normal', new T.Float32BufferAttribute(Nn, 3));
    G.setAttribute('uv', new T.Float32BufferAttribute(Q, 2));
    G.setAttribute('info', new T.Float32BufferAttribute(K, 3));
    G.setIndex(I);
    return G;
  }
  const TREE_V = /* glsl */ `
    attribute vec3 info;
    attribute vec4 inst;
    varying vec3 vW, vN, vC;
    varying vec2 vUv;
    varying float vLeaf, vSh, vSnow;
    void main() {
      vec2 p = inst.xy;
      float s = inst.z, r = fract(inst.w), kd = float(KIND);
      vec4 l = land(p), g1 = textureLod(tG1, cell(p), 0.), g2 = textureLod(tG2, cell(p), 0.);
      float a = r * 43.98, c = cos(a), w = sin(a);
      vec3 q = position;
      float th = .82 + fract(r * 7.7) * .4;
      q.y *= th;
      q.xz *= .85 + fract(r * 13.3) * .35;
      mat2 m = mat2(c, w, -w, c);
      q.xz = m * q.xz;
      vec3 n = normal;
      n.xz = m * n.xz;
      vec4 wv = textureLod(tWind, cell(p), 0.);
      vec2 wd = (wv.xy - .502) * 2.65;
      float gust = textureLod(tNoise, p * .017 - uDrift * .05, 0.).r, sw = info.y * (.05 + length(wd) * .34) * (.4 + gust * 1.2);
      q.xz += normalize(wd + .001) * sw * (.7 + .3 * sin(uTime * 1.9 + a));
      q += n * sin(uTime * 3.1 + position.x * 5. + a + position.y * 3.) * .018 * info.x * (1. + length(wd) * 2.);
      q *= s;
      vW = vec3(p.x, l.x, p.y) + q;
      vN = n;
      vUv = uv;
      vLeaf = info.x;
      vSh = info.z;
      float t = tempAt(p), bud = 1. - smoothstep(.88 + r * .08, .92 + r * .08, uSeason), au = smoothstep(.45 + r * .12, .62 +
          r * .1, uSeason) * bud, wi = smoothstep(.74 + r * .03, .8 + r * .05, uSeason) * bud;
      vec3 lf;
      if (KIND == 1) {
        lf = mix(vec3(.045, .125, .022), vec3(.125, .215, .035), fract(r * 5.3));
        vec3 fall = r < .3 ? vec3(.62, .2, .04) : r < .7 ? vec3(.66, .38, .05) : vec3(.42, .13, .04);
        lf = mix(lf, fall, au * .92);
        lf = mix(lf, vec3(.24, .17, .1), wi * .75);
      } else if (KIND == 2) { lf = mix(vec3(.025, .08, .042), vec3(.05, .12, .05), fract(r * 5.3)); } else if (KIND == 3) {
        lf = mix(vec3(.065, .115, .042), vec3(.11, .165, .06), fract(r * 5.3));
      } else if (KIND == 4) { lf = mix(vec3(.08, .18, .035), vec3(.17, .25, .055), fract(r * 5.3)); } else {
        lf = mix(vec3(.85, .42, .5), vec3(.95, .68, .7), fract(r * 5.3));
        lf = mix(lf, vec3(.2, .32, .08), smoothstep(.3, .4, uSeason) * .85);
      }
      vec3 bark = KIND == 4 ? vec3(.3, .23, .15) : mix(vec3(.15, .1, .065), vec3(.24, .18, .12), r);
      float burnt = smoothstep(.3, .8, g2.g);
      vC = mix(mix(bark, lf, info.x), vec3(.03, .026, .024), burnt * .92);
      vSnow = smoothstep(.1, .5, g1.a) * (1. - .4 * info.x * float(KIND == 1));
    #ifdef DEPTH
      vW -= uSun * .12;
    #endif
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
    }
  `;
  const TREE_F = /* glsl */ `
    varying vec3 vW, vN, vC;
    varying vec2 vUv;
    varying float vLeaf, vSh, vSnow;
    uniform sampler2D tLeaf;
    void main() {
      float gone = 0., a = 1., sh = 1.;
      if (uPeer.w > .01) {
        // trees standing between you and what you are looking at step aside
        vec3 ax = uPeer.xyz - uCam, r = vW - uCam;
        float L = length(ax);
        ax /= L;
        float t = dot(r, ax), side = length(r - ax * t) / max(t, .1);
        gone = uPeer.w * max(smoothstep(.95, .87, t / L) * smoothstep(.2, .14, side), smoothstep(5., 2.5, t));
        if (gone > .97) discard;
      }
      if (vLeaf > .5) {
        vec4 t = texture(tLeaf, vUv);
        float w = fwidth(t.a) * .8 + .02;
        a = smoothstep(.42 - w, .42 + w, t.a);
        if (a < CUT) discard;
        sh = t.r / max(t.a, .01);
      }
      if (gone > .02) {
        float g0 = ign(gl_FragCoord.xy + 7.);
    #ifdef SOFT
        a *= clamp(1. - gone + (g0 - .5) * .26, 0., 1.);
        if (a < .06) discard;
    #else
        if (gone > g0) discard;
    #endif
      }
      vec3 n = normalize(vN), v = normalize(uCam - vW);
      vec3 c = vC * mix(1., (.42 + sh * .85) * (.62 + vSh * .5), vLeaf);
      c = mix(c, vec3(.7, .76, .84) * mix(1., .55 + sh * .55, vLeaf), vSnow * .86 * smoothstep(.2, .75, n.y + sh * .5 - .2));
      float nl = dot(n, uSun), sd = ign(gl_FragCoord.xy), s = shadowAt(vW, n * 2., sd) * cloudShade(vW);
      vec4 l = land(vW.xz);
      vec3 col = c * (uSunCol * mix(max(nl, 0.), nl * .5 + .5, .3 * vLeaf) * s + ambient(n) * mix(.35, 1., vSh * vSh) * (.6 +
          .4 * l.a) + glowAt(vW) * .6);
      col += vC * uSunCol * vLeaf * pow(max(dot(-v, uSun), 0.), 2.5) * .55 * s;
      gl_FragColor = vec4(fogged(lined(col, vec3(vW.x, l.x, vW.z)), vW), a);
    }
  `;
  const TREE_D = /* glsl */ `
    varying vec2 vUv;
    varying float vLeaf;
    uniform sampler2D tLeaf;
    void main() { if (vLeaf > .5 && texture(tLeaf, vUv).a < .45) discard; gl_FragColor = vec4(1.); }
  `;

  class Land {
    constructor(gfx, scene, waterScene) {
      this.gfx = gfx;
      this.H = new Float32Array(NN);
      this.S = new Float32Array(NN);
      this.tH = tex(this.H, N, N, { format: T.RedFormat, type: T.FloatType, near: 1, clamp: 1 });
      this.bakeT = new T.WebGLRenderTarget(N * 2, N * 2, {
        type: T.HalfFloatType,
        format: T.RGBAFormat,
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: false,
      });
      this.bakeM = screenMat(BAKE, { tH: u(this.tH) });
      U.tLand.value = this.bakeT.texture;
      const bytes = () => tex(new Uint8Array(NN * 4), N, N, { flat: 1, clamp: 1 }),
        fl = () => tex(new Float32Array(NN), N, N, { format: T.RedFormat, type: T.FloatType, near: 1, clamp: 1 });
      this.g = [bytes(), bytes(), bytes()];
      [U.tG1.value, U.tG2.value, U.tG3.value] = this.g;
      this.w = [fl(), fl()];
      this.f = [bytes(), bytes()];
      [U.tW0.value, U.tW1.value] = this.w;
      [U.tF0.value, U.tF1.value] = this.f;
      U.tNoise.value = TB.gl.noiseTexture();
      U.tNoise.value.anisotropy = 4;
      U.tRip.value = TB.gl.rippleTexture();
      this.leaf = TB.gl.leafTexture();
      const gm = mat({ vert: GROUND_V, frag: GROUND_F, uniforms: { uDetail: u(1) } });
      this.lod = [64, 32, 16].map(s => {
        const m = new T.Mesh(patch(s, 1.4), gm);
        m.frustumCulled = false;
        m.userData.cast = 1;
        scene.add(m);
        return m;
      });
      this.wm = mat({ vert: WATER_V, frag: WATER_F, uniforms: gfx.waterU, depth: false, depthTest: false, depthWrite: false });
      this.wl = [48, 24, 12].map(s => {
        const m = new T.Mesh(patch(s, 0), this.wm);
        m.frustumCulled = false;
        waterScene.add(m);
        return m;
      });
      this.ocean(waterScene);
      this.wetChunk = new Uint8Array(NC * NC);
      this.grass(scene);
      this.trees(scene);
      this.lo = new Float32Array(NC * NC);
      this.hi = new Float32Array(NC * NC);
      this.box = new T.Box3();
      this.fr = new T.Frustum();
      this.pm = new T.Matrix4();
      this.dirty = 1;
    }
    ocean(sc) {
      // open water beyond the edge of the map, as wide rings
      const G = new T.InstancedBufferGeometry(),
        p = [],
        id = [],
        rings = [0, 14, 34, 70, 140, 300, 700, 1800],
        n = 32,
        c = (N - 1) / 2;
      for (const r of rings)
        for (let k = 0; k <= n * 4; k++) {
          const s = (k / n) | 0,
            t = ((k % n) / n) * 2 - 1,
            h = c + r,
            q = [
              [t, -1],
              [1, t],
              [-t, 1],
              [-1, -t],
            ][s % 4];
          p.push(c + q[0] * h, 0, c + q[1] * h);
        }
      const w = n * 4 + 1;
      for (let r = 0; r < rings.length - 1; r++)
        for (let k = 0; k < n * 4; k++) {
          const a = r * w + k,
            b = a + w;
          id.push(a, a + 1, b, a + 1, b + 1, b);
        }
      G.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      G.setIndex(id);
      G.setAttribute('chunk', new T.InstancedBufferAttribute(new Float32Array([0, 0, 1, 0]), 4));
      G.instanceCount = 1;
      const m = new T.Mesh(G, this.wm);
      m.frustumCulled = false;
      sc.add(m);
    }
    grass(scene) {
      const G = grassGeo(),
        n = 128,
        s = new Float32Array(n * n * 2),
        R = rng(2),
        order = [];
      for (let i = 0; i < n * n; i++) order.push(i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = (R() * (i + 1)) | 0;
        [order[i], order[j]] = [order[j], order[i]];
      }
      order.forEach((o, i) => {
        s[i * 2] = (o % n) / n;
        s[i * 2 + 1] = ((o / n) | 0) / n;
      });
      G.setAttribute('slot', new T.InstancedBufferAttribute(s, 2));
      G.instanceCount = 0;
      this.fieldU = u(new T.Vector4(128, 128, 40, 0.3));
      this.gm = mat({ vert: GRASS_V, frag: GRASS_F, uniforms: { uField: this.fieldU }, side: T.DoubleSide, depth: false });
      this.grassMesh = new T.Mesh(G, this.gm);
      this.grassMesh.frustumCulled = false;
      scene.add(this.grassMesh);
      this.slots = n * n;
    }
    trees(scene) {
      this.tr = [1, 2, 3, 4, 5].map(k =>
        [0, 1].map(l => {
          const max = l ? 6500 : 1400,
            G = treeGeo(k, l),
            m = mat({
              vert: TREE_V,
              frag: TREE_F,
              uniforms: { tLeaf: u(this.leaf) },
              defines: { KIND: k, CUT: '.5' },
              side: T.DoubleSide,
              depth: TREE_D,
            });
          const mesh = pool(G, m, max, ['inst']);
          mesh.userData.cast = 1;
          scene.add(mesh);
          return mesh;
        }),
      );
      this.list = Array.from({ length: NC * NC }, () => []);
      this.tcount = 0;
    }
    setMSAA(on) {
      for (const k of this.tr)
        for (const m of k) {
          m.material.alphaToCoverage = on;
          m.material.defines.CUT = on ? '.05' : '.5';
          if (on) m.material.defines.SOFT = 1;
          else delete m.material.defines.SOFT;
          m.material.needsUpdate = true;
        }
    }
    /* New heights from the simulation. */
    setH(H) {
      this.H.set(H);
      this.tH.needsUpdate = true;
      this.bake = 1;
      const S = this.S,
        B = this.tmp || (this.tmp = new Float32Array(NN)),
        k0 = 0.8672,
        k1 = 0.0781,
        k2 = -0.0117; // the same smoothing the shader applies, so that feet touch the ground
      for (let z = 0; z < N; z++)
        for (let x = 0, i = z * N; x < N; x++, i++)
          B[i] = x < 2 || x > N - 3 ? H[i] : H[i] * k0 + (H[i - 1] + H[i + 1]) * k1 + (H[i - 2] + H[i + 2]) * k2;
      for (let z = 0; z < N; z++)
        for (let x = 0, i = z * N; x < N; x++, i++)
          S[i] = z < 2 || z > N - 3 ? B[i] : B[i] * k0 + (B[i - N] + B[i + N]) * k1 + (B[i - 2 * N] + B[i + 2 * N]) * k2;
      for (let cz = 0; cz < NC; cz++)
        for (let cx = 0; cx < NC; cx++) {
          let lo = 99,
            hi = -99;
          for (let z = cz * CH; z <= Math.min(N - 1, cz * CH + CH); z += 2)
            for (let x = cx * CH; x <= Math.min(N - 1, cx * CH + CH); x += 2) {
              const h = S[z * N + x];
              if (h < lo) lo = h;
              if (h > hi) hi = h;
            }
          this.lo[cz * NC + cx] = lo;
          this.hi[cz * NC + cx] = hi;
        }
    }
    hAt(x, z) {
      x = clamp(x, 0, N - 1.001);
      z = clamp(z, 0, N - 1.001);
      const X = x | 0,
        Z = z | 0,
        a = x - X,
        b = z - Z,
        i = Z * N + X,
        S = this.S;
      return (S[i] * (1 - a) + S[i + 1] * a) * (1 - b) + (S[i + N] * (1 - a) + S[i + N + 1] * a) * b;
    }
    setGround(m) {
      [m.g1, m.g2, m.g3].forEach((d, i) => {
        this.g[i].image.data = d;
        this.g[i].needsUpdate = true;
      });
      this.g1 = m.g1;
      this.g2 = m.g2;
      this.g3 = m.g3;
      this.plant();
    }
    /* Two water states and how far between them we are. */
    setWater(a, b, k) {
      if (this.wa !== a) {
        if (this.wb === a) {
          [this.w[0], this.w[1]] = [this.w[1], this.w[0]];
          [this.f[0], this.f[1]] = [this.f[1], this.f[0]];
        } else this.load(0, a);
        this.wa = a;
        this.wb = null;
      }
      if (this.wb !== b) {
        this.load(1, b);
        this.wb = b;
        this.wet(b.water);
      }
      U.tW0.value = this.w[0];
      U.tW1.value = this.w[1];
      U.tF0.value = this.f[0];
      U.tF1.value = this.f[1];
      U.uWMix.value = k;
      this.water0 = a.water;
      this.water1 = b.water;
      this.wk = k;
    }
    load(i, s) {
      this.w[i].image.data = s.water;
      this.w[i].needsUpdate = true;
      this.f[i].image.data = s.flow;
      this.f[i].needsUpdate = true;
    }
    wAt(x, z) {
      const i = clamp(Math.round(z), 0, N - 1) * N + clamp(Math.round(x), 0, N - 1),
        a = this.water0,
        b = this.water1;
      if (!a || !a.length || !b.length) return -9;
      return a[i] + (b[i] - a[i]) * this.wk;
    }
    wet(Y) {
      const S = this.S;
      for (let c = 0; c < NC * NC; c++) {
        let any = 0;
        const X = (c % NC) * CH,
          Z = ((c / NC) | 0) * CH;
        for (let z = Z; z < Z + CH && !any; z++)
          for (let i = z * N + X, e = i + CH; i < e; i++)
            if (Y[i] > S[i] - 0.02) {
              any = 1;
              break;
            }
        this.wetChunk[c] = any;
      }
    }
    plant() {
      // one tree per wooded cell, always the same tree
      const L = this.list,
        a = this.g1,
        c = this.g3;
      let n = 0;
      for (const l of L) l.length = 0;
      for (let z = 2, h = 0; z < N - 2; z++)
        for (let i = z * N + 2, e = z * N + N - 2; i < e; i++) {
          const W = a[i * 4 + 1];
          if (W < 18) continue;
          const k = Math.round(c[i * 4 + 2] / 40);
          if (!k) continue;
          h = Math.imul(i, 2654435761) >>> 0;
          const x = i % N,
            r = (h % 1000) / 1000,
            j = ((h >>> 10) % 1000) / 1000,
            s = W / 255;
          L[(z >> 5) * NC + (x >> 5)].push(
            k - 1,
            x + (r - 0.5) * 0.8,
            z + (j - 0.5) * 0.8,
            (0.24 + s * 0.8) * (0.82 + j * 0.36),
            ((h >>> 20) % 997) / 997,
          );
          n++;
        }
      this.tcount = n;
      this.dirty = 1;
    }
    /* Choose what to draw for this camera. */
    cull(cam, q) {
      this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this.fr.setFromProjectionMatrix(this.pm);
      const at = this.lod.map(m => m.geometry.attributes.chunk.array),
        n = [0, 0, 0],
        wa = this.wl.map(m => m.geometry.attributes.chunk.array),
        wn = [0, 0, 0],
        vis = [],
        P = cam.position;
      for (let c = 0; c < NC * NC; c++) {
        const X = (c % NC) * CH,
          Z = ((c / NC) | 0) * CH,
          hi = Math.max(this.hi[c], U.uSea.value + 1);
        this.box.min.set(X - 2, this.lo[c] - 1, Z - 2);
        this.box.max.set(X + CH + 2, hi + 4, Z + CH + 2);
        const dx = Math.max(X - P.x, 0, P.x - X - CH),
          dz = Math.max(Z - P.z, 0, P.z - Z - CH),
          dy = Math.max(0, P.y - hi),
          dd = Math.sqrt(dx * dx + dz * dz + dy * dy),
          see = this.fr.intersectsBox(this.box);
        if (see || dd < 60) vis.push([c, dd, see]);
        if (!see) continue;
        const deep = this.hi[c] < U.uSea.value - 3,
          l = deep ? 2 : dd < 42 * q ? 0 : dd < 120 * q ? 1 : 2,
          o = n[l]++ * 4;
        at[l][o] = X;
        at[l][o + 1] = Z;
        at[l][o + 2] = 1;
        if (this.wetChunk[c]) {
          const w = dd < 36 * q ? 0 : dd < 130 ? 1 : 2,
            e = wn[w]++ * 4;
          wa[w][e] = X;
          wa[w][e + 1] = Z;
          wa[w][e + 2] = 1;
        }
      }
      this.lod.forEach((m, i) => {
        m.geometry.instanceCount = n[i];
        m.geometry.attributes.chunk.needsUpdate = true;
        m.visible = n[i] > 0;
      });
      this.wl.forEach((m, i) => {
        m.geometry.instanceCount = wn[i];
        m.geometry.attributes.chunk.needsUpdate = true;
        m.visible = wn[i] > 0;
      });
      const buf = this.tr.map(k => k.map(m => m.begin())),
        cnt = this.tr.map(() => [0, 0]),
        near = 34 * q;
      for (const [c, dd, see] of vis) {
        const L = this.list[c];
        if (!L.length || (!see && dd > 45)) continue;
        for (let i = 0; i < L.length; i += 5) {
          const k = L[i],
            x = L[i + 1],
            z = L[i + 2],
            ex = x - P.x,
            ez = z - P.z,
            ey = P.y - 4,
            l = ex * ex + ez * ez + ey * ey < near * near ? 0 : 1,
            m = this.tr[k][l],
            j = cnt[k][l];
          if (j >= m.userData.max) continue;
          const a = buf[k][l][0],
            o = j * 4;
          a[o] = x;
          a[o + 1] = z;
          a[o + 2] = L[i + 3];
          a[o + 3] = L[i + 4];
          cnt[k][l]++;
        }
      }
      this.tr.forEach((k, i) =>
        k.forEach((m, l) => {
          m.k = cnt[i][l];
          m.end();
          m.visible = m.k > 0;
        }),
      );
    }
    frame(cam, focus, dist, q) {
      if (this.bake) {
        this.gfx.pass(this.bakeM, this.bakeT);
        this.bake = 0;
      }
      this.cull(cam, q.lod);
      const S = dist < 24 ? 26 : 46,
        on = dist < 58 && q.grass > 0;
      this.grassMesh.visible = on;
      if (on) {
        this.fieldU.value.set(focus.x, focus.z, S, S / 128);
        this.grassMesh.geometry.instanceCount = Math.floor(this.slots * q.grass * clamp(1.4 - dist / 58, 0.15, 1));
      }
    }
  }
  TB.Land = Land;
})(window);
