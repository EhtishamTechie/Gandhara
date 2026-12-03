const mongoose = require('mongoose');

/**
 * HeritageBook: the home page "book" of Taxila places (a single document).
 *
 *  - frontCover / backCover: cover artwork uploaded in the admin panel.
 *  - pages: one per place, in reading order. Each page links to a VisitPlace;
 *    its URL is resolved from the place when the book is read, so a renamed
 *    slug keeps working. `image` is either an upload made for the book or the
 *    place's own photo.
 */

const coverSchema = new mongoose.Schema(
  {
    image: { type: String, default: '' },
    imageSmall: { type: String, default: '' }
  },
  { _id: false }
);

const pageSchema = new mongoose.Schema(
  {
    image: { type: String, required: true },
    imageSmall: { type: String, default: '' },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    line: { type: String, trim: true, maxlength: 140, default: '' },
    place: { type: mongoose.Schema.Types.ObjectId, ref: 'VisitPlace', required: true }
  },
  { timestamps: true }
);

const heritageBookSchema = new mongoose.Schema(
  {
    configKey: { type: String, default: 'main', unique: true },
    frontCover: { type: coverSchema, default: () => ({}) },
    backCover: { type: coverSchema, default: () => ({}) },
    pages: { type: [pageSchema], default: [] }
  },
  { timestamps: true }
);

module.exports = mongoose.model('HeritageBook', heritageBookSchema);
