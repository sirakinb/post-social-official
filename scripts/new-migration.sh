#!/usr/bin/env bash
# Starts a schema change: an empty file in migrations/, named the way backend/lib/migrations.ts
# expects.   npm run db:new -- add-post-notes
set -euo pipefail
cd "$(dirname "$0")/.."
name="${1:-}"
[[ "$name" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "Usage: npm run db:new -- <name-in-lowercase-with-dashes>" >&2; exit 1; }
file="migrations/$(date -u +%Y%m%d%H%M%S)_$name.sql"
: > "$file"
echo "$file"
