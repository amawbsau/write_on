# One way to say when

**Status: decided by Claude, 20 December 2026 (stream #187, `when-wording`).** A wording change: nothing stored or sent changes, and it is easy to undo.

**Amended 31 December 2026 (the cut, removal 21; [CUT.md](../CUT.md)):** the writing chain and its dates are gone; the rule for a date on a record stands.

## Context

The same moment was worded four ways a person could see side by side: the Drafts list said "5 min ago", "3 h ago", "yesterday", "3 days ago", then "2026-12-05"; the save status "5 minutes ago", "at 21:20", "on 12 Dec at 21:20"; Time-Lapse "today 09:05", "5 Dec 18:30"; the server's versions "Today, 14:05" and "2 Nov 2026, 23:59". `src/days.js` gathered them as four styles of `when` (stream #187, `days`) and kept them as they were.

## Decisions

1. **One rule, `Days.when(at, now)`**: "just now" under a minute; "1 minute ago", "5 minutes ago" within the hour; then the moment: its day and time, "today at 09:05", "yesterday at 21:20", "12 Dec at 21:20".
2. **A day is "today", "yesterday" or its date, "5 Dec"; the year only when it is not this year**, "30 Dec 2025". The time is the 24-hour clock, "09:05". Never an ISO date or "h" in the page.
3. **Lower case inside a line, a capital when it starts one**: "Saved today at 09:05", but the version heading "Today at 14:05 · …" (`Days.capitalised`).
4. **Three distinctions stay, each because it helps the writer:**
   - **An entry in a series says its moment even within the hour** (`when(at, now, 'moment')`): Time-Lapse snapshots and the server's versions are compared with their neighbours, and "today at 11:55" beside "today at 11:58" compares where "5 minutes ago" beside "2 minutes ago" would not.
   - **A line written once and never said again names the clock**: the account's "synced at 09:05" is set as the pass ends, so "just now" there would go stale.
   - **A date on a record or a calendar is a date, not a when**: an invitation's "expires 14 Dec 2026", a published page's "5 December 2026", the writing chain's "Monday 5 December". They say which day, not how recent.
   - **A backup's age is said in days** (added by [ADR 0049](0049-backups-and-focus-help-in-the-settings-record.md)): "Last backed up 12 days ago", because how long the drafts have gone without a copy is what the writer weighs; its title says the moment the usual way.
5. **The rule is in `docs/GLOSSARY.md` ("when") and pinned by `tests/days.test.js`**; the callers' tests pin it where it is shown.

## Consequences

- The Drafts list and the save status say the same thing for the same moment; a draft edited days ago says when ("7 Dec at 15:00"), not only how long ago.
- `Days.when` has three styles (none, `moment`, `day`); the old `ago`, `plain` and `snapshot` styles are gone. A style it does not know says it the usual way.
- Any "when" app.js or a UI part words itself follows the same rule through `Days.when`.
