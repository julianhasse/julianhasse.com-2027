(function () {
  "use strict";

  const SUBSTACK_URL = "https://julianhasse.substack.com/";
  const SUBSTACK_FEED = "https://julianhasse.substack.com/feed";
  // Browser fetch() to Substack's RSS XML is usually blocked by CORS.
  // Replace this URL with your own lightweight proxy endpoint if desired.
  const RSS_API_URL =
    "https://api.rss2json.com/v1/api.json?rss_url=" +
    encodeURIComponent(SUBSTACK_FEED);

  const PROJECTS_JSON_URL = "projects.json";
  const CACHE_KEY = "jh_substack_articles_v1";
  const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
  const MAX_ARTICLES = 6;

  // Displayed if the live Substack feed cannot be reached (e.g., offline or blocked).
  const FALLBACK_ARTICLES = [
    {
      title: "The Architecture of AI Inquiry",
      link: "https://julianhasse.substack.com/p/the-architecture-of-ai-inquiry",
      date: "Apr 2026",
      summary: "Examining the post-prompt era and finding the eigenquestion in domain challenges."
    },
    {
      title: "The Compiler of Care: Building the LLM Wiki for Design and Healthcare",
      link: "https://julianhasse.substack.com/p/the-compiler-of-care-building-the",
      date: "Apr 2026",
      summary: "Using Claude and Obsidian as a second brain and queryable clinical agent."
    },
    {
      title: "Vibe Coding My Own DNA",
      link: "https://julianhasse.substack.com/p/vibe-coding-my-own-dna",
      date: "Jan 2026",
      summary: "Exploring personal genomics by interpreting raw DNA data with AI coding tools."
    },
    {
      title: "How to survive the token economy without selling a kidney",
      link: "https://julianhasse.substack.com/p/how-to-survive-the-token-economy",
      date: "Feb 2026",
      summary: "Practical ways to manage API and token usage costs while building with AI."
    },
    {
      title: "The Double-Talk Trick: Repeating Prompts for Better AI",
      link: "https://julianhasse.substack.com/p/the-double-talk-trick-repeating-prompts",
      date: "Jan 2026",
      summary: "Exploring prompt-repetition techniques to improve AI accuracy in high-stakes fields."
    },
    {
      title: "The AI-Driven Transformation of Johnson & Johnson",
      link: "https://julianhasse.substack.com/p/the-ai-driven-transformation-of-johnson",
      date: "",
      summary: "From experimentation to precision across drug discovery, clinical trials, and patient care."
    }
  ];

  // Displayed if projects.json cannot be fetched (e.g., opened via file://).
  const FALLBACK_PROJECTS = [
    {
      title: "AI-Native UI Components",
      meta: "Design Systems · 24 Components",
      summary: "Interactive catalog of 24 AI-native UI primitives—covering agent feedback, human-in-the-loop approvals, streaming chat, and structured data workflows.",
      url: "projects/ai-native-ui-components.html",
      locked: false
    },
    {
      title: "IRS Direct File",
      meta: "U.S. Digital Service · 2022–2024",
      summary: "Product and service design with the U.S. Digital Service to simplify free, direct federal tax filing for the public.",
      url: "projects/irs-direct-file.html",
      locked: false
    },
    {
      title: "Enhanced Reporting",
      meta: "Labcorp · Oct 2020",
      summary: "UX and product design for enhanced clinical reporting workflows at Labcorp.",
      url: "projects/enhanced-reporting.html",
      locked: false
    },
    {
      title: "Verizon Style Guide for Mobile Apps",
      meta: "Verizon · 2018",
      summary: "Audited 500+ brand assets and built Verizon’s Mobile Design System, token architecture, iconography, and UI guidelines.",
      url: "projects/verizon-style-guide.html",
      locked: false
    },
    {
      title: "Vibe Coding My Own DNA",
      meta: "Substack · experiment",
      summary: "Exploring personal genomics by inspecting raw DNA data with AI-assisted coding tools.",
      url: "https://julianhasse.substack.com/p/vibe-coding-my-own-dna",
      locked: false
    }
  ];

  // Theme toggle (light / dark) persisted in localStorage
  const themeBtn = document.getElementById("theme-toggle");
  const root = document.documentElement;
  const savedTheme = localStorage.getItem("jh_theme");

  if (savedTheme === "dark" || savedTheme === "light") {
    root.setAttribute("data-theme", savedTheme);
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const current = root.getAttribute("data-theme");
      const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const isDark = current ? current === "dark" : systemDark;
      const next = isDark ? "light" : "dark";
      root.setAttribute("data-theme", next);
      localStorage.setItem("jh_theme", next);
    });
  }

  // Active navigation link highlighting on scroll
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
          }
        });
      },
      { rootMargin: "-25% 0px -65% 0px", threshold: 0 }
    );
    sections.forEach((section) => observer.observe(section));
  }

  // Safe helpers for rendering feed & JSON data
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

  function renderArticles(articles) {
    const list = document.getElementById("articles-list");
    if (!list) return;
    list.textContent = "";

    articles.slice(0, MAX_ARTICLES).forEach((article) => {
      const li = document.createElement("li");
      li.className = "article-item";

      const link = document.createElement("a");
      link.className = "article-link";
      link.href = safeUrl(article.link, SUBSTACK_URL);
      link.target = "_blank";
      link.rel = "noopener noreferrer";

      const row = document.createElement("div");
      row.className = "row-top";

      const title = document.createElement("span");
      title.className = "item-title";
      title.textContent = article.title;

      const date = document.createElement("span");
      date.className = "item-meta";
      date.textContent = article.date || "Substack ↗";

      row.appendChild(title);
      row.appendChild(date);
      link.appendChild(row);

      if (article.summary) {
        const desc = document.createElement("p");
        desc.className = "item-desc";
        desc.textContent = article.summary;
        link.appendChild(desc);
      }

      li.appendChild(link);
      list.appendChild(li);
    });
  }

  function renderProjects(projects) {
    const list = document.getElementById("projects-list");
    if (!list) return;
    list.textContent = "";

    projects.forEach((project) => {
      const li = document.createElement("li");
      li.className = "project-item";

      const href = safeUrl(project.url, "#projects");
      const isMailto = href.startsWith("mailto:");
      const isExternal = href.startsWith("http://") || href.startsWith("https://");

      const link = document.createElement("a");
      link.className = "project-link";
      link.href = href;
      if (isExternal) {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }

      const row = document.createElement("div");
      row.className = "row-top";

      const titleWrap = document.createElement("span");
      titleWrap.className = "title-wrap";

      const title = document.createElement("span");
      title.className = "item-title";
      title.textContent = project.title;
      titleWrap.appendChild(title);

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
      link.appendChild(row);

      if (project.summary) {
        const desc = document.createElement("p");
        desc.className = "item-desc";
        desc.textContent = project.summary;
        link.appendChild(desc);
      }

      li.appendChild(link);
      list.appendChild(li);
    });
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached || !Array.isArray(cached.articles)) return null;
      if (Date.now() - cached.timestamp > CACHE_TTL_MS) return null;
      return cached.articles;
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

  async function loadSubstackArticles() {
    if (!document.getElementById("articles-list")) return;

    const cached = readCache();
    if (cached && cached.length > 0) {
      renderArticles(cached);
      return;
    }

    try {
      const response = await fetch(RSS_API_URL, { cache: "default" });
      if (!response.ok) throw new Error("Feed request failed");
      const data = await response.json();

      if (data.status !== "ok" || !Array.isArray(data.items) || data.items.length === 0) {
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
    } catch {
      renderArticles(FALLBACK_ARTICLES);
    }
  }

  async function loadProjects() {
    if (!document.getElementById("projects-list")) return;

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

  loadSubstackArticles();
  loadProjects();
})();
