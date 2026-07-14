#!/usr/bin/env python3
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FIXTURE = ROOT / "fixtures/navigation.xlsx"
PORT = int(os.environ.get("PAPEREYE_FIXTURE_PORT", "19002"))
DOCUMENT_SERVER_URL = os.environ.get("PAPEREYE_DOCUMENT_SERVER_URL", "http://localhost:18091").rstrip("/")
JWT_SECRET = os.environ["JWT_SECRET"].encode("utf-8")


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def sign(payload: dict) -> str:
    encoded_header = b64url(b'{"alg":"HS256","typ":"JWT"}')
    encoded_payload = b64url(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    signature = b64url(hmac.new(JWT_SECRET, signing_input, hashlib.sha256).digest())
    return f"{encoded_header}.{encoded_payload}.{signature}"


def editor_config() -> dict:
    digest = hashlib.sha256(FIXTURE.read_bytes()).hexdigest()[:16]
    config = {
        "documentType": "cell",
        "document": {
            "fileType": "xlsx",
            "key": f"papereye-office-e2e-{digest}",
            "title": "PaperEye Office navigation E2E.xlsx",
            "url": f"http://host.docker.internal:{PORT}/navigation.xlsx",
            "permissions": {
                "comment": False,
                "copy": True,
                "download": True,
                "edit": False,
                "fillForms": False,
                "modifyContentControl": False,
                "modifyFilter": False,
                "print": True,
                "review": False,
            },
        },
        "editorConfig": {
            "mode": "view",
            "lang": "zh-CN",
            "customization": {
                "autosave": False,
                "chat": False,
                "comments": False,
                "compactHeader": True,
                "feedback": False,
                "forcesave": False,
                "help": False,
                "plugins": False,
            },
        },
    }
    config["token"] = sign(config)
    return config


def html_page() -> bytes:
    config_json = json.dumps(editor_config(), ensure_ascii=False).replace("</", "<\\/")
    html = f"""<!doctype html>
<html><head><meta charset="utf-8"><title>PaperEye Office navigation E2E</title>
<style>html,body,#editor{{width:100%;height:100%;margin:0}}</style>
<script src="{DOCUMENT_SERVER_URL}/web-apps/apps/api/documents/api.js"></script></head>
<body><div id="editor"></div><script>
const config = {config_json};
window.__readyCount = 0;
window.__errors = [];
window.__editor = new DocsAPI.DocEditor('editor', {{
  ...config,
  events: {{
    onDocumentReady: () => {{
      window.__readyCount += 1;
      window.__iframeRef = document.querySelector('iframe[name="frameEditor"]');
      window.__iframeSrcAtReady = window.__iframeRef?.src || '';
      window.__hasNavigationApi = typeof window.__editor.navigateToSpreadsheetRange === 'function';
    }},
    onError: (event) => window.__errors.push(event?.data || event || 'unknown')
  }}
}});
window.__navigate = (reference) => {{
  window.__editor.navigateToSpreadsheetRange(reference);
  return {{
    reference,
    readyCount: window.__readyCount,
    iframeSame: window.__iframeRef === document.querySelector('iframe[name="frameEditor"]')
  }};
}};
</script></body></html>"""
    return html.encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path.split("?", 1)[0] == "/navigation.xlsx":
            body = FIXTURE.read_bytes()
            content_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        else:
            body = html_page()
            content_type = "text/html; charset=utf-8"

        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        print(format % args, flush=True)


if __name__ == "__main__":
    print(f"fixture server listening on 0.0.0.0:{PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
