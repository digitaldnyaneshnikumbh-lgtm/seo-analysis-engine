const axios = require('axios');

const AI_BOTS = ['GPTBot', 'ChatGPT-User', 'Google-Extended', 'CCBot', 'PerplexityBot', 'ClaudeBot', 'anthropic-ai', 'Applebot-Extended'];
const USER_AGENT = 'SEOAnalysisEngine/1.0 (+https://example.com/bot)';

/** Parses robots.txt for AI-crawler-specific rules. Real parse, not an estimate. */
async function checkAiBotAccess(origin) {
  try {
    const res = await axios.get(`${origin}/robots.txt`, { timeout: 5000, headers: { 'User-Agent': USER_AGENT } });
    const lines = res.data.split('\n').map(l => l.trim());
    const results = {};
    let currentAgent = null;
    for (const line of lines) {
      const uaMatch = line.match(/^user-agent:\s*(.+)/i);
      const disallowMatch = line.match(/^disallow:\s*(.*)/i);
      if (uaMatch) currentAgent = uaMatch[1].trim();
      if (disallowMatch && currentAgent && AI_BOTS.some(b => b.toLowerCase() === currentAgent.toLowerCase())) {
        const path = disallowMatch[1].trim();
        results[currentAgent] = path === '' ? 'allowed' : `disallowed (${path})`;
      }
    }
    for (const bot of AI_BOTS) {
      if (!(bot in results)) results[bot] = 'not specified (defaults to allowed)';
    }
    return { checked: true, bots: results };
  } catch (_) {
    return { checked: false, bots: null, note: 'robots.txt unreachable - AI bot rules unknown, not assumed blocked.' };
  }
}

/** llms.txt is an emerging real convention for AI-crawler guidance. Direct presence check. */
async function checkLlmsTxt(origin) {
  try {
    const res = await axios.get(`${origin}/llms.txt`, { timeout: 5000, headers: { 'User-Agent': USER_AGENT } });
    return { present: true, sizeBytes: res.data.length };
  } catch (_) {
    return { present: false };
  }
}

/**
 * Structural signals that make content easier for AI answer engines to extract - all directly observable.
 */
function analyzeAnswerStructure(extracted) {
  const faqSchema = extracted.structuredData.jsonLdTypes.some(t => /faqpage/i.test(t));
  const howToSchema = extracted.structuredData.jsonLdTypes.some(t => /howto/i.test(t));
  const questionHeadings = Object.values(extracted.headings.values)
    .flat()
    .filter(h => h.trim().endsWith('?'));

  return {
    faqSchemaPresent: faqSchema,
    howToSchemaPresent: howToSchema,
    questionFormattedHeadings: { count: questionHeadings.length, examples: questionHeadings.slice(0, 3) },
    authorMetaPresent: !!extracted.authorMeta,
    modifiedTimePresent: !!extracted.articleModifiedTime,
    jsonLdTypes: extracted.structuredData.jsonLdTypes
  };
}

module.exports = { checkAiBotAccess, checkLlmsTxt, analyzeAnswerStructure, AI_BOTS };
