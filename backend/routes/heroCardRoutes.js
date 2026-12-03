const express = require('express');
const multer = require('multer');
const {
  listPublic,
  listAdmin,
  create,
  update,
  reorder,
  remove
} = require('../controllers/heroCardController');

const MAX_FILE_MB = 15;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

// Kept in memory: only the resized WebP versions are written to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => (
    IMAGE_TYPES.has(file.mimetype)
      ? cb(null, true)
      : cb(new Error('Please upload a JPG, PNG, WebP or AVIF image.'))
  )
}).single('image');

const uploadArtwork = (req, res, next) => upload(req, res, (err) => {
  if (!err) return next();
  const message = err.code === 'LIMIT_FILE_SIZE'
    ? `The image is larger than ${MAX_FILE_MB} MB.`
    : err.message;
  res.status(400).json({ success: false, message });
});

const publicRouter = express.Router();
publicRouter.get('/', listPublic);

// authMiddleware is applied in server.js
const adminRouter = express.Router();
adminRouter.get('/', listAdmin);
adminRouter.post('/', uploadArtwork, create);
adminRouter.put('/reorder', reorder); // before /:id
adminRouter.put('/:id', uploadArtwork, update);
adminRouter.delete('/:id', remove);

module.exports = { publicRouter, adminRouter };
