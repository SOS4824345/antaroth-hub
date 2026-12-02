import { parseSheetBackup } from './sheet-format.js';

export async function openOfflineCharacterSheet(id, normalize, mount) {
  const data = document.querySelector('#embedded-data');
  const template = document.documentElement.cloneNode(true);
  const initial = normalize((await parseSheetBackup(id, data.textContent)).data);
  document.querySelector('#save-now').textContent = 'Registrar nesta sessão';
  let report = () => {};
  let pending;
  let timer;
  let exported = true;
  let revision = 1;
  const versions = [{ revision, savedAt: new Date().toISOString(), data: initial }];

  function save(next, expected) {
    if (expected !== revision) throw new Error('A ficha mudou durante a prévia.');
    const clean = normalize(next);
    if (JSON.stringify(versions[0].data) === JSON.stringify(clean)) return versions[0];
    const record = { revision: ++revision, savedAt: new Date().toISOString(), data: clean };
    versions.unshift(record);
    if (versions.length > 30) versions.pop();
    exported = false;
    report({ state: 'saved', message: 'Alteração nesta sessão offline. Exporte a ficha para preservá-la.' });
    return record;
  }

  function flush() {
    clearTimeout(timer);
    const record = pending ? save(pending, revision) : versions[0];
    pending = null;
    return record;
  }

  report = mount(initial, {
    offline: true,
    schedule(next) {
      pending = normalize(next);
      clearTimeout(timer);
      timer = setTimeout(flush, 450);
      report({ state: 'pending', message: 'Alteração pendente nesta sessão offline.' });
    },
    flush, pending: () => Boolean(pending) || !exported,
    revision: () => revision, history: () => versions, markExported: () => { exported = true; },
    import: save,
    restore(version, expected) {
      const record = versions.find(item => item.revision === version);
      if (!record) throw new Error('Este histórico não contém a revisão selecionada.');
      return save(record.data, expected);
    },
  }, snapshot => {
    template.querySelector('#embedded-data').textContent = snapshot;
    return new Blob(['<!doctype html>\n' + template.outerHTML], { type: 'text/html' });
  });
  report({ state: 'ready', message: 'Sessão offline. Exporte um novo HTML ou JSON para guardar suas alterações.' });
}
