#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
RUNTIME_DIR="$SCRIPT_DIR/.runtime"
IMAGE="${PAPEREYE_OFFICE_E2E_IMAGE:-papereye-office:9.4.0-nav.1}"
CONTAINER="papereye-office-e2e"
OFFICE_PORT="${PAPEREYE_OFFICE_E2E_PORT:-18091}"
FIXTURE_PORT="${PAPEREYE_FIXTURE_PORT:-19002}"
CDP_PORT="${PAPEREYE_CDP_PORT:-9224}"
JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 32)}"

mkdir -p "$RUNTIME_DIR"

if [[ -n "${PAPEREYE_BROWSER:-}" ]]; then
  BROWSER="$PAPEREYE_BROWSER"
elif [[ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]]; then
  BROWSER="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
elif [[ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]]; then
  BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
elif command -v chromium >/dev/null 2>&1; then
  BROWSER="$(command -v chromium)"
elif command -v google-chrome >/dev/null 2>&1; then
  BROWSER="$(command -v google-chrome)"
else
  echo "No Chromium-based browser found; set PAPEREYE_BROWSER" >&2
  exit 1
fi

FIXTURE_PID=""
BROWSER_PID=""
cleanup() {
  if [[ -n "$BROWSER_PID" ]]; then
    kill "$BROWSER_PID" 2>/dev/null || true
    wait "$BROWSER_PID" 2>/dev/null || true
  fi
  if [[ -n "$FIXTURE_PID" ]]; then
    kill "$FIXTURE_PID" 2>/dev/null || true
    wait "$FIXTURE_PID" 2>/dev/null || true
  fi
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
rm -rf "$RUNTIME_DIR/browser-profile"

if [[ "${PAPEREYE_OFFICE_SKIP_BUILD:-false}" != "true" ]]; then
  docker build \
    --file "$REPO_ROOT/papereye/Dockerfile" \
    --tag "$IMAGE" \
    "$REPO_ROOT"
fi

docker run -d \
  --name "$CONTAINER" \
  --publish "$OFFICE_PORT:80" \
  --env JWT_ENABLED=true \
  --env JWT_SECRET="$JWT_SECRET" \
  --env ALLOW_PRIVATE_IP_ADDRESS=true \
  "$IMAGE" >/dev/null

for _ in $(seq 1 120); do
  if curl --silent --show-error --fail --max-time 2 "http://127.0.0.1:$OFFICE_PORT/healthcheck" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl --silent --show-error --fail --max-time 5 "http://127.0.0.1:$OFFICE_PORT/healthcheck" > "$RUNTIME_DIR/healthcheck.txt"

JWT_SECRET="$JWT_SECRET" \
PAPEREYE_FIXTURE_PORT="$FIXTURE_PORT" \
PAPEREYE_DOCUMENT_SERVER_URL="http://localhost:$OFFICE_PORT" \
python3 "$SCRIPT_DIR/fixture-server.py" > "$RUNTIME_DIR/fixture-server.log" 2>&1 &
FIXTURE_PID=$!

for _ in $(seq 1 30); do
  if curl --silent --show-error --fail --max-time 2 "http://127.0.0.1:$FIXTURE_PORT/" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl --silent --show-error --fail --max-time 5 "http://127.0.0.1:$FIXTURE_PORT/" >/dev/null

"$BROWSER" \
  --headless=new \
  --disable-gpu \
  --disable-extensions \
  --no-first-run \
  --no-default-browser-check \
  --remote-debugging-port="$CDP_PORT" \
  --user-data-dir="$RUNTIME_DIR/browser-profile" \
  about:blank > "$RUNTIME_DIR/browser.log" 2>&1 &
BROWSER_PID=$!

for _ in $(seq 1 30); do
  if curl --silent --show-error --fail --max-time 2 "http://127.0.0.1:$CDP_PORT/json/version" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl --silent --show-error --fail --max-time 5 "http://127.0.0.1:$CDP_PORT/json/version" >/dev/null

PAPEREYE_CDP_PORT="$CDP_PORT" \
PAPEREYE_FIXTURE_PORT="$FIXTURE_PORT" \
node "$SCRIPT_DIR/e2e-navigation.mjs"

echo "PaperEye Office E2E passed"
