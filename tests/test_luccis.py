"""Ficha oficial por HTTP, com origens, perfis e dados descartáveis."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest

from playwright.sync_api import expect, sync_playwright
from site_publico import prepare_release
from test_eblis_sync_browser import QuietHandler


def type_number(locator, value):
    locator.fill(str(value))
    locator.blur()


class LuccisSheetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = cls.enterClassContext(TemporaryDirectory(prefix="antaroth-luccis-"))
        site = Path(folder) / "antaroth"
        prepare_release(site, "fichas")
        (site / "js" / "eblis-cloud-config.js").write_text(
            "export const eblisOfficialConfig = null;\nexport const eblisCloudConfig = null;\n"
        )
        server = cls.enterClassContext(ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=folder)))
        Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.shutdown)
        cls.hub = f"http://127.0.0.1:{server.server_port}/antaroth/"
        cls.sheet = cls.hub + "fichas/luccis.html"
        cls.playwright = cls.enterClassContext(sync_playwright())
        cls.engine = os.environ.get("ANTAROTH_TEST_BROWSER", "chromium")
        executable = os.environ.get("ANTAROTH_WEBKIT_EXECUTABLE") if cls.engine == "webkit" else None
        cls.browser = cls.enterClassContext(getattr(cls.playwright, cls.engine).launch(executable_path=executable))

    def test_mobile_touch_and_reduced_motion(self):
        for width in (320, 360, 390, 430):
            with self.subTest(width=width):
                device = self.playwright.devices["iPhone 13" if self.engine == "webkit" else "Pixel 7"].copy()
                device.pop("default_browser_type")
                device.update(viewport={"width": width, "height": 844}, screen={"width": width, "height": 844},
                              reduced_motion="reduce")
                with self.browser.new_context(**device) as context:
                    page = context.new_page()
                    page.goto(self.sheet)
                    expect(page.get_by_label("Nível", exact=True)).to_have_value("2")
                    expect(page.locator("#soul-balance")).to_have_value("")
                    expect(page.locator("#soul-dial .soul-star")).to_have_count(8)
                    self.assertGreaterEqual(page.locator("#soul-plus").bounding_box()["height"], 44)
                    type_number(page.locator("#soul-balance"), 4)
                    page.locator("#soul-plus").tap()
                    expect(page.locator("#soul-dial [data-filled]")).to_have_count(5)
                    nav = page.get_by_role("navigation", name="Navegação da ficha")
                    nav.get_by_role("link", name="Perícias").tap()
                    expect(page.locator("tr.skill")).to_have_count(24)
                    expect(page.locator("#soul-balance")).to_be_visible()
                    expect(page.get_by_label("Proficiência em Luta")).to_be_disabled()
                    expect(page.get_by_label("Proficiência em Tenacidade")).to_be_checked()
                    nav.get_by_role("link", name="Combate").tap()
                    type_number(page.locator("#life"), 0)
                    expect(page.locator("#critical")).to_contain_text("Morrendo")
                    self.assertEqual(page.locator("#critical").evaluate("e => getComputedStyle(e).animationName"), "none")
                    self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))

    def test_desktop_combat_inventory_and_abilities(self):
        with self.browser.new_context(viewport={"width": 1440, "height": 1000}) as context:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.add_init_script("Math.random = () => 0.5")
            page.goto(self.sheet)
            expect(page.locator("#mobile-nav")).to_be_hidden()
            type_number(page.get_by_label("FOR", exact=True), 2)
            type_number(page.get_by_label("VIG", exact=True), 2)
            type_number(page.get_by_label("INT", exact=True), 1)
            type_number(page.locator("#soul-balance"), 6)
            page.locator("#class-abilities summary").filter(has_text="Absorver I").click()
            page.get_by_role("button", name="Usar Absorver I").click()
            dialog = page.locator("#class-dialog")
            dialog.get_by_role("checkbox").check()
            dialog.get_by_label("Elemento recebido").select_option("Flamejante")
            dialog.get_by_role("button", name="Confirmar").click()
            expect(dialog.locator("#class-action-result")).to_contain_text("redução de 4 ponto")
            dialog.get_by_role("button", name="Fechar").click()
            expect(page.locator("#soul-balance")).to_have_value("5")
            page.locator("#reaction-open").click()
            dialog.get_by_role("checkbox", name="O ataque é mágico").check()
            dialog.get_by_role("checkbox", name="Declarei a reação").check()
            dialog.get_by_role("button", name="Confirmar").click()
            expect(dialog.locator("#class-action-result")).to_contain_text("Faça também o teste de resistência")
            dialog.get_by_role("button", name="Fechar").click()

            page.get_by_role("button", name="Adicionar item").click()
            editor = page.locator("#record-editor")
            editor.get_by_label("Nome", exact=True).fill("Carga fictícia")
            editor.get_by_label("Quantidade", exact=True).fill("3")
            editor.get_by_label("Espaços por unidade", exact=True).fill("3")
            editor.get_by_role("button", name="Salvar registro").click()
            expect(page.locator("#inventory-warning")).to_contain_text("4,5 m")
            edit = page.get_by_role("button", name="Editar Carga fictícia")
            edit.click()
            editor.get_by_label("Quantidade", exact=True).fill("2")
            editor.get_by_label("Espaços por unidade", exact=True).fill("5")
            editor.get_by_role("button", name="Salvar registro").click()
            expect(page.locator("#inventory-total")).to_contain_text("10 espaços")
            edit.click()
            editor.get_by_label("Quantidade", exact=True).fill("1")
            editor.get_by_label("Espaços por unidade", exact=True).fill("11")
            editor.get_by_role("button", name="Salvar registro").click()
            expect(page.locator("#record-feedback")).to_contain_text("ocupação")
            editor.get_by_role("button", name="Cancelar").click()

            page.locator("#roll-open").click()
            roll = page.locator("#roll-dialog")
            submit = roll.get_by_role("button", name="Rolar", exact=True)
            roll.get_by_label("Perícia").select_option("luta")
            submit.click()
            expect(roll.locator("#roll-result")).to_have_text("FOR · d20 11/11 + 4 = 15.")
            roll.get_by_label("Perícia").select_option("ciencias")
            submit.click()
            expect(roll.locator("#roll-result")).to_have_text("INT · d20 11 + 1 = 12.")
            roll.get_by_role("button", name="Fechar").click()
            edit.click()
            editor.get_by_label("Espaços por unidade", exact=True).fill("4")
            editor.get_by_role("button", name="Salvar registro").click()
            expect(page.locator("#inventory-warning")).to_be_hidden()
            expect(page.locator("#combat-stats")).to_contain_text("9 m")
            self.assertEqual(errors, [])

    def test_history_and_backups_offline(self):
        with TemporaryDirectory() as folder, self.browser.new_context(accept_downloads=True, viewport={"width": 1440, "height": 1000}) as context:
            page = context.new_page()
            page.goto(self.sheet)
            type_number(page.locator("#life"), 14)
            type_number(page.locator("#soul-balance"), 5)
            page.locator("#save-now").click()
            expect(page.locator("#save-status")).to_contain_text("salv", ignore_case=True)
            expect(page.locator("#history option")).to_have_count(2)
            type_number(page.locator("#life"), 10)
            page.locator("#save-now").click()
            expect(page.locator("#history option")).to_have_count(3)
            page.reload()
            expect(page.locator("#life")).to_have_value("10")
            page.locator("#history").select_option("1")
            page.locator("#restore").click()
            page.locator("#apply-backup").click()
            expect(page.locator("#life")).to_have_value("14")

            def export(kind):
                page.locator("#export-" + kind).click()
                link = page.get_by_role("link", name={"json": "Baixar JSON", "html": "Baixar HTML"}[kind], exact=True)
                with page.expect_download() as event:
                    link.click()
                name = Path(folder) / ("luccis." + kind)
                event.value.save_as(name)
                return name

            backup = export("json")
            document = json.loads(backup.read_text())
            self.assertEqual(document["characterId"], "luccis")
            self.assertEqual(document["data"]["luccisVersion"], 1)
            self.assertEqual(document["data"]["soul"]["balance"], 5)
            broken = {**document, "characterId": "nyara"}
            page.locator("#import-file").set_input_files({"name": "outra.json", "mimeType": "application/json", "buffer": json.dumps(broken).encode()})
            expect(page.locator("#archive-feedback")).to_be_visible()
            expect(page.locator("#life")).to_have_value("14")
            page.locator("#import-file").set_input_files(backup)
            expect(page.locator("#backup-review")).to_be_visible()
            page.locator("#apply-backup").click()
            html = export("html")
            html_source = html.read_text()
            self.assertIn('data:image/webp;base64,', html_source)
            self.assertNotIn("../assets/art/luccis-astrum.webp", html_source)
            page.locator("#import-file").set_input_files(html)
            expect(page.locator("#backup-review")).to_be_visible()
            page.locator("#apply-backup").click()

            offline = context.new_page()
            context.route("http://**/*", lambda route: route.abort())
            offline.goto(html.as_uri())
            expect(offline.locator("#life")).to_have_value("14")
            self.assertIn("data:image/webp;base64,", offline.locator(".astrum-art").evaluate(
                "art => getComputedStyle(art).backgroundImage"))
            expect(offline.locator("#soul-dial [data-filled]")).to_have_count(5)
            offline.locator("#soul-minus").click()
            expect(offline.locator("#soul-balance")).to_have_value("4")

    def test_service_worker_caches_luccis_and_keeps_local_data(self):
        with self.browser.new_context() as context:
            page = context.new_page()
            page.goto(self.sheet)
            page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=15000)
            self.assertTrue(page.evaluate("""async () => {
                const name = (await caches.keys()).find(key => key.endsWith(':11'));
                const cache = name && await caches.open(name);
                const files = ['fichas/luccis.html', 'assets/art/luccis-astrum.webp', 'js/luccis-abilities.js'];
                return !!cache && (await Promise.all(files.map(path =>
                    cache.match(new URL('../' + path, location.href))
                ))).every(Boolean);
            }"""))
            type_number(page.locator("#life"), 11)
            page.locator("#save-now").click()
            expect(page.locator("#save-status")).to_contain_text("salv", ignore_case=True)
            context.set_offline(True)
            page.reload()
            expect(page.locator("#life")).to_have_value("11")


if __name__ == "__main__":
    unittest.main()
