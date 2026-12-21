// Runs in the page's own JS world so it can see LinkedIn's "Copy link to post" write.
// It only forwards LinkedIn URLs to the extension via a DOM event; the original copy still happens.
(() => {
  const cb = navigator.clipboard;
  if (!cb || cb.__claudeClipper) return;
  const orig = cb.writeText.bind(cb);
  cb.__claudeClipper = true;
  cb.writeText = function (text) {
    try {
      const s = String(text);
      if (/^https:\/\/(lnkd\.in|www\.linkedin\.com)\//.test(s)) {
        document.dispatchEvent(new CustomEvent("claude-clipper-copy", { detail: s }));
      }
    } catch {}
    return orig(text);
  };
})();
