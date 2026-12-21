/*
 * FOCUS PRESETS: editable data for the Focus filter (Settings -> Focus filter). Data only, no logic.
 * Loaded by popup.html (to draw the chips) and by the content script (to match posts).
 *
 * Two layers:
 *   roles   Step 1. Picking a role auto-selects the tech ids in its `tech` list (user can untick).
 *   groups  Step 2. A group holds child technologies.
 *           Selecting the GROUP matches every keyword of all its children (plus the group's own).
 *           Selecting a CHILD matches only that child's keywords.
 *
 * Matching is whole-word and case-insensitive ("go" never matches "good"; "ci/cd" and "node.js" work).
 * To add a keyword or technology, edit this file and reload the extension.
 */
globalThis.CLIPPER_FOCUS = {
  // Display modes, in the order shown in the popup. "off" = the filter does nothing.
  modes: ["off", "highlight", "dim", "collapse"],

  groups: [
    {
      id: "php-laravel",
      label: "PHP & Laravel",
      keywords: [],
      children: [
        // Laravel implies PHP; PHP alone does not imply Laravel.
        { id: "laravel", label: "Laravel", keywords: ["laravel", "php", "eloquent", "livewire", "filament", "artisan"] },
        { id: "php", label: "PHP", keywords: ["php", "composer"] }
      ]
    },
    {
      id: "modern-web",
      label: "Modern Web",
      keywords: [],
      children: [
        { id: "node", label: "Node", keywords: ["node", "nodejs", "node.js"] },
        { id: "react", label: "React", keywords: ["react", "reactjs", "react.js"] },
        { id: "nextjs", label: "Next.js", keywords: ["nextjs", "next.js"] },
        { id: "angular", label: "Angular", keywords: ["angular", "angularjs"] },
        { id: "typescript", label: "TypeScript", keywords: ["typescript"] },
        { id: "javascript", label: "JavaScript", keywords: ["javascript"] }
      ]
    },
    {
      id: "devops-cloud",
      label: "DevOps & Cloud",
      keywords: [],
      children: [
        { id: "devops-sre", label: "DevOps / SRE", keywords: ["devops", "sre", "site reliability", "platform engineering"] },
        { id: "linux-shell", label: "Linux & Scripting", keywords: ["linux", "bash", "shell scripting", "shell script"] },
        { id: "docker", label: "Docker", keywords: ["docker", "dockerfile", "docker compose"] },
        { id: "kubernetes", label: "Kubernetes", keywords: ["kubernetes", "k8s", "helm"] },
        { id: "iac", label: "Terraform / Ansible", keywords: ["terraform", "ansible"] },
        { id: "cicd", label: "CI/CD & Automation", keywords: ["ci/cd", "cicd", "ci-cd", "github actions", "gitlab ci", "jenkins"] },
        { id: "cloud", label: "Cloud", keywords: ["aws", "azure", "gcp", "google cloud"] },
        { id: "observability", label: "Monitoring & Web", keywords: ["prometheus", "grafana", "nginx"] }
      ]
    },
    {
      id: "databases",
      label: "Databases & Data",
      keywords: [],
      children: [
        { id: "postgresql", label: "PostgreSQL", keywords: ["postgresql", "postgres"] },
        { id: "mysql", label: "MySQL", keywords: ["mysql"] },
        { id: "redis", label: "Redis", keywords: ["redis"] },
        { id: "mongodb", label: "MongoDB", keywords: ["mongodb", "mongo"] },
        { id: "sql", label: "SQL", keywords: ["sql"] }
      ]
    },
    {
      id: "ai-ml",
      label: "AI & ML",
      keywords: [],
      children: [
        { id: "llms", label: "AI / LLMs", keywords: ["llm", "llms", "generative ai", "genai", "gpt", "chatgpt", "openai", "anthropic", "claude", "rag", "langchain", "prompt engineering", "machine learning"] },
        { id: "python", label: "Python", keywords: ["python", "pandas", "numpy", "fastapi", "django"] },
        { id: "mlops", label: "MLOps", keywords: ["mlops", "mlflow", "kubeflow", "model serving"] }
      ]
    },
    {
      id: "apis-testing",
      label: "APIs & Testing",
      keywords: [],
      children: [
        { id: "apis", label: "APIs", keywords: ["api", "apis", "rest api", "restful", "graphql", "grpc", "openapi"] },
        { id: "git-testing", label: "Git & Testing", keywords: ["git", "github", "phpunit", "pytest", "jest", "unit testing", "tdd"] }
      ]
    },
    {
      id: "ui-css",
      label: "UI & CSS",
      keywords: [],
      children: [
        { id: "css", label: "CSS", keywords: ["css", "tailwind", "tailwindcss", "sass", "scss", "bootstrap"] },
        { id: "html-ui", label: "HTML & UI", keywords: ["html", "html5", "ui", "responsive design", "accessibility", "a11y"] }
      ]
    }
  ],

  // `tech` may hold group ids (whole group) or child ids (single technology).
  // `modifier: true` = a role filter: a post must contain one of its keywords AND (if any tech is
  // selected) a tech keyword. Without a modifier, any selected keyword is enough.
  roles: [
    { id: "devops", label: "DevOps / SRE / Cloud", tech: ["devops-sre", "cloud", "docker", "kubernetes", "cicd", "linux-shell"] },
    { id: "backend", label: "Full-Stack / Backend", tech: ["php-laravel", "databases", "apis", "git-testing"] },
    { id: "frontend", label: "Frontend / Web", tech: ["modern-web", "ui-css"] },
    { id: "ai", label: "AI / ML", tech: ["llms", "python", "mlops"] },
    {
      id: "intern",
      label: "Intern / Junior",
      modifier: true,
      tech: [],
      keywords: ["intern", "interns", "internship", "internships", "junior", "graduate", "graduate role", "trainee", "entry level", "entry-level", "apprentice", "fresher"]
    }
    // "Custom / Other" = the "+ Add custom role" box in the popup (blank starter, saved by the user).
  ],

  // Optional global negative keywords: a hit makes the post off-target. Empty by default; the popup
  // offers these as a one-click suggestion.
  skipSuggestions: ["giveaway", "crypto", "meme", "politics"],

  // What gets stored under chrome.storage.local "focus" when the user has changed nothing.
  defaults: {
    mode: "off",
    roles: [], // role ids (presets and custom)
    tech: [], // group ids, child ids and custom-technology ids
    customRoles: [], // [{ id, label, keywords: [] }]
    customTech: [], // [{ id, label, keywords: [] }]
    skip: [], // lowercase skip keywords
    // Numan: placeholder so country filtering (e.g. KSA / Pakistan remote) can be added later
    // without migrating storage. Not read anywhere yet.
    countryFilter: []
  }
};
