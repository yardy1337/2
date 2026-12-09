#!/bin/sh
# Ежедневная резервная копия БД и загруженных фото (ТЗ §17).
# Запуск из каталога проекта на сервере; пример для crontab хоста:
#   15 3 * * * cd /opt/nastenka && ./deploy/backup.sh >> /var/log/nastenka-backup.log 2>&1
# Копии складываются в ./backups. Удаление старых копий и перенос копии вне сервера
# (обязательно!) настраиваются отдельно владельцем сервера.
#
# Восстановление БД:
#   docker compose exec -T db pg_restore -U nastenka -d nastenka --clean < backups/db-XXXX.dump
# Восстановление фото:
#   docker compose run --rm --no-deps -T -v "$PWD/backups":/backup --entrypoint sh app \
#     -c "tar xzf /backup/uploads-XXXX.tgz -C /app/var"
set -eu
STAMP=$(date +%Y%m%d-%H%M)
mkdir -p ./backups
docker compose exec -T db pg_dump -U nastenka -Fc nastenka > "./backups/db-$STAMP.dump"
docker compose run --rm --no-deps -T -v "$PWD/backups":/backup --entrypoint sh app \
  -c "tar czf /backup/uploads-$STAMP.tgz -C /app/var uploads"
echo "backup ok $STAMP"
