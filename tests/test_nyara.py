"""Ficha da Nyara por HTTP, com perfis e dados fictícios."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import tempfile
import threading
import unittest

from playwright.sync_api import expect, sync_playwright
from test_eblis_sync_browser import QuietHandler


class NyaraSheetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = cls.enterClassContext(tempfile.TemporaryDirectory(prefix="antaroth-nyara-test-"))
        cls.site = Path(folder) / "antaroth"
        cls.site.mkdir()
        project = Path(__file__).resolve().parents[1]
        for name in ("assets", "css", "data", "js", "fichas"):
            shutil.copytree(project / name, cls.site / name)
        for name in ("index.html", "eblis-offline-worker.js"):
            shutil.copy2(project / name, cls.site / name)
        (cls.site / "js" / "eblis-cloud-config.js").write_text("export const eblisCloudConfig = null;")
        (cls.site / "js" / "nyara-cloud-config.js").write_text("export const nyaraCloudConfig = null;")
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=folder))
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        cls.hub = f"http://127.0.0.1:{cls.server.server_port}/antaroth/"
        cls.sheet = cls.hub + "fichas/nyara.html"
        cls.playwright = cls.enterClassContext(sync_playwright())
        cls.engine = os.environ.get("ANTAROTH_TEST_BROWSER", "chromium")
        executable = os.environ.get("ANTAROTH_WEBKIT_EXECUTABLE") if cls.engine == "webkit" else None
        cls.browser = getattr(cls.playwright, cls.engine).launch(executable_path=executable)
        cls.addClassCleanup(cls.browser.close)

    def mobile(self, width):
        device = self.playwright.devices["iPhone 13" if self.engine == "webkit" else "Pixel 7"].copy()
        device.pop("default_browser_type")
        device.update(viewport={"width": width, "height": 844}, screen={"width": width, "height": 844},
                      reduced_motion="reduce")
        return self.browser.new_context(**device)

    def test_touch_layout_and_combat(self):
        for width in (320, 360, 390, 430):
            with self.subTest(width=width), self.mobile(width) as context:
                page = context.new_page()
                page.goto(self.hub)
                page.get_by_role("radio", name="Nyara", exact=True).tap()
                page.get_by_role("button", name="Abrir ficha de Nyara").tap()
                expect(page.get_by_role("heading", name="Nyara", exact=True)).to_be_visible()
                nav = page.get_by_role("navigation", name="Navegação da ficha")
                expect(nav).to_be_visible()
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
                page.get_by_label("Vida", exact=True).fill("1")
                page.get_by_role("button", name="Diminuir vida").tap()
                expect(page.locator("#critical")).to_contain_text("Morrendo")
                self.assertGreaterEqual(page.get_by_role("button", name="Diminuir vida").bounding_box()["width"], 44)
                nav.get_by_role("link", name="Perícias").tap()
                expect(page.locator("#skill-ledger")).to_have_attribute("open", "")
                expect(page.locator(".skill")).to_have_count(24)
                page.get_by_label("AGI", exact=True).fill("4")
                page.get_by_label("Proficiência em Reflexos").check()
                expect(page.locator("#life")).to_be_visible()
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))

    def test_skill_adjustments_are_compact_and_persist(self):
        with self.mobile(320) as context:
            page = context.new_page()
            url = self.sheet + "#pericias"
            page.goto(url)
            opener = page.get_by_role("button", name="Ajustes de perícia")
            expect(opener).to_have_count(1)
            expect(page.locator("#skills tr")).to_have_count(24)
            expect(page.get_by_label("Modificador", exact=True)).to_be_hidden()
            file_nav = page.get_by_role("navigation").get_by_role("link", name="Arquivo")
            opener.tap()
            dialog = page.get_by_role("dialog", name="Ajustes de perícia")
            picker = dialog.get_by_label("Perícia", exact=True)
            expect(picker).to_be_focused()
            picker.select_option("reflexos")
            dialog.get_by_label("Modificador", exact=True).fill("3")
            dialog.get_by_label("Valor fixo", exact=True).fill("8")
            dialog.get_by_role("button", name="Fechar").tap()
            expect(opener).to_be_focused()
            expect(page.get_by_label("Total de Reflexos")).to_have_text("+8")
            file_nav.tap()
            page.locator("#save-now").tap()
            expect(page.locator("#save-status")).to_contain_text("Ficha salva")
            page.goto(url)
            opener.tap()
            picker.select_option("reflexos")
            expect(dialog.get_by_label("Modificador", exact=True)).to_have_value("3")
            expect(dialog.get_by_label("Valor fixo", exact=True)).to_have_value("8")

    def test_inventory_overload_limits_manual_penalty_and_reload(self):
        with self.browser.new_context(viewport={"width": 1360, "height": 900}) as context:
            page = context.new_page()
            page.goto(self.sheet)
            page.get_by_label("FOR", exact=True).fill("0")
            page.get_by_text("Ajustes de combate", exact=True).click()
            speed = page.get_by_label("Deslocamento (m)", exact=True)
            speed.fill("11")
            page.get_by_role("button", name="Adicionar item").click()
            editor = page.locator("#record-editor")
            editor.get_by_label("Nome", exact=True).fill("Carga de prova")
            editor.get_by_label("Quantidade", exact=True).fill("3")
            editor.get_by_label("Espaços por unidade", exact=True).fill("2")
            editor.get_by_role("button", name="Salvar").click()
            total = page.locator("#inventory-total")
            expect(total).to_contain_text("6 espaços ocupados · capacidade normal 6")
            expect(page.locator("#inventory-warning")).to_be_hidden()

            page.get_by_role("button", name="Adicionar item").click()
            editor.get_by_label("Nome", exact=True).fill("Corda de prova")
            editor.get_by_role("button", name="Salvar").click()
            expect(total).to_contain_text("7 espaços ocupados")
            expect(page.locator("#inventory-warning")).to_contain_text("Desvantagem em FOR, AGI e VIG")
            expect(page.locator("#inventory-skill-note")).to_contain_text("testes manuais")
            expect(page.locator("#combat-stats")).to_contain_text("5,5 m")

            edit = page.get_by_role("button", name="Editar Corda de prova")
            edit.click()
            editor.get_by_label("Quantidade", exact=True).fill("2")
            editor.get_by_role("button", name="Salvar").click()
            expect(total).to_contain_text("8 espaços ocupados")
            edit.click()
            editor.get_by_label("Quantidade", exact=True).fill("3")
            editor.get_by_role("button", name="Salvar").click()
            expect(page.locator("#record-feedback")).to_contain_text("ocupação")
            editor.get_by_role("button", name="Cancelar").click()

            page.get_by_label("Capacidade do inventário", exact=True).fill("4")
            expect(page.locator("#inventory-warning")).to_contain_text("Acima do limite máximo em 2 espaços")
            page.locator("#save-now").click()
            expect(page.locator("#save-status")).to_contain_text("Ficha salva")
            page.reload()
            expect(page.locator("#inventory-warning")).to_contain_text("Acima do limite máximo em 2 espaços")
            expect(total).to_contain_text("8 espaços ocupados")
            edit.click()
            editor.get_by_label("Quantidade", exact=True).fill("1")
            editor.get_by_role("button", name="Salvar").click()
            expect(total).to_contain_text("7 espaços ocupados")

            page.get_by_text("Ajustes de combate", exact=True).click()
            expect(speed).to_have_value("11")
            page.get_by_label("Capacidade do inventário", exact=True).fill("7")
            expect(page.locator("#inventory-warning")).to_be_hidden()
            expect(page.locator("#inventory-skill-note")).to_be_hidden()
            expect(page.locator("#combat-stats")).to_contain_text("11 m")

    def test_mobile_keyboard_and_file_chooser(self):
        with self.mobile(390) as context:
            page = context.new_page()
            page.goto(self.sheet)
            nav = page.locator("#mobile-nav")
            expect(nav).to_be_visible()
            life = page.locator("#life")
            life.tap()
            page.set_viewport_size({"width": 390, "height": 510})
            expect(page.locator("html")).to_have_attribute("data-sheet-keyboard", "")
            expect(nav).to_be_hidden()
            expect(life).to_be_in_viewport()
            page.keyboard.insert_text("7")
            life.blur()
            page.set_viewport_size({"width": 390, "height": 844})
            nav.get_by_role("link", name="Arquivo", exact=True).tap()
            page.locator("#save-now").tap()
            expect(page.locator("#save-status")).to_contain_text("Ficha salva")
            page.locator("#export-json").tap()
            with page.expect_download() as download:
                page.locator("#download-file").tap()
            snapshot = json.loads(download.value.path().read_bytes())
            self.assertEqual(snapshot["data"]["resources"]["life"], 7)
            snapshot["data"]["resources"]["life"] = 0
            snapshot["data"]["resources"]["corruption"] = 12
            snapshot["data"]["overrides"]["corruptionMax"] = 12
            with page.expect_file_chooser() as file_chooser:
                page.locator("#import-file").tap()
            file_chooser.value.set_files({
                "name": "ficticia.json", "mimeType": "application/json", "buffer": json.dumps(snapshot).encode(),
            })
            expect(page.locator("#backup-preview")).to_contain_text('"life": 0')
            page.locator("#apply-backup").tap()
            expect(page.locator("#critical")).to_contain_text("Morrendo · Corrupção máxima")
            expect(nav).to_be_visible()

    def test_desktop_archive_recovery_and_offline_export(self):
        with self.browser.new_context(viewport={"width": 1360, "height": 900}, accept_downloads=True) as context:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(self.sheet)
            expect(page.get_by_role("heading", name="Nyara", exact=True)).to_be_visible()
            expect(page.locator("#mobile-nav")).to_be_hidden()
            page.locator("#anotacoes summary").click()
            page.locator("#notes").fill("Primeira versão fictícia")
            page.locator("#save-now").click()
            expect(page.locator("#save-status")).to_contain_text("Ficha salva")
            page.locator("#notes").fill("Segunda versão fictícia")
            page.locator("#save-now").click()
            expect(page.locator("#history option")).to_have_count(3)
            page.reload()
            page.locator("#anotacoes summary").click()
            expect(page.locator("#notes")).to_have_value("Segunda versão fictícia")
            page.locator("#history").select_option("1")
            page.locator("#restore").click()
            expect(page.locator("#backup-preview")).to_contain_text("Primeira versão fictícia")
            page.locator("#apply-backup").click()
            expect(page.locator("#notes")).to_have_value("Primeira versão fictícia")

            page.locator("#export-json").click()
            with page.expect_download() as item:
                page.locator("#download-file").click()
            with tempfile.TemporaryDirectory() as folder:
                file = Path(folder) / "nyara.json"
                item.value.save_as(file)
                snapshot = json.loads(file.read_text())
                self.assertEqual(snapshot["characterId"], "nyara")
                self.assertEqual(snapshot["data"]["notes"], "Primeira versão fictícia")

                page.locator("#export-html").click()
                with page.expect_download() as html:
                    page.locator("#download-file").click()
                html_file = Path(folder) / "nyara.html"
                html.value.save_as(html_file)
                offline = context.new_page()
                offline.on("pageerror", lambda error: errors.append(str(error)))
                context.set_offline(True)
                offline.goto(html_file.as_uri())
                offline.locator("#anotacoes summary").click()
                expect(offline.locator("#notes")).to_have_value("Primeira versão fictícia")
                offline.locator("#notes").fill("Edição fictícia sem rede")
                offline.locator("#export-html").click()
                with offline.expect_download() as reexport:
                    offline.locator("#download-file").click()
                new_file = Path(folder) / "nyara-editada.html"
                reexport.value.save_as(new_file)
                context.set_offline(False)
                page.locator("#import-file").set_input_files(new_file)
                expect(page.locator("#backup-preview")).to_contain_text("Edição fictícia sem rede")
                page.locator("#apply-backup").click()
                expect(page.locator("#notes")).to_have_value("Edição fictícia sem rede")
                page.locator("#import-file").set_input_files(file)
                expect(page.locator("#backup-preview")).to_contain_text("Primeira versão fictícia")
                page.locator("#cancel-backup").click()
                expect(page.locator("#notes")).to_have_value("Edição fictícia sem rede")
            self.assertEqual(errors, [])

    def test_sync_queue_conflict_and_isolation_in_indexeddb(self):
        with self.browser.new_context() as context:
            page = context.new_page()
            page.goto(self.sheet)
            result = page.evaluate("""async () => {
              const { createCharacterSyncStore } = await import('../js/eblis-sync-store.js');
              const { newNyara, normalizeNyara } = await import('../js/nyara-rules.js');
              const account = '00000000-0000-4000-8000-000000000012';
              const other = '00000000-0000-4000-8000-000000000013';
              const create = (user) => createCharacterSyncStore('http://localhost:1234', user, 'nyara', normalizeNyara);
              const store = create(account);
              const at = (revision, notes) => ({ revision, data: { ...newNyara(), notes }, savedAt: new Date().toISOString() });
              await store.attach(at(1, 'Origem fictícia'));
              await store.save(at(1, 'Rascunho fictício').data, 1);
              try {
                await create(account).save(at(1, 'Edição obsoleta').data, 1);
                return false;
              } catch (error) {
                if (error.code !== 'CONFLICT') throw error;
              }
              const op = await store.prepare();
              await store.block(op, { remote: at(2, 'Remoto fictício') });
              await store.observe(at(3, 'Remoto mais recente'));
              const state = await create(account).load();
              if (state.conflict.revision !== 3 || state.queue[0].expectedRevision !== 1 ||
                  state.record.data.notes !== 'Rascunho fictício' || await create(other).load()) return false;
              const resolved = await store.resolve(at(3, 'Remoto mais recente'), state.revision, true);
              const resend = await store.prepare();
              await store.acknowledge(resend, { revision: 4, savedAt: at(4, '').savedAt });
              const current = await store.load();
              return !resolved.conflict && resend.expectedRevision === 3 && current.base.revision === 4 &&
                current.queue.length === 0 && current.base.data.notes === 'Rascunho fictício' &&
                (await store.history()).length === 2;
            }""")
            self.assertTrue(result)


if __name__ == "__main__":
    unittest.main()
