<p align="center"><img src="icons/icon128.png" width="96" alt="AI Chat RTL icon"></p>

<h1 align="center">AI Chat RTL Text Direction</h1>

<p align="center">A Chrome extension that fixes the direction of Arabic text in AI chats.</p>

<p align="center"><a href="README.md">العربية</a> · <b>English</b></p>

<p align="center"><a href="../../releases/latest/download/ai-chat-rtl.zip"><img src="docs/images/download-en.png" width="280" alt="Download"></a></p>

<p align="center">Free · Collects no data · For Chrome on desktop</p>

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

For developers: [a library to fix direction in your own product](lib/README.md) · [technical documentation](DOCUMENTATION.md) · [changelog](CHANGELOG.md) · [MIT License](LICENSE)

An independent project, not affiliated with the companies whose sites it supports.
