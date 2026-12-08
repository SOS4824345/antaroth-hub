import { buildOfflineHTML } from './eblis-export.js';
import { elementSnapshot, normalizeEblis } from './eblis-import.js';
import { mountEblis } from './eblis-page.js';
import { openLocalSheet } from './sheet-local-session.js';
import { getPreference } from './storage.js';
import { loadSheet } from './sheets.js';
import { eblisCloudConfig } from './eblis-cloud-config.js';

const id = 'eblis';
const root = new URL('../', import.meta.url);
let report = () => {};
const { initial, fault, local } = await openLocalSheet(id, normalizeEblis, elementSnapshot, status => report(status));

let pilot;
let cloud;
let cached;
let pilotError;
if (eblisCloudConfig) {
  try {
    const [{ createEblisPilot }, { createEblisCloud }] = await Promise.all([
      import('./eblis-sync.js'), import('./eblis-cloud-api.js'),
    ]);
    cloud = createEblisCloud(eblisCloudConfig);
    pilot = createEblisPilot(cloud, {
      local,
      readLocal: () => loadSheet(id),
      replace: data => report.replaceSheet?.(data),
      report: status => report(status),
    });
    cached = await pilot.restoreVisit();
  } catch (error) {
    pilotError = error;
  }
}
const persistence = {};
for (const method of ['schedule', 'flush', 'pending', 'revision', 'history', 'import', 'restore', 'reload']) {
  persistence[method] = (...args) => (pilot?.persistence ?? local)[method](...args);
}

report = mountEblis(cached?.cached ? cached.record?.data : fault ? null : initial?.data, persistence, snapshot =>
  buildOfflineHTML(root, snapshot, document.documentElement.dataset.motion === 'reduced'));
report(cached?.cached ? { state: 'ready', message: 'Cópia vinculada neste dispositivo.' } :
  fault ? { state: 'unavailable', message: fault.message } : initial ?
  { state: 'saved', message: 'Ficha salva neste navegador.' } :
  { state: 'ready', message: 'Ficha pronta para preencher. As alterações serão salvas neste navegador.' });
pilot?.mount();
if (pilot && eblisCloudConfig.communications === true) {
  import('./character-comms.js').then(module => module.mountCharacterComms(cloud)).catch(() => {
    // As mensagens não interferem na abertura nem no salvamento da ficha.
  });
}
if (pilotError) {
  const message = document.querySelector('#archive-feedback');
  message.textContent = 'Não foi possível iniciar a sincronização. A ficha local continua disponível.';
  message.hidden = false;
}
if (pilot && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('eblis-offline-worker.js', root)).catch(() => {
    console.info('A ficha pode continuar na aba atual. A abertura offline não pôde ser preparada.');
  });
}

try {
  if ((await getPreference('reduceMotion')) === true) document.documentElement.dataset.motion = 'reduced';
} catch {
  // O CSS ainda segue a preferência de movimento do sistema.
}
