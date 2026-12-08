import { createSeal } from '../../../js/observatorio-selo.js';
import { mountExperiment, roster } from '../experimento.js';

const scene = document.querySelector('.watch-scene');
const altar = document.querySelector('#altar-seal');
const relay = document.querySelector('#relay');
const echo = document.querySelector('#relay-echo');
const name = document.querySelector('#watch-name');
const condition = document.querySelector('#watch-condition');
const defense = document.querySelector('#watch-defense');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const stations = new Map(
  [...scene.querySelectorAll('.station')].map(station => [station.querySelector('.station-name').textContent, station]),
);

for (const character of roster) {
  const station = stations.get(character.name);
  if (!station) continue;
  station.dataset.theme = character.theme;
  station.querySelector('.station-object').append(createSeal(character));
}

function writeScale(metric, [value, maximum]) {
  const display = document.querySelector('#watch-' + metric);
  display.textContent = value;
  const copy = document.createElement('span');
  copy.textContent = ' / ' + maximum;
  display.append(copy);
  display.closest('.reading-metric').style.setProperty('--ratio', (value / maximum * 100) + '%');
}

function trace(station) {
  const room = scene.getBoundingClientRect();
  const source = station.querySelector('.station-object').getBoundingClientRect();
  const sourceX = (source.left + source.width / 2 - room.left) / room.width * 1000;
  const pedestal = station.querySelector('.station-name').getBoundingClientRect();
  const sourceY = (pedestal.bottom + 3 - room.top) / room.height * 550;
  const bendX = (sourceX + 500) / 2;
  const geometry = 'M' + sourceX + ' ' + sourceY + ' Q' + sourceX + ' 430 ' + bendX + ' 438 T500 434';
  relay.setAttribute('d', geometry);
  echo.setAttribute('d', geometry);
}

let active;
let sequence = 0;

mountExperiment({
  onSelect(character, stats, { initial }) {
    name.textContent = character.name;
    condition.textContent = stats.condition;
    defense.textContent = stats.defense;
    writeScale('life', stats.life);
    writeScale('corruption', stats.corruption);
    scene.dataset.theme = character.theme;
    altar.replaceChildren(createSeal(character));
    active = stations.get(character.name);
    trace(active);
    cancelAnimationFrame(sequence);
    scene.classList.remove('relaying');
    if (!initial && !reducedMotion.matches) {
      sequence = requestAnimationFrame(() => {
        void relay.getBoundingClientRect();
        scene.classList.add('relaying');
      });
    }
  },
});

if (typeof ResizeObserver === 'function') {
  const resize = new ResizeObserver(() => {
    if (active) trace(active);
  });
  resize.observe(scene);
}
