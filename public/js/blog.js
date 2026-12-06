/**
 * Blog page behaviour. Loaded as the first child of <body> so the saved
 * theme is applied before the page paints (helmet's CSP blocks inline
 * scripts, so this has to be an external file). Everything else waits for
 * DOMContentLoaded. Every feature degrades to plain HTML without JS.
 */
(function () {
  "use strict";

  const THEME_KEY = "portfolio-theme"; // shared with the portfolio page
  const NEW_POST_DAYS = 30;

  if (localStorage.getItem(THEME_KEY) === "light") {
    document.body.classList.add("light-mode");
  }

  function setupTheme() {
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    const icon = btn.querySelector("i");
    const sync = () => {
      icon.className = document.body.classList.contains("light-mode")
        ? "fas fa-moon"
        : "fas fa-sun";
    };
    sync();
    btn.addEventListener("click", () => {
      document.body.classList.toggle("light-mode");
      const isLight = document.body.classList.contains("light-mode");
      localStorage.setItem(THEME_KEY, isLight ? "light" : "dark");
      sync();
    });
  }

  function setupMobileNav() {
    const toggle = document.getElementById("nav-toggle");
    const menu = document.getElementById("nav-menu");
    if (!toggle || !menu) return;
    toggle.addEventListener("click", () => {
      const open = menu.classList.toggle("active");
      toggle.classList.toggle("active", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      document.body.classList.toggle("nav-open", open);
    });
    menu.querySelectorAll("a").forEach((a) =>
      a.addEventListener("click", () => {
        menu.classList.remove("active");
        toggle.classList.remove("active");
        toggle.setAttribute("aria-expanded", "false");
        document.body.classList.remove("nav-open");
      }),
    );
  }

  function setupScrollProgress() {
    const bar = document.getElementById("scroll-progress");
    const article = document.querySelector(".post-content");
    if (!bar) return;
    const update = () => {
      let pct;
      if (article) {
        const rect = article.getBoundingClientRect();
        const total = rect.height - window.innerHeight;
        pct = total > 0 ? Math.min(1, Math.max(0, -rect.top / total)) : 1;
      } else {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        pct = max > 0 ? window.scrollY / max : 0;
      }
      bar.style.width = pct * 100 + "%";
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  function setupNewBadges() {
    const now = Date.now();
    document.querySelectorAll(".post-card[data-date]").forEach((card) => {
      const published = Date.parse(card.dataset.date + "T00:00:00Z");
      if (now - published < NEW_POST_DAYS * 864e5) {
        const badge = document.createElement("span");
        badge.className = "post-badge";
        badge.textContent = "New";
        card.querySelector(".post-cover")?.appendChild(badge);
      }
    });
  }

  function setupSearch() {
    const input = document.getElementById("blog-search");
    if (!input) return;
    const cards = [...document.querySelectorAll(".post-card[data-search]")];
    const empty = document.getElementById("blog-no-results");
    input.closest("label").hidden = false;

    const apply = () => {
      const terms = input.value
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      let shown = 0;
      cards.forEach((card) => {
        const match = terms.every((t) => card.dataset.search.includes(t));
        card.hidden = !match;
        if (match) shown++;
      });
      if (empty) empty.hidden = shown > 0 || cards.length === 0;
    };
    input.addEventListener("input", apply);

    document.addEventListener("keydown", (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(
        document.activeElement?.tagName,
      );
      if (e.key === "/" && !typing) {
        e.preventDefault();
        input.focus();
      } else if (e.key === "Escape" && document.activeElement === input) {
        input.value = "";
        apply();
        input.blur();
      }
    });
  }

  async function copyText(text, button, doneLabel) {
    try {
      await navigator.clipboard.writeText(text);
      const original = button.innerHTML;
      button.textContent = doneLabel;
      button.classList.add("copied");
      setTimeout(() => {
        button.innerHTML = original;
        button.classList.remove("copied");
      }, 1600);
    } catch {
      /* clipboard unavailable (e.g. insecure context): leave the button as is */
    }
  }

  function setupCopyButtons() {
    if (!navigator.clipboard) return;
    document.querySelectorAll(".code-block").forEach((block) => {
      const btn = block.querySelector(".copy-btn");
      const code = block.querySelector("code");
      if (!btn || !code) return;
      btn.hidden = false;
      btn.addEventListener("click", () =>
        copyText(code.innerText, btn, "Copied"),
      );
    });
    const link = document.querySelector(".copy-link");
    if (link) {
      link.hidden = false;
      link.addEventListener("click", () =>
        copyText(link.dataset.url, link, "✓"),
      );
    }
  }

  function setupTocHighlight() {
    const links = [...document.querySelectorAll(".post-toc a[href^='#']")];
    if (!links.length || !("IntersectionObserver" in window)) return;
    const byId = new Map(
      links.map((a) => [decodeURIComponent(a.hash.slice(1)), a]),
    );
    const headings = [...byId.keys()]
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    const visible = new Set();

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) =>
          e.isIntersecting ? visible.add(e.target) : visible.delete(e.target),
        );
        // Highlight the first heading on screen, else the last one scrolled past.
        let current = headings.find((h) => visible.has(h));
        if (!current) {
          current = [...headings]
            .reverse()
            .find((h) => h.getBoundingClientRect().top < 0);
        }
        links.forEach((a) => a.classList.remove("active"));
        if (current) byId.get(current.id)?.classList.add("active");
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    headings.forEach((h) => observer.observe(h));

    // On narrow screens the TOC sits above the article: collapse it by default.
    const details = document.querySelector(".post-toc details");
    if (details && window.matchMedia("(max-width: 1099px)").matches)
      details.open = false;
  }

  document.addEventListener("DOMContentLoaded", () => {
    setupTheme();
    setupMobileNav();
    setupScrollProgress();
    setupNewBadges();
    setupSearch();
    setupCopyButtons();
    setupTocHighlight();
  });
})();
