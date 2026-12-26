#!/usr/bin/env bash
# Build an upgrade only, without fresh-install tools or service configuration.
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
[[ -z $(git status --porcelain) ]]
out=$(realpath -m "${1:?new output directory}")
mkdir "$out"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node ops/hm005/package.cjs . "$tmp/pkg"
git rev-parse HEAD > "$out/COMMIT"
cp ops/hm005/update310.sh "$out/"
cd "$tmp/pkg"
for f in online/{index.html,arena.html,battle.html,game.js,battle.js,campaign.js,css/battle-dock.css} core/tools/{hm-authoritative-battle.cjs,hm-authoritative-effects.cjs,vendor/hm-core/protocol.cjs}; do
 install -Dm644 "$f" "$out/$f"
done
cd "$out"
sha256sum COMMIT update310.sh $(find core online -type f | LC_ALL=C sort) > MANIFEST
sha256sum --quiet -c MANIFEST
