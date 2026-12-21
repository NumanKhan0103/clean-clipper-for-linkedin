# Chrome Web Store listing draft

## Store name (max 75 chars)
Clean Clipper for LinkedIn & AI

(31 characters. Alternate: Post & Comment Clipper for LinkedIn)

## Short summary (max 132 chars)
Copy a LinkedIn post and its filtered comments as clean text for Claude, ChatGPT or Gemini. Saves tokens. Fully local.

(Count before submitting; the limit is 132.)

## Full description

Clean Clipper for LinkedIn & AI is a LinkedIn post and comment clipper for people who use an AI assistant (Claude, ChatGPT, Gemini or similar) in their LinkedIn commenting workflow.

Pasting a LinkedIn thread into an AI chat usually means pasting buttons, reaction counts and dozens of "Congrats!" comments, or uploading a screenshot that can't be filtered. Clean Clipper copies LinkedIn comments for AI as plain text with the noise removed, so you save AI tokens.

WHAT YOU GET
• "Copy post" and "Copy post + N comments" buttons in a strip at the top of each post.
• Comment filtering that runs locally: generic comments are collapsed into one line such as "congrats ×5 · mashallah ×3".
• Up to 25 meaningful comments per post, each trimmed to 300 characters, with the post author's replies labeled.
• Post context: author, headline, time, link and engagement stats.
• Optional batch queue: collect 5, 10 or 15 posts (with their filtered comments) and copy them in one paste.
• Settings popup: minimum comment length, your own noise words, comment depth, Compact Markdown or Plain Text output, and optional prompt prefixes such as "Comment on the post" or "Reply to commenters".
• A "tokens saved" figure, so you can see how much shorter the paste is than a raw copy.
• Buttons are hidden on Promoted ads by default (you can change this).

PRIVATE BY DESIGN
• No servers, no accounts, no analytics, no tracking.
• Nothing leaves your browser. Text goes to your clipboard only when you click.
• It never posts, likes, connects or messages on your behalf.

HOW IT WORKS
1. Open LinkedIn and click "Copy post + N comments" under any post.
2. Paste into Claude, ChatGPT, Gemini or any chat that accepts text.
3. Ask for a reply, a summary or comment ideas.

Not affiliated with or endorsed by LinkedIn, Anthropic, OpenAI or Google. Open source (MIT).

## FAQ block (for the listing or the GitHub page)

**How do I copy a LinkedIn post and its comments cleanly into Claude, ChatGPT, or Gemini?**
Click "Copy post + N comments" in the strip at the top of the post, then paste into your AI chat. For several posts, turn on the batch queue in the popup, click "+ Queue" on each, then "Copy all".

**Why does filtered text cost fewer AI tokens than taking screenshots?**
A screenshot is processed as an image whose cost depends on its size, and nothing in it can be removed. Clean Clipper sends text only, replaces generic comments with a count and caps meaningful comments at 25 of 300 characters each.

**Does this extension collect any data or auto-post to LinkedIn?**
No. There is no server, analytics or tracking, and it never posts, likes, connects or messages.

## Technical facts
Manifest V3 · no server · clipboard-only output · local noise filtering · queue of 5 / 10 / 15 posts · 25 meaningful comments per post, 300 characters each · permissions: clipboardWrite, storage · host: https://www.linkedin.com/*

## Single-purpose declaration
Clean Clipper has one purpose: copying a LinkedIn post and its comments to the clipboard as compact, AI-ready text. Settings and the batch queue exist only to support that function.

## Permission justifications

**clipboardWrite**
Required to place the formatted post/comment text on the user's clipboard when they click "Copy post", "Copy post + N comments" or "Copy all". The extension never reads the clipboard.

**storage**
Required to save the user's preferences (minimum word count, noise words, comment depth, output format, prompt prefix, queue size, toggles) in `chrome.storage.sync`, and the optional batch queue in `chrome.storage.local`. No data is sent anywhere.

**Host permission: https://www.linkedin.com/***
Required to inject the copy buttons and read the post and comments the user is viewing. No other sites are accessed.

**Remote code:** None. All code ships in the package.

## Privacy fields
- Data collected: none.
- Not sold or transferred to third parties; not used for unrelated purposes.
- Privacy policy URL: link to the hosted `PRIVACY.md`.

## Assets to prepare
- Icons 16/48/128 px (see `icons/README.md`).
- At least one 1280×800 (or 640×400) screenshot showing the buttons on a post and an example of pasted output.
- Small promo tile 440×280 (optional but recommended).
- Don't use LinkedIn, Anthropic, OpenAI or Google logos in any asset.
