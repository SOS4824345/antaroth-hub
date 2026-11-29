import { createSheetAutosave } from './sheet-autosave.js';
import { importSheetBackup, listSheetVersions, loadSheet, restoreSheetVersion } from './sheets.js';

export async function openLocalSheet(id, normalize, encodeSnapshot, report) {
  let initial;
  let fault;
  let invalidDraft;
  let session;
  let revision = 0;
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
    normalize(initial?.data); // Nunca habilita gravar sobre um formato que não abriu.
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
      const imported = await importSheetBackup(id, encodeSnapshot(data), expected);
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
      normalize(latest?.data);
      initializeSession(latest);
      report({ state: latest ? 'saved' : 'ready', message: latest ? 'Revisão salva carregada.' : 'Ficha pronta para preencher.' });
      return latest;
    },
  };
  return { local, initial, fault };
}
