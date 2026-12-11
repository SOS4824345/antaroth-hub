import { openCharacterSheet } from './character-sheet-online.js';
import { mountLexoh } from './lexoh-page.js';
import { normalizeLexoh, validateLexoh } from './lexoh-rules.js';
import { lexohCloudConfig } from './lexoh-cloud-config.js';

await openCharacterSheet({
  id: 'lexoh', normalize: normalizeLexoh, validate: validateLexoh, mount: mountLexoh, cloudConfig: lexohCloudConfig,
  entry: 'js/lexoh-offline.js',
  sources: ['js/lexoh-offline.js', 'js/lexoh-page.js', 'js/lexoh-rules.js', 'js/lexoh-import.js',
    'js/character-sheet-offline.js', 'js/nyara-page.js', 'js/nyara-rules.js', 'js/nyara-archive.js',
    'js/eblis-dom.js', 'js/eblis-mobile.js', 'js/eblis-rules.js', 'js/sheet-format.js', 'js/sheet-inventory.js', 'data/characters.js'],
  stylesheets: ['css/themes.css', 'css/character-symbol.css', 'css/nyara.css', 'css/lexoh.css'],
});
