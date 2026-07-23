const axios = require('axios');

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

/**
 * Plain-language reference for each Core Web Vital: what it measures, why it matters,
 * the official Google thresholds, and general real best-practice advice for improving it.
 * This reference content is genuine, publicly documented guidance - not a measurement,
 * and is labeled as general advice rather than a finding about the specific page.
 */
const METRIC_INFO = {
  lcp: {
    name: 'Largest Contentful Paint',
    shortName: 'LCP',
    plain: 'How long it takes for the biggest visible thing on the page (usually a hero image or headline) to finish loading. This is roughly when a visitor feels the page has "arrived."',
    why: 'This is an official Google ranking signal. Slow LCP is also one of the top reasons visitors leave before a page even finishes loading.',
    thresholds: { good: 2.5, poor: 4.0 }, unit: 's',
    advice: 'Common fixes: compress and properly size images, use a CDN, reduce server response time, and avoid loading render-blocking scripts before the main content.'
  },
  cls: {
    name: 'Cumulative Layout Shift',
    shortName: 'CLS',
    plain: 'How much content unexpectedly jumps around while the page loads. High shift means buttons or text move right as someone tries to tap them.',
    why: 'An official Google ranking signal, and a direct cause of misclicks and frustration - people often abandon pages that shift under them.',
    thresholds: { good: 0.1, poor: 0.25 }, unit: '',
    advice: 'Common fixes: always set explicit width/height on images and video, reserve space for ads/embeds before they load, and avoid inserting new content above existing content.'
  },
  inp: {
    name: 'Interaction to Next Paint',
    shortName: 'INP',
    plain: 'How quickly the page responds when someone clicks, taps, or types. A high number means the page feels laggy or unresponsive to input.',
    why: 'An official Google ranking signal (replaced First Input Delay in 2024) and a direct measure of how "snappy" the site feels to use.',
    thresholds: { good: 200, poor: 500 }, unit: 'ms',
    advice: 'Common fixes: break up long-running JavaScript tasks, reduce unnecessary JavaScript, and avoid heavy work in click/tap event handlers.'
  },
  fcp: {
    name: 'First Contentful Paint',
    shortName: 'FCP',
    plain: 'How long until the visitor sees anything at all on the screen - even just text or a background color.',
    why: 'Not an official ranking factor on its own, but a strong signal of perceived speed - a blank screen for too long feels broken.',
    thresholds: { good: 1.8, poor: 3.0 }, unit: 's',
    advice: 'Common fixes: reduce server response time, eliminate render-blocking CSS/JS, and use a CDN close to your visitors.'
  }
};

function statusFor(value, thresholds) {
  if (value <= thresholds.good) return 'pass';
  if (value <= thresholds.poor) return 'warning';
  return 'fail';
}

/**
 * Fetches real Core Web Vitals from Google's public PageSpeed Insights API.
 * Distinguishes "field data" (real Chrome User Experience Report data from actual visitors,
 * only available for sites with enough real traffic) from "lab data" (a single simulated
 * Lighthouse run, always available but represents one test run, not real user experience).
 */
async function getCoreWebVitals(url) {
  try {
    const res = await axios.get(PSI_ENDPOINT, {
      params: { url, category: 'performance', strategy: 'mobile' },
      timeout: 30000
    });
    const data = res.data;
    const lab = data.lighthouseResult?.audits;
    const field = data.loadingExperience?.metrics;

    const metrics = {};
    // Field data (real user data, CrUX) - preferred when available
    if (field) {
      if (field.LARGEST_CONTENTFUL_PAINT_MS) metrics.lcp = { value: field.LARGEST_CONTENTFUL_PAINT_MS.percentile / 1000, confidence: 'measured', source: 'Real user data (Chrome UX Report)' };
      if (field.CUMULATIVE_LAYOUT_SHIFT_SCORE) metrics.cls = { value: field.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100, confidence: 'measured', source: 'Real user data (Chrome UX Report)' };
      if (field.INTERACTION_TO_NEXT_PAINT) metrics.inp = { value: field.INTERACTION_TO_NEXT_PAINT.percentile, confidence: 'measured', source: 'Real user data (Chrome UX Report)' };
      if (field.FIRST_CONTENTFUL_PAINT_MS) metrics.fcp = { value: field.FIRST_CONTENTFUL_PAINT_MS.percentile / 1000, confidence: 'measured', source: 'Real user data (Chrome UX Report)' };
    }
    // Lab data (single simulated run) - fills gaps when field data isn't available (low-traffic sites)
    if (lab) {
      if (!metrics.lcp && lab['largest-contentful-paint']) metrics.lcp = { value: lab['largest-contentful-paint'].numericValue / 1000, confidence: 'estimated', source: 'Single simulated test run (not real visitor data - this site may not have enough traffic for Google to have real-user data)' };
      if (!metrics.cls && lab['cumulative-layout-shift']) metrics.cls = { value: lab['cumulative-layout-shift'].numericValue, confidence: 'estimated', source: 'Single simulated test run' };
      if (!metrics.inp && lab['total-blocking-time']) metrics.inp = { value: lab['total-blocking-time'].numericValue, confidence: 'estimated', source: 'Single simulated test run (Total Blocking Time used as a proxy for INP - lab tests cannot directly measure INP, which requires real interactions)' };
      if (!metrics.fcp && lab['first-contentful-paint']) metrics.fcp = { value: lab['first-contentful-paint'].numericValue / 1000, confidence: 'estimated', source: 'Single simulated test run' };
    }

    const enriched = {};
    for (const [key, info] of Object.entries(METRIC_INFO)) {
      if (!metrics[key]) continue;
      const m = metrics[key];
      enriched[key] = { ...info, value: Math.round(m.value * 100) / 100, status: statusFor(m.value, info.thresholds), confidence: m.confidence, dataSource: m.source };
    }

    const overallCategory = data.lighthouseResult?.categories?.performance?.score;
    return {
      available: true,
      performanceScore: overallCategory != null ? Math.round(overallCategory * 100) : null,
      metrics: enriched,
      hasFieldData: !!field,
      note: field ? 'Real user data is available for this site and was used where possible.' : 'This site doesn\'t have enough real-visitor traffic recorded by Google for field data, so lab (simulated single-run) data is shown instead - treat it as directional, not exact.'
    };
  } catch (e) {
    return { available: false, reason: `PageSpeed Insights request failed: ${e.response?.data?.error?.message || e.message}` };
  }
}

module.exports = { getCoreWebVitals, METRIC_INFO };
