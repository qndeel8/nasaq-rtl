/*! Nasaq RTL | Copyright 2026 Abdulrahman H. Qndeel | Apache-2.0 */
// Generated from index.js by scripts/build.mjs. Do not edit.
(function () {
'use strict';

/**
 * Fixes the direction of Arabic, and mixed Arabic and English, in rendered
 * HTML. It only writes attributes and inline alignment; it never replaces or
 * moves nodes, so it can run next to React, Vue, Angular or plain HTML.
 */

const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;
const LETTER = /[A-Za-z\u0600-\u06FF]/;

const DEFAULT_THRESHOLD = 0.2;

// While text is still arriving, a block that opened in English needs this many
// Arabic words before it turns RTL. One early Arabic word in an English
// sentence would otherwise flip the block to RTL and back.
const MIN_ARABIC_WORDS_WHILE_STREAMING = 2;

const TEXT_BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, table, th, td, dt, dd';

// Never touched: code, and anything the page opts out.
const ALWAYS_SKIP = 'pre, code, [data-nasaq-skip]';

// The page around the text. Restyling these bends the host's layout.
const DEFAULT_SKIP =
  'nav, [role="navigation"], [role="menu"], [role="menubar"], [role="listbox"], [role="tooltip"]';

// Labels a page's layout may turn into blocks. Only inferred blocks care;
// real paragraphs do not sit in these.
const CONTROLS =
  'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"]';

const SETTLE_DELAY_MS = 400;
const SETTLE_MAX_WAIT_MS = 2000;

/** Which script a text opens in, and how many words of each it holds. */
function countWords(text) {
  let arabic = 0;
  let latin = 0;
  for (const word of text.split(/\s+/)) {
    if (ARABIC.test(word)) arabic++;
    else if (LATIN.test(word)) latin++;
  }
  return { arabic, latin };
}

/**
 * The direction a piece of text should have.
 *
 * Text that opens in Arabic is RTL. Text that opens in English is RTL when at
 * least `threshold` of its words are Arabic. The bar is low on purpose:
 * Arabic technical writing is full of English product names.
 *
 * @param {string} text
 * @param {{threshold?: number}} [options]
 * @returns {'rtl' | 'ltr' | null} null when the text has no letters
 */
function detectDirection(text, { threshold = DEFAULT_THRESHOLD } = {}) {
  const first = text ? text.match(LETTER) : null;
  if (!first) return null;
  if (ARABIC.test(first[0])) return 'rtl';
  const { arabic, latin } = countWords(text);
  return arabic / (arabic + latin) >= threshold ? 'rtl' : 'ltr';
}

/**
 * Like detectDirection, for a block whose text is still arriving: it changes
 * direction at most once, and leaves any correction to the settled pass.
 */
function detectWhileStreaming(text, previous, threshold) {
  const direction = detectDirection(text, { threshold });
  if (!previous || !direction) return direction;
  if (previous === 'rtl') return 'rtl';
  if (direction === 'rtl' && LATIN.test(text.match(LETTER)[0]) &&
      countWords(text).arabic < MIN_ARABIC_WORDS_WHILE_STREAMING) {
    return 'ltr';
  }
  return direction;
}

function hasDirectText(el, pattern) {
  for (const node of el.childNodes) {
    if (node.nodeType === 3 && pattern.test(node.nodeValue)) return true;
  }
  return false;
}

/** `display: contents` has no box, so the parent owns that line instead. */
function isBlockLevel(el) {
  const { display } = getComputedStyle(el);
  return !display.startsWith('inline') && display !== 'contents' && display !== 'none';
}

function hasBlockLevelChild(el) {
  for (const child of el.children) {
    const { display } = getComputedStyle(child);
    if (display === 'contents') {
      if (hasBlockLevelChild(child)) return true;
    } else if (!display.startsWith('inline') && display !== 'none') {
      return true;
    }
  }
  return false;
}

function isSpanOrDiv(el) {
  return el.tagName === 'SPAN' || el.tagName === 'DIV';
}

function createEngine(root, { threshold = DEFAULT_THRESHOLD, blocks = [], skip = '', leafBlocks = false }) {
  const customSelector = blocks.join(', ');
  const textSelector = customSelector ? `${TEXT_BLOCKS}, ${customSelector}` : TEXT_BLOCKS;
  const skipSelector = [ALWAYS_SKIP, DEFAULT_SKIP, skip].filter(Boolean).join(', ');

  const lastDirection = new WeakMap(); // element -> 'rtl' | 'ltr'
  const originalDir = new WeakMap();   // inferred block -> its dir before us
  const aligned = new WeakSet();       // blocks we gave an inline alignment

  const isCustomBlock = (el) => customSelector !== '' && el.matches(customSelector);

  function decide(el, settled) {
    const text = el.textContent;
    const direction = settled
      ? detectDirection(text, { threshold })
      : detectWhileStreaming(text, lastDirection.get(el), threshold);
    if (direction) lastDirection.set(el, direction);
    else lastDirection.delete(el);
    return direction;
  }

  function setDir(el, value) {
    if (el.getAttribute('dir') !== value) el.setAttribute('dir', value);
  }

  // ── Known text blocks: paragraphs, headings, list items, tables ────────

  /**
   * A table gets one direction and every cell follows it. Direction decides
   * the column order, so it belongs to the whole table; judged alone, a cell
   * holding only "GA" would hug the opposite edge from its neighbours.
   */
  function applyTable(table, settled) {
    const value = decide(table, settled) || 'auto';
    setDir(table, value);
    for (const cell of table.querySelectorAll('th, td')) {
      if (cell.closest('table') === table) setDir(cell, value);
    }
  }

  function applyTextBlock(el, settled, doneTables) {
    if (el.closest(skipSelector)) return;
    const table = el.matches('table, th, td') ? el.closest('table') : null;
    if (table) {
      if (doneTables && doneTables.has(table)) return;
      if (doneTables) doneTables.add(table);
      applyTable(table, settled);
      return;
    }
    const value = decide(el, settled) || 'auto';
    setDir(el, value);
    // Host styles for these containers are often more specific than ours.
    if (isCustomBlock(el)) {
      if (value === 'rtl') {
        el.style.textAlign = 'right';
        aligned.add(el);
      } else if (aligned.delete(el)) {
        el.style.textAlign = '';
      }
    }
  }

  // ── Inferred blocks: spans and divs that own a line of text ────────────

  /** A span or div with Arabic text of its own that lays out as a block. */
  function isImplicitBlock(el) {
    return hasDirectText(el, ARABIC) && !el.closest(CONTROLS) && isBlockLevel(el);
  }

  /** A span or div block whose children are all inline. */
  function isLeafBlock(el) {
    return isBlockLevel(el) && !hasBlockLevelChild(el) &&
      LETTER.test(el.textContent) && !el.closest(CONTROLS);
  }

  function isInferredBlock(el) {
    if (!isSpanOrDiv(el) || isCustomBlock(el)) return false;
    return leafBlocks ? isLeafBlock(el) : isImplicitBlock(el);
  }

  /**
   * Decides without writing, so a pass can measure every element first and
   * write after. Mixing the two forces a style recalculation per element.
   */
  function planInferred(el, settled) {
    if (el.closest(skipSelector)) return null;
    const direction = decide(el, settled);
    if (!direction) return null;
    // Outside leafBlocks mode these are guesses, so only RTL is written, and
    // it is taken back if the text turns out to be English after all.
    const restore = !leafBlocks && direction === 'ltr';
    if (restore && !originalDir.has(el)) return null;
    const alignRight = direction === 'rtl' && !el.style.textAlign &&
      getComputedStyle(el).textAlign === 'left';
    return { el, direction, restore, alignRight };
  }

  function applyInferred({ el, direction, restore, alignRight }) {
    if (restore) {
      const before = originalDir.get(el);
      if (before === null) el.removeAttribute('dir');
      else setDir(el, before);
      originalDir.delete(el);
    } else {
      if (!originalDir.has(el)) originalDir.set(el, el.getAttribute('dir'));
      setDir(el, direction);
    }
    if (alignRight) {
      el.style.textAlign = 'right';
      aligned.add(el);
    } else if (direction === 'ltr' && aligned.delete(el)) {
      el.style.textAlign = '';
    }
  }

  // ── Walking the page ───────────────────────────────────────────────────

  /** Fixes the block that owns this element's line: itself or an ancestor. */
  function applyToNearestBlock(start, settled) {
    let el = start;
    for (let depth = 0; el && el !== document.body && depth < 5; depth++) {
      if (el.matches(textSelector)) {
        applyTextBlock(el, settled);
        return;
      }
      if (isInferredBlock(el)) {
        const plan = planInferred(el, settled);
        if (plan) applyInferred(plan);
        return;
      }
      // Remember that this line opened in English, so that one Arabic word
      // arriving next does not flip it.
      if (isSpanOrDiv(el) && !lastDirection.has(el) && hasDirectText(el, LATIN)) {
        lastDirection.set(el, 'ltr');
      }
      if (el === root) return;
      el = el.parentElement;
    }
  }

  function processContainer(container, settled) {
    const plans = [];
    for (const el of container.querySelectorAll('span, div')) {
      const plan = isInferredBlock(el) ? planInferred(el, settled) : null;
      if (plan) plans.push(plan);
    }
    const doneTables = new Set();
    for (const el of container.querySelectorAll(textSelector)) {
      applyTextBlock(el, settled, doneTables);
    }
    plans.forEach(applyInferred);
  }

  function processChanged(el) {
    if (!el.isConnected) return;
    applyToNearestBlock(el, false);
    // Text landing in a cell shifts the whole table's balance.
    const table = el.closest('table');
    if (table && root.contains(table)) applyTextBlock(table, false);
    const custom = customSelector ? el.closest(customSelector) : null;
    if (custom && root.contains(custom)) applyTextBlock(custom, false);
    processContainer(el, false);
  }

  function processAll(settled) {
    if (root !== document.body) applyToNearestBlock(root, settled);
    processContainer(root, settled);
  }

  return { processAll, processChanged };
}

/**
 * Fixes everything inside `root` once. For content that will not change.
 *
 * @param {HTMLElement} [root] defaults to document.body
 * @param {object} [options] see index.d.ts
 */
function applyDirection(root = document.body, options = {}) {
  createEngine(root, options).processAll(true);
}

/**
 * Fixes everything inside `root` and keeps fixing it as content is added or
 * streamed in.
 *
 * @param {HTMLElement} [root] defaults to document.body
 * @param {object} [options] see index.d.ts
 * @returns {{refresh: () => void, disconnect: () => void}}
 */
function observeDirection(root = document.body, options = {}) {
  const { isActive = () => true, onPass = () => {} } = options;
  const engine = createEngine(root, options);

  let stopped = false;
  let changed = new Set();
  let frame = 0;
  let settleTimer = 0;
  let settleDeadline = 0;
  let lastChange = 0;

  function fullPass(settled) {
    if (stopped || !isActive()) return;
    engine.processAll(settled);
    onPass();
  }

  // A full pass once changes go quiet makes the final decision for each block
  // and catches anything the incremental path missed. A long stream also gets
  // one every two seconds.
  function scheduleSettle() {
    if (stopped) return;
    const now = Date.now();
    lastChange = now;
    if (!settleTimer) settleDeadline = now + SETTLE_MAX_WAIT_MS;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(runSettle, Math.max(0, Math.min(SETTLE_DELAY_MS, settleDeadline - now)));
  }

  function runSettle() {
    settleTimer = 0;
    const quietFor = Date.now() - lastChange;
    const settled = quietFor >= SETTLE_DELAY_MS - 20;
    fullPass(settled);
    if (!settled && !stopped) {
      settleDeadline = Date.now() + SETTLE_MAX_WAIT_MS;
      settleTimer = setTimeout(runSettle, SETTLE_DELAY_MS - quietFor);
    }
  }

  function flush() {
    frame = 0;
    const batch = changed;
    changed = new Set();
    if (stopped || !isActive()) return;
    for (const el of batch) {
      try {
        engine.processChanged(el);
      } catch (error) {
        console.warn('[nasaq-rtl] Skipped a node:', error);
      }
    }
    scheduleSettle();
  }

  function queue(node) {
    const el = node.nodeType === 3 ? node.parentElement : node;
    if (!el || el.nodeType !== 1) return;
    changed.add(el);
    if (!frame) frame = requestAnimationFrame(flush);
  }

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') queue(mutation.target);
      else mutation.addedNodes.forEach(queue);
    }
  });

  // Animation frames do not run in a hidden tab.
  const onVisible = () => {
    if (document.visibilityState === 'visible') scheduleSettle();
  };

  fullPass(true);
  // The first pass may have found that this copy should not run at all.
  if (!stopped) {
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    document.addEventListener('visibilitychange', onVisible);
  }

  return {
    refresh: () => fullPass(true),
    disconnect() {
      stopped = true;
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      clearTimeout(settleTimer);
      cancelAnimationFrame(frame);
    }
  };
}

globalThis.NasaqRtl = { detectDirection, applyDirection, observeDirection };
})();
