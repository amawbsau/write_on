# Prove the head merged with main; a session ends when it hands its pull request on

**Status: accepted, 15 December 2026.** The owner's decision is recorded in issue #55 ("Faster checks, same gates", "Owner decisions", 15 December 2026: adopt MUAM's ADRs 0092 and 0093, not 0094 or 0095); slice Q2 brings it. It amends ADR 0005 (how a session finishes) and keeps ADR 0007.

## Context

Two things cost a slice time and tokens after its code was written:

- **A later `main` made a proof stale in practice.** The proof (`scripts/prove.js`) proved the head as it was. When `main` moved, a branch that predated a fix on `main` failed, or the orchestrator asked the session to merge `main`, push and prove again: a second run of every suite (about 5 minutes) and a wake-up of the session.
- **A session waited for CI and for its merge.** It stayed subscribed to its pull request until Checks and Proof passed, marked it ready, waited for the orchestrator to merge, then updated the stream's issue. Each check that finished woke it, green or not. MUAM measured these "still waiting" wake-ups at 26–45 % of a slice's cost (its ADR 0093).

MUAM's ADR 0092 (the runner proves the head merged with `main`, bound to the head) and ADR 0093 (a session ends when it hands its pull request on; a `land` status) answer both. Write_On has no proof runner, no ruleset and no auto-merge, so it takes the ideas and leaves out MUAM's runner-specific parts.

## Decisions

1. **`npm run prove` proves the head merged with `main`** (`node scripts/prove.js --merge-main`). Before choosing steps it records the head's commit and tree, fetches `origin/main`, adds a detached `git worktree` of the head under a temp directory (the branch and working tree are untouched), merges `origin/main` there with `--no-ff` and a fixed identity, and runs every step in that worktree. The worktree borrows the checkout's `node_modules` (and `server/node_modules`) unless `main` changed a lockfile, when it runs `npm ci` there. It is removed afterwards.
   - If the head already contains `origin/main`, nothing is merged: an ordinary proof, with no new lines.
   - A conflict aborts the merge; the proof has one failed row, `merge-main`, and a `conflicts:` line naming the files. Nothing else runs. The session merges `main`, resolves, commits and proves again.
   - Plain `node scripts/prove.js` still proves the head alone.
2. **The proof stays bound to the head.** `tree:` and `commit:` are the head's, so a new commit on the branch still makes the proof stale. A merged proof adds `merged-main: <sha>` (the `main` commit merged in) and `merged-tree: <sha>` (the tree the steps ran on). The step names are unchanged.
3. **A later `main` no longer makes a proof stale.** The Proof check (`--verify-event`, `main`'s copy of the script) accepts a merged proof while its `merged-main` commit is an ancestor of the pull request's base branch (the fetched `origin/<base>`, or the event's base commit). `main` is never rewritten, so once that commit is on `main` it stays there. A commit it can't find is not on the base: prove again. `proof.yml` checks the pull request out with full history so the ancestry can be seen. Old-format blocks verify as before, and the old verifier accepts new blocks (it reads the first `tree:` line, the head's, and the same step rows), so no step was renamed and the change lands on its own pull request.
4. **A session ends when it hands its pull request on.** With the code done and `npm run prove` passing, it writes a `## Handover` section in the description with four level-3 parts, `### Done`, `### What a user can now do`, `### Next slice` (written for a fresh session) and `### Open questions`; marks the pull request ready; sends the orchestrator one message, "<slice> ready: <url>"; stops watching the pull request (`unsubscribe_pr_activity`) and ends its turn. It no longer waits for CI or updates its stream's issue.
5. **A commit status, `land`, says whether it was handed on** (`scripts/land.js`, `.github/workflows/land.yml`): *pending* while a draft or labelled `needs-owner`; *failure* if the handover is missing or a part is missing or empty, or the pull request names no stream issue ("stream #N", "stream (#N)", "Stream: #N"); *success* otherwise. It is **advice to the orchestrator, not a merge gate**. It runs on `pull_request` with the default branch's copy of the script (the pull request's own copy only until `main` has one), as `proof.yml` does, reads nothing but the event, and has `contents: read` (to check out `main`'s script), `pull-requests: read` and `statuses: write`. Its job is named `judge`, so a cancelled run never shows as `land`.
6. **The orchestrator merges** when Checks, Proof and `land` pass on the head, after reviewing the diff (unchanged: no auto-merge). It copies the handover's Done and Next slice into the stream's issue, and relays any CI failure to the session, which wakes, fixes, proves and hands on again.

## Left out

- **Auto-merge and a `main` ruleset** (ADR 0093 decisions 3 and 4): the owner's rule is that the orchestrator reviews and merges every pull request.
- **The handover posted by a workflow** (ADR 0093 decision 5) and the `needs-session` label and comment (decision 6): the orchestrator copies the handover and relays failures.
- **The merge queue** (MUAM ADR 0094) and **the sweep script** (MUAM ADR 0095): not now.
- **A runner and its queue** (ADR 0092's `prove.yml`): Write_On's proof runs in the session.

## Consequences

- A fix on `main` reaches a proof made after it lands without a commit on the branch; a pull request proved once stays proved while `main` moves.
- The proof now tests code no commit on the branch holds. A fault only the merge shows fails the proof, where before it showed after merging. That is stricter, not looser. The merge commit is never pushed.
- A session's cost stops at the hand-on unless something fails. A failure waits for the orchestrator to relay it.
- Until this pull request merges, `land` runs with the pull request's own copy of the script; this pull request still follows the old ending.

## Reversing it

Take `--merge-main` out of `npm run prove`: proofs made since keep their `merged-main` line and stay valid by decision 3; new ones are of the head alone. Remove the verifier's rule only once no open pull request has a merged proof. Delete `land.yml` and `scripts/land.js` and restore the old ending in `CLAUDE.md` and `docs/WORKFLOW.md` to go back to sessions waiting for CI.
