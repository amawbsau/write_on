# Backups of any size, pictures kept once per draft, and limits for each writer

**Status: decided by Claude, 26 December 2026 (stream #23, `backups-that-grow`), for the owner's review of the hosted app; amends ADR 0006, decisions 5 and 6.** The database gains two tables (one migration) and backups a second format. Nothing the page sends or is sent changes shape.

## Context

Measured on `main`, one draft of each kind saved 900 times (five days of an hour's writing, a save every 20 seconds or so) as it grows to 1,500 words:

| The draft holds | Before, per save | Before, 900 saves | Now, 900 saves |
|---|---|---|---|
| Words alone | 8.6 KB | 7.5 MB | 7.6 MB |
| Three screenshots of 250 KB | 810 KB | 712 MB | 9.1 MB |
| Two screenshots and a 3 MB photo | 3.4 MB | 3.0 GB | 12.7 MB |

A year of that, 50 drafts of which 15 have screenshots and 10 a photo too, was about **41 GB** a writer and is now about **0.45 GB**. (A model, not a measurement of anyone's writing.) A backup read the whole database into memory, which Node refuses above 2 GiB; and a backup that failed said so only in a log.

## Decisions

1. **A backup is a stream of sealed pieces** (`server/lib/backup.js`, format 2): 1 MiB each, AES-256-GCM as before. A random salt and the backup key make a key for the one file (HKDF-SHA-256), with the header, key id included, bound in. Each piece's nonce is its number and whether it is the last, so a file cut short, changed, added to or out of order is refused. Format 1 is still read, as a stream, its one tag checked before anything is used.
2. **A backup has its name only when it is good:** the copy is checked as a database, sealed, read back whole and only then named; older ones go after that. Plain copies stay beside the database, not in the temporary folder, which is memory in the container.
3. **A late backup is noticed.** `GET /api/health/backup` is 200 while a good backup is under 26 hours old, else 503, for the monitor the owner already has. Anyone may ask, so it doesn't say when, how large or how many: `deploy.sh status`, on the server, does. `/api/health` is unchanged, so a late backup never makes the site look down. `status` and `upgrade` also say when the last off-site copy finished.
4. **A large picture is stored once per draft** (`server/lib/pictures.js`), sealed under the drafts keys and bound to its writer and draft. The versions that show it name it; the database deletes it with the last that does. The cut is made in the version's JSON as text, not in its values, so joining gives back the same bytes whatever a draft holds. A picture is found again by a keyed hash, so the database alone can't tell whether a draft holds a known picture. Pictures aren't shared between drafts or writers.
5. **The migration only adds.** Versions stored before stay as they are and read as before, so an upgrade is as quick as ever. `server/pictures.js --pack` rewrites them when the owner chooses.
6. **It can be undone.** `server/pictures.js --undo` makes every version whole and the schema the one before, and `deploy.sh rollback` runs it before going back to a server that needs it. It refuses, changing nothing, if the disk hasn't room or a later migration has run: the next migration's author extends it or says that it has ended. The backup made before the upgrade is the second way back.
7. **Limits for each writer, as settings:** 240 saves a minute (typing without a stop makes at most 20; a large library's first sync needs a burst) and 5120 MB of drafts, history and pictures (about ten of the years above). A save past either is refused whole, with 429 `too_many_requests` or 507 `storage_full`, and nothing is ever deleted to make room. The page already keeps such a draft on the device, says it wasn't saved to the server, and tries again.

## Proof

- A database of 2.35 GB made by `main`'s own code, in a memory cgroup of 256 MB: backed up in 9.7 s, checked in 5.0 s, restored in 4.8 s, 83 MB at the peak, every row back. `main` refuses it. Packed in 13.8 s, after which a backup is 4.7 MB; undone in 15.0 s, with every version's text the same, opened by `main`'s code.
- `server/test/pictures.test.js` does the same both ways on a database with the schema before with a draft of every kind, and compares the schema too; `server/test/backup.test.js` runs the three programs on 320 MB and holds their memory under 200 MB.

## Considered

- *Fewer versions kept* (one an hour after a week, say): changes what a writer can wind back to. The owner's to decide; words alone don't need it.
- *Pictures shared between a writer's drafts*: little more saved, and deleting one draft would no longer delete all of it.
- *Rewriting old versions in the migration*: an upgrade would wait on it, and a rollback would always need the undo.
- *The time of the last backup at the public address*: tells a stranger when the server is busy and whether a night was missed, by how much.

## Consequences

- A server from before this can't read versions or backups made by this one (decision 6; `deploy/RUNBOOK.md`, "Pictures kept once").
- The ceiling counts drafts, history and pictures, not published pages, whose limits are their own.
