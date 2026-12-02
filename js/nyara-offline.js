import { openOfflineCharacterSheet } from './character-sheet-offline.js';
import { mountNyara } from './nyara-page.js';
import { normalizeNyara } from './nyara-rules.js';

await openOfflineCharacterSheet('nyara', normalizeNyara, mountNyara);
