import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import axios from 'axios';
import SEOHead from '../../components/SEOHead';
import { useCategoryTree } from '../../hooks/useApi';
import { categoryLabel } from '../../components/navbar/navLinks';
import ProductGrid from '../../components/product-grid/ProductGrid';
import ShopLayout, { SortSelect, ShopState } from '../../components/product-grid/ShopLayout';
import { readSort } from '../../components/product-grid/sortOptions';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const PAGE_SIZE = 24;

/** Category checkboxes, with the subcategories of each ticked category. */
const Facets = ({ tree, selected, sub, onToggle, onSub, onClear }) => (
  <div className="sp-facets">
    <div className="sp-facet-head">
      <h2>Category</h2>
      {(selected.length > 0 || sub) && (
        <button type="button" className="sp-clear" onClick={onClear}>Clear</button>
      )}
    </div>
    <ul className="sp-facet-list">
      {tree.map((cat) => {
        const checked = selected.includes(cat.slug);
        return (
          <li key={cat.slug}>
            <label className="sp-check">
              <input type="checkbox" checked={checked} onChange={() => onToggle(cat.slug)} />
              <span>{categoryLabel(cat.name)}</span>
            </label>
            {checked && cat.children?.length > 0 && (
              <ul className="sp-sub-list">
                {cat.children.map((child) => (
                  <li key={child.slug}>
                    <button
                      type="button"
                      className={`sp-sub ${sub === child.name ? 'is-active' : ''}`}
                      aria-pressed={sub === child.name}
                      onClick={() => onSub(sub === child.name ? '' : child.name)}
                    >
                      {child.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  </div>
);

/**
 * The shop: every product in one grid, filtered by category in the sidebar
 * (a drawer on phones). Filters and sort live in the URL so a view can be shared.
 */
const ShopPage = () => {
  const [params, setParams] = useSearchParams();
  const { data: treeData } = useCategoryTree();
  const tree = useMemo(() => treeData?.tree || [], [treeData]);

  const selected = useMemo(() => (params.get('c') || '').split(',').filter(Boolean), [params]);
  const sub = params.get('sub') || '';
  const sort = readSort(params.get('sort'));

  // Slugs in the URL, names for the API
  const names = useMemo(
    () => selected.map((slug) => tree.find((c) => c.slug === slug)?.name).filter(Boolean),
    [selected, tree]
  );
  const waitingForTree = selected.length > 0 && tree.length === 0;

  const update = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };
  const toggle = (slug) => {
    const list = selected.includes(slug) ? selected.filter((s) => s !== slug) : [...selected, slug];
    update({ c: list.join(','), sub: '' });
  };

  const query = useInfiniteQuery({
    queryKey: ['shop', names.join('|'), sub, sort],
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await axios.get(`${API_BASE_URL}/api/products`, {
        params: {
          page: pageParam,
          limit: PAGE_SIZE,
          sort,
          ...(names.length ? { category: names.join('|') } : {}),
          ...(sub ? { subcategory: sub } : {})
        },
        signal
      });
      return data;
    },
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    enabled: !waitingForTree,
    staleTime: 5 * 60 * 1000
  });
  const products = useMemo(() => query.data?.pages.flatMap((p) => p.products) || [], [query.data]);

  const heading = names.length ? names.map(categoryLabel).join(', ') + (sub ? ` · ${sub}` : '') : 'All products';
  const loading = query.isPending || waitingForTree;
  const clearFilters = () => update({ c: '', sub: '' });

  return (
    <>
      <SEOHead
        title="Shop Hand-Carved Stone Art | Gandhara Arts"
        description="Browse hand-carved Gandhara sculptures, stone décor, fountains and heritage crafts from Taxila, Pakistan. Filter by category and enquire on WhatsApp."
        url={window.location.href}
      />
      <ShopLayout
        title="Shop"
        subtitle={<>Showing <strong>{heading}</strong></>}
        filterCount={selected.length + (sub ? 1 : 0)}
        sidebar={(
          <Facets
            tree={tree}
            selected={selected}
            sub={sub}
            onToggle={toggle}
            onSub={(value) => update({ sub: value })}
            onClear={clearFilters}
          />
        )}
        controls={<SortSelect value={sort} onChange={(v) => update({ sort: v === 'newest' ? '' : v })} />}
      >
        {query.isError && products.length === 0 ? (
          <ShopState message="Products could not be loaded." action="Try again" onAction={() => query.refetch()} />
        ) : !loading && products.length === 0 ? (
          <ShopState message="No products match these filters." action="Clear filters" onAction={clearFilters} />
        ) : (
          <ProductGrid
            products={products}
            loading={loading}
            loadingMore={query.isFetchingNextPage}
            hasMore={query.hasNextPage}
            failedMore={query.isError}
            onLoadMore={query.fetchNextPage}
          />
        )}
      </ShopLayout>
    </>
  );
};

export default ShopPage;
