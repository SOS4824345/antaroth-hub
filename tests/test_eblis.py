"""Testes da ficha com dados inteiramente fictícios e origem HTTP descartável."""
import json
import os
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


class EblisTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="antaroth-eblis-test-")
        cls.addClassCleanup(cls.temp.cleanup)
        parent = Path(cls.temp.name)
        destination = parent / "antaroth-hub"
        destination.mkdir()
        repo = Path(__file__).resolve().parents[1]
        for name in ("assets", "css", "data", "js", "fichas"):
            shutil.copytree(repo / name, destination / name)
        (destination / "js" / "eblis-cloud-config.js").write_text("export const eblisCloudConfig = null;")
        shutil.copy2(repo / "index.html", destination / "index.html")
        (destination / "fixture.html").write_text("<!doctype html><title>Teste de atualização</title>")
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=parent))
        cls.addClassCleanup(cls.server.server_close)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.server.shutdown)
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/antaroth-hub/"
        cls.playwright = cls.enterClassContext(sync_playwright())
        cls.engine = getattr(cls.playwright, os.environ.get("ANTAROTH_TEST_BROWSER", "chromium"))
        cls.browser = cls.engine.launch()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(accept_downloads=True, viewport={"width": 1440, "height": 960})
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()

    def open_sheet(self):
        self.page.goto(self.url + "fichas/eblis.html")
        expect(self.page.locator("#sheet-content")).to_be_visible()

    def enter(self, selector, value, page=None):
        field = (page or self.page).locator(selector)
        field.fill(str(value))
        field.press("Tab")

    def add_record(self, name, trigger="#add-item", **advanced):
        self.page.locator(trigger).click()
        editor = self.page.locator("#record-editor")
        editor.get_by_label("Nome do registro").fill(name)
        if advanced:
            editor.get_by_text("Detalhes do item", exact=True).click()
            for label, value in advanced.items():
                field = editor.get_by_label(label, exact=True)
                if field.evaluate("(node) => node.tagName") == "SELECT":
                    field.select_option(value)
                else:
                    field.fill(str(value))
        editor.get_by_role("button", name="Salvar registro").click()
        return editor

    def import_file(self, data, html=False, confirm=True):
        text = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
        if html:
            text = """<!doctype html><img src="/arquivo-privado-nao-deve-carregar.png">
            <script>window.intruderRan = true;</script>
            <script id="embedded-data">""" + text + "</script>"
        self.page.locator("#import-file").set_input_files({
            "name": "teste.html" if html else "teste.json",
            "mimeType": "text/html" if html else "application/json",
            "buffer": text.encode(),
        })
        expect(self.page.locator("#review-dialog")).to_be_visible()
        if confirm:
            self.page.locator("#confirm-review").click()
            expect(self.page.locator("#review-dialog")).to_be_hidden()

    def test_combat_progression_dying_and_corruption(self):
        self.page.goto(self.url)
        self.page.get_by_role("button", name="Abrir ficha de Eblis").click()
        expect(self.page.locator("#sheet-content")).to_be_visible()
        self.assertEqual(self.page.locator("#skill-rows tr").count(), 24)
        for attr, value in [('FOR', 2), ('AGI', 3), ('VIG', 4), ('CAR', 3)]:
            field = self.page.get_by_label(attr, exact=True)
            field.fill(str(value))
            field.press("Tab")
        expect(self.page.locator("#life-max")).to_have_text("28")
        expect(self.page.locator("#corruption-max")).to_have_text("15")
        expect(self.page.get_by_role("checkbox", name="Proficiência em Poder")).to_be_checked()
        self.page.get_by_role("checkbox", name="Proficiência em Reflexos").check()
        expect(self.page.locator("#combat-metrics")).to_contain_text("Esquiva15")
        self.enter("#level", 2)
        expect(self.page.locator("#life-max")).to_have_text("—")
        self.page.locator("#adjustments summary").click()
        self.page.get_by_label("VIG no nível 1", exact=True).fill("2")
        self.page.get_by_label("VIG no nível 2", exact=True).fill("3")
        self.page.get_by_label("VIG no nível 2", exact=True).press("Tab")
        expect(self.page.locator("#life-max")).to_have_text("34")
        self.enter("#life", 0)
        expect(self.page.locator("#death-panel")).to_be_visible()
        expect(self.page.locator("#death-rounds")).to_have_value("")
        self.enter("#death-rounds", 4)
        self.page.locator("#advance-round").click()
        self.page.locator("#skill-roll-open").click()
        self.enter("#skill-dc", 50)
        self.page.locator("#selected-skill").select_option("acuidade")
        self.page.locator("#roll-skill").click()
        self.page.keyboard.press("Escape")
        expect(self.page.locator("#death-rounds")).to_have_value("2")
        self.enter("#corruption", 15)
        expect(self.page.locator("body")).to_have_attribute("data-dying", "")
        expect(self.page.locator("body")).to_have_attribute("data-corrupted", "")
        expect(self.page.locator("#life-track")).to_have_attribute("aria-valuetext", "0 de 34")
        expect(self.page.locator("#corruption-track")).to_have_attribute("aria-valuetext", "15 de 15")
        expect(self.page.locator("#add-item")).to_be_enabled()
        expect(self.page.locator("#skill-roll-open")).to_be_enabled()
        self.page.emulate_media(reduced_motion="reduce")
        self.assertEqual(self.page.locator(".identity-mark").evaluate("el => getComputedStyle(el).animationName"), "none")
        self.assertEqual(self.page.locator("#life-track span").evaluate("el => getComputedStyle(el).transitionDuration"), "0s")
        self.enter("#life", 1)
        expect(self.page.locator("#corruption")).to_have_value("16")
        expect(self.page.locator("body[data-dying]")).to_have_count(0)
        self.enter("#life", 1)
        expect(self.page.locator("#corruption")).to_have_value("16")
        self.enter("#corruption", 4)
        expect(self.page.locator("body[data-corrupted]")).to_have_count(0)

    def test_import_legacy_preview_history_and_no_execution(self):
        self.open_sheet()
        self.page.locator("#notes").fill("Revisão inicial fictícia")
        self.page.locator("#save-now").click()
        expect(self.page.locator("#save-status")).to_have_attribute("data-status", "saved")
        requests = []
        self.page.on("request", lambda request: requests.append(request.url))
        self.import_file({
            "nome": "Eblis", "classe": "Mártir", "nivel": "Nível 4", "AGI": 1, "vida": 2, "maxVida": 77,
            "defesa": 17, "pericias": {"Poder": {"val": 11, "attr": "CAR", "checked": True}},
            "habilidades": [{"nome": "Dogma do Sangue", "desc": "Texto fictício integral"}],
            "itens": [{"nome": "Runa de teste", "desc": "Usos: 3"}],
            "obelisco": [{"nome": "Registro de teste", "desc": "Texto integral"}],
            "extraFicticio": {"origem": "teste"},
        }, html=True, confirm=False)
        review = self.page.locator("#review-dialog")
        expect(review).to_contain_text("PV máximos: 77")
        expect(review).to_contain_text("Poder: 11")
        self.assertFalse(self.page.evaluate("Boolean(window.intruderRan)"))
        self.assertFalse(any("arquivo-privado" in url for url in requests))
        self.page.locator("#confirm-review").click()
        expect(review).to_be_hidden()
        expect(self.page.locator("#life-max")).to_have_text("77")
        expect(self.page.locator("#dogma-ledger")).to_contain_text("— / 3")
        sheet = self.page.evaluate("""async () => (await (await import('../js/sheets.js')).loadSheet('eblis')).data""")
        self.assertEqual(sheet["legacy"]["extraFicticio"], {"origem": "teste"})
        self.assertIsNone(sheet["entries"][0]["remainingUses"])
        self.assertEqual(sheet["entries"][0]["maxUses"], 3)
        self.assertEqual(sheet["dogmas"]["sangue"]["description"], "Texto fictício integral")
        self.page.locator("#history").select_option("1")
        self.page.locator("#restore").click()
        expect(review).to_contain_text("Revisar recuperação")
        self.page.locator("#confirm-review").click()
        expect(self.page.locator("#notes")).to_have_value("Revisão inicial fictícia")
        history = self.page.evaluate("""async () => (await (await import('../js/sheets.js')).listSheetVersions('eblis')).map(row => row.revision)""")
        self.assertEqual(history, [3, 2, 1])

    def test_dogmas_spells_and_item_controls(self):
        self.open_sheet()
        self.import_file({
            "nome": "Eblis", "nivel": 5, "CAR": 2,
            "habilidades": [{"nome": "Dogma da Dor", "desc": "Teste"}, {"nome": "Dogma da Fome", "desc": "Teste"}],
            "runas": [{"nome": "Runa fictícia", "usosMaximos": 3, "usosRestantes": 3}],
        })
        pain = self.page.locator('[data-key="dor"]')
        pain.locator(":scope > summary").click()
        pain.get_by_label("Usos restantes · Dor").fill("2")
        pain.get_by_label("Usos restantes · Dor").press("Tab")
        pain.get_by_role("button", name="Registrar uso e ativar").click()
        expect(pain).to_contain_text("1 / 2")
        pain.get_by_role("button", name="Registrar manutenção").click()
        expect(pain).to_contain_text("manutenções registradas: 1")
        pain.get_by_role("button", name="Encerrar efeito").click()
        expect(pain).not_to_contain_text("Efeito ativo")
        rune = self.page.locator("#inventory-items .record").filter(has_text="Runa fictícia")
        rune.locator(":scope > summary").click()
        rune.get_by_text("Conjuração", exact=True).click()
        rune.get_by_label("Usos gastos").fill("2")
        rune.get_by_label("Total de Poder").fill("1")
        expect(rune.locator(".cast-controls")).to_contain_text("DT do teste 18")
        expect(rune.locator(".cast-controls")).to_contain_text("DT de resistência 15")
        rune.get_by_role("button", name="Registrar conjuração").click()
        expect(rune.locator(".cast-controls [role=status]")).to_contain_text("Corrupção gerada: 1")
        expect(rune.locator(".cast-controls")).to_contain_text("Saldo: 1/3")
        self.page.locator("#rite-tools > summary").click()
        self.page.locator("#long-rest").click()
        expect(rune.locator(".cast-controls")).to_contain_text("Saldo: 1/3")
        self.add_record("Item fictício", **{"Quantidade": 2, "Espaços por unidade": 2})
        expect(self.page.locator("#inventory-status")).to_contain_text("5 de 6")
        self.page.get_by_role("button", name="Editar Item fictício").click()
        self.page.once("dialog", lambda modal: modal.accept())
        self.page.locator("#record-editor").get_by_role("button", name="Remover").click()
        expect(self.page.locator("#inventory-status")).to_contain_text("1 de 6")

    def test_export_offline_reopen_edit_and_export_again(self):
        self.open_sheet()
        self.page.locator("#notes").fill("Ficção </script> em arquivo local")
        with self.page.expect_download() as json_download:
            self.page.locator("#export-json").click()
        exported = json.loads(json_download.value.path().read_bytes())
        self.assertEqual(exported["data"]["notes"], "Ficção </script> em arquivo local")
        with self.page.expect_download() as html_download:
            self.page.locator("#export-html").click()
        target = Path(self.temp.name) / "ficha-ficticia-offline.html"
        html_download.value.save_as(target)
        offline = self.browser.new_context(accept_downloads=True, offline=True)
        self.addCleanup(offline.close)
        local = offline.new_page()
        external = []
        local.on("request", lambda request: external.append(request.url) if request.url.startswith(("http:", "https:")) else None)
        local.goto(target.as_uri())
        expect(local.locator("#notes")).to_have_value("Ficção </script> em arquivo local")
        expect(local.locator("#save-status")).to_contain_text("Cópia offline")
        self.enter("#life", 12, local)
        with local.expect_download() as second_download:
            local.locator("#export-html").click()
        target_updated = Path(self.temp.name) / "ficha-ficticia-offline-atualizada.html"
        second_download.value.save_as(target_updated)
        local.goto(target_updated.as_uri())
        expect(local.locator("#life")).to_have_value("12")
        self.assertEqual(external, [])
        expect(self.page.locator("#life")).to_have_value("")

    def test_manual_reconstruction_and_fasting(self):
        self.open_sheet()
        self.page.get_by_role("checkbox", name="Proficiência em Reflexos").check()
        expect(self.page.locator("#combat-metrics")).to_contain_text("Esquiva12")
        self.page.locator("#dogma-catalog > summary").click()
        self.page.get_by_label("Fome · Nv 1", exact=True).check()
        ritual = self.page.locator('[data-key="fome"]')
        ritual.locator(":scope > summary").click()
        ritual.get_by_role("button", name="Registrar condição de Fome").click()
        expect(self.page.locator("#reaction-note")).to_contain_text("Esquiva indisponível")
        ritual.get_by_role("button", name="Encerrar condição de Fome").click()
        expect(self.page.locator("#combat-metrics")).to_contain_text("Esquiva12")
        expect(self.page.locator("#progression-table li")).to_have_count(15)
        self.enter("#level", 15)
        expect(self.page.locator("#class-abilities")).to_contain_text("Contato Extraplanar")
        expect(self.page.locator("#dogma-count")).to_contain_text("1/12")
        group = self.page.locator("#inventory-items")
        for name in ("Primeiro registro", "Segundo registro"):
            self.add_record(name)
        self.page.get_by_role("button", name="Editar Segundo registro").click()
        self.page.locator("#record-editor").get_by_role("button", name="Subir").click()
        expect(group.locator(".record > summary").first).to_have_text("Segundo registro")

    def test_filled_version_one_read_without_rewriting_and_capacity_transitions(self):
        self.page.goto(self.url + "fixture.html")
        established = self.page.evaluate("""async () => {
          const {newSheet} = await import('./js/eblis-rules.js');
          const {saveSheet} = await import('./js/sheets.js');
          const sheet = newSheet();
          sheet.notes = 'Ficha fictícia preenchida';
          sheet.resources.level = 5;
          sheet.skills.reflexos = {trained:true, modifier:2, override:7};
          sheet.entries = [
            {id:'six-pack', category:'item', quantity:4, note:'Campo particular'},
            {id:'bundle', category:'rune', quantity:2, inBag:true, maxUses:3, remainingUses:2, description:'Texto fictício'},
            {id:'spell', category:'magic', maxUses:1},
            {id:'weapon', category:'weapon'},
            {id:'gift', category:'ability', name:'Habilidade fictícia', description:'Descrição personalizada'},
            {id:'missing', category:'magic', quantity:0, name:'Magia não portada'}
          ];
          return await saveSheet('eblis', sheet, 0);
        }""")
        self.open_sheet()
        expect(self.page.locator("#inventory-status")).to_contain_text("6 de 6 espaços ocupados")
        expect(self.page.locator("#rune-bag-status")).to_have_text("2/4 runas")
        expect(self.page.locator("#acquired-records")).to_contain_text("Habilidade fictícia")
        saved = self.page.evaluate("async () => (await (await import('../js/sheets.js')).loadSheet('eblis'))")
        self.assertEqual(saved, established)

        editor = self.add_record("Objeto sem espaço disponível")
        expect(editor).to_be_visible()
        expect(editor.locator("#editor-feedback")).to_contain_text("não tem espaços suficientes")
        self.page.keyboard.press("Escape")
        rune = self.page.locator('[data-key="record-1"]')
        rune.locator(":scope > summary").click()
        rune.get_by_role("button", name="Mover ao inventário").click()
        expect(self.page.locator("#inventory-feedback")).to_contain_text("não tem espaços suficientes")
        self.assertEqual(rune.count(), 1)
        for level, capacity, excess in [(2, None, 2), (3, "2/2", 0), (5, "2/4", 0)]:
            self.enter("#level", level)
            if capacity:
                expect(self.page.locator("#rune-bag-status")).to_contain_text(capacity)
            else:
                expect(self.page.locator("#rune-bag")).to_be_hidden()
            expect(self.page.locator("#inventory-status")).to_contain_text(f"{6 + excess} de 6")
            self.assertEqual(rune.count(), 1)
        self.enter("#level", 6)
        missing = self.page.locator('[data-key="record-5"]')
        missing.locator(":scope > summary").click()
        expect(missing.get_by_role("button", name="Consumir Arcano")).to_have_count(0)
        spell = self.page.locator('[data-key="record-2"]')
        spell.locator(":scope > summary").click()
        spell.get_by_role("button", name="Consumir Arcano").click()
        expect(self.page.locator("#inventory-status")).to_contain_text("5 de 6")
        expect(spell.locator(".record-count")).to_contain_text("—/2 usos")
        self.page.locator("#save-now").click()
        expect(self.page.locator("#save-status")).to_have_attribute("data-status", "saved")
        current = self.page.evaluate("async () => (await (await import('../js/sheets.js')).loadSheet('eblis')).data")
        self.assertEqual([item["id"] for item in current["entries"]], [item["id"] for item in established["data"]["entries"]])
        self.assertEqual(current["entries"][0]["note"], "Campo particular")
        self.assertEqual(current["skills"], established["data"]["skills"])

    def test_single_inventory_transfer_and_optional_controls(self):
        self.open_sheet()
        expect(self.page.locator(".skills thead th")).to_have_count(4)
        expect(self.page.get_by_role("button", name="Rolar Acuidade")).to_have_count(0)
        intelligence = self.page.get_by_label("INT", exact=True)
        intelligence.fill("3")
        intelligence.press("Tab")
        self.page.get_by_label("Atributo de Artes e ofícios", exact=True).select_option("INT")
        arts = self.page.get_by_role("row").filter(has_text="Artes e ofícios")
        expect(arts.locator("output")).to_have_text("3")
        self.page.locator("#skill-advanced-open").click()
        self.page.locator("#selected-skill").select_option("artes")
        adjustment = self.page.get_by_label("Modificador", exact=True)
        adjustment.fill("2")
        adjustment.press("Tab")
        self.page.keyboard.press("Escape")
        expect(arts.locator("output")).to_have_text("5")
        self.enter("#level", 3)
        self.add_record("Runa avulsa", **{"Tipo": "rune"})
        row = self.page.locator("[data-key='record-0']")
        row.locator(":scope > summary").click()
        row.get_by_role("button", name="Mover para a bolsa").click()
        expect(self.page.locator("#inventory-status")).to_contain_text("0 de 6")
        expect(self.page.locator("#rune-bag-status")).to_have_text("1/2 runas")
        self.assertEqual(row.count(), 1)
        row.get_by_role("button", name="Mover ao inventário").click()
        expect(self.page.locator("#inventory-status")).to_contain_text("1 de 6")
        self.assertEqual(row.count(), 1)
        self.add_record("Habilidade nova", trigger="#add-ability")
        expect(self.page.locator("#acquired-records")).to_contain_text("Habilidade nova")

    def test_persistent_profile_and_conflict(self):
        profile = tempfile.TemporaryDirectory(prefix="perfil-ficticio-eblis-")
        self.addCleanup(profile.cleanup)
        online = self.engine.launch_persistent_context(profile.name)
        try:
            first = online.pages[0]
            first.goto(self.url + "fichas/eblis.html")
            first.locator("#notes").fill("Rascunho fictício persistente")
            first.locator("#save-now").click()
            expect(first.locator("#save-status")).to_have_attribute("data-status", "saved")
        finally:
            online.close()
        online = self.engine.launch_persistent_context(profile.name)
        try:
            first = online.pages[0]
            first.goto(self.url + "fichas/eblis.html")
            expect(first.locator("#notes")).to_have_value("Rascunho fictício persistente")
            second = online.new_page()
            second.goto(self.url + "fichas/eblis.html")
            expect(second.locator("#notes")).to_have_value("Rascunho fictício persistente")
            first.locator("#notes").fill("Revisão mais recente")
            first.locator("#save-now").click()
            expect(first.locator("#save-status")).to_have_attribute("data-status", "saved")
            second.locator("#notes").fill("Rascunho da aba antiga")
            second.locator("#save-now").click()
            expect(second.locator("#save-status")).to_have_attribute("data-status", "conflict")
            expect(second.locator("#notes")).to_have_value("Rascunho da aba antiga")
            expect(second.locator("#load-latest")).to_be_visible()
            first.reload()
            expect(first.locator("#notes")).to_have_value("Revisão mais recente")
        finally:
            online.close()

    def test_existing_data_survives_site_update(self):
        self.page.goto(self.url + "fixture.html")
        self.page.evaluate("""() => new Promise((resolve, reject) => {
          const open = indexedDB.open('antaroth-hub', 1);
          open.onupgradeneeded = () => {
            open.result.createObjectStore('preferences');
            open.result.createObjectStore('characterSheets', {keyPath: 'characterId'});
          };
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction(['preferences','characterSheets'], 'readwrite');
            tx.objectStore('preferences').put(true, 'reduceMotion');
            tx.objectStore('characterSheets').put({characterId:'eblis', vida: 8, maxVida: 51, anotacoes:'Registro de atualização'});
            tx.oncomplete = () => { db.close(); resolve(); };
            tx.onabort = () => { db.close(); reject(tx.error); };
          };
        })""")
        self.open_sheet()
        expect(self.page.locator("#life-max")).to_have_text("51")
        expect(self.page.locator("#notes")).to_have_value("Registro de atualização")
        expect(self.page.locator("html")).to_have_attribute("data-motion", "reduced")
        self.page.reload()
        expect(self.page.locator("#life")).to_have_value("8")
        stored = self.page.evaluate("""async () => {
          const shared = await import('../js/sheets.js');
          const current = await shared.loadSheet('eblis');
          const safety = await shared.getSheetSafetyBackup('eblis', 'migration');
          return [current.revision, safety.record.maxVida];
        }""")
        self.assertEqual(stored, [1, 51])


if __name__ == "__main__":
    unittest.main(verbosity=2)
