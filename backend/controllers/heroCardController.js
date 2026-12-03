const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const sharp = require('sharp');
const HeroCard = require('../models/HeroCard');
const { buildCategoryTree } = require('./subcategoryController');
const apiCache = require('../middleware/apiCacheMiddleware');

/**
 * Home hero cards.
 *
 *   GET    /api/hero-cards                 active cards, with resolved links
 *   GET    /api/admin/hero-cards           all cards + the category menu
 *   POST   /api/admin/hero-cards           multipart: image + fields
 *   PUT    /api/admin/hero-cards/reorder   { orderedIds: [] }
 *   PUT    /api/admin/hero-cards/:id       multipart or JSON, image optional
 *   DELETE /api/admin/hero-cards/:id
 */

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const CARD_DIR = path.join(UPLOADS_DIR, 'hero-cards');
const LARGE_WIDTH = 1000;
const SMALL_WIDTH = 500;

// sharp otherwise keeps served files open, which blocks deleting them on Windows.
sharp.cache({ files: 0 });

class RequestError extends Error {}

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof RequestError || err.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: err.message });
    }
    console.error('heroCard error:', err);
    res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

// ----------------------------------------------------------------
// Categories
// ----------------------------------------------------------------

const displayName = (name) =>
  String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());

/** The category a card points at, or null if it is gone or hidden. */
const resolveCategory = (card, tree) => {
  if (card.subcategory) {
    for (const parent of tree) {
      const child = (parent.children || []).find((c) => String(c._id) === String(card.subcategory));
      if (child) {
        return { label: child.name, parentLabel: displayName(parent.name), url: `/category/${parent.slug}?sub=${child.slug}` };
      }
    }
    return null;
  }
  const parent = tree.find((c) => c.name === card.categoryName);
  return parent ? { label: displayName(parent.name), parentLabel: null, url: `/category/${parent.slug}` } : null;
};

/** Accept only a category that exists in the menu. */
const readCategory = async ({ categoryName, subcategory }) => {
  const { tree } = await buildCategoryTree();
  const parent = tree.find((c) => c.name === String(categoryName || '').trim());
  if (!parent) throw new RequestError('Please choose a category from the menu.');
  if (!subcategory) return { categoryName: parent.name, subcategory: null };

  const child = (parent.children || []).find((c) => String(c._id) === String(subcategory));
  if (!child) throw new RequestError('That subcategory does not belong to the chosen category.');
  return { categoryName: parent.name, subcategory: child._id };
};

// ----------------------------------------------------------------
// Artwork
// ----------------------------------------------------------------

/** Resize only, never crop: the artwork is a finished design. */
const saveArtwork = async (buffer) => {
  await fs.promises.mkdir(CARD_DIR, { recursive: true });
  const name = `hero-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  const write = (width) => sharp(buffer)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 86 })
    .toFile(path.join(CARD_DIR, `${name}-${width}.webp`));

  try {
    await Promise.all([write(LARGE_WIDTH), write(SMALL_WIDTH)]);
  } catch {
    throw new RequestError('This file could not be read as an image. Please upload a JPG, PNG or WebP.');
  }
  return {
    image: `/uploads/hero-cards/${name}-${LARGE_WIDTH}.webp`,
    imageSmall: `/uploads/hero-cards/${name}-${SMALL_WIDTH}.webp`
  };
};

const removeArtwork = async ({ image, imageSmall }) => {
  const files = [image, imageSmall].flatMap((url) => {
    const { base, name } = path.parse(url);
    // The second one is the copy imageOptimizationMiddleware makes on first view.
    return [base, path.join('optimized', `${name}_original.webp`)];
  });
  await Promise.all(files.map((file) => fs.promises.unlink(path.join(CARD_DIR, file)).catch(() => {})));
};

// ----------------------------------------------------------------
// Handlers
// ----------------------------------------------------------------

const byOrder = { sortOrder: 1, createdAt: 1 };
const asBoolean = (value) => value === true || value === 'true';

const toAdminCard = (card, tree) => {
  const category = resolveCategory(card, tree);
  return {
    ...card,
    categoryLabel: category ? category.label : displayName(card.categoryName),
    parentLabel: category ? category.parentLabel : null,
    url: category ? category.url : null // null: not shown on the site
  };
};

const listPublic = handle(async (req, res) => {
  const [cards, { tree }] = await Promise.all([
    HeroCard.find({ isActive: true }).sort(byOrder).lean(),
    buildCategoryTree()
  ]);

  res.json({
    success: true,
    cards: cards
      .map((card) => ({ card, category: resolveCategory(card, tree) }))
      .filter(({ category }) => category)
      .map(({ card, category }) => ({
        _id: card._id,
        image: card.image,
        imageSmall: card.imageSmall,
        alt: card.alt || category.label,
        background: card.background,
        label: category.label,
        url: category.url
      }))
  });
});

const listAdmin = handle(async (req, res) => {
  const [cards, { tree }] = await Promise.all([
    HeroCard.find().sort(byOrder).lean(),
    buildCategoryTree()
  ]);

  res.json({
    success: true,
    cards: cards.map((card) => toAdminCard(card, tree)),
    categories: tree.map((c) => ({
      name: c.name,
      label: displayName(c.name),
      children: (c.children || []).map((child) => ({ _id: child._id, name: child.name }))
    }))
  });
});

const sendCard = async (res, card, status = 200) => {
  apiCache.clear();
  const { tree } = await buildCategoryTree();
  res.status(status).json({ success: true, card: toAdminCard(card.toObject(), tree) });
};

const create = handle(async (req, res) => {
  if (!req.file) throw new RequestError('Please upload the card artwork.');
  const category = await readCategory(req.body);
  const artwork = await saveArtwork(req.file.buffer);

  try {
    const last = await HeroCard.findOne().sort({ sortOrder: -1 }).lean();
    const card = await HeroCard.create({
      ...artwork,
      ...category,
      alt: req.body.alt,
      background: req.body.background,
      isActive: req.body.isActive === undefined ? true : asBoolean(req.body.isActive),
      sortOrder: last ? last.sortOrder + 1 : 0
    });
    await sendCard(res, card, 201);
  } catch (err) {
    await removeArtwork(artwork);
    throw err;
  }
});

const findCard = async (id) => {
  const card = mongoose.isValidObjectId(id) ? await HeroCard.findById(id) : null;
  if (!card) throw new RequestError('This card no longer exists. Please refresh the page.');
  return card;
};

const update = handle(async (req, res) => {
  const card = await findCard(req.params.id);
  const { categoryName, subcategory, alt, background, isActive } = req.body || {};

  if (categoryName !== undefined) card.set(await readCategory({ categoryName, subcategory }));
  if (alt !== undefined) card.alt = alt;
  if (background !== undefined) card.background = background;
  if (isActive !== undefined) card.isActive = asBoolean(isActive);
  await card.validate();

  let replaced = null;
  if (req.file) {
    replaced = { image: card.image, imageSmall: card.imageSmall };
    card.set(await saveArtwork(req.file.buffer));
  }
  await card.save();
  if (replaced) await removeArtwork(replaced);
  await sendCard(res, card);
});

const reorder = handle(async (req, res) => {
  const { orderedIds } = req.body || {};
  if (!Array.isArray(orderedIds) || orderedIds.length === 0 || !orderedIds.every((id) => mongoose.isValidObjectId(id))) {
    throw new RequestError('orderedIds must be a list of card ids.');
  }
  await HeroCard.bulkWrite(orderedIds.map((_id, sortOrder) => ({
    updateOne: { filter: { _id }, update: { $set: { sortOrder } } }
  })));
  apiCache.clear();
  res.json({ success: true });
});

const remove = handle(async (req, res) => {
  const card = await findCard(req.params.id);
  await card.deleteOne();
  await removeArtwork(card);
  apiCache.clear();
  res.json({ success: true });
});

module.exports = { listPublic, listAdmin, create, update, reorder, remove };
