import { button, display, el, find, inputField, numberOf, replaceContents, setValue, showMessage } from './eblis-dom.js';
import { mountCharacterSheet } from './nyara-page.js';
import { elements, luccisSkill, luccisStats, normalizeLuccis, rollLuccisSkill } from './luccis-rules.js';
import { skills } from './nyara-rules.js';
import { advanceChosenTurn, availableChosenActions, changeSoul, chosenActions, endChosenScene, useChosenAction } from './luccis-abilities.js';

export function mountLuccis(initial, persistence, buildOffline) {
  return mountCharacterSheet(initial, persistence, buildOffline, {
    id: 'luccis', normalize: normalizeLuccis, statsFor: luccisStats, skillFor: luccisSkill, setupClass: setupEscolhido,
  });
}

function selectField(label, choices) {
  const wrapper = el('label', label);
  const input = el('select');
  input.append(...choices.map(([value, text]) => new Option(text, value)));
  wrapper.append(input);
  return { label: wrapper, input };
}

function checkbox(label, required = false) {
  const node = el('label', null, 'check-line');
  const input = el('input');
  input.type = 'checkbox';
  input.required = required;
  node.append(input, el('span', label));
  return { label: node, input };
}

const actions = {
  reaction: { name: 'Declarar reação', description: 'Escolha Esquiva ou Bloqueio antes de saber o resultado do ataque.' },
  turn: { name: 'Próximo turno', description: 'Libera a reação, Aparar e Potência. Manter Transcender custa 1 Dado de Alma.' },
  scene: { name: 'Encerrar cena', description: 'Limpa apenas as reduções de Absorver da cena atual.' },
  rest: { name: 'Registrar descanso longo', description: 'Libera Vencer ou Vencer. O saldo de Dados de Alma permanece como registrado.' },
  'transcend-damage': { name: 'Dano de Transcender', description: 'Role 1d12 de dano adicional do tipo da arma em um ataque físico.' },
  'weak-point': { name: 'Atacar ponto fraco', description: 'Role a penalidade de Transmutar apenas para um ponto fraco confirmado pela mestra.' },
};
const choicesOf = values => values.map(value => [value, value]);

function setupEscolhido({ read, commit }) {
  const dialog = find('class-dialog');
  const fields = find('class-action-fields');
  const apply = find('class-action-apply');
  const balance = find('soul-balance');
  const settings = find('class-settings');
  const vigorFields = new Map();
  let currentLevel;
  let active;
  let inputs;
  let resultButton;
  let dialKey;
  let recordsKey;

  function attempt(change, target = 'class-feedback') {
    try { return commit(change); }
    catch (error) { showMessage(target, error.message); }
  }

  function adjust(label, set, min) {
    const field = inputField(label, { type: 'number', min });
    field.input.addEventListener('change', () => {
      if (field.input.validity.valid) attempt(sheet => set(sheet, numberOf(field.input)));
    });
    return field;
  }

  const maximum = adjust('Dados de Alma máximos · ajuste', (sheet, value) => { sheet.soul.maximum = value; }, 0);
  const strength = adjust('FOR inicial · nível 1', (sheet, value) => { sheet.initialStrength = value; });
  const dodge = selectField('Regra de Esquiva', [['class', 'Escolhido · 10 + Reflexos'], ['general', 'Geral · Defesa + BP']]);
  dodge.input.addEventListener('change', () => attempt(sheet => { sheet.dodgeMode = dodge.input.value; }));
  const victoryUses = adjust('Vencer ou Vencer · tentativas gastas', (sheet, value) => { sheet.soul.victoryUses = value ?? 0; }, 0);
  victoryUses.input.max = '2';
  const reaction = checkbox('Reação já usada neste turno');
  reaction.input.addEventListener('change', () => attempt(sheet => { sheet.soul.reactionUsed = reaction.input.checked; }));
  settings.append(maximum.label, dodge.label, reaction.label, victoryUses.label);

  function setBalance(value) {
    attempt(sheet => changeSoul(sheet, value), 'soul-feedback');
    setValue(balance, read().soul.balance);
  }
  balance.addEventListener('change', () => {
    showMessage('soul-feedback', '');
    if (balance.validity.valid) setBalance(numberOf(balance));
    else setValue(balance, read().soul.balance);
  });
  for (const [id, delta] of [['soul-minus', -1], ['soul-plus', 1]]) {
    find(id).addEventListener('click', () => {
      showMessage('soul-feedback', '');
      const current = read().soul.balance;
      if (current === null) balance.focus();
      else setBalance(Math.max(0, current + delta));
    });
  }

  function addInput(key, field) {
    inputs[key] = field.input;
    fields.append(field.label);
    return field.input;
  }

  function open(id, ability = actions[id]) {
    active = { id, level: read().resources.level };
    inputs = {};
    resultButton?.remove();
    resultButton = null;
    fields.replaceChildren();
    showMessage('class-action-result', '');
    find('class-dialog-title').textContent = ability.name;
    find('class-dialog-summary').textContent = ability.description;
    apply.disabled = false;
    const rule = chosenActions[id];
    if (rule?.confirm) addInput('confirmed', checkbox(rule.confirm, true));
    if (id === 'scene') addInput('confirmed', checkbox('Confirmo que a cena terminou.', true));
    if (id === 'turn' && read().soul.transcending) addInput('maintain', checkbox('Manter Transcender e gastar 1 Dado de Alma'));
    if (rule?.target) addInput('target', inputField(id === 'bond' ? 'Nome do aliado' : 'Alvo')).required = true;
    if (rule?.note) addInput('note', inputField(rule.note, { multiline: true })).required = true;
    if (rule?.element) {
      addInput('element', selectField('Elemento recebido', [['', 'Selecione'], ...choicesOf(elements)])).required = true;
      if (active.level >= 3) addInput('record', checkbox('Registrar este elemento para Repetir'));
    }
    if (rule?.armor) {
      const list = el('fieldset');
      list.append(el('legend', 'Resistências · até ' + display(luccisStats(read()).bp)));
      inputs.armor = elements.map(value => {
        const field = checkbox(value);
        field.input.value = value;
        field.input.checked = read().soul.armor.includes(value);
        list.append(field.label);
        return field.input;
      });
      fields.append(list);
    }
    if (rule?.victory && read().soul.victoryUses === 1) addInput('sequela', checkbox('A mestra confirmou a sequela da segunda tentativa.', true));
    if (rule?.weapon) addInput('weapon', selectField('Dado da arma', [4, 6, 8, 10, 12, 20].map(value => [value, 'd' + value])));
    if (rule?.reaction) {
      addInput('reaction', selectField('Reação', [['block', 'Bloqueio'], ['dodge', 'Esquiva']]));
      addInput('magic', checkbox('O ataque é mágico'));
    }
    if (rule?.cost) fields.append(el('p', 'Custo: ' + rule.cost + ' Dado(s) de Alma.', 'hint'));
    dialog.showModal();
  }

  for (const [element, id] of [['reaction-open', 'reaction'], ['next-turn', 'turn'], ['end-scene', 'scene'], ['rest', 'rest']]) {
    find(element).addEventListener('click', () => {
      if (id === 'turn' && (!read().soul.transcending || read().resources.level < 7)) {
        const result = attempt(sheet => advanceChosenTurn(sheet, false));
        if (result) showMessage('class-feedback', result);
      } else open(id);
    });
  }
  find('class-action-close').addEventListener('click', () => dialog.close());
  find('class-form').addEventListener('submit', event => {
    event.preventDefault();
    const result = attempt(sheet => {
      if (sheet.resources.level !== active.level) throw new Error('O nível mudou. Abra a habilidade novamente.');
      if (active.id === 'turn') return { message: advanceChosenTurn(sheet, Boolean(inputs.maintain?.checked)) };
      if (active.id === 'scene') return { message: endChosenScene(sheet) };
      return useChosenAction(sheet, active.id, {
        ...Object.fromEntries(Object.entries(inputs).filter(([key]) => key !== 'armor')
          .map(([key, input]) => [key, input.type === 'checkbox' ? input.checked : input.value])),
        armor: inputs.armor?.filter(input => input.checked).map(input => input.value),
        weapon: Number(inputs.weapon?.value),
      });
    }, 'class-action-result');
    if (!result) return;
    apply.disabled = true;
    showMessage('class-action-result', result.message);
    showMessage('class-feedback', result.message);
    if (result.trial && Math.max(result.trial.total, result.trial.chosen) >= 15) {
      resultButton = button('Aplicar sucesso confirmado · 1 PV', () => {
        const applied = attempt(sheet => {
          if (sheet.resources.life !== 0) throw new Error('O valor de Vida mudou.');
          sheet.resources.life = 1;
          return true;
        }, 'class-action-result');
        if (applied) {
          resultButton.disabled = true;
          showMessage('class-action-result', 'Luccis voltou a 1 PV.');
        }
      });
      apply.after(resultButton);
    }
  });

  const rollDialog = find('roll-dialog');
  const skillPicker = find('roll-skill');
  skillPicker.append(...skills.map(([id, name]) => new Option(name, id)));
  const heavy = checkbox('Ataque com arma pesada · Combate Maciço');
  find('roll-result').before(heavy.label);
  function updateHeavy() {
    heavy.label.hidden = read().resources.level < 5 || skillPicker.value !== 'luta';
  }
  skillPicker.addEventListener('change', updateHeavy);
  find('roll-open').addEventListener('click', () => {
    find('roll-mode').value = 'default';
    find('roll-dc').value = '';
    heavy.input.checked = false;
    updateHeavy();
    showMessage('roll-result', '');
    rollDialog.showModal();
  });
  find('roll-close').addEventListener('click', () => rollDialog.close());
  find('roll-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const { dice, bonus, attribute, total } = rollLuccisSkill(read(), skillPicker.value, {
        mode: find('roll-mode').value, heavy: !heavy.label.hidden && heavy.input.checked,
      });
      const dc = numberOf(find('roll-dc'));
      showMessage('roll-result', attribute + ' · d20 ' + dice.join('/') + ' ' + (bonus < 0 ? '− ' : '+ ') + Math.abs(bonus) + ' = ' + total +
        (dc === null ? '.' : ' · ' + (total >= dc ? 'sucesso' : 'falha') + ' contra DT ' + dc + '.'));
    } catch (error) { showMessage('roll-result', error.message); }
  });

  function renderLevel(level) {
    if (level === currentLevel) return;
    currentLevel = level;
    const container = find('vigor-fields');
    container.replaceChildren(strength.label);
    vigorFields.clear();
    for (let stage = 1; stage <= level && level > 1; stage++) {
      const field = adjust('VIG · nível ' + stage, (sheet, value) => {
        if (value === null) delete sheet.vigorByLevel[stage];
        else sheet.vigorByLevel[stage] = value;
      });
      container.append(field.label);
      vigorFields.set(stage, field.input);
    }
    find('vigor-history').hidden = level < 2;
    find('class-empty').hidden = level !== null;
    for (const id of ['reaction-open', 'next-turn', 'end-scene', 'rest']) find(id).hidden = level === null;
    const cards = availableChosenActions(level).map(ability => {
      const { id, name, level: unlock, description } = ability;
      const card = el('details', null, 'class-ability');
      card.dataset.key = id;
      const summary = el('summary', name);
      summary.append(el('span', 'Nível ' + unlock, 'ability-level'));
      card.append(summary, el('p', description));
      if (Object.hasOwn(chosenActions, id)) card.append(button('Usar ' + name, () => open(id, ability)));
      if (id === 'transcend') card.append(' ', button('Rolar dano da forma', () => open('transcend-damage')));
      if (id === 'transmute') card.append(' ', button('Rolar penalidade do ponto fraco', () => open('weak-point')));
      return card;
    });
    replaceContents(find('class-abilities'), ...cards);
  }

  function renderRecords(soul, level, bp) {
    const key = JSON.stringify([soul.absorbed, soul.armor, soul.recorded, soul.bond, soul.observations, soul.transcending, level, bp]);
    if (key === recordsKey) return;
    recordsKey = key;
    const panel = el('details', null, 'class-ability');
    panel.dataset.key = 'soul-records';
    panel.append(el('summary', 'Registros anímicos e elementais'));
    panel.append(el('p', 'Armadura Etérea: ' + (soul.armor.join(', ') || 'sem seleção') +
      (bp !== null && soul.armor.length > bp ? ' · acima do BP atual. Revise após descansar.' : '.')));
    if (soul.transcending) panel.append(el('p', 'Transcender ativo.'));
    if (soul.recorded) panel.append(el('p', 'Elemento registrado: ' + soul.recorded + '.'));
    if (soul.absorbed.length) {
      const list = el('ul');
      for (const { element, value } of soul.absorbed) list.append(el('li', element + ' · ' + value + ' ponto(s) até o fim da cena'));
      panel.append(list);
      if (level >= 3) {
        const field = selectField('Registrar elemento absorvido', choicesOf([...new Set(soul.absorbed.map(item => item.element))]));
        panel.append(field.label, button('Registrar elemento', () => {
          attempt(sheet => { sheet.soul.recorded = field.input.value; });
        }, 'retain-element'));
      }
    }
    if (soul.bond) {
      panel.append(el('p', 'Vínculo: ' + soul.bond), button('Encerrar vínculo confirmado pela mestra', () => {
        attempt(sheet => { sheet.soul.bond = ''; });
      }));
    }
    if (soul.observations.length) {
      const list = el('ul');
      for (const [index, record] of soul.observations.entries()) {
        const item = el('li', record.target + ' · ' + (record.kind === 'soul' ? 'Alma' : 'Fraquezas e resistências') + ' · ' + record.note);
        item.append(' ', button('Excluir observação', () => {
          if (confirm('Excluir a observação registrada para ' + record.target + '?')) attempt(sheet => { sheet.soul.observations.splice(index, 1); });
        }));
        list.append(item);
      }
      panel.append(list);
    }
    replaceContents(find('soul-records'), panel);
  }

  function render(sheet, stats) {
    const { level } = sheet.resources;
    const { soul } = sheet;
    renderLevel(level);
    renderRecords(soul, level, stats.bp);
    setValue(strength.input, sheet.initialStrength);
    for (const [stage, input] of vigorFields) setValue(input, sheet.vigorByLevel[stage]);
    setValue(maximum.input, soul.maximum);
    setValue(dodge.input, sheet.dodgeMode);
    setValue(victoryUses.input, soul.victoryUses);
    victoryUses.label.hidden = level < 3 && soul.victoryUses === 0;
    reaction.input.checked = soul.reactionUsed;
    if (document.activeElement !== balance) setValue(balance, soul.balance);
    find('soul-maximum').textContent = stats.soulMax === null ? '' : '/ ' + stats.soulMax;
    find('soul-minus').disabled = soul.balance === 0;
    find('soul-plus').disabled = soul.balance !== null && stats.soulMax !== null && soul.balance >= stats.soulMax;
    const key = soul.balance + ':' + stats.soulMax;
    if (dialKey !== key) {
      dialKey = key;
      const size = stats.soulMax !== null && stats.soulMax <= 30 ? stats.soulMax : 0;
      find('soul-dial').replaceChildren(...Array.from({ length: size }, (_, index) => {
        const star = el('span', null, 'soul-star');
        star.toggleAttribute('data-filled', soul.balance !== null && index < soul.balance);
        return star;
      }));
    }
    find('proficiency-count').textContent = 'Proficiências adicionais: ' + stats.additional + ' / ' +
      display(stats.additionalMax) + (stats.additionalMax !== null && stats.additional > stats.additionalMax ? ' · acima do limite' : '');
  }
  render.reset = () => {
    if (dialog.open) dialog.close();
    if (rollDialog.open) rollDialog.close();
    showMessage('soul-feedback', '');
    showMessage('class-feedback', '');
  };
  return render;
}
