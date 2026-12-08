import { characters } from '../../data/characters.js';

// Espelha somente os exemplos da Câmara aprovada. Nenhuma ficha é carregada.
export const examples = {
  eblis: { life: [18, 24], corruption: [4, 12], defense: 14, condition: 'Em pé' },
  nyara: { life: [22, 26], corruption: [2, 14], defense: 13, condition: 'Em pé' },
  lexoh: { life: [11, 19], corruption: [5, 12], defense: 15, condition: 'Ferido', hurt: true },
};
export const roster = ['eblis', 'nyara', 'lexoh', 'nacht', 'becky', 'luccis'].map(id => {
  const { name, theme, className } = characters.find(character => character.id === id);
  return { id, name, theme: id === 'nyara' ? 'jade' : theme, className, available: Boolean(examples[id]) };
});

const lab = new URL('./', import.meta.url);
const kinds = { general: 'Aviso geral', individual: 'Aviso individual', reminder: 'Lembrete' };

function buildNav() {
  const host = document.querySelector('[data-lab-nav]');
  if (!host) return;
  const nav = document.createElement('nav');
  nav.className = 'experiment-nav';
  nav.setAttribute('aria-label', 'Laboratório do Observatório');
  for (const [path, label, description] of [
    ['./', 'Laboratório', 'Laboratório'],
    ['./a/', 'A', 'A · Instrumento abissal'],
    ['./b/', 'B', 'B · Ecossistema cristalino'],
    ['./c/', 'C', 'C · Santuário de vigilância'],
    ['./referencia/', 'Referência', 'Câmara de referência'],
    ['../', 'Despertar', 'Voltar ao Despertar'],
  ]) {
    const link = document.createElement('a');
    const url = new URL(path, lab);
    link.href = url.href;
    if (location.pathname === url.pathname && !url.hash) link.setAttribute('aria-current', 'page');
    link.textContent = label;
    link.setAttribute('aria-label', description);
    nav.append(link);
  }
  host.append(nav);
}

function dialogs() {
  const template = document.createElement('template');
  // Static markup. Fixtured and user-entered strings are appended as text below.
  template.innerHTML = `
    <dialog class="lab-dialog" id="lab-sheet" aria-labelledby="lab-sheet-title">
      <header class="lab-dialog-heading">
        <h2 id="lab-sheet-title" tabindex="-1"></h2>
        <form method="dialog"><button type="submit" aria-label="Fechar consulta">×</button></form>
      </header>
      <p id="lab-sheet-detail"></p>
      <dl id="lab-sheet-stats"></dl>
    </dialog>
    <dialog class="lab-dialog lab-notices" id="lab-notices" aria-labelledby="lab-notices-title">
      <header class="lab-dialog-heading">
        <h2 id="lab-notices-title" tabindex="-1">Comunicações</h2>
        <form method="dialog"><button type="submit" aria-label="Fechar comunicações">×</button></form>
      </header>
      <p>Avisos de demonstração. São mantidos apenas nesta visita.</p>
      <form id="lab-notice-compose">
        <div class="lab-notice-fields">
          <label>Tipo <select id="lab-notice-kind">
            <option value="general">Aviso geral</option>
            <option value="individual">Aviso individual</option>
            <option value="reminder">Lembrete</option>
          </select></label>
          <label id="lab-recipient-label" hidden>Destinatário <select id="lab-recipient" disabled></select></label>
        </div>
        <label>Mensagem <textarea id="lab-notice-text" rows="3" maxlength="360" required></textarea></label>
        <button class="lab-submit" type="submit">Adicionar aviso</button>
      </form>
      <section aria-labelledby="lab-register">
        <h3 id="lab-register">Mensagens da sessão</h3>
        <ul id="lab-notice-log"></ul>
      </section>
      <p class="lab-sr-only" id="lab-notice-status" role="status"></p>
    </dialog>
    <p id="lab-selection-status" class="lab-sr-only" role="status"></p>`;
  document.body.append(template.content);
}

export function mountExperiment({ onSelect }) {
  buildNav();
  dialogs();
  const find = id => document.getElementById(id);
  const sheet = find('lab-sheet');
  const sheetTitle = find('lab-sheet-title');
  const notices = find('lab-notices');
  const noticeTitle = find('lab-notices-title');
  const form = find('lab-notice-compose');
  const kind = find('lab-notice-kind');
  const recipient = find('lab-recipient');
  const recipientField = find('lab-recipient-label');
  const text = find('lab-notice-text');
  const list = find('lab-notice-log');
  const status = find('lab-notice-status');
  const entries = [{ kind: 'reminder', name: '', text: 'Revisar os recursos antes da próxima sessão.', pinned: true }];
  const buttons = [...document.querySelectorAll('button[data-observe]')];
  let selected;
  let dialogTrigger;

  for (const { id, name } of roster.filter(character => character.available)) recipient.add(new Option(name, id));
  function select(id, initial = false) {
    const character = roster.find(entry => entry.id === id && entry.available);
    if (!character) return;
    selected = character;
    const stats = examples[id];
    for (const item of buttons) item.setAttribute('aria-pressed', String(item.dataset.observe === id));
    onSelect(character, stats, { initial });
    if (!initial) {
      find('lab-selection-status').textContent = [
        character.name, 'Vida ' + stats.life.join(' de '), 'Corrupção ' + stats.corruption.join(' de '),
        'Defesa ' + stats.defense, stats.condition,
      ].join('. ');
    }
  }

  function showSheet(event) {
    dialogTrigger = event.currentTarget;
    const { life, corruption, defense, condition } = examples[selected.id];
    sheetTitle.textContent = selected.name;
    find('lab-sheet-detail').textContent = [selected.className, 'Consulta demonstrativa'].filter(Boolean).join(' · ');
    const stats = find('lab-sheet-stats');
    stats.replaceChildren();
    for (const [term, value] of [['Vida', life.join(' / ')], ['Corrupção', corruption.join(' / ')], ['Defesa', defense], ['Estado geral', condition]]) {
      const item = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = term;
      dd.textContent = value;
      item.append(dt, dd);
      stats.append(item);
    }
    sheet.showModal();
    sheetTitle.focus();
  }

  function renderLog(focusEntry) {
    list.replaceChildren();
    for (const entry of [...entries].reverse().sort((a, b) => Number(b.pinned) - Number(a.pinned))) {
      const item = document.createElement('li');
      const header = document.createElement('header');
      const label = document.createElement('strong');
      const pin = document.createElement('button');
      const body = document.createElement('p');
      label.textContent = [kinds[entry.kind], entry.name, entry.pinned && 'Fixado'].filter(Boolean).join(' · ');
      pin.type = 'button';
      pin.textContent = entry.pinned ? 'Desafixar' : 'Fixar';
      pin.addEventListener('click', () => {
        entry.pinned = !entry.pinned;
        renderLog(entry);
        status.textContent = entry.pinned ? 'Mensagem fixada.' : 'Mensagem desafixada.';
      });
      body.textContent = entry.text;
      item.toggleAttribute('data-pinned', entry.pinned);
      header.append(label, pin);
      item.append(header, body);
      list.append(item);
      if (entry === focusEntry) pin.focus();
    }
  }

  function setRecipient() {
    const individual = kind.value === 'individual';
    recipientField.hidden = !individual;
    recipient.disabled = !individual;
  }
  kind.addEventListener('change', setRecipient);
  text.addEventListener('input', () => text.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const content = text.value.trim();
    if (!content) {
      text.setCustomValidity('Escreva uma mensagem.');
      text.reportValidity();
      return;
    }
    const name = kind.value === 'individual' ? recipient.selectedOptions[0].textContent : '';
    entries.push({ kind: kind.value, name, text: content, pinned: false });
    text.value = '';
    renderLog();
    status.textContent = 'Aviso adicionado à sessão.';
    text.focus();
  });

  for (const dialog of [sheet, notices]) {
    dialog.addEventListener('close', () => {
      if (document.activeElement === document.body || dialog.contains(document.activeElement)) {
        dialogTrigger?.focus({ preventScroll: true });
      }
    });
  }
  for (const control of buttons) control.addEventListener('click', () => select(control.dataset.observe));
  for (const control of document.querySelectorAll('[data-open-sheet]')) control.addEventListener('click', showSheet);
  for (const control of document.querySelectorAll('[data-open-comms], [data-write-notice]')) {
    control.addEventListener('click', () => {
      dialogTrigger = control;
      const write = control.hasAttribute('data-write-notice');
      if (write) {
        kind.value = 'individual';
        recipient.value = selected.id;
        setRecipient();
      }
      notices.showModal();
      (write ? text : noticeTitle).focus();
    });
  }
  renderLog();
  select('eblis', true);
}
