const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const sharp = require('sharp');
const HeritageBook = require('../models/HeritageBook');
const VisitPlace = require('../models/VisitPlace');
const apiCache = require('../middleware/apiCacheMiddleware');

/**
 * Heritage book (home page): covers + one page per Taxila place.
 *
 *   GET    /api/heritage-book                         public: covers + pages with links
 *   GET    /api/admin/heritage-book                   book + the place menu
 *   PUT    /api/admin/heritage-book/cover/:which      multipart "image" (which: front|back)
 *   DELETE /api/admin/heritage-book/cover/:which
 *   POST   /api/admin/heritage-book/pages             multipart: placeId, name, line, image?
 *   PUT    /api/admin/heritage-book/pages/reorder     { orderedIds: [] }
 *   PUT    /api/admin/heritage-book/pages/:id         multipart or JSON; usePlacePhoto=true resets the photo
 *   DELETE /api/admin/heritage-book/pages/:id
 */

const BOOK_DIR = path.join(__dirname, '..', 'uploads', 'heritage-book');
const OWN_UPLOAD = '/uploads/heritage-book/';
const SIZES = { cover: [1400, 700], page: [1100, 600] };

sharp.cache({ files: 0 }); // lets Windows delete files that were just served

class RequestError extends Error {}

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof RequestError || err.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: err.message });
    }
    console.error('heritageBook error:', err);
    res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

const loadBook = () => HeritageBook.findOneAndUpdate(
  { configKey: 'main' },
  { $setOnInsert: { configKey: 'main' } },
  { upsert: true, new: true }
);

// ----------------------------------------------------------------
// Images
// ----------------------------------------------------------------

/** Resize only, never crop. Returns { image, imageSmall }. */
const saveImage = async (buffer, kind) => {
  await fs.promises.mkdir(BOOK_DIR, { recursive: true });
  const name = `${kind}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const [large, small] = SIZES[kind];
  const write = (width) => sharp(buffer)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 84 })
    .toFile(path.join(BOOK_DIR, `${name}-${width}.webp`));

  try {
    await Promise.all([write(large), write(small)]);
  } catch {
    throw new RequestError('This file could not be read as an image. Please upload a JPG, PNG or WebP.');
  }
  return { image: `${OWN_UPLOAD}${name}-${large}.webp`, imageSmall: `${OWN_UPLOAD}${name}-${small}.webp` };
};

/** Deletes files this feature created; place photos are left alone. */
const removeImages = async (...urls) => {
  const files = urls.filter((u) => typeof u === 'string' && u.startsWith(OWN_UPLOAD)).flatMap((url) => {
    const { base, name } = path.parse(url);
    return [base, path.join('optimized', `${name}_original.webp`)];
  });
  await Promise.all(files.map((f) => fs.promises.unlink(path.join(BOOK_DIR, f)).catch(() => {})));
};

// ----------------------------------------------------------------
// Places
// ----------------------------------------------------------------

const placeUrl = (place) => `/tour/${place.slug || place._id}`;

const findPlace = async (placeId) => {
  const place = mongoose.isValidObjectId(placeId)
    ? await VisitPlace.findById(placeId).select('name slug image').lean()
    : null;
  if (!place) throw new RequestError('Please choose a place from the menu.');
  return place;
};

const placesById = async (pages) => {
  const places = await VisitPlace.find({ _id: { $in: pages.map((p) => p.place) } }).select('slug').lean();
  return new Map(places.map((p) => [String(p._id), p]));
};

// ----------------------------------------------------------------
// Public
// ----------------------------------------------------------------

const getPublic = handle(async (req, res) => {
  const book = await loadBook();
  const places = await placesById(book.pages);
  const cover = (c) => (c?.image ? { image: c.image, imageSmall: c.imageSmall || c.image } : null);

  res.json({
    success: true,
    frontCover: cover(book.frontCover),
    backCover: cover(book.backCover),
    pages: book.pages.map((page) => {
      const place = places.get(String(page.place));
      return {
        _id: page._id,
        image: page.image,
        imageSmall: page.imageSmall || page.image,
        name: page.name,
        line: page.line || '',
        url: place ? placeUrl(place) : null
      };
    })
  });
});

// ----------------------------------------------------------------
// Admin
// ----------------------------------------------------------------

const sendAdmin = async (res, book, status = 200) => {
  const [places, linked] = await Promise.all([
    VisitPlace.find().select('name slug image').sort({ name: 1 }).lean(),
    placesById(book.pages)
  ]);
  res.status(status).json({
    success: true,
    book: {
      frontCover: book.frontCover,
      backCover: book.backCover,
      pages: book.pages.map((page) => {
        const place = linked.get(String(page.place));
        return { ...page.toObject(), url: place ? placeUrl(place) : null };
      })
    },
    places: places.map((p) => ({ _id: p._id, name: p.name, image: p.image || '' }))
  });
};

const saved = async (res, book, status) => {
  apiCache.clear();
  await sendAdmin(res, book, status);
};

const getAdmin = handle(async (req, res) => sendAdmin(res, await loadBook()));

const coverKey = (which) => {
  if (which === 'front') return 'frontCover';
  if (which === 'back') return 'backCover';
  throw new RequestError('Unknown cover.');
};

const setCover = handle(async (req, res) => {
  const key = coverKey(req.params.which);
  if (!req.file) throw new RequestError('Please upload the cover image.');
  const book = await loadBook();
  const old = book[key];
  book[key] = await saveImage(req.file.buffer, 'cover');
  await book.save();
  await removeImages(old?.image, old?.imageSmall);
  await saved(res, book);
});

const removeCover = handle(async (req, res) => {
  const key = coverKey(req.params.which);
  const book = await loadBook();
  const old = book[key];
  book[key] = { image: '', imageSmall: '' };
  await book.save();
  await removeImages(old?.image, old?.imageSmall);
  await saved(res, book);
});

const photoFromPlace = (place) => {
  if (!place.image) throw new RequestError('This place has no photo of its own. Please upload one for the page.');
  return { image: place.image, imageSmall: place.image };
};

const addPage = handle(async (req, res) => {
  const place = await findPlace(req.body.placeId);
  const photo = req.file ? await saveImage(req.file.buffer, 'page') : photoFromPlace(place);
  try {
    const book = await loadBook();
    book.pages.push({
      ...photo,
      place: place._id,
      name: String(req.body.name || '').trim() || place.name,
      line: req.body.line || ''
    });
    await book.save();
    await saved(res, book, 201);
  } catch (err) {
    await removeImages(photo.image, photo.imageSmall);
    throw err;
  }
});

const findPage = (book, id) => {
  const page = mongoose.isValidObjectId(id) ? book.pages.id(id) : null;
  if (!page) throw new RequestError('This page no longer exists. Please refresh.');
  return page;
};

const updatePage = handle(async (req, res) => {
  const book = await loadBook();
  const page = findPage(book, req.params.id);
  const { placeId, name, line, usePlacePhoto } = req.body || {};

  const place = placeId ? await findPlace(placeId) : null;
  if (place) page.place = place._id;
  if (name !== undefined) page.name = String(name).trim() || place?.name || page.name;
  if (line !== undefined) page.line = line;

  const old = { image: page.image, imageSmall: page.imageSmall };
  let changedPhoto = false;
  if (req.file) {
    page.set(await saveImage(req.file.buffer, 'page'));
    changedPhoto = true;
  } else if (usePlacePhoto === true || usePlacePhoto === 'true') {
    page.set(photoFromPlace(place || await findPlace(page.place)));
    changedPhoto = true;
  }
  await book.save();
  if (changedPhoto) await removeImages(old.image, old.imageSmall);
  await saved(res, book);
});

const reorderPages = handle(async (req, res) => {
  const { orderedIds } = req.body || {};
  const book = await loadBook();
  const current = book.pages.map((p) => String(p._id));
  const valid = Array.isArray(orderedIds)
    && orderedIds.length === current.length
    && [...orderedIds].sort().join() === [...current].sort().join();
  if (!valid) throw new RequestError('The page order is out of date. Please refresh.');
  book.pages = orderedIds.map((id) => book.pages.id(id));
  await book.save();
  await saved(res, book);
});

const removePage = handle(async (req, res) => {
  const book = await loadBook();
  const page = findPage(book, req.params.id);
  const old = { image: page.image, imageSmall: page.imageSmall };
  page.deleteOne();
  await book.save();
  await removeImages(old.image, old.imageSmall);
  await saved(res, book);
});

module.exports = { getPublic, getAdmin, setCover, removeCover, addPage, updatePage, reorderPages, removePage };
