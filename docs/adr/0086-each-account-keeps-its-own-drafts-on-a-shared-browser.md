# Each account keeps its own drafts on a browser two people use

**Status: decided by Claude, 26 December 2026 (stream #188, `whose-drafts`); amends ADR 0006, ADR 0081 and ADR 0082.** One new record on the device, `here`, in each account's sync book (`writeon_sync_v1`), and `who` in a damaged copy (`writeon_damaged_v1`). Nothing sent to the server changes.

## Context

Signing out leaves the drafts on the device, and a browser may be used by more than one person. The drafts, the settings and the writing log are each one value there, whoever writes them. The sync books are kept per account, and say which drafts each account has.

## Decisions

1. **A draft is the account's whose sync book has it; one in no book is nobody's**, and goes to the next account to sign in (`src/whose.js`, pure).
2. **An account's turn lasts from its sign-in until another account signs in.** During it the page shows and syncs that account's drafts and nobody's, and no others. After signing out the drafts stay in sight, as before: that is what leaving them on the device means, and the words beside Sign out say so.
3. **Another account's drafts are kept, out of the Library.** They stay in the same stored value and the recovery copy, unsynced words included, and out of every list, search, count, backup and Undo step. A line at the Library's foot says how many there are and that they come back when that account signs in here. It names no one and no title: neither is for the person reading it.
4. **Only its own account, signed in, deletes a draft for good.** With no one signed in the app can't tell who is asking, so such a draft leaves the Library and waits for its account, in Recently deleted if it was there. The message says so.
5. **The lists a person makes go with their account**: the shelves, goals, the AI provider and model, folders, word lists, the blog and LinkedIn connections, the backup record, the kept starters and the writing log. At sign-out a copy goes in the account's book. When another account signs in, what is here less that copy is what nobody made since, and joins the new account's own. Theme, type and view are the device's. Keys and tokens are never in the copy (`Settings.forStorage`), and leave the session when another account signs in.
6. **Signing out offers to remove the drafts from the device**: a box beside Sign out, unticked. Ticked, a pass runs first. If anything here hasn't reached the account, nothing is removed and the writer stays signed in. Time-Lapse is only ever on the device, so the words beside the box say it goes too. The shelves, sent in the same pass, go with the drafts. The rest of the lists (goals, folders, starters, this device's part of the writing log) waits in the book, out of sight, since the account may not have all of it.
7. **No call is made for an account out of its turn, in any window.** The turn is in `localStorage`, read before each call but those about the session and the account. A window learns from the `storage` event, and before each save, that another has signed someone in or out: it notes its unsent drafts as the earlier account's, shows the new turn, and asks the server who is signed in.
8. **At launch the page shows the turn it last had**, until the server answers and when it can't. So an offline launch shows the same drafts as the last one.
9. **A damaged copy (ADR 0082) is listed for the account whose turn it was found in.** A copy of the drafts may hold several accounts': each saves its own from it, and the copy stays. One cut off so that drafts can't be told apart is only counted.
10. **With no room to store the other account's lists apart, nothing is replaced and nothing syncs**, and the Account tab says why. It is tried again at each pass.
11. **A draft in two accounts' books becomes one account's in this browser.** An account that has the words as they are gets its own copy from the server again; where neither has, each has a copy here. What is written next goes to one account.
12. **An account deleted here leaves its drafts to nobody**, and the message says that the next account to sign in takes them.

**Why a record.** The books don't say whose turn it is while the server hasn't answered, whose a draft is that was never sent, or whose lists are here; nothing else stored does. A value under a key of its own could be cleared apart from the books it explains. A name on each draft would be stored with the drafts and joined between windows, and would say nothing of the lists.

## Consequences

- With one person, only signing out and in shows a difference: a draft deleted for good, or a shelf entry removed, while signed out is there again after signing in.
- The parts of a browser's storage aren't encrypted: this keeps accounts apart in the app, not from someone who reads the browser's files. Removing the drafts at sign-out is for that.
- A sync book that is damaged still reads as empty (ADR 0082), and then says nothing of whose its drafts are.
- Drafts of an account deleted on another device stay out of the Library here.
- Tested by `tests/whose.test.js` (the rules), `tests/whose-drafts.e2e.test.js` (the page, with two accounts, two windows and two people taking turns in any order) and `tests/whose-drafts.journey.test.js` (Chromium and the real server).
