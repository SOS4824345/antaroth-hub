import { createSeal } from '../../../js/observatorio-selo.js';
import { mountExperiment, roster } from '../experimento.js';
import { createEsotericField } from './campo.js';

const space = document.querySelector('#reef-water');
const canvas = document.querySelector('#reef-flow');
const byId = id => document.getElementById('reef-' + id);
const nodes = Array.from(space.querySelectorAll('[data-observe], [data-character]'));

for (const node of nodes) {
  const character = roster.find(item => item.id === (node.dataset.observe || node.dataset.character));
  node.firstElementChild.append(createSeal(character));
}

const reveal = createEsotericField(canvas, space, nodes);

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
    reveal(character, initial);
  },
});
