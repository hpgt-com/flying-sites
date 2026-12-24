#!/usr/bin/env bash
# Skriver filene i en kopi av arkivet til R2-bøtta hpgt-data-archive med Wrangler fra workers/data, ett objekt om gangen.
# Brukes av «Gjenoppretting» (--remote, bøtta i Cloudflare) og av øvelsen (--local, den lokale bøtta på runneren).
# Feiler når kopien er tom, og når en fil ikke lar seg skrive.
#
#   scripts/restore-archive.sh <mappe med arkivet> --remote
#   scripts/restore-archive.sh <mappe med arkivet> --local --persist-to <mappe>
set -euo pipefail

archive=$(cd "$1" && pwd)
shift
cd "$(dirname "$0")/../workers/data"

mapfile -d '' -t files < <(find "$archive" -type f -print0 | sort -z)
[ "${#files[@]}" -gt 0 ] || { echo "Ingen filer i $archive" >&2; exit 1; }

n=0
for file in "${files[@]}"; do
  ./node_modules/.bin/wrangler r2 object put "hpgt-data-archive/${file#"$archive"/}" --file "$file" "$@" > /dev/null
  n=$((n + 1))
  if [ $((n % 100)) -eq 0 ]; then echo "$n av ${#files[@]} filer skrevet"; fi
done
echo "$n filer skrevet til R2"
