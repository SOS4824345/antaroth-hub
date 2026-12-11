import { advanceDeath, attributes, castOutcome, derived, inventoryState, mandatorySkills, metricLabels, skills, updateLife } from './eblis-rules.js';
import { button, display, el, find, inputField, numberOf, option, setValue, showMessage } from './eblis-dom.js';
import { formatMovement, hasLoadDisadvantage } from './sheet-inventory.js';

const rollD20 = () => Math.floor(Math.random() * 20) + 1;
const signed = value => value < 0 ? String(value) : '+' + value;
const adjustmentKeys = Object.keys(metricLabels);
const reactionLabels = { defense: 'Defesa', dodge: 'Esquiva', block: 'Bloqueio', bp: 'BP', speed: 'Deslocamento' };

function skillDisadvantages(sheet, current, attribute) {
  const hunger = current.hunger && ['FOR', 'AGI', 'VIG'].includes(attribute);
  const overloaded = hasLoadDisadvantage(inventoryState(sheet, current).main, attribute);
  return [hunger && 'Fome', overloaded && 'sobrecarga'].filter(Boolean);
}

export function setupCombat(read, commit) {
  const skillRows = new Map();
  const attributeInputs = new Map();
  const overrideInputs = new Map();
  const metrics = new Map();
  let vigorLevel = -1;
  let vigorInputs = new Map();
  const temporary = { dying: null, corruptionPeak: null };

  for (const key of attributes) {
    const { label, input } = inputField(key, { type: 'number', min: 0 });
    input.addEventListener('change', () => {
      const value = numberOf(input);
      if (value != null && input.validity.valid) commit(sheet => { sheet.attributes[key] = value; });
      else setValue(input, read().attributes[key]);
    });
    find('attributes').append(label);
    attributeInputs.set(key, input);
  }

  for (const key of adjustmentKeys) {
    const { label, input } = inputField(metricLabels[key] + ' · ajuste', { type: 'number' });
    input.placeholder = 'Padrão';
    input.addEventListener('change', () => commit(sheet => {
      const value = numberOf(input);
      if (value === null) delete sheet.overrides[key];
      else sheet.overrides[key] = value;
    }));
    find('overrides').append(label);
    overrideInputs.set(key, input);
  }

  for (const [id, text] of Object.entries(reactionLabels)) {
    const value = el('dd');
    const metric = el('div');
    metric.append(el('dt', text), value);
    find('combat-metrics').append(metric);
    metrics.set(id, value);
  }

  function editSkill(id, update) {
    commit(sheet => update(sheet.skills[id] ??= {}));
  }

  for (const [id, name, ...choices] of skills) {
    const row = el('tr');
    const title = el('th', name);
    title.scope = 'row';
    const attribute = el('select');
    attribute.setAttribute('aria-label', 'Atributo de ' + name);
    attribute.addEventListener('change', () => editSkill(id, state => { state.attribute = attribute.value; }));
    const trained = el('input');
    trained.type = 'checkbox';
    trained.disabled = mandatorySkills.includes(id);
    trained.setAttribute('aria-label', 'Proficiência em ' + name);
    trained.addEventListener('change', () => editSkill(id, state => { state.trained = trained.checked; }));
    const total = el('output');
    row.append(title);
    for (const child of [attribute, trained, total]) {
      const cell = el('td');
      cell.append(child);
      row.append(cell);
    }
    find('skill-rows').append(row);
    skillRows.set(id, { attribute, trained, total, choices });
  }

  function rollSkill(id) {
    const sheet = read();
    const current = derived(sheet);
    const { name, attribute, total } = current.skills[id];
    const disadvantages = skillDisadvantages(sheet, current, attribute);
    if (disadvantages.length > 1) {
      const message = name + ': Fome e sobrecarga impõem desvantagem neste teste. Consulte a mestra e role manualmente.';
      showMessage('skill-result', message);
      showMessage('skill-dialog-result', message);
      return;
    }
    const dice = disadvantages.length ? [rollD20(), rollD20()] : [rollD20()];
    const result = Math.min(...dice) + total;
    const dc = numberOf(find('skill-dc'));
    const failed = dc != null && result < dc;
    const deducted = failed && commit(advanceDeath);
    const comparison = dc == null ? '' : ' · DT ' + dc + (failed ? ' · falha' : ' · sucesso');
    const message = name + ': d20 ' + dice.join('/') + ' ' + signed(total) + ' = ' + result +
      comparison + (deducted ? ' · uma rodada descontada pelo Pacto da Morte.' : '.');
    showMessage('skill-result', message);
    showMessage('skill-dialog-result', message);
  }

  const skillDialog = find('skill-dialog');
  const selectedSkill = find('selected-skill');
  selectedSkill.append(...skills.map(([id, name]) => option(id, name)));
  const skillEditFields = find('skill-edit-fields');
  const skillRollFields = find('skill-roll-fields');

  function renderSkillEditor() {
    const id = selectedSkill.value;
    const saved = read().skills[id] ?? {};
    const modifier = inputField('Modificador', { type: 'number', value: saved.modifier ?? 0 });
    const override = inputField('Valor fixo (opcional)', { type: 'number', value: saved.override });
    modifier.input.addEventListener('change', () => editSkill(id, state => { state.modifier = numberOf(modifier.input) ?? 0; }));
    override.input.addEventListener('change', () => editSkill(id, state => { state.override = numberOf(override.input); }));
    skillEditFields.replaceChildren(modifier.label, override.label);
  }

  function openSkillDialog(rolling) {
    find('skill-dialog-title').textContent = rolling ? 'Rolar perícia' : 'Ajustes de perícia';
    skillRollFields.hidden = !rolling;
    skillEditFields.hidden = rolling;
    showMessage('skill-dialog-result', '');
    if (!rolling) renderSkillEditor();
    skillDialog.showModal();
    selectedSkill.focus();
  }

  find('skill-advanced-open').addEventListener('click', () => openSkillDialog(false));
  find('skill-roll-open').addEventListener('click', () => openSkillDialog(true));
  selectedSkill.addEventListener('change', () => {
    if (!skillEditFields.hidden) renderSkillEditor();
    showMessage('skill-dialog-result', '');
  });
  find('roll-skill').addEventListener('click', () => rollSkill(selectedSkill.value));

  for (const name of ['life', 'corruption']) {
    const input = find(name);
    input.addEventListener('change', () => {
      const value = numberOf(input);
      if ((name === 'life' && input.value === '') || (value != null && input.validity.valid)) {
        commit(sheet => {
          if (name === 'life') updateLife(sheet, value);
          else sheet.resources.corruption = value;
        });
      } else setValue(input, read().resources[name]);
    });
  }

  for (const control of document.querySelectorAll('[data-nudge]')) {
    control.addEventListener('click', () => {
      const [name, delta] = control.dataset.nudge.split(':');
      commit(sheet => {
        const value = Math.max(0, (sheet.resources[name] ?? 0) + Number(delta));
        if (name === 'life') updateLife(sheet, value);
        else sheet.resources.corruption = value;
      });
    });
  }
  find('death-rounds').addEventListener('change', () => {
    const input = find('death-rounds');
    if (input.validity.valid) commit(sheet => { sheet.death.rounds = numberOf(input); });
    else setValue(input, read().death.rounds);
  });
  find('advance-round').addEventListener('click', () => commit(advanceDeath));
  find('failed-skill').addEventListener('click', () => commit(advanceDeath));
  find('dodge-rule').addEventListener('change', () => commit(sheet => { sheet.dodgeRule = find('dodge-rule').value; }));

  function lifeHistory(sheet) {
    const level = sheet.resources.level;
    if (vigorLevel !== level) {
      vigorLevel = level;
      vigorInputs = new Map();
      find('vigor-history').replaceChildren();
      for (let index = 1; index <= level && level > 1; index++) {
        const { label, input } = inputField('VIG no nível ' + index, { type: 'number', min: 0 });
        input.placeholder = 'Não informado';
        input.addEventListener('change', () => {
          if (input.validity.valid) commit(current => {
            const value = numberOf(input);
            if (value == null) delete current.vigorByLevel[index];
            else current.vigorByLevel[index] = value;
          });
          else setValue(input, read().vigorByLevel[index]);
        });
        find('vigor-history').append(label);
        vigorInputs.set(index, input);
      }
    }
    for (const [index, input] of vigorInputs) setValue(input, sheet.vigorByLevel[index]);
  }

  function visualState(key, attribute, animation, enabled) {
    const body = document.body;
    if (temporary[key] === enabled) return;
    body.toggleAttribute(attribute, enabled);
    body.classList.remove(animation);
    if (temporary[key] !== null && enabled) {
      body.classList.add(animation);
    }
    temporary[key] = enabled;
  }

  function updateTrack(id, value, maximum) {
    const track = find(id);
    const known = value != null && Number.isFinite(maximum) && maximum > 0;
    const amount = known ? Math.max(0, Math.min(value, maximum)) : 0;
    track.style.setProperty('--fill', (known ? amount / maximum : 0) * 100 + '%');
    track.setAttribute('aria-valuemax', known ? String(maximum) : '1');
    track.setAttribute('aria-valuenow', String(amount));
    track.setAttribute('aria-valuetext', known ? value + ' de ' + maximum : 'Valor não informado');
    track.toggleAttribute('data-unknown', !known);
  }

  function render(sheet, current, load) {
    setValue(find('life'), sheet.resources.life);
    setValue(find('corruption'), sheet.resources.corruption);
    find('life-max').textContent = display(current.lifeMax);
    find('corruption-max').textContent = display(current.corruptionMax);
    updateTrack('life-track', sheet.resources.life, current.lifeMax);
    updateTrack('corruption-track', sheet.resources.corruption, current.corruptionMax);
    for (const [id, output] of metrics) {
      output.textContent = id === 'speed' ? formatMovement(load.effectiveSpeed) : display(current[id]);
    }
    for (const [key, input] of attributeInputs) setValue(input, sheet.attributes[key]);
    for (const [key, input] of overrideInputs) {
      setValue(input, sheet.overrides[key]);
      input.placeholder = String(current.standard[key] ?? 'Não calculado');
    }
    find('dodge-rule').value = sheet.dodgeRule;
    lifeHistory(sheet);
    find('reaction-note').textContent = 'Sem Bloqueio, o ataque precisa superar a Defesa ou a Esquiva aplicada. ' +
      'Reações: uma por turno. Declare antes da rolagem do agressor, contra ataques não mágicos.' +
      (current.hunger ? ' Esquiva indisponível enquanto Fome estiver ativa.' : !current.canDodge ? ' Esquiva exige proficiência em Reflexos.' : '') +
      (current.block == null ? ' Bloqueio exige proficiência em Tenacidade.' : ' Bloquear confirma o acerto e reduz o dano.');
    const dying = current.dying && sheet.resources.level >= 2;
    find('death-panel').hidden = !dying;
    setValue(find('death-rounds'), sheet.death.rounds);
    for (const id of ['advance-round', 'failed-skill']) find(id).disabled = sheet.death.rounds == null || sheet.death.rounds === 0;
    const state = [current.dying && 'Morrendo', current.corruptionPeak && 'Corrupção máxima atingida'].filter(Boolean).join(' · ');
    if (find('combat-state').textContent !== state) showMessage('combat-state', state);
    visualState('dying', 'data-dying', 'dying-enter', current.dying);
    visualState('corruptionPeak', 'data-corrupted', 'corruption-enter', current.corruptionPeak);

    const additional = Object.entries(current.skills).filter(([id, row]) => row.trained && !mandatorySkills.includes(id)).length;
    for (const [id, row] of skillRows) {
      const calculated = current.skills[id];
      const choices = Array.from(new Set([...row.choices, calculated.attribute]));
      if (row.attribute.dataset.choices !== choices.join(',')) {
        row.attribute.replaceChildren(...choices.map(attribute => option(attribute, attribute)));
        row.attribute.dataset.choices = choices.join(',');
      }
      row.attribute.value = calculated.attribute;
      row.trained.checked = calculated.trained;
      row.trained.disabled = mandatorySkills.includes(id) || (!calculated.trained && additional >= current.additionalSkills);
      row.total.textContent = calculated.total;
    }
    find('training-count').textContent = 'Poder, Misticismo e Persuasão são obrigatórias. Adicionais: ' +
      additional + '/' + current.additionalSkills + (additional > current.additionalSkills ? ' · acima do limite.' : '.');
  }

  return render;
}


export function makeItemCasting(index, read, commit) {
  const detail = el('details', null, 'cast-controls');
  detail.dataset.key = 'cast-' + index;
  const form = el('form');
  const cost = inputField('Usos gastos', { type: 'number', value: 1, min: 1, max: 999 });
  const dc = inputField('DT de Poder manual', { type: 'number', min: 1 });
  const total = inputField('Total de Poder', { type: 'number' });
  dc.input.placeholder = 'Padrão';
  total.input.placeholder = 'Role ou informe';
  cost.input.required = true;
  const values = el('div', null, 'field-grid cast-fields');
  values.append(cost.label, dc.label, total.label);
  const preview = el('p', null, 'note');
  const feedback = el('p', null, 'notice');
  feedback.setAttribute('role', 'status');
  feedback.hidden = true;
  const actions = el('div', null, 'actions');
  const submit = el('button', 'Registrar conjuração', 'accent-button');
  submit.type = 'submit';

  function update(sheet, item) {
    const outcome = castOutcome(sheet, numberOf(cost.input), numberOf(total.input), numberOf(dc.input));
    preview.textContent = 'Poder ' + signed(outcome.power) + ' · DT do teste ' + display(outcome.checkDC) +
      ' · DT de resistência ' + outcome.resistanceDC + ' · bônus de dano ' + signed(outcome.damageBonus) +
      '. Saldo: ' + display(sheet.entries[index].remainingUses) + '/' + display(item.maxUses) + '.';
    return outcome;
  }

  function message(text) {
    feedback.textContent = text;
    feedback.hidden = false;
  }

  function refresh() {
    const sheet = read();
    return update(sheet, inventoryState(sheet).items[index]);
  }

  for (const field of [cost, dc, total]) field.input.addEventListener('input', refresh);
  actions.append(button('Rolar Poder com vantagem', () => {
    const sheet = read();
    const current = derived(sheet);
    const { attribute, total: power } = current.skills.poder;
    const disadvantages = skillDisadvantages(sheet, current, attribute);
    if (disadvantages.length) {
      message('A vantagem de conjuração coincide com desvantagem por ' + disadvantages.join(' e ') +
        '. Consulte a mestra e informe o total de Poder.');
      return;
    }
    const dice = [rollD20(), rollD20()];
    setValue(total.input, Math.max(...dice) + power);
    refresh();
    message('Poder: d20 ' + dice.join('/') + ' ' + signed(power) + ' = ' + total.input.value + '.');
  }), submit);
  form.append(values, preview, actions, feedback);
  detail.append(el('summary', 'Conjuração'), form);

  form.addEventListener('submit', event => {
    event.preventDefault();
    const sheet = read();
    const spell = sheet.entries[index];
    const spent = numberOf(cost.input);
    const item = inventoryState(sheet).items[index];
    const outcome = update(sheet, item);
    if (spent == null || spent < 1 || !form.checkValidity()) return;
    if (!item.quantity) {
      message('Registre a posse da magia ou runa antes de conjurar.');
      return;
    }
    if (!Number.isSafeInteger(spell.remainingUses) || spell.remainingUses < spent) {
      message('Informe um saldo de usos suficiente antes de conjurar.');
      return;
    }
    if (outcome.failed == null) {
      message('Informe o total de Poder e a DT do teste para decidir a Corrupção.');
      return;
    }

    let shortened = false;
    commit(current => {
      current.entries[index].remainingUses -= spent;
      if (outcome.failed) {
        current.resources.corruption += outcome.corruption;
        shortened = advanceDeath(current);
      }
    });
    setValue(total.input, null);
    refresh();
    const detection = outcome.failed ? 'Falha no teste de Poder. Corrupção gerada: ' + outcome.corruption + '.'
      : 'Sucesso no teste de Poder.';
    message('Conjuração registrada. ' + detection + ' DT de resistência do alvo: ' + outcome.resistanceDC + '.' +
      (shortened ? ' Uma rodada foi descontada pelo Pacto da Morte.' : ''));
  });

  return { detail, update };
}
