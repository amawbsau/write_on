# Design audit

## 127-0-0-1-8081 (laptop)

http://127.0.0.1:8081/

**0 high, 5 medium, 1 low.** 4 choices on the first screen, 1 fields, 3 font sizes, 0 text colours, 52% of spacing off scale, 29 words, 1 screens tall, layout shift 0.013, chrome 8% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `behaviour.icon-only` | "Focus mode" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Focus mode <br>`button#chromeToggleBtn` |
| 4 | medium | `behaviour.icon-only` | "Open settings" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Open settings <br>`button#settingsBtn` |
| 5 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 6 | low | `system.spacing-scale` | 52% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×25, 6.5px×14, 3px×12, 9px×8, 5px×2, 10px×2, 18px×1, 22px×1 |

## localhost-8080 (laptop)

http://localhost:8080/

**0 high, 5 medium, 1 low.** 4 choices on the first screen, 1 fields, 3 font sizes, 0 text colours, 52% of spacing off scale, 29 words, 1 screens tall, layout shift 0.013, chrome 8% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `behaviour.icon-only` | "Focus mode" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Focus mode <br>`button#chromeToggleBtn` |
| 4 | medium | `behaviour.icon-only` | "Open settings" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Open settings <br>`button#settingsBtn` |
| 5 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 6 | low | `system.spacing-scale` | 52% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×25, 6.5px×14, 3px×12, 9px×8, 5px×2, 10px×2, 18px×1, 22px×1 |

## 127-0-0-1-8081 (tablet)

http://127.0.0.1:8081/

**0 high, 3 medium, 14 low.** 4 choices on the first screen, 1 fields, 2 font sizes, 0 text colours, 42% of spacing off scale, 22 words, 1 screens tall, layout shift 0.012, chrome 5% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 4 | low | `system.spacing-scale` | 42% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×13, 6.5px×6, 3px×4, 10px×4, 5px×2, 18px×1, 22px×1, 38px×1 |
| 5 | low | `behaviour.small-target` | Target is 106×27px on a touch screen; fingers need about 44px | Library (2) <br>`button#draftsMenuBtn` |
| 6 | low | `behaviour.small-target` | Target is 30×32px on a touch screen; fingers need about 44px | Saved just now <br>`button#saveNib` |
| 7 | low | `behaviour.small-target` | Target is 331×26px on a touch screen; fingers need about 44px | Document title <br>`input#docTitleInput` |
| 8 | low | `behaviour.small-target` | Target is 60×24px on a touch screen; fingers need about 44px | 0 words <br>`button#statsPillBtn` |
| 9 | low | `behaviour.small-target` | Target is 44×34px on a touch screen; fingers need about 44px | More writing tools <br>`button#mobileMoreBtn` |
| 10 | low | `behaviour.small-target` | Target is 37×25px on a touch screen; fingers need about 44px (and 6 more like this) | Lab <br>`button#labToggleBtn` |
| 11 | low | `copy.vague-action` | Button label does not say what will happen; name the outcome with a verb and its object, such as "Save project" | More <br>`button#mobileMoreBtn` |

## localhost-8080 (tablet)

http://localhost:8080/

**0 high, 3 medium, 14 low.** 4 choices on the first screen, 1 fields, 2 font sizes, 0 text colours, 42% of spacing off scale, 22 words, 1 screens tall, layout shift 0.012, chrome 5% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 4 | low | `system.spacing-scale` | 42% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×13, 6.5px×6, 3px×4, 10px×4, 5px×2, 18px×1, 22px×1, 38px×1 |
| 5 | low | `behaviour.small-target` | Target is 106×27px on a touch screen; fingers need about 44px | Library (2) <br>`button#draftsMenuBtn` |
| 6 | low | `behaviour.small-target` | Target is 30×32px on a touch screen; fingers need about 44px | Saved just now <br>`button#saveNib` |
| 7 | low | `behaviour.small-target` | Target is 331×26px on a touch screen; fingers need about 44px | Document title <br>`input#docTitleInput` |
| 8 | low | `behaviour.small-target` | Target is 60×24px on a touch screen; fingers need about 44px | 0 words <br>`button#statsPillBtn` |
| 9 | low | `behaviour.small-target` | Target is 44×34px on a touch screen; fingers need about 44px | More writing tools <br>`button#mobileMoreBtn` |
| 10 | low | `behaviour.small-target` | Target is 37×25px on a touch screen; fingers need about 44px (and 6 more like this) | Lab <br>`button#labToggleBtn` |
| 11 | low | `copy.vague-action` | Button label does not say what will happen; name the outcome with a verb and its object, such as "Save project" | More <br>`button#mobileMoreBtn` |

## 127-0-0-1-8081 (mobile)

http://127.0.0.1:8081/

**0 high, 3 medium, 7 low.** 4 choices on the first screen, 1 fields, 2 font sizes, 0 text colours, 33% of spacing off scale, 17 words, 1 screens tall, layout shift 0, chrome 15% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 4 | low | `visual.body-text-size` | 1 field uses text under 16px on a phone; iOS zooms the page when one is focused | 13.5px <br>`input#docTitleInput` |
| 5 | low | `system.spacing-scale` | 33% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×5, 5px×4, 3px×2, 10px×2, 18px×2, 22px×1 |
| 6 | low | `behaviour.small-target` | Target is 262×41px on a touch screen; fingers need about 44px | Heading 1 <br>`div#editorContainer > div.wo-block.is-todays-ink > div.wo-heading > div.wo-editable` |
| 7 | low | `behaviour.small-target` | Target is 98×36px on a touch screen; fingers need about 44px | Take the tour <br>`button#startOfferTourBtn` |
| 8 | low | `behaviour.small-target` | Target is 96×36px on a touch screen; fingers need about 44px | Open the sample draft <br>`button#startOfferSampleBtn` |
| 9 | low | `behaviour.small-target` | Target is 36×36px on a touch screen; fingers need about 44px | Close <br>`button#startOfferCloseBtn` |
| 10 | low | `copy.vague-action` | Button label does not say what will happen; name the outcome with a verb and its object, such as "Save project" | More <br>`button#mobileMoreBtn` |

## localhost-8080 (mobile)

http://localhost:8080/

**0 high, 3 medium, 7 low.** 4 choices on the first screen, 1 fields, 2 font sizes, 0 text colours, 33% of spacing off scale, 17 words, 1 screens tall, layout shift 0, chrome 15% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 4 | low | `visual.body-text-size` | 1 field uses text under 16px on a phone; iOS zooms the page when one is focused | 13.5px <br>`input#docTitleInput` |
| 5 | low | `system.spacing-scale` | 33% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×5, 5px×4, 3px×2, 10px×2, 18px×2, 22px×1 |
| 6 | low | `behaviour.small-target` | Target is 262×41px on a touch screen; fingers need about 44px | Heading 1 <br>`div#editorContainer > div.wo-block.is-todays-ink > div.wo-heading > div.wo-editable` |
| 7 | low | `behaviour.small-target` | Target is 98×36px on a touch screen; fingers need about 44px | Take the tour <br>`button#startOfferTourBtn` |
| 8 | low | `behaviour.small-target` | Target is 96×36px on a touch screen; fingers need about 44px | Open the sample draft <br>`button#startOfferSampleBtn` |
| 9 | low | `behaviour.small-target` | Target is 36×36px on a touch screen; fingers need about 44px | Close <br>`button#startOfferCloseBtn` |
| 10 | low | `copy.vague-action` | Button label does not say what will happen; name the outcome with a verb and its object, such as "Save project" | More <br>`button#mobileMoreBtn` |

## 127-0-0-1-8081 (zoom200)

http://127.0.0.1:8081/

**0 high, 3 medium, 6 low.** 4 choices on the first screen, 1 fields, 2 font sizes, 0 text colours, 33% of spacing off scale, 17 words, 1 screens tall, layout shift 0, chrome 30% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 4 | low | `system.spacing-scale` | 33% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×5, 5px×4, 3px×2, 10px×2, 18px×2, 22px×1 |
| 5 | low | `behaviour.small-target` | Target is 512×41px on a touch screen; fingers need about 44px | Heading 1 <br>`div#editorContainer > div.wo-block.is-todays-ink > div.wo-heading > div.wo-editable` |
| 6 | low | `behaviour.small-target` | Target is 98×36px on a touch screen; fingers need about 44px | Take the tour <br>`button#startOfferTourBtn` |
| 7 | low | `behaviour.small-target` | Target is 96×36px on a touch screen; fingers need about 44px | Open the sample draft <br>`button#startOfferSampleBtn` |
| 8 | low | `behaviour.small-target` | Target is 36×36px on a touch screen; fingers need about 44px | Close <br>`button#startOfferCloseBtn` |
| 9 | low | `copy.vague-action` | Button label does not say what will happen; name the outcome with a verb and its object, such as "Save project" | More <br>`button#mobileMoreBtn` |

## localhost-8080 (zoom200)

http://localhost:8080/

**0 high, 3 medium, 6 low.** 4 choices on the first screen, 1 fields, 2 font sizes, 0 text colours, 33% of spacing off scale, 17 words, 1 screens tall, layout shift 0, chrome 30% of the first screen.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | medium | `visual.field-boundary` | The field's edge contrasts 1:1 with the page; a field needs a border or fill of at least 3:1 to be seen as a field | Document title <br>`input#docTitleInput` |
| 2 | medium | `behaviour.icon-only` | "Saved just now" is an icon with no visible word in the navigation; label it, as icons alone are guessed wrongly | Saved just now <br>`button#saveNib` |
| 3 | medium | `form.placeholder-as-label` | Placeholder is the only visible label; it disappears on typing. Put a label above the field | Untitled draft <br>`input#docTitleInput` |
| 4 | low | `system.spacing-scale` | 33% of margins, paddings and gaps are off a 4px scale; spacing from a short scale looks deliberate | 6px×5, 5px×4, 3px×2, 10px×2, 18px×2, 22px×1 |
| 5 | low | `behaviour.small-target` | Target is 512×41px on a touch screen; fingers need about 44px | Heading 1 <br>`div#editorContainer > div.wo-block.is-todays-ink > div.wo-heading > div.wo-editable` |
| 6 | low | `behaviour.small-target` | Target is 98×36px on a touch screen; fingers need about 44px | Take the tour <br>`button#startOfferTourBtn` |
| 7 | low | `behaviour.small-target` | Target is 96×36px on a touch screen; fingers need about 44px | Open the sample draft <br>`button#startOfferSampleBtn` |
| 8 | low | `behaviour.small-target` | Target is 36×36px on a touch screen; fingers need about 44px | Close <br>`button#startOfferCloseBtn` |
| 9 | low | `copy.vague-action` | Button label does not say what will happen; name the outcome with a verb and its object, such as "Save project" | More <br>`button#mobileMoreBtn` |

## Across pages (laptop)

| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | low | `structure.page-title` | 2 different screens share the tab title "Untitled draft — Write_On"; name each screen | http://127.0.0.1:8081/ \| http://localhost:8080/ |

## Across pages (tablet)

| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | low | `structure.page-title` | 2 different screens share the tab title "Untitled draft — Write_On"; name each screen | http://127.0.0.1:8081/ \| http://localhost:8080/ |

## Across pages (mobile)

| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | low | `structure.page-title` | 2 different screens share the tab title "Untitled draft — Write_On"; name each screen | http://127.0.0.1:8081/ \| http://localhost:8080/ |

## Across pages (zoom200)

| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | low | `structure.page-title` | 2 different screens share the tab title "Untitled draft — Write_On"; name each screen | http://127.0.0.1:8081/ \| http://localhost:8080/ |
