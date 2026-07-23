const PDFDocument = require('pdfkit');

const INK = '#12181F', INK_SOFT = '#57626D', LINE = '#D7DBE0';
const PASS = '#1E8A5F', WARN = '#A6740B', FAIL = '#C43D3D';
const PASS_BG = '#E7F4EE', WARN_BG = '#FBF3E1', FAIL_BG = '#FBEAEA';

function statusColor(status) { return status === 'pass' ? PASS : status === 'warning' ? WARN : FAIL; }
function statusBg(status) { return status === 'pass' ? PASS_BG : status === 'warning' ? WARN_BG : FAIL_BG; }
function scoreColor(score) { if (score >= 90) return PASS; if (score >= 50) return WARN; return FAIL; }

const MARGIN = 50, PAGE_W = 612, CONTENT_W = PAGE_W - MARGIN * 2;

function ensureSpace(doc, needed) {
  if (doc.y + needed > doc.page.height - MARGIN) doc.addPage();
}

function sectionTitle(doc, text) {
  ensureSpace(doc, 40);
  doc.moveDown(0.6);
  doc.fontSize(11).fillColor(INK_SOFT).font('Helvetica-Bold').text(text.toUpperCase(), { characterSpacing: 0.5 });
  const y = doc.y + 2;
  doc.moveTo(MARGIN, y).lineTo(MARGIN + CONTENT_W, y).strokeColor(LINE).lineWidth(1).stroke();
  doc.moveDown(0.6);
}

/** Draws a status badge (colored rounded box) + message + a mini score bar - a real vector visual, not text. */
function checkRow(doc, c) {
  ensureSpace(doc, 30);
  const y = doc.y;
  const color = statusColor(c.status);
  // status pill
  doc.roundedRect(MARGIN, y, 46, 15, 3).fill(statusBg(c.status));
  doc.fontSize(7).fillColor(color).font('Helvetica-Bold').text(c.status.toUpperCase(), MARGIN, y + 4, { width: 46, align: 'center' });
  // message
  doc.fontSize(9.5).fillColor(INK).font('Helvetica').text(c.message, MARGIN + 56, y + 2, { width: CONTENT_W - 56 - 90 });
  const textEndY = doc.y;
  // mini score bar
  const barX = MARGIN + CONTENT_W - 70, barY = y + 3, barW = 50, barH = 6;
  doc.roundedRect(barX, barY, barW, barH, 3).fill(LINE);
  doc.roundedRect(barX, barY, Math.max(2, (c.score / 100) * barW), barH, 3).fill(scoreColor(c.score));
  doc.fontSize(8.5).fillColor(scoreColor(c.score)).font('Helvetica-Bold').text(String(c.score), barX + barW + 6, barY - 1);
  doc.y = Math.max(textEndY, y + 20) + 6;
}

function recRow(doc, rank, r) {
  ensureSpace(doc, 26);
  const y = doc.y;
  doc.roundedRect(MARGIN, y, 20, 16, 8).fill('#12181F');
  doc.fontSize(8).fillColor('#fff').font('Helvetica-Bold').text(String(rank), MARGIN, y + 4, { width: 20, align: 'center' });
  doc.fontSize(9.5).fillColor(INK).font('Helvetica').text(r.action, MARGIN + 30, y + 2, { width: CONTENT_W - 30 });
  doc.y += 8;
}

/** Draws a horizontal score gauge - a real filled bar proportional to the score, not just a printed number. */
function scoreGauge(doc, score, label) {
  const y = doc.y;
  const barW = CONTENT_W, barH = 22;
  doc.roundedRect(MARGIN, y, barW, barH, 6).fill('#E4E7EB');
  doc.roundedRect(MARGIN, y, Math.max(6, (score / 100) * barW), barH, 6).fill(scoreColor(score));
  doc.fontSize(11).fillColor('#fff').font('Helvetica-Bold').text(`${score} / 100`, MARGIN + 10, y + 5);
  doc.y = y + barH + 6;
  doc.fontSize(9).fillColor(INK_SOFT).font('Helvetica').text(label, MARGIN, doc.y, { width: CONTENT_W });
}

/**
 * Streams a visual PDF report built entirely from real analysis output.
 * Every shape (gauge fill %, bar lengths, status colors) is driven directly by real scores -
 * nothing here is decorative filler unconnected to the actual data.
 */
function generatePdfReport({ url, analysis, recommendations }, res) {
  const doc = new PDFDocument({ margin: MARGIN, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="seo-report-${sanitize(url)}.pdf"`);
  doc.pipe(res);

  doc.fontSize(20).fillColor(INK).font('Helvetica-Bold').text('SEO Analysis Report');
  doc.fontSize(10).fillColor(INK_SOFT).font('Helvetica').text(url);
  doc.moveDown(1);

  scoreGauge(doc, analysis.coreScore, analysis.coreScoreBasis);

  sectionTitle(doc, 'Detailed checks');
  analysis.checks.forEach(c => checkRow(doc, c));

  sectionTitle(doc, 'Estimated signals');
  analysis.estimatedSignals.forEach(c => checkRow(doc, c));

  sectionTitle(doc, 'What to fix, in order');
  const allRecs = [...recommendations.coreIssues, ...recommendations.estimatedIssues];
  if (allRecs.length) allRecs.forEach((r, i) => recRow(doc, i + 1, r));
  else { doc.fontSize(10).fillColor(INK_SOFT).text('No issues found.'); }

  doc.moveDown(1.5);
  doc.fontSize(7.5).fillColor('#999').font('Helvetica')
    .text(`Generated ${new Date().toISOString()}. All figures are directly measured from the live page at generation time, except items explicitly marked as estimated.`, { width: CONTENT_W });

  doc.end();
}

function sanitize(url) {
  return url.replace(/[^a-z0-9]/gi, '-').slice(0, 60);
}

module.exports = { generatePdfReport };
