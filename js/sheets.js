import { requestResult, runTransaction } from './storage.js';
import {
  SheetError,
  migrateLegacyRecord,
  normalizeSheetData,
  parseSheetBackup,
  requireCharacter,
  requireRevision,
  serializeSheetSnapshot,
  sheetSchemaVersion,
} from './sheet-format.js';

const stores = ['characterSheets', 'sheetDocuments', 'sheetHistory', 'sheetSafetyBackups'];
const historyLimit = 30;

function translateStorageError(error) {
  if (error instanceof SheetError) return error;

  const cause = { cause: error };
  switch (error?.name) {
    case 'QuotaExceededError':
      return new SheetError('STORAGE_FULL', 'O armazenamento local está cheio. Exporte suas fichas e libere espaço antes de tentar novamente.', cause);
    case 'UpgradeBlockedError':
      return new SheetError('UPDATE_BLOCKED', 'Outra aba está bloqueando a atualização do armazenamento. Feche as outras abas de Antaroth e tente novamente.', cause);
    case 'VersionError':
      return new SheetError('UPDATE_REQUIRED', 'O armazenamento foi atualizado. Recarregue a página para abrir a versão atual do hub.', cause);
    case 'SecurityError':
    case 'NotAllowedError':
    case 'InvalidStateError':
    case 'TypeError':
      return new SheetError('STORAGE_UNAVAILABLE', 'O armazenamento local está indisponível. Confira as permissões do navegador e tente novamente.', cause);
    default:
      return new SheetError('STORAGE_FAILURE', 'O navegador não concluiu a operação de armazenamento. Tente novamente antes de fechar a ficha.', cause);
  }
}

async function transact(storeNames, mode, operation) {
  try {
    return await runTransaction(storeNames, mode, operation);
  } catch (error) {
    throw translateStorageError(error);
  }
}

export { transact as runSheetTransaction };

function historyRange(characterId) {
  return IDBKeyRange.bound([characterId, 0], [characterId, Number.MAX_SAFE_INTEGER]);
}

async function putSafetyBackup(transaction, characterId, reason, record) {
  const snapshot = { characterId, reason, createdAt: new Date().toISOString(), record };
  await requestResult(transaction.objectStore('sheetSafetyBackups').put(snapshot));
}

async function putVersion(transaction, characterId, data, revision, reason) {
  requireRevision(revision);
  const record = {
    characterId,
    schemaVersion: sheetSchemaVersion,
    revision,
    savedAt: new Date().toISOString(),
    reason,
    data,
  };
  const history = transaction.objectStore('sheetHistory');
  await requestResult(transaction.objectStore('sheetDocuments').put(record));
  await requestResult(history.put(record));

  const keys = await requestResult(history.getAllKeys(historyRange(characterId)));
  for (const key of keys.slice(0, Math.max(0, keys.length - historyLimit))) {
    await requestResult(history.delete(key));
  }
  return record;
}

async function readCurrent(transaction, characterId) {
  const document = await requestResult(transaction.objectStore('sheetDocuments').get(characterId));
  if (document) {
    if (document.schemaVersion !== sheetSchemaVersion) {
      throw new SheetError('UNSUPPORTED_SCHEMA', 'Esta ficha usa uma versão de dados incompatível. Seus dados foram preservados.');
    }
    return document;
  }

  const legacy = await requestResult(transaction.objectStore('characterSheets').get(characterId));
  if (!legacy) return null;

  const data = migrateLegacyRecord(legacy, characterId);
  await putSafetyBackup(transaction, characterId, 'migration', legacy);
  return putVersion(transaction, characterId, data, 1, 'migration');
}

// A leitura da revisão e a gravação ocorrem na mesma transação. Uma segunda
// aba com a revisão antiga recebe um conflito, mesmo após gravar simultaneamente.
async function writeSheet(characterId, expectedRevision, getData, reason) {
  requireCharacter(characterId);
  requireRevision(expectedRevision);

  return transact(stores, 'readwrite', async (transaction) => {
    const current = await readCurrent(transaction, characterId);
    const actualRevision = current?.revision ?? 0;
    if (actualRevision !== expectedRevision) {
      const error = new SheetError('CONFLICT', 'A ficha foi atualizada em outra aba ou sessão. Consulte a versão mais recente antes de gravar suas alterações.');
      error.actualRevision = actualRevision;
      throw error;
    }

    const data = await getData(transaction);
    if (current && JSON.stringify(current.data) === JSON.stringify(data)) return current;

    if (current && reason === 'import') {
      await putSafetyBackup(transaction, characterId, 'import', current);
    }
    return putVersion(transaction, characterId, data, actualRevision + 1, reason);
  });
}

export async function loadSheet(characterId) {
  requireCharacter(characterId);
  return transact(stores, 'readwrite', (transaction) => readCurrent(transaction, characterId));
}

export async function saveSheet(characterId, data, expectedRevision) {
  const normalized = normalizeSheetData(data);
  return writeSheet(characterId, expectedRevision, () => normalized, 'save');
}

export async function listSheetVersions(characterId) {
  requireCharacter(characterId);
  return transact(stores, 'readwrite', async (transaction) => {
    await readCurrent(transaction, characterId);
    const history = await requestResult(transaction.objectStore('sheetHistory').getAll(historyRange(characterId)));
    return history.reverse();
  });
}

export async function restoreSheetVersion(characterId, revision, expectedRevision) {
  requireRevision(revision);
  return writeSheet(characterId, expectedRevision, async (transaction) => {
    const version = await requestResult(transaction.objectStore('sheetHistory').get([characterId, revision]));
    if (!version) throw new SheetError('VERSION_NOT_FOUND', 'A versão solicitada não está no histórico desta ficha.');
    if (version.schemaVersion !== sheetSchemaVersion) {
      throw new SheetError('UNSUPPORTED_SCHEMA', 'A versão solicitada usa um formato de dados incompatível.');
    }
    return normalizeSheetData(version.data);
  }, 'restore');
}

export async function exportSheetBackup(characterId) {
  const record = await loadSheet(characterId);
  if (!record) throw new SheetError('SHEET_NOT_FOUND', 'Ainda não existe uma ficha salva para exportar.');
  return new Blob([serializeSheetSnapshot(record)], { type: 'application/json' });
}

export function inspectSheetBackup(characterId, source) {
  return parseSheetBackup(characterId, source);
}

export async function importSheetBackup(characterId, source, expectedRevision) {
  const { data } = await parseSheetBackup(characterId, source);
  return writeSheet(characterId, expectedRevision, () => data, 'import');
}

export async function getSheetSafetyBackup(characterId, reason) {
  requireCharacter(characterId);
  if (reason !== 'import' && reason !== 'migration') {
    throw new SheetError('INVALID_BACKUP', 'Selecione um backup preventivo de importação ou de migração.');
  }
  const store = 'sheetSafetyBackups';
  const result = await transact(store, 'readonly', (transaction) => {
    return requestResult(transaction.objectStore(store).get([characterId, reason]));
  });
  return result ?? null;
}
