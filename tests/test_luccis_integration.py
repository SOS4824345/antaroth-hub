"""Autenticação, projeção, comunicações e isolamento de Luccis na fixture descartável."""
from contextlib import ExitStack
from functools import partial
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from uuid import UUID

from playwright.sync_api import expect, sync_playwright
from site_publico import prepare_release
from test_eblis_sync_browser import QuietHandler
from test_observatorio_api import OBSERVER_IDENTIFIER, SHEETS, WRITE, observe, write_payload
from test_supabase_pilot import Fixture


def luccis():
    return {
        "luccisVersion": 1,
        "resources": dict(level=2, life=None, corruption=None),
        "attributes": dict.fromkeys(("FOR", "AGI", "VIG", "INT", "SEN", "CAR")),
        "overrides": dict.fromkeys(("lifeMax", "corruptionMax", "defense", "dodge", "block", "bp", "speed", "inventory")),
        "skills": {}, "entries": [], "conditions": "", "notes": "",
        "initialStrength": None, "vigorByLevel": {}, "dodgeMode": "class",
        "soul": dict(balance=None, maximum=None, reactionUsed=False, parryUsed=False, powerUsed=False, victoryUses=0,
                     transcending=False, recorded=None, absorbed=[], armor=[], observations=[], bond=""),
    }


class LuccisIntegrationTest(unittest.TestCase):
    def test_sheet_isolation_projection_and_communication_receipt(self):
        with ExitStack() as resources:
            fixture = resources.enter_context(Fixture())
            account, password = fixture.create_confirmed_user("luccis@antaroth.invalid")
            self.assertEqual(fixture.link("luccis", account), "luccis")
            stranger_id, stranger_password = fixture.create_confirmed_user("nyara@antaroth.invalid")
            self.assertEqual(fixture.link("nyara", stranger_id), "nyara")
            _, session = fixture.login("luccis@antaroth.invalid", password)
            _, stranger = fixture.login("nyara@antaroth.invalid", stranger_password)
            owner_token, stranger_token = session["access_token"], stranger["access_token"]
            self.assertEqual(fixture.api(SHEETS + "?character_id=eq.luccis", token=stranger_token), (200, []))

            data = luccis()
            response, empty = fixture.api(WRITE, "POST", write_payload("luccis", data), owner_token)
            self.assertEqual((response, empty["message"]), (400, "EMPTY_SHEET_DOCUMENT"))
            self.assertEqual(fixture.sql("select revision from public.antaroth_sheets where character_id='luccis'"), "0")
            malformed = luccis()
            malformed["soul"]["armor"] = ["Frio", "Frio"]
            status, error = fixture.api(WRITE, "POST", write_payload("luccis", malformed), owner_token)
            self.assertEqual((status, error["message"]), (400, "INVALID_SHEET_DOCUMENT"))

            data["resources"].update(life=18, corruption=3)
            data["attributes"].update(FOR=2, VIG=1, AGI=3, INT=1, CAR=1)
            data["soul"].update(balance=5, armor=["Frio"], observations=[
                {"kind": "soul", "target": "Alvo fictício", "note": "Observação fictícia"}
            ])
            data["entries"] = [{"id": "carga", "kind": "item", "name": "Carga fictícia", "description": "",
                                "quantity": 3, "spaces": 3}]
            response, saved = fixture.api(WRITE, "POST", write_payload("luccis", data), owner_token)
            self.assertEqual(response, 200, saved)
            self.assertEqual(saved["status"], "saved")
            self.assertNotEqual(fixture.api(WRITE, "POST", write_payload("luccis", data), stranger_token)[0], 200)
            self.assertEqual(observe(fixture, owner_token)[0], 403)

            alice, alice_password = fixture.create_confirmed_user(OBSERVER_IDENTIFIER)
            fixture.sql(f"""
                insert into antaroth_private.observatory_operator (user_id) values ('{UUID(alice)}');
                insert into antaroth_private.sheet_read_grants (reader_id, character_id)
                values ('{UUID(alice)}', 'luccis');
            """)
            folder = resources.enter_context(TemporaryDirectory(prefix="luccis-observatorio-"))
            site = Path(folder) / "antaroth"
            prepare_release(site, "comunicacoes")
            for character in ("nyara", "lexoh"):
                (site / "js" / f"{character}-cloud-config.js").write_text(f"export const {character}CloudConfig = null;")
            (site / "js" / "eblis-cloud-config.js").write_text("export const eblisCloudConfig = null;\n")
            config = {"url": fixture.url, "publishableKey": fixture.anon, "communications": True}
            (site / "js/luccis-cloud-config.js").write_text("export const luccisCloudConfig = " + json.dumps(config))
            (site / "observatorio/camara/config.js").write_text("export const observerConfig = " + json.dumps({**config, "luccis": True}))
            server = resources.enter_context(ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=folder)))
            Thread(target=server.serve_forever, daemon=True).start()
            resources.callback(server.shutdown)
            hub = f"http://127.0.0.1:{server.server_port}/antaroth/"

            playwright = resources.enter_context(sync_playwright())
            engine = os.environ.get("ANTAROTH_TEST_BROWSER", "chromium")
            executable = os.environ.get("ANTAROTH_WEBKIT_EXECUTABLE") if engine == "webkit" else None
            browser = resources.enter_context(getattr(playwright, engine).launch(executable_path=executable))
            observer_context = resources.enter_context(browser.new_context(viewport={"width": 1440, "height": 950}, reduced_motion="reduce"))
            player_context = resources.enter_context(browser.new_context(viewport={"width": 1440, "height": 950}))
            # No namespace sem interface externa, o Chromium pode reportar offline mesmo com o loopback disponível.
            player_context.add_init_script("Object.defineProperty(navigator, 'onLine', { get: () => true })")
            observer_context.route("**/*", lambda route: route.continue_()
                                   if route.request.url.startswith((hub, fixture.url + "/")) else route.abort())
            player_context.route("**/*", lambda route: route.continue_()
                                 if route.request.url.startswith((hub, fixture.url + "/")) else route.abort())
            observer = observer_context.new_page()
            observer.goto(hub + "observatorio/?motion=still")
            observer.locator("#watch-password").fill(alice_password)
            observer.locator("#watch-enter").click()
            observer.locator('[data-observe="luccis"]').click()
            expect(observer.locator("#reef-life")).to_have_text("18")
            expect(observer.locator("#reef-condition")).to_contain_text("Sobrecarga")
            observer.locator("[data-open-sheet]").click()
            projection = observer.get_by_role("dialog", name="Consulta somente leitura")
            expect(projection.get_by_role("heading", name="Luccis")).to_be_visible()
            expect(projection).to_contain_text("Escolhido · Nível 2")
            expect(projection).to_contain_text("4,5 m")
            self.assertEqual(projection.locator("input, textarea, select").count(), 0)
            projection.get_by_role("button", name="Fechar ficha").click()

            observer.locator("#watch-comms-open").click()
            observer.locator("#watch-comms-to").select_option("luccis")
            observer.locator("#watch-comms-text").fill("Recado fictício para Luccis")
            observer.locator("#watch-comms-send").click()
            expect(observer.locator("#watch-comms-list")).to_contain_text("Recado fictício para Luccis")
            endpoint = "/rest/v1/rpc/antaroth_comms_inbox"
            status, inbox = fixture.api(endpoint, "POST", {"p_character_id": "luccis"}, owner_token)
            self.assertEqual(status, 200)
            self.assertEqual([row["body"] for row in inbox], ["Recado fictício para Luccis"])

            player = player_context.new_page()
            inbox_statuses = []
            player.on("response", lambda response: inbox_statuses.append(response.status) if endpoint in response.url else None)
            player.goto(hub + "fichas/luccis.html")
            player.locator("#sync-password").fill(password)
            player.locator("#sync-login").click()
            expect(player.locator("#soul-balance")).to_have_value("5")
            player.get_by_role("button", name="Mensagens").click()
            try:
                expect(player.locator(".inbox-summary")).to_have_count(1, timeout=12000)
            except AssertionError as error:
                self.fail(f"{error}\nInbox HTTP {inbox_statuses}. Estado: {player.locator('.inbox-status').text_content()}. "
                          f"Página visível: {player.evaluate('!document.hidden')}.")
            player.locator(".inbox-summary").click()
            expect(player.locator(".inbox-body")).to_have_text("Recado fictício para Luccis")
            player.get_by_role("button", name="Confirmar leitura").click()
            expect(player.locator(".inbox-read")).to_have_text("Leitura confirmada")
            expect(observer.locator("#watch-comms-list")).to_contain_text("Luccis · Leitura confirmada", timeout=12000)
            self.assertEqual(fixture.sql("select revision from public.antaroth_sheets where character_id='luccis'"), "1")


if __name__ == "__main__":
    unittest.main()
