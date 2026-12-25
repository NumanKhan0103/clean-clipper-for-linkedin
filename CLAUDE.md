# Clean Clipper for LinkedIn & AI

Manifest V3 Chrome extension that extracts LinkedIn posts and compresses comment threads locally into Markdown or Plain Text for AI workflows. This file is the technical guide for contributors and their AI coding tools. See `README.md` for what the extension does.

## Architecture & files
- `manifest.json`: MV3 config, permissions `clipboardWrite` and `storage`, host `https://www.linkedin.com/*`, no background service worker.
- `selectors.js`: every LinkedIn selector and text pattern (the only file to edit when LinkedIn changes its DOM).
- `prompts.js`: prompt packs and default noise words. Data only.
- `focus-presets.js`: Focus filter data (roles → tech groups → keywords, skip suggestions, `countryFilter` stub). Data only. Stored config lives in `chrome.storage.local` key `focus`; matching is in `content.js` (`focus-matcher` block).
- `format.js`: defaults, token estimate, Markdown / Plain Text rendering (used by the page and the popup).
- `content.js`: buttons, extraction, comment filtering, batch queue.
- `link-capture.js`: tiny script in the page's own JS world that catches the URL LinkedIn writes for "Copy link to post" and passes it to the extension.
- `popup.html`, `popup.js`: Queue and Settings tabs, dark mode, live preview.
- `demo/`: a page with made-up posts that runs the real extension files. `store-assets/`: store screenshots.

## Contributing
- Keep changes small and zero-dependency (no build step).
- Add a short comment where an edit is not obvious.
- Everything runs locally: no servers, no network requests, no analytics.
- The extension never likes, comments, follows, connects or posts for the user.
- Token savings: compare against a raw copy only. Never invent figures.
- Never include real people's posts, names or messages in the repository (tests, demos, screenshots or issues).
- Report bugs and ideas in GitHub Issues.

## How LinkedIn behaves (checked on the live site)
- Class names are hashed. Prefer `aria-label`, `data-*`, `componentkey`, roles.
- The feed has no permalink hrefs, and only some posts carry their ID in the markup. Most links come from the ⋯ menu "Copy link to post" (`link-capture.js` catches `writeText("https://lnkd.in/p/…")`). It takes about 1 to 2.5 s, so we wait up to 3 s and retry 3 times.
- "See more comments" is a `div`/`p`, not a button. Find it by text with cheap `textContent` checks; calling `innerText` on every element freezes the page.
- The "Promoted" label can render slightly late, so we check up to 5 times.
- Preferences: `minWords`, `noiseWords`, `format`, `prefixMode`, `customPrefix`, `batchEnabled`, `queueWithComments`, `maxQueue` (5/10/15), `commentTarget`, `hideAds` (default on). Settings live in `chrome.storage.sync`, the queue in `chrome.storage.local`.

## How to test
1. Load the folder unpacked on `chrome://extensions` (or reload it), then hard-refresh LinkedIn.
2. Check the button strip: Copy post, Copy post + N comments, + Queue. Watch the button labels.
3. Paste into a text editor to check the output.
4. Without LinkedIn: open `demo/feed.html` (add `?mode=highlight`, `dim` or `collapse`).

## Known limits
- LinkedIn's comment button does not auto-close threads.
- Loaded count can be lower than total due to nested replies.
- Post-only copy often shows no "saved" figure.
- Link fallback via menu takes about 1 to 2.5 s and can fail on some post types.
- The queue can only be cleared from the popup.

## Packaging
`manifest.json` at the zip root. Include `manifest.json`, `selectors.js`, `prompts.js`, `focus-presets.js`, `format.js`, `content.js`, `link-capture.js`, `popup.html`, `popup.js`, `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`. Exclude everything else. The PowerShell command is in `README.md`.
