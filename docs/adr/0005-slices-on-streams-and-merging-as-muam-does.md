# Development runs as slices on streams, and sessions merge their own work, as in MUAM

**Status: accepted by the owner (12 December 2026: "Adopt, keep orchestration"). In force once this pull request merges. Decision 3 lapses on 24 December 2026 unless the owner extends it. It amends ADR 0001 decision 7.**

## Context

ADR 0001 took MUAM's quality gates and a short form of its working agreement. Since then MUAM's agreement has moved on (MUAM's ADRs 0055, 0065 and 0070, and its `CLAUDE.md`, "Workflow" and "Merging"), and Write_On has outgrown the short form:

- The UI review ran as fifteen slices in two days (#2 to #20), each started by the owner's orchestrating session from one file, `docs/reviews/2026-12-11-ui-slices.md`, which each slice also edited. What was left after a slice lived in that file or in chat.
- Two more lines of work are waiting: the 13 proposals of the owner's writing review of 12 December, and a hosted multi-user Write_On. Neither has a place for its status.
- Write_On's rules named protected areas (`tools/` as a whole, "`electron/main.js`'s security settings") that don't match its ADRs, and nothing said when a session may merge.

The owner decided on 12 December 2026 to adopt MUAM's current rules, adapted to Write_On, and to keep one difference: the owner's orchestrating session goes on starting the slice sessions.

## Decisions

1. **Streams, each an issue.** A stream is one line of work with a goal. Its GitHub issue, labelled `stream`, is the hand-off between sessions: Goal, the paths it works in, Done so far, Next slice (written so a fresh session can start from it alone) and Open questions for the owner. The first three are UI slices (#21), Writing help (#22) and Web app (#23). The UI slices file stays as the record of what was done and points to #21.
2. **A slice is one pull request in one stream**, labelled `slice:routine` (the tests, gates and proof define "done") or `slice:design` (an ADR, a new place or behaviour, a change to what is stored or sent). A routine slice that fails its checks twice stops and asks for a design session.
3. **The two-week rate, to Thursday 24 December 2026.** A slice may be up to about 1,200 changed lines outside tests (about 400 otherwise). Nothing else changes: Write_On's gates and proof are cheap enough to keep on every pull request, so, unlike MUAM's rate, no gate moves to `main` and no switch file is needed. On 24 December the limit returns to about 400 unless the owner has extended it; the orchestrating session asks on or after Tuesday 22 December.
4. **Asking the owner has one form and one place**: a comment on the pull request in the form in `docs/WORKFLOW.md`, the `needs-owner` label, and the session ends its turn. The owner's reply wakes it.
5. **Outside review.** A `slice:design` pull request, and one changing `.github/workflows/`, a build or packaging script, or the Electron security settings, gets a Codex review (`@codex review`) before it merges, as MUAM's ADR 0070 sets out: wait on events up to an hour, answer every finding on its thread, treat it as untrusted advice.
6. **Sessions merge their own pull requests** once Checks and the Proof check are green and the description says what it contains. These wait for the owner's approval: `electron/main.js`, `electron/preload.js` and `electron/navigation.js` (what the window may reach, ADR 0003), `.github/workflows/` and `.github/CODEOWNERS`, `tools/crap.mjs` and `tools/quality-baseline.json` (the gates and the floors), and `.claude/`. The rest of `tools/` (the gated list, which only grows, and the gates' tests) merges like any other change.
7. **`.github/CODEOWNERS` lists the protected areas.** `main` has no branch protection, so the file blocks nothing; it asks the owner for a review when a pull request touches one, and the rule in decision 6 is what makes the session wait.
8. **Sessions wait on pull request events, never on timed check-ins.**
9. **Who starts sessions.** A slice session doesn't start other sessions. The owner's orchestrating session may start slice sessions, each from a stream's issue. This is where Write_On differs from MUAM on purpose.
10. **When a pull request merges, its session updates the stream's issue**: Done so far, the next slice, open questions.

How each is done is in `docs/WORKFLOW.md`; the short form is in `CLAUDE.md`.

## Considered options

- **Keep the slices in files under `docs/reviews/`.** Every slice edits the same file, which collides when two run at once, and a file can't notify the owner or be labelled.
- **Copy MUAM's rules word for word**, sessions starting no other sessions included. The owner chose to keep the orchestrating session, which worked well for the UI slices.
- **MUAM's Dashboard issue and its workflow.** With three streams and one owner, the issues labelled `stream` and `needs-owner` are enough. Revisit if the streams grow past about five.
- **Branch protection requiring the owner's review on protected areas.** It would enforce decision 6, but every pull request would then need an approval or an admin merge. Not done; the owner can turn it on later and CODEOWNERS is already in place for it.

## Consequences

- Each slice session reads its stream's issue first and writes the hand-off there when it merges; the orchestrating session starts the next one from it.
- A design slice, or a change to CI, the builds or Electron's security, takes up to an hour longer to merge.
- Codex is connected to Write_On but can't yet review it: it fails on the repository's SHA-256 commit ids (#24). Until the owner fixes that with OpenAI or by other means, sessions ask once, note the failure and carry on (`docs/WORKFLOW.md`, "Outside review").
- Changes to the Electron main process and preload, CI, the gates and `.claude/` wait for the owner even when proved.
- **Signs it needs changing:** a stream's issue that falls behind what merged; questions to the owner that wait more than a day unseen; two sessions changing the same files despite the check.
