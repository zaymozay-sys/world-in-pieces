#!/bin/bash
set -Eeuo pipefail
umask 077
cd /
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
dbs=(wip_auth wip_hm wip_psr)
dir=/var/backups/wip-postgres
pg(){ runuser -u postgres -- "$@"; }
sql(){ runuser -u "$1" -- psql -Xq -w -v ON_ERROR_STOP=1 -d "$1"; }
backup(){
  exec 9>/run/wip-db-backup.lock
  flock -n 9
  install -d -m 700 "$dir"
  local tmp stamp db
  tmp=$(mktemp -d "$dir/.partial.XXXXXX")
  stamp=$(date -u +%Y%m%dT%H%M%S%NZ)
  (
    cd "$tmp"
    for db in "${dbs[@]}"; do
      (cd /; pg pg_dump -Fc -d "$db") > "$db.dump"
      pg_restore --list "$db.dump" >/dev/null
    done
    sha256sum *.dump > SHA256SUMS
    sha256sum -c SHA256SUMS
  )
  mv -T "$tmp" "$dir/$stamp"
  ln -sfn "$stamp" "$dir/latest"
  find "$dir" -mindepth 1 -maxdepth 1 -type d -name '????????T???????????????Z' -mtime +14 -exec rm -rf -- {} +
  echo "DB BACKUP OK $stamp"
}
if [[ ${1:-} == backup ]]; then backup; exit; fi
[[ $EUID == 0 && ${1:-} == install ]]
for db in "${dbs[@]}"; do
  sql "$db" <<< 'SELECT current_database();'
done
bash "$0" backup
sql wip_auth <<'SQL'
BEGIN;
CREATE SCHEMA IF NOT EXISTS identity_v1;
SET LOCAL search_path=identity_v1;
CREATE TABLE IF NOT EXISTS accounts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email=btrim(email)),
 verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS unique_email ON accounts(lower(email));
CREATE TABLE IF NOT EXISTS challenges(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL,
 code_mac bytea NOT NULL CHECK(octet_length(code_mac)=32),
 attempts smallint NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, used_at timestamptz,
 CHECK(expires_at>created_at)
);
CREATE INDEX IF NOT EXISTS challenge_email ON challenges(lower(email),created_at);
CREATE TABLE IF NOT EXISTS sessions(
 token_hash bytea PRIMARY KEY CHECK(octet_length(token_hash)=32),
 account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 game text NOT NULL CHECK(game IN ('hm','psr')),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, revoked_at timestamptz
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device text;
CREATE INDEX IF NOT EXISTS session_owner ON sessions(account_id);
CREATE TABLE IF NOT EXISTS consents(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('account_processing')),
 version text NOT NULL CHECK(version ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 source text NOT NULL CHECK(source IN ('hm-otp','psr-otp')),
 UNIQUE(account_id,kind,version)
);
CREATE INDEX IF NOT EXISTS consents_account ON consents(account_id,accepted_at DESC);
REVOKE ALL ON consents FROM PUBLIC;
COMMIT;
SQL
for db in wip_hm wip_psr; do
sql "$db" <<'SQL'
BEGIN;
CREATE SCHEMA IF NOT EXISTS cloud_v1;
CREATE TABLE IF NOT EXISTS cloud_v1.saves(
 account_id uuid NOT NULL, revision bigint NOT NULL CHECK(revision>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account_id,revision)
);
CREATE OR REPLACE FUNCTION cloud_v1.save(uid uuid, expected bigint, body jsonb)
RETURNS bigint LANGUAGE plpgsql AS $fn$
DECLARE rev bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,0));
 SELECT coalesce(max(revision),0) INTO rev FROM cloud_v1.saves WHERE account_id=uid;
 IF expected IS DISTINCT FROM rev THEN RAISE EXCEPTION 'revision_conflict'; END IF;
 INSERT INTO cloud_v1.saves(account_id,revision,payload) VALUES(uid,rev+1,body);
 DELETE FROM cloud_v1.saves WHERE account_id=uid AND revision<=rev-5;
 RETURN rev+1;
END
$fn$;
COMMIT;
BEGIN;
DO $test$
DECLARE uid uuid:=gen_random_uuid();
BEGIN
 FOR i IN 0..7 LOOP PERFORM cloud_v1.save(uid,i,'{}'); END LOOP;
 IF (SELECT count(*) FROM cloud_v1.saves WHERE account_id=uid)<>6 THEN RAISE EXCEPTION 'history'; END IF;
 BEGIN
  PERFORM cloud_v1.save(uid,1,'{}');
  RAISE EXCEPTION 'stale write accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'revision_conflict' THEN RAISE; END IF;
 END;
END
$test$;
ROLLBACK;
SQL
echo "$db HISTORY AND CONFLICT OK"
done
install -m 700 "$0" /usr/local/sbin/wip-db-manager
install -m 644 /dev/null /etc/systemd/system/wip-db-backup.service
cat >/etc/systemd/system/wip-db-backup.service <<'UNIT'
[Unit]
Description=WIP database backups
After=postgresql.service
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/wip-db-manager backup
Nice=15
TimeoutStartSec=30min
UNIT
install -m 644 /dev/null /etc/systemd/system/wip-db-backup.timer
cat >/etc/systemd/system/wip-db-backup.timer <<'UNIT'
[Unit]
Description=WIP daily database backup
[Timer]
OnCalendar=*-*-* 04:30:00 Europe/Moscow
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl start wip-db-backup.service
for db in "${dbs[@]}"; do
  scratch="wip_verify_${db}_$$"
  pg createdb -T template0 "$scratch"
  trap 'pg dropdb "$scratch"' EXIT
  pg pg_restore -x -O --exit-on-error -d "$scratch" < "$dir/latest/$db.dump"
  table=cloud_v1.saves
  if [[ $db == wip_auth ]]; then table=identity_v1.accounts; fi
  pg psql -Xq -v ON_ERROR_STOP=1 -d "$scratch" -c "SELECT * FROM $table LIMIT 0" >/dev/null
  pg dropdb "$scratch"
  trap - EXIT
  echo "$db RESTORE OK"
done
systemctl enable --now wip-db-backup.timer
systemctl list-timers wip-db-backup.timer --no-pager
echo '=== DATABASE SETUP OK ==='
