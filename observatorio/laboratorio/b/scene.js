import { createSeal } from '../../../js/observatorio-selo.js';
import { mountExperiment, roster } from '../experimento.js';

const water = document.querySelector('#reef-water');
const canvas = document.querySelector('#reef-flow');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const byId = id => document.getElementById('reef-' + id);
const nodes = Array.from(water.querySelectorAll('[data-observe], [data-character]'));

for (const node of nodes) {
  const character = roster.find(item => item.id === (node.dataset.observe || node.dataset.character));
  node.firstElementChild.append(createSeal(character));
}

function createCurrent() {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const offsets = [0, .4, 1.6, 3.2, 2.6, .91, 4.8, 5.4];
  const depths = [
    [.12, .42, .14, '#73b6d23d'],
    [.48, .37, .16, '#659bbb22'],
    [.84, .32, .24, '#94ecd347'],
    [.67, .81, .19, '#1f668e45'],
  ];
  const specks = Array.from({ length: 63 }, (_, index) => ({
    x: (index * .61803398875) % 1,
    y: (index * .41421356237) % 1,
    r: .35 + (index % 9) * .16,
  }));
  const pointer = { x: .57, y: .46, active: false };
  const gaze = { x: .57, y: .46 };
  let active = 'eblis';
  let anchors = new Map();
  let width = 1;
  let height = 1;
  let time = 0;
  let lastFrame;
  let frame = 0;
  let pulseAge = 2;
  let spectrum = '#df9b8e';

  function geometry() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width || 1;
    height = bounds.height || 1;
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.ceil(width * density);
    canvas.height = Math.ceil(height * density);
    ctx.setTransform(density, 0, 0, density, 0, 0);
    anchors = new Map(nodes.map(node => {
      const rect = node.firstElementChild.getBoundingClientRect();
      return [node.dataset.observe || node.dataset.character, {
        x: rect.left - bounds.left + rect.width / 2,
        y: rect.top - bounds.top + rect.height / 2,
        r: rect.width / 2,
      }];
    }));
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    const driftX = (gaze.x - .5) * 59;
    const driftY = (gaze.y - .5) * 39;
    for (const [x, y, spread, color] of depths) {
      const cx = x * width + driftX * spread * 2;
      const cy = y * height + driftY * spread;
      const radius = Math.min(width, height * 2) * spread;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, '#8fefd300');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }
    const bend = (x, index, shift = 0) =>
      height * (.28 + index * .062)
      + Math.sin(x * 8.8 + time * .29 + offsets[index]) * (height * .084 + index * 2)
      + Math.sin(x * 16.4 - time * .38 + index * .62) * height * .042
      + driftY * (.22 + x * .72)
      + shift;

    // Crossing bands thicken at their crests, creating refracted surface light.
    for (const i of offsets.keys()) {
      const spectrumLine = ctx.createLinearGradient(0, height * .5, width, height * .28);
      spectrumLine.addColorStop(0, '#7be5df00');
      spectrumLine.addColorStop(.28, i % 2 ? '#6ae1db2b' : '#c2fff334');
      spectrumLine.addColorStop(.53, i % 2 ? '#88f0e652' : '#c0fbe667');
      spectrumLine.addColorStop(.79, i % 2 ? '#74cbcb51' : '#89f0dc36');
      spectrumLine.addColorStop(1, '#7ce5dd00');
      ctx.beginPath();
      ctx.moveTo(driftX * .35, bend(0, i));
      for (let j = 1; j <= 42; j++) {
        const x = j / 42;
        ctx.lineTo(x * width + driftX * (.35 - x), bend(x, i));
      }
      for (let j = 42; j >= 0; j--) {
        const x = j / 42;
        const crest = 2 + Math.sin(x * 13 + i * .7 + time * .21) ** 2 * (i % 3 ? 11 : 21);
        ctx.lineTo(x * width + driftX * (.35 - x), bend(x, i, crest));
      }
      ctx.closePath();
      ctx.fillStyle = spectrumLine;
      ctx.fill();
      ctx.strokeStyle = spectrumLine;
      ctx.lineWidth = .65;
      ctx.stroke();
    }

    // Filaments redirect toward the selected sphere.
    const selected = anchors.get(active);
    if (selected) {
      for (const [id, anchor] of anchors) {
        if (id === active) continue;
        const [dx, dy] = [selected.x - anchor.x, selected.y - anchor.y];
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const fromX = anchor.x + dx * .55 * anchor.r / length;
        const fromY = anchor.y + dy * .55 * anchor.r / length;
        const toX = selected.x - dx * .65 * selected.r / length;
        const toY = selected.y - dy * .65 * selected.r / length;
        const contour = ctx.createLinearGradient(fromX, fromY, toX, toY);
        contour.addColorStop(0, '#baf1df36');
        contour.addColorStop(.55, '#d8fff368');
        contour.addColorStop(1, spectrum + '86');
        ctx.lineWidth = 1.05;
        ctx.strokeStyle = contour;
        ctx.beginPath();
        ctx.moveTo(fromX, fromY);
        ctx.bezierCurveTo(fromX + dx * .42, fromY + dy * .72 + 33, toX - dx * .39, toY - dy * .38 + 14, toX, toY);
        ctx.stroke();
      }
      if (pulseAge < 1.25) {
        for (let index = 0; index < 2; index++) {
          const travel = Math.max(0, pulseAge - index * .12);
          const breath = selected.r * (1.03 + travel * 1.94);
          ctx.globalAlpha = Math.max(0, .57 - travel * .48);
          ctx.strokeStyle = spectrum;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(selected.x, selected.y, breath, breath * .68, -.2, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }

    ctx.fillStyle = '#d4ffe5';
    for (const p of specks) {
      const x = (p.x * width + driftX * p.r + Math.sin(time * .42 + p.x * 16) * 17 + width) % width;
      const y = p.y * height + Math.cos(time * .38 + p.x * 15) * p.r * 12;
      ctx.globalAlpha = .08 + p.r * .28;
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    frame = 0;
    if (document.hidden || motion.matches) return;
    const elapsed = lastFrame === undefined ? 32 : now - lastFrame;
    if (elapsed >= 30) {
      const step = Math.min(elapsed, 65) / 1000;
      lastFrame = now;
      time += step;
      pulseAge += step;
      gaze.x += ((pointer.active ? pointer.x : .56) - gaze.x) * .09;
      gaze.y += ((pointer.active ? pointer.y : .46) - gaze.y) * .09;
      draw();
    }
    resume();
  }

  function resume() {
    if (!frame && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
  }

  function regulate() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = undefined;
    if (!document.hidden) {
      if (motion.matches) {
        gaze.x = .57;
        gaze.y = .46;
        pulseAge = 2;
        time = 0;
        geometry();
      } else {
        resume();
      }
    }
  }

  water.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || motion.matches) return;
    const bounds = water.getBoundingClientRect();
    pointer.x = (event.clientX - bounds.left) / bounds.width;
    pointer.y = (event.clientY - bounds.top) / bounds.height;
    pointer.active = true;
  }, { passive: true });
  water.addEventListener('pointerleave', () => { pointer.active = false; });
  const observer = new ResizeObserver(geometry);
  observer.observe(water);
  document.addEventListener('visibilitychange', regulate);
  motion.addEventListener('change', regulate);
  geometry();
  resume();

  return (character, initial) => {
    active = character.id;
    spectrum = getComputedStyle(nodes.find(node => node.dataset.observe === active)).getPropertyValue('--accent').trim();
    pulseAge = initial || motion.matches ? 2 : 0;
    geometry();
  };
}

const engageCurrent = createCurrent();

mountExperiment({
  onSelect(character, stats, { initial }) {
    byId('name').textContent = character.name;
    byId('class').textContent = character.className || 'Classe a confirmar';
    byId('miniseal').replaceChildren(createSeal(character));
    byId('life').textContent = stats.life[0];
    byId('life-max').textContent = ' / ' + stats.life[1];
    byId('corruption').textContent = stats.corruption[0];
    byId('corruption-max').textContent = ' / ' + stats.corruption[1];
    byId('defense').textContent = stats.defense;
    byId('condition').textContent = stats.condition;
    engageCurrent(character, initial);
  },
});
