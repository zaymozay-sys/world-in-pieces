#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
[[ -z $(git status --porcelain) ]]
out=$(realpath -m "${1:?new output directory}")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node ops/hm005/package.cjs . "$tmp/build"
mkdir "$out"
git rev-parse HEAD > "$out/COMMIT"
cp ops/hm005/{update311.sh,arena-items.sql} "$out/"
cd "$tmp/build"
for f in online/{index.html,arena.html,battle.html,game.js,battle.js,campaign.js} core/js/{bestiary,medals,village}.js core/server/accounts/hm-live.cjs core/tools/hm-authoritative-{battle,card,effects,matchmaking,pg-rows,server}.cjs core/tools/hm-tactical-{offline,server}.cjs core/tools/vendor/hm-core/{protocol,battle-items}.cjs; do
 install -Dm644 "$f" "$out/$f"
done
cd "$out"
sha256sum COMMIT arena-items.sql update311.sh $(find core online -type f | LC_ALL=C sort) > MANIFEST
sha256sum --quiet -c MANIFEST
