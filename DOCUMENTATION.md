# Nasaq RTL: developer documentation

This document explains what the extension does, how it is built, why it is built that way, and how to maintain it when the supported sites change. Changes per version are in [CHANGELOG.md](CHANGELOG.md).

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
| `lib/` | The direction logic as a standalone library: language detection, `dir` assignment, live updates. See [lib/README.md](lib/README.md). |
| `content.js` | What is specific to the supported sites: their containers, sidebars, and Google AI Mode. Starts the library. |
| `styles.css` | Alignment rules keyed off the `dir` attribute. |
| `icons/` | Extension icons (16, 48, 128 px). |
| `README.md`, `README.en.md` | The project page and installation guide, in Arabic and English. |
| `docs/images/` | Images used by the two README files. |
| `CHANGELOG.md` | What changed in each version. |
| `LICENSE`, `NOTICE` | Apache 2.0 license and the attribution that redistributors must keep. `lib/` holds copies for the npm package. |
| `CITATION.cff` | Adds "Cite this repository" on GitHub. |
| `DOCUMENTATION.md` | This file. |

The extension loads `lib/nasaq-rtl.global.js`, which is generated from `lib/index.js`. After editing `index.js`, run `npm run build` in `lib/`; a test fails if you forget. There is no other build step. Permissions are `scripting` and `activeTab` (both used only by `background.js`), plus host permissions identical to the content-script matches. Load the folder directly as an unpacked extension.

---

## 3. How it works

### 3.1 Injection (`manifest.json`)

The content script runs at `document_idle` on every URL matching the `matches` list. **If the current page URL does not match one of those patterns, nothing runs at all**, and you will not even see the initialization log in the console. This is the first thing to check when the extension "stops working" on a site; NotebookLM broke this way when it moved to a new domain.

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

### 3.2 Which elements are targeted (`lib/index.js`)

Four kinds of element:

1. **Standard block tags**: `P, LI, H1–H6, BLOCKQUOTE, TABLE, TH, TD, DT, DD` (`TEXT_BLOCKS`). These cover Claude.ai, ChatGPT, Gemini, and GenSpark, which render Markdown into normal HTML.
2. **Site-specific containers**: some sites wrap body text in a `div` instead of a block tag. These live in the `SITE_BLOCKS` array in `content.js`, which is passed to the library as `blocks`. Current entries:
   - `div.paragraph` — NotebookLM / Gemini Notebook renders each paragraph as `<div class="paragraph"><span>…</span></div>`.
   - `div.follow-up-text` — Gemini renders its follow-up suggestion line here.
   - `[data-testid="user-message-content"] > div` — Google Antigravity's user message. The text sits in inline spans under this div, and the site's own `dir="auto"` picks LTR for a message that opens in English even when most of it is Arabic. Its alignment is set inline by the library, so it has no CSS rule.

   Adding a container means adding one selector to that array plus a matching CSS rule in `styles.css`.

3. **Implicit blocks** (since 1.4.3): elements that hold a line of text without being a block tag or a known container. Claude's step cards render each step as `<span>title</span><span>body</span>` inside a flex column; the browser blockifies those spans, so each one owns a full line while matching no selector at all. `isImplicitBlock(el)` recognises them by inspecting the layout instead of the markup: the element is a `SPAN` or `DIV`, holds Arabic text in a direct child text node, and its computed `display` is not `inline*`, `contents`, or `none`. No selector list to maintain, so a card UI that changes its class names keeps working.

   These are inferred rather than known to be paragraphs, so `planInferred` is deliberately one-way for them: it only ever sets `dir="rtl"`, never `ltr`/`auto`, onto host markup that was already laying out correctly. If the text later turns out to be English, the original `dir` is put back. It also leaves `text-align` alone unless the host set an explicit `left` — a computed value of `start` already follows the `dir` we just set, and a centered title should stay centered.

4. **Leaf blocks** (since 1.5.0, Google AI Mode only, the `leafBlocks` option): Google renders its answer as obfuscated divs and sets its own `dir` on the whole reply, sometimes wrongly (a shared Arabic thread came back as `dir="ltr"`). `isLeafBlock` picks every `SPAN`/`DIV` that generates a block box and has no block-level child box. Children with `display: contents` are looked through, because Google wraps the whole reply that way. Each leaf is judged on its own text in **both** directions, so English source cards stay LTR inside an Arabic answer and Arabic paragraphs go RTL inside a reply Google marked LTR.

Implicit and leaf blocks are measured first and written after (`planInferred` → `applyInferred`). Alternating `getComputedStyle` reads with `dir` writes forced a style recalculation per element: ~460 ms for one pass over a Google AI Mode thread, ~90 ms in two phases.

Never modified: `<pre>`, `<code>`, anything inside them (`ALWAYS_SKIP`), inline elements, and plain `<textarea>` and `<input>` fields. Rich text editors built from `<p>` elements do get a direction, so Arabic aligns right while you type in them.

**App chrome is skipped** (since 1.5.0): anything inside the library's `DEFAULT_SKIP` (`nav`, `[role=navigation]`, menus, listboxes, tooltips) or `SITE_CHROME` in `content.js` (Claude's `[data-testid="sidebar"]`, ChatGPT's `#app-shell-sidebar`, Gemini's side navigation, AI Studio's `ms-playground-toolbar`). The sidebar chat list is made of `<li>` items, and before this they got `dir` plus the paragraph styles (right alignment, `line-height: 1.8`), which bent the sidebar out of shape. Inferred blocks inside controls (`CONTROLS`: buttons, tabs, menu items, options) are skipped too.

### 3.3 Direction detection (`detectDirection`)

Input: the element's full `textContent`. Output: `'rtl'`, `'ltr'`, or `null`.

1. Find the first Latin or Arabic letter (`/[A-Za-z\u0600-\u06FF]/`).
2. If it is Arabic → `rtl`. A paragraph that opens in Arabic is treated as Arabic regardless of what follows.
3. If it is Latin → count words containing Arabic letters vs. words containing Latin letters. If Arabic words are ≥ 20 % of the total (the `threshold` option) → `rtl`, otherwise `ltr`.
4. If there are no letters at all (numbers, symbols, empty) → `null`, and the caller falls back to `dir="auto"`.

Why not just use `dir="auto"` everywhere? Because the browser's `auto` heuristic looks only at the first strongly-directional character. A paragraph like `Python هي لغة برمجة…` would render LTR. The word-ratio rule fixes that.

### 3.4 Applying the result (`applyTextBlock`)

- Skips code, menus and sidebars.
- Gives a table one direction and copies it to every cell, because direction decides the column order. A paragraph inside a cell (ChatGPT) keeps its own direction, and the CSS lines it up with its column.
- Computes the target direction.
- Writes `dir` only if it differs from the current value (avoids needless mutations and MutationObserver echo).
- For any custom container it also sets inline `style.textAlign`, because some host stylesheets set `text-align` with higher specificity than the extension's CSS.

### 3.5 Keeping up with streaming (`MutationObserver`)

On init the whole `document.body` is processed once. Then a single `MutationObserver` watches `document.body` with `childList`, `subtree`, and `characterData`.

- Added elements → the nearest block that owns the line is processed, then every target inside the element.
- Added or changed text → the same, starting from its parent (`processChanged`). The enclosing table or custom container is processed too, however deep the text is nested.
- While text is arriving, a block changes direction at most once (`detectWhileStreaming`): one that opened in English needs two Arabic words before it turns, and one that turned stays that way until the settle pass.

All mutations within one frame are collected in a `Set` and flushed in a single `requestAnimationFrame` callback (`queue` / `flush`). This keeps CPU usage low during fast token streaming and deduplicates repeated hits on the same element. Each node is processed in its own `try`, so one failure does not drop the rest of the batch.

A **settle pass** (since 1.5.0) re-processes the whole page 400 ms after a burst of mutations ends and makes the final decision for each block. A long stream also gets a full pass every 2 s. It also runs when a hidden tab becomes visible (`requestAnimationFrame` does not fire in hidden tabs) and on `popstate`. It catches anything the incremental path missed, which before needed a page reload.

**Re-injection.** `background.js` may inject `content.js` into a page where an older copy already runs (content scripts outlive an extension reload). Each copy writes its own token to `document.documentElement.dataset.aiChatRtlInstance`; a copy that finds a different token there disconnects and stops.

### 3.6 Styling (`styles.css`)

- `p[dir="rtl"], li[dir="rtl"], …` → `text-align: right !important`, `unicode-bidi: isolate`, slightly larger `line-height` for Arabic readability. Before 1.5.0 these used `:dir(rtl)`, which also matches every element that only *inherits* RTL, so on a page that is RTL by its own design (Google AI Mode, an Arabic UI) they restyled elements the extension never touched.
- `p[dir="ltr"], …` → `text-align: left !important`.
- `pre, code` → forced `direction: ltr` as a safety net.
- `code:not(pre code)` → `unicode-bidi: plaintext` (since 1.8.1). Inline code is isolated from the sentence around it and takes its direction from its own text. Do not go back to `embed` here: it lets the code's LTR direction leak onto neighbouring brackets.
- `ul:has(> li[dir="rtl"])`, same for `ol` → swap list padding to the right side.
- `ms-cmark-node > :is(ul, ol)…` → list padding for AI Studio, whose own list padding is more specific than the generic rule.
- `.system-instructions-card .subtitle` → AI Studio's system instructions preview. It is prose inside a `<button>`, which `content.js` skips, so `unicode-bidi: plaintext` resolves its direction in CSS alone.
- `div.paragraph[dir=…]` and `div.follow-up-text[dir=…]` → same rules for the custom containers, using attribute selectors instead of `:dir()` because the attribute is set dynamically. Keep this list in sync with `SITE_BLOCKS`.

---

## 4. Maintenance guide

### 4.1 "The extension stopped working on site X" — checklist

1. **Open DevTools → Console on the site.** Look for `[Nasaq RTL] Extension initialized.`.
   - **Not present** → the content script is not injected. Almost always the site's domain changed or it redirects to a new domain. Check the address bar, then add the new pattern to both `matches` and `host_permissions` in `manifest.json`. You can confirm a redirect without logging in:
     ```bash
     curl -sI https://old-domain.example/ | grep -i location
     ```
   - **Present** → the script runs but does not find the right elements. Go to step 2.
2. **Inspect a chat paragraph** (right-click → Inspect). Note the tag and class names wrapping a single paragraph of the assistant's reply.
   - If it is a standard tag (`p`, `li`, …) but has no `dir` attribute, something is stripping or overriding it; check for a `dir` set higher up or CSS `direction` rules with `!important`.
   - If it is a new custom container (e.g. `div.message-text`), add its selector to `SITE_BLOCKS` in `content.js` and a matching attribute rule in `styles.css`. No other code change is needed.
3. **Reload the extension** at `chrome://extensions` (Reload button) and hard-refresh the site.

### 4.2 Adding a new site

1. Add its URL pattern(s) to both `matches` and `host_permissions` in `manifest.json`; the two lists must stay identical. Include both `www` and bare domains if applicable.
2. Load the site, inspect how a reply paragraph is rendered.
3. If it uses standard tags, you are done.
4. Otherwise add a container matcher as described in 4.1 step 2.
5. Bump `version` in `manifest.json` and add an entry to `CHANGELOG.md`.

### 4.3 Tuning detection

- The Arabic-word threshold is `DEFAULT_THRESHOLD` in `lib/index.js` (currently `0.2`), used by `detectDirection`. Raise it to be more conservative (fewer paragraphs flip to RTL), lower it to be more aggressive. It only applies to blocks that *start* with a Latin letter; anything starting with an Arabic letter is RTL unconditionally.
- The Unicode range `U+0600–U+06FF` covers Arabic, Persian, and Urdu letters. To support Hebrew, add `U+0590–U+05FF` to the regexes at the top of `lib/index.js`.

### 4.4 Things to avoid

- Do not replace or clone nodes. Framework reconciliation will either revert the change or throw.
- Do not set `dir` on `SPAN` or `A`; it fragments inline bidi runs and breaks punctuation placement.
- Do not process on every mutation synchronously; keep the `requestAnimationFrame` batching.
- Keep `host_permissions` identical to the content-script matches. They exist only so `background.js` can inject into already-open tabs; do not widen them.

### 4.5 Tests

Run `npm test` in `lib/`. It checks the language detection in Node and the page behavior in an installed Chrome or Edge.

The tests cannot see the real sites, so after any change also verify on each one:

| Input | Expected |
|---|---|
| Pure Arabic paragraph | Right-aligned, RTL |
| Pure English paragraph | Left-aligned, LTR |
| `Python هي لغة برمجة قوية وسهلة` | RTL (Arabic ratio ≥ 20 %) |
| `The word سلام means peace in Arabic` | LTR (Arabic ratio < 20 %) |
| Code block containing Arabic comments | Unchanged, LTR |
| Bulleted list in Arabic | Bullets on the right, items right-aligned |
| Long streamed answer | Direction applied while streaming, no flicker |
| Typing Arabic in the input box | Text is entered normally; in rich editors it aligns right |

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
