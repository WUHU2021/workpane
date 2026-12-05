#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
config=${WORKPANE_ENV_FILE:-${XDG_CONFIG_HOME:-$HOME/.config}/workpane/workpane.env}

for candidate in "$(command -v node || true)" /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do
  [[ -x "$candidate" ]] || continue
  version=$("$candidate" --version 2>/dev/null) || continue
  [[ "$version" =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || continue
  major=${BASH_REMATCH[1]}
  minor=${BASH_REMATCH[2]}
  if (( major > 22 || (major == 22 && minor >= 13) )); then
    export PATH="$(dirname -- "$candidate"):$PATH"
    exec "$candidate" --env-file-if-exists="$config" scripts/start-local-browser.mjs
  fi
done

echo 'Workpane needs a working Node.js 22.13 or later. Install Node.js 24 with npm and retry.' >&2
exit 1
