#!/usr/bin/env python3
"""Local editing server: serves the site and lets Post write data/books.json.

    python3 serve.py [port]      (default 8000)

Only for your own machine. The published site is plain static files and doesn't use this.
"""
import json
import os
import sys
import tempfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "books.json"


class Handler(SimpleHTTPRequestHandler):
    def is_local_name(self):
        # Rejects other websites that point their own domain at 127.0.0.1.
        host = self.headers.get("Host", "")
        return host.rsplit(":", 1)[0] in ("localhost", "127.0.0.1")

    def send_head(self):
        if not self.is_local_name():
            self.send_error(403)
            return None
        del self.headers["If-Modified-Since"]  # never answer with a stale books.json
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_PUT(self):
        origin = self.headers.get("Origin")
        if not self.is_local_name() or (origin and origin != f"http://{self.headers['Host']}"):
            return self.send_error(403)
        if self.path != "/data/books.json" or self.headers.get("Content-Type") != "application/json":
            return self.send_error(403)
        try:
            body = self.rfile.read(int(self.headers["Content-Length"]))
            if not isinstance(json.loads(body)["books"], list):
                raise ValueError
        except (TypeError, ValueError, KeyError):
            return self.send_error(400, "Not a books.json file")
        # Write beside the file, then swap, so a crash can't leave it half written.
        fd, temp = tempfile.mkstemp(dir=DATA.parent, suffix=".tmp")
        with os.fdopen(fd, "wb") as out:
            out.write(body)
        os.chmod(temp, 0o644)
        os.replace(temp, DATA)
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(ROOT))) as server:
        print(f"Open http://localhost:{port}  (Ctrl+C to stop)")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
