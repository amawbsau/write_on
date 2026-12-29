# Running Write_On on the KVM4

This is the owner's guide to putting the hosted Write_On on the internet at `drafti.ng`, and
looking after it. It follows [ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md) as
amended: no new server. Write_On runs on **MUAM's KVM4** as a Docker Compose project of its own
(`write_on`, in `/opt/write_on`), behind the KVM4's **existing Traefik**, which answers on ports
80 and 443 and gets the HTTPS certificate. **The Node server** keeps everything in one SQLite
file. It shares no container, volume, network or data with MUAM, so it can move to a server of
its own later. It has run there since December 2026, at `keepwriti.ng` until 29 December 2026 and at
`drafti.ng` since (step 15, "Changing the domain"). Each step says what it costs.

**Never run Write_On on muam-build or the KVM2.** muam-build runs pull requests' code in CI, so
anything kept there should be thought of as exposed: no drafts, keys or backups. The KVM2 is the
watcher: it has to stay up and unburdened when the KVM4 isn't, to notice.

**On a server of your own instead** (nothing else on ports 80 and 443): leave `COMPOSE_FILE`
out of `deploy/.env` (step 5), and Compose runs **Caddy** in front of the server, which gets the
certificate itself; open TCP 80, 443 and UDP 443 in that server's firewall, and install Docker
(step 4). Everything else is the same.

You will need: a computer with a terminal and SSH, log-in to the KVM4 as `deploy`, a password
manager, a card for the domain's yearly fee, and access to MUAM's Hetzner Storage Box (for the
off-site copies). About an hour.

In the commands, `<…>` is something you fill in. Lines starting with `sudo` run on the KVM4.

## What runs where

| Piece | What it is | Where it keeps things |
|---|---|---|
| Traefik | MUAM's, already on the KVM4 (`traefik-traefik-1`): answers on ports 80 and 443, gets and renews the HTTPS certificate from Let's Encrypt, finds the server by its labels (`deploy/compose.traefik.yml`) and passes requests to it | its own; Write_On adds nothing to it |
| The server | `server/` in this repository, built into an image by `deploy/Dockerfile`; serves the page and the API; publishes no port on the host | the `data` volume: `/data/write_on.sqlite` |
| The compile worker | The `pdf` service: TeX Live and `server/pdf-worker.js`, built by the same `deploy/Dockerfile` (its `pdf` target: about 830 MB on disk, against the server image's 240 MB). Turns a signed-in person's LaTeX export into a PDF. No network at all, no keys, no data; the server reaches it through a socket on the `pdf_socket` volume (`server/README.md`, "PDF from LaTeX") | nothing: each compile's folder is deleted when it ends |
| The keys | `WRITE_ON_DRAFT_KEYS` (seal drafts), `WRITE_ON_AI_KEYS` (seal people's stored AI keys and Readwise tokens) and `WRITE_ON_BACKUP_KEYS` (seal backups) | `/etc/write_on/secrets.env` on the KVM4, mode 600, and your password manager |
| Backups | Encrypted copies of the database, made nightly | `/var/backups/write_on` (the newest 14), and off-site |
| Writers' subdomains | Off until step 14: each writer's pages at `<name>.drafti.ng`. Traefik learns which hosts to route from the server's port 8081 (its HTTP provider), which only Traefik can reach | nothing of its own: the writers' @names and pages are in the database; their certificates in Traefik's |
| (Caddy) | Only on a server of your own: does Traefik's job there (`deploy/Caddyfile`) | the `caddy_data` volume (certificates) |

## Costs, roughly (December 2026: check at purchase)

| Item | About |
|---|---|
| The server: MUAM's KVM4 (Hostinger, 4 vCPUs, 16 GB) | nothing new; Write_On is small beside what runs there |
| Off-site copies: a sub-account on MUAM's existing Hetzner Storage Box | nothing extra; the backups count against that box's space (a few MB) |
| (or, instead, an S3-compatible bucket) | a few cents a month; some have a monthly minimum |
| `drafti.ng` at Dynadot | a yearly fee; `.ng` names cost more than `.com`, so check first. **The only new cost** |
| Let's Encrypt, Traefik, Node, SQLite | free |

## 1. Buy the domain at Dynadot

1. Sign in at dynadot.com (make an account if you have none; turn on two-factor sign-in).
2. Search for `drafti.ng`, check the yearly price **and the renewal price**, and buy it.
   Turn on auto-renew, so it can't lapse. (At another registrar the records in step 3 are the
   same; only the menus differ.)
3. Leave its DNS on Dynadot's own name servers: you set the records in step 3.

## 2. Prepare the KVM4

1. Sign in as `deploy` (the KVM4's own user with `sudo`; never root): `ssh deploy@<KVM4>`.
   Write_On lives in `/opt/write_on`, owned by root as everything under `/opt` is (step 5).
2. Check Docker and Compose are there (they run MUAM):

   ```bash
   sudo docker version --format '{{.Server.Version}}'
   sudo docker compose version                    # 2.24 or later
   ```

3. Find Traefik and how it is set up. It was set up by hand, so look rather than assume:

   ```bash
   sudo docker ps --format '{{.Names}}' | grep -i traefik             # traefik-traefik-1
   sudo docker inspect traefik-traefik-1 --format '{{.HostConfig.NetworkMode}}'
   sudo docker inspect traefik-traefik-1 --format '{{range .Args}}{{println .}}{{end}}' | grep -E 'entrypoints|certificatesresolvers|providers.docker'
   sudo docker inspect traefik-traefik-1 --format '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}'
   ```

   - **NetworkMode**: `host` (most likely) means Traefik reaches the server on Write_On's own
     network and nothing more is needed. A network's name (say `proxy`) means the server must
     join that network too: note the name for step 5.
   - **The HTTPS entrypoint** is the one whose address is `:443` (`--entrypoints.<name>.address=:443`).
     Write_On assumes `websecure`.
   - **The certificate resolver** (a router's `certresolver`) is `--certificatesresolvers.<name>.acme…`. Write_On assumes
     `letsencrypt`.
   - If the arguments show none of these, Traefik reads a file instead: the mounts show where
     (often a `traefik.yml`); `sudo grep -nE 'entryPoints|address|certificatesResolvers|network' <that file>`.

   Note any that differ from the defaults for step 5. Nothing of Traefik's changes: Write_On
   only adds labels to its own container.
4. Nothing to open: ports 80 and 443 are already open for Traefik, and Write_On publishes no
   port of its own. The KVM4's own updates and firewall stay MUAM's to look after.
5. (Optional, your choice.) Uptime Kuma on the KVM2 can watch Write_On: an HTTP(s) – Keyword
   monitor on `https://drafti.ng/api/health` with the keyword `"ok"`, once step 7 is done, and
   a second one for the backups (step 10, "Hearing about a failure").

## 3. Point the domain at the server

In Dynadot: **My Domains → drafti.ng → DNS Settings**, choose **Dynadot DNS**, and add:

| Type | Host | Value |
|---|---|---|
| A | (blank, the domain itself) | the KVM4's IPv4 |
| AAAA | (blank) | the KVM4's IPv6 |

Remove any parking records Dynadot added. Wait until both answer with your addresses (minutes,
sometimes an hour) before step 7, or Traefik can't get the certificate. (`ip -br addr` on the KVM4,
or hPanel's overview, gives its addresses.)

```bash
dig +short A drafti.ng
dig +short AAAA drafti.ng
```

## 4. Docker

On the KVM4, Docker is there already (step 2): go on to step 5.

### On a server of your own: Install Docker

Docker's own packages (from docs.docker.com, "Install Docker Engine on Ubuntu"):

```bash
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker compose version      # 2.24 or later
```

## 5. Get the code and name the domain

```bash
sudo git clone https://github.com/amawbsau/write_on.git /opt/write_on
cd /opt/write_on/deploy
sudo cp env.example .env         # holds WRITE_ON_DOMAIN=drafti.ng; nothing secret
echo 'COMPOSE_FILE=compose.yaml:compose.traefik.yml' | sudo tee -a .env
```

The `COMPOSE_FILE` line makes every plain `docker compose` command here (and `backup.sh`) use
`compose.traefik.yml`: Caddy stays off, and the server carries Traefik's labels. Then add what
step 2 found, only where it differs:

| Step 2 found | Add to `.env` |
|---|---|
| An HTTPS entrypoint not named `websecure` | `WRITE_ON_ENTRYPOINT=<name>` |
| A certificate resolver not named `letsencrypt` | `WRITE_ON_CERTRESOLVER=<name>` |
| Traefik on a Docker network, not `host` | `WRITE_ON_TRAEFIK_NETWORK=<network>`, and change the `COMPOSE_FILE` line to `COMPOSE_FILE=compose.yaml:compose.traefik.yml:compose.traefik-network.yml` |

(`sudo nano .env` edits it.) Check what Compose will run: `sudo docker compose config --services`
must say `pdf` and `server` (no `caddy`), and `sudo docker compose config | grep traefik` shows the labels.

If the repository is private, give the server read-only access first: on the server,
`ssh-keygen -t ed25519 -f /root/.ssh/write_on_deploy -N ''`, add the `.pub` file's contents on
GitHub under the repository's **Settings → Deploy keys** (read-only), then clone with
`GIT_SSH_COMMAND='ssh -i /root/.ssh/write_on_deploy' git clone git@github.com:amawbsau/write_on.git /opt/write_on`.

## 6. Set the secrets

```bash
sudo sh /opt/write_on/deploy/make-secrets.sh
sudo install -d -m 700 -o 1000 -g 1000 /var/backups/write_on
```

`make-secrets.sh` writes `/etc/write_on/secrets.env` (mode 600, readable only by root) with three
new keys, and never prints them: `WRITE_ON_DRAFT_KEYS`, which seals every draft,
`WRITE_ON_AI_KEYS`, which seals the AI provider keys people choose to store, and
`WRITE_ON_BACKUP_KEYS`, which seals the backups. They are different keys on purpose: someone
holding a backup and one key still can't read the drafts, and the drafts key opens no one's AI
key. It refuses to overwrite an existing file.

**A `secrets.env` made before the AI keys key existed** (before W6s) has only the other two, and
the server won't start without it. Add it, without printing it:
`echo "WRITE_ON_AI_KEYS=a$(date -u +%Y%m):$(openssl rand -base64 32)" | sudo tee -a /etc/write_on/secrets.env >/dev/null`,
then save the new line in your password manager with the others and recreate the server
(`sudo docker compose up -d --force-recreate server`).

**Now copy the file's contents into your password manager**, as a note named "Write_On keys"
(`sudo cat /etc/write_on/secrets.env`). Without the drafts keys, no backup's drafts can be read,
ever; without the backup keys, no backup can be opened; without the AI keys key, people's stored
AI keys and Readwise connections are lost (they can save them again). Never put them in the repository, an email, a chat
or the off-site backup folder. The second command makes the backups folder, owned
by the server's user (uid 1000) in its container.

## 7. First start

```bash
cd /opt/write_on/deploy
sudo docker compose up -d --build
sudo docker compose ps                         # the server and pdf "healthy" (and Caddy, on your own server)
curl -s https://drafti.ng/api/health        # {"status":"ok","version":"…"}
```

The first build takes a few minutes (TeX Live, for the `pdf` image, is most of it). Traefik sees the server's labels at once and gets the
certificate on the first request; if `curl` complains about the certificate, wait a minute and
try again (and see "If something breaks").

## 8. Check the drafts are sealed

```bash
sudo docker compose logs server | grep '"listening"'
```

The line must say `"drafts":"sealed"`, `"ai":"sealed"`, `"pdf":"on"`, and `"origin":"https://drafti.ng"`. If it says
anything else, stop the server (`sudo docker compose stop server`) and look at step 6 again.

## 9. Make the first admin invitation

```bash
sudo docker compose exec server node invite.js --admin
```

(In the repository this is `node server/invite.js --admin`; in the container the server's
folder is the working directory.) It prints a link, valid for seven days and once. Open it in
your browser, choose a name, and make a passkey. **Write down the recovery codes it shows** (in
the password manager): they are shown once. From then on, invite people from the app itself.

(The page offers sign-in from slice W4 of the web app onwards. Until that is merged, the server
runs and keeps invitations, but the page doesn't yet open them: deploy after W4.)

## 10. Backups

### Nightly

```bash
sudo sh /opt/write_on/deploy/backup.sh         # try it once by hand
ls -l /var/backups/write_on                    # write_on-<date>T<time>Z.wob
echo '17 3 * * * root sh /opt/write_on/deploy/backup.sh >> /var/log/write_on-backup.log 2>&1' | sudo tee /etc/cron.d/write_on-backup
```

Each night at 03:17 (the server's clock, UTC) `backup.sh` asks the running server to make a
backup (`node backup.js`): a consistent copy of the database, sealed with the backup key, in
`/var/backups/write_on`, keeping the newest 14. It runs while people write. Then it copies the
backups off the machine, once you have set that up.

If you upgraded from a version before the scripts worked from any folder (slice W10b, December
2026), the nightly backup may have been failing since you added `COMPOSE_FILE` to `deploy/.env`
(step 5): cron runs it from root's home, where Compose couldn't find `compose.yaml`. After
upgrading, check `tail -50 /var/log/write_on-backup.log` for "is invalid" errors, then run
`sudo sh /opt/write_on/deploy/backup.sh` once by hand and confirm a new file in
`/var/backups/write_on`.

### Off-site copies

A backup only on the server is lost with the server. Pick one of these (it's your choice, and
either is cheap), then put the matching line in `/etc/write_on/backup.conf`. The backups are
encrypted, so the off-site provider can't read them; the keys stay in your password manager.

**A sub-account on MUAM's Hetzner Storage Box** (the owner's choice; nothing new to buy),
copied with `rsync` over SSH. The sub-account sees only its own folder, so Write_On's backups
and MUAM's stay apart:

1. In Hetzner's console, open MUAM's existing Storage Box and note its user and host
   (`<main>`, as in `u123456` and `u123456.your-storagebox.de`). Under **Sub-accounts**, make
   one: base directory **`write_on`**, **SSH support** on, **External reachability** on, and
   **not** read-only (rsync writes). Note its user (`<sub>`, as in `u123456-sub1`) and put
   the password Hetzner gives it in your password manager; you need it once, in step 3.
2. On the server, give root a key used only for this, and tell SSH when to use it:

   ```bash
   sudo ssh-keygen -t ed25519 -N '' -C write_on-backups -f /root/.ssh/write_on_storagebox
   sudo tee -a /root/.ssh/config > /dev/null <<'EOF'
   Host <main>.your-storagebox.de
     User <sub>
     Port 23
     IdentityFile /root/.ssh/write_on_storagebox
     IdentitiesOnly yes
   EOF
   sudo chmod 600 /root/.ssh/config
   ```

3. Check the box is the box before trusting it: this prints its host key's fingerprint,

   ```bash
   ssh-keyscan -p 23 -t ed25519 <main>.your-storagebox.de 2>/dev/null | ssh-keygen -lf -
   ```

   which must equal the **ED25519** fingerprint Hetzner publishes in its Storage Box docs
   ("Access with SSH/rsync/BorgBackup"). If it doesn't, stop. If it does, install the key
   (answer `yes` to the same fingerprint, then give the sub-account's password once):

   ```bash
   sudo ssh-copy-id -s -i /root/.ssh/write_on_storagebox.pub <main>.your-storagebox.de
   sudo ssh <main>.your-storagebox.de ls          # no password asked now
   echo 'OFFSITE="rsync:<sub>@<main>.your-storagebox.de:backups/"' | sudo tee /etc/write_on/backup.conf
   ```

   The copies land in `write_on/backups/` on the box. `backup.sh` connects with
   `ssh -p 23`; the `Host` entry supplies the key.

**An S3-compatible bucket** (Backblaze B2, Hetzner Object Storage, Scaleway and others; a few
cents a month at this size, though some have a monthly minimum), copied with `rclone`:

1. Make a private bucket (e.g. `write-on-backups`) and an access key limited to it. Note the
   endpoint, the key id and the secret.
2. On the server (the access key is stored only in root's rclone config there):

   ```bash
   sudo apt-get install -y rclone
   sudo rclone config create writeon-s3 s3 provider=Other endpoint=<endpoint> access_key_id=<key id> secret_access_key=<secret>
   echo 'OFFSITE="rclone:writeon-s3:write-on-backups/write_on"' | sudo tee /etc/write_on/backup.conf
   ```

Then run `sudo sh /opt/write_on/deploy/backup.sh` once more: it ends with "Copied to …". The
off-site copy keeps every backup (nothing is deleted there); once in a while, delete the
oldest by hand.

**Turn on the Storage Box's snapshots.** The server holds a key that can write to the box, so a
mistake on the server could change the copies there too. A snapshot can't be changed from the
server's side: there it is read-only. In
[Hetzner's console](https://console.hetzner.com) (a label may have moved since December 2026;
[Hetzner's guide](https://docs.hetzner.com/storage/storage-box/getting-started/creating-snapshots/)):

1. Open the project, **Storage Boxes** on the left, then the box itself (not the sub-account:
   snapshots are of the whole box, MUAM's folder among it).
2. **Snapshots** at the top, then **Enable automatic snapshots**.
3. Choose every day, at a time after the nightly backup (04:00 UTC, say), and at most 7 kept: the
   oldest goes when a new one is made. The plan sets how many there can be. If MUAM
   already has them on, leave its settings.
4. The next day, check that one is listed, and that the box still has room.

To get a file back, **copy it out** of the read-only folder of snapshots, `/home/.zfs/snapshot`
over SSH on port 23 as the box's main user. **Don't press Restore**: it takes the whole box back,
MUAM's files too, and deletes everything made since.

### Hearing about a failure

`https://drafti.ng/api/health/backup` answers 200 while a good backup was made in the last 26
hours, and 503 otherwise. A backup counts only once the server has read it back whole. The address
is open to anyone and says nothing more; `/api/health` never depends on the backups.

In Uptime Kuma on the KVM2 (step 2), **Add New Monitor**: type **HTTP(s)**, that address, heartbeat
interval **3600** seconds, retries **1**, accepted status codes **200-299**, and the notification your
other monitors use. Until the first backup it says "down", which is right.

It doesn't see the off-site copies. `deploy.sh status` and `deploy.sh upgrade` do: both say ✗ when
the newest backup or the last off-site copy is more than 26 hours old.

### Room on the disk

While a backup is made or checked, the disk needs room for one more copy of the database, and the
14 kept take 14 times a backup's size: `deploy.sh status` says how much is free. Memory doesn't
matter: a database of 2.35 GB took 10 seconds to back up, 5 to check and 5 to restore, in under
100 MB (docs/adr/0085).

**Check now and then** that last night's backup is there: `sudo sh /opt/write_on/deploy/deploy.sh
status` names the newest backup and its age (a ✗ if it is more than 26 hours old), the disk space
left and whether off-site copies are set up; `tail /var/log/write_on-backup.log` says why a night
failed. To back up now and have it checked (the new file, its size, that it opens, the off-site
copy), run `sudo sh /opt/write_on/deploy/deploy.sh backup`; cron keeps running `backup.sh`.

### Deleted accounts and backups

When someone deletes their account in the app, everything of it goes from the live database at
once: drafts, every version, passkeys, recovery codes and sessions. **It is still in the backups
made before**: the newest 14 on the server age out within two weeks, but the off-site copies keep
it until you delete them, and the Storage Box's snapshots keep what you delete there until they
are replaced in turn (a week, with 7 daily ones). If someone asks for their data to be gone everywhere, delete the
off-site backups older than their deletion (or wait until you prune them), and don't restore a
backup made before it without telling them: a restore brings their account back.

### Pictures kept once

From December 2026 the server stores each picture once per draft, not again with every save
(docs/adr/0085). An upgrade to that version rewrites nothing already stored. **Once, after it**, let
the versions saved before share their pictures too; it takes about 15 seconds for 2 GB:

```bash
cd /opt/write_on/deploy
sudo sh deploy.sh backup
sudo docker compose stop server
sudo docker compose run --rm --no-deps server node pictures.js --pack
sudo docker compose start server
```

The database file keeps its size and fills the room again as people write; backups are small at once.

A server from before that version can't read what this one saves. `deploy.sh rollback <commit>`
puts the pictures back in every version first (`pictures.js --undo`), losing nothing, and stops
without changing anything if the disk hasn't the room, or the database has moved on since. Going back by hand, do the same between
stopping the server and `git checkout`. Such a server can't open this one's backups either: come
forward again before restoring one. This version opens every older backup.

### Limits for each writer

A writer may save drafts 240 times a minute (typing without a stop makes at most 20) and keep 5120
MB of drafts, history and pictures: about ten years of an hour's writing a day, with pictures. Past
either, the server refuses the save and deletes nothing: the words stay on the writer's device, the
page says they weren't saved to the server, and it tries again. Deleting a draft, or a draft's
history, makes room. To change them, add to `deploy/.env` and run `sudo docker compose up -d`:

```
WRITE_ON_SAVES_PER_MINUTE=240
WRITE_ON_WRITER_STORAGE_MB=5120
```

A limit already in `/etc/write_on/secrets.env` (where a server of your own was once told to put it)
still counts, but the same one in `deploy/.env` wins over it.

## 11. Restoring

A restore replaces the database with a backup's. Drafts inside stay sealed: the server needs
**the drafts keys that were in use when the backup was made**, and the backup key that sealed it.

**On the same server:**

```bash
cd /opt/write_on/deploy
ls /var/backups/write_on                       # pick one
sudo docker compose stop server
sudo docker compose run --rm --no-deps server node restore.js /backups/write_on-<date>T<time>Z.wob --replace
sudo docker compose start server
```

`restore.js` checks the backup opens and is a sound database before it touches anything. With
`--replace`, the database it replaces is kept beside it as `write_on.sqlite.replaced-<time>`, so
a restore can itself be undone. Without `--replace` it refuses to overwrite.

**Then delete the replaced database.** It is a whole copy of everyone's account and drafts, and
nothing deletes it for you: an account deleted later would still be in it. Once you have signed in
and seen that the drafts are right (a day or two, no more):

```bash
cd /opt/write_on/deploy
sudo docker compose exec server sh -c 'ls -l /data/*.replaced-*'      # look first: only replaced copies are listed
sudo docker compose exec server sh -c 'rm -i /data/*.replaced-*'      # asks before each one
```

**From an off-site copy**, first bring the file back into `/var/backups/write_on`
(`sudo rsync -a -e 'ssh -p 23' <sub>@<main>.your-storagebox.de:backups/<file> /var/backups/write_on/`
or `sudo rclone copy writeon-s3:write-on-backups/write_on/<file> /var/backups/write_on/`), then
`sudo chown 1000:1000 /var/backups/write_on/*.wob`, then restore as above.

**On a new server** (the old one is gone): do steps 2 to 5, and the off-site set-up in step 10
(a new key on the new server, installed the same way), then, instead of `make-secrets.sh`,
recreate `/etc/write_on/secrets.env` from your password manager
(`sudo install -d -m 700 /etc/write_on`, then `sudo nano /etc/write_on/secrets.env` and
`sudo chmod 600 /etc/write_on/secrets.env`), make the backups folder as in step 6, bring the
backup back as above, then:

```bash
cd /opt/write_on/deploy
sudo docker compose build
sudo docker compose run --rm --no-deps server node restore.js /backups/<file>
sudo docker compose up -d
```

Then steps 7 and 8. Passkeys keep working if the domain is the same.

## 12. Upgrading

The database's changes (migrations) run by themselves when the new server starts, so an upgrade
is: back up, pull, rebuild, restart, check. One command does all of it:

```bash
sudo sh /opt/write_on/deploy/deploy.sh upgrade --dry-run   # optional: what would change; changes nothing
sudo sh /opt/write_on/deploy/deploy.sh upgrade
```

It works in six numbered steps and ends each with a ✓ line saying what it confirmed:

1. **Checks**: it runs as root, `/opt/write_on` has no local changes (if it has, it lists them and
   stops), the server is running and healthy now; it notes the current commit and the domain, and
   says ✗ (without stopping) if the nightly backup or its off-site copy is late.
2. **Back up**: runs `backup.sh`, confirms a new, non-empty backup is in `/var/backups/write_on`
   (its name and size), says whether the off-site copy ran or isn't set up, and checks the backup
   opens (`node restore.js <backup> --check`, which replaces nothing).
3. **Get the latest code**: `git pull --ff-only`, listing the commits it brings in, old → new. If
   there is nothing new it says so and stops there (`upgrade --force` rebuilds anyway).
4. **Rebuild and restart**: `docker compose up -d --build` (you see the build), then confirms the
   server and the PDF worker are running the images just built.
5. **Check it worked**: `https://<domain>/api/health` answers ok (it waits up to two minutes), the
   server logged a new `"listening"` line, the page it serves is byte for byte the committed
   `write_on.html`, and `/api/session` answers 200.
6. **Tidy**: `docker image prune -f`, saying how much space it freed.

It ends with the old and new commit, the backup's file name and **Upgrade complete**.

If a step fails it prints ✗, what failed and what to do, and stops before anything further
changes: a failure in steps 1 to 3 leaves the running server as it was. If the rebuild or the
checks fail (steps 4 and 5), it prints the exact commands to go back, with the backup's file name
for the database, and, when you run it at a terminal, offers to roll back the code and the
containers for you (`[y/N]`). It never restores the database without you: do that only if the new
version's database changes must be undone (step 11). To roll back later:

```bash
sudo sh /opt/write_on/deploy/deploy.sh rollback <previous commit>   # checks out, rebuilds, restarts, checks
```

A rollback leaves the checkout on that commit rather than on `main`; the next upgrade goes back to
`main` by itself. It prints the restore commands with the newest backup's name, in case the
database must go back too.

### After a rollback: go forward again soon

A rollback is for hours, not days. The database keeps the newer version's changes, and the older
server runs on it, but `deploy.sh backup` and `deploy.sh upgrade` then stop at "The new backup
doesn't open: The backup was made by a newer server". The backup itself is good: only the older
server refuses to open it, so nothing on that server can check it or restore it. The nightly
backup still runs, unchecked, and `deploy.sh status` still shows its age.

To go forward from there, once the version you want is on `main`, by hand:

```bash
sudo sh /opt/write_on/deploy/backup.sh         # "Backed up to …": it can't be checked yet
cd /opt/write_on
sudo git checkout main                         # a rollback leaves the checkout off main
sudo git pull --ff-only
cd deploy && sudo docker compose up -d --build
sudo sh deploy.sh status                       # the site and the containers
sudo sh deploy.sh backup                       # the newer server makes a backup and checks it
```

If `backup.sh` says "File size … is greater than 2 GiB", copy the database first instead ("If
something breaks", the same words).

### By hand

If `deploy.sh upgrade` can't run (it stops at step 1 when the server isn't healthy, for instance),
the same steps by hand:

```bash
sudo sh /opt/write_on/deploy/backup.sh
cd /opt/write_on && sudo git pull
cd deploy && sudo docker compose up -d --build
curl -s https://drafti.ng/api/health        # the new version
sudo docker compose logs server | grep '"listening"' | tail -1
sudo docker image prune -f                     # remove the old image
```

If the new version misbehaves, go back with `deploy.sh rollback <previous commit>`. By hand, for a
commit from before pictures were kept once, first see step 10, "Pictures kept once"; then `sudo git checkout <previous commit>`, `sudo docker
compose up -d --build`, and if its database changes must be undone too, restore the backup you
just made (step 11).

The base images (Node and Caddy) are pinned to a version and a digest in `deploy/Dockerfile` and
`deploy/compose.yaml`, so a rebuild never changes them by surprise. Moving them is a change to
the repository, made and proved like any other (`docker buildx imagetools inspect
node:<version>-bookworm-slim` gives the digest). TeX Live comes from the Debian release of the
Node image (bookworm), so a rebuild picks up Debian's security fixes to it and nothing else. The KVM4's own updates, and Traefik's, are
MUAM's to look after (step 2).

### Protect `main`

An upgrade runs whatever `main` holds, so what gets into `main` is what runs on your server. A
ruleset makes GitHub refuse a change that hasn't been through a pull request and its checks. Once,
as an owner of the repository (a label may have moved since December 2026;
[GitHub's guide](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)):

1. On github.com open `amawbsau/write_on`, **Settings**, then on the left **Rules**, **Rulesets**.
2. **New ruleset**, **New branch ruleset**. Name it `main`, and set **Enforcement status** to
   **Active**.
3. Leave the **Bypass list** empty, so it holds for you and for Claude's sessions alike.
4. **Target branches**, **Add target**, **Include default branch**.
5. Under the rules, tick:
   - **Restrict deletions**;
   - **Require a pull request before merging**, with **Required approvals** at **0** (the
     orchestrating session merges; docs/WORKFLOW.md);
   - **Require status checks to pass**, then **Add checks** and add `checks`, `journeys`, `deploy`
     and `proof`, each from **GitHub Actions**. Leave **Require branches to be up to date before
     merging** off: the proof already covers the merge with `main` (ADR 0018). Don't add `land`: it is
     advice;
   - **Block force pushes**.
6. **Create**.

To check it: the ruleset is listed as Active, and an open pull request whose checks haven't
finished can't be merged.

## 13. Rotating keys

Rotate a key if it may have leaked, or once in a while if you like. The id before the colon
names each key; put the new one **first**.

**The drafts key** (the full steps are in
[`server/README.md`, "Rotating the drafts key"](../server/README.md#rotating-the-drafts-key)):

1. Make a key: `echo "d$(date -u +%Y%m):$(openssl rand -base64 32)"`. In
   `/etc/write_on/secrets.env`, set `WRITE_ON_DRAFT_KEYS=<new>,<old>`, and save it in your
   password manager too.
2. `sudo docker compose up -d --force-recreate server` (a plain restart doesn't reread the file).
3. Reseal every draft: `sudo docker compose exec server node rekey.js`. It says how many it
   resealed and that none is left under an older key.
4. Remove the old key from the file and recreate the server again. **Keep the old key in your
   password manager** for as long as any backup made before the rotation exists (off-site
   copies included): those backups need it.

**The AI keys key:** the same way, `WRITE_ON_AI_KEYS=<new>,<old>`, recreate the server, and
`sudo docker compose exec server node rekey.js` reseals the stored AI keys after the drafts (its
second line says how many). Then remove the old key and recreate the server again. Backups made
before still need the old key to open their stored AI keys; it can go once they have.

**The backup key:** the same way, `WRITE_ON_BACKUP_KEYS=<new>,<old>`, recreate the server. New
backups use the new key; older ones still open with the old key while it is listed. Remove it
once no backup sealed with it is left anywhere, and keep it in your password manager until then.

## 14. Writers' subdomains

Each writer's published pages at an address of their own: `jane.drafti.ng` is Jane's index (when
she has turned it on) and `jane.drafti.ng/settling-in` a page, each with its own HTTPS
certificate, and today's `drafti.ng/@jane/…` addresses answer 301 to them
([ADR 0029](../docs/adr/0029-writers-subdomains.md); `server/README.md`, "Writers' subdomains").
It is off until you turn it on here, and costs nothing. Write_On tells Traefik which writers'
hosts to route through **Traefik's HTTP provider**: Traefik asks the server, every 30 seconds,
at `/traefik` on port **8081**, a port only Traefik can reach (never published to the internet,
and no router of Traefik's points at it). Traefik then gets an ordinary Let's Encrypt
certificate for each writer's host with the resolver it already has: no DNS password anywhere.

Only writers with a page (or their index on) get a host, so no certificate is asked for a name
no one reads. Let's Encrypt allows **50 new certificates a week** for drafti.ng (renewals
don't count): more new writers than that in a week wait for theirs, and that is the time to
move to a wildcard certificate (14.7). An old @name keeps a host too, so its redirect works.

Do it at a quiet time: step 14.3 restarts Traefik, which MUAM's sites share (a few seconds).
Each step says what to run, what it should print and how to undo it. Steps 14.1 and 14.2 change
nothing on the KVM4.

### 14.1 Look first

Upgrade Write_On first (step 12), so the server and these files are the ones with subdomains.
Then:

```bash
sudo docker exec traefik-traefik-1 traefik version
```

prints `Version: 3.…` (or `2.…`). Per-host certificates (this step) work on both; the wildcard
router (14.7) is Traefik 3's syntax, so on 2.x upgrade Traefik before 14.7.

```bash
sudo docker inspect traefik-traefik-1 --format '{{.HostConfig.NetworkMode}}'
```

prints `host` (step 2 found which) or a network's name. Note it: it decides the provider's
address below.

| NetworkMode | Traefik reads the provider at | `COMPOSE_FILE` in `deploy/.env` gets |
|---|---|---|
| `host` | `http://127.0.0.1:8081/traefik` | `compose.traefik-host.yml` at the end: it publishes 8081 on 127.0.0.1 alone, the KVM4 itself |
| a network's name | `http://write_on-server-1:8081/traefik` (the server's container, on that network) | nothing more: `compose.traefik-network.yml` (step 5) already joins the server to it |

With `host`, two more checks:

```bash
sudo ss -ltnp | grep ':8081 '                  # prints nothing: the port is free on the KVM4
sudo docker version --format '{{.Server.Version}}'   # 28 or later
```

If 8081 is taken, choose another free port, say 8091: add `WRITE_ON_PROVIDER_HOST_PORT=8091` to
`deploy/.env` in 14.4 and use `http://127.0.0.1:8091/traefik` in 14.3. Docker before 28 let
machines on the same local network reach ports published on 127.0.0.1; upgrade Docker (MUAM's
call) before going on, or 14.4's outside check will tell you.

**Where Traefik's settings live.** It was set up by hand, so find them:

```bash
sudo docker inspect traefik-traefik-1 --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}'
sudo docker inspect traefik-traefik-1 --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}'
sudo docker inspect traefik-traefik-1 --format '{{range .Args}}{{println .}}{{end}}'
sudo docker inspect traefik-traefik-1 --format '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}'
```

The first two print the folder and the Compose file Traefik was started from (say
`/opt/traefik` and `/opt/traefik/docker-compose.yml`); empty means it wasn't started by Compose:
stop here and ask MUAM's admin how it is run. The third prints its settings if they are given
as arguments (lines starting `--`); if it prints none, or only `--configFile=…`, they are in a
file (often `traefik.yml`), which the mounts show. Traefik reads its settings from **one** of
the two, never both: add the lines below to whichever it uses.

**Certificates must survive the restart.** The arguments (or file) name the resolver's
storage, `--certificatesresolvers.<name>.acme.storage=<path>` (or `storage:` under
`certificatesResolvers`), usually `/letsencrypt/acme.json`. Its folder must be in the mounts'
list (the part after `->`). If it isn't, **stop**: recreating Traefik would lose every
certificate of MUAM's and ask Let's Encrypt for all of them again. Ask MUAM's admin.

**Names that won't get a subdomain.** A writer's @name claimed before subdomains that is now a
reserved host name (`www`, `mail`, `status` and the like) or has `--` in places 3–4 keeps its
`drafti.ng/@name/…` addresses and gets no subdomain. To see whether any does:

```bash
cd /opt/write_on/deploy
sudo docker compose exec -T server node -e "
  var d = new (require('node:sqlite').DatabaseSync)('/data/write_on.sqlite');
  var ok = require('./lib/pages-host.js').hasSubdomain;
  var all = d.prepare('SELECT handle FROM handles UNION SELECT handle FROM handle_redirects').all();
  all.forEach(function (r) { if (!ok(r.handle)) console.log('no subdomain: @' + r.handle); });
  console.log(all.length + ' names checked');"
```

It prints `<n> names checked`, after a `no subdomain: @<name>` line for each that won't get one
(and perhaps Node's warning that SQLite is experimental: harmless).
Nothing breaks for them; tell those writers if you like.

### 14.2 DNS: every subdomain to the KVM4

In Dynadot: **My Domains → drafti.ng → DNS Settings**, and under the subdomain records add:

| Type | Subdomain | Value |
|---|---|---|
| A | `*` | the KVM4's IPv4 (the same as drafti.ng's A record) |
| AAAA | `*` | the KVM4's IPv6 (the same as drafti.ng's AAAA record) |

That is `*.drafti.ng`. Records you already have (drafti.ng itself, any `www` or mail
records) still win for their own names; the wildcard answers only names with none. Wait until a
made-up name answers with the KVM4's addresses (minutes, sometimes an hour):

```bash
dig +short A jane.drafti.ng        # the KVM4's IPv4, as dig +short A drafti.ng
dig +short AAAA jane.drafti.ng     # the KVM4's IPv6
```

Nothing is served at those names yet: Traefik has no router for them until 14.4.

**Undo:** delete the two `*` records in Dynadot.

### 14.3 Point Traefik at the provider

Keep a copy of Traefik's settings first (the file 14.1 found: its Compose file if the settings
are arguments, else its `traefik.yml`):

```bash
cd <Traefik's folder>
sudo cp <the file> <the file>.before-write_on
```

**Arguments** (in the Compose file's `command:` list): add two lines beside the other
`--providers…` ones, the address from 14.1's table:

```yaml
      - "--providers.http.endpoint=http://127.0.0.1:8081/traefik"
      - "--providers.http.pollInterval=30s"
```

(on a Docker network: `- "--providers.http.endpoint=http://write_on-server-1:8081/traefik"`).

**A file** (`traefik.yml`): under the existing `providers:` key, beside `docker:`:

```yaml
providers:
  http:
    endpoint: "http://127.0.0.1:8081/traefik"
    pollInterval: "30s"
```

Then check and restart, from Traefik's folder:

```bash
sudo docker compose config --quiet            # prints nothing: the file is still valid
sudo docker compose ps --services             # Traefik's service name, say traefik
sudo docker compose up -d                     # recreates Traefik if its Compose file changed
sudo docker compose restart <service>         # only if you changed traefik.yml: up -d doesn't see that
sudo docker ps --filter name=traefik-traefik-1 --format '{{.Status}}'   # Up <n> seconds
curl -s https://drafti.ng/api/health       # {"status":"ok",…}: Write_On still answers
```

Check one of MUAM's own sites answers too. Until 14.4, Traefik's log says it can't reach the
provider (`connection refused` or `no such host`, every 30 seconds): expected, and harmless.

```bash
sudo docker logs --since 2m traefik-traefik-1 2>&1 | grep -i 'http' | tail -5
```

If Traefik's settings are kept in MUAM's own repository, add the lines there too, or MUAM's next
deploy of Traefik will drop them.

**Undo:** `sudo cp <the file>.before-write_on <the file>`, then the same `up -d` (or `restart`).

### 14.4 Turn it on in Write_On

```bash
cd /opt/write_on/deploy
sudo cp .env /etc/write_on/env.before-subdomains
echo 'WRITE_ON_PAGES_DOMAIN=drafti.ng' | sudo tee -a .env
```

The copy goes beside the keys, not in `deploy/`: a file Git doesn't know there counts as a local
change, and `deploy.sh upgrade` stops at one.

With Traefik on the `host` network, also add `compose.traefik-host.yml` to `COMPOSE_FILE` (and
`WRITE_ON_PROVIDER_HOST_PORT=<port>` if 14.1 found 8081 taken):

```bash
sudo sed -i 's/^COMPOSE_FILE=compose.yaml:compose.traefik.yml$/COMPOSE_FILE=compose.yaml:compose.traefik.yml:compose.traefik-host.yml/' .env
grep '^COMPOSE_FILE' .env                     # ends with :compose.traefik-host.yml
```

The writers' routers use the main router's entrypoint and resolver (`WRITE_ON_ENTRYPOINT`,
`WRITE_ON_CERTRESOLVER`, step 5); `WRITE_ON_PAGES_ENTRYPOINT` and `WRITE_ON_PAGES_RESOLVER` change
them if ever needed. Check, then recreate the server:

```bash
sudo docker compose config | grep -E 'WRITE_ON_PAGES|WRITE_ON_PROVIDER_PORT|8081|host_ip'
sudo docker compose up -d server
sudo docker compose logs server | grep '"listening"' | tail -1
```

`config` shows `WRITE_ON_PAGES_DOMAIN: drafti.ng`, `WRITE_ON_PROVIDER_PORT: "8081"`, the
entrypoint and resolver, and, on `host`, `host_ip: 127.0.0.1` with `target: 8081` (never
another address). The `listening` line says `"pages":"drafti.ng (per-host)"` and
`"traefik":8081`. Then ask the provider as Traefik does:

```bash
curl -s http://127.0.0.1:8081/traefik         # on host
sudo docker run --rm --network <network> --entrypoint node write_on-server:local -e "fetch('http://write_on-server-1:8081/traefik').then(function (r) { return r.text(); }).then(console.log)"   # on a network
```

Both print `{"http":{"routers":{…}}}`: one `write-on-page-<name>` router for each writer with a
page, `Host(\`<name>.drafti.ng\`)` (`{"http":{"routers":{}}}` if no one has published yet).
On `host`, `sudo ss -ltnp | grep ':8081 '` shows `127.0.0.1:8081` and nothing else.

**From your own computer, not the KVM4**, the provider must not answer:

```bash
curl --max-time 5 http://<KVM4 IPv4>:8081/traefik      # fails: timed out or connection refused
curl -s https://drafti.ng/traefik | head -c 200     # never {"http":{"routers":…}}
```

If the first prints JSON, undo this step at once and look at the KVM4's firewall and Docker's
version (14.1).

From now on `drafti.ng/@<name>/…` answers 301 to the writer's subdomain.

**Undo:** `sudo cp /etc/write_on/env.before-subdomains .env && sudo docker compose up -d server`. Addresses
go back to `drafti.ng/@name/…`; the redirects were sent with `Cache-Control: no-cache`, so
readers' browsers ask again and follow. Traefik's routers for the writers go within 30 seconds.

### 14.5 Check a writer's address

Pick a writer from the provider's list (14.4), and one of their pages' addresses from the app's
**Pages** list, which now shows the subdomain form. Within a minute of 14.4 (Traefik reads the
list every 30 seconds, then asks Let's Encrypt):

```bash
curl -v https://<writer>.drafti.ng/<slug> -o /dev/null
```

prints, among much else, `subject: CN=<writer>.drafti.ng`, `issuer: C=US; O=Let's Encrypt`,
`SSL certificate verify ok` and `HTTP/2 200`. (`/` alone is 200 if they have turned their index
on, else 404.) A certificate for `TRAEFIK DEFAULT CERT` means it isn't there yet: wait a minute
and try again; if it stays, `sudo docker logs traefik-traefik-1 2>&1 | grep -iE 'acme|drafti' | tail`
says why (usually DNS, 14.2). Let's Encrypt limits failed attempts (5 an hour per name), so fix
the cause before retrying again and again.

```bash
curl -sI https://drafti.ng/@<writer>/<slug> | grep -iE '^HTTP|^location'
```

prints `HTTP/2 301` and `location: https://<writer>.drafti.ng/<slug>`.

Optional: Uptime Kuma (step 2) can watch one writer's page as it watches `/api/health`.

### 14.6 Undo it all

In reverse: 14.4's undo (Write_On back to `/@name/…`), 14.3's undo (Traefik as it was), then
14.2's (the DNS records). Certificates Traefik already got stay in its `acme.json` and expire on
their own; nothing of Write_On's stored data changes either way.

### 14.7 Later: one wildcard certificate instead

When there are more new writers a week than Let's Encrypt's 50, or you'd rather not wait for
each new writer's certificate, move to one certificate for `*.drafti.ng`. That needs Let's
Encrypt's DNS challenge, so Traefik needs a token that can change drafti.ng's DNS. Write_On's
side is the same each time: no address or stored data changes. Each option:

1. **The DNS step**, its own (below).
2. **A DNS resolver** in Traefik, beside the existing one (whose storage folder 14.1 found), in
   the same form as 14.3, then restart Traefik as there. As arguments:

   ```yaml
         - "--certificatesresolvers.dns.acme.email=<the email the existing resolver uses>"
         - "--certificatesresolvers.dns.acme.storage=/letsencrypt/acme-dns.json"
         - "--certificatesresolvers.dns.acme.dnschallenge=true"
         - "--certificatesresolvers.dns.acme.dnschallenge.provider=<provider>"
   ```

   or in `traefik.yml`:

   ```yaml
   certificatesResolvers:
     dns:
       acme:
         email: "<the email the existing resolver uses>"
         storage: "/letsencrypt/acme-dns.json"
         dnsChallenge:
           provider: "<provider>"
   ```

   (`/letsencrypt` being the storage folder 14.1 found). The token goes in Traefik's environment
   from a file of its own, mode 600, never in a Compose file or this repository: in Traefik's
   Compose file, `env_file: [/etc/traefik/dns.env]` under its service, and
   `sudo install -m 600 /dev/null /etc/traefik/dns.env` then `sudo nano /etc/traefik/dns.env`.
   Keep a copy in your password manager.
3. **Write_On**, in `deploy/.env`, then `sudo docker compose up -d server`:

   ```
   WRITE_ON_PAGES_MODE=wildcard
   WRITE_ON_PAGES_RESOLVER=dns
   ```

   `curl -s http://127.0.0.1:8081/traefik` now prints one router, `write-on-pages`, with
   `HostRegexp(…drafti\\.ng$)` and `"domains":[{"main":"*.drafti.ng"}]`. Check with 14.5:
   the certificate's subject is now `CN=*.drafti.ng`.

**Undo:** remove the two lines from `deploy/.env` and `sudo docker compose up -d server`: back to
a certificate per writer (14.5 again). Then remove the resolver and the token file from
Traefik's settings if you're done with them, and revoke the token at the DNS provider.

**B. Keep the domain at Dynadot, its DNS at Cloudflare.** Make a free Cloudflare account, add
drafti.ng, and check every record Dynadot has (A, AAAA, the two `*`, any mail records) is
there. In Dynadot, set drafti.ng's name servers to the two Cloudflare names; `dig +short NS
drafti.ng` shows them once it has moved (up to a day). Set each record to **DNS only** (grey
cloud, not proxied). In Cloudflare, **My Profile → API Tokens → Create Token → Edit zone DNS**,
for drafti.ng alone. Provider `cloudflare`; `/etc/traefik/dns.env` holds
`CF_DNS_API_TOKEN=<token>`. Undo: name servers back to Dynadot's in Dynadot (its records are
still there), and delete the token.

**C. Move the domain to Gandi.** First check Gandi takes `.ng` transfers and the price (usually a
year's renewal). Unlock drafti.ng and get its transfer code at Dynadot, start the transfer at
Gandi (days), and copy every record into Gandi's LiveDNS. At Gandi, **Organization → Personal
Access Tokens**, a token for drafti.ng's DNS. Provider `gandiv5`; `/etc/traefik/dns.env` holds
`GANDIV5_PERSONAL_ACCESS_TOKEN=<token>`. Undo is a transfer back: slow, so decide before starting.

**D. Keep Dynadot, with Dynadot's API.** Lego, the library inside Traefik that speaks to DNS
providers, has a `dynadot` provider only in its newer versions (lego 5.1 and later): which lego a
Traefik carries is in its release notes for the version 14.1 printed. If yours has it: in Dynadot's
account settings, under **API**, make a key (and allow the KVM4's IPv4 if it asks for an allowed address);
provider `dynadot`, and `/etc/traefik/dns.env` holds the variables lego's
[Dynadot page](https://go-acme.github.io/lego/dns/dynadot/) names. If it hasn't, the alternative
is a separate certificate helper beside Traefik that renews the wildcard and hands Traefik the
file: more moving parts (if it stops, every writer's page breaks when the certificate runs out),
so ask for a slice to build it rather than improvising one. Undo: remove the key in Dynadot.

## 15. Changing the domain

The domain is one setting, `WRITE_ON_DOMAIN` in `deploy/.env` (and `WRITE_ON_PAGES_DOMAIN`, with
writers' subdomains on). Nothing stored changes, and one command undoes it. It was done once, from
`keepwriti.ng` to `drafti.ng` on 29 December 2026; the steps below are that move, with `<old>` and
`<new>` for the two domains.

**What it costs the people who write there:**

- **Everyone signs in again with a recovery code, then makes a new passkey.** A passkey belongs
  to the domain it was made at, and so does the sign-in cookie. Someone with no unused recovery
  code is locked out, so count them first (below) and have them make new codes at the old address.
- **The old address stops answering** (Traefik's "404 page not found"), links to published pages
  included. Nothing in this repository redirects it: if the old domain should send people on, do
  that where its DNS is kept, and keep the old domain registered so that no one else can put a
  sign-in page there.
- **A draft that was only in a browser at the old address stays there.** Before the move, open
  the app on each device and let it sync.
- An invitation not yet used has to be made again (its link carried the old address), and an icon
  on an iPad's home screen is removed and added again from the new one.

**Before:**

```bash
cd /opt/write_on/deploy
sudo sh deploy.sh status                       # All well.
sudo docker compose exec -T server node -e "
  var d = new (require('node:sqlite').DatabaseSync)('/data/write_on.sqlite', { readOnly: true });
  var q = function (s) { return d.prepare(s).get().n; };
  console.log(q('SELECT COUNT(*) n FROM users') + ' people; ' +
    q('SELECT COUNT(*) n FROM users WHERE id NOT IN (SELECT user_id FROM recovery_codes WHERE used_at IS NULL)') + ' with no recovery code left; ' +
    q('SELECT COUNT(*) n FROM pages') + ' published pages');"
```

Point `<new>` at the server as in step 3 (and its `*` records as in 14.2, with subdomains on), and
wait until `dig +short A <new>` and `dig +short AAAA <new>` give the same addresses as `<old>`:
Let's Encrypt allows five failed tries an hour for a name.

**The move:**

```bash
sudo sh /opt/write_on/deploy/deploy.sh backup                       # Backup complete: …
cd /opt/write_on/deploy
sudo cp .env /etc/write_on/env.before-<new>
sudo sed -i -E 's/^(WRITE_ON_DOMAIN|WRITE_ON_PAGES_DOMAIN)=<old>$/\1=<new>/' .env    # each dot of <old> as \.
grep -E '^WRITE_ON_(PAGES_)?DOMAIN=' .env                           # <new>
sudo docker compose config | grep -E 'WRITE_ON_ORIGIN|Host\('       # https://<new>, Host(`<new>`)
sudo docker compose up -d                                           # the switch: <old> stops answering here
curl -s https://<new>/api/health                                    # {"status":"ok",…}
sudo docker compose logs server | grep '"listening"' | tail -1      # "origin":"https://<new>"
sudo sh deploy.sh status                                            # All well.
```

If `curl` complains about the certificate, wait a minute and try again; if it stays,
`sudo docker logs traefik-traefik-1 2>&1 | grep -iE 'acme|<new>' | tail` says why (usually DNS).

**After:** sign in at `<new>` with a recovery code ("Lost your passkey? Use a recovery code") and
add a passkey in Account; tell the other writers to do the same; point the two Uptime Kuma
monitors (steps 2 and 10) at `https://<new>/api/health` and `https://<new>/api/health/backup`.

**Undo:** `cd /opt/write_on/deploy && sudo cp /etc/write_on/env.before-<new> .env && sudo docker compose up -d`.
The old address answers again and the passkeys made there work; ones made at `<new>` stop.

## Everyday commands

One script, `deploy/deploy.sh`, for what you do from time to time. Each prints numbered steps, a
✓ for each thing it confirmed and a ✗ with what to do when something is wrong, and never prints a
key.

```bash
sudo sh /opt/write_on/deploy/deploy.sh status              # is all well? changes nothing
sudo sh /opt/write_on/deploy/deploy.sh upgrade             # step 12
sudo sh /opt/write_on/deploy/deploy.sh backup              # back up now, checked (step 10)
sudo sh /opt/write_on/deploy/deploy.sh rollback <commit>   # go back to an earlier version (step 12)
sudo sh /opt/write_on/deploy/deploy.sh logs 200            # the server's last 200 log lines
sudo sh /opt/write_on/deploy/deploy.sh help                # this list
```

`status` checks the commit checked out and whether `main` has newer ones (it fetches, never
pulls), that every container is running and healthy, that the site answers (health, the page,
`/api/session`), the newest backup's name, size and age, the disk space where the backups are,
and whether off-site copies are set up. It ends with "All well." or the number of problems.

## If something breaks

| What you see | What to do |
|---|---|
| The site doesn't load, or a certificate warning | `dig +short A drafti.ng` must give the KVM4's address (step 3); `sudo docker logs traefik-traefik-1 2>&1 \| grep -iE 'write_on\|acme\|drafti'` says why a certificate failed (on a server of your own, `sudo docker compose logs caddy`, and its firewall must allow TCP 80, 443 and UDP 443). Let's Encrypt limits retries, so fix DNS before restarting again and again |
| Traefik answers "404 page not found" | Traefik has no router for the domain. `sudo docker compose config --services` must say `pdf` and `server` (no `caddy`) and `sudo docker inspect write_on-server-1 --format '{{json .Config.Labels}}'` must show the `traefik.…` labels: if not, the `COMPOSE_FILE` line is missing from `deploy/.env` (step 5); then `sudo docker compose up -d`. If the labels are there, check `WRITE_ON_DOMAIN`, `WRITE_ON_ENTRYPOINT` and `WRITE_ON_CERTRESOLVER` against step 2; `sudo docker logs traefik-traefik-1` names a router or resolver it rejected |
| Traefik answers "Bad Gateway" or "Gateway Timeout" | Traefik found the router but can't reach the server: the wrong network. If Traefik's NetworkMode isn't `host` (step 2), set `WRITE_ON_TRAEFIK_NETWORK` and add `compose.traefik-network.yml` to `COMPOSE_FILE` (step 5), then `sudo docker compose up -d`. The log line says which address it tried |
| "Download PDF" isn't offered, or says PDF is unavailable | `sudo docker compose ps pdf` must say "healthy"; `sudo docker compose logs pdf` shows its start and each compile's outcome (never what was in it). `sudo docker compose up -d pdf` starts it again. "The compile did not start" there means the machine's kernel has no Landlock, which a compile runs inside: `cat /sys/kernel/security/lsm` must list `landlock` (Ubuntu 22.04 and later, Debian 12 and later). Writing, sync and everything else carry on without it |
| A writer's subdomain shows "404 page not found" (Traefik's) | Traefik has no router for it. `curl -s http://127.0.0.1:8081/traefik` (step 14.4) must list `Host(\`<name>.drafti.ng\`)`: if the name isn't there, the writer has no page, or their @name gets no subdomain (14.1). If it is, `sudo docker logs traefik-traefik-1 2>&1 \| grep -i 'providers.http\|8081' \| tail` says whether Traefik reaches the provider: check the endpoint against 14.1's table and `COMPOSE_FILE` against 14.4 |
| A writer's subdomain has a certificate warning (`TRAEFIK DEFAULT CERT`) | Its certificate isn't there yet, or Let's Encrypt refused it: step 14.5. `dig +short A <name>.drafti.ng` must give the KVM4's address (14.2) |
| The server keeps restarting | `sudo docker compose logs server`: "The server's settings need fixing" lists every problem (a missing or malformed key in `secrets.env`, the domain in `.env`). If instead `sudo docker inspect -f '{{.State.OOMKilled}}' $(sudo docker compose ps -aq server)` says `true`, it reached its memory limit (`mem_limit` in `deploy/compose.yaml`, 3 GB, three times what its largest work needed when measured): raise it, and tell the next session what was going on |
| `docker compose` says the secrets file is missing | Step 6, or recreate it from your password manager (step 11, "On a new server") |
| The `listening` line doesn't say `"drafts":"sealed"` and `"ai":"sealed"` | Stop the server and check `secrets.env` (step 8) |
| A draft won't open; the log says a draft "needs key …" | A drafts key was removed too soon: put it back (after the current one) from your password manager and recreate the server |
| Passkey sign-in fails for everyone | The domain in `deploy/.env` must be exactly the one in the browser, with no `www.` |
| You lost your passkey | Sign in with one of your recovery codes and add a new passkey. Then, in your account settings, remove the lost one and press **Sign out everywhere**: that ends the session on the lost device, and yours, so sign in again with the new passkey. Removing a passkey signs every other device out too, but do both. Make new recovery codes if the old ones were kept on the lost device. If the codes are gone too, `node invite.js --admin` makes a new admin account (the old account's drafts stay with it) |
| The off-site copy fails: "Permission denied" or a password prompt | `sudo ssh <main>.your-storagebox.de ls` shows why. Check the `Host` entry in `/root/.ssh/config`, that the sub-account has SSH support and External reachability on, and install the key again with `ssh-copy-id -s` (step 10) |
| The off-site copy fails: "Host key verification failed" or "REMOTE HOST IDENTIFICATION HAS CHANGED" | Don't accept it blindly: compare the fingerprint with Hetzner's published ED25519 one (step 10). Only if they match, `sudo ssh-keygen -R '[<main>.your-storagebox.de]:23'` and connect again |
| A backup, or `deploy.sh upgrade` at step 2, says "File size … is greater than 2 GiB" | The running server is from before December 2026 and can't back up a database that size; this version can. Get it by hand, keeping a plain copy (root's alone) until its first backup: `cd /opt/write_on/deploy && sudo docker compose stop server && sudo install -d -m 700 /root/write_on-before && sudo docker compose cp server:/data /root/write_on-before/`, then `sudo git -C /opt/write_on pull --ff-only && sudo docker compose up -d --build && sudo sh deploy.sh backup`. Once that says "Backup complete", `sudo rm -r /root/write_on-before` |
| The monitor says `/api/health/backup` is down, or `deploy.sh` says a backup or an off-site copy is late | The next row |
| The nightly backup failed | `tail -50 /var/log/write_on-backup.log`; run `sudo sh /opt/write_on/deploy/backup.sh` by hand to see the error |
| `deploy.sh` or `backup.sh` says: compose file "compose.yaml" set by COMPOSE_FILE environment variable is invalid: stat /opt/write_on/compose.yaml (or /root/compose.yaml) | A version of the scripts from before they worked from any folder: Compose looked for `COMPOSE_FILE`'s files in the folder you ran it from. Upgrade, from `deploy/` until then: `cd /opt/write_on/deploy && sudo sh deploy.sh upgrade`. Then check the nightly backups (step 10, "Nightly") |
| `deploy.sh upgrade` stops at step 4: "pdf isn't running the image just built" (or server), though nothing was recreated | Before slice W10c (December 2026) a false alarm: Docker gave a rebuild that changed nothing new image ids, and the script compared ids, not content. Nothing is broken: `sudo sh /opt/write_on/deploy/deploy.sh status` confirms the site. Upgrade again once W10c is merged. From W10c on the script recreates a container left on an older image once; if it still says so, `sudo docker compose ps` and `deploy.sh logs` say why |
| A restore says the backup was "made by a newer server" | Upgrade first (step 12), then restore |
| A restore says it "could not be opened" | The backup key that sealed it is not in `WRITE_ON_BACKUP_KEYS`: add the old one from your password manager after the current one |
| The disk is full | `df -h`; `sudo docker image prune -f` and `sudo docker builder prune -f` free space; `deploy.sh status` says how large the newest backup is, and step 10, "Room on the disk" and "Pictures kept once", what to do about it |
| You think the server was broken into | Take Write_On offline (`sudo docker compose down`) and follow MUAM's own runbook for the KVM4; then set Write_On up again from step 2 on a clean machine (the KVM4 once it is clean, or a server of your own) with **new** keys, restore the last good backup (with the old keys), then rotate both keys (step 13) and invite people to add new passkeys |

What is tested before each change merges: the server's own tests restore a backup into a fresh
server and read a draft back (`server/test/backup-restore.test.js`), `tests/deploy-script.test.js` runs
`deploy.sh` against stand-ins for Docker and the site (each command: a good upgrade, nothing new,
local changes, a missing or unopenable backup, a failing check with the way back, a rebuild
that changed nothing but the image ids, a container left on an older image, rollback,
`--dry-run`, status with all well and with problems, backup, logs), and CI's "Deploy" job runs
`deploy/smoke.sh`, which builds the image, starts Compose with Caddy, checks health over HTTPS
and the `listening` line, rebuilds with nothing changed and checks the running images still match,
makes the first admin invitation, backs up and restores; then starts
it again behind a throwaway Traefik on the host network with `compose.traefik.yml`, as on the
KVM4, and checks health there, this time with writers' subdomains on: Traefik's HTTP provider reads the server's port 8081 (published on 127.0.0.1 alone), a writer's host serves her page through Traefik, `/@name/…` answers 301 to it, and `/traefik` answers on Write_On's network but never through Traefik. Both times it checks that a client can't forge its address
(`X-Forwarded-For`) to get round the sign-in limit: the server counts the address the proxy saw.
