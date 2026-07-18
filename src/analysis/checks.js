const config = require('./config');
const { trapezoidScore, round, clamp } = require('./scoringUtils');

function statusFromScore(score) {
  if (score >= 90) return 'pass';
  if (score >= 50) return 'warning';
  return 'fail';
}

function titleLength(extracted) {
  const len = extracted.title.length;
  const score = extracted.title.text ? trapezoidScore(len, config.title) : 0;
  return {
    id: 'title_length',
    category: 'Meta Tags',
    measuredValue: len,
    status: statusFromScore(score),
    score,
    weight: config.weights.title_length,
    confidence: 'measured',
    message: !extracted.title.text
      ? 'No <title> tag found.'
      : `Title is ${len} characters (ideal: 50-60).`
  };
}

function metaDescriptionLength(extracted) {
  const len = extracted.metaDescription.length;
  const score = extracted.metaDescription.text ? trapezoidScore(len, config.metaDescription) : 0;
  return {
    id: 'meta_description_length',
    category: 'Meta Tags',
    measuredValue: len,
    status: statusFromScore(score),
    score,
    weight: config.weights.meta_description_length,
    confidence: 'measured',
    message: !extracted.metaDescription.text
      ? 'No meta description found.'
      : `Meta description is ${len} characters (ideal: 120-158).`
  };
}

function h1Structure(extracted) {
  const count = extracted.headings.counts.h1;
  let score;
  if (count === 0) score = 0;
  else if (count === 1) score = 100;
  else score = clamp(100 - (count - 1) * config.h1.perExtraPenalty, 0, 100);
  return {
    id: 'h1_structure',
    category: 'Content Structure',
    measuredValue: count,
    status: statusFromScore(score),
    score,
    weight: config.weights.h1_structure,
    confidence: 'measured',
    message: count === 0
      ? 'No H1 heading found.'
      : count === 1
        ? 'Exactly one H1 heading (ideal).'
        : `${count} H1 headings found (recommended: exactly 1).`
  };
}

function imageAltCoverage(extracted) {
  const { total, missingAlt } = extracted.images;
  const score = total === 0 ? 100 : round(((total - missingAlt) / total) * 100);
  return {
    id: 'image_alt_coverage',
    category: 'Accessibility & SEO',
    measuredValue: `${total - missingAlt}/${total} images have alt text`,
    status: statusFromScore(score),
    score,
    weight: config.weights.image_alt_coverage,
    confidence: 'measured',
    message: total === 0
      ? 'No images on page.'
      : `${missingAlt} of ${total} images are missing alt text.`
  };
}

function canonicalPresent(extracted) {
  const present = !!extracted.canonical;
  return {
    id: 'canonical_present',
    category: 'Meta Tags',
    measuredValue: extracted.canonical || 'none',
    status: present ? 'pass' : 'fail',
    score: present ? 100 : 0,
    weight: config.weights.canonical_present,
    confidence: 'measured',
    message: present ? `Canonical tag points to ${extracted.canonical}.` : 'No canonical tag found.'
  };
}

function viewportPresent(extracted) {
  const present = !!extracted.viewportMeta;
  return {
    id: 'viewport_present',
    category: 'Mobile',
    measuredValue: extracted.viewportMeta || 'none',
    status: present ? 'pass' : 'fail',
    score: present ? 100 : 0,
    weight: config.weights.viewport_present,
    confidence: 'measured',
    message: present ? 'Viewport meta tag present.' : 'No viewport meta tag - page may not render correctly on mobile.'
  };
}

function langPresent(extracted) {
  const present = !!extracted.lang;
  return {
    id: 'lang_present',
    category: 'Accessibility & SEO',
    measuredValue: extracted.lang || 'none',
    status: present ? 'pass' : 'fail',
    score: present ? 100 : 0,
    weight: config.weights.lang_present,
    confidence: 'measured',
    message: present ? `Language declared as "${extracted.lang}".` : 'No lang attribute on <html>.'
  };
}

function structuredData(extracted) {
  const { jsonLdCount, hasOpenGraph, hasTwitterCard } = extracted.structuredData;
  const score = (jsonLdCount > 0 ? 40 : 0) + (hasOpenGraph ? 30 : 0) + (hasTwitterCard ? 30 : 0);
  const parts = [];
  parts.push(jsonLdCount > 0 ? `${jsonLdCount} JSON-LD block(s)` : 'no JSON-LD');
  parts.push(hasOpenGraph ? 'Open Graph present' : 'no Open Graph');
  parts.push(hasTwitterCard ? 'Twitter Card present' : 'no Twitter Card');
  return {
    id: 'structured_data',
    category: 'Structured Data',
    measuredValue: parts.join(', '),
    status: statusFromScore(score),
    score,
    weight: config.weights.structured_data,
    confidence: 'measured',
    message: parts.join('; ') + '.'
  };
}

function robotsMetaIndexable(extracted) {
  const blocked = (extracted.robotsMeta || '').toLowerCase().includes('noindex');
  return {
    id: 'robots_meta_indexable',
    category: 'Indexability',
    measuredValue: extracted.robotsMeta || 'not set',
    status: blocked ? 'fail' : 'pass',
    score: blocked ? 0 : 100,
    weight: config.weights.robots_meta_indexable,
    confidence: 'measured',
    message: blocked
      ? 'Page has a noindex directive - it will not appear in search results.'
      : 'No noindex directive found.'
  };
}

function robotsTxtCrawlable(crawlResult) {
  const allowed = crawlResult.robots?.allowed !== false;
  return {
    id: 'robots_txt_crawlable',
    category: 'Indexability',
    measuredValue: allowed ? 'allowed' : 'disallowed',
    status: allowed ? 'pass' : 'fail',
    score: allowed ? 100 : 0,
    weight: config.weights.robots_txt_crawlable,
    confidence: 'measured',
    message: allowed ? 'robots.txt allows crawling this URL.' : 'robots.txt disallows crawling this URL.'
  };
}

function httpStatus(crawlResult) {
  const code = crawlResult.statusCode;
  let score;
  if (code >= 200 && code < 300) score = 100;
  else if (code >= 300 && code < 400) score = 70;
  else score = 0;
  return {
    id: 'http_status',
    category: 'Technical',
    measuredValue: code,
    status: statusFromScore(score),
    score,
    weight: config.weights.http_status,
    confidence: 'measured',
    message: `Page responded with HTTP ${code}.`
  };
}

// --- Estimated signals (NOT part of core score, single-sample or proxy metrics) ---

function contentDepthEstimate(extracted) {
  const words = extracted.content.wordCount;
  const min = config.contentDepth.minWordsForFullScore;
  const score = words >= min ? 100 : round((words / min) * 100);
  return {
    id: 'content_depth_estimate',
    category: 'Content',
    measuredValue: `${words} words`,
    status: statusFromScore(score),
    score,
    confidence: 'estimated',
    message: `Page has ${words} words. Word count is a rough proxy for content depth, not a quality measure.`
  };
}

function loadTimeEstimate(crawlResult) {
  const { fastMs, slowMs, verySlowMs } = config.loadTime;
  const ms = crawlResult.loadTimeMs;
  let score;
  if (ms <= fastMs) score = 100;
  else if (ms <= slowMs) score = round(100 - ((ms - fastMs) / (slowMs - fastMs)) * 50);
  else if (ms <= verySlowMs) score = round(50 - ((ms - slowMs) / (verySlowMs - slowMs)) * 50);
  else score = 0;
  return {
    id: 'load_time_estimate',
    category: 'Performance',
    measuredValue: `${ms}ms`,
    status: statusFromScore(score),
    score,
    confidence: 'estimated',
    message: `Page loaded in ${ms}ms on a single request from this server. Not a real-user performance metric - would require repeated sampling or field data (e.g. CrUX) to be reliable.`
  };
}

module.exports = {
  coreChecks: [titleLength, metaDescriptionLength, h1Structure, imageAltCoverage, canonicalPresent,
    viewportPresent, langPresent, structuredData, robotsMetaIndexable],
  coreChecksNeedingCrawl: [robotsTxtCrawlable, httpStatus],
  estimatedChecks: [contentDepthEstimate],
  estimatedChecksNeedingCrawl: [loadTimeEstimate]
};
