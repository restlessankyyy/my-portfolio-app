#!/usr/bin/env node
/**
 * Static blog generator.
 *
 * Reads Markdown posts with YAML front matter from content/blog/*.md and
 * writes plain HTML into public/blog/, which Express (and the Lambda) serve
 * as static files. Nothing runs at request time.
 *
 *   public/blog/index.html            all posts
 *   public/blog/<category>/index.html posts in a section (aws, azure, gcp, ai, gen)
 *   public/blog/<category>/<slug>/index.html  one post
 *   public/blog/redirects.json        old /<slug>/ URLs -> /<category>/<slug>/
 *   public/blog/tags/<tag>/index.html posts with that tag
 *   public/blog/feed.xml              RSS 2.0 feed
 *   public/blog/404.html              unknown blog URLs
 *
 * The blog is served at the root of https://blog.ankitraj.cloud (server.js maps
 * that host onto public/blog/), so page URLs have no /blog prefix. Shared
 * assets (/css, /js, /img, /assets, /favicon.ico) stay at the site root.
 *
 * The output is committed, and tests/blog.test.js fails if it is stale, so
 * run `npm run blog:build` after editing a post.
 *
 * Usage: node scripts/build-blog.js [--drafts] [--out <dir>]
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { Marked, Renderer } = require('marked');
const hljs = require('highlight.js/lib/common');

// highlight.js ships no HCL grammar; this covers the Terraform we write about.
hljs.registerLanguage('hcl', (h) => {
  const interpolation = { className: 'subst', begin: /\$\{/, end: /\}/, keywords: { literal: 'true false null' } };
  return {
    name: 'HCL',
    aliases: ['terraform', 'tf'],
    keywords: { literal: 'true false null', keyword: 'for in if' },
    contains: [
      h.HASH_COMMENT_MODE,
      h.C_LINE_COMMENT_MODE,
      h.C_BLOCK_COMMENT_MODE,
      { className: 'string', begin: /"/, end: /"/, contains: [h.BACKSLASH_ESCAPE, interpolation] },
      { className: 'string', begin: /<<-?\s*([A-Z]+)\s*$/m, end: /^\s*[A-Z]+\s*$/m },
      h.C_NUMBER_MODE,
      // Block header: resource "type" "name" {
      { className: 'keyword', begin: /^\s*[a-z_]+(?=\s+("|\{))/m },
      // Attribute name before "="
      { className: 'attr', begin: /\b[A-Za-z_][\w-]*(?=\s*=(?!=))/ },
    ],
  };
});

const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

// width/height attributes for a local PNG, so the browser reserves the space
// before the image loads instead of shifting the text below it. Anything else
// (remote URLs, other formats, missing files) gets none.
function imageSizeAttrs(src) {
  if (!/^\/(?!\/)/.test(src)) return '';
  const file = path.resolve(PUBLIC_DIR, `.${src.split(/[?#]/)[0]}`);
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !file.toLowerCase().endsWith('.png')) return '';
  try {
    const header = Buffer.alloc(24);
    const fd = fs.openSync(file, 'r');
    fs.readSync(fd, header, 0, 24, 0);
    fs.closeSync(fd);
    if (header.toString('ascii', 1, 4) !== 'PNG') return '';
    return ` width="${header.readUInt32BE(16)}" height="${header.readUInt32BE(20)}"`;
  } catch {
    return '';
  }
}
const CONTENT_DIR = path.join(ROOT, 'content', 'blog');
const DEFAULT_OUT = path.join(ROOT, 'public', 'blog');
const WORDS_PER_MINUTE = 220;

// First path segments that the blog host serves from the site root, not from
// public/blog/. A post slug may not use one of them. Keep in sync with server.js.
const RESERVED_SLUGS = new Set(['css', 'js', 'img', 'assets', 'tags', 'feed.xml', 'favicon.ico', 'health', 'api', 'mcp']);

// Blog sections. Every post names one in its "category" front matter and is
// published at /<category>/<slug>/. The order here is the order of the
// section bar.
const CATEGORIES = {
  aws: { name: 'AWS', blurb: 'Notes on building and running workloads on Amazon Web Services.' },
  azure: { name: 'Azure', blurb: 'Notes on Microsoft Azure: platform, landing zones and services.' },
  gcp: { name: 'GCP', blurb: 'Notes on Google Cloud Platform.' },
  ai: { name: 'AI', blurb: 'Notes on AI engineering: models, agents and LLM tooling.' },
  gen: { name: 'Gen tech', blurb: 'General tech notes: tools, workflows, careers and everything that is not tied to one cloud.' },
};

const SITE = {
  url: 'https://blog.ankitraj.cloud',
  portfolioUrl: 'https://profile.ankitraj.cloud',
  title: 'Blog — Ankit Raj',
  heading: 'Notes from the <em>cloud</em>',
  description:
    'Hands-on notes on cloud architecture, AWS, Azure, platform engineering and AI, from building and running real systems.',
  twitter: '@ankit_raj24',
  author: {
    name: 'Ankit Raj',
    role: 'Multi-Cloud Solution Architect · Stockholm',
    bio: 'I govern and architect enterprise-ready cloud platforms on AWS, Azure and GCP, and write about what I learn shipping them.',
    image: '/img/ankit.jpg',
    links: [
      { label: 'GitHub', href: 'https://github.com/restlessankyyy' },
      { label: 'LinkedIn', href: 'https://linkedin.com/in/raj-ankit' },
      { label: 'X', href: 'https://twitter.com/ankit_raj24' },
      { label: 'Medium', href: 'https://medium.com/@restlessankyyy' },
    ],
  },
};

// ───────────────────────── helpers ─────────────────────────

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Plain text from an HTML fragment (for slugs, TOC labels and word counts).
// Strip until nothing changes so nested fragments like "<scr<b>ipt" cannot
// reassemble into a tag, then drop any stray angle brackets that remain.
const stripTags = (html) => {
  let text = String(html);
  let previous;
  do {
    previous = text;
    text = text.replace(/<[^<>]*>/g, '');
  } while (text !== previous);
  return text.replace(/[<>]/g, '');
};

// marked emits entity-escaped text; decode it before it is escaped again on
// output, so headings like "What I'm doing" don't render as "I&#39;m".
const decodeEntities = (text) =>
  String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

// URLs from post content: allow http(s), mailto and relative links only, so a
// post can never ship a javascript:, data: or vbscript: URL (OWASP A03).
const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:']);
const safeUrl = (raw, { allowMailto = true } = {}) => {
  // Browsers ignore control characters and whitespace when reading a scheme.
  // eslint-disable-next-line no-control-regex -- matching them is the point
  const href = String(raw ?? '').replace(/[\u0000-\u0020\u007f]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href);
  if (!scheme) return href; // relative: /path, #anchor, ./file
  const protocol = `${scheme[1].toLowerCase()}:`;
  if (protocol === 'mailto:' && !allowMailto) return '#';
  return SAFE_SCHEMES.has(protocol) ? href : '#';
};

const slugify = (s) =>
  stripTags(s)
    .toLowerCase()
    .replace(/&[a-z0-9#]+;/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-');

const toIsoDate = (value, field, file) => {
  const d = value instanceof Date ? value : new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`${file}: "${field}" must be a YYYY-MM-DD date`);
  return d.toISOString().slice(0, 10);
};

const displayDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

const rfc822 = (iso) => new Date(`${iso}T00:00:00Z`).toUTCString();

const postUrl = (post) => `/${post.category}/${post.slug}/`;
const categoryUrl = (cat) => `/${cat}/`;
const tagUrl = (tag) => `/tags/${slugify(tag)}/`;

function parseFrontMatter(raw, file) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new Error(`${file}: missing YAML front matter`);
  return { data: yaml.load(match[1]) || {}, body: match[2] };
}

// ───────────────────────── markdown ─────────────────────────

function renderMarkdown(markdown) {
  const toc = [];
  const usedIds = new Map();
  const uniqueId = (text) => {
    const base = slugify(text) || 'section';
    const n = usedIds.get(base) || 0;
    usedIds.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };

  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const id = uniqueId(inner);
        if (depth === 2 || depth === 3) toc.push({ id, depth, text: decodeEntities(stripTags(inner)) });
        return `<h${depth} id="${id}"><a class="heading-anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${inner}</h${depth}>\n`;
      },
      code({ text, lang }) {
        const language = (lang || '').trim().split(/\s+/)[0];
        const known = language && hljs.getLanguage(language);
        const highlighted = known
          ? hljs.highlight(text, { language, ignoreIllegals: true }).value
          : escapeHtml(text);
        const label = escapeHtml(language || 'text');
        return (
          `<div class="code-block"><div class="code-head"><span>${label}</span>` +
          `<button class="copy-btn" type="button" hidden>Copy</button></div>` +
          `<pre><code class="hljs${known ? ` language-${label}` : ''}">${highlighted}</code></pre></div>\n`
        );
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const url = safeUrl(href);
        const external = /^https?:\/\//i.test(url) && !url.startsWith(SITE.url);
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        const extAttrs = external ? ' target="_blank" rel="noopener"' : '';
        return `<a href="${escapeHtml(url)}"${titleAttr}${extAttrs}>${text}</a>`;
      },
      image({ href, title, text }) {
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        const src = safeUrl(href, { allowMailto: false });
        return `<img src="${escapeHtml(src)}" alt="${escapeHtml(text)}"${titleAttr}${imageSizeAttrs(src)} loading="lazy" decoding="async" />`;
      },
      table(token) {
        // Default table markup, wrapped so wide tables scroll instead of overflowing.
        return `<div class="table-wrap">${Renderer.prototype.table.call(this, token)}</div>\n`;
      },
    },
  });

  return { html: marked.parse(markdown), toc };
}

// ───────────────────────── loading ─────────────────────────

function loadPosts({ includeDrafts, contentDir = CONTENT_DIR }) {
  if (!fs.existsSync(contentDir)) return [];
  const files = fs
    .readdirSync(contentDir)
    .filter((f) => f.endsWith('.md') && f.toLowerCase() !== 'readme.md');

  const posts = files.map((file) => {
    const raw = fs.readFileSync(path.join(contentDir, file), 'utf8');
    const { data, body } = parseFrontMatter(raw, file);

    for (const field of ['title', 'date', 'description', 'category']) {
      if (!data[field]) throw new Error(`${file}: front matter needs "${field}"`);
    }
    const category = String(data.category).toLowerCase();
    if (!Object.hasOwn(CATEGORIES, category)) {
      throw new Error(`${file}: "category" must be one of ${Object.keys(CATEGORIES).join(', ')}`);
    }
    if (data.cover && !/^\/(?!\/)/.test(String(data.cover))) {
      // helmet's default CSP only allows same-origin images.
      throw new Error(`${file}: "cover" must be a local path such as /img/blog/cover.png`);
    }

    if (data.canonical_url) {
      let protocol;
      try {
        protocol = new URL(data.canonical_url).protocol;
      } catch {
        protocol = null;
      }
      if (protocol !== 'https:' && protocol !== 'http:') {
        throw new Error(`${file}: "canonical_url" must be an http(s) URL`);
      }
    }

    const slug = data.slug ? slugify(data.slug) : slugify(file.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, ''));
    const { html, toc } = renderMarkdown(body);
    const words = stripTags(html).split(/\s+/).filter(Boolean).length;

    return {
      file,
      slug,
      category,
      title: String(data.title),
      description: String(data.description),
      date: toIsoDate(data.date, 'date', file),
      updated: data.updated ? toIsoDate(data.updated, 'updated', file) : null,
      tags: (data.tags || []).map((t) => String(t).toLowerCase()),
      cover: data.cover || null,
      coverAlt: data.cover_alt || '',
      canonical: data.canonical_url || null,
      draft: Boolean(data.draft),
      readMinutes: Math.max(1, Math.ceil(words / WORDS_PER_MINUTE)),
      html,
      toc,
    };
  });

  const slugs = new Set();
  for (const p of posts) {
    if (slugs.has(p.slug)) throw new Error(`Duplicate post slug "${p.slug}" (${p.file})`);
    if (RESERVED_SLUGS.has(p.slug) || Object.hasOwn(CATEGORIES, p.slug)) throw new Error(`Post slug "${p.slug}" is reserved (${p.file}); set another "slug" in the front matter`);
    slugs.add(p.slug);
  }

  return posts
    .filter((p) => includeDrafts || !p.draft)
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

// ───────────────────────── templates ─────────────────────────

function layout({ title, description, canonical, ogType = 'website', ogImage, main, jsonLd }) {
  const image = `${SITE.url}${ogImage || SITE.author.image}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <script src="/js/theme.js"></script>
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="author" content="${escapeHtml(SITE.author.name)}" />
    <meta name="theme-color" content="#0d100f" />
    <meta name="color-scheme" content="dark" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE.title)}" href="/feed.xml" />
    <link rel="icon" href="/favicon.ico" />

    <meta property="og:type" content="${ogType}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:image" content="${escapeHtml(image)}" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:creator" content="${SITE.twitter}" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(image)}" />

    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600&display=swap" rel="stylesheet" />
    <!-- optional: the mono face must not swap in after layout and rewrap the labels -->
    <link href="https://fonts.googleapis.com/css2?family=Azeret+Mono:wght@400;500&display=optional" rel="stylesheet" />
    <link rel="stylesheet" href="/css/zoox.css" />
    <link rel="stylesheet" href="/css/blog.css" />
${jsonLd ? `    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n` : ''}  </head>
  <body class="blog-page">
    <svg width="0" height="0" style="position: absolute" aria-hidden="true" focusable="false">
      <symbol id="pod-art" viewBox="0 0 640 250">
        <ellipse cx="320" cy="234" rx="262" ry="11" fill="#000" opacity="0.55" />
        <rect x="36" y="52" width="568" height="154" rx="77" fill="#1b2220" stroke="#f2f5f3" stroke-opacity="0.2" stroke-width="2" />
        <rect x="92" y="72" width="456" height="88" rx="44" fill="#080b0a" stroke="#f2f5f3" stroke-opacity="0.1" stroke-width="2" />
        <path d="M206 74v84M434 74v84" stroke="#f2f5f3" stroke-opacity="0.14" stroke-width="2" />
        <rect x="84" y="38" width="52" height="20" rx="10" fill="#27302d" />
        <rect x="504" y="38" width="52" height="20" rx="10" fill="#27302d" />
        <rect x="290" y="40" width="60" height="16" rx="8" fill="#27302d" />
        <circle cx="152" cy="206" r="32" fill="#0a0d0c" stroke="#f2f5f3" stroke-opacity="0.22" stroke-width="3" />
        <circle cx="152" cy="206" r="11" fill="#27302d" />
        <circle cx="488" cy="206" r="32" fill="#0a0d0c" stroke="#f2f5f3" stroke-opacity="0.22" stroke-width="3" />
        <circle cx="488" cy="206" r="11" fill="#27302d" />
      </symbol>
      <symbol id="pod-lights" viewBox="0 0 640 250">
        <rect x="48" y="116" width="12" height="40" rx="6" fill="#5df2c6" />
        <rect x="580" y="116" width="12" height="40" rx="6" fill="#5df2c6" />
      </symbol>
    </svg>

    <a class="skip-link" href="#main">Skip to content</a>
    <div class="scroll-progress" id="scroll-progress"></div>

    <header class="bar">
      <a class="home" href="https://ankitraj.cloud" aria-label="Ankit Raj, home">
        <svg viewBox="0 0 36 18" aria-hidden="true"><rect x="1" y="2" width="34" height="12" rx="6" fill="currentColor" /><circle cx="10" cy="16" r="2" fill="currentColor" /><circle cx="26" cy="16" r="2" fill="currentColor" /><rect x="4" y="6" width="2" height="4" rx="1" fill="#5df2c6" /><rect x="30" y="6" width="2" height="4" rx="1" fill="#5df2c6" /></svg>
        <strong>Ankit Raj</strong>
      </a>
      <a class="link" href="${SITE.portfolioUrl}">Portfolio</a>
      <a class="link" href="${SITE.portfolioUrl}/#projects">Work</a>
      <a class="link" href="/" aria-current="true">Blog</a>
      <a class="link" href="/feed.xml">RSS</a>
      <a class="cta link" href="${SITE.portfolioUrl}/#contact">Contact</a>
      <button class="menu-btn" type="button" data-menu-toggle aria-controls="sheet-menu" aria-expanded="false">Menu</button>
    </header>

    <nav class="sheet-menu" id="sheet-menu" aria-label="Menu">
      <a href="${SITE.portfolioUrl}">Portfolio</a>
      <a href="${SITE.portfolioUrl}/#projects">Work</a>
      <a href="/">Blog</a>
      <a href="/feed.xml">RSS</a>
      <a href="${SITE.portfolioUrl}/#contact">Contact</a>
    </nav>

    <main id="main" class="blog-main">
${main}
    </main>

    <footer class="site-footer on-dark">
      <div class="parking">
        <button class="honk" type="button" data-headlights aria-pressed="true" aria-label="Headlights">
          <svg class="pod" viewBox="0 0 640 250" aria-hidden="true">
            <use href="#pod-art" />
            <use class="glow lights" href="#pod-lights" />
          </svg>
        </button>
      </div>
      <p class="wordmark" aria-hidden="true">Ankit Raj</p>
      <nav class="footer-links" aria-label="Elsewhere">
${SITE.author.links.map((l) => `        <a href="${l.href}" target="_blank" rel="noopener">${l.label}</a>`).join('\n')}
        <a href="${SITE.portfolioUrl}">Portfolio</a>
        <a href="/feed.xml">RSS</a>
      </nav>
      <p class="mono legal">Stockholm, Sweden · © 2027 Ankit Raj</p>
    </footer>

    <script src="/js/modern-portfolio.js"></script>
    <script src="/js/blog.js"></script>
  </body>
</html>
`;
}

function tagPills(tags, { links = true } = {}) {
  if (!tags.length) return '';
  const items = tags
    .map((t) => (links ? `<a href="${tagUrl(t)}">${escapeHtml(t)}</a>` : `<span>${escapeHtml(t)}</span>`))
    .join('');
  return `<div class="tags">${items}</div>`;
}

function cover(post, cls) {
  if (post.cover) {
    return `<div class="${cls}"><img src="${escapeHtml(post.cover)}" alt="${escapeHtml(post.coverAlt)}"${imageSizeAttrs(post.cover)} loading="lazy" decoding="async" /></div>`;
  }
  // No image: a generated gradient tile labelled with the first tag.
  const label = post.tags[0] || 'notes';
  return `<div class="${cls} placeholder" aria-hidden="true"><span>${escapeHtml(label)}</span></div>`;
}

function postCard(post, { featured = false, headingLevel = 2 } = {}) {
  const h = `h${headingLevel}`;
  const search = [post.title, post.description, ...post.tags].join(' ').toLowerCase();
  return `<article class="post-card${featured ? ' featured' : ''}" data-date="${post.date}" data-search="${escapeHtml(search)}">
  <a class="post-card-link" href="${postUrl(post)}">
    ${cover(post, 'post-cover')}
    <div class="post-card-body">
      <div class="post-meta"><span class="post-category">${CATEGORIES[post.category].name}</span><span aria-hidden="true">·</span><time datetime="${post.date}">${displayDate(post.date)}</time><span aria-hidden="true">·</span><span>${post.readMinutes} min read</span></div>
      <${h} class="post-card-title">${escapeHtml(post.title)}</${h}>
      <p class="post-card-excerpt">${escapeHtml(post.description)}</p>
      ${tagPills(post.tags, { links: false })}
    </div>
  </a>
</article>`;
}

function sectionNav(posts, activeCategory) {
  const chip = (href, label, count, active) =>
    `<a class="chip chip-link${active ? ' active' : ''}" href="${href}"${active ? ' aria-current="page"' : ''}>${escapeHtml(label)}<span>${count}</span></a>`;
  const count = (cat) => posts.filter((p) => p.category === cat).length;
  return `<nav class="tag-filter section-nav" aria-label="Blog sections">
        ${chip('/', 'All', posts.length, !activeCategory)}
        ${Object.entries(CATEGORIES).map(([id, c]) => chip(categoryUrl(id), c.name, count(id), id === activeCategory)).join('\n        ')}
      </nav>`;
}

function tagFilter(posts, activeTag) {
  const counts = new Map();
  posts.forEach((p) => p.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const tags = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const chip = (href, label, count, active) =>
    `<a class="chip chip-link${active ? ' active' : ''}" href="${href}"${active ? ' aria-current="page"' : ''}>${escapeHtml(label)}<span>${count}</span></a>`;
  return `<nav class="tag-filter" aria-label="Filter posts by tag">
        ${tags.map(([t, n]) => chip(tagUrl(t), t, n, t === activeTag)).join('\n        ')}
      </nav>`;
}

function listingPage(allPosts, { tag = null, category = null } = {}) {
  const section = category ? CATEGORIES[category] : null;
  const posts = allPosts.filter((p) => (!tag || p.tags.includes(tag)) && (!category || p.category === category));
  const [first, ...rest] = posts;
  const featured = !tag && first;
  const gridPosts = featured ? rest : posts;
  const canonical = `${SITE.url}${tag ? tagUrl(tag) : category ? categoryUrl(category) : '/'}`;
  const label = tag ? `Tag · ${escapeHtml(tag)}` : section ? section.name : 'Blog';
  const heading = tag ? `Posts tagged <em>${escapeHtml(tag)}</em>` : section ? `Notes on <em>${section.name}</em>` : SITE.heading;
  const intro = section ? section.blurb : SITE.description;

  const main = `      <header class="blog-head on-dark">
        <div class="wrap">
          <p class="mono eyebrow">${label}</p>
          <h1>${heading}</h1>
          <p class="blog-intro">${escapeHtml(intro)}</p>
          ${sectionNav(allPosts, category)}
          <div class="blog-toolbar">
            <label class="blog-search" hidden>
              <input type="search" id="blog-search" placeholder="Search posts" aria-label="Search posts" autocomplete="off" />
              <kbd>/</kbd>
            </label>
            ${tagFilter(category ? posts : allPosts, tag)}
          </div>
        </div>
      </header>

      <section class="blog-list on-dark" aria-label="Posts">
        <div class="wrap">
${posts.length ? '' : '        <p class="blog-empty">No posts yet. Check back soon.</p>\n'}${featured ? `        ${postCard(first, { featured: true })}\n` : ''}${gridPosts.length ? `        <div class="post-grid">\n${gridPosts.map((p) => postCard(p)).join('\n')}\n        </div>\n` : ''}        <p class="blog-empty" id="blog-no-results" hidden>No posts match your search.</p>
        </div>
      </section>`;

  return layout({
    title: tag ? `Posts tagged “${tag}” — ${SITE.title}` : section ? `${section.name} — ${SITE.title}` : SITE.title,
    description: intro,
    canonical,
    main,
    jsonLd: tag || category
      ? null
      : {
          '@context': 'https://schema.org',
          '@type': 'Blog',
          name: SITE.title,
          url: canonical,
          author: { '@type': 'Person', name: SITE.author.name, url: SITE.portfolioUrl },
        },
  });
}

function relatedPosts(post, posts) {
  return posts
    .filter((p) => p !== post)
    .map((p) => ({ p, score: p.tags.filter((t) => post.tags.includes(t)).length }))
    .sort((a, b) => b.score - a.score || b.p.date.localeCompare(a.p.date))
    .slice(0, 3)
    .map(({ p }) => p);
}

function postPage(post, posts) {
  const index = posts.indexOf(post);
  const newer = posts[index - 1];
  const older = posts[index + 1];
  const url = `${SITE.url}${postUrl(post)}`;
  const enc = encodeURIComponent;
  const related = relatedPosts(post, posts);

  const toc =
    post.toc.length >= 2
      ? `<aside class="post-toc" aria-label="Table of contents">
          <details open>
            <summary>In this article <span>${post.toc.filter((t) => t.depth === 2).length || post.toc.length} sections</span></summary>
            <ol>
${post.toc.map((t) => `              <li class="toc-h${t.depth}"><a href="#${t.id}">${escapeHtml(t.text)}</a></li>`).join('\n')}
            </ol>
          </details>
        </aside>`
      : '';

  const share = [
    ['X', `https://twitter.com/intent/tweet?text=${enc(post.title)}&url=${enc(url)}&via=${SITE.twitter.slice(1)}`],
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`],
    ['Bluesky', `https://bsky.app/intent/compose?text=${enc(`${post.title} ${url}`)}`],
  ]
    .map(([label, href]) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener" aria-label="Share on ${label}">${label}</a>`)
    .join('');

  const pager = (p, dir) =>
    p
      ? `<a class="pager-link ${dir}" href="${postUrl(p)}"><span>${dir === 'prev' ? '← Newer' : 'Older →'}</span>${escapeHtml(p.title)}</a>`
      : '<span></span>';

  const main = `      <header class="post-head on-dark">
        <div class="wrap">
          <a class="post-back" href="${categoryUrl(post.category)}">← ${CATEGORIES[post.category].name}</a>
          ${tagPills(post.tags)}
          <h1 class="post-title">${escapeHtml(post.title)}</h1>
          <p class="post-lede">${escapeHtml(post.description)}</p>
          <div class="post-byline">
            <img src="${SITE.author.image}" alt="" width="40" height="40" />
            <div>
              <a href="#author">${escapeHtml(SITE.author.name)}</a>
              <div class="post-meta"><time datetime="${post.date}">${displayDate(post.date)}</time><span aria-hidden="true">·</span><span>${post.readMinutes} min read</span>${post.updated ? `<span aria-hidden="true">·</span><span>Updated <time datetime="${post.updated}">${displayDate(post.updated)}</time></span>` : ''}</div>
            </div>
          </div>
        </div>
      </header>

      <article class="read on-light">
        <div class="wrap">
${post.cover ? `        ${cover(post, 'post-hero')}\n` : ''}
        <div class="post-layout${toc ? '' : ' no-toc'}">
        ${toc}
          <div class="post-content prose">
${post.html}
          </div>
        </div>

        <footer class="post-footer">
${post.canonical ? `          <p class="post-canonical">Originally published at <a href="${escapeHtml(post.canonical)}" target="_blank" rel="noopener">${escapeHtml(new URL(post.canonical).hostname)}</a>.</p>\n` : ''}          <div class="post-share">
            <span>Share this post</span>
            <div class="share-links">${share}<button class="copy-link" type="button" data-url="${escapeHtml(url)}" hidden>Copy link</button></div>
          </div>

          <section class="author-box" id="author" aria-label="About the author">
            <img src="${SITE.author.image}" alt="${escapeHtml(SITE.author.name)}" width="72" height="72" loading="lazy" />
            <div>
              <p class="author-label">Written by</p>
              <p class="author-name">${escapeHtml(SITE.author.name)}</p>
              <p class="author-role">${escapeHtml(SITE.author.role)}</p>
              <p class="author-bio">${escapeHtml(SITE.author.bio)}</p>
              <div class="author-links">
                ${SITE.author.links.map((l) => `<a href="${l.href}" target="_blank" rel="noopener">${l.label}</a>`).join('')}
                <a href="/feed.xml">RSS</a>
              </div>
            </div>
          </section>

          <nav class="post-pager" aria-label="More posts">${pager(newer, 'prev')}${pager(older, 'next')}</nav>
        </footer>
        </div>
      </article>
${
  related.length
    ? `
      <section class="related on-dark" aria-labelledby="related-heading">
        <div class="wrap">
        <h2 id="related-heading" class="related-heading">Related posts</h2>
        <div class="post-grid">
${related.map((p) => postCard(p, { headingLevel: 3 })).join('\n')}
        </div>
        </div>
      </section>`
    : ''
}`;

  return layout({
    title: `${post.title} — ${SITE.author.name}`,
    description: post.description,
    canonical: post.canonical || url,
    ogType: 'article',
    ogImage: post.cover,
    main,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.description,
      datePublished: post.date,
      dateModified: post.updated || post.date,
      keywords: post.tags.join(', '),
      articleSection: CATEGORIES[post.category].name,
      url,
      mainEntityOfPage: url,
      image: `${SITE.url}${post.cover || SITE.author.image}`,
      author: { '@type': 'Person', name: SITE.author.name, url: SITE.portfolioUrl },
    },
  });
}

function notFoundPage(posts) {
  const main = `      <section class="blog-404 on-dark">
        <div class="wrap">
        <p class="mono eyebrow">404</p>
        <h1>That post <em>isn’t here</em></h1>
        <p class="blog-intro">It may have moved or never existed. Here’s what’s new instead.</p>
        <a class="btn btn-solid" href="/">Browse all posts</a>
${posts.length ? `        <div class="post-grid">\n${posts.slice(0, 3).map((p) => postCard(p)).join('\n')}\n        </div>\n` : ''}        </div>
      </section>`;
  return layout({ title: `Not found — ${SITE.title}`, description: SITE.description, canonical: `${SITE.url}/`, main });
}

function feed(posts) {
  const cdata = (s) => `<![CDATA[${String(s).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
  const items = posts
    .map(
      (p) => `    <item>
      <title>${escapeHtml(p.title)}</title>
      <link>${SITE.url}${postUrl(p)}</link>
      <guid isPermaLink="true">${SITE.url}${postUrl(p)}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <description>${escapeHtml(p.description)}</description>
      <category>${CATEGORIES[p.category].name}</category>
${p.tags.map((t) => `      <category>${escapeHtml(t)}</category>`).join('\n')}
      <content:encoded>${cdata(p.html)}</content:encoded>
    </item>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeHtml(SITE.title)}</title>
    <link>${SITE.url}/</link>
    <description>${escapeHtml(SITE.description)}</description>
    <language>en</language>
    <atom:link href="${SITE.url}/feed.xml" rel="self" type="application/rss+xml" />
${posts.length ? `    <lastBuildDate>${rfc822(posts[0].updated || posts[0].date)}</lastBuildDate>\n` : ''}${items}
  </channel>
</rss>
`;
}

// ───────────────────────── build ─────────────────────────

function build({ outDir = DEFAULT_OUT, includeDrafts = false, contentDir = CONTENT_DIR } = {}) {
  const posts = loadPosts({ includeDrafts, contentDir });
  const files = new Map();

  files.set('index.html', listingPage(posts));
  files.set('404.html', notFoundPage(posts));
  files.set('feed.xml', feed(posts));
  for (const post of posts) files.set(`${post.category}/${post.slug}/index.html`, postPage(post, posts));
  for (const category of Object.keys(CATEGORIES)) files.set(`${category}/index.html`, listingPage(posts, { category }));
  // server.js 301s the pre-section URLs (/<slug>/) to /<category>/<slug>/.
  const redirects = Object.fromEntries(posts.map((p) => [`/${p.slug}/`, postUrl(p)]));
  files.set('redirects.json', JSON.stringify(redirects, null, 2) + '\n');
  const tags = [...new Set(posts.flatMap((p) => p.tags))];
  for (const tag of tags) files.set(`tags/${slugify(tag)}/index.html`, listingPage(posts, { tag }));

  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [rel, content] of files) {
    const dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }
  return { posts, files: [...files.keys()] };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const outDir = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : DEFAULT_OUT;
  const { posts, files } = build({ outDir, includeDrafts: args.includes('--drafts') });
  console.log(`📝 Built ${posts.length} post(s), ${files.length} file(s) → ${path.relative(ROOT, outDir) || outDir}`);
}

module.exports = { build, renderMarkdown, slugify, stripTags, safeUrl, imageSizeAttrs, SITE, CATEGORIES };
