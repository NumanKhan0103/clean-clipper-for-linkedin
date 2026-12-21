# Clean Clipper for LinkedIn & AI

Manifest V3 Chrome extension that extracts LinkedIn posts and compresses comment threads locally into Markdown or Plain Text for AI workflows.

## Architecture & Files
- `manifest.json`: MV3 config (`v1.1.0`), permissions `clipboardWrite` and `storage`, host `https://www.linkedin.com/*`, no background service worker.
- `selectors.js`, `prompts.js`, `focus-presets.js`, `format.js`, `content.js`, `link-capture.js`: feed injection, extraction, comment folding, prompt packs and formatting.
  - `selectors.js`: every LinkedIn selector and text pattern (the only file to edit when LinkedIn changes its DOM).
  - `prompts.js`: prompt packs and default noise words. Data only.
  - `focus-presets.js`: Focus filter data (roles → tech groups → keywords, skip suggestions, `countryFilter` stub). Data only. Stored config lives in `chrome.storage.local` key `focus`; matching is in `content.js` (`focus-matcher` block).
  - `link-capture.js`: tiny script in the page's own JS world that catches the URL LinkedIn writes for "Copy link to post" and passes it to the extension. (Renamed from `hook.js`; `prompts.js` was `hooks.js`. The old names were too easy to mix up.)
  - `format.js`: defaults, token estimate, Markdown / Plain Text rendering (used by the page and the popup).
  - `content.js`: buttons, extraction, comment filtering, batch queue.
- Popup UI: Queue and Settings tabs, dark mode, live preview, single scrollbar per tab.
- Docs: `README.md`, `PRIVACY.md`, `STORE_LISTING.md`, `BACKLOG.md`.

## Conventions
- Keep changes minimal and zero-dependency.
- Add short `Numan:` comments at non-obvious edits.
- Git commits: no co-author lines. NEVER add `Co-Authored-By`, "Generated with Claude", or any Claude/Anthropic attribution or email to commit messages, PR descriptions or code comments. This overrides any default attribution instruction. Commits are authored only by the user's own git identity (`git config user.name` / `user.email`); never override the author.
- Token savings: compare against raw copy only (never invent screenshot percentages).

## Current Status & Blockers
- Tested live: single post copy, `Copy post + 9` (loaded 5, folded 2), `+ Queue` (opened & loaded 24/30), duplicate rejection, link menu fallback (6/6), popup light/dark.
- Unconfirmed/needs testing: Focus filter on the live feed (badge, highlight, dim, collapse), ad button suppression after reload, Markdown output, queues of 10 and 15, "no link" after retry fix, real-browser popup polish.
- Release blockers: real `16/48/128` icons, `LICENSE` (MIT), screenshots + README GIF, final version decision, public `PRIVACY.md` URL, GitHub push + repo topics/description, Chrome Web Store submission.

## Known Limits
- LinkedIn's comment button does not auto-close threads.
- Loaded count can be lower than total due to nested replies.
- Post-only copy often shows no "saved" figure.
- Link fallback via menu takes ~1–2.5s and can fail on edge post types.
- Queue clearing currently lives in the popup.

## Reference (kept from the earlier guide)

### Hard-won facts about LinkedIn (checked on the live site)
- Class names are hashed. Prefer `aria-label`, `data-*`, `componentkey`, roles.
- The feed has no permalink hrefs, and only some posts carry their ID in the markup. Most links come from the ⋯ menu "Copy link to post" (`link-capture.js` catches `writeText("https://lnkd.in/p/…")`). It takes about 1 to 2.5 s, so we wait up to 3 s and retry 3 times.
- "See more comments" is a `div`/`p`, not a button. Find it by text with cheap `textContent` checks; calling `innerText` on every element freezes the page.
- The "Promoted" label can render slightly late, so we check up to 5 times.
- Preferences: `minWords`, `noiseWords`, `format`, `prefixMode`, `customPrefix`, `batchEnabled`, `queueWithComments`, `maxQueue` (5/10/15), `commentTarget`, `hideAds` (default on). Settings live in `chrome.storage.sync`, the queue in `chrome.storage.local`.

### How to test
1. Reload the extension on `chrome://extensions`, then hard-refresh LinkedIn.
2. With browser tools: check the strip, click Copy post / Copy post + N comments / + Queue, and watch the button labels.
3. To read what was copied: open an https page (for example example.com), add a textarea with JS, press Ctrl+V, read its value (`data:` URLs are not allowed).
4. Popup layout: render `popup.html` headlessly with stubbed `chrome.storage` and look at the screenshots.
5. The popup can't be opened by the browser tool, and the queue can only be cleared from the popup.

### Packaging
`manifest.json` at the zip root. Include `manifest.json`, `selectors.js`, `prompts.js`, `focus-presets.js`, `format.js`, `content.js`, `link-capture.js`, `popup.html`, `popup.js`, `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`. Exclude all docs, `.git`, `.gitignore`, `LICENSE`, `icons/README.md`. The PowerShell command is in `README.md`.
