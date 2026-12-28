# Хрупкий мир 3.2.0

Блоки запускаются в Bash от root. Не продолжайте после ошибки. Сначала дождитесь завершения боёв. Установщик временно закрывает новые бои и останавливает сетевую службу и аналитику. Кампания продолжает работать. Проверяются исходные файлы, контрольные суммы, адреса обеих служб и обновление статуса Арены. При несовпадении исходной версии не обходите проверку.

Для штатного отката дождитесь окончания боёв и истечения или отмены адресных приглашений. Миграции базы нет. База из резервной копии автоматически не восстанавливается, чтобы сохранить прогресс после обновления. Сохраните каталог /root/hm320-release и каталог резервной копии файлов, путь к которому записан в HM-3.2.0/BACKUP.

## 1. Проверка и резервная копия PostgreSQL
```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm320-release
test ! -L /root/hm320-release
D=$(mktemp -d /root/hm320-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.2.0.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.2.0/HM-3.2.0.tar.gz
echo "b6717d330c01a2891bb839ac8bcabef1a1d3b8cb51996ed2a44bd63e905ae644  HM-3.2.0.tar.gz" | sha256sum -c -
tar xzf HM-3.2.0.tar.gz
W=
for f in /root/hm319-release/webroot /root/hm317-release/webroot; do
  if test -s "$f" && test -d "$(cat "$f")"; then
    W=$(cat "$f")
    break
  fi
done
echo "$W" > webroot
bash HM-3.2.0/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.2.0.tar.gz HM-3.2.0/{MANIFEST,update.sh} > checksums
cd /root
mv -T "$D" hm320-release
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка с 3.1.7 или 3.1.9
```bash
(
set -Eeuo pipefail
cd /root/hm320-release
sha256sum -c checksums
bash HM-3.2.0/update.sh install "$(cat webroot)"
)
```

## 3. Проверка
```bash
(
set -Eeuo pipefail
cd /root/hm320-release
sha256sum -c checksums
B=$(cat HM-3.2.0/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.2.0/update.sh verify "$(cat "$B/ROOT")"
)
```
Проверьте бой двух игроков, расход предметов, счётчик после перезагрузки и запись в истории.

## 4. Откат файлов без перезаписи прогресса игроков
```bash
(
set -Eeuo pipefail
cd /root/hm320-release
sha256sum -c checksums
B=$(cat HM-3.2.0/BACKUP)
bash HM-3.2.0/update.sh rollback "$B"
bash HM-3.2.0/update.sh check "$(cat "$B/ROOT")"
)
```
