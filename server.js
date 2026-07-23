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
const { researchKeyword } = require('./src/analysis/keywordResearchEngine');
const { analyzeAuthoritySignals } = require('./src/analysis/authoritySignalsEngine');
const { getCoreWebVitals } = require('./src/analysis/coreWebVitalsEngine');
const { analyzeImages } = require('./src/analysis/imageOptimizationEngine');
const { analyzeAccessibility } = require('./src/analysis/accessibilityEngine');
const { addEntry, getHistory } = require('./src/history/historyStore');
const googleOAuth = require('./src/integrations/googleOAuth');
const { getAnalyticsTraffic, getSearchConsolePerformance } = require('./src/analysis/trafficEngine');
const { getSeoOpportunities, getRankHistory } = require('./src/analysis/rankTrackingEngine');
const { requireAdmin } = require('./src/auth/adminAuth');
const { getAllUsersSafe } = require('./src/auth/userStore');
const { analyzeAeo } = require('./src/analysis/aeoEngine');
const { analyzeGeo } = require('./src/analysis/geoEngine');
const { analyzeAiOverview } = require('./src/analysis/aiOverviewEngine');
const { optimizeSite } = require('./src/analysis/optimizationEngine');
const { generatePdfReport } = require('./src/reports/reportGenerator');
const { register, login, requireAuth, optionalAuth } = require('./src/auth/auth');

const app = express();
app.use(express.json());
app.use(express.static('public'));

// Pipeline: URL -> Crawler -> Extraction -> Analysis Engine -> Recommendation Engine -> JSON
// Dashboard (Phase 4) will consume this response.
app.post('/analyze', optionalAuth, async (req, res) => {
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

  if (req.user) addEntry(req.user.sub, url, analysis.coreScore);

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

// Admin - view registered users. Protected by a separate admin secret, never by user auth.
app.get('/admin/users', requireAdmin, (_req, res) => {
  const users = getAllUsersSafe();
  res.json({ count: users.length, users });
});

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

// Keyword Research - real Google Trends relative interest + real Autocomplete suggestions.
// Deliberately does not show absolute search volume - not available from these sources.
app.post('/keyword-research', requireAuth, async (req, res) => {
  const { keyword } = req.body;
  if (!keyword || typeof keyword !== 'string') return res.status(400).json({ error: 'Request body must include a "keyword" string.' });
  const result = await researchKeyword(keyword);
  res.json(result);
});

// Authority Signals - real, free proxies for site trust/maturity. NOT Domain/Page Authority.
app.post('/authority-signals', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  const result = await analyzeAuthoritySignals(extracted, crawlResult, null);
  res.json({ url: crawlResult.url, authority: result });
});

// Core Web Vitals - real data from Google's public PageSpeed Insights API
app.post('/core-web-vitals', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const result = await getCoreWebVitals(url.match(/^https?:\/\//i) ? url : `https://${url}`);
  res.json({ url, coreWebVitals: result });
});

// Score History - real past scan results for this user + URL
app.get('/score-history', requireAuth, (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'Query string must include "url".' });
  const history = getHistory(req.user.sub, url);
  res.json({ url, history });
});

// Image Optimization - real file sizes, real missing-dimension and outdated-format detection
app.post('/image-optimization', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  const result = await analyzeImages(extracted);
  res.json({ url: crawlResult.url, images: result });
});

// Accessibility - real, measurable checks from HTML structure (no color contrast - see engine note)
app.post('/accessibility', requireAuth, async (req, res) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const crawlResult = await crawl(url);
  if (!crawlResult.success || !crawlResult.html) return res.status(422).json({ error: 'Crawl failed.', details: crawlResult });
  const extracted = extract(crawlResult.html, crawlResult.finalUrl || url);
  const result = analyzeAccessibility(extracted);
  res.json({ url: crawlResult.url, accessibility: result });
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

// Google Analytics + Search Console - each user connects their OWN Google account.
// Uses a real OAuth flow; requires the site owner to configure GOOGLE_CLIENT_ID,
// GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI (see setup docs). Fails clearly,
// not silently, if those aren't set.
app.get('/auth/google/connect', requireAuth, (req, res) => {
  if (!googleOAuth.isConfigured()) {
    return res.status(503).json({ error: 'Google integration is not configured on this server yet. The site owner needs to set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.' });
  }
  res.json({ authUrl: googleOAuth.getAuthUrl(req.user.sub) });
});

app.get('/auth/google/callback', async (req, res) => {
  const { code, state, error } = req.query;
  if (error) return res.status(400).send(`Google sign-in was cancelled or failed: ${error}`);
  if (!code || !state) return res.status(400).send('Missing code or state from Google.');
  try {
    const tokens = await googleOAuth.exchangeCodeForTokens(code);
    googleOAuth.saveTokens(state, tokens);
    res.send('<html><body style="font-family:sans-serif;text-align:center;padding:60px;"><h2>Google account connected.</h2><p>You can close this tab and go back to the dashboard.</p></body></html>');
  } catch (e) {
    res.status(500).send(`Failed to connect Google account: ${e.message}`);
  }
});

app.get('/auth/google/status', requireAuth, (req, res) => {
  res.json({ connected: googleOAuth.isConnected(req.user.sub), configured: googleOAuth.isConfigured() });
});

// Traffic - real data from the user's own connected Google Analytics + Search Console
app.post('/traffic', requireAuth, async (req, res) => {
  const { propertyId, siteUrl } = req.body;
  const [analytics, searchConsole] = await Promise.all([
    getAnalyticsTraffic(req.user.sub, propertyId),
    getSearchConsolePerformance(req.user.sub, siteUrl)
  ]);
  res.json({ analytics, searchConsole });
});

// SEO Opportunities - real "striking distance" queries (position 5-20) from Search Console
app.post('/seo-opportunities', requireAuth, async (req, res) => {
  const { siteUrl } = req.body;
  const result = await getSeoOpportunities(req.user.sub, siteUrl);
  res.json(result);
});

// Rank Tracking - real position history for a specific query, from Search Console
app.post('/rank-tracking', requireAuth, async (req, res) => {
  const { siteUrl, query, days } = req.body;
  const result = await getRankHistory(req.user.sub, siteUrl, query, { days: Number(days) > 0 ? Number(days) : 90 });
  res.json(result);
});

// Optimization Engine - orchestrates every engine into one consolidated action plan
app.post('/optimize', requireAuth, async (req, res) => {
  const { url, maxPages, keyword } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'Request body must include a "url" string.' });
  const result = await optimizeSite(url, { maxPages: Number(maxPages) > 0 ? Number(maxPages) : 10, keyword: keyword || null });
  if (!result.success) return res.status(422).json({ error: result.error });
  if (result.avgCoreScore != null) addEntry(req.user.sub, url, result.avgCoreScore);
  res.json(result);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SEO Analysis Engine (Phase 1) running on port ${PORT}`));

module.exports = app;
