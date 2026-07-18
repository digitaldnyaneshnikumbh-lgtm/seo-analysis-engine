/**
 * Trapezoidal range scorer.
 * 0 at/beyond hardMin/hardMax, 60 at midMin/midMax, 100 flat between idealMin/idealMax,
 * linearly interpolated in between. Used for any "ideal range" metric (title length, etc).
 */
function trapezoidScore(value, { hardMin, midMin, idealMin, idealMax, midMax, hardMax }) {
  if (value <= hardMin || value >= hardMax) return 0;
  if (value < midMin) return lerp(value, hardMin, 0, midMin, 60);
  if (value < idealMin) return lerp(value, midMin, 60, idealMin, 100);
  if (value <= idealMax) return 100;
  if (value < midMax) return lerp(value, idealMax, 100, midMax, 60);
  return lerp(value, midMax, 60, hardMax, 0);
}

function lerp(x, x0, y0, x1, y1) {
  if (x1 === x0) return y0;
  const t = (x - x0) / (x1 - x0);
  return round(y0 + t * (y1 - y0));
}

function round(n) {
  return Math.round(n * 10) / 10;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

module.exports = { trapezoidScore, lerp, round, clamp };
