import test from 'node:test';
import assert from 'node:assert/strict';
import { characters } from '../data/characters.js';
import { newSheet } from '../js/eblis-rules.js';
import { newLexoh } from '../js/lexoh-rules.js';
import { newNyara } from '../js/nyara-rules.js';
import { projectWatchSheet } from '../js/observatorio-sheet-view.js';

const project = (id, sheet) => projectWatchSheet(characters.find(character => character.id === id), sheet);
const item = (id, quantity, spaces) => ({ id, kind: 'item', name: id, description: '', quantity, spaces });
const record = (id, quantity, spaces) => ({ id, category: 'item', name: id, description: '', quantity, spaces });
const inventorySummary = view => new Map(view.resources).get('Espaços de inventário');

test('Eblis: a projeção preserva marcações de bolsa e Arcano ao recalcular a carga', () => {
  const document = newSheet();
  document.resources.level = 6;
  document.overrides.speed = 11;
  document.entries = [record('equipamento', 2, 3), {
    ...record('runas', 2, 2), category: 'rune', inBag: true, consumed: true,
  }];
  const normal = project('eblis', document);
  assert.equal(normal.speed, 11);
  assert.doesNotMatch(normal.condition ?? '', /sobrecarg/i);
  assert.match(inventorySummary(normal), /6 espaços ocupados.*capacidade normal 6.*\+2/);
  assert.equal(new Map(normal.resources).get('Consumir Arcano'), '1 / 1');
  assert.equal(new Map(normal.resources).get('Bolsa de runas'), '1 / 4');

  document.resources.level = 2;
  const snapshot = structuredClone(document);
  const overloaded = project('eblis', document);
  assert.equal(overloaded.speed, 5.5);
  assert.match(overloaded.condition, /sobrecarg/i);
  assert.match(overloaded.conditionDetail, /FOR.*AGI.*VIG/);
  assert.match(inventorySummary(overloaded), /10 espaços ocupados.*capacidade normal 6.*\+2/);
  assert.deepEqual(document, snapshot);
});

test('Nyara: a projeção sinaliza carga acima da capacidade ajustada e preserva texto da ficha', () => {
  const document = newNyara();
  document.attributes.FOR = 4;
  document.overrides.inventory = 5;
  document.overrides.speed = 10;
  document.notes = 'Observação fictícia';
  document.conditions = 'Condição anotada';
  document.entries = [item('equipamento', 2, 3)];
  const snapshot = structuredClone(document);
  const overloaded = project('nyara', document);
  assert.equal(overloaded.speed, 5);
  assert.match(overloaded.condition, /sobrecarg/i);
  assert.match(overloaded.conditionDetail, /FOR.*AGI.*VIG/);
  assert.match(inventorySummary(overloaded), /6 espaços ocupados.*capacidade normal 5.*\+2/);
  assert.match(overloaded.conditionDetail, /Condição anotada/);
  assert.equal(overloaded.conditions, 'Condição anotada');
  assert.equal(overloaded.notes, 'Observação fictícia');
  assert.deepEqual(document, snapshot);

  document.overrides.inventory = 6;
  const reduced = project('nyara', document);
  assert.equal(reduced.speed, 10);
  assert.equal(reduced.condition, 'Condição anotada');
  assert.equal(reduced.conditionDetail, 'Condição anotada');
});

test('Lexo’h: a projeção considera Celeridade e recalcula a partir do deslocamento manual', () => {
  const document = newLexoh();
  document.resources.level = 2;
  document.attributes.FOR = 2;
  document.entries = [item('equipamento', 3, 3), item('embrulho', 1, 1)];
  const overloaded = project('lexoh', document);
  assert.equal(overloaded.speed, 6);
  assert.match(overloaded.condition, /sobrecarg/i);
  assert.match(inventorySummary(overloaded), /10 espaços ocupados.*capacidade normal 8.*\+2/);

  document.overrides.speed = 15;
  assert.equal(project('lexoh', document).speed, 7.5);
  document.attributes.FOR = 4;
  const increased = project('lexoh', document);
  assert.equal(increased.speed, 15);
  assert.doesNotMatch(increased.condition ?? '', /sobrecarg/i);
});
