# The name is drafti.ng

**Status: the name decided by the owner, 29 December 2026 ("drafti.ng", narrowed the same day: names in code stay, decision 5); how it is written and the order of the work decided by Claude the same day (stream #416). Nothing new is stored, and the working `.md` is unchanged. What is sent changes only in words: the app's name inside the prompts it sends an AI provider, and the credit on a published page.**

## Context

The hosted app lives at https://drafti.ng. The app called itself Write_On in everything a person reads, and the same name, in nine spellings, names what devices, accounts and the server already hold: storage keys (`writeon_settings_v1`), a cookie (`__Host-write_on`), backup files, the desktop app's folder, about fifty `WRITE_ON_*` environment variables. A sweep on 29 December counted them (stream #416).

Changing the words is easy to undo. Changing a stored name is not: a page that looks for `drafting_docs_v1` finds no drafts.

## Decisions

1. **The app's name is drafti.ng.** It is written lower case with its dot, wherever it stands: at the start of a sentence, in a title, in a heading ("About drafti.ng", "drafti.ng is a writing app"). Never "Drafti.ng", "Drafting" or "drafti ng". Its possessive is "drafti.ng’s". It is the same word as the address, so a sentence about the address says "https://drafti.ng" or "at drafti.ng", and neither is a second name.
2. **Where a dot can't stand in a name a person sees** (a file offered for download), a new name would use `drafting-…`. No existing name is changed to it by this decision (4).
3. **The words a person reads change first, with no migration**: the page, the tour and the Welcome draft, About, the tab's and the window's titles, messages, recovery-code sheets, the published pages' credit, the app's name in AI prompts, then the READMEs and the words that builds and scripts write. `tests/name.test.js` holds the page, the desktop app and the server to it.
4. **Not changed here: every name a device, an account or a server already holds**, and the names of files people keep. Each is the owner's decision, asked on stream #416, because a rename without a migration loses or orphans data: the storage keys and IndexedDB names, the cookie and the `X-Write-On` header, the backup and export formats and their file names, the names offered for downloads, the desktop app's `productName` (its user-data folder, `Write_On.exe`, the release's zip), the iPad app's installed name and cache, the passkey relying-party name, the server's database file, folders, containers and `WRITE_ON_*` variables, and the repository's name.
5. **Names in code stay** (the owner, 29 December 2026: "Naming that is in code can stay. Naming that is in documentation etc should be changed."): the `wo-` and `--wo-` prefixes, the `WriteOn…` globals, file names such as `write_on.html`, environment variables, test names and comments in code. The README, the guides and the runbook say drafti.ng.
6. **Past records keep the old name**: accepted ADRs, dated reviews and briefs, and release notes say what was true when they were written.
7. **The spellchecker knows the name** (`drafti` in `src/spellcheck.js`), so the Welcome draft and the tour are not marked.

## Amended, 29 December 2026: the owner's answers on the stored names

The owner answered the questions of decision 4 on stream #416: "Follow the advice, and leave the exe and iPad".

8. **New downloads are named `drafting-…`**: `drafting-draft.md` for a draft whose title leaves no name, `drafting-drafts-<day>.zip`, `drafting-recovery-codes-…txt`, `drafting-damaged-…txt`, the account export `drafting-export-<day>.json`, and `drafting-image.<ext>` for a picture sent to Ghost. Nothing reads these names back: a backup named `write-on-drafts-…zip` restores as before, and the export's `"format":"write_on-export"` inside is unchanged.
9. **A new passkey's site name is drafti.ng.** Passkeys already made keep working, since they are tied to the address, and keep their old label where a password manager shows one.
10. **`drafti` and `drafting` are @names nobody can claim**, beside `write-on` and `writeon`.
11. **Kept**: the browser's stored names, the cookie and the `X-Write-On` header, the backup format and its files' names, the server's paths and variables, and the repository's name. **Left as they are**: the desktop app's exe and the iPad app's labels, which the cut (stream #420) removes.

## Considered

- *"Drafti.ng" at the start of a sentence.* The owner wrote it lower case, and one form is easier to keep the same everywhere than two.
- *Renaming the stored names now, reading the old ones as a fallback.* It can be done for the storage keys, but a browser that opens an older copy of the page afterwards would find nothing, and each kind of name needs its own migration. Not without the owner.
- *Renaming the names in code as well.* About 21,000 places, none of them seen; the owner decided they stay.

## Consequences

- A person sees drafti.ng in the app while a few names on their disk still say Write_On: the desktop app's file and folder, the files it offers to save, the iPad app's name on the Home Screen.
- The desktop app's own spellchecker (Chromium's) doesn't know the word; a person who wants it unmarked adds it to their dictionary.
- A published page says "Published with drafti.ng." once it is published again or the server is updated, since the server writes the credit.
