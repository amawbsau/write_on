#!/bin/sh
# The nightly backup, run on the server's machine by cron (deploy/RUNBOOK.md, step 10):
#   sudo sh /opt/write_on/deploy/backup.sh
# Makes an encrypted backup inside the running server (server/backup.js), which keeps the
# newest 14 in /var/backups/write_on, then copies them off the machine if OFFSITE is set in
# /etc/write_on/backup.conf:
#   OFFSITE="rsync:<sub>@<main>.your-storagebox.de:backups/"     a Storage Box sub-account, over SSH
#   OFFSITE="rclone:<remote>:<bucket>/write_on"                   an S3-compatible bucket
# The copies are encrypted; the keys that open them are never copied with them.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
conf="${WRITE_ON_BACKUP_CONF:-/etc/write_on/backup.conf}"
backups="${WRITE_ON_BACKUPS:-/var/backups/write_on}"
OFFSITE=""
OFFSITE_SSH_PORT=23
if [ -r "$conf" ]; then . "$conf"; fi

# No -f: Compose reads deploy/.env, whose COMPOSE_FILE names the overlay on the KVM4. From deploy/,
# as cron runs this from root's home: Compose resolves COMPOSE_FILE's relative paths against the
# working directory, not --project-directory.
(cd "$here" && docker compose --project-directory "$here" exec -T server node backup.js)

# When the last off-site copy finished: `deploy.sh status` and `upgrade` read its age.
copied() { touch "$backups/.last-offsite"; echo "Copied to $1"; }

case "$OFFSITE" in
  "") echo "No off-site copy: set OFFSITE in $conf (RUNBOOK.md, \"Off-site copies\")." ;;
  rsync:*) rsync -a -e "ssh -p $OFFSITE_SSH_PORT" "$backups/" "${OFFSITE#rsync:}" && copied "${OFFSITE#rsync:}" ;;
  rclone:*) rclone copy "$backups" "${OFFSITE#rclone:}" && copied "${OFFSITE#rclone:}" ;;
  *) echo "OFFSITE must start with rsync: or rclone:, not \"$OFFSITE\"" >&2; exit 1 ;;
esac
