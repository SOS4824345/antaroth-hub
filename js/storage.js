const databaseName = 'antaroth-hub';
const databaseVersion = 3;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(databaseName, databaseVersion);
    let blocked = false;

    request.addEventListener('blocked', () => {
      blocked = true;
      reject(new DOMException('Feche as outras abas de Antaroth e tente novamente.', 'UpgradeBlockedError'));
    });

    request.addEventListener('upgradeneeded', ({ oldVersion }) => {
      // Uma tentativa já reportada como bloqueada não deve migrar em segundo plano.
      if (blocked) {
        request.transaction.abort();
        return;
      }

      const database = request.result;
      if (oldVersion < 1) {
        database.createObjectStore('preferences');
        database.createObjectStore('characterSheets', { keyPath: 'characterId' });
      }
      if (oldVersion < 2) {
        database.createObjectStore('sheetDocuments', { keyPath: 'characterId' });
        database.createObjectStore('sheetHistory', { keyPath: ['characterId', 'revision'] });
        database.createObjectStore('sheetSafetyBackups', { keyPath: ['characterId', 'reason'] });
      }
      if (oldVersion < 3) {
        database.createObjectStore('syncWorkspaces', { keyPath: ['project', 'accountId', 'characterId'] });
        database.createObjectStore('syncHistory', { keyPath: ['project', 'accountId', 'characterId', 'revision'] });
        database.createObjectStore('syncSafetyBackups', { keyPath: ['project', 'accountId', 'characterId', 'id'] });
      }
    });

    request.addEventListener('success', () => {
      const database = request.result;
      database.addEventListener('versionchange', () => database.close());
      if (blocked) database.close();
      else resolve(database);
    });
    request.addEventListener('error', () => reject(request.error));
  });
}

export function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result), { once: true });
    request.addEventListener('error', () => reject(request.error), { once: true });
  });
}

// Os callbacks encadeiam apenas pedidos do próprio IndexedDB. O resultado é
// publicado depois do commit, incluindo quando a transação tem várias escritas.
export async function runTransaction(storeNames, mode, operation) {
  const database = await openDatabase();

  try {
    const transaction = database.transaction(storeNames, mode);
    const completion = new Promise((resolve, reject) => {
      transaction.addEventListener('complete', resolve, { once: true });
      transaction.addEventListener('abort', () => {
        reject(transaction.error ?? new DOMException('Transação interrompida.', 'AbortError'));
      }, { once: true });
    });
    // O aborto pode chegar antes de o callback terminar.
    completion.catch(() => {});

    try {
      const result = await operation(transaction);
      await completion;
      return result;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        // A transação pode já ter sido encerrada pelo navegador.
      }
      await completion.catch(() => {});
      throw error;
    }
  } finally {
    database.close();
  }
}

export function getPreference(key) {
  return runTransaction('preferences', 'readonly', (transaction) => {
    return requestResult(transaction.objectStore('preferences').get(key));
  });
}

export function setPreference(key, value) {
  return runTransaction('preferences', 'readwrite', (transaction) => {
    return requestResult(transaction.objectStore('preferences').put(value, key));
  });
}
