import { rollDice } from './lexoh-rules.js';
import { elements, luccisStats, rollLuccisSkill } from './luccis-rules.js';

export const chosenAbilities = [
  { id: 'detect', level: 1, name: 'Detectar Alma', description: 'Use uma ação para identificar o tipo da alma de um alvo. Registre o que a mestra revelar.' },
  { id: 'absorb', level: 1, name: 'Absorver', description: 'Dobrador Anímico I. Ao sofrer um ataque físico ou mágico, gaste 1 Dado de Alma para rolar redução do elemento recebido até o fim da cena. Esta manobra não gasta reação.' },
  { id: 'deflect', level: 1, name: 'Defletir', description: 'Dobrador Anímico I. Após acertar um ataque físico, gaste 1 Dado de Alma como ação bônus imediata para adicionar dano de um elemento aleatório.' },
  { id: 'magic', level: 1, name: 'Resistência Mágica', description: 'Permite Bloqueio contra magia, mantendo o teste de resistência da magia. Use Declarar reação antes da rolagem de ataque.' },
  { id: 'understand', level: 2, name: 'Compreender', description: 'Dobrador Anímico II. Após acertar um ataque físico, gaste 1 Dado de Alma como ação bônus imediata para descobrir fraquezas e resistências elementais.' },
  { id: 'armor', level: 2, name: 'Armadura Etérea', description: 'Ao terminar um descanso, escolha até BP tipos de dano para resistir. A magnitude e a duração ficam a cargo da mestra.' },
  { id: 'repeat', level: 3, name: 'Repetir', description: 'Dobrador Anímico III. Após acertar um ataque físico, use ação bônus imediata e 1 Dado de Alma para causar dano adicional do elemento registrado por Absorver. Use uma única manobra na ação bônus.' },
  { id: 'victory', level: 3, name: 'Vencer ou Vencer', description: 'Ao chegar a 0 PV, teste Tenacidade com VIG. Com 15 ou mais, retorne a 1 PV. Uma vez por descanso longo. A segunda tentativa exige a sequela definida pela mestra.' },
  { id: 'increase1', level: 4, name: 'Aumento de Atributo I', description: 'Distribua 2 pontos pelos atributos com os campos de ajuste.' },
  { id: 'parry', level: 4, name: 'Aparar', description: 'Ao Bloquear, gaste 1 Dado de Alma para acrescentar FOR à redução. Sem ação, uma vez por turno.' },
  { id: 'heavy', level: 5, name: 'Combate Maciço', description: 'Vantagem apenas em ataques de Luta com FOR usando arma pesada. Confirme a condição no diálogo de rolagem.' },
  { id: 'power', level: 5, name: 'Potência', description: 'Ao correr pelo menos 3 m até um novo alvo, acrescente um dado da arma no primeiro ataque do turno.' },
  { id: 'bleed', level: 5, name: 'Sangrar', description: 'Após acertar um ataque físico, gaste 1 Dado de Alma. O alvo testa Tenacidade contra 8 + BP + FOR. A mestra aplica o efeito.' },
  { id: 'extra', level: 5, name: 'Ataque Adicional', description: 'Faça dois ataques na mesma ação padrão durante cena de combate.' },
  { id: 'fortitude', level: 6, name: 'Fortitude', description: 'A partir deste nível, some aos PV máximos o BP do respectivo avanço, além de 6 + VIG.' },
  { id: 'transcend', level: 7, name: 'Transcender', description: 'Ação bônus, 3 Dados de Alma para ativar e 1 para manter a cada turno. +2 em testes de FOR, +1d12 do tipo da arma em ataques físicos e +1d4 em Defletir ou Repetir.' },
  { id: 'bond', level: 8, name: 'Traçar Destino', description: 'Gaste 1 Dado de Alma para vincular um aliado voluntário cuja alma já detectou. Apenas um vínculo pode permanecer ativo. O aliado recebe Absorver quando ativa.' },
  { id: 'sever', level: 9, name: 'Amputar', description: 'Após acerto crítico, gaste 2 Dados de Alma como ação bônus imediata. O alvo testa Luta com FOR contra 8 + BP + FOR. A mestra determina o membro e o efeito.' },
  { id: 'transmute', level: 9, name: 'Transmutar', description: 'Após acertar um ataque, gaste 3 Dados de Alma como ação bônus imediata. O alvo testa Poder com CAR contra 8 + BP + FOR. Se falhar, ataques ao ponto fraco ignoram resistência com −1d8 no acerto, ou no teste de resistência à Corrupção para magias.' },
  { id: 'increase3', level: 12, name: 'Aumento de Atributo III', description: 'Distribua 2 pontos pelos atributos com os campos de ajuste.' },
];

const progress = level => level >= 5 ? 3 : level >= 3 ? 2 : 1;
const count = dice => dice.reduce((sum, value) => sum + value, 0);
const diceLabel = dice => dice.join(' + ');
const label = (element, amount) => element + ' · ' + amount;
const action = (confirm, cost = 0, extra = {}) => ({ confirm, cost, ...extra });
const hit = 'Acertei um ataque físico e confirmo o uso desta manobra.';
const restConditions = 'Descansei ao menos 8 horas em segurança, com alimentação e conforto.';
export const chosenActions = {
  detect: action('Usei uma ação para detectar a alma.', 0, { target: true, note: 'Tipo de alma revelado' }),
  absorb: action('Sofri um ataque físico ou mágico deste elemento.', 1, { element: true }),
  deflect: action(hit, 1),
  understand: action(hit, 1, { target: true, note: 'Fraquezas e resistências reveladas' }),
  armor: action('Concluí um descanso.', 0, { armor: true }),
  repeat: action(hit, 1),
  victory: action('Cheguei a 0 PV e a mestra confirmou a tentativa.', 0, { victory: true }),
  parry: action('Estou usando Bloqueio neste turno.', 1),
  power: action('Corri ao menos 3 m até um novo alvo. Este é meu primeiro ataque no turno.', 0, { weapon: true }),
  bleed: action(hit, 1),
  transcend: action('Usei uma ação bônus para ativar Transcender.', 3),
  'transcend-damage': action('Acertei um ataque físico enquanto Transcender está ativo.'),
  bond: action('O aliado é voluntário e sua alma já foi detectada.', 1, { target: true }),
  sever: action('Acertei um ataque crítico e uso a ação bônus imediata.', 2),
  transmute: action('Acertei um ataque e uso a ação bônus imediata.', 3),
  'weak-point': action('A mestra confirmou o ataque ao ponto fraco.'),
  rest: action(restConditions),
  reaction: action('Declarei a reação antes da rolagem de ataque.', 0, { reaction: true }),
};

export function availableChosenActions(level) {
  const abilities = chosenAbilities.filter(ability => ability.level <= level);
  return abilities.map(ability => {
    const rank = progress(level);
    const ranks = ['I', 'II', 'III'];
    if (ability.id === 'absorb') return { ...ability, name: 'Absorver ' + (rank === 3 ? 'II' : 'I'),
      description: ability.description + (rank === 3 ? ' A redução é 1d8.' : ' A redução é 1d6.') +
        (level >= 3 ? ' Você pode registrar um único elemento para Repetir.' : '') };
    if (ability.id === 'deflect' || ability.id === 'repeat') {
      const grade = ability.id === 'repeat' ? rank - 2 : rank - 1;
      return { ...ability, name: ability.name + ' ' + ranks[grade],
        description: ability.description + ' Dano adicional: ' + ['1d6', '1d12', '4d4'][rank - 1] + '.' };
    }
    return ability;
  });
}

function spend(soul, cost) {
  if (cost && (soul.balance === null || soul.balance < cost)) throw new Error('Informe um saldo de Dados de Alma suficiente.');
  if (cost) soul.balance -= cost;
}

export function changeSoul(sheet, value) {
  const maximum = luccisStats(sheet).soulMax;
  if (value !== null && (!Number.isSafeInteger(value) || value < 0 ||
      (value > (sheet.soul.balance ?? -1) && maximum !== null && value > maximum))) {
    throw new Error('O saldo excede o máximo de Dados de Alma. Revise o valor ou o ajuste do máximo.');
  }
  sheet.soul.balance = value;
}

export function advanceChosenTurn(sheet, maintain) {
  const { soul } = sheet;
  if (maintain && sheet.resources.level < 7) throw new Error('Transcender exige nível 7.');
  if (soul.transcending && maintain) spend(soul, 1);
  if (!maintain) soul.transcending = false;
  soul.reactionUsed = false;
  soul.parryUsed = false;
  soul.powerUsed = false;
  return maintain && soul.transcending ? 'Novo turno. Gasto de 1 Dado de Alma para manter Transcender.' : 'Novo turno. Reação, Aparar e Potência liberados.';
}

export function endChosenScene(sheet) {
  sheet.soul.absorbed = [];
  return 'Reduções de Absorver desta cena retiradas. O elemento registrado para Repetir foi preservado.';
}

const extraLevels = { 'transcend-damage': 7, 'weak-point': 9 };
const dcLabel = { bleed: 'Tenacidade', sever: 'Luta com FOR', transmute: 'Poder com CAR' };

export function useChosenAction(sheet, id, request, random = Math.random) {
  const { soul } = sheet;
  const level = sheet.resources.level;
  const required = chosenAbilities.find(ability => ability.id === id)?.level ?? extraLevels[id] ?? 1;
  const rule = Object.hasOwn(chosenActions, id) ? chosenActions[id] : null;
  if (!rule || !level || level < required) throw new Error('Habilidade indisponível neste nível.');
  if (!request.confirmed) throw new Error('Confirme a condição descrita antes de usar.');
  const stats = luccisStats(sheet);
  const target = request.target?.trim();
  const note = request.note?.trim();
  if (rule.target && !target || rule.note && !note) throw new Error('Informe o alvo e o que foi revelado pela mestra.');
  if (rule.cost && (soul.balance === null || soul.balance < rule.cost)) throw new Error('Informe um saldo de Dados de Alma suficiente.');
  let message;
  let trial;
  switch (id) {
    case 'detect':
    case 'understand':
      soul.observations.push({ kind: id === 'detect' ? 'soul' : 'elements', target, note });
      message = 'Observação registrada para ' + target + '.';
      break;
    case 'absorb': {
      const element = request.element;
      if (!elements.includes(element)) throw new Error('Selecione o elemento do ataque.');
      const reduction = rollDice(level >= 5 ? 8 : 6, 1, random)[0];
      soul.absorbed.push({ element, value: reduction });
      if (level >= 3 && request.record) soul.recorded = element;
      message = label(element, 'redução de ' + reduction + ' ponto(s) até o fim da cena.');
      break;
    }
    case 'deflect':
    case 'repeat': {
      if (id === 'repeat' && !soul.recorded) throw new Error('Registre um elemento por Absorver antes de usar Repetir.');
      const drawn = id === 'deflect' ? rollDice(12, 1, random)[0] : null;
      const element = drawn === null ? soul.recorded : elements[drawn - 1];
      const [sides, amount] = level >= 5 ? [4, 4] : level >= 3 ? [12, 1] : [6, 1];
      const dice = rollDice(sides, amount, random);
      if (level >= 7 && soul.transcending) dice.push(...rollDice(4, 1, random));
      message = label(element, count(dice) + ' de dano adicional (' + diceLabel(dice) + ').');
      if (drawn !== null) message += ' Elemento por d12: ' + drawn + '.';
      break;
    }
    case 'armor': {
      const selection = request.armor ?? [];
      if (stats.bp === null || selection.length > stats.bp || new Set(selection).size !== selection.length ||
          selection.some(element => !elements.includes(element))) {
        throw new Error('Selecione até BP resistências da lista.');
      }
      soul.armor = [...selection];
      message = 'Armadura Etérea atualizada. A mestra determina a aplicação das resistências.';
      break;
    }
    case 'victory': {
      if (sheet.resources.life !== 0) throw new Error('Vencer ou Vencer exige 0 PV.');
      if (soul.victoryUses >= 2 || (soul.victoryUses === 1 && !request.sequela)) {
        throw new Error('Uso regular já gasto. A segunda tentativa exige sequela confirmada pela mestra.');
      }
      trial = rollLuccisSkill(sheet, 'tenacidade', { fixed: 'VIG' }, random);
      soul.victoryUses += 1;
      message = 'Tenacidade com VIG: d20 ' + trial.dice.join('/') + ' · dado ' + trial.chosen +
        ' · total ' + trial.total + '. A fonte diz dado ≥15. Confirme com a mestra se o resultado vale.';
      break;
    }
    case 'reaction': {
      if (soul.reactionUsed) throw new Error('A reação deste turno já foi registrada.');
      const dodge = request.reaction === 'dodge';
      if (!dodge && request.reaction !== 'block') throw new Error('Selecione uma reação.');
      if (dodge && request.magic) throw new Error('Resistência Mágica permite Bloqueio, não Esquiva.');
      if (dodge && !sheet.skills.reflexos?.trained) throw new Error('Esquiva exige proficiência em Reflexos.');
      const value = dodge ? stats.dodge : stats.block;
      if (value === null) throw new Error('Preencha os valores necessários para declarar esta reação.');
      soul.reactionUsed = true;
      message = dodge ? 'Esquiva: o ataque precisa superar ' + value + '.'
        : 'Bloqueio: redução de ' + value + ' ponto(s) de dano, com acerto confirmado.' +
          (request.magic ? ' Faça também o teste de resistência da magia.' : '');
      break;
    }
    case 'parry':
      if (soul.parryUsed) throw new Error('Aparar já foi usado neste turno.');
      if (stats.block === null || sheet.attributes.FOR === null) throw new Error('Informe FOR e o Bloqueio.');
      soul.parryUsed = true;
      message = 'Aparar: Bloqueio de ' + (stats.block + sheet.attributes.FOR) + ' ponto(s).';
      break;
    case 'power': {
      if (soul.powerUsed) throw new Error('Potência só se aplica ao primeiro ataque do turno.');
      if (![4, 6, 8, 10, 12, 20].includes(request.weapon)) throw new Error('Selecione o dado da arma.');
      message = 'Dado adicional da arma (d' + request.weapon + '): ' + rollDice(request.weapon, 1, random)[0] + '.';
      soul.powerUsed = true;
      break;
    }
    case 'bleed':
    case 'sever':
    case 'transmute':
      if (stats.bp === null || sheet.attributes.FOR === null) throw new Error('Informe FOR e BP para determinar a dificuldade.');
      message = dcLabel[id] + ' do alvo · DT ' + (8 + stats.bp + sheet.attributes.FOR) + '. Confirme o resultado com a mestra.';
      break;
    case 'transcend':
      if (soul.transcending) throw new Error('Transcender já está ativo.');
      soul.transcending = true;
      message = 'Transcender ativo. Confirme a manutenção no próximo turno.';
      break;
    case 'transcend-damage':
      if (!soul.transcending) throw new Error('Transcender precisa estar ativo.');
      message = 'Dano adicional do tipo da arma: ' + rollDice(12, 1, random)[0] + ' (1d12).';
      break;
    case 'bond':
      if (soul.bond) throw new Error('Encerre o vínculo atual antes de registrar outro.');
      soul.bond = target;
      message = 'Vínculo registrado com ' + target + '.';
      break;
    case 'weak-point':
      message = 'Ponto fraco: penalidade de ' + rollDice(8, 1, random)[0] + ' (1d8). Confirme sua aplicação com a mestra.';
      break;
    case 'rest':
      soul.victoryUses = 0;
      message = 'Usos de Vencer ou Vencer liberados. A recuperação de Dados de Alma pode ser registrada manualmente.';
      break;
  }
  spend(soul, rule.cost);
  return { message: message + (rule.cost ? ' Gasto: ' + rule.cost + ' Dado(s) de Alma.' : ''), trial };
}
