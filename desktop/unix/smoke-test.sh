#!/usr/bin/env bash
# Smoke test for the macOS/Linux build, the counterpart of ../Smoke-Test.ps1.
# Usage: desktop/unix/smoke-test.sh path/to/ChronicleDesk
set -euo pipefail
tool="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
base="http://127.0.0.1:$port"
"$tool" --serve-only "$port" >/dev/null 2>&1 &
pid=$!
trap 'kill $pid 2>/dev/null || true; wait $pid 2>/dev/null || true' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

identity=""
for _ in $(seq 1 80); do
  kill -0 $pid 2>/dev/null || fail "ChronicleDesk exited early."
  identity=$(curl -sf --max-time 2 "$base/__chronicle_health" || true)
  [ -n "$identity" ] && break
  sleep 0.25
done
[ "$identity" = "ChronicleDesk/2" ] || fail "The packaged app did not start its HTTP server."
html=$(curl -sf "$base/")
grep -q 'Quick V20 playtest' <<<"$html" && grep -q 'storyteller-provider.js' <<<"$html" || fail "Incorrect embedded entry page."
for route in desk.css desk.js narration-audit.js archive-scene.js scene-log.js chronicle-turns.js chronicle-canon.js chronicle-storage.js \
  chronicle-lore.js chronicle-changes.js chronicle-backup.js chronicle-wheel.js storyteller-provider.js storyteller-agent.js llm-lab.js \
  v20-dice.js v20-sheets.js v20-reference.js systems.js v20-system.js v20-mechanics.js freeform-system.js addon-phone.js v20-creation.js \
  dnd5e-rules.js dnd5e-system.js dnd5e-ui.js; do
  [ -n "$(curl -sf "$base/src/$route" | tr -d '[:space:]' | head -c 1)" ] || fail "Missing embedded $route."
done
type=$(curl -sf -o /tmp/chronicle-oneshots.$$ -w '%{content_type}' "$base/scenarios/oneshots.json") || fail "Missing embedded Oneshot catalog."
[[ "$type" == application/json* ]] || fail "Oneshot catalog has type $type."
python3 -c 'import json,sys; sys.exit(0 if len(json.load(open(sys.argv[1]))["scenarios"])>=2 else 1)' /tmp/chronicle-oneshots.$$ || fail "Incorrect embedded Oneshot catalog."
rm -f /tmp/chronicle-oneshots.$$
[ "$(code "$base/README.md")" = 404 ] || fail "Unexpected public file."
[ "$(code -H "Host: other.invalid:$port" "$base/")" = 403 ] || fail "Unapproved Host accepted."
[ "$(code -X POST "$base/")" = 405 ] || fail "Write request accepted."
[ "$(code "$base/api/storyteller/status")" = 403 ] || fail "Bridge accepted a client without same-origin metadata."
"$tool" --bridge-self-test || fail "Mock provider bridge self-test failed."
[ "$("$tool" --help | head -1)" = "ChronicleDesk for macOS and Linux" ] || fail "Help text missing."
echo "PASS: single-file executable, loopback server, embedded application, route restrictions, and mock provider bridge."
