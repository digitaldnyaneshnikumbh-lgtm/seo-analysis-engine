const STOPWORDS = new Set(['the','a','an','and','or','but','is','are','was','were','be','been','to','of','in','on','for','with','as','by','at','from','this','that','it','you','your','we','our','i','not','have','has','had','will','can','do','does']);

function countSyllables(word) {
  word = word.toLowerCase().replace(/[^a-z]/g, '');
  if (word.length <= 3) return 1;
  const matches = word.replace(/e$/, '').match(/[aeiouy]+/g);
  return matches ? matches.length : 1;
}

/**
 * Flesch Reading Ease - standard published formula, applied to real extracted text.
 * Syllable counting uses a vowel-group heuristic (an approximation, not a dictionary lookup) -
 * labeled as such in the caller.
 */
function fleschReadingEase(text) {
  const sentences = (text.match(/[.!?]+/g) || []).length || 1;
  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length || 1;
  const syllables = words.reduce((sum, w) => sum + countSyllables(w), 0);

  const score = 206.835 - 1.015 * (wordCount / sentences) - 84.6 * (syllables / wordCount);
  return {
    score: Math.round(Math.max(0, Math.min(100, score)) * 10) / 10,
    sentences,
    words: wordCount,
    avgWordsPerSentence: Math.round((wordCount / sentences) * 10) / 10,
    interpretation: interpretFlesch(score)
  };
}

function interpretFlesch(score) {
  if (score >= 90) return 'Very easy (5th grade)';
  if (score >= 70) return 'Easy (7th grade)';
  if (score >= 60) return 'Standard (8th-9th grade)';
  if (score >= 30) return 'Difficult (college level)';
  return 'Very difficult (graduate level)';
}

/** Real word-frequency count, stopwords excluded. */
function keywordDensity(text, topN = 10) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  const total = words.length || 1;
  const freq = new Map();
  for (const w of words) {
    if (STOPWORDS.has(w) || w.length < 3) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([word, count]) => ({ word, count, density: Math.round((count / total) * 1000) / 10 }));
}

function textToHtmlRatio(text, htmlLength) {
  if (!htmlLength) return 0;
  return Math.round((text.length / htmlLength) * 1000) / 10;
}

/**
 * Detects duplicate/near-duplicate content across crawled pages using Jaccard similarity
 * of word sets - real comparison of actual extracted text, no ML/inference involved.
 */
function duplicateContentAcrossPages(pages, threshold = 0.8) {
  const withText = pages.filter(p => p.success && p.extracted.content.text);
  const pairs = [];
  for (let i = 0; i < withText.length; i++) {
    for (let j = i + 1; j < withText.length; j++) {
      const sim = jaccardSimilarity(withText[i].extracted.content.text, withText[j].extracted.content.text);
      if (sim >= threshold) {
        pairs.push({ pageA: withText[i].url, pageB: withText[j].url, similarity: Math.round(sim * 100) });
      }
    }
  }
  return pairs;
}

function jaccardSimilarity(textA, textB) {
  const setA = new Set((textA.toLowerCase().match(/[a-z0-9]+/g) || []));
  const setB = new Set((textB.toLowerCase().match(/[a-z0-9]+/g) || []));
  const intersection = [...setA].filter(w => setB.has(w)).length;
  const union = new Set([...setA, ...setB]).size || 1;
  return intersection / union;
}

/** Runs the full content analysis for a single page's extracted data. */
function analyzeContent(extracted) {
  const text = extracted.content.text || '';
  return {
    readability: { ...fleschReadingEase(text), confidence: 'estimated', note: 'Syllable counts use a heuristic, not a dictionary - treat as directional.' },
    topKeywords: keywordDensity(text),
    textToHtmlRatio: { value: textToHtmlRatio(text, extracted.content.htmlLength), confidence: 'measured' },
    wordCount: extracted.content.wordCount
  };
}

module.exports = { analyzeContent, duplicateContentAcrossPages, fleschReadingEase, keywordDensity, textToHtmlRatio };
