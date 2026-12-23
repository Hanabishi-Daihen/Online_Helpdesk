#!/usr/bin/env bash
# Run every test: server (.gs in a Node sandbox) then browser (index.html with a fake server, in Chromium).
cd "$(dirname "$0")" || exit 1
[ -x /opt/pw-browsers/chromium ] && export CHROMIUM_PATH=/opt/pw-browsers/chromium
fail=0
echo "== syntax"
node tools/syntax.js || fail=1
echo "== server"
for f in server/*.test.js; do r=$(node "$f" 2>&1 | tail -1); echo "  $(basename "$f"): $r"; echo "$r" | grep -q " 0 failed" || fail=1; done
echo "== browser"
python3 browser/build.py order.html order.html && python3 browser/build.py doc.html doc.html && python3 browser/build.py auth.html auth.html && LOGIN_THEME=3d python3 browser/build.py auth3d.html auth.html || fail=1
one() { if node "$1" > "out/$(basename "$1" .js).log" 2>&1; then echo "  $(basename "$1"): OK"; else echo "  $(basename "$1"): FAIL (see tests/out/$(basename "$1" .js).log)"; exit 1; fi; }
export -f one   # JOBS=4 bash run.sh → that many browser tests side by side (each has its own port)
printf '%s\n' browser/*.js | xargs -P "${JOBS:-1}" -I{} bash -c 'one {}' || fail=1
[ $fail = 0 ] && echo "ALL PASSED" || echo "SOME FAILED"
exit $fail
