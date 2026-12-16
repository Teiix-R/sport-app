#!/bin/sh
# Copie la base et les photos dans backups/. À lancer chaque nuit avec cron, par exemple :
# 15 3 * * * cd /chemin/vers/appli-sport && ./scripts/sauvegarde.sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p backups
stamp=$(date +%Y-%m-%d)
docker compose exec -T app node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/data/appli.db').exec(\"VACUUM INTO '/data/sauvegarde.db'\")"
tar -czf "backups/appli-$stamp.tar.gz" -C data sauvegarde.db photos
rm -f data/sauvegarde.db
ls -1t backups/appli-*.tar.gz | tail -n +31 | xargs -r rm --
echo "Sauvegarde faite : backups/appli-$stamp.tar.gz"
