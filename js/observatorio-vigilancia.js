import { characters } from '../data/characters.js';
import { createSeal } from './observatorio-selo.js';
import { observerConfig } from '../observatorio/camara/config.js';
import { createEsotericField } from '../observatorio/camara/campo.js';
import { createWatchApi } from './observatorio-api.js';
import { mountWatchComms } from './observatorio-comms.js';
import { projectWatchSheet, renderWatchSheet } from './observatorio-sheet-view.js';

const visibleIds = new Set(['eblis', 'nyara', 'lexoh', 'luccis']);
const roster = new Map(characters.map(character => [
  character.id, character.id === 'nyara' ? { ...character, theme: 'jade' } : character,
]));
const chamberUrl = new URL('../observatorio/camara/index.html', import.meta.url);
const clock = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
const sameAccess = status => [400, 401, 403].includes(status);

function rowsOf(payload) {
  if (!Array.isArray(payload) || payload.length > visibleIds.size) throw new Error('Resposta inválida.');
  const result = new Map();
  for (const row of payload) {
    const { character_id: id, document, schema_version: version, revision, updated_at: updatedAt } = row;
    if (!visibleIds.has(id) || result.has(id) || !Number.isSafeInteger(revision) || revision < 0 ||
        (revision === 0 && document !== null) || (revision > 0 && (document === null || !Number.isFinite(Date.parse(updatedAt))))) {
      throw new Error('Resposta inválida.');
    }
    try {
      const sheet = revision > 0 && version === 1 ? projectWatchSheet(roster.get(id), document) : null;
      result.set(id, { sheet, revision, updatedAt, unsupported: revision > 0 && !sheet });
    } catch {
      result.set(id, { sheet: null, revision, updatedAt, unsupported: true });
    }
  }
  return result;
}

function loadStyles() {
  return Promise.all([
    new URL('./esferas.css', chamberUrl),
    new URL('./style.css', chamberUrl),
    new URL('../css/observatorio-sheet-view.css', import.meta.url),
    ...(observerConfig.communications === true ? [new URL('../css/observatorio-comms.css', import.meta.url)] : []),
  ].map(file => new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = file.href;
    link.onload = resolve;
    link.onerror = reject;
    document.head.append(link);
  })));
}

export async function prepareWatch(host, lockEntrance) {
  if (!observerConfig) return null;
  const api = createWatchApi(observerConfig);
  const [template] = await Promise.all([
    fetch(chamberUrl, { credentials: 'same-origin', redirect: 'error' }),
    loadStyles(),
  ]);
  if (!template.ok) throw new Error('Câmara indisponível.');
  const parsed = new DOMParser().parseFromString(await template.text(), 'text/html');
  const view = parsed.querySelector('#watch-chamber');
  if (!view) throw new Error('Câmara indisponível.');
  view.hidden = false;
  host.replaceChildren(view);

  const find = id => host.querySelector('#' + id);
  const space = find('reef-water');
  const canvas = find('reef-flow');
  if (observerConfig.luccis === true) {
    const dormant = space.querySelector('[data-character="luccis"]');
    const node = parsed.createElement('button');
    node.type = 'button';
    node.dataset.observe = 'luccis';
    node.dataset.theme = dormant.dataset.theme;
    node.className = 'reef-organism reef-organism--luccis';
    const globe = parsed.createElement('span');
    globe.className = 'reef-globe';
    globe.setAttribute('aria-hidden', 'true');
    const label = parsed.createElement('span');
    label.className = 'reef-organism-name';
    label.textContent = 'Luccis';
    node.append(globe, label);
    dormant.parentElement.before(node);
    dormant.remove();
  }
  const nodes = Array.from(space.querySelectorAll('[data-observe], [data-character]'));
  for (const node of nodes) node.firstElementChild.append(createSeal(roster.get(node.dataset.observe || node.dataset.character)));
  // Opened only after the server confirms the dedicated read permission.
  let paint;
  const status = find('watch-status');
  const updated = find('watch-updated');
  const openSheet = host.querySelector('[data-open-sheet]');
  const dialog = document.createElement('dialog');
  dialog.className = 'watch-sheet-dialog';
  dialog.setAttribute('aria-label', 'Consulta somente leitura');
  const dismiss = document.createElement('form');
  dismiss.method = 'dialog';
  const close = document.createElement('button');
  close.textContent = 'Fechar ficha';
  dismiss.append(close);
  const content = document.createElement('div');
  dialog.append(dismiss, content);
  host.append(dialog);

  let active = 'eblis';
  let session;
  let scope;
  let poll;
  let expiration;
  let reading = false;
  let renewal;
  let rows = new Map();
  let stale = false;
  let initial = true;
  let shownRevision = null;
  const comms = observerConfig.communications === true
    ? mountWatchComms(host, { request: communicate, selected: () => active, roster })
    : null;

  function showSelection() {
    const character = roster.get(active);
    for (const node of nodes) if (node.dataset.observe) node.setAttribute('aria-pressed', String(node.dataset.observe === active));
    find('reef-name').textContent = character.name;
    find('reef-class').textContent = character.className ?? 'Classe a confirmar';
    find('reef-miniseal').replaceChildren(createSeal(character));
  }

  function render() {
    const current = rows.get(active);
    const sheet = current?.sheet;
    for (const [field, value] of [
      ['life', sheet?.life], ['corruption', sheet?.corruption], ['defense', sheet?.defense], ['condition', sheet?.condition],
      ['life-max', sheet?.lifeMax != null ? ' / ' + sheet.lifeMax : ''],
      ['corruption-max', sheet?.corruptionMax != null ? ' / ' + sheet.corruptionMax : ''],
    ]) {
      find('reef-' + field).textContent = value ?? '—';
    }
    openSheet.disabled = !sheet;
    updated.hidden = !sheet;
    updated.removeAttribute('datetime');
    updated.textContent = '';
    if (sheet) {
      updated.dateTime = current.updatedAt;
      updated.textContent = 'Última sincronização: ' + clock.format(new Date(current.updatedAt));
    }

    status.textContent = stale
      ? sheet ? 'Falha de conexão. Últimos dados disponíveis.' : 'Falha de conexão. Ficha indisponível.'
      : sheet ? 'Dados atualizados.'
        : current?.unsupported ? 'Formato da ficha indisponível para consulta.'
          : current ? 'Ficha ainda sem dados sincronizados.' : 'Ficha indisponível para esta conta.';

    if (!sheet) {
      if (dialog.open) dialog.close();
      content.replaceChildren();
      shownRevision = null;
    } else if (dialog.open && shownRevision !== current.revision) {
      renderWatchSheet(content, roster.get(active), sheet);
      shownRevision = current.revision;
    }
  }

  function setSession(data) {
    session = data;
    clearTimeout(expiration);
    expiration = setTimeout(() => {
      if (session === data) lock('A sessão expirou. Informe sua senha novamente.');
    }, Math.max(0, data.expiresAt - Date.now()));
  }

  function clear() {
    const previous = session;
    scope?.abort();
    scope = null;
    session = null;
    renewal = null;
    comms?.clear();
    rows.clear();
    stale = false;
    reading = false;
    active = 'eblis';
    clearInterval(poll);
    clearTimeout(expiration);
    if (dialog.open) dialog.close();
    render();
    host.hidden = true;
    return previous;
  }

  function lock(message, revoke = false, keepalive = false) {
    const previous = clear();
    lockEntrance(message);
    if (revoke && previous) {
      api.logout(previous, keepalive).catch(() => {
        if (!keepalive && !scope) lockEntrance('Sessão encerrada neste navegador. A revogação no servidor não pôde ser confirmada.');
      });
    }
  }

  async function getLiveSession(operation) {
    if (scope !== operation || !session || Date.now() >= session.expiresAt) {
      throw Object.assign(new Error('Sessão indisponível.'), { status: 401 });
    }
    if (session.expiresAt - Date.now() < 30000) {
      const task = renewal ??= api.refresh(session, operation.signal);
      try {
        const renewed = await task;
        if (scope === operation && session !== renewed) setSession(renewed);
      } finally {
        if (renewal === task) renewal = null;
      }
    }
    if (scope !== operation) throw new Error('Operação interrompida.');
    return session;
  }

  async function communicate(action, payload) {
    const operation = scope;
    try {
      const current = await getLiveSession(operation);
      const result = await api.comms(action, payload, current, operation.signal);
      if (scope !== operation) throw new Error('Operação interrompida.');
      return result;
    } catch (error) {
      if (scope === operation && [401, 403].includes(error.status) && error.code !== 'COMMS_RECIPIENT_UNAVAILABLE') {
        lock('A sessão ou a autorização expirou. Informe sua senha novamente.', true);
      }
      throw error;
    }
  }

  async function update() {
    if (!session || reading || document.hidden) return;
    const operation = scope;
    if (Date.now() >= session.expiresAt) {
      lock('A sessão expirou. Informe sua senha novamente.');
      return;
    }
    reading = true;
    try {
      const current = await getLiveSession(operation);
      const next = rowsOf(await api.read(current, operation.signal));
      if (scope !== operation) return;
      rows = next;
      stale = false;
      render();
    } catch (error) {
      if (scope !== operation) return;
      if (sameAccess(error.status)) lock('A sessão ou a autorização expirou. Informe sua senha novamente.', true);
      else {
        stale = true;
        render();
      }
    } finally {
      if (scope === operation) reading = false;
    }
  }

  for (const node of nodes.filter(node => node.dataset.observe)) node.addEventListener('click', () => {
    active = node.dataset.observe;
    showSelection();
    render();
    paint?.(roster.get(active), false);
  });
  openSheet.addEventListener('click', () => {
    if (!session || Date.now() >= session.expiresAt || !rows.get(active)?.sheet) return;
    renderWatchSheet(content, roster.get(active), rows.get(active).sheet);
    shownRevision = rows.get(active).revision;
    dialog.showModal();
    close.focus();
  });
  dialog.addEventListener('close', () => {
    content.replaceChildren();
    shownRevision = null;
    if (!host.hidden && !openSheet.disabled && document.activeElement === document.body) openSheet.focus({ preventScroll: true });
  });
  find('watch-signout').addEventListener('click', () => lock('Sessão encerrada.', true));
  window.addEventListener('online', update);
  window.addEventListener('focus', update);
  document.addEventListener('visibilitychange', update);
  window.addEventListener('offline', () => {
    if (!session) return;
    stale = true;
    render();
  });
  window.addEventListener('pagehide', () => { if (scope) lock('', true, true); });
  render();

  return {
    async authenticate(password) {
      if (scope) return;
      const operation = new AbortController();
      scope = operation;
      let pending;
      try {
        pending = await api.login(password, operation.signal);
        const authorized = rowsOf(await api.read(pending, operation.signal));
        if (scope !== operation) throw new Error('Operação interrompida.');
        rows = authorized;
        setSession(pending);
        return true;
      } catch (error) {
        if (scope === operation) clear();
        if (pending) api.logout(pending).catch(() => {});
        throw error;
      }
    },
    open() {
      if (!session || Date.now() >= session.expiresAt) return;
      host.hidden = false;
      showSelection();
      render();
      paint ??= createEsotericField(canvas, space, nodes);
      paint(roster.get(active), initial);
      initial = false;
      poll = setInterval(update, 16000);
      find('watch-chamber').querySelector('h1')?.focus({ preventScroll: true });
    },
    close() { if (scope) lock('', true); },
  };
}
