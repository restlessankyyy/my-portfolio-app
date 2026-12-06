/**
 * Blog tests
 * - the committed public/blog output matches what the generator produces
 * - posts render the features the templates promise
 * - Express serves posts, the feed and a real 404
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { build, renderMarkdown, slugify, stripTags, safeUrl } = require('../scripts/build-blog');
const app = require('../server');

const PUBLIC_BLOG = path.join(__dirname, '..', 'public', 'blog');
const PORT = 3002;

const tests = [];
let passed = 0;
let failed = 0;

function test(name, fn) {
  tests.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

function listFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full, base) : [path.relative(base, full)];
  });
}

function get(urlPath) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: 'localhost', port: PORT, path: urlPath }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      })
      .on('error', reject);
  });
}

const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-test-'));
const { posts } = build({ outDir: tmpOut });

test('committed public/blog is up to date (run `npm run blog:build`)', () => {
  const expected = listFiles(tmpOut).sort();
  const actual = listFiles(PUBLIC_BLOG).sort();
  assert(
    JSON.stringify(expected) === JSON.stringify(actual),
    `file list differs.\n  expected: ${expected.join(', ')}\n  actual:   ${actual.join(', ')}`,
  );
  for (const rel of expected) {
    const a = fs.readFileSync(path.join(tmpOut, rel), 'utf8');
    const b = fs.readFileSync(path.join(PUBLIC_BLOG, rel), 'utf8');
    assert(a === b, `public/blog/${rel} is stale`);
  }
});

test('at least one published post with required metadata', () => {
  assert(posts.length > 0, 'no posts');
  for (const p of posts) {
    assert(p.title && p.description && /^\d{4}-\d{2}-\d{2}$/.test(p.date), `bad metadata in ${p.file}`);
    assert(p.readMinutes >= 1, `bad read time in ${p.file}`);
  }
});

test('posts are sorted newest first', () => {
  for (let i = 1; i < posts.length; i++) {
    assert(posts[i - 1].date >= posts[i].date, 'posts out of order');
  }
});

test('markdown renders heading ids, TOC and highlighted code', () => {
  const { html, toc } = renderMarkdown('## Hello World\n\n### Sub `part`\n\n## Hello World\n\n```js\nconst a = 1;\n```\n');
  assert(html.includes('id="hello-world"') && html.includes('id="hello-world-1"'), 'duplicate headings need unique ids');
  assert(toc.length === 3 && toc[1].depth === 3 && toc[1].text === 'Sub part', 'toc entries');
  assert(html.includes('class="hljs-keyword"'), 'code is not highlighted');
  assert(html.includes('class="copy-btn"'), 'copy button missing');
});

test('TOC labels are not double-escaped', () => {
  const { toc } = renderMarkdown("## What I'm trying & why\n\n## <b>Two</b>\n");
  assert(toc[0].text === "What I'm trying & why", JSON.stringify(toc[0].text));
});

test('external links open in a new tab, internal links do not', () => {
  const { html } = renderMarkdown('[ext](https://aws.amazon.com) [int](/blog/)');
  assert(/href="https:\/\/aws.amazon.com" target="_blank" rel="noopener"/.test(html), 'external link attrs');
  assert(/href="\/blog\/">int/.test(html), 'internal link should be plain');
});

test('stripTags leaves no tag fragments behind (CodeQL js/incomplete-multi-character-sanitization)', () => {
  for (const input of ['<scr<script>ipt>alert(1)</script>', '<<b>img src=x onerror=alert(1)>', 'a < b > c', '<a href="x">ok</a>']) {
    const out = stripTags(input);
    assert(!/[<>]/.test(out), `"${input}" → "${out}"`);
  }
  assert(stripTags('<em>Hello</em> world') === 'Hello world', 'plain text should survive');
});

test('unsafe link and image URLs are neutralised (OWASP A03)', () => {
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' java\tscript:alert(1)', 'data:text/html,<script>', 'vbscript:x']) {
    assert(safeUrl(bad) === '#', `${JSON.stringify(bad)} was allowed`);
  }
  for (const good of ['https://aws.amazon.com', '/blog/', '#intro', './x.png', 'mailto:a@b.c']) {
    assert(safeUrl(good) === good, `${good} was rewritten`);
  }
  assert(safeUrl('mailto:a@b.c', { allowMailto: false }) === '#', 'mailto image src allowed');
  const { html } = renderMarkdown('[x](javascript:alert(1)) ![y](javascript:alert(2))');
  assert(!/javascript:/i.test(html), `javascript: URL rendered: ${html}`);
});

test('slugify', () => {
  assert(slugify('Node.js 22 → 24: Why?') === 'nodejs-22-24-why', slugify('Node.js 22 → 24: Why?'));
});

test('feed lists every post with absolute links', () => {
  const feed = fs.readFileSync(path.join(tmpOut, 'feed.xml'), 'utf8');
  assert(feed.startsWith('<?xml'), 'not XML');
  assert((feed.match(/<item>/g) || []).length === posts.length, 'item count');
  for (const p of posts) assert(feed.includes(`https://ankitraj.cloud/blog/${p.slug}/`), `missing ${p.slug}`);
});

async function serverTests() {
  const server = app.listen(PORT);
  await new Promise((r) => server.once('listening', r));
  try {
    const checks = [
      ['GET /blog/ lists posts', async () => {
        const r = await get('/blog/');
        assert(r.status === 200, `status ${r.status}`);
        for (const p of posts) assert(r.body.includes(`href="/blog/${p.slug}/"`), `missing card for ${p.slug}`);
      }],
      ['GET /blog/<slug>/ renders the post', async () => {
        const r = await get(`/blog/${posts[0].slug}/`);
        assert(r.status === 200, `status ${r.status}`);
        assert(r.body.includes('class="post-content prose"'), 'post body missing');
        assert(r.body.includes('"@type":"BlogPosting"'), 'structured data missing');
        assert(r.body.includes('id="author"'), 'author box missing');
      }],
      ['GET /blog/feed.xml is served as XML', async () => {
        const r = await get('/blog/feed.xml');
        assert(r.status === 200 && /xml/.test(r.headers['content-type']), `${r.status} ${r.headers['content-type']}`);
      }],
      ['unknown /blog/* URL returns 404', async () => {
        const r = await get('/blog/does-not-exist/');
        assert(r.status === 404, `status ${r.status}`);
        assert(r.body.includes('Browse all posts'), 'not the blog 404 page');
      }],
      ['portfolio nav links to the blog', async () => {
        const r = await get('/');
        assert(r.body.includes('href="/blog/"'), 'no Blog link');
      }],
    ];
    for (const [name, fn] of checks) test(name, fn);
    await runAll(tests.slice(-checks.length));
  } finally {
    server.close();
  }
}

async function runAll(list) {
  for (const { name, fn } of list) {
    try {
      await fn();
      console.log(`  ✅ ${name}`);
      passed++;
    } catch (err) {
      console.log(`  ❌ ${name}\n     ${err.message}`);
      failed++;
    }
  }
}

(async () => {
  console.log('\n🧪 Running Blog Tests...\n');
  await runAll([...tests]);
  await serverTests();
  fs.rmSync(tmpOut, { recursive: true, force: true });
  console.log(`\n📊 Blog Results: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
