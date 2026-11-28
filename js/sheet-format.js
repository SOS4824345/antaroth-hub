import { characters } from '../data/characters.js';

const characterIds = new Set(characters.map(({ id }) => id));
const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype']);
const encoder = new TextEncoder();
const maxDataBytes = 256 * 1024;
const maxBackupBytes = 2 * 1024 * 1024;
const maxDepth = 32;
const backupFormat = 'antaroth.sheet-backup';
const backupVersion = 1;

export const sheetSchemaVersion = 1;

export class SheetError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = 'SheetError';
    this.code = code;
  }
}

export function requireCharacter(characterId) {
  if (!characterIds.has(characterId)) {
    throw new SheetError('INVALID_CHARACTER', 'O identificador deste personagem não é reconhecido.');
  }
}

export function requireRevision(revision) {
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new SheetError('INVALID_REVISION', 'Abra a ficha novamente para obter a revisão atual.');
  }
}

function isObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function sortedJSON(value, depth) {
  if (depth > maxDepth) {
    throw new SheetError('INVALID_DATA', 'A ficha tem níveis de dados aninhados em excesso.');
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) {
    return value;
  }
  if (Array.isArray(value) && Object.keys(value).length === value.length) {
    return Array.from(value, (entry) => sortedJSON(entry, depth + 1));
  }
  if (isObject(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => {
      if (forbiddenKeys.has(key)) {
        throw new SheetError('INVALID_DATA', 'A ficha contém um nome de campo reservado.');
      }
      return [key, sortedJSON(value[key], depth + 1)];
    }));
  }
  throw new SheetError('INVALID_DATA', 'A ficha deve conter apenas valores compatíveis com JSON.');
}

function checkSize(text, limit, message) {
  if (text.length > limit || encoder.encode(text).byteLength > limit) {
    throw new SheetError('DATA_TOO_LARGE', message);
  }
}

export function normalizeSheetData(data) {
  if (!isObject(data)) {
    throw new SheetError('INVALID_DATA', 'Os dados da ficha devem formar um objeto JSON.');
  }
  const normalized = sortedJSON(data, 0);
  checkSize(JSON.stringify(normalized), maxDataBytes, 'Os dados da ficha excedem 256 KiB.');
  return normalized;
}

export function migrateLegacyRecord(record, characterId) {
  try {
    if (!isObject(record) || record.characterId !== characterId) throw new TypeError('Registro legado incompatível.');

    const { characterId: _id, schemaVersion, ...fields } = record;
    const dataOnly = Object.keys(fields).length === 1 && Object.hasOwn(fields, 'data');
    if (Object.hasOwn(record, 'schemaVersion') && (schemaVersion !== 0 || !dataOnly)) {
      throw new TypeError('Versão legada desconhecida.');
    }

    if (dataOnly && (schemaVersion === 0 || isObject(fields.data))) return normalizeSheetData(fields.data);
    return normalizeSheetData(fields);
  } catch (error) {
    throw new SheetError(
      'MIGRATION_FAILED',
      'Não foi possível atualizar esta ficha. O registro anterior permanece no navegador.',
      { cause: error },
    );
  }
}

export async function parseSheetBackup(characterId, source) {
  requireCharacter(characterId);
  const sizeMessage = 'O arquivo de backup excede 2 MiB.';
  let text = source;

  if (source instanceof Blob) {
    if (source.size > maxBackupBytes) throw new SheetError('DATA_TOO_LARGE', sizeMessage);
    try {
      // Decodificação estrita evita gravar texto alterado por caracteres substitutos.
      text = new TextDecoder('utf-8', { fatal: true }).decode(await source.arrayBuffer());
    } catch (error) {
      throw new SheetError('INVALID_BACKUP', 'Não foi possível ler o backup como JSON em UTF-8.', { cause: error });
    }
  }
  if (typeof text !== 'string') throw new SheetError('INVALID_BACKUP', 'Selecione um arquivo de backup JSON.');
  checkSize(text, maxBackupBytes, sizeMessage);

  let envelope;
  try {
    envelope = JSON.parse(text);
  } catch (error) {
    throw new SheetError('INVALID_BACKUP', 'O arquivo não contém JSON válido.', { cause: error });
  }

  if (!isObject(envelope) || envelope.format !== backupFormat) {
    throw new SheetError('INVALID_BACKUP', 'Este arquivo não é um backup de ficha de Antaroth.');
  }
  if (envelope.formatVersion !== backupVersion) {
    throw new SheetError('UNSUPPORTED_BACKUP', 'Esta versão do formato de backup não é compatível.');
  }
  if (envelope.characterId !== characterId) {
    throw new SheetError('CHARACTER_MISMATCH', 'Este backup pertence a outro personagem.');
  }
  if (envelope.schemaVersion !== sheetSchemaVersion) {
    throw new SheetError('UNSUPPORTED_SCHEMA', 'A versão dos dados desta ficha não é compatível.');
  }

  return { characterId, schemaVersion: sheetSchemaVersion, data: normalizeSheetData(envelope.data) };
}

export function serializeSheetSnapshot(record) {
  // A mesma representação poderá ser inserida em um bloco inerte de dados no HTML offline.
  return JSON.stringify({
    format: backupFormat,
    formatVersion: backupVersion,
    characterId: record.characterId,
    schemaVersion: record.schemaVersion,
    data: record.data,
  }).replaceAll('<', '\\u003c');
}
