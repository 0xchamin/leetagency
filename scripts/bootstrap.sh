#!/usr/bin/env bash
# Install the project-local toolchain into .tooling/.
# Nothing is installed machine-wide. See ADR 0007.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLING="$ROOT/.tooling"
NODE_MAJOR="22"

if [ -x "$TOOLING/node/bin/node" ]; then
  echo "toolchain present: node $("$TOOLING/node/bin/node" -v)"
  exit 0
fi

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)  PLATFORM="darwin-arm64" ;;
  Darwin-x86_64) PLATFORM="darwin-x64"   ;;
  Linux-aarch64) PLATFORM="linux-arm64"  ;;
  Linux-x86_64)  PLATFORM="linux-x64"    ;;
  *) echo "unsupported platform: $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac

mkdir -p "$TOOLING"
cd "$TOOLING"

BASE="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
echo "fetching node ${NODE_MAJOR}.x for ${PLATFORM}..."
curl -fsSL "$BASE/SHASUMS256.txt" -o SHASUMS256.txt

TARBALL="$(grep "${PLATFORM}.tar.xz" SHASUMS256.txt | awk '{print $2}')"
[ -n "$TARBALL" ] || { echo "no tarball for ${PLATFORM}" >&2; exit 1; }

curl -fsSL --progress-bar "$BASE/$TARBALL" -o "$TARBALL"
grep "$TARBALL" SHASUMS256.txt | shasum -a 256 -c -   # fails loudly on mismatch

tar -xf "$TARBALL"
mv "${TARBALL%.tar.xz}" node
rm -f "$TARBALL" SHASUMS256.txt

echo "installed node $("$TOOLING/node/bin/node" -v) at .tooling/node"
echo "use it via ./dev  (e.g. ./dev npm install)"
