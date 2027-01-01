"""Serves the game and keeps the leaderboard in scores.csv, highest score first.

Run:  python server.py        then open http://localhost:8000
It needs only Python itself. Set PORT to use another port.
"""
import csv
import json
import os
import threading
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent
FILE = HERE / "scores.csv"
FIELDS = ["name", "score", "days", "carried", "date"]
KEEP = 500
LOCK = threading.Lock()


def clean(row):
    """Checks one score and returns it, or raises ValueError."""
    name = " ".join("".join(c for c in str(row["name"]) if c.isprintable()).split())[:24]
    name = name.lstrip("=+-@ ")  # a spreadsheet would read these as a formula
    if not name:
        raise ValueError("name")
    out = {"name": name, "date": date.today().isoformat()}
    for key, top in (("score", 1_000_000), ("days", 100_000), ("carried", 10**11)):
        value = int(row[key])
        if not 0 <= value <= top:
            raise ValueError(key)
        out[key] = value
    return out


def add(row):
    with LOCK:
        rows = []
        if FILE.exists():
            with FILE.open(newline="", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
        rows.append(row)
        rows.sort(key=lambda r: -int(r["score"]))
        temp = FILE.with_suffix(".tmp")
        with temp.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, FIELDS)
            w.writeheader()
            w.writerows(rows[:KEEP])
        temp.replace(FILE)


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".csv": "text/csv"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE), **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        if any(part.startswith(".") for part in unquote(self.path.split("?")[0]).split("/")):
            self.send_error(404)
            return None
        return super().send_head()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if self.path != "/score" or not 0 < size < 2000:
                raise ValueError("request")
            add(clean(json.loads(self.rfile.read(size))))
            code = 201
        except (ValueError, KeyError, TypeError):
            code = 400
        self.send_response(code)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    print(f"Mumbai Local Tycoon is at http://localhost:{port}  (Ctrl+C stops it)")
    try:
        ThreadingHTTPServer(("", port), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
