/**
 * AI Chat RTL Text Direction Extension
 * 
 * Automatically applies dir="auto" to text elements in AI Chat conversations
 * using MutationObserver to handle real-time streaming updates without breaking React state.
 */

(function () {
  'use strict';

  // The background worker re-injects this script into tabs that were already
  // open when the extension was installed, updated, or granted site access.
  // An older copy may still be running in that tab (content scripts outlive
  // an extension reload), so each copy stamps the page with its own token and
  // stops itself as soon as it sees a newer one.
  const INSTANCE_TOKEN = String(Date.now()) + Math.random().toString(36).slice(2);
  document.documentElement.dataset.aiChatRtlInstance = INSTANCE_TOKEN;

  function isCurrentInstance() {
    return document.documentElement.dataset.aiChatRtlInstance === INSTANCE_TOKEN;
  }

  // ─── Site rules ──────────────────────────────────────────────────────

  // Google is matched for /search only, and even there the extension acts in
  // AI Mode alone (udm=50); ordinary result pages are left untouched. Google
  // can switch between the two without a page load, so this is re-checked on
  // every pass rather than once at startup.
  // Google Search's own host only. Gemini and NotebookLM live on subdomains
  // of google.com too, and matching those turned the extension off there.
  const IS_GOOGLE = /^(www\.)?google\.[a-z.]+$/.test(location.hostname);

  function isActiveOnThisPage() {
    if (!IS_GOOGLE) return true;
    return new URLSearchParams(location.search).get('udm') === '50';
  }

  // Google's AI Mode renders its answer as obfuscated divs, and sets its own
  // dir on the whole reply, sometimes wrongly (a shared Arabic thread came
  // back as dir="ltr"). So there every leaf block (see isLeafBlock) is judged
  // on its own text, in both directions, instead of the one-way implicit
  // block rule used elsewhere.
  const USE_LEAF_BLOCKS = IS_GOOGLE;

  // App chrome around the conversation: sidebars with the chat list, menus.
  // Arabic chat titles in these used to get dir plus the paragraph styles
  // (right alignment, taller line-height), which bent the sidebar out of
  // shape. Nothing inside a match is ever touched.
  const UI_CHROME_SELECTOR = [
    'nav',
    '[role="navigation"]',
    '[role="menu"]',
    '[role="menubar"]',
    '[role="listbox"]',
    '[role="tooltip"]',
    '[data-testid="sidebar"]',    // Claude
    '#app-shell-sidebar',         // ChatGPT
    '#stage-slideover-sidebar',   // ChatGPT (older layout)
    // Gemini. Only the drawer itself: its wrappers (side-navigation-v2,
    // bard-sidenav-container) enclose the conversation too, and listing one
    // of them here silently switched the extension off for every reply.
    'bard-sidenav',
    'mat-sidenav',                // Gemini (Angular Material drawer)
    'ms-playground-toolbar'       // AI Studio (prompt title is an <h1> here)
  ].join(', ');

  function isInUiChrome(el) {
    return el.closest(UI_CHROME_SELECTOR) !== null;
  }

  // Controls whose label happens to be blockified by the host's layout. Only
  // relevant to implicit and leaf blocks; real paragraphs never sit in these.
  const CONTROL_SELECTOR =
    'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"]';

  // We target standard text block elements instead of specific CSS classes
  // This avoids breaking when platforms update their UI.
  const TEXT_BLOCK_ELEMENTS = new Set([
    'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'BLOCKQUOTE', 'TABLE', 'TH', 'TD', 'DT', 'DD'
  ]);

  // Cells never get their own direction; they follow their table. See
  // resolveDirection for why.
  const TABLE_CELL_ELEMENTS = new Set(['TH', 'TD']);

  // Site-specific containers that hold body text but are not standard block tags.
  // Each entry is a CSS selector; keep it in sync with the selector string in
  // processContainer.
  const CUSTOM_BLOCK_SELECTORS = [
    'div.paragraph',        // NotebookLM / Gemini Notebook chat paragraphs
    'div.follow-up-text',   // Gemini follow-up suggestion chips
    // Antigravity user message. The text sits in inline spans under this div;
    // the site's own dir="auto" picks LTR for a message that opens in English
    // even when most of it is Arabic.
    '[data-testid="user-message-content"] > div'
  ];

  /**
   * Checks if an element is one of the site-specific containers above.
   * These are divs, so they need an explicit match instead of a tag lookup.
   */
  function isCustomBlock(el) {
    if (el.tagName !== 'DIV') return false;
    return CUSTOM_BLOCK_SELECTORS.some((sel) => el.matches(sel));
  }

  /**
   * Checks if an element is a targetable text block (standard or site-specific).
   */
  function isTextBlock(el) {
    return TEXT_BLOCK_ELEMENTS.has(el.tagName) || isCustomBlock(el);
  }

  // Share of Arabic words at which a mixed-language block counts as Arabic.
  // Raise it to be more conservative, lower it to be more aggressive.
  const ARABIC_WORD_RATIO_THRESHOLD = 0.2;

  // Elements we should NEVER touch (code blocks, textareas, etc.)
  const IGNORE_ELEMENTS = new Set([
    'PRE', 'CODE', 'TEXTAREA', 'INPUT', 'BUTTON', 'A', 'SPAN'
  ]);

  // Some UI does not render a line of text inside a block tag at all. Claude's
  // step cards put each step's title and body in a bare <span>, and because the
  // container above them is a flex column the browser blockifies those spans:
  // they own a whole line, but match none of the selectors above, so they keep
  // the page's LTR base direction and Arabic punctuation lands on the wrong
  // side. An element counts as one of these "implicit blocks" when it holds
  // Arabic text of its own and its computed display is not inline.
  const ARABIC_CHAR = /[؀-ۿ]/;

  /**
   * True if the element has Arabic text directly inside it (not only in a
   * descendant). Cheap enough to run over every span and div on the page.
   */
  function hasDirectArabicText(el) {
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && ARABIC_CHAR.test(node.nodeValue)) {
        return true;
      }
    }
    return false;
  }

  /**
   * True if the element generates a block-level box. `display: contents` is
   * excluded because such an element has no box of its own; its text is laid
   * out in the parent's line, and that parent is the one that owns direction.
   */
  function isBlockLevel(el) {
    const display = getComputedStyle(el).display;
    return !display.startsWith('inline') && display !== 'contents' && display !== 'none';
  }

  /**
   * Implicit blocks are spans and divs only. Other ignored tags stay ignored:
   * a <button> or <a> label is the host's own layout, and <pre>/<code> must
   * never be touched.
   */
  function isImplicitBlock(el) {
    if (el.tagName !== 'SPAN' && el.tagName !== 'DIV') return false;
    if (isTextBlock(el)) return false; // already handled as a normal block
    if (!hasDirectArabicText(el)) return false;
    if (el.closest(CONTROL_SELECTOR)) return false;
    return isBlockLevel(el);
  }

  const LETTER = /[A-Za-z؀-ۿ]/;

  /**
   * A leaf block is a span or div that generates a block box and whose own
   * children are all inline, i.e. the element that owns a run of lines. Used
   * where the host's markup carries no usable tags (Google AI Mode). Checks
   * are ordered cheapest-first: a wrapper div fails at its first block-level
   * child before its (large) textContent is ever read.
   */
  function isLeafBlock(el) {
    if (el.tagName !== 'SPAN' && el.tagName !== 'DIV') return false;
    if (isTextBlock(el)) return false;
    if (!isBlockLevel(el)) return false;
    if (hasBlockLevelChild(el)) return false;
    if (!LETTER.test(el.textContent)) return false;
    return el.closest(CONTROL_SELECTOR) === null;
  }

  /**
   * True if any child box of the element is block-level. A `display:
   * contents` child has no box, so its own children are looked at instead;
   * Google wraps a whole reply that way, and without this the wrapper looked
   * like a single leaf and got one direction for every paragraph in it.
   */
  function hasBlockLevelChild(el) {
    for (const child of el.children) {
      const display = getComputedStyle(child).display;
      if (display === 'contents') {
        if (hasBlockLevelChild(child)) return true;
      } else if (!display.startsWith('inline') && display !== 'none') {
        return true;
      }
    }
    return false;
  }

  /**
   * Determines the text direction based on the content.
   * 
   * @param {string} text
   * @returns {string|null} 'rtl', 'ltr', or null if undetermined
   */
  function determineDirection(text) {
    if (!text || !text.trim()) return null;
    
    // Find the first letter to see if it's Arabic or English
    const firstLetterMatch = text.match(/[A-Za-z\u0600-\u06FF]/);
    if (!firstLetterMatch) return null;
    
    const isFirstLetterArabic = /[\u0600-\u06FF]/.test(firstLetterMatch[0]);
    
    // Always RTL if the text starts with an Arabic letter
    if (isFirstLetterArabic) {
      return 'rtl';
    }
    
    // If it starts with English, check the ratio of Arabic to Latin words.
    // Technical answers are full of Latin product names inside Arabic
    // sentences ("Mixpanel مقارنة بـ Google Analytics"), so the bar for
    // calling a block Arabic is deliberately low.
    const words = text.split(/\s+/);
    let arabicWordCount = 0;
    let englishWordCount = 0;

    for (const word of words) {
      if (/[؀-ۿ]/.test(word)) {
        arabicWordCount++;
      } else if (/[a-zA-Z]/.test(word)) {
        englishWordCount++;
      }
    }

    const totalWords = arabicWordCount + englishWordCount;
    if (totalWords === 0) return null;

    // If Arabic words are 20% or more, consider the paragraph Arabic
    const arabicRatio = arabicWordCount / totalWords;
    if (arabicRatio >= ARABIC_WORD_RATIO_THRESHOLD) {
      return 'rtl';
    } else {
      return 'ltr';
    }
  }

  /**
   * Decides which direction an element should get.
   *
   * Table cells are the special case. Judging each cell on its own text
   * wrecks the grid: in an Arabic table a cell holding only "GA" scores as
   * LTR and hugs the left edge while the cells beside it hug the right. The
   * base direction of a table also decides the column order, which is a
   * property of the whole table and cannot be derived from one cell. So a
   * cell inherits whatever the table resolved to, and the bidi algorithm
   * still lays out any Latin run inside it correctly.
   *
   * @param {HTMLElement} element
   * @returns {string} 'rtl', 'ltr', or 'auto'
   */
  function resolveDirection(element) {
    if (TABLE_CELL_ELEMENTS.has(element.tagName)) {
      const table = element.closest('table');
      if (table) {
        return determineDirection(table.textContent) || 'auto';
      }
    }
    return determineDirection(element.textContent) || 'auto';
  }

  /**
   * Applies the calculated text direction to a text element.
   * 
   * @param {HTMLElement} element 
   */
  function applyTextDirection(element) {
    if (!element) return;

    // Skip elements we explicitly want to ignore (but allow div.paragraph)
    if (IGNORE_ELEMENTS.has(element.tagName) && !isCustomBlock(element)) return;

    // Check ancestors to ensure we don't mess with code blocks wrapped in a p/div
    if (element.closest('pre') || element.closest('code')) return;
    if (isInUiChrome(element)) return;

    const targetDir = resolveDirection(element);

    // Check if it already has the exact attribute to avoid unnecessary DOM updates
    if (element.getAttribute('dir') !== targetDir) {
      element.setAttribute('dir', targetDir);
      // For custom div containers, also set text-align since the CSS may not
      // pick up :dir() on dynamically set dir attributes in all cases
      if (isCustomBlock(element)) {
        element.style.textAlign = (targetDir === 'rtl') ? 'right' : '';
      }
      // A table's direction is the direction of every cell in it. While a
      // reply streams in, the table's text keeps growing and can cross the
      // Arabic threshold after some cells were already written, so push the
      // new value down instead of leaving those cells stale.
      if (element.tagName === 'TABLE') {
        for (const cell of element.querySelectorAll('th, td')) {
          if (cell.getAttribute('dir') !== targetDir) {
            cell.setAttribute('dir', targetDir);
          }
        }
      }
    }
  }

  /**
   * Works out what an inferred block (an implicit block, or a leaf block on
   * Google) should get, without writing anything. Kept apart from the write
   * so processContainer can measure every element first and write after:
   * interleaving getComputedStyle reads with dir writes forces a style
   * recalculation per element, which cost ~460 ms on one Google page versus
   * ~70 ms in two phases.
   *
   * Implicit blocks are guessed at rather than known to be paragraphs, so
   * for them the rule is one-way (`twoWay` false): only push to RTL, never
   * write `ltr` onto host markup that was already laying out correctly. Leaf
   * blocks are judged both ways because Google sets its own, sometimes
   * wrong, direction on the whole reply.
   *
   * @param {HTMLElement} element
   * @param {boolean} twoWay
   * @returns {{element: HTMLElement, dir: string, alignRight: boolean} | null}
   */
  function planInferredBlock(element, twoWay) {
    if (element.closest('pre') || element.closest('code')) return null;
    if (isInUiChrome(element)) return null;
    const dir = determineDirection(element.textContent);
    if (!dir || (!twoWay && dir !== 'rtl')) return null;

    // `text-align: start` follows the dir, and a centered title should stay
    // centered, so only an explicit left alignment needs an override.
    const alignRight = dir === 'rtl' && !element.style.textAlign &&
      getComputedStyle(element).textAlign === 'left';
    return { element, dir, alignRight };
  }

  /**
   * Writes a plan from planInferredBlock. A right alignment we add is marked
   * so it can be taken back if streaming text later tips the block to LTR.
   */
  function applyInferredBlock({ element, dir, alignRight }) {
    if (element.getAttribute('dir') !== dir) {
      element.setAttribute('dir', dir);
    }
    if (alignRight) {
      element.style.textAlign = 'right';
      element.dataset.aiChatRtlAligned = '';
    } else if (dir === 'ltr' && 'aiChatRtlAligned' in element.dataset) {
      element.style.textAlign = '';
      delete element.dataset.aiChatRtlAligned;
    }
  }

  /**
   * Plans the element if it is an inferred block on this site, else null.
   */
  function planIfInferredBlock(el) {
    if (USE_LEAF_BLOCKS) {
      return isLeafBlock(el) ? planInferredBlock(el, true) : null;
    }
    return isImplicitBlock(el) ? planInferredBlock(el, false) : null;
  }

  /**
   * Applies direction to the nearest block that owns this element's line:
   * the element itself, or the closest ancestor that is a text block or an
   * inferred block. Used when text streams into an inline span whose parent
   * is the real paragraph.
   *
   * @param {HTMLElement} el
   */
  function applyToNearestBlock(el) {
    let node = el;
    for (let depth = 0; node && node !== document.body && depth < 5; depth++) {
      if (isTextBlock(node)) {
        applyTextDirection(node);
        return;
      }
      const isInferred = USE_LEAF_BLOCKS ? isLeafBlock(node) : isImplicitBlock(node);
      if (isInferred) {
        const plan = planInferredBlock(node, USE_LEAF_BLOCKS);
        if (plan) applyInferredBlock(plan);
        return;
      }
      node = node.parentElement;
    }
  }

  /**
   * Processes all block-level children of a node.
   * 
   * @param {HTMLElement | Document} container 
   */
  function processContainer(container) {
    if (!container || !container.querySelectorAll) return;

    // Spans and divs that turned out to be blocks (Claude's step cards,
    // Google's AI Mode answer, and any similar card UI) are found by
    // inspecting the layout, not by matching a selector. Measure them all
    // before anything below writes a dir (see planInferredBlock).
    const plans = [];
    for (const el of container.querySelectorAll('span, div')) {
      const plan = planIfInferredBlock(el);
      if (plan) plans.push(plan);
    }

    // Includes the site-specific containers listed in CUSTOM_BLOCK_SELECTORS
    const elements = container.querySelectorAll(
      'p, li, h1, h2, h3, h4, h5, h6, blockquote, table, th, td, ' +
        CUSTOM_BLOCK_SELECTORS.join(', ')
    );
    for (const el of elements) {
      applyTextDirection(el);
    }

    for (const plan of plans) {
      applyInferredBlock(plan);
    }
  }

  /**
   * Processes a newly added or modified node.
   * 
   * @param {Node} node 
   */
  function processNode(node) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      // The node itself may be the block that owns a line of text, or an
      // inline piece of one; either way the direction belongs on the nearest
      // enclosing block.
      applyToNearestBlock(node);

      // Process any target children inside it
      processContainer(node);
    } else if (node.nodeType === Node.TEXT_NODE) {
      // If a text node was added/changed (like streaming into an existing <p>),
      // ensure its parent has the correct direction
      const parent = node.parentElement;
      if (parent && isTextBlock(parent)) {
        applyTextDirection(parent);
      }
      // Some sites nest the text inside a span (NotebookLM renders
      // span > div.paragraph), so walk up to the nearest custom container.
      if (parent) {
        const customBlock = parent.closest(CUSTOM_BLOCK_SELECTORS.join(', '));
        if (customBlock) {
          applyTextDirection(customBlock);
        }
        // Text landing in a cell changes the whole table's balance of Arabic
        // to Latin, so re-resolve the table rather than just this cell.
        const table = parent.closest('table');
        if (table) {
          applyTextDirection(table);
        }
      }
    }
  }

  // ─── Google AI Mode: question placement ──────────────────────────────

  /**
   * Google lays out each AI Mode turn as a question block above a flex row
   * holding the answer column and the sources panel. When the answer is
   * Arabic, Google sets dir="rtl" on that row, which swaps the answer to the
   * right and the sources to the left, but the question block above keeps
   * its LTR position: it stays over the left part of the page and the user's
   * bubble lands on top of the sources panel. This moves the question block
   * to the end of the row so it sits over the answer again.
   *
   * Found by layout rather than class names: an RTL flex row, the question
   * block being the nearest earlier box in the same turn. It only acts when
   * the answer column visibly ends to the right of the question block, and
   * undoes itself if the move did not line them up.
   */
  function alignGoogleQuestionBlocks() {
    for (const row of document.querySelectorAll('div[dir="rtl"]')) {
      if (getComputedStyle(row).display !== 'flex') continue;
      const question = findPrecedingBox(row);
      if (!question || 'aiChatRtlMoved' in question.dataset) continue;

      const columns = [...row.children].filter((c) => c.getBoundingClientRect().width > 0);
      if (columns.length < 2) continue;
      // The answer is the widest column; the sources panel is narrower.
      const answer = columns.reduce((a, b) =>
        b.getBoundingClientRect().width > a.getBoundingClientRect().width ? b : a);
      const answerBox = answer.getBoundingClientRect();
      const questionBox = question.getBoundingClientRect();
      if (answerBox.right - questionBox.right < 8) continue;

      question.style.marginLeft = 'auto';
      question.style.marginRight = '0';
      question.dataset.aiChatRtlMoved = '';
      if (Math.abs(question.getBoundingClientRect().right - answerBox.right) > 8) {
        question.style.marginLeft = '';
        question.style.marginRight = '';
      }
    }
  }

  /**
   * The nearest box-generating element before `el` in document order among
   * the siblings of `el` and of its next few ancestors, looking through
   * `display: contents` wrappers.
   */
  function findPrecedingBox(el) {
    let node = el;
    for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
      for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
        const box = lastBox(sib);
        if (box) return box;
      }
    }
    return null;
  }

  function lastBox(el) {
    const display = getComputedStyle(el).display;
    if (display === 'none') return null;
    if (display !== 'contents') return el.getBoundingClientRect().height > 0 ? el : null;
    for (let child = el.lastElementChild; child; child = child.previousElementSibling) {
      const box = lastBox(child);
      if (box) return box;
    }
    return null;
  }

  // ─── MutationObserver with requestAnimationFrame debouncing ────────────

  let pendingNodes = new Set();
  let rafScheduled = false;
  let observer = null;

  // A full pass over the page shortly after each burst of changes settles.
  // The incremental path works from individual mutations and can miss a
  // block (a framework re-render that swaps a subtree after our pass, a node
  // that threw); this catches it without needing a reload. Capped so a reply
  // that streams for a long time still gets a full pass every two seconds.
  const SETTLE_DELAY_MS = 400;
  const SETTLE_MAX_WAIT_MS = 2000;
  let settleTimer = null;
  let settleDeadline = 0;

  function scheduleSettlePass() {
    const now = Date.now();
    if (!settleTimer) settleDeadline = now + SETTLE_MAX_WAIT_MS;
    clearTimeout(settleTimer);
    const delay = Math.max(0, Math.min(SETTLE_DELAY_MS, settleDeadline - now));
    settleTimer = setTimeout(runSettlePass, delay);
  }

  function runSettlePass() {
    settleTimer = null;
    if (!stillInCharge() || !isActiveOnThisPage()) return;
    processFullPage();
  }

  function processFullPage() {
    processContainer(document.body);
    if (IS_GOOGLE) alignGoogleQuestionBlocks();
  }

  /**
   * False once a newer copy of this script has taken over the page (see
   * INSTANCE_TOKEN); this copy then disconnects and goes quiet.
   */
  function stillInCharge() {
    if (isCurrentInstance()) return true;
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(settleTimer);
    return false;
  }

  function flushPendingNodes() {
    rafScheduled = false;
    const nodes = Array.from(pendingNodes);
    pendingNodes.clear();
    if (!stillInCharge() || !isActiveOnThisPage()) return;

    for (const node of nodes) {
      // One bad node must not drop the rest of the batch.
      try {
        processNode(node);
      } catch (err) {
        console.warn('[AI Chat RTL] Skipped a node:', err);
      }
    }
    scheduleSettlePass();
  }

  function scheduleProcess(node) {
    // To prevent storing too many nodes, if node is a text node we store its parent element
    const targetNode = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!targetNode) return;

    pendingNodes.add(targetNode);
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(flushPendingNodes);
    }
  }

  function onMutation(mutations) {
    for (const mutation of mutations) {
      if (mutation.type === 'childList') {
        for (const addedNode of mutation.addedNodes) {
          scheduleProcess(addedNode);
        }
      } else if (mutation.type === 'characterData') {
        scheduleProcess(mutation.target);
      }
    }
  }

  // ─── Initialization ──────────────────────────────────────────────────

  function init() {
    if (!isCurrentInstance()) return;

    // Process everything currently on the page
    if (isActiveOnThisPage()) {
      processFullPage();
    }

    // Watch for chat streaming and UI updates
    observer = new MutationObserver(onMutation);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    // requestAnimationFrame does not run in a hidden tab, so anything that
    // arrived while the tab was in the background is caught here at the latest.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') scheduleSettlePass();
    });
    window.addEventListener('popstate', scheduleSettlePass);

    console.log('[AI Chat RTL] Extensions initialized with robust dir="auto" methodology.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
