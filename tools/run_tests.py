"""Runs every browser test: py tools/run_tests.py

Opens the real app in a hidden Chrome or Edge with an empty profile, so your own data is never touched.
"""
import concurrent.futures
import functools
import glob
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = ["tests/index.html?report", "index.html?test=flow", "index.html?test=fresh",
         "index.html?test=remote", "index.html?test=android&sw"]  # sw: local pages skip the service worker without it
LIMIT = 120  # seconds per page
BROWSERS = ["google-chrome", "chromium", "chrome", "msedge",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"]
RUN = """<script type="module">
const post = (lines) => fetch('/report', { method: 'POST', body: JSON.stringify(lines) });
try {
  while (!document.getElementById('main').innerHTML) await new Promise((r) => setTimeout(r, 50));
  await post(await (await import('./tests/NAME.js')).NAME());
} catch (e) { await post([`FAIL NAME stopped: ${e.stack ?? e}`]); }
</script>"""


def not_offline():
    """App files the service worker doesn't know: an installed phone would break without signal."""
    with open(os.path.join(ROOT, "sw.js"), encoding="utf-8") as f:
        known = set(re.findall(r"'([^']+)'", f.read().split("const FILES")[1].split("];")[0]))
    files = [p for g in ("js/**/*.js", "css/*.css", "data/*.json") for p in glob.glob(g, root_dir=ROOT, recursive=True)]
    return [p for p in (f.replace(os.sep, "/") for f in files) if p not in known]


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def do_GET(self):
        name = re.match(r"/index\.html\?test=(\w+)", self.path)
        if not name:
            return super().do_GET()
        name = name[1]
        with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
            page = f.read()
        if os.path.exists(os.path.join(ROOT, "tests", f"{name}.before.js")):
            page = page.replace("</head>", f'<script src="tests/{name}.before.js"></script></head>')
        body = page.replace("</body>", RUN.replace("NAME", name) + "</body>").encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.server.lines = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(204)
        self.end_headers()
        self.server.reported.set()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def run_page(browser, page):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
    server.lines, server.reported = [], threading.Event()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix="carga-test-")
    process = subprocess.Popen(
        [browser, "--headless=new", "--disable-gpu", "--no-first-run", "--window-size=500,900",
         f"--user-data-dir={profile}", f"http://localhost:{server.server_port}/{page}"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not server.reported.wait(LIMIT):
            return [f"FAIL no answer after {LIMIT} s"]
        return server.lines or ["FAIL no tests ran"]
    finally:
        process.terminate()
        process.wait()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    browser = next(filter(None, map(shutil.which, BROWSERS)), None)
    if not browser:
        sys.exit("Chrome or Edge is needed to run the tests.")
    failed = [f"{p} is missing from FILES in sw.js" for p in not_offline()]
    for line in failed:
        print("FAIL", line)
    with concurrent.futures.ThreadPoolExecutor() as pool:
        results = list(pool.map(functools.partial(run_page, browser), PAGES))
    for page, lines in zip(PAGES, results):
        bad = [x for x in lines if not x.startswith("ok")]
        failed += bad
        print(f"{page}: {len(lines) - len(bad)} of {len(lines)}")
        for line in bad:
            print(" ", line)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
