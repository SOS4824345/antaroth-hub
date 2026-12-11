import { openCharacterSheet } from './character-sheet-online.js';
import { mountNyara } from './nyara-page.js';
import { normalizeNyara, validateNyara } from './nyara-rules.js';
import { nyaraCloudConfig } from './nyara-cloud-config.js';

await openCharacterSheet({
  id: 'nyara', normalize: normalizeNyara, validate: validateNyara, mount: mountNyara, cloudConfig: nyaraCloudConfig,
  entry: 'js/nyara-offline.js',
  sources: ['js/nyara-offline.js', 'js/character-sheet-offline.js', 'js/nyara-page.js', 'js/nyara-rules.js',
    'js/nyara-archive.js', 'js/eblis-dom.js', 'js/eblis-mobile.js', 'js/eblis-rules.js',
    'js/sheet-format.js', 'js/sheet-inventory.js', 'data/characters.js'],
  stylesheets: ['css/themes.css', 'css/character-symbol.css', 'css/nyara.css'],
});
