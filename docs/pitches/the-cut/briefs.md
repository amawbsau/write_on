# The cut: the list of briefs

For the pitch in `pitch.md`, bet on 29 December 2026 (stream #420). This is the list for the owner to agree; no brief is opened until then. Each brief is one session and one pull request, labelled `slice:routine` unless marked design, titled "cut: …" for a removal, and adds its line to `docs/CUT.md`. Each ends when its proof passes. Appetite for each: one session; if it will not fit, stop and say what is left; do not extend. Stop and ask if a removal turns out to change what is stored or sent.

Removals merge one at a time, because each rebuilds `write_on.html`.

## Batch 0: preparations (first week, day one)
| # | Brief | After it | Depends on |
|---|---|---|---|
| P1 | Tag `main` as `before-the-cut`; start `docs/CUT.md` with its form | The way back exists | The orchestrator tags |
| P2 | The six synced lists are carried through sync untouched by one small module (design) | Screens for shelves, positioning and laws can go without emptying the lists | P1 |
| P3 | The proof passes without the desktop and package steps | The desktop app can be removed in a later pull request | P1 |
| P4 | The sample draft the tests open on becomes a test fixture | The app's own sample can change without touching about 270 test files | P1 |

## Batch 1: shapes
| # | Brief | After it | Depends on |
|---|---|---|---|
| 1 | cut: posting to Ghost and LinkedIn, and the Publish place; "copy for LinkedIn" moves under File | One place fewer in the bar | P1 |
| 2 | cut: the browser launcher and its relay | | 1 |
| 3 | cut: the iPad home-screen and Scriptable builds | | P1 |
| 4 | cut: the Windows desktop app, its dictionaries and release | Each change is proved once | P3, 1 |

## Batch 2: published pages
| # | Brief | After it | Depends on |
|---|---|---|---|
| 5 | cut: published pages on the page (publish, preview, page settings) | Nothing in the app offers a page | 1 |
| 6 | cut: the server's page routes, with subdomains switched off first; tables and migrations stay | drafti.ng serves the app and accounts only | 5 |

## Batch 3: the workbook, in this order
| # | Brief | After it | Depends on |
|---|---|---|---|
| 7 | cut: one idea, many channels | | P1 |
| 8 | cut: plan checks | | 7 |
| 9 | cut: positioning card, problem log and ladders | | P2, 8 |
| 10 | cut: the law-a-week course; the 22 laws stay as a deck with a place to read them | | 9 |
| 11 | cut: the shelves, and starter cards made from customer words | | P2, 9 |
| 12 | cut: kinds of piece, strategy kernel and pre-mortem | | 7, 8, 9 |
| 13 | cut: the brief card, the marketing checks and the AI sceptic and persona readers; the writing checks keep a plain switch (design) | The Lab holds only writing checks | 7 to 12 |

## Batch 4: the rest of the centre's surroundings
| # | Brief | After it | Depends on |
|---|---|---|---|
| 14 | cut: the Board | | P1 |
| 15 | cut: CriticMarkup read back in; the export stays in its plain form | | P1 |
| 16 | cut: Midnight blue | | P1 |
| 17 | cut: the two Fizzy themes | | 16 |
| 18 | cut: warm paper as a choice; a new writer starts in the check-in look; cut themes map to it (design) | Two looks, each light and dark | 16, 17 |
| 19 | cut: the typeface, marker and line-length choices | Settings is shorter | 18 |

## Batch 5: the tour
| # | Brief | After it | Depends on |
|---|---|---|---|
| 20 | cut: the tour and tutorial; one new sample draft shows every kept feature | A first opening explains the app that is left | P4, and everything above |

## Batch 6: only if time remains
| # | Brief | Depends on |
|---|---|---|
| 21 | cut: the chain calendar, freezes, milestones and weekly recap | P1 |
| 22 | cut: the goal bar and confetti; sprints, the check-in link and the log stay | 21 |
| 23 | cut: Review ink and Today's ink, their shared helpers moved first | 9, 13 |
| 24 | cut: Skim | 13 |
| 25 | cut: the Time-Lapse replay slider; snapshots and Compare stay | 23 |
| 26 | **Dropped by the owner, 1 January 2027; not done.** ~~cut: the style guides and the hedges and buzzwords lists~~ | 13 |

Removals 1 to 25 are merged, and with 26 dropped the cut is finished (1 January 2027; `log.md`).

## Not briefs
- The owner backs up any drafts in the desktop app as a zip before brief 4.
- The orchestrator closes pull request #418 and lets #419 land before brief 1.
