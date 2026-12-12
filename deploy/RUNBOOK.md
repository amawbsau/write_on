# Running Write_On on your own server

This is the owner's guide to putting the hosted Write_On on the internet at `keepwriti.ng`, and
looking after it. It follows [ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md): one
small server of its own, Docker Compose running **Caddy** (HTTPS) in front of **the Node
server**, which keeps everything in one SQLite file. Nothing here has been bought or deployed
yet; each step says what it costs.

You will need: a computer with a terminal and SSH, a password manager, a card for two small
monthly bills (the server and an off-site backup) and the domain's yearly fee. About an hour.

In the commands, `<…>` is something you fill in. Lines starting with `sudo` run on the server.

## What runs where

| Piece | What it is | Where it keeps things |
|---|---|---|
| Caddy | Answers on ports 80 and 443, gets and renews the HTTPS certificate from Let's Encrypt, passes requests to the server | the `caddy_data` volume (certificates) |
| The server | `server/` in this repository, built into an image by `deploy/Dockerfile`; serves the page and the API | the `data` volume: `/data/write_on.sqlite` |
| The keys | `WRITE_ON_DRAFT_KEYS` (seal drafts) and `WRITE_ON_BACKUP_KEYS` (seal backups) | `/etc/write_on/secrets.env` on the server, mode 600, and your password manager |
| Backups | Encrypted copies of the database, made nightly | `/var/backups/write_on` (the newest 14), and off-site |

## Costs, roughly (December 2026: check at purchase)

| Item | About |
|---|---|
| A small VPS (2 vCPU, 4 GB, 40 GB; e.g. Hetzner CX22) | €4–8 a month |
| An off-site backup (a storage box, or an S3-compatible bucket) | €1–4 a month |
| `keepwriti.ng` at Dynadot | a yearly fee; `.ng` names cost more than `.com`, so check first |
| Let's Encrypt, Caddy, Node, SQLite | free |

## 1. Buy the domain at Dynadot

1. Sign in at dynadot.com (make an account if you have none; turn on two-factor sign-in).
2. Search for `keepwriti.ng`, check the yearly price **and the renewal price**, and buy it.
   Turn on auto-renew, so it can't lapse.
3. Leave its DNS on Dynadot's own name servers: you set the records in step 3.

## 2. Create the server

Any provider with a small Ubuntu VPS will do; these steps use Hetzner Cloud's names.

1. Make an SSH key on your own computer if you have none: `ssh-keygen -t ed25519`.
2. In Hetzner Cloud, make a project, then **Add server**: a location near you, **Ubuntu 24.04**,
   type **CX22** (or the smallest with 2 vCPU and 4 GB), your SSH key, and **IPv4 and IPv6**.
   Leave out password log-in.
3. **Firewalls → Create firewall**, inbound rules: TCP 22 (SSH), TCP 80, TCP 443 and UDP 443.
   Apply it to the server. (Use the provider's firewall rather than `ufw`: Docker's ports pass
   around `ufw`.)
4. Note the server's IPv4 and IPv6 addresses. Log in: `ssh root@<IPv4>`.
5. Keep it patched, and restart it when an update needs it:

   ```bash
   apt-get update && apt-get -y upgrade
   apt-get install -y unattended-upgrades git rsync openssl
   dpkg-reconfigure -plow unattended-upgrades     # answer Yes
   ```

## 3. Point the domain at the server

In Dynadot: **My Domains → keepwriti.ng → DNS Settings**, choose **Dynadot DNS**, and add:

| Type | Host | Value |
|---|---|---|
| A | (blank, the domain itself) | the server's IPv4 |
| AAAA | (blank) | the server's IPv6 |

Remove any parking records Dynadot added. Wait until both answer with your addresses (minutes,
sometimes an hour) before step 7, or Caddy can't get the certificate:

```bash
dig +short A keepwriti.ng
dig +short AAAA keepwriti.ng
```

## 4. Install Docker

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
sudo cp env.example .env         # holds WRITE_ON_DOMAIN=keepwriti.ng; nothing secret
```

If the repository is private, give the server read-only access first: on the server,
`ssh-keygen -t ed25519 -f /root/.ssh/write_on_deploy -N ''`, add the `.pub` file's contents on
GitHub under the repository's **Settings → Deploy keys** (read-only), then clone with
`GIT_SSH_COMMAND='ssh -i /root/.ssh/write_on_deploy' git clone git@github.com:amawbsau/write_on.git /opt/write_on`.

## 6. Set the secrets

```bash
sudo sh /opt/write_on/deploy/make-secrets.sh
sudo install -d -m 700 -o 1000 -g 1000 /var/backups/write_on
```

`make-secrets.sh` writes `/etc/write_on/secrets.env` (mode 600, readable only by root) with two
new keys, and never prints them: `WRITE_ON_DRAFT_KEYS`, which seals every draft, and
`WRITE_ON_BACKUP_KEYS`, which seals the backups. They are different keys on purpose: someone
holding a backup and one key still can't read the drafts. It refuses to overwrite an existing
file.

**Now copy the file's contents into your password manager**, as a note named "Write_On keys"
(`sudo cat /etc/write_on/secrets.env`). Without the drafts keys, no backup's drafts can be read,
ever; without the backup keys, no backup can be opened. Never put them in the repository, an
email, a chat or the off-site backup folder. The second command makes the backups folder, owned
by the server's user (uid 1000) in its container.

## 7. First start

```bash
cd /opt/write_on/deploy
sudo docker compose up -d --build
sudo docker compose ps                         # both "running"; the server "healthy"
curl -s https://keepwriti.ng/api/health        # {"status":"ok","version":"…"}
```

The first build takes a few minutes. Caddy gets the certificate on the first request; if `curl`
complains about the certificate, wait a minute and try again (and see "If something breaks").

## 8. Check the drafts are sealed

```bash
sudo docker compose logs server | grep '"listening"'
```

The line must say `"drafts":"sealed"`, and `"origin":"https://keepwriti.ng"`. If it says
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

### Off-site copies

A backup only on the server is lost with the server. Pick one of these (it's your choice, and
either is cheap), then put the matching line in `/etc/write_on/backup.conf`. The backups are
encrypted, so the off-site provider can't read them; the keys stay in your password manager.

**A Hetzner Storage Box** (from about €4 a month for 1 TB), copied with `rsync` over SSH:

1. In Hetzner's console, order a **Storage Box** (BX11). Under its settings, turn on **SSH
   support**, and note its user (`u123456`) and host (`u123456.your-storagebox.de`).
2. On the server, give root an SSH key and install it on the box (it asks for the box's
   password once):

   ```bash
   sudo ssh-keygen -t ed25519 -N '' -f /root/.ssh/id_ed25519
   sudo ssh-copy-id -p 23 -s u123456@u123456.your-storagebox.de
   echo 'OFFSITE="rsync:u123456@u123456.your-storagebox.de:write_on/"' | sudo tee /etc/write_on/backup.conf
   ```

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

**Check now and then** that last night's backup is there: `tail /var/log/write_on-backup.log`.

### Deleted accounts and backups

When someone deletes their account in the app, everything of it goes from the live database at
once: drafts, every version, passkeys, recovery codes and sessions. **It is still in the backups
made before**: the newest 14 on the server age out within two weeks, but the off-site copies keep
it until you delete them. If someone asks for their data to be gone everywhere, delete the
off-site backups older than their deletion (or wait until you prune them), and don't restore a
backup made before it without telling them: a restore brings their account back.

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

**From an off-site copy**, first bring the file back into `/var/backups/write_on`
(`sudo rsync -a -e 'ssh -p 23' u123456@u123456.your-storagebox.de:write_on/<file> /var/backups/write_on/`
or `sudo rclone copy writeon-s3:write-on-backups/write_on/<file> /var/backups/write_on/`), then
`sudo chown 1000:1000 /var/backups/write_on/*.wob`, then restore as above.

**On a new server** (the old one is gone): do steps 2 to 5, then, instead of `make-secrets.sh`,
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
is: back up, pull, rebuild, restart.

```bash
sudo sh /opt/write_on/deploy/backup.sh
cd /opt/write_on && sudo git pull
cd deploy && sudo docker compose up -d --build
curl -s https://keepwriti.ng/api/health        # the new version
sudo docker compose logs server | grep '"listening"' | tail -1
sudo docker image prune -f                     # remove the old image
```

If the new version misbehaves, go back: `sudo git checkout <previous commit>`, `sudo docker
compose up -d --build`, and if its database changes must be undone too, restore the backup you
just made (step 11).

The base images (Node and Caddy) are pinned to a version and a digest in `deploy/Dockerfile` and
`deploy/compose.yaml`, so a rebuild never changes them by surprise. Moving them is a change to
the repository, made and proved like any other (`docker buildx imagetools inspect
node:<version>-bookworm-slim` gives the digest). Ubuntu's own updates arrive by themselves
(step 2).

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

**The backup key:** the same way, `WRITE_ON_BACKUP_KEYS=<new>,<old>`, recreate the server. New
backups use the new key; older ones still open with the old key while it is listed. Remove it
once no backup sealed with it is left anywhere, and keep it in your password manager until then.

## If something breaks

| What you see | What to do |
|---|---|
| The site doesn't load, or a certificate warning | `dig +short A keepwriti.ng` must give the server's address (step 3); the provider's firewall must allow 80 and 443 (step 2); `sudo docker compose logs caddy` says why a certificate failed. Let's Encrypt limits retries, so fix DNS before restarting again and again |
| The server keeps restarting | `sudo docker compose logs server`: "The server's settings need fixing" lists every problem (a missing or malformed key in `secrets.env`, the domain in `.env`) |
| `docker compose` says the secrets file is missing | Step 6, or recreate it from your password manager (step 11, "On a new server") |
| The `listening` line doesn't say `"drafts":"sealed"` | Stop the server and check `secrets.env` (step 8) |
| A draft won't open; the log says a draft "needs key …" | A drafts key was removed too soon: put it back (after the current one) from your password manager and recreate the server |
| Passkey sign-in fails for everyone | The domain in `deploy/.env` must be exactly the one in the browser, with no `www.` |
| You lost your passkey | Sign in with one of your recovery codes, add a new passkey, then remove the lost one in your account settings. If the codes are gone too, `node invite.js --admin` makes a new admin account (the old account's drafts stay with it) |
| The nightly backup failed | `tail -50 /var/log/write_on-backup.log`; run `sudo sh /opt/write_on/deploy/backup.sh` by hand to see the error |
| A restore says the backup was "made by a newer server" | Upgrade first (step 12), then restore |
| A restore says it "could not be opened" | The backup key that sealed it is not in `WRITE_ON_BACKUP_KEYS`: add the old one from your password manager after the current one |
| The disk is full | `df -h`; `sudo docker image prune -f` and `sudo docker builder prune -f` free space; the database and backups are small |
| You think the server was broken into | Take it offline (`sudo docker compose down`), make a new server from step 2 with **new** keys, restore the last good backup (with the old keys), then rotate both keys (step 13) and invite people to add new passkeys |

What is tested before each change merges: the server's own tests restore a backup into a fresh
server and read a draft back (`server/test/backup-restore.test.js`), and CI's "Deploy" job runs
`deploy/smoke.sh`, which builds the image, starts Compose with Caddy, checks health over HTTPS
and the `listening` line, makes the first admin invitation, backs up and restores.
