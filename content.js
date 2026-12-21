/*
 * content.js: runs on linkedin.com (isolated world). Load order is set in manifest.json:
 *   selectors.js -> prompts.js -> format.js -> content.js   (they share globals)
 *
 * Sections below:
 *   Preferences      chrome.storage.sync, defaults from format.js; noise regex rebuilt on change
 *   Selectors        built from selectors.js (edit THAT file when LinkedIn changes its DOM)
 *   Post / comments  original working extraction logic, unchanged apart from reading selectors.js
 *   Capture          turns a post into plain data; format.js renders it as Markdown / plain text
 *   UI               3 buttons per post (Copy post, Copy post + N comments, + Queue)
 *   Batch queue      chrome.storage.local, so queued posts survive feed refreshes
 *   Observer         debounced MutationObserver that adds buttons to newly loaded posts
 */
(() => {
  "use strict";

  const S =globalThis.CLIPPER_SELECTORS; // selectors.js
  const PROMPTS = globalThis.CLIPPER_PROMPTS; // prompts.js
  const FMT = globalThis.ClipperFormat; // format.js
  if (!S || !PROMPTS || !FMT) return;

  /* ---------- Config ---------- */
  const DEBOUNCE_MS = 250; // MutationObserver debounce so feed scrolling stays fast
  const BAR_CLASS = "clipper-bar";
  // Queue size (prefs.maxQueue) and comment depth (prefs.commentTarget) are user settings; see format.js DEFAULTS.

  /* ---------- Preferences (chrome.storage.sync) ---------- */
  let prefs = { ...FMT.DEFAULTS };
  let noiseRe = null; // filler-word stripper (built-in + user words)
  let noiseWords = [];
  let queueCount = 0;

  // Built-in filler words used to detect "nothing but praise" comments.
  const BASE_NOISE =
    "congrats?|congratulations|nice|good|great|awesome|amazing|excellent|fantastic|wonderful|brilliant|" +
    "post|share|sharing|insight|insights|work|job|read|stuff|one|thanks?|thank\\s+you|you|for|this|so|very|much|" +
    "well\\s+said|well\\s+done|love|loved|like|agree|agreed|totally|absolutely|exactly|true|" +
    "cfbr|interested|following|insightful|useful|helpful|informative|inspiring|wow|yes|indeed|" +
    "all\\s+the\\s+best|best\\s+wishes|keep\\s+it\\s+up|spot\\s+on|well|and|a|the|is|it|really";

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const applyPrefs = (p) => {
    prefs = { ...FMT.DEFAULTS, ...p };
    prefs.minWords = Math.max(1, parseInt(prefs.minWords, 10) || FMT.DEFAULTS.minWords);
    prefs.maxQueue = FMT.clampQueue(parseInt(prefs.maxQueue, 10) || FMT.DEFAULTS.maxQueue);
    prefs.commentTarget = Math.min(200, Math.max(10, parseInt(prefs.commentTarget, 10) || FMT.DEFAULTS.commentTarget));
    noiseWords = prefs.noiseWords == null ? PROMPTS.defaultNoiseWords.map((w) => w.toLowerCase()) : FMT.parseWords(prefs.noiseWords);
    const user = noiseWords.map((w) => esc(w).replace(/\s+/g, "\\s+"));
    noiseRe = new RegExp("\\b(?:" + [BASE_NOISE, ...user].join("|") + ")\\b", "giu");
    refreshUi();
    scan(); // e.g. "Hide buttons on Promoted ads" toggled: add/remove bars right away
  };

  const store = (area) => (chrome?.runtime?.id ? chrome.storage?.[area] : null);

  const loadPrefs = () => {
    const sync = store("sync");
    if (!sync) return;
    sync.get(FMT.DEFAULTS, applyPrefs);
  };
  const loadQueue = () => {
    const local = store("local");
    if (!local) return;
    local.get({ queue: [] }, (r) => {
      queueCount = r.queue.length;
      refreshUi();
    });
  };

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "sync") loadPrefs();
      if (area === "local" && changes.queue) {
        queueCount = (changes.queue.newValue || []).length;
        refreshUi();
      }
    });
  } catch {}

  /* ---------- Low-value comment detection ---------- */
  // Buckets for low-value comments (first match wins).
  const CATEGORIES = [
    ["mashallah", /\b(masha\s?allah|mashaallah|subhan\s?allah|barakallah|alhamdulillah|jazak\w*)\b/i],
    ["congrats", /\b(congrat\w*|bravo|kudos|well deserved|mabr\w*|mubarak)\b/i],
    ["cfbr/interested", /\b(cfbr|interested|following|dm|pm)\b|check for better reach|see comment|commenting for|for better reach/i],
    ["good luck", /\b(good luck|best wishes|all the best|wish(?:es)? you)\b/i],
    ["thanks", /\bthank/i],
    ["praise/agree", /\b(great|nice|good|awesome|amazing|excellent|fantastic|wonderful|brilliant|love|loved|insight\w*|useful|helpful|well said|well done|inspiring|true|agree\w*|exactly|spot on|wow)\b/i]
  ];

  const GENERIC_WHEN_SHORT = ["mashallah", "congrats", "cfbr/interested", "good luck", "thanks"];

  /* ---------- Selectors (built from selectors.js) ---------- */
  const SEL = {
    post: S.post.join(","),
    menu: S.menu.join(","),
    body: S.body.join(","),
    legacyComment: S.commentItem.join(","),
    legacyCommentText: S.commentText.join(", "),
    commentBoundary: S.commentBoundary.join(", "),
    actorLink: S.actorLink.join(", "),
    commentRef: S.commentRef.join(", "),
    commentName: S.commentAuthorName.join(", "),
    commentCount: S.commentCountLabel.join(", "),
    media: S.media.join(", ")
  };
  const P = S.patterns;
  const DEGREE_RE = P.degree;
  const TIME_RE = P.time;

  /* ---------- Helpers ---------- */
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const lines = (el) => (el?.innerText || "").split("\n").map(clean).filter(Boolean);
  const BAR_RE = /^(copy post|copy content|copy \+ comments|\+ queue|queued|no comments|opening comments|loading|fetching link|copied|failed)/i;
  const cleanName = (s) =>
    clean(
      (s || "")
        .replace(DEGREE_RE, "")
        .replace(/,?\s*(open to work|hiring)?\s*(verified|premium)\s+profile.*$/i, "")
        .replace(/\s*(open to work|hiring)\s*$/i, "")
        .replace(/[•·+]\s*$/, "")
    );
  // Cheap lookup: check textContent length first (no layout), regex second. Calling innerText on
  // every div in the feed forces layout per element and can freeze the page.
  const findByText = (root, re, max = 60) => {
    let hit = null;
    for (const e of root.querySelectorAll("div,p,span,button,a,li")) {
      const t = e.textContent;
      if (t.length > max || e.children.length > 3) continue;
      if (re.test(t.trim())) hit = e; // keep the innermost / last match
    }
    return hit;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const waitFor = async (fn, timeout = 5000, step = 150) => {
    const t = Date.now();
    while (Date.now() - t < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return fn();
  };

  const squeeze = (s) =>
    clean(
      (s || "")
        .replace(/\bhashtag\s*(?=#)/gi, "")
        .replace(/[…\.]{1,3}\s*(see more|more)\s*$/i, "")
        .replace(/\s*(see more|…\s*more)\s*$/i, "")
    );

  /* ---------- Post structure ---------- */
  const legacyComments = (post) => Array.from(post.querySelectorAll(SEL.legacyComment));

  // In the feed, comments render inside the post. On a single-post page they render in a
  // sibling section, so widen the search scope to the nearest ancestor that holds both.
  const commentScope = (post) => {
    if (!P.postPath.test(location.pathname)) return post;
    const ref = document.querySelector(SEL.commentRef);
    if (!ref || post.contains(ref)) return post;
    let el = post.parentElement;
    while (el && !el.contains(ref)) el = el.parentElement;
    return el || document.body;
  };

  // Splits text boxes into the post's own body vs. comment bodies.
  const splitBoxes = (post) => {
    const scope = commentScope(post);
    const boxes = Array.from(scope.querySelectorAll(SEL.body)).filter(
      (el) => !el.closest(SEL.legacyComment) && (post.contains(el) || el.closest(SEL.commentRef))
    );
    const boundary = post.querySelector(SEL.commentBoundary);
    const after = (el) =>
      !post.contains(el) || (boundary && (boundary.contains(el) || !!(boundary.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)));
    if (boundary) return { body: boxes.filter((e) => !after(e)), comments: boxes.filter(after), scope };
    const inside = boxes.filter((e) => post.contains(e));
    return { body: inside.slice(0, 1), comments: boxes.filter((e) => e !== inside[0]), scope };
  };

  const getPostText = (post) => {
    let best = "";
    for (const el of splitBoxes(post).body) {
      const t = clean(el.innerText);
      if (t.length > best.length) best = t;
    }
    return squeeze(best);
  };

  const getActor = (post) => {
    const menu = post.querySelector(SEL.menu);
    const labelName = cleanName((menu?.getAttribute("aria-label") || "").match(/\bpost by\s+(.+)$/i)?.[1] || "");
    let header = null;
    for (let el = menu?.parentElement; el && el !== post; el = el.parentElement) {
      const hasLink = Array.from(el.querySelectorAll(SEL.actorLink)).some((a) => clean(a.innerText));
      // Keep climbing past rows like "Followed by X" until the author's own name is inside.
      if (hasLink && (!labelName || (el.innerText || "").includes(labelName))) {
        header = el;
        break;
      }
    }
    header = header || post.querySelector(S.actorHeaderFallback.join(",")) || menu?.parentElement || post;
    // Drop our own button labels and social-proof rows ("X likes this", "Promoted") so they never
    // become the author's headline.
    const hLines = lines(header).filter((l) => !BAR_RE.test(l) && !/^feed post$/i.test(l) && !P.socialProof.test(l)).slice(0, 12);

    let author = (menu?.getAttribute("aria-label") || "").match(/\bpost by\s+(.+)$/i)?.[1] || "";
    if (!author) {
      const link = Array.from(post.querySelectorAll(SEL.actorLink)).find((a) => clean(a.innerText));
      author = link ? lines(link)[0] : hLines[0] || "";
    }
    author = cleanName(author);

    const joined = hLines.join(" • ");
    const degree = (joined.match(DEGREE_RE) || [])[1] || "";
    const time = ((joined.match(TIME_RE) || [])[1] || "").replace(/\s+/g, "");

    const headline =
      hLines.find(
        (l) =>
          l !== author &&
          !l.startsWith(author) &&
          !DEGREE_RE.test(l) &&
          !TIME_RE.test(l) &&
          !/^(feed post|follow|followed by|connect|\+|•|promoted|visible to anyone|contact us|premium)/i.test(l) &&
          l.length > 3
      ) || "";

    return { author: author || "Unknown", degree, headline, time };
  };

  /* ---------- Comments ---------- */
  // Smallest ancestor holding a profile link that is NOT inside the comment text (those are @mentions).
  const climbToContainer = (box, post) => {
    let el = box.parentElement;
    while (el && el !== post) {
      const hit = Array.from(el.querySelectorAll(SEL.actorLink)).some((a) => !box.contains(a) && clean(a.innerText));
      if (hit) return el;
      el = el.parentElement;
    }
    return box.parentElement;
  };

  // Returns [{container, box}] for every comment currently in the DOM.
  const getCommentItems = (post) => {
    const legacy = legacyComments(post)
      .map((c) => ({ container: c, box: c.querySelector(SEL.legacyCommentText) }))
      .filter((x) => x.box);
    if (legacy.length) return legacy;
    const { comments, scope } = splitBoxes(post);
    return comments.map((box) => ({ container: climbToContainer(box, scope), box }));
  };

  const parseComment = ({ container, box }) => {
    let text = squeeze(box.innerText);
    // Drop a leading @mention ("Md Bulbul Hossain Thank you" -> "Thank you").
    for (const a of box.querySelectorAll(SEL.actorLink)) {
      const t = clean(a.innerText);
      if (t && text.startsWith(t)) text = text.slice(t.length).replace(/^[\s,:@-]+/, "");
    }
    if (!text) return null;
    const boxLines = new Set(lines(box));
    const meta = lines(container).filter((l) => !boxLines.has(l));
    const nameEl =
      container.querySelector(SEL.commentName) ||
      Array.from(container.querySelectorAll(SEL.actorLink)).find((a) => !box.contains(a) && clean(a.innerText));
    let author = nameEl ? lines(nameEl)[0] : meta[0] || "";
    author = cleanName(author);
    const head = meta.slice(0, 8).join(" • ");
    return {
      author: author || "Unknown",
      degree: (head.match(DEGREE_RE) || [])[1] || "",
      time: ((head.match(TIME_RE) || [])[1] || "").replace(/\s+/g, ""),
      text
    };
  };

  const isLowValue = (text) => {
    const letters = text.replace(/[^\p{L}\p{N}\s]/gu, " ");
    const words = letters.split(/\s+/).filter(Boolean);
    if (words.length < prefs.minWords) return true;
    // Numan: short "congrats / thanks / CFBR" comments (under 12 words) count as generic,
    // even if they pass the word count. Longer, real comments are kept.
    if (words.length < 12 && GENERIC_WHEN_SHORT.some((n) => CATEGORIES.find((c) => c[0] === n)[1].test(text))) return true;
    return letters.replace(noiseRe, " ").split(/\s+/).filter(Boolean).length < 3;
  };

  const categorize = (text) => {
    for (const [name, re] of CATEGORIES) if (re.test(text)) return name;
    const lower = text.toLowerCase();
    const hit = noiseWords.find((w) => new RegExp("(?:^|[^\\p{L}\\p{N}])" + esc(w).replace(/\s+/g, "\\s+") + "(?![\\p{L}\\p{N}])", "iu").test(lower));
    return hit || "other short";
  };

  const analyzeComments = (post) => {
    const seen = new Set();
    const kept = [];
    const buckets = {};
    const bump = (cat, text) => {
      const b = (buckets[cat] = buckets[cat] || { n: 0, samples: [] });
      b.n++;
      const t = text.length > 40 ? text.slice(0, 40) + "…" : text;
      if (b.samples.length < 3 && !b.samples.includes(t)) b.samples.push(t);
    };
    let loaded = 0;
    for (const item of getCommentItems(post)) {
      const c = parseComment(item);
      if (!c) continue;
      const key = c.author + "|" + c.text;
      if (seen.has(key)) continue;
      seen.add(key);
      loaded++;
      if (isLowValue(c.text)) {
        bump(categorize(c.text), c.text);
      } else kept.push(c);
    }
    return { kept, buckets, loaded };
  };

  /* ---------- Comment count + comment button ---------- */
  const findCommentButton = (post) => {
    for (const sel of S.commentButton) {
      const b = post.querySelector(sel);
      if (b) return b;
    }
    return null;
  };

  const parseCount = (txt) => {
    const m = clean(txt).match(/^(\d[\d,\.]*)\s*(k)?$/i);
    return m ? Math.round(parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1)) : 0;
  };

  const getCommentCount = (post) => {
    // New UI: <button aria-label="Comment"> whose text is just the number.
    const n = parseCount(findCommentButton(post)?.innerText);
    if (n) return n;
    // Older UI: "20 comments" label/link.
    for (const el of post.querySelectorAll(SEL.commentCount)) {
      const m = /(\d[\d,\.]*)\s*comments?\b/i.exec((el.getAttribute("aria-label") || "") + " " + (el.innerText || ""));
      if (m) return parseInt(m[1].replace(/[,\.]/g, ""), 10) || 0;
    }
    return 0;
  };

  // Engagement numbers + media type give the AI context for tone and effort of a reply.
  const btnNumber = (post, re) => {
    const b = Array.from(post.querySelectorAll("button")).find((x) => re.test(x.getAttribute("aria-label") || ""));
    return parseCount(b?.innerText);
  };

  const getStats = (post) => {
    const parts = [];
    const r = btnNumber(post, S.reactionButtonLabel);
    const rp = btnNumber(post, S.repostButtonLabel);
    if (r) parts.push(`${r.toLocaleString("en-US")} reactions`);
    const c = getCommentCount(post);
    if (c) parts.push(`${c} comments`);
    if (rp) parts.push(`${rp} reposts`);
    const boundary = post.querySelector(SEL.commentBoundary);
    const inBody = (el) => !boundary || !(boundary.contains(el) || boundary.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const media = Array.from(post.querySelectorAll(SEL.media)).filter(inBody);
    const kind = media.some((e) => e.tagName === "VIDEO") ? "video"
      : media.some((e) => e.matches("[aria-label*='poll' i]")) ? "poll"
      : media.some((e) => e.tagName === "IMG") ? "image"
      : media.length ? "link" : "text-only";
    parts.push(kind);
    return parts.join(" · ");
  };

  // LinkedIn renders "See 42 more comments" as a plain <div>/<p>, not a <button>.
  const findLoadMore = (post) => findByText(commentScope(post), P.loadMore, 40);

  /* ---------- Post link ---------- */
  const urnLink = (s) => {
    const m = P.postUrn.exec(s || "");
    return m ? `https://www.linkedin.com/feed/update/${m[0].replace(/%3A/gi, ":")}/` : "";
  };

  // Tries, in order: (1) a post/timestamp link, (2) a URN attribute on the post or an ancestor,
  // (3) any anchor carrying the URN (raw or encoded), (4) the URN anywhere in the post's HTML,
  // (5) the current URL on single-post pages. The "Copy link to post" menu is the last resort.
  const linkFromDom = (post) => {
    const inComment = (x) => x.closest(SEL.legacyComment) || x.closest(SEL.commentRef);
    const anchors = Array.from(post.querySelectorAll(S.permalink.join(","))).filter((x) => !inComment(x));
    const direct = anchors.find((x) => P.postPath.test(x.href));
    if (direct) return direct.href.split("?")[0];

    const host = post.closest(S.permalinkAttrHost.join(",")) || post.querySelector(S.permalinkAttrHost.join(","));
    for (const el of [post, host]) {
      for (const attr of ["data-urn", "data-id", "data-activity-urn"]) {
        const l = urnLink(el?.getAttribute?.(attr));
        if (l) return l;
      }
    }
    for (const x of anchors) {
      const l = urnLink(x.getAttribute("href"));
      if (l) return l;
    }
    const html = urnLink(post.outerHTML);
    if (html) return html;
    if (P.postPath.test(location.pathname)) return location.href.split("?")[0];
    return "";
  };

  // LinkedIn only exposes the post ID in the DOM for some posts. Otherwise use its own
  // "Copy link to post" menu item; link-capture.js (page world) forwards the URL it writes to the clipboard.
  const linkFromMenu = async (post) => {
    const menu = post.querySelector(SEL.menu);
    const btn = menu?.closest("button") || menu;
    if (!btn) return "";
    let got = "";
    const onCopy = (e) => (got = e.detail || "");
    document.addEventListener("clipper-copy-link", onCopy);
    try {
      btn.click();
      const item = await waitFor(() => findByText(document, P.copyLinkMenuItem, 30), 3000, 150);
      if (!item) return "";
      item.click();
      await waitFor(() => got, 3000, 150);
    } finally {
      document.removeEventListener("clipper-copy-link", onCopy);
      if (btn.getAttribute("aria-expanded") === "true") btn.click(); // close menu if still open
    }
    return got;
  };

  // Numan: get the link from the page first, else from LinkedIn's "Copy link to post" menu.
  // The menu can take 1-2 seconds, so we wait longer and retry up to 3 times. Empty results aren't saved.
  const getPostLink = async (post) => {
    if (post._link) return post._link;
    let link = linkFromDom(post);
    for (let i = 0; !link && i < 3; i++) {
      link = await linkFromMenu(post);
      if (!link) await sleep(400);
    }
    if (link) post._link = link;
    return link;
  };

  /* ---------- Capture (plain data; format.js turns it into text) ---------- */
  const capturePost = async (post, withComments) => {
    const a = getActor(post);
    // Numan: size of a plain "select all + copy" of this post. Used to show "tokens saved".
    const rawTokens = FMT.estimateTokens((withComments ? commentScope(post) : post).innerText);
    const d = {
      author: a.author,
      degree: a.degree,
      headline: a.headline,
      time: a.time,
      link: await getPostLink(post),
      stats: getStats(post),
      total: getCommentCount(post),
      text: getPostText(post),
      withComments,
      rawTokens
    };
    if (!withComments) return d;

    const { kept, buckets, loaded } = analyzeComments(post);
    const isAuthor = (c) => c.author.toLowerCase() === a.author.toLowerCase();
    d.loaded = loaded;
    d.keptTotal = kept.length;
    d.kept = kept.slice(0, FMT.MAX_KEPT).map((c) => ({ ...c, isAuthor: isAuthor(c) }));
    d.buckets = Object.entries(buckets)
      .sort((x, y) => y[1].n - x[1].n)
      .map(([cat, b]) => ({ cat, n: b.n, samples: b.samples }));
    return d;
  };

  const output = (items) => FMT.render(items, prefs, PROMPTS);
  // "Copied ✓ · ~1.2k tokens": lets you gauge how much context you're about to paste.
  const copiedLabel = (text, d) => {
    const saved = d?.rawTokens ? Math.max(0, d.rawTokens - FMT.estimateTokens(FMT.render([d], { ...prefs, prefixMode: "custom", customPrefix: "" }, PROMPTS))) : 0;
    // Numan: show only what was saved, never the cost.
    return saved ? `Copied ✓ · saved ~${FMT.fmtTokens(saved)} tokens` : "Copied ✓";
  };

  /* ---------- Clipboard + UI ---------- */
  const writeClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {}
      ta.remove();
      return ok;
    }
  };

  const STYLE = {
    base: "font:600 11px/1 -apple-system,system-ui,sans-serif;padding:5px 11px;margin:0;border-radius:14px;white-space:nowrap;flex:0 0 auto;",
    on: "border:1px solid #0a66c2;background:#fff;color:#0a66c2;cursor:pointer;",
    off: "border:1px solid #d0d0d0;background:#f3f2ef;color:#888;cursor:default;",
    ok: "border:1px solid #0a66c2;background:#0a66c2;color:#fff;cursor:pointer;",
    hint: "border:1px solid #b24020;background:#fff4ef;color:#b24020;cursor:pointer;"
  };

  const setBtn = (btn, label, mode) => {
    btn.textContent = label;
    btn.style.cssText = STYLE.base + STYLE[mode];
  };

  const flash = (btn, label, mode, restore) => {
    clearTimeout(btn._t);
    setBtn(btn, label, mode);
    btn._t = setTimeout(restore, 1800);
  };

  const makeBtn = () => {
    const b = document.createElement("button");
    b.type = "button";
    return b;
  };

  // Expands comments (if collapsed), loads a few more pages, then restores the collapsed state.
  // Returns post data with comments, or null (after flashing a hint on the button).
  const captureWithComments = async (post, btn, idleLabel) => {
    let opened = false;
    try {
      if (getCommentItems(post).length === 0) {
        const cb = findCommentButton(post);
        if (!cb) return void flash(btn, "Open comments first ↓", "hint", () => setBtn(btn, idleLabel(), "on"));
        setBtn(btn, "Opening comments…", "off");
        cb.click();
        opened = true;
        await waitFor(() => getCommentItems(post).length > 0, 5000);
      }
      // Load "more comments" pages until we reach the user's target (30/50/100) or the post's total.
      // Each click loads roughly 8-10 comments; the extra +2 absorbs pages that add fewer.
      const target = Math.min(getCommentCount(post) || prefs.commentTarget, prefs.commentTarget);
      const maxClicks = Math.ceil(target / 8) + 2;
      for (let i = 0; i < maxClicks; i++) {
        const have = getCommentItems(post).length;
        if (have >= target) break;
        const more = findLoadMore(post);
        if (!more) break;
        setBtn(btn, `Loading ${have}/${target}…`, "off");
        more.click();
        await waitFor(() => getCommentItems(post).length > have, 4000, 150);
        await sleep(300);
        if (getCommentItems(post).length <= have) break; // no progress: stop instead of spinning
      }
      if (getCommentItems(post).length === 0) {
        return void flash(btn, "No comments loaded", "hint", () => setBtn(btn, idleLabel(), "on"));
      }
      return await capturePost(post, true);
    } finally {
      // Numan: LinkedIn's Comment button no longer closes the thread (tested live), so we stopped
      // clicking it again. The thread just stays open.
      void opened;
    }
  };

  const copyWithComments = async (post, btn, idleLabel) => {
    if (btn._busy) return;
    btn._busy = true;
    try {
      const d = await captureWithComments(post, btn, idleLabel);
      if (!d) return;
      const text = output([d]);
      const ok = await writeClipboard(text);
      flash(btn, ok ? copiedLabel(text, d) : "Failed", ok ? "ok" : "hint", () => setBtn(btn, idleLabel(), "on"));
    } catch (err) {
      console.warn("[clipper]", err);
      flash(btn, "Failed", "hint", () => setBtn(btn, idleLabel(), "on"));
    } finally {
      btn._busy = false;
    }
  };

  /* ---------- Batch queue (chrome.storage.local) ---------- */
  const queueLabel = () => `+ Queue (${queueCount}/${prefs.maxQueue})`;

  // Captures the post (with filtered comments by default) into chrome.storage.local so it survives
  // feed refreshes; the popup renders and copies the whole queue later.
  const addToQueue = async (post, btn) => {
    if (btn._busy) return;
    btn._busy = true;
    const restore = () => setBtn(btn, queueLabel(), "on");
    try {
      const local = store("local");
      if (!local) return flash(btn, "Reload page", "hint", restore);
      let d;
      if (prefs.queueWithComments && getCommentCount(post) > 0) {
        d = await captureWithComments(post, btn, queueLabel); // opens thread and loads pages (it stays open)
        if (!d) return; // hint already shown (e.g. "No comments loaded")
      } else {
        d = await capturePost(post, getCommentItems(post).length > 0); // no auto-expand
      }
      d.addedAt = Date.now();
      const { queue } = await local.get({ queue: [] });
      const key = (x) => x.link || x.author + "|" + x.text.slice(0, 80);
      const i = queue.findIndex((x) => key(x) === key(d));
      if (i >= 0) {
        // Re-queueing upgrades a post-only entry to one with comments; otherwise it's a duplicate.
        if (!d.withComments || queue[i].withComments) return flash(btn, "Already queued", "hint", restore);
        queue[i] = d;
        await local.set({ queue });
        return flash(btn, "Updated ✓", "ok", restore);
      }
      if (queue.length >= prefs.maxQueue) return flash(btn, `Queue full (${prefs.maxQueue})`, "hint", restore);
      queue.push(d);
      await local.set({ queue });
      queueCount = queue.length;
      flash(btn, d.link ? `Queued ✓ ${queue.length}/${prefs.maxQueue}` : "Queued (no link)", d.link ? "ok" : "hint", restore);
    } catch (err) {
      console.warn("[clipper]", err);
      flash(btn, "Failed", "hint", restore);
    } finally {
      btn._busy = false;
    }
  };

  const ensureBar = (post) => {
    let bar = post._clipperBar;
    if (bar && bar.isConnected) return bar;

    const menu = post.querySelector(SEL.menu);
    if (!menu) return null;

    bar = document.createElement("span");
    bar.className = BAR_CLASS;
    // Own full-width strip at the top of the post, so the author name/headline keep the whole header row.
    bar.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:6px;width:100%;box-sizing:border-box;padding:8px 12px;border-bottom:1px solid rgba(128,128,128,.25);";

    const copyBtn = makeBtn();
    setBtn(copyBtn, "Copy post", "on");
    copyBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      setBtn(copyBtn, "Fetching link…", "off");
      let ok = false;
      let text = "";
      let d = null;
      try {
        d = await capturePost(post, false);
        text = output([d]);
        ok = await writeClipboard(text);
      } catch (err) {
        console.warn("[clipper]", err);
      }
      flash(copyBtn, ok ? copiedLabel(text, d) : "Failed", ok ? "ok" : "hint", () => setBtn(copyBtn, "Copy post", "on"));
    });

    const comBtn = makeBtn();
    const idle = () => `Copy post + ${bar._n || 0} comments`;
    comBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!comBtn.disabled) copyWithComments(post, comBtn, idle);
    });

    const qBtn = makeBtn();
    setBtn(qBtn, queueLabel(), "on");
    qBtn.style.display = prefs.batchEnabled ? "" : "none";
    qBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      addToQueue(post, qBtn);
    });

    bar.append(copyBtn, comBtn, qBtn);
    bar._comBtn = comBtn;
    bar._qBtn = qBtn;
    post.insertBefore(bar, post.firstChild);
    post._clipperBar = bar;
    return bar;
  };

  // Re-sync queue buttons after a preference or queue change.
  const refreshUi = () => {
    for (const bar of document.querySelectorAll("." + BAR_CLASS)) {
      const q = bar._qBtn;
      if (!q) continue;
      q.style.display = prefs.batchEnabled ? "" : "none";
      if (!q._busy && !q._t) setBtn(q, queueLabel(), "on");
    }
  };

  // "Promoted" ads: a "yes" is remembered for the post.
  const isPromoted = (post) => {
    if (post._promoted) return true; // a positive result is final
    // Numan: LinkedIn can draw the "Promoted" label a moment late, so we check up to 5 times
    // before deciding a post is not an ad.
    if ((post._promChecks || 0) < 5 && post.querySelector(SEL.menu)) {
      post._promChecks = (post._promChecks || 0) + 1;
      post._promoted = !!findByText(post, P.promoted, 60);
    }
    return !!post._promoted;
  };

  const refreshPost = (post) => {
    if (prefs.hideAds && isPromoted(post)) {
      post._clipperBar?.remove();
      post._clipperBar = null;
      return;
    }
    const bar = ensureBar(post);
    if (!bar || bar._comBtn._busy) return;
    const n = getCommentCount(post);
    if (n === bar._n) return;
    bar._n = n;
    bar._comBtn.disabled = n === 0;
    setBtn(bar._comBtn, n > 0 ? `Copy post + ${n} comment${n === 1 ? "" : "s"}` : "No comments yet", n > 0 ? "on" : "off");
  };

  const scan = () => {
    for (const post of document.querySelectorAll(SEL.post)) {
      if (post.parentElement?.closest(SEL.post)) continue; // nested/embedded: outermost owns the bar
      refreshPost(post);
    }
  };

  /* ---------- Debounced observer ---------- */
  let timer = 0;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(scan, DEBOUNCE_MS);
  };

  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.addedNodes.length && !(m.target instanceof Element && m.target.closest?.("." + BAR_CLASS))) {
        schedule();
        return;
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  applyPrefs(FMT.DEFAULTS); // works immediately with defaults; real prefs arrive async
  loadPrefs();
  loadQueue();
  scan();
})();
