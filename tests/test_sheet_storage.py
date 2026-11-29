"""Exercita o IndexedDB real em perfis descartáveis e sob um subdiretório HTTP."""
import os
import shutil
import tempfile
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class SheetStorageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="antaroth-storage-test-")
        cls.addClassCleanup(cls.temp.cleanup)
        root = Path(cls.temp.name)
        project = Path(__file__).resolve().parents[1]
        site = root / "antaroth-hub"
        site.mkdir()
        for name in ("js", "data", "css", "assets"):
            shutil.copytree(project / name, site / name)
        shutil.copy2(project / "index.html", site / "index.html")
        (site / "fixture.html").write_text("<!doctype html><title>Teste local</title>")
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), partial(QuietHandler, directory=root)
        )
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/antaroth-hub/"
        playwright = cls.enterClassContext(sync_playwright())
        engine = os.environ.get("ANTAROTH_TEST_BROWSER", "chromium")
        cls.browser = getattr(playwright, engine).launch()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context()
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.goto(self.url + "fixture.html")

    def evaluate(self, script):
        return self.page.evaluate("""async () => {
          const sheets = await import('./js/sheets.js');
          const {createSheetAutosave} = await import('./js/sheet-autosave.js');
          const check = (condition, message) => {
            if (!condition) throw new Error(message);
          };
          const rejects = async (action, code) => {
            try { await action(); } catch (error) {
              check(error.code === code, `Esperado ${code}, recebido ${error.code}: ${error.message}`);
              return error;
            }
            throw new Error(`Esperava rejeição ${code}`);
          };
        """ + script + "}")

    def test_persistence_isolation_and_hub(self):
        self.evaluate("""
          const first = await sheets.saveSheet('eblis', {nota: 'Versão de teste'}, 0);
          check(first.revision === 1, 'Primeira revisão');
          const independent = await sheets.saveSheet('nacht', {nota: 'Outro registro'}, 0);
          check(independent.revision === 1, 'Revisões independentes');
          await rejects(() => sheets.saveSheet('desconhecido', {}, 0), 'INVALID_CHARACTER');
        """)
        self.page.goto(self.url)
        self.page.get_by_role("radio", name="Nacht", exact=True).click()
        self.page.get_by_role("button", name="Abrir ficha de Nacht").click()
        self.assertTrue(self.page.get_by_role("dialog", name="Nacht").is_visible())
        self.page.reload()
        self.evaluate("""
          check((await sheets.loadSheet('eblis')).data.nota === 'Versão de teste', 'Persistência');
          check((await sheets.loadSheet('nacht')).data.nota === 'Outro registro', 'Isolamento');
          check(await sheets.loadSheet('nyara') === null, 'Leitura vazia');
        """)

    def test_history_limit_and_recovery(self):
        self.evaluate("""
          let current = await sheets.saveSheet('eblis', {z: 1, nota: {z: 'teste', a: 1}}, 0);
          const repeated = await sheets.saveSheet('eblis', {nota: {a: 1, z: 'teste'}, z: 1}, current.revision);
          check(repeated.revision === 1, 'Ordem das chaves não cria revisão');
          for (let index = 2; index <= 34; index++) {
            current = await sheets.saveSheet('eblis', {indice: index}, current.revision);
          }
          let history = await sheets.listSheetVersions('eblis');
          check(history.length === 30 && history[0].revision === 34 && history.at(-1).revision === 5, 'Limite 30 em ordem decrescente');
          const restored = await sheets.restoreSheetVersion('eblis', 8, 34);
          check(restored.revision === 35 && restored.data.indice === 8, 'Recuperação com nova revisão');
          history = await sheets.listSheetVersions('eblis');
          check(history.some(({revision, data}) => revision === 34 && data.indice === 34), 'Estado anterior intacto');
          await rejects(() => sheets.restoreSheetVersion('eblis', 1, 35), 'VERSION_NOT_FOUND');
        """)

    def test_backup_round_trip_and_rejection(self):
        self.evaluate("""
          const original = await sheets.saveSheet('eblis', {nota: '</script> & teste', lista: [1, null]}, 0);
          const file = await sheets.exportSheetBackup('eblis');
          check(file instanceof Blob && file.type === 'application/json', 'Arquivo JSON disponível');
          const text = await file.text();
          check(!text.includes('<'), 'Serialização embutível em HTML');
          const preview = await sheets.inspectSheetBackup('eblis', file);
          check(preview.data.nota === original.data.nota, 'Exportação sem perder conteúdo');
          await rejects(() => sheets.importSheetBackup('nacht', file, 0), 'CHARACTER_MISMATCH');
          await rejects(() => sheets.importSheetBackup('eblis', '{', 1), 'INVALID_BACKUP');
          const format = JSON.parse(text);
          await rejects(() => sheets.importSheetBackup('eblis', JSON.stringify({...format, schemaVersion: 999}), 1), 'UNSUPPORTED_SCHEMA');
          await rejects(() => sheets.importSheetBackup('eblis', JSON.stringify({...format, formatVersion: 999}), 1), 'UNSUPPORTED_BACKUP');
          const unsafe = text.replace('"lista"', '"__proto__"');
          await rejects(() => sheets.importSheetBackup('eblis', unsafe, 1), 'INVALID_DATA');
          await rejects(() => sheets.importSheetBackup('eblis', ' '.repeat(2 * 1024 * 1024 + 1), 1), 'DATA_TOO_LARGE');
          check((await sheets.loadSheet('eblis')).revision === 1, 'Validação não grava');
          check(await sheets.getSheetSafetyBackup('eblis', 'import') === null, 'Validação não substitui backups');
          const winner = await sheets.saveSheet('eblis', {nota: 'Antes de importar'}, 1);
          await rejects(() => sheets.importSheetBackup('eblis', file, 1), 'CONFLICT');
          const imported = await sheets.importSheetBackup('eblis', file, winner.revision);
          check(imported.revision === 3 && imported.data.nota === original.data.nota, 'Restauração JSON');
          const safety = await sheets.getSheetSafetyBackup('eblis', 'import');
          check(safety.record.revision === 2 && safety.record.data.nota === 'Antes de importar', 'Backup preventivo preservado');
        """)

    def test_backup_round_trip_at_the_data_limit(self):
        self.evaluate("""
          // A saída cresce ao escapar caracteres para o futuro HTML offline.
          const nota = '<'.repeat(256 * 1024 - JSON.stringify({nota: ''}).length);
          await sheets.saveSheet('eblis', {nota}, 0);
          const backup = await sheets.exportSheetBackup('eblis');
          check((await sheets.inspectSheetBackup('eblis', backup)).data.nota === nota, 'Backup grande ainda é importável');
          await rejects(() => sheets.saveSheet('eblis', {nota: nota + '<'}, 1), 'DATA_TOO_LARGE');
        """)

    def test_conflict_between_tabs(self):
        self.evaluate("await sheets.saveSheet('eblis', {nota: 'Base'}, 0);")
        another = self.context.new_page()
        another.goto(self.url + "fixture.html")
        revisions = [
            page.evaluate("async () => (await (await import('./js/sheets.js')).loadSheet('eblis')).revision")
            for page in (self.page, another)
        ]
        self.assertEqual(revisions, [1, 1])
        another.evaluate("""async () => {
          const sheets = await import('./js/sheets.js');
          await sheets.saveSheet('eblis', {nota: 'Salvo na outra aba'}, 1);
        }""")
        self.evaluate("""
          const stale = await rejects(() => sheets.saveSheet('eblis', {nota: 'Rascunho'}, 1), 'CONFLICT');
          check(stale.actualRevision === 2, 'Revisão em conflito');
          check((await sheets.loadSheet('eblis')).data.nota === 'Salvo na outra aba', 'Aba antiga não sobrescreve');
          await rejects(() => sheets.restoreSheetVersion('eblis', 1, 1), 'CONFLICT');
        """)
        start = self.page.evaluate("Date.now() + 300")
        for page, label in ((self.page, "Primeira aba"), (another, "Segunda aba")):
            page.evaluate("""async ([start, label]) => {
              const sheets = await import('./js/sheets.js');
              window.race = new Promise(resolve => {
                setTimeout(async () => {
                  try {
                    const record = await sheets.saveSheet('eblis', {nota: label}, 2);
                    resolve(record.revision);
                  } catch (error) {
                    resolve(error.code);
                  }
                }, Math.max(0, start - Date.now()));
              });
            }""", [start, label])
        self.assertCountEqual([page.evaluate("window.race") for page in (self.page, another)], [3, "CONFLICT"])

    def test_autosave_coalesces_and_keeps_conflicting_draft(self):
        self.evaluate("""
          const states = [];
          let resolveSaved;
          const saved = new Promise(resolve => { resolveSaved = resolve; });
          const session = createSheetAutosave('eblis', {
            revision: 0, delay: 30, onStatus: status => {
              states.push(status);
              if (status.state === 'saved') resolveSaved();
            }
          });
          session.schedule({nota: 'R'});
          session.schedule({nota: 'Ra'});
          const draft = {nota: 'Rascunho'};
          session.schedule(draft);
          draft.nota = 'Alteração externa';
          await Promise.race([saved, new Promise((_, reject) => setTimeout(() => reject(new Error('Autosave não disparou')), 2000))]);
          const current = await sheets.loadSheet('eblis');
          check(current.revision === 1 && current.data.nota === 'Rascunho', 'Edições rápidas agrupadas');
          await sheets.saveSheet('eblis', {nota: 'Outra sessão'}, 1);
          session.schedule({nota: 'Minha edição'});
          await rejects(() => session.flush(), 'CONFLICT');
          check(states.at(-1).state === 'conflict' && states.at(-1).message.includes('outra aba'), 'Aviso acionável');
          check(session.getDraft().nota === 'Minha edição', 'Rascunho preservado');
        """)

    def seed_version_one(self):
        self.page.evaluate("""async () => {
          await new Promise((resolve, reject) => {
            const open = indexedDB.open('antaroth-hub', 1);
            open.onupgradeneeded = () => {
              open.result.createObjectStore('preferences');
              open.result.createObjectStore('characterSheets', {keyPath: 'characterId'});
            };
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const tx = db.transaction(['preferences', 'characterSheets'], 'readwrite');
              tx.objectStore('preferences').put(true, 'reduceMotion');
              tx.objectStore('characterSheets').put({characterId: 'eblis', nota: 'Registro anterior', data: {preservar: true}});
              tx.objectStore('characterSheets').put({characterId: 'nacht', schemaVersion: 0, data: {nota: 'Registro explícito'}});
              tx.objectStore('characterSheets').put({characterId: 'nyara', dataNaoJson: new Map([['teste', 7]])});
              tx.oncomplete = () => { db.close(); resolve(); };
              tx.onabort = () => { db.close(); reject(tx.error); };
            };
          });
        }""")

    def test_update_from_v1_preserves_data_and_migrates_on_access(self):
        self.seed_version_one()
        self.page.goto(self.url)
        self.page.get_by_role("checkbox", name="Reduzir movimento").wait_for()
        self.evaluate("""
          const {getPreference} = await import('./js/storage.js');
          check(await getPreference('reduceMotion') === true, 'Preferências v1 preservadas');
          check(await sheets.getSheetSafetyBackup('eblis', 'migration') === null, 'Migração sob demanda');
          const migrated = await sheets.loadSheet('eblis');
          check(migrated.schemaVersion === 1 && migrated.revision === 1, 'Schema atual');
          check(migrated.data.nota === 'Registro anterior' && migrated.data.data.preservar, 'Campos legados preservados');
          check((await sheets.loadSheet('nacht')).data.nota === 'Registro explícito', 'Registro v0 com envelope');
          const backup = await sheets.getSheetSafetyBackup('eblis', 'migration');
          check(backup.record.characterId === 'eblis' && backup.record.nota === 'Registro anterior', 'Cópia legada disponível');
          check((await sheets.listSheetVersions('eblis')).length === 1, 'Primeira versão migrada');
          await rejects(() => sheets.loadSheet('nyara'), 'MIGRATION_FAILED');
          check(await sheets.getSheetSafetyBackup('nyara', 'migration') === null, 'Falha não grava parcialmente');
          const legacy = await new Promise((resolve, reject) => {
            const open = indexedDB.open('antaroth-hub');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const tx = db.transaction('characterSheets');
              const read = tx.objectStore('characterSheets').get('nyara');
              tx.oncomplete = () => { db.close(); resolve(read.result); };
              tx.onabort = () => { db.close(); reject(tx.error); };
            };
          });
          check(legacy.dataNaoJson.get('teste') === 7, 'Registro incompatível original intacto');
        """)
        self.page.reload()
        self.evaluate("""
          check((await sheets.loadSheet('eblis')).revision === 1, 'Migração idempotente após reload');
        """)

    def test_storage_unavailable_quota_and_abort(self):
        self.evaluate("""
          const descriptor = Object.getOwnPropertyDescriptor(window, 'indexedDB');
          const proto = IDBObjectStore.prototype;
          const put = proto.put;
          Object.defineProperty(window, 'indexedDB', {configurable: true, value: undefined});
          try {
            await rejects(() => sheets.loadSheet('eblis'), 'STORAGE_UNAVAILABLE');
          } finally {
            Object.defineProperty(window, 'indexedDB', descriptor);
          }
          const current = await sheets.saveSheet('eblis', {nota: 'Estado salvo'}, 0);
          const file = await sheets.exportSheetBackup('eblis');
          await sheets.saveSheet('eblis', {nota: 'Gravação mais recente'}, current.revision);
          try {
            proto.put = function (...args) {
              if (this.name === 'sheetDocuments') throw new DOMException('simulação de cota', 'QuotaExceededError');
              return put.apply(this, args);
            };
            await rejects(() => sheets.importSheetBackup('eblis', file, 2), 'STORAGE_FULL');
          } finally {
            proto.put = put;
          }
          check((await sheets.loadSheet('eblis')).data.nota === 'Gravação mais recente', 'Falha não perdeu a ficha');
          check((await sheets.listSheetVersions('eblis')).length === 2, 'Falha não gravou histórico');
          check(await sheets.getSheetSafetyBackup('eblis', 'import') === null, 'Falha reverteu backup e dados na mesma transação');

          const states = [];
          const session = createSheetAutosave('eblis', {revision: 2, onStatus: status => states.push(status)});
          session.schedule({nota: 'Ainda em memória'});
          try {
            proto.put = function (...args) {
              if (this.name === 'sheetDocuments') {
                this.transaction.abort();
                throw new DOMException('simulação de aborto', 'AbortError');
              }
              return put.apply(this, args);
            };
            await rejects(() => session.flush(), 'STORAGE_FAILURE');
          } finally {
            proto.put = put;
          }
          check(states.at(-1).state === 'error' && states.at(-1).message.length > 10, 'Falha comunicada ao jogador');
          check(session.getDraft().nota === 'Ainda em memória', 'Rascunho retido após falha');
          check((await session.flush()).revision === 3, 'Tentativa explícita após a falha');
        """)

    def test_pilot_upgrade_preserves_v2_and_aborts_partial_queue(self):
        self.evaluate("""
          await new Promise((resolve, reject) => {
            const request = indexedDB.open('antaroth-hub', 2);
            request.onupgradeneeded = () => {
              const db = request.result;
              db.createObjectStore('preferences').put(true, 'reduceMotion');
              db.createObjectStore('characterSheets', {keyPath: 'characterId'})
                .put({characterId: 'nacht', nota: 'Ficha legada'});
              const record = {characterId: 'eblis', revision: 4, schemaVersion: 1, data: {eblisVersion: 1, notes: 'Ficha v2'}};
              db.createObjectStore('sheetDocuments', {keyPath: 'characterId'}).put(record);
              db.createObjectStore('sheetHistory', {keyPath: ['characterId', 'revision']}).put(record);
              db.createObjectStore('sheetSafetyBackups', {keyPath: ['characterId', 'reason']})
                .put({characterId: 'eblis', reason: 'import', record});
            };
            request.onsuccess = () => { request.result.close(); resolve(); };
            request.onerror = () => reject(request.error);
          });
          const {getPreference} = await import('./js/storage.js');
          const {createEblisSyncStore} = await import('./js/eblis-sync-store.js');
          const store = createEblisSyncStore('https://fixture.invalid', '00000000-0000-4000-8000-000000000001');
          const empty = {revision: 0, data: null, savedAt: null};
          check(await getPreference('reduceMotion') === true, 'Preferência v2 preservada');
          check((await sheets.loadSheet('nacht')).data.nota === 'Ficha legada', 'Ficha legada preservada');
          check((await sheets.listSheetVersions('eblis'))[0].revision === 4, 'Histórico v2 preservado');
          check((await sheets.getSheetSafetyBackup('eblis', 'import')).record.data.notes === 'Ficha v2',
            'Cópia preventiva v2 preservada');
          await rejects(() => store.attach(empty), 'LINK_ORIGIN_CHANGED');
          const original = await sheets.loadSheet('eblis');
          await store.attach(empty, original);
          const proto = IDBObjectStore.prototype;
          const put = proto.put;
          try {
            proto.put = function (...args) {
              if (this.name === 'syncWorkspaces') throw new DOMException('Cota fictícia', 'QuotaExceededError');
              return put.apply(this, args);
            };
            await rejects(() => store.save({eblisVersion: 1, notes: 'Não confirmada'}, 1, 'import'), 'STORAGE_FULL');
          } finally {
            proto.put = put;
          }
          const state = await store.load();
          check(state.queue.length === 1 && state.record.data.notes === 'Ficha v2', 'A fila e a ficha não mudaram');
          check((await store.history()).length === 1, 'A falha reverteu a gravação do histórico');
          check((await sheets.loadSheet('eblis')).revision === 4, 'A cópia original permanece independente');
        """)

    def test_sync_conflict_tracks_new_remote_revisions(self):
        self.evaluate("""
          const {createEblisSyncStore} = await import('./js/eblis-sync-store.js');
          const sync = createEblisSyncStore('http://fixture.invalid', '00000000-0000-4000-8000-000000000002');
          const snapshot = (revision, notes) => ({revision, data: {eblisVersion: 1, notes}});
          const base = await sync.attach(snapshot(1, 'Base compartilhada'));
          const local = await sync.save({eblisVersion: 1, notes: 'Alteração local'}, base.revision);
          const operation = await sync.prepare();
          const firstRemote = snapshot(2, 'Primeira revisão remota');
          await sync.block(operation, {remote: firstRemote});

          const latest = await sync.observe(snapshot(3, 'Terceira revisão remota'));
          check(latest.conflict.revision === 3, 'Comparação acompanhou a revisão remota mais nova');
          check(latest.base.revision === 1, 'Base original foi preservada');
          check(latest.queue[0].id === operation.id && latest.record.data.notes === 'Alteração local',
            'Envio pendente e cópia local foram preservados');
          check((await sync.observe(firstRemote)).conflict.revision === 3, 'Leitura atrasada não recua a comparação');
          await rejects(() => sync.resolve(firstRemote, local.revision, true), 'CONFLICT');
        """)

    def test_upgrade_blocked_by_an_old_tab(self):
        self.seed_version_one()
        self.page.evaluate("""async () => {
          window.oldConnection = await new Promise(resolve => {
            const request = indexedDB.open('antaroth-hub', 1);
            request.onsuccess = () => resolve(request.result);
          });
        }""")
        try:
            self.evaluate("await rejects(() => sheets.loadSheet('eblis'), 'UPDATE_BLOCKED');")
        finally:
            self.page.evaluate("window.oldConnection.close()")
        self.evaluate("check((await sheets.loadSheet('eblis')).data.nota === 'Registro anterior', 'Nova tentativa após desbloqueio');")


if __name__ == "__main__":
    unittest.main(verbosity=2)
