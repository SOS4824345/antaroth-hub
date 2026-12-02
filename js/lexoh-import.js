import { normalizeSheetData } from './sheet-format.js';
import { attributes, lexohStats, newLexoh, normalizeLexoh, skills } from './lexoh-rules.js';

const fold = value => String(value ?? '').normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const text = value => typeof value === 'string' ? value : '';
const integer = value => {
  if (typeof value === 'string' && /^[-+]?\d+$/.test(value.trim())) value = Number(value);
  return Number.isSafeInteger(value) ? value : null;
};
const count = value => {
  const number = integer(value);
  return number !== null && number >= 0 ? number : null;
};
const metrics = { lifeMax: 'maxVida', corruptionMax: 'maxCorrupcao', defense: 'defesa', dodge: 'esquiva',
  block: 'bloqueio', bp: 'bp', speed: 'deslocamento', inventory: 'invLimit' };
const lists = {
  itens: 'item', armas: 'item', runas: 'item', magias: 'item', habilidades: 'ability', recursos: 'resource',
  afinidades: 'affinity', afinidadesDivinas: 'affinity', obelisco: 'tower', monolito: 'tower', torre: 'tower', pilar: 'tower',
};

export function importLegacyLexoh(value) {
  const raw = normalizeSheetData(value);
  if ('lexohVersion' in raw) return normalizeLexoh(raw);
  const names = [raw.nome, raw.identification?.name].filter(name => typeof name === 'string' && name.trim());
  const recognized = raw.characterId === 'lexoh' || names.some(name => ['lexoh', 'lexo'].includes(fold(name)));
  if (!recognized || (raw.characterId && raw.characterId !== 'lexoh') ||
      names.some(name => !['lexoh', 'lexo'].includes(fold(name))) ||
      (raw.classe && fold(raw.classe) !== 'prometida') || 'eblisVersion' in raw || 'nyaraVersion' in raw) {
    throw new Error('O arquivo legado precisa identificar Lexo’h como personagem.');
  }
  const sheet = newLexoh();
  // Retém nomes de campos, textos e saldos originais para conversões futuras.
  sheet.legacy = raw;
  const level = integer(raw.nivel) ?? integer(/^(?:nível|nv)\s*(\d+)$/i.exec(text(raw.nivel).trim())?.[1]);
  sheet.resources.level = level >= 1 && level <= 15 ? level : null;
  sheet.resources.life = count(raw.vida);
  sheet.resources.corruption = count(raw.corrupcao);
  sheet.mist.balance = count(raw.dadosBruma ?? raw.dadosNevoa);
  sheet.conditions = text(raw.condicoes);
  sheet.notes = text(raw.anotacoes);
  for (const key of attributes) sheet.attributes[key] = integer(raw[key]);
  for (const [key, source] of Object.entries(metrics)) {
    const value = count(raw[source]);
    if (value !== 0 || !['lifeMax', 'corruptionMax'].includes(key)) sheet.overrides[key] = value;
  }

  const originals = new Map(Object.entries(raw.pericias ?? {}).map(([key, old]) => [fold(key), old]));
  for (const [id, name, fallback] of skills) {
    const old = originals.get(fold(name));
    if (!old || typeof old !== 'object' || Array.isArray(old)) continue;
    sheet.skills[id] = { trained: old.checked === true, attribute: attributes.includes(old.attr) ? old.attr : fallback,
      modifier: integer(old.modificador ?? old.modifier), override: null };
  }
  const { totals } = lexohStats(sheet);
  for (const [id, name] of skills) {
    const saved = integer(originals.get(fold(name))?.val);
    if (sheet.skills[id] && saved !== null && saved !== totals[id]) sheet.skills[id].override = saved;
  }

  const ids = new Set();
  for (const [group, kind] of Object.entries(lists)) {
    for (const old of Array.isArray(raw[group]) ? raw[group] : []) {
      const name = text(old?.nome ?? old?.name ?? old).trim();
      if (!name) continue;
      let id = typeof old?.id === 'string' || Number.isSafeInteger(old?.id) ? String(old.id) : '';
      if (!id || ids.has(id)) {
        id = group + '-' + (sheet.entries.length + 1);
        while (ids.has(id)) id += '-';
      }
      ids.add(id);
      const uses = count(old?.remainingUses ?? old?.usosRestantes);
      const maximum = count(old?.maxUses ?? old?.usosMaximos);
      sheet.entries.push({
        id, kind, name, description: text(old?.desc ?? old?.descricao ?? old?.description),
        quantity: count(old?.quantity ?? old?.quantidade) || null, spaces: count(old?.spaces ?? old?.espacos),
        uses, maximum: uses !== null && maximum !== null && uses > maximum ? null : maximum,
      });
    }
  }
  return normalizeLexoh(sheet);
}
