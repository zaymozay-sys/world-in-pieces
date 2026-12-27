# Хрупкий мир 3.1.2 — обновление с 3.1.1

Выполняйте блоки в Bash от root. Ограничьте доступ игроков на время работ, оставьте localhost доступным. При ошибке остановитесь. Четвёртый блок нужен только для отката.

## 1. Проверка и резервная копия PostgreSQL
```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e HM-3.1.2.tar.gz
curl -qfL --retry 3 -o HM-3.1.2.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.1.2/HM-3.1.2.tar.gz
test ! -e hm312-release
echo "d05d74d5eb1adced1e9a1160ad36154c3313f52b9f8b69e8c8b74bd5b9b9eda8  HM-3.1.2.tar.gz" | sha256sum -c -
D=$(mktemp -d /root/hm312-pre.XXXXXXXX)
cp HM-3.1.2.tar.gz "$D/"
cd "$D"
tar xzf HM-3.1.2.tar.gz
W=$(cat /root/hm311-backup/root)
bash HM-3.1.2/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum wip_hm.dump HM-3.1.2.tar.gz HM-3.1.2/{MANIFEST,update.sh} > checksums
cd /root
mv -T "$D" hm312-release
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка
```bash
(
set -Eeuo pipefail
cd /root/hm312-release
sha256sum -c checksums
bash HM-3.1.2/update.sh install "$(cat /root/hm311-backup/root)"
)
```

## 3. Проверка
```bash
(
set -Eeuo pipefail
cd /root/hm312-release
sha256sum -c checksums
B=$(cat HM-3.1.2/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.1.2/update.sh verify "$(cat "$B/ROOT")"
)
```
Проверьте бой двух игроков, расход предметов, счётчик после перезагрузки и запись в истории.

## 4. Откат файлов без перезаписи прогресса игроков
```bash
(
set -Eeuo pipefail
cd /root/hm312-release
sha256sum -c checksums
B=$(cat HM-3.1.2/BACKUP)
bash HM-3.1.2/update.sh rollback "$B"
bash HM-3.1.2/update.sh check "$(cat "$B/ROOT")"
)
```
