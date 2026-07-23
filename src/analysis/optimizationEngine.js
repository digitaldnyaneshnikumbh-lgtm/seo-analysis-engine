const { crawlSite } = require('../crawler/siteCrawler');
const { analyze } = require('./aggregator');
const { recommend } = require('../recommendation/recommendationEngine');
const { analyzeTechnicalSite } = require('./technicalSeoEngine');
const { analyzeContent, duplicateContentAcrossPages } = require('./contentIntelligenceEngine');
const { analyzeAeo } = require('./aeoEngine');
const { analyzeGeo } = require('./geoEngine');
const { analyzeAiOverview } = require('./aiOverviewEngine');
const { analyzeKeyword, applyUrlCheck } = require('./keywordEngine');

/**
 * Runs every engine against a site and merges the results into one consolidated report.
 * Priority tiers (critical/high/medium) are used instead of a single blended numeric score -
 * technical-SEO weights and AI-visibility signals are not measured on a comparable scale,
 * so forcing them into one fake composite number would misrepresent the data.
 */
async function optimizeSite(url, { maxPages = 10, keyword = null } = {}) {
  const site = await crawlSite(url, { maxPages });
  if (!site.success) return { success: false, error: site.error || 'Site crawl failed.' };

  const pages = site.pages.map(p => {
    if (!p.success) return p;
    const analysis = analyze(p.extracted, { statusCode: p.statusCode, robots: { allowed: true } });
    return { ...p, analysis, recommendations: recommend(analysis) };
  });
  const successfulPages = pages.filter(p => p.success);
  const avgCoreScore = successfulPages.length
    ? Math.round((successfulPages.reduce((s, p) => s + p.analysis.coreScore, 0) / successfulPages.length) * 10) / 10
    : null;

  const technical = await analyzeTechnicalSite(site);
  const contentPages = successfulPages.map(p => ({ url: p.url, content: analyzeContent(p.extracted) }));
  const duplicateContent = duplicateContentAcrossPages(site.pages);

  const homepage = successfulPages[0];
  const aeo = homepage ? analyzeAeo(homepage.extracted) : null;
  const geo = homepage ? await analyzeGeo(homepage.extracted, site.origin) : null;
  const aiOverview = homepage ? analyzeAiOverview(homepage.extracted, { finalUrl: homepage.finalUrl || homepage.url }) : null;
  const keywordResult = (keyword && homepage) ? applyUrlCheck(analyzeKeyword(homepage.extracted, keyword), homepage.url, keyword) : null;

  const masterActionList = buildMasterActionList({ successfulPages, technical, duplicateContent, aeo, geo, aiOverview });

  return {
    success: true,
    startUrl: site.startUrl,
    pagesAnalyzed: successfulPages.length,
    avgCoreScore,
    technical,
    content: { pages: contentPages, duplicateContent },
    aeo, geo, aiOverview, keywordResult,
    masterActionList
  };
}

function buildMasterActionList({ successfulPages, technical, duplicateContent, aeo, geo, aiOverview }) {
  const items = [];

  // Critical: broken links, HTTPS issues - these actively break trust or crawlability
  technical.brokenLinks.found.forEach(b => items.push({ tier: 'critical', source: 'Technical SEO', action: `Fix broken internal link: ${b.url} (${b.statusCode || b.error})` }));
  technical.outboundBrokenLinks.found.forEach(b => items.push({ tier: 'high', source: 'Technical SEO', action: `Outbound link is broken: ${b.url} (${b.statusCode || b.error}) - update or remove it` }));
  technical.httpsIssues.forEach(h => items.push({ tier: 'critical', source: 'Technical SEO', action: `${h.issue}: ${h.url}` }));

  // High: duplicate titles/meta across pages, per-page fails with high weight
  technical.duplicateTitles.forEach(d => items.push({ tier: 'high', source: 'Technical SEO', action: `Duplicate title across ${d.count} pages: "${d.value.slice(0, 60)}" - ${d.urls.join(', ')}` }));
  technical.duplicateMetaDescriptions.forEach(d => items.push({ tier: 'high', source: 'Technical SEO', action: `Duplicate meta description across ${d.count} pages: ${d.urls.join(', ')}` }));
  successfulPages.forEach(p => {
    p.recommendations.coreIssues.filter(r => r.severity === 'fail').forEach(r =>
      items.push({ tier: 'high', source: 'Core SEO', action: `${p.url}: ${r.action}` }));
  });

  // Medium: warnings, content duplication, AI-visibility gaps
  successfulPages.forEach(p => {
    p.recommendations.coreIssues.filter(r => r.severity === 'warning').forEach(r =>
      items.push({ tier: 'medium', source: 'Core SEO', action: `${p.url}: ${r.action}` }));
  });
  duplicateContent.forEach(d => items.push({ tier: 'medium', source: 'Content Intelligence', action: `Near-duplicate content (${d.similarity}% similar): ${d.pageA} & ${d.pageB}` }));
  if (aeo && !aeo.faqSchemaPresent) items.push({ tier: 'medium', source: 'AEO', action: 'Add FAQPage schema if the page contains Q&A-style content.' });
  if (geo && geo.llmsTxt && !geo.llmsTxt.present) items.push({ tier: 'medium', source: 'GEO', action: 'Consider adding an llms.txt file to guide AI crawlers.' });
  if (aiOverview && !aiOverview.freshness.modifiedTimePresent) items.push({ tier: 'medium', source: 'AI Overview', action: 'Add article:modified_time meta tag to signal content freshness.' });

  const tierOrder = { critical: 0, high: 1, medium: 2 };
  return items.sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier]);
}

module.exports = { optimizeSite };
