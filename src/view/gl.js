/* Tidebound view: shared shader code, procedural textures, and a small mesh builder. No image or model files are loaded. */
(function (g) {
  'use strict';
  const TB = g.TB,
    T = g.THREE,
    { N, A, clamp, smooth } = TB,
    TAU = Math.PI * 2;

  /* ---------- uniforms every material shares ---------- */
  const u = v => ({ value: v }),
    C3 = (r, g, b) => new T.Color(r, g, b);
  const U = {
    uTime: u(0),
    uCam: u(new T.Vector3()),
    uSun: u(new T.Vector3(0.4, 0.8, 0.3)),
    uSunCol: u(C3(1, 1, 1)),
    uSkyZ: u(C3(0.2, 0.4, 0.8)),
    uSkyH: u(C3(0.6, 0.75, 0.9)),
    uAmb: u(C3(0.4, 0.5, 0.6)),
    uAmbG: u(C3(0.2, 0.18, 0.14)),
    uGlowCol: u(C3(1, 0.5, 0.2)),
    uFog: u(0.0022),
    uNight: u(0),
    uClear: u(1),
    uSeason: u(0),
    uSea: u(0),
    uWind: u(new T.Vector2(0.2, 0)),
    uDrift: u(new T.Vector2()),
    uGust: u(0.2),
    uFlick: u(1),
    uAsh: u(0),
    uLine: u(3.6),
    uLineOn: u(0),
    uLens: u(new T.Vector4(0, 0, 0, 0)),
    uPeer: u(new T.Vector4(0, 0, 0, 0)),
    tLand: u(null),
    tG1: u(null),
    tG2: u(null),
    tG3: u(null),
    tAir: u(null),
    tWind: u(null),
    tWat: u(null),
    tFlow: u(null),
    tNoise: u(null),
    tRip: u(null),
    tGlow: u(null),
    tShadow: u(null),
    uShadowM: u(new T.Matrix4()),
    uShTexel: u(1 / 2048),
    uShOn: u(1),
  };

  /* ---------- shader library ---------- */
  const LIB = /* glsl */ `
    precision highp float;
    precision highp sampler2D;
    precision highp sampler2DShadow;
    uniform float uTime, uFog, uNight, uClear, uSeason, uSea, uGust, uFlick, uAsh, uShTexel, uShOn, uLine, uLineOn;
    uniform vec3 uCam, uSun, uSunCol, uSkyZ, uSkyH, uAmb, uAmbG, uGlowCol;
    uniform vec2 uWind, uDrift;
    uniform vec4 uLens, uPeer;
    uniform sampler2D tLand, tG1, tG2, tG3, tAir, tWind, tWat, tFlow, tNoise, tRip, tGlow;
    uniform sampler2DShadow tShadow;
    uniform mat4 uShadowM;
    #define SIZE ${N}.
    vec2 cell(vec2 p) { return (p + .5) / SIZE; }
    vec4 land(vec2 p) { return textureLod(tLand, cell(p), 0.); }
    // height, normal.x, normal.z, openness to the sky
    vec3 landN(vec4 l) { return normalize(vec3(l.y, 1., l.z)); }
    // cloud, rain, mist, temperature
    vec4 airAt(vec2 p) { return textureLod(tAir, (p * .5 + .5) / ${A}., 0.); }
    float tempAt(vec2 p) { return airAt(p).a * 63.75 - 24.; }
    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    // how high the water stands, its slope along x and z, and how sharply it bends
    vec4 water(vec2 p) { return textureLod(tWat, cell(clamp(p, 0., SIZE - 1.)), 0.); }
    float waterAt(vec2 p) { return water(p).r; }
    vec3 skyCol(vec3 d) {
      float h = max(d.y, 0.), s = max(dot(d, uSun), 0.);
      vec3 c = mix(uSkyH, uSkyZ, 1. - exp(-h * 3.4));
      float low = exp(-h * 5.);
      c += uSunCol * uClear * (pow(s, 5.) * .07 * (.35 + low) + pow(s, 48.) * .16);
      return c;
    }
    float cloudShade(vec3 w) {
      vec2 p = w.xz + uSun.xz / max(uSun.y, .3) * max(0., 27. - w.y);
      float n = textureLod(tNoise, p * .014 + uDrift * .01, 0.).r;
      float c = airAt(p).r * 1.8;
      return 1. - .68 * smoothstep(.16, .8, c + (n - .5) * .35 * step(.05, c));
    }
    vec3 shadowPos(vec3 w, vec3 n) { return (uShadowM * vec4(w + n * .06, 1.)).xyz - vec3(0., 0., .0009); }
    // the gradients are given (as nothing) so that every driver may really skip this when it isn't needed
    float shadowTap(vec2 p, float z) { return textureGrad(tShadow, vec3(p, z), vec2(0.), vec2(0.)); }
    float shadowIn(vec2 p, float s) {
      vec2 e = smoothstep(vec2(.5), vec2(.42), abs(p - .5));
      return mix(1., s, e.x * e.y);
    }
    mat2 shadowTurn(float seed) {
      float a = seed * 6.283, r = uShTexel * 1.7, c = cos(a) * r, s = sin(a) * r;
      return mat2(c, s, -s, c);
    }
    float shadowAt(vec3 w, vec3 n, float seed) {
      vec3 q = shadowPos(w, n);
      if (uShOn < .5 || q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. || q.z > 1.) return 1.;
      mat2 m = shadowTurn(seed);
      float s = shadowTap(q.xy + m * vec2(.2, .1), q.z) + shadowTap(q.xy + m * vec2(-.75, .55), q.z) + shadowTap(q.xy + m * vec2(.65,
          .85), q.z) + shadowTap(q.xy + m * vec2(-.35, -.95), q.z) + shadowTap(q.xy + m * vec2(.95, -.5), q.z);
      return shadowIn(q.xy, s * .2);
    }
    // the same with fewer looks, for leaves and other rough things
    float shadowSoft(vec3 q, float seed) {
      if (uShOn < .5 || q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. || q.z > 1.) return 1.;
      mat2 m = shadowTurn(seed);
      return shadowIn(q.xy, (shadowTap(q.xy + m * vec2(.55, .3), q.z) + shadowTap(q.xy - m * vec2(.55, .3), q.z)) * .5);
    }
    vec3 ambient(vec3 n) { return mix(uAmbG, uAmb, n.y * .5 + .5); }
    vec3 glowAt(vec3 w) {
      float gl = textureLod(tGlow, cell(w.xz), 0.).r;
      return uGlowCol * gl * gl * uFlick * (.25 + uNight * 2.2);
    }
    vec3 lit(vec3 alb, vec3 n, vec3 w, float ao, float seed) {
      float nl = dot(n, uSun), sh = nl > 0. ? shadowAt(w, n, seed) * cloudShade(w) : 0.;
      return alb * (uSunCol * max(nl, 0.) * sh + ambient(n) * ao + glowAt(w) * (.6 + .4 * n.y));
    }
    // everything the sea will take, washed red
    float lineAt(vec3 w) {
      if (uLineOn < .01 || w.y > uLine || w.y < uSea - .15) return 0.;
      return uLineOn * (.56 + .1 * sin((w.y - uTime * .22) * 7.));
    }
    vec3 lined(vec3 c, vec3 w) { return mix(c, vec3(1., .13, .06) * (dot(c, vec3(.3, .5, .2)) * 1.5 + .03), lineAt(w)); }
    vec4 fogAt(vec3 w) {
      vec3 v = w - uCam;
      float l = length(v);
      vec3 d = v / l;
      return vec4(skyCol(vec3(d.x, abs(d.y) * .3 + .02, d.z)), 1. - exp(-pow(l * uFog, 1.35) * exp(-max(w.y, 0.) * .035)));
    }
    vec3 fogged(vec3 c, vec3 w) {
      vec4 f = fogAt(w);
      return mix(c, f.rgb, f.a);
    }
  `;

  /* A material made from two function bodies. `depth` variants write only depth, for the shadow map. */
  function mat({ vert, frag, uniforms = {}, defines = {}, depth, ...rest }) {
    const all = { ...U, ...uniforms },
      m = new T.ShaderMaterial({ uniforms: all, defines, vertexShader: LIB + vert, fragmentShader: LIB + frag, ...rest });
    if (depth !== false)
      m.userData.depth = new T.ShaderMaterial({
        uniforms: all,
        defines: { ...defines, DEPTH: 1 },
        vertexShader: LIB + vert,
        fragmentShader: typeof depth === 'string' ? LIB + depth : 'void main() { gl_FragColor = vec4(1.); }',
        side: rest.side ?? T.FrontSide,
      });
    return m;
  }
  function screenMat(frag, uniforms, extra = {}) {
    // a full-screen pass
    return new T.ShaderMaterial({
      uniforms: { ...U, ...uniforms },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: LIB + 'varying vec2 vUv;\n' + frag,
      depthTest: false,
      depthWrite: false,
      ...extra,
    });
  }

  const MIX = 'void main() { gl_FragColor = mix(texture(tA, vUv), texture(tB, vUv), uK); }';
  /* Two states of the world and a mix of them, worked out once a frame so that nothing else has to look at both. */
  class Blend {
    constructor(w, h, type, frag) {
      this.m = screenMat('uniform sampler2D tA, tB; uniform float uK;\n' + frag, { tA: u(null), tB: u(null), uK: u(0) });
      this.out = new T.WebGLRenderTarget(w, h, {
        type,
        format: T.RGBAFormat,
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: false,
      });
    }
    run(gfx, a, b, k) {
      const q = this.m.uniforms;
      q.tA.value = a;
      q.tB.value = b;
      q.uK.value = k;
      gfx.pass(this.m, this.out);
      return this.out.texture;
    }
  }

  /* ---------- procedural textures ---------- */
  function rng(s) {
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function tileNoise(R, P) {
    // value noise on a P-periodic lattice
    const L = new Float32Array(P * P);
    for (let i = 0; i < L.length; i++) L[i] = R();
    return (x, y) => {
      const X = Math.floor(x),
        Y = Math.floor(y),
        a = x - X,
        b = y - Y,
        u = a * a * (3 - 2 * a),
        v = b * b * (3 - 2 * b),
        i = ((X % P) + P) % P,
        j = ((Y % P) + P) % P,
        k = (i + 1) % P,
        l = (j + 1) % P;
      return (L[j * P + i] * (1 - u) + L[j * P + k] * u) * (1 - v) + (L[l * P + i] * (1 - u) + L[l * P + k] * u) * v;
    };
  }
  function noiseTexture() {
    // r: broad fbm, g: another, b: cells, a: grain. Tiles.
    const S = 512,
      R = rng(7),
      d = new Uint8Array(S * S * 4),
      oct = o => Array.from({ length: o }, (_, k) => tileNoise(R, 8 << k)),
      f1 = oct(6),
      f2 = oct(6),
      gr = tileNoise(R, 256),
      pts = [];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) pts.push([x + R(), y + R()]);
    const fb = (f, x, y) => {
      let s = 0,
        a = 0.5,
        n = 0;
      for (let k = 0; k < f.length; k++) {
        s += a * f[k](x * (8 << k), y * (8 << k));
        n += a;
        a *= 0.5;
      }
      return s / n;
    };
    for (let y = 0, o = 0; y < S; y++)
      for (let x = 0; x < S; x++, o += 4) {
        const X = x / S,
          Y = y / S,
          cx = X * 32,
          cy = Y * 32,
          ix = cx | 0,
          iy = cy | 0;
        let m = 9;
        for (let j = -1; j < 2; j++)
          for (let i = -1; i < 2; i++) {
            const q = pts[((iy + j + 32) % 32) * 32 + ((ix + i + 32) % 32)],
              dx = q[0] - ((ix + i + 32) % 32) + ix + i - cx,
              dy = q[1] - ((iy + j + 32) % 32) + iy + j - cy;
            m = Math.min(m, dx * dx + dy * dy);
          }
        d[o] = clamp((fb(f1, X, Y) - 0.5) * 1.9 + 0.5, 0, 1) * 255;
        d[o + 1] = clamp((fb(f2, X, Y) - 0.5) * 1.9 + 0.5, 0, 1) * 255;
        d[o + 2] = Math.min(1, Math.sqrt(m)) * 255;
        d[o + 3] = gr(X * 256, Y * 256) * 255;
      }
    return tex(d, S, S);
  }
  function rippleTexture() {
    // two independent wave normals packed as xy and zw
    const S = 256,
      R = rng(21),
      d = new Uint8Array(S * S * 4),
      H = [0, 1].map(() => {
        const h = new Float32Array(S * S),
          W = [];
        for (let k = 0; k < 34; k++) {
          const m = 2 + Math.floor(R() * R() * 26),
            a = R() * TAU;
          W.push([Math.round(Math.cos(a) * m), Math.round(Math.sin(a) * m), R() * TAU, 1 / (m + 1.5)]);
        }
        for (let y = 0; y < S; y++)
          for (let x = 0; x < S; x++) {
            let s = 0;
            for (const w of W) s += Math.sin(((w[0] * x + w[1] * y) / S) * TAU + w[2]) * w[3];
            h[y * S + x] = s;
          }
        return h;
      });
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++)
        for (let k = 0; k < 2; k++) {
          const h = H[k],
            o = (y * S + x) * 4 + k * 2;
          d[o] = clamp(128 + (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * 230, 0, 255);
          d[o + 1] = clamp(128 + (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * 230, 0, 255);
        }
    return tex(d, S, S);
  }
  function tex(d, w, h, o = {}) {
    const t = new T.DataTexture(d, w, h, o.format || T.RGBAFormat, o.type || T.UnsignedByteType);
    t.wrapS = t.wrapT = o.clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping;
    t.magFilter = o.near ? T.NearestFilter : T.LinearFilter;
    t.minFilter = o.near ? T.NearestFilter : o.flat ? T.LinearFilter : T.LinearMipmapLinearFilter;
    t.generateMipmaps = !o.near && !o.flat;
    t.anisotropy = o.aniso || 1;
    t.needsUpdate = true;
    return t;
  }
  function cloudNoise() {
    // tiling 3D noise: r = billowy shape, g = fine erosion
    const S = 48,
      R = rng(5),
      d = new Uint8Array(S * S * S * 2),
      lat = P => {
        const L = new Float32Array(P * P * P);
        for (let i = 0; i < L.length; i++) L[i] = R();
        return L;
      },
      cells = P => {
        const L = [];
        for (let i = 0; i < P * P * P; i++) L.push([R(), R(), R()]);
        return L;
      };
    const vn = (L, P, x, y, z) => {
      const X = Math.floor(x),
        Y = Math.floor(y),
        Z = Math.floor(z),
        a = x - X,
        b = y - Y,
        c = z - Z,
        u = a * a * (3 - 2 * a),
        v = b * b * (3 - 2 * b),
        w = c * c * (3 - 2 * c),
        i = X % P,
        j = Y % P,
        k = Z % P,
        i1 = (i + 1) % P,
        j1 = (j + 1) % P,
        k1 = (k + 1) % P,
        q = (e, f, h) => L[(h * P + f) * P + e],
        m = (e, f, t) => e + (f - e) * t;
      return m(
        m(m(q(i, j, k), q(i1, j, k), u), m(q(i, j1, k), q(i1, j1, k), u), v),
        m(m(q(i, j, k1), q(i1, j, k1), u), m(q(i, j1, k1), q(i1, j1, k1), u), v),
        w,
      );
    };
    const wn = (L, P, x, y, z) => {
      const X = Math.floor(x),
        Y = Math.floor(y),
        Z = Math.floor(z);
      let m = 9;
      for (let k = -1; k < 2; k++)
        for (let j = -1; j < 2; j++)
          for (let i = -1; i < 2; i++) {
            const q = L[(((Z + k + P) % P) * P + ((Y + j + P) % P)) * P + ((X + i + P) % P)],
              dx = X + i + q[0] - x,
              dy = Y + j + q[1] - y,
              dz = Z + k + q[2] - z,
              s = dx * dx + dy * dy + dz * dz;
            if (s < m) m = s;
          }
      return 1 - Math.min(1, Math.sqrt(m));
    };
    const v4 = lat(4),
      v8 = lat(8),
      w4 = cells(4),
      w8 = cells(8),
      w12 = cells(12);
    let o = 0;
    for (let z = 0; z < S; z++)
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++, o += 2) {
          const X = x / S,
            Y = y / S,
            Z = z / S,
            a = vn(v4, 4, X * 4, Y * 4, Z * 4) * 0.6 + vn(v8, 8, X * 8, Y * 8, Z * 8) * 0.4,
            b = wn(w4, 4, X * 4, Y * 4, Z * 4) * 0.65 + wn(w8, 8, X * 8, Y * 8, Z * 8) * 0.35;
          d[o] = clamp(a * 0.45 + b * 0.62, 0, 1) * 255;
          d[o + 1] = clamp(wn(w12, 12, X * 12, Y * 12, Z * 12) * 0.7 + wn(w8, 8, X * 8 + 0.5, Y * 8, Z * 8) * 0.3, 0, 1) * 255;
        }
    const t = new T.Data3DTexture(d, S, S, S);
    t.format = T.RGFormat;
    t.type = T.UnsignedByteType;
    t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping;
    t.minFilter = t.magFilter = T.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }
  function leafTexture() {
    // four clumps side by side: broad leaves, needles, palm frond, blossom. Alpha is coverage, red is light and shade.
    const S = 256,
      c = document.createElement('canvas');
    c.width = S * 4;
    c.height = S;
    const x = c.getContext('2d'),
      R = rng(3);
    x.clearRect(0, 0, S * 4, S);
    const shade = v => {
      const k = Math.round(clamp(v, 0, 1) * 255);
      return `rgb(${k},${k},${k})`;
    };
    const leaf = (px, py, a, l, w, v) => {
      x.save();
      x.translate(px, py);
      x.rotate(a);
      x.fillStyle = shade(v);
      x.beginPath();
      x.moveTo(0, 0);
      x.quadraticCurveTo(l * 0.5, -w, l, 0);
      x.quadraticCurveTo(l * 0.5, w, 0, 0);
      x.fill();
      x.restore();
    };
    for (let k = 0; k < 210; k++) {
      const a = R() * TAU,
        r = Math.sqrt(R()) * S * 0.37,
        v = 0.45 + 0.5 * R() - (r / S) * 0.25;
      leaf(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, a + (R() - 0.5) * 1.6, 20 + R() * 17, 6 + R() * 5, v);
    }
    for (let k = 0; k < 15; k++) {
      const y = S * (0.1 + k * 0.056),
        w = S * (0.1 + 0.33 * Math.sin(((k + 2) / 17) * 2.4));
      for (let s = -1; s < 2; s += 2)
        for (let q = 0; q < 22; q++) {
          const t = q / 22;
          leaf(
            S * 1.5 + s * w * t,
            y + t * t * 26 + R() * 5,
            s > 0 ? 0.5 + R() * 0.5 : Math.PI - 0.5 - R() * 0.5,
            17 + R() * 10,
            2.6,
            0.4 + 0.5 * R() - t * 0.1,
          );
        }
    }
    for (let q = 0; q < 46; q++) {
      const t = q / 46,
        px = S * 2 + 10 + t * (S - 24),
        py = S / 2 + Math.sin(t * 2.6) * -14 + 8,
        l = S * 0.34 * Math.sin(Math.min(1, t * 1.6 + 0.15) * 2.6) + 10;
      leaf(px, py, -1.05 + t * 0.25, l, 5, 0.55 + 0.4 * R());
      leaf(px, py, 1.05 - t * 0.25, l, 5, 0.4 + 0.35 * R());
    }
    x.strokeStyle = shade(0.5);
    x.lineWidth = 5;
    x.beginPath();
    x.moveTo(S * 2 + 6, S / 2 + 6);
    x.quadraticCurveTo(S * 2.5, S / 2 - 22, S * 3 - 10, S / 2 + 12);
    x.stroke();
    for (let k = 0; k < 170; k++) {
      const a = R() * TAU,
        r = Math.sqrt(R()) * S * 0.39,
        px = S * 3.5 + Math.cos(a) * r,
        py = S / 2 + Math.sin(a) * r,
        v = 0.55 + 0.45 * R();
      for (let q = 0; q < 5; q++) {
        const b = (q * TAU) / 5 + a;
        x.fillStyle = shade(v);
        x.beginPath();
        x.ellipse(px + Math.cos(b) * 6, py + Math.sin(b) * 6, 6.5, 5, b, 0, TAU);
        x.fill();
      }
    }
    const t = new T.CanvasTexture(c);
    t.generateMipmaps = true;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.colorSpace = T.NoColorSpace;
    t.flipY = false;
    return t;
  }

  /* ---------- mesh builder: merges simple solids into one coloured, tagged geometry ---------- */
  /* `fine` below 1 gives every round shape fewer sides, for things seen from far away. */
  const lin = h => {
    const c = new T.Color(h);
    return [c.r, c.g, c.b];
  };
  class Mesh {
    constructor(fine = 1) {
      this.fine = fine;
      this.p = [];
      this.n = [];
      this.c = [];
      this.t = [];
      this.i = [];
      this.col = [1, 1, 1];
      this.tag = 0;
      this.m = new T.Matrix4();
    }
    color(h) {
      this.col = typeof h === 'string' || typeof h === 'number' ? lin(h) : h;
      return this;
    }
    part(t) {
      this.tag = t;
      return this;
    }
    at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
      this.m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
      return this;
    }
    add(geo, jitter) {
      const G = geo.index ? geo : geo,
        P = G.attributes.position,
        Nn = G.attributes.normal,
        nm = new T.Matrix3().getNormalMatrix(this.m),
        v = new T.Vector3(),
        b = this.p.length / 3;
      for (let k = 0; k < P.count; k++) {
        v.fromBufferAttribute(P, k).applyMatrix4(this.m);
        this.p.push(v.x, v.y, v.z);
        v.fromBufferAttribute(Nn, k).applyMatrix3(nm).normalize();
        this.n.push(v.x, v.y, v.z);
        const s = jitter ? 1 + Math.sin(k * 12.9 + b) * 0.5 * jitter : 1;
        this.c.push(this.col[0] * s, this.col[1] * s, this.col[2] * s);
        this.t.push(this.tag);
      }
      if (G.index) for (let k = 0; k < G.index.count; k++) this.i.push(G.index.getX(k) + b);
      else for (let k = 0; k < P.count; k++) this.i.push(k + b);
      return this;
    }
    sides(s, least = 3) {
      return Math.max(least, Math.round(s * this.fine));
    }
    box(w, h, d) {
      return this.add(new T.BoxGeometry(w, h, d));
    }
    cyl(a, b, h, s = 8, open) {
      return this.add(new T.CylinderGeometry(a, b, h, this.sides(s), 1, !!open));
    }
    cone(r, h, s = 8, open) {
      return this.add(new T.ConeGeometry(r, h, this.sides(s), 1, !!open));
    }
    ball(r, a = 10, b = 7) {
      return this.add(new T.SphereGeometry(r, this.sides(a, 4), this.sides(b)));
    }
    cap(r, a, b, to) {
      return this.add(new T.SphereGeometry(r, this.sides(a, 5), this.sides(b), 0, TAU, 0, to));
    }
    rock(r) {
      return this.add(new T.IcosahedronGeometry(r, 0));
    }
    lathe(pts, s = 10) {
      const q = new T.LatheGeometry(
        pts.map(e => new T.Vector2(e[0], e[1])),
        this.sides(s, 5),
      );
      return this.add(q);
    }
    build(inst) {
      const G = inst ? new T.InstancedBufferGeometry() : new T.BufferGeometry();
      G.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
      G.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      G.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
      G.setAttribute('part', new T.Float32BufferAttribute(this.t, 1));
      G.setIndex(this.i);
      return G;
    }
  }
  /* A pool of instances that share one geometry and one material. Each instance is `size` groups of four floats. */
  function pool(geo, material, max, groups) {
    const at = groups.map((k, i) => {
        const a = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4);
        a.setUsage(T.DynamicDrawUsage);
        geo.setAttribute(k, a);
        return a;
      }),
      m = new T.Mesh(geo, material);
    m.frustumCulled = false;
    geo.instanceCount = 0;
    m.userData.max = max;
    const arrays = at.map(a => a.array);
    m.begin = () => {
      m.k = 0;
      return arrays;
    };
    // only the part that was written goes to the graphics card
    m.end = () => {
      geo.instanceCount = m.k;
      m.visible = m.k > 0;
      if (m.k)
        for (const a of at) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, m.k * 4);
          a.needsUpdate = true;
        }
    };
    m.fill = (n, f) => {
      m.k = Math.min(n, max);
      for (let i = 0; i < m.k; i++) f(i, i * 4, ...arrays);
      m.end();
    };
    return m;
  }
  TB.gl = {
    U,
    LIB,
    mat,
    screenMat,
    rng,
    tileNoise,
    noiseTexture,
    rippleTexture,
    cloudNoise,
    leafTexture,
    tex,
    Blend,
    MIX,
    Mesh,
    pool,
    lin,
    u,
  };
})(window);
