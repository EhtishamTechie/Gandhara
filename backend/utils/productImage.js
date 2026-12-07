const sharp = require('sharp');
const fs = require('fs/promises');
const path = require('path');

/**
 * Product photos: square, ~45–50KB JPEG, plus the AVIF sizes the site
 * requests (-400w, -800w, -1200w). Everything happens in memory; only the
 * finished files are written, the uploaded original is never stored.
 */
const MAX_BYTES = 50 * 1024;
const MIN_BYTES = 45 * 1024;
const MAX_SIDE = 1200;
const MIN_SIDE = 480;
const MIN_QUALITY = 55;                 // below this a smaller side looks better
const AVIF_WIDTHS = [400, 800, 1200];
const MAX_INPUT_PIXELS = 100e6;

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

const encode = (raw, quality) => sharp(raw.data, { raw: raw.info })
  .jpeg({ quality, mozjpeg: true, chromaSubsampling: '4:2:0' })
  .toBuffer();

/** Largest JPEG quality whose output fits MAX_BYTES (binary search). */
const fitQuality = async (raw, low, high) => {
  let best = null;
  while (low <= high) {
    const quality = Math.floor((low + high) / 2);
    const buffer = await encode(raw, quality);
    if (buffer.length <= MAX_BYTES) {
      best = { buffer, quality };
      if (buffer.length >= MIN_BYTES) break;
      low = quality + 1;
    } else {
      high = quality - 1;
    }
  }
  return best;
};

/**
 * Crop is given as fractions of the auto-rotated photo ({ x, y, size }, size
 * being a fraction of the shorter edge). A missing or invalid crop falls back
 * to a centred square.
 */
const squareRegion = (width, height, crop) => {
  const short = Math.min(width, height);
  const valid = crop && [crop.x, crop.y, crop.size].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) && crop.size > 0;
  const side = Math.max(1, Math.round((valid ? crop.size : 1) * short));
  const left = valid ? Math.round(crop.x * width) : Math.round((width - side) / 2);
  const top = valid ? Math.round(crop.y * height) : Math.round((height - side) / 2);
  return {
    width: side,
    height: side,
    left: Math.min(Math.max(0, left), width - side),
    top: Math.min(Math.max(0, top), height - side)
  };
};

const unsupported = () => Object.assign(new Error('This photo could not be read. Please choose a JPG, PNG or WebP photo.'), { status: 400 });

/**
 * Validates and processes an uploaded photo buffer.
 * Returns { square, jpeg, side, quality }; square is the cropped raw pixels,
 * kept to encode the AVIF copies.
 */
const processProductImage = async (input, crop) => {
  let meta;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw unsupported();
  }
  if (!meta.width || !meta.height || !['jpeg', 'png', 'webp', 'heif', 'avif', 'tiff', 'gif'].includes(meta.format)) {
    throw unsupported();
  }
  // EXIF orientations 5–8 swap width and height
  const rotated = (meta.orientation || 1) >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;
  const region = squareRegion(width, height, crop);

  // One decode: rotate, crop, cap at the largest size, flatten transparency
  const top = Math.min(region.width, MAX_SIDE);
  let square;
  try {
    square = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .extract(region)
      .resize(top, top)
      .flatten({ background: '#ffffff' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw unsupported(); // truncated or corrupt file
  }

  const pixelsAt = async (side) => (side === top ? square
    : sharp(square.data, { raw: square.info }).resize(side, side).raw().toBuffer({ resolveWithObject: true }));

  // Try the largest side; if even MIN_QUALITY is too big, jump straight to
  // the side that should fit (bytes grow with area) instead of trying each.
  let side = top;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const raw = await pixelsAt(side);
    const floor = await encode(raw, MIN_QUALITY);
    if (floor.length <= MAX_BYTES) {
      const fit = (await fitQuality(raw, MIN_QUALITY + 1, 90)) || { buffer: floor, quality: MIN_QUALITY };
      return { square, jpeg: fit.buffer, side, quality: fit.quality };
    }
    if (side <= MIN_SIDE) break;
    side = Math.max(MIN_SIDE, Math.floor((side * Math.sqrt(MAX_BYTES / floor.length) * 0.97) / 8) * 8);
  }
  // Extremely detailed photo: smallest side, lower quality
  const raw = await pixelsAt(side);
  const fit = (await fitQuality(raw, 20, MIN_QUALITY - 1)) || { buffer: await encode(raw, 20), quality: 20 };
  return { square, jpeg: fit.buffer, side, quality: fit.quality };
};

/** Writes the JPEG and returns its stored path ("uploads/<name>.jpg"). */
const saveProductImage = async (jpeg, baseName) => {
  const name = `${Date.now()}-${baseName}.jpg`;
  await fs.writeFile(path.join(UPLOADS_DIR, name), jpeg, { flag: 'wx' });
  return `uploads/${name}`;
};

/** AVIF copies from the high-quality square, not from the compressed JPEG. */
const writeAvifCopies = async (square, storedPath) => {
  const base = path.join(UPLOADS_DIR, path.basename(storedPath, path.extname(storedPath)));
  const source = square.info.width;
  for (const width of AVIF_WIDTHS) {
    const side = Math.min(width, source);
    await sharp(square.data, { raw: square.info })
      .resize(side, side)
      .avif({ quality: width <= 400 ? 60 : 55, effort: 4 })
      .toFile(`${base}-${width}w.avif`);
  }
};

/** Removes a stored product photo and its AVIF copies (used on failure). */
const removeProductImage = async (storedPath) => {
  const base = path.join(UPLOADS_DIR, path.basename(storedPath, path.extname(storedPath)));
  await Promise.allSettled([`${base}.jpg`, ...AVIF_WIDTHS.map((w) => `${base}-${w}w.avif`)].map((f) => fs.unlink(f)));
};

module.exports = { processProductImage, saveProductImage, writeAvifCopies, removeProductImage, squareRegion };
