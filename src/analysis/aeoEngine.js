const { analyzeAnswerStructure } = require('./aiSignals');

/**
 * AEO (Answer Engine Optimization) - focuses on structural signals that help a page
 * surface in direct-answer formats (featured snippets, voice assistants, answer boxes).
 * All signals are directly parsed from the page - no inclusion/ranking prediction.
 */
function analyzeAeo(extracted) {
  const structure = analyzeAnswerStructure(extracted);

  const firstParagraphWords = (extracted.content.text || '').split(/\s+/).slice(0, 40).join(' ');
  const conciseOpening = firstParagraphWords.split(/\s+/).filter(Boolean).length <= 40;

  return {
    faqSchemaPresent: structure.faqSchemaPresent,
    howToSchemaPresent: structure.howToSchemaPresent,
    questionFormattedHeadings: structure.questionFormattedHeadings,
    openingContent: {
      preview: firstParagraphWords,
      isConciseEnoughForSnippet: conciseOpening,
      confidence: 'estimated',
      note: 'Heuristic: a direct-answer opening under ~40 words is easier for extraction engines to lift verbatim. Not a guarantee of snippet selection.'
    },
    disclaimer: 'These measure answer-format readiness only. Actual inclusion in a featured snippet or voice answer depends on the search engine\'s own ranking process.'
  };
}

module.exports = { analyzeAeo };
