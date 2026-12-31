#!/usr/bin/env bash
# Unpacks qpdf, Poppler and Ghostscript into .toolchain/ without root.
# Debian/Ubuntu only. CI installs the same packages with apt instead.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
debs="$root/.toolchain/debs"
sys="$root/.toolchain/sys"
packages=(qpdf libqpdf29t64 poppler-utils libpoppler134 ghostscript)

mkdir -p "$debs" "$sys" "$root/.toolchain/bin"
cd "$debs"
printf '%s\n' "${packages[@]}" | xargs -P 5 -n 1 apt-get download
for deb in ./*.deb; do
  dpkg-deb -x "$deb" "$sys"
done

for tool in qpdf pdftoppm pdftotext pdfinfo pdfimages pdffonts pdfdetach pdfsig gs; do
  cat > "$root/.toolchain/bin/$tool" <<EOF
#!/bin/sh
export LD_LIBRARY_PATH="$sys/usr/lib/x86_64-linux-gnu\${LD_LIBRARY_PATH:+:\$LD_LIBRARY_PATH}"
exec "$sys/usr/bin/$tool" "\$@"
EOF
  chmod +x "$root/.toolchain/bin/$tool"
done
