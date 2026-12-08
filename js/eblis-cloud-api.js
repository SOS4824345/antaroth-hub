import { normalizeEblis } from './eblis-import.js';
import { normalizeSheetData, sheetSchemaVersion } from './sheet-format.js';
import { requestResult, runTransaction } from './storage.js';

export const EBLIS_AUTH_IDENTIFIER = 'eblis@antaroth.invalid';
const pageSize = 30;
const refreshMarginMs = 15_000;
const requestTimeoutMs = 15_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reasons = new Set(['save', 'migrate', 'import', 'restore', 'resolve']);
const documentObjects = ['identification', 'resources', 'attributes', 'vigorByLevel',
  'skills', 'overrides', 'dogmas', 'death', 'rites'];
const rpcMessages = new Map([
  ['EMPTY_SHEET_DOCUMENT', 'A nuvem recusou a ficha sem conteúdo. A cópia local foi preservada.'],
  ['INVALID_SHEET_DOCUMENT', 'A nuvem recusou o formato dos dados. A cópia local foi preservada.'],
  ['UNSUPPORTED_SHEET_SCHEMA', 'A nuvem ainda não aceita esta versão da ficha.'],
  ['OPERATION_ID_REUSED', 'O servidor encontrou um envio com o mesmo identificador e outros dados.'],
  ['REVISION_LIMIT_REACHED', 'A ficha atingiu o limite de revisões na nuvem.'],
]);

class CloudError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function invalidResponse() {
  return new CloudError('INVALID_RESPONSE', 'A nuvem retornou uma resposta inválida. A cópia local foi preservada.');
}

function expired() {
  return new CloudError('SESSION_EXPIRED', 'Entre novamente com a senha. Os dados já salvos continuam neste dispositivo.');
}

function accessDenied() {
  return new CloudError('ACCESS_DENIED', 'A conta conectada não está autorizada a sincronizar esta ficha.');
}

function changed() {
  return new CloudError('SESSION_CHANGED', 'A conta mudou durante a operação. Os dados locais foram preservados.');
}

function address(value) {
  const url = new URL(value);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) {
    throw new Error('A URL de sincronização precisa usar HTTPS. HTTP é aceito só em testes locais.');
  }
  return { url: url.href.replace(/\/$/, ''), loopback };
}

function allowedKey(key, loopback) {
  if (typeof key !== 'string') return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  // O gateway de teste local pode usar uma chave legada com o papel anon.
  if (!loopback) return false;
  const segments = key.split('.');
  if (segments.length !== 3) return false;
  try {
    const claims = JSON.parse(atob(segments[1].replace(/-/g, '+').replace(/_/g, '/')));
    return claims.role === 'anon';
  } catch {
    return false;
  }
}

function authSession(body, identifier) {
  const userId = body?.user?.id;
  const email = body?.user?.email;
  const ttl = body?.expires_in;
  if (typeof userId !== 'string' || !uuid.test(userId) || body.user.is_anonymous === true ||
      typeof email !== 'string' || email.toLowerCase() !== identifier ||
      typeof body.access_token !== 'string' || !body.access_token ||
      typeof body.refresh_token !== 'string' || !body.refresh_token ||
      !Number.isFinite(ttl) || ttl <= 0) throw invalidResponse();
  return {
    userId, access: body.access_token, refresh: body.refresh_token,
    expiresAt: Date.now() + ttl * 1000,
  };
}

const signedOut = { generation: null, accountId: null, session: null };

function storedSession(raw) {
  if (raw === null) return signedOut;
  try {
    const record = JSON.parse(raw);
    if (typeof record?.generation !== 'string' || !uuid.test(record.generation) ||
        (record.accountId !== null && (typeof record.accountId !== 'string' || !uuid.test(record.accountId)))) {
      return signedOut;
    }
    if (record.session === null) return record;
    const { userId, access, refresh, expiresAt } = record.session;
    if (userId !== record.accountId || !uuid.test(userId) || typeof access !== 'string' || !access ||
        typeof refresh !== 'string' || !refresh || !Number.isFinite(expiresAt)) return signedOut;
    return record;
  } catch {
    return signedOut;
  }
}

function authStorage() {
  try {
    const storage = globalThis.localStorage;
    return typeof storage?.getItem === 'function' ? storage : null;
  } catch {
    return null;
  }
}

function browserLease(key, token, release = false) {
  return runTransaction('preferences', 'readwrite', async transaction => {
    const store = transaction.objectStore('preferences');
    const current = await requestResult(store.get(key));
    if (release) {
      if (current?.token === token) await requestResult(store.delete(key));
      return true;
    }
    if (current?.until > Date.now()) return false;
    await requestResult(store.put({ token, until: Date.now() + requestTimeoutMs * 2 }, key));
    return true;
  });
}

async function serializeRefresh(key, signal, operation, shared) {
  if (globalThis.navigator?.locks?.request) {
    return navigator.locks.request(key, { signal }, operation);
  }
  if (!shared) return operation();
  const token = crypto.randomUUID();
  const deadline = Date.now() + requestTimeoutMs * 2;
  while (!signal.aborted && Date.now() < deadline) {
    // A transação do IndexedDB torna a reserva indivisível entre abas.
    const reserved = await browserLease(key, token);
    if (reserved) {
      try {
        if (signal.aborted) throw changed();
        return await operation();
      } finally {
        await browserLease(key, token, true).catch(() => {});
      }
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (signal.aborted) throw changed();
  throw new CloudError('NETWORK', 'A renovação da sessão aguarda outra aba. Tente novamente em instantes.');
}

function httpError(response, data) {
  if (response.status === 401) return new CloudError('HTTP_UNAUTHORIZED', 'A sessão não foi aceita.', 401);
  if (response.status === 403 || data?.code === '42501') return accessDenied();
  if (response.status === 429 || response.status >= 500 || response.status === 408) {
    return new CloudError('NETWORK', 'O serviço está indisponível no momento. Tente novamente.', response.status);
  }
  const rpcMessage = rpcMessages.get(data?.message);
  return rpcMessage
    ? new CloudError(data.message, rpcMessage, response.status)
    : new CloudError('REQUEST_REJECTED', 'A nuvem recusou a solicitação.', response.status);
}

function snapshot(row, allowEmpty, validateDocument) {
  if (!Number.isSafeInteger(row?.revision) || row.revision < 0) throw invalidResponse();
  const savedAt = allowEmpty ? row.updated_at : row.created_at;
  if (row.revision === 0 && allowEmpty &&
      row.document === null && row.schema_version === null && savedAt === null) {
    return { revision: 0, data: null, savedAt: null };
  }
  if (row.revision === 0 || row.schema_version !== sheetSchemaVersion ||
      typeof savedAt !== 'string' || !Number.isFinite(Date.parse(savedAt)) ||
      row.document === null) throw invalidResponse();
  try {
    const data = normalizeSheetData(row.document);
    validateDocument(data);
    return { revision: row.revision, data, savedAt };
  } catch {
    throw invalidResponse();
  }
}

function confirmation(result, expectedRevision) {
  const active = result?.current_revision;
  if (!Number.isSafeInteger(active) || active < 0) throw invalidResponse();
  if (result.status === 'conflict') return { status: 'conflict', currentRevision: active };
  if (!['saved', 'replay'].includes(result.status) || !Number.isSafeInteger(result.revision) ||
      result.revision !== expectedRevision + 1 || result.revision > active ||
      (result.status === 'saved' && active !== result.revision) ||
      typeof result.updated_at !== 'string' || !Number.isFinite(Date.parse(result.updated_at))) {
    throw invalidResponse();
  }
  return { status: result.status, revision: result.revision, currentRevision: active, savedAt: result.updated_at };
}

function validateEblisDocument(data) {
  if (data.eblisVersion !== 1 ||
      documentObjects.some(key => !data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) ||
      !Array.isArray(data.entries) || typeof data.notes !== 'string' || typeof data.conditions !== 'string') {
    throw invalidResponse();
  }
  normalizeEblis(data);
}

export function createEblisCloud(config) {
  return createCharacterCloud(config, {
    characterId: 'eblis', identifier: EBLIS_AUTH_IDENTIFIER, validateDocument: validateEblisDocument,
    passwordPrompt: 'Informe a senha de Eblis.',
  });
}

export function createCharacterCloud(config, {
  characterId, identifier, validateDocument, passwordPrompt = 'Informe a senha da personagem.',
}) {
  const project = address(config.url);
  const auth = config.authURL ? address(config.authURL) : { url: project.url + '/auth/v1', loopback: project.loopback };
  const data = config.dataURL ? address(config.dataURL) : { url: project.url + '/rest/v1', loopback: project.loopback };
  const local = project.loopback && auth.loopback && data.loopback;
  if ((!local && (config.authURL || config.dataURL)) || !allowedKey(config.publishableKey, local)) {
    throw new Error('Use somente a chave publicável do projeto e armazene as credenciais do jogador na sessão.');
  }

  const storageKey = 'antaroth:' + characterId + ':auth:' + project.url;
  let storage = authStorage();
  const listeners = new Set();
  let state = signedOut;
  let refresh = null;
  let loginScope = null;
  let lifecycle = new AbortController();

  function setState(next) {
    const changedScope = state.generation !== next.generation;
    const notify = changedScope || state.accountId !== next.accountId || Boolean(state.session) !== Boolean(next.session);
    if (changedScope) restart();
    state = next;
    if (notify) queueMicrotask(() => {
      if (state.generation !== next.generation) return;
      for (const listener of listeners) listener({ accountId: next.accountId, authenticated: Boolean(next.session) });
    });
  }

  function synchronize() {
    if (!storage) return;
    let stored;
    try {
      stored = storedSession(storage.getItem(storageKey));
    } catch {
      storage = null;
      return;
    }
    setState(stored);
  }

  function persist(next) {
    try {
      storage?.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Se a cota impedir substituir a sessão, remova a antiga em vez
      // de deixar suas credenciais reaparecerem no próximo carregamento.
      try { storage?.removeItem(storageKey); } catch { /* Sessão disponível só na memória desta aba. */ }
      storage = null;
    }
    setState(next);
  }

  synchronize();
  globalThis.addEventListener?.('storage', event => {
    if (event.key === storageKey || event.key === null) synchronize();
  });

  async function request(url, { body, token, signal, method = body === undefined ? 'GET' : 'POST', noResult = false } = {}) {
    const headers = { apikey: config.publishableKey, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const cancellation = new AbortController();
    const abort = () => cancellation.abort();
    if (signal?.aborted) throw changed();
    signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, requestTimeoutMs);
    try {
      let response;
      let result;
      try {
        response = await fetch(url, {
          method, headers, body: body === undefined ? undefined : JSON.stringify(body),
          signal: cancellation.signal, credentials: 'omit', cache: 'no-store',
          redirect: 'error', referrerPolicy: 'no-referrer',
        });
        if (!noResult || !response.ok) result = await response.json().catch(() => undefined);
      } catch {
        if (signal?.aborted) throw changed();
        throw new CloudError('NETWORK', 'Sem conexão com a nuvem. Tente novamente quando a rede voltar.');
      }
      if (signal?.aborted) throw changed();
      if (cancellation.signal.aborted) throw new CloudError('NETWORK', 'A conexão com a nuvem demorou a responder.');
      if (!response.ok) throw httpError(response, result);
      if (!noResult && result === undefined) throw invalidResponse();
      return result;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  function restart() {
    lifecycle.abort();
    lifecycle = new AbortController();
    refresh = null;
    return lifecycle;
  }

  function checkAccount(expected, scope) {
    synchronize();
    if (scope.signal.aborted || scope !== lifecycle || scope === loginScope || expected !== state.accountId) throw changed();
    if (!state.session || !state.accountId) throw expired();
  }

  function clearSession(accountId) {
    persist({ generation: crypto.randomUUID(), accountId, session: null });
  }

  async function getSession(expected, scope, staleAccess) {
    checkAccount(expected, scope);
    if (refresh) return refresh;
    const usable = () => staleAccess
      ? state.session.access !== staleAccess
      : state.session.expiresAt - Date.now() > refreshMarginMs;
    if (usable()) return state.session;
    const task = serializeRefresh(storageKey, scope.signal, async () => {
      checkAccount(expected, scope);
      if (usable()) return state.session;
      const original = state.session;
      try {
        const next = authSession(await request(auth.url + '/token?grant_type=refresh_token', {
          body: { refresh_token: original.refresh }, signal: scope.signal,
        }), identifier);
        checkAccount(expected, scope);
        if (state.session.access !== original.access) return state.session;
        if (next.userId !== original.userId) {
          clearSession(expected);
          throw changed();
        }
        persist({ ...state, session: next });
        return next;
      } catch (error) {
        synchronize();
        if (scope !== lifecycle) throw changed();
        if (error.status === 401 || error.status === 400 || error.code === 'ACCESS_DENIED') {
          if (state.session?.access !== original.access) return state.session;
          clearSession(expected);
          throw expired();
        }
        throw error;
      }
    }, Boolean(storage)).catch(error => {
      if (error.name === 'AbortError') throw changed();
      throw error;
    });
    refresh = task;
    try {
      return await task;
    } finally {
      if (refresh === task) refresh = null;
    }
  }

  async function authorized(path, expected, options, signal) {
    synchronize();
    const scope = lifecycle;
    const first = await getSession(expected, scope);
    const run = async current => {
      checkAccount(expected, scope);
      if (signal?.aborted) throw changed();
      const cancellation = signal && typeof AbortSignal.any === 'function' ? AbortSignal.any([scope.signal, signal]) : scope.signal;
      const result = await request(data.url + path, { ...options, token: current.access, signal: cancellation });
      if (signal?.aborted) throw changed();
      checkAccount(expected, scope);
      return result;
    };
    try {
      return await run(first);
    } catch (error) {
      if (error.status !== 401) throw error;
      const current = await getSession(expected, scope, first.access);
      try {
        return await run(current);
      } catch (retryError) {
        if (retryError.status !== 401) throw retryError;
        checkAccount(expected, scope);
        if (state.session.access === current.access) clearSession(expected);
        throw expired();
      }
    }
  }

  return {
    project: project.url,
    get accountId() { return state.accountId; },
    get authenticated() { return state.session !== null; },
    onSessionChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async login(password) {
      if (typeof password !== 'string' || !password) {
        throw new CloudError('INVALID_PASSWORD', passwordPrompt);
      }
      synchronize();
      const scope = restart();
      loginScope = scope;
      try {
        const next = authSession(await request(auth.url + '/token?grant_type=password', {
          body: { email: identifier, password }, signal: scope.signal,
        }), identifier);
        synchronize();
        if (scope !== lifecycle) throw changed();
        persist({ generation: crypto.randomUUID(), accountId: next.userId, session: next });
        return next.userId;
      } catch (error) {
        if (['NETWORK', 'SESSION_CHANGED', 'INVALID_RESPONSE'].includes(error.code)) throw error;
        throw new CloudError('INVALID_PASSWORD', 'Não foi possível entrar com esta senha.');
      } finally {
        if (loginScope === scope) loginScope = null;
      }
    },

    async signOut() {
      synchronize();
      const token = state.session?.access;
      clearSession(null);
      if (!token) return;
      try {
        await request(auth.url + '/logout?scope=local', { method: 'POST', token, noResult: true });
      } catch {
        throw new CloudError('REVOCATION_UNCONFIRMED', 'A sessão foi encerrada neste dispositivo. Não foi possível confirmar o encerramento no servidor.');
      }
    },

    messages(expected = state.accountId, signal) {
      return authorized('/rpc/antaroth_comms_inbox', expected, { body: { p_character_id: characterId } }, signal);
    },

    confirmMessage(messageId, expected = state.accountId, signal) {
      if (!uuid.test(messageId)) throw invalidResponse();
      return authorized('/rpc/antaroth_comms_read', expected, { body: { p_character_id: characterId, p_id: messageId } }, signal);
    },

    async read(expected = state.accountId) {
      const rows = await authorized('/antaroth_sheets?character_id=eq.' + characterId +
        '&select=character_id,owner_id,revision,schema_version,document,updated_at', expected);
      if (!Array.isArray(rows) || rows.length > 1) throw invalidResponse();
      if (rows.length === 0 || rows[0]?.owner_id !== expected) throw accessDenied();
      if (rows[0].character_id !== characterId) throw invalidResponse();
      return snapshot(rows[0], true, validateDocument);
    },

    async write(operation, expected = state.accountId) {
      if (!uuid.test(operation.id) || !Number.isSafeInteger(operation.expectedRevision) ||
          operation.expectedRevision < 0 || !reasons.has(operation.reason)) {
        throw new CloudError('INVALID_OPERATION', 'O envio local está incompleto. Exporte a ficha antes de tentar novamente.');
      }
      try {
        const result = await authorized('/rpc/antaroth_write_sheet', expected, { body: {
          p_character_id: characterId,
          p_expected_revision: operation.expectedRevision,
          p_operation_id: operation.id,
          p_schema_version: sheetSchemaVersion,
          p_document: operation.data,
          p_reason: operation.reason,
        } });
        return confirmation(result, operation.expectedRevision);
      } catch (error) {
        if (error.status >= 400 && error.status < 500 && error.code !== 'NETWORK') {
          error.definitive = true;
        }
        throw error;
      }
    },

    async history(beforeRevision, expected = state.accountId) {
      if (beforeRevision != null && (!Number.isSafeInteger(beforeRevision) || beforeRevision < 1)) {
        throw new CloudError('INVALID_OPERATION', 'A revisão solicitada é inválida.');
      }
      const before = beforeRevision == null ? '' : '&revision=lt.' + beforeRevision;
      const rows = await authorized('/antaroth_sheet_versions?character_id=eq.' + characterId +
        '&select=revision,schema_version,document,created_at&order=revision.desc&limit=' + pageSize + before, expected);
      if (!Array.isArray(rows) || rows.length > pageSize) throw invalidResponse();
      return rows.map(row => snapshot(row, false, validateDocument));
    },
  };
}
