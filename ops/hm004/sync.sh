#!/bin/bash
set -euo pipefail
cd /
ps(){ runuser -u postgres -- psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
{
echo 'BEGIN; CREATE TEMP TABLE incoming(id uuid PRIMARY KEY, first_at timestamptz); COPY incoming FROM STDIN;'
ps wip_auth -c "COPY (SELECT a.id,min(s.created_at) FROM identity_v1.accounts a LEFT JOIN identity_v1.sessions s ON s.account_id=a.id AND s.game='hm' GROUP BY a.id) TO STDOUT" || exit 1
echo '\.'
cat <<'SQL'
INSERT INTO hm_analytics.players(account_id,first_session)
 SELECT id,first_at FROM incoming
 ON CONFLICT(account_id) DO UPDATE SET first_session=excluded.first_session
 WHERE players.first_session IS NULL OR (excluded.first_session IS NOT NULL AND players.first_session>excluded.first_session);
INSERT INTO hm_analytics.players(account_id) SELECT account_id FROM hm_analytics.latest ON CONFLICT DO NOTHING;
INSERT INTO hm_analytics.live_accounts SELECT account_id::text FROM hm_analytics.latest ON CONFLICT DO NOTHING;
INSERT INTO hm_analytics.characters(account_id) SELECT account_id FROM hm_analytics.live_accounts ON CONFLICT DO NOTHING;
INSERT INTO hm_analytics.sync_clock VALUES(true,now()) ON CONFLICT(id) DO UPDATE SET synced_at=excluded.synced_at;
COMMIT;
SQL
} | ps wip_hm
