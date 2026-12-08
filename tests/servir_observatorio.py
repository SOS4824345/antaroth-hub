"""Serve the private Observatório preview with disposable data on loopback."""
from argparse import ArgumentParser
from contextlib import ExitStack
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from site_publico import copy_public_files
from test_observatorio_api import Fixture, prepare_observatory


class PreviewHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def list_directory(self, _path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def write_site(site, config):
    copy_public_files(site)
    public = {name: config[name] for name in ("url", "publishableKey")}
    public["communications"] = True
    for character in ("eblis", "nyara", "lexoh"):
        (site / "js" / (character + "-cloud-config.js")).write_text(
            f"export const {character}CloudConfig = {json.dumps(public)};\n", encoding="utf-8")
    (site / "observatorio/camara/config.js").write_text(
        "export const observerConfig = " + json.dumps(public) + ";\n", encoding="utf-8")


def serve(port):
    with ExitStack() as cleanup:
        directory = Path(cleanup.enter_context(TemporaryDirectory(prefix="antaroth-vigilancia-local-")))
        site = directory / "site"
        handler = partial(PreviewHandler, directory=site)
        server = cleanup.enter_context(ThreadingHTTPServer(("127.0.0.1", port), handler))
        fixture = cleanup.enter_context(Fixture())
        configuration = prepare_observatory(fixture)
        write_site(site, configuration)
        password_file = directory / "senhas-ficticias.txt"
        descriptor = os.open(password_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as file:
            file.write(f'Alice: {configuration["password"]}\n')
            for character, label in (("eblis", "Eblis"), ("nyara", "Nyara"), ("lexoh", "Lexo’h")):
                file.write(f'{label}: {configuration["players"][character]["password"]}\n')
        print(f"http://127.0.0.1:{server.server_port}/observatorio/", flush=True)
        print(f"Senhas fictícias no arquivo privado {password_file}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8184)
    options = parser.parse_args()
    if not 0 <= options.port <= 65535:
        parser.error("A porta deve estar entre 0 e 65535.")
    serve(options.port)
