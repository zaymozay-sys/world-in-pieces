#!/bin/bash
set -Eeuo pipefail
umask 022
cd /
[ "$(id -u)" = 0 ]
. /etc/os-release
[[ "$ID" = ubuntu && "$VERSION_ID" = 24.04 ]] || { echo 'Expected Ubuntu 24.04'; exit 1; }
case "$(dpkg --print-architecture)" in
 amd64) arch=x64 ;;
 arm64) arch=arm64 ;;
 *) exit 1 ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
echo '=== Packages ==='
apt-get update -qq
apt-get install --no-remove -y -qq ca-certificates curl xz-utils postgresql-16 postgresql-client-16
echo '=== Node 24 ==='
base=https://nodejs.org/dist/latest-v24.x
mkdir -p /opt/wip-runtime
if [[ ! -x /opt/wip-runtime/node24/bin/node ]]; then
 (
 cd "$tmp"
 curl -q -fsSL --proto '=https' --retry 3 "$base/SHASUMS256.txt" -o sums
 awk -v suffix="linux-$arch.tar.xz" '$2 ~ /^node-v24\.[0-9]+\.[0-9]+-linux-(x64|arm64)\.tar\.xz$/ && index($2,suffix){print}' sums > selected
 test "$(wc -l < selected)" -eq 1
 file=$(awk '{print $2}' selected)
 curl -q -fsSL --proto '=https' --retry 3 "$base/$file" -o "$file"
 sha256sum -c selected
 mkdir runtime
 tar -xJf "$file" --no-same-owner -C runtime --strip-components=1
 runtime/bin/node --version
 mv -T runtime /opt/wip-runtime/node24
 )
fi
export PATH=/opt/wip-runtime/node24/bin:$PATH
node -e "if(process.versions.node.split('.')[0]!=='24')process.exit(1)"
echo '=== PostgreSQL ==='
systemctl enable --now postgresql.service
systemctl start postgresql@16-main.service
port=$(pg_lsclusters -h | awk '$1==16 && $2=="main"{print $3}')
test "$port" = 5432 || { echo "Unexpected PostgreSQL port $port"; exit 1; }
sql(){ runuser -u postgres -- psql -X -h /var/run/postgresql -p 5432 -v ON_ERROR_STOP=1 -Atq -d postgres -c "$1"; }
[[ "$(sql 'show listen_addresses')" = localhost || -z "$(sql 'show listen_addresses')" ]] || { echo "Check PostgreSQL network settings"; exit 1; }
for role in wip_auth wip_hm wip_psr; do
 if ! id "$role" >/dev/null 2>&1; then
   useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$role"
 fi
 test "$(getent passwd "$role" | cut -d: -f7)" = /usr/sbin/nologin
 if [[ -z "$(sql "SELECT 1 FROM pg_roles WHERE rolname='$role'")" ]]; then
   sql "CREATE ROLE $role LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 12"
 fi
 test "$(sql "SELECT count(*) FROM pg_roles WHERE rolname='$role' AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)")" = 1
 if [[ -z "$(sql "SELECT 1 FROM pg_database WHERE datname='$role'")" ]]; then
   sql "CREATE DATABASE $role OWNER $role"
 fi
 test "$(sql "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='$role'")" = "$role"
 sql "REVOKE ALL ON DATABASE $role FROM PUBLIC"
done
for role in wip_auth wip_hm wip_psr; do
 runuser -u "$role" -- psql -X -w -h /var/run/postgresql -p 5432 -d "$role" -Atq -v ON_ERROR_STOP=1 -c 'BEGIN; CREATE TEMP TABLE probe(id int); INSERT INTO probe VALUES(1); SELECT current_user,current_database(),count(*) FROM probe; ROLLBACK;'
 for other in wip_auth wip_hm wip_psr; do
   if [[ "$role" != "$other" ]]; then
     test "$(sql "SELECT has_database_privilege('$role','$other','CONNECT')")" = f
   fi
 done
done
echo '=== SUMMARY ==='
echo "Node $(node -v), npm $(npm -v)"
sql 'show server_version'
echo '3 database connections and 6 isolation checks OK'
nginx -t
for site in wipgame.ru wiparena.ru fotokotprint.ru; do
 curl -fsS --max-time 15 -o /dev/null -w "$site %{http_code}\n" "https://$site/"
done
echo '=== SETUP OK ==='
