# Privacy Policy: Clean Clipper for LinkedIn & AI

_Last updated: 2026-12-21_

**Short version: Clean Clipper collects nothing. Everything happens inside your browser.**

## What the extension does
When you click a button on a LinkedIn post, the extension reads the post and comments already displayed on that page, formats them as text, and writes that text to your clipboard.

## Data collection
- We do **not** collect, store, sell, or share personal data or browsing activity.
- We do **not** operate any server, and the extension makes **no network requests** of its own.
- We use **no analytics, tracking, advertising, or telemetry**.
- We load **no remote code**.

## Data stored on your device
- **Settings** (minimum word count, noise words, output format, prompt prefix, queue toggle) are saved with `chrome.storage.sync`. If you use Chrome Sync, Google may sync them across your devices under Google's own privacy policy.
- **Batch queue** contents (posts you chose to queue) are saved in `chrome.storage.local` on your device until you clear them or uninstall the extension.

## Clipboard
Text is written to your clipboard only when you click a button. The extension never reads your clipboard.

## Permissions
- `clipboardWrite`: to copy the text you requested.
- `storage`: to save your settings and batch queue.
- Host access to `https://www.linkedin.com/*`: to add buttons and read the post you are viewing.

## Third parties
The text you copy is yours to paste anywhere. What an AI service does with text you paste is governed by that service's policy, not this extension's.

## Affiliation
Not affiliated with or endorsed by LinkedIn or Anthropic.

## Changes and contact
Changes to this policy will be committed to this repository with an updated date. Questions: open an issue on the project's GitHub repository.
