// Catálogo de regras gerais e da classe Mártir. Nenhuma escolha de campanha.
import { inventoryLoad, mayIncreaseLoad } from './sheet-inventory.js';

export const attributes = ['FOR', 'AGI', 'VIG', 'INT', 'SEN', 'CAR'];
export const skills = [
  ['acuidade', 'Acuidade', 'SEN'], ['adestramento', 'Adestramento', 'SEN'],
  ['artes', 'Artes e ofícios', 'CAR', 'INT'], ['atletismo', 'Atletismo', 'FOR', 'AGI'],
  ['ciencias', 'Ciências', 'INT'], ['crime', 'Crime', 'AGI', 'INT'],
  ['enganacao', 'Enganação', 'CAR'], ['engenharia', 'Engenharia e tecnologias', 'INT'],
  ['furtividade', 'Furtividade', 'AGI'], ['historia', 'História', 'INT'],
  ['intimidacao', 'Intimidação', 'CAR'], ['intuicao', 'Intuição', 'SEN'],
  ['investigacao', 'Investigação', 'INT'], ['luta', 'Luta', 'FOR'],
  ['linguagens', 'Linguagens', 'INT'], ['medicina', 'Medicina', 'INT'],
  ['misticismo', 'Misticismo', 'INT'], ['percepcao', 'Percepção', 'SEN'],
  ['persuasao', 'Persuasão', 'CAR'], ['reflexos', 'Reflexos', 'AGI'],
  ['poder', 'Poder', 'CAR'], ['religiao', 'Religião', 'INT'],
  ['sobrevivencia', 'Sobrevivência', 'SEN'], ['tenacidade', 'Tenacidade', 'VIG'],
];
export const mandatorySkills = ['poder', 'misticismo', 'persuasao'];

export const progression = [
  [2, 3, [['Liturgia', 'Escolha dogmas respeitando seu limite e pré-requisitos.'],
    ['Resistir ao Profano I', 'Vantagem em testes de Poder para conjurar.']]],
  [2, 4, [['Pacto da Morte', 'Permite agir a 0 PV. Cada falha de perícia desconta uma rodada. Retornar a 1 PV acrescenta 1 Corrupção.']]],
  [2, 4, [['Transmitir a Palavra', 'Em interlúdio e com consentimento, ensine um dogma conhecido para um uso pelo alvo. O uso concedido expira na próxima transmissão. Uma vez por descanso longo, com +1 Corrupção.'],
    ['Força de Vontade I', 'Some CAR ao dano de magias.'], ['Mais Runas I', 'A bolsa comporta duas runas além do inventário.']]],
  [3, 5, [['Aumento de Atributo I', 'Distribua dois pontos de atributo.'], ['Rituais Poderosos I', '+2 à DT de resistência contra suas magias.']]],
  [3, 5, [['Heterodoxo I', 'Use um dogma desconhecido que cumpra os pré-requisitos, uma vez por descanso longo, com +1 Corrupção.'],
    ['Resistir ao Profano II', 'Reduza em 1 a Corrupção causada ao conjurar.'], ['Mais Runas II', 'A bolsa passa a comportar quatro runas.']]],
  [3, 6, [['Consumir Arcano I', 'Uma magia em mãos pode ser consumida. Ela deixa de ocupar espaço e ganha um uso máximo.'],
    ['Invólucro da Dor', 'Ao entrar em Morrendo em combate, recupere dois usos de uma runa consumida. Uma vez por descanso.']]],
  [4, 6, [['Força de Vontade II', 'Pode usar o bônus de Poder no dano de magias em lugar de CAR.']]],
  [4, 7, [['Aumento de Atributo II', 'Distribua dois pontos de atributo.'], ['Consumir Arcano II', 'Pode consumir uma segunda magia.']]],
  [4, 7, [['Heterodoxo II', 'A capacidade passa a dois usos por descanso longo.'],
    ['Rituais Poderosos II', 'A classe menciona +2 à DT para resistir a magias. Aplique conforme a decisão da mestra.']]],
  [5, 8, []],
  [5, 8, [['Consumir Arcano III', 'Pode consumir uma terceira magia.']]],
  [5, 9, [['Aumento de Atributo III', 'Distribua dois pontos de atributo.']]],
  [6, 9, []],
  [6, 10, []],
  [6, 12, [['Contato Extraplanar', 'Permite conjurar a entidade do pacto.']]],
].map(([bp, dogmas, abilities], index) => ({ level: index + 1, bp, dogmas, abilities }));

export const dogmas = Object.fromEntries([
  ['sangue', 'Sangue', 1, 'bp', 'Consuma algumas gotas de sangue.', '+1d8 sombrio aos ataques físicos ou mágicos de um aliado a até 9 m.', 'Ação para consumir. Efeito até o fim da cena.', true],
  ['dor', 'Dor', 1, 'car', 'Sofra 1d4 de dano por rodada enquanto o dogma estiver ativo.', 'Aliados a até 18 m recebem +1d4 em testes de perícia.', 'Ação para ativar, ação bônus para manter.', true],
  ['fome', 'Fome', 1, 'bp', 'Na ficção, o Mártir deve ficar mais de 12 horas sem comer ou cumprir a purgação ritual até sentir fome. Até comer, há desvantagem em FOR, AGI e VIG e a Esquiva fica indisponível.', 'Distribua 6d6 de cura entre outros alvos a até 9 m de você. A cura não se aplica ao próprio Mártir.', 'Ação completa para purgação, ação bônus para curar. A condição termina ao comer.', false],
  ['sermao', 'Sermão', 1, 'long', 'Pregue a palavra de Vol-Kareth.', 'Reduza em 1 a sua Corrupção. Reduza em 1 a de cada ouvinte ou em 1d4 a de um único ouvinte.', null, false],
  ['martir', 'Mártir', 1, 'bp', 'Aceite sofrer dano de um ataque passivamente.', 'Cada ataque sofrido concede 1d6 para um teste seu ou de um aliado. O limite corresponde aos dados obtidos.', 'Ação bônus para oferecer um dado.', false],
  ['confissao', 'Confissão', 1, 'car', 'Durante um diálogo, confesse um pecado do qual se arrependa.', 'Vantagem em testes de CAR contra quem ouviu a confissão, exceto ataques.', null, false],
  ['desejo', 'Desejo', 3, 'long', 'Busque um objeto que já tenha visto, com intenção genuína.', 'Perceba sua direção. Um teste de Intuição com CAR determina a precisão.', null, false],
  ['odio', 'Ódio', 3, null, 'A fúria impele o Mártir a matar seus inimigos e facilita a influência da entidade.', 'Acrescente um dado do mesmo tipo ao dano dos ataques físicos ou mágicos.', 'Ação para ativar, sem ação para manter. Para desativar, faça um teste de Poder com uma ação.', true],
  ['flagelo', 'Flagelo', 3, 'bp', 'Inflija ferimentos a si mesmo deliberadamente.', 'Sofra VIG d6 de dano e converta o dano sofrido em cura para um aliado.', 'Ação.', false],
  ['cansaco', 'Cansaço', 5, 'long', 'Permaneça acordado por pelo menos 40 horas. Até descansar, reduza o deslocamento à metade e tenha desvantagem em INT e SEN.', 'Distribua dois pontos de uso entre suas magias.', null, false],
  ['culpa', 'Culpa', 5, 'long', 'Tenha pelo menos metade da Corrupção máxima e faça uma prece.', 'Reduza sua Corrupção em 1.', null, false],
  ['gula', 'Gula', 5, 'long', 'O excesso causa mal-estar: comida dá desvantagem em FOR, AGI e VIG; álcool ou drogas dão desvantagem em INT, SEN e AGI.', 'Recupere 6d6 PV ou um ponto de uso de magia.', 'A condição dura uma hora.', false],
  ['ansiedade', 'Ansiedade', 7, 'bp', 'Ative o dogma. A cada turno ativo, ganhe 1 Corrupção.', 'Você ganha uma segunda ação por turno.', 'Ação para ativar, sem ação para manter ou encerrar.', true],
  ['sacrificio', 'Sacrifício', 7, 'long', 'Ofereça a carne de um ser em sacrifício à entidade.', 'Distribua os PV do sacrifício entre você e os aliados como cura ou PV extras, até 10 × CAR.', 'Reação.', false],
  ['punicao', 'Punição Divina', 7, 'long', 'Faça a prece e sofra 6d8 de dano psíquico.', 'Reduza em 1d4 a Corrupção de um alvo ou a sua.', null, false],
].map(([id, name, level, limit, rule, effect, duration, persistent]) =>
  [id, { name, level, limit, rule, effect, duration, persistent }]));

export const categories = {
  weapon: 'Armas', rune: 'Runas', magic: 'Magias', item: 'Inventário',
  ability: 'Habilidades adquiridas', affinity: 'Afinidades divinas',
  obelisk: 'Obelisco metálico', monolith: 'Monólito de pedra',
  tower: 'Torre de vidro', pillar: 'Pilar branco',
};
export const metricLabels = {
  lifeMax: 'PV máximos', corruptionMax: 'Corrupção máxima', defense: 'Defesa',
  dodge: 'Esquiva', block: 'Bloqueio', bp: 'BP', speed: 'Deslocamento',
  inventory: 'Espaços de inventário', additionalSkills: 'Perícias adicionais', resistance: 'Bônus à DT das magias',
};

export const sheetVersion = 1;

export function newSheet() {
  return {
    eblisVersion: sheetVersion,
    identification: { name: 'Eblis' },
    resources: { level: 1, life: null, corruption: 0 },
    attributes: Object.fromEntries(attributes.map(key => [key, 0])),
    vigorByLevel: {},
    skills: {},
    overrides: {},
    dogmas: {},
    death: { rounds: null, painShellUsed: false, occurrence: 0 },
    rites: { heterodox: 0, transmit: false },
    entries: [],
    conditions: '',
    notes: '',
    dodgeRule: 'class',
  };
}

export function progressionAt(level) {
  return progression[level - 1] ?? progression[0];
}

function standardLife(sheet, level) {
  if (level === 1) return 24 + sheet.attributes.VIG;
  const history = Array.from({ length: level }, (_, index) => sheet.vigorByLevel[index + 1]);
  if (history.some(value => !Number.isInteger(value))) return null;
  return history.reduce((life, vigor, index) => life + vigor + (index ? 5 : 0), 24);
}

export function derived(sheet) {
  const { level } = sheet.resources;
  const { AGI, CAR, FOR, INT } = sheet.attributes;
  const row = progressionAt(level);
  const bp = sheet.overrides.bp ?? row.bp;
  const skillsById = Object.fromEntries(skills.map(([id, name, ...choices]) => {
    const state = sheet.skills[id] ?? {};
    const attribute = attributes.includes(state.attribute) ? state.attribute : choices[0];
    const trained = mandatorySkills.includes(id) || Boolean(state.trained);
    const base = sheet.attributes[attribute] + (trained ? bp : 0) + (state.modifier ?? 0);
    return [id, { name, attribute, trained, base, total: state.override ?? base }];
  }));
  const defense = 10 + AGI;
  const standard = {
    lifeMax: standardLife(sheet, level),
    corruptionMax: 12 + CAR,
    defense,
    dodge: 10 + skillsById.reflexos.total,
    block: skillsById.tenacidade.total,
    bp: row.bp,
    speed: 9,
    inventory: 6 + FOR,
    additionalSkills: 6 + INT,
    resistance: 0,
  };
  const value = key => sheet.overrides[key] ?? standard[key];
  const hunger = Boolean(sheet.dogmas.fome?.active);
  const canDodge = skillsById.reflexos.trained && !hunger;
  const generalDodge = canDodge ? value('defense') + bp : null;
  const corruptionMax = value('corruptionMax');
  return {
    standard, skills: skillsById, bp, corruptionMax, lifeMax: value('lifeMax'),
    defense: value('defense'), speed: value('speed'),
    classDodge: canDodge ? value('dodge') : null, generalDodge, canDodge, hunger,
    dodge: canDodge ? (sheet.overrides.dodge ?? (sheet.dodgeRule === 'general' ? generalDodge : standard.dodge)) : null,
    block: skillsById.tenacidade.trained ? value('block') : null,
    additionalSkills: value('additionalSkills'), inventory: value('inventory'),
    bag: level >= 5 ? 4 : level >= 3 ? 2 : 0,
    consumed: level >= 11 ? 3 : level >= 8 ? 2 : level >= 6 ? 1 : 0,
    corruptionPeak: corruptionMax > 0 && sheet.resources.corruption >= corruptionMax,
    dying: sheet.resources.life === 0,
  };
}

export function maximumUses(sheet, id) {
  switch (dogmas[id]?.limit) {
    case 'bp': return Math.max(0, sheet.overrides.bp ?? progressionAt(sheet.resources.level).bp);
    case 'car': return Math.max(0, sheet.attributes.CAR);
    case 'long': return 1;
    default: return null;
  }
}

export function remaining(sheet, id) {
  const maximum = maximumUses(sheet, id);
  const spent = sheet.dogmas[id]?.spent;
  return maximum === null || spent == null ? null : Math.max(0, maximum - spent);
}

export function setDogmaKnown(sheet, id, known) {
  const rule = dogmas[id];
  const { level } = sheet.resources;
  if (!Object.hasOwn(dogmas, id) || (known && (level < rule.level ||
      (!sheet.dogmas[id]?.known && Object.keys(dogmas).filter(key => sheet.dogmas[key]?.known).length >= progressionAt(level).dogmas)))) return false;
  const entry = sheet.dogmas[id] ??= {};
  entry.known = known;
  if (!known) entry.active = false;
  return true;
}

function meetsCorruptionRequirement(sheet, id) {
  return id !== 'culpa' || sheet.resources.corruption >= derived(sheet).corruptionMax / 2;
}

export function canUseDogma(sheet, id) {
  const rule = dogmas[id];
  const entry = sheet.dogmas[id];
  const uses = remaining(sheet, id);
  if (!Object.hasOwn(dogmas, id) || !entry?.known || sheet.resources.level < rule.level ||
      (rule.limit && (uses == null || uses === 0)) || (rule.persistent && entry.active) ||
      (id === 'fome' && !entry.active)) return false;
  return meetsCorruptionRequirement(sheet, id);
}

export function recordDogmaUse(sheet, id) {
  if (!canUseDogma(sheet, id)) return false;
  const rule = dogmas[id];
  const entry = sheet.dogmas[id];
  if (rule.limit) entry.spent += 1;
  if (rule.persistent) entry.active = true;
  if (id === 'culpa' || id === 'sermao') {
    sheet.resources.corruption = Math.max(0, sheet.resources.corruption - 1);
  }
  return true;
}

export function recordLongRest(sheet) {
  for (const [id, entry] of Object.entries(sheet.dogmas)) {
    if (id !== 'flagelo' && entry?.known && maximumUses(sheet, id) !== null) entry.spent = 0;
  }
  sheet.rites.heterodox = 0;
  sheet.rites.transmit = false;
  sheet.death.painShellUsed = false;
  sheet.death.painShellWindow = false;
}

export function recordHeterodoxUse(sheet, id) {
  if (!Object.hasOwn(dogmas, id)) return false;
  const { level } = sheet.resources;
  const limit = level >= 9 ? 2 : 1;
  const used = sheet.rites.heterodox ?? 0;
  if (level < 5 || level < dogmas[id].level || sheet.dogmas[id]?.known ||
      used >= limit || !meetsCorruptionRequirement(sheet, id)) return false;
  sheet.rites.heterodox = used + 1;
  sheet.rites.lastHeterodox = id;
  sheet.resources.corruption += 1;
  return true;
}

export function castOutcome(sheet, cost, total, customDC = null) {
  const { level } = sheet.resources;
  const power = derived(sheet).skills.poder.total;
  const checkDC = customDC ?? [null, 16, 18, 20][cost] ?? null;
  const failed = total == null || checkDC == null ? null : total < checkDC;
  return {
    power, checkDC, failed, advantage: level >= 1,
    resistanceDC: 8 + power + (level >= 4 ? 2 : 0) + (sheet.overrides.resistance ?? 0),
    corruption: failed ? Math.max(0, cost - (level >= 5 ? 1 : 0)) : 0,
    damageBonus: level >= 7 ? power : level >= 3 ? sheet.attributes.CAR : 0,
  };
}

export function updateLife(sheet, value) {
  const prior = sheet.resources.life;
  if (value === 0 && prior !== 0) {
    sheet.death.rounds = null;
    sheet.death.occurrence = (sheet.death.occurrence ?? 0) + 1;
    sheet.death.painShellWindow = sheet.resources.level >= 6;
  }
  if (value !== 0) sheet.death.painShellWindow = false;
  if (prior === 0 && value === 1 && sheet.resources.level >= 2) sheet.resources.corruption += 1;
  sheet.resources.life = value;
}

export function advanceDeath(sheet) {
  if (sheet.resources.life !== 0 || sheet.resources.level < 2 ||
      !Number.isInteger(sheet.death.rounds) || sheet.death.rounds <= 0) return false;
  sheet.death.rounds -= 1;
  return true;
}

export const isMagicalItem = item => item.category === 'rune' || item.category === 'magic';
export const isEquipment = item => isMagicalItem(item) || item.category === 'weapon' || item.category === 'item';

function units(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 1;
}

function occupancy(capacity, used, requested = used) {
  return { capacity, used, free: Math.max(0, capacity - used), excess: Math.max(0, requested - capacity) };
}

export function inventoryState(sheet, current = derived(sheet)) {
  let carried = 0;
  let bagged = 0;
  let requestedBag = 0;
  let consumed = 0;
  let requestedArcana = 0;

  // As marcações armazenadas são intenções. Uma redução de nível ou uma
  // importação pode invalidá-las, mas só a alocação efetiva é recalculada.
  const items = sheet.entries.map(entry => {
    if (!isEquipment(entry)) return null;

    const quantity = units(entry.quantity);
    const spaces = units(entry.spaces);
    const wantsArcana = isMagicalItem(entry) && Boolean(entry.consumed) && quantity > 0;
    if (wantsArcana) requestedArcana += 1;
    const arcana = wantsArcana && consumed < current.consumed ? 1 : 0;
    consumed += arcana;

    const wantsBag = entry.category === 'rune' && entry.inBag ? quantity - arcana : 0;
    requestedBag += wantsBag;
    const bag = Math.min(wantsBag, current.bag - bagged);
    bagged += bag;
    const mainUnits = quantity - bag - arcana;
    const mainSpaces = mainUnits * spaces;
    carried += mainSpaces;

    return { quantity, spaces, bag, mainUnits, mainSpaces, arcana,
      maxUses: Number.isSafeInteger(entry.maxUses) ? entry.maxUses + arcana : null };
  });

  return { items, main: inventoryLoad(Math.max(0, current.inventory), carried, current.speed),
    bag: occupancy(current.bag, bagged, requestedBag),
    arcana: occupancy(current.consumed, consumed, requestedArcana) };
}

export function inventoryExpansion(before, after) {
  const special = ['bag', 'arcana'].find(group => after[group].excess > before[group].excess);
  if (special) return special;
  return mayIncreaseLoad(before.main.used, after.main) ? null : 'main';
}
