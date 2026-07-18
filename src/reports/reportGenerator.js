const PDFDocument = require('pdfkit');

/**
 * Streams a PDF report built entirely from real analysis output (core score, checks,
 * recommendations). No content here is generated independently of the actual engine results.
 */
function generatePdfReport({ url, analysis, recommendations }, res) {
  const doc = new PDFDocument({ margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="seo-report-${sanitize(url)}.pdf"`);
  doc.pipe(res);

  doc.fontSize(20).text('SEO analysis report', { align: 'left' });
  doc.fontSize(10).fillColor('#666').text(url).moveDown(1);

  doc.fillColor('#000').fontSize(14).text(`Core score: ${analysis.coreScore} / 100`);
  doc.fontSize(9).fillColor('#666').text(analysis.coreScoreBasis).moveDown(1);

  doc.fillColor('#000').fontSize(13).text('Measured checks').moveDown(0.3);
  analysis.checks.forEach(c => {
    doc.fontSize(10).fillColor(statusColor(c.status))
      .text(`[${c.status.toUpperCase()}] ${c.category} - ${c.message} (score: ${c.score})`);
  });
  doc.moveDown(1);

  doc.fillColor('#000').fontSize(13).text('Estimated signals').moveDown(0.3);
  analysis.estimatedSignals.forEach(c => {
    doc.fontSize(10).fillColor(statusColor(c.status)).text(`[${c.status.toUpperCase()}] ${c.message}`);
  });
  doc.moveDown(1);

  doc.fillColor('#000').fontSize(13).text('Recommendations (ranked by impact)').moveDown(0.3);
  recommendations.coreIssues.forEach((r, i) => {
    doc.fontSize(10).fillColor('#000').text(`${i + 1}. ${r.action}`);
  });
  if (recommendations.estimatedIssues.length) {
    doc.moveDown(0.5).fontSize(10).fillColor('#666').text('Estimated-signal issues:');
    recommendations.estimatedIssues.forEach(r => doc.fontSize(9).fillColor('#666').text(`- ${r.action}`));
  }

  doc.moveDown(1).fontSize(8).fillColor('#999')
    .text(`Generated ${new Date().toISOString()}. All figures are directly measured from the live page at generation time, except items explicitly marked as estimated.`);

  doc.end();
}

function statusColor(status) {
  if (status === 'pass') return '#1e8a5f';
  if (status === 'warning') return '#a6740b';
  return '#c43d3d';
}

function sanitize(url) {
  return url.replace(/[^a-z0-9]/gi, '-').slice(0, 60);
}

module.exports = { generatePdfReport };
