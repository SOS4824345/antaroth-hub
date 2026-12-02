import { openOfflineCharacterSheet } from './character-sheet-offline.js';
import { mountLexoh } from './lexoh-page.js';
import { normalizeLexoh } from './lexoh-rules.js';

await openOfflineCharacterSheet('lexoh', normalizeLexoh, mountLexoh);
