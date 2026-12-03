// @ts-check
/**
 * Submits the blog's indexable URLs to IndexNow (central endpoint fans out to
 * Bing, Yandex, Naver, Seznam, ...). House pattern ported from the root
 * repo's scripts/submit_indexnow.mjs, adapted to read the GENERATED blog
 * sitemap at dist/sitemap.xml (written by scripts/gen-sitemap.ts during the
 * build, one trailing-slash URL for the hub plus one per post).
 *
 * Reads sitemap.xml from disk (NOT over HTTP) so the URL set stays correct
 * automatically as posts are added - no hand-maintained list. URLs whose host
 * is not applicaudia.se are filtered out.
 *
 * CLI:
 *   bun run scripts/submit_indexnow.mjs            # submit (exit 1 on non-2xx)
 *   INDEXNOW_DRY_RUN=1 bun run scripts/submit_indexnow.mjs   # print payload only
 *
 * Env overrides (defaults come from ./indexnow_key.mjs):
 *   INDEXNOW_KEY, INDEXNOW_HOST, INDEXNOW_DRY_RUN
 *
 * @see https://www.indexnow.org/documentation
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INDEXNOW_ENDPOINT,
  INDEXNOW_HOST,
  INDEXNOW_KEY,
  INDEXNOW_KEY_LOCATION,
} from './indexnow_key.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

/**
 * Extract every `<loc>...</loc>` value from an XML string (order preserved).
 * Namespace-agnostic - matches the bare local name.
 * @param {string} xml
 * @returns {string[]}
 */
export function extractLocs(xml) {
  const out = [];
  const re = /<loc>\s*([^<]+?)\s*<\/loc>/g;
  let m;
  while ((m = re.exec(xml)) !== null) out.push(m[1].trim());
  return out;
}

/**
 * True if `url`'s host === `host`. URLs that fail to parse return false.
 * @param {string} url
 * @param {string} host
 * @returns {boolean}
 */
function urlHostIs(url, host) {
  try {
    return new URL(url).host === host;
  } catch {
    return false;
  }
}

async function main() {
  const host = process.env.INDEXNOW_HOST ?? INDEXNOW_HOST;
  const key = process.env.INDEXNOW_KEY ?? INDEXNOW_KEY;
  const keyLocation = process.env.INDEXNOW_KEY_LOCATION ?? INDEXNOW_KEY_LOCATION;
  const dryRun = process.env.INDEXNOW_DRY_RUN === '1';

  const sitemap = readFileSync(resolve(repoRoot, 'dist', 'sitemap.xml'), 'utf8');
  const urls = [...new Set(extractLocs(sitemap))].filter((u) => urlHostIs(u, host));

  if (urls.length === 0) {
    console.error(`No ${host} URLs found in dist/sitemap.xml - refusing to submit an empty list`);
    process.exit(1);
  }

  const payload = { host, key, keyLocation, urlList: urls };
  console.log(`IndexNow: ${urls.length} URL(s) for ${host}`);
  if (dryRun) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });
  // 200 = accepted, 202 = accepted but not all endpoints validated yet.
  if (res.status !== 200 && res.status !== 202) {
    console.error(`IndexNow submission failed: HTTP ${res.status} ${res.statusText}`);
    console.error(await res.text().catch(() => ''));
    process.exit(1);
  }
  console.log(`IndexNow: submitted OK (HTTP ${res.status})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
