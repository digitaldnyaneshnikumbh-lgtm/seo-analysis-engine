const ACTION_TEMPLATES = {
  title_length: (c) => c.measuredValue === 0
    ? 'Add a <title> tag between 50-60 characters describing the page.'
    : c.measuredValue < 50
      ? `Expand your title from ${c.measuredValue} to 50-60 characters so it uses the full SERP display width.`
      : `Shorten your title from ${c.measuredValue} to 50-60 characters to avoid truncation in search results.`,
  meta_description_length: (c) => c.measuredValue === 0
    ? 'Add a meta description between 120-158 characters summarizing the page.'
    : c.measuredValue < 120
      ? `Expand your meta description from ${c.measuredValue} to 120-158 characters.`
      : `Shorten your meta description from ${c.measuredValue} to 120-158 characters to avoid truncation.`,
  h1_structure: (c) => c.measuredValue === 0
    ? 'Add exactly one H1 heading that describes the main topic of the page.'
    : `Reduce from ${c.measuredValue} H1 headings to exactly 1 - multiple H1s dilute the page\'s topical signal.`,
  image_alt_coverage: (c) => `Add descriptive alt text to the images currently missing it (${c.measuredValue}).`,
  canonical_present: () => 'Add a <link rel="canonical"> tag to prevent duplicate-content issues.',
  viewport_present: () => 'Add a <meta name="viewport"> tag so the page renders correctly on mobile devices.',
  lang_present: () => 'Add a lang attribute to the <html> tag (e.g. lang="en").',
  structured_data: (c) => `Add missing structured data: ${c.message}`,
  robots_meta_indexable: () => 'Remove the noindex directive if you want this page to appear in search results.',
  robots_txt_crawlable: () => 'Update robots.txt to allow crawling of this URL if it should be indexed.',
  http_status: (c) => `Investigate why the page returns HTTP ${c.measuredValue} instead of 200.`,
  content_depth_estimate: (c) => `Consider expanding content - page currently has ${c.measuredValue}, thin content (under 300 words) can rank poorly for competitive terms.`,
  load_time_estimate: (c) => `Investigate server/page load performance - single-request measurement was ${c.measuredValue}.`
};

/**
 * Builds prioritized recommendations from analysis results.
 * Priority = weight x (100 - score), so high-impact + far-from-passing issues surface first.
 * Estimated-signal issues are kept in a separate list and clearly labeled.
 */
function recommend(analysis) {
  const coreIssues = analysis.checks
    .filter(c => c.status !== 'pass')
    .map(c => ({
      checkId: c.id,
      category: c.category,
      severity: c.status,
      priority: round(c.weight * (100 - c.score)),
      action: (ACTION_TEMPLATES[c.id] || (() => c.message))(c),
      confidence: 'measured'
    }))
    .sort((a, b) => b.priority - a.priority);

  const estimatedIssues = analysis.estimatedSignals
    .filter(c => c.status !== 'pass')
    .map(c => ({
      checkId: c.id,
      category: c.category,
      severity: c.status,
      action: (ACTION_TEMPLATES[c.id] || (() => c.message))(c),
      confidence: 'estimated',
      note: 'Based on an estimated/single-sample signal - treat as directional, not definitive.'
    }));

  return { coreIssues, estimatedIssues };
}

function round(n) {
  return Math.round(n * 10) / 10;
}

module.exports = { recommend };
