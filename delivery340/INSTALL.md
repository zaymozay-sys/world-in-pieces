# Хрупкий мир 3.4.0 «Мастера Арены»

Накопительная версия после 3.2.0. В неё входят рейтинг и лиги Арены, Зал славы, игроки на карте, профили, вызовы, друзья и готовые сигналы, летопись боёв, доработки интерфейсов, мини-игр и экипировки. В админке добавлены экономические отчёты и результаты испытаний боевых тактик. Экспериментальные варианты характеристик, цен и урона не включены в рабочие правила.

Обновление поддерживает штатные версии 3.1.7, 3.1.9 и 3.2.0. Скачайте HM-3.4.0.tar.gz, используйте INSTALL.md и проверьте SHA256SUMS. Установщик рассчитан на действующую конфигурацию wipgame.ru. Перед установкой обязательна проверенная копия PostgreSQL. Откат возвращает исходные файлы, добавленные таблицы и накопленные данные остаются. Rust на сервере не требуется.

Выполняйте по одному блоку в Bash от root. Дождитесь окончания боёв и отмены очередей и адресных приглашений. При ошибке остановитесь. Не удаляйте /root/hm340-release и каталог резервной копии, указанный в BACKUP. Храните дамп в защищённом месте вне VPS. Во время замены файлов сетевой сервис и аналитика временно недоступны. Миграция добавляет объекты в wip_hm. Блок 4 запускайте только при необходимости возврата версии. Он не загружает старый дамп поверх новых сохранений.

## 1. Проверка и резервная копия PostgreSQL
```bash
(
set -Eeuo pipefail
umask 077
test "$(id -u)" = 0
cd /root
test ! -e /root/hm340-release
test ! -L /root/hm340-release
D=$(mktemp -d /root/hm340-pre.XXXXXXXX)
cd "$D"
curl -qfL --retry 3 -o HM-3.4.0.tar.gz https://github.com/zaymozay-sys/world-in-pieces/releases/download/v3.4.0/HM-3.4.0.tar.gz
echo "76bc87f831c3390943cd03f81b4edeb8d4b6266d85941c5d2f48941d69be1955  HM-3.4.0.tar.gz" | sha256sum -c -
tar xzf HM-3.4.0.tar.gz
(cd HM-3.4.0 && sha256sum --quiet -c MANIFEST)
W=
for f in /root/hm320-release/webroot /root/hm319-release/webroot /root/hm317-release/webroot; do
  if test -s "$f" && test -f "$(cat "$f")/arena.html"; then
    W=$(cat "$f")
    break
  fi
done
echo "$W" > webroot
bash HM-3.4.0/update.sh check "$W"
df -h /root
(cd / && runuser -u postgres -- pg_dump -Fc --lock-wait-timeout=15s -d wip_hm) > wip_hm.dump
test -s wip_hm.dump
pg_restore -l wip_hm.dump > contents.txt
pg_restore --exit-on-error -f /dev/null wip_hm.dump
sha256sum webroot wip_hm.dump HM-3.4.0.tar.gz HM-3.4.0/{MANIFEST,update.sh} > checksums
cd /root
mv -T "$D" hm340-release
echo "PREFLIGHT AND DATABASE BACKUP OK"
)
```

## 2. Установка с 3.1.7, 3.1.9 или 3.2.0
```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm340-release
sha256sum -c checksums
bash HM-3.4.0/update.sh install "$(cat webroot)"
)
```

## 3. Проверка
```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm340-release
sha256sum -c checksums
B=$(cat HM-3.4.0/BACKUP)
(cd "$B" && sha256sum -c SUMS)
bash HM-3.4.0/update.sh verify "$(cat "$B/ROOT")"
)
```
Проверьте бой двух игроков, расход предметов, счётчик после перезагрузки и запись в истории.

## 4. Откат файлов без перезаписи прогресса игроков
```bash
(
set -Eeuo pipefail
umask 077
cd /root/hm340-release
sha256sum -c checksums
B=$(cat HM-3.4.0/BACKUP)
bash HM-3.4.0/update.sh rollback "$B"
bash HM-3.4.0/update.sh check "$(cat "$B/ROOT")"
)
```
