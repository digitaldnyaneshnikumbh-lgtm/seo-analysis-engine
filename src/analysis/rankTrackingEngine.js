const { google } = require('googleapis');
const { getAuthedClientForUser } = require('../integrations/googleOAuth');

/**
 * Real "striking distance" opportunities: queries where the user's page already gets
 * real impressions from Google but ranks in positions 5-20 - close enough to page 1 that
 * targeted optimization has a realistic chance of improving it. All data is the user's own
 * real Search Console history, not an estimate.
 */
async function getSeoOpportunities(userId, siteUrl, { days = 28, minImpressions = 10 } = {}) {
  const auth = getAuthedClientForUser(userId);
  if (!auth) return { available: false, reason: 'Search Console not connected.' };
  if (!siteUrl) return { available: false, reason: 'No Search Console property URL provided.' };

  try {
    const webmasters = google.searchconsole({ version: 'v1', auth });
    const end = new Date();
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const fmt = d => d.toISOString().slice(0, 10);

    const res = await webmasters.searchanalytics.query({
      siteUrl,
      requestBody: {
        startDate: fmt(start), endDate: fmt(end),
        dimensions: ['query', 'page'],
        rowLimit: 500
      }
    });

    const rows = res.data.rows || [];
    const opportunities = rows
      .filter(r => r.position >= 5 && r.position <= 20 && r.impressions >= minImpressions)
      .map(r => ({
        query: r.keys[0], page: r.keys[1],
        position: Math.round(r.position * 10) / 10,
        impressions: r.impressions, clicks: r.clicks,
        ctr: Math.round(r.ctr * 1000) / 10
      }))
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 30);

    return { available: true, days, opportunities, totalFound: opportunities.length, confidence: 'measured', source: 'Google Search Console (your property)' };
  } catch (e) {
    return { available: false, reason: `Search Console request failed: ${e.message}` };
  }
}

/**
 * Real position history over time for a specific query - actual daily/weekly position,
 * clicks, and impressions from Search Console, not a live SERP check (which would require
 * scraping Google's results and violate their terms of service).
 */
async function getRankHistory(userId, siteUrl, query, { days = 90 } = {}) {
  const auth = getAuthedClientForUser(userId);
  if (!auth) return { available: false, reason: 'Search Console not connected.' };
  if (!siteUrl) return { available: false, reason: 'No Search Console property URL provided.' };
  if (!query) return { available: false, reason: 'No query provided to track.' };

  try {
    const webmasters = google.searchconsole({ version: 'v1', auth });
    const end = new Date();
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const fmt = d => d.toISOString().slice(0, 10);

    const res = await webmasters.searchanalytics.query({
      siteUrl,
      requestBody: {
        startDate: fmt(start), endDate: fmt(end),
        dimensions: ['date'],
        dimensionFilterGroups: [{ filters: [{ dimension: 'query', operator: 'equals', expression: query }] }],
        rowLimit: 1000
      }
    });

    const rows = (res.data.rows || []).sort((a, b) => a.keys[0].localeCompare(b.keys[0]));
    const points = rows.map(r => ({ date: r.keys[0], position: Math.round(r.position * 10) / 10, clicks: r.clicks, impressions: r.impressions }));

    if (!points.length) return { available: false, reason: `No historical data found for "${query}" in this property over the last ${days} days.` };

    const avgPosition = Math.round((points.reduce((s, p) => s + p.position, 0) / points.length) * 10) / 10;
    return { available: true, query, days, points, avgPosition, confidence: 'measured', source: 'Google Search Console (your property, real daily position history)' };
  } catch (e) {
    return { available: false, reason: `Search Console request failed: ${e.message}` };
  }
}

module.exports = { getSeoOpportunities, getRankHistory };
