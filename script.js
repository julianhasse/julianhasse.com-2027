(function () {
  "use strict";

  const SUBSTACK_URL = "https://julianhasse.substack.com/";
  const SUBSTACK_FEED = "https://julianhasse.substack.com/feed";
  const RSS_API_URL =
    "https://api.rss2json.com/v1/api.json?rss_url=" +
    encodeURIComponent(SUBSTACK_FEED);

  const IS_SUBPAGE = window.location.pathname.includes("/projects/");
  const BASE_PATH = IS_SUBPAGE ? "../" : "";
  const PROJECTS_JSON_URL = BASE_PATH + "projects.json";
  const CACHE_KEY = "jh_substack_articles_v2";
  const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
  const MAX_ARTICLES = 6;

  const REDUCED_MOTION =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const FALLBACK_ARTICLES = [
    {
      title: "The Architecture of AI Inquiry",
      link: "https://julianhasse.substack.com/p/the-architecture-of-ai-inquiry",
      date: "Apr 2026",
      summary:
        "Examining the post-prompt era and finding the eigenquestion in domain challenges."
    },
    {
      title: "The Compiler of Care: Building the LLM Wiki for Design and Healthcare",
      link: "https://julianhasse.substack.com/p/the-compiler-of-care-building-the",
      date: "Apr 2026",
      summary:
        "Using Claude and Obsidian as a second brain and queryable clinical agent."
    },
    {
      title: "How to survive the token economy without selling a kidney",
      link: "https://julianhasse.substack.com/p/how-to-survive-the-token-economy",
      date: "Feb 2026",
      summary:
        "Practical ways to manage API and token usage costs while building with AI."
    },
    {
      title: "Vibe Coding My Own DNA",
      link: "https://julianhasse.substack.com/p/vibe-coding-my-own-dna",
      date: "Jan 2026",
      summary:
        "Exploring personal genomics by interpreting raw DNA data with AI coding tools."
    },
    {
      title: "The Double-Talk Trick: Repeating Prompts for Better AI",
      link: "https://julianhasse.substack.com/p/the-double-talk-trick-repeating-prompts",
      date: "Jan 2026",
      summary:
        "Exploring prompt-repetition techniques to improve AI accuracy in high-stakes fields."
    },
    {
      title: "The AI-Driven Transformation of Johnson & Johnson",
      link: "https://julianhasse.substack.com/p/the-ai-driven-transformation-of-johnson",
      date: "2026",
      summary:
        "From experimentation to precision across drug discovery, clinical trials, and patient care."
    }
  ];

  const FALLBACK_PROJECTS = [
    {
      title: "AI-Native UI Components",
      tag: "AI · SYSTEMS",
      featured: true,
      meta: "24 Components · Live Catalog",
      summary:
        "Interactive catalog of 24 AI-native UI primitives—covering agent feedback, human-in-the-loop approvals, streaming chat, and structured data workflows.",
      url: "projects/ai-native-ui-components.html",
      locked: false
    },
    {
      title: "IRS Direct File",
      tag: "GOVTECH",
      meta: "U.S. Digital Service · 2022–2024",
      summary:
        "Product and service design with the U.S. Digital Service to simplify free, direct federal tax filing for the public.",
      url: "projects/irs-direct-file.html",
      locked: false
    },
    {
      title: "Enhanced Reporting",
      tag: "HEALTHCARE",
      meta: "Labcorp · Oct 2020",
      summary:
        "UX and product design for enhanced clinical reporting workflows at Labcorp.",
      url: "projects/enhanced-reporting.html",
      locked: false
    },
    {
      title: "Verizon Style Guide for Mobile Apps",
      tag: "DESIGN SYSTEM",
      meta: "Verizon · 2018",
      summary:
        "Audited 500+ brand assets and built Verizon’s Mobile Design System, token architecture, iconography, and UI guidelines.",
      url: "projects/verizon-style-guide.html",
      locked: false
    },
    {
      title: "Vibe Coding My Own DNA",
      tag: "EXPERIMENT",
      meta: "Substack · Jan 2026",
      summary:
        "Exploring personal genomics by inspecting raw DNA data with AI-assisted coding tools.",
      url: "https://julianhasse.substack.com/p/vibe-coding-my-own-dna",
      locked: false
    }
  ];

  // Runtime state
  let loadedArticles = FALLBACK_ARTICLES.slice();
  let loadedProjects = FALLBACK_PROJECTS.slice();
  let selectedRowIdx = -1;
  let activeStreamTimer = null;
  let statusModeEl = null;
  let statusSectionEl = null;

  // ---------------------------------------------------------------------------
  // Theme Engine
  // ---------------------------------------------------------------------------
  const root = document.documentElement;
  const themeBtn = document.getElementById("theme-toggle");
  const savedTheme = localStorage.getItem("jh_theme");

  if (savedTheme === "dark" || savedTheme === "light") {
    root.setAttribute("data-theme", savedTheme);
  }

  function isDarkTheme() {
    return root.getAttribute("data-theme") !== "light";
  }

  function toggleTheme() {
    const next = isDarkTheme() ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("jh_theme", next);
    } catch {
      // ignore storage errors
    }
    if (themeBtn) {
      themeBtn.setAttribute(
        "aria-label",
        `Switch to ${next === "dark" ? "light" : "dark"} theme`
      );
    }
    return next;
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", toggleTheme);
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function resolveProjectHref(url) {
    if (!url) return "#projects";
    const raw = String(url).trim();
    if (
      raw.startsWith("http://") ||
      raw.startsWith("https://") ||
      raw.startsWith("mailto:") ||
      raw.startsWith("#")
    ) {
      return raw;
    }
    return BASE_PATH + raw.replace(/^\.\//, "");
  }

  function safeUrl(url, fallback) {
    if (!url) return fallback || SUBSTACK_URL;
    const raw = String(url).trim();
    if (raw.startsWith("mailto:") || raw.startsWith("#")) return raw;
    try {
      const parsed = new URL(raw, window.location.href);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return raw.startsWith("http://") || raw.startsWith("https://")
          ? parsed.href
          : raw;
      }
      if (parsed.protocol === "file:" && window.location.protocol === "file:") {
        return raw;
      }
      return fallback || SUBSTACK_URL;
    } catch {
      return fallback || SUBSTACK_URL;
    }
  }

  function stripHtml(html) {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
  }

  function truncate(text, maxLen) {
    if (!text || text.length <= maxLen) return text;
    return text.slice(0, maxLen).replace(/\s+\S*$/, "") + "…";
  }

  function formatDate(rawDate) {
    if (!rawDate) return "";
    const normalized = String(rawDate).replace(" ", "T");
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleDateString("en-US", {
      month: "short",
      year: "numeric"
    });
  }

  function formatRelativeMinutes(timestamp) {
    const mins = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
    if (mins < 1) return "just now";
    if (mins === 1) return "1m ago";
    return `${mins}m ago`;
  }

  function padIndex(n) {
    return String(n).padStart(2, "0");
  }

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      el.isContentEditable
    );
  }

  function setStatusMode(mode) {
    if (statusModeEl) {
      statusModeEl.textContent = mode;
    }
  }

  function setStatusSection(label) {
    if (statusSectionEl) {
      statusSectionEl.textContent = label;
    }
  }

  // ---------------------------------------------------------------------------
  // Persistent TUI Status Bar & Reading Progress
  // ---------------------------------------------------------------------------
  function mountStatusBar() {
    if (document.querySelector(".tui-statusbar")) return;
    const pageSlug = (document.body.getAttribute("data-page") || "home").toUpperCase();

    const bar = document.createElement("aside");
    bar.className = "tui-statusbar";
    bar.setAttribute("aria-label", "Terminal status bar");

    const inner = document.createElement("div");
    inner.className = "tui-statusbar-inner";

    const left = document.createElement("div");
    left.className = "status-left";

    statusModeEl = document.createElement("span");
    statusModeEl.className = "status-mode";
    statusModeEl.textContent = "NORMAL";

    statusSectionEl = document.createElement("span");
    statusSectionEl.className = "status-section";
    statusSectionEl.textContent = IS_SUBPAGE ? `DOC: ${pageSlug}` : "SEC: ABOUT";

    left.appendChild(statusModeEl);
    left.appendChild(statusSectionEl);

    const right = document.createElement("div");
    right.className = "status-right";

    const hintsDesktop = document.createElement("span");
    hintsDesktop.className = "status-hints-desktop";
    hintsDesktop.style.display = "inline-flex";
    hintsDesktop.style.alignItems = "center";
    hintsDesktop.style.gap = "0.65rem";

    if (!IS_SUBPAGE) {
      const jkHint = document.createElement("span");
      jkHint.innerHTML = '<span class="kbd">j</span>/<span class="kbd">k</span> nav';
      hintsDesktop.appendChild(jkHint);
    }

    const cmdBtn = document.createElement("button");
    cmdBtn.type = "button";
    cmdBtn.className = "status-hint-btn";
    cmdBtn.innerHTML = '<span class="kbd">/</span> cmd';
    cmdBtn.addEventListener("click", () => openCommandPalette(""));

    const themeHint = document.createElement("button");
    themeHint.type = "button";
    themeHint.className = "status-hint-btn";
    themeHint.innerHTML = '<span class="kbd">t</span> theme';
    themeHint.addEventListener("click", toggleTheme);

    const helpBtn = document.createElement("button");
    helpBtn.type = "button";
    helpBtn.className = "status-hint-btn";
    helpBtn.innerHTML = '<span class="kbd">?</span> help';
    helpBtn.addEventListener("click", openShortcutsModal);

    hintsDesktop.appendChild(themeHint);
    right.appendChild(hintsDesktop);
    right.appendChild(cmdBtn);
    right.appendChild(helpBtn);

    inner.appendChild(left);
    inner.appendChild(right);
    bar.appendChild(inner);
    document.body.appendChild(bar);
  }

  function initReadingProgress() {
    const progressEl = document.querySelector(".read-progress");
    const pageSlug = (document.body.getAttribute("data-page") || "doc").toUpperCase();
    if (!progressEl) return;

    function updateProgress() {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, Math.round((scrollTop / docHeight) * 100))) : 0;
      progressEl.style.width = `${pct}%`;
      setStatusSection(`DOC: ${pageSlug} · ${pct}%`);
    }

    window.addEventListener("scroll", updateProgress, { passive: true });
    updateProgress();
  }

  // ---------------------------------------------------------------------------
  // Active Navigation Highlighting on Scroll
  // ---------------------------------------------------------------------------
  const navLinks = Array.from(document.querySelectorAll(".site-nav a[href^='#']"));
  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);

  if ("IntersectionObserver" in window && sections.length > 0) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = "#" + entry.target.id;
            navLinks.forEach((link) => {
              link.classList.toggle("active", link.getAttribute("href") === id);
            });
            setStatusSection(`SEC: ${entry.target.id.toUpperCase()}`);
          }
        });
      },
      { rootMargin: "-25% 0px -65% 0px", threshold: 0 }
    );
    sections.forEach((section) => observer.observe(section));
  }

  // ---------------------------------------------------------------------------
  // Render Writing & Projects (TUI Indexed Rows)
  // ---------------------------------------------------------------------------
  function setRssTelemetry(state, text) {
    const wrap = document.getElementById("rss-telemetry");
    const label = document.getElementById("rss-status-text");
    if (wrap) wrap.setAttribute("data-state", state);
    if (label) label.textContent = text;
  }

  function renderArticles(articles) {
    loadedArticles = articles.slice(0, MAX_ARTICLES);
    const list = document.getElementById("articles-list");
    if (!list) return;
    list.textContent = "";

    loadedArticles.forEach((article, idx) => {
      const li = document.createElement("li");
      li.className = "article-item";
      li.setAttribute("data-nav-row", "true");

      const link = document.createElement("a");
      link.className = "article-link";
      link.href = safeUrl(article.link, SUBSTACK_URL);
      link.target = "_blank";
      link.rel = "noopener noreferrer";

      const idxCol = document.createElement("span");
      idxCol.className = "row-idx-col";
      idxCol.setAttribute("aria-hidden", "true");

      const cursor = document.createElement("span");
      cursor.className = "row-cursor";
      cursor.textContent = "❯";

      const num = document.createElement("span");
      num.textContent = padIndex(idx + 1);

      idxCol.appendChild(cursor);
      idxCol.appendChild(num);

      const content = document.createElement("div");
      content.className = "row-content";

      const row = document.createElement("div");
      row.className = "row-top";

      const titleWrap = document.createElement("span");
      titleWrap.className = "title-wrap";

      const title = document.createElement("span");
      title.className = "item-title";
      title.textContent = article.title;

      const arrow = document.createElement("span");
      arrow.className = "item-indicator";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";

      titleWrap.appendChild(title);
      titleWrap.appendChild(arrow);

      const date = document.createElement("span");
      date.className = "item-meta";
      date.textContent = article.date || "Substack";

      row.appendChild(titleWrap);
      row.appendChild(date);
      content.appendChild(row);

      if (article.summary) {
        const desc = document.createElement("p");
        desc.className = "item-desc";
        desc.textContent = article.summary;
        content.appendChild(desc);
      }

      link.appendChild(idxCol);
      link.appendChild(content);
      li.appendChild(link);
      list.appendChild(li);
    });
  }

  function renderProjects(projects) {
    loadedProjects = projects.slice();
    const list = document.getElementById("projects-list");
    const countEl = document.getElementById("projects-count");
    if (countEl) {
      countEl.textContent = `${padIndex(loadedProjects.length)} selected`;
    }
    if (!list) return;
    list.textContent = "";

    loadedProjects.forEach((project, idx) => {
      const li = document.createElement("li");
      li.className = "project-item" + (project.featured ? " is-featured" : "");
      li.setAttribute("data-nav-row", "true");

      const href = safeUrl(resolveProjectHref(project.url), "#projects");
      const isMailto = href.startsWith("mailto:");
      const isExternal = href.startsWith("http://") || href.startsWith("https://");

      const link = document.createElement("a");
      link.className = "project-link";
      link.href = href;
      if (isExternal) {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }

      const idxCol = document.createElement("span");
      idxCol.className = "row-idx-col";
      idxCol.setAttribute("aria-hidden", "true");

      const cursor = document.createElement("span");
      cursor.className = "row-cursor";
      cursor.textContent = "❯";

      const num = document.createElement("span");
      num.textContent = padIndex(idx + 1);

      idxCol.appendChild(cursor);
      idxCol.appendChild(num);

      const content = document.createElement("div");
      content.className = "row-content";

      const row = document.createElement("div");
      row.className = "row-top";

      const titleWrap = document.createElement("span");
      titleWrap.className = "title-wrap";

      const title = document.createElement("span");
      title.className = "item-title";
      title.textContent = project.title;
      titleWrap.appendChild(title);

      if (project.tag) {
        const tag = document.createElement("span");
        tag.className = "item-tag";
        tag.textContent = project.tag;
        titleWrap.appendChild(tag);
      }

      if (project.locked) {
        const badge = document.createElement("span");
        badge.className = "item-indicator";
        badge.setAttribute("aria-label", "Password protected or available on request");
        badge.title = isMailto ? "Available on request" : "Password protected";
        badge.textContent = "🔒";
        titleWrap.appendChild(badge);
      } else {
        const arrow = document.createElement("span");
        arrow.className = "item-indicator";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = isExternal ? "↗" : "→";
        titleWrap.appendChild(arrow);
      }

      const meta = document.createElement("span");
      meta.className = "item-meta";
      meta.textContent = project.meta || "";

      row.appendChild(titleWrap);
      row.appendChild(meta);
      content.appendChild(row);

      if (project.summary) {
        const desc = document.createElement("p");
        desc.className = "item-desc";
        desc.textContent = project.summary;
        content.appendChild(desc);
      }

      link.appendChild(idxCol);
      link.appendChild(content);
      li.appendChild(link);
      list.appendChild(li);
    });
  }

  // ---------------------------------------------------------------------------
  // Substack RSS Sync with Cache & Telemetry
  // ---------------------------------------------------------------------------
  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached || !Array.isArray(cached.articles)) return null;
      if (Date.now() - cached.timestamp > CACHE_TTL_MS) return null;
      return cached;
    } catch {
      return null;
    }
  }

  function writeCache(articles) {
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ timestamp: Date.now(), articles })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  async function loadSubstackArticles(forceRefresh) {
    const hasList = Boolean(document.getElementById("articles-list"));

    if (!forceRefresh) {
      const cached = readCache();
      if (cached && cached.articles.length > 0) {
        renderArticles(cached.articles);
        if (hasList) {
          setRssTelemetry(
            "cached",
            `● rss.sync · cached ${formatRelativeMinutes(cached.timestamp)} · ${cached.articles.length} items`
          );
        }
        return;
      }
    }

    if (hasList) {
      setRssTelemetry("loading", "◌ rss.sync · fetching substack…");
    }

    try {
      const response = await fetch(RSS_API_URL, {
        cache: forceRefresh ? "no-store" : "default"
      });
      if (!response.ok) throw new Error("Feed request failed");
      const data = await response.json();

      if (
        data.status !== "ok" ||
        !Array.isArray(data.items) ||
        data.items.length === 0
      ) {
        throw new Error("Invalid feed response");
      }

      const articles = data.items.slice(0, MAX_ARTICLES).map((item) => ({
        title: stripHtml(item.title),
        link: safeUrl(item.link, SUBSTACK_URL),
        date: formatDate(item.pubDate),
        summary: truncate(stripHtml(item.description), 140)
      }));

      writeCache(articles);
      renderArticles(articles);
      if (hasList) {
        setRssTelemetry("live", `● rss.sync · live · ${articles.length} items`);
      }
    } catch {
      renderArticles(FALLBACK_ARTICLES);
      if (hasList) {
        setRssTelemetry(
          "fallback",
          `◐ rss.local · offline cache · ${FALLBACK_ARTICLES.length} items`
        );
      }
    }
  }

  async function loadProjects() {
    try {
      const response = await fetch(PROJECTS_JSON_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error("Projects request failed");
      const projects = await response.json();
      if (!Array.isArray(projects) || projects.length === 0) {
        throw new Error("Invalid projects list");
      }
      renderProjects(projects);
    } catch {
      renderProjects(FALLBACK_PROJECTS);
    }
  }

  const refreshBtn = document.getElementById("rss-refresh");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => loadSubstackArticles(true));
  }

  // ---------------------------------------------------------------------------
  // Local Grounded AI Portfolio Inquiry Engine
  // ---------------------------------------------------------------------------
  const KNOWLEDGE_CHUNKS = [
    {
      id: "healthcare-labcorp",
      title: "Labcorp · Diagnostic Assistant & Enhanced Reporting",
      kind: "Case Study",
      url: "projects/enhanced-reporting.html",
      keywords: [
        "labcorp",
        "healthcare",
        "clinical",
        "diagnostic",
        "assistant",
        "ehr",
        "emr",
        "medical",
        "report",
        "reporting",
        "patient",
        "physician",
        "lab",
        "wcag",
        "data viz"
      ],
      summary:
        "At Labcorp (2019–2022 as Senior UX Designer and 2024–Present as Lead UI/UX Designer in NC), Julian leads end-to-end UX for Diagnostic Assistant applications integrated directly into EMRs. Previously, he redesigned Labcorp's Enhanced Reporting system—introducing analyte trend visualizations, a branded clinical design system, and WCAG 2.1 PDF accessibility across 1.2M daily accessions and 450,000+ daily report downloads (+40% adoption)."
    },
    {
      id: "usds-direct-file",
      title: "U.S. Digital Service · IRS Direct File",
      kind: "Case Study",
      url: "projects/irs-direct-file.html",
      keywords: [
        "usds",
        "white house",
        "irs",
        "direct file",
        "tax",
        "government",
        "govtech",
        "federal",
        "public",
        "civic",
        "spanish",
        "bilingual",
        "uswds",
        "accessibility",
        "research"
      ],
      summary:
        "From 2022–2024, Julian served as a Digital Services Expert with the U.S. Digital Service at the White House. Partnering with IRS, GSA/18F, and Truss, he led bilingual (English/Spanish) UX research and mobile-first USWDS design across 33 studies and 195 taxpayers in 25 states. The IRS Direct File pilot helped 140,800+ taxpayers file for free ($5.6M saved, +74 NPS, 90% top ratings) before becoming a permanent federal service."
    },
    {
      id: "ai-native-ui",
      title: "AI-Native UI Components (24 Primitives)",
      kind: "Live Catalog",
      url: "projects/ai-native-ui-components.html",
      keywords: [
        "ai",
        "ui",
        "component",
        "components",
        "primitive",
        "primitives",
        "agent",
        "streaming",
        "thinking",
        "approval",
        "prompt",
        "chat",
        "tool",
        "human in the loop",
        "catalog",
        "interface",
        "design system",
        "system"
      ],
      summary:
        "Julian authored an interactive zero-dependency catalog of 24 AI-native UI primitives organized into 6 categories: Feedback & Status (pixel-grid loaders, thinking traces, tool chips, task rows), Agent Controls (human-in-the-loop approval cards, expired approvals, confidence meters, fine-tune sliders), Chat & Composer (streaming text with citations, @/slash prompt bars), Data & Tables (diff tables, context cards, flowcharts), and Workspace Navigation."
    },
    {
      id: "verizon-system",
      title: "Verizon Mobile Design System & Token Architecture",
      kind: "Case Study",
      url: "projects/verizon-style-guide.html",
      keywords: [
        "verizon",
        "mobile",
        "style guide",
        "token",
        "tokens",
        "design system",
        "iconography",
        "audit",
        "brand",
        "enterprise"
      ],
      summary:
        "At Verizon (2018–2019), Julian audited 500+ desktop brand resources to create Verizon's Mobile Design System (Edition 1.0)—including responsive iconography, micro-interactions, form validation specs, and a neutral 'Base' design token layer sitting between Primitive and Semantic tokens to simplify multi-theme maintenance."
    },
    {
      id: "writing-microscope",
      title: "The MicroScope · Substack Newsletter",
      kind: "Writing",
      url: SUBSTACK_URL,
      keywords: [
        "write",
        "writing",
        "newsletter",
        "substack",
        "microscope",
        "article",
        "articles",
        "blog",
        "quantum",
        "dna",
        "genomics",
        "token",
        "economy",
        "prompt",
        "obsidian",
        "claude",
        "wiki"
      ],
      summary:
        "Julian publishes The MicroScope on Substack, exploring AI inquiry, quantum breakthroughs, and healthcare innovation. Recent dispatches cover post-prompt AI inquiry ('The Architecture of AI Inquiry'), building a clinical LLM wiki with Claude & Obsidian ('The Compiler of Care'), managing API costs ('Surviving the Token Economy'), and personal genomics ('Vibe Coding My Own DNA')."
    },
    {
      id: "background-bio",
      title: "Background · Buenos Aires to North Carolina",
      kind: "Profile",
      url: "#experience",
      keywords: [
        "who",
        "julian",
        "about",
        "bio",
        "background",
        "experience",
        "career",
        "argentina",
        "buenos aires",
        "cto",
        "contact",
        "email",
        "hire",
        "north carolina",
        "years",
        "summary",
        "overview"
      ],
      summary:
        "Julian Hasse is a Buenos Aires-born, North Carolina-based creative technologist with 20+ years across product design, front-end engineering, design systems, and technical leadership. Before leading healthcare UX at Labcorp and civic tech at the White House (USDS), he served as a startup CTO and directed digital platforms in Argentina for América TV, El Cronista, and Aeropuertos Argentina 2000."
    }
  ];

  function retrieveContext(query) {
    const q = query.toLowerCase().trim();
    const tokens = q.split(/[^a-z0-9+]+/).filter((t) => t.length > 1);

    const scored = KNOWLEDGE_CHUNKS.map((chunk) => {
      let score = 0;
      chunk.keywords.forEach((kw) => {
        if (q.includes(kw)) score += kw.includes(" ") ? 5 : 3;
      });
      tokens.forEach((tok) => {
        if (chunk.title.toLowerCase().includes(tok)) score += 2;
        if (chunk.summary.toLowerCase().includes(tok)) score += 1;
      });
      return { chunk, score };
    })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    // Also inspect live/cached Substack articles for title matches
    const matchedArticles = loadedArticles
      .filter((art) => {
        const hay = `${art.title} ${art.summary || ""}`.toLowerCase();
        return tokens.some((tok) => tok.length > 3 && hay.includes(tok));
      })
      .slice(0, 2);

    return {
      topChunks: scored.slice(0, 2).map((s) => s.chunk),
      matchedArticles,
      totalInspected: KNOWLEDGE_CHUNKS.length + loadedArticles.length
    };
  }

  function buildAnswer(query) {
    const q = query.toLowerCase().trim();
    const { topChunks, matchedArticles, totalInspected } = retrieveContext(query);

    const sources = [];
    const traceLines = [
      `• Parsed query: "${truncate(query.trim(), 72)}"`,
      `• Scanned ${totalInspected} local portfolio records (case studies, bio, Substack feed)`
    ];

    let answerText = "";

    if (
      q.includes("contact") ||
      q.includes("email") ||
      q.includes("reach") ||
      q.includes("linkedin")
    ) {
      answerText =
        "You can reach Julian directly at info@julianhasse.com, connect on LinkedIn, or follow his writing on The MicroScope (Substack). Use /email or /linkedin in the command bar to open them right away.";
      sources.push(
        { title: "Email Julian", kind: "Mailto", url: "mailto:info@julianhasse.com?subject=Message%20from%20julianhasse.com" },
        { title: "LinkedIn Profile", kind: "External", url: "https://www.linkedin.com/in/julianhasse/" },
        { title: "The MicroScope", kind: "Substack", url: SUBSTACK_URL }
      );
      traceLines.push("• Intent classified: contact / outreach");
    } else if (topChunks.length === 0 && matchedArticles.length === 0) {
      const overview = KNOWLEDGE_CHUNKS[5];
      const aiChunk = KNOWLEDGE_CHUNKS[2];
      answerText = `${overview.summary}\n\nWant to go deeper? Ask about Labcorp healthcare UX, IRS Direct File at the White House, the 24 AI-Native UI Components, Verizon's token system, or The MicroScope newsletter.`;
      sources.push(
        { title: aiChunk.title, kind: aiChunk.kind, url: resolveProjectHref(aiChunk.url) },
        { title: "IRS Direct File", kind: "Case Study", url: resolveProjectHref("projects/irs-direct-file.html") },
        { title: "The MicroScope", kind: "Substack", url: SUBSTACK_URL }
      );
      traceLines.push("• No narrow domain filter matched; synthesized executive overview");
    } else {
      const primary = topChunks[0];
      const secondary = topChunks[1];

      if (primary) {
        answerText = primary.summary;
        traceLines.push(`• Top match: ${primary.title}`);
        sources.push({
          title: primary.title,
          kind: primary.kind,
          url: resolveProjectHref(primary.url)
        });
      }

      if (secondary && topChunks.length > 1) {
        answerText += `\n\nRelated work: ${secondary.summary}`;
        traceLines.push(`• Secondary context: ${secondary.title}`);
        sources.push({
          title: secondary.title,
          kind: secondary.kind,
          url: resolveProjectHref(secondary.url)
        });
      }

      if (matchedArticles.length > 0) {
        const titles = matchedArticles.map((a) => `"${a.title}"`).join(" and ");
        if (!answerText) {
          answerText = `From The MicroScope, Julian wrote ${titles} — ${matchedArticles[0].summary}`;
        } else {
          answerText += `\n\nRelated writing on The MicroScope: ${titles}.`;
        }
        traceLines.push(`• Linked ${matchedArticles.length} matching Substack dispatch(es)`);
        matchedArticles.forEach((a) => {
          sources.push({
            title: truncate(a.title, 42),
            kind: a.date || "Substack",
            url: safeUrl(a.link, SUBSTACK_URL)
          });
        });
      }
    }

    return {
      answerText,
      traceLines,
      sources: sources.slice(0, 4),
      chunkCount: Math.max(1, topChunks.length + matchedArticles.length)
    };
  }

  function renderAiOutput(container, query, onDismiss) {
    if (activeStreamTimer) {
      clearInterval(activeStreamTimer);
      activeStreamTimer = null;
    }

    const result = buildAnswer(query);
    container.hidden = false;
    container.textContent = "";
    setStatusMode("STREAMING");

    // Top metadata row (Tool chip + dismiss)
    const metaRow = document.createElement("div");
    metaRow.className = "ai-response-meta";

    const chips = document.createElement("div");
    chips.className = "ai-tool-chips";

    const chip1 = document.createElement("span");
    chip1.className = "tool-chip tool-chip-ok";
    chip1.textContent = `✓ context.retrieve · ${result.chunkCount} sources`;

    const chip2 = document.createElement("span");
    chip2.className = "tool-chip";
    chip2.textContent = "local.index · 0 tokens";

    chips.appendChild(chip1);
    chips.appendChild(chip2);
    metaRow.appendChild(chips);

    if (onDismiss) {
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "ai-close-btn";
      closeBtn.textContent = "[× clear]";
      closeBtn.addEventListener("click", () => {
        if (activeStreamTimer) {
          clearInterval(activeStreamTimer);
          activeStreamTimer = null;
        }
        onDismiss();
        setStatusMode("NORMAL");
      });
      metaRow.appendChild(closeBtn);
    }

    container.appendChild(metaRow);

    // Expandable Thinking Trace (#02 Thinking)
    const traceToggle = document.createElement("button");
    traceToggle.type = "button";
    traceToggle.className = "ai-trace-toggle";
    traceToggle.setAttribute("aria-expanded", "false");
    traceToggle.textContent = `▸ Thought for 0.2s · ${result.traceLines.length} steps`;

    const traceBox = document.createElement("div");
    traceBox.className = "ai-trace-box";
    traceBox.hidden = true;
    traceBox.textContent = result.traceLines.join("\n");

    traceToggle.addEventListener("click", () => {
      const open = traceBox.hidden;
      traceBox.hidden = !open;
      traceToggle.setAttribute("aria-expanded", String(open));
      traceToggle.textContent = `${open ? "▾" : "▸"} Thought for 0.2s · ${result.traceLines.length} steps`;
    });

    container.appendChild(traceToggle);
    container.appendChild(traceBox);

    // Streaming Answer (#03 Streaming Text)
    const textP = document.createElement("p");
    textP.className = "ai-stream-text";

    const textSpan = document.createElement("span");
    const cursor = document.createElement("span");
    cursor.className = "tui-cursor";
    cursor.setAttribute("aria-hidden", "true");

    textP.appendChild(textSpan);
    textP.appendChild(cursor);
    container.appendChild(textP);

    // Context / Citation Source Cards (#13 Context Cards)
    const sourcesWrap = document.createElement("div");
    sourcesWrap.className = "ai-sources";

    result.sources.forEach((src) => {
      const a = document.createElement("a");
      a.className = "ai-source-card";
      a.href = src.url;
      if (src.url.startsWith("http://") || src.url.startsWith("https://")) {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }

      const kind = document.createElement("span");
      kind.className = "ai-source-kind";
      kind.textContent = `[${src.kind}]`;

      const title = document.createElement("span");
      title.textContent = src.title;

      a.appendChild(kind);
      a.appendChild(title);
      sourcesWrap.appendChild(a);
    });

    container.appendChild(sourcesWrap);

    if (REDUCED_MOTION) {
      textSpan.textContent = result.answerText;
      cursor.remove();
      setStatusMode("NORMAL");
      return;
    }

    const words = result.answerText.split(/(\s+)/);
    let idx = 0;
    activeStreamTimer = setInterval(() => {
      // Stream 2 tokens per tick for snappy, responsive TUI pacing
      textSpan.textContent += (words[idx++] || "") + (words[idx++] || "");
      if (idx >= words.length) {
        clearInterval(activeStreamTimer);
        activeStreamTimer = null;
        cursor.remove();
        setStatusMode(cmdModalBackdrop && !cmdModalBackdrop.hidden ? "COMMAND" : "NORMAL");
      }
    }, 24);
  }

  // ---------------------------------------------------------------------------
  // Slash Command Router
  // ---------------------------------------------------------------------------
  function navigateToSection(sectionId) {
    if (!IS_SUBPAGE) {
      const target = document.getElementById(sectionId);
      if (target) {
        target.scrollIntoView({ behavior: REDUCED_MOTION ? "auto" : "smooth" });
        return;
      }
    }
    window.location.href = `${BASE_PATH}index.html#${sectionId}`;
  }

  function runSlashCommand(rawCmd) {
    const cmd = rawCmd.trim().toLowerCase().split(/\s+/)[0];
    switch (cmd) {
      case "/about":
        navigateToSection("about");
        return true;
      case "/writing":
        navigateToSection("writing");
        return true;
      case "/projects":
        navigateToSection("projects");
        return true;
      case "/experience":
        navigateToSection("experience");
        return true;
      case "/components":
      case "/ui":
        window.location.href = resolveProjectHref("projects/ai-native-ui-components.html");
        return true;
      case "/theme":
        toggleTheme();
        return true;
      case "/refresh":
        loadSubstackArticles(true);
        return true;
      case "/shortcuts":
      case "/keys":
      case "/help":
        openShortcutsModal();
        return true;
      case "/email":
        window.location.href =
          "mailto:info@julianhasse.com?subject=Message%20from%20julianhasse.com";
        return true;
      case "/substack":
        window.open(SUBSTACK_URL, "_blank", "noopener,noreferrer");
        return true;
      case "/linkedin":
        window.open("https://www.linkedin.com/in/julianhasse/", "_blank", "noopener,noreferrer");
        return true;
      case "/rss":
        window.open(SUBSTACK_FEED, "_blank", "noopener,noreferrer");
        return true;
      case "/clear": {
        const resp = document.getElementById("ai-response");
        if (resp) resp.hidden = true;
        return true;
      }
      default:
        return false;
    }
  }

  // Wire Homepage Inline Prompt Bar
  const promptForm = document.getElementById("ai-prompt-form");
  const promptInput = document.getElementById("ai-prompt-input");
  const aiResponse = document.getElementById("ai-response");

  function executeHomepagePrompt(text) {
    const cleaned = String(text || "").trim();
    if (!cleaned) return;
    if (cleaned.startsWith("/") && runSlashCommand(cleaned)) {
      if (promptInput) promptInput.value = "";
      return;
    }
    if (aiResponse) {
      renderAiOutput(aiResponse, cleaned, () => {
        aiResponse.hidden = true;
      });
    }
  }

  if (promptForm && promptInput) {
    promptForm.addEventListener("submit", (e) => {
      e.preventDefault();
      executeHomepagePrompt(promptInput.value);
    });
  }

  document.querySelectorAll("[data-prompt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const q = btn.getAttribute("data-prompt");
      if (promptInput) promptInput.value = q;
      executeHomepagePrompt(q);
    });
  });

  // ---------------------------------------------------------------------------
  // Command Palette Modal (⌘K / /) — Works on Every Page
  // ---------------------------------------------------------------------------
  let cmdModalBackdrop = null;
  let cmdInput = null;
  let cmdList = null;
  let cmdAnswerBox = null;
  let cmdActiveIndex = 0;
  let currentCmdItems = [];

  function buildPaletteItems(query) {
    const q = query.trim().toLowerCase();
    const items = [];

    if (q.length >= 2 && !q.startsWith("/")) {
      items.push({
        group: "AI Inquiry",
        title: `Ask portfolio: "${truncate(query.trim(), 46)}"`,
        sub: "stream local grounded answer + citations",
        tag: "ASK ↵",
        run: () => {
          if (cmdAnswerBox) {
            renderAiOutput(cmdAnswerBox, query.trim(), () => {
              cmdAnswerBox.hidden = true;
            });
          }
        }
      });
    }

    const commands = [
      { title: "/projects", sub: "Jump to selected projects", tag: "NAV", run: () => navigateToSection("projects") },
      { title: "/writing", sub: "Jump to The MicroScope articles", tag: "NAV", run: () => navigateToSection("writing") },
      { title: "/experience", sub: "Jump to career git-log timeline", tag: "NAV", run: () => navigateToSection("experience") },
      { title: "/about", sub: "Jump to profile & inquiry prompt", tag: "NAV", run: () => navigateToSection("about") },
      { title: "/components", sub: "Open 24 AI-Native UI Components catalog", tag: "LIVE", run: () => (window.location.href = resolveProjectHref("projects/ai-native-ui-components.html")) },
      { title: "/theme", sub: `Switch to ${isDarkTheme() ? "light" : "dark"} theme`, tag: "KEY t", run: () => toggleTheme() },
      { title: "/refresh", sub: "Force refresh Substack RSS feed", tag: "SYNC", run: () => loadSubstackArticles(true) },
      { title: "/shortcuts", sub: "Show keyboard shortcuts cheat sheet", tag: "KEY ?", run: () => openShortcutsModal() },
      { title: "/substack", sub: "Open The MicroScope on Substack", tag: "EXT ↗", run: () => window.open(SUBSTACK_URL, "_blank", "noopener,noreferrer") },
      { title: "/linkedin", sub: "Open LinkedIn profile", tag: "EXT ↗", run: () => window.open("https://www.linkedin.com/in/julianhasse/", "_blank", "noopener,noreferrer") },
      { title: "/email", sub: "Compose email to info@julianhasse.com", tag: "MAIL", run: () => (window.location.href = "mailto:info@julianhasse.com?subject=Message%20from%20julianhasse.com") }
    ];

    commands.forEach((c) => {
      const hay = `${c.title} ${c.sub}`.toLowerCase();
      if (!q || hay.includes(q)) {
        items.push({ group: "Commands", ...c });
      }
    });

    loadedProjects.forEach((p) => {
      const hay = `${p.title} ${p.tag || ""} ${p.meta || ""} ${p.summary || ""}`.toLowerCase();
      if (!q || hay.includes(q)) {
        const href = safeUrl(resolveProjectHref(p.url), "#projects");
        const isExt = href.startsWith("http://") || href.startsWith("https://");
        items.push({
          group: "Projects",
          title: p.title,
          sub: p.meta || p.tag || "",
          tag: isExt ? "EXT ↗" : "OPEN →",
          run: () => {
            if (isExt) window.open(href, "_blank", "noopener,noreferrer");
            else window.location.href = href;
          }
        });
      }
    });

    loadedArticles.forEach((a) => {
      const hay = `${a.title} ${a.summary || ""} ${a.date || ""}`.toLowerCase();
      if (!q || hay.includes(q)) {
        const href = safeUrl(a.link, SUBSTACK_URL);
        items.push({
          group: "Writing · The MicroScope",
          title: a.title,
          sub: a.date || "Substack",
          tag: "READ ↗",
          run: () => window.open(href, "_blank", "noopener,noreferrer")
        });
      }
    });

    return items;
  }

  function renderPaletteList() {
    if (!cmdList || !cmdInput) return;
    currentCmdItems = buildPaletteItems(cmdInput.value);
    if (cmdActiveIndex >= currentCmdItems.length) cmdActiveIndex = 0;

    cmdList.textContent = "";
    let lastGroup = "";

    currentCmdItems.forEach((item, idx) => {
      if (item.group !== lastGroup) {
        const groupLi = document.createElement("li");
        groupLi.className = "tui-modal-group";
        groupLi.textContent = item.group;
        cmdList.appendChild(groupLi);
        lastGroup = item.group;
      }

      const li = document.createElement("li");
      li.className = "tui-modal-item" + (idx === cmdActiveIndex ? " is-active" : "");
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(idx === cmdActiveIndex));

      const left = document.createElement("div");
      left.className = "tui-modal-item-left";

      const title = document.createElement("span");
      title.className = "tui-modal-item-title";
      title.textContent = item.title;

      const sub = document.createElement("span");
      sub.className = "tui-modal-item-sub";
      sub.textContent = item.sub;

      left.appendChild(title);
      if (item.sub) left.appendChild(sub);

      const tag = document.createElement("span");
      tag.className = "tui-modal-item-tag";
      tag.textContent = item.tag;

      li.appendChild(left);
      li.appendChild(tag);

      li.addEventListener("mouseenter", () => {
        cmdActiveIndex = idx;
        updatePaletteActive();
      });

      li.addEventListener("click", () => {
        executePaletteItem(item);
      });

      cmdList.appendChild(li);
    });
  }

  function updatePaletteActive() {
    if (!cmdList) return;
    const optionEls = cmdList.querySelectorAll(".tui-modal-item");
    optionEls.forEach((el, idx) => {
      const active = idx === cmdActiveIndex;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-selected", String(active));
      if (active) el.scrollIntoView({ block: "nearest" });
    });
  }

  function executePaletteItem(item) {
    if (!item) return;
    const keepOpen = item.group === "AI Inquiry" || item.title === "/theme";
    if (!keepOpen) closeCommandPalette();
    item.run();
    if (item.title === "/theme") renderPaletteList();
  }

  function mountCommandPalette() {
    if (cmdModalBackdrop) return;

    cmdModalBackdrop = document.createElement("div");
    cmdModalBackdrop.className = "tui-modal-backdrop";
    cmdModalBackdrop.hidden = true;
    cmdModalBackdrop.setAttribute("role", "dialog");
    cmdModalBackdrop.setAttribute("aria-modal", "true");
    cmdModalBackdrop.setAttribute("aria-label", "Command palette");

    const modal = document.createElement("div");
    modal.className = "tui-modal";

    const header = document.createElement("div");
    header.className = "tui-modal-header";

    const sigil = document.createElement("span");
    sigil.className = "prompt-sigil";
    sigil.setAttribute("aria-hidden", "true");
    sigil.textContent = "❯";

    cmdInput = document.createElement("input");
    cmdInput.type = "text";
    cmdInput.className = "tui-modal-input";
    cmdInput.placeholder = "Type a /command, search work, or ask a question…";
    cmdInput.autocomplete = "off";
    cmdInput.spellcheck = false;

    const escHint = document.createElement("span");
    escHint.className = "kbd";
    escHint.textContent = "ESC";

    header.appendChild(sigil);
    header.appendChild(cmdInput);
    header.appendChild(escHint);

    cmdList = document.createElement("ul");
    cmdList.className = "tui-modal-list";
    cmdList.setAttribute("role", "listbox");

    cmdAnswerBox = document.createElement("div");
    cmdAnswerBox.className = "tui-modal-answer";
    cmdAnswerBox.hidden = true;

    const footer = document.createElement("div");
    footer.className = "tui-modal-footer";
    footer.innerHTML =
      '<span><span class="kbd">↑</span><span class="kbd">↓</span> select · <span class="kbd">↵</span> run</span><span>local ai + tui command bar</span>';

    modal.appendChild(header);
    modal.appendChild(cmdList);
    modal.appendChild(cmdAnswerBox);
    modal.appendChild(footer);
    cmdModalBackdrop.appendChild(modal);
    document.body.appendChild(cmdModalBackdrop);

    cmdModalBackdrop.addEventListener("click", (e) => {
      if (e.target === cmdModalBackdrop) closeCommandPalette();
    });

    cmdInput.addEventListener("input", () => {
      cmdActiveIndex = 0;
      if (cmdAnswerBox) cmdAnswerBox.hidden = true;
      renderPaletteList();
    });

    cmdInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (currentCmdItems.length > 0) {
          cmdActiveIndex = (cmdActiveIndex + 1) % currentCmdItems.length;
          updatePaletteActive();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (currentCmdItems.length > 0) {
          cmdActiveIndex =
            (cmdActiveIndex - 1 + currentCmdItems.length) %
            currentCmdItems.length;
          updatePaletteActive();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (currentCmdItems[cmdActiveIndex]) {
          executePaletteItem(currentCmdItems[cmdActiveIndex]);
        } else if (cmdInput.value.trim()) {
          if (cmdAnswerBox) {
            renderAiOutput(cmdAnswerBox, cmdInput.value.trim(), () => {
              cmdAnswerBox.hidden = true;
            });
          }
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeCommandPalette();
      }
    });
  }

  function openCommandPalette(prefill) {
    closeShortcutsModal();
    mountCommandPalette();
    cmdModalBackdrop.hidden = false;
    setStatusMode("COMMAND");
    if (cmdAnswerBox) cmdAnswerBox.hidden = true;
    cmdInput.value = prefill || "";
    cmdActiveIndex = 0;
    renderPaletteList();
    cmdInput.focus();
  }

  function closeCommandPalette() {
    if (!cmdModalBackdrop || cmdModalBackdrop.hidden) return;
    cmdModalBackdrop.hidden = true;
    setStatusMode("NORMAL");
  }

  // ---------------------------------------------------------------------------
  // Keyboard Shortcuts Cheat Sheet Modal (?)
  // ---------------------------------------------------------------------------
  let shortcutsBackdrop = null;

  function mountShortcutsModal() {
    if (shortcutsBackdrop) return;

    shortcutsBackdrop = document.createElement("div");
    shortcutsBackdrop.className = "tui-modal-backdrop";
    shortcutsBackdrop.hidden = true;
    shortcutsBackdrop.setAttribute("role", "dialog");
    shortcutsBackdrop.setAttribute("aria-modal", "true");
    shortcutsBackdrop.setAttribute("aria-label", "Keyboard shortcuts");

    const modal = document.createElement("div");
    modal.className = "tui-modal";

    const header = document.createElement("div");
    header.className = "tui-modal-header";
    header.innerHTML =
      '<span class="prompt-sigil">?</span><span class="mono" style="flex:1;font-size:0.8rem;color:var(--text);">KEYBOARD SHORTCUTS</span><span class="kbd">ESC</span>';

    const grid = document.createElement("div");
    grid.className = "shortcuts-grid";

    const rows = [
      ["Open command / AI bar", "⌘K or /"],
      ["Next / previous item", "j / k"],
      ["Open selected item", "Enter"],
      ["Toggle light / dark", "t"],
      ["Jump to About", "1"],
      ["Jump to Writing", "2"],
      ["Jump to Projects", "3"],
      ["Jump to Experience", "4"],
      ["Show this help", "?"],
      ["Close modal / clear", "Esc"]
    ];

    rows.forEach(([label, keys]) => {
      const row = document.createElement("div");
      row.className = "shortcut-row";

      const l = document.createElement("span");
      l.textContent = label;

      const k = document.createElement("span");
      k.className = "kbd";
      k.textContent = keys;

      row.appendChild(l);
      row.appendChild(k);
      grid.appendChild(row);
    });

    const footer = document.createElement("div");
    footer.className = "tui-modal-footer";
    footer.innerHTML =
      '<span>tui navigation active</span><span>press <span class="kbd">esc</span> to close</span>';

    modal.appendChild(header);
    modal.appendChild(grid);
    modal.appendChild(footer);
    shortcutsBackdrop.appendChild(modal);
    document.body.appendChild(shortcutsBackdrop);

    shortcutsBackdrop.addEventListener("click", (e) => {
      if (e.target === shortcutsBackdrop) closeShortcutsModal();
    });
  }

  function openShortcutsModal() {
    closeCommandPalette();
    mountShortcutsModal();
    shortcutsBackdrop.hidden = false;
    setStatusMode("HELP");
  }

  function closeShortcutsModal() {
    if (!shortcutsBackdrop || shortcutsBackdrop.hidden) return;
    shortcutsBackdrop.hidden = true;
    setStatusMode("NORMAL");
  }

  // Wire all [data-open-cmd] and #cmd-trigger buttons
  const cmdTrigger = document.getElementById("cmd-trigger");
  if (cmdTrigger) {
    cmdTrigger.addEventListener("click", () => openCommandPalette(""));
  }
  document.querySelectorAll("[data-open-cmd]").forEach((btn) => {
    btn.addEventListener("click", () => openCommandPalette(""));
  });

  // ---------------------------------------------------------------------------
  // Global Keyboard-First TUI Navigation
  // ---------------------------------------------------------------------------
  function getNavigableRows() {
    return Array.from(document.querySelectorAll('[data-nav-row="true"]'));
  }

  function selectRow(nextIdx) {
    const rows = getNavigableRows();
    if (rows.length === 0) return;

    rows.forEach((r) => r.classList.remove("is-selected"));
    selectedRowIdx = ((nextIdx % rows.length) + rows.length) % rows.length;

    const target = rows[selectedRowIdx];
    target.classList.add("is-selected");
    target.scrollIntoView({
      behavior: REDUCED_MOTION ? "auto" : "smooth",
      block: "nearest"
    });
  }

  document.addEventListener("keydown", (e) => {
    // ⌘K or Ctrl+K works anywhere
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (cmdModalBackdrop && !cmdModalBackdrop.hidden) {
        closeCommandPalette();
      } else {
        openCommandPalette("");
      }
      return;
    }

    if (e.key === "Escape") {
      if (cmdModalBackdrop && !cmdModalBackdrop.hidden) {
        closeCommandPalette();
        return;
      }
      if (shortcutsBackdrop && !shortcutsBackdrop.hidden) {
        closeShortcutsModal();
        return;
      }
      if (selectedRowIdx >= 0) {
        getNavigableRows().forEach((r) => r.classList.remove("is-selected"));
        selectedRowIdx = -1;
      }
      return;
    }

    // Ignore single-key shortcuts while typing or while modals are open
    if (
      isTypingTarget(document.activeElement) ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      (cmdModalBackdrop && !cmdModalBackdrop.hidden) ||
      (shortcutsBackdrop && !shortcutsBackdrop.hidden)
    ) {
      return;
    }

    if (e.key === "/") {
      e.preventDefault();
      openCommandPalette("/");
    } else if (e.key === "?") {
      e.preventDefault();
      openShortcutsModal();
    } else if (e.key === "t") {
      e.preventDefault();
      toggleTheme();
    } else if (e.key === "j") {
      const rows = getNavigableRows();
      if (rows.length > 0) {
        e.preventDefault();
        selectRow(selectedRowIdx < 0 ? 0 : selectedRowIdx + 1);
      }
    } else if (e.key === "k") {
      const rows = getNavigableRows();
      if (rows.length > 0) {
        e.preventDefault();
        selectRow(selectedRowIdx < 0 ? rows.length - 1 : selectedRowIdx - 1);
      }
    } else if (e.key === "Enter" && selectedRowIdx >= 0) {
      const rows = getNavigableRows();
      const active = rows[selectedRowIdx];
      const link = active ? active.querySelector("a") : null;
      if (link) {
        e.preventDefault();
        link.click();
      }
    } else if (e.key === "1") {
      navigateToSection("about");
    } else if (e.key === "2") {
      navigateToSection("writing");
    } else if (e.key === "3") {
      navigateToSection("projects");
    } else if (e.key === "4") {
      navigateToSection("experience");
    }
  });

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  mountStatusBar();
  initReadingProgress();
  loadSubstackArticles(false);
  loadProjects();
})();
