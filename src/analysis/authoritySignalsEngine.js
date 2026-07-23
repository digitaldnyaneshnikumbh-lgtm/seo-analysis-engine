const whois = require('whois-json');
const tls = require('tls');
const { fetchSitemapUrls } = require('../crawler/siteCrawler');

const SOCIAL_DOMAINS = ['twitter.com', 'x.com', 'facebook.com', 'linkedin.com', 'instagram.com', 'youtube.com', 'tiktok.com'];

/** Real TLS certificate inspection - issuer, validity window, and cert age. Hard timeout to avoid hanging on unresponsive hosts. */
function getSslCertificate(hostname) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { socket.destroy(); resolve({ available: false, reason: 'TLS connection timed out after 6s' }); }, 6000);
    const socket = tls.connect(443, hostname, { servername: hostname, timeout: 6000 }, () => {
      clearTimeout(timer);
      try {
        const cert = socket.getPeerCertificate();
        socket.end();
        if (!cert || !cert.valid_from) return resolve({ available: false, reason: 'No certificate data returned.' });
        const validFrom = new Date(cert.valid_from);
        const validTo = new Date(cert.valid_to);
        const ageDays = Math.round((Date.now() - validFrom.getTime()) / (1000 * 60 * 60 * 24));
        const daysUntilExpiry = Math.round((validTo.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        resolve({
          available: true,
          issuer: cert.issuer?.O || cert.issuer?.CN || 'unknown',
          validFrom: validFrom.toISOString().slice(0, 10),
          validTo: validTo.toISOString().slice(0, 10),
          ageDays, daysUntilExpiry,
          confidence: 'measured', source: 'Live TLS handshake'
        });
      } catch (e) {
        resolve({ available: false, reason: `Certificate parse error: ${e.message}` });
      }
    });
    socket.on('error', (e) => { clearTimeout(timer); resolve({ available: false, reason: `TLS connection failed: ${e.message}` }); });
  });
}

/** Real count of URLs the site itself declares via sitemap.xml - a truer scale signal than a capped crawl. */
async function getSitemapPageCount(origin) {
  try {
    const urls = await fetchSitemapUrls(origin);
    return { available: urls.length > 0, count: urls.length };
  } catch (e) {
    return { available: false, count: 0, reason: e.message };
  }
}

/** Real check for linked social profiles - a genuine signal of an actively maintained brand presence. */
function getSocialProfiles(extracted) {
  const found = new Set();
  for (const link of [...extracted.links.internal, ...extracted.links.external]) {
    try {
      const host = new URL(link).hostname.replace(/^www\./, '');
      if (SOCIAL_DOMAINS.includes(host)) found.add(host);
    } catch (_) { /* skip unparseable */ }
  }
  return { count: found.size, platforms: [...found] };
}

/**
 * "Authority Signals" - a custom, transparently-computed score from real, freely measurable
 * proxies for site trust and maturity. This is explicitly NOT Domain Authority or Page
 * Authority (Moz's trademarked metrics) and is not comparable to them - those require a
 * proprietary backlink index this project does not have access to. Every input here is
 * either directly measured (HTTPS, structured data, site size) or looked up from a real
 * public registry (WHOIS domain age).
 */

async function getDomainAge(hostname) {
  try {
    const domain = hostname.replace(/^www\./, '');
    const data = await withTimeout(whois(domain, { follow: 3 }), 8000, 'WHOIS lookup timed out after 8s');
    const creationRaw = data.creationDate || data.createdDate || data.registeredDate || data['Creation Date'];
    if (!creationRaw) return { available: false, reason: 'WHOIS response did not include a creation date for this domain.' };
    const createdDate = new Date(creationRaw);
    if (isNaN(createdDate.getTime())) return { available: false, reason: 'Could not parse a valid date from the WHOIS response.' };
    const ageYears = Math.round(((Date.now() - createdDate.getTime()) / (1000 * 60 * 60 * 24 * 365)) * 10) / 10;
    return { available: true, createdDate: createdDate.toISOString().slice(0, 10), ageYears, confidence: 'measured', source: 'WHOIS' };
  } catch (e) {
    return { available: false, reason: `WHOIS lookup failed: ${e.message}` };
  }
}

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))
  ]);
}

/** Score 0-100 from domain age - older domains have had more time to build genuine trust signals. */
function ageScore(ageYears) {
  if (ageYears == null) return null;
  if (ageYears >= 10) return 100;
  if (ageYears <= 0) return 0;
  return Math.round((ageYears / 10) * 100);
}

async function analyzeAuthoritySignals(extracted, crawlResult, siteCrawlResult) {
  const hostname = new URL(crawlResult.finalUrl || crawlResult.url).hostname;
  const origin = new URL(crawlResult.finalUrl || crawlResult.url).origin;
  const [domainAge, sslCert, sitemapInfo] = await Promise.all([
    getDomainAge(hostname),
    getSslCertificate(hostname),
    getSitemapPageCount(origin)
  ]);
  const socialProfiles = getSocialProfiles(extracted);

  const httpsUsed = (crawlResult.finalUrl || crawlResult.url).startsWith('https://');
  const structuredDataScore = Math.min(100, extracted.structuredData.jsonLdTypes.length * 25 + (extracted.structuredData.hasOpenGraph ? 15 : 0) + (extracted.structuredData.hasTwitterCard ? 10 : 0));
  const siteSize = siteCrawlResult ? siteCrawlResult.pageCount : (sitemapInfo.available ? sitemapInfo.count : null);
  const siteSizeScore = siteSize == null ? null : Math.min(100, Math.round((siteSize / 50) * 100));
  const socialScore = Math.min(100, socialProfiles.count * 25);
  const sslScore = sslCert.available ? (sslCert.daysUntilExpiry > 0 ? 100 : 0) : null;

  const components = [
    { id: 'domain_age', label: 'Domain age', value: domainAge.available ? `${domainAge.ageYears} years` : 'unavailable', score: domainAge.available ? ageScore(domainAge.ageYears) : null, confidence: 'measured' },
    { id: 'https', label: 'HTTPS in use', value: httpsUsed ? 'Yes' : 'No', score: httpsUsed ? 100 : 0, confidence: 'measured' },
    { id: 'ssl_cert', label: 'SSL certificate', value: sslCert.available ? `${sslCert.issuer}, valid until ${sslCert.validTo}` : 'unavailable', score: sslScore, confidence: 'measured' },
    { id: 'structured_data', label: 'Structured data richness', value: `${extracted.structuredData.jsonLdTypes.length} schema type(s)`, score: structuredDataScore, confidence: 'measured' },
    { id: 'site_size', label: 'Site size (pages found)', value: siteSize != null ? `${siteSize} pages${siteCrawlResult ? '' : ' (from sitemap)'}` : 'not measured in this run', score: siteSizeScore, confidence: siteSize != null ? 'measured' : null },
    { id: 'social_profiles', label: 'Linked social profiles', value: socialProfiles.count > 0 ? socialProfiles.platforms.join(', ') : 'none found', score: socialScore, confidence: 'measured' }
  ];

  const scored = components.filter(c => c.score != null);
  const overallScore = scored.length ? Math.round(scored.reduce((s, c) => s + c.score, 0) / scored.length) : null;

  return {
    overallScore,
    components,
    domainAge,
    sslCert,
    disclaimer: 'This is a custom "Authority Signals" score built entirely from real, freely-measurable proxies (domain age, SSL certificate, HTTPS, structured data, site size, linked social profiles). It is NOT Domain Authority or Page Authority (Moz\'s trademarked metrics) and is not comparable to them or to Ahrefs\' Domain Rating - those require a proprietary backlink index spanning the whole web, which this tool does not have access to. Backlink counts are not shown here for the same reason: they cannot be measured by analyzing a single site.'
  };
}

module.exports = { analyzeAuthoritySignals, getDomainAge };
