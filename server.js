const express = require('express');
const { crawl } = require('./src/crawler/crawler');
const { extract } = require('./src/extraction/extractor');
const { crawlSite } = require('./src/crawler/siteCrawler');
const { analyze } = require('./src/analysis/aggregator');
const { recommend } = require('./src/recommendation/recommendationEngine');
const { analyzeTechnicalSite } = require('./src/analysis/technicalSeoEngine');
const { analyzeContent, duplicateContentAcrossPages } = require('./src/analysis/contentIntelligenceEngine');
const { compareSites } = require('./src/analysis/competitorEngine');
const { analyzeKeyword, applyUrlCheck } = require('./src/analysis/keywordEngine');
const { analyzeAeo } = require('./src/analysis/aeoEngine');
const { analyzeGeo } = require('./src/analysis/geoEngine');
const { analyzeAiOverview } = require('./src/analysis/aiOverviewEngine');
const { optimizeSite } = require('./src/analysis/optimizationEngine');
const { generatePdfReport } = require('./src/reports/reportGenerator');
const { register, login, requireAuth } = require('./src/auth/auth');

const app = express();
app.use(express.json());
app.use(express.static('public'));

// Pipeline: URL -> Crawler -> Extraction -> Analysis Engine -> Recommendation Engine -> JSON
// Dashboard (Phase 4) will consume this response.
app.post('/analyze', async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Request body must include a "url" string.' });
  }

  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) {
    return res.status(422).json({
      error: 'Crawl failed - could not retrieve page.',
      details: crawlResult
    });
  }

  const extracted = extract(crawlResult.html, crawlResult.finalUrl || crawlResult.url);
  const analysis = analyze(extracted, crawlResult);
  const recommendations = recommend(analysis);

  res.json({
    url: crawlResult.url,
    finalUrl: crawlResult.finalUrl,
    statusCode: crawlResult.statusCode,
    loadTimeMs: crawlResult.loadTimeMs,
    contentType: crawlResult.contentType,
    robots: crawlResult.robots,
    extracted,
    analysis,
    recommendations
  });
});

app.post('/crawl-site', requireAuth, async (req, res) => {
  const { url, maxPages } = req.body;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Request body must include a "url" string.' });
  }

  const site = await crawlSite(url, { maxPages: Number(maxPages) > 0 ? Number(maxPages) : 50 });
  if (!site.success) {
    return res.status(422).json({ error: site.error || 'Site crawl failed.' });
  }

  // Run each successfully-crawled page through the existing Analysis Engine
  const pages = site.pages.map(p => {
    if (!p.success) return p;
    const analysis = analyze(p.extracted, { statusCode: p.statusCode, robots: { allowed: true } });
    return { ...p, analysis, recommendations: recommend(analysis) };
  });

  res.json({
    startUrl: site.startUrl,
    origin: site.origin,
    discovery: site.discovery,
    pageCount: site.pageCount,
    pages
  });
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Technical SEO Engine - site-wide checks (duplicates, broken links, HTTPS/mixed content, redirects)
app.post('/technical-seo', requireAuth, async (req, res) => {
  const { url, maxPages } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const site = await crawlSite(url, { maxPages: Number(maxPages) > 0 ? Number(maxPages) : 20 });
  if (!site.success) return res.status(422).json({ error: site.error || 'Site crawl failed.' });
  const technical = await analyzeTechnicalSite(site);
  res.json({ startUrl: site.startUrl, discovery: site.discovery, technical });
});

// Content Intelligence Engine - readability, keywords, text/HTML ratio, cross-page duplicate content
app.post('/content-intelligence', requireAuth, async (req, res) => {
  const { url, maxPages } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const site = await crawlSite(url, { maxPages: Number(maxPages) > 0 ? Number(maxPages) : 10 });
  if (!site.success) return res.status(422).json({ error: site.error || 'Site crawl failed.' });
  const pages = site.pages.filter(p => p.success).map(p => ({ url: p.url, content: analyzeContent(p.extracted) }));
  const duplicateContent = duplicateContentAcrossPages(site.pages);
  res.json({ startUrl: site.startUrl, pages, duplicateContent });
});

// Competitor Intelligence - real side-by-side comparison, no fabricated traffic/ranking data
app.post('/compare', requireAuth, async (req, res) => {
  const { urls } = req.body;
  if (!Array.isArray(urls) || urls.length < 2) return res.status(400).json({ error: 'Request body must include a "urls" array with at least 2 URLs.' });
  const comparison = await compareSites(urls);
  res.json(comparison);
});

// AEO Engine - Answer Engine Optimization (answer-format structure signals)
app.post('/aeo', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  res.json({ url: crawlResult.url, aeo: analyzeAeo(extracted) });
});

// GEO Engine - Generative Engine Optimization (AI-crawler access + citability)
app.post('/geo', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  const origin = new URL(crawlResult.finalUrl || crawlResult.url).origin;
  res.json({ url: crawlResult.url, geo: await analyzeGeo(extracted, origin) });
});

// AI Overview Engine - schema/freshness/authority readiness signals
app.post('/ai-overview', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  res.json({ url: crawlResult.url, aiOverview: analyzeAiOverview(extracted, crawlResult) });
});

// Keyword Engine - real on-page keyword usage only, no fabricated search volume/difficulty
app.post('/keyword-analysis', requireAuth, async (req, res) => {
  const { url, keyword } = req.body;
  if (!url || !keyword) return res.status(400).json({ error: 'Request body must include "url" and "keyword".' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  const result = applyUrlCheck(analyzeKeyword(extracted, keyword), crawlResult.finalUrl || url, keyword);
  res.json({ url: crawlResult.url, keyword: result });
});

// Reports - real analysis rendered to a downloadable PDF
app.post('/report/pdf', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  const analysis = analyze(extracted, crawlResult);
  const recommendations = recommend(analysis);
  generatePdfReport({ url: crawlResult.finalUrl || url, analysis, recommendations }, res);
});

// Authentication
app.post('/auth/register', async (req, res) => {
  const { email, password } = req.body;
  const result = await register(email, password);
  if (result.error) return res.status(400).json(result);
  res.status(201).json(result);
});
app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const result = await login(email, password);
  if (result.error) return res.status(401).json(result);
  res.json(result);
});

// Optimization Engine - orchestrates every engine into one consolidated action plan
app.post('/optimize', requireAuth, async (req, res) => {
  const { url, maxPages, keyword } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const result = await optimizeSite(url, { maxPages: Number(maxPages) > 0 ? Number(maxPages) : 10, keyword: keyword || null });
  if (!result.success) return res.status(422).json({ error: result.error });
  res.json(result);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SEO Analysis Engine (Phase 1) running on port ${PORT}`));

module.exports = app;
