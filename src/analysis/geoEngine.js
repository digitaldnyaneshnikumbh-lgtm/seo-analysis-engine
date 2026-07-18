const { checkAiBotAccess, checkLlmsTxt } = require('./aiSignals');

/**
 * GEO (Generative Engine Optimization) - focuses on whether generative AI tools
 * (ChatGPT, Perplexity, Claude, etc.) can actually access and cite the page.
 * All signals are directly parsed (robots.txt rules, llms.txt file, citability metadata).
 */
async function analyzeGeo(extracted, origin) {
  const [aiBotAccess, llmsTxt] = await Promise.all([checkAiBotAccess(origin), checkLlmsTxt(origin)]);

  const citability = {
    authorMetaPresent: !!extracted.authorMeta,
    modifiedTimePresent: !!extracted.articleModifiedTime,
    structuredDataTypes: extracted.structuredData.jsonLdTypes,
    hasCanonical: !!extracted.canonical
  };

  return {
    aiBotAccess,
    llmsTxt,
    citability,
    disclaimer: 'These measure whether generative AI crawlers can access and reliably cite this page. Whether the content is actually surfaced or quoted in a generated answer depends on the AI provider\'s own retrieval process.'
  };
}

module.exports = { analyzeGeo };
