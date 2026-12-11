import { attributes, generalStats, newCharacterFields, skills, validateCharacterFields } from './nyara-rules.js';
import { hasLoadDisadvantage } from './sheet-inventory.js';
import { normalizeSheetData } from './sheet-format.js';

export const mandatory = ['luta', 'crime', 'furtividade'];
const bpByLevel = [2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6];
const mistByLevel = [8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 12, 13];
const sum = (...values) => values.includes(null) ? null : values.reduce((total, value) => total + value, 0);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const optionalCount = value => value === null || nonnegative(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const diceModes = ['1d8', '2d6', '2d8'];

export const abilities = [
  [1, 'mist', 'Dados de Bruma', 'O saldo volta ao máximo após um descanso longo.'],
  [1, 'opportunity', 'Ataque Oportuno', 'Ao acertar enquanto estiver furtiva, flanqueando ou com vantagem de terreno, acrescente dano do mesmo tipo. Cada dado de Bruma gasto conta para o limite de BP por turno.'],
  [1, 'cunning', 'Astúcia', 'Pode usar INT em Persuasão e Enganação.'],
  [1, 'sneak', 'Sorrateira', 'Furtividade soma duas vezes o BP. Pode se esconder como ação bônus se houver cobertura, testando Furtividade contra a Percepção do alvo. A partir do nível 3, tem vantagem em Furtividade.'],
  [2, 'smoke', 'Arma de fumaça', 'Ação bônus. Conjure uma arma leve corpo a corpo ou uma arma comum de arremesso. Pode atacar com ela como ação bônus no próximo turno. Dentro do seu Nevoeiro, conjure como ação livre e acrescente um dado do tipo da arma.'],
  [2, 'speed', 'Celeridade', 'Deslocamento terrestre padrão de 12 m.'],
  [3, 'sentinel', 'Sentinela nublado', 'Pode ver pelos olhos de uma sentinela a qualquer distância. Seu corpo fica cego e imóvel durante a visão. Um golpe dissipa a sentinela, que só pode ser movida com a conjuradora presente. O limite simultâneo é o BP.'],
  [4, 'stab', 'Apunhalar I', 'Ação bônus após acertar furtivamente pelas costas, mesmo se o alvo souber da sua presença. Aplica Sangramento.'],
  [4, 'increase1', 'Aumento de atributo I', 'Distribua dois pontos entre os atributos.'],
  [5, 'fog', 'Nevoeiro', 'Conjure um círculo de 9 m de diâmetro centrado em ponto a até 9 m. Dentro da névoa, seus alvos têm desvantagem em Percepção contra você e seus ataques preservam a furtividade.'],
  [5, 'extra', 'Ataque adicional', 'Em combate, faça dois ataques na mesma ação padrão.'],
  [6, 'trap', 'Emboscada', 'Crime passa a somar AGI e INT. Em interlúdio, monte a armadilha com os materiais adequados. O resultado do teste de Crime define a DT para percebê-la.'],
  [7, 'half', 'Semi-transparente', 'Reação contra um ataque que atinge o corpo físico. Reduz o dano pela metade, uma vez por descanso longo.'],
  [7, 'faint', 'Apunhalar II', 'Uma vez por descanso longo. Após acertar furtivamente pelas costas um alvo alheio à sua presença, se ele tiver sofrido mais de metade dos PV, fica desacordado por 1d4 horas. Sangramento opcional.'],
  [8, 'increase2', 'Aumento de atributo II', 'Distribua dois pontos entre os atributos.'],
  [9, 'sea', 'Bênção do mar', 'Em interlúdio, banhe-se em água salobra para reduzir 1 de Corrupção ou recuperar 2d6 PV. Uma vez por descanso longo.'],
  [9, 'usurp', 'Usurpar', 'Ao eliminar um alvo, recupere até dois Dados de Bruma. Limite de BP usos por descanso longo.'],
  [10, 'limbs', 'Membros dissipados', 'Ação. Dissipe momentaneamente parte do corpo para escapar de uma contenção.'],
  [11, 'intangible', 'Intangível', 'Reação contra um ataque que atinge o corpo físico. Nega o dano, uma vez por descanso longo.'],
  [12, 'increase3', 'Aumento de atributo III', 'Distribua dois pontos entre os atributos.'],
  [13, 'serene', 'Névoa serena', 'Ação. Área de 3 m de diâmetro ao redor de um alvo a até 9 m. Tenacidade com VIG evita sono de 1d4 horas. Acordar um alvo exige uma ação completa.'],
  [14, 'silence', 'Favorecer o silêncio', 'Ação. Suprime o som em círculo de 9 m de diâmetro centrado em ponto a até 18 m enquanto estiver ativa.'],
  [15, 'mistForm', 'Enevoar-se', 'Pode se tornar névoa livremente. A aplicação em cena fica com a mestra.'],
].map(([level, id, name, description]) => ({ level, id, name, description }));

export const actions = {
  opportunity: { confirm: 'Acertei e estou furtiva, flanqueando ou com vantagem de terreno.' },
  smoke: { cost: 1 },
  stab: { cost: 2, confirm: 'Acertei furtivamente pelas costas.' },
  fog: { cost: 4 },
  trap: { confirm: 'Estou em interlúdio e tenho os materiais dos efeitos escolhidos.' },
  half: { cost: 5, limit: 1, reaction: true, confirm: 'O ataque atinge o corpo físico e posso usar minha reação.' },
  faint: { limit: 1, confirm: 'Acertei furtivamente pelas costas um alvo alheio à minha presença. Ele sofreu mais de metade dos PV.' },
  sea: { limit: 1, confirm: 'Estou em interlúdio e tomei banho em água salobra.' },
  usurp: { limit: 'bp', confirm: 'Eliminei um alvo.' },
  limbs: { cost: 3 },
  intangible: { cost: 8, limit: 1, reaction: true, confirm: 'O ataque atinge o corpo físico e posso usar minha reação.' },
  serene: { cost: 4 },
  silence: { cost: 4 },
};

export const trapEffects = {
  hurt: { name: 'Machucar', materials: 'Objetos cortantes, perfurantes ou uma queda.' },
  poison: { name: 'Envenenar', cost: 2, materials: 'Veneno e meio de aplicação.' },
  infect: { name: 'Infeccionar', cost: 3, materials: 'Objeto contaminado que perfure a pele.' },
  burn: { name: 'Incendiar', cost: 3, materials: 'Combustível inflamável.' },
  paralyze: { name: 'Paralisar', cost: 4, materials: 'Toxina ou remédio que imobilize.' },
  blind: { name: 'Cegar', cost: 3, materials: 'Fonte de luz intensa ou objeto que interfira na visão.' },
};

export function newLexoh() {
  return {
    lexohVersion: 1, ...newCharacterFields(), vigorByLevel: {},
    mist: { balance: null, maximum: null, sentinels: null, spentTurn: 0, reactionUsed: false, uses: {} },
    dodgeMode: 'class', opportunityDice: null,
  };
}

export function validateLexoh(data) {
  if (data.lexohVersion !== 1 || 'nyaraVersion' in data || 'eblisVersion' in data) {
    throw new Error('Esta versão dos dados de Lexo’h não é reconhecida.');
  }
  validateCharacterFields(data);
  const { mist, vigorByLevel } = data;
  if (!object(mist) || !['balance', 'maximum', 'sentinels'].every(key => optionalCount(mist[key])) ||
      !nonnegative(mist.spentTurn) || typeof mist.reactionUsed !== 'boolean' || !object(mist.uses) ||
      Object.values(mist.uses).some(value => !nonnegative(value)) ||
      !object(vigorByLevel) || Object.values(vigorByLevel).some(value => !Number.isSafeInteger(value)) ||
      !['class', 'general'].includes(data.dodgeMode) ||
      !(data.opportunityDice === null || diceModes.includes(data.opportunityDice))) {
    throw new Error('Recursos ou ajustes da Prometida inválidos.');
  }
}

export function normalizeLexoh(value) {
  if (value == null) return newLexoh();
  const clean = normalizeSheetData(value);
  if (object(clean.mist) && !Object.hasOwn(clean.mist, 'reactionUsed')) clean.mist.reactionUsed = false;
  validateLexoh(clean);
  return clean;
}

export function lexohSkill(sheet, id, fallback) {
  const required = mandatory.includes(id);
  const recorded = sheet.skills[id];
  return {
    attribute: recorded?.attribute ?? fallback,
    trained: required || Boolean(recorded?.trained),
    mandatory: required, modifier: recorded?.modifier ?? null, override: recorded?.override ?? null,
  };
}

function lifeAt(sheet, level) {
  if (!level) return null;
  if (level === 1) return sum(26, sheet.attributes.VIG);
  const history = Array.from({ length: level }, (_, index) => sheet.vigorByLevel[index + 1] ?? null);
  return sum(26, 5 * (level - 1), ...history);
}

export function lexohStats(sheet) {
  const { level, life, corruption } = sheet.resources;
  const { AGI, INT, CAR } = sheet.attributes;
  const { overrides, mist } = sheet;
  const bp = overrides.bp ?? bpByLevel[level - 1] ?? null;
  const speed = overrides.speed ?? (level ? (level >= 2 ? 12 : 9) : null);
  const base = generalStats(sheet, speed);
  const totals = Object.fromEntries(skills.map(([id, , fallback]) => {
    const skill = lexohSkill(sheet, id, fallback);
    const attr = id === 'crime' && level >= 6 ? sum(AGI, INT) : sheet.attributes[skill.attribute];
    const proficiency = skill.trained ? (id === 'furtividade' ? sum(bp, bp) : bp) : 0;
    return [id, skill.override ?? sum(attr, proficiency, skill.modifier ?? 0)];
  }));
  const lifeMax = overrides.lifeMax ?? lifeAt(sheet, level);
  const corruptionMax = overrides.corruptionMax ?? sum(10, CAR);
  const defense = overrides.defense ?? sum(12, AGI);
  const reflexes = Boolean(sheet.skills.reflexos?.trained);
  const dodge = sheet.dodgeMode === 'general' ? sum(defense, bp) : sum(12, totals.reflexos);
  const mistMax = mist.maximum ?? (level ? sum(mistByLevel[level - 1], INT) : null);
  const opportunityDice = sheet.opportunityDice ?? (level >= 5 ? '2d8' : level >= 3 ? '2d6' : '1d8');
  const additional = skills.filter(([id]) => !mandatory.includes(id) && sheet.skills[id]?.trained).length;
  return {
    ...base, totals, bp, lifeMax, corruptionMax, defense, opportunityDice, additional,
    dodge: overrides.dodge ?? (reflexes ? dodge : null),
    block: overrides.block ?? (sheet.skills.tenacidade?.trained ? totals.tenacidade : null),
    additionalMax: sum(6, INT), mistMax: mistMax === null ? null : Math.max(0, mistMax),
    advantage: level >= 3,
    dying: life === 0,
    corruptionPeak: corruptionMax !== null && corruptionMax > 0 && corruption !== null && corruption >= corruptionMax,
    quickResource: '',
  };
}

export function rollDice(sides, count = 1, random = Math.random) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 1000) throw new Error('Use uma rolagem manual para esta quantidade de dados.');
  return Array.from({ length: count }, () => Math.floor(random() * sides) + 1);
}

export function rollSkill(sheet, id, mode = 'default', random = Math.random) {
  const totals = lexohStats(sheet);
  const bonus = totals.totals[id];
  if (!Number.isFinite(bonus)) throw new Error('Informe os atributos e o BP necessários, ou use um total manual.');
  const [, , fallback] = skills.find(([skillId]) => skillId === id);
  const usedAttributes = id === 'crime' && sheet.resources.level >= 6
    ? ['AGI', 'INT'] : [lexohSkill(sheet, id, fallback).attribute];
  const disadvantage = hasLoadDisadvantage(totals.load, ...usedAttributes);
  const advantage = id === 'furtividade' && totals.advantage;
  if (mode === 'default' && advantage && disadvantage) {
    throw new Error('Sorrateira dá vantagem e a sobrecarga dá desvantagem neste teste. Selecione o modo decidido pela mestra.');
  }
  const automatic = disadvantage ? 'disadvantage' : advantage ? 'advantage' : 'normal';
  const choice = mode === 'default' ? automatic : mode;
  const dice = rollDice(20, choice === 'normal' ? 1 : 2, random);
  const chosen = choice === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
  return { dice, bonus, total: chosen + bonus };
}

function available(level, id) {
  const ability = abilities.find(value => value.id === id);
  return ability && level !== null && level >= ability.level;
}

export function limitFor(stats, id) {
  return actions[id]?.limit === 'bp' ? stats.bp : actions[id]?.limit ?? null;
}

export function moveSentinel(sheet, amount) {
  if (!available(sheet.resources.level, 'sentinel')) throw new Error('Sentinela nublado exige nível 3.');
  const current = sheet.mist.sentinels;
  if (current === null || ![-1, 1].includes(amount)) throw new Error('Informe o número de sentinelas ativas.');
  const next = current + amount;
  if (next < 0 || (next > current && next > lexohStats(sheet).bp)) throw new Error('O limite de sentinelas simultâneas é o BP.');
  sheet.mist.sentinels = next;
}

export function nextTurn(sheet) {
  sheet.mist.spentTurn = 0;
  sheet.mist.reactionUsed = false;
}

export function longRest(sheet, confirmed) {
  const { mistMax } = lexohStats(sheet);
  if (!confirmed || mistMax === null) throw new Error('Confirme o descanso longo e informe o máximo de Bruma.');
  sheet.mist.balance = mistMax;
  nextTurn(sheet);
  for (const [id, action] of Object.entries(actions)) {
    if (action.limit) delete sheet.mist.uses[id];
  }
}

function makeTrap(sheet, request, stats, random) {
  const chosen = [...new Set(request.effects ?? [])];
  if (!chosen.length || chosen.some(id => !Object.hasOwn(trapEffects, id))) throw new Error('Escolha ao menos um efeito da armadilha.');
  const hurt = chosen.includes('hurt') ? request.amount : 0;
  if (!nonnegative(hurt) || (chosen.includes('hurt') && (hurt < 1 || hurt > stats.bp))) {
    throw new Error('Machucar aceita de 1 dado até o BP.');
  }
  const { INT, AGI } = sheet.attributes;
  const resistance = sum(8, stats.bp, AGI, INT);
  const paralysis = sum(8, stats.bp, INT);
  if (hurt && INT === null || chosen.some(id => ['poison', 'infect'].includes(id)) && resistance === null ||
      chosen.includes('paralyze') && paralysis === null) throw new Error('Informe AGI, INT e BP exigidos pelos efeitos.');
  const cost = hurt + chosen.reduce((total, id) => total + (trapEffects[id].cost ?? 0), 0);
  return {
    cost,
    result() {
      const test = rollSkill(sheet, 'crime', 'default', random);
      const detail = [];
      for (const id of chosen) {
        if (id === 'hurt') {
          const dice = rollDice(8, hurt, random);
          detail.push('Machucar ' + (dice.reduce((a, b) => a + b, 0) + hurt * INT) + ' (' + dice.join(' + ') + ' e ' + hurt + ' × INT).');
        }
        if (id === 'poison' || id === 'infect') detail.push(trapEffects[id].name + ' · Tenacidade (VIG), DT ' + resistance + '.');
        if (id === 'burn') detail.push('Condição Em chamas.');
        if (id === 'paralyze') detail.push('Paralisia · DT ' + paralysis + ' para escapar.');
        if (id === 'blind') detail.push('Cegueira por ' + rollDice(4, 1, random)[0] + ' turno(s).');
      }
      return 'DT para perceber ' + test.total + ' (Crime · d20 ' + test.dice.join('/') + '). ' + detail.join(' ');
    },
  };
}

export function applyAbility(sheet, id, request = {}, random = Math.random) {
  const action = actions[id];
  if (!Object.hasOwn(actions, id) || !available(sheet.resources.level, id)) throw new Error('Habilidade indisponível neste nível.');
  if (action.confirm && !request.confirmed) throw new Error('Confirme a condição descrita para usar a habilidade.');
  const stats = lexohStats(sheet);
  const limit = limitFor(stats, id);
  const spent = sheet.mist.uses[id] ?? 0;
  if (action.limit && (limit === null || spent >= limit)) throw new Error('Sem usos disponíveis até o próximo descanso longo.');
  if (action.reaction && sheet.mist.reactionUsed) throw new Error('A reação deste turno já foi registrada.');
  let cost = action.cost ?? 0;
  let trap;
  if (id === 'opportunity') {
    cost = request.amount;
    if (!nonnegative(cost) || cost < 1 || stats.bp === null || cost > stats.bp - sheet.mist.spentTurn) {
      throw new Error('O gasto excede o limite de BP por turno.');
    }
  } else if (id === 'trap') {
    trap = makeTrap(sheet, request, stats, random);
    cost = trap.cost;
  }
  if (cost && (sheet.mist.balance === null || sheet.mist.balance < cost)) {
    throw new Error('Informe um saldo de Bruma suficiente para este custo.');
  }

  let result = cost ? 'Gasto de ' + cost + ' em Bruma registrado.' : 'Uso registrado.';
  switch (id) {
    case 'opportunity': {
      const [count, sides] = stats.opportunityDice.split('d').map(Number);
      const dice = rollDice(sides, count * cost, random);
      const total = dice.reduce((a, b) => a + b, 0);
      sheet.mist.spentTurn += cost;
      result = '+' + total + ' de dano do mesmo tipo (' + dice.join(' + ') + ').';
      break;
    }
    case 'smoke':
      result = request.inFog && sheet.resources.level >= 5
        ? 'Arma de fumaça conjurada como ação livre. Acrescente um dado do tipo de dano da arma.'
        : 'Arma de fumaça conjurada como ação bônus. Pode atacar com ela como ação bônus no próximo turno.';
      break;
    case 'stab': result = 'Aplique a condição Sangramento.'; break;
    case 'half':
      if (request.damage != null && !nonnegative(request.damage)) throw new Error('Informe um dano físico válido.');
      result = request.damage == null ? 'Reduza o dano físico à metade.' : 'Dano físico reduzido a ' + (request.damage / 2) + '.';
      break;
    case 'intangible': result = 'Dano físico negado.'; break;
    case 'trap': result = trap.result(); break;
    case 'faint': result = 'Alvo desacordado por ' + rollDice(4, 1, random)[0] + ' hora(s). Sangramento opcional.'; break;
    case 'sea':
      if (request.effect === 'corruption' && sheet.resources.corruption !== null) {
        const reduced = Math.min(1, sheet.resources.corruption);
        if (!reduced) throw new Error('A Corrupção já está em zero.');
        sheet.resources.corruption -= reduced;
        result = 'Corrupção reduzida em ' + reduced + '.';
      } else if (request.effect === 'life' && sheet.resources.life !== null && stats.lifeMax !== null) {
        const room = stats.lifeMax - sheet.resources.life;
        if (room <= 0) throw new Error('A Vida já atingiu o máximo.');
        const dice = rollDice(6, 2, random);
        const gain = Math.min(room, dice[0] + dice[1]);
        sheet.resources.life += gain;
        result = gain + ' PV recuperado(s) (' + dice.join(' + ') + ').';
      } else throw new Error('Informe os valores de Vida ou Corrupção antes de aplicar o benefício.');
      break;
    case 'usurp': {
      if (sheet.mist.balance === null || stats.mistMax === null) throw new Error('Informe o saldo e o máximo de Bruma.');
      const gain = Math.min(2, stats.mistMax - sheet.mist.balance);
      if (gain <= 0) throw new Error('A Bruma já atingiu o máximo.');
      sheet.mist.balance += gain;
      result = gain + ' Dado(s) de Bruma recuperado(s).';
      break;
    }
    case 'serene': {
      const dc = sum(8, stats.bp, sheet.attributes.INT);
      if (dc === null) throw new Error('Informe INT e BP para calcular a DT.');
      result = 'Tenacidade (VIG) · DT ' + dc + '. Falha causa sono por ' + rollDice(4, 1, random)[0] + ' hora(s).';
      break;
    }
  }
  if (cost) sheet.mist.balance -= cost;
  if (action.reaction) sheet.mist.reactionUsed = true;
  if (action.limit) sheet.mist.uses[id] = spent + 1;
  return result;
}

export { attributes, skills };
