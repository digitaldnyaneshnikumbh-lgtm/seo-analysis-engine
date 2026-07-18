const { crawl } = require('../crawler/crawler');
const { extract } = require('../extraction/extractor');
const { analyze } = require('./aggregator');
const { analyzeContent } = require('./contentIntelligenceEngine');

/**
 * Compares 2+ sites using the exact same real Analysis Engine already used for single-site
 * analysis. Deliberately does NOT estimate traffic, rankings, or market share - those cannot
 * be measured from a public page and would be fabricated data.
 */
async function compareSites(urls) {
  const results = [];
  for (const url of urls) {
    const crawlResult = await crawl(url);
    if (!crawlResult.success || !crawlResult.html) {
      results.push({ url, success: false, error: crawlResult.error || `HTTP ${crawlResult.statusCode}` });
      continue;
    }
    const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
    const analysis = analyze(extracted, crawlResult);
    const content = analyzeContent(extracted);
    results.push({
      url,
      success: true,
      finalUrl: crawlResult.finalUrl,
      coreScore: analysis.coreScore,
      metrics: {
        titleLength: extracted.title.length,
        metaDescriptionLength: extracted.metaDescription.length,
        h1Count: extracted.headings.counts.h1,
        wordCount: extracted.content.wordCount,
        imageAltCoveragePct: extracted.images.total ? Math.round(((extracted.images.total - extracted.images.missingAlt) / extracted.images.total) * 1000) / 10 : null,
        structuredDataTypes: extracted.structuredData.jsonLdTypes,
        readabilityScore: content.readability.score,
        internalLinkCount: extracted.links.internalCount,
        loadTimeMs: crawlResult.loadTimeMs
      },
      failingChecks: analysis.checks.filter(c => c.status !== 'pass').map(c => c.id)
    });
  }

  const successful = results.filter(r => r.success);
  const leaderboard = successful.length > 1 ? buildLeaderboard(successful) : null;

  return { sites: results, leaderboard };
}

/** For each metric, ranks sites best-to-worst. All from real measured values. */
function buildLeaderboard(sites) {
  const metricDirections = {
    coreScore: 'higher',
    'metrics.imageAltCoveragePct': 'higher',
    'metrics.readabilityScore': 'higher',
    'metrics.wordCount': 'higher',
    'metrics.loadTimeMs': 'lower'
  };
  const board = {};
  for (const [path, direction] of Object.entries(metricDirections)) {
    const ranked = [...sites]
      .map(s => ({ url: s.url, value: getPath(s, path) }))
      .filter(r => r.value !== null && r.value !== undefined)
      .sort((a, b) => direction === 'higher' ? b.value - a.value : a.value - b.value);
    board[path.replace('metrics.', '')] = ranked;
  }
  return board;
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o ? o[k] : undefined), obj);
}

module.exports = { compareSites };
