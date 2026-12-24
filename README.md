# Clean Clipper for LinkedIn & AI: LinkedIn post and comment clipper for Claude, ChatGPT and Gemini

Clean Clipper is a free, open-source Chrome extension (Manifest V3) that copies a LinkedIn post and its comments to your clipboard as short, filtered text you can paste into Claude, ChatGPT, Gemini or any other AI chat. It is for people who use an AI assistant to write LinkedIn comments or replies, and it saves AI tokens by folding "Congrats!" and "Great post" comments into one summary line instead of pasting them.

> Not affiliated with, endorsed by, or sponsored by LinkedIn, Anthropic, OpenAI or Google. Product names belong to their owners. The extension only reads the page you are already viewing.

## Before vs. now

| | Screenshots / raw copy-paste | Clean Clipper |
|---|---|---|
| What you paste | An image, or page text mixed with buttons, "see more" and reaction bars | Post text, author, headline, time, link and engagement stats |
| Comments | Every comment, mostly "Congrats!" and "Nice post" | Generic comments counted on one line: `congrats ×5 · mashallah ×3` |
| Useful comments | Buried in the noise | Up to 25 meaningful comments, each trimmed to 300 characters, post author's replies labeled |
| Editing before paste | Not possible | Noise filtered locally; word count and noise words are configurable |
| Several posts | Repeat the whole routine per post | Queue 5, 10 or 15 posts, then paste them in one go |
| Prompt | Typed each time | Optional prefix, such as "Comment on the post" or "Reply to commenters" |
| Token cost | Image cost depends on resolution; raw text includes the noise | Text only, with noise removed; the extension shows how many tokens it saved versus a raw copy |

## Specs

| | |
|---|---|
| Platform | Chrome, Manifest V3 |
| Dependencies | None (vanilla JS, HTML, CSS; no build step) |
| Servers | None. The extension makes no network requests of its own |
| Output | Clipboard only (Compact Markdown or Plain Text) |
| Noise filtering | Local, in the browser; editable noise words and minimum word count |
| Comment cap | 25 meaningful comments per post, 300 characters each |
| Comments loaded per post | About 30, 50 or 100 (setting) |
| Batch queue | 5 (default), 10 or 15 posts, stored locally |
| Permissions | `clipboardWrite`, `storage`; host access `https://www.linkedin.com/*` only |
| Auto-posting | None |

## Features

- **Copy post** and **Copy post + N comments** buttons in a full-width strip at the top of each post. A disabled **No comments yet** badge shows when a post has none.
- **Comment compression:** short or praise-only comments are bucketed and counted instead of pasted.
- **Comment expansion:** opens the thread, loads more comments up to your target, and copies. The thread stays open on the page.
- **Batch queue (optional):** **+ Queue (n/limit)** collects posts while you scroll. By default each queued post includes its filtered comments. Copy them all from the toolbar popup.
- **Better metadata:** several permalink fallbacks (post links, timestamp links, URN attributes), and headline extraction that skips "X likes this", "X commented on this" and "Promoted" rows.
- **Promoted ads:** buttons are hidden on ads by default (toggle in the popup).
- **Settings popup:** minimum words, noise words, comment depth, output format, prompt prefix, queue size.
- **Resilient:** every LinkedIn selector lives in [selectors.js](selectors.js); a debounced MutationObserver keeps scrolling smooth.

## Privacy

- **No servers.** There is no backend.
- **No data leaves your browser.** Text goes to your clipboard only when you click a button.
- **No auto-posting.** It never writes comments, likes, connects or messages. It only clicks LinkedIn's own "Comment", "load more comments" and "Copy link to post" controls in order to read content.
- **No analytics, tracking or remote code.**

Details: [PRIVACY.md](PRIVACY.md).

## Installation (Developer Mode, unpacked)

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Open LinkedIn and refresh. A button strip appears at the top of each post.
5. Click the toolbar icon to change settings or turn on the batch queue.

After editing any file, click the reload icon on the extension card, then refresh LinkedIn.

## FAQ

### How do I copy a LinkedIn post and its comments cleanly into Claude, ChatGPT, or Gemini?
Install the extension, open LinkedIn, and click **Copy post + N comments** in the button strip at the top of the post. The extension expands the comments, filters out generic ones and copies the result as text. Paste it into Claude, ChatGPT, Gemini or any chat that accepts text. To collect several posts first, turn on the batch queue in the popup, click **+ Queue** on each post, then choose **Copy all** in the popup.

### Why does filtered text cost fewer AI tokens than taking screenshots?
A screenshot is processed as an image, and its cost depends on its pixel size. Everything in the picture counts, including avatars, buttons and every "Congrats!" comment, and none of it can be removed before you send it. Clean Clipper builds text instead: it drops the interface, replaces generic comments with a count, and keeps at most 25 meaningful comments of 300 characters each. The popup and the copy button show roughly how many tokens you saved compared with copying the same post raw (an estimate: about 4 characters per token).

### Does this extension collect any data or auto-post to LinkedIn?
No to both. It has no server, no analytics and no tracking, and it never posts, likes, connects or messages. Text is written to your clipboard only when you click. Settings are stored with `chrome.storage.sync`, and the batch queue is stored in `chrome.storage.local` on your device.

### What is Clean Clipper for LinkedIn & AI?
A Chrome extension that copies a LinkedIn post, plus a filtered version of its comments, to your clipboard as compact Markdown or plain text for an AI chat.

### Can I change what counts as a generic comment?
Yes. In the popup, edit **Minimum words** and **Noise words**.

### The buttons disappeared or the copy is wrong. What now?
LinkedIn probably changed its page structure. See the next section.

### Is it allowed by LinkedIn's terms?
It does not scrape in bulk or automate posting; it copies what you are viewing when you click. You are responsible for following LinkedIn's terms.

## Updating selectors when LinkedIn changes its layout

All DOM knowledge is in [selectors.js](selectors.js), as ordered fallback lists:

1. Open DevTools on a LinkedIn post and find the element that broke (menu button, post body, comment button, ...).
2. Add a stable selector (prefer `aria-label`, `data-*`, `componentkey`, role) to the **front** of the matching list. Keep old ones as fallbacks.
3. Text patterns (degree "1st/2nd", relative time, "See more comments", social-proof and "Promoted" lines) are regexes under `patterns`.
4. Reload the extension and refresh LinkedIn.

Prompt prefixes and default noise words live in [prompts.js](prompts.js).

## Project layout

| File | Purpose |
|---|---|
| `manifest.json` | MV3 manifest |
| `selectors.js` | Fallback selectors and text patterns |
| `prompts.js` | Prompt prefixes and default noise words |
| `focus-presets.js` | Focus filter data: roles, technology groups, skip suggestions |
| `format.js` | Defaults, token estimate, Markdown / plain-text rendering |
| `content.js` | Buttons, comment analysis, batch queue |
| `link-capture.js` | Page-world shim that reads LinkedIn's own "Copy link to post" URL |
| `popup.html` / `popup.js` | Settings and batch queue UI |
| `icons/` | 16, 48 and 128 px PNG icons (replace the placeholders) |

## Packaging for the Chrome Web Store

Zip the **contents** so `manifest.json` is at the zip root.

**Include:** `manifest.json`, `selectors.js`, `prompts.js`, `focus-presets.js`, `format.js`, `content.js`, `link-capture.js`, `popup.html`, `popup.js`, `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`.

**Exclude:** `README.md`, `PRIVACY.md`, `STORE_LISTING.md`, `CLAUDE.md`, `BACKLOG.md`, `LICENSE`, `.gitignore`, `.git/`, `icons/README.md`, `demo/`, `store-assets/`.

PowerShell, from the repo folder:

```powershell
Compress-Archive -Force -DestinationPath clean-clipper.zip -Path manifest.json,selectors.js,prompts.js,focus-presets.js,format.js,content.js,link-capture.js,popup.html,popup.js,icons\icon16.png,icons\icon48.png,icons\icon128.png
```

Before uploading: replace the placeholder icons, confirm `version` in `manifest.json`, and host `PRIVACY.md` at a public URL (the GitHub file link works).

## Screenshots

Taken on a demo page with made-up people and posts ([demo/feed.html](demo/feed.html)).

![Buttons and Focus filter on posts](store-assets/1-feed-buttons-focus.png)
![Off-target posts collapsed](store-assets/2-focus-collapse.png)
![Queue in the popup](store-assets/3-popup-queue.png)
![Settings in the popup](store-assets/4-popup-settings.png)

## License

MIT. See [LICENSE](LICENSE).
