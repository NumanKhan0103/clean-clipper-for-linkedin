(() => {
  "use strict";

  /* ---------- Config ---------- */
  const MIN_WORDS = 5;
  const DEBOUNCE_MS = 250;
  const MAX_LOAD_MORE = 2; // each click loads ~10-20 more comments
  const MAX_KEPT = 25; // cap meaningful comments to keep the paste small
  const MAX_COMMENT_CHARS = 300;

  // Filler words used to detect "nothing but praise" comments.
  const NOISE_RE = new RegExp(
    "\\b(?:congrats?|congratulations|nice|good|great|awesome|amazing|excellent|fantastic|wonderful|brilliant|" +
      "post|share|sharing|insight|insights|work|job|read|stuff|one|thanks?|thank\\s+you|you|for|this|so|very|much|" +
      "well\\s+said|well\\s+done|love|loved|like|agree|agreed|totally|absolutely|exactly|true|" +
      "cfbr|interested|following|insightful|useful|helpful|informative|inspiring|wow|yes|indeed|" +
      "all\\s+the\\s+best|best\\s+wishes|keep\\s+it\\s+up|spot\\s+on|well|and|a|the|is|it|really)\\b",
    "giu"
  );

  // Buckets for low-value comments (first match wins).
  const CATEGORIES = [
    ["mashallah", /\b(masha\s?allah|mashaallah|subhan\s?allah|barakallah|alhamdulillah|jazak\w*)\b/i],
    ["congrats", /\b(congrat\w*|bravo|kudos|well deserved)\b/i],
    ["cfbr/interested", /\b(cfbr|interested|following|dm|pm)\b|check for better reach|see comment|commenting for|for better reach/i],
    ["good luck", /\b(good luck|best wishes|all the best|wish(?:es)? you)\b/i],
    ["thanks", /\bthank/i],
    ["praise/agree", /\b(great|nice|good|awesome|amazing|excellent|fantastic|wonderful|brilliant|love|loved|insight\w*|useful|helpful|well said|well done|inspiring|true|agree\w*|exactly|spot on|wow)\b/i]
  ];

  // LinkedIn now ships hashed class names, so prefer ARIA / data-* / structure; keep legacy classes as fallback.
  const SEL = {
    post: [
      '[role="listitem"][componentkey^="update-card"]',
      ".feed-shared-update-v2",
      '[data-urn^="urn:li:activity:"]',
      '[data-id^="urn:li:activity:"]',
      '[data-view-name="feed-full-update"]'
    ].join(","),
    menu: [
      'button[aria-label*="control menu" i]',
      'button[aria-label*="more actions" i]',
      ".feed-shared-control-menu"
    ].join(","),
    body: [
      '[data-testid="expandable-text-box"]',
      ".update-components-text",
      ".feed-shared-update-v2__description",
      '[data-ad-preview="message"]'
    ].join(","),
    legacyComment: [
      "article.comments-comment-entity",
      ".comments-comment-item",
      '[data-urn^="urn:li:comment:"]',
      '[data-id^="urn:li:comment:"]'
    ].join(","),
    legacyCommentText: ".comments-comment-item__main-content, .comments-comment-entity__content, .update-components-text",
    commentBoundary: '[id*="replaceableCommentTools"], [componentkey*="replaceableCommentTools"]',
    actorLink: 'a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]'
  };

  const DEGREE_RE = /\b(1st|2nd|3rd\+?)\b/i;
  const TIME_RE = /(?:^|[\s•·])(\d+\s?(?:s|m|h|d|w|mo|yr)|\d+\s?(?:sec|min|hr|hour|day|week|month|year)s?)(?=\s|$|•|·|\W)/i;

  /* ---------- Helpers ---------- */
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const lines = (el) => (el?.innerText || "").split("\n").map(clean).filter(Boolean);
  const BAR_RE = /^(copy post|copy content|copy \+ comments|no comments|opening comments|loading comments|fetching link|copied|failed)/i;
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

  const COMMENT_REF = '[componentkey^="CommentComponentReference"], [id^="CommentComponentReference"]';

  // In the feed, comments render inside the post. On a single-post page they render in a
  // sibling section, so widen the search scope to the nearest ancestor that holds both.
  const commentScope = (post) => {
    if (!/\/(feed\/update|posts)\//.test(location.pathname)) return post;
    const ref = document.querySelector(COMMENT_REF);
    if (!ref || post.contains(ref)) return post;
    let el = post.parentElement;
    while (el && !el.contains(ref)) el = el.parentElement;
    return el || document.body;
  };

  // Splits text boxes into the post's own body vs. comment bodies.
  const splitBoxes = (post) => {
    const scope = commentScope(post);
    const boxes = Array.from(scope.querySelectorAll(SEL.body)).filter(
      (el) => !el.closest(SEL.legacyComment) && (post.contains(el) || el.closest(COMMENT_REF))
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
    header = header || post.querySelector(".update-components-actor") || menu?.parentElement || post;
    const hLines = lines(header).filter((l) => !BAR_RE.test(l) && !/^feed post$/i.test(l)).slice(0, 12);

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
      container.querySelector(".comments-post-meta__name-text, .comments-comment-meta__description-title") ||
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
    if (words.length < MIN_WORDS) return true;
    return letters.replace(NOISE_RE, " ").split(/\s+/).filter(Boolean).length < 3;
  };

  const categorize = (text) => {
    for (const [name, re] of CATEGORIES) if (re.test(text)) return name;
    return "other short";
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
  const findCommentButton = (post) =>
    Array.from(post.querySelectorAll("button")).find((b) => /^comments?$/i.test(b.getAttribute("aria-label") || "")) ||
    post.querySelector("button.comment-button");

  const getCommentCount = (post) => {
    // New UI: <button aria-label="Comment"> whose text is just the number.
    const btn = findCommentButton(post);
    const n = (clean(btn?.innerText).match(/^(\d[\d,\.]*)\s*(k)?$/i) || []);
    if (n[1]) return Math.round(parseFloat(n[1].replace(/,/g, "")) * (n[2] ? 1000 : 1));
    // Older UI: "20 comments" label/link.
    for (const el of post.querySelectorAll('button[aria-label*="comment" i], [class*="social-counts__comments"]')) {
      const m = /(\d[\d,\.]*)\s*comments?\b/i.exec((el.getAttribute("aria-label") || "") + " " + (el.innerText || ""));
      if (m) return parseInt(m[1].replace(/[,\.]/g, ""), 10) || 0;
    }
    return 0;
  };

  // Engagement numbers + media type give Claude context for tone and effort of a reply.
  const btnNumber = (post, re) => {
    const b = Array.from(post.querySelectorAll("button")).find((x) => re.test(x.getAttribute("aria-label") || ""));
    const m = clean(b?.innerText).match(/^(\d[\d,\.]*)\s*(k)?$/i);
    return m ? Math.round(parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1)) : 0;
  };

  const getStats = (post) => {
    const parts = [];
    const r = btnNumber(post, /^reaction button/i);
    const rp = btnNumber(post, /^repost/i);
    if (r) parts.push(`${r.toLocaleString("en-US")} reactions`);
    const c = getCommentCount(post);
    if (c) parts.push(`${c} comments`);
    if (rp) parts.push(`${rp} reposts`);
    const boundary = post.querySelector(SEL.commentBoundary);
    const inBody = (el) => !boundary || !(boundary.contains(el) || boundary.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const media = Array.from(post.querySelectorAll("video, img[alt='View image'], [aria-label*='poll' i], a[href*='lnkd.in'], a[aria-label*='article' i]")).filter(inBody);
    const kind = media.some((e) => e.tagName === "VIDEO") ? "video"
      : media.some((e) => e.matches("[aria-label*='poll' i]")) ? "poll"
      : media.some((e) => e.tagName === "IMG") ? "image"
      : media.length ? "link" : "text-only";
    parts.push(kind);
    return parts.join(" · ");
  };

  // LinkedIn renders "See 42 more comments" as a plain <div>/<p>, not a <button>.
  const findLoadMore = (post) =>
    findByText(commentScope(post), /^(load|see|show|view)\s+(\d+\s+)?(more|previous)\s+comments$/i, 40);

  /* ---------- Post link ---------- */
  const URN_RE = /urn:li:(?:activity|ugcPost|share):\d+/;
  const linkFromDom = (post) => {
    const a = Array.from(post.querySelectorAll("a[href]")).find(
      (x) => /\/(feed\/update|posts)\//.test(x.href) && !x.closest(SEL.legacyComment)
    );
    if (a) return a.href.split("?")[0];
    const m = URN_RE.exec(post.outerHTML);
    if (m) return `https://www.linkedin.com/feed/update/${m[0]}/`;
    if (/\/(feed\/update|posts)\//.test(location.pathname)) return location.href.split("?")[0];
    return "";
  };

  // LinkedIn only exposes the post ID in the DOM for some posts. Otherwise use its own
  // "Copy link to post" menu item; hook.js (page world) forwards the URL it writes to the clipboard.
  const linkFromMenu = async (post) => {
    const menu = post.querySelector(SEL.menu);
    const btn = menu?.closest("button") || menu;
    if (!btn) return "";
    let got = "";
    const onCopy = (e) => (got = e.detail || "");
    document.addEventListener("claude-clipper-copy", onCopy);
    try {
      btn.click();
      const item = await waitFor(() => findByText(document, /^copy link to post$/i, 30), 2000, 150);
      if (!item) return "";
      item.click();
      await waitFor(() => got, 2000, 150);
    } finally {
      document.removeEventListener("claude-clipper-copy", onCopy);
      if (btn.getAttribute("aria-expanded") === "true") btn.click(); // close menu if still open
    }
    return got;
  };

  const getPostLink = async (post) => {
    if (post._link) return post._link;
    post._link = linkFromDom(post) || (await linkFromMenu(post));
    return post._link;
  };

  /* ---------- Markdown (readable for Claude, still compact) ---------- */
  const buildMarkdown = async (post, withComments) => {
    const a = getActor(post);
    const total = getCommentCount(post);
    const link = await getPostLink(post);
    const who = a.author + (a.degree ? ` (${a.degree})` : "") + (a.headline ? ` — ${a.headline}` : "");

    let md = `# LinkedIn post\nAuthor: ${who}\n`;
    if (a.time) md += `Posted: ${a.time} ago\n`;
    md += `Link: ${link || "(not found)"}\n`;
    md += `Stats: ${getStats(post)}\n`;

    if (!withComments) {
      md += `Comments: ${total ? total + " total (not loaded)" : "none yet"}\n\n## Post\n${getPostText(post)}`;
      return md.trim();
    }

    const { kept, buckets, loaded } = analyzeComments(post);
    const generic = loaded - kept.length;
    const isAuthor = (c) => c.author.toLowerCase() === a.author.toLowerCase();
    md += `Comments: ${total} total · ${loaded} loaded · ${generic} generic · ${kept.length} meaningful\n`;
    md += `\n## Post\n${getPostText(post)}\n`;

    if (generic) {
      const parts = Object.entries(buckets)
        .sort((x, y) => y[1].n - x[1].n)
        .map(([cat, b]) => `${cat} ×${b.n} (${b.samples.slice(0, 2).map((t) => `"${t}"`).join(", ")})`);
      md += `\n## Generic comments (${generic})\n${parts.join(" · ")}\n`;
    }

    md += `\n## Meaningful comments (${kept.length})\n`;
    if (kept.length) {
      kept.slice(0, MAX_KEPT).forEach((c, i) => {
        const m = [isAuthor(c) ? "post author" : "", c.degree, c.time].filter(Boolean).join(", ");
        md += `${i + 1}. ${c.author}${m ? ` (${m})` : ""}: ${c.text.length > MAX_COMMENT_CHARS ? c.text.slice(0, MAX_COMMENT_CHARS) + "…" : c.text}\n`;
      });
      if (kept.length > MAX_KEPT) md += `(+${kept.length - MAX_KEPT} more omitted)\n`;
    } else md += `(none)\n`;
    return md.trim();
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
    base: "font:600 11px/1 -apple-system,system-ui,sans-serif;padding:4px 9px;margin-right:6px;border-radius:12px;white-space:nowrap;flex:0 0 auto;",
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

  // Expands comments (if collapsed), loads a few more pages, copies, then restores the collapsed state.
  const copyWithComments = async (post, btn, idleLabel) => {
    if (btn._busy) return;
    btn._busy = true;
    let opened = false;
    try {
      if (getCommentItems(post).length === 0) {
        const cb = findCommentButton(post);
        if (!cb) return flash(btn, "Open comments first ↓", "hint", () => setBtn(btn, idleLabel(), "on"));
        setBtn(btn, "Opening comments…", "off");
        cb.click();
        opened = true;
        await waitFor(() => getCommentItems(post).length > 0, 5000);
      }
      const total = getCommentCount(post);
      for (let i = 0; i < MAX_LOAD_MORE; i++) {
        if (analyzeComments(post).loaded >= total) break;
        const more = findLoadMore(post);
        if (!more) break;
        setBtn(btn, "Loading comments…", "off");
        const before = getCommentItems(post).length;
        more.click();
        await waitFor(() => getCommentItems(post).length > before, 4000, 150);
        await sleep(300);
      }
      if (getCommentItems(post).length === 0) {
        return flash(btn, "No comments loaded", "hint", () => setBtn(btn, idleLabel(), "on"));
      }
      const ok = await writeClipboard(await buildMarkdown(post, true));
      flash(btn, ok ? "Copied ✓" : "Failed", ok ? "ok" : "hint", () => setBtn(btn, idleLabel(), "on"));
    } catch (err) {
      console.warn("[claude-clipper]", err);
      flash(btn, "Failed", "hint", () => setBtn(btn, idleLabel(), "on"));
    } finally {
      if (opened) findCommentButton(post)?.click(); // put the post back the way we found it
      btn._busy = false;
    }
  };

  const ensureBar = (post) => {
    let bar = post._clipperBar;
    if (bar && bar.isConnected) return bar;

    const menu = post.querySelector(SEL.menu);
    if (!menu) return null;
    const anchor = menu.closest("button") || menu;

    bar = document.createElement("span");
    bar.className = "claude-clipper-bar";
    bar.style.cssText = "display:inline-flex;align-items:center;margin:6px 6px 0 0;flex:0 0 auto;";

    const copyBtn = makeBtn();
    setBtn(copyBtn, "Copy post", "on");
    copyBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      setBtn(copyBtn, "Fetching link…", "off");
      let ok = false;
      try {
        ok = await writeClipboard(await buildMarkdown(post, false));
      } catch (err) {
        console.warn("[claude-clipper]", err);
      }
      flash(copyBtn, ok ? "Copied ✓" : "Failed", ok ? "ok" : "hint", () => setBtn(copyBtn, "Copy post", "on"));
    });

    const comBtn = makeBtn();
    const idle = () => `Copy post + ${bar._n || 0} comments`;
    comBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!comBtn.disabled) copyWithComments(post, comBtn, idle);
    });

    bar.append(copyBtn, comBtn);
    bar._comBtn = comBtn;
    anchor.parentElement.insertBefore(bar, anchor);
    post._clipperBar = bar;
    return bar;
  };

  const refreshPost = (post) => {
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
      if (m.addedNodes.length && !(m.target instanceof Element && m.target.closest?.(".claude-clipper-bar"))) {
        schedule();
        return;
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  scan();
})();
