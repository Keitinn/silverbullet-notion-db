#!/usr/bin/env bash
set -euo pipefail
here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
upstream="$(cd -- "${1:?pass the SilverBullet checkout path}" && pwd)"
mkdir -p "$here/dist"
(
  cd "$upstream"
  node --import tsx bin/plug-compile.ts --dist "$here/dist" "$here/notion-db-import.plug.yaml"
)
bundle="$here/dist/notion-db-import.plug.js"
{
  printf '/*!\n'
  cat "$here/THIRD_PARTY_NOTICES.txt"
  printf '\n*/\n'
  sed '/^\/\/# sourceMappingURL=/d' "$bundle"
} > "$bundle.with-notice"
mv "$bundle.with-notice" "$bundle"
rm -f "$bundle.map"
