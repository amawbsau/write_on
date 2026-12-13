# Architecture decisions

| ADR | Decision |
|---|---|
| [0001](0001-adopt-muam-quality-gates.md) | Write_On adopts MUAM's quality gates, with a ratchet for the code that exists |
| [0002](0002-boot-from-the-newer-stored-copy.md) | At boot, start from whichever stored copy of the drafts holds the newer edits |
| [0003](0003-electron-window-shows-only-the-app.md) | The Electron window shows only the app's page; links open in the default browser |
| [0004](0004-src-is-the-source.md) | `src/` is the source; a hand-edited build is imported back, not kept |
| [0005](0005-slices-on-streams-and-merging-as-muam-does.md) | Development runs as slices on streams (GitHub issues); the orchestrating session merges every proved pull request, reading protected areas line by line |
| [0006](0006-a-hosted-multi-user-write-on.md) | A hosted, multi-user Write_On: its own server, passkeys, drafts encrypted at rest, every save kept |
| [0007](0007-run-each-check-once.md) | Each check runs once: Checks once per pull request head, the jsdom journeys once under coverage, a smoke set on the built page |
| [0008](0008-notes-in-pandoc-markdown.md) | Side notes, margin notes, new thoughts and full-width blocks live in the working .md as Pandoc Markdown; older files read exactly as before |
| [0009](0009-every-snapshot-kept-older-ones-in-indexeddb.md) | Every Time-Lapse snapshot is kept: the recent thirty with the draft, older ones in an IndexedDB archive; an optional time limit; a warning before storage is full |
| [0010](0010-markdown-formats-m2.md) | Code blocks, nested lists (four spaces a level, three levels), a numbered list's own start and `~~strikethrough~~` in the working .md, as CommonMark writes them; bare addresses stored as ordinary links |
