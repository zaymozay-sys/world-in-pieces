# Обновление с 3.4.0 до 3.4.2

Выполняйте по одному блоку в Bash от root. Дождитесь окончания боёв и отмены очередей и адресных приглашений. При ошибке остановитесь. Не удаляйте /root/hm342-release и каталог резервной копии, указанный в BACKUP. Храните дамп в защищённом месте вне VPS. Во время замены файлов сетевой сервис и аналитика временно недоступны. Миграция добавляет объекты в wip_hm. Блок 4 запускайте только при необходимости возврата версии. Он не загружает старый дамп поверх новых сохранений.

## 1. Проверка и резервная копия PostgreSQL
```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm342-release
test ! -L /root/hm342-release
D=$(mktemp -d /root/hm342-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.4.2.tar.gz https://raw.githubusercontent.com/zaymozay-sys/world-in-pieces/7b2f0cebc3d70f1d078a4ea1b17295df41f6dd2f/delivery342/HM-3.4.2.tar.gz
echo "f4df793b3e5d40211a8f95eb1c9358be09f02b72d7ebaa3ed21e22e03bc2595e  HM-3.4.2.tar.gz" | sha256sum -c -
tar xzf HM-3.4.2.tar.gz
(cd HM-3.4.2 && sha256sum --quiet -c MANIFEST)
W=
for f in /root/hm340-release/webroot; do
  if test -s "$f" && test -f "$(cat "$f")/arena.html"; then
    W=$(cat "$f")
    break
  fi
done
echo "$W" > webroot
bash HM-3.4.2/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.4.2.tar.gz HM-3.4.2/{MANIFEST,update.sh} > checksums
cd /root
mv -nT "$D" hm342-release
test ! -e "$D"
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка с 3.4.0
```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm342-release
sha256sum -c checksums
bash HM-3.4.2/update.sh install "$(cat webroot)"
)
```

## 3. Проверка
```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm342-release
sha256sum -c checksums
B=$(cat HM-3.4.2/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.4.2/update.sh verify "$(cat "$B/ROOT")"
)
```
Проверьте бой двух игроков, расход предметов, счётчик после перезагрузки и запись в истории.

## 4. Откат файлов без перезаписи прогресса игроков
```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm342-release
sha256sum -c checksums
B=$(cat HM-3.4.2/BACKUP)
bash HM-3.4.2/update.sh rollback "$B"
bash HM-3.4.2/update.sh check "$(cat "$B/ROOT")"
)
```
