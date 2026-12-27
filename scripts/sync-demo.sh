#!/usr/bin/env bash
# Build/sync the FreeLB cylinder2d WASM assets into the static site and
# record provenance + checksum in assets/demo/cylinder2d/manifest.json.
#
# Usage:
#   scripts/sync-demo.sh [FREELB_DIR] [--no-build] [--no-cse]
#
# FREELB_DIR defaults to $FREELB_DIR or $HOME/FreeLB.
# By default the WASM build enables cse unrolling (-D_UNROLLFOR) with the
# FreeLB generated/lbm headers; pass --no-cse to build the plain loop path.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FREELB_DIR="${FREELB_DIR:-$HOME/FreeLB}"
DO_BUILD=1
DO_CSE=1

while (($#)); do
  case "$1" in
    --no-build) DO_BUILD=0; shift ;;
    --no-cse) DO_CSE=0; shift ;;
    -h|--help)
      sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    --*)
      echo "unknown option: $1" >&2
      exit 2
      ;;
    *)
      FREELB_DIR="$1"
      shift
      ;;
  esac
done

EXAMPLE_DIR="$FREELB_DIR/examples/cylinder2d"
BUILD_DIR="$EXAMPLE_DIR/build"
ASSET_DIR="$ROOT/assets/demo/cylinder2d"

[[ -d "$EXAMPLE_DIR" ]] || { echo "FreeLB example not found: $EXAMPLE_DIR" >&2; exit 1; }
[[ -d "$ASSET_DIR" ]] || mkdir -p "$ASSET_DIR"

if (( DO_BUILD )); then
  if (( DO_CSE )); then
    if [[ ! -f "$FREELB_DIR/third_party/cse/Makefile" ]]; then
      echo "FreeLB cse submodule missing; run: git -C $FREELB_DIR submodule update --init third_party/cse" >&2
      exit 1
    fi
    # The new FreeLB build flow uses -D_UNROLLFOR directly (lbm.h includes
    # generated/lbm/*.ur.h) and only needs generated/ on the include path.
    # build_wasm.sh bypasses make.mk, so prepare csegen/headers explicitly and
    # pass the flags through EMCC_CFLAGS.
    make -C "$FREELB_DIR" -s tools
    make -C "$FREELB_DIR/tools/cse" -s gen
    for h in moment equilibrium force; do
      [[ -f "$FREELB_DIR/generated/lbm/$h.ur.h" ]] || {
        echo "missing cse header: $FREELB_DIR/generated/lbm/$h.ur.h" >&2
        exit 1
      }
    done
    (cd "$EXAMPLE_DIR" && EMCC_CFLAGS="${EMCC_CFLAGS:+$EMCC_CFLAGS }-D_UNROLLFOR -I$FREELB_DIR/generated" ./build_wasm.sh)
  else
    (cd "$EXAMPLE_DIR" && ./build_wasm.sh)
  fi
else
  for f in cylinder2d.js cylinder2d.wasm; do
    [[ -f "$BUILD_DIR/$f" ]] || { echo "missing build output: $BUILD_DIR/$f (run without --no-build)" >&2; exit 1; }
  done
fi

cp "$BUILD_DIR/cylinder2d.js" "$ASSET_DIR/cylinder2d.js"
cp "$BUILD_DIR/cylinder2d.wasm" "$ASSET_DIR/cylinder2d.wasm"
cp "$FREELB_DIR/LICENSE" "$ASSET_DIR/LICENSE"

BENCH_OUT="$(cd "$EXAMPLE_DIR" && node bench_wasm.mjs)"
printf '%s\n' "$BENCH_OUT"
CHECKSUM="$(printf '%s\n' "$BENCH_OUT" | sed -n 's/.*100-step checksum=\([0-9.]*\).*/\1/p' | tail -1)"
[[ -n "$CHECKSUM" ]] || { echo "could not parse 100-step checksum from bench_wasm.mjs" >&2; exit 1; }

COMMIT="$(git -C "$FREELB_DIR" rev-parse HEAD)"
BRANCH="$(git -C "$FREELB_DIR" rev-parse --abbrev-ref HEAD)"
if command -v em++ >/dev/null 2>&1; then
  EMCC_VERSION="$(em++ --version 2>/dev/null | head -1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | tail -1 || true)"
else
  EMCC_VERSION=""
fi

MANIFEST_DIR="$ASSET_DIR" \
MANIFEST_COMMIT="$COMMIT" \
MANIFEST_BRANCH="$BRANCH" \
MANIFEST_EMCC="$EMCC_VERSION" \
MANIFEST_CHECKSUM="$CHECKSUM" \
MANIFEST_CSE="$DO_CSE" \
node <<'NODE'
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dir = process.env.MANIFEST_DIR;
const files = {};
for (const name of ['cylinder2d.js', 'cylinder2d.wasm', 'LICENSE']) {
  const buf = fs.readFileSync(path.join(dir, name));
  files[name] = {
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  };
}

const manifest = {
  name: 'cylinder2d',
  source: 'https://github.com/zdxying/FreeLB',
  example: 'examples/cylinder2d',
  sourceCommit: process.env.MANIFEST_COMMIT,
  sourceBranch: process.env.MANIFEST_BRANCH,
  emscripten: process.env.MANIFEST_EMCC || null,
  cse: process.env.MANIFEST_CSE === '1',
  checksum100: Number(process.env.MANIFEST_CHECKSUM),
  license: 'GPL-3.0-or-later',
  files,
};
fs.writeFileSync(
  path.join(dir, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);
NODE

node "$ROOT/scripts/verify-demo.mjs"
echo "[sync-demo] synced $(basename "$ASSET_DIR") from $FREELB_DIR @ $COMMIT"
