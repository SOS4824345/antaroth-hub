// Soft vapor, optical traces and color from existing character seals.
const haze = [
  { x: .28, y: .38, width: .47, height: .31, slope: -.22, opacity: .56, phase: .1, color: '#7c6c9c' },
  { x: .49, y: .61, width: .62, height: .32, slope: -.12, opacity: .55, phase: 2.9, color: '#b0a0cb' },
  { x: .73, y: .37, width: .40, height: .29, slope: -.23, opacity: .65, phase: 1.6, color: '#b8a3c0' },
  { x: .53, y: .76, width: .60, height: .18, slope: -.04, opacity: .37, phase: 4.6, color: '#8b6fa5' },
  { x: .85, y: .44, width: .32, height: .23, slope: .29, opacity: .34, phase: 3.7, color: '#d0bbd9' },
];
const home = { x: .52, y: .45 };
const getId = node => node.dataset.observe || node.dataset.character;

function hexChannels(value, fallback) {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return fallback;
  return [1, 3, 5].map(offset => Number.parseInt(value.slice(offset, offset + 2), 16));
}

const rgba = (channels, alpha) => 'rgba(' + channels.map(Math.round).join(',') + ',' + alpha + ')';

function makeVapor(color, phase) {
  const stamp = document.createElement('canvas');
  stamp.width = 384;
  stamp.height = 176;
  const brush = stamp.getContext('2d');
  if (!brush) return stamp;

  // Irregular, overlapping lobes form one continuous wisp on a small surface.
  const channels = hexChannels(color, [179, 157, 208]);
  for (let i = 0; i < 15; i++) {
    const u = (i + .5) / 15;
    const x = 30 + u * 324;
    const y = 88 + Math.sin(u * 5.4 + phase) * 20 + Math.sin(u * 11.8 + phase * 2) * 7;
    const radius = 26 + Math.sin(u * Math.PI) * (26 + 9 * Math.cos(i * 2.3 + phase));
    const weight = Math.sin(u * Math.PI) * .12 + .028;
    const falloff = brush.createRadialGradient(x, y, 0, x, y, radius);
    falloff.addColorStop(0, rgba(channels, weight));
    falloff.addColorStop(.38, rgba(channels, weight * .65));
    falloff.addColorStop(1, rgba(channels, 0));
    brush.fillStyle = falloff;
    brush.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return stamp;
}

export function createEsotericField(canvas, space, nodes) {
  let paint;
  try {
    paint = canvas.getContext('2d');
  } catch {
    return () => {};
  }
  if (!paint) return () => {};

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const gaze = { ...home };
  const pointer = { ...home, present: false };
  const vapor = haze.map(layer => makeVapor(layer.color, layer.phase));
  const measure = new Map();
  let width = 0;
  let height = 0;
  let active = 'eblis';
  let wanted = [223, 155, 142];
  let tint = [...wanted];
  let frame = 0;
  let lastFrame;
  let elapsed = 0;
  let response = 1;

  function drawMist(dx, dy) {
    haze.forEach((layer, index) => {
      const wind = Math.sin(elapsed * .17 + layer.phase);
      const breadth = layer.width * width;
      const depth = layer.height * height;
      paint.save();
      paint.translate(layer.x * width + dx * .45 + wind * 26, layer.y * height + dy * .59 + wind * 12);
      paint.rotate(layer.slope + wind * .027);
      paint.globalAlpha = layer.opacity;
      paint.drawImage(vapor[index], -breadth, -depth, breadth * 2, depth * 2);
      paint.restore();
    });
  }

  function drawHalo(source, dx, dy) {
    const { x, y, radius } = source;
    paint.save();
    paint.translate(x + dx * .2, y + dy * .27);
    paint.rotate(-.45);
    paint.scale(Math.max(radius * 4.5, width * .21), Math.max(radius * 2.6, height * .27));
    const ambient = paint.createRadialGradient(0, 0, 0, 0, 0, 1);
    ambient.addColorStop(0, rgba(tint, .16));
    ambient.addColorStop(.48, rgba(tint, .075));
    ambient.addColorStop(1, rgba(tint, 0));
    paint.fillStyle = ambient;
    paint.fillRect(-1, -1, 2, 2);
    paint.restore();
  }

  function drawSightlines(source) {
    const { x, y, radius } = source;
    for (const [id, target] of measure) {
      if (id === active || !target.ready) continue;
      const distance = Math.hypot(target.x - x, target.y - y);
      if (distance <= radius + target.radius + 10) continue;
      const along = [(target.x - x) / distance, (target.y - y) / distance];
      const start = [x + radius * along[0], y + radius * along[1]];
      const end = [target.x - target.radius * along[0], target.y - target.radius * along[1]];
      const line = paint.createLinearGradient(...start, ...end);
      line.addColorStop(0, rgba(tint, .28));
      line.addColorStop(.48, '#e4d1f028');
      line.addColorStop(1, '#dad2e500');
      paint.beginPath();
      paint.moveTo(...start);
      paint.lineTo(...end);
      paint.lineWidth = .8;
      paint.strokeStyle = line;
      paint.stroke();
    }

    const span = radius * 1.15;
    const pulse = (1 - response) ** 2;
    paint.save();
    paint.translate(x, y);
    paint.rotate(-.45);
    paint.strokeStyle = '#e5d6eb92';
    paint.lineWidth = .8;
    for (const start of [-.4, 2.68]) {
      paint.beginPath();
      paint.arc(0, 0, span, start, start + 1.18);
      paint.stroke();
    }
    if (pulse > 0) {
      paint.strokeStyle = rgba(tint, pulse * .5);
      paint.beginPath();
      paint.ellipse(0, 0, span + response * radius * .89, span + response * radius * .62, .16, -1.2, 3.33);
      paint.stroke();
    }
    paint.restore();
  }

  function draw() {
    const dx = (gaze.x - home.x) * 53;
    const dy = (gaze.y - home.y) * 36;
    paint.clearRect(0, 0, width, height);
    drawMist(dx, dy);
    const source = measure.get(active);
    if (!source) return;
    drawHalo(source, dx, dy);
    drawSightlines(source);
  }

  function scheduleFrame() {
    if (!frame && width && height && !document.hidden && !motion.matches) {
      frame = requestAnimationFrame(advance);
    }
  }

  function locate() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = space.clientHeight ? bounds.height : 0;
    if (!width || !height) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = undefined;
      return;
    }
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    const pixels = [Math.ceil(width * density), Math.ceil(height * density)];
    if (canvas.width !== pixels[0] || canvas.height !== pixels[1]) {
      canvas.width = pixels[0];
      canvas.height = pixels[1];
      paint.setTransform(pixels[0] / width, 0, 0, pixels[1] / height, 0, 0);
    }

    measure.clear();
    for (const node of nodes) {
      const globe = node.firstElementChild;
      if (!globe) continue;
      const area = globe.getBoundingClientRect();
      const scale = Number.parseFloat(getComputedStyle(node).getPropertyValue('--reef-scale')) || 1;
      measure.set(getId(node), {
        x: area.left - bounds.left + area.width / 2,
        y: area.top - bounds.top + area.height / 2,
        radius: globe.offsetWidth * scale / 2,
        ready: node.hasAttribute('data-observe'),
      });
    }
    if (!document.hidden) draw();
    scheduleFrame();
  }

  function advance(timestamp) {
    frame = 0;
    if (document.hidden || motion.matches || !width || !height) return;
    const interval = lastFrame === undefined ? 32 : timestamp - lastFrame;
    if (interval >= 29) {
      lastFrame = timestamp;
      const step = Math.min(interval, 66) / 1000;
      elapsed += step;
      response = Math.min(1, response + step / .63);
      const target = pointer.present ? pointer : home;
      const soften = 1 - Math.exp(-step * 3.15);
      gaze.x += (target.x - gaze.x) * soften;
      gaze.y += (target.y - gaze.y) * soften;
      tint = tint.map((channel, index) => channel + (wanted[index] - channel) * soften);
      draw();
    }
    scheduleFrame();
  }

  function regulate() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = undefined;
    if (document.hidden) return;
    if (motion.matches) {
      Object.assign(gaze, home);
      elapsed = 0;
      response = 1;
      tint = [...wanted];
    }
    locate();
  }

  space.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || motion.matches || !width || !height) return;
    const bounds = canvas.getBoundingClientRect();
    pointer.x = (event.clientX - bounds.left) / width;
    pointer.y = (event.clientY - bounds.top) / height;
    pointer.present = true;
  }, { passive: true });
  space.addEventListener('pointerleave', () => { pointer.present = false; });
  document.addEventListener('visibilitychange', regulate);
  motion.addEventListener('change', regulate);
  if (typeof ResizeObserver === 'function') new ResizeObserver(locate).observe(space);
  else addEventListener('resize', locate);
  locate();

  return (character, initial) => {
    active = character.id;
    const node = nodes.find(item => getId(item) === active);
    if (node) wanted = hexChannels(getComputedStyle(node).getPropertyValue('--accent').trim(), wanted);
    if (initial || motion.matches) tint = [...wanted];
    response = initial || motion.matches ? 1 : 0;
    locate();
  };
}
