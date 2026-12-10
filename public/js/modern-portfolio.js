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
    this.setupRide();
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
    const tally = (filter) =>
      [...items].filter(
        (item) =>
          filter === "all" || item.dataset.category.split(" ").includes(filter),
      ).length;
    buttons.forEach((btn) => {
      const n = document.createElement("span");
      n.className = "n";
      n.setAttribute("aria-hidden", "true");
      n.textContent = tally(btn.dataset.filter);
      btn.append(n);
    });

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
    for (const btn of document.querySelectorAll("[data-headlights]")) {
      btn.addEventListener("click", () => {
        btn.setAttribute(
          "aria-pressed",
          String(btn.getAttribute("aria-pressed") !== "true"),
        );
        this.honk();
      });
    }
  }

  // A friendly two-note "beep-beep", synthesised so there is no audio file to
  // fetch. Only ever runs from a click, which is when browsers allow sound.
  honk() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const now = performance.now();
    if (now - (this.honkedAt || 0) < 350) return;
    this.honkedAt = now;

    this.audio ||= new Ctx();
    const ctx = this.audio;
    if (ctx.state === "suspended") ctx.resume();

    const out = ctx.createBiquadFilter();
    out.type = "lowpass";
    out.frequency.value = 1800;
    out.connect(ctx.destination);

    const t0 = ctx.currentTime + 0.01;
    [0, 0.16].forEach((at) => {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + at + 0.015);
      gain.gain.setValueAtTime(0.12, t0 + at + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.13);
      gain.connect(out);
      // Two detuned square waves a major third apart: a car horn's chord.
      for (const freq of [415, 523]) {
        const osc = ctx.createOscillator();
        osc.type = "square";
        osc.frequency.value = freq;
        osc.connect(gain);
        osc.start(t0 + at);
        osc.stop(t0 + at + 0.14);
      }
    });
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

  /* ── Hops between ankitraj.cloud, profile. and blog. ──
     The header and eyebrow capsules stay where they are while the words
     inside them change, and the pod drives off one page and onto the next,
     always left to right. */
  setupRide() {
    const ours = (host) =>
      /(^|\.)ankitraj\.cloud$/.test(host) || /(^|\.)localhost$/.test(host);
    this.bar = document.querySelector(".bar");
    this.arrive();
    if (/(^|\.)localhost$/.test(location.hostname)) {
      for (const a of document.querySelectorAll("a[href]")) {
        a.href = this.localise(new URL(a.href, location.href)).href;
      }
    }

    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest("a[href]");
      if (
        !a ||
        (a.target && a.target !== "_self") ||
        a.hasAttribute("download")
      )
        return;
      const url = new URL(a.href, location.href);
      if (!/^https?:$/.test(url.protocol) || url.hash || !ours(url.hostname))
        return;
      // Only pages ride. Files such as the RSS feed or a PDF never run this
      // page's scripts, so they would keep the #ride= hash and get no arrival.
      if (/\.(?!html?$)[a-z0-9]+$/i.test(url.pathname)) return;
      if (url.host === location.host) return;
      if (!this.root.classList.contains("motion")) return;
      // Already on the way: a second click must not cut the ride short.
      e.preventDefault();
      if (!this.leaving) this.depart(url);
    });
    // Coming back through the back/forward cache shows the page as it was left.
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) this.unride();
    });
  }

  // On *.localhost, send the production hosts to their local twins so the
  // hop can be tried before it is deployed.
  localise(url) {
    const local = location.hostname.match(/(^|\.)localhost$/);
    const m = url.hostname.match(/^(www\.|profile\.|blog\.)?ankitraj\.cloud$/);
    if (!local || !m) return url;
    const sub = { "profile.": "profile.", "blog.": "blog." }[m[1]] || "";
    url.protocol = location.protocol;
    url.host = `${sub}localhost${location.port ? `:${location.port}` : ""}`;
    if (!sub && url.pathname === "/") url.pathname = "/landing.html";
    return url;
  }

  // The eyebrow capsule that carries over, if it is on screen.
  anchor() {
    const el = document.querySelector("main .eyebrow");
    return el && this.onScreen(el) ? el : null;
  }

  onScreen(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  }

  // What is on screen around the anchor, top to bottom. The road, the pod and
  // the pod's window have their own choreography.
  around(anchor) {
    const main = document.querySelector("main");
    if (!main) return [];
    const list = [];
    if (anchor) {
      for (let el = anchor; el && el !== main; el = el.parentElement) {
        for (const sib of el.parentElement.children) {
          if (sib !== el) list.push(sib);
        }
      }
    } else {
      list.push(...main.children);
    }
    const footer = document.querySelector(".site-footer");
    if (footer) list.push(footer);
    return list
      .filter(
        (el) =>
          !el.matches(".road, .pod-wrap, .scene-frame") && this.onScreen(el),
      )
      .map((el) => [el, el.getBoundingClientRect().top])
      .sort((a, b) => a[1] - b[1])
      .map(([el]) => el);
  }

  depart(url) {
    this.leaving = true;
    const anchor = this.anchor();
    const n = (v) => Math.max(0, Math.min(9999, Math.round(v)));
    const bw = this.bar ? this.bar.getBoundingClientRect().width : 0;
    const e = anchor?.getBoundingClientRect();
    const len = anchor ? Math.min(999, anchor.textContent.trim().length) : 0;
    const road = document.querySelector("main .road");
    const onRoad = road && this.onScreen(road) ? 1 : 0;
    url.hash = `ride=${n(bw)}.${n(e?.top ?? 0)}.${n(e?.width ?? 0)}.${len}.${onRoad}`;

    this.around(anchor).forEach((el, i) => {
      el.style.setProperty("--ride-d", `${Math.min(i, 6) * 24}ms`);
      el.classList.add("ride-out");
    });
    this.root.classList.add("leaving");
    // The pod is just off screen when the next page takes over, so the last
    // frame here is the first frame there: road, capsules, nothing else.
    this.rideTimer = setTimeout(() => location.assign(url.href), 390);
  }

  unride() {
    clearTimeout(this.rideTimer);
    this.leaving = false;
    this.root.classList.remove("leaving");
    for (const el of document.querySelectorAll(".ride-out")) {
      el.classList.remove("ride-out");
    }
  }

  arrive() {
    if (!this.root.classList.contains("arriving")) return;
    const [top, width, len, onRoad] = (this.root.dataset.ride || "")
      .split(".")
      .map(Number);
    const anchor = this.anchor();
    const carried = anchor && width > 0;
    if (carried) {
      const r = anchor.getBoundingClientRect();
      anchor.style.setProperty("--ride-dy", `${top - r.top}px`);
      anchor.style.setProperty("--ride-ew", `${width}px`);
      anchor.classList.add("ride-eb");
      if (len !== anchor.textContent.trim().length) {
        anchor.classList.add("ride-new");
      }
    }

    const rise = this.around(anchor);
    if (anchor && !carried) rise.unshift(anchor);
    rise.forEach((el, i) => {
      el.animate(
        [
          { opacity: 0, translate: "0 14px" },
          { opacity: 1, translate: "0 0" },
        ],
        {
          duration: 560,
          delay: 110 + Math.min(i, 7) * 50,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "backwards",
        },
      );
    });
    // Arriving off the road on a page without one: the road stays a moment
    // and dissolves, so the scene changes instead of cutting.
    const road = document.querySelector("main .road");
    if (onRoad && !(road && this.onScreen(road))) {
      const ghost = document.createElement("div");
      ghost.className = "road ride-road";
      ghost.setAttribute("aria-hidden", "true");
      ghost.innerHTML =
        '<div class="road-plane"><div class="road-lines"></div></div>';
      // First in the body, so the rising content paints over it.
      document.body.prepend(ghost);
      ghost.addEventListener("animationend", () => ghost.remove());
    }
    this.root.classList.add("ride-go");

    setTimeout(() => {
      this.root.classList.remove("arriving", "ride-go");
      this.root.style.removeProperty("--ride-bw");
      delete this.root.dataset.ride;
      if (anchor) {
        anchor.classList.remove("ride-eb", "ride-new");
        anchor.style.removeProperty("--ride-dy");
        anchor.style.removeProperty("--ride-ew");
      }
    }, 1500);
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
    this.sheets = [...document.querySelectorAll(".sheet")].map((el) => ({
      el,
      r: -1,
    }));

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
    // Measure where the pod parks, not where it is: it may still be driving
    // in after a hop from another page.
    const wrap = this.win.closest(".pod-wrap");
    const t = new DOMMatrix(getComputedStyle(wrap).transform);
    const dx = t.m41 + wrap.offsetWidth / 2;
    const dy = t.m42;
    this.start = {
      top: win.top - dy - pin.top,
      left: win.left - dx - pin.left,
      right: pin.right - (win.right - dx),
      bottom: pin.bottom - (win.bottom - dy),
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
      this.updateSheets();
    }
  }

  // A sheet's rounded top squares off as it reaches the top of the screen,
  // so it docks flush instead of showing the scene behind in its corners.
  updateSheets() {
    if (!this.sheets.length) return;
    const full = parseFloat(getComputedStyle(this.root).fontSize) * 3;
    for (const s of this.sheets) {
      const r = Math.round(clamp(s.el.getBoundingClientRect().top, 0, full));
      if (r === s.r) continue;
      s.r = r;
      if (r >= full) s.el.style.removeProperty("--dock");
      else s.el.style.setProperty("--dock", `${r}px`);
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
    // Driven by scroll positions, not screen size: the drive starts where the
    // footer comes into view and ends at the page's real maximum scroll, so
    // the pod is parked dead centre before the bottom on any screen, zoom or
    // mobile toolbar state. A footer already in view starts parked.
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - vh;
    const start = y + this.footer.getBoundingClientRect().top - vh;
    const span = (max - start) * 0.8;
    const t = span > 1 ? easeInOut(clamp((y - start) / span)) : 1;
    this.parking.style.setProperty(
      "--fx",
      `${((1 - t) * -window.innerWidth * 0.6).toFixed(1)}px`,
    );
  }
}

document.addEventListener("DOMContentLoaded", () => new ModernPortfolio());
