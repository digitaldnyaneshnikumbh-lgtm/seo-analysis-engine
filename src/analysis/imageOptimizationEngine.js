const axios = require('axios');

const MODERN_FORMATS = ['.webp', '.avif'];
const RASTER_FORMATS = ['.jpg', '.jpeg', '.png', '.gif'];
const OVERSIZED_WARN_BYTES = 200 * 1024;
const OVERSIZED_FAIL_BYTES = 500 * 1024;
const MAX_IMAGES_TO_CHECK = 20;

function getExtension(url) {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = pathname.match(/\.[a-z0-9]+$/);
    return match ? match[0] : null;
  } catch (_) {
    return null;
  }
}

/** Real HEAD request to get actual file size and content type - no download of the full image needed. */
async function checkImageSize(url) {
  try {
    const res = await axios.head(url, { timeout: 5000, maxRedirects: 3 });
    const bytes = parseInt(res.headers['content-length'], 10);
    return { available: !isNaN(bytes), bytes: isNaN(bytes) ? null : bytes, contentType: res.headers['content-type'] || null };
  } catch (e) {
    return { available: false, reason: e.message };
  }
}

/**
 * Analyzes real page images for genuine optimization issues: missing width/height
 * (a real cause of layout shift), outdated formats (real, from the URL extension),
 * and oversized file sizes (real, from a live HEAD request - sample-checked, capped
 * to avoid making dozens of requests on image-heavy pages).
 */
async function analyzeImages(extracted, { maxImagesToCheck = MAX_IMAGES_TO_CHECK } = {}) {
  const images = extracted.images.list.filter(img => img.src);

  const missingDimensions = images.filter(img => !img.hasWidthHeight);
  const outdatedFormat = images.filter(img => {
    const ext = getExtension(img.src);
    return ext && RASTER_FORMATS.includes(ext);
  });

  const toCheck = images.slice(0, maxImagesToCheck);
  const sizeResults = await Promise.all(toCheck.map(async img => ({ img, size: await checkImageSize(img.src) })));

  const oversized = sizeResults
    .filter(r => r.size.available && r.size.bytes >= OVERSIZED_WARN_BYTES)
    .map(r => ({ src: r.img.src, bytes: r.size.bytes, severity: r.size.bytes >= OVERSIZED_FAIL_BYTES ? 'fail' : 'warning' }));

  const totalCheckedBytes = sizeResults.filter(r => r.size.available).reduce((s, r) => s + r.size.bytes, 0);

  return {
    totalImages: images.length,
    checked: toCheck.length,
    checkedNote: images.length > maxImagesToCheck ? `Sample-checked the first ${maxImagesToCheck} of ${images.length} images for file size.` : `All ${images.length} images checked for file size.`,
    missingDimensions: { count: missingDimensions.length, examples: missingDimensions.slice(0, 5).map(i => i.src) },
    outdatedFormat: { count: outdatedFormat.length, examples: outdatedFormat.slice(0, 5).map(i => i.src) },
    oversized,
    totalCheckedBytes
  };
}

module.exports = { analyzeImages };
