# Dev server for Ascent: static files with caching disabled, so every reload picks up the latest modules.
import http.server, functools, sys
class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        super().end_headers()
    def log_message(self, *a): pass
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5178
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(NoCache, directory=sys.argv[2] if len(sys.argv) > 2 else '.')).serve_forever()
