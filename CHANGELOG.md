# Changelog

## 1.9.0 (2026-12-30)

First public release, under a new name: Nasaq RTL.

- Removed the experimental support for the Claude sidebar in Google Docs, Sheets and Slides, which did not work, along with its permissions.
- Moved the direction logic into a [library](lib/README.md) that other products can use. The extension now runs on it.
- A paragraph no longer flips direction back and forth while a reply streams in.
- A line that starts in Arabic and turns out to be English no longer stays right-to-left.
- Fixed definition lists, which were missed on page load.
- English text in an Arabic table on ChatGPT now lines up with its column.
- Added the project page in Arabic and English, and the Apache 2.0 license.

## 1.8.1 (2026-12-29)

- Fixed flipped brackets and swapped words around inline code in Arabic text. Checked on Antigravity only.

## 1.8.0 (2026-12-22)

- Added Google AI Studio. Checked by injecting the code into a live conversation, not yet with the installed extension.

## 1.7.0 (2026-11-30)

- Added Google Antigravity. Checked by injecting the code into a live conversation, not yet with the installed extension.

## 1.5.1 (2026-10-10)

- Fixed the extension doing nothing on Gemini and NotebookLM, a bug introduced in 1.5.0.

## 1.5.0 (2026-10-03)

- Added Google AI Mode, including moving the question back above an Arabic answer.
- Stopped restyling chat lists, menus and other parts of the page around the conversation.
- The extension now starts in tabs that were already open, so most no longer need a reload. This added the `scripting` and `activeTab` permissions.
- Made full-page passes faster.

## 1.4.3 (2026-09-06)

- Fixed scrambled Arabic in Claude's step cards.

## 1.4.2 (2026-09-06)

- Fixed Arabic tables: columns now run right-to-left and all cells follow the table's direction.

## 1.4.1 (2026-09-06)

- Arabic text that starts with an English product name is now recognized as Arabic more often: the word threshold went from 40% to 20%.
- Fixed Gemini's follow-up suggestions.

## 1.4.0 (2026-09-06)

- Added ChatGPT and Gemini.

## 1.3.x (2026-09-04)

- Fixed NotebookLM after its move to `notebook.google.com` (Gemini Notebook).
- Added a new icon.

## 1.2.0

- Added NotebookLM.

## 1.1.0

- Added GenSpark, and reduced the work done while a reply streams.

## 1.0.0

- Initial version for Claude.
