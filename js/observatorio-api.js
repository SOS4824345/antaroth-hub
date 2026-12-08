export const OBSERVER_IDENTIFIER = 'alice@antaroth.invalid';

export class WatchError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createWatchApi({ url, publishableKey }, fetcher = fetch) {
  const server = new URL(url);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(server.hostname);
  if (server.username || server.password || server.search || server.hash ||
      (!loopback && server.protocol !== 'https:') || !['http:', 'https:'].includes(server.protocol)) {
    throw new Error('Endereço de acesso inválido.');
  }
  let publicKey = typeof publishableKey === 'string' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey);
  if (!publicKey && loopback) {
    try {
      const token = publishableKey.split('.');
      publicKey = token.length === 3 && JSON.parse(atob(token[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon';
    } catch { /* Configuração local inválida. */ }
  }
  if (!publicKey) throw new Error('A chave precisa ser pública.');
  const endpoint = server.href.replace(/\/$/, '');

  async function post(path, body, session, signal, keepalive = false) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timeout = setTimeout(abort, 10000);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    try {
      const headers = { apikey: publishableKey, 'Content-Type': 'application/json' };
      if (session) headers.Authorization = 'Bearer ' + session.access;
      const response = await fetcher(endpoint + path, {
        method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal,
        cache: 'no-store', credentials: 'omit', redirect: 'error', keepalive,
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        const expected = ['COMMS_AUDIENCE_CHANGED', 'COMMS_RECIPIENT_UNAVAILABLE'];
        const code = expected.includes(error?.message) ? error.message : undefined;
        throw new WatchError(response.status, 'O servidor recusou a operação.', code);
      }
      if (response.status !== 204) return await response.json();
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  function sessionOf(data, previous) {
    const user = data?.user;
    if (user?.email?.toLowerCase() !== OBSERVER_IDENTIFIER || typeof user.id !== 'string' ||
        (previous && user.id !== previous.user) || user.is_anonymous ||
        typeof data.access_token !== 'string' || !data.access_token ||
        typeof data.refresh_token !== 'string' || !data.refresh_token ||
        !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
      throw new WatchError(401, 'Sessão inválida.');
    }
    return { user: user.id, access: data.access_token, refresh: data.refresh_token, expiresAt: Date.now() + data.expires_in * 1000 };
  }

  return {
    async login(password, signal) {
      return sessionOf(await post('/auth/v1/token?grant_type=password', { email: OBSERVER_IDENTIFIER, password }, null, signal));
    },
    async refresh(session, signal) {
      return sessionOf(await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh }, null, signal), session);
    },
    read(session, signal) {
      return post('/rest/v1/rpc/antaroth_observe_sheets', {}, session, signal);
    },
    comms(operation, body, session, signal) {
      const endpoints = {
        audience: 'antaroth_comms_audience', history: 'antaroth_comms_history',
        send: 'antaroth_comms_send', pin: 'antaroth_comms_pin',
      };
      if (!Object.hasOwn(endpoints, operation)) throw new Error('Operação desconhecida.');
      return post('/rest/v1/rpc/' + endpoints[operation], body, session, signal);
    },
    logout(session, keepalive = false) {
      return post('/auth/v1/logout?scope=local', {}, session, undefined, keepalive);
    },
  };
}
