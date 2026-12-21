(() => {
  "use strict";

  /* ---------- Config ---------- */
  const MIN_WORDS = 5;
  const DEBOUNCE_MS = 250;
  const MAX_LOAD_MORE = 3;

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

  // Splits text boxes into the post's own body vs. comment bodies.
  const splitBoxes = (post) => {
    const boxes = Array.from(post.querySelectorAll(SEL.body)).filter((el) => !el.closest(SEL.legacyComment));
    const boundary = post.querySelector(SEL.commentBoundary);
    if (boundary) {
      const after = (el) =>
        boundary.contains(el) || !!(boundary.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { body: boxes.filter((e) => !after(e)), comments: boxes.filter(after) };
    }
    return { body: boxes.slice(0, 1), comments: boxes.slice(1) };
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
    const header = post.querySelector(".update-components-actor") || menu?.parentElement || post;
    const hLines = lines(header).slice(0, 14);

    let author = (menu?.getAttribute("aria-label") || "").match(/\bpost by\s+(.+)$/i)?.[1] || "";
    if (!author) {
      const link = Array.from(post.querySelectorAll(SEL.actorLink)).find((a) => clean(a.innerText));
      author = link ? lines(link)[0] : hLines[0] || "";
    }
    author = clean(author.replace(DEGREE_RE, "").replace(/[•·]\s*$/, ""));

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
          !/^(follow|connect|\+|•|promoted|visible to anyone|contact us|premium)/i.test(l) &&
          l.length > 3
      ) || "";

    return { author: author || "Unknown", degree, headline, time };
  };

  /* ---------- Comments ---------- */
  const climbToContainer = (box, post) => {
    let el = box.parentElement;
    while (el && el !== post) {
      if (el.querySelector(SEL.actorLink)) return el;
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
    return splitBoxes(post).comments.map((box) => ({ container: climbToContainer(box, post), box }));
  };

  const parseComment = ({ container, box }) => {
    const text = squeeze(box.innerText);
    if (!text) return null;
    const boxLines = new Set(lines(box));
    const meta = lines(container).filter((l) => !boxLines.has(l));
    const nameEl =
      container.querySelector(".comments-post-meta__name-text, .comments-comment-meta__description-title") ||
      Array.from(container.querySelectorAll(SEL.actorLink)).find((a) => !box.contains(a) && clean(a.innerText));
    let author = nameEl ? lines(nameEl)[0] : meta[0] || "";
    author = clean(author.replace(DEGREE_RE, "").replace(/[•·]\s*$/, ""));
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
    let loaded = 0;
    for (const item of getCommentItems(post)) {
      const c = parseComment(item);
      if (!c) continue;
      const key = c.author + "|" + c.text;
      if (seen.has(key)) continue;
      seen.add(key);
      loaded++;
      if (isLowValue(c.text)) {
        const cat = categorize(c.text);
        buckets[cat] = (buckets[cat] || 0) + 1;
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

  const findLoadMore = (post) =>
    Array.from(post.querySelectorAll("button")).find(
      (b) => /load more comments|show more comments|previous comments/i.test((b.innerText || "") + " " + (b.getAttribute("aria-label") || "")) &&
        !/repl/i.test(b.innerText || "")
    );

  /* ---------- Markdown (token-lean) ---------- */
  const join = (parts) => parts.filter(Boolean).join(" · ");

  const buildMarkdown = (post, withComments) => {
    const a = getActor(post);
    let md = `**${join([a.author, a.degree, a.headline, a.time])}**\n${getPostText(post)}`;
    if (withComments) {
      const { kept, buckets, loaded } = analyzeComments(post);
      const total = getCommentCount(post);
      const summary = Object.entries(buckets).map(([k, v]) => `${v} ${k}`);
      if (kept.length) summary.push(`${kept.length} substantive`);
      md += `\n\nComments (${loaded}${total > loaded ? "/" + total : ""}): ${summary.join(", ") || "none loaded"}`;
      for (const c of kept) md += `\n- ${join([c.author, c.degree, c.time])}: ${c.text}`;
    }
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
        if (!cb) return flash(btn, "Open comments first", "hint", () => setBtn(btn, idleLabel(), "on"));
        setBtn(btn, "Reading comments…", "off");
        cb.click();
        opened = true;
        await waitFor(() => getCommentItems(post).length > 0, 5000);
      }
      const total = getCommentCount(post);
      for (let i = 0; i < MAX_LOAD_MORE; i++) {
        if (analyzeComments(post).loaded >= total) break;
        const more = findLoadMore(post);
        if (!more) break;
        setBtn(btn, "Loading more…", "off");
        more.click();
        await sleep(1200);
      }
      if (getCommentItems(post).length === 0) {
        return flash(btn, "No comments loaded", "hint", () => setBtn(btn, idleLabel(), "on"));
      }
      const ok = await writeClipboard(buildMarkdown(post, true));
      flash(btn, ok ? "Copied!" : "Failed", ok ? "ok" : "hint", () => setBtn(btn, idleLabel(), "on"));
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
    bar.style.cssText = "display:inline-flex;align-items:center;margin-right:6px;flex:0 0 auto;";

    const copyBtn = makeBtn();
    setBtn(copyBtn, "Copy Content", "on");
    copyBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const ok = await writeClipboard(buildMarkdown(post, false));
      flash(copyBtn, ok ? "Copied!" : "Failed", ok ? "ok" : "hint", () => setBtn(copyBtn, "Copy Content", "on"));
    });

    const comBtn = makeBtn();
    const idle = () => `Copy + Comments (${bar._n || 0})`;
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
    setBtn(bar._comBtn, n > 0 ? `Copy + Comments (${n})` : "No Comments", n > 0 ? "on" : "off");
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
