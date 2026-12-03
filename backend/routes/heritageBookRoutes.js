const express = require('express');
const multer = require('multer');
const {
  getPublic,
  getAdmin,
  setCover,
  removeCover,
  addPage,
  updatePage,
  reorderPages,
  removePage
} = require('../controllers/heritageBookController');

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

const uploadImage = (req, res, next) => upload(req, res, (err) => {
  if (!err) return next();
  const message = err.code === 'LIMIT_FILE_SIZE' ? `The image is larger than ${MAX_FILE_MB} MB.` : err.message;
  res.status(400).json({ success: false, message });
});

const publicRouter = express.Router();
publicRouter.get('/', getPublic);

// authMiddleware is applied in server.js
const adminRouter = express.Router();
adminRouter.get('/', getAdmin);
adminRouter.put('/cover/:which', uploadImage, setCover);
adminRouter.delete('/cover/:which', removeCover);
adminRouter.post('/pages', uploadImage, addPage);
adminRouter.put('/pages/reorder', reorderPages); // before /pages/:id
adminRouter.put('/pages/:id', uploadImage, updatePage);
adminRouter.delete('/pages/:id', removePage);

module.exports = { publicRouter, adminRouter };
