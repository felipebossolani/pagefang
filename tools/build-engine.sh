#!/usr/bin/env bash
# Builds build/pagefang.wasm. Needs Blood 0.0.30, clang 16+ and wasm-ld.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.blood/bin:$PATH"

# A user-local LLVM 18 is picked up when the system has none.
llvm="$HOME/.local/llvm18/usr/lib/llvm-18"
if ! command -v wasm-ld >/dev/null && [ -x "$llvm/bin/wasm-ld" ]; then
  export PATH="$llvm/bin:$PATH"
  export BLOOD_CC="$llvm/bin/clang-18"
  export BLOOD_WASM_LD="$llvm/bin/wasm-ld"
fi

mkdir -p "$root/build"
cd "$root/engine"
blood build pagefang --target wasm32-unknown-unknown --emit cdylib --release -o "$root/build/pagefang.wasm"
printf 'raw %s bytes, gzip %s bytes\n' \
  "$(stat -c %s "$root/build/pagefang.wasm")" "$(gzip -9 -c "$root/build/pagefang.wasm" | wc -c)"
