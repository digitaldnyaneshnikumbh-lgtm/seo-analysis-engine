const { coreChecks, coreChecksNeedingCrawl, estimatedChecks, estimatedChecksNeedingCrawl } = require('./checks');
const { round } = require('./scoringUtils');

/**
 * Runs the full Analysis Engine over Phase 1 output.
 * Returns core (deterministic, weighted) score + estimated signals kept separate.
 */
function analyze(extracted, crawlResult) {
  const checks = [
    ...coreChecks.map(fn => fn(extracted)),
    ...coreChecksNeedingCrawl.map(fn => fn(crawlResult))
  ];

  const estimatedSignals = [
    ...estimatedChecks.map(fn => fn(extracted)),
    ...estimatedChecksNeedingCrawl.map(fn => fn(crawlResult))
  ];

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const weightedSum = checks.reduce((sum, c) => sum + c.score * c.weight, 0);
  const coreScore = totalWeight > 0 ? round(weightedSum / totalWeight) : null;

  return {
    coreScore,
    coreScoreBasis: `Weighted average of ${checks.length} measured checks (total weight ${totalWeight}).`,
    checks,
    estimatedSignals
  };
}

module.exports = { analyze };
