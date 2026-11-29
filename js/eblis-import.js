import { attributes, categories, derived, dogmas, metricLabels, newSheet, sheetVersion, skills } from './eblis-rules.js';
import { normalizeSheetData, parseSheetBackup, serializeSheetSnapshot, sheetSchemaVersion, SheetError } from './sheet-format.js';

const fold = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}|[^\p{L}\p{N} ]/gu, '').toLowerCase().replace(/\s/g, '');
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const asText = (value) => typeof value === 'string' ? value : '';
const legacyNumbers = { lifeMax: 'maxVida', corruptionMax: 'maxCorrupcao', defense: 'defesa', dodge: 'esquiva',
  block: 'bloqueio', bp: 'bp', speed: 'deslocamento', inventory: 'invLimit' };
const legacyGroups = {
  itens: 'item', armas: 'weapon', runas: 'rune', magias: 'magic', habilidades: 'ability',
  afinidades: 'affinity', afinidadesDivinas: 'affinity', obelisco: 'obelisk',
  monolito: 'monolith', torre: 'tower', pilar: 'pillar',
};

function integer(value) {
  if (typeof value === 'string' && /^[-+]?\d+$/.test(value.trim())) value = Number(value);
  return Number.isSafeInteger(value) ? value : null;
}

function maxUsesFrom(text) {
  const match = /(?:usos m[aá]ximos|quantidade de usos|usos)\s*:\s*(\d+)\b/i.exec(text);
  return match ? integer(match[1]) : null;
}

function legacyEntries(sheet, raw) {
  for (const [key, category] of Object.entries(legacyGroups)) {
    for (const old of Array.isArray(raw[key]) ? raw[key] : []) {
      const record = isObject(old) ? old : { nome: asText(old) };
      const name = asText(record.nome || record.name);
      const description = asText(record.desc || record.descricao || record.description);
      const title = fold(name);
      if (category === 'ability') {
        const match = Object.entries(dogmas).find(([, rule]) => title === 'dogmado' + fold(rule.name) ||
          title === 'dogmada' + fold(rule.name) || title === 'dogmade' + fold(rule.name));
        if (match) {
          sheet.dogmas[match[0]] = { known: true, description };
          continue;
        }
      }
      const inferred = category === 'item' && title.startsWith('runa') ? 'rune' :
        category === 'ability' && title.includes('afinidade') ? 'affinity' : category;
      sheet.entries.push({
        category: inferred, name, description,
        ...((typeof record.id === 'string' || Number.isSafeInteger(record.id)) && { id: record.id }),
        ...(inferred === 'rune' && typeof record.inBag === 'boolean' && { inBag: record.inBag }),
        ...((inferred === 'rune' || inferred === 'magic') &&
          typeof record.consumed === 'boolean' && { consumed: record.consumed }),
        maxUses: integer(record.maxUses ?? record.usosMaximos ?? record.usos) ?? maxUsesFrom(description),
        remainingUses: integer(record.remainingUses ?? record.usosRestantes),
        quantity: integer(record.quantity ?? record.quantidade),
        spaces: integer(record.spaces ?? record.espacos),
        damage: asText(record.damage ?? record.dano),
        range: asText(record.range ?? record.alcance),
        resistance: asText(record.resistance ?? record.resistencia),
        duration: asText(record.duration ?? record.duracao),
        recharge: asText(record.recharge ?? record.recarga),
      });
    }
  }
}

function legacySheet(raw) {
  const sheet = newSheet();
  sheet.legacy = raw;
  sheet.identification.name = asText(raw.nome) || sheet.identification.name;
  const level = integer(raw.nivel) ?? integer(/^(?:nível|nv)\s*(\d+)$/i.exec(asText(raw.nivel).trim())?.[1]);
  if (level >= 1 && level <= 15) sheet.resources.level = level;
  sheet.resources.life = integer(raw.vida);
  sheet.resources.corruption = integer(raw.corrupcao) ?? 0;
  sheet.conditions = asText(raw.condicoes);
  sheet.notes = asText(raw.anotacoes);
  for (const key of attributes) sheet.attributes[key] = integer(raw[key]) ?? 0;
  for (const [id, name] of skills) {
    const old = Object.entries(isObject(raw.pericias) ? raw.pericias : {}).find(([key]) => fold(key) === fold(name))?.[1];
    if (!isObject(old)) continue;
    sheet.skills[id] = {
      trained: old.checked === true,
      attribute: attributes.includes(old.attr) ? old.attr : undefined,
      modifier: integer(old.modificador ?? old.modifier) ?? 0,
    };
    if (!sheet.skills[id].attribute) delete sheet.skills[id].attribute;
  }

  legacyEntries(sheet, raw);
  const standard = derived(sheet).standard;
  for (const [key, source] of Object.entries(legacyNumbers)) {
    const value = integer(raw[source]);
    if (value !== null && value !== standard[key]) sheet.overrides[key] = value;
  }
  // O BP importado deve ser considerado antes de comparar os totais das perícias.
  const calculatedSkills = derived(sheet).skills;
  for (const [id, name] of skills) {
    const old = Object.entries(isObject(raw.pericias) ? raw.pericias : {}).find(([key]) => fold(key) === fold(name))?.[1];
    const value = integer(old?.val);
    if (value !== null && value !== calculatedSkills[id].total) sheet.skills[id].override = value;
  }
  // Uma Esquiva coerente com as perícias salvas não precisa de ajuste fixo.
  const dodge = integer(raw.esquiva);
  if (dodge !== null) {
    if (dodge === derived(sheet).standard.dodge) delete sheet.overrides.dodge;
    else sheet.overrides.dodge = dodge;
  }
  const block = integer(raw.bloqueio);
  if (block !== null) {
    if (block === derived(sheet).standard.block) delete sheet.overrides.block;
    else sheet.overrides.block = block;
  }
  return sheet;
}

export function normalizeEblis(value) {
  if (!value) return newSheet();
  const data = normalizeSheetData(value);
  if (!Object.hasOwn(data, 'eblisVersion')) {
    const converted = legacySheet(data);
    if (typeof data.nota === 'string' && !converted.notes) converted.notes = data.nota;
    return normalizeSheetData(converted);
  }
  if (data.eblisVersion !== sheetVersion) {
    throw new SheetError('UNSUPPORTED_SCHEMA', 'A versão desta ficha do Eblis não é compatível.');
  }
  const defaults = newSheet();
  for (const key of ['identification', 'resources', 'attributes', 'vigorByLevel', 'skills', 'overrides', 'dogmas', 'death', 'rites']) {
    if (data[key] !== undefined && !isObject(data[key])) {
      throw new SheetError('INVALID_DATA', 'A estrutura da ficha do Eblis está incompleta ou inválida.');
    }
    data[key] = { ...defaults[key], ...data[key] };
  }
  if (!Number.isInteger(data.resources.level) || data.resources.level < 1 || data.resources.level > 15 ||
      attributes.some(key => !Number.isInteger(data.attributes[key])) ||
      !Number.isInteger(data.resources.corruption) ||
      (data.resources.life !== null && !Number.isInteger(data.resources.life))) {
    throw new SheetError('INVALID_DATA', 'Nível, atributos, PV ou Corrupção inválidos.');
  }
  for (const key of Object.keys(metricLabels)) {
    if (data.overrides[key] != null && !Number.isInteger(data.overrides[key])) {
      throw new SheetError('INVALID_DATA', 'Um ajuste numérico da ficha é inválido.');
    }
  }
  for (const [id] of skills) {
    const row = data.skills[id];
    if (row !== undefined && (!isObject(row) ||
        [row.modifier, row.override].some(number => number != null && !Number.isInteger(number)))) {
      throw new SheetError('INVALID_DATA', 'Uma perícia da ficha tem um modificador inválido.');
    }
  }
  if (data.entries !== undefined && (!Array.isArray(data.entries) || data.entries.some(entry => !isObject(entry)))) {
    throw new SheetError('INVALID_DATA', 'O inventário ou um registro da ficha é inválido.');
  }
  for (const [id, rule] of Object.entries(data.dogmas)) {
    if (dogmas[id] && (!isObject(rule) || (rule.spent != null && !Number.isInteger(rule.spent)))) {
      throw new SheetError('INVALID_DATA', 'O registro de usos de um dogma é inválido.');
    }
  }
  if (data.death.rounds != null && (!Number.isInteger(data.death.rounds) || data.death.rounds < 0)) {
    throw new SheetError('INVALID_DATA', 'O contador de rodadas do Pacto da Morte é inválido.');
  }
  return { ...defaults, ...data };
}

export async function inspectEblisFile(file) {
  if (!file || file.size > 4 * 1024 * 1024) throw new SheetError('INVALID_BACKUP', 'Selecione um arquivo de até 4 MiB.');
  let text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  text = text.trim();
  if (text.startsWith('<')) {
    // O conteúdo de template é inerte. Nada do arquivo é anexado à página.
    const template = document.createElement('template');
    template.innerHTML = text;
    const blocks = template.content.querySelectorAll('script#embedded-data');
    if (blocks.length !== 1) throw new SheetError('INVALID_BACKUP', 'O HTML precisa conter um único bloco JSON embedded-data.');
    text = blocks[0].textContent;
  } else if (file.size > 2 * 1024 * 1024) {
    throw new SheetError('DATA_TOO_LARGE', 'O arquivo JSON excede 2 MiB.');
  }

  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new SheetError('INVALID_BACKUP', 'O arquivo não contém JSON válido.', { cause: error });
  }

  if (!isObject(raw)) throw new SheetError('INVALID_BACKUP', 'Selecione um backup de ficha em JSON ou HTML.');
  if (Object.hasOwn(raw, 'format')) {
    const snapshot = await parseSheetBackup('eblis', text);
    return normalizeEblis(snapshot.data);
  }

  if ((raw.characterId && raw.characterId !== 'eblis') ||
      (raw.nome && fold(raw.nome) !== 'eblis') ||
      (raw.classe && fold(raw.classe) !== 'martir') ||
      (raw.identification?.name && fold(raw.identification.name) !== 'eblis')) {
    throw new SheetError('CHARACTER_MISMATCH', 'A identificação do arquivo não corresponde à ficha de Eblis, Mártir.');
  }

  const recognized = ['eblisVersion', 'nome', 'classe', 'vida', 'nivel', 'pericias', 'itens', 'habilidades',
    ...Object.keys(legacyGroups), ...attributes, 'maxVida', 'maxCorrupcao', 'corrupcao', 'anotacoes', 'condicoes'];
  if (!recognized.some(key => Object.hasOwn(raw, key))) {
    throw new SheetError('INVALID_BACKUP', 'Não encontrei campos de ficha reconhecíveis no arquivo.');
  }
  return normalizeEblis(raw);
}

export function previewEblis(sheet) {
  const values = derived(sheet);
  const differences = Object.entries(metricLabels).flatMap(([key, label]) => {
    const override = sheet.overrides[key];
    return override == null || override === values.standard[key] ? [] :
      [`${label}: ${override} no arquivo · padrão ${values.standard[key] ?? 'sem histórico suficiente'}`];
  });
  for (const [id, name] of skills) {
    const override = sheet.skills[id]?.override;
    if (override != null && override !== values.skills[id].base) {
      differences.push(`${name}: ${override} no arquivo · cálculo ${values.skills[id].base}`);
    }
  }
  const records = Object.keys(categories).map(category =>
    [categories[category], sheet.entries.filter(entry => entry.category === category).length]).filter(([, count]) => count);
  return { differences, records };
}

export function elementSnapshot(data) {
  return serializeSheetSnapshot({
    characterId: 'eblis', schemaVersion: sheetSchemaVersion, data: normalizeSheetData(data),
  });
}
