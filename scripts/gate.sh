#!/usr/bin/env bash
# the whole local gate in one quiet run, against a fresh clone of what is committed (never the
# working tree), so a green run means the commit is green:
#   npm ci, type check, unit tests, the content verifier, build, playwright on chromium and webkit
#   against the built artifact, then the house checker against that build served with the live headers.
# every step runs even after one fails, so the log shows all of it. the log ends GATE PASS or GATE FAIL.
#   bash scripts/gate.sh [log file]        default /tmp/jb/littlesquares-local.log
set -uo pipefail
log="${1:-/tmp/jb/littlesquares-local.log}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
checker="${HOUSE_CHECK:-$repo/../kidgames/tools/check.mjs}"
mkdir -p "$(dirname "$log")" /tmp/jb
work="$(mktemp -d /tmp/jb/ls-full-XXXXXX)"
exec >"$log" 2>&1

status=0
step() {
  echo
  echo "=== step: $*"
  if "$@"; then echo "=== ok: $*"; else echo "=== FAILED ($?): $*"; status=1; fi
}

echo "littlesquares local gate, $(date -u +%Y-%m-%dT%H:%M:%SZ)"
git clone --quiet "$repo" "$work/repo" || { echo "GATE FAIL: could not clone"; exit 1; }
cd "$work/repo" || exit 1
echo "source $(git rev-parse HEAD) in $work/repo"
echo "node $(node --version)"

step npm ci --no-audit --no-fund
step npm run check
step npm test
step npm run verify
step npm run build
step env CI=1 npm run test:browser

# the house checker, against the build served the way the host serves it
port=4417
PORT="$port" node scripts/serve.mjs >"$work/serve.log" 2>&1 &
server=$!
up=0
for _ in $(seq 1 50); do
  if curl -sf -o /dev/null "http://127.0.0.1:$port/" 2>/dev/null; then up=1; break; fi
  sleep 0.2
done
if [ "$up" = 1 ]; then step node "$checker" "http://127.0.0.1:$port/"; else echo "=== FAILED: the build did not serve"; status=1; fi
kill "$server" 2>/dev/null
wait "$server" 2>/dev/null

echo
echo "source $(git rev-parse HEAD)"
if [ "$status" = 0 ]; then echo "GATE PASS"; else echo "GATE FAIL"; fi
exit "$status"
