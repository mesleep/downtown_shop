#!/bin/zsh
set -eu
cd "${0:A:h}/.."
[[ -f build/town-shop-024/index.html ]] || { print '请先按 docs/tasks/TASK-024.md 构建试玩包。'; exit 1; }
exec python3 - <<'PY'
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen
import webbrowser
url = 'http://127.0.0.1:18025/town-shop-024/'
try:
    server = ThreadingHTTPServer(('127.0.0.1', 18025), partial(SimpleHTTPRequestHandler, directory='build'))
except OSError:
    with urlopen(url + 'assets/main/index.js', timeout=3) as r:
        if r.read() != Path('build/town-shop-024/assets/main/index.js').read_bytes():
            raise SystemExit('18025 端口已被其他服务占用。')
    webbrowser.open("http://127.0.0.1:18024/studio-024/#story")
else:
    print(url, '  按 Control+C 结束服务')
    webbrowser.open("http://127.0.0.1:18024/studio-024/#story")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
PY
