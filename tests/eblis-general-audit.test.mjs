import test from 'node:test';
import assert from 'node:assert/strict';
import { attributes, castOutcome, derived, newSheet, skills } from '../js/eblis-rules.js';

test('o catálogo usa os seis atributos e as 24 associações do PDF do sistema', () => {
  assert.deepEqual(attributes, ['FOR', 'AGI', 'VIG', 'INT', 'SEN', 'CAR']);
  assert.deepEqual(Object.fromEntries(skills.map(([id, , ...choices]) => [id, choices])), {
    acuidade: ['SEN'], adestramento: ['SEN'], artes: ['CAR', 'INT'], atletismo: ['FOR', 'AGI'],
    ciencias: ['INT'], crime: ['AGI', 'INT'], enganacao: ['CAR'], engenharia: ['INT'],
    furtividade: ['AGI'], historia: ['INT'], intimidacao: ['CAR'], intuicao: ['SEN'],
    investigacao: ['INT'], luta: ['FOR'], linguagens: ['INT'], medicina: ['INT'],
    misticismo: ['INT'], percepcao: ['SEN'], persuasao: ['CAR'], reflexos: ['AGI'],
    poder: ['CAR'], religiao: ['INT'], sobrevivencia: ['SEN'], tenacidade: ['VIG'],
  });

  const sheet = newSheet();
  sheet.attributes = { FOR: 2, AGI: 3, VIG: 4, INT: 2, SEN: 1, CAR: 3 };
  sheet.skills.artes = { attribute: 'INT', trained: true };
  sheet.skills.poder = { trained: false, modifier: 1, override: 8 };
  const result = derived(sheet);
  assert.equal(result.additionalSkills, 8);
  assert.equal(result.skills.acuidade.total, 1);
  assert.equal(result.skills.artes.total, 4);
  for (const id of ['misticismo', 'persuasao', 'poder']) assert.equal(result.skills[id].trained, true);
  assert.equal(result.skills.poder.base, 6);
  assert.equal(result.skills.poder.total, 8);
});

test('defesa, reações, deslocamento e PV respeitam a fórmula selecionada e os ajustes confirmados', () => {
  const sheet = newSheet();
  sheet.attributes = { FOR: 2, AGI: 3, VIG: 4, INT: 2, SEN: 1, CAR: 3 };
  sheet.overrides.defense = 17;
  sheet.overrides.bp = 3;
  assert.equal(derived(sheet).speed, 9);
  assert.equal(derived(sheet).dodge, null);
  assert.equal(derived(sheet).block, null);

  sheet.overrides.speed = 12;
  sheet.skills.reflexos = { trained: true };
  sheet.skills.tenacidade = { trained: true, modifier: 2 };
  let result = derived(sheet);
  assert.equal(result.defense, 17);
  assert.equal(result.dodge, 16);
  assert.equal(result.block, 9);
  assert.equal(result.speed, 12);
  assert.equal(result.corruptionMax, 15);
  assert.equal(result.lifeMax, 28);
  sheet.dodgeRule = 'general';
  assert.equal(derived(sheet).dodge, 20);
  sheet.dogmas.fome = { known: true, active: true };
  result = derived(sheet);
  assert.equal(result.dodge, null);
  assert.equal(result.block, 9);

  sheet.resources.level = 3;
  sheet.vigorByLevel = { 1: 1, 2: 2 };
  assert.equal(derived(sheet).lifeMax, null);
  sheet.vigorByLevel[3] = 4;
  assert.equal(derived(sheet).lifeMax, 41);
  sheet.attributes.VIG = 5;
  assert.equal(derived(sheet).lifeMax, 41);
  sheet.overrides.lifeMax = 50;
  assert.equal(derived(sheet).lifeMax, 50);
});

test('limiares de Poder, resistência e Corrupção são independentes', () => {
  const sheet = newSheet();
  sheet.attributes.CAR = 3;
  for (const [uses, difficulty] of [[1, 16], [2, 18], [3, 20]]) {
    const failure = castOutcome(sheet, uses, difficulty - 1);
    assert.equal(failure.resistanceDC, 13);
    assert.equal(failure.corruption, uses);
    assert.equal(castOutcome(sheet, uses, difficulty).corruption, 0);
  }
  assert.equal(castOutcome(sheet, 4, 19).failed, null);
  assert.equal(castOutcome(sheet, 4, 19, 22).corruption, 4);
  sheet.resources.level = 5;
  sheet.overrides.resistance = 3;
  assert.equal(castOutcome(sheet, 1, 15).corruption, 0);
  assert.equal(castOutcome(sheet, 3, 19).corruption, 2);
  assert.equal(castOutcome(sheet, 3, 19).resistanceDC, 19);
});
