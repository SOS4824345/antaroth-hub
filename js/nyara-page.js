import { button, display, el, find, inputField, numberOf, replaceContents, setValue, showMessage } from './eblis-dom.js';
import { setupMobileSheet } from './eblis-mobile.js';
import { setupNyaraArchive } from './nyara-archive.js';
import { assertInventoryChange, attributes, generalStats, metricLabels, normalizeNyara, recordLabels, skills, skillState } from './nyara-rules.js';
import { formatMovement, inventoryLoadLabel, inventoryLoadNotice } from './sheet-inventory.js';

const root = document.documentElement;
const panes = {
  combate: ['combate'], pericias: ['pericias'], registros: ['registros'],
  habilidades: ['habilidades'], arquivo: ['campaign', 'anotacoes', 'arquivo'],
};
const number = (name, min, max) => inputField(name, { type: 'number', min, max });
const signed = value => value == null ? '—' : (value >= 0 ? '+' : '') + value;
const shownStats = { defense: 'Defesa', dodge: 'Esquiva', block: 'Bloqueio', bp: 'BP', speed: 'Deslocamento' };
const countFields = { quantity: 'Quantidade', spaces: 'Espaços por unidade', uses: 'Usos atuais', maximum: 'Usos máximos' };

export function mountNyara(initial, persistence, buildOffline) {
  return mountCharacterSheet(initial, persistence, buildOffline);
}

export function mountCharacterSheet(initial, persistence, buildOffline, {
  id, normalize = normalizeNyara, statsFor = generalStats, skillFor = skillState, legacy, setupClass,
} = {}) {
  let data = normalize(initial);
  const bindings = [];
  const skillViews = new Map();
  const statViews = new Map();
  const editor = find('record-editor');
  let edited;
  let fields;
  let unscheduled = false;
  const skillControls = new Map();
  const skillDialog = find('skill-adjustments');
  const skillPicker = find('adjusted-skill');
  const skillFields = find('skill-adjustment-fields');
  const skillAdjustments = new Map();

  function showSkillAdjustment() {
    skillFields.replaceChildren(skillAdjustments.get(skillPicker.value));
  }

  skillPicker.addEventListener('change', showSkillAdjustment);
  find('skill-advanced-open').addEventListener('click', () => {
    showSkillAdjustment();
    skillDialog.showModal();
  });

  function set(path, value) {
    const [group, key] = path;
    if (key === undefined) data[group] = value;
    else data[group][key] = value;
    save();
    metrics();
  }

  function bind(input, group, key) {
    const numeric = input.type === 'number';
    const read = () => key === undefined ? data[group] : data[group][key];
    bindings.push(() => setValue(input, read()));
    input.addEventListener('input', () => {
      if (numeric && !input.validity.valid) return;
      set([group, key], numeric ? numberOf(input) : input.value);
    });
    input.addEventListener('blur', () => setValue(input, read()));
  }

  for (const key of ['life', 'corruption']) bind(find(key), 'resources', key);
  for (const key of ['conditions', 'notes']) bind(find(key), key);
  for (const control of document.querySelectorAll('[data-step]')) {
    const [metric, delta] = control.dataset.step.split(':');
    control.addEventListener('click', () => {
      const current = data.resources[metric];
      if (current === null) {
        find(metric).focus();
        return;
      }
      const next = Math.max(0, current + Number(delta));
      if (Number.isSafeInteger(next)) {
        set(['resources', metric], next);
        setValue(find(metric), next);
      }
    });
  }

  for (const key of attributes) {
    const { label, input } = number(key);
    bind(input, 'attributes', key);
    find('attributes').append(label);
  }
  const level = number('Nível', 1, 15);
  bind(level.input, 'resources', 'level');
  (find('level-slot') ?? find('combat-settings')).append(level.label);
  for (const [key, label] of Object.entries(metricLabels)) {
    const field = number(label, ['lifeMax', 'corruptionMax'].includes(key) ? 1 : 0);
    bind(field.input, 'overrides', key);
    find('combat-settings').append(field.label);
  }

  for (const [key, label] of Object.entries(shownStats)) {
    const cell = el('div');
    const value = el('dd');
    cell.append(el('dt', label), value);
    statViews.set(key, value);
    find('combat-stats').append(cell);
  }
  for (const [id, label, ...choices] of skills) {
    const row = el('tr', null, 'skill');
    const select = el('select');
    select.setAttribute('aria-label', 'Atributo de ' + label);
    select.append(...[...new Set([...choices, ...attributes])].map(key => new Option(key, key)));
    const trained = el('input');
    trained.type = 'checkbox';
    trained.setAttribute('aria-label', 'Proficiência em ' + label);
    const training = el('label', null, 'training');
    training.append(trained);
    const total = el('output');
    total.setAttribute('aria-label', 'Total de ' + label);
    const name = el('th', label);
    name.scope = 'row';
    row.append(name, ...[select, training, total].map(control => {
      const cell = el('td');
      cell.append(control);
      return cell;
    }));
    find('skills').append(row);

    const advanced = el('div', null, 'fields');
    const modifier = number('Modificador');
    const override = number('Valor fixo');
    advanced.append(modifier.label, override.label);
    skillAdjustments.set(id, advanced);
    skillPicker.add(new Option(label, id));

    function updateSkill() {
      data.skills[id] = {
        ...skillFor(data, id, choices[0]), attribute: select.value, trained: trained.checked,
        modifier: numberOf(modifier.input), override: numberOf(override.input),
      };
      save();
      metrics();
    }
    for (const control of [select, trained, modifier.input, override.input]) control.addEventListener('change', updateSkill);
    bindings.push(() => {
      const state = skillFor(data, id, choices[0]);
      select.value = state.attribute;
      trained.checked = state.trained;
      trained.disabled = Boolean(state.mandatory);
      setValue(modifier.input, state.modifier);
      setValue(override.input, state.override);
    });
    skillViews.set(id, total);
    skillControls.set(id, { select, trained });
  }

  function metrics() {
    const stats = statsFor(data);
    for (const [key, view] of statViews) {
      view.textContent = key === 'speed' ? formatMovement(stats.load.effectiveSpeed) : display(stats[key]);
    }
    for (const [id, view] of skillViews) view.textContent = signed(stats.totals[id]);
    for (const [vital, maximum] of [['life', stats.lifeMax], ['corruption', stats.corruptionMax]]) {
      const value = data.resources[vital];
      find(vital + '-total').textContent = maximum === null ? '' : '/ ' + maximum;
      find(vital + '-bar').style.width = (value === null || maximum === null || maximum <= 0 ? 0 : Math.min(100, 100 * value / maximum)) + '%';
    }
    root.toggleAttribute('data-dying', stats.dying);
    root.toggleAttribute('data-corrupt', stats.corruptionPeak);
    showMessage('critical', [stats.dying && 'Morrendo', stats.corruptionPeak && 'Corrupção máxima'].filter(Boolean).join(' · '));
    const loadLabel = inventoryLoadLabel(stats.load);
    const loadNotice = inventoryLoadNotice(stats.load);
    if (find('inventory-total').textContent !== loadLabel) find('inventory-total').textContent = loadLabel;
    if (find('inventory-warning').textContent !== loadNotice) showMessage('inventory-warning', loadNotice);
    find('inventory-skill-note').hidden = !stats.load.overloaded;
    const first = data.entries.find(entry => entry.kind === 'resource');
    showMessage('quick-resource', stats.quickResource ?? (first ? first.name + ' · ' + display(first.uses) + (first.maximum == null ? '' : ' / ' + first.maximum) : ''));
    renderClass?.(data, stats);
  }

  function recordView(entry) {
    const article = el('article');
    const head = el('div', null, 'record-head');
    const details = el('details');
    details.dataset.key = entry.id;
    const name = entry.kind === 'tower' || entry.kind === 'affinity'
      ? recordLabels[entry.kind] + ' · ' + entry.name : entry.name;
    const count = entry.maximum != null || entry.uses != null
      ? ' · ' + display(entry.uses) + (entry.maximum == null ? '' : ' / ' + entry.maximum) + ' usos' : '';
    details.append(el('summary', name + count), el('p', entry.description || 'Sem descrição registrada.'));
    if (entry.uses != null && ['ability', 'resource', 'item'].includes(entry.kind)) {
      const actions = el('div', null, 'actions');
      for (const [amount, label] of [[-1, 'Gastar 1 uso'], [1, 'Recuperar 1 uso']]) {
        const next = entry.uses + amount;
        const control = button(label, () => {
          entry.uses = next;
          save();
          renderRecords();
          metrics();
        }, entry.id + ':' + amount);
        control.disabled = next < 0 || !Number.isSafeInteger(next) || (entry.maximum != null && next > entry.maximum);
        actions.append(control);
      }
      details.append(actions);
    }
    const edit = button('Editar', () => editRecord(entry.kind, entry), entry.id);
    edit.setAttribute('aria-label', 'Editar ' + entry.name);
    head.append(details, edit);
    article.append(head);
    return article;
  }

  function renderRecords() {
    for (const [id, groups] of [
      ['inventory', ['item']], ['class-records', ['ability', 'resource']], ['campaign-records', ['affinity', 'tower']],
    ]) {
      const entries = data.entries.filter(entry => groups.includes(entry.kind));
      replaceContents(find(id), ...(entries.length ? entries.map(recordView) : [el('p', 'Nenhum registro.', 'hint')]));
    }
  }

  function editRecord(kind, entry) {
    edited = entry ?? { kind, id: crypto.randomUUID() };
    fields = {};
    find('editor-title').textContent = (entry ? 'Editar ' : 'Adicionar ') + recordLabels[kind].toLowerCase();
    const name = inputField('Nome', { value: edited.name });
    name.input.required = true;
    const description = inputField('Descrição', { value: edited.description, multiline: true });
    description.input.rows = 4;
    fields.name = name.input;
    fields.description = description.input;
    find('record-fields').replaceChildren(name.label, description.label);
    for (const key of Object.keys(countFields)) {
      if (['quantity', 'spaces'].includes(key) ? kind !== 'item' : !['item', 'ability', 'resource'].includes(kind)) continue;
      const field = number(countFields[key], key === 'quantity' ? 1 : 0);
      fields[key] = field.input;
      setValue(field.input, edited[key]);
      find('record-fields').append(field.label);
    }
    showMessage('record-feedback', '');
    find('remove-record').hidden = !entry;
    editor.showModal();
  }

  for (const control of document.querySelectorAll('[data-add]')) {
    control.addEventListener('click', () => editRecord(control.dataset.add));
  }
  find('record-form').addEventListener('submit', event => {
    event.preventDefault();
    const entry = { ...edited };
    for (const [key, input] of Object.entries(fields)) {
      entry[key] = input.type === 'number' ? numberOf(input) : input.value.trim();
    }
    const entries = data.entries.some(item => item.id === entry.id)
      ? data.entries.map(item => item.id === entry.id ? entry : item) : [...data.entries, entry];
    try {
      normalize({ ...data, entries });
      assertInventoryChange(data.entries, entries, statsFor(data).inventory);
      data.entries = entries;
      editor.close();
      save();
      renderRecords();
      metrics();
    } catch (error) { showMessage('record-feedback', error.message); }
  });
  find('cancel-record').addEventListener('click', () => editor.close());
  find('remove-record').addEventListener('click', () => {
    if (!confirm('Excluir este registro da ficha?')) return;
    data.entries = data.entries.filter(entry => entry.id !== edited.id);
    editor.close();
    save();
    renderRecords();
    metrics();
  });

  function save() {
    try {
      persistence.schedule(normalize(data));
      unscheduled = false;
    } catch (error) {
      unscheduled = true;
      report({ state: 'error', message: error.message });
    }
  }

  function replace(next) {
    const clean = normalize(next);
    if (editor.open) editor.close();
    renderClass?.reset?.();
    data = clean;
    unscheduled = false;
    for (const update of bindings) update();
    renderRecords();
    metrics();
    refreshHistory();
  }

  function report(status) {
    find('save-status').textContent = status.message;
    find('mobile-live-status').textContent = status.message;
    if (status.state === 'conflict') find('load-latest').hidden = false;
    if (['saved', 'cloud', 'queued'].includes(status.state)) {
      find('load-latest').hidden = true;
      refreshHistory();
    }
  }
  const refreshHistory = setupNyaraArchive(persistence, () => data, replace, buildOffline, { id, normalize, legacy });
  const renderClass = setupClass?.({
    read: () => data, skillControls,
    commit(change) {
      const next = structuredClone(data);
      const result = change(next);
      data = normalize(next);
      save();
      for (const update of bindings) update();
      metrics();
      return result;
    },
  });
  report.replaceSheet = replace;
  setupMobileSheet(panes);
  replace(data);
  window.addEventListener('beforeunload', event => {
    if (!persistence.pending() && !unscheduled) return;
    event.preventDefault();
    event.returnValue = '';
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) Promise.resolve().then(() => persistence.flush()).catch(() => {});
  });
  return report;
}
