import { display, el } from './eblis-dom.js';
import { normalizeEblis } from './eblis-import.js';
import {
  attributes, categories, derived, dogmas, inventoryState, maximumUses, progression,
  progressionAt, remaining, skills,
} from './eblis-rules.js';
import { abilities, actions, lexohSkill, lexohStats, limitFor, normalizeLexoh } from './lexoh-rules.js';
import { generalStats, normalizeNyara, recordLabels, skillState } from './nyara-rules.js';
import { availableChosenActions, chosenActions } from './luccis-abilities.js';
import { luccisSkill, luccisStats, normalizeLuccis } from './luccis-rules.js';
import { formatMovement, inventoryLoadLabel, inventoryLoadNotice } from './sheet-inventory.js';

const normalizers = { eblis: normalizeEblis, nyara: normalizeNyara, lexoh: normalizeLexoh, luccis: normalizeLuccis };
const versions = { eblis: 'eblisVersion', nyara: 'nyaraVersion', lexoh: 'lexohVersion', luccis: 'luccisVersion' };
const entryLabels = {
  quantity: 'Quantidade', spaces: 'Espaços por unidade', damage: 'Dano', range: 'Alcance',
  resistance: 'Resistência', duration: 'Duração', recharge: 'Recarga',
};
const groupLabels = {
  ...categories, item: 'Inventário', ability: 'Habilidades e registros',
  resource: 'Recursos registrados', tower: 'Registros de torre',
};
const numeric = value => Number.isFinite(value) ? value : null;
const text = value => typeof value === 'string' && value.trim() ? value : null;

function pair(value, maximum) {
  return maximum == null ? display(value) : display(value) + ' / ' + maximum;
}

function projectEblis(sheet, totals) {
  const { level } = sheet.resources;
  const stock = inventoryState(sheet, totals);
  const registered = Object.entries(dogmas).filter(([id]) => sheet.dogmas[id]?.known);
  const resources = [
    ['Dogmas escolhidos', pair(registered.length, progressionAt(level).dogmas)],
  ];
  if (stock.bag.capacity) resources.push(['Bolsa de runas', pair(stock.bag.used, stock.bag.capacity)]);
  if (stock.arcana.capacity) resources.push(['Consumir Arcano', pair(stock.arcana.used, stock.arcana.capacity)]);
  if (level >= 2 && totals.dying) resources.push(['Rodadas do Pacto da Morte', numeric(sheet.death.rounds)]);
  if (level >= 3) resources.push(['Transmitir a Palavra', sheet.rites.transmit ? 'Usada' : 'Disponível']);
  if (level >= 5) resources.push(['Usos de Heterodoxo registrados', numeric(sheet.rites.heterodox)]);
  if (level >= 6) resources.push(['Invólucro da Dor', sheet.death.painShellUsed ? 'Usado' : 'Sem uso registrado']);
  const classAbilities = progression.filter(row => row.level <= level).flatMap(row =>
    row.abilities.map(([name, description]) => ({ name, description, fields: [['Nível', row.level]] })));
  const classDogmas = registered.map(([id, rule]) => {
    const entry = sheet.dogmas[id];
    const maximum = maximumUses(sheet, id);
    return {
      name: rule.name,
      description: [rule.rule, rule.effect, rule.duration, text(entry.description)].filter(Boolean).join('\n\n'),
      fields: [
        ['Nível', rule.level], ['Usos', maximum == null ? null : pair(remaining(sheet, id), maximum)],
        ['Estado', entry.active ? 'Ativo' : null], ['Manutenções registradas', numeric(entry.maintenance)],
      ],
    };
  });
  return { resources, classAbilities, classDogmas, stock };
}

function projectClass(character, sheet, totals) {
  if (character.id === 'eblis') return projectEblis(sheet, totals);
  if (character.id === 'nyara') return { resources: [], classAbilities: [], classDogmas: [] };
  if (character.id === 'luccis') {
    const { soul } = sheet;
    const resources = [
      ['Dados de Alma', pair(soul.balance, totals.soulMax)],
      ['Proficiências adicionais', pair(totals.additional, totals.additionalMax)],
      ['Armadura Etérea', soul.armor.join(', ') || null],
      ['Absorver nesta cena', soul.absorbed.map(({ element, value }) => element + ': ' + value).join(', ') || null],
      ['Elemento registrado', soul.recorded], ['Vínculo', text(soul.bond)],
      ['Reação no turno', soul.reactionUsed ? 'Usada' : 'Sem uso registrado'],
      ['Transcender', soul.transcending ? 'Ativo' : null],
    ];
    const classAbilities = availableChosenActions(sheet.resources.level).map(({ id, name, level, description }) => ({
      name, description, fields: [['Nível', level], ['Custo em Dados de Alma', chosenActions[id]?.cost || null]],
    }));
    const classDogmas = soul.observations.map(({ kind, target, note }) => ({
      name: (kind === 'soul' ? 'Alma · ' : 'Fraquezas e resistências · ') + target, description: note, fields: [],
    }));
    return { resources, classAbilities, classDogmas };
  }
  const resources = [
    ['Dados de Bruma', pair(sheet.mist.balance, totals.mistMax)],
    ['Bruma gasta no turno', pair(sheet.mist.spentTurn, totals.bp)],
    ['Sentinelas ativas', numeric(sheet.mist.sentinels)],
    ['Reação no turno', sheet.mist.reactionUsed ? 'Usada' : 'Sem uso registrado'],
    ['Proficiências extras', pair(totals.additional, totals.additionalMax)],
  ];
  const level = sheet.resources.level;
  const classAbilities = abilities.filter(ability => level !== null && level >= ability.level).map(ability => {
    const { id, name, description } = ability;
    const limit = limitFor(totals, id);
    const spent = sheet.mist.uses[id] ?? 0;
    const fields = [['Nível', ability.level]];
    if (actions[id]?.cost) fields.push(['Custo em Dados de Bruma', actions[id].cost]);
    if (limit !== null) fields.push(['Usos restantes', pair(Math.max(0, limit - spent), limit)]);
    if (id === 'opportunity') fields.push(['Dano por dado', totals.opportunityDice]);
    return { name, description, fields };
  });
  return { resources, classAbilities, classDogmas: [] };
}

function projectEntries(sheet, stock) {
  const groups = new Map();
  for (const [index, entry] of sheet.entries.entries()) {
    const key = entry.category ?? entry.kind;
    const label = Object.hasOwn(groupLabels, key) ? groupLabels[key] :
      Object.hasOwn(recordLabels, key) ? recordLabels[key] : 'Outros registros';
    const placement = stock?.items[index];
    const maximum = placement?.maxUses ?? entry.maxUses ?? entry.maximum;
    const balance = entry.remainingUses ?? entry.uses;
    const fields = Object.entries(entryLabels).map(([name, title]) => [title, entry[name]]);
    if (balance != null || maximum != null) fields.push(['Usos', pair(balance, maximum)]);
    if (placement?.bag) fields.push(['Unidades na bolsa', placement.bag]);
    if (placement?.arcana) fields.push(['Unidades consumidas', placement.arcana]);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push({ name: text(entry.name) ?? 'Registro sem nome', description: text(entry.description), fields });
  }
  return groups;
}

export function projectWatchSheet(character, document) {
  const parse = Object.hasOwn(normalizers, character.id) ? normalizers[character.id] : null;
  if (!parse || document === null || typeof document !== 'object' ||
      document[versions[character.id]] !== 1 ||
      Object.values(versions).some(key => key !== versions[character.id] && Object.hasOwn(document, key))) {
    throw new Error('Versão de ficha desconhecida.');
  }
  if (character.id === 'eblis' && (
    !Number.isInteger(document.resources?.level) || !Number.isInteger(document.resources?.corruption) ||
    !Object.hasOwn(document.resources, 'life') || attributes.some(key => !Number.isInteger(document.attributes?.[key])) ||
    !Array.isArray(document.entries) || typeof document.notes !== 'string' || typeof document.conditions !== 'string'
  )) throw new Error('Ficha de Eblis incompleta.');

  const sheet = parse(document);
  const totals = character.id === 'eblis' ? derived(sheet) :
    character.id === 'lexoh' ? lexohStats(sheet) : character.id === 'luccis' ? luccisStats(sheet) : generalStats(sheet);
  const { life, corruption, level } = sheet.resources;
  const conditions = text(sheet.conditions);
  const statuses = [totals.dying && 'Morrendo', totals.corruptionPeak && 'Corrupção máxima'].filter(Boolean);
  const selectSkill = { lexoh: lexohSkill, luccis: luccisSkill }[character.id] ?? skillState;
  const skillRows = skills.map(([id, name, fallback]) => {
    const state = totals.skills?.[id] ?? selectSkill(sheet, id, fallback);
    const attribute = character.id === 'lexoh' && id === 'crime' && level >= 6 ? 'AGI + INT' : state.attribute;
    return { name, attribute, trained: state.trained, total: numeric(state.total ?? totals.totals?.[id]) };
  });
  const { resources, classAbilities, classDogmas, stock } = projectClass(character, sheet, totals);
  const load = stock?.main ?? totals.load;
  resources.unshift(['Espaços de inventário', inventoryLoadLabel(load)]);
  const condition = statuses.join(' · ') || conditions;
  return {
    life: numeric(life), lifeMax: numeric(totals.lifeMax),
    corruption: numeric(corruption), corruptionMax: numeric(totals.corruptionMax),
    defense: numeric(totals.defense), dodge: numeric(totals.dodge),
    block: numeric(totals.block), speed: numeric(load.effectiveSpeed), proficiency: numeric(totals.bp),
    level: numeric(level), condition: [condition, load.overloaded && 'Sobrecarga'].filter(Boolean).join(' · ') || null,
    conditionDetail: [condition, inventoryLoadNotice(load)].filter(Boolean).join('\n'),
    conditions, notes: text(sheet.notes), identification: text(sheet.identification?.name),
    attributes: sheet.attributes, skills: skillRows, resources, classAbilities, classDogmas,
    entries: projectEntries(sheet, stock),
    vigor: Object.entries(sheet.vigorByLevel ?? {}).filter(([, value]) => Number.isInteger(value)),
  };
}

function detail(label) {
  const section = el('details', null, 'watch-sheet-section');
  section.append(el('summary', label));
  return section;
}

function metricList(fields) {
  const list = el('dl', null, 'watch-sheet-metrics');
  for (const [label, value] of fields) {
    const item = el('div');
    item.append(el('dt', label), el('dd', display(value)));
    list.append(item);
  }
  return list;
}

function recordList(entries) {
  const list = el('ul', null, 'watch-sheet-records');
  for (const { name, description, fields } of entries) {
    const item = el('li');
    item.append(el('h4', name));
    if (description) item.append(el('p', description));
    const populated = fields.filter(([, value]) => typeof value === 'number' || text(value));
    if (populated.length) item.append(metricList(populated));
    list.append(item);
  }
  return list;
}

function skillTable(rows) {
  const table = el('table', null, 'watch-sheet-skills');
  const head = el('thead');
  const headings = el('tr');
  for (const label of ['Perícia', 'Atributo', 'Treinada', 'Total']) {
    const cell = el('th', label);
    cell.scope = 'col';
    headings.append(cell);
  }
  head.append(headings);
  const body = el('tbody');
  for (const { name, attribute, trained, total } of rows) {
    const row = el('tr');
    const cell = el('th', name);
    cell.scope = 'row';
    row.append(cell, el('td', display(attribute)), el('td', trained ? 'Sim' : '—'), el('td', display(total)));
    body.append(row);
  }
  table.append(head, body);
  return table;
}

export function renderWatchSheet(container, character, projection) {
  const { life, lifeMax, corruption, corruptionMax, defense, dodge, block, speed, proficiency,
    level, conditionDetail, conditions, notes, identification, attributes: attributeValues,
    skills: skillRows, resources, classAbilities, classDogmas, entries, vigor } = projection;
  const header = el('header', null, 'watch-sheet-identity');
  const mark = el('span', null, 'character-symbol');
  mark.setAttribute('aria-hidden', 'true');
  mark.append(el('span'));
  const identity = el('div');
  identity.append(el('h2', character.name), el('p', [character.className, level != null ? 'Nível ' + level : null].filter(Boolean).join(' · ')));
  if (identification && identification !== character.name) identity.append(el('p', 'Identificação · ' + identification));
  header.append(mark, identity);

  const vitals = metricList([
    ['Vida', pair(life, lifeMax)], ['Corrupção', pair(corruption, corruptionMax)],
    ['Defesa', defense], ['Esquiva', dodge], ['Bloqueio', block],
    ['Deslocamento', formatMovement(speed)], ['Proficiência', proficiency],
  ]);
  vitals.classList.add('watch-sheet-vitals');
  const scores = detail('Atributos');
  scores.append(metricList(attributes.map(key => [key, numeric(attributeValues[key])])));
  if (vigor.length) scores.append(el('h4', 'Vigor por nível'), metricList(vigor.map(([key, value]) => ['Nível ' + key, value])));
  const proficiencies = detail('Perícias');
  proficiencies.append(skillTable(skillRows));
  const classSection = detail('Recursos da ficha');
  classSection.append(metricList(resources));
  const fragments = [header];
  if (conditionDetail) fragments.push(el('p', conditionDetail, 'watch-sheet-condition'));
  fragments.push(vitals, classSection, scores, proficiencies);
  const observations = character.id === 'luccis' ? 'Observações anímicas e elementais' : 'Dogmas conhecidos';
  for (const [title, records] of [['Habilidades de classe', classAbilities], [observations, classDogmas], ...entries]) {
    if (!records.length) continue;
    const section = detail(title);
    section.append(recordList(records));
    fragments.push(section);
  }
  for (const [title, value] of [['Condições', conditions], ['Anotações', notes]]) {
    if (!value) continue;
    const section = detail(title);
    section.append(el('p', value));
    fragments.push(section);
  }
  container.classList.add('watch-sheet-content');
  container.dataset.theme = character.theme;
  container.replaceChildren(...fragments);
}
