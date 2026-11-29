import { createEblisSyncStore } from './eblis-sync-store.js';
import { createCharacterSyncSession } from './eblis-sync-session.js';

const selector = name => document.getElementById('sync-' + name);
const show = (name, visible) => { selector(name).hidden = !visible; };
const describe = data => data === null ? 'Ficha vazia.' : JSON.stringify(data, null, 2);

export function createEblisPilot(cloud, options) {
  return createCharacterPilot(cloud, { ...options, passwordPrompt: 'Entre com a senha do Eblis.' }, 'eblis', createEblisSyncStore);
}

export function createCharacterPilot(cloud, {
  local, readLocal, replace, report, passwordPrompt = 'Entre com a senha da personagem.',
}, characterId, createStore) {
  const ticketKey = 'antaroth.' + characterId + '.workspace';
  const logoutKey = 'antaroth.' + characterId + '.logout';
  const gate = document.getElementById(characterId + '-access');
  const panel = document.getElementById(characterId + '-sync');
  function signOutStamp() {
    return localStorage.getItem(logoutKey) ?? '';
  }

  function readTicket(project) {
    try {
      const ticket = JSON.parse(localStorage.getItem(ticketKey));
      return ticket?.project === project && ticket.stamp === signOutStamp() ? ticket.accountId : null;
    } catch {
      return null;
    }
  }

  function remember(project, accountId) {
    try {
      if (accountId) localStorage.setItem(ticketKey, JSON.stringify({ project, accountId, stamp: signOutStamp() }));
      else localStorage.removeItem(ticketKey);
    } catch {
      // A fila persiste mesmo quando o navegador impede lembrar a cópia vinculada.
    }
  }

  let session;
  let linking;
  let busy = false;
  let leaving = false;
  let lifecycle = 0;
  let versions = [];
  let shownComparison;
  const feedback = message => {
    selector(gate.open ? 'auth-feedback' : 'feedback').textContent = message;
  };

  function refreshControls() {
    show('auth', !cloud.authenticated && !leaving);
    show('access-retry', Boolean(cloud.authenticated && !leaving));
    show('open-login', !cloud.authenticated && !leaving);
    selector('login').disabled = busy || leaving;
    selector('access-retry').disabled = busy || leaving;
    show('controls', Boolean(session || cloud.accountId));
    show('history-panel', Boolean(session && cloud.authenticated && !leaving));
    show('compare', Boolean(shownComparison) && !leaving);
  }

  function openGate() {
    if (gate.open) return;
    selector('password').value = '';
    selector('auth-feedback').textContent = '';
    gate.showModal();
  }

  function showLinking() {
    if (gate.open) gate.close();
    panel.open = true;
    if (document.getElementById('arquivo').hidden) location.hash = 'arquivo';
    panel.scrollIntoView({ block: 'nearest' });
    selector('keep-local').focus({ preventScroll: true });
  }

  function compare(value) {
    const same = shownComparison?.type === value?.type && shownComparison?.revision === value?.revision &&
      shownComparison?.remote.revision === value?.remote.revision;
    shownComparison = value;
    if (value && !same) {
      selector('compare-label').textContent = value.type === 'link'
        ? 'Confirme quais dados devem iniciar a ficha vinculada. A origem local será preservada.'
        : 'Há alterações locais que não foram para a nuvem. Escolha a cópia a usar depois de comparar os dados.';
      selector('base').value = describe(value.base);
      selector('local').value = describe(value.local);
      selector('remote').value = describe(value.remote.data);
    }
    refreshControls();
  }

  function sessionStatus(status) {
    report(status);
    refreshControls();
    if (session && !linking) {
      const state = session.snapshot();
      if (state.conflict) compare({
        type: 'conflict', base: state.base.data, local: state.record?.data ?? null,
        remote: state.conflict, revision: state.revision,
      });
      else if (!state.rejected) compare(null);
    }
  }

  function start(accountId, state) {
    session?.stop();
    linking = null;
    compare(null);
    session = createCharacterSyncSession(accountId, cloud, state, {
      onStatus: sessionStatus,
      onChange(record) {
        const field = document.activeElement;
        if (document.querySelector('dialog[open]') ||
            (field?.matches('input:not([readonly]), textarea:not([readonly]), select') && !panel.contains(field))) {
          return false;
        }
        replace(record?.data);
        return true;
      },
    }, characterId, createStore);
    refreshControls();
    return state.record;
  }

  async function restoreVisit() {
    const accountId = readTicket(cloud.project);
    if (!accountId) return { cached: false };
    const state = await createStore(cloud.project, accountId).load();
    return state && readTicket(cloud.project) === accountId
      ? { cached: true, record: start(accountId, state) } : { cached: false };
  }

  async function authenticate() {
    const generation = lifecycle;
    const prior = session?.accountId;
    const input = selector('password');
    const login = cloud.login(input.value);
    input.value = '';
    const expected = await login;
    if (generation !== lifecycle) return;
    if (prior && expected !== prior) {
      await cloud.signOut().catch(() => {});
      throw new Error('Esta aba está mostrando outra conta. Saia da sincronização antes de trocar de jogador.');
    }
    await discover(expected, generation);
  }

  async function discover(accountId, generation) {
    if (!accountId || !cloud.authenticated) throw new Error(passwordPrompt);
    const remote = await cloud.read(accountId);
    if (generation !== lifecycle) return;
    if (session?.accountId === accountId) {
      gate.close();
      await session.kick(true);
      feedback('Conta conectada.');
      return;
    }
    await local.flush();
    const store = createStore(cloud.project, accountId);
    const [previous, origin] = await Promise.all([store.load(), readLocal()]);
    if (generation !== lifecycle) return;
    if (previous || !origin) {
      const state = previous ?? await store.attach(remote);
      if (generation !== lifecycle) return;
      if (local.pending()) throw new Error('A ficha local mudou durante a conexão. Salve e tente novamente.');
      remember(cloud.project, accountId);
      gate.close();
      replace(start(accountId, state)?.data);
      await session.kick(true);
      feedback('Conta conectada.');
    } else {
      linking = { accountId, origin, remote };
      compare({ type: 'link', revision: origin.revision, base: null, local: origin.data, remote });
      showLinking();
      feedback('Vínculo encontrado. Compare os dados antes de ativar a sincronização.');
    }
  }

  async function choose(keepLocal) {
    const generation = lifecycle;
    const choice = shownComparison;
    if (!choice) return;
    const accountId = linking?.accountId ?? session?.accountId;
    const target = session;
    await (target?.persistence ?? local).flush();
    const remote = await cloud.read(accountId);
    if (generation !== lifecycle) return;
    if (choice.type === 'link') {
      const origin = await readLocal();
      if (generation !== lifecycle) return;
      if (!origin || local.pending() || origin.revision !== choice.revision || remote.revision !== choice.remote.revision) {
        await discover(accountId, generation);
        throw new Error('Uma das cópias mudou. Confira os dados atualizados antes de escolher.');
      }
      const state = await createStore(cloud.project, accountId)
        .attach(remote, keepLocal ? origin : null, origin.revision);
      if (generation !== lifecycle || local.pending()) return;
      remember(cloud.project, accountId);
      replace(start(accountId, state)?.data);
      feedback('Sincronização ativada.');
      await session.kick(true);
      return;
    }
    if (!target || target.persistence.pending() || target.persistence.revision() !== choice.revision ||
        remote.revision !== choice.remote.revision) {
      if (target) {
        const state = target.snapshot();
        compare({ type: 'conflict', base: state.base.data, local: state.record?.data ?? null, remote, revision: state.revision });
      }
      throw new Error('Uma das versões mudou. Compare os dados atualizados antes de confirmar.');
    }
    await target.resolve(remote, choice.revision, keepLocal);
    compare(null);
    feedback('Escolha salva neste dispositivo.');
  }

  async function signOut(notify = true) {
    const generation = ++lifecycle;
    const prior = session;
    leaving = true;
    remember(cloud.project, null);
    linking = null;
    compare(null);
    versions = [];
    renderHistory();
    const revoke = cloud.signOut().then(() => null, error => error);
    if (notify) {
      try { localStorage.setItem(logoutKey, crypto.randomUUID()); } catch { /* Sem aviso a outras abas. */ }
    }
    refreshControls();
    try {
      if (prior) await prior.persistence.flush();
      if (generation !== lifecycle) return;
      const origin = prior ? await local.reload() : null;
      if (generation !== lifecycle) return;
      if (prior) {
        await prior.persistence.flush();
        if (generation !== lifecycle) return;
        prior.stop();
        session = null;
        replace(origin?.data);
      }
      openGate();
      feedback((await revoke)?.message ?? 'Sessão encerrada. A fila da conta foi preservada neste dispositivo.');
    } finally {
      if (generation === lifecycle) {
        leaving = false;
        refreshControls();
      }
    }
  }

  function renderHistory() {
    const select = selector('history');
    const value = select.value;
    select.replaceChildren(new Option('Selecione uma revisão', ''), ...versions.map(version =>
      new Option('Revisão ' + version.revision + ' · ' + new Date(version.savedAt).toLocaleString('pt-BR'), version.revision)));
    if (versions.some(version => String(version.revision) === value)) select.value = value;
    previewHistory();
  }

  function previewHistory() {
    const entry = versions.find(version => version.revision === Number(selector('history').value));
    show('history-preview-label', Boolean(entry));
    selector('history-preview').value = entry ? describe(entry.data) : '';
  }

  async function moreHistory(reset = false) {
    const generation = lifecycle;
    const accountId = session?.accountId;
    if (!accountId) return;
    await cloud.read(accountId);
    const older = await cloud.history(reset ? undefined : versions.at(-1)?.revision, accountId);
    if (generation !== lifecycle) return;
    if (reset) versions = [];
    versions.push(...older);
    renderHistory();
    selector('history-more').disabled = older.length < 30;
    if (!versions.length) feedback('Ainda não há revisões na nuvem.');
  }

  async function restoreRemote() {
    const entry = versions.find(version => version.revision === Number(selector('history').value));
    const target = session;
    if (!entry || !target) return;
    await target.persistence.flush();
    const expected = target.persistence.revision();
    const state = target.snapshot();
    if (state.conflict || state.rejected || state.queue.length) {
      throw new Error('Sincronize ou resolva as alterações pendentes antes de recuperar uma revisão da nuvem.');
    }
    const latest = await cloud.read(target.accountId);
    if (latest.revision !== state.base.revision) {
      await target.kick(true);
      throw new Error('A ficha mudou na nuvem. Confira a versão atual antes de recuperar.');
    }
    if (!window.confirm('Recuperar a revisão ' + entry.revision + '? O estado atual permanece no histórico.')) return;
    if (target !== session || target.persistence.pending()) return;
    const record = await target.restoreRemote(entry.data, expected);
    if (target === session) replace(record.data);
  }

  async function action(callback) {
    if (busy || leaving) return;
    busy = true;
    refreshControls();
    try {
      await callback();
    } catch (error) {
      feedback(error.message);
    } finally {
      busy = false;
      refreshControls();
    }
  }

  function tick(force = false) {
    if (!leaving && !document.hidden) session?.kick(force);
  }

  function mount() {
    panel.hidden = false;
    selector('auth').addEventListener('submit', event => {
      event.preventDefault();
      if (selector('password').value) action(authenticate);
    });
    selector('open-login').addEventListener('click', openGate);
    selector('local-mode').addEventListener('click', () => gate.close());
    selector('access-retry').addEventListener('click', () => action(() => discover(cloud.accountId, lifecycle)));
    selector('logout').addEventListener('click', () => {
      if (!leaving) signOut().catch(error => feedback(error.message));
    });
    selector('retry').addEventListener('click', () => action(async () => {
      if (!session) return discover(cloud.accountId, lifecycle);
      if (!cloud.authenticated) throw new Error('Entre novamente para retomar a sincronização.');
      await session.persistence.flush();
      await session.kick(true);
      const state = session.snapshot();
      if (state.rejected && !state.conflict) {
        const remote = await cloud.read(session.accountId);
        compare({ type: 'rejected', base: state.base.data, local: state.record?.data ?? null, remote, revision: state.revision });
      }
    }));
    selector('keep-local').addEventListener('click', () => action(() => choose(true)));
    selector('keep-cloud').addEventListener('click', () => action(() => choose(false)));
    selector('history-panel').addEventListener('toggle', () => {
      if (selector('history-panel').open && !leaving) action(() => moreHistory(true));
    });
    selector('history').addEventListener('change', previewHistory);
    selector('history-more').addEventListener('click', () => action(() => moreHistory()));
    selector('history-restore').addEventListener('click', () => action(restoreRemote));
    window.addEventListener('online', () => tick(true));
    window.addEventListener('focus', () => tick(true));
    document.addEventListener('visibilitychange', () => tick(true));
    window.addEventListener('storage', event => {
      if (event.key === logoutKey && (session || cloud.accountId || busy)) {
        signOut(false).catch(error => feedback(error.message));
      }
    });
    cloud.onSessionChange(() => {
      refreshControls();
      if (!busy && cloud.authenticated) {
        if (session) tick(true);
        else if (gate.open) action(() => discover(cloud.accountId, lifecycle));
      }
    });
    setInterval(tick, 5000);
    refreshControls();
    if (!session) {
      openGate();
      if (cloud.authenticated) action(() => discover(cloud.accountId, lifecycle));
    }
    tick(true);
  }

  return { restoreVisit, mount, get persistence() { return session?.persistence ?? local; } };
}
