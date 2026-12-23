"""Build a test page: index.html + a fake google.script.run (mock/head.html) + extra mock data."""
import sys, os
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, '..', '..')
import re
page = open(os.path.join(root, 'index.html'), encoding='utf-8').read()
# index.html + its ui_*.html parts, joined like uiPage_() in Code.gs
page = re.sub(r'<!--@include ([\w-]+)-->', lambda m: open(os.path.join(root, ('ui_login_3d' if m.group(1) == 'ui_login_art' and os.environ.get('LOGIN_THEME') == '3d' else m.group(1)) + '.html'), encoding='utf-8').read(), page)
head = open(os.path.join(here, '..', 'mock', 'head.html'), encoding='utf-8').read()
extra = open(os.path.join(here, '..', 'mock', sys.argv[2]), encoding='utf-8').read() if len(sys.argv) > 2 else ''
k = page.find('<head>') + 6
os.makedirs(os.path.join(here, '..', 'out'), exist_ok=True)
open(os.path.join(here, '..', 'out', sys.argv[1]), 'w', encoding='utf-8').write(page[:k] + head + extra + page[k:])
