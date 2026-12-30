# Хрупкий мир 3.4.5

Для 3.4.2 с исправлением загрузки карты (SHA-256 game.js начинается с c4cb266c). Если у вас исходная 3.4.2, проверка остановит установку. Выполняйте в Bash от root после окончания боёв, очередей и приглашений. При ошибке остановитесь. Сохраните каталоги релиза и резервных копий. Во время замены файлов сервисы ненадолго остановятся. Блок 4 нужен только при проблемах. Откат сохраняет новые таблицы и прогресс игроков.

## 1. Проверка и копия БД

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm345-release
test ! -L /root/hm345-release
D=$(mktemp -d /root/hm345-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.4.5.tar.gz https://raw.githubusercontent.com/zaymozay-sys/world-in-pieces/delivery/hm-3.4.5/delivery345/HM-3.4.5.tar.gz
echo '1483a408815089aa1feb534877e9dd0c1fbe2d3f5168d1e20d03db6030d0e0de  HM-3.4.5.tar.gz' | sha256sum -c -
tar xzf HM-3.4.5.tar.gz
(cd HM-3.4.5 && sha256sum --quiet -c MANIFEST)
W=$(cat /root/hm342-release/webroot)
echo "$W" > webroot
bash HM-3.4.5/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.4.5.tar.gz HM-3.4.5/{MANIFEST,update.sh} > checksums
cd /root
mv -nT "$D" hm345-release
test ! -e "$D"
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка

```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm345-release
sha256sum -c checksums
bash HM-3.4.5/update.sh install "$(cat webroot)"
)
```

## 3. Проверка

```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm345-release
sha256sum -c checksums
B=$(cat HM-3.4.5/BACKUP)
(cd "$B" && sha256sum --quiet -c SUMS)
bash HM-3.4.5/update.sh verify "$(cat "$B/ROOT")"
)
```

## 4. Откат на исправленную 3.4.2

```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm345-release
sha256sum -c checksums
B=$(cat HM-3.4.5/BACKUP)
bash HM-3.4.5/update.sh rollback "$B"
bash HM-3.4.5/update.sh check "$(cat "$B/ROOT")"
)
```
