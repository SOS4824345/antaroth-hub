import { buildCharacterOfflineHTML } from './eblis-export.js';
import { openLocalSheet } from './sheet-local-session.js';
import { serializeSheetSnapshot } from './sheet-format.js';
import { loadSheet } from './sheets.js';
import { getPreference } from './storage.js';


export async function openCharacterSheet({ id, normalize, validate, mount, cloudConfig, entry, sources, stylesheets, assetPaths }) {
  const root = new URL('../', import.meta.url);
  let report = () => {};
  const snapshotFor = data => serializeSheetSnapshot({ characterId: id, schemaVersion: 1, data });
  const { local, initial, fault } = await openLocalSheet(id, normalize, snapshotFor, status => report(status));
  let pilot;
  let cloud;
  let cached;
  let pilotError;

  if (cloudConfig) {
    try {
      const [{ createCharacterPilot }, { createCharacterCloud }, { createCharacterSyncStore }] = await Promise.all([
        import('./eblis-sync.js'), import('./eblis-cloud-api.js'), import('./eblis-sync-store.js'),
      ]);
      cloud = createCharacterCloud(cloudConfig, {
        characterId: id, identifier: id + '@antaroth.invalid', validateDocument: validate,
      });
      pilot = createCharacterPilot(cloud, {
        local, readLocal: () => loadSheet(id), replace: data => report.replaceSheet(data), report: status => report(status),
      }, id, (project, accountId) => createCharacterSyncStore(project, accountId, id, normalize));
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

  report = mount(cached?.cached ? cached.record?.data : fault ? null : initial?.data,
    persistence, snapshot => buildCharacterOfflineHTML(root, snapshot,
      document.documentElement.dataset.motion === 'reduced', { id, entry, sources, stylesheets, assetPaths }));
  report(cached?.cached ? { state: 'ready', message: 'Cópia vinculada neste dispositivo.' }
    : fault ? { state: 'unavailable', message: fault.message }
    : { state: initial ? 'saved' : 'ready', message: pilotError
      ? 'Sincronização indisponível. A ficha local continua disponível.'
      : initial ? 'Ficha salva neste dispositivo.' : 'As alterações serão salvas neste dispositivo.' });
  document.querySelector('#sync-not-configured').hidden = Boolean(cloudConfig);
  pilot?.mount();
  if (pilot && cloudConfig.communications === true) {
    import('./character-comms.js').then(module => module.mountCharacterComms(cloud)).catch(() => {
      // As mensagens não interferem na abertura nem no salvamento da ficha.
    });
  }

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
}
