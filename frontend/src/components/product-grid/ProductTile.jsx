import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaWhatsapp } from 'react-icons/fa';
import { getImageUrl } from '../../utils/imageHelper';
import { ImageLoader } from '../../utils/imageLoader';
import { buildProductWhatsAppUrl } from '../../utils/whatsappHelper';
import { categoryLabel } from '../navbar/navLinks';

const productUrl = (p) => `/product/${p.slug || p._id}`;
const isLuxury = (p) => (p.categories || []).some((c) => /^lux[au]ry collection$/i.test(c));
const isFeatured = (p) => (p.categories || []).includes('featuredProducts');

/** Five stars filled to the rating, like a marketplace listing. */
export const Stars = ({ value }) => {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  const star = 'M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z';
  const row = (cls) => (
    <svg viewBox="0 0 100 20" className={cls} aria-hidden="true">
      {[0, 20, 40, 60, 80].map((x) => <path key={x} d={star} transform={`translate(${x} 0)`} />)}
    </svg>
  );
  return (
    <span className="sc-stars">
      {row('is-empty')}
      <span className="sc-stars-fill" style={{ width: `${pct}%` }}>{row('is-full')}</span>
    </span>
  );
};

const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}K` : String(n));

/** Price like a marketplace: small currency, large whole units, raised cents. */
export const Price = ({ value }) => {
  const [whole, cents] = Number(value).toFixed(2).split('.');
  return (
    <p className="sc-price" aria-label={`US$${whole}.${cents}`}>
      <span className="sc-cur">US$</span>
      <span className="sc-whole">{Number(whole).toLocaleString()}</span>
      {cents !== '00' && <span className="sc-cents">{cents}</span>}
    </p>
  );
};

const CardImage = ({ src, alt, eager }) => {
  const original = getImageUrl(src);
  const sources = [...new Set([ImageLoader.getOptimizedUrl(original, 'small', 'avif'), original])];
  const [attempt, setAttempt] = useState(0);
  return (
    <img
      src={sources[attempt]}
      alt={alt}
      width={400}
      height={400}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      decoding="async"
      draggable={false}
      onError={() => setAttempt((n) => Math.min(n + 1, sources.length - 1))}
    />
  );
};

const plain = (text) => String(text || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const sameText = (a, b) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * A short plain-text summary: the admin's short description, else the SEO
 * text, else the description, skipping any that only repeat the title.
 */
const summaryOf = (p) => {
  const title = plain(p.title);
  return [p.shortDescription, p.seoDescription, p.description]
    .map(plain)
    .find((text) => text && !sameText(text, title)) || '';
};

const ProductTile = ({ product: p, eager }) => {
  const badge = isLuxury(p) ? 'Luxury' : isFeatured(p) ? 'Featured' : null;
  const category = (p.categories || []).find((c) => c && c.trim() && c !== 'featuredProducts' && !/^lux[au]ry collection$/i.test(c));
  const hasRating = typeof p.rating === 'number' && p.rating > 0;
  const summary = summaryOf(p);

  return (
    <article className={`sc ${p.isSoldOut ? 'is-sold' : ''}`}>
      <Link to={productUrl(p)} className="sc-media" tabIndex={-1} aria-hidden="true">
        {badge && <span className="sc-badge">{badge}</span>}
        <CardImage src={p.image} alt="" eager={eager} />
      </Link>
      <div className="sc-body">
        <div className="sc-top">
          <span className="sc-meta">{category ? categoryLabel(category) : 'Collection'}</span>
          <span className={`sc-stock ${p.isSoldOut ? 'is-out' : ''}`}>{p.isSoldOut ? 'Sold out' : 'In stock'}</span>
        </div>
        <h3 className="sc-title">
          <Link to={productUrl(p)}>{p.title}</Link>
        </h3>
        {summary && <p className="sc-desc">{summary}</p>}
        {hasRating && (
          <p className="sc-rating" aria-label={`Rated ${p.rating} out of 5${p.reviewCount ? `, ${p.reviewCount} reviews` : ''}`}>
            <Stars value={p.rating} />
            <span className="sc-rating-value" aria-hidden="true">{p.rating.toFixed(1)}</span>
            {p.reviewCount > 0 && <span className="sc-rating-count" aria-hidden="true">({compact(p.reviewCount)})</span>}
          </p>
        )}
        <div className="sc-foot">
          {Number(p.price) > 0 ? <Price value={p.price} /> : <p className="sc-request">Price on request</p>}
          {!p.isSoldOut && (
            <a
              className="sc-wa"
              href={buildProductWhatsAppUrl(p)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Enquire about ${p.title} on WhatsApp`}
              title="Enquire on WhatsApp"
            >
              <FaWhatsapp aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
};

export default memo(ProductTile);
