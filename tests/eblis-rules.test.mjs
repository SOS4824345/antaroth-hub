import test from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, derived, updateLife, advanceDeath, castOutcome, remaining, skills, progression, setDogmaKnown, recordDogmaUse } from '../js/eblis-rules.js';
import { normalizeEblis } from '../js/eblis-import.js';

test('progressão do Mártir e 24 perícias', () => {
  assert.equal(skills.length, 24);
  assert.deepEqual(progression.map(row => [row.bp, row.dogmas]), [[2,3],[2,4],[2,4],[3,5],[3,5],[3,6],[4,6],[4,7],[4,7],[5,8],[5,8],[5,9],[6,9],[6,10],[6,12]]);
  const sheet = newSheet();
  sheet.attributes = { FOR: 2, AGI: 3, VIG: 4, INT: 2, SEN: 1, CAR: 3 };
  let result = derived(sheet);
  assert.equal(result.lifeMax, 28);
  assert.equal(result.corruptionMax, 15);
  assert.equal(result.defense, 13);
  assert.equal(result.additionalSkills, 8);
  assert.equal(result.inventory, 8);
  assert.equal(result.skills.poder.total, 5);
  assert.equal(result.dodge, null);
  sheet.skills.reflexos = { trained: true };
  sheet.skills.tenacidade = { trained: true };
  result = derived(sheet);
  assert.equal(result.dodge, 15);
  assert.equal(result.generalDodge, 15);
  assert.equal(result.block, 6);
  sheet.resources.level = 3;
  assert.equal(derived(sheet).lifeMax, null);
  sheet.vigorByLevel = { 1: 1, 2: 2, 3: 3 };
  assert.equal(derived(sheet).lifeMax, 40);
  sheet.overrides.lifeMax = 45;
  assert.equal(derived(sheet).lifeMax, 45);
});

test('Pacto da Morte, contador desconhecido e retorno a 1 PV', () => {
  const sheet = newSheet();
  sheet.resources.level = 2;
  updateLife(sheet, 0);
  assert.equal(sheet.death.rounds, null);
  assert.equal(advanceDeath(sheet), false);
  sheet.death.rounds = 3;
  advanceDeath(sheet);
  assert.equal(sheet.death.rounds, 2);
  updateLife(sheet, 1);
  updateLife(sheet, 1);
  assert.equal(sheet.resources.corruption, 1);
  updateLife(sheet, 0);
  updateLife(sheet, 1);
  assert.equal(sheet.resources.corruption, 2);
});

test('liturgia acompanha limites sem preencher saldos importados', () => {
  const sheet = newSheet();
  sheet.resources.level = 2;
  assert.equal(setDogmaKnown(sheet, 'desejo', true), false);
  for (const id of ['sangue', 'dor', 'fome', 'sermao']) assert.equal(setDogmaKnown(sheet, id, true), true);
  assert.equal(setDogmaKnown(sheet, 'confissao', true), false);
  assert.equal(remaining(sheet, 'sangue'), null);
  sheet.dogmas.sangue.spent = 0;
  assert.equal(recordDogmaUse(sheet, 'sangue'), true);
  assert.equal(remaining(sheet, 'sangue'), 1);
  sheet.resources.level = 4;
  assert.equal(remaining(sheet, 'sangue'), 2);
  assert.equal(sheet.dogmas.sangue.active, true);
});

test('falha de Poder gera corrupção, com DT de resistência separada', () => {
  const sheet = newSheet();
  sheet.attributes.CAR = 3;
  let cast = castOutcome(sheet, 2, 10);
  assert.deepEqual(cast, { power: 5, checkDC: 18, resistanceDC: 13, failed: true, corruption: 2, damageBonus: 0, advantage: true });
  sheet.resources.level = 5;
  cast = castOutcome(sheet, 2, 10);
  assert.equal(cast.corruption, 1);
  assert.equal(cast.resistanceDC, 16);
  assert.equal(cast.damageBonus, 3);
  assert.equal(castOutcome(sheet, 4, 10).failed, null);
});

test('capacidade única, bolsa e Consumir Arcano nos níveis 1, 2, 3, 5 e 6', async () => {
  const { inventoryState } = await import('../js/eblis-rules.js');
  const sheet = newSheet();
  sheet.entries = [
    { id: 'arma', category: 'weapon' },
    { id: 'objeto', category: 'item' },
    { id: 'runa', category: 'rune', quantity: 4, inBag: true },
    { id: 'magia', category: 'magic', consumed: true, maxUses: 3, remainingUses: 2 },
    { id: 'anotacao', category: 'ability' },
  ];
  const original = structuredClone(sheet.entries);
  for (const [level, main, bag, bagOverflow, consumed] of [
    [1, 7, 0, 4, 0], [2, 7, 0, 4, 0], [3, 5, 2, 2, 0], [5, 3, 4, 0, 0], [6, 2, 4, 0, 1],
  ]) {
    sheet.resources.level = level;
    const state = inventoryState(sheet);
    assert.equal(state.main.capacity, 6);
    assert.equal(state.main.used, main);
    assert.equal(state.main.maximum, 8);
    assert.equal(state.main.extraAvailable, 2 - Math.max(0, main - 6));
    assert.equal(state.main.excess, 0);
    assert.equal(state.main.overloaded, main > 6);
    assert.equal(state.main.effectiveSpeed, main > 6 ? 4.5 : 9);
    assert.equal(state.bag.used, bag);
    assert.equal(state.bag.excess, bagOverflow);
    assert.equal(state.arcana.used, consumed);
    assert.equal(state.items[3].maxUses, 3 + consumed);
  }
  assert.deepEqual(sheet.entries, original);
});

test('edições devem resolver ou preservar os excessos, sem criar outros', async () => {
  const { inventoryState, inventoryExpansion } = await import('../js/eblis-rules.js');
  const sheet = newSheet();
  sheet.attributes.FOR = 1;
  sheet.resources.level = 3;
  sheet.entries = [
    { category: 'item', quantity: 5 },
    { category: 'rune', quantity: 2 },
    { category: 'weapon', spaces: 0 },
  ];
  const full = inventoryState(sheet);
  for (const quantity of [1, 2, 3]) {
    const occupied = inventoryState({ ...sheet, entries: [...sheet.entries, { category: 'magic', quantity }] });
    assert.equal(inventoryExpansion(full, occupied), quantity === 3 ? 'main' : null);
  }
  const movedEntries = sheet.entries.map(entry => entry.category === 'rune' ? { ...entry, inBag: true } : entry);
  const moved = inventoryState({ ...sheet, entries: movedEntries });
  assert.equal(inventoryExpansion(full, moved), null);
  assert.equal(moved.main.used, 5);
  assert.equal(inventoryExpansion(moved, inventoryState({
    ...sheet, entries: [...movedEntries, { category: 'rune', inBag: true }],
  })), 'bag');
});

test('alterar FOR, ajuste e alocações recalcula a sobrecarga sem alterar a ficha', async () => {
  const { inventoryState, inventoryExpansion } = await import('../js/eblis-rules.js');
  const sheet = newSheet();
  sheet.attributes.FOR = 2;
  sheet.resources.level = 6;
  sheet.overrides.speed = 11;
  sheet.entries = [
    { id: 'carga', category: 'item', quantity: 3, spaces: 2 },
    { id: 'bolsa', category: 'rune', quantity: 2, spaces: 1, inBag: true },
    { id: 'arcano', category: 'magic', quantity: 1, spaces: 2, consumed: true },
  ];
  assert.equal(inventoryState(sheet).main.effectiveSpeed, 11);
  sheet.resources.level = 2;
  const normal = inventoryState(sheet);
  assert.equal(normal.main.used, 10);
  assert.equal(normal.main.overloaded, true);
  assert.equal(normal.main.effectiveSpeed, 5.5);
  assert.equal(normal.main.excess, 0);

  sheet.attributes.FOR = 0;
  const original = structuredClone(sheet);
  const legacy = inventoryState(sheet);
  assert.equal(legacy.main.excess, 2);
  assert.equal(inventoryExpansion(legacy, inventoryState({ ...sheet, entries: [...sheet.entries, { category: 'item' }] })), 'main');
  const reduced = inventoryState({ ...sheet, entries: [{ ...sheet.entries[0], spaces: 1 }, ...sheet.entries.slice(1)] });
  assert.equal(inventoryExpansion(legacy, reduced), null);
  assert.deepEqual(sheet, original);

  sheet.overrides.inventory = 10;
  assert.equal(inventoryState(sheet).main.overloaded, false);
  assert.equal(inventoryState(sheet).main.effectiveSpeed, 11);
});

test('Consumir Arcano segue os três graus e preserva os registros', async () => {
  const { inventoryState } = await import('../js/eblis-rules.js');
  const sheet = newSheet();
  sheet.entries = [
    { category: 'magic', quantity: 0, consumed: true },
    { category: 'rune', inBag: true, quantity: 2, consumed: true, maxUses: 3, remainingUses: 1 },
    { category: 'magic', consumed: true, maxUses: 2, spaces: 2 },
    { category: 'magic', consumed: true, maxUses: 1 },
  ];
  const original = structuredClone(sheet.entries);
  for (const [level, limit] of [[5, 0], [6, 1], [7, 1], [8, 2], [10, 2], [11, 3], [15, 3]]) {
    sheet.resources.level = level;
    const stock = inventoryState(sheet);
    assert.equal(stock.arcana.used, limit);
    assert.equal(stock.items[0].arcana, 0);
    assert.equal(stock.items[1].bag, limit > 0 ? 1 : 2);
    assert.equal(stock.items[1].maxUses, limit > 0 ? 4 : 3);
  }
  assert.deepEqual(sheet.entries, original);
});

test('conversão legada preserva identificadores, marcações da runa e ajustes da ficha', () => {
  const old = {
    nivel: 6, maxVida: 47, deslocamento: 11,
    runas: [{ id: 'runa-ficticia', nome: 'Runa fictícia', inBag: true, consumed: true }],
    habilidades: [{ id: 'concessao', nome: 'Concessão fictícia', desc: 'Descrição personalizada' }],
  };
  const sheet = normalizeEblis(old);
  assert.equal(sheet.entries[0].id, 'runa-ficticia');
  assert.equal(sheet.entries[0].inBag, true);
  assert.equal(sheet.entries[0].consumed, true);
  assert.equal(sheet.entries[0].remainingUses, null);
  assert.equal(sheet.entries[1].id, 'concessao');
  assert.equal(sheet.entries[1].description, 'Descrição personalizada');
  assert.equal(derived(sheet).lifeMax, 47);
  assert.equal(derived(sheet).speed, 11);
  assert.deepEqual(sheet.legacy, old);
});
