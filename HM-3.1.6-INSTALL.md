# HM 3.1.6

Run blocks 1 to 3 in Bash as root after all matches and private invitations have ended. Stop on any error. Keep both backup directories. Block 4 is for rollback only. No database migration. A normal rollback preserves new progress and does not restore the database dump.

## 1. Preflight and database backup

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e hm316-release
test ! -L hm316-release
D=$(mktemp -d /root/hm316-pre.XXXXXXXX)
cd "$D"
F=HM-3.1.6.tar.gz
curl -qfL --retry 3 -o "$F" "https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.1.6/$F"
echo "109562006a33fee089345972cd39803f7ea78594d32cf653bb98fb198fe2edff  $F" | sha256sum -c -
tar -xzf "$F"
P=HM-3.1.6
test "$(cat "$P/COMMIT")" = b337c3135c850f26e931ccb3255171cdd7e61533
W=
if test -f /root/hm315-release/HM-3.1.5/BACKUP; then
  B=$(cat /root/hm315-release/HM-3.1.5/BACKUP)
  W=$(cat "$B/ROOT")
elif test -f /root/hm315-release/webroot; then
  W=$(cat /root/hm315-release/webroot)
fi
printf '%s\n' "$W" > webroot
bash "$P/update.sh" check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump "$F" "$P/MANIFEST" "$P/update.sh" > checksums
cd /root
mv -T "$D" hm316-release
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Install over 3.1.5

```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm316-release
sha256sum -c checksums
bash HM-3.1.6/update.sh install "$(cat webroot)"
cat HM-3.1.6/BACKUP
)
```

## 3. Verify 3.1.6

```bash
(
set -Eeuo pipefail
cd /root/hm316-release
sha256sum -c checksums
B=$(cat HM-3.1.6/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.1.6/update.sh verify "$(cat "$B/ROOT")"
echo "VERSION 3.1.6 VERIFIED"
)
```

## 4. Roll back to 3.1.5

```bash
(
set -Eeuo pipefail
cd /root/hm316-release
sha256sum -c checksums
B=$(cat HM-3.1.6/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.1.6/update.sh rollback "$B"
bash HM-3.1.6/update.sh check "$(cat "$B/ROOT")"
echo "VERSION 3.1.5 RESTORED"
)
```
