#!/bin/sh
# The owner's everyday commands for the hosted drafti.ng (deploy/RUNBOOK.md, "Everyday commands"),
# run on the server's machine:
#   sudo sh /opt/write_on/deploy/deploy.sh upgrade     back up, pull, rebuild, restart, check
#   sudo sh /opt/write_on/deploy/deploy.sh status      check everything, change nothing
#   sudo sh /opt/write_on/deploy/deploy.sh help        the rest
# Each step says what it confirmed (✓) or what failed and what to do (✗), and a failure exits
# non-zero; upgrade stops before anything further changes. Needs only what the runbook installs:
# sh, git, Docker Compose and curl. It never reads /etc/write_on/secrets.env and prints no key.
# The nightly cron still runs deploy/backup.sh; `deploy.sh backup` runs it too, and checks it.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
repo=$(dirname "$here")
me="sudo sh $here/deploy.sh"
wait_seconds=120
stale_hours=26

usage() {
  cat <<EOF
Usage: sudo sh /opt/write_on/deploy/deploy.sh <command>

  upgrade [--force] [--dry-run]  Back up, get the latest code, rebuild, restart, check it worked
                                 (--force: rebuild even with nothing new; --dry-run: say what
                                 would change, change nothing)
  status                         Check everything and change nothing: code, containers, site,
                                 backups, disk space, off-site copies
  backup                         Back up now, and check the backup is there and opens
  rollback <commit>              Go back to <commit>: check it out, rebuild, restart, check
                                 (never the database: RUNBOOK.md, step 11)
  logs [n]                       The last n lines of the server's log (100 if not given)
  help                           This list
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

# From deploy/, whatever folder this was run from: Compose reads COMPOSE_FILE from deploy/.env but
# resolves its relative paths against the working directory, not --project-directory.
compose() { (cd "$here" && docker compose --project-directory "$here" "$@"); }

# A setting from the environment, else from deploy/.env (as Compose reads it), else the default.
setting() {
  eval "value=\${$1:-}"
  if [ -z "$value" ] && [ -r "$here/.env" ]; then
    value=$(sed -n "s/^$1=//p" "$here/.env" | tail -n 1 | sed -e 's/^["'\'']//' -e 's/["'\'']$//')
  fi
  printf '%s' "${value:-$2}"
}

commit_line() { git -C "$repo" log -1 --format='%h %s' "$1"; }
size_of() { wc -c < "$1" | tr -d ' '; }

# The newest backup in the backups folder, or nothing.
newest_backup() {
  find "$backups" -maxdepth 1 -type f -name 'write_on-*.wob' 2>/dev/null | sort | tail -n 1
}

hours_old() { echo $((($(date +%s) - $(stat -c %Y "$1")) / 3600)); }

# Whether the nightly backups are working: the newest backup, then the newest off-site copy if they
# are set up. Prints ✓, or ✗ and what to do through `bad`; `late` says what is wrong, or nothing.
check_backups() {
  late=""
  newest=$(newest_backup)
  if [ -z "$newest" ]; then
    late="there is no backup in $backups"
    bad "No backup in $backups." "Make one: $me backup. The nightly one is RUNBOOK.md, step 10."
  elif [ "$(hours_old "$newest")" -lt "$stale_hours" ]; then
    ok "Newest backup: $(basename "$newest") ($(size_of "$newest") bytes, $(hours_old "$newest") hours old)"
  else
    late="the newest backup was $(hours_old "$newest") hours old"
    bad "The newest backup, $(basename "$newest"), is $(hours_old "$newest") hours old: the nightly one hasn't run." "tail -50 /var/log/write_on-backup.log says why; $me backup makes one now."
  fi
  offsite=$(OFFSITE=""; if [ -r "$conf" ]; then . "$conf"; fi; printf '%s' "$OFFSITE")
  if [ -z "$offsite" ]; then
    note "Off-site copies: not set up (OFFSITE in $conf; RUNBOOK.md, step 10)"
  elif [ ! -e "$backups/.last-offsite" ]; then
    # Backups from before this check say nothing of their copies.
    note "Off-site copies: set up (${offsite%%:*} to ${offsite#*:}); none has finished since this check was added: $me backup makes one now"
  elif [ "$(hours_old "$backups/.last-offsite")" -lt "$stale_hours" ]; then
    ok "Off-site copies: set up (${offsite%%:*} to ${offsite#*:}), the last $(hours_old "$backups/.last-offsite") hours ago"
  else
    late="${late:+$late, and }the last off-site copy was $(hours_old "$backups/.last-offsite") hours old"
    bad "The last off-site copy is $(hours_old "$backups/.last-offsite") hours old." "tail -50 /var/log/write_on-backup.log says why; $me backup tries again now."
  fi
}

check_root() {
  [ "$(id -u)" = 0 ] || fail "Not run as root." "Run it as: $me $command"
  ok "Run as root"
}

check_repo() {
  git -C "$repo" rev-parse --is-inside-work-tree >/dev/null 2>&1 || fail "$repo is not a git checkout." "Get the code as in RUNBOOK.md, step 5."
}

check_clean() {
  check_repo
  changes=$(git -C "$repo" status --porcelain)
  if [ -n "$changes" ]; then
    printf '   ✗ %s has local changes:\n' "$repo"
    printf '%s\n' "$changes" | indent
    fail "Nothing has changed." "Keep a copy of anything you need, undo them (sudo git -C $repo stash), then run this again."
  fi
  ok "$repo has no local changes"
}

need_domain() {
  [ -n "$domain" ] || fail "WRITE_ON_DOMAIN isn't set in $here/.env." "Set it as in RUNBOOK.md, step 5."
}

# The state of a service: "running healthy", "running " (no health check), or what Compose says.
service_state() { compose ps --format '{{.State}} {{.Health}}' "$1" 2>&1 || true; }

# --- Checks on the site. Each prints ✓ and returns 0, or sets `problem` and returns 1. ---

probe_health() {
  tries=$1
  health=""
  while :; do
    health=$(curl -fsS --max-time 5 "https://$domain/api/health" 2>/dev/null || true)
    case "$health" in *'"status":"ok"'*) break ;; esac
    tries=$((tries - 1))
    [ "$tries" -gt 0 ] || break
    sleep 2
  done
  case "$health" in
    *'"status":"ok"'*) ok "https://$domain/api/health answers ok (version $(printf '%s' "$health" | sed -n 's/.*"version":"\([^"]*\)".*/\1/p'))" ;;
    *) problem="https://$domain/api/health didn't answer ok${2:+ within $2 seconds}."; return 1 ;;
  esac
}

probe_listening() {
  if [ "$(compose ps -q server)" = "$server_before" ]; then
    ok "The server didn't need restarting (its image is unchanged)"
  elif compose logs --since "$1" server 2>&1 | grep -q '"msg":"listening"'; then
    ok "The server logged \"listening\" after the restart"
  else
    problem="The server logged no \"listening\" line since $1: $me logs says why."
    return 1
  fi
}

probe_page() {
  if ! curl -fsS --max-time 30 -o "$tmp/page.html" "https://$domain/"; then
    problem="https://$domain/ didn't answer."
    return 1
  fi
  served=$(sha256sum < "$tmp/page.html" | cut -d' ' -f1)
  committed=$(sha256sum < "$repo/write_on.html" | cut -d' ' -f1)
  if [ "$served" != "$committed" ]; then
    problem="The page at https://$domain/ isn't the committed write_on.html (sha256 $served, not $committed)."
    return 1
  fi
  ok "The page at https://$domain/ is the committed write_on.html (sha256 $(printf '%s' "$served" | cut -c1-12)…)"
}

probe_session() {
  code=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "https://$domain/api/session" 2>/dev/null || true)
  if [ "$code" != 200 ]; then
    problem="https://$domain/api/session answered ${code:-nothing}, not 200."
    return 1
  fi
  ok "https://$domain/api/session answers 200"
}

# The platform images (manifests) the image tagged $1 holds, as Docker's API lists them (curl, as
# Docker's own CLI doesn't): {"ID":"sha256:…","Kind":"image",…}. Empty from a Docker without them.
image_manifests() {
  curl -s --max-time 10 --unix-socket "${DOCKER_SOCKET:-/var/run/docker.sock}" "http://docker/images/$1/json?manifests=1" 2>/dev/null || true
}

# Whether service $1 runs the image Compose has just built: prints ✓ and returns 0 if it runs that
# image, or the same platform image under a new id, else returns 1. Docker's containerd image store
# gives a rebuild that changed nothing a new id (its provenance attestation is new each time), and
# Compose rightly recreates nothing; the old id can't then be inspected, but the container records
# the platform image it runs, which the new image still holds (slice W10c).
runs_built_image() {
  cid=$(compose ps -q "$1")
  [ -n "$cid" ] || return 1
  set -- "$1" $(docker inspect -f '{{.State.Running}} {{.Image}} {{.Config.Image}}' "$cid")
  [ "${2:-}" = true ] || return 1
  if [ "$3" = "$(docker image inspect -f '{{.Id}}' "$4")" ]; then
    ok "$1 is running the image just built ($(printf '%s' "$3" | cut -c8-19))"
    return
  fi
  manifest=$(docker inspect -f '{{with .ImageManifestDescriptor}}{{.Digest}}{{end}}' "$cid" 2>/dev/null || true)
  [ -n "$manifest" ] && image_manifests "$4" | grep -qF "\"ID\":\"$manifest\"" || return 1
  ok "$1 is running the current build (unchanged since the last start)"
}

# Waits for service $1 to be running (and healthy, if it has a health check).
wait_running() {
  tries=$((wait_seconds / 2))
  while :; do
    case "$(service_state "$1")" in "running healthy" | "running ") return ;; esac
    tries=$((tries - 1))
    [ "$tries" -gt 0 ] || return 1
    sleep 2
  done
}

# Confirms service $1 runs the image just built; a container left on an older one is recreated once.
check_image() {
  runs_built_image "$1" && return
  note "$1 was running an older image: recreating it"
  compose up -d --no-deps --force-recreate "$1" || fail_after_change "Recreating $1 failed (above)."
  wait_running "$1" || fail_after_change "$1 isn't running and healthy $wait_seconds seconds after recreating it: $me logs, and sudo docker compose ps say more."
  runs_built_image "$1" || fail_after_change "$1 isn't running the image just built, even after recreating it: sudo docker compose ps says more."
}

# --- The steps. ---

step_checks() {
  heading 1 "Checks"
  check_root
  check_clean
  need_domain
  state=$(service_state server)
  [ "$state" = "running healthy" ] || fail "The server isn't running and healthy now (${state:-not running})." \
    "Upgrade a working server only: $me status, and RUNBOOK.md, \"If something breaks\". To upgrade anyway, follow the steps by hand (RUNBOOK.md, step 12)."
  ok "The server is running and healthy"
  old=$(git -C "$repo" rev-parse HEAD)
  branch=$(git -C "$repo" symbolic-ref -q --short HEAD || true)
  if [ -n "$branch" ]; then where="branch $branch"; else where="not on a branch, as a rollback leaves it"; fi
  ok "Now at $(commit_line "$old") ($where)"
  ok "Domain: $domain"
  # Said, not stopped at: the next step makes a backup and stops the upgrade if it can't.
  check_backups
}

step_backup() {
  heading "$1" "Back up"
  if ! made=$(WRITE_ON_BACKUPS="$backups" sh "$here/backup.sh" 2>&1); then
    printf '%s\n' "$made" | indent
    fail "The backup failed (above)." "Nothing has changed. RUNBOOK.md, \"If something breaks\" (\"The nightly backup failed\"), then run this again."
  fi
  printf '%s\n' "$made" | indent
  backup=$(find "$backups" -maxdepth 1 -type f -name 'write_on-*.wob' -newer "$tmp/started" | sort | tail -n 1)
  [ -n "$backup" ] || fail "No new backup in $backups." "Nothing has changed. Run sudo sh $here/backup.sh to see why, then run this again."
  name=$(basename "$backup")
  [ -s "$backup" ] || fail "The new backup $name is empty." "Nothing has changed. Run sudo sh $here/backup.sh to see why, then run this again."
  ok "New backup: $name ($(size_of "$backup") bytes) in $backups"
  case "$made" in
    *"Copied to "*) ok "Off-site copy: $(printf '%s\n' "$made" | sed -n 's/^Copied to //p' | tail -n 1)" ;;
    *) note "Off-site copy: not set up (OFFSITE in /etc/write_on/backup.conf; RUNBOOK.md, step 10)" ;;
  esac
  if compose exec -T server grep -q -- --check restore.js >/dev/null 2>&1; then
    checked=$(compose exec -T server node restore.js "/backups/$name" --check 2>&1) ||
      fail "The new backup doesn't open: $checked" "Nothing has changed. RUNBOOK.md, \"If something breaks\", then run this again."
    ok "$checked"
  else
    note "The running server can't check a backup opens yet (the next upgrade teaches it); restore.js checks it before any restore."
  fi
}

# Sets `upstream` and `incoming` (the commits on the remote branch not checked out, one line each).
fetch_latest() {
  git -C "$repo" fetch --quiet || fail "git fetch failed (above)." "Check the server can reach GitHub, then run this again."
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

step_rebuild() {
  heading "$1" "Rebuild and restart"
  restarted_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  # A container Compose recreates has a new id; one it leaves alone logs no new "listening" line.
  server_before=$(compose ps -q server 2>/dev/null || true)
  compose up -d --build || fail_after_change "The rebuild or restart failed (above)."
  for service in $(compose config --services); do
    case "$service" in server | pdf) check_image "$service" ;; esac
  done
}

step_verify() {
  heading "$1" "Check it worked"
  probe_health $((wait_seconds / 2)) "$wait_seconds" || fail_after_change "$problem"
  probe_listening "$restarted_at" || fail_after_change "$problem"
  probe_page || fail_after_change "$problem"
  probe_session || fail_after_change "$problem"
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

# The restore commands (RUNBOOK.md, step 11) for backup $1, described as $2.
restore_lines() {
  printf '%s\n' "Only if the database must be undone too (RUNBOOK.md, step 11), restore $2:" \
    "  cd $here && sudo docker compose stop server" \
    "  sudo docker compose run --rm --no-deps server node restore.js /backups/$1 --replace" \
    "  sudo docker compose start server"
}

# Whether commit $1's server can read versions that share their pictures (docs/adr/0085).
reads_pictures() { git -C "$repo" cat-file -e "$1:server/pictures.js" 2>/dev/null; }

# Before going back to a server that can't: stops this one and puts the pictures back in each version.
# The image may itself be from before (a rebuild that failed), and then there is nothing to put back.
step_pictures() {
  if reads_pictures "$target"; then return; fi
  note "That server is from before pictures were kept once per draft: putting them back in each version first"
  compose stop server || fail "Couldn't stop the server (above)." "Nothing else has changed."
  if ! undone=$(compose run --rm --no-deps -T server sh -c 'test ! -e pictures.js || node pictures.js --undo' 2>&1); then
    compose start server || true
    fail "The pictures couldn't be put back: $undone" "The code hasn't changed, and the server is started again. RUNBOOK.md, \"Pictures kept once\"."
  fi
  ok "Every version can be read by that server${undone:+: $undone}"
}

rollback_lines() {
  if ! reads_pictures "$old"; then
    printf '%s\n' "To go back to $(commit_line "$old"):" "  $me rollback $old" \
      "(never by hand: that server is from before pictures were kept once per draft; RUNBOOK.md, \"Pictures kept once\")"
    if [ -n "${name:-}" ]; then restore_lines "$name" "the backup just made"; fi
    return
  fi
  printf '%s\n' "To go back to $(commit_line "$old"):" \
    "  sudo git -C $repo checkout $old" \
    "  cd $here && sudo docker compose up -d --build" \
    "or both at once: $me rollback $old"
  if [ -n "${name:-}" ]; then restore_lines "$name" "the backup just made"; fi
}

# A failure once the code or the containers have changed: the way back, and an offer to take it.
fail_after_change() {
  printf '   ✗ %s\n' "$1"
  if [ "$command" = rollback ]; then exit 1; fi
  rollback_lines | indent
  if [ -t 0 ]; then
    printf '   Roll back to %s now (the code and the containers; never the database)? [y/N] ' "$(git -C "$repo" rev-parse --short "$old")"
    read -r answer || answer=""
    case "$answer" in y | Y | yes | Yes) command=rollback; rollback "$old" ;; esac
  fi
  exit 1
}

# --- The commands. ---

upgrade() {
  dry_run=0
  force=0
  for option in "$@"; do
    case "$option" in
      --dry-run) dry_run=1 ;;
      --force) force=1 ;;
      *) say "Unknown option for upgrade: $option"; usage; exit 2 ;;
    esac
  done
  say "Upgrading drafti.ng in $repo (6 steps)."
  step_checks
  if [ "$dry_run" = 1 ]; then
    step_latest
    say ""
    if [ -n "$incoming" ]; then say "Would back up, bring in these commits, rebuild, restart and check."; fi
    say "Nothing was changed (--dry-run)."
    return
  fi
  step_backup 2
  step_latest
  if [ -z "$incoming" ] && [ "$force" = 0 ]; then
    say ""
    say "Nothing to upgrade: already at $(commit_line HEAD). The backup $name was made. (upgrade --force rebuilds anyway.)"
    return
  fi
  new=$(git -C "$repo" rev-parse HEAD)
  step_rebuild 4
  step_verify 5
  step_tidy
  say ""
  say "Summary"
  say "   Code:   $(git -C "$repo" rev-parse --short "$old") → $(commit_line "$new")"
  say "   Backup: $backup ($(size_of "$backup") bytes)"
  if [ -n "$late" ]; then say "   ✗ Before this upgrade $late: the nightly backup needs looking at (RUNBOOK.md, \"If something breaks\")."; fi
  say "Upgrade complete."
}

backup_now() {
  [ $# = 0 ] || { usage; exit 2; }
  say "Backing up drafti.ng."
  heading 1 "Checks"
  check_root
  step_backup 2
  say ""
  say "Backup complete: $backup ($(size_of "$backup") bytes)."
}

rollback() {
  [ $# = 1 ] || { say "rollback needs the commit to go back to."; usage; exit 2; }
  heading 1 "Checks"
  check_root
  check_clean
  need_domain
  target=$(git -C "$repo" rev-parse --verify --quiet "$1^{commit}") || fail "No commit $1 in $repo." "sudo git -C $repo log --oneline -20 lists the recent ones."
  ok "Going back to $(commit_line "$target")"
  heading 2 "Check out $(git -C "$repo" rev-parse --short "$target")"
  step_pictures
  git -C "$repo" checkout -q "$target" || fail "git checkout $target failed (above)."
  ok "The code is at $(commit_line "$target")"
  step_rebuild 3
  step_verify 4
  say ""
  say "Rolled back to $(commit_line "$target"). The database is as it was."
  newest=$(newest_backup)
  if ! reads_pictures "$target"; then
    note "That server can't open backups made since pictures were kept once (docs/adr/0085): come forward again before restoring one."
  elif [ -n "$newest" ]; then restore_lines "$(basename "$newest")" "the newest backup" | sed 's/^/   /'; fi
  say "The next upgrade ($me upgrade) brings the checkout back to its branch."
  exit 0
}

# A ✗ that is reported and carried on from.
bad() {
  printf '   ✗ %s\n' "$1"
  shift
  for line in "$@"; do printf '     %s\n' "$line"; done
  failed=$((failed + 1))
}

status() {
  [ $# = 0 ] || { usage; exit 2; }
  say "drafti.ng on this server: checking, changing nothing."
  heading 1 "Code"
  check_root
  check_repo
  head=$(git -C "$repo" rev-parse HEAD)
  branch=$(git -C "$repo" symbolic-ref -q --short HEAD || true)
  ok "Checked out: $(commit_line "$head")${branch:+ (branch $branch)}"
  if [ -n "$(git -C "$repo" status --porcelain)" ]; then bad "$repo has local changes: sudo git -C $repo status lists them." "An upgrade refuses to run until they're undone."; fi
  fetch_latest
  if [ -z "$incoming" ]; then
    ok "Up to date with $upstream"
  else
    note "$upstream has $(printf '%s\n' "$incoming" | wc -l | tr -d ' ') newer commit(s): $me upgrade brings them in"
    printf '%s\n' "$incoming" | indent
  fi

  heading 2 "Containers"
  for service in $(compose config --services); do
    state=$(service_state "$service")
    case "$state" in
      "running healthy") ok "$service is running and healthy" ;;
      "running ") ok "$service is running" ;;
      *) bad "$service isn't running and healthy (${state:-not running})." "$me logs, and RUNBOOK.md, \"If something breaks\"." ;;
    esac
  done

  heading 3 "The site"
  if [ -z "$domain" ]; then
    bad "WRITE_ON_DOMAIN isn't set in $here/.env." "Set it as in RUNBOOK.md, step 5."
  else
    probe_health 1 || bad "$problem"
    probe_page || bad "$problem" "If the code changed since the last rebuild: $me upgrade --force."
    probe_session || bad "$problem"
  fi

  heading 4 "Backups"
  check_backups
  free=$(df -Pk "$backups" 2>/dev/null | awk 'NR == 2 { printf "%.1f GB free of %.1f GB", $4 / 1048576, $2 / 1048576 }')
  if [ -n "$free" ]; then ok "Disk: $free (the backups' file system)"; else bad "Couldn't read the free space where $backups is."; fi

  say ""
  if [ "$failed" = 0 ]; then say "All well."; else say "$failed problem(s) above."; exit 1; fi
}

logs() {
  lines=${1:-100}
  case "$lines" in "" | *[!0-9]*) say "logs takes a number of lines, not \"$lines\"."; usage; exit 2 ;; esac
  [ "$(id -u)" = 0 ] || fail "Not run as root." "Run it as: $me logs $lines"
  compose logs --no-color --tail "$lines" server
}

main() {
  failed=0
  command=${1:-help}
  [ $# = 0 ] || shift
  domain=$(setting WRITE_ON_DOMAIN "")
  backups=$(setting WRITE_ON_BACKUPS /var/backups/write_on)
  conf=${WRITE_ON_BACKUP_CONF:-/etc/write_on/backup.conf}
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  touch "$tmp/started"
  case "$command" in
    upgrade) upgrade "$@" ;;
    status) status "$@" ;;
    backup) backup_now "$@" ;;
    rollback) rollback "$@" ;;
    logs) logs "$@" ;;
    help | -h | --help) usage ;;
    *) say "Unknown command: $command"; usage; exit 2 ;;
  esac
}

# All in functions, run from this one line: a `git pull` that rewrites this file mid-run can't
# change what runs.
main "$@"; exit
