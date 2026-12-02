#!/usr/bin/env bash
#
# run.sh — the doubles suite against the fixture's compiled app.js.
#
# With no argument the bundle is compiled from desk sources; pass a path to
# test a bundle served by a running ship instead.
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
"$ROOT/bin/check-purity.sh"
APP_JS="${1:-}"
WORK=""

if [[ -z "$APP_JS" ]]; then
  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
  APP_JS="$WORK/app.js"
  node -e '
    const {compileFixture} = require(process.argv[1]);
    const fs = require("node:fs");
    compileFixture("urui-fixture-web")
      .then((a) => fs.writeFileSync(process.argv[2], a.javascript))
      .catch((cause) => { console.error(String(cause.message || cause));
        process.exit(1); });
  ' "$ROOT/tests/browser/serve-app.js" "$APP_JS"
fi

node --check "$APP_JS"
URUI_APP_JS="$APP_JS" node --test "$ROOT/tests/browser/urui-core.test.js"
node "$ROOT/tests/browser/run-scenarios.js" "$APP_JS"

# The store module runs against its own fixture, compiled the same way.
DOCS_WORK="$(mktemp -d)"
trap 'rm -rf "$DOCS_WORK" ${WORK:+"$WORK"}' EXIT
DOCS_JS="$DOCS_WORK/app.js"
node -e '
  const {compileFixture} = require(process.argv[1]);
  const fs = require("node:fs");
  compileFixture("urui-fixture-docs")
    .then((a) => fs.writeFileSync(process.argv[2], a.javascript))
    .catch((cause) => { console.error(String(cause.message || cause));
      process.exit(1); });
' "$ROOT/tests/browser/serve-app.js" "$DOCS_JS"
node --check "$DOCS_JS"
node "$ROOT/tests/browser/run-scenarios.js" "$DOCS_JS" documents

# Live previews run against a fixture whose one store is live.
LIVE_JS="$DOCS_WORK/live.js"
node -e '
  const {compileFixture} = require(process.argv[1]);
  const fs = require("node:fs");
  compileFixture("urui-fixture-live")
    .then((a) => fs.writeFileSync(process.argv[2], a.javascript))
    .catch((cause) => { console.error(String(cause.message || cause));
      process.exit(1); });
' "$ROOT/tests/browser/serve-app.js" "$LIVE_JS"
node --check "$LIVE_JS"
node "$ROOT/tests/browser/run-scenarios.js" "$LIVE_JS" live
node --test "$ROOT/tests/browser/ace-config.test.js"
