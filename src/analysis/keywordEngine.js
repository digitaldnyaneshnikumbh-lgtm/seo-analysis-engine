/**
 * Analyzes how a target keyword is actually used on a page.
 * Scope is strictly on-page signals - directly measurable from the HTML.
 * Does NOT estimate search volume, keyword difficulty, or CPC: those come from
 * third-party search data this engine has no access to, and fabricating them
 * would violate the no-fake-data principle this project is built on.
 */
function analyzeKeyword(extracted, keyword) {
  const kw = keyword.trim().toLowerCase();
  const kwWords = kw.split(/\s+/);

  const title = (extracted.title.text || '').toLowerCase();
  const meta = (extracted.metaDescription.text || '').toLowerCase();
  const h1s = (extracted.headings.values.h1 || []).map(h => h.toLowerCase());
  const otherHeadings = ['h2', 'h3', 'h4', 'h5', 'h6']
    .flatMap(level => extracted.headings.values[level] || [])
    .map(h => h.toLowerCase());
  const bodyText = (extracted.content.text || '').toLowerCase();
  const words = bodyText.split(/\s+/).filter(Boolean);
  const firstHundredWords = words.slice(0, 100).join(' ');
  const imageAlts = extracted.images.list.map(i => (i.alt || '').toLowerCase());

  const occurrences = countOccurrences(bodyText, kw);
  const density = words.length > 0 ? Math.round((occurrences / words.length) * 10000) / 100 : 0;

  const placement = {
    inTitle: title.includes(kw),
    inMetaDescription: meta.includes(kw),
    inH1: h1s.some(h => h.includes(kw)),
    inOtherHeadings: otherHeadings.some(h => h.includes(kw)),
    inFirstHundredWords: firstHundredWords.includes(kw),
    inImageAlt: imageAlts.some(a => a.includes(kw)),
    inUrl: false // filled by caller if URL is passed
  };

  const presentSignals = Object.values(placement).filter(Boolean).length;
  const prominenceScore = Math.round((presentSignals / Object.keys(placement).length) * 100);

  return {
    keyword,
    occurrencesInBody: occurrences,
    densityPct: density,
    placement,
    prominenceScore,
    prominenceNote: 'Prominence = share of key on-page locations (title, meta, H1, headings, opening text, alt text, URL) containing the keyword. Not a ranking prediction.',
    relatedTermsOnPage: coOccurringTerms(bodyText, kwWords)
  };
}

function countOccurrences(text, phrase) {
  if (!phrase) return 0;
  let count = 0;
  let idx = text.indexOf(phrase);
  while (idx !== -1) {
    count++;
    idx = text.indexOf(phrase, idx + phrase.length);
  }
  return count;
}

/** Real co-occurrence: words that actually appear near the keyword on this page, not a synonym API. */
function coOccurringTerms(text, kwWords, windowSize = 6, topN = 8) {
  const tokens = text.match(/[a-z0-9]+/g) || [];
  const stop = new Set(['the','a','an','and','or','but','is','are','was','were','to','of','in','on','for','with','as','by','at','from','this','that']);
  const freq = new Map();
  for (let i = 0; i < tokens.length; i++) {
    if (!kwWords.includes(tokens[i])) continue;
    for (let j = Math.max(0, i - windowSize); j <= Math.min(tokens.length - 1, i + windowSize); j++) {
      const w = tokens[j];
      if (kwWords.includes(w) || stop.has(w) || w.length < 3) continue;
      freq.set(w, (freq.get(w) || 0) + 1);
    }
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, topN).map(([word, count]) => ({ word, count }));
}

function applyUrlCheck(result, url, keyword) {
  result.placement.inUrl = url.toLowerCase().includes(keyword.trim().toLowerCase().replace(/\s+/g, '-'));
  const presentSignals = Object.values(result.placement).filter(Boolean).length;
  result.prominenceScore = Math.round((presentSignals / Object.keys(result.placement).length) * 100);
  return result;
}

module.exports = { analyzeKeyword, applyUrlCheck };
