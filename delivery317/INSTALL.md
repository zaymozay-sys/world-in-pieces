# Хрупкий мир 3.1.7

Блоки запускаются в Bash от root. Не продолжайте после ошибки. Сначала дождитесь завершения боёв. Установщик временно закрывает новые бои и останавливает сетевую службу. Кампания продолжает работать. Проверяются исходные файлы, контрольные суммы, адреса обеих служб и обновление статуса Арены. При несовпадении исходной версии не обходите проверку.

Для штатного отката дождитесь окончания боёв и истечения или отмены адресных приглашений. Меняется функция hm_arena.claim. При откате возвращается предыдущая версия функции. База из резервной копии автоматически не восстанавливается, чтобы сохранить прогресс после обновления. Сохраните каталог /root/hm317-release и каталог резервной копии файлов, путь к которому записан в HM-3.1.7/BACKUP.

## 1. Проверка и резервная копия PostgreSQL
```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm317-release
test ! -L /root/hm317-release
D=$(mktemp -d /root/hm317-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.1.7.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.1.7/HM-3.1.7.tar.gz
echo "dc17ed543ff8a7ae1415a9d20fb99a068d3b53911facbdc2a6a732428141d5e7  HM-3.1.7.tar.gz" | sha256sum -c -
tar xzf HM-3.1.7.tar.gz
W=
if test -f /root/hm316-release/HM-3.1.6/BACKUP; then
  B=$(cat /root/hm316-release/HM-3.1.6/BACKUP)
  W=$(cat "$B/ROOT")
elif test -f /root/hm316-release/webroot; then
  W=$(cat /root/hm316-release/webroot)
fi
echo "$W" > webroot
bash HM-3.1.7/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.1.7.tar.gz HM-3.1.7/{MANIFEST,update.sh} > checksums
cd /root
mv -T "$D" hm317-release
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка
```bash
(
set -Eeuo pipefail
cd /root/hm317-release
sha256sum -c checksums
bash HM-3.1.7/update.sh install "$(cat webroot)"
)
```

## 3. Проверка
```bash
(
set -Eeuo pipefail
cd /root/hm317-release
sha256sum -c checksums
B=$(cat HM-3.1.7/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.1.7/update.sh verify "$(cat "$B/ROOT")"
)
```
Проверьте бой двух игроков, расход предметов, счётчик после перезагрузки и запись в истории.

## 4. Откат файлов и функции без перезаписи прогресса игроков
```bash
(
set -Eeuo pipefail
cd /root/hm317-release
sha256sum -c checksums
B=$(cat HM-3.1.7/BACKUP)
bash HM-3.1.7/update.sh rollback "$B"
bash HM-3.1.7/update.sh check "$(cat "$B/ROOT")"
)
```
