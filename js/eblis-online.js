import { buildOfflineHTML } from './eblis-export.js';
import { elementSnapshot, normalizeEblis } from './eblis-import.js';
import { mountEblis } from './eblis-page.js';
import { createSheetAutosave } from './sheet-autosave.js';
import { getPreference } from './storage.js';
import { importSheetBackup, listSheetVersions, loadSheet, restoreSheetVersion } from './sheets.js';
import { eblisCloudConfig } from './eblis-cloud-config.js';

const id = 'eblis';
const root = new URL('../', import.meta.url);
let initial;
let fault;
let invalidDraft;
let session;
let revision = 0;
let report = () => {};
let unsaved = false;

function initializeSession(record) {
  revision = record?.revision ?? 0;
  fault = null;
  invalidDraft = null;
  unsaved = false;
  session = createSheetAutosave(id, {
    revision,
    onStatus(status) {
      if (status.state === 'saved') {
        revision = status.revision;
        if (invalidDraft) {
          report({ state: 'error', message: invalidDraft.message });
          return;
        }
        unsaved = false;
      }
      report(status);
    },
  });
}

try {
  initial = await loadSheet(id);
  normalizeEblis(initial?.data); // Nunca habilita gravar sobre um formato que não abriu.
  initializeSession(initial);
} catch (error) {
  fault = error;
}

const local = {
  schedule(data) {
    unsaved = true;
    if (fault) {
      report({ state: 'unavailable', message: fault.message + ' Exporte o rascunho para guardá-lo.' });
      return;
    }
    try {
      invalidDraft = null;
      session.schedule(data);
    } catch (error) {
      invalidDraft = error;
      throw error;
    }
  },
  flush() {
    if (fault || invalidDraft) return Promise.reject(fault ?? invalidDraft);
    return session.flush();
  },
  pending: () => unsaved,
  revision: () => revision,
  history: () => listSheetVersions(id),
  async import(data, expected) {
    if (fault) throw fault;
    const imported = await importSheetBackup(id, elementSnapshot(data), expected);
    initializeSession(imported);
    report({ state: 'saved', message: 'Importação concluída e salva neste navegador.' });
    return imported;
  },
  async restore(version, expected) {
    if (fault) throw fault;
    const restored = await restoreSheetVersion(id, version, expected);
    initializeSession(restored);
    report({ state: 'saved', message: 'Recuperação concluída e salva neste navegador.' });
    return restored;
  },
  async reload() {
    const latest = await loadSheet(id);
    normalizeEblis(latest?.data);
    initializeSession(latest);
    report({ state: latest ? 'saved' : 'ready', message: latest ? 'Revisão salva carregada.' : 'Ficha pronta para preencher.' });
    return latest;
  },
};

let pilot;
let cached;
let pilotError;
if (eblisCloudConfig) {
  try {
    const [{ createEblisPilot }, { createEblisCloud }] = await Promise.all([
      import('./eblis-sync.js'), import('./eblis-cloud-api.js'),
    ]);
    pilot = createEblisPilot(createEblisCloud(eblisCloudConfig), {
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
