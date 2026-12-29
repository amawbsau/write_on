#!/bin/sh
# Makes the server's keys once, in an env file outside the repository, mode 600
# (deploy/RUNBOOK.md, step 6):  sudo sh deploy/make-secrets.sh [/etc/write_on/secrets.env]
# WRITE_ON_DRAFT_KEYS seals drafts; WRITE_ON_AI_KEYS seals stored AI keys and
# WRITE_ON_BACKUP_KEYS seals backups, each a key of its own. It never prints a key and never
# overwrites the file: losing it loses every draft.
set -eu

file="${1:-/etc/write_on/secrets.env}"
if [ -e "$file" ]; then
  echo "$file already exists: keep it, it holds the keys your drafts and backups need." >&2
  exit 1
fi

umask 077
mkdir -p "$(dirname "$file")"
month=$(date -u +%Y%m)
{
  echo "# drafti.ng's keys, made $(date -u +%Y-%m-%d). Keep a copy off this server (RUNBOOK.md, \"Secrets\")."
  echo "WRITE_ON_DRAFT_KEYS=d$month:$(openssl rand -base64 32)"
  echo "WRITE_ON_AI_KEYS=a$month:$(openssl rand -base64 32)"
  echo "WRITE_ON_BACKUP_KEYS=b$month:$(openssl rand -base64 32)"
} > "$file"
chmod 600 "$file"
echo "Made $file (mode 600). Copy its contents into your password manager now."
