# Хрупкий мир 3.4.6 «Единый мир»

Установка с официальной 3.4.5. Закройте игру, завершите бои, отмените очереди и приглашения. В Bash от root выполните первые три блока по одному. Остановитесь при ошибке. Блок 4 нужен только для отката. Файлы игры сохраняются перед заменой. Схема базы и сохранения не меняются. Оставьте каталоги релиза и резервных копий.

## 1. Проверка и копия PostgreSQL

```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm346-release
test ! -L /root/hm346-release
D=$(mktemp -d /root/hm346-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.4.6.tar.gz https://raw.githubusercontent.com/zaymozay-sys/world-in-pieces/delivery/hm-3.4.6/delivery346/HM-3.4.6.tar.gz
echo 'ce97cf7fa8e0257900d2067ac8a4fdea1e6d4d291186749c70a3f39d940da896  HM-3.4.6.tar.gz' | sha256sum -c -
tar xzf HM-3.4.6.tar.gz
(cd HM-3.4.6 && sha256sum --quiet -c MANIFEST)
W=$(cat /root/hm345-release/webroot)
echo "$W" > webroot
bash HM-3.4.6/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.4.6.tar.gz HM-3.4.6/{MANIFEST,update.sh} > checksums
cd /root
mv -nT "$D" hm346-release
test ! -e "$D"
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка

```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm346-release
sha256sum -c checksums
bash HM-3.4.6/update.sh install "$(cat webroot)"
)
```

## 3. Проверка

```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm346-release
sha256sum -c checksums
B=$(cat HM-3.4.6/BACKUP)
(cd "$B" && sha256sum --quiet -c SUMS)
bash HM-3.4.6/update.sh verify "$(cat "$B/ROOT")"
)
```

## 4. Откат на 3.4.5

```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm346-release
sha256sum -c checksums
B=$(cat HM-3.4.6/BACKUP)
bash HM-3.4.6/update.sh rollback "$B"
bash HM-3.4.6/update.sh check "$(cat "$B/ROOT")"
)
```
