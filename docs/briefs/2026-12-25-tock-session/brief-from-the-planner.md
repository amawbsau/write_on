# Brief for Write_On: open ready for a ninety-minute session, in the check-in's look

From the planner session (`amawbsau/gwilym-2027`), 25 December 2026, at the owner's request. The owner's decisions are marked **Decided**. Everything else is a proposal for Write_On's own session to accept or change.

## Goal

The weekly check-in (the owner's planner app) has a button, **Write for 90 minutes**. It opens Write_On at:

```
<Write_On's address, or a draft's own link>?session=90
```

Write_On should open from that address ready to write for ninety minutes, and look like part of the same family as the check-in and Tock.

Nothing is shared between the two apps beyond that link. The check-in does not read Write_On's writing log, and Write_On sends it nothing. **Decided:** the session is still recorded through Tock, as other focused work is.

## What is wanted

1. **A 90-minute sprint.** **Decided:** add 90 to the sprint lengths (`LENGTHS` in `src/sprints.js`, today 15, 25 and 45).

2. **`?session=90` opens Write_On in that configuration.** Proposed behaviour:
   - the Write view, with the toolbar stepped back as the focus view does;
   - a sprint of the named length offered, and started by one action or by the first keystroke, not by the page merely loading. A session should not start counting while you are still looking for your place;
   - the parameter removed from the address once read, so a reload does not start another;
   - any length that is not one of the sprint lengths ignored, the page opening as usual;
   - the same on the hosted app, the standalone file and the desktop app, and nothing sent anywhere because of it.
   The page already reads `location.hash` for invitation links (`src/account-ui.js`), so a query parameter avoids that.

3. **A theme matching the check-in**, light and dark. By ADR 0036 this is one row in `SettingsView.THEMES` and its tokens. A trial in a scratch copy took one row and a block copied from `gwilym-light` with these values; a screenshot is in `docs/mockups/write-on-tock-theme.png` of the planner's repository.

   | Role | Light | Dark |
   |---|---|---|
   | Paper (`--wo-bg`, `--wo-chrome`) | `#faf6ee` | `#171512` |
   | Sheet, popover | `#ffffff` | `#211e1a` |
   | Ink | `#1d1a16` | `#f3eee4` |
   | Muted ink | `#6f675c` | `#a39a8c` |
   | Border | `#e6dfd2` | `#353028` |
   | Accent (controls, links) | the ink | the ink |
   | Highlight (`--wo-hl`), washes, badges | `#ffd75e` | `#ffd75e`, with `#1d1a16` text on it |

   Pairing: the sans face (Inter), size 19. These are Tock's own colours (`ui/Theme.kt` in `amawbsau/time-tracker`). Which Write_On role each belongs to was my guess and needs a designer's eye, the dark theme especially: I did not build it.

## Added 25 December: a theme for the visit, and what the theme needs beyond colour

**Decided by the owner:** "I would like a transient theme set on arrival, so visually it's the same." The check-in's link is now

```
…?session=90&theme=tock&back=<the check-in's address>
```

4. **`theme=tock` applies the matching theme for that visit only.** It is not saved to the settings, does not sync, and the next ordinary opening shows the writer's own theme. It follows the device's light or dark. Any other value is ignored.

5. **`back=` names where the writer came from.** Proposed: when it is an `https` address, the sprint's result and the focus view offer one quiet link, "Back to the check-in", showing the host. Never followed automatically, and ignored if it is not `https`.

### What the theme needs to sit beside the check-in

I tried each of these in the scratch copy. Before and after are in `docs/mockups/write-on-theme-additions.png`: the page, the Lab, and Publish over the Library.

| # | Addition | How, in the trial | Why |
|---|---|---|---|
| a | **Inter for the interface and the page** | `--wo-font-sans` and `--wo-editor-font` set to Inter for this theme | The check-in and Tock use Inter for everything. Write_On's "sans" is the system face, and it ships Alegreya Sans, IBM Plex Mono and Caveat but **not Inter**, so the look changes from device to device. This means shipping Inter (OFL; Tock already carries it). It is the largest single difference. |
| b | **Rounder corners** | `--wo-radius-sm: 10px`, `--wo-radius: 14px`, `--wo-radius-lg: 20px`; the sheet at 20px; buttons and the view switch as pills | The check-in's cards are 20px, fields 14px, buttons pills. Write_On's tokens are 4, 6 and 8. About 89 radii in the stylesheets are literal numbers and do not follow the tokens. |
| c | **The active view marked in yellow** | `.wo-mode-btn[aria-checked="true"]` on `--wo-hl` | The check-in marks the section you are in with the highlighter, not with a white pill. |
| d | **Place names with the highlighter mark** | Drawer and dialog titles (Library, The Lab, Publish) set heavy, on `--wo-hl`, turned one degree | Every screen title in Tock and the check-in has it. It is the family's signature. Not on the draft's own title: that is the writer's, not the app's. |
| e | **Heavier, tighter headings on the page** | `h1` at 800 with −0.03em, `h2` at 700 with −0.02em | Matches the check-in's titles. |
| f | **Flat cards** | `--wo-shadow-sm: none` on the sheet | The check-in has borders and no shadows. |
| g | **The goal and sprint bars in amber** | `#f2a600` (Tock's fourth series colour) | With the accent set to ink they are thin black lines. Plain `#ffd75e` is too pale on the paper at 2px. |
| h | **Section labels** | 12px, 600, 0.8px tracking | As the check-in's "MINIMUMS", "PEOPLE". |

Known fault in my trial: in Publish, making the title an inline block lets the subtitle run on beside it. It needs its own line.

Not tried, and worth a look: the dark theme; a phone; the sprint's own dialog and result; the Board and drawing place; whether Lab findings should take Tock's category colours (blue, orange, pink) in place of red for everything.

## Out of scope

- Reading or writing Write_On's data from the check-in. No token, no API change.
- Embedding Write_On in the check-in, or the reverse.
- Making the Tock theme the default.

## Acceptance checks

1. Opening `…/?session=90` with a draft stored shows that draft in the Write view with the toolbar stepped back, and a 90-minute sprint ready.
2. The sprint does not start until the writer acts; once started it runs 90 minutes and ends in the usual one-line result, logged as any sprint is.
3. After the page has read the parameter, the address no longer carries it, and a reload opens Write_On as usual.
4. `?session=17` and `?session=abc` open Write_On as usual.
5. A draft's own link with `?session=90` added opens that draft, not another.
6. The new theme passes the same visual and contrast checks as the five existing ones, in light and dark.
8. Arriving with `theme=tock` shows the theme; the stored theme is unchanged, and opening Write_On again without it shows the stored theme.
9. `back=` with an `http` or malformed address shows no link.
7. Settings › Goals & habits offers 90 beside 15, 25 and 45, and a stored 90 survives a reload and a sync.

## Questions for the owner, if Write_On's session needs them

- Does a draft have a stable link today that the check-in can store on a Work bet? If not, the button opens Write_On's front page and you pick the draft.
