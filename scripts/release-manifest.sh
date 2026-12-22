#!/usr/bin/env bash
# Generate SHA-256 checksums for a release workspace; does not include secrets or generated output.
set -Eeuo pipefail

command -v sha256sum >/dev/null 2>&1 || { echo 'sha256sum is required' >&2; exit 1; }
mkdir -p release
manifest="release/SHA256SUMS"
: > "$manifest"
while IFS= read -r -d '' file; do
  rel="${file#./}"
  printf '%s  %s\n' "$(sha256sum "$file" | awk '{print $1}')" "$rel" >> "$manifest"
done < <(find . -type f \
  ! -path './.git/*' \
  ! -path './node_modules/*' \
  ! -path './.next/*' \
  ! -path './release/*' \
  ! -name '.env*' \
  -print0 | sort -z)

if [[ ! -s "$manifest" ]]; then
  echo 'No files found to checksum' >&2
  exit 1
fi
printf 'Wrote %s (%s files)\n' "$manifest" "$(wc -l < "$manifest" | tr -d ' ')"
