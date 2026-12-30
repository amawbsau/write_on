# Bounded work on what a writer sends, and a passkey asked for again

**Status: decided by Claude, 26 December 2026 (stream #23, `server-hardening`), within the review the owner asked for the same day; amends ADR 0006 (decision 4), ADR 0023 and ADR 0040.** One migration (17): two columns on `sessions`, nothing else changed.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): published pages are gone, and with them what is said below of reading a page's body. The rest stands.

**The cut, 30 December 2026** ([CUT.md](../CUT.md)): the local relay is gone, so decision 10 has nothing left to hold back.

## Decisions

1. **A published page's body is read in one pass.** The allowlist (`server/lib/page-html.js`) counts what is open by name, so a closing tag with nothing of its own open is dropped without a look through the rest, and everything else is closed once. The images a page shows are found in one pass too (`pages.js`). A body at the size limit (a million characters) is answered well under a second whatever its shape, and a test holds that.
2. **Elements nest 500 deep at most.** Past that a tag is left out with its closing tag; its text stays. The renderer never comes near it. Up to there the output is what it was, byte for byte.
3. **The other readers were measured and left as they are:** attributes, a drawing's SVG, images, the index's opening lines, and the shelves, goals, logs and settings, which are JSON with caps. The server reads no Markdown and no citations: the page does. The tag pattern in `page-html.js` can read past the next `<` only inside a quoted value, and there are two kinds of quote, so any one stretch is read three times at most.
4. **Removing a passkey ends the person's other sessions**, in the same transaction. The one asking stays. The page says so before and after.
5. **A change that would outlast the session asks for a passkey again** if none was used in it in the last five minutes: adding a passkey, making new recovery codes, deleting the account. The server answers 403 `check_again`; the page then asks for the passkey and makes the change. Never 401, which means the session has ended. Signing in, joining and adding a passkey each count as having used one.
6. **A recovery code counts for its five minutes, and a session begun with one may add a passkey at any time, until one has been used in it.** That person may have no passkey left, and must not be shut out by being slow. New codes and deleting the account wait for the passkey they add.
7. **Sessions from before the migration ask at the first such change.** Nobody is signed out by the upgrade.
8. **Expired sessions are deleted** when the server starts and whenever a session does. There is no timer to keep.
9. **Rate limits count an IPv6 /64 as one address**, the block one home or machine is given. An IPv4 address written as IPv6 counts as itself.
10. **Served by the hosted app, the page asks no local relay.** The server has none, and the request that failed isn't sent to it.

## Consequences

- A browser that wants a press for each passkey sheet (Safari may) can refuse the second one when a passkey is added after a check. The page then says to press "Add a passkey" once more, and the check still holds.
- Rolling the server back past this keeps working: an older version ignores the two columns.
