"""Single-purpose scanner. No service key, signed Storage link or persistent document."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request

ENDPOINT = "https://resourcehub-delta.vercel.app/api/internal/evidence"
CHUNK = 3 * 1024 * 1024
LIMIT = 5 * 1024 * 1024
CLAM = [
    "/usr/bin/clamscan", "--no-summary", "--quiet", "--alert-encrypted=yes",
    "--alert-exceeds-max=yes", "--alert-broken=yes", "--max-filesize=10M",
    "--max-scansize=50M", "--max-scantime=45000",
]


def clean(content, database=None):
    if not content.startswith(b"%PDF-") or len(content) > LIMIT or b"%%EOF" not in content[-1024:]:
        return False
    # Keep the GitHub identity and any other credentials out of the scanner.
    options = ["--database=" + str(database)] if database else [
        "--official-db-only=yes", "--fail-if-cvd-older-than=4"
    ]
    child = subprocess.run(
        CLAM + options + ["-"], input=content, env={"PATH": "/usr/bin:/bin"},
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=75,
    )
    if child.returncode not in (0, 1):
        raise RuntimeError("unavailable")
    return child.returncode == 0


def preflight():
    # Both samples are harmless. The temporary hash signature is confined to
    # the self-test. Production scans load only the official ClamAV database.
    pdf = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
    pdf += b"2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n"
    pdf += b"xref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n"
    pdf += b"trailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n110\n%%EOF\n"
    blocked = pdf.replace(b"1.4", b"1.5", 1)
    if not clean(pdf):
        raise RuntimeError("clean control")
    with tempfile.TemporaryDirectory() as directory:
        signature = Path(directory) / "control.hsb"
        signature.write_text(f"{hashlib.sha256(blocked).hexdigest()}:{len(blocked)}:ResourceHub.Test.Control\n")
        if clean(blocked, signature) or not clean(pdf, signature):
            raise RuntimeError("signature control")
    print("Clean PDF and harmless detection controls passed.")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


http = build_opener(ProxyHandler({}), NoRedirect())


def read(response, limit):
    body = response.read(limit + 1)
    if len(body) > limit:
        raise ValueError("size")
    return body


class Worker:
    def __init__(self):
        self.expiry = 0

    def token(self):
        if self.expiry <= time.monotonic():
            url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
            url += ("&" if "?" in url else "?") + urlencode({"audience": ENDPOINT})
            headers = {"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]}
            with http.open(Request(url, headers=headers), timeout=20) as result:
                self.jwt = json.loads(read(result, 65536))["value"]
            self.expiry = time.monotonic() + 120
        return self.jwt

    def call(self, action, **params):
        data = json.dumps(dict(action=action, **params)).encode()
        headers = {"Authorization": "Bearer " + self.token(), "Content-Type": "application/json"}
        with http.open(Request(ENDPOINT, data=data, headers=headers), timeout=45) as result:
            if result.status != 200:
                raise ValueError("status")
            if action == "download":
                if result.headers.get_content_type() != "application/pdf":
                    raise ValueError("type")
                size = int(result.headers["X-Evidence-Size"])
                if not 0 <= size <= LIMIT:
                    raise ValueError("length")
                body = read(result, CHUNK)
                if len(body) != min(CHUNK, size - CHUNK * params["part"]):
                    raise ValueError("incomplete")
                return body, size
            return json.loads(read(result, 65536))

    def pending(self):
        # The application deploy and main-branch job may start together.
        for attempt in range(11):
            try:
                items = self.call("pending")["items"]
                if not isinstance(items, list) or len(items) > 25:
                    raise ValueError("queue")
                return items
            except (HTTPError, URLError, TimeoutError):
                if attempt == 10 or os.environ.get("GITHUB_EVENT_NAME") != "push":
                    raise
                time.sleep(15)

    def process(self, item):
        target = {"id": item["id"], "generation": item["generation"]}
        body, size = self.call("download", **target, part=0)
        if size > CHUNK:
            rest, total = self.call("download", **target, part=1)
            if size != total:
                raise ValueError("generation")
            body += rest
        verdict = clean(body)
        if self.call("verdict", **target, clean=verdict).get("recorded") is not True:
            raise ValueError("stale")
        return verdict


def main(mode):
    if mode == "--preflight":
        preflight()
        return
    worker = Worker()
    if mode == "--queue":
        pending = bool(worker.pending())
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("pending=" + str(pending).lower(), file=out)
        print("Queue connection verified.")
        return
    if mode != "--scan":
        raise ValueError("mode")
    preflight()
    failed = False
    for item in worker.pending():
        try:
            worker.process(item)
        except Exception:
            # Keep this object quarantined, and continue with the next one.
            failed = True
    if failed:
        raise RuntimeError("incomplete")
    if worker.call("complete").get("recorded") is not True:
        raise RuntimeError("heartbeat")
    print("Queue pass complete.")


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except Exception:
        # Never emit exceptions, tracebacks, object identifiers or document data.
        sys.exit("Scanner step failed. Unverified documents remain quarantined.")
