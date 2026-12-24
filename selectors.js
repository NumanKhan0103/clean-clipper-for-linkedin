/*
 * SELECTORS — the ONLY file you should need to edit when LinkedIn changes its DOM.
 *
 * Every entry is an ordered list of fallbacks. content.js joins them with "," so the
 * first one that matches anything wins. LinkedIn ships hashed class names, so prefer
 * ARIA / data-* / structural selectors and keep legacy classes as the last fallback.
 *
 * This is a .js file (not .json) so it can hold regex literals and be loaded by the
 * content script without fetch() or web_accessible_resources.
 */
globalThis.CLIPPER_SELECTORS = {
  // One feed post (or the post on a single-post page).
  post: [
    '[role="listitem"][componentkey^="update-card"]',
    ".feed-shared-update-v2",
    '[data-urn^="urn:li:activity:"]',
    '[data-id^="urn:li:activity:"]',
    '[data-view-name="feed-full-update"]'
  ],

  // The three-dot "control menu" button; our buttons are inserted right before it.
  menu: [
    'button[aria-label*="control menu" i]',
    'button[aria-label*="more actions" i]',
    ".feed-shared-control-menu"
  ],

  // Post body text (also matches comment bodies; content.js splits them apart).
  body: [
    '[data-testid="expandable-text-box"]',
    ".update-components-text",
    ".feed-shared-update-v2__description",
    '[data-ad-preview="message"]'
  ],

  // Author / commenter name, degree, headline, time.
  // Profile links anchor the header lookup; degree/time are parsed from header text via patterns below.
  actorLink: ['a[href*="/in/"]', 'a[href*="/company/"]', 'a[href*="/school/"]'],
  actorHeaderFallback: [".update-components-actor"],
  commentAuthorName: [".comments-post-meta__name-text", ".comments-comment-meta__description-title"],

  // Marker element that separates the post body from the comments section.
  commentBoundary: ['[id*="replaceableCommentTools"]', '[componentkey*="replaceableCommentTools"]'],

  // Comments: new UI uses text boxes after the boundary; legacy UI uses these containers.
  commentItem: [
    "article.comments-comment-entity",
    ".comments-comment-item",
    '[data-urn^="urn:li:comment:"]',
    '[data-id^="urn:li:comment:"]'
  ],
  commentText: [".comments-comment-item__main-content", ".comments-comment-entity__content", ".update-components-text"],
  commentRef: ['[componentkey^="CommentComponentReference"]', '[id^="CommentComponentReference"]'],

  // Expansion: the Comment button that opens the thread (matched in this order).
  commentButton: ['button[aria-label="Comment" i]', 'button[aria-label="Comments" i]', "button.comment-button"],
  // Engagement counts: buttons whose aria-label matches (text content holds the number).
  commentCountLabel: ['button[aria-label*="comment" i]', '[class*="social-counts__comments"]'],
  reactionButtonLabel: /^reaction button/i,
  repostButtonLabel: /^repost/i,
  // Media detection (inside the post body only) for the "image / video / poll / link" stat.
  media: ["video", "img[alt='View image']", "[aria-label*='poll' i]", "a[href*='lnkd.in']", "a[aria-label*='article' i]"],

  // Permalink fallbacks, tried in order after the plain /feed/update/ or /posts/ link:
  // timestamp links and any anchor that carries the activity URN (raw or URL-encoded).
  permalink: [
    'a[href*="/feed/update/"]',
    'a[href*="/posts/"]',
    'a[href*="urn:li:activity"]',
    'a[href*="urn%3Ali%3Aactivity"]',
    'a[href*="ugcPost"]',
    'a[href*="urn:li:share"]'
  ],
  // Attributes on the post (or an ancestor) that hold its URN.
  permalinkAttrHost: ['[data-urn]', '[data-id]', "[data-activity-urn]"],

  // Text patterns (LinkedIn renders these as plain <div>/<p>, not buttons).
  patterns: {
    loadMore: /^(load|see|show|view)\s+(\d+\s+)?(more|previous)\s+comments$/i,
    copyLinkMenuItem: /^copy link to post$/i,
    degree: /\b(1st|2nd|3rd\+?)\b/i,
    time: /(?:^|[\s•·])(\d+\s?(?:s|m|h|d|w|mo|yr)|\d+\s?(?:sec|min|hr|hour|day|week|month|year)s?)(?=\s|$|•|·|\W)/i,
    postPath: /\/(feed\/update|posts)\//,
    // Matches raw and URL-encoded (%3A) URNs; normalise with .replace(/%3A/gi, ":").
    postUrn: /urn(?::|%3A)li(?::|%3A)(?:activity|ugcPost|share)(?::|%3A)\d+/i,
    // Header lines that are NOT the author's headline: "X likes this", "X commented on this", ads.
    socialProof: /\b(likes?|loves?|celebrates?|supports?|reacted\s+to|commented\s+on|replied\s+to|reposted|shared)\s+this(\s+post)?\s*$|\bfinds?\s+this\s+\w+\s*$|^(promoted|sponsored)\b|^\d[\d,.]*\s*(k\s*)?(others?|reactions?|comments?|reposts?)\b|\band\s+\d+\s+others?\b|\bcommented\s*$|\bfollows?\s+this\s+page\s*$/i,
    // Exact label, or the label with a short suffix (e.g. "Promoted by X").
    promoted: /^(promoted|sponsored)(\s+by\b.{0,40})?$/i
  }
};
