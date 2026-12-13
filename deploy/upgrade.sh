#!/bin/sh
# The upgrade in one command (deploy/RUNBOOK.md, step 12), run on the server's machine:
#   sudo sh /opt/write_on/deploy/upgrade.sh             back up, pull, rebuild, restart, check
#   sudo sh /opt/write_on/deploy/upgrade.sh --dry-run   check and say what would change
# Each step says what it confirmed (✓) or what failed (✗), and a failure stops it before
# anything further changes. If the new version fails its checks, it prints the way back.
# Needs only what the runbook installs: sh, git, Docker Compose and curl. It never reads
# /etc/write_on/secrets.env and prints no key.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
repo=$(dirname "$here")
wait_seconds=120
n_steps=6

usage() {
  cat <<EOF
Usage: sudo sh /opt/write_on/deploy/upgrade.sh [--dry-run | --force | --rollback <commit> | --help]

Upgrades Write_On on this server in six steps, each confirmed before the next:
  1. Checks: run as root, no local changes in $repo, the server running and healthy
  2. Back up (deploy/backup.sh), and check the new backup is there and opens
  3. Get the latest code (git pull --ff-only), listing the commits it brings in
  4. Rebuild and restart (docker compose up -d --build)
  5. Check it worked: health, the "listening" line, the page, /api/session
  6. Tidy: remove unused images

  --dry-run            Step 1 and step 3's fetch: say what would change, change nothing
  --force              Rebuild and restart even when there is nothing new
  --rollback <commit>  Go back to <commit>: check it out, rebuild, restart and check
                       (never touches the database; restoring a backup is RUNBOOK.md, step 11)
  --help               This text
EOF
}

say() { printf '%s\n' "$*"; }
ok() { printf '   ✓ %s\n' "$*"; }
note() { printf '   • %s\n' "$*"; }
indent() { sed 's/^/     /'; }
heading() { printf '\n%s. %s\n' "$1" "$2"; }

# ✗ <what failed>, then each further argument as a line of what to do; exits 1.
fail() {
  printf '   ✗ %s\n' "$1"
  shift
  for line in "$@"; do printf '     %s\n' "$line"; done
  exit 1
}

compose() { docker compose --project-directory "$here" "$@"; }

# A setting from the environment, else from deploy/.env (as Compose reads it), else the default.
setting() {
  eval "value=\${$1:-}"
  if [ -z "$value" ] && [ -r "$here/.env" ]; then
    value=$(sed -n "s/^$1=//p" "$here/.env" | tail -n 1 | sed -e 's/^["'\'']//' -e 's/["'\'']$//')
  fi
  printf '%s' "${value:-$2}"
}

commit_line() { git -C "$repo" log -1 --format='%h %s' "$1"; }

check_root() {
  [ "$(id -u)" = 0 ] || fail "Not run as root." "Run it as: sudo sh $here/upgrade.sh"
  ok "Run as root"
}

check_clean() {
  git -C "$repo" rev-parse --is-inside-work-tree >/dev/null 2>&1 || fail "$repo is not a git checkout." "Get the code as in RUNBOOK.md, step 5."
  changes=$(git -C "$repo" status --porcelain)
  if [ -n "$changes" ]; then
    printf '   ✗ %s has local changes:\n' "$repo"
    printf '%s\n' "$changes" | indent
    fail "Nothing has changed." "Keep a copy of anything you need, undo them (sudo git -C $repo stash), then run this again."
  fi
  ok "$repo has no local changes"
}

step_checks() {
  heading 1 "Checks"
  check_root
  check_clean
  domain=$(setting WRITE_ON_DOMAIN "")
  [ -n "$domain" ] || fail "WRITE_ON_DOMAIN isn't set in $here/.env." "Set it as in RUNBOOK.md, step 5."
  state=$(compose ps --format '{{.State}} {{.Health}}' server 2>&1) || fail "docker compose couldn't list the server: $state"
  [ "$state" = "running healthy" ] || fail "The server isn't running and healthy now (${state:-not running})." \
    "Upgrade a working server only: see RUNBOOK.md, \"If something breaks\". To upgrade anyway, follow the manual steps in RUNBOOK.md, step 12."
  ok "The server is running and healthy"
  old=$(git -C "$repo" rev-parse HEAD)
  branch=$(git -C "$repo" symbolic-ref -q --short HEAD || true)
  if [ -n "$branch" ]; then where="branch $branch"; else where="not on a branch, as a rollback leaves it"; fi
  ok "Now at $(commit_line "$old") ($where)"
  ok "Domain: $domain"
}

step_backup() {
  heading 2 "Back up"
  backups=$(setting WRITE_ON_BACKUPS /var/backups/write_on)
  if ! made=$(WRITE_ON_BACKUPS="$backups" sh "$here/backup.sh" 2>&1); then
    printf '%s\n' "$made" | indent
    fail "The backup failed (above)." "Nothing has changed. RUNBOOK.md, \"If something breaks\" (\"The nightly backup failed\"), then run this again."
  fi
  printf '%s\n' "$made" | indent
  backup=$(find "$backups" -maxdepth 1 -type f -name 'write_on-*.wob' -newer "$tmp/started" | sort | tail -n 1)
  [ -n "$backup" ] || fail "No new backup in $backups." "Nothing has changed. Run sudo sh $here/backup.sh to see why, then run this again."
  name=$(basename "$backup")
  [ -s "$backup" ] || fail "The new backup $name is empty." "Nothing has changed. Run sudo sh $here/backup.sh to see why, then run this again."
  ok "New backup: $name ($(wc -c < "$backup" | tr -d ' ') bytes) in $backups"
  case "$made" in
    *"Copied to "*) ok "Off-site copy: $(printf '%s\n' "$made" | sed -n 's/^Copied to //p' | tail -n 1)" ;;
    *) note "Off-site copy: not set up (OFFSITE in /etc/write_on/backup.conf; RUNBOOK.md, step 10)" ;;
  esac
  if compose exec -T server grep -q -- --check restore.js >/dev/null 2>&1; then
    checked=$(compose exec -T server node restore.js "/backups/$name" --check 2>&1) ||
      fail "The new backup doesn't open: $checked" "Nothing has changed. RUNBOOK.md, \"If something breaks\", then run this again."
    ok "$checked"
  else
    note "The running server can't check a backup opens yet (this upgrade teaches it); restore.js checks it before any restore."
  fi
}

# Sets `upstream` and `incoming` (the commits to bring in, one line each).
fetch_latest() {
  git -C "$repo" fetch --quiet || fail "git fetch failed (above)." "Nothing else has changed. Check the server can reach GitHub, then run this again."
  if [ -n "$branch" ]; then
    upstream=$(git -C "$repo" rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null) ||
      fail "The branch $branch follows no remote branch." "sudo git -C $repo branch --set-upstream-to=origin/$branch, then run this again."
  else
    upstream=origin/main
  fi
  incoming=$(git -C "$repo" log --reverse --format='%h %s' "HEAD..$upstream")
}

step_latest() {
  heading 3 "Get the latest code"
  fetch_latest
  if [ -z "$incoming" ]; then
    ok "Nothing new: $upstream is at $(commit_line "$upstream")"
    return
  fi
  say "   Commits to bring in:"
  printf '%s\n' "$incoming" | indent
  if [ "$dry_run" = 1 ]; then return; fi
  if [ -z "$branch" ]; then
    git -C "$repo" checkout -q "${upstream#origin/}" || fail "Couldn't go back to ${upstream#origin/}." "$(rollback_lines)"
    branch=${upstream#origin/}
  fi
  git -C "$repo" pull --ff-only --quiet ||
    fail "git pull --ff-only failed (above)." "The code may have moved: check with sudo git -C $repo status." "$(rollback_lines)"
  new=$(git -C "$repo" rev-parse HEAD)
  ok "$(git -C "$repo" rev-parse --short "$old") → $(commit_line "$new")"
}

# Confirms a service runs the image Compose has just built.
check_image() {
  cid=$(compose ps -q "$1")
  [ -n "$cid" ] || return 1
  set -- "$1" $(docker inspect -f '{{.State.Running}} {{.Image}} {{.Config.Image}}' "$cid")
  [ "$2" = true ] && [ "$3" = "$(docker image inspect -f '{{.Id}}' "$4")" ] || return 1
  ok "$1 is running the image just built ($(printf '%s' "$3" | cut -c8-19))"
}

step_rebuild() {
  heading 4 "Rebuild and restart"
  restarted_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  compose up -d --build || fail_after_change "The rebuild or restart failed (above)."
  for service in $(compose config --services); do
    case "$service" in
      server | pdf) check_image "$service" || fail_after_change "$service isn't running the image just built: sudo docker compose ps says more." ;;
    esac
  done
}

step_verify() {
  heading 5 "Check it worked"
  tries=$((wait_seconds / 2))
  health=""
  while [ "$tries" -gt 0 ]; do
    health=$(curl -fsS --max-time 5 "https://$domain/api/health" 2>/dev/null || true)
    case "$health" in *'"status":"ok"'*) break ;; esac
    tries=$((tries - 1))
    sleep 2
  done
  case "$health" in
    *'"status":"ok"'*) ok "https://$domain/api/health answers ok (version $(printf '%s' "$health" | sed -n 's/.*"version":"\([^"]*\)".*/\1/p'))" ;;
    *) fail_after_change "https://$domain/api/health didn't answer ok within $wait_seconds seconds." ;;
  esac
  compose logs --since "$restarted_at" server 2>&1 | grep -q '"msg":"listening"' ||
    fail_after_change "The server logged no \"listening\" line since $restarted_at: sudo docker compose logs server says why."
  ok "The server logged \"listening\" after the restart"
  curl -fsS --max-time 30 -o "$tmp/page.html" "https://$domain/" || fail_after_change "https://$domain/ didn't answer."
  served=$(sha256sum < "$tmp/page.html" | cut -d' ' -f1)
  committed=$(sha256sum < "$repo/write_on.html" | cut -d' ' -f1)
  [ "$served" = "$committed" ] || fail_after_change "The page at https://$domain/ isn't the committed write_on.html (sha256 $served, not $committed)."
  ok "The page at https://$domain/ is the committed write_on.html (sha256 $(printf '%s' "$served" | cut -c1-12)…)"
  code=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "https://$domain/api/session" || true)
  [ "$code" = 200 ] || fail_after_change "https://$domain/api/session answered ${code:-nothing}, not 200."
  ok "https://$domain/api/session answers 200"
}

step_tidy() {
  heading 6 "Tidy"
  if pruned=$(docker image prune -f 2>&1); then
    ok "Removed unused images: $(printf '%s\n' "$pruned" | sed -n 's/^Total reclaimed space: //p' | tail -n 1) freed"
  else
    note "Unused images weren't removed: $pruned"
    note "The upgrade itself is complete; free the space later with sudo docker image prune -f."
  fi
}

rollback_lines() {
  printf '%s\n' "To go back to $(commit_line "$old"):" \
    "  sudo git -C $repo checkout $old" \
    "  cd $here && sudo docker compose up -d --build" \
    "or both at once: sudo sh $here/upgrade.sh --rollback $old"
  if [ -n "${name:-}" ]; then
    printf '%s\n' "Only if the database must be undone too (RUNBOOK.md, step 11), restore the backup just made:" \
      "  cd $here && sudo docker compose stop server" \
      "  sudo docker compose run --rm --no-deps server node restore.js /backups/$name --replace" \
      "  sudo docker compose start server"
  fi
}

# A failure once the code or the containers have changed: the way back, and an offer to take it.
fail_after_change() {
  printf '   ✗ %s\n' "$1"
  rollback_lines | indent
  if [ "$rolling_back" = 0 ] && [ -t 0 ]; then
    printf '   Roll back to %s now (the code and the containers; never the database)? [y/N] ' "$(git -C "$repo" rev-parse --short "$old")"
    read -r answer || answer=""
    case "$answer" in y | Y | yes | Yes) rollback "$old" ;; esac
  fi
  exit 1
}

rollback() {
  rolling_back=1
  target=$(git -C "$repo" rev-parse --verify --quiet "$1^{commit}") || fail "No commit $1 in $repo."
  heading R "Roll back to $(commit_line "$target")"
  git -C "$repo" checkout -q "$target" || fail "git checkout $target failed (above)."
  ok "The code is at $(commit_line "$target")"
  step_rebuild
  step_verify
  say ""
  say "Rolled back to $(commit_line "$target"). The database is as it was: restoring a backup is RUNBOOK.md, step 11."
  say "The next upgrade (sudo sh $here/upgrade.sh) brings the checkout back to its branch."
  exit 0
}

main() {
  dry_run=0
  force=0
  rolling_back=0
  rollback_to=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --dry-run) dry_run=1 ;;
      --force) force=1 ;;
      --rollback) [ $# -gt 1 ] || { usage >&2; exit 2; }; rollback_to=$2; shift ;;
      -h | --help) usage; exit 0 ;;
      *) say "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
    shift
  done
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  touch "$tmp/started"

  if [ -n "$rollback_to" ]; then
    heading 1 "Checks"
    check_root
    check_clean
    domain=$(setting WRITE_ON_DOMAIN "")
    [ -n "$domain" ] || fail "WRITE_ON_DOMAIN isn't set in $here/.env."
    old=$(git -C "$repo" rev-parse HEAD)
    rollback "$rollback_to"
  fi

  say "Upgrading Write_On in $repo ($n_steps steps)."
  step_checks
  if [ "$dry_run" = 1 ]; then
    step_latest
    say ""
    if [ -n "$incoming" ]; then say "Would back up, bring in these commits, rebuild, restart and check."; fi
    say "Nothing was changed (--dry-run)."
    exit 0
  fi
  step_backup
  step_latest
  if [ -z "$incoming" ] && [ "$force" = 0 ]; then
    say ""
    say "Nothing to upgrade: already at $(commit_line HEAD). The backup $name was made. (--force rebuilds anyway.)"
    exit 0
  fi
  new=$(git -C "$repo" rev-parse HEAD)
  step_rebuild
  step_verify
  step_tidy
  say ""
  say "Summary"
  say "   Code:   $(git -C "$repo" rev-parse --short "$old") → $(commit_line "$new")"
  say "   Backup: $backup ($(wc -c < "$backup" | tr -d ' ') bytes)"
  say "Upgrade complete."
}

# All in functions, run from this one line: a `git pull` that rewrites this file mid-run can't
# change what runs.
main "$@"; exit
