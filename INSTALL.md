# Хрупкий мир 3.1.4

Блоки запускаются в Bash от root. Не продолжайте после ошибки. Сначала дождитесь завершения боёв. Установщик временно закрывает новые бои и останавливает сетевую службу и аналитику. Кампания продолжает работать. Проверяются исходные файлы, контрольные суммы, адреса обеих служб и обновление статуса Арены. При несовпадении исходной версии не обходите проверку.

Для штатного отката дождитесь окончания боёв и истечения или отмены адресных приглашений. При откате остаются добавленные таблицы и столбцы. База из резервной копии автоматически не восстанавливается, чтобы сохранить прогресс после обновления. Сохраните каталог /root/hm314-release и каталог резервной копии файлов, путь к которому записан в HM-3.1.4/BACKUP.

## 1. Проверка и резервная копия PostgreSQL
```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm314-release
test ! -L /root/hm314-release
D=$(mktemp -d /root/hm314-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.1.4.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.1.4/HM-3.1.4.tar.gz
echo "5badc57cfaf760a72565a81cd5757d4d5ec0bf3eeb313f7669da4a0a2a50cfc3  HM-3.1.4.tar.gz" | sha256sum -c -
tar xzf HM-3.1.4.tar.gz
W=
if test -f /root/hm313-release/HM-3.1.3/BACKUP; then
  B=$(cat /root/hm313-release/HM-3.1.3/BACKUP)
  W=$(cat "$B/ROOT")
elif test -f /root/hm313-release/webroot; then
  W=$(cat /root/hm313-release/webroot)
fi
echo "$W" > webroot
bash HM-3.1.4/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.1.4.tar.gz HM-3.1.4/{MANIFEST,update.sh} > checksums
cd /root
mv -T "$D" hm314-release
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка
```bash
(
set -Eeuo pipefail
cd /root/hm314-release
sha256sum -c checksums
bash HM-3.1.4/update.sh install "$(cat webroot)"
)
```

## 3. Проверка
```bash
(
set -Eeuo pipefail
cd /root/hm314-release
sha256sum -c checksums
B=$(cat HM-3.1.4/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.1.4/update.sh verify "$(cat "$B/ROOT")"
)
```
Проверьте бой двух игроков, расход предметов, счётчик после перезагрузки и запись в истории.

## 4. Откат файлов без перезаписи прогресса игроков
```bash
(
set -Eeuo pipefail
cd /root/hm314-release
sha256sum -c checksums
B=$(cat HM-3.1.4/BACKUP)
bash HM-3.1.4/update.sh rollback "$B"
bash HM-3.1.4/update.sh check "$(cat "$B/ROOT")"
)
```
