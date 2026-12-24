/* Tidebound view: the drawing pipeline. Shadow map, opaque world, water, clouds, bloom, and the final grade. */
(function (g) {
  'use strict';
  const TB = g.TB,
    T = g.THREE,
    { clamp } = TB,
    { U, mat, screenMat, u } = TB.gl;

  /* What each quality level spends. `px` caps the pixels drawn per frame, in millions. */
  const TIERS = {
    low: { px: 1.0, msaa: 0, shadow: 1024, cloud: 'low', cdiv: 3, grass: 0, ssr: 0, lod: 0.7, bloom: 4, ao: 0, dof: 0 },
    medium: { px: 1.7, msaa: 0, shadow: 2048, cloud: 'med', cdiv: 2, grass: 0.5, ssr: 0, lod: 1, bloom: 5, ao: 0, dof: 1 },
    high: { px: 2.6, msaa: 4, shadow: 2048, cloud: 'med', cdiv: 2, grass: 1, ssr: 1, lod: 1.25, bloom: 5, ao: 1, dof: 1 },
    ultra: { px: 5, msaa: 4, shadow: 4096, cloud: 'high', cdiv: 2, grass: 1, ssr: 1, lod: 1.7, bloom: 6, ao: 1, dof: 1 },
  };

  const LINZ = /* glsl */ `
    uniform vec2 uNF;
    float lz(float d) {
      float z = d * 2. - 1.;
      return 2. * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x));
    }
  `;
  const COPY = 'uniform sampler2D tA; void main() { gl_FragColor = texture(tA, vUv); }';
  /* Shade in the corners: how much of the space just above each point is taken up by something nearer. */
  const AO = /* glsl */ `
    uniform sampler2D tDepth;
    uniform mat4 uInvP;
    uniform vec2 uPx;
    uniform vec4 uPr;
    ${LINZ} vec3 vp(vec2 q) {
      float z = lz(texture(tDepth, q).r);
      return vec3((q * 2. - 1.) * uPr.xy * z + uPr.zw * z, -z);
    }
    void main() {
      vec3 p = vp(vUv);
      if (p.z < -260.) { gl_FragColor = vec4(1., -p.z, 0., 1.); return; }
      vec3 a = vp(vUv + vec2(uPx.x, 0.)) - p, b = p - vp(vUv - vec2(uPx.x, 0.)), c = vp(vUv + vec2(0., uPx.y)) - p, d = p -
          vp(vUv - vec2(0., uPx.y));
      vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
      float R = clamp(-p.z * .018, .35, 1.6), o = 0., r0 = ign(gl_FragCoord.xy) * 6.283;
      float s = R / (-p.z * uPr.y * 2.);
      for (int i = 0; i < 9; i++) {
        float t = (float(i) + .5) / 9., q = r0 + float(i) * 2.4;
        vec2 e = vec2(cos(q) * uPx.x / uPx.y, sin(q)) * s * sqrt(t);
        vec3 v = vp(vUv + e) - p;
        float l = length(v);
        o += max(dot(v, n) / (l + .02) - .12, 0.) * smoothstep(R * 1.7, R * .4, l);
      }
      gl_FragColor = vec4(clamp(1. - o / 9. * 2.1, 0., 1.), -p.z, 0., 1.);
    }
  `;
  const AOBLUR = /* glsl */ `
    uniform sampler2D tA;
    uniform vec2 uPx;
    void main() {
      vec2 c = texture(tA, vUv).rg;
      float s = 0., w = 0.;
      for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
        vec2 q = texture(tA, vUv + (vec2(x, y) + .5) * uPx).rg;
        float k = exp(-abs(q.g - c.g) * 6. / (1. + c.g * .08));
        s += q.r * k;
        w += k;
      }
      gl_FragColor = vec4(s / max(w, .001), c.g, 0., 1.);
    }
  `;
  const MIX = /* glsl */ `
    uniform sampler2D tA, tAO;
    uniform float uAO;
    void main() {
      vec4 c = texture(tA, vUv);
      float o = uAO > .5 ? texture(tAO, vUv).r : 1.;
      gl_FragColor = vec4(c.rgb * mix(1., o, .82), 1.);
    }
  `;
  /* Clouds are drawn small, so pick the small pixel whose depth agrees with this one. */
  const CLOUDUP = /* glsl */ `
    uniform sampler2D tA;
    uniform vec2 uPx;
    void main() {
      vec4 c = texture(tA, vUv) * .4 + (texture(tA, vUv + uPx * vec2(.7, .3)) + texture(tA, vUv + uPx * vec2(-.7, -.3)) +
          texture(tA, vUv + uPx * vec2(-.3, .7)) + texture(tA, vUv + uPx * vec2(.3, -.7))) * .15;
      gl_FragColor = c;
    }
  `;
  const DOWN = /* glsl */ `
    uniform sampler2D tA;
    uniform vec2 uPx;
    uniform float uFirst;
    vec3 s(vec2 o) { vec3 c = texture(tA, vUv + o * uPx).rgb; return min(c, vec3(40.)); }
    void main() {
      vec3 a = s(vec2(-1., -1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(1., 1.)), b = s(vec2(-2., -2.)) + s(vec2(2.,
          -2.)) + s(vec2(-2., 2.)) + s(vec2(2., 2.)), c = s(vec2(0., -2.)) + s(vec2(0., 2.)) + s(vec2(-2., 0.)) + s(vec2(2.,
          0.)), d = s(vec2(0.));
      vec3 o = a * .125 + b * .03125 + c * .0625 + d * .125;
      if (uFirst > .5) { float l = max(o.r, max(o.g, o.b)); o *= smoothstep(.75, 2.1, l); }
      gl_FragColor = vec4(o, 1.);
    }
  `;
  const UP = /* glsl */ `
    uniform sampler2D tA;
    uniform vec2 uPx;
    void main() {
      vec3 o = texture(tA, vUv).rgb * .25;
      o += (texture(tA, vUv + vec2(uPx.x, 0.)).rgb + texture(tA, vUv - vec2(uPx.x, 0.)).rgb + texture(tA, vUv + vec2(0.,
          uPx.y)).rgb + texture(tA, vUv - vec2(0., uPx.y)).rgb) * .125;
      o += (texture(tA, vUv + uPx).rgb + texture(tA, vUv - uPx).rgb + texture(tA, vUv + vec2(uPx.x, -uPx.y)).rgb + texture(tA,
          vUv + vec2(-uPx.x, uPx.y)).rgb) * .0625;
      gl_FragColor = vec4(o * .8, 1.);
    }
  `;
  const FINAL = /* glsl */ `
    uniform sampler2D tA, tB, tSoft, tDepth;
    uniform vec2 uPx;
    uniform vec4 uFocus;
    uniform float uBloom, uSat, uFade, uAA, uWarm;
    ${LINZ} vec3 tone(vec3 x) {
      x *= .86;
      const mat3 I = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777), O = mat3(1.60475, -.10208,
          -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
      x = I * x;
      x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .432951) + .238081);
      return clamp(O * x, 0., 1.);
    }
    float lum(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
    vec3 get(vec2 q) { return texture(tA, q).rgb; }
    vec3 aa(vec2 q) {
      vec3 m = get(q);
      if (uAA < .5) return m;
      vec3 a = get(q + vec2(-1., -1.) * uPx * .5), b = get(q + vec2(1., -1.) * uPx * .5), c = get(q + vec2(-1., 1.) * uPx * .5),
          d = get(q + vec2(1., 1.) * uPx * .5);
      float la = lum(a / (1. + a)), lb = lum(b / (1. + b)), lc = lum(c / (1. + c)), ld = lum(d / (1. + d)), lm = lum(m / (1. +
          m));
      float lo = min(lm, min(min(la, lb), min(lc, ld))), hi = max(lm, max(max(la, lb), max(lc, ld)));
      if (hi - lo < max(.03, hi * .11)) return m;
      vec2 e = vec2(-((la + lb) - (lc + ld)), (la + lc) - (lb + ld));
      float r = max((la + lb + lc + ld) * .03, .008);
      e = clamp(e / (min(abs(e.x), abs(e.y)) + r), -8., 8.) * uPx;
      vec3 u = .5 * (get(q + e * (1. / 3. - .5)) + get(q + e * (2. / 3. - .5))), w = u * .5 + .25 * (get(q - e * .5) + get(q +
          e * .5));
      float lw = lum(w / (1. + w));
      return lw < lo || lw > hi ? u : w;
    }
    void main() {
      vec2 q = vUv;
      vec3 c = aa(q);
      if (uFocus.w > 0.) {
        float z = lz(texture(tDepth, q).r);
        float k = clamp((abs(z - uFocus.x) - uFocus.y) / uFocus.z, 0., 1.) * uFocus.w;
        c = mix(c, texture(tSoft, q).rgb, k * .9);
      }
      c += texture(tB, q).rgb * uBloom;
      vec2 v = q - .5;
      c *= 1. - dot(v, v) * .42;
      c = tone(c);
      float l = lum(c);
      c = mix(vec3(l), c, uSat);
      c = mix(c, c * vec3(1.05, 1., .93) + vec3(.008, .002, .0), uWarm);
      c = mix(c * c * (3. - 2. * c), c, .78);
      c = pow(max(c, 0.), vec3(1. / 2.2));
      c += (hash(gl_FragCoord.xy + fract(uTime) * 60.) - .5) / 255.;
      gl_FragColor = vec4(c * uFade, 1.);
    }
  `;

  class Gfx {
    constructor(canvas, tier) {
      const r = (this.r = new T.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        stencil: false,
        depth: false,
        powerPreference: 'high-performance',
      }));
      r.autoClear = false;
      r.info.autoReset = false;
      r.outputColorSpace = T.LinearSRGBColorSpace;
      r.toneMapping = T.NoToneMapping;
      r.sortObjects = true;
      this.scene = new T.Scene();
      this.water = new T.Scene();
      this.over = new T.Scene();
      this.shade = new T.Scene();
      this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
      this.quad.frustumCulled = false;
      this.qs = new T.Scene();
      this.qs.add(this.quad);
      this.qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.sun = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.scale = 1;
      this.fade = 1;
      this.focusAmt = 1;
      this.sat = 1.06;
      this.ms = 16;
      this.slow = 0;
      this.waterU = {
        tScene: u(null),
        tDepth: u(null),
        uRes: u(new T.Vector2()),
        uNF: u(new T.Vector2(0.5, 2400)),
        uProj: u(new T.Matrix4()),
        uViewM: u(new T.Matrix4()),
        uSSR: u(0),
      };
      const W = this.waterU,
        px = () => u(new T.Vector2());
      this.m = {
        copy: screenMat(COPY, { tA: u(null) }),
        ao: screenMat(AO, { tDepth: W.tDepth, uInvP: u(new T.Matrix4()), uPx: px(), uPr: u(new T.Vector4()), uNF: W.uNF }),
        blur: screenMat(AOBLUR, { tA: u(null), uPx: px() }),
        mix: screenMat(MIX, { tA: u(null), tAO: u(null), uAO: u(0) }),
        cloud: screenMat(
          CLOUDUP,
          { tA: u(null), uPx: px() },
          {
            transparent: true,
            blending: T.CustomBlending,
            blendSrc: T.OneFactor,
            blendDst: T.SrcAlphaFactor,
            blendSrcAlpha: T.ZeroFactor,
            blendDstAlpha: T.OneFactor,
          },
        ),
        down: screenMat(DOWN, { tA: u(null), uPx: px(), uFirst: u(0) }),
        up: screenMat(
          UP,
          { tA: u(null), uPx: px() },
          { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor },
        ),
        final: screenMat(FINAL, {
          tA: u(null),
          tB: u(null),
          tSoft: u(null),
          tDepth: W.tDepth,
          uNF: W.uNF,
          uPx: px(),
          uFocus: u(new T.Vector4(30, 12, 60, 0)),
          uBloom: u(0.1),
          uSat: u(1.06),
          uFade: u(1),
          uAA: u(1),
          uWarm: u(0),
        }),
      };
      this.setTier(tier);
    }
    setTier(k) {
      this.tier = k;
      this.q = { ...TIERS[k] };
      this.w = 0;
      if (this.shT) this.shT.dispose();
      const S = this.q.shadow,
        D = new T.DepthTexture(S, S, T.UnsignedIntType);
      D.compareFunction = T.LessEqualCompare;
      D.minFilter = D.magFilter = T.LinearFilter;
      this.shT = new T.WebGLRenderTarget(S, S, { depthTexture: D, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
      U.tShadow.value = D;
      U.uShTexel.value = 1 / S;
      this.waterU.uSSR.value = this.q.ssr;
      this.m.final.uniforms.uAA.value = this.q.msaa ? 0 : 1;
      if (this.cw) this.resize(this.cw, this.ch, this.dpr);
    }
    /* Match the canvas, within what this quality level can afford. */
    resize(cw, ch, dpr) {
      this.cw = cw;
      this.ch = ch;
      this.dpr = dpr;
      const full = (cw * ch * dpr * dpr) / 1e6,
        s = Math.min(1, Math.sqrt(this.q.px / full)) * dpr * this.scale,
        w = Math.max(64, Math.round((cw * s) / 2) * 2),
        h = Math.max(64, Math.round((ch * s) / 2) * 2);
      if (w === this.w && h === this.h) return;
      this.w = w;
      this.h = h;
      this.r.setPixelRatio(1);
      this.r.setSize(w, h, false);
      for (const k of ['main', 'comp', 'aoA', 'aoB', 'cl'])
        if (this[k]) {
          this[k].dispose();
          this[k] = null;
        }
      if (this.bl) this.bl.forEach(b => b.dispose());
      const H = {
          type: T.HalfFloatType,
          format: T.RGBAFormat,
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
          depthBuffer: false,
        },
        D = new T.DepthTexture(w, h, T.UnsignedIntType);
      D.minFilter = D.magFilter = T.NearestFilter;
      this.main = new T.WebGLRenderTarget(w, h, { ...H, depthBuffer: true, depthTexture: D, samples: this.q.msaa });
      this.comp = new T.WebGLRenderTarget(w, h, H);
      if (this.q.ao) {
        const a = { ...H, format: T.RGBAFormat };
        this.aoA = new T.WebGLRenderTarget(w >> 1, h >> 1, a);
        this.aoB = new T.WebGLRenderTarget(w >> 1, h >> 1, a);
      }
      const cd = this.q.cdiv;
      this.cl = new T.WebGLRenderTarget(Math.ceil(w / cd), Math.ceil(h / cd), H);
      this.bl = [];
      let bw = w >> 1,
        bh = h >> 1;
      for (let k = 0; k < this.q.bloom && bw > 4 && bh > 4; k++, bw >>= 1, bh >>= 1)
        this.bl.push(new T.WebGLRenderTarget(bw, bh, H));
      this.soft = (this.soft && (this.soft.dispose(), null)) || new T.WebGLRenderTarget(w >> 1, h >> 1, H);
      this.softB = (this.softB && (this.softB.dispose(), null)) || new T.WebGLRenderTarget(w >> 1, h >> 1, H);
      const W = this.waterU;
      W.tDepth.value = D;
      W.uRes.value.set(w, h);
      W.tScene.value = this.main.texture;
    }
    pass(m, target) {
      this.quad.material = m;
      this.r.setRenderTarget(target);
      this.r.render(this.qs, this.qc);
    }
    /* Things that throw shadows get a twin that writes only depth and shares their geometry. */
    casters() {
      const done = this.twins || (this.twins = new Map());
      this.scene.traverse(o => {
        if (!o.isMesh || !o.userData.cast || done.has(o)) return;
        const d = o.material.userData.depth;
        if (!d) return;
        d.colorWrite = false;
        const t = new T.Mesh(o.geometry, d);
        t.frustumCulled = false;
        t.matrixAutoUpdate = false;
        t.matrixWorldAutoUpdate = false;
        t.matrixWorld = o.matrixWorld;
        this.shade.add(t);
        done.set(o, t);
      });
    }
    shadows(focus, radius) {
      const c = this.sun,
        d = U.uSun.value,
        R = radius;
      c.left = c.bottom = -R;
      c.right = c.top = R;
      c.near = 1;
      c.far = R * 2 + 140;
      c.up.set(0, 1, 0);
      if (Math.abs(d.y) > 0.98) c.up.set(0, 0, 1);
      const back = R + 70;
      c.position.copy(focus).addScaledVector(d, back);
      c.lookAt(focus);
      c.updateMatrixWorld(); // keep the grid of the shadow map still while the camera glides
      const px = (2 * R) / this.q.shadow,
        v = new T.Vector3().copy(focus).applyMatrix4(new T.Matrix4().copy(c.matrixWorld).setPosition(0, 0, 0).transpose()),
        sx = Math.round(v.x / px) * px - v.x,
        sy = Math.round(v.y / px) * px - v.y,
        X = new T.Vector3().setFromMatrixColumn(c.matrixWorld, 0),
        Y = new T.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
      c.position.addScaledVector(X, sx).addScaledVector(Y, sy);
      c.updateMatrixWorld();
      c.updateProjectionMatrix();
      U.uShadowM.value
        .makeScale(0.5, 0.5, 0.5)
        .setPosition(0.5, 0.5, 0.5)
        .multiply(c.projectionMatrix)
        .multiply(c.matrixWorldInverse);
      for (const [o, t] of this.twins || []) {
        let v = o.visible;
        for (let p = o.parent; v && p; p = p.parent) v = p.visible;
        t.visible = v && !o.userData.noshade;
      }
      this.r.setRenderTarget(this.shT);
      this.r.clear(true, true, false);
      this.r.render(this.shade, c);
    }
    render(cam, sky, focusDist, dist) {
      const r = this.r,
        q = this.q,
        M = this.m,
        W = this.waterU;
      r.info.reset();
      W.uNF.value.set(cam.near, cam.far);
      W.uProj.value.copy(cam.projectionMatrix);
      W.uViewM.value.copy(cam.matrixWorldInverse);
      r.setRenderTarget(this.main);
      r.clear(true, true, false);
      r.render(this.scene, cam);
      if (q.ao && this.aoA) {
        const p = cam.projectionMatrix.elements;
        M.ao.uniforms.uPr.value.set(1 / p[0], 1 / p[5], p[8] / p[0], p[9] / p[5]);
        M.ao.uniforms.uPx.value.set(2 / this.w, 2 / this.h);
        this.pass(M.ao, this.aoA);
        M.blur.uniforms.tA.value = this.aoA.texture;
        M.blur.uniforms.uPx.value.set(2 / this.w, 2 / this.h);
        this.pass(M.blur, this.aoB);
        M.mix.uniforms.tAO.value = this.aoB.texture;
      }
      M.mix.uniforms.uAO.value = q.ao ? 1 : 0;
      M.mix.uniforms.tA.value = this.main.texture;
      this.pass(M.mix, this.comp);
      r.render(this.water, cam);
      this.pass(sky.cloudM[q.cloud], this.cl);
      M.cloud.uniforms.tA.value = this.cl.texture;
      M.cloud.uniforms.uPx.value.set(1 / this.cl.width, 1 / this.cl.height);
      this.pass(M.cloud, this.comp);
      r.setRenderTarget(this.comp);
      r.render(this.over, cam);
      let src = this.comp;
      this.bl.forEach((b, i) => {
        M.down.uniforms.tA.value = src.texture;
        M.down.uniforms.uPx.value.set(1 / src.width, 1 / src.height);
        M.down.uniforms.uFirst.value = i ? 0 : 1;
        this.pass(M.down, b);
        src = b;
      });
      for (let i = this.bl.length - 1; i > 0; i--) {
        M.up.uniforms.tA.value = this.bl[i].texture;
        M.up.uniforms.uPx.value.set(1 / this.bl[i].width, 1 / this.bl[i].height);
        this.pass(M.up, this.bl[i - 1]);
      }
      const F = M.final.uniforms,
        dof = q.dof * this.focusAmt;
      if (dof > 0) {
        M.down.uniforms.uFirst.value = 0;
        M.down.uniforms.tA.value = this.comp.texture;
        M.down.uniforms.uPx.value.set(1.6 / this.w, 1.6 / this.h);
        this.pass(M.down, this.softB);
        M.down.uniforms.tA.value = this.softB.texture;
        M.down.uniforms.uPx.value.set(3 / this.w, 3 / this.h);
        this.pass(M.down, this.soft);
      }
      F.uFocus.value.set(focusDist, focusDist * 0.34, focusDist * 2.4, dof * clamp(1.5 - dist / 60, 0, 1));
      F.tA.value = this.comp.texture;
      F.tB.value = this.bl[0].texture;
      F.tSoft.value = this.soft.texture;
      F.uPx.value.set(1 / this.w, 1 / this.h);
      F.uFade.value = this.fade;
      F.uSat.value = this.sat;
      this.pass(M.final, null);
    }
    /* Keep the picture smooth: trade pixels first. Returns true when it had to change something. */
    /* Keeps the picture smooth by drawing fewer pixels when the machine falls behind, and more again once it has kept up for a while. */
    pace(dt) {
      const ms = Math.min(120, dt * 1000);
      this.ms += (ms - this.ms) * 0.05;
      this.age = (this.age || 0) + dt;
      this.since = (this.since || 0) + dt;
      if (this.age < 2.5 || this.fixed) return false;
      let s = this.scale;
      if (this.ms > 24) {
        this.bad = s;
        this.since = 0;
        s = Math.max(0.5, s * 0.86);
      } else if (
        s < 1 &&
        (this.ms < 15.5 || (this.ms < 17.6 && this.age > 8)) &&
        (!this.bad || s * 1.08 < this.bad * 0.97 || this.since > 90)
      )
        s = Math.min(1, s * 1.08);
      if (Math.abs(s - this.scale) < 0.01) {
        if (this.ms > 34 && this.scale <= 0.5) this.slow++;
        return false;
      }
      this.age = 0;
      this.scale = s;
      this.resize(this.cw, this.ch, this.dpr);
      return true;
    }
  }
  Object.assign(TB, { Gfx, TIERS });
})(window);
