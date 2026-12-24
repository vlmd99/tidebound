/* Tidebound view: sky, light through the day, clouds raymarched from the simulated cloud field, rain and snow, bolts and beams. */
(function (g) {
  'use strict';
  const TB = g.TB,
    T = g.THREE,
    { N, A, clamp, smooth } = TB,
    { U, mat, screenMat, rng, u } = TB.gl,
    TAU = Math.PI * 2,
    MOST = 16; // blocks of air along each side, for finding clear sky quickly

  const DOME_F = /* glsl */ `
    varying vec3 vD;
    uniform float uAur;
    void main() {
      vec3 d = normalize(vD);
      vec3 c = skyCol(vec3(d.x, max(d.y, 0.), d.z));
      float s = dot(d, uSun);
      c += uSunCol * uClear * (smoothstep(.99935, .9996, s) * 26. * (1. - uNight * .85) + smoothstep(.99915, .9993,
          s) * 2.6 * uNight);
      if (uNight > .05 && d.y > 0.) {
        vec2 q = d.xz / (d.y + .35) * 70.;
        vec2 i = floor(q);
        float h = hash(i);
        vec2 f = fract(q) - .5 - (vec2(hash(i + 3.), hash(i + 7.)) - .5) * .7;
        float st = step(.93, h) * smoothstep(.09, .0, length(f)) * (.5 + .5 * sin(uTime * (1. + h * 3.) + h * 50.));
        c += vec3(.75, .85, 1.) * st * uNight * uClear * smoothstep(0., .25, d.y) * .9;
      }
      vec2 q = d.xz / (abs(d.y) + .12) * .055 + uDrift * .0016;
      float n = texture(tNoise, q).r * .62 + texture(tNoise, q * 2.7).g * .38;
      float cl = smoothstep(.56 - (1. - uClear) * .35, .82, n) * smoothstep(.0, .16, d.y);
      c = mix(c, uSkyH * .85 + uSunCol * .22 * (.4 + pow(max(s, 0.), 4.)), cl * .75);
      gl_FragColor = vec4(c, 1.);
    }
  `;

  /* ---------- volumetric clouds, mist and rain shafts ---------- */
  const CLOUD_F = /* glsl */ `
    precision highp sampler3D;
    uniform sampler3D tVol;
    uniform sampler2D tDepth, tMost;
    uniform mat4 uInv;
    uniform float uFlash;
    uniform vec3 uFlashAt;
    uniform vec4 uSpout;
    const float Y0 = 23.5, TOP = 13.;
    // the most cloud, rain and mist near the path between two places: where there is none, the walk along it is left out
    vec4 most(vec2 a, vec2 b, int n) {
      vec4 m = vec4(0.);
      for (int i = 0; i < n; i++) m = max(m, textureLod(tMost, (mix(a, b, (float(i) + .5) / float(n)) * .5 + .5) / ${A}., 0.));
      return m;
    }
    float cover(vec2 p, out vec4 a) {
      a = airAt(p);
      vec2 e = max(max(-p, p - SIZE + 1.), 0.);
      return a.r * 1.8 * exp(-dot(e, e) * .0012);
    }
    float dens(vec3 p, bool wisps) {
      vec4 a;
      float c = cover(p.xz, a);
      if (c < .05) return 0.;
      float h = (p.y - Y0) / (3.2 + 8.5 * min(c, 1.15));
      if (h < 0. || h > 1.) return 0.;
      vec3 q = p * vec3(.023, .034, .023) + vec3(uDrift.x, 0., uDrift.y) * .021;
      float s = textureLod(tVol, q, 0.).r;
      float prof = smoothstep(0., .1, h) * (1. - smoothstep(.35, 1., h));
      float d = min(c * 1.15, 1.25) * prof - (1. - s) * .82 + .1 * c;
      if (d <= 0.) return 0.;
      if (!wisps) return clamp(d * 1.7, 0., 1.);
      float e = textureLod(tVol, q * 3.7 + vec3(0., uTime * .004, 0.), 0.).g;
      d -= (1. - e) * .2 * (1. - min(d * 1.6, 1.));
      return clamp(d * 2.1, 0., 1.);
    }
    float lens(vec3 p) {
      vec3 ax = uLens.xyz - uCam;
      float L = length(ax);
      ax /= L;
      float t = dot(p - uCam, ax);
      if (t < 0. || t > L) return 1.;
      float r = uLens.w * (.35 + .65 * t / L);
      return smoothstep(r * .2, r * 1.3, length(p - uCam - ax * t));
    }
    float phase(float m) { return mix(.25 + .75 * pow(m * .5 + .5, 2.), pow(max(m, 0.), 14.) * 2.4, .35) ; }
    void main() {
      vec4 f = uInv * vec4(vUv * 2. - 1., 1., 1.);
      vec3 rd = normalize(f.xyz / f.w - uCam);
      vec4 q = uInv * vec4(vUv * 2. - 1., textureLod(tDepth, vUv, 0.).r * 2. - 1., 1.);
      float far = min(distance(q.xyz / q.w, uCam), 900.);
      float dith = ign(gl_FragCoord.xy);
      vec3 L = vec3(0.);
      float tr = 1.;
      // clouds
      float a = (Y0 - uCam.y) / rd.y, b = (Y0 + TOP - uCam.y) / rd.y, t0 = max(min(a, b), 0.), t1 = min(max(a, b), far);
      if (uCam.y > Y0 && uCam.y < Y0 + TOP) t0 = 0.;
      t1 = min(t1, t0 + 170.);
      if (t1 > t0 && most(uCam.xz + rd.xz * t0, uCam.xz + rd.xz * t1, 6).r > .027) {
        float st = (t1 - t0) / float(STEPS), mu = dot(rd, uSun), ph = phase(mu);
        st = max(st, .45 + t0 * .004);
        float t = t0 + st * dith;
        vec3 sun = uSunCol * (1. + .15 * uNight), amb = uAmb * 1.05;
        for (int i = 0; i < STEPS; i++) {
          if (t > t1 || tr < .03) break;
          vec3 p = uCam + rd * t;
          float d = dens(p, true);
          if (d > .004) {
            d *= mix(.1, 1., lens(p));
            float od = 0.;
            for (int k = 1; k < 4; k++) od += dens(p + uSun * float(k * k) * .62, false) * float(k) * .8;
            float lt = exp(-od * 1.15) * .85 + exp(-od * .22) * .2;
            float hh = clamp((p.y - Y0) / 9., 0., 1.);
            vec4 ar = airAt(p.xz);
            vec3 am = amb * (.38 + .75 * hh) * (1. - ar.g * .4);
            vec3 e = sun * lt * ph * 1.9 + am;
            vec3 fd = p - uFlashAt;
            e += vec3(.7, .8, 1.) * uFlash * 2.6 * exp(-dot(fd, fd) * .006);
            float ex = d * 1.15, s = exp(-ex * st);
            L += e * (1. - s) * tr;
            tr *= s;
          }
          t += st;
        }
        if (tr < .995) {
          vec3 mid = uCam + rd * mix(t0, t1, .4);
          float l = distance(mid, uCam), fg = 1. - exp(-pow(l * uFog, 1.35) * .5);
          L = mix(L, skyCol(vec3(rd.x, .1, rd.z)) * (1. - tr), fg);
        }
      }
      // rain hanging under them
      float ya = (Y0 - uCam.y) / rd.y, s0 = rd.y < 0. ? max(ya, 0.) : 0., s1 = rd.y < 0. ? far : min(far, max(ya, 0.));
      s1 = min(s1, s0 + 90.);
      if (s1 > s0 && most(uCam.xz + rd.xz * s0, uCam.xz + rd.xz * s1, 3).g > .019) {
        float st = (s1 - s0) / 7.;
        for (int i = 0; i < 7; i++) {
          vec3 p = uCam + rd * (s0 + st * (float(i) + dith));
          if (p.y > Y0) continue;
          vec4 ar = airAt(p.xz);
          if (ar.g < .02) continue;
          vec2 e = max(max(-p.xz, p.xz - SIZE), 0.);
          float n = textureLod(tNoise, vec2(dot(p.xz, vec2(.09, .07)), p.y * .018 + uTime * .16), 1.).r;
          float d = ar.g * (.35 + n) * .034 * exp(-dot(e, e) * .01) * mix(.42, 1., lens(p)), s = exp(-d * st);
          L += (uAmb * .8 + uSunCol * .16) * (1. - s) * tr;
          tr *= s;
        }
      }
      // fog lying on the sea
      float ma = (uSea + 4.2 - uCam.y) / rd.y;
      if (rd.y < -.01 || uCam.y < uSea + 4.2) {
        float m0 = uCam.y < uSea + 4.2 ? 0. : ma, m1 = min(far, m0 + 60.), st = (m1 - m0) / 8.;
        if (m1 > m0 && most(uCam.xz + rd.xz * m0, uCam.xz + rd.xz * m1, 2).b > .019) for (int i = 0; i < 8; i++) {
          vec3 p = uCam + rd * (m0 + st * (float(i) + dith));
          float hh = (p.y - uSea) / 4.2;
          if (hh > 1.) continue;
          float m = airAt(p.xz).b;
          if (m < .02) continue;
          float n = textureLod(tVol, p * vec3(.03, .05, .03) + vec3(uTime * .006, 0., uTime * .004), 0.).r;
          float d = max(0., m * 1.25 - (1. - n) * .55) * (1. - hh * hh) * .34, s = exp(-d * st);
          L += (uAmb * 1.15 + uSunCol * .3) * (1. - s) * tr;
          tr *= s;
        }
      }
      // a waterspout, when there is one
      if (uSpout.w > 0.) {
        vec2 o = uCam.xz - uSpout.xz, dd = rd.xz;
        float A2 = dot(dd, dd), B = dot(o, dd), t = -B / A2;
        if (t > 0. && t < far) {
          vec3 p = uCam + rd * t;
          float hh = clamp((p.y - uSea) / (Y0 - uSea), 0., 1.2);
          vec2 sw = vec2(sin(hh * 5. + uTime * 1.3), cos(hh * 4. + uTime)) * hh * 1.6;
          float rr = length(p.xz - uSpout.xz - sw), w = mix(.55, 3.2, hh * hh) + smoothstep(.12, 0., hh) * 1.8;
          float sp = textureLod(tNoise, vec2(atan(p.z - uSpout.z, p.x - uSpout.x) * .32 + uTime * .9 - hh * 1.4, hh * .7 -
              uTime * .4), 1.).r;
          float d = smoothstep(w, w * .35, rr) * (.45 + sp * .9) * uSpout.w * step(p.y, Y0 + 1.) * step(uSea - .5, p.y);
          L += (uAmb * .8 + uSunCol * .3) * d * tr;
          tr *= 1. - clamp(d, 0., .92);
        }
      }
      gl_FragColor = vec4(L, tr);
    }
  `;

  const RAIN_V = /* glsl */ `
    attribute vec3 slot;
    uniform vec4 uField;
    varying float vA;
    varying vec2 vUv;
    varying float vSn;
    varying vec3 vW;
    void main() {
      float S = uField.z;
      vec2 b = slot.xy * S, o = uField.xy, p = b + floor((o - b) / S + .5) * S;
      vec4 a = airAt(p);
      float sn = smoothstep(1.5, -1., a.a * 63.75 - 24.);
      vSn = sn;
      float gr = max(land(p).x, waterAt(p)), r = hash(slot.xy * 91.7);
      float sp = mix(1.5, .16, sn), t = fract(slot.z + uTime * sp * (.8 + r * .4));
      float y = mix(24., gr, t);
      vA = smoothstep(.015, .5, a.g - r * .22) * smoothstep(1., .75, distance(p, o) / S * 2.);
      if (vA < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
      vec2 wd = (textureLod(tWind, cell(p), 0.).xy - .502) * 2.65;
      vec3 fall = normalize(vec3(wd.x * .5, -1., wd.y * .5));
      vec3 c = vec3(p.x, y, p.y);
      c.xz += (t - 1.) * -wd * 9. + sn * vec2(sin(uTime * 1.3 + r * 20.), cos(uTime * 1.1 + r * 30.)) * .5;
      vec3 v = normalize(c - uCam), s = normalize(cross(fall, v));
      float ds = distance(c, uCam), w = mix(.011, .035, sn) * max(1., ds * .05);
      vec3 up = mix(-fall, normalize(cross(v, s)), sn);
      vec3 q = c + s * position.x * w + up * position.y * mix(.85, w, sn);
      vUv = position.xy;
      vW = q;
      gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
    }
  `;
  const RAIN_F = /* glsl */ `
    varying float vA;
    varying vec2 vUv;
    varying float vSn;
    varying vec3 vW;
    uniform sampler2D tDepth;
    uniform vec2 uRes;
    void main() {
      if (texture(tDepth, gl_FragCoord.xy / uRes).r < gl_FragCoord.z) discard;
      float a = mix((1. - abs(vUv.x)) * (.5 + .5 * vUv.y) * .34, smoothstep(1., .3, length(vUv)) * .85, vSn);
      gl_FragColor = vec4((uAmb * 1.5 + uSunCol * .25 + .04), a * vA);
    }
  `;

  /* Colours for the hours. Each row: sun height, zenith, horizon, sun colour, sky light, bounce, fog. */
  const HOURS = [
    [-0.35, [0.022, 0.046, 0.12], [0.066, 0.11, 0.21], [0.46, 0.62, 0.98], [0.145, 0.21, 0.37], [0.06, 0.078, 0.13]],
    [-0.12, [0.045, 0.08, 0.2], [0.24, 0.2, 0.28], [0.2, 0.25, 0.4], [0.17, 0.2, 0.34], [0.075, 0.075, 0.11]],
    [0.02, [0.12, 0.2, 0.42], [1.05, 0.5, 0.27], [2.1, 0.8, 0.28], [0.34, 0.33, 0.45], [0.19, 0.145, 0.12]],
    [0.16, [0.14, 0.29, 0.6], [0.92, 0.68, 0.47], [2.9, 1.85, 1], [0.37, 0.42, 0.52], [0.22, 0.175, 0.12]],
    [0.42, [0.1, 0.29, 0.68], [0.55, 0.73, 0.9], [3.1, 2.65, 2.05], [0.36, 0.47, 0.6], [0.23, 0.2, 0.14]],
    [1, [0.075, 0.26, 0.68], [0.5, 0.72, 0.92], [3.25, 2.95, 2.45], [0.38, 0.51, 0.66], [0.25, 0.22, 0.16]],
  ];

  class Sky {
    constructor(gfx, scene, over) {
      this.gfx = gfx;
      const dome = new T.Mesh(
        new T.SphereGeometry(1900, 40, 24),
        new T.ShaderMaterial({
          uniforms: { ...U, uAur: u(0) },
          vertexShader: /* glsl */ `
            varying vec3 vD;
            uniform vec3 uCam;
            void main() {
              vD = position;
              gl_Position = (projectionMatrix * viewMatrix * vec4(position + uCam, 1.)).xyww;
            }
          `,
          fragmentShader: TB.gl.LIB + DOME_F,
          side: T.BackSide,
          depthWrite: false,
        }),
      );
      dome.frustumCulled = false;
      dome.renderOrder = 50;
      scene.add(dome);
      this.vol = u(TB.gl.cloudNoise());
      this.most = u(TB.gl.tex(new Uint8Array(MOST * MOST * 4), MOST, MOST, { near: 1, clamp: 1 }));
      this.flash = u(0);
      this.flashAt = u(new T.Vector3());
      this.spout = u(new T.Vector4());
      this.inv = u(new T.Matrix4());
      this.cloudM = {};
      for (const [k, s] of [
        ['low', 14],
        ['med', 22],
        ['high', 34],
      ])
        this.cloudM[k] = screenMat(
          CLOUD_F,
          {
            tVol: this.vol,
            tDepth: gfx.waterU.tDepth,
            tMost: this.most,
            uInv: this.inv,
            uFlash: this.flash,
            uFlashAt: this.flashAt,
            uSpout: this.spout,
          },
          { defines: { STEPS: s } },
        );
      const G = new T.InstancedBufferGeometry();
      G.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
      G.setIndex([0, 1, 2, 0, 2, 3]);
      const R = rng(9),
        s = new Float32Array(9000 * 3).map(() => R());
      G.setAttribute('slot', new T.InstancedBufferAttribute(s, 3));
      G.instanceCount = 5000;
      this.rainU = u(new T.Vector4(0, 0, 60, 0));
      this.rain = new T.Mesh(
        G,
        mat({
          vert: RAIN_V,
          frag: RAIN_F,
          uniforms: { uField: this.rainU, tDepth: gfx.waterU.tDepth, uRes: gfx.waterU.uRes },
          depth: false,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          side: T.DoubleSide,
        }),
      );
      this.rain.frustumCulled = false;
      this.rain.renderOrder = 8;
      over.add(this.rain);
      this.bolts = [];
      this.over = over;
      this.boltM = () =>
        mat({
          vert: /* glsl */ `
            varying vec2 vQ;
            attribute vec2 q;
            void main() { vQ = q; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }
          `,
          frag: /* glsl */ `
            varying vec2 vQ;
            uniform float uA;
            void main() {
              float a = pow(1. - abs(vQ.x), 2.);
              gl_FragColor = vec4(mix(vec3(.5, .65, 1.5), vec3(4.), a) * a * uA, 1.);
            }
          `,
          uniforms: { uA: u(1) },
          depth: false,
          transparent: true,
          blending: T.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
          side: T.DoubleSide,
        });
      this.beamM = mat({
        vert: /* glsl */ `
          varying vec2 vQ;
          varying vec3 vW;
          void main() {
            vQ = uv;
            vW = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }
        `,
        frag: /* glsl */ `
          varying vec2 vQ;
          varying vec3 vW;
          uniform float uA;
          void main() {
            float e = pow(sin(vQ.x * 3.14159), 2.2), n = texture(tNoise, vec2(vQ.x * .35 + uTime * .012, vQ.y * .05 -
                uTime * .01)).r;
            gl_FragColor = vec4(vec3(1.7, 1.45, .95) * e * (.18 + n * .5) * smoothstep(1., .55, vQ.y) * uA, 1.);
          }
        `,
        uniforms: { uA: u(0) },
        depth: false,
        transparent: true,
        blending: T.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: T.DoubleSide,
      });
      this.beam = new T.Group();
      for (let k = 0; k < 5; k++) {
        const q = new T.PlaneGeometry(1, 1, 1, 6);
        q.translate(0, 0.5, 0);
        const m = new T.Mesh(q, this.beamM);
        m.frustumCulled = false;
        m.renderOrder = 9;
        m.userData.k = k;
        this.beam.add(m);
      }
      this.beam.visible = false;
      over.add(this.beam);
      this.beamT = 0;
      // one that never strikes, so that the shader is already there when the first one does
      this.spare = this.boltMesh([0, 0, 0], [0, 0], [0, 0, 0]);
      this.spare.visible = false;
      over.add(this.spare);
      this.arcs(over);
      this.wave = 0;
      this.gloom = 0;
      this.col = HOURS.map(h => h.slice(1).map(c => new T.Color(...c)));
    }
    arcs(over) {
      // rainbow and northern lights: thin additive surfaces
      const add = (geo, frag) => {
        const m = new T.Mesh(
          geo,
          mat({
            vert: /* glsl */ `
              varying vec2 vQ;
              varying vec3 vW;
              void main() {
                vQ = uv;
                vec4 w = modelMatrix * vec4(position, 1.);
                vW = w.xyz;
                gl_Position = projectionMatrix * viewMatrix * w;
              }
            `,
            frag:
              /* glsl */ `
                varying vec2 vQ;
                varying vec3 vW;
                uniform float uA;
                uniform sampler2D tDepth;
                uniform vec2 uRes;
                void main() {
                  if (texture(tDepth, gl_FragCoord.xy / uRes).r < gl_FragCoord.z) discard;
              ` +
              frag +
              ' }',
            uniforms: { uA: u(0), tDepth: this.gfx.waterU.tDepth, uRes: this.gfx.waterU.uRes },
            depth: false,
            transparent: true,
            blending: T.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
            side: T.DoubleSide,
          }),
        );
        m.frustumCulled = false;
        m.visible = false;
        m.renderOrder = 7;
        over.add(m);
        return m;
      };
      const ring = new T.RingGeometry(24, 29, 80, 1, 0, Math.PI),
        q = ring.attributes.uv,
        p = ring.attributes.position;
      for (let i = 0; i < q.count; i++)
        q.setXY(i, Math.atan2(p.getY(i), p.getX(i)) / Math.PI, (Math.hypot(p.getX(i), p.getY(i)) - 24) / 5);
      this.bow = add(
        ring,
        /* glsl */ `
          float h = vQ.y;
          vec3 c = clamp(vec3(smoothstep(.45, .95, h) + smoothstep(.2, 0., h) * .5, 1. - abs(h - .5) * 2.6, smoothstep(.62, .2,
              h)), 0., 1.);
          gl_FragColor = vec4(c * smoothstep(0., .12, h) * smoothstep(1., .85, h) * smoothstep(0., .15, vQ.x) * smoothstep(1.,
              .85, vQ.x) * .3 * uA, 1.);
        `,
      );
      const cur = new T.PlaneGeometry(260, 34, 120, 1),
        a = cur.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i);
        a.setZ(i, Math.sin(x * 0.035) * 22 + Math.sin(x * 0.09 + 1) * 8);
      }
      this.aur = add(
        cur,
        /* glsl */ `
          float n = texture(tNoise, vec2(vQ.x * 1.1 + uTime * .006, uTime * .004)).r, r = texture(tNoise, vec2(vQ.x * 7. +
              uTime * .01, .3)).g;
          float h = vQ.y;
          vec3 c = mix(vec3(.08, 1., .45), vec3(.5, .15, .9), smoothstep(.25, .95, h));
          gl_FragColor = vec4(c * smoothstep(0., .08, h) * pow(1. - h, 1.6) * smoothstep(.35, .75, n) * (.45 + r) * 1.5 * uA, 1.);
        `,
      );
      this.aur.position.set(N / 2, 46, 40);
    }
    /* Sun, moon and air for this moment. day: 0 is midnight. */
    light(day, cloudy, ash, dt) {
      const a = (day - 0.25) * TAU,
        h = Math.sin(a),
        az = 0.75,
        sun = U.uSun.value;
      let y = h,
        night = smooth(0.06, -0.16, h);
      const elev = Math.max(night > 0.5 ? 0.55 : 0.13, Math.abs(h) * 0.8 + 0.08),
        dirA = night > 0.5 ? a + Math.PI : a;
      const c = Math.cos(dirA);
      sun
        .set(c * Math.cos(az) * 0.9 - 0.25, 0, c * Math.sin(az) * 0.5 + 0.62)
        .normalize()
        .multiplyScalar(Math.sqrt(1 - Math.min(0.92, elev) ** 2));
      sun.y = Math.min(0.92, elev);
      sun.normalize();
      let i = 0;
      while (i < HOURS.length - 2 && HOURS[i + 1][0] < y) i++;
      const k = clamp((y - HOURS[i][0]) / (HOURS[i + 1][0] - HOURS[i][0]), 0, 1),
        P = this.col[i],
        Q = this.col[i + 1];
      this.gloom += (cloudy - this.gloom) * Math.min(1, dt * 0.8);
      const G = clamp(this.gloom * 1.1 + ash * 0.5, 0, 0.85),
        grey = (c, v) => {
          const l = (c.r + c.g + c.b) / 3;
          c.r += (l * v - c.r) * G;
          c.g += (l * v * 1.02 - c.g) * G;
          c.b += (l * v * 1.08 - c.b) * G;
        };
      const swap = clamp(1 - Math.abs(night - 0.5) * 2.2, 0, 1); // the light dips while the sun hands over to the moon
      U.uSkyZ.value.lerpColors(P[0], Q[0], k);
      U.uSkyH.value.lerpColors(P[1], Q[1], k);
      U.uSunCol.value.lerpColors(P[2], Q[2], k).multiplyScalar(1 - swap * 0.9);
      U.uAmb.value.lerpColors(P[3], Q[3], k);
      U.uAmbG.value.lerpColors(P[4], Q[4], k);
      grey(U.uSkyZ.value, 0.8);
      grey(U.uSkyH.value, 0.72);
      grey(U.uAmb.value, 0.9);
      U.uSunCol.value.multiplyScalar((1 - G * (0.72 - 0.27 * night)) * (1 + 0.3 * night));
      U.uAmb.value.multiplyScalar(1 + 0.28 * night);
      if (ash > 0) {
        U.uSkyH.value.lerp(new T.Color(0.3, 0.17, 0.11), ash * 0.5);
        U.uSunCol.value.multiply(new T.Color(1, 1 - ash * 0.25, 1 - ash * 0.45));
      }
      const fl = this.flash.value;
      if (fl > 0) {
        U.uAmb.value.r += fl * 0.5;
        U.uAmb.value.g += fl * 0.58;
        U.uAmb.value.b += fl * 0.75;
      }
      U.uNight.value = night;
      U.uClear.value = 1 - G * 0.9;
      U.uFog.value = 0.0021 + G * 0.0016 + ash * 0.0016 + night * 0.0004;
      U.uAsh.value = ash;
      U.uFlick.value = 0.85 + 0.1 * Math.sin(U.uTime.value * 9.1) + 0.07 * Math.sin(U.uTime.value * 14.7 + 1);
    }
    bolt(x, y, z) {
      const R = Math.random,
        P = [],
        Q = [],
        I = [],
        cam = U.uCam.value,
        line = (a, b, w, n, jig) => {
          let p = a.clone(),
            q;
          const d = b.clone().sub(a),
            side = new T.Vector3().crossVectors(d, a.clone().sub(cam)).normalize(),
            out = [];
          for (let k = 0; k <= n; k++) {
            q = a.clone().addScaledVector(d, k / n);
            if (k && k < n) {
              q.x += (R() - 0.5) * jig;
              q.z += (R() - 0.5) * jig;
              q.y += (R() - 0.5) * jig * 0.4;
            }
            out.push(q);
            const i = P.length / 3;
            P.push(q.x - side.x * w, q.y - side.y * w, q.z - side.z * w, q.x + side.x * w, q.y + side.y * w, q.z + side.z * w);
            Q.push(-1, k / n, 1, k / n);
            if (k) I.push(i - 2, i - 1, i, i - 1, i + 1, i);
          }
          return out;
        };
      const top = new T.Vector3(x + (R() - 0.5) * 7, 27, z + (R() - 0.5) * 7),
        end = new T.Vector3(x, y, z),
        w = 0.1 + top.distanceTo(cam) * 0.0016,
        main = line(top, end, w, 13, 2.6);
      for (let k = 2; k < 11; k += 1 + ((R() * 3) | 0)) {
        const s = main[k],
          e = s.clone().add(new T.Vector3((R() - 0.5) * 11, -3 - R() * 6, (R() - 0.5) * 11));
        line(s, e, w * 0.45, 5, 1.6);
      }
      const m = this.boltMesh(P, Q, I);
      this.over.add(m);
      this.bolts.push({ m, t: 0 });
      this.flash.value = 1;
      this.flashAt.value.set(x, 27, z);
    }
    boltMesh(P, Q, I) {
      const G = new T.BufferGeometry();
      G.setAttribute('position', new T.Float32BufferAttribute(P, 3));
      G.setAttribute('q', new T.Float32BufferAttribute(Q, 2));
      G.setIndex(I);
      const m = new T.Mesh(G, this.boltM());
      m.frustumCulled = false;
      m.renderOrder = 9;
      return m;
    }
    /* Does rain or snow fall anywhere within r cells of here? */
    wetNear(d, { x, z }, r) {
      if (!d || !d.length) return false;
      const at = v => [clamp((v / 2 - r) | 0, 0, A - 1), clamp((v / 2 + r) | 0, 0, A - 1)],
        [x0, x1] = at(x),
        [z0, z1] = at(z);
      for (let k = z0; k <= z1; k++) for (let i = x0; i <= x1; i++) if (d[(k * A + i) * 4 + 1] > 3) return true;
      return false;
    }
    shaft(x, y, z) {
      this.beamT = 5.2;
      this.beam.position.set(x, y - 0.3, z);
      this.beam.visible = true;
    }
    bowAt(x, z) {
      this.bowT = 14;
      this.bow.position.set(x, -4, z);
    }
    /* How much cloud, rain and mist there is at most in and around each block of air, between the last state and this one. */
    setAir(air) {
      const D = this.most.value.image.data,
        was = this.near || new Uint8Array(D.length),
        now = new Uint8Array(D.length),
        n = A / MOST;
      for (let z = 0, i = 0; z < A; z++)
        for (let x = 0; x < A; x++, i += 4) {
          const o = (((z / n) | 0) * MOST + ((x / n) | 0)) * 4;
          for (let k = 0; k < 3; k++) if (air[i + k] > now[o + k]) now[o + k] = air[i + k];
        }
      for (let z = 0; z < MOST; z++)
        for (let x = 0; x < MOST; x++)
          for (let k = 0; k < 3; k++) {
            let m = 0;
            for (let j = Math.max(0, z - 1); j <= Math.min(MOST - 1, z + 1); j++)
              for (let i = Math.max(0, x - 1); i <= Math.min(MOST - 1, x + 1); i++) {
                const o = (j * MOST + i) * 4 + k;
                m = Math.max(m, now[o], was[o]);
              }
            D[(z * MOST + x) * 4 + k] = m;
          }
      this.near = now;
      this.most.value.needsUpdate = true;
    }
    frame(dt, m, focus, dist, cam, spout, aur) {
      this.inv.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
      this.flash.value = Math.max(0, this.flash.value - dt * (this.flash.value > 0.5 ? 3 : 1.6));
      const R = clamp(dist * 1.5, 34, 90);
      this.rainU.value.set(focus.x, focus.z, R, 0);
      this.rain.visible = this.wetNear(m.air, focus, R / 4 + 2);
      for (let k = this.bolts.length - 1; k >= 0; k--) {
        const b = this.bolts[k];
        b.t += dt;
        b.m.material.uniforms.uA.value = b.t < 0.07 ? 1 : b.t < 0.12 ? 0.35 : b.t < 0.2 ? 1 : Math.max(0, 1 - (b.t - 0.2) * 3);
        if (b.t > 0.55) {
          this.over.remove(b.m);
          b.m.geometry.dispose();
          b.m.material.dispose();
          this.bolts.splice(k, 1);
        }
      }
      if (this.beamT > 0) {
        this.beamT -= dt;
        const e = clamp(Math.min((5.2 - this.beamT) * 1.6, this.beamT * 0.7), 0, 1);
        this.beamM.uniforms.uA.value = e * (0.55 + U.uNight.value * 0.5);
        const yaw = Math.atan2(cam.position.x - this.beam.position.x, cam.position.z - this.beam.position.z);
        this.beam.children.forEach((q, k) => {
          q.rotation.y = yaw;
          q.position.x = Math.sin(k * 2.4 + U.uTime.value * 0.2) * 0.8;
          q.scale.set(4.6 - k * 0.7, 34, 1);
        });
        if (this.beamT <= 0) this.beam.visible = false;
      }
      if (this.bowT > 0) {
        this.bowT -= dt;
        this.bow.visible = this.bowT > 0;
        this.bow.material.uniforms.uA.value = clamp(Math.min(this.bowT * 0.4, (14 - this.bowT) * 0.5), 0, 1);
        this.bow.rotation.y = Math.atan2(U.uSun.value.x, U.uSun.value.z);
      }
      const ta = aur > 0 ? U.uNight.value : 0,
        au = this.aur.material.uniforms.uA;
      au.value += (ta - au.value) * Math.min(1, dt * 0.7);
      this.aur.visible = au.value > 0.01;
      const sp = this.spout.value;
      if (spout) sp.set(spout[0], 0, spout[1], Math.min(1, sp.w + dt));
      else sp.w = Math.max(0, sp.w - dt);
    }
  }
  TB.Sky = Sky;
})(window);
