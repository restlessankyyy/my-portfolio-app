# Writing a blog post

Posts live in this folder as Markdown files. `scripts/build-blog.js` turns them into static pages under `public/blog/`, which are committed and served as-is.

## Add a post

1. Create `content/blog/YYYY-MM-DD-short-slug.md`. The date prefix is dropped from the URL, and the post goes under its section, so a post with `category: aws` becomes `https://blog.ankitraj.cloud/aws/short-slug/`. A slug may not be a section name or one of the root asset paths (`css`, `js`, `img`, `assets`, `tags` and a few more; see `RESERVED_SLUGS` in `scripts/build-blog.js`).
2. Add front matter and write the post:

   ```markdown
   ---
   title: "A clear, specific title"
   date: 2026-12-06
   category: aws
   description: "One or two sentences. Used for the card excerpt, search, RSS and social previews."
   tags: [aws, terraform]
   ---

   Opening paragraph...

   ## First section
   ```

3. Run `npm run blog:build` and commit the Markdown together with the regenerated `public/blog/` files. `npm test` fails if they are out of date.
4. Preview locally with `npm run dev`, then open <http://blog.localhost:3000/> (browsers resolve `*.localhost` to your machine; <http://localhost:3000/blog/> redirects there).

## Front matter

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | Post title. |
| `date` | yes | Publish date, `YYYY-MM-DD`. Posts are sorted newest first. |
| `category` | yes | The post's section, one of `aws`, `azure`, `gcp`, `ai` or `gen` (general tech). Sets the URL (`/<category>/<slug>/`) and lists the post on `/<category>/`. Sections are defined in `CATEGORIES` in `scripts/build-blog.js`. |
| `description` | yes | Card excerpt, meta description and RSS summary. |
| `tags` | no | Lowercase list. Each tag gets a page at `/tags/<tag>/`. |
| `cover` | no | Local image path such as `/img/blog/my-post.png` (put it in `public/img/blog/`). External URLs are rejected because the site's CSP only allows same-origin images. Without a cover, the card shows a gradient tile with the first tag. |
| `cover_alt` | no | Alt text for the cover image. |
| `updated` | no | Date of a significant revision, shown in the byline. |
| `canonical_url` | no | For posts cross-posted from Medium or elsewhere: sets the canonical link and adds an "Originally published at" note. |
| `slug` | no | Overrides the URL slug taken from the filename. |
| `draft` | no | `true` hides the post. Build with `node scripts/build-blog.js --drafts` to preview drafts, but don't commit that output. |

## Writing tips

- Use `##` for sections and `###` for subsections. They build the table of contents, which appears when a post has at least two of them. Don't use `#` in the body: the title is already the page's `h1`.
- Fence code with a language (` ```hcl `, ` ```bash `, ` ```ts `) to get syntax highlighting and a copy button.
- Read time is calculated from the word count.
