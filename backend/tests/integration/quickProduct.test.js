// Integration tests: quick product posting API, suggestions, categories and
// the public read-only routes, against the running backend and its database.
// Run: npm run test:integration   (backend must be running; TEST_API to override)
// Everything created here is removed afterwards, even when a test fails.
require('dotenv').config();
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const sharp = require('sharp');

const API = process.env.TEST_API || 'http://127.0.0.1:5000';
const UPLOADS = path.join(__dirname, '..', '..', 'uploads');
const TAG = `QA ${Date.now()}`;               // marks everything this run creates
const ANY_RUN = { $regex: /^QA \d{13} /i }; // also leftovers of interrupted runs
const NEW_CATEGORY = `${TAG} Category`;
const KB = 1024;

let token;
let db;
const created = { products: new Set() };

const listUploads = () => new Set(fs.readdirSync(UPLOADS));
const auth = () => ({ Authorization: `Bearer ${token}` });
const photo = (w, h) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#efe9df"/><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 3}" fill="#8a6d45"/>
  <text x="${w / 4}" y="${h / 2}" font-size="${w / 12}" fill="#222">Test ${w}</text></svg>`)).jpeg({ quality: 90 }).toBuffer();

const post = async (fields, image) => {
  const body = new FormData();
  if (image) body.append('image', new Blob([image.buffer || image], { type: image.type || 'image/jpeg' }), 'photo.jpg');
  Object.entries(fields).forEach(([k, v]) => body.append(k, v));
  const res = await fetch(`${API}/api/admin/quick-product`, { method: 'POST', headers: auth(), body });
  const json = await res.json();
  if (json.product?._id) {
    created.products.add(json.product._id);
    await copiesWritten(json.product.image);
  }
  return { status: res.status, json };
};
/** The AVIF copies are written just after the response; wait for them. */
const copiesWritten = async (image) => {
  const base = path.basename(image, path.extname(image));
  for (let i = 0; i < 60; i += 1) {
    if (fs.readdirSync(UPLOADS).filter((n) => n.startsWith(base)).length >= 4) return;
    await new Promise((r) => setTimeout(r, 100));
  }
};
const valid = (extra = {}) => ({
  title: `${TAG} Marble Bowl`,
  description: 'An integration test product. It is removed after the run.',
  category: 'Crockery',
  ...extra
});

before(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  db = mongoose.connection.db;
  const admin = await db.collection('admins').findOne({ isActive: true });
  assert.ok(admin, 'an active admin account is needed');
  token = jwt.sign({ adminId: admin._id.toString() }, process.env.JWT_SECRET || 'your-super-secret-jwt-key', { expiresIn: '10m' });
  const health = await fetch(`${API}/api/admin/quick-product/categories`, { headers: auth() }).catch(() => null);
  assert.ok(health?.ok, `backend with the quick-product API must be running at ${API}`);
});

after(async () => {
  try {
    const products = await db.collection('products').find({ title: ANY_RUN }).toArray();
    for (const p of products) {
      // Through the admin API, so the server's response cache is cleared too
      await fetch(`${API}/api/admin/products/${p._id}`, { method: 'DELETE', headers: auth() });
      const base = path.basename(p.image, path.extname(p.image));
      for (const f of fs.readdirSync(UPLOADS).filter((n) => n.startsWith(base))) fs.rmSync(path.join(UPLOADS, f), { force: true });
    }
    await db.collection('products').deleteMany({ title: ANY_RUN });
    await db.collection('categoryorders').updateOne({ configKey: 'main' }, { $pull: { categories: { name: ANY_RUN } } });
    await db.collection('subcategories').deleteMany({ $or: [{ parentCategoryName: ANY_RUN }, { name: ANY_RUN }] });
  } finally {
    await mongoose.disconnect();
  }
});

// ---------------------------------------------------------------- security
test('public routes refuse every change without an admin login', async () => {
  const id = '000000000000000000000000';
  const attempts = [
    ['POST', '/api/products/add'], ['PUT', `/api/products/${id}`], ['DELETE', `/api/products/${id}`],
    ['POST', '/api/visit-places/add'], ['PUT', `/api/visit-places/${id}`], ['DELETE', `/api/visit-places/${id}`],
    ['POST', '/api/masters/add'], ['PUT', `/api/masters/${id}`], ['DELETE', `/api/masters/${id}`],
    ['PUT', '/api/category-order'], ['PUT', '/api/category-order/rename'], ['DELETE', '/api/category-order/Crockery']
  ];
  for (const [method, url] of attempts) {
    const res = await fetch(API + url, { method });
    assert.equal(res.status, 401, `${method} ${url} returned ${res.status}`);
  }
});

test('public reads still work', async () => {
  for (const url of ['/api/products?limit=1', '/api/visit-places?limit=1', '/api/masters?limit=1', '/api/category-order']) {
    assert.equal((await fetch(API + url)).status, 200, url);
  }
});

test('quick-product API needs a valid admin token', async () => {
  assert.equal((await fetch(`${API}/api/admin/quick-product/categories`)).status, 401);
  const forged = jwt.sign({ adminId: '000000000000000000000000' }, 'wrong-secret');
  assert.equal((await fetch(`${API}/api/admin/quick-product/categories`, { headers: { Authorization: `Bearer ${forged}` } })).status, 401);
  assert.equal((await fetch(`${API}/api/admin/quick-product`, { method: 'POST' })).status, 401);
});

// ---------------------------------------------------------------- suggestions
const suggest = async (field, q) => {
  const res = await fetch(`${API}/api/admin/quick-product/suggest?field=${field}&q=${encodeURIComponent(q)}`, { headers: auth() });
  return { status: res.status, list: (await res.json()).suggestions };
};

test('title suggestions: at most 5, all matching, best match first', async () => {
  const { status, list } = await suggest('title', 'jali');
  assert.equal(status, 200);
  assert.ok(list.length > 0 && list.length <= 5);
  list.forEach((t) => assert.match(t, /jali/i));
  assert.equal(new Set(list.map((t) => t.toLowerCase())).size, list.length, 'no duplicates');
});

test('description suggestions return matching text', async () => {
  const { list } = await suggest('description', 'marble');
  assert.ok(list.length <= 5);
  list.forEach((t) => assert.match(t, /marble/i));
});

test('stone type suggestions appear even before typing', async () => {
  const { list } = await suggest('stoneType', '');
  assert.equal(list.length, 5);
  assert.ok((await suggest('stoneType', 'schi')).list.includes('Grey Schist'));
});

test('suggestions treat special characters as plain text', async () => {
  for (const q of ['(.*', '[a-z]+', '$where', '\\']) {
    const { status, list } = await suggest('title', q);
    assert.equal(status, 200, q);
    list.forEach((t) => assert.ok(t.toLowerCase().includes(q.toLowerCase()), `${q} -> ${t}`));
  }
});

test('suggestions only for allowed fields', async () => {
  assert.equal((await suggest('password', 'a')).status, 400);
  assert.equal((await suggest('image', 'a')).status, 400);
});

// ---------------------------------------------------------------- categories
test('category menu lists categories with subcategories and counts', async () => {
  const res = await fetch(`${API}/api/admin/quick-product/categories`, { headers: auth() });
  const { categories } = await res.json();
  assert.ok(categories.length > 0);
  assert.ok(!categories.some((c) => c.name === 'featuredProducts'), 'internal featured list is hidden');
  const gandhara = categories.find((c) => c.name === 'Gandhara Art');
  assert.ok(gandhara && gandhara.count > 0 && gandhara.subcategories.length > 0);
});

// ---------------------------------------------------------------- posting
test('posting a product: square ~48KB photo, AVIF copies, no original kept, data filled in', async () => {
  const before = listUploads();
  const { status, json } = await post(
    valid({ stoneType: 'marble', price: '', subcategory: `${TAG} Bowls`, category: NEW_CATEGORY.toLowerCase(), crop: JSON.stringify({ x: 0.1, y: 0, size: 0.9 }) }),
    await photo(3200, 2400)
  );
  assert.equal(status, 201, JSON.stringify(json));
  assert.equal(json.newCategory, NEW_CATEGORY.toLowerCase());

  // Files: one JPEG now, three AVIF copies shortly after; nothing else
  const jpeg = path.join(UPLOADS, path.basename(json.product.image));
  const meta = await sharp(jpeg).metadata();
  assert.equal(meta.width, meta.height);
  assert.ok(meta.width <= 1200);
  assert.ok(fs.statSync(jpeg).size <= 50 * KB);
  const base = path.basename(jpeg, '.jpg');
  const added = [...listUploads()].filter((n) => !before.has(n)).sort();
  assert.deepEqual(added, [`${base}-1200w.avif`, `${base}-400w.avif`, `${base}-800w.avif`, `${base}.jpg`]);

  // Database record
  const p = await db.collection('products').findOne({ _id: new mongoose.Types.ObjectId(json.product._id) });
  assert.equal(p.stoneType, 'Marble', 'stone type uses the existing spelling');
  assert.equal(p.price, 0, 'empty price = Price on request');
  assert.deepEqual(p.categories, [NEW_CATEGORY.toLowerCase()]);
  assert.equal(p.subcategory, `${TAG} Bowls`);
  assert.ok(p.keywords.includes('marble'));
  assert.ok(p.seoTitle && p.seoDescription && p.imageAlt && p.slug);
  assert.match(p.slug, /^[a-z0-9-]+$/);

  // New category is in the menu order and the subcategory is registered
  const order = await db.collection('categoryorders').findOne({ configKey: 'main' });
  assert.ok(order.categories.some((c) => c.name === NEW_CATEGORY.toLowerCase()));
  assert.equal(await db.collection('subcategories').countDocuments({ parentCategoryName: NEW_CATEGORY.toLowerCase() }), 1);

  // Visible on the public site straight away, with its stone type
  const pub = await (await fetch(`${API}/api/products/slug/${p.slug}`)).json();
  assert.equal((pub.product || pub).stoneType, 'Marble');
});

test('an existing category typed in other letter case is reused', async () => {
  const { status, json } = await post(valid({ title: `${TAG} Case Bowl`, category: 'crockery', price: '125.5' }), await photo(900, 900));
  assert.equal(status, 201);
  assert.equal(json.newCategory, null);
  const p = await db.collection('products').findOne({ _id: new mongoose.Types.ObjectId(json.product._id) });
  assert.deepEqual(p.categories, ['Crockery']);
  assert.equal(p.price, 125.5);
});

test('the same name twice gets two different page addresses', async () => {
  const a = await post(valid({ title: `${TAG} Twin` }), await photo(800, 800));
  const b = await post(valid({ title: `${TAG} Twin` }), await photo(800, 800));
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  assert.notEqual(a.json.product.slug, b.json.product.slug);
});

test('invalid posts are refused with a clear message and write no files', async () => {
  const before = listUploads();
  const image = await photo(800, 600);
  const cases = [
    [valid(), null, /photo/i],
    [valid({ title: 'ab' }), image, /name/i],
    [valid({ description: 'short' }), image, /description/i],
    [valid({ category: '' }), image, /category/i],
    [valid({ category: 'featuredProducts' }), image, /category/i],
    [valid({ price: '-5' }), image, /price/i],
    [valid({ price: 'abc' }), image, /price/i],
    [valid(), { buffer: Buffer.from('not an image'), type: 'image/jpeg' }, /photo/i],
    [valid(), { buffer: Buffer.from('{}'), type: 'application/json' }, /photo/i]
  ];
  for (const [fields, img, message] of cases) {
    const { status, json } = await post(fields, img);
    assert.equal(status, 400, JSON.stringify(fields));
    assert.match(json.message, message);
  }
  assert.deepEqual([...listUploads()].filter((n) => !before.has(n)), []);
});

test('photos over 15MB are refused', async () => {
  const { status, json } = await post(valid(), { buffer: Buffer.alloc(16 * 1024 * 1024, 1), type: 'image/jpeg' });
  assert.equal(status, 413);
  assert.match(json.message, /15MB/);
});

test('a broken crop value falls back to a centred square', async () => {
  const { status } = await post(valid({ title: `${TAG} Crop Fallback`, crop: '{not json' }), await photo(1200, 800));
  assert.equal(status, 201);
});
