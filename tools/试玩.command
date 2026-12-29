#!/bin/zsh
set -eu
cd "${0:A:h}/.."
if [[ ! -f build/town-shop-018/index.html ]]; then
  print '未找到本地试玩包，请查看 docs/PROJECT-STATUS.md 的构建步骤。'
  exit 1
fi
exec python3 - <<'PY'
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from webbrowser import open as open_browser
from urllib.request import urlopen
url = 'http://127.0.0.1:7468/'
try:
    server = ThreadingHTTPServer(('127.0.0.1', 7468), partial(SimpleHTTPRequestHandler, directory='build/town-shop-018'))
except OSError:
    with urlopen(url, timeout=2) as page, open('build/town-shop-018/index.html', 'rb') as local:
        if page.read() != local.read():
            raise SystemExit('端口 7468 已被其他服务占用。')
    open_browser(url)
else:
    print('试玩地址', url, '  按 Control+C 结束服务')
    open_browser(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
PY
