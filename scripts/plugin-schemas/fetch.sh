#!/bin/sh
# usage: fetch.sh <packages root> <package name> <tarball url>
# Downloads one package and unpacks it into its own empty directory. Nothing in it is run.
root="$1"; name="$2"; url="$3"
[ -n "$root" ] && [ -n "$name" ] && [ -n "$url" ] || { echo "usage: fetch.sh <packages root> <package name> <tarball url>"; exit 2; }
safe=$(printf '%s' "$name" | sed 's/^@//; s/\//__/')
dir="$root/$safe"
rm -rf "$dir"; mkdir -p "$dir/package"
curl -sfL --max-time 120 -o "$dir/pkg.tgz" "$url" || { echo "download failed: $name"; exit 1; }
# npm tarballs keep everything under one top folder, whose name varies.
tar -xzf "$dir/pkg.tgz" -C "$dir/package" --strip-components=1 --no-same-owner --no-same-permissions || { echo "unpack failed: $name"; rm -rf "$dir"; exit 1; }
rm -f "$dir/pkg.tgz"
# A link could point outside the package, and the reader would follow it.
find "$dir" -type l -delete
[ -f "$dir/package/package.json" ] || { echo "unpack failed: $name"; exit 1; }
