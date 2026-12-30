# Names kept, containers measured, and a compile that opens its own folder alone

**Status: decided by Claude, 26 December 2026 (stream #23, `server-hardening-2`), within the review the owner asked for the same day; follows ADR 0083 and amends ADR 0006 (its amendment "PDF from LaTeX"), ADR 0024 (a writer's @names) and ADR 0083 (decision 5).** One migration (19): one table of names, nothing else changed.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): published pages are gone, and nothing claims or changes an @name. The names already held stay, and deleting an account still puts them in `reserved_handles`. The rest stands.

## Decisions

1. **A deleted writer's @names, the current one and the old, are no one's again**, theirs included. The database writes them to `reserved_handles` itself as the person's row goes, so no way of deleting misses it. The table holds the name alone, in the alphabet's order: not whose it was, or when. Someone who asks for one is told it is taken, as for any other. The page says so before the account is deleted.
2. **A writer keeps three old @names.** While they have a page (published or gone) or their index is on, each leads readers to them, so none is let go: a fourth new @name is refused (409 `old_names_kept`). Going back to one of their own is always allowed, as often as they like, and makes no new name.
3. **A writer with nothing to read may go on changing**, the oldest name let go, but takes three new @names a week at most (429 `too_many_names`). The names they keep already say when each was left, so this stores nothing new and a restart doesn't forget it.
4. **Nothing had is taken away.** A writer who had more than three old names keeps every one.
5. **A compile opens its own folder and TeX's own files, and nothing else in its container.** Linux's Landlock holds it, from outside TeX, beside the settings TeX already had: not the app's files, `/proc`, `/etc/passwd`, the worker's socket or another compile's folder; nothing in its folder can be run; no TCP, and no signal to a process outside. `server/lib/latex-walls.pl` raises it and becomes pdfTeX. It needs no privilege, so the container still has none, and no new software: Perl and `setpriv` are in the image already.
6. **Without that, no compile runs.** Where the kernel has no Landlock (before Linux 5.13, or with it turned off) the worker answers `pdf_unavailable` and its log says why. Everything else carries on.
7. **The server's container has limits: 3 GB of memory, two CPUs, 256 processes.** They are there to keep a fault from crowding out what else the machine runs, not to ration writing.
8. **Removing a passkey asks for a passkey again**, as adding one does. A writer who has lost that one uses another, or signs in with a recovery code: within five minutes that is enough, and after them they add a passkey first.

## Measured

The server with ADR 0085's backups, in its container, with four writers at once, each request at its largest: 21 MB publishes, 23 MB drafts saved six times over, exports of 183 to 204 MB, and a backup of 670 MB during the rest.

| | Memory of the server's process, at its peak |
|---|---|
| Idle | 90 MB |
| One full-size publish; four at once | 170 MB; 340 MB |
| Four large drafts saved at once | 490 MB |
| One export; four at once | 780 MB; 2.0 GB |

With 1 GB and two CPUs every request still succeeded, as fast, the four exports at 810 MB (Node collects sooner when it has less), and nothing was stopped. So 3 GB is three times what was enough for all of it. There were 19 processes and threads at most.

The article, handout and book exports are the same PDF, byte for byte, with the new walls and without.

## Considered

- *A compile as a user of its own.* The worker would have to be root, or hold the right to change user, which it doesn't now; and such a user still reads whatever anyone may.
- *Compiling without the new wall where the kernel lacks it.* Quieter, but the wall would then be missing just where nobody looks.
- *Three CPUs.* No faster, and Compose won't start a service allowed more CPUs than the machine has.
- *A day for decision 3.* A week holds more, and three names is plenty for someone with nothing published.

## Consequences

- A name claimed by mistake and then deleted with its account is gone for good, unless the owner deletes its row from `reserved_handles`.
- Migration 19 may run twice, so ADR 0085's undo still works under it: a server from before ignores the table, and coming forward again keeps it.
