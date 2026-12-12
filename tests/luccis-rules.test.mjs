import test from 'node:test';
import assert from 'node:assert/strict';
import { elements, luccisSkill, luccisStats, newLuccis, normalizeLuccis, rollLuccisSkill } from '../js/luccis-rules.js';
import { advanceChosenTurn, availableChosenActions, changeSoul, endChosenScene, useChosenAction } from '../js/luccis-abilities.js';
import { projectWatchSheet } from '../js/observatorio-sheet-view.js';

const confirmed = { confirmed: true };
const minimum = () => 0;
const maximum = () => 0.999;
const skill = attribute => ({ attribute, trained: true });
function example(level = 2) {
  const sheet = newLuccis();
  Object.assign(sheet.resources, { level, life: 13, corruption: 3 });
  Object.assign(sheet.attributes, { FOR: 2, AGI: 3, VIG: 1, INT: 4, CAR: 2 });
  sheet.initialStrength = 2;
  sheet.vigorByLevel = Object.fromEntries(Array.from({ length: level }, (_, index) => [index + 1, 1]));
  sheet.soul.balance = 8;
  return sheet;
}

test('ficha vazia, progressão tabelada, Vida histórica e Fortitude', () => {
  const sheet = newLuccis();
  assert.deepEqual(sheet.resources, { level: 2, life: null, corruption: null });
  assert.ok(Object.values(sheet.attributes).every(value => value === null));
  assert.deepEqual(sheet.skills, {});
  assert.equal(sheet.soul.balance, null);
  assert.equal(luccisStats(sheet).lifeMax, null);
  for (let level = 1; level <= 15; level++) {
    const data = example(level);
    const stats = luccisStats(data);
    assert.equal(stats.bp, [2,2,2,3,3,3,4,4,4,5,5,5,6,6,6][level - 1]);
    assert.equal(stats.soulMax, [8,8,8,9,9,9,10,10,10,11,11,11,12,12,14][level - 1]);
    assert.equal(stats.defense, 13);
    assert.equal(stats.corruptionMax, 12);
    assert.equal(stats.speed, 9);
    const fortitude = [0,0,0,0,0,3,7,11,15,20,25,30,36,42,48][level - 1];
    assert.equal(stats.lifeMax, 33 + 7 * (level - 1) + fortitude);
  }
  const data = example(2);
  Object.assign(data.attributes, { FOR: 5, VIG: 5 });
  assert.equal(luccisStats(data).lifeMax, 40);
  delete data.vigorByLevel[1];
  assert.equal(luccisStats(data).lifeMax, null);
  data.overrides.lifeMax = 49;
  assert.equal(luccisStats(data).lifeMax, 49);
  assert.deepEqual(availableChosenActions(2).map(ability => ability.name),
    ['Detectar Alma', 'Absorver I', 'Defletir I', 'Resistência Mágica', 'Compreender', 'Armadura Etérea']);
  assert.equal(availableChosenActions(15).at(-1).id, 'increase3');
});

test('proficiências, reações, atributo efetivo e sobrecarga', () => {
  const sheet = example(5);
  const stats = () => luccisStats(sheet);
  assert.equal(luccisSkill(sheet, 'luta', 'FOR').mandatory, true);
  assert.equal(stats().block, 4);
  assert.equal(stats().dodge, null);
  assert.equal(stats().additionalMax, 7);
  sheet.skills.reflexos = skill('AGI');
  assert.equal(stats().dodge, 16);
  sheet.dodgeMode = 'general';
  assert.equal(stats().dodge, 16);
  assert.throws(() => useChosenAction(sheet, 'reaction', { ...confirmed, magic: true, reaction: 'dodge' }), /Bloqueio/);
  assert.match(useChosenAction(sheet, 'reaction', { ...confirmed, magic: true, reaction: 'block' }).message, /teste de resistência/);
  assert.throws(() => useChosenAction(sheet, 'reaction', { ...confirmed, reaction: 'block' }), /já foi/);
  assert.match(useChosenAction(sheet, 'parry', confirmed).message, /6 ponto/);
  assert.throws(() => useChosenAction(sheet, 'parry', confirmed), /já foi/);
  assert.match(useChosenAction(sheet, 'power', { ...confirmed, weapon: 8 }, maximum).message, /d8\): 8/);
  assert.throws(() => useChosenAction(sheet, 'power', { ...confirmed, weapon: 8 }), /primeiro ataque/);
  advanceChosenTurn(sheet, false);
  assert.equal(sheet.soul.reactionUsed, false);
  assert.equal(sheet.soul.parryUsed, false);
  assert.equal(sheet.soul.powerUsed, false);
  sheet.entries.push({ kind: 'item', quantity: 3, spaces: 3 });
  sheet.overrides.speed = 11;
  assert.equal(stats().load.effectiveSpeed, 5.5);
  assert.deepEqual(rollLuccisSkill(sheet, 'luta', {}, maximum).dice, [20, 20]);
  assert.throws(() => rollLuccisSkill(sheet, 'luta', { heavy: true }, maximum), /mestra/);
  sheet.skills.luta = skill('INT');
  assert.deepEqual(rollLuccisSkill(sheet, 'luta', { heavy: true }, maximum).dice, [20]);
  assert.equal(stats().totals.luta, 7);
});

test('absorver em pontos, progressão das manobras e seleção de resistências', () => {
  const sheet = example();
  assert.equal(elements.length, 12);
  assert.match(useChosenAction(sheet, 'absorb', { ...confirmed, element: elements[0], record: true }, maximum).message, /6 ponto/);
  assert.equal(sheet.soul.recorded, null);
  assert.equal(sheet.soul.reactionUsed, false);
  assert.match(useChosenAction(sheet, 'deflect', confirmed, maximum).message, /Balístico · 6/);
  assert.throws(() => useChosenAction(sheet, 'armor', { ...confirmed, armor: elements.slice(0,3) }), /até BP/);
  useChosenAction(sheet, 'armor', { ...confirmed, armor: elements.slice(0,2) });
  assert.deepEqual(sheet.soul.armor, elements.slice(0,2));
  useChosenAction(sheet, 'detect', { ...confirmed, target: 'Alvo de teste', note: 'Resposta da mestra' });
  useChosenAction(sheet, 'understand', { ...confirmed, target: 'Alvo de teste', note: 'Fraqueza em teste' });
  assert.equal(sheet.soul.observations.length, 2);
  sheet.resources.level = 3;
  assert.throws(() => useChosenAction(sheet, 'repeat', confirmed, maximum), /Absorver/);
  useChosenAction(sheet, 'absorb', { ...confirmed, element: elements[2], record: true }, minimum);
  endChosenScene(sheet);
  assert.deepEqual(sheet.soul.absorbed, []);
  assert.match(useChosenAction(sheet, 'repeat', confirmed, maximum).message, /Luminoso · 12/);
  sheet.resources.level = 5;
  assert.match(useChosenAction(sheet, 'absorb', { ...confirmed, element: elements[3] }, maximum).message, /8 ponto/);
  assert.match(useChosenAction(sheet, 'deflect', confirmed, maximum).message, /Balístico · 16/);
  assert.match(useChosenAction(sheet, 'bleed', confirmed).message, /DT 13/);
  assert.throws(() => useChosenAction(sheet, 'deflect', confirmed, maximum), /saldo/);
});

test('usos, condições, custos e lacunas a partir do nível 3', () => {
  const sheet = example(9);
  sheet.resources.life = 0;
  assert.equal(useChosenAction(sheet, 'victory', confirmed, maximum).trial.chosen, 20);
  assert.equal(sheet.resources.life, 0);
  assert.throws(() => useChosenAction(sheet, 'victory', confirmed), /sequela/);
  useChosenAction(sheet, 'victory', { ...confirmed, sequela: true }, minimum);
  assert.throws(() => useChosenAction(sheet, 'victory', { ...confirmed, sequela: true }), /sequela/);
  useChosenAction(sheet, 'rest', confirmed);
  assert.equal(sheet.soul.victoryUses, 0);
  assert.equal(sheet.soul.balance, 8);
  useChosenAction(sheet, 'transcend', confirmed);
  assert.equal(sheet.soul.balance, 5);
  advanceChosenTurn(sheet, true);
  assert.equal(sheet.soul.balance, 4);
  assert.equal(rollLuccisSkill(sheet, 'luta', {}, minimum).bonus, 8);
  assert.match(useChosenAction(sheet, 'deflect', confirmed, maximum).message, /20 de dano/);
  advanceChosenTurn(sheet, false);
  useChosenAction(sheet, 'bond', { ...confirmed, target: 'Aliado fictício' });
  assert.throws(() => useChosenAction(sheet, 'bond', { ...confirmed, target: 'Outro aliado' }), /vínculo atual/);
  assert.match(useChosenAction(sheet, 'sever', confirmed).message, /Luta com FOR do alvo · DT 14/);
  assert.throws(() => useChosenAction(sheet, 'transmute', confirmed), /saldo/);
  changeSoul(sheet, 3);
  assert.match(useChosenAction(sheet, 'transmute', confirmed).message, /Poder com CAR do alvo · DT 14/);
  assert.throws(() => changeSoul(sheet, 11), /máximo/);
});

test('formato, campos privados e projeção somente leitura', () => {
  const sheet = example();
  sheet.soul.observations.push({ kind: 'soul', target: 'Alvo fictício', note: 'Tipo anotado' });
  sheet.entries.push({ id: 'load', kind: 'item', name: 'Carga de teste', description: '', quantity: 3, spaces: 3 });
  const result = projectWatchSheet({ id: 'luccis' }, normalizeLuccis(sheet));
  assert.equal(result.speed, 4.5);
  assert.match(result.condition, /Sobrecarga/);
  assert.equal(result.skills.length, 24);
  const names = result.skills.map(row => row.name);
  assert.deepEqual(names, names.toSorted((a,b) => a.localeCompare(b, 'pt-BR')));
  assert.ok(result.skills.find(row => row.name === 'Luta').trained);
  assert.ok(result.resources.some(([name, value]) => name === 'Dados de Alma' && value === '8 / 8'));
  assert.match(result.classDogmas[0].description, /Tipo anotado/);
  assert.throws(() => normalizeLuccis({ ...sheet, lexohVersion: 1 }), /versão/);
  assert.throws(() => normalizeLuccis({ ...sheet, soul: { ...sheet.soul, armor: ['Carne', 'Carne'] } }), /inválidos/);
});
