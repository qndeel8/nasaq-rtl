# AI Chat RTL Text Direction — Developer Documentation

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
| `content.js` | All logic: language detection, `dir` assignment, MutationObserver for live updates. |
| `styles.css` | Alignment rules keyed off the `dir` attribute. |
| `icons/` | Extension icons (16, 48, 128 px). |
| `README.md`, `README.en.md` | The project page and installation guide, in Arabic and English. |
| `docs/images/` | Images used by the two README files. |
| `CHANGELOG.md` | What changed in each version. |
| `LICENSE` | MIT license. |
| `DOCUMENTATION.md` | This file. |

There is no build step and no bundler. Permissions are `scripting` and `activeTab` (both used only by `background.js`), plus host permissions identical to the content-script matches. Load the folder directly as an unpacked extension.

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

### 3.2 Which elements are targeted (`content.js`)

Four kinds of element:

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

1. Find the first Latin or Arabic letter (`/[A-Za-z\u0600-\u06FF]/`).
2. If it is Arabic → `rtl`. A paragraph that opens in Arabic is treated as Arabic regardless of what follows.
3. If it is Latin → count words containing Arabic letters vs. words containing Latin letters. If Arabic words are ≥ 20 % of the total (`ARABIC_WORD_RATIO_THRESHOLD`) → `rtl`, otherwise `ltr`.
4. If there are no letters at all (numbers, symbols, empty) → `null`, and the caller falls back to `dir="auto"`.

Why not just use `dir="auto"` everywhere? Because the browser's `auto` heuristic looks only at the first strongly-directional character. A paragraph like `Python هي لغة برمجة…` would render LTR. The word-ratio rule fixes that.

### 3.4 Applying the result (`applyTextDirection`)

- Skips ignored tags and code-block descendants.
- Computes the target direction.
- Writes `dir` only if it differs from the current value (avoids needless mutations and MutationObserver echo).
- For any `CUSTOM_BLOCK_SELECTORS` container it also sets inline `style.textAlign`, because some host stylesheets set `text-align` with higher specificity than the extension's CSS.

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
   - **Not present** → the content script is not injected. Almost always the site's domain changed or it redirects to a new domain. Check the address bar, then add the new pattern to both `matches` and `host_permissions` in `manifest.json`. You can confirm a redirect without logging in:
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

1. Add its URL pattern(s) to both `matches` and `host_permissions` in `manifest.json`; the two lists must stay identical. Include both `www` and bare domains if applicable.
2. Load the site, inspect how a reply paragraph is rendered.
3. If it uses standard tags, you are done.
4. Otherwise add a container matcher as described in 4.1 step 2.
5. Bump `version` in `manifest.json` and add an entry to `CHANGELOG.md`.

### 4.3 Tuning detection

- The Arabic-word threshold is `ARABIC_WORD_RATIO_THRESHOLD` (currently `0.2`), used by `determineDirection`. Raise it to be more conservative (fewer paragraphs flip to RTL), lower it to be more aggressive. It only applies to blocks that *start* with a Latin letter; anything starting with an Arabic letter is RTL unconditionally.
- The Unicode range `U+0600–U+06FF` covers Arabic, Persian, and Urdu letters. To support Hebrew, add `U+0590–U+05FF` to every regex in `content.js` that uses the Arabic range.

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
