import { find, showMessage } from './eblis-dom.js';
import { mobileDownload } from './eblis-mobile.js';
import { parseSheetBackup, serializeSheetSnapshot } from './sheet-format.js';
import { normalizeNyara } from './nyara-rules.js';

const id = 'nyara';
const format = data => serializeSheetSnapshot({ characterId: id, schemaVersion: 1, data });
const date = value => new Date(value).toLocaleString('pt-BR');

async function readBackup(file) {
  if (/\.html?$/i.test(file.name) || file.type === 'text/html') {
    if (file.size > 4 * 1024 * 1024) throw new Error('O arquivo HTML excede 4 MiB.');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    // O conteúdo de template é inerte e nunca é anexado ao DOM.
    const template = document.createElement('template');
    template.innerHTML = text;
    const blocks = template.content.querySelectorAll('script#embedded-data[type="application/json"]');
    if (blocks.length !== 1) throw new Error('O HTML precisa conter um único backup da ficha.');
    return parseSheetBackup(id, blocks[0].textContent);
  }
  return parseSheetBackup(id, file);
}

export function setupNyaraArchive(persistence, getSheet, replace, buildOffline) {
  const download = mobileDownload(() => persistence.markExported?.());
  const modal = find('backup-review');
  let pending;
  let operation = false;
  let historyGeneration = 0;
  const feedback = message => showMessage('archive-feedback', message);
  const scope = () => persistence.scope?.() ?? persistence;

  async function refreshHistory() {
    const generation = ++historyGeneration;
    const workspace = scope();
    const versions = await workspace.history();
    if (generation !== historyGeneration || scope() !== workspace) return;
    const list = find('history');
    const current = list.value;
    list.replaceChildren(new Option('Selecione uma revisão', ''), ...versions.map(version =>
      new Option('Revisão ' + version.revision + ' · ' + date(version.savedAt), version.revision)));
    if (versions.some(version => String(version.revision) === current)) list.value = current;
    find('restore').disabled = !list.value;
  }

  async function run(callback) {
    if (operation) return;
    operation = true;
    feedback('');
    try { await callback(); }
    catch (error) { feedback(error.message); }
    finally { operation = false; }
  }

  function preview(data, request, workspace) {
    if (scope() !== workspace) throw new Error('A origem da ficha mudou. Abra a prévia novamente.');
    pending = { ...request, workspace, expected: workspace.revision() };
    find('backup-title').textContent = request.version ? 'Revisar recuperação' : 'Revisar importação';
    find('backup-preview').textContent = JSON.stringify(data, null, 2);
    modal.showModal();
  }

  find('history').addEventListener('change', () => { find('restore').disabled = !find('history').value; });
  find('save-now').addEventListener('click', () => run(() => persistence.flush()));
  find('load-latest').addEventListener('click', () => run(async () => {
    if (persistence.pending() && !confirm('Descartar o rascunho aberto? Você pode exportá-lo antes.')) return;
    const workspace = scope();
    const latest = await workspace.reload();
    if (scope() === workspace) replace(latest?.data);
  }));
  for (const type of ['json', 'html']) {
    find('export-' + type).addEventListener('click', () => run(async () => {
      const snapshot = format(normalizeNyara(getSheet()));
      const blob = type === 'html' ? await buildOffline(snapshot) : new Blob([snapshot], { type: 'application/json' });
      download.prepare(blob, 'nyara-antaroth.' + type);
    }));
  }
  find('import-file').addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    run(async () => {
      const workspace = scope();
      const data = normalizeNyara((await readBackup(file)).data);
      await workspace.flush();
      preview(data, { data }, workspace);
    });
  });
  find('restore').addEventListener('click', () => run(async () => {
    const workspace = scope();
    const version = Number(find('history').value);
    await workspace.flush();
    const found = (await workspace.history()).find(item => item.revision === version);
    if (!found) throw new Error('Atualize a lista e selecione uma revisão disponível.');
    preview(normalizeNyara(found.data), { version }, workspace);
  }));
  find('apply-backup').addEventListener('click', () => run(async () => {
    if (!pending) return;
    const { data, version, expected, workspace } = pending;
    if (scope() !== workspace || workspace.revision() !== expected || (!workspace.offline && workspace.pending())) {
      modal.close();
      throw new Error('A ficha mudou durante a prévia. Abra a revisão novamente.');
    }
    try {
      const record = await (version ? workspace.restore(version, expected) : workspace.import(data, expected));
      if (scope() === workspace) replace(record.data);
    } finally {
      modal.close();
    }
  }));
  find('cancel-backup').addEventListener('click', () => modal.close());
  modal.addEventListener('close', () => { pending = null; });
  return () => refreshHistory().catch(error => feedback(error.message));
}
