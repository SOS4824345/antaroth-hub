import test from 'node:test';
import assert from 'node:assert/strict';
import { abilities, applyAbility, lexohStats, longRest, moveSentinel, newLexoh, nextTurn, normalizeLexoh, rollSkill } from '../js/lexoh-rules.js';
import { importLegacyLexoh } from '../js/lexoh-import.js';

const dieOne = () => 0;
function sheetAt(level) {
  const sheet = newLexoh();
  Object.assign(sheet.attributes, { FOR: 2, AGI: 3, VIG: 1, INT: 4, CAR: 2 });
  sheet.resources.level = level;
  sheet.mist.balance = 30;
  return sheet;
}

test('progressão integral, atributos desconhecidos e histórico de VIG', () => {
  const fresh = newLexoh();
  assert.equal(fresh.mist.balance, null);
  assert.equal(lexohStats(fresh).lifeMax, null);
  assert.equal(lexohStats(fresh).mistMax, null);
  const expectedBP = [2,2,2,3,3,3,4,4,4,5,5,5,6,6,6];
  const expectedMist = [12,12,13,13,13,14,14,14,15,15,15,16,16,16,17];
  const unlocks = [
    ['mist','opportunity','cunning','sneak'], ['smoke','speed'], ['sentinel'], ['stab','increase1'],
    ['fog','extra'], ['trap'], ['half','faint'], ['increase2'], ['sea','usurp'], ['limbs'],
    ['intangible'], ['increase3'], ['serene'], ['silence'], ['mistForm'],
  ];
  for (let level = 1; level <= 15; level += 1) {
    const sheet = sheetAt(level);
    const stats = lexohStats(sheet);
    assert.equal(stats.bp, expectedBP[level - 1]);
    assert.equal(stats.mistMax, expectedMist[level - 1]);
    assert.equal(stats.speed, level === 1 ? 9 : 12);
    assert.equal(stats.defense, 15);
    assert.equal(stats.corruptionMax, 12);
    assert.equal(stats.lifeMax, level === 1 ? 27 : null);
    assert.deepEqual(abilities.filter(a => a.level === level).map(a => a.id), unlocks[level - 1]);
  }
  const sheet = sheetAt(3);
  sheet.vigorByLevel = { 1: 2, 2: 3, 3: 1 };
  assert.equal(lexohStats(sheet).lifeMax, 42);
  sheet.overrides.lifeMax = 52;
  assert.equal(lexohStats(sheet).lifeMax, 52);
});

test('proficiências, Astúcia, Sorrateira, Emboscada e Esquiva', () => {
  const sheet = sheetAt(6);
  sheet.skills.persuasao = { attribute: 'INT', trained: true };
  sheet.skills.enganacao = { attribute: 'INT', trained: false };
  sheet.skills.reflexos = { attribute: 'AGI', trained: true };
  sheet.skills.tenacidade = { attribute: 'VIG', trained: true };
  const stats = lexohStats(sheet);
  assert.equal(stats.totals.luta, 5);
  assert.equal(stats.totals.crime, 10);
  assert.equal(stats.totals.furtividade, 9);
  assert.equal(stats.totals.persuasao, 7);
  assert.equal(stats.totals.enganacao, 4);
  assert.equal(stats.dodge, 18);
  assert.equal(stats.block, 4);
  assert.equal(stats.additionalMax, 10);
  assert.equal(stats.additional, 3);
  sheet.dodgeMode = 'general';
  assert.equal(lexohStats(sheet).dodge, 18);
  sheet.overrides.defense = 17;
  assert.equal(lexohStats(sheet).dodge, 20);
  const random = [0, .95];
  assert.equal(rollSkill(sheet, 'furtividade', 'default', () => random.shift()).total, 29);
  assert.equal(rollSkill(sheet, 'furtividade', 'normal', dieOne).total, 10);
  sheet.skills.crime = { attribute: 'AGI', trained: false, override: 5 };
  assert.equal(lexohStats(sheet).totals.crime, 5);
});

test('Ataque Oportuno a cada turno, dano que muda com o nível e ajustes', () => {
  for (const [level, dice, damage] of [[1,'1d8',1],[3,'2d6',2],[5,'2d8',2]]) {
    const sheet = sheetAt(level);
    assert.equal(lexohStats(sheet).opportunityDice, dice);
    assert.throws(() => applyAbility(sheet, 'opportunity', { amount: 1 }), /condição/);
    assert.match(applyAbility(sheet, 'opportunity', { amount: 1, confirmed: true }, dieOne), new RegExp('^\\+' + damage));
    assert.equal(sheet.mist.balance, 29);
    assert.equal(sheet.mist.spentTurn, 1);
    assert.throws(() => applyAbility(sheet, 'opportunity', { amount: lexohStats(sheet).bp, confirmed: true }), /limite/);
    assert.equal(sheet.mist.balance, 29);
  }
  const sheet = sheetAt(5);
  sheet.opportunityDice = '2d6';
  assert.equal(lexohStats(sheet).opportunityDice, '2d6');
  assert.equal(lexohStats(sheetAt(2)).advantage, false);
});

test('sobrecarga de Lexo’h reduz Celeridade e afeta o atributo realmente usado', () => {
  const sheet = sheetAt(6);
  sheet.entries = [{ id: 'carga', kind: 'item', name: 'Carga fictícia', quantity: 3, spaces: 3 }];
  assert.equal(lexohStats(sheet).load.effectiveSpeed, 6);
  sheet.overrides.speed = 15;
  assert.equal(lexohStats(sheet).load.effectiveSpeed, 7.5);
  sheet.skills.crime = { attribute: 'INT', override: 12 };
  sheet.skills.persuasao = { attribute: 'INT', override: 7 };
  sheet.skills.enganacao = { attribute: 'VIG', override: 7 };
  const roll = id => {
    const random = [.95, 0];
    return rollSkill(sheet, id, 'default', () => random.shift());
  };
  assert.deepEqual(roll('crime'), { dice: [20, 1], bonus: 12, total: 13 });
  assert.deepEqual(roll('enganacao'), { dice: [20, 1], bonus: 7, total: 8 });
  assert.deepEqual(roll('persuasao'), { dice: [20], bonus: 7, total: 27 });
  assert.throws(() => roll('furtividade'), /Sorrateira.*sobrecarga.*mestra/i);
  assert.equal(rollSkill(sheet, 'furtividade', 'normal', dieOne).dice.length, 1);
  sheet.skills.furtividade = { attribute: 'INT', override: 10 };
  assert.deepEqual(roll('furtividade'), { dice: [20, 1], bonus: 10, total: 30 });
  sheet.entries[0].spaces = 2;
  assert.equal(lexohStats(sheet).load.effectiveSpeed, 15);
  assert.deepEqual(roll('crime'), { dice: [20], bonus: 12, total: 32 });
});

test('Emboscada usa desvantagem em Crime e conserva o bônus e o custo', () => {
  const sheet = sheetAt(6);
  sheet.entries = [{ id: 'carga', kind: 'item', name: 'Carga fictícia', quantity: 2, spaces: 5 }];
  const random = [.95, 0];
  const result = applyAbility(sheet, 'trap', { effects: ['burn'], confirmed: true }, () => random.shift());
  assert.match(result, /DT para perceber 11 \(Crime · d20 20\/1\)/);
  assert.equal(random.length, 0);
});

test('Emboscada calcula as DTs, seis efeitos, requisitos e custo atômico', () => {
  const sheet = sheetAt(6);
  const effects = ['hurt','poison','infect','burn','paralyze','blind'];
  assert.throws(() => applyAbility(sheet, 'trap', { effects, amount: 4, confirmed: true }), /até o BP/);
  assert.equal(sheet.mist.balance, 30);
  const result = applyAbility(sheet, 'trap', { effects, amount: 2, confirmed: true }, dieOne);
  for (const phrase of ['DT para perceber 11', 'Machucar 10', 'DT 18', 'Em chamas', 'DT 15', '1 turno']) {
    assert.ok(result.includes(phrase), phrase);
  }
  assert.equal(sheet.mist.balance, 13);
  assert.throws(() => applyAbility(sheetAt(5), 'trap', { effects, amount: 1, confirmed: true }), /nível/);
});

test('custos e condições da classe, sentinelas, limites e descanso longo', () => {
  const sheet = sheetAt(15);
  sheet.mist.balance = 50;
  const fixed = [['smoke',1],['stab',2],['fog',4],['half',5],['limbs',3],['intangible',8],['silence',4],['serene',4]];
  for (const [id, cost] of fixed) {
    const before = sheet.mist.balance;
    const result = applyAbility(sheet, id, { confirmed: true, damage: 7, inFog: true }, dieOne);
    assert.equal(sheet.mist.balance, before - cost, id);
    if (id === 'serene') assert.match(result, /DT 18.*1 hora/);
    if (id === 'half') {
      assert.match(result, /3.5/);
      assert.throws(() => applyAbility(sheet, 'intangible', { confirmed: true }), /reação deste turno/);
      nextTurn(sheet);
      assert.equal(sheet.mist.reactionUsed, false);
    }
    if (id === 'smoke') assert.match(result, /ação livre/);
  }
  for (const id of ['half','intangible']) assert.throws(() => applyAbility(sheet, id, { confirmed: true }), /Sem usos/);
  assert.match(applyAbility(sheet, 'faint', { confirmed: true }, dieOne), /1 hora/);
  assert.throws(() => applyAbility(sheet, 'faint', { confirmed: true }), /Sem usos/);
  assert.throws(() => moveSentinel(sheet, 1), /Informe/);
  sheet.mist.sentinels = 5;
  moveSentinel(sheet, 1);
  assert.throws(() => moveSentinel(sheet, 1), /limite/);
  moveSentinel(sheet, -1);
  assert.equal(sheet.mist.sentinels, 5);
  assert.throws(() => longRest(sheet, false), /Confirme/);
  sheet.mist.spentTurn = 2;
  longRest(sheet, true);
  assert.equal(sheet.mist.balance, 17);
  assert.equal(sheet.mist.spentTurn, 0);
  assert.deepEqual(sheet.mist.uses, {});
  assert.equal(sheet.mist.sentinels, 5);
});

test('Bênção do mar e Usurpar respeitam os saldos e limites', () => {
  const sheet = sheetAt(9);
  sheet.mist.balance = 0;
  for (let i = 0; i < 4; i += 1) applyAbility(sheet, 'usurp', { confirmed: true });
  assert.equal(sheet.mist.balance, 8);
  assert.throws(() => applyAbility(sheet, 'usurp', { confirmed: true }), /Sem usos/);
  sheet.resources.corruption = 2;
  applyAbility(sheet, 'sea', { confirmed: true, effect: 'corruption' });
  assert.equal(sheet.resources.corruption, 1);
  longRest(sheet, true);
  sheet.resources.life = 14;
  sheet.overrides.lifeMax = 15;
  applyAbility(sheet, 'sea', { confirmed: true, effect: 'life' }, dieOne);
  assert.equal(sheet.resources.life, 15);
  assert.equal(sheet.resources.corruption, 1);
  sheet.mist.balance = null;
  assert.throws(() => applyAbility(sheet, 'smoke'), /saldo/);
});

test('legado identificado preserva textos, lacunas e valores fixos', () => {
  const raw = { nome: 'Lexo’h', classe: 'Prometida', nivel: 'Nv 6', vida: '14', AGI: 3,
    itens: [{ id: 73, nome: 'Item fictício', descricao: 'Texto <b>inerte</b>' }],
    pericias: { Crime: { attr: 'AGI', val: 11 } }, campoFicticio: { test: true } };
  const sheet = importLegacyLexoh(raw);
  assert.equal(sheet.resources.level, 6);
  assert.equal(sheet.mist.balance, null);
  assert.equal(sheet.attributes.INT, null);
  assert.equal(sheet.entries[0].id, '73');
  assert.equal(sheet.entries[0].description, 'Texto <b>inerte</b>');
  assert.equal(sheet.skills.crime.override, 11);
  assert.deepEqual(sheet.legacy, raw);
  assert.deepEqual(normalizeLexoh(sheet), sheet);
  assert.throws(() => importLegacyLexoh({ nome: 'Nyara' }), /identificar/);
  assert.throws(() => normalizeLexoh({ ...sheet, mist: { balance: '3' } }), /inválidos/);
});
