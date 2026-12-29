# Usability review of Write_On, the whole app: 29 December 2026

The whole app as a writer meets it, at commit `e1b05f8` on `main`: the offline page, the hosted app signed out and signed in (run locally), and the live site signed out (read only), on a desktop (1366 px), an upright iPad (820 px, touch) and a phone (390 px, touch), in Light warm paper, Dark warm paper, Midnight blue, cream and both Fizzy themes. It does not repeat the reviews of 23 and 24 December or the questions of 25 and 27 December (stream #259): every card there is answered, and section 6 says where each stands. Nothing in the app was changed. The area was taken from the brief ("the whole app"), not asked of the owner.

Decisions page: https://claude.ai/artifact/Mkvv5V9FLqzAoBS6xJqYyk, built from `2026-12-29-usability-review/summary.json` (answers keyed `ux-<id>`).

## 1. How it was reviewed

- **The app:** `npm run build:html`, then `write_on.html` served with its policy on a local port; the hosted server (`server/main.js`) on `localhost:8080` with a scratch data directory, two invitations, and Chromium's virtual passkey; https://drafti.ng opened signed out at 1366 and 390 px.
- **Tasks done whole:** the core job (below) on desktop, iPad and phone; joining the hosted app from an invitation on a phone and publishing a page, then reading it as a reader; finding a finished piece again; changing theme.
- **Measured** with the `design-review` scripts: `audit-page.mjs` on both apps at 1280, 820, 390 and 640×400 (200% zoom) and on the Fizzy theme; `audit-keyboard.mjs`; `lint-source.mjs` on `src/`; `flow-cost.mjs` on the core job. Their reports are in `2026-12-29-usability-review/measurements/`.
- **By hand:** an in-between width (1100 px, and the widths from 1200 to 1366 to find where the bar changes); the Tab order from a first launch and from a written draft; every menu, Publish…, Settings, the Lab, Overflow, Sources, Source and the word count's popout.
- **Standards:** Nielsen's ten heuristics, WCAG 2.2 AA, ISO 9241-110:2020, the GOV.UK Design System's form patterns. Severity: P1 blocks a task; P2 a new user is likely to fail, give up or read a wrong result; P3 slows or confuses; P4 polish. Option sizes: S under a day, M a few days, L more.

### Scripts that failed, and what was done instead

- **`audit-page.mjs`, `audit-keyboard.mjs`, `flow-cost.mjs` would not start from the repository:** they launch Chromium without a path, and the repository's Playwright (1.66) expects a build the cloud image does not have. Run from a folder outside the repository they use the machine's Playwright (1.63) and its Chromium, and ran normally. No measurement is missing because of this.
- **`audit-keyboard.mjs` reported eight "keyboard-unreachable" controls (the whole bar). That is not true of the app.** On a first launch its count stopped after the three buttons of the "New here?" line, when focus passed through the document. By hand, Tab from that line goes on to "Skip to the page", then every control in the bar in order, then the page (one stop), then the foot of the draft. Reported here so the number is not taken at face value.
- **`audit-page.mjs` opens only what has an address,** so it measured the first screen. Dialogs, menus and panels were looked at by hand and are marked "by eye" where no number is given.

### Not tested

- The desktop app (Electron) and the Windows package: not run. Nothing in section 6 about them was re-checked.
- A real iPhone, iPad or Android phone; a screen reader; the on-screen keyboard. The iOS zoom in PH-04 is inferred from the measured 13.5 px, not seen.
- Reduced motion, and 200% zoom beyond the first screen.
- The hosted app's blog (Ghost), LinkedIn, AI keys, Readwise, PDF and writers' subdomains: none has a service to talk to locally.
- The live site signed in: by instruction. Signed out it showed the same first screen and the same Settings sections as the local build; its page is 2.7 KB smaller than this commit's, so it may be a build or two behind.
- The Board, drawings, tables, citations, Time-Lapse, the Starter and the Brief were opened, not worked through.
- Long libraries: with two drafts, K1's "the New here? line lies over the Library's rows on a phone" could not be reproduced or ruled out.

## 2. The core job, timed

Open the app, write a piece, know it is kept, find it again, get it out. First visit and second visit in one sitting, desktop, by `flow-cost.mjs` (1280 px). There is no earlier table in this form to set beside it: the review of 24 December counted steps to a first word (three then, none now).

| Visit | Step | Actions | Settled after |
|---|---|---|---|
| First | Name the piece (the caret is already in the title) | type | 331 ms |
| First | Enter, write the first paragraph | 1 key, type | 305 ms |
| First | Is it kept? Open the save status | 1 click | 4 ms |
| First | Publish… | 1 click | 22 ms |
| First | Copy the text | 1 click | 17 ms |
| First | Mark as finished | 1 click | 16 ms |
| Second | Reload | — | 353 ms |
| Second | Open the Library | 1 click | 6 ms |
| Second | Search for a word in the piece | type | 1 ms: **"No drafts match"** (LB-01) |
| Second | Look under Finished | 1 click | 3 ms |
| Second | Open it again | 1 click | 14 ms |

**Totals:** 7 clicks, 3 fields, 2 keys, 4 screens, 1 dialog, 1.1 s of waiting in all, slowest step 353 ms, no action without a visible response. The job is quick and nothing in it is slow. It trips once, at finding the piece again.

On a phone the same job is 2 taps longer (Publish is inside More) and completes. On the hosted app, joining took a name and one button; publishing a page took the @name and one button, with one error on the way (PB-03).

What carried over on the second visit: the draft, its title, the caret's place ("You left off at…"), the view. What had to be done twice: nothing. What stayed on the old state: the "New here?" line, still offered after 134 words and a reload (as decided, FW-01: offered at two more openings).

## 3. Summary

**14 findings: none P1, 2 P2, 9 P3, 3 P4.** One waits for the owner (SE-01).

The app is in good order where the December reviews looked: a first launch is a blank page with the caret in the title, saving and reopening are instant, the way out is one dialog that says what each choice is for, every theme read cleanly by eye, and the audit found no contrast failure, no sideways scroll at any width, and a visible focus ring on every control it checked. What is left falls into three patterns.

**A. A narrower screen is built by leaving things out.** What the wide bar holds is moved into More by hand, one control at a time, and what nobody moved is gone.

| Finding | What is left out or left over |
|---|---|
| PH-01 | Find, Replace, Table, Citation, References, Paragraph notes: nowhere on a phone or iPad |
| PG-01 | Between phone and 1240 px: the view switch goes into More while Tools and File stay |
| PH-03 | Format opens over the Lab |
| PH-04 | The bar's title field keeps its desktop size |
| PB-02 | Publish's fourth tab makes all four wrap |

What to change in how features are built: a new command is added to the command registry once, and the phone reaches every command through it (PH-01's option A), so nothing depends on someone remembering More.

**B. One thing with two names, or two places.**

| Finding | The pair |
|---|---|
| WD-01 | "Sources" and "Source" |
| PB-01 | File's "Export the settled text" and Publish's "Copy or save a file" |
| WD-02 | "Target budget", "target cap", "Words & target" |
| LB-01 | A draft is in "the Library" but not in its count or its search once finished |
| AC-01 | Joining is "Settings" |

**C. The app grows by adding.** Each December slice added a control, a line or a message; few took one away.

| Finding | What accumulated |
|---|---|
| SE-01 | 79 options in Settings |
| PB-01 | Twelve entries in File, eight of them also in Publish |
| PG-03 | A message for a change the bar already shows |

The source lint points the same way, as counts to look at and not as verdicts: 202 distinct colours and 34 font sizes in the stylesheets, 210 `!important`. They are not findings here (nine themes account for most of the colours), but they are the cost of the options in SE-01.

### The words (review-copy)

The app's own terms, and what a newcomer has to go on. On a desktop each bar button has a tooltip that explains it ("Overflow: passages set aside"); by touch there are none, and the tour is optional.

| Concept | Names found | Keep |
|---|---|---|
| The Markdown under the page | Source, "the Markdown underneath" | Markdown (WD-01) |
| Passages from reading | Sources, cards, source cards | Sources |
| A word target | Target budget, target cap, Words & target, "Cut to fit" | Word target (WD-02) |
| Taking the text out | Publish, Export, "Open, save & export", "Take the finished text out" | Publish… for the dialog; "Export…" as its door in File (PB-01) |
| The text that will go out | "the settled text", "active words", "the text as it will print" | "the text as it will print" |
| What is not yet decided | "what's still open", "open takes" | open takes |
| The lists of pieces | Library, Drafts, "Library (2)" counting only drafts | Library; the count says "drafts" or counts all (LB-01) |

Other lines worth a rewrite, none a finding on its own: "Write_On — Alternative control, not version control" in the save status (PG-02 replaces it); Publish's subtitle on the hosted app ("copy it, save a file, or send it to your blog or LinkedIn") leaves out the page; the Checks section speaks of "its own building physics and Passivhaus list", which is the owner's field and not every writer's; "Unless you tick this, signing out leaves your drafts on this device, where anyone who uses this browser can read them until another account signs in" (26 words) could lead with the consequence.

### What could go (review-scope)

Unmeasured: there is no usage data, so "would anyone miss it?" is the owner's judgement. Ranked by surface removed for least loss:

1. File's eight export entries (PB-01): nothing lost, Publish has them all.
2. The "View: …" message (PG-03) and the "Session:" line (WD-02): nothing lost.
3. Source in the bar (WD-01): one click further for the few who edit Markdown.
4. Settings' rare options (SE-01): the owner's to name.
5. Board appears twice (the view switch and Tools › Board…), Read aloud and Outline twice (Tools and the foot of the draft), Time-Lapse twice (Tools and the word count): each is one entry that could go from Tools. Noted, not raised as a finding: the second place is where a keyboard user finds it.

## 4. The findings

Every finding's picture, options and standards are in `summary.json` and on the decisions page. In short, most important first:

| Id | Sev. | What is wrong | Recommended |
|---|---|---|---|
| PH-01 | P2 | No Find, Replace, Table, Citation or Paragraph notes on a phone or upright iPad | C: a "Search commands" row in More, and Find… by name (S) |
| LB-01 | P2 | Search looks only in the open list: "No drafts match" for a finished piece | B: search all three lists at once (M) |
| PG-01 | P3 | Below 1240 px: More, Tools and File together, the view switch inside More | A: keep the switch, fold Sources and Source into Tools (S) |
| WD-01 | P3 | "Sources" beside "Source" | C: "Markdown", and in Tools (S) |
| PB-01 | P3 | File's exports and Publish's, in different words | A: File keeps one "Export…" (S) |
| AC-01 | P3 | Joining happens inside "Settings" and ends in Account settings | A: "Join Write_On", ending with "Start writing" (S) |
| PG-02 | P3 | The save status never says where the words are, or that they are not backed up | A: place and backup in the popout (S) |
| PB-03 | P3 | A missing @name is explained at the foot of the dialog | A: under the field, saying what to do (S) |
| PH-03 | P3 | Format opens over the Lab on a phone | A: Format goes back to the page first (S) |
| PH-04 | P3 | The bar's title field is 13.5 px on a phone | A: 16 px by touch, with a check (S) |
| SE-01 | P3 | 79 options in Settings (the owner's to choose) | A: fold the rare ones away (M) |
| PB-02 | P4 | Publish's four tabs wrap on a phone; a tick box strays | A: shorter names on a phone (S) |
| WD-02 | P4 | "0 of 11 Long sentences", "budget" and "cap", "+1 edits" | B: reword, and drop the session line (S) |
| PG-03 | P4 | "View: Review" messages stack | A: none while the switch is on screen (S) |

From the audit, measured and not raised as findings, with the reason: the page title has no border (`visual.field-boundary`) and a placeholder for a label (`form.placeholder-as-label`): it is the page's heading, typed in place, and the bar's copy is named "Document title"; three icon-only buttons in the bar (`behaviour.icon-only`): each is named for a screen reader and has a tooltip, and Settings and Focus mode are words in More; touch targets of 36 px on the "New here?" line (K1 saw this; above WCAG's 24 px); 42 to 52% of spacings off a 4 px scale (`system.spacing-scale`): polish, and consistent by eye.

## 5. The work, ranked

Each is one pull request.

1. **Everything reachable by touch** (routine): PH-01, PH-03, PH-04.
2. **Find it again, and know where it is kept** (routine): LB-01, PG-02.
3. **One name and one way out** (routine): WD-01, PB-01, WD-02, PG-03.
4. **The bar between a phone and a wide window** (routine): PG-01.
5. **Joining and publishing on the hosted app** (routine): AC-01, PB-03, PB-02.
6. **Settings, pruned** (design; waits for the owner's choice): SE-01.

## 6. The December reviews, since

Stream #259 records every card of the reviews of 23 December (74 cards), 24 December (16), the open questions of 25 December (31) and the last questions of 27 December (44) as answered, and every one chosen for building as merged by 29 December (K8, #412). None is carried into this review's list. What this review saw of them, in the running app:

| From | What was decided | Seen on 29 December |
|---|---|---|
| FW-01, ED-04 | A blank page first, caret in the title; tour and sample in one line | Done: seen at all three sizes |
| FW-02 | "Where you left off" on | Done: the line appears after a reload |
| FW-04 | Write first; no counts in Write | Done |
| FW-09, OQ-03 | Review opens the Lab; offered at the foot of the draft | Done |
| FW-13, FW-15 | Copy or save first; "Mark as finished" after a way out; a finished page says when and how | Done |
| ED-11, ED-12 | The tablet bar; Settings as a list on a phone | Done |
| ED-10 | 44 px rows on a phone | Done where measured (the bar, More, the Library, the Lab's actions) |
| HO-05 | "Saved on this device only · Sign in to sync" | Done |
| HO-13, HE-04 | The address before publishing; Preview | Done: the address is shown and editable. Preview not opened |
| HE-06, fq-26 | "What your account holds", Sync now | Done |
| HO-09 | Passkeys can be named | Done: Rename is there; a first passkey is still "Passkey 1" until renamed |
| HO-07 | Errors under their field | Done for joining and sign-in. The page tab's @name was outside it: PB-03 |
| fq-22 | The Library's search at 16 px | Done. The bar's title was outside it: PH-04 |
| OQ-09 | A finished page is read-only | Seen as finished with the Lab and views aside; editing was not tried |

Not re-checked here (no desktop app, no device, or not opened): every EL and EE card, DR-01 to DR-05, the Board, tables, citations, print, CriticMarkup (K5, K7, K8), Readwise, source cards.

Recorded in the stream as left, and still left: the Board in the saved file (fq-12), restyling the drawing canvas (fq-14), Readwise with a real account (fq-17), Pencil notes (DR-04), Word and PDF (EN-03), all backlog or dropped by the owner; and three things "seen and not done": the "New here?" line over the Library's rows on a phone (K1; not reproduced with two drafts), strikethrough over several paragraphs (K4), a browser remembering a draft's file across a reload (K5). For the owner alone, by the stream: the server jobs (fq-04) and the sitting on a real iPhone and iPad (fq-10).
