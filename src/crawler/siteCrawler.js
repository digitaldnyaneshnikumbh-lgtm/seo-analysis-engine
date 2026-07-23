const cheerio = require('cheerio');
const axios = require('axios');
const { crawl } = require('./crawler');
const { extract } = require('../extraction/extractor');

const USER_AGENT = 'SEOAnalysisEngine/1.0 (+https://example.com/bot)';
const MAX_SITEMAPS_TO_FOLLOW = 5; // cap nested sitemap-index recursion
const POLITENESS_DELAY_MS = 150;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function normalize(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    if (u.pathname !== '/' && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.href;
  } catch (_) {
    return null;
  }
}

/**
 * Fetches and parses a sitemap (or sitemap index) into a flat list of page URLs.
 * Never throws - returns [] if missing/unreachable/unparseable.
 */
async function fetchSitemapUrls(origin, depth = 0) {
  if (depth > MAX_SITEMAPS_TO_FOLLOW) return [];
  const sitemapUrl = `${origin}/sitemap.xml`;
  try {
    const res = await axios.get(sitemapUrl, { timeout: 5000, headers: { 'User-Agent': USER_AGENT } });
    const $ = cheerio.load(res.data, { xmlMode: true });

    // sitemap index -> recurse into nested sitemaps
    const nestedSitemaps = $('sitemapindex sitemap loc').map((_, el) => $(el).text().trim()).get();
    if (nestedSitemaps.length > 0) {
      let urls = [];
      for (const nested of nestedSitemaps.slice(0, MAX_SITEMAPS_TO_FOLLOW)) {
        urls = urls.concat(await fetchNestedSitemap(nested));
      }
      return urls;
    }

    return $('urlset url loc').map((_, el) => $(el).text().trim()).get();
  } catch (_) {
    return []; // no sitemap, or unreachable - not an error, just no discovery from this source
  }
}

async function fetchNestedSitemap(url) {
  try {
    const res = await axios.get(url, { timeout: 5000, headers: { 'User-Agent': USER_AGENT } });
    const $ = cheerio.load(res.data, { xmlMode: true });
    return $('urlset url loc').map((_, el) => $(el).text().trim()).get();
  } catch (_) {
    return [];
  }
}

/**
 * Crawls a site starting from startUrl, discovering pages via sitemap.xml
 * AND by following same-domain internal links (breadth-first), up to maxPages.
 * Each discovered page is crawled + extracted using the existing single-page modules.
 */
async function crawlSite(startUrl, { maxPages = 50 } = {}) {
  const normalizedStart = normalize(startUrl.match(/^https?:\/\//i) ? startUrl : `https://${startUrl}`);
  if (!normalizedStart) {
    return { success: false, error: 'Invalid start URL', pages: [] };
  }
  const origin = new URL(normalizedStart).origin;

  const visited = new Set();
  const queue = [normalizedStart];
  const pages = [];
  let sitemapUrlCount = 0;

  // Seed queue with sitemap URLs (same-domain only), start URL stays first in line
  const sitemapUrls = (await fetchSitemapUrls(origin))
    .map(normalize)
    .filter(u => u && new URL(u).origin === origin);
  sitemapUrlCount = sitemapUrls.length;
  for (const u of sitemapUrls) {
    if (!queue.includes(u)) queue.push(u);
  }

  while (queue.length > 0 && pages.length < maxPages) {
    const nextUrl = queue.shift();
    if (visited.has(nextUrl)) continue;
    visited.add(nextUrl);

    const crawlResult = await crawl(nextUrl);

    if (!crawlResult.success || !crawlResult.html) {
      pages.push({ url: nextUrl, success: false, error: crawlResult.error || `HTTP ${crawlResult.statusCode}`, statusCode: crawlResult.statusCode || null });
      continue;
    }

    const extracted = extract(crawlResult.html, crawlResult.finalUrl || nextUrl);
    pages.push({
      url: nextUrl,
      finalUrl: crawlResult.finalUrl,
      success: true,
      statusCode: crawlResult.statusCode,
      loadTimeMs: crawlResult.loadTimeMs,
      extracted
    });

    // discover more pages from this page's internal links
    for (const link of extracted.links.internal) {
      const norm = normalize(link);
      if (norm && new URL(norm).origin === origin && !visited.has(norm) && !queue.includes(norm)) {
        queue.push(norm);
      }
    }

    if (queue.length > 0 && pages.length < maxPages) {
      await sleep(POLITENESS_DELAY_MS);
    }
  }

  return {
    success: true,
    startUrl: normalizedStart,
    origin,
    discovery: {
      sitemapFound: sitemapUrlCount > 0,
      urlsFromSitemap: sitemapUrlCount,
      totalDiscovered: visited.size + queue.length,
      maxPages,
      truncated: queue.length > 0
    },
    pageCount: pages.length,
    pages
  };
}

module.exports = { crawlSite, fetchSitemapUrls };
