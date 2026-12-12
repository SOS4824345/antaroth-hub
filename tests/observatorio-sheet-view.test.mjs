import test from 'node:test';
import assert from 'node:assert/strict';
import { characters } from '../data/characters.js';
import { newSheet, skills } from '../js/eblis-rules.js';
import { newLexoh } from '../js/lexoh-rules.js';
import { newNyara } from '../js/nyara-rules.js';
import { projectWatchSheet } from '../js/observatorio-sheet-view.js';

const project = (id, sheet) => projectWatchSheet(characters.find(character => character.id === id), sheet);
const item = (id, quantity, spaces) => ({ id, kind: 'item', name: id, description: '', quantity, spaces });
const record = (id, quantity, spaces) => ({ id, category: 'item', name: id, description: '', quantity, spaces });
const inventorySummary = view => new Map(view.resources).get('Espaços de inventário');

test('as 24 perícias aparecem em ordem pt-BR e mantêm os valores associados', () => {
  const names = skills.map(([, name]) => name);
  assert.equal(new Set(names).size, 24);
  const ordered = [...names].sort(new Intl.Collator('pt-BR').compare);
  assert.deepEqual(names, ordered);

  for (const [id, make] of [['eblis', newSheet], ['nyara', newNyara], ['lexoh', newLexoh]]) {
    const sheet = make();
    sheet.resources.level = 1;
    Object.assign(sheet.attributes, { INT: 4, FOR: 2, CAR: 3, AGI: 1 });
    sheet.overrides.bp = 2;
    sheet.skills = {
      luta: { attribute: 'FOR', trained: true, modifier: 1 },
      linguagens: { attribute: 'INT', trained: false, modifier: 5 },
      reflexos: { attribute: 'AGI', trained: true, modifier: -1 },
      poder: { attribute: 'CAR', trained: false, override: 17 },
    };
    const saved = structuredClone(sheet.skills);
    const rows = project(id, sheet).skills;
    assert.deepEqual(rows.map(row => row.name), ordered, id);
    assert.deepEqual(rows.filter(row => ['Linguagens', 'Luta', 'Poder', 'Reflexos'].includes(row.name)), [
      { name: 'Linguagens', attribute: 'INT', trained: false, total: 9 },
      { name: 'Luta', attribute: 'FOR', trained: true, total: 5 },
      { name: 'Poder', attribute: 'CAR', trained: id === 'eblis', total: 17 },
      { name: 'Reflexos', attribute: 'AGI', trained: true, total: 2 },
    ], id);
    assert.deepEqual(sheet.skills, saved, id);
  }
});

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
