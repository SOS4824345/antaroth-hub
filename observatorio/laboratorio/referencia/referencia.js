import { characters } from '../../../data/characters.js';

// Fictitious examples for the chamber. No sheet or campaign data is read.
const examples = {
  eblis: { life: [18, 24], corruption: [4, 12], defense: 14, condition: 'Em pé' },
  nyara: { life: [22, 26], corruption: [2, 14], defense: 13, condition: 'Em pé' },
  lexoh: { life: [11, 19], corruption: [5, 12], defense: 15, condition: 'Ferido', hurt: true },
};
const order = ['eblis', 'nyara', 'lexoh', 'nacht', 'becky', 'luccis'];
const roster = order.map(id => characters.find(character => character.id === id));
const labels = { general: 'Aviso geral', individual: 'Aviso individual', reminder: 'Lembrete' };

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function displayStats(element, stats, expanded = false) {
  element.replaceChildren();
  for (const [name, value, style] of [
    ['Vida', stats.life, 'life'],
    ['Corrupção', stats.corruption, 'corruption'],
    ['Defesa', stats.defense, 'defense'],
  ]) {
    const cell = node('div', '', style);
    const [current, max] = Array.isArray(value) ? value : [value];
    const amount = node('dd', String(current));
    if (max !== undefined) amount.append(node('small', ' / ' + max, 'stat-maximum'));
    if (expanded && max !== undefined) {
      const bar = node('meter');
      bar.min = 0;
      bar.max = max;
      bar.value = current;
      bar.setAttribute('aria-label', name);
      amount.append(bar);
    }
    cell.append(node('dt', name), amount);
    element.append(cell);
  }
}

export function mountChamber(chamber) {
  const find = id => chamber.querySelector('#' + id);
  const focus = find('chamber-focus');
  const rows = new Map();
  const sample = find('sample-sheet');
  const type = find('notice-type');
  const target = find('notice-target');
  const targetField = find('notice-target-field');
  const message = find('notice-body');
  const status = find('notice-status');
  let selected;
  const entries = [{
    kind: 'reminder', recipient: '', pinned: true,
    text: 'Revisar os recursos antes da próxima sessão.',
  }];

  function select(character) {
    selected = character;
    for (const [id, button] of rows) button.setAttribute('aria-pressed', String(id === character.id));
    focus.dataset.theme = character.id === 'nyara' ? 'jade' : character.theme;
    find('focus-name').textContent = character.name;
    find('focus-class').textContent = character.className ?? 'Classe a confirmar';
    const stats = examples[character.id];
    focus.dataset.condition = stats.hurt ? 'hurt' : 'steady';
    find('focus-condition').textContent = stats.condition;
    displayStats(find('focus-stats'), stats, true);
  }

  for (const character of roster) {
    const stats = examples[character.id];
    const identity = node('span', '', 'roster-identity');
    const seal = node('span', '', 'character-symbol');
    seal.setAttribute('aria-hidden', 'true');
    seal.append(node('span'));
    const name = node('strong', character.name);
    identity.append(seal, name);
    if (stats) {
      const cell = node('li');
      const button = node('button', '', 'roster-card');
      button.type = 'button';
      button.dataset.theme = character.id === 'nyara' ? 'jade' : character.theme;
      button.setAttribute('aria-label', 'Consultar ficha de ' + character.name);
      button.setAttribute('aria-controls', 'chamber-focus');
      const metrics = node('dl', '', 'roster-stats');
      displayStats(metrics, stats);
      identity.append(node('span', 'Consultar ↗', 'roster-query'));
      // A descrição visual em DL fica ao lado do botão de seleção.
      button.append(identity);
      cell.className = 'roster-entry';
      cell.append(button, metrics);
      button.addEventListener('click', () => {
        select(character);
        if (matchMedia('(max-width: 800px)').matches) {
          find('focus-name').focus({ preventScroll: true });
          focus.scrollIntoView({ block: 'start' });
        }
      });
      rows.set(character.id, button);
      find('roster').append(cell);
      target.add(new Option(character.name, character.id));
    } else {
      const cell = node('li', '', 'roster-future');
      cell.dataset.theme = character.theme;
      identity.append(node('span', 'Em preparo', 'roster-query'));
      cell.append(identity);
      find('roster').append(cell);
    }
  }
  select(roster[0]);

  function configureRecipient() {
    const individual = type.value === 'individual';
    targetField.hidden = !individual;
    target.disabled = !individual;
  }

  function renderNotices(activeEntry) {
    const list = find('notice-list');
    list.replaceChildren();
    for (const entry of [...entries].reverse().sort((a, b) => Number(b.pinned) - Number(a.pinned))) {
      const item = node('li', '', 'notice');
      const head = node('div', '', 'notice-head');
      const description = [labels[entry.kind], entry.recipient, entry.pinned ? 'Fixado' : ''].filter(Boolean).join(' · ');
      head.append(node('span', description));
      const pin = node('button', entry.pinned ? 'Desafixar' : 'Fixar', 'notice-pin');
      pin.type = 'button';
      pin.addEventListener('click', () => {
        entry.pinned = !entry.pinned;
        renderNotices(entry);
        status.textContent = entry.pinned ? 'Mensagem fixada.' : 'Mensagem desafixada.';
      });
      head.append(pin);
      if (entry.pinned) item.dataset.pinned = '';
      item.append(head, node('p', entry.text));
      list.append(item);
      if (entry === activeEntry) pin.focus();
    }
  }

  type.addEventListener('change', configureRecipient);
  message.addEventListener('input', () => message.setCustomValidity(''));
  find('comms-form').addEventListener('submit', event => {
    event.preventDefault();
    const text = message.value.trim();
    if (!text) {
      message.setCustomValidity('Escreva uma mensagem.');
      message.reportValidity();
      return;
    }
    const recipient = type.value === 'individual' ? target.selectedOptions[0].textContent : '';
    entries.push({ kind: type.value, recipient, pinned: false, text });
    message.value = '';
    renderNotices();
    status.textContent = labels[type.value] + ' adicionado à sessão.';
    message.focus({ preventScroll: true });
  });

  find('open-sample').addEventListener('click', () => {
    const stats = examples[selected.id];
    find('sample-name').textContent = selected.name;
    find('sample-summary').textContent = stats.condition + ' · Valores fictícios';
    displayStats(find('sample-stats'), stats, true);
    sample.showModal();
  });
  find('write-sample').addEventListener('click', () => {
    type.value = 'individual';
    target.value = selected.id;
    configureRecipient();
    message.focus();
  });

  for (const link of chamber.querySelectorAll('[data-chamber-jump]')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const destination = find(link.hash === '#comunicacoes' ? 'comms-title' : 'consulta');
      destination.focus({ preventScroll: true });
      destination.scrollIntoView({ block: 'start' });
    });
  }
  let reflectionFrame = 0;
  focus.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || document.documentElement.dataset.motion !== 'full' || reflectionFrame) return;
    reflectionFrame = requestAnimationFrame(() => {
      reflectionFrame = 0;
      const bounds = focus.getBoundingClientRect();
      focus.style.setProperty('--chamber-x', ((event.clientX - bounds.left) / bounds.width - .5) * 12 + 'px');
      focus.style.setProperty('--chamber-y', ((event.clientY - bounds.top) / bounds.height - .5) * 10 + 'px');
    });
  }, { passive: true });
  focus.addEventListener('pointerleave', () => {
    cancelAnimationFrame(reflectionFrame);
    reflectionFrame = 0;
    focus.style.removeProperty('--chamber-x');
    focus.style.removeProperty('--chamber-y');
  });
  configureRecipient();
  renderNotices();
}

mountChamber(document.querySelector('#superficie'));
