import { openCharacterSheet } from './character-sheet-online.js';
import { mountLuccis } from './luccis-page.js';
import { normalizeLuccis, validateLuccis } from './luccis-rules.js';
import { luccisCloudConfig } from './luccis-cloud-config.js';

await openCharacterSheet({
  id: 'luccis', normalize: normalizeLuccis, validate: validateLuccis, mount: mountLuccis, cloudConfig: luccisCloudConfig,
  entry: 'js/luccis-offline.js',
  sources: ['js/luccis-offline.js', 'js/luccis-page.js', 'js/luccis-rules.js', 'js/luccis-abilities.js',
    'js/lexoh-rules.js', 'js/character-sheet-offline.js', 'js/nyara-page.js', 'js/nyara-rules.js',
    'js/nyara-archive.js', 'js/eblis-dom.js', 'js/eblis-mobile.js', 'js/eblis-rules.js', 'js/sheet-format.js',
    'js/sheet-inventory.js', 'data/characters.js'],
  stylesheets: ['css/themes.css', 'css/character-symbol.css', 'css/nyara.css', 'css/luccis.css'],
  assetPaths: { '../assets/art/luccis-astrum.webp': ['assets/art/luccis-astrum.webp', 'image/webp'] },
});
