# Development runs as slices on streams, and the orchestrating session merges, adapted from MUAM

**Status: accepted by the owner (12 December 2026: "Adopt, keep orchestration"; decisions 6, 7 and the answered decisions in 4 amended by the owner the same day, on #24). In force once this pull request merges. Decision 3 lapses on 24 December 2026 unless the owner extends it. It amends ADR 0001 decision 7. Decisions 6 and 10 are amended by ADR 0018 (15 December 2026): a session ends when it hands its pull request on, and the orchestrating session merges when Checks, Proof and `land` pass and updates the stream's issue.**

## Context

ADR 0001 took MUAM's quality gates and a short form of its working agreement. Since then MUAM's agreement has moved on (MUAM's ADRs 0055, 0065 and 0070, and its `CLAUDE.md`, "Workflow" and "Merging"), and Write_On has outgrown the short form:

- The UI review ran as fifteen slices in two days (#2 to #20), each started by the owner's orchestrating session from one file, `docs/reviews/2026-12-11-ui-slices.md`, which each slice also edited. What was left after a slice lived in that file or in chat.
- Two more lines of work are waiting: the 13 proposals of the owner's writing review of 12 December, and a hosted multi-user Write_On. Neither has a place for its status.
- Write_On's rules named protected areas (`tools/` as a whole, "`electron/main.js`'s security settings") that don't match its ADRs, and nothing said who merges.

The owner decided on 12 December 2026 to adopt MUAM's current rules, adapted to Write_On, and to keep the orchestrating session, which starts the slice sessions. Reading #24, the owner then decided not to approve pull requests (the orchestrating session merges them, protected areas included) and that Codex isn't used here.

## Decisions

1. **Streams, each an issue.** A stream is one line of work with a goal. Its GitHub issue, labelled `stream`, is the hand-off between sessions: Goal, the paths it works in, Done so far, Next slice (written so a fresh session can start from it alone), Owner decisions and Open questions. The first three are UI slices (#21), Writing help (#22) and Web app (#23). The UI slices file stays as the record of what was done and points to #21.
2. **A slice is one pull request in one stream**, labelled `slice:routine` (the tests, gates and proof define "done") or `slice:design` (an ADR, a new place or behaviour, a change to what is stored or sent). A routine slice that fails its checks twice stops and asks for a design session.
3. **The two-week rate, to Thursday 24 December 2026.** A slice may be up to about 1,200 changed lines outside tests (about 400 otherwise). Nothing else changes: Write_On's gates and proof are cheap enough to keep on every pull request, so, unlike MUAM's rate, no gate moves to `main` and no switch file is needed. On 24 December the limit returns to about 400 unless the owner has extended it; the orchestrating session asks on or after Tuesday 22 December.
4. **Asking the owner has one form and one place**: a comment on the pull request in the form in `docs/WORKFLOW.md`, the `needs-owner` label, and the session ends its turn. The owner's reply wakes it. A decision already recorded under "Owner decisions" in a stream's issue counts as answered: sessions follow it without asking again.
5. **No outside review.** MUAM has Codex review design and CI changes (its ADR 0070). Write_On doesn't: the owner said there is no need, and Codex can't review this repository anyway. It is connected, but both requests on #24 failed with "Provided git ref … does not exist", because Write_On's commits have SHA-256 ids (`git rev-parse --show-object-format` prints `sha256`) and Codex can't look them up.
6. **The orchestrating session merges.** When Checks and the Proof check pass on a pull request's head, its slice session marks it ready and tells the orchestrating session, which reviews the diff and merges it. Slice sessions don't merge, and the owner doesn't approve pull requests.
7. **Protected areas are read line by line, not held for the owner.** Before merging, the orchestrating session reads every changed line in `electron/main.js`, `electron/preload.js` and `electron/navigation.js` (what the window may reach, ADR 0003), `.github/workflows/`, `tools/crap.mjs` and `tools/quality-baseline.json` (the gates and the floors), and `.claude/`. The rest of `tools/` (the gated list, which only grows, and the gates' tests) is reviewed like any other change. There is no CODEOWNERS file: it would only ask the owner for reviews the owner doesn't want.
8. **Sessions wait on pull request events, never on timed check-ins.**
9. **Who starts sessions.** A slice session doesn't start other sessions. The owner's orchestrating session may start slice sessions, each from a stream's issue. This is where Write_On differs from MUAM on purpose.
10. **When a pull request merges, its session updates the stream's issue**: Done so far, the next slice, open questions.

How each is done is in `docs/WORKFLOW.md`; the short form is in `CLAUDE.md`.

## Considered options

- **Keep the slices in files under `docs/reviews/`.** Every slice edits the same file, which collides when two run at once, and a file can't notify the owner or be labelled.
- **Copy MUAM's rules word for word**, sessions starting no other sessions and merging their own work included. The owner chose to keep the orchestrating session, which worked well for the UI slices, and to have it merge.
- **Protected areas wait for the owner, as in MUAM, with CODEOWNERS.** The owner doesn't want to approve pull requests; a second reading of those areas by the merging session takes its place.
- **Codex review, as in MUAM.** Not wanted, and it fails on SHA-256 repositories.
- **MUAM's Dashboard issue and its workflow.** With three streams and one owner, the issues labelled `stream` and `needs-owner` are enough. Revisit if the streams grow past about five.

## Consequences

- Each slice session reads its stream's issue first and writes the hand-off there when it merges; the orchestrating session starts the next one and merges each.
- Nothing outside the writing session and the orchestrating session reads a pull request before it merges. The gates, the journeys and the proof are the independent check, and the protected areas get a line-by-line reading.
- **Signs it needs changing:** a stream's issue that falls behind what merged; questions to the owner that wait more than a day unseen; two sessions changing the same files despite the check; a defect in a protected area that a line-by-line reading should have caught.
