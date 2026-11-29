"""Drive the Eblis pilot against local Supabase Auth and PostgREST."""
from base64 import urlsafe_b64decode
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import tempfile
import threading
import unittest
from uuid import UUID

from playwright.sync_api import expect, sync_playwright

from test_supabase_pilot import EBLIS_AUTH_IDENTIFIER, Fixture, ROOT


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if getattr(self.server, "unavailable", False):
            self.close_connection = True
            return
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            # Os cenários offline interrompem recursos estáticos em trânsito.
            self.close_connection = True


class EblisSyncBrowserTest(unittest.TestCase):
    def test_recovery_queue_conflict_and_backups(self):
        with Fixture() as fixture, tempfile.TemporaryDirectory(prefix="antaroth-pilot-site-") as folder:
            owner_id, password = fixture.create_confirmed_user(EBLIS_AUTH_IDENTIFIER)
            self.assertEqual(fixture.link("eblis", owner_id), "eblis")
            site = Path(folder) / "antaroth"
            site.mkdir()
            for name in ("assets", "css", "data", "fichas", "js"):
                shutil.copytree(ROOT / name, site / name)
            for name in ("index.html", "eblis-offline-worker.js"):
                shutil.copy2(ROOT / name, site / name)
            config = json.dumps({"url": fixture.url, "publishableKey": fixture.anon})
            (site / "js" / "eblis-cloud-config.js").write_text("export const eblisCloudConfig = " + config)
            handler = partial(QuietHandler, directory=folder)
            with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    self.exercise(fixture, password, server, site)
                finally:
                    server.shutdown()
                    thread.join()

    def exercise(self, fixture, password, server, site):
        hub = f"http://127.0.0.1:{server.server_port}/antaroth/"
        url = hub + "fichas/eblis.html#arquivo"
        customized = {
            "overrides": {"defense": 19},
            "entries": [{
                "id": "habilidade-ficticia",
                "category": "ability",
                "name": "Habilidade de teste",
                "description": "Descrição personalizada e fictícia.",
            }],
            "excecaoFicticia": {"concedida": True, "nota": "Campo desconhecido da ficha"},
        }

        def check_customization(document):
            for key, value in customized.items():
                self.assertEqual(document[key], value)

        def document_on_cloud():
            return json.loads(fixture.sql("select document from public.antaroth_sheets where character_id='eblis';"))

        def note_on_cloud():
            return fixture.sql("select document ->> 'notes' from public.antaroth_sheets where character_id='eblis';")

        def revision_count():
            return int(fixture.sql("select count(*) from public.antaroth_sheet_versions where character_id='eblis';"))

        def open_sync(page):
            if page.locator("#eblis-sync").get_attribute("open") is None:
                page.locator("#eblis-sync summary").first.click()

        def state(page, text):
            expect(page.locator("#save-status")).to_contain_text(text, timeout=14000)

        def save(page, notes):
            page.locator("#notes").fill(notes)
            page.locator("#save-now").click()

        def login(page, credential=password, expected_status=200):
            expect(page.locator("#sync-password")).to_be_visible()
            expect(page.locator("#sync-auth input")).to_have_count(1)
            page.locator("#sync-password").fill(credential)
            with page.expect_response(lambda response: response.url.endswith("/auth/v1/token?grant_type=password")) as request:
                page.locator("#sync-login").click()
            self.assertEqual(request.value.status, expected_status)
            if expected_status == 200:
                claims = request.value.json()["access_token"].split(".")[1]
                decoded = json.loads(urlsafe_b64decode(claims + "=" * (-len(claims) % 4)))
                return UUID(decoded["session_id"])

        def check_backup(page, kind):
            with page.expect_download() as download:
                page.locator("#export-" + kind).click()
            return download.value.path().read_text()

        with sync_playwright() as playwright:
            engine = os.environ.get("ANTAROTH_TEST_BROWSER", "chromium")
            executable = os.environ.get("ANTAROTH_WEBKIT_EXECUTABLE") if engine == "webkit" else None
            browser = getattr(playwright, engine).launch(executable_path=executable)
            a = browser.new_context(accept_downloads=True)
            device = playwright.devices["iPhone 13" if engine == "webkit" else "Pixel 7"].copy()
            device.pop("default_browser_type", None)
            b = browser.new_context(**device, accept_downloads=True)
            desktop = a.new_page()
            mobile = b.new_page()
            desktop.goto(hub)
            desktop.get_by_role("radio", name="Eblis", exact=True).click()
            desktop.get_by_role("button", name="Abrir ficha de Eblis").click()
            expect(desktop.locator("#eblis-access")).to_be_visible()
            desktop.evaluate("""async customized => {
                const {saveSheet} = await import('../js/sheets.js');
                const {newSheet} = await import('../js/eblis-rules.js');
                await saveSheet('eblis', {...newSheet(), ...customized, notes: 'Origem sintética local'}, 0);
            }""", customized)
            login(desktop, secrets.token_urlsafe(24), 400)
            expect(desktop.locator("#sync-password")).to_be_visible()

            # Falha de leitura durante o primeiro vínculo. O fluxo jamais chama a RPC.
            read_route = "**/rest/v1/antaroth_sheets?*"
            if engine == "webkit":
                fixture.sql("update public.antaroth_sheets set access_enabled=false where character_id='eblis';")
            else:
                a.route(read_route, lambda route: route.fulfill(status=503, json={},
                        headers={"Access-Control-Allow-Origin": "*"}))
            desktop_session = login(desktop)
            expect(desktop.locator("#sync-auth-feedback")).to_contain_text(
                "não está autorizada" if engine == "webkit" else "indisponível")
            self.assertEqual(revision_count(), 0)
            self.assertEqual(desktop.evaluate("""async () => {
                const {loadSheet} = await import('../js/sheets.js');
                return (await loadSheet('eblis')).data.notes;
            }"""), "Origem sintética local")
            if engine == "webkit":
                fixture.sql("update public.antaroth_sheets set access_enabled=true where character_id='eblis';")
            else:
                a.unroute(read_route)
            desktop.locator("#sync-access-retry").click()
            expect(desktop.locator("#sync-compare")).to_be_visible()
            self.assertEqual(revision_count(), 0)
            desktop.locator("#sync-keep-local").click()
            state(desktop, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Origem sintética local")
            check_customization(document_on_cloud())

            mobile.goto(url)
            for width in (320, 360, 390, 430):
                mobile.set_viewport_size({"width": width, "height": 820})
                expect(mobile.locator("#sync-password")).to_be_visible()
                self.assertTrue(mobile.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
                self.assertGreaterEqual(mobile.locator("#sync-login").bounding_box()["height"], 44)
            login(mobile)
            expect(mobile.locator("#mobile-nav")).to_be_visible()
            open_sync(mobile)
            state(mobile, "Salvo na nuvem")
            expect(mobile.locator("#notes")).to_have_value("Origem sintética local")
            self.assertTrue(mobile.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))

            # Duas cópias partem da mesma revisão. A segunda é mantida localmente em conflito.
            b.set_offline(True)
            save(mobile, "Edição mobile offline")
            state(mobile, "aguardando sincronização")
            save(desktop, "Edição desktop concorrente")
            state(desktop, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Edição desktop concorrente")
            b.set_offline(False)
            mobile.locator("#sync-retry").tap()
            state(mobile, "Compare as versões")
            expect(mobile.locator("#notes")).to_have_value("Edição mobile offline")
            save(desktop, "Segunda revisão desktop concorrente")
            state(desktop, "Salvo na nuvem")
            expect(mobile.locator("#sync-remote")).to_have_value(re.compile("Segunda revisão desktop concorrente"), timeout=14000)
            expect(mobile.locator("#sync-base")).to_have_value(re.compile("Origem sintética local"))
            mobile.locator("#sync-keep-local").tap()
            state(mobile, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Edição mobile offline")
            expect(desktop.locator("#notes")).to_have_value("Edição mobile offline", timeout=14000)

            # O servidor confirma, mas a resposta some. Repetir a operação não cria outra revisão.
            rpc_pattern = "**/rest/v1/rpc/antaroth_write_sheet"
            applied = []
            def lose_response(route):
                if not applied:
                    response = route.fetch()
                    applied.append(response.status)
                    route.abort()
                else:
                    route.continue_()
            initial_count = revision_count()
            if engine == "webkit":
                save(desktop, "Nova revisão confirmada")
                state(desktop, "Salvo na nuvem")
            else:
                a.route(rpc_pattern, lose_response)
                save(desktop, "Resposta perdida depois do commit")
                expect(desktop.locator("#save-status")).to_contain_text("aguardando sincronização")
                desktop.locator("#sync-retry").click()
                state(desktop, "Salvo na nuvem")
                self.assertEqual(applied, [200])
                a.unroute(rpc_pattern)
            self.assertEqual(revision_count(), initial_count + 1)

            # Reabrir sem rede mantém a ficha, a fila e a sessão da conta.
            desktop.wait_for_function("navigator.serviceWorker.controller !== null")
            self.assertTrue(desktop.evaluate("caches.match(location.pathname).then(Boolean)"))
            a.set_offline(True)
            save(desktop, "Fila persistente")
            state(desktop, "aguardando sincronização")
            # O modo offline do WebKit Linux impede a própria navegação.
            # Indisponibilidade estática e da API testa o fallback sem revogar a sessão.
            if engine == "webkit":
                fixture.data_unavailable.touch()
                server.unavailable = True
                a.set_offline(False)
            desktop.reload(wait_until="domcontentloaded")
            expect(desktop.locator("#notes")).to_have_value("Fila persistente")
            state(desktop, "aguardando sincronização")
            expect(desktop.locator("#sync-password")).to_be_hidden()
            open_sync(desktop)
            json_export = json.loads(check_backup(desktop, "json"))
            self.assertIn("Fila persistente", json.dumps(json_export))
            check_customization(json_export["data"])
            html_export = check_backup(desktop, "html")
            self.assertIn("Fila persistente", html_export)
            embedded = re.search(r'<script\b[^>]*\bid="embedded-data"[^>]*>(.*?)</script>', html_export, re.S)
            self.assertIsNotNone(embedded)
            check_customization(json.loads(embedded.group(1))["data"])
            self.assertNotIn('id="eblis-sync"', html_export)
            self.assertNotIn('id="eblis-access"', html_export)
            self.assertNotIn(fixture.anon, html_export)
            self.assertNotIn(password, html_export)
            self.assertFalse(password in json.dumps(a.storage_state()))

            published_page = site / "fichas" / "eblis.html"
            published_page.write_text(published_page.read_text().replace(
                "</head>", '<meta name="audit-test-build" content="updated"></head>'))
            if engine == "webkit":
                server.unavailable = False
                fixture.data_unavailable.unlink()
            a.set_offline(False)
            state(desktop, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Fila persistente")
            desktop.reload(wait_until="domcontentloaded")
            expect(desktop.locator('meta[name="audit-test-build"]')).to_have_attribute("content", "updated")
            expect(desktop.locator("#notes")).to_have_value("Fila persistente")
            state(desktop, "Salvo na nuvem")
            check_customization(document_on_cloud())
            open_sync(desktop)

            desktop.locator("#sync-history-panel summary").click()
            expect(desktop.locator("#sync-history option[value='1']")).to_have_count(1)
            desktop.locator("#sync-history").select_option("1")
            desktop.once("dialog", lambda dialog: dialog.accept())
            desktop.locator("#sync-history-restore").click()
            expect(desktop.locator("#notes")).to_have_value("Origem sintética local")
            state(desktop, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Origem sintética local")
            with browser.new_context(storage_state=a.storage_state(indexed_db=True)) as reopened:
                returning = reopened.new_page()
                returning.goto(url)
                expect(returning.locator("#sync-password")).to_be_hidden()
                expect(returning.locator("#notes")).to_have_value("Origem sintética local")
                state(returning, "Salvo na nuvem")

            # Force a renovação do token da aba por relógio local adiantado.
            # O próprio Auth recusa a renovação da sessão removida.
            fixture.sql(f"delete from auth.sessions where id = '{desktop_session}';")
            desktop.evaluate("window.testClock = Date.now; Date.now = () => testClock() + 120000")
            save(desktop, "Edição durante sessão expirada")
            state(desktop, "Entre novamente para enviar")
            expect(desktop.locator("#notes")).to_have_value("Edição durante sessão expirada")
            self.assertEqual(note_on_cloud(), "Origem sintética local")
            desktop.evaluate("Date.now = window.testClock")
            if not desktop.locator("#sync-password").is_visible():
                desktop.locator("#sync-open-login").click()
            login(desktop)
            state(desktop, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Edição durante sessão expirada")

            sibling = a.new_page()
            sibling.goto(url)
            expect(sibling.locator("#notes")).to_have_value("Edição durante sessão expirada")
            a.set_offline(True)
            save(desktop, "Rascunho antes de sair")
            state(desktop, "aguardando sincronização")
            desktop.locator("#sync-logout").click()
            expect(desktop.locator("#sync-password")).to_be_visible(timeout=18000)
            expect(sibling.locator("#sync-password")).to_be_visible(timeout=18000)
            self.assertEqual(note_on_cloud(), "Edição durante sessão expirada")
            a.set_offline(False)
            login(desktop)
            state(desktop, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Rascunho antes de sair")

            desktop.locator("#import-file").set_input_files({
                "name": "eblis-backup.json", "mimeType": "application/json",
                "buffer": json.dumps(json_export).encode(),
            })
            expect(desktop.locator("#review-dialog")).to_be_visible()
            desktop.locator("#confirm-review").click()
            expect(desktop.locator("#notes")).to_have_value("Fila persistente")
            state(desktop, "Salvo na nuvem")
            self.assertEqual(note_on_cloud(), "Fila persistente")
            check_customization(document_on_cloud())
            browser.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
