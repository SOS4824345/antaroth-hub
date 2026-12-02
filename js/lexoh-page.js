import { button, display, el, find, inputField, numberOf, replaceContents, setValue, showMessage } from './eblis-dom.js';
import { mountCharacterSheet } from './nyara-page.js';
import { abilities, actions, applyAbility, diceModes, lexohSkill, lexohStats, limitFor, longRest,
  moveSentinel, nextTurn, normalizeLexoh, rollSkill, skills, trapEffects } from './lexoh-rules.js';
import { importLegacyLexoh } from './lexoh-import.js';

export function mountLexoh(initial, persistence, buildOffline) {
  return mountCharacterSheet(initial, persistence, buildOffline, {
    id: 'lexoh', normalize: normalizeLexoh, legacy: importLegacyLexoh,
    statsFor: lexohStats, skillFor: lexohSkill, setupClass: setupPrometida,
  });
}

function makeSelect(label, choices) {
  const wrapper = el('label', label);
  const input = el('select');
  input.append(...choices.map(([value, text]) => new Option(text, value)));
  wrapper.append(input);
  return { label: wrapper, input };
}

function setupPrometida({ read, commit, skillControls }) {
  const feedback = message => showMessage('class-feedback', message);
  const classDialog = find('class-dialog');
  const classForm = find('class-form');
  const classFields = find('class-action-fields');
  const rollDialog = find('roll-dialog');
  const balance = find('mist-balance');
  const classViews = new Map();
  const vigorInputs = new Map();
  const settings = find('class-settings');
  const usedFields = new Map();
  let shownLevel;
  let vigorLevel;
  let activeAction;
  let activeFields;
  let originLevel;

  function attempt(change, failure = feedback) {
    try { return commit(change); }
    catch (error) { failure(error.message); }
  }

  function field(label, onChange, min) {
    const item = inputField(label, { type: 'number', min });
    item.input.addEventListener('change', () => {
      if (item.input.validity.valid) onChange(numberOf(item.input));
    });
    return item;
  }

  const maximum = field('Bruma máxima · ajuste', value => attempt(sheet => { sheet.mist.maximum = value; }), 0);
  const sentinels = field('Sentinelas ativas · manual', value => attempt(sheet => { sheet.mist.sentinels = value; }), 0);
  const turn = field('Bruma gasta no turno', value => attempt(sheet => { sheet.mist.spentTurn = value ?? 0; }), 0);
  const dodge = makeSelect('Regra de Esquiva', [['class', 'Prometida · 12 + Reflexos'], ['general', 'Geral · Defesa + BP']]);
  dodge.input.addEventListener('change', () => attempt(sheet => { sheet.dodgeMode = dodge.input.value; }));
  const dice = makeSelect('Dano de Ataque Oportuno · ajuste', [['', 'Progressão da classe'], ...diceModes.map(value => [value, value])]);
  dice.input.addEventListener('change', () => attempt(sheet => { sheet.opportunityDice = dice.input.value || null; }));
  const reaction = el('label', null, 'check-line');
  const usedReaction = el('input');
  usedReaction.type = 'checkbox';
  usedReaction.addEventListener('change', () => attempt(sheet => { sheet.mist.reactionUsed = usedReaction.checked; }));
  reaction.append(usedReaction, el('span', 'Reação já usada neste turno'));
  settings.append(maximum.label, sentinels.label, turn.label, dodge.label, dice.label, reaction);
  for (const ability of abilities.filter(({ id }) => actions[id]?.limit)) {
    const counter = field(ability.name + ' · usos gastos', value => attempt(sheet => {
      if (value === null) delete sheet.mist.uses[ability.id];
      else sheet.mist.uses[ability.id] = value;
    }), 0);
    usedFields.set(ability.id, counter);
    settings.append(counter.label);
  }

  balance.addEventListener('input', () => {
    const value = numberOf(balance);
    if (balance.validity.valid && (balance.value === '' || value !== null)) {
      attempt(sheet => { sheet.mist.balance = value; });
    }
  });
  balance.addEventListener('blur', () => setValue(balance, read().mist.balance));
  for (const [id, delta] of [['mist-minus', -1], ['mist-plus', 1]]) {
    find(id).addEventListener('click', () => {
      if (read().mist.balance === null) return balance.focus();
      attempt(sheet => {
        const next = sheet.mist.balance + delta;
        if (!Number.isSafeInteger(next) || next < 0) throw new Error('Saldo de Bruma inválido.');
        if (delta > 0 && next > (lexohStats(sheet).mistMax ?? Infinity)) {
          throw new Error('O máximo de Bruma já foi atingido. Use o ajuste manual para exceções.');
        }
        sheet.mist.balance = next;
      });
    });
  }

  find('next-turn').addEventListener('click', () => {
    attempt(nextTurn);
    feedback('Ataque Oportuno e reação disponíveis para este turno.');
  });
  find('quick-opportunity').addEventListener('click', () => openAction(abilities.find(ability => ability.id === 'opportunity')));
  find('long-rest').addEventListener('click', () => openAction({ id: 'rest', name: 'Descanso longo',
    description: 'Recupera toda a Bruma e os usos que recarregam em descanso longo.' }));

  function openAction(ability) {
    activeAction = ability.id;
    originLevel = read().resources.level;
    activeFields = {};
    find('class-dialog-title').textContent = ability.name;
    find('class-dialog-summary').textContent = ability.description;
    classFields.replaceChildren();
    showMessage('class-action-result', '');
    find('class-action-apply').disabled = false;
    const action = actions[ability.id];
    const condition = ability.id === 'rest' ? 'Descansei pelo menos 8 horas, com alimentação, conforto e em local seguro.' : action?.confirm;
    if (condition) {
      const label = el('label', null, 'check-line');
      const checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.required = true;
      label.append(checkbox, el('span', condition));
      activeFields.confirmed = checkbox;
      classFields.append(label);
    }
    if (ability.id === 'opportunity' || ability.id === 'trap') {
      const amount = inputField(ability.id === 'trap' ? 'Dados para Machucar' : 'Dados de Bruma a gastar',
        { type: 'number', min: 1, value: 1 });
      amount.input.required = ability.id === 'opportunity';
      activeFields.amount = amount.input;
      if (ability.id === 'trap') {
        const group = el('fieldset');
        group.append(el('legend', 'Efeitos e materiais'));
        for (const [id, effect] of Object.entries(trapEffects)) {
          const label = el('label', null, 'check-line');
          const checkbox = el('input');
          checkbox.type = 'checkbox';
          checkbox.value = id;
          const text = effect.name + (effect.cost ? ' · ' + effect.cost + ' de Bruma' : ' · 1 de Bruma por dado') +
            '. ' + effect.materials;
          label.append(checkbox, el('span', text));
          group.append(label);
        }
        activeFields.effects = group;
        classFields.append(group);
      }
      classFields.append(amount.label);
    }
    if (ability.id === 'half') {
      const damage = inputField('Dano físico recebido (opcional)', { type: 'number', min: 0 });
      activeFields.damage = damage.input;
      classFields.append(damage.label);
    }
    if (ability.id === 'smoke' && originLevel >= 5) {
      const label = el('label', null, 'check-line');
      const checkbox = el('input');
      checkbox.type = 'checkbox';
      label.append(checkbox, el('span', 'Estou dentro do meu Nevoeiro.'));
      activeFields.inFog = checkbox;
      classFields.append(label);
    }
    if (ability.id === 'sea') {
      const effect = makeSelect('Benefício', [['corruption', 'Reduzir Corrupção'], ['life', 'Recuperar Vida']]);
      activeFields.effect = effect.input;
      classFields.append(effect.label);
    }
    if (action?.cost) classFields.append(el('p', 'Custo de ' + action.cost + ' de Bruma.', 'hint'));
    classDialog.showModal();
  }

  classForm.addEventListener('submit', event => {
    event.preventDefault();
    const { confirmed, amount, effects, effect, damage, inFog } = activeFields;
    const request = {
      confirmed: confirmed?.checked, amount: amount ? numberOf(amount) : undefined,
      effects: effects ? [...effects.querySelectorAll('input:checked')].map(input => input.value) : undefined,
      effect: effect?.value, damage: damage ? numberOf(damage) : undefined, inFog: inFog?.checked,
    };
    const result = attempt(sheet => {
      if (sheet.resources.level !== originLevel) throw new Error('O nível mudou. Abra novamente esta habilidade.');
      if (activeAction === 'rest') {
        longRest(sheet, request.confirmed);
        return 'Dados de Bruma e usos de classe recuperados.';
      }
      return applyAbility(sheet, activeAction, request);
    }, message => showMessage('class-action-result', message));
    if (result) {
      find('class-action-apply').disabled = true;
      feedback(result);
      showMessage('class-action-result', result);
    }
  });
  find('class-action-close').addEventListener('click', () => classDialog.close());
  find('roll-close').addEventListener('click', () => rollDialog.close());
  const skillPicker = find('roll-skill');
  skillPicker.append(...skills.map(([id, name]) => new Option(name, id)));
  function openRoll(id) {
    if (id) skillPicker.value = id;
    find('roll-mode').value = 'default';
    find('roll-dc').value = '';
    showMessage('roll-result', '');
    rollDialog.showModal();
  }
  find('roll-open').addEventListener('click', () => openRoll());
  find('roll-form').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const { dice, bonus, total } = rollSkill(read(), skillPicker.value, find('roll-mode').value);
      const dc = numberOf(find('roll-dc'));
      const record = 'd20 ' + dice.join('/') + ' ' + (bonus < 0 ? '− ' : '+ ') + Math.abs(bonus) + ' = ' + total +
        (dc === null ? '.' : ' · ' + (total >= dc ? 'sucesso' : 'falha') + ' contra DT ' + dc + '.');
      showMessage('roll-result', record);
    } catch (error) { showMessage('roll-result', error.message); }
  });

  function renderVigor(level) {
    if (vigorLevel === level) return;
    vigorLevel = level;
    vigorInputs.clear();
    const container = find('vigor-fields');
    container.replaceChildren();
    for (let number = 1; number <= level && level > 1; number += 1) {
      const item = field('VIG · nível ' + number, value => attempt(sheet => {
        if (value === null) delete sheet.vigorByLevel[number];
        else sheet.vigorByLevel[number] = value;
      }));
      container.append(item.label);
      vigorInputs.set(number, item.input);
    }
    find('vigor-history').hidden = !(level > 1);
  }

  function renderAbilities(level) {
    if (shownLevel === level) return;
    shownLevel = level;
    classViews.clear();
    const cards = [];
    for (const ability of abilities.filter(ability => level && ability.level <= level)) {
      const { id, name, description } = ability;
      const card = el('details', null, 'class-ability');
      card.dataset.key = id;
      const heading = el('summary', name);
      const tag = el('span', 'Nível ' + ability.level, 'ability-level');
      heading.append(tag);
      card.append(heading, el('p', description));
      const metric = el('p', null, 'hint');
      metric.hidden = true;
      card.append(metric);
      if (id === 'sneak') card.append(button('Rolar Furtividade', () => openRoll('furtividade')));
      if (id === 'sentinel') {
        const controls = el('div', null, 'actions');
        controls.append(button('Adicionar sentinela', () => attempt(sheet => moveSentinel(sheet, 1))),
          button('Dissipar sentinela', () => attempt(sheet => moveSentinel(sheet, -1))));
        card.append(controls);
      }
      if (Object.hasOwn(actions, id)) card.append(button(id === 'trap' ? 'Montar armadilha' : 'Usar ' + name, () => openAction(ability)));
      classViews.set(id, metric);
      cards.push(card);
    }
    replaceContents(find('class-abilities'), ...cards);
  }

  const skillChoices = new Map(skills.map(([id, , ...choices]) => [id, choices]));
  for (const [id, { select }] of skillControls) {
    const allowed = [...skillChoices.get(id), ...(['enganacao', 'persuasao'].includes(id) ? ['INT'] : [])];
    for (const option of select.options) {
      if (!allowed.includes(option.value)) option.textContent = option.value + ' · ajuste';
    }
    if (id === 'crime') select.append(new Option('AGI + INT', 'combined'));
  }

  function render(sheet, stats) {
    const { level } = sheet.resources;
    renderVigor(level);
    renderAbilities(level);
    find('class-empty').hidden = level !== null;
    find('next-turn').hidden = find('long-rest').hidden = find('quick-opportunity').hidden = level === null;
    find('mist-maximum').textContent = stats.mistMax === null ? '' : '/ ' + stats.mistMax;
    const forEdit = (input, value) => { if (document.activeElement !== input) setValue(input, value); };
    forEdit(balance, sheet.mist.balance);
    forEdit(maximum.input, sheet.mist.maximum);
    forEdit(sentinels.input, sheet.mist.sentinels);
    sentinels.label.hidden = !(level >= 3) && sheet.mist.sentinels === null;
    forEdit(turn.input, sheet.mist.spentTurn);
    usedReaction.checked = sheet.mist.reactionUsed;
    forEdit(dodge.input, sheet.dodgeMode);
    forEdit(dice.input, sheet.opportunityDice);
    for (const [id, counter] of usedFields) {
      const available = level >= abilities.find(ability => ability.id === id).level;
      counter.label.hidden = !available && !sheet.mist.uses[id];
      forEdit(counter.input, sheet.mist.uses[id] ?? null);
    }
    for (const [number, input] of vigorInputs) forEdit(input, sheet.vigorByLevel[number] ?? null);
    const crime = skillControls.get('crime').select;
    crime.disabled = level >= 6;
    crime.lastElementChild.hidden = level < 6;
    crime.value = level >= 6 ? 'combined' : lexohSkill(sheet, 'crime', 'AGI').attribute;
    find('proficiency-count').textContent = 'Proficiências extras: ' + stats.additional + ' / ' + display(stats.additionalMax) +
      (stats.additionalMax !== null && stats.additional > stats.additionalMax ? ' · acima do limite' : '');
    for (const [id, metric] of classViews) {
      const action = actions[id];
      const limit = limitFor(stats, id);
      const spent = sheet.mist.uses[id] ?? 0;
      let text = action?.cost ? action.cost + ' de Bruma' : '';
      if (action?.limit) text += (text ? ' · ' : '') + Math.max(0, (limit ?? 0) - spent) + ' / ' + display(limit) + ' usos';
      if (id === 'opportunity') text = stats.opportunityDice + ' por dado · ' + sheet.mist.spentTurn + ' / ' + display(stats.bp) + ' usados neste turno';
      if (id === 'sentinel') text = display(sheet.mist.sentinels) + ' / ' + display(stats.bp) + ' sentinelas ativas';
      metric.textContent = text;
      metric.hidden = !text;
    }
  }
  render.reset = () => {
    if (classDialog.open) classDialog.close();
    if (rollDialog.open) rollDialog.close();
  };
  return render;
}
