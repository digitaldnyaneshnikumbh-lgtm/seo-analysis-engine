const { google } = require('googleapis');
const { getAuthedClientForUser } = require('../integrations/googleOAuth');

/**
 * Real traffic-by-channel breakdown (organic, direct, referral, social, paid, etc.)
 * from the user's own Google Analytics 4 property. This is genuine first-party data -
 * only available for properties the connected Google account actually has access to.
 */
async function getAnalyticsTraffic(userId, propertyId, { days = 28 } = {}) {
  const auth = getAuthedClientForUser(userId);
  if (!auth) return { available: false, reason: 'Google Analytics not connected.' };
  if (!propertyId) return { available: false, reason: 'No GA4 property ID provided. Find this in Google Analytics under Admin > Property Settings.' };

  try {
    const analyticsData = google.analyticsdata({ version: 'v1beta', auth });
    const res = await analyticsData.properties.runReport({
      property: `properties/${propertyId}`,
      requestBody: {
        dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'today' }],
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        metrics: [{ name: 'sessions' }, { name: 'activeUsers' }]
      }
    });

    const rows = res.data.rows || [];
    const channels = rows.map(r => ({
      channel: r.dimensionValues[0].value,
      sessions: parseInt(r.metricValues[0].value, 10),
      activeUsers: parseInt(r.metricValues[1].value, 10)
    })).sort((a, b) => b.sessions - a.sessions);

    const totalSessions = channels.reduce((s, c) => s + c.sessions, 0);
    channels.forEach(c => { c.percentOfTotal = totalSessions ? Math.round((c.sessions / totalSessions) * 1000) / 10 : 0; });

    return { available: true, days, totalSessions, channels, confidence: 'measured', source: 'Google Analytics 4 (your property)' };
  } catch (e) {
    return { available: false, reason: `Google Analytics request failed: ${e.message}` };
  }
}

/**
 * Real search performance from Google Search Console - actual clicks, impressions,
 * CTR, and average position for the user's own verified site property.
 */
async function getSearchConsolePerformance(userId, siteUrl, { days = 28 } = {}) {
  const auth = getAuthedClientForUser(userId);
  if (!auth) return { available: false, reason: 'Search Console not connected.' };
  if (!siteUrl) return { available: false, reason: 'No Search Console property URL provided (e.g. https://example.com/ or sc-domain:example.com).' };

  try {
    const webmasters = google.searchconsole({ version: 'v1', auth });
    const end = new Date();
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const fmt = d => d.toISOString().slice(0, 10);

    const [totals, byQuery] = await Promise.all([
      webmasters.searchanalytics.query({ siteUrl, requestBody: { startDate: fmt(start), endDate: fmt(end) } }),
      webmasters.searchanalytics.query({ siteUrl, requestBody: { startDate: fmt(start), endDate: fmt(end), dimensions: ['query'], rowLimit: 15 } })
    ]);

    const t = totals.data.rows?.[0];
    const topQueries = (byQuery.data.rows || []).map(r => ({
      query: r.keys[0], clicks: r.clicks, impressions: r.impressions,
      ctr: Math.round(r.ctr * 1000) / 10, position: Math.round(r.position * 10) / 10
    }));

    return {
      available: true, days,
      totals: t ? { clicks: t.clicks, impressions: t.impressions, ctr: Math.round(t.ctr * 1000) / 10, avgPosition: Math.round(t.position * 10) / 10 } : null,
      topQueries,
      confidence: 'measured', source: 'Google Search Console (your property)'
    };
  } catch (e) {
    return { available: false, reason: `Search Console request failed: ${e.message}` };
  }
}

module.exports = { getAnalyticsTraffic, getSearchConsolePerformance };
