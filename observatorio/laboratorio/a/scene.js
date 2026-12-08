import { createSeal } from '../../../js/observatorio-selo.js';
import { mountExperiment, roster } from '../experimento.js';

const instrument = document.querySelector('.instrument');
const optics = instrument.querySelector('.optics');
const deck = instrument.querySelector('.instrument-deck');
const tuning = instrument.querySelector('[data-tuning-rail]');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const compact = matchMedia('(max-width: 530px)');

function placeTuning() {
  const focused = tuning.contains(document.activeElement) ? document.activeElement : null;
  if (compact.matches) deck.before(tuning.parentElement);
  else deck.after(tuning.parentElement);
  focused?.focus({ preventScroll: true });
}
compact.addEventListener('change', placeTuning);
placeTuning();
const svgNamespace = 'http://www.w3.org/2000/svg';

function svg(parent, tag, attributes) {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  parent.append(element);
  return element;
}

const detents = optics.querySelector('[data-ticks]');
for (let index = 0; index < 90; index++) {
  svg(detents, 'line', {
    x1: 310, y1: index % 5 === 0 ? 51 : 52, x2: 310, y2: index % 5 === 0 ? 71 : 61,
    stroke: index % 5 === 0 ? '#e0d4a7' : '#849789',
    'stroke-width': index % 5 === 0 ? 2 : .85,
    transform: `rotate(${index * 4} 310 310)`,
  });
}
for (const angle of [0, 35, 70, 105, 140, 175, 210, 245, 280, 315]) {
  svg(detents, 'circle', { cx: 310, cy: 81, r: 1.65, fill: '#afad8a', transform: `rotate(${angle} 310 310)` });
}
const bolts = optics.querySelector('[data-bolts]');
for (const angle of [45, 135, 225, 315]) {
  const bolt = svg(bolts, 'g', { transform: `rotate(${angle} 310 310)` });
  svg(bolt, 'circle', { cx: 310, cy: 31, r: 7, fill: '#24332c', stroke: '#b4ad8d', 'stroke-width': 1.1 });
  svg(bolt, 'path', { d: 'M306 31h8m-4-4v8', stroke: '#b4ad8d', opacity: .73 });
}
const blades = optics.querySelector('[data-blades]');
for (let index = 0; index < 9; index++) {
  const radial = svg(blades, 'g', { transform: `rotate(${index * 40} 310 310)` });
  svg(radial, 'path', {
    d: 'M310 89C392 88 465 128 497 191 436 167 381 176 351 212L310 269 265 211 241 135Z',
    fill: 'url(#blade)', stroke: '#7b9692', 'stroke-width': .8,
  });
}

const gauges = {};
for (const key of ['life', 'corruption']) {
  const rail = instrument.querySelector(`.rail-${key}`);
  const gauge = rail.querySelector('.gauge');
  gauges[key] = [];
  for (let count = 0; count < 20; count++) {
    const segment = document.createElement('span');
    gauge.append(segment);
    gauges[key].push(segment);
  }
}

const available = [];
for (const character of roster) {
  const stop = document.createElement('li');
  stop.className = 'tuning-stop';
  stop.dataset.theme = character.theme;
  const label = document.createElement('span');
  label.textContent = character.name;
  const ready = character.available;
  const handle = document.createElement(ready ? 'button' : 'span');
  handle.className = 'tuning-handle';
  handle.append(createSeal(character), label);
  if (ready) {
    handle.type = 'button';
    handle.dataset.observe = character.id;
    available.push(handle);
  } else {
    const pending = document.createElement('small');
    pending.textContent = 'Em preparo';
    handle.append(pending);
    stop.classList.add('tuning-pending');
  }
  stop.append(handle);
  tuning.append(stop);
}

const readouts = Object.fromEntries(
  [...instrument.querySelectorAll('[data-readout]')].map(node => [node.dataset.readout, node])
);
const seal = instrument.querySelector('[data-instrument-seal]');
const glare = optics.querySelector('.lens-glare');
let current = 0;
let shutter;
let gesture;

function selectRelative(direction, from = current) {
  available[(from + direction + available.length) % available.length].click();
}

tuning.addEventListener('keydown', event => {
  if (!available.includes(event.target) || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const step = event.key === 'ArrowRight' ? 1 : -1;
  selectRelative(step, available.indexOf(event.target));
  available[current].focus();
});

optics.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  optics.setPointerCapture(event.pointerId);
  if (!reducedMotion.matches) optics.dataset.tuning = '';
});
optics.addEventListener('pointerup', event => {
  if (gesture?.id !== event.pointerId) return;
  const delta = event.clientX - gesture.x;
  const rise = Math.abs(event.clientY - gesture.y);
  releaseOptics();
  if (Math.abs(delta) >= 38 && rise <= Math.abs(delta) * .8) selectRelative(delta < 0 ? 1 : -1);
});
function releaseOptics() {
  gesture = null;
  delete optics.dataset.tuning;
  optics.style.removeProperty('--drag');
}

optics.addEventListener('lostpointercapture', releaseOptics);
reducedMotion.addEventListener('change', () => {
  if (!reducedMotion.matches) return;
  shutter?.cancel();
  optics.style.removeProperty('--drag');
  glare.style.translate = '';
});
optics.addEventListener('pointermove', event => {
  if (reducedMotion.matches) return;
  if (gesture?.id === event.pointerId) {
    const displacement = Math.max(-24, Math.min(24, (gesture.x - event.clientX) * .22));
    optics.style.setProperty('--drag', `${displacement}deg`);
  }
  if (event.pointerType !== 'mouse') return;
  const bounds = optics.getBoundingClientRect();
  const x = ((event.clientX - bounds.x) / bounds.width - .5) * 22;
  const y = ((event.clientY - bounds.y) / bounds.height - .5) * 22;
  glare.style.translate = `${x}px ${y}px`;
});
optics.addEventListener('pointerleave', () => { glare.style.translate = ''; });

function updateGauge(key, [value, limit]) {
  readouts[key].textContent = `${value} / ${limit}`;
  const count = Math.round(value / limit * 20);
  gauges[key].forEach((segment, index) => segment.classList.toggle('energized', index < count));
}

mountExperiment({
  onSelect(character, stats, { initial }) {
    current = available.findIndex(button => button.dataset.observe === character.id);
    instrument.dataset.theme = character.theme;
    optics.style.setProperty('--detent', `${current * 42}deg`);
    seal.replaceChildren(createSeal(character));
    readouts.name.textContent = character.name;
    readouts.class.textContent = character.className || 'Classe a confirmar';
    readouts.defense.textContent = stats.defense;
    readouts.condition.textContent = stats.condition;
    updateGauge('life', stats.life);
    updateGauge('corruption', stats.corruption);
    if (initial || reducedMotion.matches) return;
    shutter?.cancel();
    shutter = blades.animate([
      { transform: 'rotate(0) scale(1)' },
      { transform: 'rotate(-13deg) scale(.49)', offset: .37 },
      { transform: 'rotate(0) scale(1)' },
    ], { duration: 560, easing: 'cubic-bezier(.35,.05,.25,1)' });
  },
});
