import { normalizeEblis } from './eblis-import.js';
import { SheetError, normalizeSheetData } from './sheet-format.js';
import { runSheetTransaction as runTransaction } from './sheets.js';
import { requestResult } from './storage.js';

const workspace = 'syncWorkspaces';
const history = 'syncHistory';
const backups = 'syncSafetyBackups';
const same = (first, second) => JSON.stringify(first) === JSON.stringify(second);
const now = () => new Date().toISOString();

function conflict() {
  return new SheetError('CONFLICT', 'Outra aba atualizou a ficha. Exporte seu rascunho ou carregue a versão salva.');
}

export function createEblisSyncStore(project, accountId) {
  return createCharacterSyncStore(project, accountId, 'eblis', normalizeEblis);
}

export function createCharacterSyncStore(project, accountId, characterId, normalize) {
  const canonical = data => normalizeSheetData(normalize(data));
  const fresh = canonical(null);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(accountId)) {
    throw new SheetError('INVALID_ACCOUNT', 'Conta inválida para armazenamento local.');
  }
  const id = [project, accountId, characterId];
  const range = () => IDBKeyRange.bound([...id, 0], [...id, Number.MAX_SAFE_INTEGER]);
  const get = transaction => requestResult(transaction.objectStore(workspace).get(id));
  const put = (transaction, state) => requestResult(transaction.objectStore(workspace).put(state));

  async function backup(transaction, state, reason, source = null) {
    await requestResult(transaction.objectStore(backups).add({
      project, accountId, characterId, id: crypto.randomUUID(), savedAt: now(), reason, state, source,
    }));
  }

  async function append(transaction, state, data, reason) {
    const record = { project, accountId, characterId, revision: state.revision + 1, schemaVersion: 1, data, savedAt: now(), reason };
    Object.assign(state, { revision: record.revision, record });
    const versions = transaction.objectStore(history);
    await requestResult(versions.add(record));
    const keys = await requestResult(versions.getAllKeys(range()));
    for (const key of keys.slice(0, Math.max(0, keys.length - 30))) {
      await requestResult(versions.delete(key));
    }
    return record;
  }

  function enqueue(state, data, reason) {
    const operation = { id: crypto.randomUUID(), expectedRevision: null, data, reason };
    const last = state.queue.at(-1);
    if (reason === 'save' && last?.reason === 'save' && last.expectedRevision === null) state.queue.pop();
    state.queue.push(operation);
  }

  return {
    load: () => runTransaction(workspace, 'readonly', get),

    history: () => runTransaction(history, 'readonly', async transaction =>
      (await requestResult(transaction.objectStore(history).getAll(range())))
        .filter(record => record.data !== null).reverse()),

    attach(remote, source = null, expectedOrigin = source?.revision ?? 0) {
      const cloud = { ...remote, data: remote.data === null ? null : canonical(remote.data) };
      const local = source ? canonical(source.data) : null;
      return runTransaction([workspace, history, backups, 'sheetDocuments'], 'readwrite', async transaction => {
        const existing = await get(transaction);
        if (existing) return existing;
        const original = await requestResult(transaction.objectStore('sheetDocuments').get(characterId));
        if ((original?.revision ?? 0) !== expectedOrigin) {
          throw new SheetError('LINK_ORIGIN_CHANGED', 'A ficha local mudou. Revise a origem antes de sincronizar.');
        }
        const state = { project, accountId, characterId, revision: 0, record: null, base: cloud, queue: [], conflict: null, rejected: null };
        if (source) {
          await backup(transaction, state, 'initial-migration', source);
          if (local && !same(local, cloud.data ?? fresh)) {
            await append(transaction, state, local, 'migration');
            enqueue(state, local, cloud.revision === 0 ? 'migrate' : 'resolve');
          }
        }
        if (!state.record && cloud.data !== null) await append(transaction, state, cloud.data, 'sync');
        await put(transaction, state);
        return state;
      });
    },

    save(data, expectedRevision, reason = 'save') {
      const next = canonical(data);
      return runTransaction([workspace, history, backups], 'readwrite', async transaction => {
        const state = await get(transaction);
        if (!state || state.revision !== expectedRevision) throw conflict();
        if (same(state.record?.data ?? fresh, next) && (reason === 'save' || !state.record)) {
          return state.record ?? { revision: state.revision, data: null };
        }
        if (reason === 'import' || reason === 'restore') await backup(transaction, state, reason);
        const record = await append(transaction, state, next, reason);
        enqueue(state, next, reason);
        await put(transaction, state);
        return record;
      });
    },

    observe(remote) {
      const cloud = { ...remote, data: remote.data === null ? null : canonical(remote.data) };
      return runTransaction([workspace, history], 'readwrite', async transaction => {
        const state = await get(transaction);
        if (state?.conflict && cloud.revision > state.conflict.revision) {
          // Renova a comparação sem rebasear a edição nem mexer no envio pendente.
          state.conflict = cloud;
          await put(transaction, state);
        }
        if (!state || state.queue.length || cloud.revision <= state.base.revision) return state;
        state.base = cloud;
        if (!same(state.record?.data ?? null, cloud.data)) await append(transaction, state, cloud.data, 'sync');
        await put(transaction, state);
        return state;
      });
    },

    prepare() {
      return runTransaction(workspace, 'readwrite', async transaction => {
        const state = await get(transaction);
        const head = state?.queue[0];
        if (!head || state.conflict || state.rejected) return null;
        if (head.expectedRevision === null) {
          head.expectedRevision = state.base.revision;
          await put(transaction, state);
        }
        return head;
      });
    },

    async acknowledge(operation, result) {
      return runTransaction(workspace, 'readwrite', async transaction => {
        const state = await get(transaction);
        if (state?.queue[0]?.id !== operation.id) return state;
        state.queue.shift();
        state.base = { revision: result.revision, data: operation.data, savedAt: result.savedAt };
        await put(transaction, state);
        return state;
      });
    },

    block(operation, { remote = null, message = null }) {
      const cloud = remote && { ...remote, data: remote.data === null ? null : canonical(remote.data) };
      return runTransaction(workspace, 'readwrite', async transaction => {
        const state = await get(transaction);
        if (state?.queue[0]?.id !== operation.id) return state;
        if (cloud && (!state.conflict || state.conflict.revision <= cloud.revision)) state.conflict = cloud;
        if (!cloud && !state.conflict) state.rejected = message;
        await put(transaction, state);
        return state;
      });
    },

    resolve(remote, expectedLocal, keepLocal) {
      const cloud = { ...remote, data: remote.data === null ? null : canonical(remote.data) };
      return runTransaction([workspace, history, backups], 'readwrite', async transaction => {
        const state = await get(transaction);
        if (!state || state.revision !== expectedLocal || (!state.conflict && !state.rejected)
          || cloud.revision < Math.max(state.base.revision, state.conflict?.revision ?? 0)) throw conflict();
        await backup(transaction, state, 'sync-resolution', cloud);
        state.queue = [];
        state.conflict = null;
        state.rejected = null;
        state.base = cloud;
        if (keepLocal) {
          if (!same(state.record?.data ?? null, cloud.data)) enqueue(state, state.record.data, 'resolve');
        } else if (!same(state.record?.data ?? null, cloud.data)) {
          await append(transaction, state, cloud.data, 'sync');
        }
        await put(transaction, state);
        return state;
      });
    },
  };
}
