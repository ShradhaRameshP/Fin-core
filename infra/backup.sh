#!/usr/bin/env bash
set -euo pipefail
: "${BACKUP_PASSPHRASE:?Export a strong backup passphrase}"
mkdir -p backups
umask 077
file="backups/fincore-$(date -u +%Y%m%dT%H%M%SZ).sql.gpg"
docker compose exec -T db pg_dump -U fincore -d fincore --no-owner --no-privileges | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 -o "$file" 3<<<"$BACKUP_PASSPHRASE"
echo "Encrypted backup: $file"
