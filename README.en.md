<p align="center"><img src="icons/icon128.png" width="96" alt="Nasaq RTL icon"></p>

<h1 align="center">Nasaq RTL</h1>

<p align="center">Fixes the direction of Arabic text mixed with English: a Chrome extension for AI chats, and a JavaScript library for any web page.</p>

<p align="center"><a href="README.md">العربية</a> · <b>English</b></p>

<p align="center"><a href="../../releases/latest/download/nasaq-rtl.zip"><img src="docs/images/download-en.png" width="280" alt="Download"></a></p>

<p align="center">Free · Collects no data · For Chrome on desktop</p>

- **Reading Arabic in Claude, ChatGPT or another AI chat?** [Install the extension](#install). No technical experience needed.
- **Building a site or product with Arabic text?** [Use the library](#for-developers) in your own pages.

## See the difference

![The same Arabic reply before and after: text, table columns and bullets move to the right](docs/images/before-after.png)

The same text without and with the extension. It fixes paragraphs, headings, lists and tables while a reply is streaming. Code blocks stay left-to-right.

## Install

You do not need a GitHub account.

**First, prepare the file**

1. Click **Download** above.
2. Right-click the file and choose **Extract All**. On a Mac, double-click it.
3. Keep the extracted folder somewhere permanent, such as Documents. The extension stops working if you move or delete it.

**Then add it to Chrome**

![Illustration of the Chrome extensions page with the three steps numbered](docs/images/install-steps.png)

1. Type `chrome://extensions` in the address bar and press Enter.
2. Turn on **Developer mode** in the top corner.
3. Click **Load unpacked** and select the folder you extracted.

Now open an Arabic chat on a supported site. If it was already open and did not change, reload the page.

## Supported sites

<table>
<tr><td>Claude</td><td>ChatGPT</td></tr>
<tr><td>Gemini</td><td>Google AI Studio</td></tr>
<tr><td>Google AI Mode</td><td>NotebookLM / Gemini Notebook</td></tr>
<tr><td>Google Antigravity</td><td>GenSpark</td></tr>
</table>

## For developers

The same logic is available as a library for any web page: AI replies, comments, product descriptions, dashboards or articles. It has no dependencies.

```html
<link rel="stylesheet" href="style.css">
<script src="nasaq-rtl.global.js"></script>
<script>
  NasaqRtl.observeDirection(document.querySelector('#content'));
</script>
```

Unlike `dir="auto"`, it recognizes Arabic that opens with an English word, gives a whole table one direction, and keeps the direction steady while a reply streams in.

[Library guide and files](lib/README.md)

## Privacy

The extension runs only in your browser. It reads page text to work out its direction, and does not store your conversations or send them anywhere. Its permissions cover only the supported sites, plus the current page when you click its icon.

## Questions

<details>
<summary><b>It does not work. What should I do?</b></summary>

1. Reload the page.
2. Open `chrome://extensions`, click **Details** on the extension's card, and check that **Site access** allows it on that site.
3. Still broken? [Open an issue](../../issues) naming the site. Please do not attach private conversations.

</details>

<details>
<summary><b>Chrome says the manifest file is missing</b></summary>

You selected the wrong folder. Open the extracted folder until you can see `manifest.json` inside, then select that folder.

</details>

<details>
<summary><b>How do I update it?</b></summary>

Updates are manual: download the new release, replace the old files in the same folder, then click the reload button on the extension's card in `chrome://extensions`.

</details>

<details>
<summary><b>Does it work on phones?</b></summary>

No. Chrome on phones does not support extensions.

</details>

---

For developers: [library guide](lib/README.md) · [technical documentation](DOCUMENTATION.md) · [changelog](CHANGELOG.md) · [Apache 2.0 license](LICENSE)

Created by **Abdulrahman H. Qndeel**. You may use and change it, commercially too. If you redistribute it, keep the copyright and the [NOTICE](NOTICE) file.

An independent project, not affiliated with the companies whose sites it supports.
