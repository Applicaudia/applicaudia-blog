/**
 * Prerenders the hub and every post to static HTML in dist/.
 * Runs after `vite build` (needs dist/index.html as template) inside the &&
 * build chain, before `filter-scheduled post` — so future-dated (staged-out)
 * posts are never prerendered.
 *
 * Each post becomes dist/<slug>/index.html with per-post <title>, canonical,
 * meta description, Open Graph tags and a BlogPosting JSON-LD block. Apache
 * serves those files directly at /blog/<slug>/ via the existing !-f-gated SPA
 * fallback (which also 301s the slash-less variant), so no .htaccess change.
 * The hub keeps its template head (plus OG tags) and gets the rendered post
 * list in the root div. The client bundle hydrates the markup (src/main.tsx).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dir, '..');
const DIST = join(root, 'dist');
const TEMPLATE = join(DIST, 'index.html');
const SITE = 'https://applicaudia.se';
const BLOG_URL = `${SITE}/blog/`;

if (!existsSync(TEMPLATE)) {
  throw new Error('prerender: dist/index.html not found — run `vite build` first');
}

// Normalize a previously prerendered shell so standalone re-runs converge:
// reset the root div to empty and strip injected OG/article meta tags.
let template = readFileSync(TEMPLATE, 'utf-8')
  .replace(/<div id="root">[\s\S]*<\/div>\s*<\/body>/, () => '<div id="root"></div>\n  </body>')
  .replace(/\n *<meta property="(?:og|article):[^>]*>/g, () => '');

if (!template.includes('<div id="root"></div>')) {
  throw new Error('prerender: template is missing <div id="root"></div>');
}
if (!template.includes('<script type="application/ld+json">')) {
  throw new Error('prerender: template is missing the WebSite JSON-LD block');
}

/** Escape a value for interpolation into a double-quoted HTML attribute. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * JSON.stringify with HTML-dangerous chars escaped as JSON \u sequences —
 * valid JSON (unlike HTML entities, which script contents do not decode)
 * and safe against </script> breakouts.
 */
function toJsonLd(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/&/g, '\\u0026')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
}

/** Cap a meta description at 155 chars, trimming back to the last word boundary. */
function capDescription(s: string): string {
  if (s.length <= 155) return s;
  const cut = s.slice(0, 155);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd();
}

/** Meta description fallback: first ~150 chars of content, markdown stripped. */
function fallbackDescription(content: string): string {
  const stripped = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.slice(0, 150).trimEnd();
}

function replaceTitle(html: string, title: string): string {
  return html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`);
}

function replaceCanonical(html: string, url: string): string {
  return html.replace(/(<link rel="canonical" href=")[^"]*(")/, (_m, p1, p2) => `${p1}${url}${p2}`);
}

function replaceDescription(html: string, description: string): string {
  return html.replace(
    /(<meta name="description" content=")[^"]*(")/,
    (_m, p1, p2) => `${p1}${escapeHtml(description)}${p2}`,
  );
}

function replaceJsonLd(html: string, json: string): string {
  return html.replace(
    /(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/,
    (_m, p1, p2) => `${p1}\n    ${json}\n    ${p2}`,
  );
}

function injectOg(html: string, ogTags: string): string {
  return html.replace(/( *)<\/head>/, (_m, indent: string) => `${ogTags}\n${indent}</head>`);
}

function injectRoot(html: string, appHtml: string): string {
  return html.replace('<div id="root"></div>', () => `<div id="root">${appHtml}</div>`);
}

interface PostLike {
  slug: string;
  title: string;
  date: string;
  excerpt: string;
  content: string;
}

const server = await createServer({
  root,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { renderPath, getAllPosts } = (await server.ssrLoadModule('/src/ssr-entry.tsx')) as {
    renderPath: (path: string) => string;
    getAllPosts: () => PostLike[];
  };

  // Hub: keep template title/description/canonical, add OG tags, fill root div.
  // hubDescription comes from the template's HTML-escaped attribute — use it
  // verbatim (escaping again would double-escape & ' " in future copy).
  const hubDescription =
    template.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  const hubHtml = injectOg(
    injectRoot(template, renderPath('/')),
    [
      '    <meta property="og:site_name" content="Applicaudia Blog">',
      '    <meta property="og:type" content="website">',
      `    <meta property="og:url" content="${BLOG_URL}">`,
      '    <meta property="og:title" content="Applicaudia Blog">',
      `    <meta property="og:description" content="${hubDescription}">`,
    ].join('\n'),
  );
  writeFileSync(TEMPLATE, hubHtml);
  console.log('prerender: wrote dist/index.html (hub)');

  let written = 0;
  for (const post of getAllPosts()) {
    if (post.slug.includes('/')) {
      console.warn(`prerender: skipping "${post.slug}" — nested slugs break the dist/<slug>/index.html layout`);
      continue;
    }

    const canonical = `${BLOG_URL}${post.slug}/`;
    const description = capDescription(post.excerpt || fallbackDescription(post.content));
    const withSuffix = `${post.title} | Applicaudia Blog`;
    const title = withSuffix.length <= 65 ? withSuffix : post.title;

    let page = template;
    page = replaceTitle(page, title);
    page = replaceCanonical(page, canonical);
    page = replaceDescription(page, description);
    page = injectOg(
      page,
      [
        '    <meta property="og:type" content="article">',
        `    <meta property="og:title" content="${escapeHtml(post.title)}">`,
        `    <meta property="og:description" content="${escapeHtml(description)}">`,
        `    <meta property="og:url" content="${canonical}">`,
        `    <meta property="article:published_time" content="${post.date}">`,
      ].join('\n'),
    );
    page = replaceJsonLd(
      page,
      toJsonLd({
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post.title,
        description,
        datePublished: post.date,
        url: canonical,
        mainEntityOfPage: canonical,
        author: { '@type': 'Organization', name: 'Applicaudia', url: SITE },
        publisher: { '@type': 'Organization', name: 'Applicaudia', url: SITE },
      }),
    );
    page = injectRoot(page, renderPath(`/${post.slug}`));

    const target = join(DIST, post.slug, 'index.html');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, page);
    console.log(`prerender: wrote dist/${post.slug}/index.html`);
    written += 1;
  }

  // Copy raster images to their source paths: resolvePostImage emits
  // /blog/content/posts/... URLs (same on client and SSR — no hydration
  // mismatch), so those files must exist in dist. Vite build no longer
  // bundles them (src/utils/markdown.ts keeps only the ?post md glob).
  const IMAGE_RE = /\.(png|jpe?g|webp|gif|svg)$/i;
  function copyPostImages(srcDir: string, outDir: string): number {
    let n = 0;
    for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
      const src = join(srcDir, entry.name);
      if (entry.isDirectory()) {
        n += copyPostImages(src, join(outDir, entry.name));
      } else if (IMAGE_RE.test(entry.name)) {
        mkdirSync(outDir, { recursive: true });
        copyFileSync(src, join(outDir, entry.name));
        n += 1;
      }
    }
    return n;
  }
  const copied = copyPostImages(join(root, 'content', 'posts'), join(DIST, 'content', 'posts'));
  console.log(`prerender: copied ${copied} post image file(s) to dist/content/posts/`);

  console.log(`prerender: done — hub + ${written} post page(s)`);
} finally {
  await server.close();
}
