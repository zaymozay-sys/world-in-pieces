#!/usr/bin/env bash
# One existing HM account. Read only; prints no email, ID, save JSON or tokens.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]] || { echo 'Run in the HM server root console' >&2; exit 2; }
IFS= read -rs -p 'Почта существующего героя ХМ: ' email
printf '\n'
[[ -n "$email" ]]
dir=$(cd "$(dirname "$0")" && pwd)
node=/opt/wip-runtime/node24/bin/node
[[ -x $node ]] || node=$(command -v node)
pid=$(systemctl show wip-hm-network -p MainPID --value)
runtime=$(realpath -e "/proc/$pid/cwd")
[[ $runtime == /opt/* ]]
modules=/opt/wip-accounts-1/node_modules
[[ -d $modules/pg ]]
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
uid_and_session=$(
 export HM_DIAG_EMAIL="$email"
 runuser -u postgres -- psql -XqAtw -h /var/run/postgresql -d wip_auth -v ON_ERROR_STOP=1 <<'SQL'
\getenv mail HM_DIAG_EMAIL
BEGIN READ ONLY;
SELECT a.id::text || '|' || EXISTS (
 SELECT 1 FROM identity_v1.sessions s
 WHERE s.account_id=a.id AND s.game='hm' AND s.revoked_at IS NULL AND s.expires_at>now()
)::text
FROM identity_v1.accounts a WHERE lower(a.email)=lower(:'mail');
ROLLBACK;
SQL
)
unset email
if [[ -z $uid_and_session ]]; then echo 'Указанная почта не найдена в wip_auth.'; exit; fi
IFS='|' read -r uid session <<<"$uid_and_session"
[[ $uid =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]
printf 'Аккаунт найден; действующая сессия ХМ: %s\n' "$session"
"$node" "$dir/package.cjs" "$dir/../.." "$tmp/package" >/dev/null
(
 export HM_DIAG_UID="$uid"
 runuser -u postgres -- psql -XqAtw -h /var/run/postgresql -d wip_hm -v ON_ERROR_STOP=1 <<'SQL'
\getenv uid HM_DIAG_UID
BEGIN READ ONLY;
SELECT json_build_object(
 'cloud_revision',(SELECT max(revision) FROM cloud_v1.saves WHERE account_id=:'uid'::uuid),
 'latest_revision',(SELECT revision FROM hm_analytics.latest WHERE account_id=:'uid'::uuid),
 'arena',(SELECT json_build_object('revision',revision,'campaign',campaign) FROM hm_arena.cards WHERE account_id=:'uid'::uuid),
 'has_room',EXISTS(SELECT 1 FROM hm_arena.members WHERE actor::text=:'uid')
);
ROLLBACK;
SQL
) | NODE_PATH="$modules" "$node" -e '
const fs = require("node:fs");
const {inspectCard} = require(process.argv[1]);
const r = JSON.parse(fs.readFileSync(0, "utf8"));
const diagnosis = inspectCard(r.arena?.campaign);
const p = r.arena?.campaign;
const markers = Object.fromEntries(["battle","activeBattle","pve","ticket"].map(k => [k,!!p?.[k]]));
console.log(JSON.stringify({cloudRevision:r.cloud_revision,latestRevision:r.latest_revision,arenaRevision:r.arena?.revision??null,hasRoom:r.has_room,arenaReady:!!diagnosis.card,blocked:diagnosis.blocked,detail:diagnosis.detail,markers},null,2));
' "$tmp/package/core/server/accounts/hm-live.cjs"
