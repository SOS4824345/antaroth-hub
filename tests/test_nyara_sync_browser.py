"""Duas sessões fictícias da Nyara contra Supabase Auth e PostgREST locais."""
from contextlib import ExitStack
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
from test_supabase_pilot import Fixture, ROOT


class NyaraSyncBrowserTest(unittest.TestCase):
    def test_auth_offline_conflict_and_recovery(self):
        with ExitStack() as resources:
            fixture = resources.enter_context(Fixture())
            account, password = fixture.create_confirmed_user("nyara@antaroth.invalid")
            self.assertEqual(fixture.link("nyara", account), "nyara")
            folder = resources.enter_context(tempfile.TemporaryDirectory(prefix="antaroth-nyara-sync-"))
            site = Path(folder) / "antaroth"
            site.mkdir()
            for name in ("assets", "css", "data", "js", "fichas"):
                shutil.copytree(ROOT / name, site / name)
            shutil.copy2(ROOT / "eblis-offline-worker.js", site / "eblis-offline-worker.js")
            config = {"url": fixture.url, "publishableKey": fixture.anon}
            (site / "js" / "nyara-cloud-config.js").write_text("export const nyaraCloudConfig = " + json.dumps(config))
            server = resources.enter_context(ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=folder)))
            threading.Thread(target=server.serve_forever, daemon=True).start()
            resources.callback(server.shutdown)
            sheet = f"http://127.0.0.1:{server.server_port}/antaroth/fichas/nyara.html#arquivo"

            playwright = resources.enter_context(sync_playwright())
            engine = os.environ.get("ANTAROTH_TEST_BROWSER", "chromium")
            executable = os.environ.get("ANTAROTH_WEBKIT_EXECUTABLE") if engine == "webkit" else None
            browser = getattr(playwright, engine).launch(executable_path=executable)
            resources.callback(browser.close)
            desktop = resources.enter_context(browser.new_context(viewport={"width": 1280, "height": 900}))
            device = playwright.devices["iPhone 13" if engine == "webkit" else "Pixel 7"].copy()
            device.pop("default_browser_type")
            mobile = resources.enter_context(browser.new_context(**device))

            def login(context):
                page = context.new_page()
                page.goto(sheet)
                expect(page.locator("#sync-auth input")).to_have_count(1)
                page.locator("#sync-password").fill(password)
                page.locator("#sync-login").click()
                expect(page.locator("#nyara-access")).not_to_be_visible()
                page.locator("#anotacoes summary").click()
                return page

            def status(page, message):
                expect(page.locator("#save-status")).to_contain_text(message, timeout=20000)

            def save(page, notes):
                page.locator("#notes").fill(notes)
                page.locator("#save-now").click()

            first = login(desktop)
            status(first, "A ficha na nuvem está vazia")
            self.assertEqual(fixture.sql("select revision from public.antaroth_sheets where character_id='nyara'"), "0")
            save(first, "Primeira revisão fictícia")
            status(first, "Salvo na nuvem")
            second = login(mobile)
            expect(second.locator("#notes")).to_have_value("Primeira revisão fictícia")
            second.reload()
            expect(second.locator("#nyara-access")).not_to_be_visible()
            second.locator("#anotacoes summary").click()
            expect(second.locator("#notes")).to_have_value("Primeira revisão fictícia")

            mobile.set_offline(True)
            save(second, "Edição fictícia do celular")
            status(second, "aguardando sincronização")
            save(first, "Edição fictícia do desktop")
            status(first, "Salvo na nuvem")
            mobile.set_offline(False)
            status(second, "Compare as versões")
            expect(second.locator("#notes")).to_have_value("Edição fictícia do celular")
            second.locator("#nyara-sync > summary").click()
            second.locator("#sync-keep-local").click()
            status(second, "Salvo na nuvem")
            expect(first.locator("#notes")).to_have_value("Edição fictícia do celular", timeout=12000)

            second.locator("#sync-history-panel > summary").click()
            expect(second.locator("#sync-history option")).to_have_count(4)
            second.locator("#sync-history").select_option("1")
            second.once("dialog", lambda prompt: prompt.accept())
            second.locator("#sync-history-restore").click()
            status(second, "Salvo na nuvem")
            expect(second.locator("#notes")).to_have_value("Primeira revisão fictícia")
            expect(first.locator("#notes")).to_have_value("Primeira revisão fictícia", timeout=12000)
            self.assertEqual(fixture.sql("select revision from public.antaroth_sheets where character_id='nyara'"), "4")
            second.locator("#sync-logout").click()
            expect(second.locator("#nyara-access")).to_be_visible()
            self.assertEqual(fixture.sql("select revision from public.antaroth_sheets where character_id='eblis'"), "0")


if __name__ == "__main__":
    unittest.main()
