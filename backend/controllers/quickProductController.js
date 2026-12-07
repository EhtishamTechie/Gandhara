const Product = require('../models/Product');
const Subcategory = require('../models/Subcategory');
const CategoryOrder = require('../models/CategoryOrder');
const apiCache = require('../middleware/apiCacheMiddleware');
const { generateProductSlug, ensureUniqueSlug } = require('../utils/slugGenerator');
const { autoGenerateProductSEO } = require('../utils/seoUtils');
const { processProductImage, saveProductImage, writeAvifCopies, removeProductImage } = require('../utils/productImage');

/**
 * Quick product posting for the simple admin screen: photo, name,
 * description, optional stone type and price, category and subcategory.
 * Keywords, SEO fields and the slug are generated here.
 */

const HIDDEN_CATEGORIES = new Set(['featuredProducts']);
const LIMITS = { title: 120, description: 5000, stoneType: 60, category: 80, subcategory: 80 };
// Common carving materials, offered after the stone types already in use
const BASE_STONE_TYPES = ['Marble', 'Grey Schist', 'Sandstone', 'Soapstone', 'Onyx', 'Granite', 'Limestone', 'Basalt', 'Jade', 'Lapis Lazuli', 'Himalayan Salt'];

const clean = (value, max) => String(value ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .trim()
  .slice(0, max);
const cleanName = (value, max) => clean(value, max).replace(/\s+/g, ' ');
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toSlug = (text) => text.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
const fileSlug = (text) => toSlug(text).slice(0, 60).replace(/-$/, '') || 'product';
const badRequest = (res, message) => res.status(400).json({ success: false, message });

/** Ranks matches: starts with the query, then a word starts with it, then contains it. */
const rank = (text, query) => {
  const lower = text.toLowerCase();
  if (lower.startsWith(query)) return 0;
  if (new RegExp(`\\b${escapeRegex(query)}`).test(lower)) return 1;
  return 2;
};
const topMatches = (values, query, limit = 5) => {
  const seen = new Set();
  return values
    .filter((v) => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()))
    .map((v, i) => ({ v, r: rank(v, query), i }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.v);
};

/** Existing category name with the same spelling ignoring case, if any. */
const resolveCategory = async (name) => {
  const doc = await CategoryOrder.findOne({ configKey: 'main' }, { categories: 1 }).lean();
  const existing = (doc?.categories || []).find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (existing) return { name: existing.name, isNew: false };
  const used = await Product.findOne({ categories: new RegExp(`^${escapeRegex(name)}$`, 'i') }, { categories: 1 }).lean();
  const usedName = used?.categories.find((c) => c.toLowerCase() === name.toLowerCase());
  return { name: usedName || name, isNew: !usedName };
};

/** Same spelling as a stone type already in use or in the common list. */
const resolveStoneType = async (name) => {
  if (!name) return '';
  const used = await Product.findOne({ stoneType: new RegExp(`^${escapeRegex(name)}$`, 'i') }, { stoneType: 1 }).lean();
  return used?.stoneType || BASE_STONE_TYPES.find((s) => s.toLowerCase() === name.toLowerCase()) || name;
};

const resolveSubcategory = async (parent, name) => {
  const existing = await Subcategory.findOne({ parentCategoryName: parent, name: new RegExp(`^${escapeRegex(name)}$`, 'i') }, { name: 1 }).lean();
  return existing ? existing.name : name;
};

/** POST /api/admin/quick-product — multipart: image + fields (+ crop JSON). */
const createQuickProduct = async (req, res) => {
  const title = cleanName(req.body.title, LIMITS.title);
  const description = clean(req.body.description, LIMITS.description);
  const stoneTypeInput = cleanName(req.body.stoneType, LIMITS.stoneType);
  const categoryInput = cleanName(req.body.category, LIMITS.category);
  const subcategoryInput = cleanName(req.body.subcategory, LIMITS.subcategory);
  const priceText = clean(req.body.price, 20);

  if (!req.file) return badRequest(res, 'Please add a photo.');
  if (title.length < 3) return badRequest(res, 'Please enter the product name.');
  if (description.length < 10) return badRequest(res, 'Please write a short description (at least 10 characters).');
  if (!categoryInput || HIDDEN_CATEGORIES.has(categoryInput)) return badRequest(res, 'Please choose a category.');
  const price = priceText === '' ? 0 : Number(priceText);
  if (!Number.isFinite(price) || price < 0 || price > 10000000) return badRequest(res, 'Please enter a valid price, or leave it empty for "Price on request".');

  let crop = null;
  try {
    crop = req.body.crop ? JSON.parse(req.body.crop) : null;
  } catch {
    crop = null; // a centred square is used instead
  }

  let storedPath = null;
  try {
    const image = await processProductImage(req.file.buffer, crop);
    req.file.buffer = null; // the original is not kept anywhere

    const category = await resolveCategory(categoryInput);
    const [subcategory, stoneType] = await Promise.all([
      subcategoryInput ? resolveSubcategory(category.name, subcategoryInput) : '',
      resolveStoneType(stoneTypeInput)
    ]);

    const keywords = [...new Set([title, category.name, subcategory, stoneType, stoneType && `${stoneType} ${category.name}`, 'Gandhara Arts', 'Taxila stone craft']
      .filter(Boolean)
      .map((k) => k.toLowerCase()))];
    const data = {
      title,
      description,
      stoneType,
      price,
      categories: [category.name],
      subcategory,
      keywords
    };

    storedPath = await saveProductImage(image.jpeg, fileSlug(title));
    data.image = storedPath;
    Object.assign(data, autoGenerateProductSEO(data));
    data.slug = await ensureUniqueSlug(generateProductSlug(title, data.categories), Product);

    const product = await Product.create(data);

    if (category.isNew) {
      await CategoryOrder.updateOne(
        { configKey: 'main', 'categories.name': { $ne: category.name } },
        { $push: { categories: { name: category.name, isVisible: true } } },
        { upsert: false }
      );
    }
    if (subcategory) {
      await Subcategory.updateOne(
        { parentCategoryName: category.name, slug: toSlug(subcategory) },
        { $setOnInsert: { name: subcategory, parentCategoryName: category.name, slug: toSlug(subcategory), isVisible: true, sortOrder: 99 } },
        { upsert: true }
      );
    }
    apiCache.clear();

    res.status(201).json({
      success: true,
      product: { _id: product._id, slug: product.slug, title: product.title, image: product.image },
      photo: { side: image.side, kb: Math.round(image.jpeg.length / 102.4) / 10 },
      newCategory: category.isNew ? category.name : null
    });

    // AVIF copies after the response; the JPEG serves until they exist
    const { square } = image;
    setImmediate(() => {
      writeAvifCopies(square, storedPath).catch((err) => console.error('[QuickProduct] AVIF copies failed:', err.message));
    });
  } catch (err) {
    if (storedPath) await removeProductImage(storedPath);
    if (err.status === 400) return badRequest(res, err.message);
    console.error('[QuickProduct] create failed:', err);
    return res.status(500).json({ success: false, message: 'The product could not be saved. Please try again.' });
  }
};

/** GET /api/admin/quick-product/suggest?field=title|description|stoneType&q= — top 5 matches. */
const suggest = async (req, res) => {
  const field = String(req.query.field || '');
  const query = clean(req.query.q, 60).toLowerCase();
  if (!['title', 'description', 'stoneType'].includes(field)) return badRequest(res, 'Unknown field.');

  try {
    if (field === 'stoneType') {
      const match = query ? { stoneType: new RegExp(escapeRegex(query), 'i') } : { stoneType: { $nin: ['', null] } };
      const used = await Product.aggregate([
        { $match: match },
        { $group: { _id: '$stoneType', n: { $sum: 1 } } },
        { $sort: { n: -1 } },
        { $limit: 20 }
      ]);
      const base = BASE_STONE_TYPES.filter((s) => !query || s.toLowerCase().includes(query));
      const values = [...used.map((u) => u._id), ...base];
      return res.json({ success: true, suggestions: query ? topMatches(values, query) : topMatches(values, '', 5) });
    }

    if (query.length < 2) return res.json({ success: true, suggestions: [] });
    const docs = await Product.find({ [field]: new RegExp(escapeRegex(query), 'i') }, { [field]: 1 })
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    const values = docs.map((d) => (field === 'description' ? d.description.slice(0, 1500) : d.title));
    return res.json({ success: true, suggestions: topMatches(values, query) });
  } catch (err) {
    console.error('[QuickProduct] suggest failed:', err.message);
    return res.status(500).json({ success: false, suggestions: [] });
  }
};

/** GET /api/admin/quick-product/categories — every category with its subcategories and counts. */
const categoryOptions = async (req, res) => {
  try {
    const [orderDoc, subs, counts] = await Promise.all([
      CategoryOrder.findOne({ configKey: 'main' }, { categories: 1 }).lean(),
      Subcategory.find({}, { name: 1, parentCategoryName: 1 }).sort({ sortOrder: 1, name: 1 }).lean(),
      Product.aggregate([
        { $unwind: '$categories' },
        { $group: { _id: { c: '$categories', s: '$subcategory' }, n: { $sum: 1 } } }
      ])
    ]);

    const byName = new Map();
    const add = (name) => {
      if (!name || HIDDEN_CATEGORIES.has(name)) return null;
      if (!byName.has(name)) byName.set(name, { name, count: 0, subs: new Map() });
      return byName.get(name);
    };
    (orderDoc?.categories || []).forEach((c) => add(c.name));
    counts.forEach(({ _id, n }) => {
      const cat = add(_id.c);
      if (!cat) return;
      cat.count += n;
      if (_id.s) cat.subs.set(_id.s, (cat.subs.get(_id.s) || 0) + n);
    });
    subs.forEach((s) => {
      const cat = add(s.parentCategoryName);
      if (cat && !cat.subs.has(s.name)) cat.subs.set(s.name, 0);
    });

    const categories = [...byName.values()].map((c) => ({
      name: c.name,
      count: c.count,
      subcategories: [...c.subs.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    }));
    res.json({ success: true, categories });
  } catch (err) {
    console.error('[QuickProduct] categories failed:', err.message);
    res.status(500).json({ success: false, categories: [] });
  }
};

module.exports = { createQuickProduct, suggest, categoryOptions };
