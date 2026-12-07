import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Check, ChevronLeft, ChevronRight, Hand, MessageCircle, Phone, Share2, Truck } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import SEOHead from '../SEOHead';
import ProductStage from './ProductStage';
import ProductTile, { Price, Stars } from '../product-grid/ProductTile';
import { categoryLabel, DELIVERY_INFO_PATH } from '../navbar/navLinks';
import { buildProductWhatsAppUrl, buildWhatsAppUrl, resolveProductImagePath, toAbsoluteUrl } from '../../utils/whatsappHelper';
import '../product-grid/ProductGrid.css';
import './ProductView.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const SITE = 'https://gandhara-arts-and-taxila-stone-crafts.com';
const PHONE = { label: '+92 300 556 7507', tel: '+923005567507' };
const NOT_A_COLLECTION = /^(featuredProducts|lux[au]ry collection)$/i;
const RAIL_SIZE = 12;

const stripTags = (text) => String(text || '')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|li|h\d)>/gi, '\n')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');
const oneLine = (text) => stripTags(text).replace(/\s+/g, ' ').trim();
const paragraphsOf = (text) => stripTags(text).split(/\n+/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');
const categoryPath = (name) => `/category/${encodeURIComponent(name.trim().toLowerCase().replace(/\s+/g, '-'))}`;
const productPath = (p) => `/product/${p.slug || p._id}`;
/** A short reference the customer can quote on WhatsApp or the phone. */
const referenceOf = (p) => `GA-${String(p._id || '').slice(-6).toUpperCase()}`;

/** Any list already loaded (shop, category, this page's rail) shows the piece instantly. */
const findCached = (client, id) => {
  const hit = (p) => p && (p._id === id || p.slug === id);
  const search = (data) => {
    if (!data) return undefined;
    if (Array.isArray(data)) return data.find(hit);
    if (Array.isArray(data.pages)) {
      for (const page of data.pages) { const found = search(page); if (found) return found; }
      return undefined;
    }
    return Array.isArray(data.products) ? data.products.find(hit) : undefined;
  };
  for (const [, data] of client.getQueriesData({ queryKey: ['products'] })) {
    const found = search(data);
    if (found) return found;
  }
  return undefined;
};

/** Gold wax-seal monogram, drawn once as inline SVG. */
const Seal = () => (
  <svg className="pv-seal" viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <path id="pv-seal-ring" d="M60,60 m-42,0 a42,42 0 1,1 84,0 a42,42 0 1,1 -84,0" />
    </defs>
    <circle cx="60" cy="60" r="56" className="pv-seal-disc" />
    <circle cx="60" cy="60" r="31" className="pv-seal-inner" />
    <text className="pv-seal-ring"><textPath href="#pv-seal-ring">GANDHARA ARTS · TAXILA · PAKISTAN ·</textPath></text>
    <text x="60" y="69" textAnchor="middle" className="pv-seal-mono">GA</text>
  </svg>
);

const Skeleton = () => (
  <div className="pv" aria-busy="true">
    <div className="pv-wrap">
      <div className="pv-main">
        <div className="pv-stage"><div className="pv-frame pv-shimmer" /></div>
        <div className="pv-folio">
          {[40, 90, 70, 30, 100].map((w) => <span key={w} className="pv-line pv-shimmer" style={{ width: `${w}%` }} />)}
        </div>
      </div>
    </div>
  </div>
);

/**
 * Product page, "The Collector's Folio": the piece on a spot-lit stage,
 * a concise buying panel, its story beside a provenance card, and more
 * pieces from the same collection. Only real product data is shown.
 */
const ProductView = () => {
  const { productId } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();

  const { data: product, isPending, isError, error, refetch } = useQuery({
    queryKey: ['product', productId],
    queryFn: async ({ signal }) => (await axios.get(`${API}/api/products/${encodeURIComponent(productId)}`, { signal })).data,
    placeholderData: () => findCached(client, productId),
    enabled: Boolean(productId),
    staleTime: 10 * 60 * 1000,
    retry: (count, err) => err?.response?.status !== 404 && count < 2
  });

  const collection = useMemo(
    () => (product?.categories || []).find((c) => c && c.trim() && !NOT_A_COLLECTION.test(c.trim())) || '',
    [product]
  );

  // One light request feeds both the previous/next pager and the rail
  const { data: siblings = [] } = useQuery({
    queryKey: ['products', 'collection', collection],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get(`${API}/api/products/category/${encodeURIComponent(collection)}`, { params: { limit: 50 }, signal });
      return Array.isArray(data) ? data : data?.products || [];
    },
    enabled: Boolean(collection),
    staleTime: 5 * 60 * 1000
  });

  const position = product ? siblings.findIndex((p) => p._id === product._id) : -1;
  const prev = position > 0 ? siblings[position - 1] : null;
  const next = position >= 0 && position < siblings.length - 1 ? siblings[position + 1] : null;
  const rail = useMemo(() => {
    if (!product) return [];
    const others = position >= 0
      ? [...siblings.slice(position + 1), ...siblings.slice(0, position)]
      : siblings.filter((p) => p._id !== product._id);
    return others.slice(0, RAIL_SIZE);
  }, [siblings, position, product]);

  // Replace, so Back returns to the listing rather than the previous piece
  const goTo = (p) => p && navigate(productPath(p), { replace: true });
  const step = (dir) => goTo(dir > 0 ? next : prev);

  // ← / → step through the collection
  const stepRef = useRef(step);
  stepRef.current = step;
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowLeft') stepRef.current(-1);
      else if (e.key === 'ArrowRight') stepRef.current(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Phones: an order bar slides up once the main buttons scroll away
  const ctaRef = useRef(null);
  const [dock, setDock] = useState(false);
  const hasProduct = Boolean(product);
  useEffect(() => {
    const el = ctaRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([entry]) => setDock(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [hasProduct]);
  useEffect(() => {
    const root = document.documentElement;
    if (dock) root.dataset.pvDock = '';
    else delete root.dataset.pvDock;
    return () => { delete root.dataset.pvDock; };
  }, [dock]);

  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (isPending) return <Skeleton />;
  if (isError || !product) {
    const missing = error?.response?.status === 404;
    return (
      <div className="pv">
        <div className="pv-wrap pv-state">
          <h1>{missing ? 'This piece could not be found' : 'This piece could not be loaded'}</h1>
          {missing
            ? <Link to="/products" className="pv-btn is-gold">Browse the shop</Link>
            : <button type="button" className="pv-btn is-gold" onClick={() => refetch()}>Try again</button>}
        </div>
      </div>
    );
  }

  const title = product.seoTitle || product.title;
  const images = [...new Set([product.image, ...(Array.isArray(product.images) ? product.images : [])].filter(Boolean))];
  const summary = [product.shortDescription, product.seoDescription].map(oneLine).find((t) => t && !same(t, oneLine(title))) || '';
  const story = paragraphsOf(product.description).filter((p) => !same(p, summary) && !same(p, oneLine(title)));
  const hasRating = typeof product.rating === 'number' && product.rating > 0;
  const hasPrice = Number(product.price) > 0;
  const soldOut = Boolean(product.isSoldOut);
  const reference = referenceOf(product);
  const canonical = `${SITE}${productPath(product)}`;
  const shareUrl = `${window.location.origin}${productPath(product)}`;
  const imageUrl = toAbsoluteUrl(resolveProductImagePath(product));
  const orderUrl = soldOut
    ? buildWhatsAppUrl(`Hello! "${title}" (ref. ${reference}) is sold out. Could you make a similar piece? ${shareUrl}`)
    : buildProductWhatsAppUrl(product);

  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title, url: shareUrl }); } catch { /* closed by the user */ }
      return;
    }
    try { await navigator.clipboard.writeText(shareUrl); setCopied(true); } catch { /* clipboard blocked */ }
  };

  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        name: product.title,
        image: imageUrl,
        description: oneLine(product.seoDescription || product.description),
        sku: reference,
        url: canonical,
        brand: { '@type': 'Brand', name: 'Gandhara Arts' },
        ...(collection && { category: categoryLabel(collection) }),
        ...(hasPrice && {
          offers: {
            '@type': 'Offer',
            url: canonical,
            priceCurrency: 'USD',
            price: Number(product.price).toFixed(2),
            availability: soldOut ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
            seller: { '@type': 'Organization', name: 'Gandhara Arts', url: SITE }
          }
        }),
        ...(hasRating && product.reviewCount > 0 && {
          aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating, reviewCount: product.reviewCount, bestRating: 5, worstRating: 1 }
        })
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
          { '@type': 'ListItem', position: 2, name: 'Shop', item: `${SITE}/products` },
          ...(collection ? [{ '@type': 'ListItem', position: 3, name: categoryLabel(collection), item: `${SITE}${categoryPath(collection)}` }] : []),
          { '@type': 'ListItem', position: collection ? 4 : 3, name: product.title }
        ]
      }
    ]
  };

  return (
    <div className="pv">
      <SEOHead
        title={product.seoTitle || `${product.title} | Gandhara Arts`}
        description={oneLine(product.seoDescription || product.shortDescription || product.description).slice(0, 160)}
        keywords={product.metaKeywords?.length ? product.metaKeywords : product.keywords || []}
        image={imageUrl}
        canonicalUrl={canonical}
        ogType="product"
        structuredData={structuredData}
      />

      <div className="pv-wrap">
        <div className="pv-topline">
          <nav className="pv-crumbs" aria-label="Breadcrumb">
            <ol>
              <li><Link to="/">Home</Link></li>
              <li><Link to="/products">Shop</Link></li>
              {collection && <li><Link to={categoryPath(collection)}>{categoryLabel(collection)}</Link></li>}
              <li aria-current="page"><span>{product.title}</span></li>
            </ol>
          </nav>
          {position >= 0 && siblings.length > 1 && (
            <div className="pv-pager" role="group" aria-label="Browse this collection">
              <button type="button" onClick={() => step(-1)} disabled={!prev} aria-label="Previous piece"><ChevronLeft aria-hidden="true" /></button>
              <span aria-live="polite">{position + 1} <i>/</i> {siblings.length}</span>
              <button type="button" onClick={() => step(1)} disabled={!next} aria-label="Next piece"><ChevronRight aria-hidden="true" /></button>
            </div>
          )}
        </div>

        <div className="pv-main">
          <ProductStage key={product._id} images={images} alt={product.imageAlt || product.title} onSwipe={step} />

          <div className="pv-folio">
            {collection && (
              <p className="pv-eyebrow">
                <Link to={categoryPath(collection)}>{categoryLabel(collection)}</Link>
                {product.subcategory && <span>{product.subcategory}</span>}
              </p>
            )}
            <h1 className="pv-title">{product.title || title}</h1>

            {hasRating && (
              <p className="pv-rating" aria-label={`Rated ${product.rating.toFixed(1)} out of 5${product.reviewCount ? `, ${product.reviewCount} reviews` : ''}`}>
                <Stars value={product.rating} />
                <span aria-hidden="true">{product.rating.toFixed(1)}</span>
                {product.reviewCount > 0 && <span className="pv-muted" aria-hidden="true">· {product.reviewCount.toLocaleString()} reviews</span>}
              </p>
            )}

            <div className="pv-price">
              {hasPrice ? <Price value={product.price} /> : <p className="pv-request">Price on request</p>}
              <span className={`pv-stock ${soldOut ? 'is-out' : ''}`}>{soldOut ? 'Sold out' : 'In stock'}</span>
            </div>

            {summary && <p className="pv-summary">{summary}</p>}

            <div className="pv-actions" ref={ctaRef}>
              <a href={orderUrl} target="_blank" rel="noopener noreferrer" className="pv-btn is-gold">
                <FaWhatsapp aria-hidden="true" /> {soldOut ? 'Ask for a similar piece' : 'Order on WhatsApp'}
              </a>
              <div className="pv-actions-row">
                <a href={`tel:${PHONE.tel}`} className="pv-btn is-line"><Phone aria-hidden="true" /> Call us</a>
                <button type="button" className="pv-btn is-line" onClick={share}>
                  {copied ? <><Check aria-hidden="true" /> Link copied</> : <><Share2 aria-hidden="true" /> Share</>}
                </button>
              </div>
            </div>

            <ul className="pv-assure">
              <li><Hand aria-hidden="true" /> Handcrafted in Taxila</li>
              <li><Truck aria-hidden="true" /> <Link to={DELIVERY_INFO_PATH}>Worldwide delivery</Link></li>
              <li><MessageCircle aria-hidden="true" /> Personal help on WhatsApp</li>
            </ul>
          </div>
        </div>

        <div className={`pv-details ${story.length ? '' : 'is-single'}`}>
          {story.length > 0 && (
            <section className="pv-story" aria-labelledby="pv-story-title">
              <h2 id="pv-story-title">About this piece</h2>
              {story.map((p, i) => <p key={i}>{p}</p>)}
            </section>
          )}

          <aside className="pv-provenance" aria-labelledby="pv-prov-title">
            <Seal />
            <h2 id="pv-prov-title">Provenance</h2>
            <dl>
              {collection && <div><dt>Collection</dt><dd><Link to={categoryPath(collection)}>{categoryLabel(collection)}</Link></dd></div>}
              {product.subcategory && <div><dt>Type</dt><dd>{product.subcategory}</dd></div>}
              {product.stoneType && <div><dt>Stone</dt><dd>{product.stoneType}</dd></div>}
              <div><dt>Ships from</dt><dd>Taxila, Pakistan</dd></div>
              <div><dt>Availability</dt><dd>{soldOut ? 'Sold out' : 'Available'}</dd></div>
              <div><dt>Reference</dt><dd className="pv-ref">{reference}</dd></div>
            </dl>
            <p className="pv-note">Quote the reference when you order by WhatsApp or phone ({PHONE.label}).</p>
          </aside>
        </div>

        {rail.length > 0 && (
          <section className="pv-more" aria-labelledby="pv-more-title">
            <div className="pv-more-head">
              <h2 id="pv-more-title">More from {categoryLabel(collection)}</h2>
              <Link to={categoryPath(collection)}>View all</Link>
            </div>
            <div className="pv-rail">
              {rail.map((p) => <div key={p._id} className="pv-rail-item"><ProductTile product={p} /></div>)}
            </div>
          </section>
        )}
      </div>

      {/* In <body>: the page transition wrapper would otherwise pin "fixed" to itself */}
      {createPortal(
      <div className={`pv-dock ${dock ? 'is-on' : ''}`} inert={!dock}>
        <div className="pv-dock-price">
          {hasPrice ? <Price value={product.price} /> : <span className="pv-request">Price on request</span>}
        </div>
        <a href={orderUrl} target="_blank" rel="noopener noreferrer" className="pv-btn is-gold">
          <FaWhatsapp aria-hidden="true" /> {soldOut ? 'Ask on WhatsApp' : 'Order on WhatsApp'}
        </a>
      </div>,
      document.body
      )}
    </div>
  );
};

export default ProductView;
