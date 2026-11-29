import { createEblisSyncStore } from './eblis-sync-store.js';
import { createSheetAutosave } from './sheet-autosave.js';

const retryable = new Set(['NETWORK', 'SESSION_EXPIRED', 'SESSION_CHANGED', 'RATE_LIMIT']);

export function createEblisSyncSession(accountId, cloud, initial, options) {
  return createCharacterSyncSession(accountId, cloud, initial, options, 'eblis', createEblisSyncStore);
}

export function createCharacterSyncSession(accountId, cloud, initial, { onStatus, onChange }, characterId, createStore) {
  const store = createStore(cloud.project, accountId);
  let current = initial;
  let revision = initial.revision;
  let visiting = true;
  let dirty = false;
  let active;
  let retryAt = 0;
  let delay = 1000;
  let lastError;

  function publish() {
    if (!visiting || dirty) return;
    if (current.conflict) {
      onStatus({ state: 'cloud-conflict', message: 'Salvo neste dispositivo. Compare as versões para retomar a sincronização.' });
    } else if (current.rejected || (lastError && !retryable.has(lastError.code))) {
      onStatus({ state: 'error', message: 'A cópia local foi preservada. ' + (current.rejected ?? lastError.message) });
    } else if (current.queue.length) {
      const detail = cloud.accountId !== accountId || lastError?.code === 'SESSION_EXPIRED'
        ? ' Entre novamente para enviar as alterações.' : '';
      onStatus({ state: 'queued', message: 'Salvo neste dispositivo · aguardando sincronização.' + detail });
    } else if (cloud.accountId === accountId && !lastError && current.base.revision > 0) {
      onStatus({ state: 'cloud', message: 'Salvo na nuvem.' });
    } else {
      let message = cloud.authenticated && !lastError
        ? 'A ficha na nuvem está vazia. As alterações serão salvas a partir deste dispositivo.'
        : 'Ficha vinculada. As alterações serão salvas neste dispositivo.';
      if (current.base.revision) {
        message = cloud.authenticated
          ? 'Cópia neste dispositivo. A nuvem está temporariamente indisponível.'
          : 'Cópia neste dispositivo. Entre para verificar a versão da nuvem.';
      }
      onStatus({ state: 'ready', message });
    }
  }

  function newAutosave() {
    return createSheetAutosave(characterId, {
      revision,
      save: (_id, data, expected) => store.save(data, expected),
      onStatus(status) {
        if (!visiting) return;
        if (status.state !== 'saved') {
          onStatus(status);
          return;
        }
        revision = status.revision;
        dirty = false;
        onStatus({ state: 'queued', message: 'Salvo neste dispositivo · verificando a sincronização.' });
        kick(true);
      },
    });
  }
  let autosave = newAutosave();

  function update(next) {
    if (!visiting || !next) return;
    current = next;
    if (!dirty && next.revision !== revision) {
      if (onChange(next.record) === false) return;
      revision = next.revision;
      autosave = newAutosave();
    }
    publish();
  }

  async function drain() {
    let state = await store.load();
    if (!visiting || !state) return;
    update(state);
    if (cloud.accountId !== accountId) return;
    const observed = await cloud.read(accountId);
    if (!visiting || cloud.accountId !== accountId) return;
    if (observed.revision < state.base.revision) {
      throw new Error('A versão recebida da nuvem é anterior à última confirmação. Nenhum envio foi feito.');
    }
    lastError = null;
    state = await store.observe(observed);
    update(state);
    while (visiting && cloud.accountId === accountId) {
      const operation = await store.prepare();
      if (!operation || !visiting) break;
      let result;
      try {
        result = await cloud.write(operation, accountId);
      } catch (error) {
        if (!visiting) return;
        if (!error.definitive) throw error;
        update(await store.block(operation, { message: error.message }));
        break;
      }
      if (!visiting) return;
      if (result.status === 'conflict') {
        const remote = await cloud.read(accountId);
        if (!visiting) return;
        if (remote.revision < result.currentRevision) throw new Error('A leitura da nuvem está defasada. Tente sincronizar de novo.');
        update(await store.block(operation, { remote }));
        break;
      }
      if (result.revision !== operation.expectedRevision + 1) {
        throw new Error('A confirmação da nuvem não corresponde ao envio. A alteração continua na fila.');
      }
      update(await store.acknowledge(operation, result));
      if (result.currentRevision > result.revision) {
        // Uma confirmação repetida pode corresponder a uma revisão antiga.
        const remote = await cloud.read(accountId);
        if (!visiting) return;
        update(await store.observe(remote));
      }
    }
    delay = 1000;
    retryAt = 0;
  }

  function kick(force = false) {
    if (!visiting || active || (!force && Date.now() < retryAt)) return active;
    active = drain().catch(error => {
      lastError = error;
      retryAt = Date.now() + delay;
      delay = Math.min(delay * 2, 60000);
      publish();
    }).finally(() => { active = null; });
    return active;
  }

  async function explicit(data, expected, reason) {
    if (dirty) throw new Error('Salve a edição desta aba antes de substituir a ficha.');
    const record = await store.save(data, expected, reason);
    const next = await store.load();
    if (dirty) {
      kick(true);
      throw new Error('Uma edição começou durante a operação. O rascunho desta aba continua disponível para exportação.');
    }
    revision = record.revision;
    autosave = newAutosave();
    current = next;
    publish();
    kick(true);
    return record;
  }

  return {
    accountId,
    kick,
    stop() { visiting = false; },
    snapshot: () => current,
    persistence: {
      schedule(data) {
        dirty = true;
        autosave.schedule(data);
      },
      flush: () => autosave.flush(),
      pending: () => dirty,
      revision: () => revision,
      history: store.history,
      import: (data, expected) => explicit(data, expected, 'import'),
      async restore(version, expected) {
        const selected = (await store.history()).find(candidate => candidate.revision === version);
        if (!selected || selected.data === null) throw new Error('Essa versão não contém uma ficha recuperável.');
        return explicit(selected.data, expected, 'restore');
      },
      async reload() {
        current = await store.load();
        dirty = false;
        revision = current.revision;
        autosave = newAutosave();
        publish();
        return current.record;
      },
    },
    restoreRemote: (data, expected) => explicit(data, expected, 'restore'),
    async resolve(remote, expected, keepLocal) {
      update(await store.resolve(remote, expected, keepLocal));
      kick(true);
    },
  };
}
