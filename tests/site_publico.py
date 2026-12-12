"""Gera o pacote estático usado na prévia local e no GitHub Pages."""

from argparse import ArgumentParser
from pathlib import Path
from shutil import copyfile


ROOT = Path(__file__).resolve().parents[1]
PLAYERS = ("eblis", "nyara", "lexoh")
PUBLIC_FILES = (
    ".nojekyll", "index.html", "eblis-offline-worker.js",
    "fichas/eblis.html", "fichas/nyara.html", "fichas/lexoh.html",
    "fichas/luccis.html", "assets/art/luccis-astrum.webp", "css/luccis.css",
    "assets/art/fibra.webp", "assets/art/diagrama.webp", "assets/art/torres.webp",
    "assets/fonts/cormorant-garamond-latin.woff2", "assets/fonts/OFL-Cormorant-Garamond.txt",
    "assets/fonts/cinzel-latin.woff2", "assets/fonts/OFL-Cinzel.txt",
    "css/hub.css", "css/character-symbol.css", "css/themes.css",
    "css/eblis.css", "css/nyara.css", "css/lexoh.css", "css/comms.css", "css/observatorio-comms.css",
    "css/observatorio.css", "css/observatorio-sheet-view.css",
    "data/characters.js",
    "js/hub.js", "js/characters.js", "js/settings.js", "js/storage.js", "js/wheel.js", "js/wheel-art.js",
    "js/eblis-dom.js", "js/eblis-import.js", "js/eblis-rules.js", "js/sheet-format.js", "js/sheet-inventory.js",
    "js/lexoh-rules.js", "js/nyara-rules.js",
    "js/luccis-rules.js", "js/luccis-abilities.js", "js/luccis-page.js",
    "js/luccis-online.js", "js/luccis-offline.js", "js/luccis-cloud-config.js",
    "js/character-comms.js", "js/observatorio-comms.js",
    "js/character-sheet-online.js", "js/character-sheet-offline.js",
    "js/eblis-online.js", "js/eblis-offline.js", "js/nyara-online.js", "js/nyara-offline.js",
    "js/lexoh-online.js", "js/lexoh-offline.js",
    "js/eblis-page.js", "js/nyara-page.js", "js/lexoh-page.js",
    "js/eblis-export.js", "js/eblis-combat.js", "js/eblis-liturgy.js", "js/eblis-mobile.js", "js/eblis-records.js",
    "js/eblis-cloud-api.js", "js/eblis-sync.js", "js/eblis-sync-session.js", "js/eblis-sync-store.js",
    "js/eblis-cloud-config.js", "js/nyara-cloud-config.js", "js/lexoh-cloud-config.js",
    "js/lexoh-import.js", "js/nyara-archive.js", "js/sheets.js", "js/sheet-autosave.js", "js/sheet-local-session.js",
    "js/observatorio.js", "js/observatorio-eye.js", "js/observatorio-selo.js",
    "js/observatorio-api.js", "js/observatorio-sheet-view.js", "js/observatorio-vigilancia.js",
    "observatorio/index.html",
    "observatorio/camara/index.html", "observatorio/camara/style.css", "observatorio/camara/campo.js",
    "observatorio/camara/esferas.css", "observatorio/camara/config.js",
)


def copy_public_files(site):
    site.mkdir(parents=True)
    for name in PUBLIC_FILES:
        source = ROOT / name
        if source.resolve() != source or not source.is_file():
            raise ValueError(f"Recurso público inválido: {name}")
        destination = site / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        copyfile(source, destination)


def prepare_release(site, mode):
    copy_public_files(site)
    if mode == "fichas":
        return
    communications = "true" if mode == "comunicacoes" else "false"
    luccis = ", luccis: true" if mode == "comunicacoes" else ""
    (site / "observatorio/camara/config.js").write_text(
        "import { eblisOfficialConfig } from '../../js/eblis-cloud-config.js';\n"
        f"export const observerConfig = {{ ...eblisOfficialConfig, communications: {communications}{luccis} }};\n",
        encoding="utf-8",
    )
    if mode == "comunicacoes":
        for character in PLAYERS:
            path = site / f"js/{character}-cloud-config.js"
            exported = f"export const {character}CloudConfig"
            original = f"{exported} = eblisOfficialConfig;"
            source = path.read_text(encoding="utf-8")
            if source.count(original) != 1:
                raise ValueError(f"Configuração não reconhecida: {path.name}")
            config = f"{exported} = {{ ...eblisOfficialConfig, communications: true }};"
            path.write_text(source.replace(original, config), encoding="utf-8")
        (site / "js/luccis-cloud-config.js").write_text(
            "import { eblisOfficialConfig } from './eblis-cloud-config.js';\n"
            "export const luccisCloudConfig = { ...eblisOfficialConfig, communications: true };\n",
            encoding="utf-8",
        )


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("destino", type=Path, help="diretório de destino inexistente")
    parser.add_argument("--modo", choices=("fichas", "vigilancia", "comunicacoes"), default="fichas")
    args = parser.parse_args()
    prepare_release(args.destino, args.modo)
