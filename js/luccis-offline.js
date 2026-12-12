import { openOfflineCharacterSheet } from './character-sheet-offline.js';
import { mountLuccis } from './luccis-page.js';
import { normalizeLuccis } from './luccis-rules.js';

await openOfflineCharacterSheet('luccis', normalizeLuccis, mountLuccis);
