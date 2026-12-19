#!/usr/bin/env bash
set -euo pipefail
: "${BACKUP_PASSPHRASE:?Export your backup passphrase}"
: "${1:?Pass backup filename}"
# Isolated backup drill, never overwrites live database.
docker compose exec -T db dropdb -U fincore --if-exists fincore_restore
docker compose exec -T db createdb -U fincore fincore_restore
gpg --batch --pinentry-mode loopback --passphrase-fd 3 -d "$1" 3<<<"$BACKUP_PASSPHRASE" | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U fincore fincore_restore >/dev/null
docker compose exec -T db psql -U fincore -d fincore_restore -c "SELECT COALESCE(sum(delta),0) AS ledger_net FROM ledger;"
