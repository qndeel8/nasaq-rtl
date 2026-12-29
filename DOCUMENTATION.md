# AI Chat RTL Text Direction — Developer Documentation

This document explains what the extension does, how it is built, why it is built that way, and how to maintain it when the supported sites change. It also records the changelog.

---

## 1. Purpose

AI chat interfaces (Claude.ai, ChatGPT, Gemini, GenSpark, NotebookLM / Gemini Notebook, Google Antigravity, Google AI Studio) render every paragraph left-to-right by default. Arabic and mixed Arabic/English answers therefore appear left-aligned with broken punctuation order. This extension detects the language of each text block and sets the correct `dir` attribute (`rtl` or `ltr`) so the browser lays the text out properly.

Design goals:

- Never break the host page's React/Angular state (no re-rendering, no DOM replacement, attribute changes only).
- Keep working when the host site restyles itself (rely on HTML tags, not on generated CSS class names, wherever possible).
- Handle streaming responses (text that arrives word by word).
- Never touch code blocks.

---

## 2. File layout

| File | Role |
|---|---|
| `manifest.json` | Manifest V3. Declares the sites the extension runs on, injects `content.js` + `styles.css`, registers the background worker, and points to the icons via the `icons` field. |
| `background.js` | Injects the content script into tabs that were already open when the extension was installed, updated, or granted site access, so those tabs do not need a reload. |
| `content.js` | All logic: language detection, `dir` assignment, MutationObserver for live updates. |
| `styles.css` | Alignment rules keyed off the `dir` attribute. |
| `icons/` | Extension icons (16, 48, 128 px). |
| `README.md`, `README.en.md` | The project page and installation guide, in Arabic and English. |
| `docs/images/` | Images used by the two README files. |
| `LICENSE` | MIT license. |
| `DOCUMENTATION.md` | This file. |

There is no build step and no bundler. Permissions are `scripting` and `activeTab` (both used only by `background.js`), plus host permissions identical to the content-script matches. Load the folder directly as an unpacked extension.

---

## 3. How it works

### 3.1 Injection (`manifest.json`)

The content script runs at `document_idle` on every URL matching the `matches` list. **If the current page URL does not match one of those patterns, nothing runs at all**, and you will not even see the initialization log in the console. This is the first thing to check when the extension "stops working" on a site (see the 1.3.0 changelog entry).

Current match list:

```
https://claude.ai/*
https://genspark.ai/*
https://www.genspark.ai/*
https://notebooklm.google.com/*     (legacy NotebookLM domain, now redirects)
https://notebook.google.com/*       (Gemini Notebook, since July 2026)
https://notebook.google/*           (short domain, redirects)
https://chatgpt.com/*               (ChatGPT, since 1.4.0)
https://chat.openai.com/*           (legacy ChatGPT domain, redirects)
https://gemini.google.com/*         (Gemini, since 1.4.0)
https://antigravity.google.com/*    (Google Antigravity web agent, since 1.7.0)
https://aistudio.google.com/*       (Google AI Studio, since 1.8.0)
https://www.google.com/search*      (Google AI Mode, since 1.5.0; only URLs with udm=50)
https://google.com/search*          (same)
```

Google is a separate `content_scripts` entry with `include_globs: ["*udm=50*"]`, so ordinary result pages never load the script or the stylesheet. `content.js` also re-checks `udm=50` on every pass (`isActiveOnThisPage`).

**"I have to reload the tab before it works."** If clicking the toolbar icon shows Chrome's *"Reload this page to apply your updated settings on this site"*, the extension's site access is set to *On click* (or the site is not allowed). Chrome then withholds the content script until the user clicks, and asks for a reload after that. Fix it at `chrome://extensions` → the extension → *Details* → *Site access* → *On all sites* (meaning all sites in the list above, not the whole web). Since 1.5.0 `background.js` also injects into the current tab when the icon is clicked, and into open tabs when access is granted, so the reload is usually not needed even in *On click* mode.

### 3.2 Which elements are targeted (`content.js`)

Two categories:

1. **Standard block tags**: `P, LI, H1–H6, BLOCKQUOTE, TABLE, TH, TD, DT, DD` (`TEXT_BLOCK_ELEMENTS` set, and the selector string in `processContainer`). These cover Claude.ai, ChatGPT, Gemini, and GenSpark, which render Markdown into normal HTML.
2. **Site-specific containers**: some sites wrap body text in a `div` instead of a block tag. These live in the `CUSTOM_BLOCK_SELECTORS` array, which `isCustomBlock(el)` matches against and `processContainer` appends to its selector string. Current entries:
   - `div.paragraph` — NotebookLM / Gemini Notebook renders each paragraph as `<div class="paragraph"><span>…</span></div>`.
   - `div.follow-up-text` — Gemini renders its follow-up suggestion line here.
   - `[data-testid="user-message-content"] > div` — Google Antigravity's user message. The text sits in inline spans under this div, and the site's own `dir="auto"` picks LTR for a message that opens in English even when most of it is Arabic. Its alignment is set inline by `applyTextDirection`, so it has no CSS rule.

   Adding a container means adding one selector to that array plus a matching CSS rule in `styles.css`.

3. **Implicit blocks** (since 1.4.3): elements that hold a line of text without being a block tag or a known container. Claude's step cards render each step as `<span>title</span><span>body</span>` inside a flex column; the browser blockifies those spans, so each one owns a full line while matching no selector at all. `isImplicitBlock(el)` recognises them by inspecting the layout instead of the markup: the element is a `SPAN` or `DIV`, holds Arabic text in a direct child text node, and its computed `display` is not `inline*`, `contents`, or `none`. No selector list to maintain, so a card UI that changes its class names keeps working.

   These are inferred rather than known to be paragraphs, so `planInferredBlock` is deliberately one-way for them: it only ever sets `dir="rtl"`, and never writes `ltr`/`auto` onto host markup that was already laying out correctly. It also leaves `text-align` alone unless the host set an explicit `left` — a computed value of `start` already follows the `dir` we just set, and a centered title should stay centered.

4. **Leaf blocks** (since 1.5.0, Google AI Mode only, `USE_LEAF_BLOCKS`): Google renders its answer as obfuscated divs and sets its own `dir` on the whole reply, sometimes wrongly (a shared Arabic thread came back as `dir="ltr"`). `isLeafBlock` picks every `SPAN`/`DIV` that generates a block box and has no block-level child box. Children with `display: contents` are looked through, because Google wraps the whole reply that way. Each leaf is judged on its own text in **both** directions, so English source cards stay LTR inside an Arabic answer and Arabic paragraphs go RTL inside a reply Google marked LTR.

Implicit and leaf blocks are measured first and written after (`planInferredBlock` → `applyInferredBlock`). Alternating `getComputedStyle` reads with `dir` writes forced a style recalculation per element: ~460 ms for one pass over a Google AI Mode thread, ~90 ms in two phases.

Elements that are never modified: `PRE, CODE, TEXTAREA, INPUT, BUTTON, A, SPAN` (`IGNORE_ELEMENTS`), plus anything with a `<pre>` or `<code>` ancestor. This protects code blocks and the user's input box.

**App chrome is skipped** (since 1.5.0): anything inside `UI_CHROME_SELECTOR` (`nav`, `[role=navigation]`, menus, listboxes, tooltips, Claude's `[data-testid="sidebar"]`, ChatGPT's `#app-shell-sidebar`, Gemini's side navigation, AI Studio's `ms-playground-toolbar`). The sidebar chat list is made of `<li>` items, and before this they got `dir` plus the paragraph styles (right alignment, `line-height: 1.8`), which bent the sidebar out of shape. Inferred blocks inside controls (`CONTROL_SELECTOR`: buttons, tabs, menu items, options) are skipped too.

### 3.3 Direction detection (`determineDirection`)

Input: the element's full `textContent`. Output: `'rtl'`, `'ltr'`, or `null`.

1. Find the first Latin or Arabic letter (`/[A-Za-z؀-ۿ]/`).
2. If it is Arabic → `rtl`. A paragraph that opens in Arabic is treated as Arabic regardless of what follows.
3. If it is Latin → count words containing Arabic letters vs. words containing Latin letters. If Arabic words are ≥ 20 % of the total (`ARABIC_WORD_RATIO_THRESHOLD`) → `rtl`, otherwise `ltr`.
4. If there are no letters at all (numbers, symbols, empty) → `null`, and the caller falls back to `dir="auto"`.

Why not just use `dir="auto"` everywhere? Because the browser's `auto` heuristic looks only at the first strongly-directional character. A paragraph like `Python هي لغة برمجة…` would render LTR. The word-ratio rule fixes that.

### 3.4 Applying the result (`applyTextDirection`)

- Skips ignored tags and code-block descendants.
- Computes the target direction.
- Writes `dir` only if it differs from the current value (avoids needless mutations and MutationObserver echo).
- For any `CUSTOM_BLOCK_SELECTORS` container it also sets inline `style.textAlign`, because some host stylesheets set `text-align` with higher specificity than the extension's CSS can override via `:dir()`.

### 3.5 Keeping up with streaming (`MutationObserver`)

On init the whole `document.body` is processed once. Then a single `MutationObserver` watches `document.body` with `childList`, `subtree`, and `characterData`.

- Added element nodes → processed as a container (the node itself plus any target descendants).
- Added/changed text nodes → their parent is processed. Some sites nest the text one level deeper (NotebookLM uses `span > div.paragraph`), so the code also walks up with `closest(CUSTOM_BLOCK_SELECTORS.join(', '))`.

All mutations within one frame are collected in a `Set` and flushed in a single `requestAnimationFrame` callback (`scheduleProcess` / `flushPendingNodes`). This keeps CPU usage low during fast token streaming and deduplicates repeated hits on the same element. Each node is processed in its own `try`, so one failure does not drop the rest of the batch.

A **settle pass** (since 1.5.0) re-processes the whole page 400 ms after a burst of mutations ends, and at least every 2 s while one keeps going. It also runs when a hidden tab becomes visible (`requestAnimationFrame` does not fire in hidden tabs) and on `popstate`. It catches anything the incremental path missed, which before needed a page reload.

**Re-injection.** `background.js` may inject `content.js` into a page where an older copy already runs (content scripts outlive an extension reload). Each copy writes its own token to `document.documentElement.dataset.aiChatRtlInstance`; a copy that finds a different token there disconnects its observer and stops.

### 3.6 Styling (`styles.css`)

- `p[dir="rtl"], li[dir="rtl"], …` → `text-align: right !important`, `unicode-bidi: isolate`, slightly larger `line-height` for Arabic readability. Before 1.5.0 these used `:dir(rtl)`, which also matches every element that only *inherits* RTL, so on a page that is RTL by its own design (Google AI Mode, an Arabic UI) they restyled elements the extension never touched.
- `p[dir="ltr"], …` → `text-align: left !important`.
- `pre, code` → forced `direction: ltr` as a safety net.
- `code:not(pre code)` → `unicode-bidi: plaintext` (since 1.8.1). Inline code is isolated from the sentence around it and takes its direction from its own text. Do not go back to `embed` here: it lets the code's LTR direction leak onto neighbouring brackets.
- `ul:has(> li[dir="rtl"])`, same for `ol` → swap list padding to the right side.
- `ms-cmark-node > :is(ul, ol)…` → list padding for AI Studio, whose own list padding is more specific than the generic rule.
- `.system-instructions-card .subtitle` → AI Studio's system instructions preview. It is prose inside a `<button>`, which `content.js` skips, so `unicode-bidi: plaintext` resolves its direction in CSS alone.
- `div.paragraph[dir=…]` and `div.follow-up-text[dir=…]` → same rules for the custom containers, using attribute selectors instead of `:dir()` because the attribute is set dynamically. Keep this list in sync with `CUSTOM_BLOCK_SELECTORS`.

---

## 4. Maintenance guide

### 4.1 "The extension stopped working on site X" — checklist

1. **Open DevTools → Console on the site.** Look for `[AI Chat RTL] Extensions initialized…`.
   - **Not present** → the content script is not injected. Almost always the site's domain changed or it redirects to a new domain. Check the address bar, then add the new pattern to `matches` in `manifest.json`. You can confirm a redirect without logging in:
     ```bash
     curl -sI https://old-domain.example/ | grep -i location
     ```
   - **Present** → the script runs but does not find the right elements. Go to step 2.
2. **Inspect a chat paragraph** (right-click → Inspect). Note the tag and class names wrapping a single paragraph of the assistant's reply.
   - If it is a standard tag (`p`, `li`, …) but has no `dir` attribute, something is stripping or overriding it; check for a `dir` set higher up or CSS `direction` rules with `!important`.
   - If it is a new custom container (e.g. `div.message-text`), add its selector to `CUSTOM_BLOCK_SELECTORS` in `content.js` and a matching attribute rule in `styles.css`. No other code change is needed.
3. **Check the text-node path.** If text streams into a nested `span` inside the new container, update the `closest(...)` lookup in `processNode`.
4. **Reload the extension** at `chrome://extensions` (Reload button) and hard-refresh the site.

### 4.2 Adding a new site

1. Add its URL pattern(s) to `matches` in `manifest.json`. Include both `www` and bare domains if applicable.
2. Load the site, inspect how a reply paragraph is rendered.
3. If it uses standard tags, you are done.
4. Otherwise add a container matcher as described in 4.1 step 2.
5. Bump `version` in `manifest.json` and add a changelog entry below.

### 4.3 Tuning detection

- The Arabic-word threshold is `ARABIC_WORD_RATIO_THRESHOLD` (currently `0.2`), used by `determineDirection`. Raise it to be more conservative (fewer paragraphs flip to RTL), lower it to be more aggressive. It only applies to blocks that *start* with a Latin letter; anything starting with an Arabic letter is RTL unconditionally.
- The Unicode range `؀-ۿ` covers Arabic, Persian, and Urdu letters. To support Hebrew add `֐-׿` to both regexes.

### 4.4 Things to avoid

- Do not replace or clone nodes. Framework reconciliation will either revert the change or throw.
- Do not set `dir` on `SPAN` or `A`; it fragments inline bidi runs and breaks punctuation placement.
- Do not process on every mutation synchronously; keep the `requestAnimationFrame` batching.
- Keep `host_permissions` identical to the content-script matches. They exist only so `background.js` can inject into already-open tabs; do not widen them.

### 4.5 Manual test cases

After any change, verify on each site:

| Input | Expected |
|---|---|
| Pure Arabic paragraph | Right-aligned, RTL |
| Pure English paragraph | Left-aligned, LTR |
| `Python هي لغة برمجة قوية وسهلة` | RTL (Arabic ratio ≥ 20 %) |
| `The word سلام means peace in Arabic` | LTR (Arabic ratio < 20 %) |
| Code block containing Arabic comments | Unchanged, LTR |
| Bulleted list in Arabic | Bullets on the right, items right-aligned |
| Long streamed answer | Direction applied while streaming, no flicker |
| Typing Arabic in the input box | Input box untouched by the extension |

---

## 5. Icon

The icon is a pilcrow (¶, the paragraph mark) whose stem bends into a left-pointing arrow: the universally recognized "right-to-left text direction" symbol from Google Docs / Word / Material Icons, fused into one shape so it reads as a product identity rather than a toolbar button. White glyph on deep teal `#07726C`, rounded-square shape, two colors only, so it stays legible at 16 px in both light and dark browser toolbars.

Files in `icons/`:

| File | Use |
|---|---|
| `icon16.png` | Browser toolbar |
| `icon48.png` | Extensions management page |
| `icon128.png` | Chrome Web Store / install dialog |
| `icon-source-512.png` | Master raster; regenerate smaller sizes from this |

How it was made (2026-09-04): concepts were generated with the Google Antigravity CLI (`agy`, `generate_image` tool), using a brief that required a flat two-color mark legible at 16 px. The chosen "fused" concept was then edited deterministically with Pillow: a thin horizontal background-colored cut was drawn across the long stem at the height where the short stem ends, so both stems terminate on one line and the arrow starts just below them, and the 16/48/128 sizes were produced with Lanczos resampling. The generator outputs raster JPG only; there is no vector source. To regenerate sizes from the master:

```bash
python -c "from PIL import Image; im=Image.open('icons/icon-source-512.png'); [im.resize((s,s),Image.LANCZOS).save(f'icons/icon{s}.png') for s in (16,48,128)]"
```

---

## 6. Changelog

### 1.9.0 — 2026-12-30

**First public release.**

- Removed the experimental support for the Claude sidebar in Google Docs, Sheets and Slides, which did not work, along with its host permissions.
- Added the README and the MIT license, and corrected the Arabic-word threshold in this document (20 %, not 40 %).

### 1.8.1 — 2026-12-29

**Fix: brackets and word order around inline code in Arabic text (all sites).**

- `styles.css` forced `unicode-bidi: embed` with `direction: ltr` on every `<code>`. In an Arabic line such as "`المجموع:` (`B1`): …" the brackets between two code chips resolved to LTR, so they flipped and the chips swapped places; Arabic text inside a chip also had its colon on the wrong side. Inline code now uses `unicode-bidi: plaintext`. Code blocks (`<pre>`) are unchanged.
- Verified on the reported Antigravity conversation (74 inline code chips) by injecting the rule. Not yet verified with the updated extension loaded, or on the other sites.

### 1.8.0 — 2026-12-22

**New: Google AI Studio (`aistudio.google.com`).**

- Added `https://aistudio.google.com/*` to `host_permissions` and the main `content_scripts` entry.
- Messages are standard `p`/`h3` Markdown inside `display: contents` `<ms-cmark-node>` wrappers, so the existing tag matching covers them.
- The prompt title is an `<h1>` inside the top toolbar; `ms-playground-toolbar` was added to `UI_CHROME_SELECTOR` so it is left alone.
- Added CSS for Arabic lists and for the system instructions preview card (see section 3.6). The prompt box and the system instructions editor are not touched.
- Verified on a live Arabic conversation by injecting a condensed copy of the logic and CSS: 400 blocks resolved to `rtl`, the title was untouched, and list padding was checked with a temporary test list. Not yet verified with the packaged extension loaded, with a reply streaming in, or on a real list or table.

### 1.7.0 — 2026-11-30

**New: Google Antigravity (`antigravity.google.com`).**

- Added `https://antigravity.google.com/*` to `host_permissions` and the main `content_scripts` entry.
- Agent replies are standard `p`/`li` Markdown. Antigravity puts `dir="auto"` on each one, which follows the first strong character, so a line that opens in English ("Verified: الأوامر …") came out LTR and scrambled; the extension's word-ratio rule now overrides it.
- Added the user message container to `CUSTOM_BLOCK_SELECTORS` (see section 3.2).
- No new chrome selectors were needed: the sidebar is `[role="navigation"]` and the title breadcrumb is a `<nav>`, both already skipped. The Lexical input box is not touched.
- Verified on a live conversation by injecting the updated logic with Arabic test text: the mixed reply bullet and the user bubble resolve to `rtl`, English blocks stay `ltr`, and the sidebar, breadcrumb and input box are left alone. Not yet verified with the packaged extension loaded or with a reply streaming in.

### 1.5.1 — 2026-10-10

**Fix: Gemini replies were no longer processed at all.**

- **The extension was switched off on Gemini and NotebookLM.** The Google AI Mode check `IS_GOOGLE` was `/(^|\.)google\.[a-z.]+$/`, which also matches `gemini.google.com` and `notebooklm.google.com`. On those hosts `isActiveOnThisPage` then required `udm=50` in the URL and returned false, so the script loaded and did nothing (0 of 287 paragraphs marked on the reported conversation). It now matches only Google Search's own host (`google.<tld>` / `www.google.<tld>`).
- `UI_CHROME_SELECTOR` listed Gemini's `side-navigation-v2`, but that element wraps the whole app (sidebar *and* conversation), so every reply counted as app chrome and was skipped. Replies still looked right only where Gemini set `dir="rtl"` on the reply itself; a reply that opens in English (e.g. "Your DOCX file is ready" above an Arabic body) got `dir="ltr"` from Gemini and rendered left-aligned and scrambled. Only the drawer itself (`bard-sidenav`, `mat-sidenav`) is listed now. Verified on that conversation: 515 blocks processed, the Arabic body of the last reply renders RTL, sidebar untouched.

### 1.5.0 — 2026-10-03

**New: Google AI Mode. Fix: sidebars, and tabs that needed a reload.**

- **Google AI Mode** (`google.com/search?…&udm=50`) is now supported. On a real Arabic thread the user's question rendered scrambled, and in the shared copy of the same thread Google marked the whole Arabic answer `dir="ltr"`. The answer has no usable tags, so the new leaf-block rule (section 3.2, item 4) judges every line-owning block on its own text, in both directions. Verified on that thread: every paragraph and list item renders with its first word at the right edge and list numbers on the right; the English question and source cards stay LTR.
- **Google AI Mode question bubble**: when an answer is Arabic, Google sets `dir="rtl"` on the row holding the answer and the sources panel, which swaps them (answer right, sources left), but leaves the question block above in its LTR spot, so the user's bubble sat on top of the sources panel. `alignGoogleQuestionBlocks` (run on every full pass, Google only) finds that block by layout (the nearest earlier box before an RTL flex row) and pushes it to the end of the row with `margin-left: auto`, only when the answer column ends visibly to its right, and undoes the change if the edges do not line up afterwards. Verified on a shared thread: the block moved from x 268–920 to 716–1368, exactly over the answer.
- **Sidebars**: chat titles in Claude's and ChatGPT's sidebars are `<li>` items, so they got `dir` plus the paragraph styles and the list went out of shape. App chrome (`UI_CHROME_SELECTOR`) is now skipped entirely, and `styles.css` keys off the `dir` attribute rather than `:dir()`. Verified on claude.ai: the 5 Arabic sidebar titles are skipped, and all 24 Arabic blocks in the conversation are still processed.
- **"Needs a reload"**: the usual cause is Chrome's site access set to *On click* (see 3.1). Added `background.js`, which injects into the clicked tab and into open tabs on install, update, or newly granted access, plus a settle pass and per-node error isolation in `content.js` (see 3.5).
- Implicit and leaf blocks are now measured before any write (one Google pass went from ~460 ms to ~90 ms).
- New permissions: `scripting`, `activeTab`, and host permissions equal to the content-script matches. Chrome may ask to re-approve the extension after this update because Google search was added.

### 1.4.3 — 2026-09-06

**Fix: Claude's step cards rendered Arabic in visual gibberish.**

- Found on a live Arabic conversation: the numbered "steps" card Claude renders after a web search kept the page's LTR base direction, so every step read with its full stop on the wrong end (`.لهذه الخطوة تحديدًا …`) and the text hugged the left edge, while the ordinary paragraphs above and below it were correct.
- The cause is that the card puts each step's title and body in a bare `<span>`, and `SPAN` is on the never-touch list — for good reason, since setting `dir` on a span inside a sentence fragments the bidi run. But these spans are flex items, which the browser blockifies: each owns a whole line, so it is a paragraph in every way except its tag.
- Rather than adding another class selector that breaks on the next redesign, `isImplicitBlock` now asks the layout: a `SPAN` or `DIV` with Arabic text of its own and a non-inline computed `display` is treated as a block. Spans inside a paragraph stay `display: inline` and are still skipped, so the old warning still holds.
- The new path only ever pushes an element to RTL, and only overrides `text-align` when the host set an explicit `left`, so centered titles stay centered and English UI is left untouched.
- `processNode` now walks from a changed node up to the nearest block that owns its line (up to five levels), which also covers text streaming into an inline span inside a real paragraph.
- Verified live on claude.ai on the reported conversation, in both the single-step card and the expanded "View all steps" list; 14 spans picked up `dir="rtl"` and none needed an inline `text-align` override.


### 1.4.2 — 2026-09-06

**Fix: Arabic tables rendered with left-to-right columns and ragged cells.**

- Direction was only ever resolved per cell, and never on the `<table>` itself. Two things went wrong as a result. The table kept the page's LTR base direction, so the row-label column sat on the left instead of the right. And each cell was judged on its own text, so in one real table the cells ended up split across three different values: 17 `rtl`, 6 `ltr`, 9 `auto`. A cell holding only `GA` scored as LTR and hugged the left edge while the cell beside it hugged the right.
- `TABLE` is now a processed block, and `resolveDirection` makes any `TH`/`TD` inherit its table's direction instead of computing its own. The base direction of a table decides the column order, which is a property of the whole table and cannot be derived from a single cell. Latin runs inside an RTL cell still lay out correctly, because that is the bidi algorithm's job, not ours.
- Because a table's Arabic-to-Latin balance shifts while a reply streams, setting a direction on a table now pushes it down to every cell, and text arriving in a cell re-resolves the whole table rather than just that cell.
- `styles.css` gained `table[dir="rtl"]` / `table[dir="ltr"]` rules, which are what actually flip the column order.


### 1.4.1 — 2026-09-06

**Two RTL bugs on Gemini, both found on a live Arabic conversation.**

- Headings that begin with a Latin product name were left-aligned. `Mixpanel مقارنة بـ Google Analytics (GA4)` is 2 Arabic words out of 6, which fell under the old `0.4` threshold and was classified LTR. Arabic technical writing is dense with Latin product names, so the threshold moved to `0.2` and is now the named constant `ARABIC_WORD_RATIO_THRESHOLD`. Verified against seven cases, including English sentences containing a single Arabic word, which still resolve to LTR.
- Gemini's follow-up suggestion line rendered in scrambled visual order because it lives in `div.follow-up-text`, which no matcher covered, so it kept the page's LTR base direction.
- Refactor: `isNotebookLMParagraph` became `isCustomBlock`, driven by the `CUSTOM_BLOCK_SELECTORS` array. Adding a site-specific container is now one selector plus one CSS rule.


### 1.4.0 — 2026-09-06

**Added ChatGPT and Gemini support.**

- Added `https://chatgpt.com/*`, `https://chat.openai.com/*` (legacy, redirects), and `https://gemini.google.com/*` to `content_scripts.matches`.
- No script or CSS changes: both sites render Markdown replies into standard `<p>`, `<li>`, headings, and tables, which the existing `TEXT_BLOCK_ELEMENTS` matcher already handles.
- Not verified in this release: rendering on a live logged-in session. If a paragraph stays left-aligned, open DevTools and check that the initialization log appears (section 4.1 step 1), then inspect the reply container (step 2).

### 1.3.2 — 2026-09-04

- Fix: the manifest had no `icons` field, so Chrome showed a gray placeholder letter instead of the icon. Added `icons` (16/48/128). Whenever the icon does not appear after a reload, check this field first.

### 1.3.1 — 2026-09-04

- New icon set (16/48/128) plus a 512 px master. See section 5 for the design and the generation process.

### 1.3.0 — 2026-09-04

**Fix: extension no longer ran on NotebookLM.**

- Root cause: In July 2026 Google rebranded NotebookLM to *Gemini Notebook* and moved it to `notebook.google.com`. The old `notebooklm.google.com` now returns a `301` redirect to the new domain. The manifest only matched the old domain, so the content script was never injected on the page the user actually lands on.
- Change: added `https://notebook.google.com/*` and `https://notebook.google/*` to `content_scripts.matches`. The legacy pattern is kept for safety.
- Not verified in this release: whether the Gemini Notebook chat still renders paragraphs as `div.paragraph > span`. If alignment is still wrong after this update, follow section 4.1 step 2 to find the new container and add a matcher.
- Updated the manifest description to mention Gemini Notebook.

### 1.2.0

- Added NotebookLM support via the `div.paragraph` container matcher and matching CSS rules.
- Added inline `text-align` for NotebookLM paragraphs to beat host stylesheet specificity.

### 1.1.0

- Added GenSpark support (`genspark.ai`, `www.genspark.ai`).
- Added `requestAnimationFrame` batching for MutationObserver callbacks.

### 1.0.0

- Initial release for Claude.ai: tag-based targeting, word-ratio direction detection, MutationObserver for streaming.
