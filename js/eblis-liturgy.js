import { canUseDogma, categories, dogmas, inventoryState, maximumUses, progression, progressionAt, recordDogmaUse, recordHeterodoxUse, recordLongRest, remaining, setDogmaKnown, updateLife } from './eblis-rules.js';
import { button, display, el, find, inputField, numberOf, option, replaceContents, showMessage } from './eblis-dom.js';

export function setupLiturgy(read, commit) {
  const choose = find('dogma-choices');
  const ledger = find('dogma-ledger');
  const choices = new Map();

  for (const [id, rule] of Object.entries(dogmas)) {
    const checkbox = el('input');
    checkbox.type = 'checkbox';
    checkbox.addEventListener('change', () => {
      const chosen = commit(sheet => setDogmaKnown(sheet, id, checkbox.checked));
      if (!chosen) checkbox.checked = Boolean(read().dogmas[id]?.known);
    });
    const label = el('label');
    const text = el('span', rule.name + ' · Nv ' + rule.level);
    label.append(checkbox, text);
    choose.append(label);
    choices.set(id, checkbox);
  }

  find('long-rest').addEventListener('click', () => {
    commit(recordLongRest);
    showMessage('liturgy-feedback', 'Descanso registrado. Os saldos com recarga de descanso foram repostos. Usos de runas, magias e Flagelo ficaram como estavam.');
  });

  function dogmaView(sheet, id, rule) {
    const entry = sheet.dogmas[id];
    const detail = el('details', null, 'dogma');
    detail.dataset.key = id;
    if (entry.active && !ledger.querySelector('[data-key="' + id + '"]')) detail.open = true;
    const summary = el('summary', rule.name);
    const maximum = maximumUses(sheet, id);
    const balance = remaining(sheet, id);
    if (maximum !== null) summary.append(el('span', display(balance) + ' / ' + maximum, 'balance'));
    detail.append(summary);
    detail.append(el('p', 'Pré-requisito: nível ' + rule.level + '.'),
      el('p', rule.rule), el('p', rule.effect), el('p', rule.duration ?? 'Duração ou ação não especificada.', 'note'));

    if (entry.description) {
      const source = el('details');
      source.append(el('summary', 'Descrição importada'), el('p', entry.description, 'imported-description'));
      detail.append(source);
    }

    const eligible = sheet.resources.level >= rule.level;
    if (!eligible) detail.append(el('p', 'Pré-requisito de nível ainda não atendido.', 'state'));
    if (entry.active) detail.append(el('p', 'Efeito ativo' +
      (entry.maintenance ? ' · manutenções registradas: ' + entry.maintenance : '') + '.', 'state'));

    if (maximum !== null) {
      const { label, input } = inputField('Usos restantes · ' + rule.name, {
        type: 'number', min: 0, max: maximum, value: balance, key: id + '-remaining',
      });
      input.placeholder = 'Não informado';
      input.addEventListener('change', () => {
        if (!input.validity.valid) {
          input.value = balance ?? '';
          return;
        }
        const count = numberOf(input);
        commit(current => { current.dogmas[id].spent = count == null ? null : maximum - count; });
      });
      detail.append(label);
    }

    const controls = el('div', null, 'actions');
    const action = rule.persistent ? 'Registrar uso e ativar' : id === 'sermao' ? 'Registrar uso e reduzir 1 Corrupção' :
      id === 'culpa' ? 'Registrar prece e reduzir 1 Corrupção' : id === 'martir' ? 'Registrar dado obtido' : 'Registrar uso';
    const use = button(action, () => commit(current => recordDogmaUse(current, id)), id + '-use');
    use.disabled = !canUseDogma(sheet, id);
    controls.append(use);

    if (id === 'fome') {
      const toggle = button(entry.active ? 'Encerrar condição de Fome' : 'Registrar condição de Fome', () => commit(current => {
        current.dogmas[id].active = !current.dogmas[id].active;
      }), id + '-toggle');
      toggle.disabled = !eligible;
      controls.append(toggle);
    }

    if (rule.persistent && entry.active) {
      if (['dor', 'ansiedade'].includes(id)) {
        const maintain = button('Registrar manutenção', () => commit(current => {
          const active = current.dogmas[id];
          active.maintenance = (active.maintenance ?? 0) + 1;
        }), id + '-maintain');
        maintain.disabled = !eligible;
        controls.append(maintain);
      }
      if (id === 'dor') {
        const damageButton = button('Aplicar 1d4 de dano em si', () => commit(current => {
          if (current.resources.life == null) return false;
          const damage = Math.floor(Math.random() * 4) + 1;
          updateLife(current, Math.max(0, current.resources.life - damage));
          showMessage('liturgy-feedback', 'Dogma da Dor · dano aplicado: ' + damage + '.');
        }), id + '-damage');
        damageButton.disabled = !eligible;
        controls.append(damageButton);
      }
      if (id === 'ansiedade') {
        const corruptionButton = button('Aplicar +1 Corrupção', () => commit(current => {
          current.resources.corruption += 1;
        }), id + '-corruption');
        corruptionButton.disabled = !eligible;
        controls.append(corruptionButton);
      }
      const stopLabel = id === 'odio' ? 'Registrar fim após teste de Poder' : 'Encerrar efeito';
      controls.append(button(stopLabel, () => commit(current => {
        current.dogmas[id].active = false;
        current.dogmas[id].maintenance = 0;
      }), id + '-stop'));
    }
    detail.append(controls);
    return detail;
  }

  function classRites(sheet) {
    const { level } = sheet.resources;
    const controls = [];
    const known = Object.entries(dogmas).filter(([id, rule]) => sheet.dogmas[id]?.known && rule.level <= level);

    if (level >= 3) {
      const line = el('div');
      const label = el('label', 'Dogma a transmitir');
      const select = el('select');
      select.id = 'transmit-dogma';
      select.append(option('', 'Selecione'), ...known.map(([id, rule]) => option(id, rule.name)));
      const action = button('Registrar transmissão (+1 Corrupção)', () => {
        if (!select.value) return;
        commit(current => {
          current.rites.transmit = true;
          current.rites.lastTransmit = select.value;
          current.resources.corruption += 1;
        });
      }, 'transmit');
      action.disabled = Boolean(sheet.rites.transmit) || !known.length;
      label.append(select);
      line.append(el('p', 'Transmitir a Palavra · registre em interlúdio com consentimento do alvo.', 'note'), label, action);
      controls.push(line);
    }

    if (level >= 5) {
      const line = el('div');
      const label = el('label', 'Dogma para Heterodoxo');
      const select = el('select');
      select.id = 'heterodox-dogma';
      const eligible = Object.entries(dogmas).filter(([id, rule]) => !sheet.dogmas[id]?.known && rule.level <= level);
      select.append(option('', 'Selecione'), ...eligible.map(([id, rule]) => option(id, rule.name)));
      const used = sheet.rites.heterodox ?? 0;
      const limit = level >= 9 ? 2 : 1;
      const reference = el('p', null, 'note');
      reference.hidden = true;
      select.addEventListener('change', () => {
        const rule = dogmas[select.value];
        reference.hidden = !rule;
        reference.textContent = rule
          ? 'Nível ' + rule.level + '. ' + rule.rule + ' ' + rule.effect + (rule.duration ? ' ' + rule.duration : '')
          : '';
      });
      const action = button('Registrar Heterodoxo (+1 Corrupção)', () => {
        const id = select.value;
        if (!id) return;
        const rule = dogmas[id];
        if (!commit(current => recordHeterodoxUse(current, id))) {
          showMessage('liturgy-feedback', 'Confira o nível, a condição e os usos disponíveis antes de registrar Heterodoxo.');
          return;
        }
        showMessage('liturgy-feedback', 'Heterodoxo · ' + rule.name + '. ' + rule.effect);
      }, 'heterodox');
      action.disabled = used >= limit || !eligible.length;
      label.append(select);
      line.append(el('p', 'Heterodoxo · ' + used + '/' + limit + ' usos registrados.', 'note'), label, reference, action);
      controls.push(line);
    }

    if (level >= 6 && sheet.resources.life === 0 && sheet.death.painShellWindow && !sheet.death.painShellUsed) {
      const stock = inventoryState(sheet);
      const runes = sheet.entries.flatMap((item, index) => item.category === 'rune' && stock.items[index]?.arcana &&
        Number.isSafeInteger(item.remainingUses) && stock.items[index].maxUses != null ? [[index, item]] : []);
      const line = el('div');
      const label = el('label', 'Runa para Invólucro da Dor');
      const select = el('select');
      select.append(option('', 'Selecione'), ...runes.map(([index, item]) => option(index, item.name || categories.rune)));
      const action = button('Recuperar 2 usos da runa', () => {
        if (!select.value) return;
        const index = Number(select.value);
        commit(current => {
          const entry = current.entries[index];
          entry.remainingUses = Math.min(stock.items[index].maxUses, entry.remainingUses + 2);
          current.death.painShellUsed = true;
        });
      }, 'pain-shell');
      action.disabled = !runes.length;
      label.append(select);
      line.append(el('p', 'Invólucro da Dor · confirme que a entrada em Morrendo ocorreu em combate.', 'note'), label, action);
      controls.push(line);
    }
    replaceContents(find('class-rites'), ...controls);
  }

  return (sheet) => {
    const { level } = sheet.resources;
    const chosen = Object.entries(dogmas).filter(([id]) => sheet.dogmas[id]?.known);
    const limit = progressionAt(level).dogmas;
    find('dogma-count').textContent = chosen.length + '/' + limit + ' dogmas escolhidos' +
      (chosen.length > limit ? ' · acima do limite.' : '.');
    for (const [id, input] of choices) {
      input.checked = Boolean(sheet.dogmas[id]?.known);
      input.disabled = !input.checked && (dogmas[id].level > level || chosen.length >= limit);
    }
    const rows = chosen.map(([id, rule]) => dogmaView(sheet, id, rule));
    if (!rows.length) rows.push(el('p', 'Selecione os dogmas que Eblis conhece.', 'state'));
    replaceContents(ledger, ...rows);
    classRites(sheet);

    const learned = progression.filter(row => row.level <= level)
      .flatMap(row => row.abilities.filter(([name]) => name !== 'Liturgia' &&
        !(name === 'Pacto da Morte' && sheet.resources.life === 0)).map(([name, detail]) => {
        const line = el('div', null, 'ability-line');
        line.append(el('strong', name + ' · Nv ' + row.level), el('span', detail));
        return line;
      }));
    find('class-abilities').replaceChildren(...learned);
    find('progression-table').replaceChildren(...progression.map(row => {
      const line = el('li', 'Nv ' + row.level + ' · BP +' + row.bp + ' · ' + row.dogmas +
        ' dogmas' + (row.abilities.length ? ' · ' + row.abilities.map(([name]) => name).join(', ') : ''));
      if (row.level === level) line.setAttribute('aria-current', 'step');
      return line;
    }));
  };
}
