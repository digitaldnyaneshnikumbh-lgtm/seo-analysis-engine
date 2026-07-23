const googleTrends = require('google-trends-api');
const axios = require('axios');

/**
 * Real relative search interest from Google Trends (0-100 scale, relative to the
 * keyword's own peak over the period - NOT an absolute monthly search count).
 * Google Trends does not expose absolute volume; presenting this as anything more
 * precise than "relative interest" would misrepresent the data.
 */
async function getSearchInterest(keyword, months = 3) {
  try {
    const startTime = new Date(Date.now() - months * 30 * 24 * 60 * 60 * 1000);
    const raw = await googleTrends.interestOverTime({ keyword, startTime });
    const parsed = JSON.parse(raw);
    const points = parsed.default.timelineData.map(p => ({
      date: p.formattedTime,
      value: p.value[0]
    }));
    if (!points.length) return { available: false, reason: 'No trend data returned for this keyword.' };

    const avg = Math.round(points.reduce((s, p) => s + p.value, 0) / points.length);
    const firstHalf = points.slice(0, Math.floor(points.length / 2));
    const secondHalf = points.slice(Math.floor(points.length / 2));
    const firstAvg = firstHalf.reduce((s, p) => s + p.value, 0) / (firstHalf.length || 1);
    const secondAvg = secondHalf.reduce((s, p) => s + p.value, 0) / (secondHalf.length || 1);
    const direction = secondAvg > firstAvg * 1.15 ? 'rising' : secondAvg < firstAvg * 0.85 ? 'falling' : 'stable';

    return {
      available: true,
      averageInterest: avg,
      trendDirection: direction,
      periodMonths: months,
      dataPoints: points,
      confidence: 'measured',
      source: 'Google Trends',
      note: 'This is relative search interest (0-100, scaled to this keyword\'s own peak), not an absolute monthly search count. Google Trends does not publish absolute volume.'
    };
  } catch (e) {
    return { available: false, reason: `Google Trends request failed: ${e.message}. This can happen if the hosting server's IP is being rate-limited by Google - it is an unofficial endpoint.` };
  }
}

/** Real related/rising queries from Google Trends - actual queries Google associates with this keyword. */
async function getRelatedQueries(keyword) {
  try {
    const raw = await googleTrends.relatedQueries({ keyword });
    const parsed = JSON.parse(raw);
    const ranked = parsed.default.rankedList || [];
    const top = ranked[0]?.rankedKeyword?.slice(0, 8).map(k => ({ query: k.query, relativeValue: k.value })) || [];
    const rising = ranked[1]?.rankedKeyword?.slice(0, 8).map(k => ({ query: k.query, relativeValue: k.value })) || [];
    return { available: true, top, rising };
  } catch (e) {
    return { available: false, reason: `Related queries request failed: ${e.message}` };
  }
}

/** Real autocomplete suggestions - actual queries Google suggests as you type this keyword. */
async function getAutocompleteSuggestions(keyword) {
  try {
    const res = await axios.get('https://suggestqueries.google.com/complete/search', {
      params: { client: 'firefox', q: keyword },
      timeout: 6000
    });
    const suggestions = res.data[1] || [];
    return { available: true, suggestions, confidence: 'measured', source: 'Google Autocomplete' };
  } catch (e) {
    return { available: false, reason: `Autocomplete request failed: ${e.message}` };
  }
}

async function researchKeyword(keyword) {
  const [interest, related, autocomplete] = await Promise.all([
    getSearchInterest(keyword),
    getRelatedQueries(keyword),
    getAutocompleteSuggestions(keyword)
  ]);
  return {
    keyword,
    searchInterest: interest,
    relatedQueries: related,
    autocomplete,
    disclaimer: 'No absolute search volume is shown here because Google Trends and Autocomplete do not provide it. Absolute volume (e.g. "1,200 searches/month") requires Google Keyword Planner via the Google Ads API.'
  };
}

module.exports = { researchKeyword, getSearchInterest, getRelatedQueries, getAutocompleteSuggestions };
