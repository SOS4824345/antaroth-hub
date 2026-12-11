import assert from 'node:assert/strict';
import test from 'node:test';
import { assertInventoryChange, generalStats, newNyara, normalizeNyara, occupancy, skills } from '../js/nyara-rules.js';
import { parseSheetBackup, serializeSheetSnapshot } from '../js/sheet-format.js';

test('a ficha vazia não presume classe, nível ou recursos da Nyara', () => {
  const sheet = newNyara();
  const stats = generalStats(sheet);
  for (const metric of ['lifeMax', 'corruptionMax', 'bp', 'inventory', 'defense', 'dodge', 'block']) {
    assert.equal(stats[metric], null);
  }
  assert.equal(stats.speed, 9);
  assert.equal(sheet.resources.level, null);
  assert.equal(skills.length, 24);
  assert.equal(stats.dying, false);
  assert.equal(stats.corruptionPeak, false);
});

test('regras gerais de perícia, reação, capacidade e estados', () => {
  const sheet = newNyara();
  Object.assign(sheet.attributes, { VIG: 2, AGI: 4, FOR: 3 });
  Object.assign(sheet.overrides, { defense: 13, bp: 2, corruptionMax: 8 });
  sheet.resources.life = 0;
  sheet.resources.corruption = 8;
  sheet.skills.tenacidade = { attribute: 'VIG', trained: true, modifier: -1 };
  sheet.skills.reflexos = { attribute: 'AGI', trained: true };
  const result = generalStats(sheet);
  assert.equal(result.inventory, 9);
  assert.equal(result.dodge, 15);
  assert.equal(result.block, 3);
  assert.equal(result.totals.reflexos, 6);
  assert.equal(result.dying, true);
  assert.equal(result.corruptionPeak, true);
});

test('inventário compartilha capacidade e preserva registros importados acima do limite', () => {
  const sheet = newNyara();
  const full = [
    { id: 'um', kind: 'item', name: 'Registro fictício', description: '', quantity: 3, spaces: 2 },
    { id: 'dois', kind: 'item', name: 'Outro registro', description: '' },
    { id: 'três', kind: 'ability', name: 'Ajuste fictício', description: '' },
  ];
  assert.equal(occupancy(full), 7);
  assert.doesNotThrow(() => assertInventoryChange([], full, 6));
  const heavier = full.map(entry => entry.id === 'dois' ? { ...entry, quantity: 2 } : entry);
  assert.doesNotThrow(() => assertInventoryChange(full, heavier, 6));
  assert.throws(() => assertInventoryChange(full, heavier, 5), /ocupação/);
  assert.throws(() => assertInventoryChange([], full, null), /Informe FOR/);
  assert.doesNotThrow(() => assertInventoryChange(full, full, 5));
  assert.doesNotThrow(() => assertInventoryChange(heavier, full, 4));
  assert.equal(normalizeNyara({ ...sheet, entries: full }).entries.length, 3);
});

test('sobrecarga acompanha a capacidade normal e ajustes sem alterar a ficha salva', () => {
  const sheet = newNyara();
  sheet.attributes.FOR = 1;
  sheet.overrides.speed = 11;
  sheet.entries = [{ id: 'carga', kind: 'item', name: 'Carga de teste', quantity: 2, spaces: 4 }];
  let stats = generalStats(sheet);
  assert.equal(stats.speed, 11);
  assert.deepEqual(stats.load, {
    capacity: 7, used: 8, maximum: 9, extraAvailable: 1, excess: 0, overloaded: true, effectiveSpeed: 5.5,
  });
  sheet.overrides.inventory = 5;
  assert.equal(generalStats(sheet).load.excess, 1);
  sheet.overrides.inventory = 8;
  stats = generalStats(sheet);
  assert.equal(stats.load.effectiveSpeed, 11);
  assert.equal(stats.load.overloaded, false);
  assert.equal(sheet.overrides.speed, 11);
  assert.equal(Object.hasOwn(sheet, 'load'), false);
});

test('o backup mantém dados extras e rejeita personagem ou registro incompatível', async () => {
  const data = { ...newNyara(), campoFicticio: { arbitro: true } };
  const backup = serializeSheetSnapshot({ characterId: 'nyara', schemaVersion: 1, data });
  assert.deepEqual(normalizeNyara((await parseSheetBackup('nyara', backup)).data), data);
  await assert.rejects(parseSheetBackup('eblis', backup), { code: 'CHARACTER_MISMATCH' });
  assert.throws(() => normalizeNyara({ ...data, nyaraVersion: 2 }), /não é reconhecida/);
  assert.throws(() => normalizeNyara({ ...data, eblisVersion: 1 }), /não é reconhecida/);
  assert.throws(() => normalizeNyara({ ...data, entries: [{ kind: 'runa' }] }), /registros inválidos/);
});
