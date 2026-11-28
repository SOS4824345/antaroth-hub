import { characters } from '../data/characters.js';
import { configureCharacterPanel } from './characters.js';
import { configureMotion } from './settings.js';
import { configureWheel } from './wheel.js';

const wheel = document.querySelector('#character-wheel');
const panel = document.querySelector('#selected-character');
const dialog = document.querySelector('#sheet-dialog');
const selectCharacter = configureCharacterPanel(panel, dialog);

configureWheel(wheel, characters, selectCharacter);

document.querySelector('.skip-link').addEventListener('click', (event) => {
  const selected = wheel.querySelector('[aria-checked="true"]');
  if (!selected) return;
  event.preventDefault();
  selected.focus();
});

configureMotion(document.querySelector('#reduce-motion'), document.querySelector('#settings-status'));
