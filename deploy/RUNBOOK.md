# Running Write_On on your own server

This is the owner's guide to putting the hosted Write_On on the internet at `keepwriti.ng`, and
looking after it. It follows [ADR 0006](../docs/adr/0006-a-hosted-multi-user-write-on.md): one
small server of its own, Docker Compose running **Caddy** (HTTPS) in front of **the Node
server**, which keeps everything in one SQLite file. Nothing here has been bought or deployed
yet; each step says what it costs.

You will need: a computer with a terminal and SSH, a password manager, a card for the server's
bill and the domain's yearly fee, and access to MUAM's Hetzner Storage Box (for the off-site
copies). About an hour.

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
| The server: a Hostinger **KVM 1** (1 vCPU, 4 GB, 50 GB NVMe) | about €5–10 a month, less on a longer term; **check the renewal price**, which is higher than the first term's |
| Off-site copies: a sub-account on MUAM's existing Hetzner Storage Box | nothing extra; the backups count against that box's space (a few MB) |
| (or, instead, an S3-compatible bucket) | a few cents a month; some have a monthly minimum |
| `keepwriti.ng` at Dynadot | a yearly fee; `.ng` names cost more than `.com`, so check first |
| Let's Encrypt, Caddy, Node, SQLite | free |

## 1. Buy the domain at Dynadot

1. Sign in at dynadot.com (make an account if you have none; turn on two-factor sign-in).
2. Search for `keepwriti.ng`, check the yearly price **and the renewal price**, and buy it.
   Turn on auto-renew, so it can't lapse.
3. Leave its DNS on Dynadot's own name servers: you set the records in step 3.

## 2. Create the server

Write_On gets a small server of its own, a Hostinger **KVM 1** named `write-on`. Not MUAM's
KVM 4: its Traefik already holds ports 80 and 443, which Caddy needs here, and keeping the two
apart means either can move or go without touching the other.

1. Make an SSH key on your own computer if you have none: `ssh-keygen -t ed25519`.
2. In Hostinger's **hPanel**, buy a **KVM 1** VPS (1 vCPU, 4 GB): a data centre near you, the
   operating system **Ubuntu 24.04** (the plain one, no control panel), the hostname
   **`write-on`**. Add your SSH public key (`~/.ssh/id_ed25519.pub`) and set a long root
   password; keep it in your password manager.
3. In hPanel, **VPS → Security → Firewall**: make a firewall for `write-on` that accepts
   inbound TCP 22 (SSH), TCP 80, TCP 443 and UDP 443 (HTTP/3), and drops the rest. Activate it
   for the server. (Use hPanel's firewall rather than `ufw`: Docker's ports pass around `ufw`.)
4. Note the server's IPv4 address, and its IPv6 address if the VPS overview shows one. Log in
   once as root: `ssh root@<IPv4>`.
5. Keep it patched, and restart it when an update needs it:

   ```bash
   apt-get update && apt-get -y upgrade
   apt-get install -y unattended-upgrades git rsync openssl
   dpkg-reconfigure -plow unattended-upgrades     # answer Yes
   ```

6. Make the `deploy` user, who can use `sudo`, and give it your SSH key:

   ```bash
   adduser deploy                                 # choose a password; sudo asks for it
   usermod -aG sudo deploy
   install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
   install -m 600 -o deploy -g deploy /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
   ```

7. **Keep the root session open**, and in a second terminal check `deploy` can log in and use
   `sudo`: `ssh deploy@<IPv4>`, then `sudo true` (it asks for deploy's password). Go on only
   when that works.
8. Turn off root log-in and password log-in. The file's name starts `00-` so it is read before
   any other in that folder (sshd keeps the first value it reads, and Ubuntu's images can bring
   a later file that turns passwords back on):

   ```bash
   printf 'PermitRootLogin no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n' > /etc/ssh/sshd_config.d/00-write-on.conf
   sshd -t && systemctl reload ssh
   sshd -T | grep -E '^(permitrootlogin|passwordauthentication) '   # "no" and "no"
   ```

   Check once more from the second terminal that `ssh deploy@<IPv4>` still works, and that
   `ssh root@<IPv4>` is refused. Then close the root session. From here on, log in as
   `deploy`; lines starting with `sudo` run as root. (If you ever shut yourself out, hPanel's
   **Browser terminal** still lets you in.)

## 3. Point the domain at the server

In Dynadot: **My Domains → keepwriti.ng → DNS Settings**, choose **Dynadot DNS**, and add:

| Type | Host | Value |
|---|---|---|
| A | (blank, the domain itself) | the server's IPv4 |
| AAAA | (blank) | the server's IPv6, if it has one |

Remove any parking records Dynadot added. Wait until both answer with your addresses (minutes,
sometimes an hour) before step 7, or Caddy can't get the certificate:

```bash
dig +short A keepwriti.ng
dig +short AAAA keepwriti.ng                   # only if you added an AAAA record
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
| The site doesn't load, or a certificate warning | `dig +short A keepwriti.ng` must give the server's address (step 3); hPanel's firewall must accept TCP 80 and 443 and UDP 443 (step 2); `sudo docker compose logs caddy` says why a certificate failed. Let's Encrypt limits retries, so fix DNS before restarting again and again |
| The server keeps restarting | `sudo docker compose logs server`: "The server's settings need fixing" lists every problem (a missing or malformed key in `secrets.env`, the domain in `.env`) |
| `docker compose` says the secrets file is missing | Step 6, or recreate it from your password manager (step 11, "On a new server") |
| The `listening` line doesn't say `"drafts":"sealed"` | Stop the server and check `secrets.env` (step 8) |
| A draft won't open; the log says a draft "needs key …" | A drafts key was removed too soon: put it back (after the current one) from your password manager and recreate the server |
| Passkey sign-in fails for everyone | The domain in `deploy/.env` must be exactly the one in the browser, with no `www.` |
| You lost your passkey | Sign in with one of your recovery codes, add a new passkey, then remove the lost one in your account settings. If the codes are gone too, `node invite.js --admin` makes a new admin account (the old account's drafts stay with it) |
| You can't log in over SSH | Log in as `deploy`, not root (step 2). If that fails too, use hPanel's **Browser terminal**, fix `/etc/ssh/sshd_config.d/00-write-on.conf` or `/home/deploy/.ssh/authorized_keys`, then `sshd -t && systemctl reload ssh` |
| The off-site copy fails: "Permission denied" or a password prompt | `sudo ssh <main>.your-storagebox.de ls` shows why. Check the `Host` entry in `/root/.ssh/config`, that the sub-account has SSH support and External reachability on, and install the key again with `ssh-copy-id -s` (step 10) |
| The off-site copy fails: "Host key verification failed" or "REMOTE HOST IDENTIFICATION HAS CHANGED" | Don't accept it blindly: compare the fingerprint with Hetzner's published ED25519 one (step 10). Only if they match, `sudo ssh-keygen -R '[<main>.your-storagebox.de]:23'` and connect again |
| The nightly backup failed | `tail -50 /var/log/write_on-backup.log`; run `sudo sh /opt/write_on/deploy/backup.sh` by hand to see the error |
| A restore says the backup was "made by a newer server" | Upgrade first (step 12), then restore |
| A restore says it "could not be opened" | The backup key that sealed it is not in `WRITE_ON_BACKUP_KEYS`: add the old one from your password manager after the current one |
| The disk is full | `df -h`; `sudo docker image prune -f` and `sudo docker builder prune -f` free space; the database and backups are small |
| You think the server was broken into | Take it offline (`sudo docker compose down`), make a new server from step 2 with **new** keys, restore the last good backup (with the old keys), then rotate both keys (step 13) and invite people to add new passkeys |

What is tested before each change merges: the server's own tests restore a backup into a fresh
server and read a draft back (`server/test/backup-restore.test.js`), and CI's "Deploy" job runs
`deploy/smoke.sh`, which builds the image, starts Compose with Caddy, checks health over HTTPS
and the `listening` line, makes the first admin invitation, backs up and restores.
