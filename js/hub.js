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

const link = document.querySelector('#observatory-link');
if (link) {
  import('../observatorio/camara/config.js')
    .then(({ observerConfig }) => { if (observerConfig) link.hidden = false; })
    .catch(() => {});
  const root = document.documentElement;
  let leaving = false;
  link.addEventListener('click', event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (leaving) return;
    const destination = new URL(link.href);
    if (root.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      destination.searchParams.set('motion', 'still');
      location.assign(destination);
      return;
    }
    leaving = true;
    root.classList.add('observatory-exit');
    setTimeout(() => location.assign(destination), 340);
  });
  window.addEventListener('pageshow', () => {
    root.classList.remove('observatory-exit');
    leaving = false;
  });
}
