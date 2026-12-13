#!/usr/bin/env python3
"""tierlist v2 — local server.

Serves the app and one JSON document: the library you see and edit.
Any browser on this machine talks to the same file, and any AI with
filesystem access can read it directly.

  GET  /api/health   -> {"ok": true, "dataFile": ..., "exists": bool}
  GET  /api/data     -> the stored library (404 if never saved)
  PUT  /api/data     -> validate + atomic write (keeps .bak of previous)

No dependencies beyond Python 3. Data lives in data/tierlist.json.
"""
import http.server
import json
import os
import re
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
# Tests and sandboxes can point the store elsewhere with TIERLIST_DATA_DIR.
DATA_DIR = os.environ.get('TIERLIST_DATA_DIR') or os.path.join(ROOT, 'data')
DATA_FILE = os.path.join(DATA_DIR, 'tierlist.json')
SCREENSHOTS_DIR = os.path.join(DATA_DIR, 'screenshots')
MAX_BODY = 25 * 1024 * 1024  # 25 MB, the library is nowhere near this
MAX_IMAGE = 20 * 1024 * 1024  # 20 MB is generous for a screenshot
IMAGE_EXTS = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
              '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif'}
# The server stops itself when nobody's looking: the app pings it every 20s while
# the tab is open; when the tab closes, pings stop and we shut down quietly.
IDLE_LIMIT = int(os.environ.get('TIERLIST_IDLE_LIMIT', '150'))
last_activity = time.time()


def atomic_write(path, text):
    fd, tmp = tempfile.mkstemp(prefix='.tierlist-', suffix='.tmp', dir=DATA_DIR)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        if os.path.exists(path):
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    prev = f.read()
                with open(path + '.bak', 'w', encoding='utf-8') as f:
                    f.write(prev)
            except OSError:
                pass  # a stale .bak beats a failed save
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def safe_name(name):
    """One path segment, no tricks: no slashes, no dot-dot, sane charset."""
    try:
        name = urllib.parse.unquote(str(name or ''))
    except Exception:
        return None
    name = os.path.basename(name).replace('\\', '').strip()
    if not name or name.startswith('.') or '..' in name:
        return None
    if len(name) > 120:
        return None
    return name


def folder_for(raw):
    """Display folder from a route segment — sanitize, never traverse."""
    try:
        name = urllib.parse.unquote(raw)
    except Exception:
        return None
    name = name.replace('\\', '-').replace('/', '-').strip()
    # ':' and friends are invalid in Windows folder names — sanitize
    # them too so screenshot folders work on every platform.
    name = re.sub(r'[\\/\x00-\x1f:*?"<>|]', '-', name)
    if not name or name in ('.', '..') or '..' in name:
        return None
    if len(name) > 120:
        name = name[:120]
    candidate = os.path.join(SCREENSHOTS_DIR, name)
    if os.path.commonpath([os.path.realpath(candidate), os.path.realpath(SCREENSHOTS_DIR)]) != os.path.realpath(SCREENSHOTS_DIR):
        return None
    return name


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SRC, **kw)

    def log_message(self, fmt, *args):
        sys.stderr.write('%s - %s\n' % (self.address_string(), fmt % args))

    # -- helpers ------------------------------------------------------
    def note_activity(self):
        global last_activity
        last_activity = time.time()

    def handle_list_screenshots(self, raw):
        folder = folder_for(raw)
        if folder is None:
            return self.send_json(400, {'error': 'bad_folder'})
        d = os.path.join(SCREENSHOTS_DIR, folder)
        files = []
        if os.path.isdir(d):
            for n in sorted(os.listdir(d)):
                p = os.path.join(d, n)
                if os.path.isfile(p) and os.path.splitext(n)[1].lower() in IMAGE_EXTS:
                    files.append(n)
        return self.send_json(200, {'ok': True, 'folder': folder, 'files': files})

    def handle_image(self, raw):
        parts = raw.split('/', 1)
        if len(parts) != 2:
            return self.send_json(404, {'error': 'not_found'})
        folder = folder_for(parts[0])
        name = safe_name(parts[1])
        if folder is None or name is None:
            return self.send_json(400, {'error': 'bad_path'})
        p = os.path.join(SCREENSHOTS_DIR, folder, name)
        if not os.path.isfile(p):
            return self.send_json(404, {'error': 'not_found'})
        ext = os.path.splitext(name)[1].lower()
        ctype = IMAGE_EXTS.get(ext)
        if not ctype:
            return self.send_json(415, {'error': 'unsupported_type'})
        with open(p, 'rb') as f:
            body = f.read()
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'max-age=60')
        self.end_headers()
        self.wfile.write(body)

    def handle_put_image(self):
        rest = self.path[len('/api/screenshots/'):]
        parts = rest.split('/', 1)
        if len(parts) != 2:
            return self.send_json(400, {'error': 'bad_path'})
        folder = folder_for(parts[0])
        name = safe_name(parts[1])
        if folder is None or name is None:
            return self.send_json(400, {'error': 'bad_path'})
        ext = os.path.splitext(name)[1].lower()
        if ext not in IMAGE_EXTS:
            return self.send_json(415, {'error': 'unsupported_type', 'detail': f'allowed: {sorted(IMAGE_EXTS)}'})
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0 or length > MAX_IMAGE:
            return self.send_json(413, {'error': 'bad_size'})
        raw = self.rfile.read(length)
        os.makedirs(os.path.join(SCREENSHOTS_DIR, folder), exist_ok=True)
        # never overwrite silently — dedupe by suffix
        final = name
        base, dot, suffix = name.partition('.')
        n = 1
        while os.path.exists(os.path.join(SCREENSHOTS_DIR, folder, final)):
            n += 1
            final = f'{base}-{n}.{suffix}' if dot else f'{name}-{n}'
        with open(os.path.join(SCREENSHOTS_DIR, folder, final), 'wb') as f:
            f.write(raw)
        return self.send_json(201, {'ok': True, 'name': final, 'bytes': len(raw)})

    def handle_delete_image(self):
        rest = self.path[len('/api/screenshots/'):]
        parts = rest.split('/', 1)
        if len(parts) != 2:
            return self.send_json(400, {'error': 'bad_path'})
        folder = folder_for(parts[0])
        name = safe_name(parts[1])
        if folder is None or name is None:
            return self.send_json(400, {'error': 'bad_path'})
        ext = os.path.splitext(name)[1].lower()
        if ext not in IMAGE_EXTS:
            return self.send_json(415, {'error': 'unsupported_type'})
        p = os.path.join(SCREENSHOTS_DIR, folder, name)
        if os.path.isfile(p):
            os.unlink(p)
            return self.send_json(200, {'ok': True, 'was': name})
        return self.send_json(200, {'ok': True, 'was': None})

    def handle_proxy_image(self, query):
        """Same-origin image fetch for canvas colour sampling (the detail
        hero's deep-bleed tint). TMDB's image CDN sends no CORS header, so
        sampling must go through localhost. Allowlist: image.tmdb.org
        /t/p/ paths only — this is never an open proxy."""
        params = urllib.parse.parse_qs(query or '')
        target = (params.get('u') or [''])[0]
        try:
            parsed = urllib.parse.urlparse(target)
        except Exception:
            return self.send_json(400, {'error': 'bad_url'})
        if parsed.scheme != 'https' or parsed.hostname != 'image.tmdb.org' or not parsed.path.startswith('/t/p/'):
            return self.send_json(400, {'error': 'not_allowed'})
        ext = os.path.splitext(parsed.path)[1].lower()
        ctype = IMAGE_EXTS.get(ext)
        if not ctype:
            return self.send_json(415, {'error': 'unsupported_type'})
        try:
            req = urllib.request.Request(target, headers={'User-Agent': 'tierlist/2 (local)'})
            with urllib.request.urlopen(req, timeout=15) as resp:
                body = resp.read(5 * 1024 * 1024 + 1)
        except Exception as e:
            return self.send_json(502, {'error': 'fetch_failed', 'detail': str(e)[:120]})
        if len(body) > 5 * 1024 * 1024:
            return self.send_json(413, {'error': 'too_large'})
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'private, max-age=300')
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    # -- api ----------------------------------------------------------
    def do_GET(self):
        self.note_activity()
        path = urllib.parse.urlparse(self.path).path
        if path == '/api/ping':
            return self.send_json(200, {'ok': True})
        if path == '/api/health':
            return self.send_json(200, {'ok': True, 'dataFile': DATA_FILE, 'exists': os.path.exists(DATA_FILE), 'sizeBytes': os.path.getsize(DATA_FILE) if os.path.exists(DATA_FILE) else 0})
        if path == '/api/proxy-image':
            return self.handle_proxy_image(urllib.parse.urlparse(self.path).query)
        if path.startswith('/api/screenshots/'):
            return self.handle_list_screenshots(path[len('/api/screenshots/'):])
        if path.startswith('/screenshots/'):
            return self.handle_image(path[len('/screenshots/'):])
        if self.path.startswith('/seed/'):
            # First-run seed: read-only, from <root>/seed, no traversal.
            name = os.path.basename(self.path.split('?', 1)[0])
            candidate = os.path.join(ROOT, 'seed', name)
            if name.endswith('.json') and os.path.isfile(candidate):
                with open(candidate, 'rb') as f:
                    body = f.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Content-Length', str(len(body)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_json(404, {'error': 'not_found'})
            return
        if self.path == '/api/data':
            if not os.path.exists(DATA_FILE):
                self.send_response(204)
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                return
            try:
                with open(DATA_FILE, 'r', encoding='utf-8') as f:
                    body = f.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Content-Length', str(len(body.encode('utf-8'))))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(body.encode('utf-8'))
            except OSError as e:
                self.send_json(500, {'error': str(e)})
            return
        return super().do_GET()

    def do_POST(self):
        self.note_activity()
        if self.path == '/api/ping':
            return self.send_json(200, {'ok': True})
        return self.send_json(404, {'error': 'not_found'})

    def do_PUT(self):
        self.note_activity()
        path = urllib.parse.urlparse(self.path).path
        if path.startswith('/api/screenshots/'):
            self.path = path  # keep handler paths query-free
            return self.handle_put_image()
        if path != '/api/data':
            return self.send_json(404, {'error': 'not_found'})
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0 or length > MAX_BODY:
            return self.send_json(413, {'error': 'bad_size'})
        raw = self.rfile.read(length)
        try:
            doc = json.loads(raw)
        except json.JSONDecodeError as e:
            return self.send_json(400, {'error': 'invalid_json', 'detail': str(e)})
        if not isinstance(doc, dict) or not isinstance(doc.get('library'), list):
            return self.send_json(400, {'error': 'bad_shape', 'detail': 'expected an object with a library array'})
        os.makedirs(DATA_DIR, exist_ok=True)
        try:
            atomic_write(DATA_FILE, json.dumps(doc, ensure_ascii=False, indent=1))
        except OSError as e:
            return self.send_json(500, {'error': str(e)})
        return self.send_json(200, {'ok': True, 'titles': len(doc.get('library', []))})

    def do_DELETE(self):
        self.note_activity()
        path = urllib.parse.urlparse(self.path).path
        if path.startswith('/api/screenshots/'):
            self.path = path
            return self.handle_delete_image()
        if path != '/api/data':
            return self.send_json(404, {'error': 'not_found'})
        if not os.path.exists(DATA_FILE):
            return self.send_json(200, {'ok': True, 'was': 'already_empty'})
        # Not destruction: the file is renamed, never unlinked.
        stamp = time.strftime('%Y%m%d-%H%M%S')
        try:
            os.replace(DATA_FILE, DATA_FILE + f'.erased-{stamp}')
        except OSError as e:
            return self.send_json(500, {'error': str(e)})
        return self.send_json(200, {'ok': True, 'was': f'archived as tierlist.json.erased-{stamp}'})

    def end_headers(self):
        if not self.path.startswith('/api/'):
            self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        super().end_headers()


def main():
    os.makedirs(DATA_DIR, exist_ok=True)
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler) as httpd:
        def watchdog():
            while True:
                time.sleep(5)
                idle = time.time() - last_activity
                if idle > IDLE_LIMIT:
                    sys.stderr.write(f'tierlist: idle for {int(idle)}s — nobody watching, shutting down\n')
                    httpd.shutdown()
                    return
        t = threading.Thread(target=watchdog, daemon=True, name='tierlist-watchdog')
        t.start()
        print(f'tierlist v2 on http://127.0.0.1:{PORT}/ (data: {DATA_FILE})', flush=True)
        httpd.serve_forever()
    print('tierlist: server stopped', flush=True)


if __name__ == '__main__':
    main()
