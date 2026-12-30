/*! Nasaq RTL | Copyright 2026 Abdulrahman H. Qndeel | Apache-2.0 */
/**
 * Nasaq RTL extension
 *
 * What is specific to the supported sites. The logic that decides and applies
 * directions is in lib/index.js, loaded before this file as
 * lib/nasaq-rtl.global.js.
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

  // App chrome around the conversation, on top of the generic menus and
  // navigation the library skips. Arabic chat titles in these used to get dir
  // plus the paragraph styles, which bent the sidebar out of shape.
  const SITE_CHROME = [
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

  // Containers that hold body text but are not standard block tags. Keep in
  // sync with the matching rules in styles.css.
  const SITE_BLOCKS = [
    'div.paragraph',        // NotebookLM / Gemini Notebook chat paragraphs
    'div.follow-up-text',   // Gemini follow-up suggestion chips
    // Antigravity user message. The text sits in inline spans under this div;
    // the site's own dir="auto" picks LTR for a message that opens in English
    // even when most of it is Arabic.
    '[data-testid="user-message-content"] > div'
  ];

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

  // ─── Initialization ──────────────────────────────────────────────────

  let controller = null;

  /** False once a newer copy of this script has taken over the page. */
  function stillInCharge() {
    if (document.documentElement.dataset.aiChatRtlInstance === INSTANCE_TOKEN) return true;
    if (controller) controller.disconnect();
    return false;
  }

  function init() {
    if (!stillInCharge()) return;

    controller = NasaqRtl.observeDirection(document.body, {
      blocks: SITE_BLOCKS,
      skip: SITE_CHROME,
      // Google's AI Mode renders its answer as obfuscated divs, and sets its
      // own dir on the whole reply, sometimes wrongly (a shared Arabic thread
      // came back as dir="ltr"). So there every line is judged on its own.
      leafBlocks: IS_GOOGLE,
      isActive: () => stillInCharge() && isActiveOnThisPage(),
      onPass: IS_GOOGLE ? alignGoogleQuestionBlocks : undefined
    });

    window.addEventListener('popstate', () => setTimeout(controller.refresh, 400));

    console.log('[Nasaq RTL] Extension initialized.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
