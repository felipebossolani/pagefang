#!/usr/bin/env bash
# Downloads the public veraPDF corpus (CC BY 4.0) at a pinned commit into .corpus/.
# The Isartor and TWG folders come from other parties and are left out.
set -euo pipefail

commit="bb75f4f0073d9350dfd058c0162a367e6fadf25e"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target="$root/.corpus/verapdf-$commit"

if [ -d "$target" ]; then
  echo "corpus already present"
  exit 0
fi
mkdir -p "$root/.corpus"
staging="$(mktemp -d "$root/.corpus/staging.XXXXXX")"
curl -fsSL "https://codeload.github.com/veraPDF/veraPDF-corpus/tar.gz/$commit" -o "$staging/corpus.tar.gz"
mkdir "$staging/files"
tar -xzf "$staging/corpus.tar.gz" -C "$staging/files" --strip-components=1 \
  --exclude='*/Isartor test files' --exclude='*/TWG test files'
mv "$staging/files" "$target"
rm "$staging/corpus.tar.gz"
rmdir "$staging"
find "$target" -name '*.pdf' | wc -l
