# Working in drafti.ng (for agents other than Claude)

The project's rules are in [`CLAUDE.md`](CLAUDE.md). Read it first and follow it: it applies to
every agent, whatever its name. How work is divided into slices, the checks and the proof are in
[`docs/WORKFLOW.md`](docs/WORKFLOW.md); the gates in [`docs/QUALITY.md`](docs/QUALITY.md).

## Review guidelines

Most requests to you are reviews of a pull request that a Claude session wrote and proved. The
review is a second opinion from a model that did not write the code. The session answers each
finding on its thread, so make each one a claim it can check.

- **Read first:** the pull request's description and any file it adds under `docs/adr/`.
- **Look for, in this order:**
  1. Lost or corrupted writing: anything that can drop, overwrite or garble a draft, an
     alternative, a ghost or an Overflow card (storage, the working `.md` format, import, export).
  2. Credentials or drafts leaving the machine where they shouldn't: a key persisted or logged,
     Overflow or ghosted text sent to an AI provider, anything the page sends to an
     address the writer didn't choose.
  3. A behaviour change the description doesn't announce.
  4. Bugs, and cases the tests don't cover. Follow the code with a realistic input, not only the
     tests' fixtures: a long draft with images (near the browser's storage quota), a phone-sized
     window, a keyboard-only user, a Windows path. A guard that turns every realistic case into
     "unavailable", or a branch no real input reaches, is a finding.
  5. CI and build scripts: failures swallowed so a job goes green, files shipped that shouldn't
     be, waits without a timeout.
- **Priority:** report P0 and P1 findings only. Treat 1 and 2 as P1 at least.
- **Leave out** style, naming and formatting: the linter and gates hold those.
- **Say how sure you are.** Mark each finding as certain, likely or a question. If you find
  nothing, say so in one line.

A review is advice. You do not approve, merge, push to another agent's branch or change labels.

## Writing code

Only when the owner asks you to.

- One draft pull request from `main`, in one stream (a GitHub issue labelled `stream`: read it
  first), labelled `slice:routine` or `slice:design`.
- List the open pull requests first. If one changes files yours will change, stop and say which.
- Run the checks in `CLAUDE.md` that your environment can run, and say in the description which
  you ran and which you could not.
- The Proof check is the merge gate. If you cannot run `npm run prove`, leave the pull request
  as a draft and say so.
- Never push to `main`. Never skip, disable or delete a test to get a green check.
