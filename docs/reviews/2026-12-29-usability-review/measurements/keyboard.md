# Keyboard audit

## 127-0-0-1-8081 (desktop)

http://127.0.0.1:8081/

**8 high, 0 medium, 0 low.** 3 tab stops for 19 visible controls; focus visible on 3 of 3 checked; no main region found; skip link: no; no main action found.


| # | Severity | Rule | Finding | Evidence |
|---|---|---|---|---|
| 1 | high | `behaviour.keyboard-unreachable` | "Library (2)" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. | button <br>`button#draftsMenuBtn` |
| 2 | high | `behaviour.keyboard-unreachable` | "button" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. | button <br>`button#saveNib` |
| 3 | high | `behaviour.keyboard-unreachable` | "Document title" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. | input <br>`input#docTitleInput` |
| 4 | high | `behaviour.keyboard-unreachable` | "Write" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. | button role=radio <br>`div#viewModeSwitch > button.wo-mode-btn` |
| 5 | high | `behaviour.keyboard-unreachable` | "Board" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. | button <br>`button#viewBoardBtn` |
| 6 | high | `behaviour.keyboard-unreachable` | "0 words" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. | button <br>`button#statsPillBtn` |
| 7 | high | `behaviour.keyboard-unreachable` | "Lab" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. | button <br>`button#labToggleBtn` |
| 8 | high | `behaviour.keyboard-unreachable` | "Overflow" can be clicked but Tab never reaches it. Use a real button or link, or give it tabindex="0" and key handling. (and 8 more like this) | button <br>`button#overflowToggleBtn` |
