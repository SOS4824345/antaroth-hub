import { normalizeSheetData, requireCharacter, requireRevision } from './sheet-format.js';
import { saveSheet } from './sheets.js';

export function createSheetAutosave(characterId, { revision, delay = 450, onStatus, save = saveSheet }) {
  requireCharacter(characterId);
  requireRevision(revision);
  if (typeof onStatus !== 'function') throw new TypeError('Informe um callback para exibir o estado do salvamento.');

  let timer;
  let updatedRevision = revision;
  let draft = null;
  let active = null;
  let lastSaved = null;
  let failure = null;

  function reportError(error) {
    onStatus({
      state: error.code === 'CONFLICT' ? 'conflict' : 'error',
      code: error.code,
      message: error.message,
      actualRevision: error.actualRevision,
    });
  }

  async function drain() {
    while (draft) {
      const saving = draft;
      onStatus({ state: 'saving', message: 'Salvando ficha…' });

      try {
        lastSaved = await save(characterId, saving, updatedRevision);
      } catch (error) {
        failure = error;
        reportError(error);
        throw error;
      }

      updatedRevision = lastSaved.revision;
      if (draft === saving) draft = null;
    }

    onStatus({ state: 'saved', revision: updatedRevision, message: 'Ficha salva neste navegador.' });
    return lastSaved;
  }

  function flush() {
    clearTimeout(timer);
    if (active) return active;
    if (!draft) return Promise.resolve(lastSaved);

    failure = null;
    // O callback de estado pode consultar flush sem criar uma segunda gravação.
    active = Promise.resolve().then(drain).finally(() => { active = null; });
    return active;
  }

  function schedule(data) {
    try {
      draft = normalizeSheetData(data);
    } catch (error) {
      reportError(error);
      throw error;
    }

    if (failure) {
      reportError(failure);
      return;
    }

    onStatus({ state: 'pending', message: 'Há alterações aguardando salvamento.' });
    clearTimeout(timer);
    timer = setTimeout(() => {
      // A rejeição também é divulgada pelo callback exigido no contrato.
      flush().catch(() => {});
    }, delay);
  }

  return { schedule, flush, getDraft: () => structuredClone(draft) };
}
