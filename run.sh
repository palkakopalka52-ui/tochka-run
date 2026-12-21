#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'; then
  printf '%s\n' 'Потребуется Node.js версии 24 или новее.' >&2
  exit 1
fi
if [[ ! -x node_modules/.bin/vite ]]; then
  npm ci
fi
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build
exec node server/index.ts
