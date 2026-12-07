// Unit tests: product photo processing (square crop, 45–50KB target, safety).
// Run: npm test   (node --test, no extra packages)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { processProductImage, squareRegion } = require('../../utils/productImage');

const KB = 1024;

/** Photo-like test image: smooth gradients plus fine detail. */
const photo = async (width, height, { orientation } = {}) => {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      const detail = ((x * 7) ^ (y * 13)) & 31;
      data[i] = (x / width) * 200 + detail;
      data[i + 1] = (y / height) * 180 + detail;
      data[i + 2] = 120 + Math.sin((x + y) / 9) * 60;
    }
  }
  let img = sharp(data, { raw: { width, height, channels: 3 } });
  if (orientation) img = img.withMetadata({ orientation });
  return img.jpeg({ quality: 92 }).toBuffer();
};
const noise = (width, height) => sharp(
  Buffer.from(Array.from({ length: width * height * 3 }, () => Math.floor(Math.random() * 256))),
  { raw: { width, height, channels: 3 } }
).jpeg({ quality: 95 }).toBuffer();

test('squareRegion: centred square when no crop is given', () => {
  assert.deepEqual(squareRegion(4000, 3000, null), { width: 3000, height: 3000, left: 500, top: 0 });
  assert.deepEqual(squareRegion(3000, 4000, null), { width: 3000, height: 3000, left: 0, top: 500 });
});

test('squareRegion: uses the given crop fractions', () => {
  assert.deepEqual(squareRegion(4000, 3000, { x: 0.25, y: 0.1, size: 0.5 }), { width: 1500, height: 1500, left: 1000, top: 300 });
});

test('squareRegion: keeps a crop inside the photo', () => {
  const r = squareRegion(1000, 800, { x: 0.9, y: 0.9, size: 1 });
  assert.equal(r.left + r.width <= 1000, true);
  assert.equal(r.top + r.height <= 800, true);
});

test('squareRegion: rejects invalid crops and falls back to centre', () => {
  for (const crop of [{ x: -1, y: 0, size: 1 }, { x: 0, y: 0, size: 0 }, { x: 'a', y: 0, size: 1 }, { x: 0, y: 0, size: 2 }]) {
    assert.deepEqual(squareRegion(400, 200, crop), { width: 200, height: 200, left: 100, top: 0 });
  }
});

test('large photo becomes a square JPEG of 45–50KB, at most 1200px', async () => {
  const r = await processProductImage(await photo(3000, 2000));
  const meta = await sharp(r.jpeg).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.width, meta.height);
  assert.ok(meta.width <= 1200 && meta.width >= 480);
  assert.ok(r.jpeg.length <= 50 * KB, `${r.jpeg.length} bytes is over 50KB`);
  assert.ok(r.jpeg.length >= 45 * KB, `${r.jpeg.length} bytes is under 45KB`);
});

test('typical product photo keeps the full 1200px', async () => {
  // Plain background with a soft object, like most product shots
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="2000">
    <defs><radialGradient id="g"><stop offset="0" stop-color="#d8c7a4"/><stop offset="1" stop-color="#6b5a3e"/></radialGradient></defs>
    <rect width="3000" height="2000" fill="#f1ede6"/><ellipse cx="1500" cy="1000" rx="700" ry="600" fill="url(#g)"/>
    <text x="1100" y="1050" font-size="160" fill="#3b2f1e">Gandhara</text></svg>`);
  const r = await processProductImage(await sharp(svg).jpeg({ quality: 92 }).toBuffer());
  const meta = await sharp(r.jpeg).metadata();
  assert.equal(meta.width, 1200);
  assert.ok(r.jpeg.length <= 50 * KB);
});

test('simple photo is kept small rather than padded to 45KB', async () => {
  const flat = await sharp({ create: { width: 2000, height: 2000, channels: 3, background: '#c8b48c' } }).jpeg().toBuffer();
  const r = await processProductImage(flat);
  assert.equal(r.quality, 90);
  assert.ok(r.jpeg.length < 45 * KB);
});

test('very detailed photo still fits under 50KB, at a smaller size', async () => {
  const r = await processProductImage(await noise(1600, 1200));
  const meta = await sharp(r.jpeg).metadata();
  assert.equal(meta.width, meta.height);
  assert.ok(r.jpeg.length <= 50 * KB);
  assert.ok(meta.width >= 480 && meta.width < 1200);
});

test('small photo is not enlarged', async () => {
  const r = await processProductImage(await photo(500, 400));
  const meta = await sharp(r.jpeg).metadata();
  assert.equal(meta.width, 400);
  assert.equal(meta.height, 400);
});

test('phone rotation (EXIF) is applied before cropping', async () => {
  // Stored landscape 600x400 with orientation 6 = displayed portrait 400x600
  const r = await processProductImage(await photo(600, 400, { orientation: 6 }), { x: 0, y: 0, size: 1 });
  assert.equal(r.square.info.width, 400);
});

test('location and camera data are removed', async () => {
  const r = await processProductImage(await photo(800, 800, { orientation: 1 }));
  const meta = await sharp(r.jpeg).metadata();
  assert.equal(meta.exif, undefined);
});

test('transparent PNG gets a white background', async () => {
  const png = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
  const r = await processProductImage(png);
  const { data } = await sharp(r.jpeg).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 240 && data[1] > 240 && data[2] > 240);
});

test('non-images and corrupt files are rejected with a 400', async () => {
  const truncated = (await photo(800, 600)).subarray(0, 2000);
  for (const input of [Buffer.from('not an image'), Buffer.alloc(0), truncated]) {
    await assert.rejects(processProductImage(input), (err) => err.status === 400);
  }
});
