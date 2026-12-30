# Nasaq RTL library

Fixes the direction of Arabic, Persian and Urdu text mixed with English, in any web page. No dependencies.

Use it wherever a page shows text you do not control: AI replies that stream in word by word, comments and reviews, product descriptions, support tickets, dashboards, or articles.

It is the engine of the [Nasaq RTL extension](../README.en.md). Not on npm yet: copy the files from this folder.

## Why not `dir="auto"`?

The browser's `dir="auto"` looks only at the first letter. This library also handles:

- **Arabic that opens in English.** `React مكتبة لبناء الواجهات` is Arabic, but `dir="auto"` makes it left-to-right.
- **Tables.** One direction for the whole table, so the columns run the right way and cells line up. If your cells contain `<p>` tags, include `style.css` for the alignment.
- **Streaming.** A paragraph does not flip back and forth as words arrive.
- **Code.** Blocks stay left-to-right, and inline code does not flip the brackets around it.
- **Markup without paragraphs.** Lines of Arabic in plain `div` and `span` elements are found from the page layout.

## Use

```html
<link rel="stylesheet" href="style.css">
<script src="nasaq-rtl.global.js"></script>
<script>
  NasaqRtl.observeDirection(document.querySelector('#chat'));
</script>
```

With a bundler:

```js
import { observeDirection } from './lib/index.js';
import './lib/style.css';

const observer = observeDirection(chatElement);
observer.disconnect(); // when the chat goes away
```

In React:

```jsx
function Chat({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const observer = observeDirection(ref.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref}>{children}</div>;
}
```

Open [example/index.html](example/index.html) in a browser to see it work on a streamed reply.

## API

| Function | What it does |
|---|---|
| `observeDirection(root, options)` | Fixes everything inside `root` and keeps fixing it as content changes. Returns `{ refresh, disconnect }`. |
| `applyDirection(root, options)` | Fixes everything inside `root` once. |
| `detectDirection(text, { threshold })` | Returns `'rtl'`, `'ltr'`, or `null` when there are no letters. Works without a browser. |

`root` defaults to `document.body`.

| Option | Default | Meaning |
|---|---|---|
| `threshold` | `0.2` | Share of Arabic words at which text that opens in English counts as Arabic. |
| `blocks` | `[]` | Selectors for your own paragraph containers, such as `['.message-text']`. |
| `skip` | `''` | Selector for areas to leave alone. Navigation and menus are always skipped, and so is anything inside `data-nasaq-skip`. |
| `leafBlocks` | `false` | Judge every line-owning `div` and `span` in both directions. For markup with no usable tags. |
| `isActive` | always on | `observeDirection` only. Return `false` to pause. |
| `onPass` | none | `observeDirection` only. Called after each full pass. |

## How it decides

1. Text that opens in Arabic is right-to-left.
2. Text that opens in English is right-to-left when at least 20% of its words are Arabic. Arabic technical writing is full of English product names.
3. While text streams in, a block that opened in English needs two Arabic words before it turns. It then stays that way until the text has been quiet for 400 ms, when the final decision is made.

## Limits

- It works on text in a web page. It does not flip your whole interface, such as menus and button positions, and it does not cover native mobile apps, PDF files or images.
- Plain `<input>` and `<textarea>` fields are not watched. Set their `dir` yourself with `detectDirection`.
- It recognizes the Arabic script (Arabic, Persian, Urdu) and basic Latin letters. Hebrew is not supported.
- It overrides any `dir` already set on paragraphs, headings, list items and tables inside `root`.
- Rich text editors built from `<p>` elements are affected too. Add them to `skip` if you do not want that.
- If your renderer replaces a paragraph's element on every word instead of updating it, the direction can still flip while streaming.
- It does not look inside shadow DOM or iframes.

## Develop

```bash
npm run build   # after editing index.js: rewrites nasaq-rtl.global.js
npm test        # Node tests, plus browser tests in your installed Chrome or Edge
```

## License

[Apache 2.0](LICENSE). Copyright 2026 Abdulrahman H. Qndeel. You may use it in commercial products. If you redistribute it, keep the copyright and the [NOTICE](NOTICE) file.
