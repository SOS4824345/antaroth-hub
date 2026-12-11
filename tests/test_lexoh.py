"""Teste HTTP da Prometida com dados fictícios, além da regressão da Nyara."""
import json
import re
from pathlib import Path
import tempfile
import unittest

from playwright.sync_api import expect
import test_nyara


class LexohSheetTest(test_nyara.NyaraSheetTest):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        (cls.site / "js" / "lexoh-cloud-config.js").write_text("export const lexohCloudConfig = null;")

    def test_lexoh_mobile_at_every_width(self):
        for width in (320, 360, 390, 430):
            with self.subTest(width=width), self.mobile(width) as context:
                page = context.new_page()
                page.goto(self.hub)
                page.get_by_role("radio", name="Lexo’h", exact=True).tap()
                page.get_by_role("button", name="Abrir ficha de Lexo’h").tap()
                expect(page.get_by_role("heading", name="Lexo’h", exact=True)).to_be_visible()
                nav = page.get_by_role("navigation", name="Navegação da ficha")
                expect(nav).to_be_visible()
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
                expect(page.locator("#life")).to_have_value("")
                expect(page.locator("#mist-balance")).to_have_value("")
                page.get_by_label("Nível", exact=True).fill("6")
                page.locator("#mist-balance").fill("4")
                page.locator("#mist-balance").blur()
                page.get_by_role("button", name="Ataque Oportuno", exact=True).tap()
                modal = page.get_by_role("dialog", name="Ataque Oportuno")
                expect(modal).to_be_visible()
                modal.get_by_role("checkbox").check()
                modal.get_by_role("button", name="Confirmar", exact=True).tap()
                expect(page.locator("#class-action-result")).to_contain_text("dano do mesmo tipo")
                modal.get_by_role("button", name="Fechar").tap()
                expect(page.locator("#mist-balance")).to_have_value("3")
                nav.get_by_role("link", name="Perícias").tap()
                expect(page.locator(".skill")).to_have_count(24)
                expect(page.get_by_label("Atributo de Crime")).to_have_value("combined")
                expect(page.get_by_label("Proficiência em Luta")).to_be_disabled()
                expect(page.get_by_label("Proficiência em Luta")).to_be_checked()
                if width == 320:
                    page.get_by_role("button", name="Ajustes de perícia").tap()
                    dialog = page.get_by_role("dialog", name="Ajustes de perícia")
                    dialog.get_by_label("Perícia", exact=True).select_option("crime")
                    dialog.get_by_label("Valor fixo", exact=True).fill("9")
                    dialog.get_by_role("button", name="Fechar").tap()
                    expect(page.get_by_label("Total de Crime")).to_have_text("+9")
                    expect(page.get_by_label("Atributo de Crime")).to_have_value("combined")
                page.get_by_label("INT", exact=True).fill("3")
                expect(page.locator("#mist-maximum")).to_have_text("/ 13")
                nav.get_by_role("link", name="Habilidades").tap()
                expect(page.locator("#class-abilities")).to_contain_text("Emboscada")
                expect(page.locator("#class-abilities")).not_to_contain_text("Intangível")
                expect(page.locator("#life")).to_be_visible()
                expect(page.locator("#mist-balance")).to_be_visible()
                if width == 390:
                    page.set_viewport_size({"width":844,"height":390})
                    expect(nav).to_be_visible()
                    self.assertEqual(page.locator(".chart-columns").evaluate("el => getComputedStyle(el).display"), "contents")
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))

    def test_lexoh_keyboard_states_and_roll(self):
        with self.mobile(390) as context:
            page = context.new_page()
            page.goto(self.hub + "fichas/lexoh.html")
            nav = page.locator("#mobile-nav")
            expect(nav).to_be_visible()
            page.get_by_label("Nível", exact=True).fill("3")
            life = page.locator("#life")
            life.tap()
            page.set_viewport_size({"width":390,"height":510})
            expect(page.locator("html")).to_have_attribute("data-sheet-keyboard", "")
            expect(nav).to_be_hidden()
            expect(life).to_be_in_viewport()
            page.keyboard.insert_text("0")
            life.blur()
            page.set_viewport_size({"width":390,"height":844})
            expect(page.locator("#critical")).to_contain_text("Morrendo")
            page.get_by_text("Ajustes de combate", exact=True).tap()
            page.get_by_label("Corrupção máxima", exact=True).fill("8")
            page.locator("#corruption").fill("8")
            expect(page.locator("#critical")).to_contain_text("Corrupção máxima")
            nav.get_by_role("link", name="Perícias").tap()
            page.get_by_label("AGI", exact=True).fill("3")
            nav.get_by_role("link", name="Combate").tap()
            page.get_by_role("button", name="Rolar perícia").tap()
            roll = page.get_by_role("dialog", name="Rolar perícia")
            expect(roll).to_be_visible()
            roll.get_by_label("Perícia", exact=True).select_option("furtividade")
            page.locator("#roll-form button[type='submit']").tap()
            expect(page.locator("#roll-result")).to_have_text(re.compile(r"d20 \d+/\d+ \+ 7 = \d+\."))
            expect(page.locator("#roll-dialog")).to_be_visible()

    def test_lexoh_overload_uses_celeridade_and_requests_sorrateira_ruling(self):
        with self.mobile(390) as context:
            page = context.new_page()
            page.add_init_script("Math.random = () => 0.5;")
            page.goto(self.hub + "fichas/lexoh.html")
            page.get_by_label("Nível", exact=True).fill("3")
            nav = page.locator("#mobile-nav")
            nav.get_by_role("link", name="Perícias").tap()
            for attribute in ("FOR", "AGI", "INT"):
                page.get_by_label(attribute, exact=True).fill("2")
            nav.get_by_role("link", name="Inventário").tap()
            page.get_by_role("button", name="Adicionar item").tap()
            editor = page.locator("#record-editor")
            editor.get_by_label("Nome", exact=True).fill("Carga de prova")
            editor.get_by_label("Quantidade", exact=True).fill("3")
            editor.get_by_label("Espaços por unidade", exact=True).fill("3")
            editor.get_by_role("button", name="Salvar registro").tap()
            expect(page.locator("#inventory-total")).to_contain_text("9 espaços ocupados · capacidade normal 8")
            expect(page.locator("#inventory-warning")).to_contain_text("6 m")
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))

            edit = page.get_by_role("button", name="Editar Carga de prova")
            edit.tap()
            editor.get_by_label("Quantidade", exact=True).fill("2")
            editor.get_by_label("Espaços por unidade", exact=True).fill("5")
            editor.get_by_role("button", name="Salvar registro").tap()
            expect(page.locator("#inventory-total")).to_contain_text("10 espaços ocupados")
            edit.tap()
            editor.get_by_label("Quantidade", exact=True).fill("1")
            editor.get_by_label("Espaços por unidade", exact=True).fill("11")
            editor.get_by_role("button", name="Salvar registro").tap()
            expect(page.locator("#record-feedback")).to_contain_text("ocupação")
            editor.get_by_role("button", name="Cancelar").tap()

            nav.get_by_role("link", name="Combate").tap()
            expect(page.locator("#combat-stats")).to_contain_text("6 m")
            page.get_by_role("button", name="Rolar perícia").tap()
            roll = page.locator("#roll-dialog")
            picker = roll.get_by_label("Perícia", exact=True)
            submit = roll.get_by_role("button", name="Rolar", exact=True)
            result = roll.locator("#roll-result")
            picker.select_option("luta")
            submit.tap()
            expect(result).to_have_text("d20 11/11 + 4 = 15.")
            picker.select_option("furtividade")
            submit.tap()
            expect(result).to_contain_text("Selecione o modo decidido pela mestra")
            roll.get_by_label("Rolagem").select_option("normal")
            submit.tap()
            expect(result).to_have_text("d20 11 + 6 = 17.")

            roll.get_by_role("button", name="Fechar").tap()
            nav.get_by_role("link", name="Inventário").tap()
            edit.tap()
            editor.get_by_label("Espaços por unidade", exact=True).fill("4")
            editor.get_by_role("button", name="Salvar registro").tap()
            expect(page.locator("#inventory-total")).to_contain_text("8 espaços ocupados")
            expect(page.locator("#inventory-warning")).to_be_hidden()
            nav.get_by_role("link", name="Combate").tap()
            expect(page.locator("#combat-stats")).to_contain_text("12 m")

    def test_lexoh_legacy_import_offline_backup_and_reopen(self):
        with self.browser.new_context(viewport={"width": 1360, "height": 900}, accept_downloads=True) as context:
            page = context.new_page()
            page.goto(self.hub + "fichas/lexoh.html")
            expect(page.get_by_role("heading", name="Lexo’h", exact=True)).to_be_visible()
            expect(page.locator("#mobile-nav")).to_be_hidden()
            payload = json.dumps({"nome":"Lexo’h","classe":"Prometida","nivel":6,"vida":17,"INT":3,
                                  "anotacoes":"Um registro fictício"}).encode()
            html = b'<script>document.title="executado"</script><script id="embedded-data">' + payload + b'</script>'
            page.locator("#import-file").set_input_files({"name":"legado.html","mimeType":"text/html","buffer":html})
            expect(page.locator("#backup-preview")).to_contain_text("Um registro fictício")
            self.assertNotEqual(page.title(), "executado")
            page.locator("#apply-backup").click()
            expect(page.locator("#life")).to_have_value("17")
            expect(page.locator("#mist-balance")).to_have_value("")
            page.reload()
            expect(page.locator("#life")).to_have_value("17")
            page.locator("#export-json").click()
            with page.expect_download() as download:
                page.locator("#download-file").click()
            backup = json.loads(download.value.path().read_bytes())
            self.assertEqual(backup["characterId"], "lexoh")
            self.assertEqual(backup["data"]["lexohVersion"], 1)
            page.locator("#export-html").click()
            with page.expect_download() as download_html:
                page.get_by_role("link", name="Baixar HTML", exact=True).click()
            with tempfile.TemporaryDirectory() as folder:
                file = Path(folder) / "lexoh.html"
                download_html.value.save_as(file)
                offline = context.new_page()
                context.set_offline(True)
                offline.goto(file.as_uri())
                expect(offline.locator("#life")).to_have_value("17")
                offline.locator("#mist-balance").fill("3")
                offline.locator("#mist-balance").blur()
                offline.locator("#export-json").click()
                with offline.expect_download() as reexport:
                    offline.locator("#download-file").click()
                self.assertEqual(json.loads(reexport.value.path().read_bytes())["data"]["mist"]["balance"], 3)
            context.set_offline(False)


if __name__ == "__main__":
    unittest.main()
