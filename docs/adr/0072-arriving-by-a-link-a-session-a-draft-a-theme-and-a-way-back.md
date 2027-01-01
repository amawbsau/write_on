# Arriving by a link: a session, a draft, a theme for the visit and a way back

**Status: accepted, 25 December 2026.** The owner's decisions are recorded in stream #309: yes to the link and to 90 minutes as a sprint length ("Add 90 as a length, can you make write_on open to that configuration? Still logged via tock."), a theme for the visit only ("I would like a transient theme set on arrival, so visually it's the same."), and yes to the "Back to the check-in" link (an https address only, shown with its host, never followed by itself). The brief is the planner's (`docs/briefs/2026-12-25-tock-session/`, brought in by T2). What a link may say, what is believed of it, where the offer sits, what steps back, which id names a draft and what happens beside the first launch, "You left off at" and an invitation were left to slice T1; they are decided here.

**Amended the same day (slice T4): a link's parameters are in the fragment, after `#`, not in the query.** Where the text below says "the query", `?session=` or `?draft=`, read the fragment and `#`; decisions 4, 9, 10, 17, 19 and 24 are restated under "Amended, 25 December 2026: the fragment" at the end, and the rest stands.

**Amended again the same day (slice T5): decisions 14 and 15 are replaced** by decisions 35 to 44 under "Amended, 25 December 2026: the sprint timer for the visit, and the tour's line after the session" at the end. The owner's words: "No, the visit should turn on sprint timer for that session, but not make it a permanent setting." and "Yes, if the person hasn't completed the tour, return to that after the session completes."

**Amended a fourth time the same day (slice T6): decision 44 is replaced by decision 45**, and "the first word answers it" no longer holds: that the tour's line is owed is kept in the settings on the device ([ADR 0067](0067-starting-a-blank-page-first-where-you-left-off-and-write-first.md), decisions 20 to 28), so it is offered at a later ordinary opening too, and the mark in the tab's history entry is gone. The owner's decision: yes to offering it again, and a stored flag for that is accepted.

**Amended by the cut ([CUT.md](../CUT.md), removal 20):** the tour is gone. "The tour's line" below is the first launch's line, "New here? Open the sample draft": held back for a session and offered after it as decisions 40 to 45 say, and ended by a sign-in that brings drafts (decision 49).

## Context

The owner's weekly check-in has a button, "Write for 90 minutes". It opens Write_On at

```
<Write_On's address>?session=90&theme=tock&back=<the check-in's https address>
```

and may add `draft=<id>`. Nothing else joins the two apps: no token, no API, nothing read or sent.

Until now the page read nothing from its address but an invitation in the hash (`src/account-ui.js`, ADR 0050). No draft had an address. A sprint was 15, 25 or 45 minutes; its length is not a setting (the dialog offers the lengths each time), and the only place a length is checked is the writing log, which kept sprints of 1 to 45 minutes on the page (`src/writing-log.js`) and on the server (`server/lib/writing-logs.js`).

## Decisions

### Ninety minutes

1. **`Sprints.LENGTHS` is 15, 25, 45, 90**, and the dialog and the notes in Settings › Goals & habits and the Tools menu say so. There is no stored sprint length to add 90 to: the brief's "Settings offers 90" is the dialog's fourth button and the setting's note.
2. **The writing log keeps sprints of up to 90 minutes**, on the page and on the server (`MAX_SPRINT_MINUTES`, pinned to each other by `tests/server-mirrors.test.js`). The goals record (`server/lib/goals.js`) holds no length and is unchanged.
3. **Versions that do not know 90.** The server serves the page, so the two change together. A page from before this that reads a log holding a 90-minute sprint (this browser's storage, or another device's part from the account) leaves that one sprint out of what it shows and keeps the day's words and every other sprint; if it then saves this browser's log, that sprint is gone from this browser's copy. A server from before this refuses the whole of a device's log while a day in it holds a 90-minute sprint (400): the log stays on the device, complete, and is sent again when the server is updated. No setting is lost either way: the goals travel apart from the log.

### What a link may say (`src/arrival.js`)

4. **Four parameters in the query: `session`, `draft`, `theme`, `back`.** The address is data from outside. One pure, gated module reads it and gives back only what passed its check; a member that did not pass is absent, and the page then behaves as if it had not been asked.
5. **`session`** is one of `Sprints.LENGTHS` written plainly (`90`; not `090`, `90.0`, `+90`).
6. **`draft`** has the shape of a draft's id (letters, digits, `_`, `-`, up to 64).
7. **`theme`** is on `Arrival.THEMES`, letter for letter. The list holds one word, `tock`: the check-in's look (ADR 0073), which is light or dark by the device and is never a stored choice. Since 28 December (T8, ADR 0073) it held a second, `fizzy`, read the same way; the cut took it (removal 17), and a link that asks for it is now shown in the writer's own look. Being a real theme is not enough: only a theme named there can be asked for by a link, and neither side of `tock` can be asked for by its own id.
8. **`back`** is an address of at most 2,048 characters that begins `https://`, has no space, control character or backslash, parses with `URL`, is `https:`, carries no name or password, and is not this page's own origin. It is kept as the parsed address and its host, the host as it is sent (so a look-alike name shows as its `xn--` form).
9. **A key given twice is not believed** (the others still are); keys are ours letter for letter (`Session` is not); a value is decoded once (an address encoded twice is not an address); a query of more than 4,096 characters is not read at all.
10. **Ours leave the address once read** (`history.replaceState`), before the first draw: the path, every other parameter as it was written and the hash stay. A reload opens Write_On as usual. This is done even when a value was refused or the query was too long to read. The invitation's own tidying (`pathname + search`, later, once the server has answered) then finds a query already without ours, and ours kept its hash: neither undoes the other.

### A session (`src/arrival-ui.js`)

11. **The visit opens in Write, and no view is stored.** The view shown is the visit's until the writer chooses one (the switch, a command, the Lab asking for Review): that choice is stored as ever. A reload, or the next ordinary opening, shows the writer's own view.
12. **The bar is stepped back; focus mode is not entered.** The resting bar of ADR 0068 rests at once (`Quiet.rest`'s `down()`), with nothing typed, and comes back as it always does: the mouse, Esc, the palette, the focus in the bar, a tap outside the text, or a pause after typing. Focus mode is a stored setting (`chrome`) and hides the sprint's own way in; entering it would store something the writer did not choose. Where the writer has turned "Rest the toolbar while typing" off, the bar stays.
13. **The sprint is offered in one line at the foot of the window: "90 minutes · Start"**, with the way back when there is one and a × ("Not now"). It is started by Start or by the first key in the page (a paragraph or the title), never by the page loading, however long it waits. × withdraws the offer: typing then starts nothing. A writer whose stored choice is focus mode sees the line there too.
14. **A sprint that runs can be seen and stopped though "Sprint timer" is off**: the sprint's ways in (the word count and the Tools menu) show while one runs, and go again when it ends. The switch itself is the writer's and is not touched. The sprint ends in the usual line and is logged as any sprint is.
15. **On a first launch the sprint's offer has the foot of the window** and the line "New here? Take the tour…" is not shown at that launch. Whoever arrives from the check-in came to write; the tour and the sample stay in Help and the Library.
16. **"You left off at" is shown too, above the line** while the line is there. The line goes at the first key.
17. **An invitation in the hash is dealt with as before**: Settings opens over the page; the offer waits under it, and starts nothing while the page cannot be typed in.

### A draft's own address

18. **`?draft=<id>` opens that draft**: the id this browser knows it by, or the id the account knows it by (looked up in every sync book kept in this browser, `Arrival.draftIn`), so one link opens the same draft on every device signed in once it has synced. A draft in Recently deleted is not opened. An id that names nothing here opens the usual draft and says nothing. If the recovery copy replaces the drafts after the first draw (ADR 0002), the id is looked for once more.
19. **"Copy link to this draft"** is a command in the palette for the open draft, and **"Copy link"** is in a row's `…` menu in the Library by touch. (A row has no room for another action by mouse: an icon there pushed the row's actions over its title in a narrow Library.) It copies this page's address with `?draft=` and says what the link is worth: with the account's id, "it opens this draft wherever you are signed in"; before a first sync or on a page with no account, "in this browser only"; from the standalone file, "from this file, in this browser only". **The desktop app has no address and has neither.**

### A theme for the visit

20. **The visit's theme is kept beside the settings, never in them**: it is not stored, not synced, and gone at the next ordinary opening. It is resolved as a chosen theme is (`SettingsView.resolveTheme`), so a theme with a light and a dark side follows the device, and the page follows a change of the device's scheme during the visit (`SettingsView.followsDevice`). **It comes in its own face and marker** (`SettingsView.pairsFor` of the row drawn), also unsaved: the theme's page is Inter only where the font is the sans, and without this a writer whose stored font is a serif would see its colours under their serif. **The text's size stays the writer's own**: it is what they can read, and no look is worth taking it from them. Settings keeps showing the writer's stored font and marker.
21. **Settings › Appearance shows the writer's own stored theme as chosen**, with a line under the choices: "This visit is shown in “…”, as the link that opened it asked. Your own theme is the one chosen here; choosing a theme ends the visit's." Choosing any theme there, the one already chosen included, ends it.

### A way back

22. **One link, "Back to <host>"**: in the line at the foot of the window at arrival (alone when there is no session), there again when a sprint ends, and under the sprint's result in its dialog for the whole visit. The host is what Write_On can truthfully show; "the check-in" is the other app's name for itself.
23. **It is a plain link** (`<a href rel="noopener noreferrer">`, no `target`): followed only by the writer's press, in the same tab. Nothing follows it by itself. It is kept for this visit only and never stored. In the desktop app the press opens the default browser and the window stays (`electron/navigation.js`, unchanged).

### Nothing is sent

24. **No request is made because of a link, and none carries anything of it.** The page that the hosted server sends is asked for by its address, as any page is: the server sees the query in that one request, logs the path only (`server/lib/app.js`), and its `Referrer-Policy: no-referrer` and `connect-src 'self'` stand. The way back, when pressed, tells the other page nothing of where the writer came from.

### What is stored

Nothing new. `MAX_SPRINT_MINUTES` rises to 90 in the writing log's check. A link's session, draft, theme and way back live in the page's memory for the visit.

## Considered options

- **Enter focus mode on arrival.** Closest to "the focus view", but it is a stored setting, and it hides the count and the Tools menu where a running sprint is stopped. The resting bar is the same quiet and is undone by a mouse move.
- **Start the sprint when the page loads.** Refused by the brief: a session should not count while the writer finds their place.
- **Show the offer in the sprint's own dialog.** A dialog takes the keyboard from the page; the first key could not start anything.
- **Read the parameters from the hash.** The hash is the invitation's, and a link with a hash never reaches a server, which would be tidier; but the planner's link is a query, and two readers of one hash would have to agree on its grammar.
- **Let `theme=` name any theme.** A link could then change how a writer's page looks to them in ways they did not choose; the list keeps it to the one look made for arriving.
- **Believe the first of a repeated key.** Two values mean the link was put together carelessly or with intent; neither is taken.
- **Allow `http` for the way back, or this origin.** A link back to Write_On itself is no way back, and `http` is not what the owner asked for.
- **Store the last way back for the next visit.** It would outlive the visit it belongs to.
- **Keep the first launch's line under the sprint's.** Two lines at the foot of a page that is meant to be quiet.

## Consequences

- The check-in's button opens the owner's draft in Write, the bar stepped back, with "90 minutes · Start" at the foot; typing starts the ninety minutes.
- A writer can copy a draft's link from the Library and keep it elsewhere. A link made before the draft's first sync opens it only in that browser.
- Any page can link to Write_On with these parameters. What it can cause is bounded by the checks above: a sprint offered, one of the writer's own drafts shown, a listed theme for one visit, one https link the writer may press.
- Another look for arriving is one more word in `Arrival.THEMES`, resolved by `SettingsView.resolveTheme`.
- A journey that presses the bar after arriving with `?session=` must bring it back first (Esc, or a mouse move).
- Amends ADR 0068 (the bar may rest with nothing typed) and ADR 0067 (the first launch's line gives way to a sprint offered).

## Amended, 25 December 2026: the fragment

**The owner's decision** (given in the check-in's session and relayed to stream #309: "Yes, use #, please pass it on."), answering the question T1 left open. In the query, a draft's id and the check-in's address were in the one request for the page: the server kept no record of them, but it was told. After `#` they are never sent: a browser keeps the fragment to itself.

The check-in opens

```
<Write_On's address>#session=90&theme=tock&back=<the check-in's https address, percent-encoded>
<Write_On's address>#draft=<id>&session=90&theme=tock&back=<…>
```

The fragment is written as a query is: `&` between pairs, `=` in a pair, values percent-encoded as `URLSearchParams` writes them (a `+` is a space). The keys and every check of decisions 5 to 9 are unchanged.

25. **The parameters are read from the fragment, and from nowhere else** (`Arrival.parse(location.hash, …)`). The limit of decision 9 is on the fragment: more than 4,096 characters and it is not read at all.
26. **The query is no longer read.** The check-in was never deployed with the `?` form, so no link of that form is in use, and one way in is easier to reason about than two (a `?back=` would still have reached the server). A parameter of ours found in the query is still taken out of the address, so a stale link is tidied; it asks for nothing.
27. **Ours leave the address once read, from the fragment and the query alike** (decision 10 otherwise as it was): the path, every other parameter of the query and every other part of the fragment stay as they were written, each behind its own mark. An address with none of ours is not touched.
28. **The fragment is shared with an invitation (ADR 0050), and each part has one reader.** An invitation is `#invite=<token>`, the whole fragment, read by `src/account.js`; `invite` is not a key of ours, so it is never read, checked or removed here. Ours is not an invitation: `Account.invitationLink` calls a fragment an invitation, whole or damaged, only when it begins `#invite=`, so `#session=90` is "none": nothing is said of an invitation, Settings stays shut, and neither the first launch's line nor the sprint's offer is held. Neither file of the account changed.
29. **The order settles the rest.** Ours are read and removed before the first draw (`arrivalUi.read()`), and the account reads the fragment after that (`startAccount`, later in the same boot). When the invitation's own tidying comes (`pathname + search`, once the server has answered), ours have already gone, so it drops nothing of ours; and ours never removes an invitation.
30. **A link that carries both is nobody's case, and both work**, because the order makes it free: `#invite=<token>&session=90` or `#session=90&invite=<token>` has ours read and removed, which leaves `#invite=<token>` whole for the account, and the visit goes as decision 17 has it (Settings opens for the invitation, the offer waits under it). Had the account read first, it would have called the first of these damaged; `tests/arrival.test.js` holds that order matters.
31. **"Copy link" copies `<this page's address>#draft=<id>`** (decision 19 otherwise as it was): `https://write.example/#draft=<id>`, or `file:///…/write_on.html#draft=<id>` from the standalone file. The check-in adds `&session=90&theme=tock&back=…` to it.
32. **A link followed in a tab where Write_On is already open** changes only the fragment, and a browser loads nothing for that. The page hears it (`hashchange`) and, when the fragment holds one of ours, loads itself again: what is unsaved is saved on the way out as at any leaving, and the page arrives by the link as a new tab would. A fragment with none of ours is left alone. In the query this came for nothing, since a changed query is a new page; without it, a copied link pasted into the tab it was copied in would have done nothing.
33. **The standalone file and the desktop app.** The file opened from disk reads its fragment as the hosted page does (`write_on.html#draft=<id>`); there is no server to be told anything in either form. The desktop app's window still loads the page with `loadFile` and no fragment, and an argument on its command line is still a file to open, so nothing outside can hand it a link; a fragment given to its own page is read as anywhere (the Electron journey does this), and it has no link to copy. `electron/` is unchanged.
34. **Nothing reaches the server** (decision 24, now without its exception): the request for the page is for its path alone, no later request carries anything of the link, no request says where it was asked from (`Referrer-Policy: no-referrer`), and the server's log of the page's load holds the path. `tests/arrival.journey.test.js` holds each of these on the real server.

### Considered

- **Read both forms.** Two ways in for a link nobody has yet used, and the `?` way still tells the server.
- **Give ours a prefix or a path in the fragment (`#/open?…`, `#wo:…`)**, so that the fragment's owner is known from its first characters. Not needed: an invitation is already known by its first characters, and ours are known by their keys; a prefix would be one more thing for the check-in to get right.
- **When both are present, let the invitation win and ignore ours.** It needs a rule; reading ours first needs none.
- **Apply a changed fragment in place**, without loading again. Arrival is decided before the first draw (the draft shown, the view, the theme); doing it again in a page that is already drawn is a second path through all of it for a case a reload covers.

### Consequences

- The check-in's address and a draft's id are never sent to Write_On's server.
- A fragment is not sent to a server by a redirect either, but a browser carries it across one: a deployment that redirects (`http` to `https`, a bare host to `www`) keeps the link working.
- Anything else that comes to use the fragment must keep to pairs joined by `&` and stay off the four keys.

## Amended, 25 December 2026: the sprint timer for the visit, and the tour's line after the session

Slice T1 left two questions with the owner (in the pull request they were its decisions 4 and 5; here they are decisions 14 and 15). Both were answered on 25 December, in the words quoted under Status. Decisions 14 and 15 are replaced by what follows; slice T5 brings it.

### The sprint timer is on for the visit (replaces decision 14)

35. **A visit that came with a valid `session=` has the sprint timer on, as a writer with the switch on has it**: the sprint's ways in (the word count's popover and the Tools menu) are there before the sprint starts, while it runs and after it ends, so a second sprint can be started. It is kept beside the settings as the visit's view and theme are (`visit.sprints`, `src/arrival-ui.js`): **the stored switch is not read differently, not written, and so not synced.** A reload, whose address no longer has the parameters, shows the writer's own.
36. **Settings › Goals & habits shows the writer's own stored switch**, and while theirs is off a line under it says: "On for this visit, as the link that opened it asked. Your own choice is this switch; using it ends the visit's." A writer whose own switch is on is told nothing: nothing differs.
37. **Using the switch, either way, ends the visit's**, as choosing a theme ends the visit's theme (decision 21): the value chosen is stored as ever and is believed from then on. Turning it on keeps the timer and makes it theirs; turning it on and off again is how a writer sends the timer away during the visit.
38. **Nothing else ends it.** × on the offer declines that sprint (decision 13) and leaves the timer on: whoever came by the link came to write for a session, and may start one a minute later. A sprint ending or being stopped leaves it on.
39. **Any sprint starting takes the offer with it**, the one offered or one of another length from the dialog. (With the ways in there before the start, a writer could otherwise start 25 minutes from the dialog and have the next key start the 90 offered over it.)

### The tour's line after the session (replaces decision 15)

40. **On a first launch with a session offered, the line "New here? Take the tour · Open the sample draft" (ADR 0067) is held back, and offered when the session is over.** The session is over when its sprint ends by the clock, when a sprint is stopped early, and when the offer is declined with ×.
41. **"Has not completed the tour" is read as: the line was neither used nor closed.** ADR 0067 stores nothing about the tour (its decision 2), and nothing new is stored here, so the nearest true reading of the owner's words is what the page itself saw: the line is owed until the writer takes the tour (from the line or from Help: starting it is the answer, finished or not), opens the sample from the line, or closes the line with ×. A writer who closed it is not asked again.
42. **Where it sits.** The line has the foot of the window, as at any first launch. The way back sits above it and is read first (it comes first in the page, for the keyboard and a screen reader too), and the sprint's result, a toast, sits above both; none covers another (`--wo-foot-line`, `src/styles/arrival.css`). The way back still goes at the next key (decision 22) and the line under it does not move.
43. **After a sprint the line waits for an answer; after a decline it is the first launch's line as ever.** A sprint ends while the writer is typing, so a line that went at the next key, as ADR 0067's does, would be gone before it was seen: offered after a sprint (ended or stopped), it stays until it is used or closed. Offered after a decline, nothing has been typed and it is an ordinary first launch: it goes at the first word.
44. *(Replaced by decision 45, slice T6.)* **Across a reload, in the same tab.** That the line is owed is kept in the tab's history entry (`history.state.woStartOwed`: `true`, or the id of the sample to offer with it; `Starting.owedIn`, `Starting.withOwed`), set while the line is held back and taken away when it is answered. A reload keeps a tab's history entry, so: a reload in the middle of a session (an ordinary opening, the parameters gone) offers the line as a first launch does; and when a link is followed in a tab where Write_On is already open (decision 32) a first launch's line that was still showing is marked before the page loads again, and is held or offered by that arrival like any other. **It is not in storage**: not in the settings, not exported, not synced, not sent; a new tab does not have it.

45. **Across a reload, and at any later opening (slice T6, replaces decision 44).** That the line is owed is kept in the settings on the device (`startOwed`, ADR 0067, decisions 20 to 28), set at the first launch whether or not a session holds the line, and cleared only by an answer (decision 41). So: a reload in the middle of a session, or the window closed in the middle of one and Write_On opened another day, is an ordinary opening that offers the line as a first launch does; and when a link is followed in a tab where Write_On is already open (decision 32) nothing has to be marked before the page loads again: the arrival finds the line owed and holds or offers it like any other. A line held back for a session uses up none of the three openings it may be offered at; it counts when it is shown. Where decision 43 says a line offered after a decline "is the first launch's line as ever", the first word takes it away for that opening and is not an answer. **`history.state.woStartOwed` is no longer written or read**, and `Starting.owedIn`, `Starting.withOwed` and `startingUi.carry` are gone: one mechanism where there were two.

### What is stored

~~Nothing in the app's storage. One mark in the tab's own history entry (decision 44), which the browser keeps for that tab across a reload.~~ Since T6: nothing in the tab's history entry; `startOwed` in the settings record, on the device only (ADR 0067, decision 24). Nothing of a link is stored.

### Considered

- **Turn the stored switch on.** Refused by the owner: a visit is not a setting.
- **End the visit's timer when the offer is declined.** A writer who says "not now" to ninety minutes has not said "no timer".
- **Store that the line is unanswered** (a setting), so that it would also be offered in a new tab or on another day. It would change ADR 0067's decision 2 for every writer, with a migration question (every existing copy would read as unanswered or as answered), for a line that is also in Help. Left to the owner; see Consequences. *(The owner said yes on 25 December; slice T6 does it, and every existing copy reads as answered: ADR 0067, decision 25.)*
- **`sessionStorage` for the mark.** The same lifetime, but a new place the app keeps things in, shared by every page of the origin in that tab. The history entry belongs to this page's address alone.
- **Let the returned line go at the next key**, as the first launch's does. After a sprint it would rarely be seen.
- **The tour's line beside the way back, in one row.** Two rows fit a phone; one would not.

### Consequences

- *(No longer so since T6: decision 45.)* **At a later ordinary opening in a new tab the line is not offered**, whether or not the session completed: a first launch is a boot that finds no drafts stored (ADR 0067, decision 1), and the visit saved its two drafts as any first launch does. This is how every first launch left unanswered already behaves; T1's holding the line back marked nothing as answered, because nothing is marked at all. Offering it then needs a stored flag, which is the owner's to ask for.
- Going back to the check-in and following its button again ~~is a new history entry: the mark is not on it~~ finds the line still owed, since T6, and holds it for that session too. The tour stays in Help.
- A toast shown while a line is at the foot sits above the line, where it sat on it before.

## Amended, 27 December 2026: the check-in's last things (stream #259, slice K1)

The owner's answers of 27 December to the last open questions (`docs/reviews/2026-12-27-last-questions/`, fq-20 and fq-44).

46. **A link to a draft this browser does not have says so** (replaces the "says nothing" of decision 18). Where someone is signed in the account's sync is waited for first: a draft it brings is opened, or, when a key has been typed or another draft chosen meanwhile, offered in a toast ("Open it") and never opened over the writer. Otherwise the page says which case it is: not in this browser; sign in to look for it; the account has none by that link; the account could not be reached; or it is in Recently deleted. The words are `Arrival.MISSING`. Nothing more is stored or sent: the sync is the one that runs anyway.
47. **"Copy link" is also in the File menu**, for the open draft, **and by mouse on a Library row**, where a right-click (or Shift+F10) opens the menu the row's `…` opens by touch (decision 19 otherwise stands: a row still has no room for another button). The desktop app has neither.
48. **The line's Start and × are 44 px by mouse too**, as by touch.
49. **A sign-in that brings drafts ends the offer of the tour on that device** ([ADR 0067](0067-starting-a-blank-page-first-where-you-left-off-and-write-first.md)): when a sync pass brings any draft from the account, the line is answered (`startOwed` cleared) and not shown again. An account with no drafts keeps the offer. It is a guess that whoever has drafts is not new; the tour stays in Help.
