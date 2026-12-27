# Хрупкий мир 3.1.3 — обновление с 3.1.2

Выполняйте блоки в Bash от root. Ограничьте доступ игроков на время работ, оставьте localhost доступным. При ошибке остановитесь. Четвёртый блок нужен только для отката.

Установщик проверяет совпадение исходных файлов, включая админку из /opt/hm-analytics/current, и отсутствие незавершённых матчей. При несовпадении остановитесь. Не подменяйте контрольные суммы. Резервная копия базы остаётся в /root/hm313-release/wip_hm.dump. Откат возвращает только файлы. Переустановка после отката требует новой папки подготовки.

Для перехода с 3.1.2 ограничьте вход на стороне веб-сервера. Новая функция паузы будет доступна уже после установки. Флаг /run/hm-arena-maintenance закрывает создание боёв, сохраняя активные. Для следующих обновлений администратор создаёт этот файл от root и удаляет после проверок. Установщик 3.1.3 сам управляет флагом при переключении. Настройка nginx не меняется. Файл /online/maintenance.html можно подключить как страницу обслуживания для новых входов.

## 1. Проверка и резервная копия PostgreSQL
```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm313-release
D=$(mktemp -d /root/hm313-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.1.3.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.1.3/HM-3.1.3.tar.gz
echo "15ef60697367d30cd48e5bda5ae4fda5ed09a2fb3fa0c46514f6caa07e06cb1e  HM-3.1.3.tar.gz" | sha256sum -c -
tar xzf HM-3.1.3.tar.gz
W=
if test -f /root/hm312-release/HM-3.1.2/BACKUP; then
  B=$(cat /root/hm312-release/HM-3.1.2/BACKUP)
  W=$(cat "$B/ROOT")
elif test -f /root/hm311-backup/root; then
  W=$(cat /root/hm311-backup/root)
fi
echo "$W" > webroot
bash HM-3.1.3/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.1.3.tar.gz HM-3.1.3/{MANIFEST,update.sh} > checksums
cd /root
mv -T "$D" hm313-release
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка
```bash
(
set -Eeuo pipefail
cd /root/hm313-release
sha256sum -c checksums
bash HM-3.1.3/update.sh install "$(cat webroot)"
)
```

## 3. Проверка
```bash
(
set -Eeuo pipefail
cd /root/hm313-release
sha256sum -c checksums
B=$(cat HM-3.1.3/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.1.3/update.sh verify "$(cat "$B/ROOT")"
)
```
Проверьте бой двух игроков, расход предметов, счётчик после перезагрузки и запись в истории.

## 4. Откат файлов без перезаписи прогресса игроков
```bash
(
set -Eeuo pipefail
cd /root/hm313-release
sha256sum -c checksums
B=$(cat HM-3.1.3/BACKUP)
bash HM-3.1.3/update.sh rollback "$B"
bash HM-3.1.3/update.sh check "$(cat "$B/ROOT")"
)
```
