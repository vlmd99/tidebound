/* Tidebound interface: faces. Seven inherited numbers become a drawn portrait, so children look like their parents. */
(function (g) {
  'use strict';
  const TB = g.TB,
    mix = (a, b, k) => a + (b - a) * k,
    hex = c =>
      '#' +
      c
        .map(v =>
          Math.max(0, Math.min(255, Math.round(v)))
            .toString(16)
            .padStart(2, '0'),
        )
        .join(''),
    ramp = (l, k) => {
      const p = Math.max(0, Math.min(0.9999, k)) * (l.length - 1),
        i = p | 0;
      return l[i].map((v, j) => mix(v, l[i + 1][j], p - i));
    };
  const SKIN = [
      [88, 54, 38],
      [140, 90, 60],
      [186, 126, 86],
      [216, 164, 122],
      [236, 196, 160],
    ],
    HAIR = [
      [24, 20, 20],
      [38, 28, 24],
      [72, 42, 26],
      [120, 62, 32],
      [176, 124, 66],
    ],
    DYE = ['#a8503a', '#3f6296', '#c79a3c', '#64853f', '#87506f', '#35837f', '#bd7237', '#6c7886'];
  let uid = 0;

  /* face: seven numbers from 0 to 1. o: { age, hue, hood, size } */
  function portrait(face, o = {}) {
    const f = face && face.length >= 7 ? face : [0.5, 0.4, 0.3, 0.5, 0.5, 0.5, 0.5],
      age = o.age ?? 30,
      kid = age < 14,
      old = age > 46,
      id = 'pf' + ++uid,
      sk = ramp(SKIN, f[0]),
      skin = hex(sk),
      shade = hex(sk.map((v, i) => v * [0.72, 0.64, 0.66][i])),
      light = hex(sk.map(v => v * 1.08 + 8)),
      blush = hex([mix(sk[0], 214, 0.35), mix(sk[1], 96, 0.3), mix(sk[2], 84, 0.3)]);
    let hr = ramp(HAIR, f[1]);
    if (old) hr = hr.map((v, i) => mix(v, [206, 202, 194][i], Math.min(1, (age - 42) / 18)));
    const hair = hex(hr),
      hairD = hex(hr.map(v => v * 0.68)),
      w = mix(20.5, 25.5, f[3]) * (kid ? 1.03 : 1),
      jaw = mix(0.62, 0.9, f[3] * 0.6 + f[6] * 0.4) * (kid ? 0.95 : 1),
      top = 25,
      chin = kid ? 70 : mix(72, 77, f[5]),
      cx = 50,
      ey = kid ? 53 : 50,
      ex = mix(8.4, 10.6, f[3]),
      es = mix(2.5, 3.3, f[4]) * (kid ? 1.25 : 1),
      dye = DYE[(o.hue || 0) % 8],
      style = Math.floor(f[2] * 5.99),
      beard = !kid && f[6] > 0.58 && f[2] < 0.55,
      brow = mix(-2, 2.4, f[4]);
    const head = `M${cx - w} ${top + 22} C${cx - w} ${top - 2} ${cx + w} ${top - 2} ${cx + w} ${top + 22} C${cx + w} ${chin - 14} ${cx + w * jaw * 0.7} ${chin} ${cx} ${chin} C${cx - w * jaw * 0.7} ${chin} ${cx - w} ${chin - 14} ${cx - w} ${top + 22}Z`;
    const back =
      style > 2 || o.hood
        ? `<path d="M${cx - w - 5} 44 C${cx - w - 6} 14 ${cx + w + 6} 14 ${cx + w + 5} 44 L${cx + w + (style === 5 ? 6 : 3)} ${style === 5 ? 84 : 70} C${cx + 14} 78 ${cx - 14} 78 ${cx - w - (style === 5 ? 6 : 3)} ${style === 5 ? 84 : 70}Z" fill="${hairD}"/>`
        : '';
    const L = cx - w,
      R = cx + w,
      front = [
        `M${L - 1} 45 C${L - 3} 18 ${R + 3} 16 ${R + 1} 45 C${R - 3} 36 ${R - 8} 33 ${cx + 6} 33 C${cx - 6} 33 ${L + 4} 35 ${L - 1} 45Z`, // cropped
        `M${L - 2} 47 C${L - 6} 14 ${R + 6} 12 ${R + 2} 47 C${R - 1} 38 ${R - 6} 34 ${cx + 8} 36 C${cx + 2} 30 ${cx - 8} 40 ${L + 3} 38 C${L} 41 ${L - 1} 44 ${L - 2} 47Z`, // tousled
        `M${L - 1} 43 C${L} 17 ${R} 17 ${R + 1} 43 C${R - 6} 30 ${cx + 8} 28 ${cx} 28 C${cx - 8} 28 ${L + 6} 30 ${L - 1} 43Z M${cx - 7} 20 a7 6.500 0 1 1 14 0 a7 6.500 0 1 1 -14 0`, // tied up
        `M${L - 2} 52 C${L - 6} 14 ${cx + 4} 12 ${cx + 2} 25 C${cx - 6} 32 ${L + 5} 36 ${L - 2} 52Z M${R + 2} 52 C${R + 6} 14 ${cx - 2} 12 ${cx + 2} 25 C${cx + 10} 32 ${R - 4} 36 ${R + 2} 52Z`, // parted
        `M${L - 2} 46 C${L - 4} 14 ${R + 4} 14 ${R + 2} 46 L${R - 2} 41 L${cx - w + 2} 41Z`, // fringe
        `M${L - 2} 56 C${L - 7} 12 ${R + 7} 12 ${R + 2} 56 C${R} 42 ${R - 9} 32 ${cx - 6} 28 C${cx - 10} 36 ${L + 2} 40 ${L - 2} 56Z`, // long, swept
      ][style];
    const eye = s => {
      const x = cx + s * ex;
      return `<ellipse cx="${x}" cy="${ey}" rx="${es * 1.35}" ry="${es * 0.92}" fill="#f4efe6"/><circle cx="${x + 0.3}" cy="${ey + 0.1}" r="${es * 0.78}" fill="${f[4] > 0.8 ? '#4d6b72' : f[4] > 0.6 ? '#5d6b3c' : '#3c2a1e'}"/><circle cx="${x + 0.9}" cy="${ey - 0.8}" r="${es * 0.24}" fill="#fff"/><path d="M${x - es * 1.55} ${ey - es * 0.25} Q${x} ${ey - es * 1.55} ${x + es * 1.55} ${ey - es * 0.25}" stroke="${shade}" stroke-width="1.500" fill="none" stroke-linecap="round"/><path d="M${x - es * 1.6} ${ey - 5.6 - s * brow * -0.4} Q${x} ${ey - 8.4} ${x + es * 1.6} ${ey - 5.6 - s * brow * 0.4}" stroke="${old ? hair : hairD}" stroke-width="${mix(1.4, 2.6, f[6])}" fill="none" stroke-linecap="round"/>`;
    };
    const nl = mix(6.5, 11, f[5]) * (kid ? 0.7 : 1),
      nw = mix(2.4, 4.4, f[3]),
      my = ey + nl + (kid ? 8.5 : 9.5),
      mw = mix(4.6, 7.6, f[6]),
      smile = mix(-0.4, 2.8, f[5]);
    return `<svg viewBox="0 0 100 100" class="face" aria-hidden="true"${o.size ? ` width="${o.size}" height="${o.size}"` : ''}><defs><clipPath id="${id}"><circle cx="50" cy="50" r="50"/></clipPath><clipPath id="${id}h"><path d="${head}"/></clipPath></defs><g clip-path="url(#${id})"><rect width="100" height="100" fill="${o.hood ? '#24545a' : '#2b6065'}"/><circle cx="24" cy="18" r="46" fill="#3f7d80" opacity=".55"/>${back}
      <path d="M8 104 C12 84 30 80 40 77 L60 77 C70 80 88 84 92 104Z" fill="${o.hood ? '#cfc6b1' : dye}"/><path d="M60 77 C70 80 88 84 92 104 L64 104 Z" fill="#000" opacity=".18"/><path d="M42 66 h16 v12 c-4 5 -12 5 -16 0Z" fill="${shade}"/>
      <ellipse cx="${L - 0.5}" cy="${ey + 3}" rx="3.200" ry="5" fill="${shade}"/><ellipse cx="${R + 0.5}" cy="${ey + 3}" rx="3.200" ry="5" fill="${shade}"/><path d="${head}" fill="${skin}"/>
      <g clip-path="url(#${id}h)"><path d="M${cx + 7} 10 C${cx + 22} 30 ${cx + 12} 60 ${cx + 2} 84 L90 84 L90 10Z" fill="${shade}" opacity=".5"/><ellipse cx="${cx - 9}" cy="37" rx="13" ry="8" fill="${light}" opacity=".5"/><circle cx="${cx - ex - 2}" cy="${ey + 9}" r="5" fill="${blush}" opacity=".42"/><circle cx="${cx + ex + 2}" cy="${ey + 9}" r="5" fill="${blush}" opacity=".42"/>${beard ? `<path d="M${L - 2} ${ey + 5} C${L + 5} ${ey + 10} ${cx - 10} ${my - 6} ${cx} ${my - 5} C${cx + 10} ${my - 6} ${R - 5} ${ey + 10} ${R + 2} ${ey + 5} L${R + 2} 90 L${L - 2} 90Z" fill="${hair}"/><ellipse cx="${cx}" cy="${my + 0.6}" rx="${mw + 1}" ry="2.600" fill="${shade}"/>` : ''}</g>
      ${eye(-1)}${eye(1)}<path d="M${cx + 0.6} ${ey + 1} C${cx + 2.2} ${ey + nl * 0.6} ${cx + nw} ${ey + nl - 1} ${cx + nw * 0.7} ${ey + nl + 0.8} Q${cx} ${ey + nl + 2.4} ${cx - nw * 0.7} ${ey + nl + 0.8}" stroke="${shade}" stroke-width="1.700" fill="none" stroke-linecap="round"/><path d="M${cx - mw} ${my} Q${cx} ${my + smile} ${cx + mw} ${my}" stroke="${hex(sk.map((v, i) => v * [0.55, 0.4, 0.42][i]))}" stroke-width="1.900" fill="none" stroke-linecap="round"/>
      ${old ? `<path d="M${cx - ex - 6} ${ey + 5} q3 2 6 1.500 M${cx + ex + 6} ${ey + 5} q-3 2 -6 1.500 M${cx - 8} ${ey - 13} q8 -2 16 0" stroke="${shade}" stroke-width="1" fill="none" opacity=".8"/>` : ''}<path d="${front}" fill="${hair}"/><path d="${front}" fill="#fff" opacity=".07" transform="translate(-1.500 -1.500)"/>${o.hood ? `<path d="M${L - 9} 92 C${L - 18} 10 ${R + 18} 10 ${R + 9} 92 L${R + 1} 82 C${R + 7} 24 ${L - 7} 24 ${L - 1} 82Z" fill="#d8cfba"/><path d="M${cx + 8} 13 C${R + 18} 18 ${R + 12} 60 ${R + 9} 92 L${R + 1} 82 C${R + 5} 40 ${R} 24 ${cx + 8} 22Z" fill="#000" opacity=".16"/>` : ''}</g></svg>`;
  }
  Object.assign(TB, { portrait, DYE });
})(window);
