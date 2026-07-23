/**
 * Real, measurable accessibility checks derived directly from HTML structure.
 * Deliberately excludes color contrast checking - that requires computing actual
 * rendered styles (including from external stylesheets), which needs a real browser
 * rendering engine. Attempting it via static HTML parsing would produce unreliable
 * results presented as measurements, which this project does not do.
 */

function checkHeadingOrder(headingSequence) {
  const skips = [];
  let lastLevel = 0;
  for (const h of headingSequence) {
    if (lastLevel > 0 && h.level > lastLevel + 1) {
      skips.push({ from: lastLevel, to: h.level, text: h.text });
    }
    lastLevel = h.level;
  }
  const score = skips.length === 0 ? 100 : Math.max(0, 100 - skips.length * 25);
  return {
    id: 'heading_order', label: 'Heading order (no skipped levels)',
    value: skips.length === 0 ? 'No skips found' : `${skips.length} skip(s) found`,
    score, status: score === 100 ? 'pass' : score >= 50 ? 'warning' : 'fail',
    examples: skips.slice(0, 5),
    message: skips.length === 0
      ? 'Heading levels go in order with no skips.'
      : `Found ${skips.length} place(s) where heading levels jump (e.g. H1 straight to H3) - this can confuse screen reader users navigating by heading.`
  };
}

function checkFormLabels(formInputs) {
  if (!formInputs.length) return { id: 'form_labels', label: 'Form field labels', value: 'No form fields on page', score: 100, status: 'pass', message: 'No form fields found on this page.' };
  const labeled = formInputs.filter(f => f.hasLabel).length;
  const score = Math.round((labeled / formInputs.length) * 100);
  return {
    id: 'form_labels', label: 'Form field labels',
    value: `${labeled}/${formInputs.length} fields labeled`,
    score, status: score === 100 ? 'pass' : score >= 50 ? 'warning' : 'fail',
    message: score === 100
      ? 'Every form field has an associated label.'
      : `${formInputs.length - labeled} form field(s) have no label - screen reader users won't know what to enter.`
  };
}

function checkLandmarks(landmarks) {
  const present = Object.values(landmarks).filter(Boolean).length;
  const score = Math.round((present / 4) * 100);
  const missing = Object.entries(landmarks).filter(([, v]) => !v).map(([k]) => k);
  return {
    id: 'landmarks', label: 'Page landmark regions',
    value: `${present}/4 present`,
    score, status: score === 100 ? 'pass' : score >= 50 ? 'warning' : 'fail',
    message: present === 4
      ? 'Page has header, nav, main, and footer landmarks - easy to navigate by screen reader.'
      : `Missing landmark region(s): ${missing.join(', ')}. These help screen reader users jump directly to key page areas.`
  };
}

function checkInteractiveText(interactiveElements) {
  if (!interactiveElements.length) return { id: 'interactive_text', label: 'Buttons & links have accessible text', value: 'None found', score: 100, status: 'pass', message: 'No interactive elements found.' };
  const withText = interactiveElements.filter(e => e.hasAccessibleText).length;
  const score = Math.round((withText / interactiveElements.length) * 100);
  const missing = interactiveElements.length - withText;
  return {
    id: 'interactive_text', label: 'Buttons & links have accessible text',
    value: `${withText}/${interactiveElements.length} have text`,
    score, status: score === 100 ? 'pass' : score >= 70 ? 'warning' : 'fail',
    message: missing === 0
      ? 'Every button and link has readable text or an aria-label.'
      : `${missing} button(s)/link(s) have no visible text, aria-label, or title - likely icon-only controls screen readers can't interpret.`
  };
}

function analyzeAccessibility(extracted) {
  const checks = [
    checkHeadingOrder(extracted.headingSequence),
    checkFormLabels(extracted.formInputs),
    checkLandmarks(extracted.landmarks),
    checkInteractiveText(extracted.interactiveElements)
  ];
  const overallScore = Math.round(checks.reduce((s, c) => s + c.score, 0) / checks.length);
  return {
    overallScore,
    checks,
    excludedNote: 'Color contrast is not checked here - accurately measuring it requires rendering the page with a real browser to compute final on-screen colors (including from external CSS), which static HTML parsing cannot reliably do.'
  };
}

module.exports = { analyzeAccessibility };
