const Product = require('../models/Product');
const VisitPlace = require('../models/VisitPlace');
const { buildCategoryTree } = require('./subcategoryController');

/**
 * Unified search across products, categories and Visit Taxila content.
 *
 *   GET /api/search/suggest?q=   -> up to 10 mixed autocomplete results
 *   GET /api/search?q=&page=     -> full results for the search page
 *
 * Every query word must match somewhere in a record (AND). If that finds
 * nothing, misspelt words are corrected against the site's own vocabulary,
 * and finally the search is retried matching any word (OR).
 */

const MAX_SUGGESTIONS = 10;
const MAX_QUERY_LENGTH = 100;
const MAX_TOKENS = 8;

// Slots each type is guaranteed (when it has matches) before the remaining
// slots go to the best-scoring leftovers.
const RESERVED_SLOTS = { product: 5, category: 2, visit: 3 };

const STOP_WORDS = new Set(['a', 'an', 'and', 'the', 'of', 'for', 'in', 'on', 'to', 'with', 'by']);

// Scores for where in a word a search token matched.
const EXACT_WORD = 1;
const WORD_START = 0.8;
const INSIDE_WORD = 0.5;

// The tours page is a static route rather than a database record.
const TOURS_PAGE = {
  id: 'visit-taxila',
  title: 'Visit Taxila',
  subtitle: 'Guided heritage tours of ancient Taxila',
  image: null,
  url: '/visit-taxila',
  keywords: ['tours', 'tourism', 'travel', 'guide', 'guided', 'sightseeing', 'heritage', 'trip', 'unesco', 'museum']
};

// ----------------------------------------------------------------
// Query parsing
// ----------------------------------------------------------------

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex source matching the singular and plural forms of a word. */
const stemPattern = (word) => {
  if (word.length > 4 && word.endsWith('ies')) return `${escapeRegex(word.slice(0, -3))}(?:y|ie)`;
  if (word.length > 4 && word.endsWith('y')) return `${escapeRegex(word.slice(0, -1))}(?:y|ie)`;
  if (word.length > 4 && /(x|ch|sh|ss)es$/.test(word)) return escapeRegex(word.slice(0, -2));
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return escapeRegex(word.slice(0, -1));
  return escapeRegex(word);
};

const normalizeText = (raw) => (
  (typeof raw === 'string' ? raw : '')
    .normalize('NFKC')
    .toLowerCase()
    .slice(0, MAX_QUERY_LENGTH)
    .trim()
);

const splitWords = (text) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const parseQuery = (raw) => {
  const words = [...new Set(splitWords(normalizeText(raw)))];
  const meaningful = words.filter((w) => w.length > 1 && !STOP_WORDS.has(w));
  const tokens = (meaningful.length > 0 ? meaningful : words).slice(0, MAX_TOKENS).map((word) => {
    const stem = stemPattern(word);
    // Short words only match at the start of a word, so "art" does not
    // match "heart" and "tours" does not match "contour".
    const anchored = /^[a-z0-9]{1,4}$/.test(stem);
    return {
      word,
      mongo: new RegExp(anchored ? `\\b${stem}` : stem, 'i'),
      inside: anchored ? null : new RegExp(stem, 'iu'),
      start: new RegExp(`(?<![\\p{L}\\p{N}])${stem}`, 'iu'),
      exact: new RegExp(`(?<![\\p{L}\\p{N}])${stem}(?:e?s)?(?![\\p{L}\\p{N}])`, 'iu')
    };
  });

  const phrase = words.length > 0
    ? new RegExp(words.map(stemPattern).join('(?:e?s)?[^\\p{L}\\p{N}]+'), 'iu')
    : null;

  return { words, tokens, phrase };
};

// ----------------------------------------------------------------
// Scoring
// ----------------------------------------------------------------

const tokenQuality = (token, text) => {
  if (token.exact.test(text)) return EXACT_WORD;
  if (token.start.test(text)) return WORD_START;
  if (token.inside && token.inside.test(text)) return INSIDE_WORD;
  return 0;
};

/**
 * fields: [[text, weight], ...]. `title` earns a bonus when it contains
 * the whole phrase, growing with how much of the title the phrase covers.
 */
const scoreRecord = (query, title, fields) => {
  let total = 0;
  let matched = 0;

  for (const token of query.tokens) {
    let best = 0;
    for (const [text, weight] of fields) {
      if (text) best = Math.max(best, weight * tokenQuality(token, text));
    }
    if (best > 0) matched += 1;
    total += best;
  }

  let score = total / query.tokens.length;
  const phraseMatch = query.phrase && title ? title.match(query.phrase) : null;
  if (phraseMatch) {
    score += 20 + 40 * (phraseMatch[0].length / title.length);
  }
  return { score, matched };
};

const byScore = (a, b) => b.score - a.score;

// ----------------------------------------------------------------
// Categories + Visit Taxila (small sets, kept in memory for a minute)
// ----------------------------------------------------------------

const CONTENT_TTL_MS = 60 * 1000;
let contentCache = { expires: 0, promise: null };

const loadContent = () => {
  if (contentCache.promise && Date.now() < contentCache.expires) return contentCache.promise;

  const promise = Promise.all([
    buildCategoryTree(),
    VisitPlace.find({ isActive: { $ne: false } })
      .select('name slug description image tourCategory metaKeywords attractions location')
      .lean()
  ]).then(([{ tree }, places]) => ({ tree, places }));

  contentCache = { expires: Date.now() + CONTENT_TTL_MS, promise };
  promise.catch(() => { contentCache = { expires: 0, promise: null }; });
  return promise;
};

// ----------------------------------------------------------------
// Spelling correction
// ----------------------------------------------------------------

const VOCABULARY_TTL_MS = 5 * 60 * 1000;
let vocabularyCache = { expires: 0, promise: null };

/** Map of word -> how often it is used in titles, keywords and names. */
const buildVocabulary = async () => {
  const [products, { tree, places }] = await Promise.all([
    Product.find({ isActive: true }).select('title keywords categories subcategory').lean(),
    loadContent()
  ]);
  const counts = new Map();
  const add = (text) => splitWords(normalizeText(text)).forEach((word) => {
    if (word.length >= 3 && !/\d/.test(word)) counts.set(word, (counts.get(word) || 0) + 1);
  });

  products.forEach((p) => [p.title, p.subcategory, ...(p.keywords || []), ...(p.categories || [])].forEach(add));
  tree.forEach((c) => [c.name, ...(c.children || []).map((child) => child.name)].forEach(add));
  places.forEach((p) => [p.name, ...(p.attractions || []), ...(p.metaKeywords || [])].forEach(add));
  [TOURS_PAGE.title, ...TOURS_PAGE.keywords].forEach(add);
  return counts;
};

const loadVocabulary = () => {
  if (vocabularyCache.promise && Date.now() < vocabularyCache.expires) return vocabularyCache.promise;
  const promise = buildVocabulary();
  vocabularyCache = { expires: Date.now() + VOCABULARY_TTL_MS, promise };
  promise.catch(() => { vocabularyCache = { expires: 0, promise: null }; });
  return promise;
};

/** Edit distance where swapping two neighbouring letters counts as one. */
const editDistance = (a, b) => {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
};

/** Closest vocabulary word, or the word itself if it is known or too far off. */
const correctWord = (word, vocabulary) => {
  if (word.length < 4 || /\d/.test(word)) return word;
  const allowed = word.length >= 7 ? 2 : 1;
  let best = null;

  for (const [candidate, count] of vocabulary) {
    if (candidate.includes(word)) return word;
    if (Math.abs(candidate.length - word.length) <= allowed) {
      const distance = editDistance(word, candidate);
      if (distance <= allowed && (!best || distance < best.distance
        || (distance === best.distance && count > best.count))) {
        best = { candidate, distance, count };
      }
    }
  }
  return best ? best.candidate : word;
};

/** A similar, commonly used word for one that does match: "budha" -> "buddha". */
const spellingVariant = (word, vocabulary) => {
  if (word.length < 5) return word;
  let best = null;
  for (const [candidate, count] of vocabulary) {
    const isSimilar = candidate.length >= 5 && count >= 3
      && !candidate.includes(word) && !word.includes(candidate)
      && Math.abs(candidate.length - word.length) <= 1
      && editDistance(word, candidate) === 1;
    if (isSimilar && (!best || count > best.count)) best = { candidate, count };
  }
  return best ? best.candidate : word;
};

const correctQuery = async (query) => {
  const vocabulary = await loadVocabulary();
  const meaningful = new Set(query.tokens.map((t) => t.word));
  const original = query.words.join(' ');
  const corrected = query.words
    .map((word) => (meaningful.has(word) ? correctWord(word, vocabulary) : word))
    .join(' ');
  return corrected === original ? null : { text: corrected, query: parseQuery(corrected) };
};

/** "featuredProducts" -> "Featured Products" */
const displayName = (name) =>
  String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());

const truncate = (text, max = 90) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max).replace(/\s+\S*$/, '')}…` : clean;
};

const matchCategories = (query, tree, minMatched) => {
  const results = [];
  const consider = (title, context, item) => {
    const { score, matched } = scoreRecord(query, title, [[title, 45], [context, 15]]);
    if (matched >= minMatched) results.push({ type: 'category', title, score, ...item });
  };

  for (const parent of tree) {
    const parentName = displayName(parent.name);
    consider(parentName, '', {
      id: parent.slug,
      subtitle: 'Category',
      url: `/category/${parent.slug}`
    });
    for (const child of parent.children || []) {
      consider(child.name, parentName, {
        id: `${parent.slug}/${child.slug}`,
        subtitle: `in ${parentName}`,
        url: `/category/${parent.slug}?sub=${child.slug}`
      });
    }
  }
  return results.sort(byScore);
};

const toPlaceSuggestion = (place, score) => ({
  type: 'visit',
  id: String(place._id),
  title: place.name,
  subtitle: truncate(place.description),
  image: place.image || null,
  url: `/tour/${place.slug || place._id}`,
  score
});

const matchPlaces = (query, places, minMatched) => {
  const results = [];

  for (const place of places) {
    const { score, matched } = scoreRecord(query, place.name, [
      [place.name, 45],
      [place.tourCategory, 20],
      [(place.metaKeywords || []).join(' | '), 18],
      [(place.attractions || []).join(' | '), 18],
      [place.location?.address, 12],
      [place.description, 8]
    ]);
    if (matched >= minMatched) {
      results.push(toPlaceSuggestion(place, score));
    }
  }

  const { keywords, ...page } = TOURS_PAGE;
  const { score, matched } = scoreRecord(query, page.title, [
    [page.title, 45],
    [page.subtitle, 20],
    [keywords.join(' | '), 18]
  ]);
  if (matched >= minMatched) results.push({ type: 'visit', ...page, score });

  return results.sort(byScore);
};

// ----------------------------------------------------------------
// Products
// ----------------------------------------------------------------

const PRODUCT_FIELDS = [
  'title', 'seoTitle', 'keywords', 'categories', 'subcategory', 'shortDescription', 'description'
];

const matchProducts = async (query, matchAny) => {
  const perToken = query.tokens.map((t) => ({
    $or: PRODUCT_FIELDS.map((field) => ({ [field]: t.mongo }))
  }));

  const docs = await Product.find({ isActive: true, [matchAny ? '$or' : '$and']: perToken })
    .select('title seoTitle seoDescription keywords categories subcategory shortDescription slug image createdAt price isSoldOut rating reviewCount')
    .sort({ createdAt: -1 })
    .lean();

  return docs
    .map((doc) => {
      const { score } = scoreRecord(query, doc.title, [
        [doc.title, 45],
        [doc.seoTitle, 28],
        [(doc.categories || []).join(' | '), 25],
        [doc.subcategory, 25],
        [(doc.keywords || []).join(' | '), 20],
        [doc.shortDescription, 10]
      ]);
      return { doc, score };
    })
    .sort(byScore); // stable: newest first among equals
};

const toProductSuggestion = ({ doc, score }) => ({
  type: 'product',
  id: String(doc._id),
  title: doc.title,
  subtitle: displayName(doc.subcategory || doc.categories?.[0] || ''),
  image: doc.image,
  url: `/product/${doc.slug || doc._id}`,
  score
});

const toProductCard = ({ doc }) => ({
  _id: doc._id,
  title: doc.title,
  slug: doc.slug,
  image: doc.image,
  categories: doc.categories || [],
  subcategory: doc.subcategory,
  shortDescription: doc.shortDescription,
  seoDescription: doc.seoDescription,
  price: doc.price,
  isSoldOut: Boolean(doc.isSoldOut),
  rating: doc.rating ?? null,
  reviewCount: doc.reviewCount || 0
});

// ----------------------------------------------------------------
// Combined
// ----------------------------------------------------------------

const countMatches = (found) => found.products.length + found.categories.length + found.places.length;

const findMatches = async (query, matchAny) => {
  const minMatched = matchAny ? 1 : query.tokens.length;
  const [products, { tree, places }] = await Promise.all([
    matchProducts(query, matchAny),
    loadContent()
  ]);
  return {
    products,
    categories: matchCategories(query, tree, minMatched),
    places: matchPlaces(query, places, minMatched)
  };
};

/** Returns the matches plus the query and spelling that produced them. */
const runSearch = async (query) => {
  let found = await findMatches(query, false);
  if (countMatches(found) > 0) return { found, query, correctedQuery: null };

  const correction = await correctQuery(query);
  const active = correction ? correction.query : query;
  const correctedQuery = correction ? correction.text : null;

  if (correction) found = await findMatches(active, false);
  if (countMatches(found) === 0 && active.tokens.length > 1) found = await findMatches(active, true);
  return { found, query: active, correctedQuery };
};

/** The catalogue has many products sharing a name; suggest each name once. */
const uniqueTitles = (products) => {
  const seen = new Set();
  return products.filter(({ doc }) => {
    const title = doc.title.trim().toLowerCase();
    if (seen.has(title)) return false;
    seen.add(title);
    return true;
  });
};

/** Mix the three types into at most MAX_SUGGESTIONS, grouped by type. */
const mixSuggestions = ({ products, categories, places }) => {
  const pools = {
    product: products.slice(0, MAX_SUGGESTIONS).map(toProductSuggestion),
    category: categories.slice(0, MAX_SUGGESTIONS),
    visit: places.slice(0, MAX_SUGGESTIONS)
  };

  const picked = [];
  const leftovers = [];
  Object.entries(pools).forEach(([type, pool]) => {
    picked.push(...pool.slice(0, RESERVED_SLOTS[type]));
    leftovers.push(...pool.slice(RESERVED_SLOTS[type]));
  });
  leftovers.sort(byScore);
  picked.push(...leftovers.slice(0, MAX_SUGGESTIONS - picked.length));

  // Small groups first, so a few categories or destinations are not pushed
  // out of sight by a long product list. Best match first inside each group.
  return Object.keys(pools)
    .map((type) => picked.filter((item) => item.type === type).sort(byScore))
    .filter((group) => group.length > 0)
    .sort((a, b) => a.length - b.length || b[0].score - a[0].score)
    .flat();
};

/** Add the matches of a looser search, ranked below the ones already found. */
const extendMatches = (found, extra) => {
  const extend = (list, more, idOf) => {
    const seen = new Set(list.map(idOf));
    return [
      ...list,
      ...more.filter((item) => !seen.has(idOf(item))).map((item) => ({ ...item, score: item.score * 0.2 }))
    ];
  };
  return {
    products: uniqueTitles(extend(found.products, extra.products, ({ doc }) => String(doc._id))),
    categories: extend(found.categories, extra.categories, (c) => c.id),
    places: extend(found.places, extra.places, (p) => p.id)
  };
};

/** Other destinations, or other products of the best match's category. */
const relatedSuggestions = async (found, picked) => {
  const taken = new Set(picked.map((item) => item.title.toLowerCase()));
  const wanted = MAX_SUGGESTIONS - picked.length;
  const [product] = found.products;
  const [place] = found.places;
  let pool = [];

  if (place && (!product || place.score > product.score)) {
    const { places } = await loadContent();
    pool = places.map((p) => toPlaceSuggestion(p, 0));
  } else if (product) {
    const docs = await Product.find({ isActive: true, categories: { $in: product.doc.categories } })
      .select('title categories subcategory slug image')
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    pool = docs.map((doc) => toProductSuggestion({ doc, score: 0 }));
  }

  const related = [];
  for (const item of pool) {
    const title = item.title.trim().toLowerCase();
    if (related.length < wanted && !taken.has(title)) {
      taken.add(title);
      related.push({ ...item, related: true });
    }
  }
  return related;
};

/**
 * Build the suggestion list. When direct matches do not fill it, widen in
 * steps: some of the words, then spelling variants, then related items
 * (flagged, so the dropdown can label them).
 */
const buildSuggestions = async (found, query) => {
  let pool = { ...found, products: uniqueTitles(found.products) };
  const isShort = () => countMatches(pool) < MAX_SUGGESTIONS;

  if (countMatches(pool) === 0) return [];
  if (isShort() && query.tokens.length > 1) {
    pool = extendMatches(pool, await findMatches(query, true));
  }
  if (isShort()) {
    const vocabulary = await loadVocabulary();
    const original = query.words.join(' ');
    const variant = query.words.map((word) => spellingVariant(word, vocabulary)).join(' ');
    if (variant !== original) pool = extendMatches(pool, await findMatches(parseQuery(variant), false));
  }

  const picked = mixSuggestions(pool);
  return picked.length < MAX_SUGGESTIONS
    ? [...picked, ...await relatedSuggestions(pool, picked)]
    : picked;
};

const withoutScore = ({ score, ...item }) => item;

const suggest = async (req, res) => {
  try {
    const query = parseQuery(req.query.q);
    if (query.tokens.length === 0) return res.json({ results: [], total: 0 });

    const { found, query: active, correctedQuery } = await runSearch(query);
    res.json({
      results: (await buildSuggestions(found, active)).map(withoutScore),
      total: countMatches(found),
      correctedQuery
    });
  } catch (error) {
    console.error('search suggest error:', error);
    res.status(500).json({ message: 'Search is temporarily unavailable' });
  }
};

const search = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 24));
    const query = parseQuery(req.query.q);
    if (query.tokens.length === 0) {
      return res.json({ products: [], categories: [], places: [], total: 0, page, hasMore: false });
    }

    const { found: { products, categories, places }, correctedQuery } = await runSearch(query);
    const end = page * limit;

    res.json({
      products: products.slice(end - limit, end).map(toProductCard),
      categories: categories.map(withoutScore),
      places: places.map(withoutScore),
      total: products.length,
      correctedQuery,
      page,
      hasMore: end < products.length
    });
  } catch (error) {
    console.error('search error:', error);
    res.status(500).json({ message: 'Search is temporarily unavailable' });
  }
};

module.exports = { suggest, search };
