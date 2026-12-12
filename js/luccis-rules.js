import { hasLoadDisadvantage } from './sheet-inventory.js';
import { normalizeSheetData } from './sheet-format.js';
import { generalStats, newCharacterFields, skills, skillState, validateCharacterFields } from './nyara-rules.js';
import { rollDice } from './lexoh-rules.js';

export const elements = Object.freeze(['Sombrio', 'Venenoso', 'Luminoso', 'Frio', 'Flamejante', 'Elétrico',
  'Psíquico', 'Contundente', 'Cortante', 'Perfurante', 'Químico', 'Balístico']);
export const bpByLevel = Object.freeze([2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6]);
export const soulByLevel = Object.freeze([8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 14]);
const mandatorySkills = new Set(['luta', 'tenacidade']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sum = (...values) => values.some(value => value === null) ? null : values.reduce((a, b) => a + b, 0);
const natural = value => Number.isSafeInteger(value) && value >= 0;

export function newLuccis() {
  const fields = newCharacterFields();
  fields.resources.level = 2;
  return {
    luccisVersion: 1, ...fields, vigorByLevel: {}, initialStrength: null, dodgeMode: 'class',
    soul: { balance: null, maximum: null, reactionUsed: false, parryUsed: false, powerUsed: false, victoryUses: 0,
      transcending: false, recorded: null, absorbed: [], armor: [], observations: [], bond: '' },
  };
}

export function validateLuccis(data) {
  if (data.luccisVersion !== 1 || ['eblisVersion', 'nyaraVersion', 'lexohVersion'].some(key => Object.hasOwn(data, key))) {
    throw new Error('Esta versão dos dados de Luccis não é reconhecida.');
  }
  validateCharacterFields(data);
  const { soul, vigorByLevel, initialStrength } = data;
  if (!object(soul) || !['balance', 'maximum'].every(key => soul[key] === null || natural(soul[key])) ||
      !['reactionUsed', 'parryUsed', 'powerUsed', 'transcending'].every(key => typeof soul[key] === 'boolean') ||
      !natural(soul.victoryUses) || soul.victoryUses > 2 ||
      !(soul.recorded === null || elements.includes(soul.recorded)) ||
      !Array.isArray(soul.absorbed) || soul.absorbed.some(row => !object(row) || !elements.includes(row.element) || !natural(row.value)) ||
      !Array.isArray(soul.armor) || soul.armor.some(value => !elements.includes(value)) ||
      new Set(soul.armor).size !== soul.armor.length || soul.armor.length > elements.length ||
      !Array.isArray(soul.observations) || soul.observations.some(row => !object(row) ||
        !['soul', 'elements'].includes(row.kind) || typeof row.target !== 'string' || !row.target.trim() ||
        typeof row.note !== 'string' || !row.note.trim()) ||
      typeof soul.bond !== 'string' ||
      !(initialStrength === null || Number.isSafeInteger(initialStrength)) ||
      !object(vigorByLevel) || Object.entries(vigorByLevel).some(([key, value]) =>
        !/^(?:[1-9]|1[0-5])$/.test(key) || !Number.isSafeInteger(value)) ||
      !['class', 'general'].includes(data.dodgeMode)) {
    throw new Error('Recursos ou ajustes do Escolhido inválidos.');
  }
}

export function normalizeLuccis(value) {
  if (value == null) return newLuccis();
  const data = normalizeSheetData(value);
  validateLuccis(data);
  return data;
}

export function luccisSkill(sheet, id, fallback) {
  const skill = skillState(sheet, id, fallback);
  const mandatory = mandatorySkills.has(id);
  return { ...skill, mandatory, trained: mandatory || skill.trained };
}

function lifeAt(sheet, level) {
  if (level === null) return null;
  if (level === 1) return sum(30, sheet.attributes.VIG, sheet.attributes.FOR);
  const vigor = Array.from({ length: level }, (_, index) => sheet.vigorByLevel[index + 1] ?? null);
  const fortitude = bpByLevel.slice(5, level).reduce((value, step) => value + step, 0);
  return sum(30, sheet.initialStrength, 6 * (level - 1), fortitude, ...vigor);
}

export function luccisStats(sheet) {
  const { level, life, corruption } = sheet.resources;
  const { AGI, INT, CAR } = sheet.attributes;
  const { overrides } = sheet;
  const bp = overrides.bp ?? bpByLevel[level - 1] ?? null;
  const base = generalStats(sheet);
  const totals = Object.fromEntries(skills.map(([id, , fallback]) => {
    const skill = luccisSkill(sheet, id, fallback);
    return [id, skill.override ?? sum(sheet.attributes[skill.attribute], skill.trained ? bp : 0, skill.modifier ?? 0)];
  }));
  const lifeMax = overrides.lifeMax ?? lifeAt(sheet, level);
  const corruptionMax = overrides.corruptionMax ?? sum(10, CAR);
  const defense = overrides.defense ?? sum(10, AGI);
  const dodge = sheet.dodgeMode === 'general' ? sum(defense, bp) : sum(10, totals.reflexos);
  return {
    ...base, bp, totals, lifeMax, corruptionMax, defense,
    dodge: overrides.dodge ?? (sheet.skills.reflexos?.trained ? dodge : null),
    block: overrides.block ?? totals.tenacidade,
    additional: skills.filter(([id]) => !mandatorySkills.has(id) && sheet.skills[id]?.trained).length,
    additionalMax: sum(3, INT),
    soulMax: sheet.soul.maximum ?? soulByLevel[level - 1] ?? null,
    dying: life === 0,
    corruptionPeak: corruptionMax !== null && corruption !== null && corruption >= corruptionMax,
    quickResource: '',
  };
}

export function rollLuccisSkill(sheet, id, { mode = 'default', heavy = false, fixed = null } = {}, random = Math.random) {
  const entry = skills.find(([key]) => key === id);
  if (!entry || !['default', 'normal', 'advantage', 'disadvantage'].includes(mode)) throw new Error('Selecione uma rolagem válida.');
  const stats = luccisStats(sheet);
  const { attribute, override } = luccisSkill(sheet, id, entry[2]);
  const used = fixed ?? attribute;
  const skill = luccisSkill(sheet, id, entry[2]);
  const bonus = fixed !== null && fixed !== attribute
    ? sum(sheet.attributes[used], skill.trained ? stats.bp : 0, skill.modifier ?? 0)
    : stats.totals[id];
  // Um total fixado para outra associação não substitui um teste exigido com atributo explícito.
  const transcendence = used === 'FOR' && sheet.resources.level >= 7 && sheet.soul.transcending && (override === null || fixed !== null);
  const totalBonus = sum(bonus, transcendence ? 2 : 0);
  if (totalBonus === null) throw new Error('Informe o atributo e o BP necessários ou ajuste o total da perícia.');
  const advantage = heavy && id === 'luta' && used === 'FOR' && sheet.resources.level >= 5;
  const disadvantage = hasLoadDisadvantage(stats.load, used);
  if (mode === 'default' && advantage && disadvantage) {
    throw new Error('Combate Maciço dá vantagem e a sobrecarga dá desvantagem. Escolha o modo decidido pela mestra.');
  }
  const choice = mode === 'default' ? (disadvantage ? 'disadvantage' : advantage ? 'advantage' : 'normal') : mode;
  const dice = rollDice(20, choice === 'normal' ? 1 : 2, random);
  const chosen = choice === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
  return { dice, chosen, attribute: used, bonus: totalBonus, total: chosen + totalBonus };
}
