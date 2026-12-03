const mongoose = require('mongoose');

/**
 * HeroCard: one vertical card in the home page hero carousel.
 *
 * The artwork is a finished design uploaded by the team; the card links to
 * the category chosen in the admin panel.
 *  - Top-level categories are plain names across this codebase, so they are
 *    stored by name (categoryOrderController renames them here too).
 *  - Subcategories are documents, so they are stored by id.
 * URLs are resolved from the live category tree when cards are read.
 */

// Theme tokens (frontend/src/styles/theme.css) for the card's hover border.
// Stored as "background" for compatibility with existing cards.
const BACKGROUNDS = [
  'bg-card',
  'bg-secondary',
  'bg-primary',
  'accent-gold',
  'accent-gold-soft',
  'accent-gold-dark',
  'text-primary'
];

const heroCardSchema = new mongoose.Schema(
  {
    image: { type: String, required: true },      // /uploads/hero-cards/<name>-1000.webp
    imageSmall: { type: String, required: true }, // /uploads/hero-cards/<name>-500.webp
    alt: { type: String, trim: true, maxlength: 125, default: '' },
    categoryName: { type: String, required: true, trim: true },
    subcategory: { type: mongoose.Schema.Types.ObjectId, ref: 'Subcategory', default: null },
    background: { type: String, enum: BACKGROUNDS, default: 'bg-card' },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0, index: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('HeroCard', heroCardSchema);
module.exports.BACKGROUNDS = BACKGROUNDS;
