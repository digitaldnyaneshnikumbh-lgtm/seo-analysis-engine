/**
 * AI Overview readiness - focuses on schema completeness and freshness/authority
 * signals associated with content that gets pulled into AI-generated overview panels.
 * All signals are directly parsed from the page. Deliberately does not predict
 * whether a page will appear in an AI Overview - that depends on the search engine's
 * own ranking and synthesis process, which is not observable from the page.
 */
function analyzeAiOverview(extracted, crawlResult) {
  const schema = {
    jsonLdTypes: extracted.structuredData.jsonLdTypes,
    hasStructuredData: extracted.structuredData.jsonLdCount > 0,
    hasOpenGraph: extracted.structuredData.hasOpenGraph
  };

  const freshness = {
    modifiedTimePresent: !!extracted.articleModifiedTime,
    modifiedTime: extracted.articleModifiedTime
  };

  const authoritySignals = {
    authorMetaPresent: !!extracted.authorMeta,
    canonicalPresent: !!extracted.canonical,
    httpsUsed: (crawlResult?.finalUrl || crawlResult?.url || '').startsWith('https://')
  };

  const presentCount = [schema.hasStructuredData, freshness.modifiedTimePresent, authoritySignals.authorMetaPresent, authoritySignals.canonicalPresent, authoritySignals.httpsUsed].filter(Boolean).length;

  return {
    schema,
    freshness,
    authoritySignals,
    readinessSignalCount: `${presentCount}/5 measured signals present`,
    disclaimer: 'These are technical readiness signals only (schema, freshness metadata, authority markers). They do not predict inclusion in Google AI Overviews, which depends on Google\'s own synthesis and ranking process.'
  };
}

module.exports = { analyzeAiOverview };
