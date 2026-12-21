/*
 * Popup: two tabs.
 *   Queue    - posts captured with "+ Queue" (chrome.storage.local), per-post size, Copy all / Clear.
 *   Settings - preferences (chrome.storage.sync) with plain-language help and a live output preview.
 * All rendering goes through format.js so the popup and the in-page buttons produce identical text.
 */
(() => {
  "use strict";
  const PROMPTS = globalThis.CLIPPER_PROMPTS;
  const FMT = globalThis.ClipperFormat;
  const $ = (id) => document.getElementById(id);

  let prefs = { ...FMT.DEFAULTS };
  let queue = [];
  let statusTimer = 0;

  // Toast (floats over the layout, so it never shifts anything).
  // Optional action button (for example "Undo"); toasts with an action stay up longer.
  const say = (msg, actionLabel, onAction) => {
    const el = $("status");
    el.textContent = msg;
    if (actionLabel) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = actionLabel;
      b.addEventListener("click", () => {
        el.classList.remove("show", "action");
        onAction();
      });
      el.append(" ", b);
    }
    el.classList.toggle("action", !!actionLabel);
    el.classList.add("show");
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => el.classList.remove("show", "action"), actionLabel ? 7000 : 1800);
  };

  const tokens = (text) => FMT.estimateTokens(text);

  /* ---------- Tabs ---------- */
  const showTab = (name) => {
    for (const b of document.querySelectorAll("nav [data-tab]")) b.setAttribute("aria-selected", String(b.dataset.tab === name));
    $("paneQueue").hidden = name !== "queue";
    $("paneSettings").hidden = name !== "settings";
  };
  for (const b of document.querySelectorAll("nav [data-tab]")) b.addEventListener("click", () => showTab(b.dataset.tab));
  for (const [id, tab] of [["goSettings", "settings"], ["goQueue", "queue"]]) {
    $(id).addEventListener("click", (e) => {
      e.preventDefault();
      showTab(tab);
    });
  }

  /* ---------- Explanatory copy ---------- */
  const FORMAT_HELP = {
    markdown: "Headings and bullets (# Post, ## Comments). Most compact and easiest for ChatGPT/Claude to follow. Recommended.",
    plain: "No Markdown symbols; section titles in CAPS. Use it for tools or fields that show raw text, or if the symbols look noisy."
  };
  const DEPTH_HELP = {
    30: "Fast. Good for most posts. Loads about 3–4 extra pages of comments.",
    50: "Balanced. A few more clicks and a few more seconds per post.",
    100: "Deep. For heated threads; slower, and many extra comments are usually filtered as noise."
  };

  /* ---------- Prefix dropdown (built from prompts.js) ---------- */
  // No "None" entry: every copy carries a prompt. "Custom" with empty text = no prompt.
  for (const [value, label, hint] of [
    ...PROMPTS.prefixes.map((p) => [p.id, p.label, p.hint]),
    ["custom", "Custom 1-line prompt…", "Write your own instruction"]
  ]) {
    const o = new Option(label, value);
    o.title = hint;
    $("prefixMode").add(o);
  }
  const VALID_PREFIX = [...PROMPTS.prefixes.map((p) => p.id), "custom"];

  /* ---------- Settings: read / write ---------- */
  const setSeg = (seg, value) => {
    for (const b of seg.querySelectorAll("button")) b.setAttribute("aria-checked", String(b.dataset.v === String(value)));
  };

  const fill = () => {
    prefs.maxQueue = FMT.clampQueue(prefs.maxQueue); // older 20/30 settings snap to 15
    $("minWords").value = prefs.minWords;
    $("noiseWords").value = prefs.noiseWords == null ? PROMPTS.defaultNoiseWords.join(", ") : prefs.noiseWords;
    if (!VALID_PREFIX.includes(prefs.prefixMode)) prefs.prefixMode = FMT.DEFAULTS.prefixMode; // e.g. legacy "none"
    $("prefixMode").value = prefs.prefixMode;
    $("customPrefix").value = prefs.customPrefix;
    $("batchEnabled").checked = !!prefs.batchEnabled;
    $("queueWithComments").checked = !!prefs.queueWithComments;
    $("hideAds").checked = !!prefs.hideAds;
    for (const seg of document.querySelectorAll(".seg")) setSeg(seg, prefs[seg.dataset.pref]);
    refreshHelp();
    renderQueue();
  };

  const refreshHelp = () => {
    $("formatHelp").textContent = FORMAT_HELP[prefs.format] || "";
    $("depthHelp").textContent = DEPTH_HELP[prefs.commentTarget] || "";
    $("customPrefix").hidden = prefs.prefixMode !== "custom";
    $("prefixMode").title = PROMPTS.prefixes.find((p) => p.id === prefs.prefixMode)?.hint || "";
    renderPreview();
  };

  const save = () => {
    const words = $("noiseWords").value;
    const isDefault = FMT.parseWords(words).join(",") === PROMPTS.defaultNoiseWords.join(",");
    prefs = {
      ...prefs,
      minWords: Math.max(1, parseInt($("minWords").value, 10) || FMT.DEFAULTS.minWords),
      noiseWords: isDefault ? null : words, // null = follow prompts.js defaults
      prefixMode: $("prefixMode").value,
      customPrefix: $("customPrefix").value.trim(),
      batchEnabled: $("batchEnabled").checked,
      queueWithComments: $("queueWithComments").checked,
      hideAds: $("hideAds").checked
    };
    refreshHelp();
    renderQueue();
    chrome.storage.sync.set(prefs, () => say(chrome.runtime.lastError ? "Could not save" : "Saved ✓"));
  };

  let saveTimer = 0;
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
  };
  for (const id of ["minWords", "noiseWords", "customPrefix"]) $(id).addEventListener("input", saveSoon);
  for (const id of ["prefixMode", "batchEnabled", "queueWithComments", "hideAds"]) $(id).addEventListener("change", save);

  // Segmented controls: data-pref names the setting, data-number stores a number.
  for (const seg of document.querySelectorAll(".seg")) {
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-v]");
      if (!b) return;
      prefs[seg.dataset.pref] = "number" in seg.dataset ? Number(b.dataset.v) : b.dataset.v;
      setSeg(seg, prefs[seg.dataset.pref]);
      save();
    });
  }

  $("resetNoise").addEventListener("click", () => {
    $("noiseWords").value = PROMPTS.defaultNoiseWords.join(", ");
    save();
  });

  /* ---------- Live preview (sample post rendered with current settings) ---------- */
  const SAMPLE = {
    author: "Alex Rivera",
    degree: "2nd",
    headline: "Head of Product at Acme",
    time: "2d",
    link: "https://www.linkedin.com/feed/update/urn:li:activity:0000000000/",
    stats: "412 reactions · 48 comments · 6 reposts · text-only",
    total: 48,
    text: "We cut onboarding from 14 steps to 5. Here is what we removed and what we learned…",
    withComments: true,
    loaded: 30,
    keptTotal: 2,
    kept: [
      { author: "Sam Lee", degree: "1st", time: "1d", text: "Which of the 9 removed steps hurt activation the most?", isAuthor: false },
      { author: "Alex Rivera", degree: "", time: "1d", text: "The profile-photo step. Activation barely moved when we dropped it.", isAuthor: true }
    ],
    buckets: [
      { cat: "congrats", n: 18, samples: ["Congrats!"] },
      { cat: "thanks", n: 6, samples: ["Thanks for sharing"] },
      { cat: "praise/agree", n: 4, samples: ["Great post"] }
    ]
  };

  const renderPreview = () => {
    const text = FMT.render([SAMPLE], prefs, PROMPTS);
    $("preview").textContent = text;
    $("previewTokens").textContent = ""; // Numan: no token cost shown, only savings
  };

  /* ---------- Queue ---------- */
  const renderQueue = () => {
    const n = queue.length;
    const max = prefs.maxQueue;
    const perItem = { ...prefs, prefixMode: "custom", customPrefix: "" }; // size of a post without the prompt

    $("tabBadge").textContent = n;
    $("queueCount").textContent = `${n} / ${max} post${max === 1 ? "" : "s"}`;
    // Numan: the top-right number is now tokens SAVED (set below), not what the paste costs.
    $("meter").style.width = `${Math.min(100, (n / max) * 100)}%`;
    // Numan: tokens saved = raw copy size minus our output size, measured when each post was
    // queued. Older queue entries have no raw size, so they are skipped.
    let raw = 0, mine = 0;
    for (const d of queue) {
      if (!d.rawTokens) continue;
      raw += d.rawTokens;
      mine += tokens(FMT.render([d], perItem, PROMPTS));
    }
    const savedTok = Math.max(0, raw - mine);
    $("queueTokens").textContent = savedTok ? `saved ~${FMT.fmtTokens(savedTok)} tokens` : "";
    $("queueTokens").style.cssText = savedTok ? "color:var(--accent);font-weight:600" : "";
    $("queueNote").textContent = savedTok
      ? `That is ${Math.round((savedTok / raw) * 100)}% smaller than copying the raw posts.`
      : n >= max ? "Queue is full: copy or clear to add more." : "Queue posts while you scroll, then copy them all in one paste.";
    $("queueNote").style.color = savedTok ? "var(--accent)" : "";
    $("queueNote").style.fontWeight = savedTok ? "600" : "";
    $("queueOff").hidden = !!prefs.batchEnabled || n > 0;
    $("queueEmpty").hidden = n > 0;
    $("queueList").hidden = n === 0;
    $("copyAll").disabled = $("clearQueue").disabled = n === 0;

    const list = $("queueList");
    list.textContent = "";
    queue.forEach((d, i) => {
      const li = document.createElement("li");
      const info = document.createElement("div");
      info.className = "info";

      const name = document.createElement("div");
      name.className = "name";
      name.textContent = `${i + 1}. ${d.author}`;
      const snip = document.createElement("div");
      snip.className = "snip";
      snip.textContent = d.text || "(no text)";
      const chips = document.createElement("div");
      chips.className = "chips";
      const chip = (label, warn) => {
        const c = document.createElement("span");
        c.className = "chip" + (warn ? " warn" : "");
        c.textContent = label;
        chips.appendChild(c);
        return c;
      };
      if (d.withComments) chip(`${d.loaded}/${d.total} comments loaded · ${d.keptTotal ?? d.kept.length} kept`);
      else chip(d.total ? `post only · ${d.total} comment${d.total === 1 ? "" : "s"} not loaded` : "post only", !!d.total);
      if (!d.link) chip("no link", true).title = "LinkedIn didn't expose this post's link. Re-queue it from the feed to retry.";
      if (d.rawTokens) { const s = d.rawTokens - tokens(FMT.render([d], perItem, PROMPTS)); if (s > 0) chip(`saved ~${FMT.fmtTokens(s)}`).title = "Estimated tokens saved vs copying this post raw"; }

      if (d.link) {
        const a = document.createElement("a");
        a.href = d.link;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "Open ↗";
        chips.appendChild(a); // inline with the chips to keep each card short
      }
      info.append(name, snip, chips);

      const x = document.createElement("button");
      x.className = "x";
      x.type = "button";
      x.title = "Remove from queue";
      x.setAttribute("aria-label", `Remove ${d.author} from queue`);
      x.textContent = "×";
      x.addEventListener("click", () => chrome.storage.local.set({ queue: queue.filter((_, j) => j !== i) }));

      li.append(info, x);
      list.appendChild(li);
    });
  };

  $("copyAll").addEventListener("click", async () => {
    try {
      const text = FMT.render(queue, prefs, PROMPTS);
      await navigator.clipboard.writeText(text);
      say(`Copied ${queue.length} post${queue.length === 1 ? "" : "s"} ✓`);
    } catch {
      say("Copy failed");
    }
  });
  // Numan: Clear keeps a copy in memory and shows an Undo toast for 7 seconds, so one click
  // can't wipe a full queue for good by accident.
  $("clearQueue").addEventListener("click", () => {
    const backup = queue;
    if (!backup.length) return;
    chrome.storage.local.set({ queue: [] }, () =>
      say(`Cleared ${backup.length} post${backup.length === 1 ? "" : "s"}.`, "Undo", () =>
        chrome.storage.local.set({ queue: backup }, () => say("Restored ✓"))
      )
    );
  });

  // Stay in sync with the content script (queue) and other popups/devices (prefs).
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.queue) {
      queue = changes.queue.newValue || [];
      renderQueue();
    }
  });

  chrome.storage.sync.get(FMT.DEFAULTS, (p) => {
    prefs = { ...FMT.DEFAULTS, ...p };
    fill();
  });
  chrome.storage.local.get({ queue: [] }, (r) => {
    queue = r.queue;
    renderQueue();
  });
})();
