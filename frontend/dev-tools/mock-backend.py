"""
TEST-ONLY mock of the NexusAI FastAPI backend.

Purpose
-------
Lets you test the frontend's error handling (422, 500, 502, 503, 504,
malformed replies, slow replies) without touching your real backend, n8n or
any AI model. It uses only the Python standard library: no pip install needed.

It is NOT part of the application and never runs unless you start it.
Every "successful" reply starts with [MOCK BACKEND] so it can never be
mistaken for a real AI answer.

Usage (PowerShell, from the frontend folder)
--------------------------------------------
Terminal 1 (mock on port 8001, so it cannot clash with your real backend):
    python dev-tools/mock-backend.py

Terminal 2 (point the Vite proxy at the mock):
    $env:NEXUS_BACKEND_URL = "http://127.0.0.1:8001"
    npm run dev

When finished, go back to the real backend in the same terminal:
    Remove-Item Env:NEXUS_BACKEND_URL

Magic words (type them into the chat box)
-----------------------------------------
    [mock:422]        FastAPI-style validation error
    [mock:500]        Internal Server Error
    [mock:502]        Bad Gateway
    [mock:503]        Service Unavailable
    [mock:504]        Gateway Timeout
    [mock:malformed]  200 OK but no "output" field
    [mock:notjson]    200 OK but plain text instead of JSON
    [mock:slow]       replies after 12 seconds (tests the loading indicator)
    [mock:markdown]   headings, lists, a table and a code block
    [mock:html]       Markdown with <script>, an <img onerror>, a tracking
                      image and a javascript: link (must all be neutralised)
Anything else gets a normal mock answer.
"""

import argparse
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_INPUT = 2000
MAX_SESSION = 128

OUT_OF_STOCK = (
    "**[MOCK BACKEND] Out-of-stock product**\n\n"
    "- **USB-C Hub (Demo)** - SKU: **ACC-002** (stock quantity: 0)"
)

MARKDOWN_SAMPLE = """**[MOCK BACKEND]** Markdown rendering sample

## Heading level 2

### Heading level 3

1. First ordered item
2. Second ordered item with `inline code`

> A blockquote with some muted text.

| Product | SKU | Stock |
|---|---|---|
| USB-C Hub (Demo) | ACC-002 | 0 |
| Laptop Stand (Demo) | ACC-007 | 14 |
| Wireless Mouse (Demo) | ACC-011 | 52 |

```python
def total(price, qty):
    return price * qty
```

A [safe link](https://example.com) and ~~strikethrough~~ text.
"""

HTML_SAMPLE = """**[MOCK BACKEND]** Safety test. If you can read the plain text below, rendering is safe.

<script>document.body.setAttribute('data-pwned', 'script')</script>

<img src="x" onerror="document.body.setAttribute('data-pwned', 'img')">

![tracking pixel](https://example.invalid/pixel.png)

[click me](javascript:document.body.setAttribute('data-pwned','link'))

Plain text after the dangerous parts.
"""


class Handler(BaseHTTPRequestHandler):
    server_version = "NexusMock/1.0"

    # ----- helpers -----
    def _send(self, status, body, content_type="application/json"):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _json(self, status, payload):
        self._send(status, json.dumps(payload))

    def log_message(self, fmt, *args):
        print(f"[mock] {self.address_string()} {fmt % args}")

    # ----- routes -----
    def do_GET(self):
        if self.path == "/health":
            self._json(200, {"project": "NexusAI", "status": "running"})
        else:
            self._json(404, {"detail": "Not Found"})

    def do_POST(self):
        if self.path != "/chat":
            self._json(404, {"detail": "Not Found"})
            return

        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        try:
            body = json.loads(raw or b"{}")
        except json.JSONDecodeError:
            self._json(422, {"detail": [{"loc": ["body"], "msg": "JSON decode error", "type": "json_invalid"}]})
            return

        chat_input = body.get("chatInput")
        session_id = body.get("sessionId")
        print(f"[mock] chat session={session_id!r} input={str(chat_input)[:80]!r}")

        # Same limits as the real backend.
        errors = []
        if not isinstance(chat_input, str) or not (1 <= len(chat_input) <= MAX_INPUT):
            errors.append({"loc": ["body", "chatInput"], "msg": f"String should have at most {MAX_INPUT} characters", "type": "string_too_long"})
        if not isinstance(session_id, str) or not (1 <= len(session_id) <= MAX_SESSION):
            errors.append({"loc": ["body", "sessionId"], "msg": f"String should have at most {MAX_SESSION} characters", "type": "string_too_long"})
        if errors:
            self._json(422, {"detail": errors})
            return

        text = chat_input.lower()

        if "[mock:422]" in text:
            self._json(422, {"detail": [{"loc": ["body", "chatInput"], "msg": "Value error, demo validation failure", "type": "value_error"}]})
        elif "[mock:500]" in text:
            self._send(500, "Internal Server Error", "text/plain")
        elif "[mock:502]" in text:
            self._json(502, {"detail": "Upstream workflow returned an invalid response"})
        elif "[mock:503]" in text:
            self._json(503, {"detail": "Service temporarily unavailable"})
        elif "[mock:504]" in text:
            self._json(504, {"detail": "Upstream workflow timed out"})
        elif "[mock:malformed]" in text:
            self._json(200, {"status": "success", "sessionId": session_id})
        elif "[mock:notjson]" in text:
            self._send(200, "this is not json", "text/plain")
        else:
            if "[mock:slow]" in text:
                time.sleep(12)
            if "[mock:markdown]" in text:
                output = MARKDOWN_SAMPLE
            elif "[mock:html]" in text:
                output = HTML_SAMPLE
            elif "out of stock" in text:
                output = OUT_OF_STOCK
            else:
                output = f"**[MOCK BACKEND]** You asked: {chat_input[:200]}\n\n(This is a fake reply from dev-tools/mock-backend.py.)"
            self._json(200, {"status": "success", "sessionId": session_id, "output": output})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test-only mock of the NexusAI backend")
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"[mock] NexusAI MOCK backend listening on http://127.0.0.1:{args.port}  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[mock] stopped")
