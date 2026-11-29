import { buildCharacterOfflineHTML } from './eblis-export.js';
import { mountNyara } from './nyara-page.js';
import { normalizeNyara, validateNyara } from './nyara-rules.js';
import { nyaraCloudConfig } from './nyara-cloud-config.js';
import { openLocalSheet } from './sheet-local-session.js';
import { serializeSheetSnapshot } from './sheet-format.js';
import { loadSheet } from './sheets.js';
import { getPreference } from './storage.js';

const id = 'nyara';
const root = new URL('../', import.meta.url);
let report = () => {};
const snapshotFor = data => serializeSheetSnapshot({ characterId: id, schemaVersion: 1, data });
const { local, initial, fault } = await openLocalSheet(id, normalizeNyara, snapshotFor, status => report(status));
let pilot;
let cached;
let pilotError;

if (nyaraCloudConfig) {
  try {
    const [{ createCharacterPilot }, { createCharacterCloud }, { createCharacterSyncStore }] = await Promise.all([
      import('./eblis-sync.js'), import('./eblis-cloud-api.js'), import('./eblis-sync-store.js'),
    ]);
    const cloud = createCharacterCloud(nyaraCloudConfig, {
      characterId: id, identifier: 'nyara@antaroth.invalid', validateDocument: validateNyara,
    });
    pilot = createCharacterPilot(cloud, {
      local, readLocal: () => loadSheet(id), replace: data => report.replaceSheet(data), report: status => report(status),
    }, id, (project, accountId) => createCharacterSyncStore(project, accountId, id, normalizeNyara));
    cached = await pilot.restoreVisit();
  } catch (error) {
    pilotError = error;
    pilot = undefined;
  }
}

const persistence = { scope: () => pilot?.persistence ?? local };
for (const method of ['schedule', 'flush', 'pending', 'revision', 'history', 'import', 'restore', 'reload']) {
  persistence[method] = (...args) => persistence.scope()[method](...args);
}

report = mountNyara(cached?.cached ? cached.record?.data : fault ? null : initial?.data,
  persistence, snapshot => buildCharacterOfflineHTML(root, snapshot, document.documentElement.dataset.motion === 'reduced', {
    id,
    entry: 'js/nyara-offline.js',
    sources: ['js/nyara-offline.js', 'js/nyara-page.js', 'js/nyara-rules.js', 'js/nyara-archive.js',
      'js/eblis-dom.js', 'js/eblis-mobile.js', 'js/eblis-rules.js', 'js/sheet-format.js', 'data/characters.js'],
    stylesheets: ['css/themes.css', 'css/character-symbol.css', 'css/nyara.css'],
  }));
report(cached?.cached ? { state: 'ready', message: 'Cópia vinculada neste dispositivo.' }
  : fault ? { state: 'unavailable', message: fault.message }
  : { state: initial ? 'saved' : 'ready', message: pilotError
    ? 'Sincronização indisponível. A ficha local continua disponível.'
    : initial ? 'Ficha salva neste dispositivo.' : 'As alterações serão salvas neste dispositivo.' });
document.querySelector('#sync-not-configured').hidden = Boolean(nyaraCloudConfig);
pilot?.mount();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('eblis-offline-worker.js', root)).catch(() => {
    // A edição e o salvamento local continuam disponíveis na aba atual.
  });
}
try {
  if ((await getPreference('reduceMotion')) === true) document.documentElement.dataset.motion = 'reduced';
} catch {
  // O CSS ainda segue a preferência de movimento do sistema.
}
