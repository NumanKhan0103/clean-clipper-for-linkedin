/*
 * Shared by content.js (copy buttons) and popup.js (Copy All): turns captured post data into text.
 * Pure functions, no DOM or storage access.
 */
(() => {
  const MAX_KEPT = 25;
  const MAX_COMMENT_CHARS = 300;

  const DEFAULTS = {
    minWords: 5,
    noiseWords: null, // null = use CLIPPER_PROMPTS.defaultNoiseWords; otherwise a comma-separated string
    format: "markdown", // "markdown" | "plain"
    prefixMode: "comments", // a prompts prefix id | "custom" (empty custom text = no prefix). No "none" option.
    customPrefix: "",
    batchEnabled: false,
    maxQueue: 5, // how many posts the batch queue may hold (5 / 10 / 15)
    // Numan: renamed from "hidePromoted" so an old saved "off" value doesn't carry over. Ads are hidden by default.
    hideAds: true, // don't inject buttons on "Promoted" ad posts
    queueWithComments: true, // "+ Queue" opens the thread and captures filtered comments too
    commentTarget: 30 // roughly how many comments to load per post (30 / 50 / 100)
  };

  // Rough token estimate (~4 chars per token for English). Good enough for a budget hint.
  const estimateTokens = (text) => Math.ceil(String(text || "").length / 4);
  const fmtTokens = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

  const QUEUE_SIZES = [5, 10, 15];
  // Snap any stored value (including older 20/30 settings) to the nearest allowed size.
  const clampQueue = (n) => QUEUE_SIZES.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a), DEFAULTS.maxQueue);

  const parseWords = (s) =>
    String(s || "")
      .split(",")
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean);

  const prefixText = (prefs, prompts) => {
    if (prefs.prefixMode === "custom") return String(prefs.customPrefix || "").trim();
    const list = prompts?.prefixes || [];
    // Unknown or legacy values (e.g. the removed "none") fall back to the first pack, the default.
    const p = list.find((x) => x.id === prefs.prefixMode) || list[0];
    return p ? p.text : "";
  };

  const trim = (t) => (t.length > MAX_COMMENT_CHARS ? t.slice(0, MAX_COMMENT_CHARS) + "…" : t);

  const renderOne = (d, plain) => {
    const h = (t) => (plain ? `${t.toUpperCase()}:` : `## ${t}`);
    const who = d.author + (d.degree ? ` (${d.degree})` : "") + (d.headline ? ` — ${d.headline}` : "");
    let out = plain ? "LinkedIn post\n" : "# LinkedIn post\n";
    out += `Author: ${who}\n`;
    if (d.time) out += `Posted: ${d.time} ago\n`;
    out += `Link: ${d.link || "(not found)"}\n`;
    out += `Stats: ${d.stats}\n`;

    if (!d.withComments) {
      out += `Comments: ${d.total ? d.total + " total (not loaded)" : "none yet"}\n\n${h("Post")}\n${d.text}`;
      return out.trim();
    }

    const keptTotal = d.keptTotal ?? d.kept.length;
    const generic = d.loaded - keptTotal;
    out += `Comments: ${d.total} total · ${d.loaded} loaded · ${generic} generic · ${keptTotal} meaningful\n`;
    out += `\n${h("Post")}\n${d.text}\n`;

    if (generic) {
      const parts = d.buckets.map((b) => `${b.cat} ×${b.n} (${b.samples.slice(0, 2).map((t) => `"${t}"`).join(", ")})`);
      out += `\n${h(`Generic comments (${generic})`)}\n${parts.join(" · ")}\n`;
    }

    out += `\n${h(`Meaningful comments (${keptTotal})`)}\n`;
    if (d.kept.length) {
      d.kept.slice(0, MAX_KEPT).forEach((c, i) => {
        const m = [c.isAuthor ? "post author" : "", c.degree, c.time].filter(Boolean).join(", ");
        out += `${i + 1}. ${c.author}${m ? ` (${m})` : ""}: ${trim(c.text)}\n`;
      });
      if (keptTotal > MAX_KEPT) out += `(+${keptTotal - MAX_KEPT} more omitted)\n`;
    } else out += "(none)\n";
    return out.trim();
  };

  // items: array of captured post data. Returns the final clipboard text (prefix + post(s)).
  const render = (items, prefs, prompts) => {
    const plain = prefs.format === "plain";
    const sep = plain ? "\n\n=====\n\n" : "\n\n---\n\n";
    const body =
      items.length === 1
        ? renderOne(items[0], plain)
        : `${items.length} LinkedIn posts${sep}` + items.map((d) => renderOne(d, plain)).join(sep);
    const pre = prefixText(prefs, prompts);
    return pre ? `${pre}\n\n${body}` : body;
  };

  globalThis.ClipperFormat = { DEFAULTS, MAX_KEPT, MAX_COMMENT_CHARS, clampQueue, parseWords, prefixText, render, estimateTokens, fmtTokens };
})();
