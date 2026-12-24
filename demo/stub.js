// Numan: stand-in for the chrome.* APIs so the real extension files run on a plain page. Demo data is made up.
(() => {
  const mode = new URLSearchParams(location.search).get("mode") || "highlight";
  const area = (data) => ({
    get: (defaults, cb) => setTimeout(() => cb({ ...defaults, ...data })),
    set: (v, cb) => { Object.assign(data, v); cb && setTimeout(cb); }
  });
  const q = (author, headline, text, total, kept) => ({
    author, degree: "2nd", headline, time: "1d", text, total, loaded: Math.min(total, 30), withComments: true,
    keptTotal: kept.length, kept, buckets: [{ cat: "congrats", n: 9, samples: ["Congrats!"] }],
    link: "https://www.linkedin.com/feed/update/urn:li:activity:0000000000/",
    stats: "128 reactions · " + total + " comments"
  });
  const c = (author, text) => ({ author, degree: "1st", time: "1d", text, isAuthor: false });
  globalThis.chrome = {
    runtime: { id: "demo" },
    storage: {
      sync: area({}),
      local: area({
        focus: { mode, roles: ["devops", "ai"], tech: ["devops-cloud", "ai-ml"], customRoles: [], customTech: [], skip: [] },
        queue: [
          q("Maya Okafor", "Platform Engineer", "We moved 40 services to Kubernetes. Three things we would do differently.", 34,
            [c("Jon Bell", "How did you handle stateful workloads during the cutover?")]),
          q("Daniel Reyes", "ML Engineer", "Our LLM evaluation set started with 25 real support tickets.", 18,
            [c("Priya Nair", "Do you refresh the tickets as the product changes?")]),
          q("Lena Fischer", "DevOps Lead", "A CI pipeline that takes 4 minutes beats one that takes 40.", 12, [])
        ]
      }),
      onChanged: { addListener() {} }
    }
  };
})();
