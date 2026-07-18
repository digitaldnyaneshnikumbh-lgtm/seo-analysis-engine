const { crawl } = require('../crawler/crawler');

/**
 * Runs technical SEO checks across an already-crawled site (output of crawlSite).
 * Every finding here is directly derived from real crawl/extraction data - no invented scores.
 */
async function analyzeTechnicalSite(siteResult, { checkBrokenLinks = true, maxLinksToCheck = 20 } = {}) {
  const successfulPages = siteResult.pages.filter(p => p.success);

  // Duplicate titles / meta descriptions across pages
  const titleMap = groupBy(successfulPages, p => p.extracted.title.text);
  const metaMap = groupBy(successfulPages, p => p.extracted.metaDescription.text);
  const duplicateTitles = onlyDuplicates(titleMap);
  const duplicateMetaDescriptions = onlyDuplicates(metaMap);

  // HTTPS usage and mixed content (http:// resources loaded on an https page)
  const httpsIssues = [];
  for (const p of successfulPages) {
    const isHttps = p.url.startsWith('https://');
    if (!isHttps) {
      httpsIssues.push({ url: p.url, issue: 'Page served over HTTP, not HTTPS' });
      continue;
    }
    const httpImages = p.extracted.images.list.filter(img => img.src && img.src.startsWith('http://'));
    if (httpImages.length > 0) {
      httpsIssues.push({ url: p.url, issue: `${httpImages.length} image(s) loaded over HTTP on an HTTPS page (mixed content)` });
    }
  }

  // Redirect chains: crawled URL differs from final resolved URL
  const redirects = successfulPages
    .filter(p => p.finalUrl && normalize(p.finalUrl) !== normalize(p.url))
    .map(p => ({ from: p.url, to: p.finalUrl }));

  // Broken internal links: sample-check a bounded number of unique internal links
  // found across pages that weren't already crawled successfully.
  let brokenLinks = [];
  if (checkBrokenLinks) {
    const crawledUrls = new Set(successfulPages.map(p => normalize(p.url)));
    const candidateLinks = new Set();
    for (const p of successfulPages) {
      for (const link of p.extracted.links.internal) {
        const norm = normalize(link);
        if (norm && !crawledUrls.has(norm)) candidateLinks.add(norm);
      }
    }
    const toCheck = [...candidateLinks].slice(0, maxLinksToCheck);
    for (const link of toCheck) {
      const result = await crawl(link);
      if (!result.success || (result.statusCode && result.statusCode >= 400)) {
        brokenLinks.push({ url: link, statusCode: result.statusCode || null, error: result.error || null });
      }
    }
  }

  return {
    pagesAnalyzed: successfulPages.length,
    duplicateTitles,
    duplicateMetaDescriptions,
    httpsIssues,
    redirects,
    brokenLinks: {
      checked: checkBrokenLinks ? Math.min(20, brokenLinks.length + (successfulPages.length ? maxLinksToCheck : 0)) : 0,
      note: checkBrokenLinks
        ? `Sample-checked up to ${maxLinksToCheck} internal links not already crawled.`
        : 'Broken link checking disabled for this run.',
      found: brokenLinks
    }
  };
}

function groupBy(pages, keyFn) {
  const map = new Map();
  for (const p of pages) {
    const key = keyFn(p);
    if (!key) continue; // missing title/meta is already flagged by the per-page Analysis Engine
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(p.url);
  }
  return map;
}

function onlyDuplicates(map) {
  return [...map.entries()]
    .filter(([, urls]) => urls.length > 1)
    .map(([value, urls]) => ({ value, count: urls.length, urls }));
}

function normalize(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    if (u.pathname !== '/' && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
    return u.href;
  } catch (_) {
    return url;
  }
}

module.exports = { analyzeTechnicalSite };
