import { setupCombat } from './eblis-combat.js';
import { setupLiturgy } from './eblis-liturgy.js';
import { setupRecords } from './eblis-records.js';
import { elementSnapshot, inspectEblisFile, normalizeEblis, previewEblis } from './eblis-import.js';
import { derived, inventoryState } from './eblis-rules.js';
import { display, el, find, numberOf, option, setValue, showMessage } from './eblis-dom.js';
import { mobileDownload, setupMobileSheet, smallSheet } from './eblis-mobile.js';
import { inventoryLoadNotice } from './sheet-inventory.js';

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function mountEblis(initial, persistence, exportHTML) {
  let sheet = normalizeEblis(initial);
  let review;
  let historyRequest = 0;
  const dialog = find('review-dialog');
  const prepared = mobileDownload(() => persistence.markExported?.());

  function commit(change, { records = false, quiet = false } = {}) {
    const result = change(sheet);
    if (result === false) return false;
    if (!quiet) render(records);
    try {
      persistence.schedule(sheet);
    } catch (error) {
      showMessage('save-status', error.message);
    }
    return result;
  }

  const combat = setupCombat(() => sheet, commit);
  const liturgy = setupLiturgy(() => sheet, commit);
  const records = setupRecords(() => sheet, commit);
  if (smallSheet.matches) find('skill-ledger').open = false;
  document.querySelector('.tabs a[href="#pericias"]').addEventListener('click', () => { find('skill-ledger').open = true; });

  function render(full = false) {
    const current = derived(sheet);
    const stock = inventoryState(sheet, current);
    setValue(find('identification'), sheet.identification.name);
    setValue(find('level'), sheet.resources.level);
    if (full) {
      setValue(find('conditions'), sheet.conditions);
      setValue(find('notes'), sheet.notes);
      records.render(sheet, current, stock);
    } else records.renderStatus(sheet, stock);
    combat(sheet, current, stock.main);
    liturgy(sheet);
  }

  find('identification').addEventListener('input', () => commit(current => {
    current.identification.name = find('identification').value;
  }, { quiet: true }));
  find('level').addEventListener('change', () => {
    const input = find('level');
    if (input.validity.valid && numberOf(input) != null) {
      commit(current => { current.resources.level = numberOf(input); }, { records: true });
    } else setValue(input, sheet.resources.level);
  });
  for (const id of ['conditions', 'notes']) {
    find(id).addEventListener('input', () => commit(current => { current[id] = find(id).value; }, { quiet: true }));
  }

  async function refreshHistory() {
    const requestId = ++historyRequest;
    const list = find('history');
    try {
      const versions = await persistence.history();
      if (requestId !== historyRequest) return;
      const previous = list.value;
      list.replaceChildren(option('', 'Selecione uma versão'), ...versions.map(version => {
        const when = new Date(version.savedAt).toLocaleString('pt-BR');
        return option(version.revision, 'Revisão ' + version.revision + ' · ' + when);
      }));
      if (versions.some(version => String(version.revision) === previous)) list.value = previous;
    } catch (error) {
      if (requestId === historyRequest) showMessage('archive-feedback', error.message);
    }
  }

  function status(state) {
    showMessage('save-status', state.message);
    find('save-status').dataset.status = state.state;
    const quick = find('quick-save-status');
    quick.dataset.status = state.state;
    quick.textContent = {
      ready: 'Pronta', pending: 'Alterações pendentes', saving: 'Salvando…',
      saved: 'Salvo', conflict: 'Conflito entre abas', error: 'Falha ao salvar', unavailable: 'Salvamento indisponível',
      cloud: 'Salvo na nuvem', queued: 'Aguardando sincronização', 'cloud-conflict': 'Conflito de sincronização',
    }[state.state] ?? '';
    if (persistence.offline && state.state === 'saved') quick.textContent = 'Atualizado nesta sessão';
    const mobileSave = find('mobile-save-indicator');
    mobileSave.dataset.status = state.state;
    mobileSave.textContent = quick.textContent;
    find('mobile-live-status').textContent = smallSheet.matches && find('arquivo').hidden ? state.message : '';
    if (state.state === 'saved') refreshHistory();
    if (persistence.reload) find('load-latest').hidden = !['conflict', 'unavailable'].includes(state.state);
  }

  function showReview(title, data, action) {
    review = action;
    const { records: entries, differences } = previewEblis(data);
    find('review-title').textContent = title;
    const content = find('review-content');
    content.replaceChildren(el('p', data.identification.name + ' · nível ' + data.resources.level +
      ' · PV ' + display(data.resources.life) + ' · Corrupção ' + data.resources.corruption));
    if (entries.length) content.append(el('p', entries.map(([name, count]) => name + ': ' + count).join(' · ')));
    const dogmas = Object.values(data.dogmas).filter(entry => entry?.known).length;
    content.append(el('p', dogmas + ' dogmas registrados. Os saldos ausentes permanecem em aberto.'));
    const stock = inventoryState(data);
    const loadNotice = inventoryLoadNotice(stock.main);
    if (loadNotice) content.append(el('p', loadNotice, 'note'));
    if (stock.bag.excess || stock.arcana.excess) {
      content.append(el('p', 'Há marcações incompatíveis com o nível. Os registros serão preservados para revisão.', 'state'));
    }
    if (data.legacy) {
      content.append(el('p', 'Campos ausentes usam o espaço em branco ou os valores de partida da ficha.', 'note'));
    }
    if (differences.length) {
      content.append(el('p', 'Valores do arquivo que diferem do cálculo padrão e serão preservados:'));
      const list = el('ul');
      list.append(...differences.map(value => el('li', value)));
      content.append(list);
    }
    content.append(el('p', 'A ficha atual ficará no histórico se houver uma revisão salva.', 'note'));
    showMessage('review-error', '');
    dialog.showModal();
  }

  async function guarded(id, action) {
    const control = find(id);
    control.disabled = true;
    try {
      await action();
    } catch (error) {
      showMessage(dialog.open ? 'review-error' : 'archive-feedback', error.message);
      if (error.code === 'CONFLICT') status({ state: 'conflict', message: error.message });
    } finally {
      control.disabled = false;
    }
  }

  find('save-now').addEventListener('click', () => guarded('save-now', async () => {
    persistence.schedule(sheet);
    await persistence.flush();
    await refreshHistory();
  }));
  find('load-latest').addEventListener('click', () => guarded('load-latest', async () => {
    if (!persistence.reload || !window.confirm('Carregar a revisão salva e descartar o rascunho desta aba? Exporte o rascunho antes se precisar dele.')) return;
    const latest = await persistence.reload();
    sheet = normalizeEblis(latest?.data);
    render(true);
    await refreshHistory();
  }));
  find('import-file').addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    guarded('import-file', async () => {
      const next = await inspectEblisFile(file);
      await persistence.flush();
      const revision = persistence.revision();
      showReview('Revisar importação', next, async () => {
        const imported = await persistence.import(next, revision);
        sheet = normalizeEblis(imported.data);
      });
    });
  });
  find('restore').addEventListener('click', () => guarded('restore', async () => {
    const version = Number(find('history').value);
    if (!version) return;
    await persistence.flush();
    const revision = persistence.revision();
    const source = (await persistence.history()).find(candidate => candidate.revision === version);
    if (!source) throw new Error('Esta versão já saiu do histórico.');
    showReview('Revisar recuperação', normalizeEblis(source.data), async () => {
      const restored = await persistence.restore(version, revision);
      sheet = normalizeEblis(restored.data);
    });
  }));
  find('confirm-review').addEventListener('click', () => guarded('confirm-review', async () => {
    if (!review) return;
    await review();
    dialog.close();
    review = null;
    render(true);
    await refreshHistory();
  }));
  dialog.addEventListener('close', () => { review = null; });

  async function exportDraft(kind) {
    let persisted = true;
    try {
      await persistence.flush();
    } catch {
      persisted = false;
    }
    const snapshot = elementSnapshot(sheet);
    const json = kind === 'json';
    const name = json ? 'eblis-backup.json' : 'eblis-offline.html';
    const blob = json ? new Blob([snapshot], { type: 'application/json' }) : await exportHTML(snapshot);
    if (smallSheet.matches) {
      showMessage('archive-feedback', persisted ? 'Arquivo pronto para baixar.' :
        'Rascunho pronto para baixar. A gravação local continua pendente.');
      prepared.prepare(blob, name);
      return;
    }
    download(blob, name);
    persistence.markExported?.();
    if (!persisted) showMessage('archive-feedback', 'O rascunho desta aba foi exportado. A gravação local continua pendente.');
  }

  find('export-json').addEventListener('click', () => guarded('export-json', () => exportDraft('json')));
  find('export-html').addEventListener('click', () => guarded('export-html', () => exportDraft('html')));
  window.addEventListener('beforeunload', event => {
    if (!persistence.pending()) return;
    event.preventDefault();
    event.returnValue = '';
  });

  render(true);
  find('startup').hidden = true;
  find('sheet-content').hidden = false;
  setupMobileSheet();
  refreshHistory();
  status.replaceSheet = data => {
    // Uma resposta em trânsito nunca pode confirmar uma prévia de outra cópia.
    if (dialog.open) dialog.close();
    sheet = normalizeEblis(data);
    render(true);
    refreshHistory();
  };
  return status;
}
