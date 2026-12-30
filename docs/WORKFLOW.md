# How development runs

drafti.ng is built by Claude sessions that the owner starts and steers, through the owner's
orchestrating session. This page says how the work is divided, where its status lives and how
sessions ask the owner for decisions. It follows MUAM's `docs/WORKFLOW.md`, adapted
([ADR 0005](adr/0005-slices-on-streams-and-merging-as-muam-does.md), which amends
[ADR 0001](adr/0001-adopt-muam-quality-gates.md)). The short form of each rule is in `CLAUDE.md`.

## Terms

- **Stream:** one line of work with a goal, such as the UI slices or the writing help. Each has
  one GitHub issue labelled `stream`.
- **Slice:** one pull request that one session finishes and proves. It belongs to one stream.

The streams today: [UI slices (#21)](https://github.com/amawbsau/write_on/issues/21),
[Writing help (#22)](https://github.com/amawbsau/write_on/issues/22) and
[Web app (#23)](https://github.com/amawbsau/write_on/issues/23).

## A slice

A slice is about 400 changed lines outside tests (about 1,200 at the two-week rate, below). It
starts from `main` and doesn't stack on another open pull request. Its session ends when it hands
the pull request on; the orchestrating session merges it and updates the stream's issue.

If it turns out bigger, the session stops at a working point, lands that, and writes the
remainder into the stream's issue as the next slice.

It is written test-first: a test that fails for the right reason, then the code that makes it
pass. A bug fix starts with a test that reproduces the bug.

Each slice is one of two kinds, shown by a label on its pull request:

| Label | What it covers |
|---|---|
| `slice:routine` | The tests, gates and proof fully define "done": a fix, a journey, a module brought within the gates, a control on an existing pattern, documentation. |
| `slice:design` | An ADR, a new place or behaviour, a new module's interface, a change to what is stored or sent. |

A routine slice that fails its checks twice stops and asks the owner for a design session.

## The two-week rate (to 24 December 2026)

The owner's decision of 12 December 2026 (ADR 0005), as in MUAM: one session may build a whole
feature in one pull request, up to about 1,200 changed lines outside tests. Nothing else
changes: every gate, the journeys and the proof stay on each pull request. On Thursday
24 December the limit goes back to about 400, unless the owner has extended it; the
orchestrating session asks the owner on or after Tuesday 22 December. Ending it is one pull
request that removes the dated notes here and in `CLAUDE.md` and marks ADR 0005's decision 3
expired.

## A stream's issue

The issue is the hand-off between sessions. It has:

1. **Goal:** what the stream delivers and how to tell it's done.
2. **Paths:** the files and directories it works in, which the clash check uses.
3. **Done so far:** the merged pull requests, one line each.
4. **Next slice:** written so that a fresh session can start from it alone: what to build,
   which files it touches, its kind, and anything learnt that isn't in the repository.
5. **Owner decisions:** what the owner has decided for the stream, with the date. These count as
   answered: sessions follow them without asking again.
6. **Open questions for the owner.**

A stream that isn't being worked on costs nothing: no session watches it.

## Starting and finishing a session

The owner's orchestrating session starts each slice session from a stream's issue, with the
issue's link in the prompt. Slice sessions don't start other sessions.

Before it writes code, the session:

1. Reads the stream's issue.
2. Lists the open pull requests. If one changes files this slice will change, it stops and says
   which.

Several sessions may run at once when their slices pass this check.

A session ends when it hands its pull request on
([ADR 0018](adr/0018-prove-merged-with-main-and-end-at-the-handover.md), after MUAM's ADR 0093).
With the code done and `npm run prove` passing, it:

1. writes the handover in the pull request's description (below);
2. marks the pull request ready;
3. sends the orchestrating session one message, "<slice> ready: <url>";
4. stops watching the pull request (`unsubscribe_pr_activity`) and ends its turn.

It doesn't wait for CI, and it doesn't update the stream's issue. The orchestrating session
merges when Checks, Proof and `land` pass ("Merging"), copies the handover's Done and Next slice
into the stream's issue, and relays any CI failure back to the session, which wakes, fixes it,
proves again and hands on again. A session that has asked the owner (`needs-owner`) stays
subscribed until the answer comes, and hands on afterwards.

### The handover

The description has a `## Handover` section with four parts, as level-3 headings, none empty:

```markdown
## Handover

### Done
<what this pull request did, one line or a few>

### What a user can now do
<in a user's words; "Nothing new on the page" for a slice that changes only the workflow>

### Next slice
<written so that a fresh session can start from it alone: what to build, which files, its kind,
and anything learnt that isn't in the repository>

### Open questions
<for the owner, or "None.">
```

It names its stream issue ("stream #N", "stream (#N)" or "Stream: #N", in the title or the
description). The `land` commit status (`.github/workflows/land.yml`, `scripts/land.js`) checks
both: *pending* while a draft or labelled `needs-owner`, *failure* if the handover is missing or
incomplete or no stream is named, *success* otherwise. It is advice to the orchestrator, not a
merge gate, and it runs `main`'s copy of its script.

## Asking the owner

A session acts on its own recommendation when the decision is easy to undo. It records the
choice in the pull request and carries on.

It waits for the owner only for:

- anything hard to reverse (the working `.md` format, storage keys, the file names people keep);
- a change to what the app stores, or sends over the network, or to whom;
- a new dependency the app ships (the page and the Electron app ship none but the drawing bundle,
  [ADR 0044](adr/0044-drawings-excalidraw-as-a-bundle-beside-the-page.md));
- a looser gate or floor, or a test deleted or skipped;
- spending money.

To ask, it comments on its pull request in this form, adds the `needs-owner` label, and ends its
turn:

```markdown
**Needs owner:** <the question, in one line>

- **A:** <option>
- **B:** <option>

**Recommended:** A, because <reason>.
**Without an answer:** <the session waits | the session takes A>
```

A decision already recorded under "Owner decisions" in a stream's issue is answered: the session
follows it and doesn't ask again. Only a new decision is asked.

The owner replies on the pull request. The reply wakes the session, which removes the label. A
question that isn't about the session's slice goes once onto the stream's issue it concerns, as
an open question; a session that finds it already there adds nothing.

## Checks before pushing

Run the checks that touch what changed before pushing, and push only what has passed. Commit as
often as you like; push in batches (a milestone, the end of a block of work).

```bash
npm ci                          # once (the cloud session's start hook does it); also installs server/'s
                                # dependencies from its own lockfile (scripts/server-deps.js, ADR 0006)
npm run check                   # lint, coverage (with the jsdom journeys), gates, legacy floors,
                                # the smoke set on the built page
npm run test:browser            # after changing storage, layout, focus or menus
npm run test:electron           # after changing electron/
npm run test:package            # after changing a build script
npm run gates:table             # the per-function table for the pull request body
```

After changing anything under `src/`: `npm run build:html` and commit `write_on.html` with it.
After changing `drawing-src/`, `scripts/build-drawing.js` or a pinned version of Excalidraw, React
or esbuild: `npm run build:drawing` and commit `drawing/` with it (ADR 0044).

## The proof

The proof is the merge gate. It runs every check, the slow ones included, on a clean checkout,
and writes a block that names the tree it proved:

```bash
git commit ...                  # the proof refuses uncommitted changes
npm run prove -- --body pr.md   # writes the block into pr.md; paste it into the pull request
```

`npm run prove` proves the head **merged with `main`** (`--merge-main`,
[ADR 0018](adr/0018-prove-merged-with-main-and-end-at-the-handover.md)): it merges `origin/main`
into a throw-away worktree of the head and runs every step there, leaving the branch untouched.
The block names the head's tree and adds `merged-main` and `merged-tree`. A head that already
contains `main` gets an ordinary proof. A conflict is one failed `merge-main` row naming the
files: merge `main`, resolve, commit and prove again.

The Proof workflow (`.github/workflows/proof.yml`) fails while the block is missing, names
another tree, or shows a required step failed or skipped. A new commit makes it stale: prove
again. A later `main` doesn't: a merged proof holds while the `main` commit it merged is on the
base branch, which it always is once there. Only `visual` may be skipped (`--skip visual`): it needs Chromium's spelling dictionary.
The `electron` and `package` steps belong to the desktop app. They are run, and required, while the
tree being proved has `electron/` or the `electron` dependency; a tree with neither is proved
without them. The script reads this from the commit, not from the description. A branch that still
has the desktop app after `main` removed it merges `main` first.
Each check runs once: the jsdom journeys run in the `coverage` step, on the source files, and the
`dom` step is the smoke set on the built page ([ADR 0007](adr/0007-run-each-check-once.md)). So
a slice runs `npm run prove` alone at the end, not `npm run check` and the suites before it.
The workflow runs `main`'s copy of `scripts/prove.js`, so a pull request can't change the check
that judges it.

## CI

`.github/workflows/checks.yml` runs on `main` and once per pull request head (opened,
synchronize, reopened; not again on `ready_for_review`, so marking a pull request ready doesn't
wait on a second run of the same tree), in two jobs that don't wait on each other:

- `checks` (10 minutes at most): the server's dependencies and their audit, lint, coverage, gates,
  legacy floors, the smoke set on the build. The tests under coverage run before it in three
  `coverage` jobs side by side (15 minutes at most), a third of the files each; `checks` merges what
  they recorded ([QUALITY.md](QUALITY.md), "Coverage in parts"). It always runs, and fails at its first
  step unless every part passed: GitHub counts a skipped check as a passed one;
- `journeys` (20 minutes at most): the Chromium and Electron journeys.

A third job, `deploy`, builds and runs the hosted app's deploy (`deploy/smoke.sh`). The Windows
package and the visual suite run only in the proof. A workflow of its own, `windows.yml`, runs the
packaged app and the browser launcher on Windows when a file they are made from changes; it isn't
a required check ([RELEASING.md](RELEASING.md)). `release.yml` publishes the Windows app; only the
owner starts it. If CI fails, reproduce it locally, fix it,
push the fix once. Re-run a job only after an infrastructure failure, and only once.

Open pull requests as drafts; a session has one. Never wait on a timed check-in. Once it has
handed on, a session isn't subscribed to its pull request: the orchestrating session relays a CI
failure to it.

## Merging

The owner's orchestrating session merges every pull request whose Checks, Proof and `land` pass
on its head, after reviewing the diff (ADR 0005, ADR 0018). Checks passes only when its jobs do:
`checks` and `journeys` must both be green on the head, with Proof. `land` is advice that the pull request
was handed on, not a gate. It then copies the handover's Done and Next slice into the stream's
issue. Slice sessions don't merge, and the owner doesn't
approve pull requests. The description says what the pull request contains and what was tested,
real files and real devices included.

The merging session reads these protected areas line by line before merging:

- `electron/main.js`, `electron/preload.js` and `electron/navigation.js`: what the window and
  the page's bridge may reach ([ADR 0003](adr/0003-electron-window-shows-only-the-app.md));
- `.github/workflows/`: what checks the pull requests;
- `tools/crap.mjs` and `tools/quality-baseline.json`: the gates and the floors;
- `.claude/`: the sessions' own settings and hooks.

Never push directly to `main`. One feature per pull request.

## Revisions made outside the repository

drafti.ng has been revised by editing a built `write_on.html` (rev_04 was). Bring such a copy
back with `node scripts/import-build.js <copy> --write`, then rebuild and run the checks
([ADR 0004](adr/0004-src-is-the-source.md)). A copy built from older sources than `src/` must
be imported onto the commit it was built from and merged; the script says how.
