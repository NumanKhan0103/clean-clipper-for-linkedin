/*
 * PROMPTS — prompt packs and the default noise-word list.
 * Edit freely; the popup and content script both read this file.
 *
 * Prompt packs are pasted before the post(s). The FIRST entry is the default. There is no "none":
 * choose "Custom" and leave the text empty if you ever want a raw paste.
 * Texts say "post(s)" because the same pack is used for one post or a whole batch.
 *   label = dropdown text, hint = tooltip, text = what gets pasted.
 */
globalThis.CLIPPER_PROMPTS = {
  prefixes: [
    {
      id: "comments",
      label: "Comment on the post",
      hint: "Two fresh, specific comments per post that add something the thread doesn't.",
      text: "For each LinkedIn post below, write 2 thoughtful, specific comments I could post on it. Add something the existing comments don't, and keep each under 60 words."
    },
    {
      id: "replyComments",
      label: "Reply to commenters",
      hint: "Short replies to the 3 most substantive comments on each post, by name.",
      text: "For each LinkedIn post below, draft short, friendly replies to the 3 most substantive comments, addressing each commenter by name."
    },
    {
      id: "both",
      label: "Comment + reply to commenters",
      hint: "One comment on the post, plus replies to the best comments under it.",
      text: "For each LinkedIn post below: (1) write one thoughtful comment I could post on the post itself, then (2) draft short replies to the 2-3 most substantive comments under it, addressing each commenter by name. Keep everything concise."
    },
    {
      id: "summarize",
      label: "Summarize thread",
      hint: "Main claim, points of agreement and disagreement.",
      text: "Summarize the debate in the LinkedIn post(s) and comments below: the main claim, the points of agreement, and the disagreements."
    },
    {
      id: "reply",
      label: "Reply to the author",
      hint: "A warm, short reply addressed to whoever wrote the post.",
      text: "Draft a warm, concise reply to the author of each LinkedIn post below."
    }
  ],

  // Comments made only of these (plus common filler) are collapsed into one summary line.
  defaultNoiseWords: [
    "congrats",
    "congratulations",
    "mashallah",
    "mubarak",
    "nice",
    "great post",
    "cfbr",
    "interested",
    "well said",
    "thanks",
    "following"
  ]
};
