import { normalizeEblis } from './eblis-import.js';
import { mountEblis } from './eblis-page.js';
import { parseSheetBackup } from './sheet-format.js';

const initial = await parseSheetBackup('eblis', document.querySelector('#embedded-data').textContent);
const template = document.documentElement.cloneNode(true);
document.querySelector('#save-now').textContent = 'Registrar nesta sessão';
let report = () => {};
let draft = null;
let revision = 1;
let timer;
let exported = true;
const versions = [{ revision, savedAt: new Date().toISOString(), data: normalizeEblis(initial.data) }];

function save(data, expected) {
  if (expected !== revision) throw new Error('A ficha mudou desde a prévia. Revise a versão atual.');
  const current = versions[0];
  if (JSON.stringify(data) === JSON.stringify(current.data)) return current;
  const next = { revision: ++revision, savedAt: new Date().toISOString(), data };
  versions.unshift(next);
  if (versions.length > 30) versions.pop();
  exported = false;
  report({ state: 'saved', message: 'Ficha atualizada nesta sessão offline. Exporte um novo arquivo para preservar as alterações.' });
  return next;
}

function flush() {
  clearTimeout(timer);
  if (!draft) return versions[0];
  const current = draft;
  draft = null;
  return save(current, revision);
}

const persistence = {
  offline: true,
  schedule(data) {
    draft = normalizeEblis(data);
    report({ state: 'pending', message: 'Alterações na sessão offline. Exporte um novo arquivo para preservá-las.' });
    clearTimeout(timer);
    timer = setTimeout(flush, 450);
  },
  flush,
  pending: () => draft !== null || !exported,
  markExported() { exported = true; },
  revision: () => revision,
  history: () => versions,
  import: save,
  restore(version, expected) {
    const source = versions.find(item => item.revision === version);
    if (!source) throw new Error('A versão solicitada não está no histórico da sessão.');
    return save(source.data, expected);
  },
};

report = mountEblis(initial.data, persistence, snapshot => {
  template.querySelector('#embedded-data').textContent = snapshot;
  return new Blob(['<!doctype html>\n' + template.outerHTML], { type: 'text/html' });
});
report({ state: 'ready', message: 'Cópia offline. O histórico desta sessão fica em memória. Exporte um novo HTML para guardar suas alterações.' });
