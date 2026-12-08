const glyphs = '.,:;-~=+xo*#%@';
const shadeCount = 10;
const pigments = {
  sclera: ['#2b1719', '#f7e9d3'],
  iris: ['#24060e', '#f7656c'],
  rim: ['#1c0408', '#d8444e'],
  lid: ['#1b080b', '#b14a4e'],
  highlight: ['#974c46', '#fff2d4'],
};
const smooth = (from, to, value) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

function inkScale([shadow, light]) {
  const endpoints = [shadow, light].map(ink => [1, 3, 5].map(i => parseInt(ink.slice(i, i + 2), 16)));
  return Array.from({ length: shadeCount }, (_, i) => {
    const channels = endpoints[0].map((base, channel) =>
      Math.round(base + (endpoints[1][channel] - base) * i / (shadeCount - 1)));
    return 'rgb(' + channels.join(',') + ')';
  });
}

export function createEye(canvas) {
  let ctx;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  let width = 0;
  let height = 0;
  let step = 0;
  let samples = [];
  const ink = Object.fromEntries(Object.entries(pigments).map(([name, range]) => [name, inkScale(range)]));
  const strokes = Object.fromEntries(Object.entries(ink).map(([name, shades]) => [name, shades.map(() => [])]));

  function resize() {
    const frame = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
    if (!frame.width || !frame.height) return;
    width = frame.width;
    height = frame.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    const radius = Math.min(width * .472, height * 1.14);
    const columns = Math.max(36, Math.min(124, Math.round(width / 7 + 12)));
    step = width / columns;
    const leading = step * 1.3;
    const centerY = height * .515;
    ctx.font = Math.round(step * 1.58) + 'px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    samples = [];
    for (let row = 0; row * leading < height; row++) {
      const top = (row + .5) * leading;
      const y = (top - centerY) / radius;
      if (y < -.59 || y > .47) continue;
      for (let column = 0; column < columns; column++) {
        const left = (column + .5) * step;
        const x = (left - width / 2) / radius;
        if (Math.abs(x) > 1) continue;
        const noise = ((Math.imul(column + 97, 73244475) ^ Math.imul(row + 234, 92837111)) >>> 0) % 1021 / 1021;
        const profile = Math.pow(Math.max(0, 1 - x * x), .82);
        const seam = .07 * x + .023 * x * x - .025 * Math.sin(2.6 * x);
        const upper = profile * (.42 - .065 * x);
        const lower = profile * (.30 + .044 * x);
        const nx = x / 1.04;
        const ny = y / 1.04;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const globeLight = Math.max(0, -.24 * nx - .36 * ny + .88 * nz);
        const glint = Math.exp(-((nx + .19) ** 2 / .003 + (ny + .16) ** 2 / .0017));
        const smallerGlint = Math.exp(-((nx + .115) ** 2 / .001 + (ny + .105) ** 2 / .00065));
        const reflection = glint + smallerGlint * .27;
        const corner = smooth(.56, 1, Math.abs(x));
        const vessel = Math.sin(y * 88 + Math.sin(x * 26) * .85 + x * 31);
        const fold = Math.max(0, .55 + Math.sin(x * 21 + y * 96) * .23 + (noise - .5) * .62);
        samples.push({ left, top, x, y, nx, ny, nz, noise, profile, seam, upper, lower,
          globeLight, reflection, corner, vessel, fold });
      }
    }
  }

  function draw({ openness, gazeX, gazeY, pupil, reveal }) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    if (reveal <= 0) return;

    for (const shades of Object.values(strokes)) for (const marks of shades) marks.length = 0;

    // Orthographic rays intersect the globe. The iris is a cap on its rotating
    // surface, measured against the gaze vector and its two tangent vectors.
    const gx = gazeX * .43;
    const gy = gazeY * .34;
    const gz = Math.sqrt(1 - gx * gx - gy * gy);
    const tangent = Math.hypot(gx, gz);
    const irisRadius = .455;
    const pupilRadius = .132 + .095 * pupil;
    const lidOpacity = smooth(.0, .18, openness);

    for (const s of samples) {
      if (s.noise * .7 + Math.abs(s.x) * .3 > reveal) continue;
      const upperEdge = s.seam - s.upper * openness;
      const lowerEdge = s.seam + s.lower * openness;
      const fromUpper = s.y - upperEdge;
      const fromLower = lowerEdge - s.y;
      const edge = Math.min(fromUpper, fromLower);
      let tone = 'lid';
      let level;
      let density;

      if (edge >= .012 && s.nz > 0 && openness > .055) {
        const depth = s.nx * gx + s.ny * gy + s.nz * gz;
        const ix = (s.nx * gz - s.nz * gx) / tangent;
        const iy = (-s.nx * gx * gy + s.ny * tangent * tangent - s.nz * gz * gy) / tangent;
        const radial = Math.hypot(ix, iy);
        const lidShadow = .49 + .51 * smooth(.006, .135, fromUpper);
        if (radial < irisRadius && depth > .5) {
          const angle = Math.atan2(iy, ix);
          const fibres = Math.sin(angle * 37 + radial * 17) * .13 +
            Math.sin(angle * 51 - radial * 24) * .10 + Math.sin(angle * 71 + radial * 8) * .07;
          const collar = Math.exp(-(((radial - pupilRadius - .052) / .047) ** 2));
          const outerRing = smooth(.365, irisRadius, radial);
          const innerRing = smooth(pupilRadius - .013, pupilRadius + .02, radial);
          level = innerRing * (.66 + fibres + collar * .21 - outerRing * .43) * (.55 + s.globeLight * .45);
          level *= lidShadow;
          tone = 'iris';
          density = level * .74 + .15;
        } else {
          const rim = 1 - smooth(0, .15, fromLower);
          level = (.21 + s.globeLight * .8 - s.corner * .26) * lidShadow - Math.max(0, s.vessel - .93) * s.corner;
          tone = s.corner > .73 || rim * s.corner > .34 ? 'rim' : 'sclera';
          density = level * .76 + .07;
        }
        if (s.reflection > .15) {
          tone = 'highlight';
          level = .42 + s.reflection * .58;
          density = .38 + s.reflection * .59;
        }
      } else {
        const outside = -edge;
        const upperLid = fromUpper < fromLower;
        const stroke = 1 - smooth(.003, .034 + s.profile * .011, Math.abs(edge));
        const crease = upperLid ? 1 - smooth(.001, .022, Math.abs(outside - (.052 + s.profile * .075))) : 0;
        const falloff = 1 - smooth(.05, .21, outside);
        if (outside > .235) continue;
        level = (stroke * (.46 + .24 * s.profile) +
          crease * .29 * s.profile * lidOpacity + falloff * s.fold * .14 * lidOpacity) * (.48 + .52 * s.profile);
        density = stroke * .47 + crease * .26 + s.fold * .13;
      }

      const shade = Math.min(shadeCount - 1, Math.round(Math.max(0, level) * (shadeCount - 1)));
      if (shade < 1) continue;
      const letter = Math.max(0, Math.min(glyphs.length - 1,
        Math.round((density + (s.noise - .5) * .27) * (glyphs.length - 1))));
      strokes[tone][shade].push(glyphs[letter], s.left, s.top);
    }

    ctx.globalAlpha = .14 + .86 * smooth(0, .79, reveal);
    for (const [tone, shades] of Object.entries(strokes)) {
      for (let shade = 1; shade < shades.length; shade++) {
        if (!shades[shade].length) continue;
        ctx.fillStyle = ink[tone][shade];
        const marks = shades[shade];
        for (let i = 0; i < marks.length; i += 3) ctx.fillText(marks[i], marks[i + 1], marks[i + 2]);
      }
    }
    ctx.globalAlpha = 1;
  }

  resize();
  return { draw, resize };
}
