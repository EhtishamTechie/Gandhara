import { Fragment, useEffect, useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import SEOHead from '../components/SEOHead';
import { getImageUrl } from '../utils/imageHelper';
import { useCategoryTree, useInfiniteProductsByCategory } from '../hooks/useApi';
import { categoryLabel } from '../components/navbar/navLinks';
import ProductGrid from '../components/product-grid/ProductGrid';
import ShopLayout, { SortSelect, ShopState } from '../components/product-grid/ShopLayout';
import { readSort } from '../components/product-grid/sortOptions';

const SITE = 'https://gandhara-arts-and-taxila-stone-crafts.com';
const PAGE_SIZE = 24;

/** "gandhara-art" -> "Gandhara Art", used until the category tree arrives. */
const fromSlug = (slug) => (slug || '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Breadcrumb trail in the results bar, with its schema.org data. */
const Crumbs = ({ items }) => (
  <>
    <script type="application/ld+json">
      {JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: item.name,
          ...(item.url && { item: `${SITE}${item.url}` })
        }))
      })}
    </script>
    <nav aria-label="Breadcrumb" className="sp-crumbs">
      {items.map((item, i) => (
        <Fragment key={item.name + i}>
          {i > 0 && <ChevronRight aria-hidden="true" />}
          {item.url ? <Link to={item.url}>{item.name}</Link> : <strong aria-current="page">{item.name}</strong>}
        </Fragment>
      ))}
    </nav>
  </>
);

/** Every category as a link; the open one lists its subcategories. */
const CategoryNav = ({ tree, current, sub }) => (
  <div className="sp-facets">
    <div className="sp-facet-head">
      <h2>Categories</h2>
      <Link to="/products" className="sp-clear">All products</Link>
    </div>
    <ul className="sp-facet-list">
      {tree.map((cat) => {
        const open = cat.slug === current;
        return (
          <li key={cat.slug}>
            <Link
              to={`/category/${cat.slug}`}
              className={`sp-link ${open && !sub ? 'is-active' : ''} ${open ? 'is-open' : ''}`}
              aria-current={open && !sub ? 'page' : undefined}
            >
              {categoryLabel(cat.name)}
            </Link>
            {open && cat.children?.length > 0 && (
              <ul className="sp-sub-list">
                {cat.children.map((child) => (
                  <li key={child.slug}>
                    <Link
                      to={`/category/${cat.slug}?sub=${child.slug}`}
                      className={`sp-sub ${sub === child.slug ? 'is-active' : ''}`}
                      aria-current={sub === child.slug ? 'page' : undefined}
                    >
                      {child.name}
                    </Link>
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

/** Subcategory shortcuts above the grid, so phones reach them in one tap. */
const SubChips = ({ category, sub }) => (category?.children?.length > 0 ? (
  <nav className="sp-chips" aria-label={`${categoryLabel(category.name)} subcategories`}>
    <Link to={`/category/${category.slug}`} className={`sp-chip ${!sub ? 'is-active' : ''}`}>All</Link>
    {category.children.map((child) => (
      <Link
        key={child.slug}
        to={`/category/${category.slug}?sub=${child.slug}`}
        className={`sp-chip ${sub === child.slug ? 'is-active' : ''}`}
      >
        {child.name}
      </Link>
    ))}
  </nav>
) : null);

/**
 * A category (and optional subcategory) in the shop's marketplace layout:
 * category links in the sidebar, sort in the results bar, the shared grid.
 */
const ProductPage = () => {
  const { categoryName } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const subSlug = params.get('sub') || '';
  const sort = readSort(params.get('sort'));

  const { data: treeData } = useCategoryTree();
  const tree = useMemo(() => treeData?.tree || [], [treeData]);
  const category = tree.find((c) => c.slug === categoryName);
  const subcategory = category?.children?.find((c) => c.slug === subSlug);

  const title = category ? categoryLabel(category.name) : fromSlug(categoryName);
  const subTitle = subSlug ? (subcategory?.name || fromSlug(subSlug)) : '';

  useEffect(() => { window.scrollTo(0, 0); }, [categoryName, subSlug]);

  const query = useInfiniteProductsByCategory(fromSlug(categoryName), subSlug, PAGE_SIZE, sort);
  const products = useMemo(
    () => (query.data?.pages || []).flatMap((page) => {
      const items = page?.products || page || [];
      return Array.isArray(items) ? items : [];
    }),
    [query.data]
  );

  const setSort = (value) => {
    const next = new URLSearchParams(params);
    if (value === 'newest') next.delete('sort'); else next.set('sort', value);
    setParams(next, { replace: true });
  };

  const pageUrl = `/category/${categoryName}${subSlug ? `?sub=${encodeURIComponent(subSlug)}` : ''}`;
  const seoTitle = subTitle ? `${subTitle} (${title}) - Gandhara Arts Collection` : `${title} - Gandhara Arts Collection`;
  const seoDescription = subTitle
    ? `Explore authentic handcrafted ${subTitle.toLowerCase()} in our ${title} collection from Gandhara Arts, Taxila, Pakistan.`
    : `Explore authentic ${title.toLowerCase()} from Gandhara Arts. Hand-carved stone sculptures and heritage pieces from Taxila, Pakistan.`;

  const crumbs = [
    { name: 'Home', url: '/' },
    { name: 'Shop', url: '/products' },
    ...(subTitle
      ? [{ name: title, url: `/category/${categoryName}` }, { name: subTitle }]
      : [{ name: title }])
  ];

  return (
    <>
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        keywords={`${subTitle ? `${subTitle.toLowerCase()}, ` : ''}${title.toLowerCase()}, gandhara arts, taxila sculptures, pakistani stone crafts, stone carvings`}
        canonicalUrl={`${SITE}${pageUrl}`}
        ogType="website"
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: subTitle ? `${subTitle} - ${title} Collection` : `${title} Collection`,
          description: seoDescription,
          url: `${SITE}${pageUrl}`,
          provider: { '@type': 'Organization', name: 'Gandhara Arts', url: SITE },
          hasPart: products.slice(0, 5).map((p) => ({
            '@type': 'Product',
            name: p.title,
            description: p.shortDescription || p.seoDescription || undefined,
            image: getImageUrl(p.image || p.images?.[0]),
            url: `${SITE}/product/${p.slug || p._id}`,
            ...(Number(p.price) > 0 && {
              offers: {
                '@type': 'Offer',
                price: p.price,
                priceCurrency: 'USD',
                availability: p.isSoldOut ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock'
              }
            })
          }))
        }}
      />
      <ShopLayout
        title={subTitle || title}
        subtitle={<Crumbs items={crumbs} />}
        sidebarLabel="Categories"
        filterCount={subSlug ? 1 : 0}
        sidebar={<CategoryNav tree={tree} current={categoryName} sub={subSlug} />}
        controls={<SortSelect value={sort} onChange={setSort} />}
        above={<SubChips category={category} sub={subSlug} />}
      >
        {query.isError && products.length === 0 ? (
          <ShopState message="Products could not be loaded." action="Try again" onAction={() => query.refetch()} />
        ) : !query.isPending && products.length === 0 ? (
          subSlug ? (
            <ShopState
              message={`No ${subTitle.toLowerCase()} in ${title} yet.`}
              action={`View all ${title}`}
              onAction={() => navigate(`/category/${categoryName}`)}
            />
          ) : (
            <ShopState message="No products in this category yet." action="Browse the shop" onAction={() => navigate('/products')} />
          )
        ) : (
          <ProductGrid
            products={products}
            loading={query.isPending}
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

export default ProductPage;
