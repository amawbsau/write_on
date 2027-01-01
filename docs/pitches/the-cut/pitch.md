# Open the app and find only the tools for writing and thinking

Status: bet 29 December 2026

## Problem
The owner sits down to write a report or a bid. The bar offers 13 places, Settings 79 controls and 9 themes, the Lab a brief, shelves and laws. Around the writing tools sit a marketing workbook, a publishing platform, a desktop app and three iPad builds, and every one must be kept working through each change. Everything asked for in 18 days was built and nothing has been taken out. A colleague opening it could not tell which five things matter. Why now: there are almost no users yet, so removing is as cheap as it will ever be.

## Appetite
Two Bigs (the owner, 29 December): two weeks of sessions and about six hours of the owner's, mostly trying the app after each batch. The owner's rule of one pull request per feature removed makes this about 26 removals and 4 preparations, each routine and small. It fits two weeks only because they are routine; anything that stops being routine is dropped, not extended.

## Solution
The app is for writing and thinking, for the owner and a few invited people. The owner writes on drafti.ng with an account and draft sync; colleagues use the standalone page, so their words stay inside their company. What stays is the centre, the formats, the Lab's writing checks, starter ideas, source cards and Readwise, drawn figures, the three `.tex` exports and the PDF, all five AI providers, and two looks (check-in and gwilym.blog), each light and dark.

![Breadboard: the app after the cut](after.png)
What is left to open. The accent marks what changed.

**First, four preparations**
- Tag `main` as `before-the-cut`; start `docs/CUT.md` (a line per feature: what it was, its removal pull request, its ADR, the stored fields it leaves).
- Carry the six synced lists (shelves, problem log, positioning, laws) through sync untouched by one small module, so their screens can go without the lists being emptied.
- Let the proof run without the desktop and package steps (the Proof check runs `main`'s copy, so this lands before the desktop app goes).
- Move the sample draft that about 270 test files open on into a test fixture.

**Then the removals, biggest relief first, one pull request each**
1. **Shapes:** the Windows desktop app (with its dictionaries and release); the iPad home-screen and Scriptable builds; the `.bat` launcher and its relay; posting to Ghost and LinkedIn (it worked only in those shapes), leaving "copy for LinkedIn".
2. **Published pages, whole:** the page side, then the server's routes for pages, pictures, old addresses, index, feed, sitemap, typeface and subdomains (subdomains switched off by the server's setting first).
3. **The workbook, in this order:** channels; plan checks; positioning card, problem log and ladders; the law-a-week course; the shelves; kinds of piece, strategy kernel and pre-mortem; last the brief card with the marketing checks and the AI sceptic and persona readers.
4. **The Board; CriticMarkup read back in** (the export stays, in its plain form); **the five other themes**, with the typeface and marker choices (each look brings its own) and the line-length choice (medium).
5. **The tour and tutorial**, replaced by one sample draft that shows every kept feature.
6. ~ The chain calendar, freezes, milestones and recap. ~ The goal bar and confetti. ~ Review ink and Today's ink. ~ Skim. ~ The Time-Lapse replay slider. ~ The style guides and the hedges and buzzwords lists *(dropped by the owner on 1 January 2027: they stay)*.

## Rabbit holes
- **The brief's switch also turns on things that stay.** The writing checks behind it (vague words, the opening, the point first, the ending) keep a plain "clear writing" switch in the Lab, reading the same stored field. Things to verify and its helpers stay.
- **Starter ideas stay** (the owner uses them), so their window stays; only the shelves' and positioning tabs leave it. The 22 laws stay as one deck of cards with a place to read them. Cards made from customer words go with the shelves.
- **Synced records are replaced whole on each save.** Every field of a cut feature stays in the lists the page and server agree on (goals, shelves), or the first save would erase it from the account. No server table, route or migration is removed, except the pages' routes.
- **Deleting the laws list while notes on it still load would delete the notes.** The laws list stays; only the course goes.
- **Figures and the Board share one loader.** It stays with figures; the Board's half of the drawing bundle is left in place rather than rebuilt.
- **Review ink and Today's ink hold helpers that Show me and Time-Lapse use.** Move them first, in the same pull request.
- **A stored theme that is gone** moves to the check-in look of the same lightness and takes that look's typeface. A new writer starts in the check-in look. (Taken by default.)
- **The Publish place is left nearly empty.** It goes; "copy for LinkedIn" joins the exports under File. (Taken by default; it returns if the Ghost pitch is bet.)
- **An untouched old sample draft is recognised by its text** so it is not uploaded. That text stays for the comparison when the new sample replaces it.
- **Two people on one browser stays.** Removing it would upload one person's drafts to the other's account.
- **Every removal rebuilds `write_on.html`,** so removals merge one at a time; a session rebuilds on the latest `main` before proving. Pull request #418 (the tour's words) is closed unmerged; #419 lands first.
- **The desktop app's drafts live in the Windows profile.** Nothing else reads them: back them up as a zip from the app before it goes. (The owner's to do, if there are any.)

## No-gos
- No switch that hides a feature, and no "everything" mode.
- No stored data deleted or migrated, on devices or the server.
- No redesign of what stays, and no new feature in exchange for a cut.
- No change to how drafts are stored or synced: that is a later pitch.
- No renaming of internal names.
- No rework of starter ideas, and no Ghost relay: each is its own pitch.

## Answers
- **The owner:** "Writing and thinking". "Two Bigs". Colleagues: "It can't be the browser option as the only choice, as they need to be able to keep information inside the company IT system. It could be a standalone html page". Themes: "the one that is styled the same way as check-in" and "the one that is styled as Gwilym.blog, with alegraya font", both light and dark. Starter: "Keep some form of starter ideas." Laws: "keep the 22 rules available, maybe as cards that come in the prompts". Goal: "Keep sprints and the link from check-in. Record the activity. The 2px bar and confetti could go." Tour: "Cut, providing the app loads with a sample draft that showcases all the features." Pages: "I have published nothing that matters: cut everything". The rest is in `log.md` and the inventory's marks.
- **Taken by default:** the positioning row (left unmarked) is cut; the Publish place goes; the new sample sits in the Library behind the blank first page, as today; where a cut theme's writers land.

## The bet
Done is: the owner opens drafti.ng to write a bid and the bar holds the Library, the three views, the Lab, Overflow, Sources, Tools, Focus, Settings and File; Settings has two looks and well under half its controls; `docs/CUT.md` says how to bring each thing back. It displaces everything else for two weeks; the new pieces and the polish wait. If the two weeks run out, what is still in stays in: drop the `~` lines first, then group 5. Stop and come back to the owner if any removal turns out to change what is stored or sent. Bet, reshape or leave.
