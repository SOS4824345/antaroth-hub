import { attributes, skills } from './eblis-rules.js';
import { inventoryLoad, mayIncreaseLoad } from './sheet-inventory.js';
import { normalizeSheetData } from './sheet-format.js';

export { attributes, skills };
export const metricLabels = {
  lifeMax: 'Vida máxima', corruptionMax: 'Corrupção máxima', defense: 'Defesa',
  dodge: 'Esquiva', block: 'Bloqueio', bp: 'Bônus de proficiência', speed: 'Deslocamento (m)',
  inventory: 'Capacidade do inventário',
};
export const recordLabels = {
  item: 'Item', ability: 'Habilidade', resource: 'Recurso', affinity: 'Afinidade', tower: 'Registro de torre',
};
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const numbers = (value, keys) => object(value) && keys.every(key => Object.hasOwn(value, key) &&
  (value[key] === null || Number.isSafeInteger(value[key])));
const optionalInteger = value => value == null || Number.isSafeInteger(value);

export function newCharacterFields() {
  return {
    resources: { level: null, life: null, corruption: null },
    attributes: Object.fromEntries(attributes.map(key => [key, null])),
    overrides: Object.fromEntries(Object.keys(metricLabels).map(key => [key, null])),
    skills: {},
    entries: [],
    conditions: '',
    notes: '',
  };
}

export function newNyara() {
  return { nyaraVersion: 1, ...newCharacterFields() };
}

export function validateNyara(data) {
  if (data.nyaraVersion !== 1 || Object.hasOwn(data, 'eblisVersion')) {
    throw new Error('Esta versão dos dados da Nyara não é reconhecida.');
  }
  validateCharacterFields(data);
}

export function validateCharacterFields(data) {
  if (!numbers(data.resources, ['level', 'life', 'corruption']) ||
      !numbers(data.attributes, attributes) || !numbers(data.overrides, Object.keys(metricLabels)) ||
      !object(data.skills) || !Array.isArray(data.entries) || typeof data.notes !== 'string' ||
      typeof data.conditions !== 'string') {
    throw new Error('A ficha não contém os campos obrigatórios.');
  }
  if (data.resources.level !== null && (data.resources.level < 1 || data.resources.level > 15) ||
      ['life', 'corruption'].some(key => (data.resources[key] ?? 0) < 0) ||
      Object.keys(metricLabels).some(key => (data.overrides[key] ?? 0) < 0) ||
      ['lifeMax', 'corruptionMax'].some(key => data.overrides[key] === 0) ||
      skills.some(([id]) => {
        if (!Object.hasOwn(data.skills, id)) return false;
        const skill = data.skills[id];
        return !object(skill) || !attributes.includes(skill.attribute) || typeof skill.trained !== 'boolean' ||
          !optionalInteger(skill.modifier) || !optionalInteger(skill.override);
      })) {
    throw new Error('A ficha contém valores de combate ou perícias inválidos.');
  }
  const ids = new Set();
  for (const entry of data.entries) {
    if (!object(entry) || typeof entry.kind !== 'string' || !Object.hasOwn(recordLabels, entry.kind) || typeof entry.id !== 'string' ||
        !entry.id || ids.has(entry.id) || typeof entry.name !== 'string' || !entry.name.trim() ||
        typeof entry.description !== 'string' ||
        ['quantity', 'spaces', 'uses', 'maximum'].some(key => !optionalInteger(entry[key]) || entry[key] < 0) ||
        entry.quantity === 0 || (entry.uses != null && entry.maximum != null && entry.uses > entry.maximum)) {
      throw new Error('A ficha contém registros inválidos ou repetidos.');
    }
    ids.add(entry.id);
  }
}

export function normalizeNyara(data) {
  if (data == null) return newNyara();
  const clean = normalizeSheetData(data);
  validateNyara(clean);
  return clean;
}

export function skillState(sheet, id, attribute) {
  return sheet.skills[id] ?? { attribute, trained: false, modifier: null, override: null };
}

function add(first, second) {
  return first === null || second === null ? null : first + second;
}

export function generalStats(sheet, speed = sheet.overrides.speed ?? 9) {
  const { overrides, resources } = sheet;
  const totals = Object.fromEntries(skills.map(([id, , fallback]) => {
    const skill = skillState(sheet, id, fallback);
    const base = add(sheet.attributes[skill.attribute], skill.trained ? overrides.bp : 0);
    return [id, skill.override ?? add(base, skill.modifier ?? 0)];
  }));
  const inventory = overrides.inventory ?? (sheet.attributes.FOR === null ? null : Math.max(0, 6 + sheet.attributes.FOR));
  return {
    ...overrides, totals, inventory, speed, load: inventoryLoad(inventory, occupancy(sheet.entries), speed),
    dodge: overrides.dodge ?? (sheet.skills.reflexos?.trained ? add(overrides.defense, overrides.bp) : null),
    block: overrides.block ?? (sheet.skills.tenacidade?.trained ? totals.tenacidade : null),
    dying: resources.life === 0,
    corruptionPeak: overrides.corruptionMax !== null && resources.corruption !== null &&
      resources.corruption >= overrides.corruptionMax,
  };
}

export function occupancy(entries) {
  return entries.filter(entry => entry.kind === 'item')
    .reduce((sum, entry) => sum + (entry.quantity ?? 1) * (entry.spaces ?? 1), 0);
}

export function assertInventoryChange(previous, next, capacity) {
  if (!mayIncreaseLoad(occupancy(previous), inventoryLoad(capacity, occupancy(next), null))) {
    throw new Error(capacity === null ? 'Informe FOR ou a capacidade do inventário antes de adicionar espaços.'
      : 'Resolva a ocupação do inventário antes de adicionar espaços.');
  }
}
