const cheerio = require('cheerio');

/**
 * Extracts structured, directly-observable SEO data from raw HTML.
 * Every field here is parsed from the actual document - nothing invented.
 */
function extract(html, pageUrl) {
  const $ = cheerio.load(html);
  const origin = safeOrigin(pageUrl);

  const headings = {};
  for (let level = 1; level <= 6; level++) {
    headings[`h${level}`] = $(`h${level}`)
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean);
  }

  const images = $('img').map((_, el) => {
    const src = $(el).attr('src') || null;
    const alt = $(el).attr('alt');
    return { src, alt: alt !== undefined ? alt : null, hasAlt: !!(alt && alt.trim()) };
  }).get();

  const allLinks = $('a[href]').map((_, el) => $(el).attr('href')).get();
  const { internal, external } = classifyLinks(allLinks, origin);

  const $body = $('body').clone();
  $body.find('script, style, noscript, template').remove();
  const bodyText = $body.text().replace(/\s+/g, ' ').trim();
  const wordCount = bodyText ? bodyText.split(' ').filter(Boolean).length : 0;

  const jsonLdTypes = $('script[type="application/ld+json"]').map((_, el) => {
    try {
      const parsed = JSON.parse($(el).contents().text());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      return items.map(i => i['@type']).flat().filter(Boolean);
    } catch (_) {
      return [];
    }
  }).get().flat();

  return {
    title: {
      text: $('title').first().text().trim() || null,
      length: $('title').first().text().trim().length
    },
    metaDescription: {
      text: $('meta[name="description"]').attr('content')?.trim() || null,
      length: ($('meta[name="description"]').attr('content')?.trim() || '').length
    },
    metaKeywords: $('meta[name="keywords"]').attr('content')?.trim() || null,
    canonical: $('link[rel="canonical"]').attr('href') || null,
    robotsMeta: $('meta[name="robots"]').attr('content') || null,
    viewportMeta: $('meta[name="viewport"]').attr('content') || null,
    lang: $('html').attr('lang') || null,
    charset: $('meta[charset]').attr('charset') || $('meta[http-equiv="Content-Type"]').attr('content') || null,
    headings: {
      counts: Object.fromEntries(Object.entries(headings).map(([k, v]) => [k, v.length])),
      values: headings
    },
    images: {
      total: images.length,
      missingAlt: images.filter(img => !img.hasAlt).length,
      list: images
    },
    links: {
      totalCount: allLinks.length,
      internalCount: internal.length,
      externalCount: external.length,
      internal,
      external
    },
    structuredData: {
      jsonLdCount: $('script[type="application/ld+json"]').length,
      jsonLdTypes: [...new Set(jsonLdTypes)],
      hasOpenGraph: $('meta[property^="og:"]').length > 0,
      hasTwitterCard: $('meta[name^="twitter:"]').length > 0
    },
    content: {
      wordCount,
      text: bodyText,
      htmlLength: html.length
    },
    articleModifiedTime: $('meta[property="article:modified_time"]').attr('content') || null,
    authorMeta: $('meta[name="author"]').attr('content') || null
  };
}

function classifyLinks(hrefs, origin) {
  const internal = [];
  const external = [];
  for (const href of hrefs) {
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      continue;
    }
    try {
      const resolved = new URL(href, origin);
      if (origin && resolved.origin === origin) {
        internal.push(resolved.href);
      } else {
        external.push(resolved.href);
      }
    } catch (_) {
      // unparseable href, skip
    }
  }
  return { internal, external };
}

function safeOrigin(url) {
  try {
    return new URL(url).origin;
  } catch (_) {
    return null;
  }
}

module.exports = { extract };
