const pollMilliseconds = 8000;
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const kinds = new Set(['general', 'individual', 'reminder']);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function messageRows(rows) {
  if (!Array.isArray(rows)) throw new TypeError('Resposta de mensagens inválida.');
  const result = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !kinds.has(row.kind) || typeof row.body !== 'string' ||
        typeof row.pinned !== 'boolean' || !Number.isFinite(Date.parse(row.created_at)) ||
        (row.recipient !== null && typeof row.recipient !== 'string') ||
        (row.read_at !== null && !Number.isFinite(Date.parse(row.read_at)))) {
      throw new TypeError('Resposta de mensagens inválida.');
    }
    result.set(row.id, row);
  }
  return result;
}

export function mountCharacterComms(cloud) {
  const mast = document.querySelector('.mast-inner, .masthead');
  if (!mast || mast.querySelector('.inbox-trigger')) return;
  const style = element('link');
  style.rel = 'stylesheet';
  style.href = new URL('../css/comms.css', import.meta.url).href;
  document.head.append(style);

  const trigger = element('button', 'inbox-trigger');
  trigger.type = 'button';
  trigger.hidden = true;
  trigger.dataset.testid = 'inbox-trigger';
  trigger.setAttribute('aria-label', 'Mensagens');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-describedby', 'inbox-count-description');
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const outline = document.createElementNS(icon.namespaceURI, 'path');
  outline.setAttribute('d', 'M3.5 6.75h17v10.5h-17zM3.75 7l8.25 5.75L20.25 7');
  icon.append(outline);
  const count = element('span', 'inbox-count');
  count.setAttribute('aria-hidden', 'true');
  count.hidden = true;
  const countDescription = element('span', 'inbox-sr-only');
  countDescription.id = 'inbox-count-description';
  trigger.append(icon, element('span', 'inbox-label', 'Mensagens'), count);
  mast.append(trigger, countDescription);

  const toast = element('p', 'inbox-toast');
  toast.setAttribute('role', 'status');
  const dialog = element('dialog', 'inbox-dialog');
  dialog.setAttribute('aria-labelledby', 'inbox-title');
  const header = element('header', 'inbox-header');
  const title = element('h2', '', 'Mensagens');
  title.id = 'inbox-title';
  const close = element('button', 'inbox-close', 'Fechar');
  close.type = 'button';
  header.append(title, close);
  const status = element('p', 'inbox-status');
  status.setAttribute('role', 'status');
  const list = element('ul', 'inbox-list');
  dialog.append(header, status, list);
  document.body.append(toast, dialog);

  let scope;
  let alive = true;
  let pending = false;
  let readPending = new Set();
  let loaded = false;
  let stale = false;
  let readFailed = false;
  let rows = new Map();
  let toastTimer;

  function closeDialog() {
    if (dialog.open) dialog.close();
  }

  function clear() {
    scope?.controller.abort();
    scope = null;
    pending = false;
    readPending = new Set();
    loaded = false;
    stale = false;
    readFailed = false;
    rows = new Map();
    clearTimeout(toastTimer);
    toast.textContent = '';
    trigger.hidden = true;
    count.hidden = true;
    count.textContent = '';
    countDescription.textContent = '';
    list.replaceChildren();
    status.textContent = '';
    closeDialog();
  }

  function sessionCurrent(operation) {
    return scope === operation && alive && cloud.authenticated && cloud.accountId === operation.account;
  }

  function notify() {
    toast.textContent = 'Nova mensagem da mestra.';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 4200);
  }

  function renderStatus() {
    const unread = Array.from(rows.values()).filter(row => row.read_at === null).length;
    count.hidden = unread === 0;
    count.textContent = unread > 99 ? '99+' : String(unread);
    countDescription.textContent = unread === 1 ? '1 mensagem não lida.' : unread + ' mensagens não lidas.';
    if (readFailed) status.textContent = 'Não foi possível confirmar a leitura. Tente novamente.';
    else if (stale) status.textContent = 'Sem conexão com as mensagens. Tente novamente quando a rede voltar.';
    else if (!loaded) status.textContent = 'Consultando mensagens…';
    else if (!rows.size) status.textContent = 'Nenhuma mensagem recebida.';
    else status.textContent = countDescription.textContent;
  }

  function renderMessages() {
    renderStatus();
    if (!dialog.open) return;
    const expanded = new Set(Array.from(list.querySelectorAll('details[open]'), item => item.dataset.messageId));
    const active = document.activeElement;
    const activeId = list.contains(active) ? active.closest('details')?.dataset.messageId : undefined;
    const activeRole = active?.tagName;
    let replacement;
    const sorted = Array.from(rows.values()).sort((a, b) =>
      Number(b.pinned) - Number(a.pinned) || Date.parse(b.created_at) - Date.parse(a.created_at));
    list.replaceChildren(...sorted.map(row => {
      const item = element('li', 'inbox-entry');
      const details = element('details', '');
      details.dataset.messageId = row.id;
      details.open = expanded.has(row.id);
      const summary = element('summary', 'inbox-summary');
      const recipient = row.recipient === null ? 'Coletiva' : 'Privada';
      const kind = row.kind === 'reminder' ? 'Lembrete' : 'Mensagem';
      const heading = element('strong', '', kind + ' · ' + recipient);
      const badges = element('span', 'inbox-badges');
      if (row.pinned) badges.append(element('span', 'inbox-pin', 'Fixada'));
      if (row.read_at === null) badges.append(element('span', 'inbox-new', 'Não lida'));
      const when = element('time', 'inbox-time', dateFormat.format(new Date(row.created_at)));
      when.dateTime = row.created_at;
      summary.append(heading, badges, when);
      details.append(summary, element('p', 'inbox-body', row.body));
      if (activeId === row.id) replacement = summary;
      if (row.read_at === null) {
        const confirm = element('button', 'inbox-confirm', 'Confirmar leitura');
        confirm.type = 'button';
        confirm.disabled = stale || readPending.has(row.id);
        confirm.addEventListener('click', () => acknowledge(row.id));
        details.append(confirm);
        if (activeId === row.id && activeRole === 'BUTTON' && !confirm.disabled) replacement = confirm;
      } else {
        const confirmed = element('p', 'inbox-read', 'Leitura confirmada');
        details.append(confirmed);
      }
      item.append(details);
      return item;
    }));
    if (activeId) (replacement ?? close).focus({ preventScroll: true });
  }

  async function pull() {
    if (!scope || !sessionCurrent(scope) || document.hidden || pending) return;
    if (!navigator.onLine) {
      stale = true;
      renderMessages();
      return;
    }
    pending = true;
    const operation = scope;
    try {
      const next = messageRows(await cloud.messages(operation.account, operation.controller.signal));
      if (!sessionCurrent(operation)) return;
      let changed = !loaded || stale || next.size !== rows.size;
      let incoming = false;
      for (const [id, row] of next) {
        const prior = rows.get(id);
        // Uma consulta solicitada antes da confirmação pode chegar depois dela.
        if (prior?.read_at && row.read_at === null) row.read_at = prior.read_at;
        if (!prior || row.pinned !== prior.pinned || row.read_at !== prior.read_at) changed = true;
        if (!prior && row.read_at === null) incoming = true;
      }
      if (loaded && incoming) notify();
      rows = next;
      loaded = true;
      stale = false;
      if (changed) renderMessages();
    } catch (error) {
      if (!sessionCurrent(operation)) return;
      if (error.status === 401 || error.status === 403) {
        clear();
        return;
      }
      stale = true;
      renderMessages();
    } finally {
      if (scope === operation) pending = false;
    }
  }

  async function acknowledge(id) {
    if (!scope || !sessionCurrent(scope) || readPending.has(id) || rows.get(id)?.read_at !== null) return;
    const operation = scope;
    readPending.add(id);
    readFailed = false;
    renderMessages();
    try {
      const result = await cloud.confirmMessage(id, operation.account, operation.controller.signal);
      if (!sessionCurrent(operation)) return;
      if (result?.id !== id || !Number.isFinite(Date.parse(result.read_at))) throw new TypeError('Resposta de leitura inválida.');
      const row = rows.get(id);
      if (row) rows.set(id, { ...row, read_at: result.read_at });
    } catch (error) {
      if (!sessionCurrent(operation)) return;
      if (error.status === 401 || error.status === 403) {
        clear();
        return;
      }
      readFailed = true;
    } finally {
      if (scope === operation) {
        readPending.delete(id);
        renderMessages();
      }
    }
  }

  function followSession() {
    clear();
    if (!alive || !cloud.authenticated || !cloud.accountId) return;
    scope = { account: cloud.accountId, controller: new AbortController() };
    trigger.hidden = false;
    renderStatus();
    pull();
  }

  trigger.addEventListener('click', () => {
    if (!scope || !sessionCurrent(scope) || dialog.open) return;
    dialog.showModal();
    close.focus();
    renderMessages();
    pull();
  });
  close.addEventListener('click', closeDialog);
  dialog.addEventListener('close', () => {
    list.replaceChildren();
    if (!trigger.hidden && document.activeElement === document.body) trigger.focus();
  });
  cloud.onSessionChange(followSession);
  window.addEventListener('online', pull);
  window.addEventListener('offline', pull);
  document.addEventListener('visibilitychange', pull);
  window.addEventListener('pagehide', () => {
    alive = false;
    clear();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    alive = true;
    followSession();
  });
  setInterval(pull, pollMilliseconds);
  followSession();
}
