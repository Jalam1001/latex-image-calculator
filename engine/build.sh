#!/usr/bin/env bash
# Reproducible build of the CrispEmbed OCR WebAssembly engine used by the app.
#
# Produces two variants and copies them into web/engine/:
#   web/engine/single/   SIMD, single-threaded (works everywhere)
#   web/engine/threads/  SIMD + pthreads (needs crossOriginIsolated, which the
#                        page gets from web/coi-sw.js on GitHub Pages)
#
# Requirements: git, cmake >= 3.14, ninja or make, and Emscripten SDK 6.0.2
# activated in the shell (newer emsdk 7.x fails to compile this CrispEmbed
# commit because of stricter libc++ transitive includes).
#
# Usage: engine/build.sh [workdir]

set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
WORK="${1:-$ROOT/.engine-build}"
COMMIT="$(tr -d '[:space:]' < "$HERE/CRISPEMBED_COMMIT")"
EXPECTED_EMCC="6.0.2"

command -v emcc >/dev/null || { echo "emcc not found: activate emsdk $EXPECTED_EMCC" >&2; exit 1; }
EMCC_VER="$(emcc --version | head -1 | sed -E 's/.* ([0-9]+\.[0-9]+\.[0-9]+) .*/\1/')"
if [ "$EMCC_VER" != "$EXPECTED_EMCC" ]; then
  echo "warning: emcc $EMCC_VER, expected $EXPECTED_EMCC" >&2
fi

mkdir -p "$WORK"
if [ ! -d "$WORK/CrispEmbed/.git" ]; then
  git clone https://github.com/CrispStrobe/CrispEmbed "$WORK/CrispEmbed"
fi
cd "$WORK/CrispEmbed"
git fetch --depth 1 origin "$COMMIT" 2>/dev/null || git fetch origin
git checkout --quiet "$COMMIT"
git submodule update --init --recursive --depth 1

# Local patches (see engine/patches/README.md). Applied idempotently.
for p in "$HERE"/patches/*.patch; do
  if git apply --check "$p" 2>/dev/null; then git apply "$p"; echo "applied $(basename "$p")";
  else git apply --reverse --check "$p" 2>/dev/null && echo "already applied $(basename "$p")" || { echo "patch failed: $p" >&2; exit 1; }; fi
done

./build-wasm.sh --clean
./build-wasm.sh --threads --clean

for v in single:build-wasm threads:build-wasm-threads; do
  name="${v%%:*}"; dir="${v#*:}"
  mkdir -p "$ROOT/web/engine/$name"
  cp "$dir/crispembed_ocr.js" "$dir/crispembed_ocr.wasm" "$ROOT/web/engine/$name/"
done
cp LICENSE "$ROOT/web/engine/LICENSE-CrispEmbed.txt"

( cd "$ROOT/web/engine" && sha256sum single/* threads/* > SHA256SUMS )
echo "engine built from CrispEmbed $COMMIT with emcc $EMCC_VER"
cat "$ROOT/web/engine/SHA256SUMS"
