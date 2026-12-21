(() => {
  "use strict";

  /* ---------- Config ---------- */
  const MIN_WORDS = 5;
  const DEBOUNCE_MS = 250;

  // Generic praise phrases. A comment is dropped only if, after removing these,
  // too little substance remains (so "Great post, the churn data in slide 3 ..." survives).
  const NOISE_RE = new RegExp(
    "\\b(?:congrats?|congratulations|nice|good|great|awesome|amazing|excellent|fantastic|wonderful|brilliant|" +
      "post|share|sharing|insight|insights|work|job|read|stuff|one|thanks?|thank\\s+you|you|for|this|so|very|much|" +
      "well\\s+said|well\\s+done|love|loved|like|agree|agreed|totally|absolutely|exactly|true|" +
      "cfbr|interested|following|insightful|useful|helpful|informative|inspiring|wow|yes|indeed|" +
      "all\\s+the\\s+best|best\\s+wishes|keep\\s+it\\s+up|spot\\s+on|well|and|a|the|is|it|very|really|!)\\b",
    "giu"
  );

  // Multiple fallbacks per concept: legacy class names first, then attribute/ARIA/data-* based ones
  // (LinkedIn's newer feed uses hashed class names, so structure/attributes are more stable).
  const SEL = {
    post: [
      ".feed-shared-update-v2",
      '[data-urn^="urn:li:activity:"]',
      '[data-id^="urn:li:activity:"]',
      '[data-view-name="feed-full-update"]'
    ].join(","),
    menu: [
      'button[aria-label*="control menu" i]',
      'button[aria-label*="more actions" i]',
      ".feed-shared-control-menu",
      '[data-view-name="feed-control-menu"]'
    ].join(","),
    body: [
      ".update-components-text",
      ".feed-shared-update-v2__description",
      '[data-testid="expandable-text-box"]',
      '[data-view-name="feed-commentary"]',
      '[data-ad-preview="message"]'
    ].join(","),
    comment: [
      "article.comments-comment-entity",
      ".comments-comment-item",
      ".comments-comment-entity",
      '[data-view-name="comment-container"]',
      '[data-urn^="urn:li:comment:"]',
      '[data-id^="urn:li:comment:"]'
    ].join(","),
    commentText: [
      ".comments-comment-item__main-content",
      ".comments-comment-entity__content",
      ".update-components-text",
      '[data-testid="expandable-text-box"]',
      '[data-view-name="comment-commentary"]'
    ].join(","),
    actorLink: 'a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]'
  };

  const DEGREE_RE = /\b(1st|2nd|3rd\+?)\b/i;
  const TIME_RE = /(?:^|[\s•·])(\d+\s?(?:s|m|h|d|w|mo|yr)|\d+\s?(?:sec|min|hr|hour|day|week|month|year)s?)(?=\s|$|•|·|\W)/i;

  /* ---------- Helpers ---------- */
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();

  // Prefer the aria-hidden span (visible text) over visually-hidden duplicates ("Jane Doe Jane Doe").
  const visibleText = (el) => {
    if (!el) return "";
    const hidden = el.querySelector('span[aria-hidden="true"]');
    return clean((hidden || el).innerText || (hidden || el).textContent);
  };

  const squeezeBody = (s) =>
    clean(
      (s || "")
        .replace(/\bhashtag\s*(?=#)/gi, "") // "hashtag #ai" -> "#ai"
        .replace(/[…\.]{1,3}\s*(see more|more)\s*$/i, "")
        .replace(/\s*(see more|…more)\s*$/i, "")
    );

  const inComments = (el, post) => {
    const c = el.closest(SEL.comment);
    return !!c && post.contains(c);
  };

  /* ---------- Post extraction ---------- */
  const getActorInfo = (post) => {
    // Header region: the first author link that has visible text.
    let link = null;
    for (const a of post.querySelectorAll(SEL.actorLink)) {
      if (inComments(a, post)) continue;
      if (clean(a.innerText)) {
        link = a;
        break;
      }
    }
    const headerRoot =
      post.querySelector(".update-components-actor") ||
      link?.closest(".update-components-actor, div[class]") ||
      post;

    let author = "";
    const nameEl =
      post.querySelector(".update-components-actor__name") ||
      post.querySelector(".update-components-actor__title");
    author = visibleText(nameEl) || (link ? clean(link.innerText.split("\n")[0]) : "");
    author = author.replace(DEGREE_RE, "").replace(/[•·]\s*$/, "").trim();

    const headerText = clean((headerRoot.innerText || "").split("\n").slice(0, 12).join(" • "));
    const degree = (headerText.match(DEGREE_RE) || [])[1] || "";

    let headline = visibleText(post.querySelector(".update-components-actor__description"));
    if (!headline) {
      // Fallback: first line after the name that isn't degree/time/follow noise.
      const lines = (headerRoot.innerText || "")
        .split("\n")
        .map(clean)
        .filter(Boolean);
      headline =
        lines.find(
          (l) =>
            l !== author &&
            !DEGREE_RE.test(l) &&
            !/^(follow|connect|\+|•|promoted|visible to anyone)/i.test(l) &&
            !TIME_RE.test(l) &&
            l.length > 3
        ) || "";
    }

    let time = visibleText(post.querySelector(".update-components-actor__sub-description"));
    if (!time) time = headerText;
    time = (time.match(TIME_RE) || [])[1] || "";

    return { author: author || "Unknown", degree, headline, time: time.replace(/\s+/g, "") };
  };

  const getPostText = (post) => {
    let best = "";
    for (const el of post.querySelectorAll(SEL.body)) {
      if (inComments(el, post)) continue;
      const t = clean(el.innerText);
      if (t.length > best.length) best = t;
    }
    if (!best) {
      // Last resort: longest dir="ltr" span outside comments.
      for (const el of post.querySelectorAll('span[dir="ltr"], div[dir="ltr"]')) {
        if (inComments(el, post)) continue;
        const t = clean(el.innerText);
        if (t.length > best.length) best = t;
      }
    }
    return squeezeBody(best);
  };

  /* ---------- Comments ---------- */
  const isLowValue = (text) => {
    const letters = text.replace(/[^\p{L}\p{N}\s]/gu, " ");
    const words = letters.split(/\s+/).filter(Boolean);
    if (words.length < MIN_WORDS) return true;
    const rest = letters.replace(NOISE_RE, " ").split(/\s+/).filter(Boolean);
    return rest.length < 3; // nothing but praise/filler
  };

  const commentEls = (post) => {
    const all = Array.from(post.querySelectorAll(SEL.comment));
    // Drop wrappers that merely contain another matched node of the same kind (avoid duplicates).
    return all.filter((el) => !all.some((o) => o !== el && el.contains(o) && o.matches(SEL.comment) && !el.matches("article, .comments-comment-item")));
  };

  const parseComment = (el) => {
    const textEl = el.querySelector(SEL.commentText);
    let text = clean(textEl?.innerText);
    if (!text) return null;
    text = squeezeBody(text);

    const nameEl =
      el.querySelector(".comments-comment-meta__description-title") ||
      el.querySelector(".comments-post-meta__name-text") ||
      el.querySelector(SEL.actorLink);
    const author = visibleText(nameEl).replace(DEGREE_RE, "").replace(/[•·]\s*$/, "").trim();

    // Degree/time: search the comment's meta text, not its body.
    const metaText = clean(
      Array.from(el.querySelectorAll("time, .comments-comment-meta__data, .comments-comment-item__timestamp, .comments-comment-meta__description, .comments-post-meta__name"))
        .map((n) => n.innerText)
        .join(" • ") || (el.innerText || "").split("\n").slice(0, 8).join(" • ")
    );
    const degree = (metaText.match(DEGREE_RE) || [])[1] || "";
    const timeEl = el.querySelector("time");
    const time = ((timeEl?.innerText || metaText).match(TIME_RE) || [])[1] || "";

    return { author: author || "Unknown", degree, time: time.replace(/\s+/g, ""), text };
  };

  const getComments = (post) => {
    const seen = new Set();
    const parsed = commentEls(post).map(parseComment).filter(Boolean);
    const kept = parsed.filter((c) => {
      const key = c.author + "|" + c.text;
      if (seen.has(key)) return false;
      seen.add(key);
      return !isLowValue(c.text);
    });
    return { kept, loaded: parsed.length };
  };

  const getCommentCount = (post) => {
    const re = /(\d[\d,\.]*)\s*(?:comments?)\b/i;
    const cands = post.querySelectorAll(
      'button[aria-label*="comment" i], [class*="social-counts__comments"], [data-view-name*="comment" i]'
    );
    for (const el of cands) {
      if (inComments(el, post)) continue;
      const m = re.exec((el.getAttribute("aria-label") || "") + " " + (el.innerText || ""));
      if (m) return parseInt(m[1].replace(/[,\.]/g, ""), 10) || 0;
    }
    return 0;
  };

  /* ---------- Markdown (token-lean) ---------- */
  const meta = (parts) => parts.filter(Boolean).join(" · ");

  const buildMarkdown = (post, withComments) => {
    const a = getActorInfo(post);
    let md = `**${meta([a.author, a.degree, a.headline, a.time])}**\n${getPostText(post)}`;
    if (withComments) {
      const { kept, loaded } = getComments(post);
      const total = getCommentCount(post);
      md += `\n\nComments (${kept.length}/${Math.max(total, loaded)}):`;
      if (kept.length) {
        for (const c of kept) md += `\n- ${meta([c.author, c.degree, c.time])}: ${c.text}`;
      } else {
        md += `\n(none substantive among ${loaded} loaded)`;
      }
      if (total > loaded) md += `\n(${loaded} of ${total} loaded)`;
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
    base: "font:600 11px/1 -apple-system,system-ui,sans-serif;padding:4px 9px;margin-right:6px;border-radius:12px;white-space:nowrap;",
    on: "border:1px solid #0a66c2;background:#fff;color:#0a66c2;cursor:pointer;",
    off: "border:1px solid #d0d0d0;background:#f3f2ef;color:#888;cursor:default;",
    ok: "border:1px solid #0a66c2;background:#0a66c2;color:#fff;cursor:pointer;",
    hint: "border:1px solid #b24020;background:#fff4ef;color:#b24020;cursor:pointer;"
  };

  const setBtn = (btn, label, mode) => {
    btn.textContent = label;
    btn.style.cssText = STYLE.base + STYLE[mode];
  };

  const flash = (btn, label, mode, restoreLabel, restoreMode) => {
    clearTimeout(btn._t);
    setBtn(btn, label, mode);
    btn._t = setTimeout(() => setBtn(btn, restoreLabel(), restoreMode()), 1800);
  };

  const makeBtn = () => {
    const b = document.createElement("button");
    b.type = "button";
    return b;
  };

  const ensureBar = (post) => {
    let bar = post._clipperBar;
    if (bar && bar.isConnected) return bar;

    const menu = post.querySelector(SEL.menu);
    if (!menu) return null;
    const anchor = menu.closest("button") || menu;

    bar = document.createElement("span");
    bar.className = "claude-clipper-bar";
    bar.style.cssText = "display:inline-flex;align-items:center;margin-right:6px;vertical-align:middle;";

    const copyBtn = makeBtn();
    setBtn(copyBtn, "Copy Content", "on");
    copyBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const ok = await writeClipboard(buildMarkdown(post, false));
      flash(copyBtn, ok ? "Copied!" : "Failed", ok ? "ok" : "hint", () => "Copy Content", () => "on");
    });

    const comBtn = makeBtn();
    comBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (comBtn.disabled) return;
      const count = getCommentCount(post);
      // We deliberately do NOT auto-click LinkedIn's comment button: it is a toggle (would collapse
      // already-open comments), loads asynchronously, and counts as engagement/navigation. Hint instead.
      if (commentEls(post).length === 0) {
        flash(comBtn, "Expand comments first ↓", "hint", () => `Copy + Comments (${count})`, () => "on");
        return;
      }
      const ok = await writeClipboard(buildMarkdown(post, true));
      flash(comBtn, ok ? "Copied!" : "Failed", ok ? "ok" : "hint", () => `Copy + Comments (${count})`, () => "on");
    });

    bar.append(copyBtn, comBtn);
    bar._comBtn = comBtn;
    anchor.parentElement.insertBefore(bar, anchor);
    post._clipperBar = bar;
    return bar;
  };

  // Idempotent: creates the bar once; keeps the comments button in sync with the live count.
  const refreshPost = (post) => {
    const bar = ensureBar(post);
    if (!bar) return;
    const btn = bar._comBtn;
    const n = getCommentCount(post);
    if (n === bar._n) return;
    bar._n = n;
    btn.disabled = n === 0;
    setBtn(btn, n > 0 ? `Copy + Comments (${n})` : "No Comments", n > 0 ? "on" : "off");
  };

  const scan = () => {
    for (const post of document.querySelectorAll(SEL.post)) {
      // Skip nested matches (reposted/embedded updates, inner wrappers): the outermost owns the bar.
      if (post.parentElement?.closest(SEL.post)) continue;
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
