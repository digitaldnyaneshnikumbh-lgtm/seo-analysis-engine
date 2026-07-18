// All thresholds live here so scoring behavior can be tuned without touching check logic.
// hardMin/hardMax = score 0 boundaries. midMin/midMax = score 60 boundaries.
// idealMin/idealMax = score 100 (flat) range. Values are industry-standard rules of thumb
// (e.g. Google SERP truncation points), not something we can verify per-site.

module.exports = {
  title: {
    hardMin: 0, midMin: 30, idealMin: 50, idealMax: 60, midMax: 70, hardMax: 120
  },
  metaDescription: {
    hardMin: 0, midMin: 70, idealMin: 120, idealMax: 158, midMax: 200, hardMax: 320
  },
  h1: {
    idealCount: 1,
    perExtraPenalty: 20
  },
  contentDepth: {
    minWordsForFullScore: 300
  },
  loadTime: {
    fastMs: 1000,      // score 100 at/under this
    slowMs: 3000,       // score 50 at this
    verySlowMs: 6000     // score 0 at/over this
  },
  weights: {
    title_length: 15,
    meta_description_length: 10,
    h1_structure: 10,
    image_alt_coverage: 10,
    canonical_present: 5,
    viewport_present: 5,
    lang_present: 5,
    structured_data: 10,
    robots_meta_indexable: 15,
    robots_txt_crawlable: 5,
    http_status: 10
  }
};
