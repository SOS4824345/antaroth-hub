"""Loopback gateway for the native, disposable Supabase Auth and Data API fixture."""
import argparse
from contextlib import closing
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Gateway(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def respond(self, status, body=b"", content_type="application/json", headers=()):
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "apikey, authorization, content-type, prefer, accept-profile, content-profile")
        self.send_header("Access-Control-Allow-Methods", "DELETE, GET, OPTIONS, PATCH, POST")
        self.send_header("Access-Control-Expose-Headers", "Content-Range")
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for name, value in headers:
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def proxy(self):
        if self.path.startswith("/rest/v1/") and self.server.data_unavailable.is_file():
            self.respond(503, b'{"message":"Fixture service unavailable"}')
            return
        for prefix, port in (("/auth/v1", self.server.auth), ("/rest/v1", self.server.data)):
            if self.path.startswith(prefix + "/"):
                break
        else:
            self.respond(404)
            return
        headers = {name: self.headers[name] for name in
                   ("Authorization", "Content-Type", "Prefer", "Accept-Profile", "Content-Profile", "Range")
                   if name in self.headers}
        size = int(self.headers.get("Content-Length", 0))
        try:
            with closing(HTTPConnection("127.0.0.1", port, timeout=8)) as connection:
                connection.request(self.command, self.path[len(prefix):], self.rfile.read(size), headers)
                response = connection.getresponse()
                content_type = response.getheader("Content-Type", "application/json")
                forwarded = [(name, response.getheader(name)) for name in ("Content-Range", "Location")
                             if response.getheader(name)]
                self.respond(response.status, response.read(), content_type, forwarded)
        except OSError:
            self.respond(503, b'{"message":"Fixture service unavailable"}')

    def do_OPTIONS(self):
        self.respond(204)

    do_GET = do_POST = do_PATCH = do_DELETE = proxy


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--auth", type=int, required=True)
    parser.add_argument("--data", type=int, required=True)
    parser.add_argument("--data-unavailable", type=Path, required=True)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Gateway) as server:
        server.auth = args.auth
        server.data = args.data
        server.data_unavailable = args.data_unavailable
        server.serve_forever()
