// Behaviour for the portfolio and landing pages. Everything here is an
// enhancement: without it the pages are a plain, readable stack of scenes.
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
// 0 below `from`, 1 above `to`, linear between.
const ramp = (v, from, to) => clamp((v - from) / (to - from));
const easeInOut = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

class ModernPortfolio {
  constructor() {
    this.root = document.documentElement;
    this.frame = 0;

    this.setupMenu();
    this.setupActiveSection();
    this.setupFilters();
    this.setupHeadlights();
    this.setupContactForm();
    this.setupMotion();
  }

  /* ── Mobile menu ── */
  setupMenu() {
    const btn = document.querySelector("[data-menu-toggle]");
    const sheet = document.getElementById("sheet-menu");
    if (!btn || !sheet) return;

    const set = (open) => {
      document.body.classList.toggle("menu-open", open);
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "Close" : "Menu";
    };

    btn.addEventListener("click", () =>
      set(btn.getAttribute("aria-expanded") !== "true"),
    );
    sheet.addEventListener("click", (e) => {
      if (e.target.closest("a")) set(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || btn.getAttribute("aria-expanded") !== "true")
        return;
      set(false);
      // The focused link is about to be hidden, so hand focus back.
      btn.focus();
    });
    window
      .matchMedia("(min-width: 52.01rem)")
      .addEventListener("change", () => set(false));
  }

  /* ── Mark the nav link for the scene in view ── */
  setupActiveSection() {
    const links = [...document.querySelectorAll('.bar a[href^="#"]')];
    if (!links.length || !("IntersectionObserver" in window)) return;

    const byId = new Map(
      links.map((a) => [a.getAttribute("href").slice(1), a]),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const link = byId.get(entry.target.id);
          if (entry.isIntersecting) {
            links.forEach((a) => a.removeAttribute("aria-current"));
            link?.setAttribute("aria-current", "true");
          } else if (entry.boundingClientRect.top > 0) {
            link?.removeAttribute("aria-current");
          }
        }
      },
      { rootMargin: "-40% 0px -55% 0px" },
    );
    byId.forEach((_, id) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
  }

  /* ── Work filters ── */
  setupFilters() {
    const buttons = document.querySelectorAll("[data-filter]");
    const items = document.querySelectorAll(".row[data-category]");
    if (!buttons.length || !items.length) return;

    const count = document.getElementById("work-count");

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const filter = btn.dataset.filter;
        buttons.forEach((b) =>
          b.setAttribute("aria-pressed", String(b === btn)),
        );

        let shown = 0;
        items.forEach((item) => {
          const match =
            filter === "all" ||
            item.dataset.category.split(" ").includes(filter);
          item.hidden = !match;
          item.classList.remove("is-entering");
          if (match) {
            shown += 1;
            // Force a reflow so the entry animation replays on each change.
            void item.offsetWidth;
            item.classList.add("is-entering");
          }
        });

        if (count) count.textContent = `Showing ${shown} of ${items.length}`;
      });
    });
  }

  /* ── Headlights on the parked pod ── */
  setupHeadlights() {
    const btn = document.querySelector("[data-headlights]");
    if (!btn) return;
    btn.addEventListener("click", () =>
      btn.setAttribute(
        "aria-pressed",
        String(btn.getAttribute("aria-pressed") !== "true"),
      ),
    );
  }

  /* ── Contact form ── */
  setupContactForm() {
    const form = document.getElementById("contact-form");
    if (!form) return;

    const status = document.getElementById("form-status");
    const btn = form.querySelector("button[type=submit]");
    const label = btn.textContent;

    const say = (message, isError = false) => {
      status.textContent = message;
      status.classList.toggle("is-error", isError);
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const data = Object.fromEntries(new FormData(form));
      btn.disabled = true;
      btn.textContent = "Sending…";
      say("");

      try {
        const response = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: data.name,
            email: data.email,
            message: data.message,
          }),
        });
        const body = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(body.error || "The message could not be sent.");
        }
        form.reset();
        say("Thanks, your message is on its way.");
      } catch (error) {
        say(
          `${error.message} You can also write to rajankit749@gmail.com.`,
          true,
        );
      } finally {
        btn.disabled = false;
        btn.textContent = label;
      }
    });
  }

  /* ── Scroll-scrubbed scenes ──
     Four scenes follow the scroll position directly: the hero hand-off, the
     manifesto, the stacked work cards and the route through the career.
     Only transform, opacity and clip-path change, one frame at a time. */
  setupMotion() {
    const q = (s) => document.querySelector(s);
    this.stage = q(".stage");
    this.pin = q(".stage-pin");
    this.copy = q(".hero-copy");
    this.hint = q(".hint");
    this.frameEl = q(".scene-frame");
    this.frameInner = q(".frame-inner");
    this.road = q(".road-lines");
    this.win = q(".pod-window");
    this.cards = [...document.querySelectorAll(".card")];
    this.route = q(".route");
    this.stops = [...document.querySelectorAll(".stop")];
    this.parking = q(".parking .honk");
    this.footer = q(".site-footer");

    const manifesto = q(".manifesto");
    this.words = [];
    if (manifesto) {
      const text = manifesto.textContent.trim().split(/\s+/);
      manifesto.textContent = "";
      text.forEach((word, i) => {
        const span = document.createElement("span");
        span.className = "w";
        span.textContent = word;
        manifesto.append(span, i < text.length - 1 ? " " : "");
        this.words.push(span);
      });
    }
    this.wordsOn = -1;
    this.passed = -1;

    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.tall = window.matchMedia("(min-height: 38rem)");

    const refresh = () => {
      this.root.classList.toggle("motion", !this.calm.matches);
      this.active = !this.calm.matches;
      this.measure();
      this.schedule();
    };
    this.calm.addEventListener("change", refresh);
    this.tall.addEventListener("change", refresh);
    window.addEventListener("resize", () => {
      this.measure();
      this.schedule();
    });
    window.addEventListener("scroll", () => this.schedule(), { passive: true });

    this.active = !this.calm.matches;
    this.measure();
    this.schedule();
    // The web font changes line breaks, so measure again once it is in.
    document.fonts?.ready.then(() => {
      this.measure();
      this.schedule();
    });
  }

  // The pinned hero only applies on screens with room for it.
  get pinned() {
    return this.active && this.tall.matches && this.stage && this.win;
  }

  measure() {
    if (!this.pinned) {
      this.clearHero();
      return;
    }
    // Where the pod's window sits: the light frame grows out of exactly this.
    const pin = this.pin.getBoundingClientRect();
    const win = this.win.getBoundingClientRect();
    this.start = {
      top: win.top - pin.top,
      left: win.left - pin.left,
      right: pin.right - win.right,
      bottom: pin.bottom - win.bottom,
      radius: win.height * 0.43,
    };
    this.period =
      parseFloat(getComputedStyle(this.root).fontSize) * 6; /* 6rem road */

    // Empty space under the centred manifesto, less one section gap.
    const inner = this.frameInner.getBoundingClientRect();
    const gap = clamp(window.innerWidth * 0.07, 56, 88);
    const tail = Math.max(0, pin.bottom - inner.bottom - gap);
    this.root.style.setProperty("--frame-tail", `${Math.round(tail)}px`);
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.update();
    });
  }

  clearHero() {
    this.root.style.removeProperty("--frame-tail");
    for (const el of [this.copy, this.hint, this.frameEl, this.frameInner]) {
      el?.removeAttribute("style");
    }
    this.road?.style.removeProperty("--road-y");
    this.words.forEach((w) => w.classList.add("on"));
    this.wordsOn = this.words.length;
  }

  update() {
    const vh = window.innerHeight;

    if (this.pinned && this.start) {
      const rect = this.stage.getBoundingClientRect();
      const distance = rect.height - vh;
      const p = clamp(-rect.top / distance);

      const out = ramp(p, 0.04, 0.2);
      this.copy.style.opacity = String(1 - out);
      this.copy.style.transform = `translate3d(0, ${(-out * 28).toFixed(1)}px, 0)`;
      this.hint.style.opacity = String(1 - ramp(p, 0, 0.06));
      this.road.style.setProperty(
        "--road-y",
        `${((p * distance * 0.5) % this.period).toFixed(1)}px`,
      );

      const t = easeInOut(ramp(p, 0.16, 0.58));
      const k = 1 - t;
      const s = this.start;
      this.frameEl.style.clipPath =
        `inset(${(s.top * k).toFixed(1)}px ${(s.right * k).toFixed(1)}px ` +
        `${(s.bottom * k).toFixed(1)}px ${(s.left * k).toFixed(1)}px ` +
        `round ${(s.radius * k).toFixed(1)}px)`;
      this.frameInner.style.opacity = String(ramp(p, 0.36, 0.56));

      const on = Math.round(ramp(p, 0.58, 0.9) * this.words.length);
      if (on !== this.wordsOn) {
        this.words.forEach((w, i) => w.classList.toggle("on", i < on));
        this.wordsOn = on;
      }
    }

    if (this.active) {
      this.updateCards();
      this.updateRoute(vh);
      this.updateParking(vh);
    }
  }

  // Each work card sinks a little as the next one covers it.
  updateCards() {
    const gap = 14;
    this.cards.forEach((card, i) => {
      const next = this.cards[i + 1];
      if (!next) return;
      const d =
        next.getBoundingClientRect().top - card.getBoundingClientRect().top;
      const q = clamp(1 - (d - gap) / (card.offsetHeight * 0.85));
      card.style.setProperty("--s", (1 - 0.05 * q).toFixed(4));
      card.style.setProperty("--dim", (0.5 * q).toFixed(3));
    });
  }

  // A pod drives down the route as you read, lighting each stop it passes.
  updateRoute(vh) {
    if (!this.route) return;
    const r = this.route.getBoundingClientRect();
    const y = clamp((vh * 0.55 - r.top) / r.height) * r.height;
    this.route.style.setProperty("--rp", (y / r.height).toFixed(4));
    this.route.style.setProperty(
      "--ry",
      `${clamp(y - 20, 0, r.height - 40).toFixed(1)}px`,
    );

    const passed = this.stops.filter((s) => s.offsetTop + 14 < y).length;
    if (passed !== this.passed) {
      this.stops.forEach((s, i) => s.classList.toggle("is-passed", i < passed));
      this.passed = passed;
    }
  }

  // The footer pod rolls in from the left and parks.
  updateParking(vh) {
    if (!this.parking || !this.footer) return;
    const top = this.footer.getBoundingClientRect().top;
    const t = easeInOut(clamp((vh - top) / (vh * 0.85)));
    this.parking.style.setProperty(
      "--fx",
      `${((1 - t) * -window.innerWidth * 0.6).toFixed(1)}px`,
    );
  }
}

document.addEventListener("DOMContentLoaded", () => new ModernPortfolio());
