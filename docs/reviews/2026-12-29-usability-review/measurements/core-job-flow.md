# Flow: core-job-desktop

**Completed.**

| Clicks | Fields filled | Key presses | Screens | Dialogs (in page / browser) | Total wait | Slowest step | Slowest first response | Actions with no visible response |
|---|---|---|---|---|---|---|---|---|
| 7 | 3 | 2 | 4 | 1 / 0 | 1081 ms | 353 ms | 3 ms | 0 |





## Findings

**0 high, 0 medium, 2 low.**

| # | Severity | Rule | Finding | Evidence | Step |
|---|---|---|---|---|---|
| 1 | low | `flow.over-budget` | clicks is 7, over the default budget of 5. Cut steps from the core task rather than raising the budget. | clicks: 7 > 5 |  |
| 2 | low | `flow.over-budget` | screens is 4, over the default budget of 3. Cut steps from the core task rather than raising the budget. | screens: 4 > 3 |  |

## Steps

| # | Step | On screen | Choices offered | Words | First response | Busy shown | Settled | Visible response |
|---|---|---|---|---|---|---|---|---|
| 1 | fill `["role=textbox[name=\"Heading 1\"]","Why I keep a paper notebook"]` — first visit: name the piece | Untitled draft — Write_On | 4 | 29 | 0 ms | 18 ms | 329 ms | change on the page |
| 2 | press `"Enter"` — first visit: to the first paragraph | Why I keep a paper notebook | 1 | 26 | 3 ms | – | 4 ms | focus moved |
| 3 | fill `["#editorContainer .wo-editable >> nth=1","I have tried every notes app there is, and I still carry a paper notebook. It is not nostalgia. I cannot search a notebook, and I have lost two of them on trains."]` — first visit: write | Why I keep a paper notebook | 1 | 26 | 1 ms | 42 ms | 304 ms | change on the page |
| 4 | wait `2500` | Why I keep a paper notebook | 1 | 59 | – | – | 0 ms | yes |
| 5 | click `"#saveNib"` — first visit: is it kept? open the save status | Why I keep a paper notebook | 1 | 59 | 3 ms | – | 5 ms | change on the page |
| 6 | press `"Escape"` | Why I keep a paper notebook | 1 | 62 | 0 ms | – | 1 ms | change on the page |
| 7 | click `"role=button[name=\"Publish…\"]"` — first visit: publish | Why I keep a paper notebook | 1 | 59 | 0 ms | 28 ms | 22 ms | change on the page |
| 8 | click `"role=button[name=\"Copy the text\"]"` — first visit: copy it out | Why I keep a paper notebook | 9 | 181 | 1 ms | – | 19 ms | change on the page |
| 9 | click `"role=button[name=\"Mark as finished\"]"` — first visit: mark as finished | Why I keep a paper notebook | 3 | 70 | 0 ms | 17 ms | 19 ms | change on the page |
| 10 | reload `true` — second visit: come back | Why I keep a paper notebook | 4 | 72 | 107 ms | – | 353 ms | new page painted |
| 11 | click `"#draftsMenuBtn"` — second visit: open the Library | Why I keep a paper notebook | 8 | 99 | 0 ms | 27 ms | 7 ms | change on the page |
| 12 | fill `["#draftsSearchInput","trains"]` — second visit: search for a word in the piece | Why I keep a paper notebook | 15 | 164 | 0 ms | – | 1 ms | focus moved |
| 13 | click `"button.wo-drafts-list-tab >> nth=1"` — second visit: look under Finished | Why I keep a paper notebook | 14 | 123 | 0 ms | – | 3 ms | change on the page |
| 14 | click `".wo-draft-select >> nth=0"` — second visit: open it again | Why I keep a paper notebook | 18 | 166 | 0 ms | – | 14 ms | change on the page |

