// Runs in the page's own JS world so it can see LinkedIn's "Copy link to post" write.
// It only forwards LinkedIn URLs to the extension via a DOM event; the original copy still happens.
(() => {
  const cb = navigator.clipboard;
  if (!cb || cb.__clipperHooked) return;
  const orig = cb.writeText.bind(cb);
  cb.__clipperHooked = true;
  cb.writeText = function (text) {
    try {
      const s = String(text);
      if (/^https:\/\/(lnkd\.in|www\.linkedin\.com)\//.test(s)) {
        document.dispatchEvent(new CustomEvent("clipper-copy-link", { detail: s }));
      }
    } catch {}
    return orig(text);
  };
})();
