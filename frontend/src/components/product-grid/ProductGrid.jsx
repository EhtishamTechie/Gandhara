import { useEffect, useRef } from 'react';
import ProductTile from './ProductTile';
import './ProductGrid.css';

export const GridSkeletons = ({ count }) => Array.from({ length: count }, (_, i) => (
  <div key={`s${i}`} className="sc sc-skeleton" aria-hidden="true">
    <div className="sc-media" />
    <div className="sc-body"><span /><span /><span /></div>
  </div>
));

/**
 * The product grid used everywhere products are listed: 2 columns on
 * phones, 3 from tablets up. The next page loads well before the visitor
 * reaches the end, and nothing here shows how many products there are.
 */
const ProductGrid = ({
  products,
  loading = false,
  loadingMore = false,
  hasMore = false,
  failedMore = false,
  onLoadMore,
  eagerCount = 6
}) => {
  const sentinel = useRef(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || !onLoadMore) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !loadingMore) onLoadMore();
    }, { rootMargin: '1400px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, onLoadMore, products.length]);

  return (
    <>
      <div className="pg-grid">
        {products.map((p, i) => <ProductTile key={p._id} product={p} eager={i < eagerCount} />)}
        {(loading || loadingMore) && <GridSkeletons count={loading ? 9 : 6} />}
      </div>
      <div ref={sentinel} className="pg-sentinel" aria-hidden="true" />
      {failedMore && products.length > 0 && (
        <div className="sp-state is-inline">
          <button type="button" className="sp-retry" onClick={onLoadMore}>Load more</button>
        </div>
      )}
    </>
  );
};

export default ProductGrid;
