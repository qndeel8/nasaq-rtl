/*! Nasaq RTL | Copyright 2026 Abdulrahman H. Qndeel | Apache-2.0 */
/**
 * Nasaq RTL extension: background worker.
 *
 * Chrome only injects declared content scripts into pages loaded after the
 * extension could run there. Tabs that were already open when the extension
 * was installed or updated, or when the user granted it site access from the
 * toolbar, stay without it until reloaded. This worker closes that gap by
 * injecting the same files into those tabs. content.js stops any older copy
 * of itself already running in the page, so injecting twice is harmless.
 */

const CONTENT_SCRIPTS = chrome.runtime.getManifest().content_scripts;

/** Converts a manifest include_globs pattern (`*` and `?`) to a RegExp. */
function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
}

/**
 * The content_scripts entry that applies to this URL, or null, applying both
 * `matches` and `include_globs` the way Chrome does on page load. The match
 * patterns in the manifest are plain `scheme://host/path*` ones, which the
 * glob conversion handles too.
 */
function entryForUrl(url) {
  for (const entry of CONTENT_SCRIPTS) {
    if (!entry.matches.some((m) => globToRegExp(m).test(url))) continue;
    const globs = entry.include_globs;
    if (globs && !globs.some((g) => globToRegExp(g).test(url))) continue;
    return entry;
  }
  return null;
}

async function injectIntoTab(tabId, entry) {
  try {
    await chrome.scripting.insertCSS({ target: { tabId }, files: entry.css });
    await chrome.scripting.executeScript({ target: { tabId }, files: entry.js });
  } catch (err) {
    // No access to this tab yet (site access withheld, a discarded tab, a
    // browser error page). Nothing to do; Chrome injects on the next load.
  }
}

async function injectIntoOpenTabs() {
  const matches = CONTENT_SCRIPTS.flatMap((entry) => entry.matches);
  const tabs = await chrome.tabs.query({ url: matches });
  await Promise.all(tabs.map((tab) => {
    const entry = tab.url && entryForUrl(tab.url);
    return entry ? injectIntoTab(tab.id, entry) : null;
  }));
}

chrome.runtime.onInstalled.addListener(injectIntoOpenTabs);
chrome.permissions.onAdded.addListener(injectIntoOpenTabs);

// When site access is set to "On click", clicking the toolbar icon grants
// access to the current tab; run right away instead of asking for a reload.
// tab.url is only visible once access is granted, which is the case here.
chrome.action.onClicked.addListener((tab) => {
  const entry = tab.url && entryForUrl(tab.url);
  if (tab.id !== undefined && entry) injectIntoTab(tab.id, entry);
});
