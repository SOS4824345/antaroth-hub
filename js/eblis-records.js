import { makeItemCasting } from './eblis-combat.js';
import { categories, inventoryExpansion, inventoryState, isEquipment, isMagicalItem } from './eblis-rules.js';
import { button, display, el, find, inputField, numberOf, option, replaceContents, showMessage } from './eblis-dom.js';
import { inventoryLoadLabel, inventoryLoadNotice } from './sheet-inventory.js';

const detailNames = {
  damage: 'Dano', range: 'Alcance', resistance: 'Resistência', duration: 'Duração', recharge: 'Recarga',
};
const limits = {
  main: 'O inventário não tem espaços suficientes. Libere espaço ou revise a ocupação do item.',
  bag: 'A bolsa não comporta todas as runas deste registro.',
  arcana: 'O limite de Consumir Arcano já foi atingido neste nível.',
};

export function setupRecords(read, commit) {
  const editor = find('record-editor');
  const form = find('record-form');
  const displays = new Map();
  let applyEdit = null;

  function saveEntries(entries, feedback = 'inventory-feedback') {
    const sheet = read();
    const over = inventoryExpansion(inventoryState(sheet), inventoryState({ ...sheet, entries }));
    if (over) {
      showMessage(feedback, limits[over]);
      return false;
    }
    showMessage('inventory-feedback', '');
    commit(data => { data.entries = entries; }, { records: true });
    return true;
  }

  function editEntry(index, changes, feedback) {
    return saveEntries(read().entries.map((entry, at) => at === index ? { ...entry, ...changes } : entry), feedback);
  }

  function finishEdit(index, fallback = 'add-item') {
    editor.close();
    (document.querySelector('[data-focus-key="edit-' + index + '"]') ?? find(fallback)).focus();
  }

  function openEditor(index, category) {
    const entry = index == null ? { category, name: '', description: '' } : read().entries[index];
    const heading = find('record-editor-title');
    heading.textContent = index == null ? (category === 'ability' ? 'Adicionar habilidade' :
      isEquipment(entry) ? 'Adicionar item' : 'Adicionar registro') : 'Editar registro';
    const title = inputField('Nome do registro', { value: entry.name });
    title.input.required = index == null;
    const description = inputField('Descrição completa', { value: entry.description, multiline: true });
    const advanced = el('details', null, 'ruled');
    const advancedFields = el('div', null, 'field-grid');
    advanced.append(el('summary', 'Detalhes do item'), advancedFields);
    const inputs = [];
    let classification;

    if (isEquipment(entry)) {
      const label = el('label', 'Tipo');
      classification = el('select');
      classification.setAttribute('aria-label', 'Tipo');
      classification.append(...Object.entries(categories)
        .filter(([key]) => isEquipment({ category: key }))
        .map(([key, name]) => option(key, key === 'item' ? 'Item comum' : name, key === entry.category)));
      label.append(classification);
      advancedFields.append(label);

      for (const [field, labelText, type] of [
        ['quantity', 'Quantidade', 'number'], ['spaces', 'Espaços por unidade', 'number'],
        ['remainingUses', 'Usos restantes', 'number'], ['maxUses', 'Usos máximos de base', 'number'],
        ...Object.entries(detailNames).map(([key, value]) => [key, value, 'text']),
      ]) {
        const { label: fieldLabel, input } = inputField(labelText, { value: entry[field], type, min: 0 });
        if (field === 'quantity' || field === 'spaces') input.placeholder = '1';
        inputs.push({ field, type, input, starting: input.value });
        advancedFields.append(fieldLabel);
      }
      advanced.append(el('p', 'Quantidade e espaço em branco contam como 1. Usos em branco continuam desconhecidos.', 'note'));
    }

    const actions = el('div', null, 'actions');
    const save = el('button', 'Salvar registro', 'accent-button');
    save.type = 'submit';
    actions.append(save);
    if (index != null) {
      const peers = read().entries.flatMap((item, position) =>
        (isEquipment(entry) ? isEquipment(item) : item.category === entry.category) ? [position] : []);
      const order = peers.indexOf(index);
      for (const [direction, label] of [[-1, 'Subir'], [1, 'Descer']]) {
        const destination = peers[order + direction];
        const move = button(label, () => {
          const entries = [...read().entries];
          [entries[index], entries[destination]] = [entries[destination], entries[index]];
          if (saveEntries(entries, 'editor-feedback')) finishEdit(destination);
        });
        move.disabled = destination == null;
        actions.append(move);
      }
      actions.append(button('Remover', () => {
        if (!window.confirm('Remover este registro da ficha?')) return;
        if (saveEntries(read().entries.filter((_, at) => at !== index), 'editor-feedback')) {
          finishEdit(null, entry.category === 'ability' ? 'add-ability' : 'add-item');
        }
      }));
    }

    form.replaceChildren(title.label, description.label);
    if (classification) form.append(advanced);
    form.append(actions);
    showMessage('editor-feedback', '');
    applyEdit = () => {
      const changes = { category: classification?.value ?? entry.category };
      if (title.input.value !== (entry.name ?? '')) changes.name = title.input.value;
      if (description.input.value !== (entry.description ?? '')) changes.description = description.input.value;
      for (const { field, type, input, starting } of inputs) {
        if (input.value !== starting) changes[field] = type === 'number' ? numberOf(input) : input.value;
      }

      let saved;
      const target = index ?? read().entries.length;
      if (index == null) {
        const id = globalThis.crypto?.randomUUID?.();
        saved = saveEntries([...read().entries, { ...entry, ...changes, ...(id && { id }) }], 'editor-feedback');
      } else saved = editEntry(index, changes, 'editor-feedback');
      if (saved) finishEdit(target);
    };
    editor.showModal();
    title.input.focus();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    applyEdit?.();
  });
  editor.addEventListener('close', () => { applyEdit = null; });
  find('add-item').addEventListener('click', () => openEditor(null, 'item'));
  find('add-ability').addEventListener('click', () => openEditor(null, 'ability'));

  function placementChange(index, changes) {
    if (editEntry(index, changes)) {
      const record = Array.from(document.querySelectorAll('details[data-key]'))
        .find(detail => detail.dataset.key === 'record-' + index);
      if (record) {
        record.open = true;
        record.querySelector('summary').focus({ preventScroll: true });
      }
    }
  }

  function recordView(current, entry, index, placement) {
    const article = el('article', null, 'record-line');
    const record = el('details', null, 'record');
    record.dataset.key = 'record-' + index;
    const summary = el('summary');
    const name = entry.name || 'Sem nome';
    summary.append(el('span', name, 'record-name'));
    const count = el('span', null, 'record-count');
    summary.append(count);
    record.append(summary);
    if (entry.description) record.append(el('p', entry.description, 'record-description'));

    const details = el('details', null, 'record-properties');
    const properties = Object.entries(detailNames).filter(([key]) => entry[key]);
    if (properties.length) {
      const list = el('dl', null, 'property-list');
      for (const [key, label] of properties) list.append(el('dt', label), el('dd', entry[key]));
      details.append(el('summary', 'Detalhes'), list);
      record.append(details);
    }

    let casting;
    let use;
    if (placement) {
      const description = [];
      if (placement.arcana) description.push('Consumir Arcano');
      if (placement.bag) description.push(placement.bag + ' na bolsa');
      if (placement.mainUnits > 0 || !placement.quantity) description.push(placement.mainSpaces + ' no inventário');
      record.append(el('p', description.join(' · '), 'note'));
      const actions = el('div', null, 'actions record-actions');

      if (entry.category === 'rune' && current.bag > 0 && placement.quantity > placement.arcana) {
        const action = entry.inBag ? 'Mover ao inventário' : 'Mover para a bolsa';
        actions.append(button(action, () => placementChange(index, { inBag: !entry.inBag })));
      }

      if (isMagicalItem(entry)) {
        if ((current.consumed > 0 && placement.quantity > 0) || entry.consumed) {
          actions.append(button(entry.consumed ? 'Desfazer Consumir Arcano' : 'Consumir Arcano', () => {
            placementChange(index, { consumed: !entry.consumed });
          }));
        }
        casting = makeItemCasting(index, read, commit);
      } else if (entry.remainingUses != null) {
        use = button('Registrar 1 uso', () => commit(data => {
          const balance = data.entries[index].remainingUses;
          if (!Number.isSafeInteger(balance) || balance <= 0) return false;
          data.entries[index].remainingUses -= 1;
        }));
        actions.append(use);
      }
      if (actions.childElementCount) record.append(actions);
      if (casting) record.append(casting.detail);
    }

    const edit = button('Editar', () => openEditor(index), 'edit-' + index);
    edit.className = 'text-button record-edit';
    edit.setAttribute('aria-label', 'Editar ' + name);
    article.append(record, edit);
    displays.set(index, { count, casting, use });
    return article;
  }

  function renderStatus(sheet, stock) {
    const { main, bag, arcana } = stock;
    const status = find('inventory-status');
    const text = inventoryLoadLabel(main);
    if (status.textContent !== text) status.textContent = text;
    status.classList.toggle('over-limit', main.excess > 0);
    const loadNotice = inventoryLoadNotice(main);
    if (find('inventory-load-note').textContent !== loadNotice) showMessage('inventory-load-note', loadNotice);
    const bagText = bag.used + '/' + bag.capacity + ' runas' + (bag.excess ? ' · ' + bag.excess + ' no inventário por falta de espaço' : '');
    find('rune-bag-status').textContent = bagText;

    const warning = [];
    if (!bag.capacity && bag.excess) warning.push('A capacidade deste nível devolve as runas marcadas ao inventário.');
    if (arcana.excess) warning.push('Consumir Arcano excede o limite atual. Os registros excedentes voltaram a ocupar espaço.');
    const notice = find('inventory-placement-note');
    notice.textContent = warning.join(' ');
    notice.hidden = !warning.length;

    for (const [index, { count, casting, use }] of displays) {
      const item = stock.items[index];
      if (item) {
        const remaining = sheet.entries[index].remainingUses;
        count.hidden = remaining == null && item.maxUses == null;
        count.textContent = count.hidden ? '' : display(remaining) + '/' + display(item.maxUses) + ' usos';
        if (use) use.disabled = !Number.isSafeInteger(remaining) || remaining <= 0;
        casting?.update(sheet, item);
      } else count.hidden = true;
    }
  }

  function render(sheet, current, stock) {
    displays.clear();
    const main = [];
    const bag = [];
    const acquired = [];
    const other = new Map();
    sheet.entries.forEach((entry, index) => {
      const placement = stock.items[index];
      const view = recordView(current, entry, index, placement);
      if (placement) {
        if (placement.bag > 0 && placement.mainUnits === 0) bag.push(view);
        else main.push(view);
      } else if (entry.category === 'ability') acquired.push(view);
      else {
        if (!other.has(entry.category)) other.set(entry.category, []);
        other.get(entry.category).push(view);
      }
    });
    replaceContents(find('inventory-items'), ...main.length ? main : [el('p', 'Nenhum item no inventário.', 'note')]);
    find('rune-bag').hidden = !current.bag;
    replaceContents(find('rune-bag-items'), ...bag.length ? bag : [el('p', 'Nenhuma runa na bolsa.', 'note')]);
    replaceContents(find('acquired-records'), ...acquired.length ? acquired : [el('p', 'Nenhuma habilidade adquirida registrada.', 'note')]);

    const groups = Object.entries(categories).filter(([key]) => !isEquipment({ category: key }) && key !== 'ability').map(([key, name]) => {
      const group = el('details', null, 'record-group');
      group.dataset.key = 'group-' + key;
      const rows = other.get(key) ?? [];
      group.append(el('summary', name + ' (' + rows.length + ')'), ...rows,
        button('+ Adicionar registro', () => openEditor(null, key), 'add-' + key));
      return group;
    });
    for (const [key, rows] of other) {
      if (Object.hasOwn(categories, key)) continue;
      const group = el('details', null, 'record-group');
      group.dataset.key = 'group-' + key;
      group.append(el('summary', 'Outros registros'), ...rows);
      groups.push(group);
    }
    replaceContents(find('record-groups'), ...groups);
    renderStatus(sheet, stock);
  }

  return { render, renderStatus };
}
