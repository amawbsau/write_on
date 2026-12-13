# Code blocks, nested lists, start numbers and strikethrough in the working .md

**Status: accepted, 13 December 2026.** The owner's decision of 13 December 2026 is recorded in issue #21 ("Owner decisions", "Markdown formats (M2)"); slice M2 brings it. Task lists and tables are not part of it (backlog, #91).

## Context

M1 checked every Markdown format the app had. M2 adds the ones it lacked: fenced code blocks, lists nested with Tab and Shift+Tab, a numbered list's own start number, strikethrough, and bare web addresses linked as they are typed. Each changes what the working `.md`, the file people keep, holds, which is hard to change once files exist in it (`docs/WORKFLOW.md`, "Asking the owner").

## Decisions

1. **CommonMark's own syntax, nothing of Write_On's.** A code block is a fenced block, ```` ```lang ```` … ```` ``` ````, with a longer fence when the code holds one; `~~~` fences are read too. Strikethrough is `~~words~~` (GitHub's). A bare address is stored as an ordinary link, `[https://example.com](https://example.com)`, so nothing new is needed to read it.
2. **Strikethrough and ghosts stay apart.** A ghost is `{~~words~~}`, read before anything else; strikethrough is `~~words~~` with no braces around it. On the page struck words keep full ink with a line through them and ghosted words are dimmed without one, so ghosting needed no new look.
3. **A nested item is written four spaces in a level, three levels at most.** Four spaces nest under `- `, `1. ` and `10. ` alike in CommonMark and Pandoc. Reading, two spaces or more past the item above nest, so two-space files from elsewhere read as nested too. In the draft's data a block carries `indent: 1` or `2`, absent at the top level.
4. **A numbered list keeps the number its first item was written with**, in the page and in every export (`start` on that block, absent when it is 1); the items after it count on from it. Typing `3. ` starts a list at 3 unless it continues the list above.
5. **A code block's text is kept exactly**: nothing in it is read as Markdown, alternatives, notes or typography; its language is `lang` on the block. On the page a paragraph that is ```` ``` ```` and a language becomes a code block on Enter; Enter on an empty last line leaves it.
6. **Older files read and write as before**, with one change the owner asked for: a numbered list that started at a number other than 1 used to be renumbered from 1, and now keeps its number.

## Consequences

- Every export carries the formats: clean Markdown as written above; Word with a Code paragraph style, three list levels and each numbered list's start; LaTeX (article and Tufte) with `verbatim`, nested `itemize`/`enumerate`, `\setcounter` for a start and ulem's `\sout` (the package only when something is struck); HTML (the page and Ghost) with `<pre><code class="language-…">`, nested lists, `<ol start>` and `<s>`. LinkedIn takes no markup: code keeps its lines, list items are indented three spaces a level and numbered items keep their numbers, and struck words are plain words.
- A file that held a line opening with three backticks, `~~words~~`, or list items indented under others now shows those as code, struck words or nested items. Those are their meanings in CommonMark, so such text was already meant that way.
