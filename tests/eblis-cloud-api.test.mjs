import assert from 'node:assert/strict';
import test from 'node:test';
import { createEblisCloud, EBLIS_AUTH_IDENTIFIER } from '../js/eblis-cloud-api.js';
import { newSheet } from '../js/eblis-rules.js';

const account = '00000000-0000-4000-8000-000000000001';
const another = '00000000-0000-4000-8000-000000000002';
const config = { url: 'https://project.example.test', publishableKey: 'sb_publishable_OnlyFake' };
const sheet = { ...newSheet(), notes: 'Ficha fictícia' };
const at = '2026-11-29T12:00:00Z';

function token(id = account, access = 'access-one', lifetime = 3600) {
  return { user: { id, email: EBLIS_AUTH_IDENTIFIER }, access_token: access, refresh_token: access + '-refresh', expires_in: lifetime };
}

function row(revision, document = null) {
  return { character_id: 'eblis', owner_id: account, revision, document,
    schema_version: revision === 0 ? null : 1, updated_at: revision === 0 ? null : at };
}

function mock(t, handler) {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname, searchParams } = new URL(url);
    const { headers, method } = options;
    assert.equal(headers.apikey, config.publishableKey);
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    return handler(pathname, { headers, method, searchParams, signal: options.signal,
      body: options.body === undefined ? undefined : JSON.parse(options.body) });
  });
}

function sharedBrowser(t) {
  const values = new Map();
  const locks = new Map();
  const original = ['localStorage', 'navigator'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: {
    request(key, { signal }, callback) {
      const pending = (locks.get(key) ?? Promise.resolve()).then(() => {
        if (signal.aborted) throw new DOMException('Canceled', 'AbortError');
        return callback();
      });
      locks.set(key, pending.catch(() => {}));
      return pending;
    },
  } } });
  t.after(() => {
    for (const [name, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  return values;
}

test('Password login uses the internal identifier and distinguishes an intentional revision zero', async t => {
  let result = Response.json([row(0)]);
  mock(t, async (path, { body, headers, searchParams }) => {
    if (path === '/auth/v1/token') {
      assert.equal(searchParams.get('grant_type'), 'password');
      assert.deepEqual(body, { email: EBLIS_AUTH_IDENTIFIER, password: ' senha fictícia ' });
      return Response.json(token());
    }
    assert.equal(path, '/rest/v1/antaroth_sheets');
    assert.equal(headers.Authorization, 'Bearer access-one');
    return result;
  });
  const cloud = createEblisCloud(config);
  assert.equal(await cloud.login(' senha fictícia '), account);
  assert.deepEqual(await cloud.read(), { revision: 0, data: null, savedAt: null });
  result = Response.json([]);
  await assert.rejects(cloud.read(), { code: 'ACCESS_DENIED' });
  result = Response.json([{ ...row(0), document: {} }]);
  await assert.rejects(cloud.read(), { code: 'INVALID_RESPONSE' });
  result = Response.json([{ ...row(2, sheet), owner_id: another }]);
  await assert.rejects(cloud.read(), { code: 'ACCESS_DENIED' });
  result = Response.json([row(2, sheet)]);
  assert.deepEqual(await cloud.read(), { revision: 2, data: sheet, savedAt: at });
});

test('Concurrent requests share one refresh and a failed refresh leaves the device bound to the original account', async t => {
  let refreshes = 0;
  let reads = 0;
  mock(t, async (path, { body, headers, searchParams }) => {
    if (path === '/auth/v1/token' && searchParams.get('grant_type') === 'password') return Response.json(token());
    if (path === '/auth/v1/token') {
      ++refreshes;
      assert.equal(searchParams.get('grant_type'), 'refresh_token');
      if (refreshes === 1) {
        assert.deepEqual(body, { refresh_token: 'access-one-refresh' });
        return Response.json(token(account, 'access-two'));
      }
      assert.deepEqual(body, { refresh_token: 'access-two-refresh' });
      return Response.json({ error_code: 'refresh_token_not_found' }, { status: 400 });
    }
    reads++;
    if (headers.Authorization === 'Bearer access-one' || reads > 4) {
      return Response.json({ code: 'PGRST303' }, { status: 401 });
    }
    assert.equal(headers.Authorization, 'Bearer access-two');
    return Response.json([row(0)]);
  });
  const cloud = createEblisCloud(config);
  await cloud.login('senha fictícia');
  assert.equal(cloud.authenticated, true);
  assert.deepEqual((await Promise.all([cloud.read(account), cloud.read(account)])).map(value => value.revision), [0, 0]);
  assert.equal(refreshes, 1);
  await assert.rejects(cloud.read(account), { code: 'SESSION_EXPIRED' });
  assert.equal(refreshes, 2);
  assert.equal(cloud.accountId, account);
  assert.equal(cloud.authenticated, false);
  await assert.rejects(cloud.read(account), { code: 'SESSION_EXPIRED' });
  assert.equal(refreshes, 2);
});

test('An old operation cannot cross sign-out or be replayed with another account', async t => {
  let writeRelease;
  let writeStarted;
  const started = new Promise(resolve => { writeStarted = resolve; });
  mock(t, async (path, { body, headers, searchParams }) => {
    if (path === '/auth/v1/token') {
      return Response.json(body.password.startsWith('outra') ? token(another, 'access-two') : token());
    }
    if (path === '/auth/v1/logout') {
      assert.equal(headers.Authorization, 'Bearer access-one');
      assert.equal(searchParams.get('scope'), 'local');
      return new Response(null, { status: 204 });
    }
    assert.equal(path, '/rest/v1/rpc/antaroth_write_sheet');
    writeStarted();
    return new Promise(resolve => { writeRelease = resolve; });
  });
  const cloud = createEblisCloud(config);
  await cloud.login('senha fictícia');
  const operation = { id: account, expectedRevision: 1, data: sheet, reason: 'save' };
  const inFlight = cloud.write(operation, account);
  await started;
  const signedOut = cloud.signOut();
  assert.equal(cloud.accountId, null);
  await signedOut;
  await cloud.login('outra senha fictícia');
  writeRelease(Response.json({ status: 'saved', revision: 2, current_revision: 2, updated_at: at }));
  await assert.rejects(inFlight, { code: 'SESSION_CHANGED' });
  await assert.rejects(cloud.write(operation, account), { code: 'SESSION_CHANGED' });
  assert.equal(cloud.accountId, another);
});

test('RPC confirmations, history pagination and network failures preserve their semantics', async t => {
  let attempt = 0;
  mock(t, async (path, { body, searchParams }) => {
    if (path === '/auth/v1/token') return Response.json(token());
    if (path === '/rest/v1/antaroth_sheet_versions') {
      assert.equal(searchParams.get('character_id'), 'eq.eblis');
      assert.equal(searchParams.get('revision'), 'lt.2');
      return Response.json([{ revision: 1, schema_version: 1, document: sheet, created_at: at }]);
    }
    assert.equal(path, '/rest/v1/rpc/antaroth_write_sheet');
    assert.deepEqual(body, { p_character_id: 'eblis', p_expected_revision: 1,
      p_operation_id: account, p_schema_version: 1, p_document: sheet, p_reason: 'save' });
    attempt++;
    if (attempt === 1) throw new TypeError('Connection lost');
    if (attempt === 2) return Response.json({ status: 'replay', revision: 2, current_revision: 3, updated_at: at });
    if (attempt === 3) return Response.json({ status: 'conflict', current_revision: 3 });
    if (attempt === 4) return Response.json({ status: 'saved', revision: 3, current_revision: 3, updated_at: at });
    return Response.json({ code: '22023', message: 'EMPTY_SHEET_DOCUMENT' }, { status: 400 });
  });
  const cloud = createEblisCloud(config);
  await cloud.login('senha fictícia');
  const operation = { id: account, expectedRevision: 1, data: sheet, reason: 'save' };
  await assert.rejects(cloud.write(operation), { code: 'NETWORK' });
  assert.deepEqual(await cloud.write(operation), { status: 'replay', revision: 2, currentRevision: 3, savedAt: at });
  assert.deepEqual(await cloud.write(operation), { status: 'conflict', currentRevision: 3 });
  await assert.rejects(cloud.write(operation), { code: 'INVALID_RESPONSE' });
  await assert.rejects(cloud.write(operation), { code: 'EMPTY_SHEET_DOCUMENT', definitive: true });
  assert.deepEqual(await cloud.history(2), [{ revision: 1, data: sheet, savedAt: at }]);
});

test('A refresh response for a different account cannot replace the current session', async t => {
  mock(t, async (path, { searchParams }) => {
    if (path === '/auth/v1/token' && searchParams.get('grant_type') === 'password') return Response.json(token(account, 'access-one', 1));
    if (path === '/auth/v1/token') return Response.json(token(another, 'access-two'));
    assert.fail('a Data API request used a token for the wrong account');
  });
  const cloud = createEblisCloud(config);
  await cloud.login('senha fictícia');
  await assert.rejects(cloud.read(account), { code: 'SESSION_CHANGED' });
  assert.equal(cloud.accountId, account);
  await assert.rejects(cloud.read(account), { code: 'SESSION_EXPIRED' });
});

test('A pending password login cannot reopen a signed-out session', async t => {
  let completeVerification;
  mock(t, async path => {
    assert.equal(path, '/auth/v1/token');
    return new Promise(resolve => { completeVerification = resolve; });
  });
  const cloud = createEblisCloud(config);
  const verification = cloud.login('senha fictícia');
  await cloud.signOut();
  completeVerification(Response.json(token()));
  await assert.rejects(verification, { code: 'SESSION_CHANGED' });
  assert.equal(cloud.accountId, null);
  assert.equal(cloud.authenticated, false);
});

test('Sessions survive reload, refresh exclusively between tabs, and never store the password', async t => {
  const saved = sharedBrowser(t);
  let refreshes = 0;
  let network = false;
  mock(t, async (path, { headers, searchParams }) => {
    if (path === '/auth/v1/token') {
      if (searchParams.get('grant_type') === 'password') return Response.json(token(account, 'old', 1));
      if (!network) throw new TypeError('Offline');
      refreshes++;
      return Response.json(token(account, 'new'));
    }
    assert.equal(headers.Authorization, 'Bearer new');
    return Response.json([row(0)]);
  });
  const first = createEblisCloud(config);
  await first.login('a senha fictícia nunca deve ser armazenada');
  assert.equal(saved.size, 1);
  assert.ok([...saved.values()].every(value => !value.includes('senha fictícia')));
  const reopened = createEblisCloud(config);
  assert.equal(reopened.authenticated, true);
  await assert.rejects(reopened.read(), { code: 'NETWORK' });
  assert.equal(reopened.authenticated, true);
  assert.equal(createEblisCloud({ ...config, url: 'https://another.example.test' }).authenticated, false);
  network = true;
  await Promise.all([first.read(), reopened.read()]);
  assert.equal(refreshes, 1);
  assert.equal(createEblisCloud(config).authenticated, true);
});

test('Logout in a second tab invalidates a refresh response before it can restore the session', async t => {
  sharedBrowser(t);
  let refreshStarted;
  let completeRefresh;
  const started = new Promise(resolve => { refreshStarted = resolve; });
  mock(t, async (path, { searchParams }) => {
    if (path === '/auth/v1/logout') return new Response(null, { status: 204 });
    if (searchParams.get('grant_type') === 'password') return Response.json(token(account, 'old', 1));
    assert.equal(path, '/auth/v1/token');
    refreshStarted();
    return new Promise(resolve => { completeRefresh = resolve; });
  });
  const first = createEblisCloud(config);
  await first.login('senha fictícia');
  const second = createEblisCloud(config);
  const read = first.read();
  await started;
  await second.signOut();
  completeRefresh(Response.json(token(account, 'new')));
  await assert.rejects(read, { code: 'SESSION_CHANGED' });
  assert.equal(createEblisCloud(config).authenticated, false);
});

test('Configuration rejects privileged keys and remote HTTP URLs', () => {
  assert.throws(() => createEblisCloud({ ...config, publishableKey: 'sb_secret_example' }));
  assert.throws(() => createEblisCloud({ ...config, url: 'http://project.example.test' }));
  assert.throws(() => createEblisCloud({ ...config, authURL: 'https://elsewhere.example.test' }));
  assert.throws(() => createEblisCloud({ ...config, url: 'http://localhost:54321',
    publishableKey: 'a.' + btoa('{"role":"service_role"}') + '.b' }));
});
