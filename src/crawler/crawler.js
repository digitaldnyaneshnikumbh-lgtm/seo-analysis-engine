const axios = require('axios');
const robotsParser = require('robots-parser');

const USER_AGENT = 'SEOAnalysisEngine/1.0 (+https://example.com/bot)';
const TIMEOUT_MS = 10000;

/**
 * Fetches robots.txt for a given origin and checks if the target URL is allowed.
 * Never throws - if robots.txt is missing/unreachable, crawling is treated as allowed.
 */
async function checkRobotsPermission(targetUrl) {
  const origin = new URL(targetUrl).origin;
  const robotsUrl = `${origin}/robots.txt`;
  try {
    const res = await axios.get(robotsUrl, { timeout: 5000, headers: { 'User-Agent': USER_AGENT } });
    const robots = robotsParser(robotsUrl, res.data);
    return {
      checked: true,
      allowed: robots.isAllowed(targetUrl, USER_AGENT) !== false,
      robotsUrl
    };
  } catch (err) {
    return { checked: false, allowed: true, robotsUrl, note: 'robots.txt unreachable, assuming allowed' };
  }
}

/**
 * Crawls a single URL and returns raw HTML plus response metadata.
 * All fields are directly observed - no inferred/estimated values here.
 */
async function crawl(targetUrl) {
  const normalizedUrl = normalizeUrl(targetUrl);
  const robots = await checkRobotsPermission(normalizedUrl);

  if (!robots.allowed) {
    return {
      success: false,
      url: normalizedUrl,
      error: 'Disallowed by robots.txt',
      robots
    };
  }

  const start = Date.now();
  try {
    const response = await axios.get(normalizedUrl, {
      timeout: TIMEOUT_MS,
      maxRedirects: 5,
      headers: { 'User-Agent': USER_AGENT },
      validateStatus: () => true // capture all status codes, don't throw on 4xx/5xx
    });
    const loadTimeMs = Date.now() - start;

    return {
      success: response.status >= 200 && response.status < 400,
      url: normalizedUrl,
      finalUrl: response.request?.res?.responseUrl || normalizedUrl,
      statusCode: response.status,
      headers: response.headers,
      loadTimeMs,
      contentType: response.headers['content-type'] || null,
      html: typeof response.data === 'string' ? response.data : null,
      robots
    };
  } catch (err) {
    return {
      success: false,
      url: normalizedUrl,
      error: err.code === 'ECONNABORTED' ? 'Request timed out' : err.message,
      loadTimeMs: Date.now() - start,
      robots
    };
  }
}

function normalizeUrl(input) {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  return url;
}

module.exports = { crawl };
