# CLAUDE.md: project guide

Read this first. It explains what the project is, how it is built, why, and how we work on it.

## What this is
**Clean Clipper for LinkedIn & AI** is a free, open-source Chrome extension (Manifest V3). On linkedin.com it adds a small button strip above each post. One click copies the post, plus a filtered version of its comments, as short text to paste into Claude, ChatGPT, Gemini or any AI chat. It saves tokens by folding "Congrats!"-type comments into one line.

Goals: test for about 10 days, then open-source on GitHub and publish on the Chrome Web Store. It must stay store-compliant (no remote code, minimal permissions, honest claims, no LinkedIn/Anthropic branding).

## Stack and why
| Choice | Why |
|---|---|
| Vanilla JS, HTML, CSS | Zero dependencies and no build step. Easy to audit for the store and for open source. |
| Manifest V3 | Required by the Chrome Web Store. |
| Permissions: `clipboardWrite`, `storage` | The only two needed. Host access is `https://www.linkedin.com/*` only. |
| No service worker, no server | Nothing to host, nothing to collect. Privacy story: "no data leaves your browser". |
| `chrome.storage.sync` for settings | Preferences follow the user across devices. |
| `chrome.storage.local` for the queue | Queued posts can be large; it survives feed refreshes. |

## Files
| File | What it does |
|---|---|
| `manifest.json` | MV3 manifest. Load order of content scripts: `selectors.js`, `hooks.js`, `format.js`, `content.js` (shared globals in one isolated world). |
| `selectors.js` | **Every LinkedIn selector and text pattern**, as ordered fallback lists. The only file to edit when LinkedIn changes its DOM. |
| `hooks.js` | Prompt packs (first one is the default) and the default noise words. |
| `format.js` | Defaults (`DEFAULTS`), token estimate, and `render()` which turns captured data into Markdown or plain text. Used by both the page and the popup. |
| `content.js` | Runs on LinkedIn. Reads preferences, finds posts, builds the button strip, extracts post and comments, filters noise, runs the batch queue, debounced `MutationObserver`. |
| `hook.js` | Runs in the page's own JS world (`MAIN`) to catch the URL LinkedIn writes when you use "Copy link to post". Forwards it with a DOM event. |
| `popup.html` / `popup.js` | Toolbar popup: Queue tab and Settings tab. |
| `icons/` | 16, 48, 128 px icons. **Currently placeholders.** |
| `README.md`, `PRIVACY.md`, `STORE_LISTING.md` | Public docs (SEO/AEO/GEO). Not shipped in the store zip. |
| `CLAUDE.md`, `BACKLOG.md` | This guide and the progress tracker. Not shipped. |

## How it works
1. `content.js` scans for posts (`SELECTORS.post`) and inserts a strip as the first child of each post. A debounced observer (250 ms) handles scrolling.
2. **Capture:** `capturePost()` returns plain data (author, headline, time, link, stats, text, comments, buckets, `rawTokens`). Nothing is rendered to text there.
3. **Comments:** the thread is opened, "more comments" is clicked until the target (about 30/50/100) is reached, then comments are split into generic (bucketed and counted) and meaningful (max 25, 300 chars each, author replies labelled).
4. **Render:** `FMT.render(items, prefs, HOOKS)` adds the prompt pack and builds the text. The popup uses the same function for "Copy all".
5. **Queue:** `+ Queue` stores captured data in `chrome.storage.local` (size 5/10/15, duplicates rejected by link). The popup shows and copies it.
6. **Tokens saved:** `rawTokens` is the size of a plain select-all copy; saved = raw minus our output (estimate, about 4 chars per token). We never compare against screenshots (cost depends on model and image size) and never show the paste cost.

## Preferences (`chrome.storage.sync`)
`minWords` (5), `noiseWords` (null = hooks.js defaults), `format` (markdown | plain), `prefixMode` (default "comments"; "custom" with empty text = no prompt), `customPrefix`, `batchEnabled`, `queueWithComments` (true), `maxQueue` (5, allowed 5/10/15), `commentTarget` (30), `hideAds` (true).

## Hard-won facts about LinkedIn (checked on the live site)
- Class names are hashed. Prefer `aria-label`, `data-*`, `componentkey`, roles.
- The feed has **no permalink hrefs**, and only some posts carry their ID in the markup. Most links come from LinkedIn's own ⋯ menu "Copy link to post" (`hook.js` catches it; `writeText("https://lnkd.in/p/…")`). It takes about 1 to 2.5 s, so we wait up to 3 s and retry 3 times.
- The Comment button **does not close** an open thread. We do not try to collapse it.
- "See more comments" is a `div`/`p`, not a button. Find it by text (use cheap `textContent` checks; calling `innerText` on every element freezes the page).
- The comment count includes nested replies, so "loaded" can be below "total".
- "Promoted" label can render slightly late, so we check up to 5 times.
- `data:` URLs are not allowed in the browser tool; use an https page for scratch paste tests.

## Conventions
- **No dependencies, no build step, no remote code.** Keep it that way.
- Keep working selectors. Add new ones to the front of the list in `selectors.js`; keep old ones as fallbacks.
- **Comments in code:** plain, simple English, 2 to 3 lines max, written where something changed. Prefix with `Numan:` when documenting a change we made together. Do not tag every file.
- Popup layout: the page never scrolls (`overflow: clip`); only the Queue list or the Settings pane scrolls. Hidden checkboxes live inside their label.
- Docs tone: factual, no hype, no invented numbers.
- **Git:** commits are under the user's own git identity. **No Claude co-author trailer.** Split big work into 3 to 4 focused commits. Don't push unless asked.

## How to test
1. Reload the extension on `chrome://extensions`, then hard-refresh LinkedIn.
2. In Chrome (browser tools): check the strip, click Copy post / Copy post + N comments / + Queue, and watch the button labels.
3. To read what was copied: open an https page (for example example.com), add a textarea with JS, press Ctrl+V, read its value.
4. Popup layout: render `popup.html` headlessly with stubbed `chrome.storage` and look at the screenshots (light and dark).
5. The popup itself cannot be opened by the browser tool; ask the user to open it, or use the headless render.
6. After queue tests, the user clears the queue in the popup (extension storage is not reachable from page scripts).

## Packaging (Chrome Web Store zip)
`manifest.json` at the zip root. Include: `manifest.json`, `selectors.js`, `hooks.js`, `format.js`, `content.js`, `hook.js`, `popup.html`, `popup.js`, `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`. Exclude: all docs, `.git`, `.gitignore`, `LICENSE`, `icons/README.md`. The PowerShell command is in `README.md`.

## Open decisions
- Version: manifest is `1.1.0` (it was `1.2.0` before the rebrand). Confirm what to publish.
- Author name in code comments is "Numan"; change if you prefer another name before going public.

See `BACKLOG.md` for what is done and what is next.
