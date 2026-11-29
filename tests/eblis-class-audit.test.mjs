import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceDeath, canUseDogma, dogmas, maximumUses, newSheet, progression,
  recordDogmaUse, recordHeterodoxUse, recordLongRest, setDogmaKnown, updateLife,
} from '../js/eblis-rules.js';

test('Mártir concede cada habilidade no nível oficial', () => {
  assert.deepEqual(progression.map(row => row.abilities.map(([name]) => name)), [
    ['Liturgia', 'Resistir ao Profano I'],
    ['Pacto da Morte'],
    ['Transmitir a Palavra', 'Força de Vontade I', 'Mais Runas I'],
    ['Aumento de Atributo I', 'Rituais Poderosos I'],
    ['Heterodoxo I', 'Resistir ao Profano II', 'Mais Runas II'],
    ['Consumir Arcano I', 'Invólucro da Dor'],
    ['Força de Vontade II'],
    ['Aumento de Atributo II', 'Consumir Arcano II'],
    ['Heterodoxo II', 'Rituais Poderosos II'],
    [],
    ['Consumir Arcano III'],
    ['Aumento de Atributo III'],
    [],
    [],
    ['Contato Extraplanar'],
  ]);
});

test('catálogo contém os quinze dogmas com níveis e limites oficiais', () => {
  const expected = {
    sangue: [1, 2], dor: [1, 3], fome: [1, 2], sermao: [1, 1],
    martir: [1, 2], confissao: [1, 3], desejo: [3, 1], odio: [3, null],
    flagelo: [3, 2], cansaco: [5, 1], culpa: [5, 1], gula: [5, 1],
    ansiedade: [7, 4], sacrificio: [7, 1], punicao: [7, 1],
  };
  const sheet = newSheet();
  sheet.attributes.CAR = 3;
  assert.deepEqual(Object.fromEntries(Object.entries(dogmas).map(([id, rule]) => {
    sheet.resources.level = rule.level;
    return [id, [rule.level, maximumUses(sheet, id)]];
  })), expected);
});

test('regras de Fome e Culpa são verificadas antes de consumir usos', () => {
  const sheet = newSheet();
  sheet.resources.level = 5;
  sheet.resources.corruption = 5;
  sheet.dogmas = {
    fome: { known: true, spent: 0 },
    culpa: { known: true, spent: 0 },
    desconhecido: null,
  };
  assert.equal(setDogmaKnown(sheet, 'sangue', true), true);
  assert.equal(sheet.dogmas.desconhecido, null);
  assert.equal(recordDogmaUse(sheet, 'fome'), false);
  assert.equal(sheet.dogmas.fome.spent, 0);
  sheet.dogmas.fome.active = true;
  assert.equal(recordDogmaUse(sheet, 'fome'), true);
  assert.equal(sheet.dogmas.fome.spent, 1);

  assert.equal(canUseDogma(sheet, 'culpa'), false);
  assert.equal(recordDogmaUse(sheet, 'culpa'), false);
  assert.equal(sheet.dogmas.culpa.spent, 0);
  sheet.resources.corruption = 6;
  assert.equal(recordDogmaUse(sheet, 'culpa'), true);
  assert.equal(sheet.resources.corruption, 5);
  assert.equal(sheet.dogmas.culpa.spent, 1);
});

test('descanso recupera os usos previstos sem alterar PV, Corrupção ou runas', () => {
  const sheet = newSheet();
  sheet.resources = { level: 9, life: 9, corruption: 8 };
  sheet.dogmas = {
    sangue: { known: true, spent: 3, description: 'Ajuste fictício' },
    flagelo: { known: true, spent: 2 },
    punicao: { known: true, spent: 1 },
    excecao: { known: true, spent: 2 },
  };
  sheet.entries = [{ category: 'rune', remainingUses: 1 }];
  sheet.death = { painShellUsed: true, painShellWindow: true, rounds: 4 };
  sheet.rites = { heterodox: 2, transmit: true };
  recordLongRest(sheet);
  assert.equal(sheet.dogmas.sangue.spent, 0);
  assert.equal(sheet.dogmas.sangue.description, 'Ajuste fictício');
  assert.equal(sheet.dogmas.flagelo.spent, 2);
  assert.equal(sheet.dogmas.punicao.spent, 0);
  assert.equal(sheet.dogmas.excecao.spent, 2);
  assert.deepEqual(sheet.resources, { level: 9, life: 9, corruption: 8 });
  assert.equal(sheet.entries[0].remainingUses, 1);
  assert.deepEqual(sheet.death, { painShellUsed: false, painShellWindow: false, rounds: 4 });
  assert.deepEqual(sheet.rites, { heterodox: 0, transmit: false });
});

test('Heterodoxo verifica a condição da Culpa antes de cobrar Corrupção e uso', () => {
  const sheet = newSheet();
  sheet.attributes.CAR = 1;
  sheet.resources.level = 5;
  sheet.resources.corruption = 6;
  assert.equal(recordHeterodoxUse(sheet, 'culpa'), false);
  assert.equal(sheet.resources.corruption, 6);
  assert.equal(sheet.rites.heterodox, 0);

  sheet.resources.corruption = 7;
  assert.equal(recordHeterodoxUse(sheet, 'culpa'), true);
  assert.equal(sheet.resources.corruption, 8);
  assert.equal(recordHeterodoxUse(sheet, 'sermao'), false);
  sheet.resources.level = 9;
  sheet.dogmas.sermao = { known: true };
  assert.equal(recordHeterodoxUse(sheet, 'sermao'), false);
  assert.equal(recordHeterodoxUse(sheet, 'desejo'), true);
  assert.equal(sheet.rites.heterodox, 2);
});

test('Pacto não desconta rodadas após zero e Invólucro depende de nova entrada em Morrendo', () => {
  const sheet = newSheet();
  sheet.resources.level = 5;
  updateLife(sheet, 0);
  assert.equal(sheet.death.painShellWindow, false);
  sheet.death.rounds = 1;
  assert.equal(advanceDeath(sheet), true);
  assert.equal(advanceDeath(sheet), false);
  assert.equal(sheet.death.rounds, 0);
  updateLife(sheet, 1);
  assert.equal(sheet.resources.corruption, 1);
  sheet.resources.level = 6;
  updateLife(sheet, 0);
  assert.equal(sheet.death.painShellWindow, true);
  recordLongRest(sheet);
  updateLife(sheet, 0);
  assert.equal(sheet.death.painShellWindow, false);
});
