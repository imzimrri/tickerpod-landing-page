import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    // Serve extensionless HTML paths like Vercel. Signup requests are mocked in tests.
    command: `python3 -c '
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

class CleanURLHandler(SimpleHTTPRequestHandler):
    def translate_path(self, url):
        path = Path(super().translate_path(url))
        html = path.with_suffix(".html") if not path.suffix else path
        return str(html if not path.exists() and html.is_file() else path)

handler = partial(CleanURLHandler, directory="public_html")
ThreadingHTTPServer(("127.0.0.1", 4173), handler).serve_forever()
'`,
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
  },
})
