"""Fluxos móveis em motores de navegador reais, com perfis e arquivos fictícios."""
import json
import math
import os
import re
import shutil
import tempfile
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class MobileSheetTest(unittest.TestCase):
    widths = (320, 360, 390, 430)

    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="antaroth-mobile-test-")
        cls.addClassCleanup(cls.temp.cleanup)
        parent = Path(cls.temp.name)
        destination = parent / "antaroth-hub"
        destination.mkdir()
        repo = Path(__file__).resolve().parents[1]
        for name in ("assets", "css", "data", "js", "fichas"):
            shutil.copytree(repo / name, destination / name)
        (destination / "js" / "eblis-cloud-config.js").write_text("export const eblisCloudConfig = null;")
        shutil.copy2(repo / "index.html", destination / "index.html")
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=parent))
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/antaroth-hub/"
        cls.playwright = cls.enterClassContext(sync_playwright())
        cls.engine = os.environ.get("ANTAROTH_TEST_BROWSER", "chromium")
        executable = os.environ.get("ANTAROTH_WEBKIT_EXECUTABLE") if cls.engine == "webkit" else None
        cls.browser = getattr(cls.playwright, cls.engine).launch(executable_path=executable)
        cls.addClassCleanup(cls.browser.close)

    def create_mobile(self, width):
        device = self.playwright.devices["iPhone 13" if self.engine == "webkit" else "Pixel 7"].copy()
        device.pop("default_browser_type", None)
        device.update(viewport={"width": width, "height": 844}, screen={"width": width, "height": 844},
                      accept_downloads=True, reduced_motion="reduce")
        return self.browser.new_context(**device)

    def sheet(self, context):
        page = context.new_page()
        page.goto(self.url + "fichas/eblis.html")
        expect(page.locator("#sheet-content")).to_be_visible()
        expect(page.get_by_role("navigation", name="Navegação da ficha")).to_be_visible()
        return page

    def layout_fits(self, page):
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))

    def test_touch_wheel_and_continuation(self):
        for width in self.widths:
            with self.subTest(width=width), self.create_mobile(width) as context:
                page = context.new_page()
                page.goto(self.url)
                self.layout_fits(page)
                for name in ["Nyara", "Lexo’h", "Luccis"]:
                    radio = page.get_by_role("radio", name=name, exact=True)
                    radio.tap()
                    expect(radio).to_have_attribute("aria-checked", "true")
                    expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()

                if self.engine == "chromium":
                    page.get_by_role("radio", name="Eblis", exact=True).tap()
                    wheel = page.locator(".wheel").bounding_box()
                    device = context.new_cdp_session(page)
                    for index, bearing in enumerate(range(0, 70, 10)):
                        x = wheel["x"] + wheel["width"] * (.5 + .33 * math.sin(math.radians(bearing)))
                        y = wheel["y"] + wheel["height"] * (.5 - .33 * math.cos(math.radians(bearing)))
                        device.send("Input.dispatchTouchEvent", {
                            "type": "touchMove" if index else "touchStart",
                            "touchPoints": [{"x": round(x), "y": round(y)}],
                        })
                    device.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                    expect(page.get_by_role("radio", name="Becky", exact=True)).to_have_attribute("aria-checked", "true")

                page.get_by_role("radio", name="Eblis", exact=True).tap()
                page.get_by_role("button", name="Abrir ficha de Eblis").tap()
                expect(page.get_by_role("navigation", name="Navegação da ficha")).to_be_visible()

    def test_mobile_panes_vitals_targets_and_editing(self):
        for width in self.widths:
            with self.subTest(width=width), self.create_mobile(width) as context:
                page = self.sheet(context)
                nav = page.get_by_role("navigation", name="Navegação da ficha")
                expect(page.get_by_role("navigation", name="Seções da ficha")).to_be_hidden()
                expect(nav.get_by_role("link", name="Combate")).to_have_attribute("aria-current", "location")
                for link in nav.get_by_role("link").all():
                    box = link.bounding_box()
                    self.assertGreaterEqual(box["height"], 44)
                    self.assertGreaterEqual(box["width"], 44)
                self.layout_fits(page)

                life = page.locator("#life")
                life.tap()
                expect(life).to_be_focused()
                self.assertGreaterEqual(life.evaluate("(node) => parseFloat(getComputedStyle(node).fontSize)"), 16)
                page.keyboard.insert_text("9")
                life.blur()
                page.get_by_role("button", name="Aumentar PV em 1").tap()
                expect(life).to_have_value("10")
                page.get_by_role("button", name="Aumentar Corrupção em 1").tap()
                expect(page.locator("#corruption")).to_have_value("1")

                for name, section in [("Perícias", "pericias"), ("Inventário", "registros"), ("Habilidades", "liturgia")]:
                    nav.get_by_role("link", name=name).tap()
                    expect(nav.get_by_role("link", name=name)).to_have_attribute("aria-current", "location")
                    expect(page.locator("#" + section)).to_be_visible()
                    expect(page.locator("#combate")).to_be_hidden()
                    expect(page.locator("#mobile-combat-slot #life")).to_have_value("10")
                    self.layout_fits(page)

                nav.get_by_role("link", name="Combate").tap()
                expect(page.locator("#combate")).to_be_visible()
                expect(page.locator("#pericias")).to_be_hidden()
                page.go_back()
                expect(page.locator("#liturgia")).to_be_visible()
                if width == 390:
                    page.set_viewport_size({"width": 844, "height": 390})
                    expect(nav).to_be_visible()
                    self.layout_fits(page)
                page.set_viewport_size({"width": 1100, "height": 900})
                expect(nav).to_be_hidden()
                expect(page.locator("#combate #life")).to_be_visible()
                expect(page.locator("#pericias")).to_be_visible()

    def test_keyboard_layout_resize_and_edit(self):
        with self.create_mobile(390) as context:
            page = self.sheet(context)
            nav = page.get_by_role("navigation", name="Navegação da ficha")
            nav.get_by_role("link", name="Arquivo").tap()
            page.get_by_role("link", name="Condições e anotações").tap()
            notes = page.locator("#notes")
            notes.tap()
            expect(notes).to_be_focused()

            # Emula o modo que reduz ambos os viewports ao abrir o teclado.
            page.set_viewport_size({"width": 390, "height": 510})
            expect(page.locator("html")).to_have_attribute("data-sheet-keyboard", "")
            expect(nav).to_be_hidden()
            expect(notes).to_be_in_viewport()
            page.keyboard.insert_text("Nota de teste pelo teclado")
            expect(notes).to_have_value("Nota de teste pelo teclado")
            self.layout_fits(page)
            page.set_viewport_size({"width": 390, "height": 844})
            notes.blur()
            expect(nav).to_be_visible()
            nav.get_by_role("link", name="Inventário").tap()
            page.get_by_role("button", name="Adicionar item").tap()
            editor = page.get_by_role("dialog", name="Adicionar item")
            name = editor.get_by_label("Nome do registro")
            name.tap()
            page.set_viewport_size({"width": 390, "height": 500})
            expect(page.locator("html")).to_have_attribute("data-sheet-keyboard", "")
            expect(name).to_be_in_viewport()
            page.keyboard.insert_text("Item de teste mobile")
            name.blur()
            page.set_viewport_size({"width": 390, "height": 844})
            editor.get_by_role("button", name="Salvar registro").tap()
            expect(page.locator("#inventory-items")).to_contain_text("Item de teste mobile")

    def test_visual_viewport_keyboard_only(self):
        with self.create_mobile(360) as context:
            # Emula Chrome/iOS: apenas a área visual diminui, o layout permanece.
            context.add_init_script("""(() => {
              const viewport = new EventTarget();
              let reduced = false;
              Object.defineProperties(viewport, {
                height: { get: () => innerHeight - (reduced ? 300 : 0) },
                width: { get: () => innerWidth }, scale: { value: 1 }, offsetTop: { value: 0 },
              });
              Object.defineProperty(window, 'visualViewport', { value: viewport });
              window.simulateKeyboard = open => { reduced = open; viewport.dispatchEvent(new Event('resize')); };
            })()""")
            page = self.sheet(context)
            nav = page.get_by_role("navigation", name="Navegação da ficha")
            life = page.locator("#life")
            life.tap()
            page.evaluate("window.simulateKeyboard(true)")
            expect(nav).to_be_hidden()
            page.keyboard.insert_text("8")
            page.evaluate("window.simulateKeyboard(false)")
            life.blur()
            expect(nav).to_be_visible()
            expect(life).to_have_value("8")

    def test_mobile_backups_import_download_history_and_offline(self):
        with self.create_mobile(390) as context:
            page = self.sheet(context)
            nav = page.get_by_role("navigation", name="Navegação da ficha")
            page.locator("#life").tap()
            page.keyboard.insert_text("11")
            page.locator("#life").blur()
            nav.get_by_role("link", name="Arquivo").tap()
            page.get_by_role("button", name="Salvar agora").tap()
            expect(page.locator("#save-status")).to_have_attribute("data-status", "saved")

            page.get_by_role("button", name="Exportar JSON").tap()
            link = page.get_by_role("link", name="Baixar JSON")
            with page.expect_download() as json_download:
                link.tap()
            current = json.loads(json_download.value.path().read_bytes())
            self.assertEqual(current["data"]["resources"]["life"], 11)
            current["data"]["resources"]["life"] = 7

            with page.expect_file_chooser() as chooser:
                page.locator("#import-file").tap()
            chooser.value.set_files({
                "name": "arquivo-de-teste.json",
                "mimeType": "application/json",
                "buffer": json.dumps(current).encode(),
            })
            expect(page.get_by_role("dialog", name="Revisar importação")).to_contain_text("PV 7")
            page.get_by_role("button", name="Confirmar", exact=True).tap()
            expect(page.locator("#life")).to_have_value("7")

            page.locator("#history").select_option("1")
            page.get_by_role("button", name="Revisar recuperação").tap()
            expect(page.get_by_role("dialog", name="Revisar recuperação")).to_contain_text("PV 11")
            page.get_by_role("button", name="Confirmar", exact=True).tap()
            expect(page.locator("#life")).to_have_value("11")
            page.reload()
            expect(nav.get_by_role("link", name="Arquivo")).to_have_attribute("aria-current", "location")
            expect(page.locator("#life")).to_have_value("11")

            page.get_by_role("button", name="Exportar HTML offline").tap()
            with page.expect_download() as html_download:
                page.get_by_role("link", name="Baixar HTML").tap()
            target = Path(self.temp.name) / "ficha-teste-mobile.html"
            html_download.value.save_as(target)
            with page.expect_file_chooser() as html_chooser:
                page.locator("#import-file").tap()
            html_chooser.value.set_files(str(target))
            expect(page.get_by_role("dialog", name="Revisar importação")).to_contain_text("PV 11")
            page.get_by_role("button", name="Confirmar", exact=True).tap()
            expect(page.locator("#review-dialog")).to_be_hidden()
            local = context.new_page()
            network_requests = []
            http = re.compile(r"^https?://")
            local.on("request", lambda request: network_requests.append(request.url) if http.match(request.url) else None)
            if self.engine == "webkit":
                # A emulação offline do WebKit também impede a abertura de URLs file.
                local.route(http, lambda route: route.abort())
            else:
                context.set_offline(True)
            local.goto(target.as_uri())
            local_nav = local.get_by_role("navigation", name="Navegação da ficha")
            expect(local_nav).to_be_visible()
            expect(local.locator("#life")).to_have_value("11")
            local_nav.get_by_role("link", name="Inventário").tap()
            expect(local.locator("#registros")).to_be_visible()
            self.layout_fits(local)
            self.assertEqual(network_requests, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
