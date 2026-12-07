const express = require('express');
const multer = require('multer');
const { createQuickProduct, suggest, categoryOptions } = require('../controllers/quickProductController');

const router = express.Router();

// The photo stays in memory and only the processed result is written.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 10, fieldSize: 64 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(Object.assign(new Error('Please choose a photo (JPG, PNG or WebP).'), { status: 400 }));
  }
});

const receivePhoto = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooBig ? 413 : 400).json({
      success: false,
      message: tooBig ? 'This photo is larger than 15MB. Please choose a smaller one.' : err.message
    });
  });
};

router.get('/categories', categoryOptions);
router.get('/suggest', suggest);
router.post('/', receivePhoto, createQuickProduct);

module.exports = router;
