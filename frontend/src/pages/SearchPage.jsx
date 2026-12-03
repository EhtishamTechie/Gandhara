// src/pages/SearchPage.jsx
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, Grid3x3, Landmark, Search } from 'lucide-react';
import SEOHead from '../components/SEOHead';
import NavThumb from '../components/navbar/NavThumb';
import { useSearchResults } from '../hooks/useApi';
import ProductGrid from '../components/product-grid/ProductGrid';
import ShopLayout, { ShopState } from '../components/product-grid/ShopLayout';

/** Matching categories or Taxila places, as links in the sidebar. */
const MatchList = ({ title, items, icon }) => items.length > 0 && (
  <section className="sp-match">
    <div className="sp-facet-head"><h2>{title}</h2></div>
    <ul className="sp-facet-list">
      {items.map((item) => (
        <li key={item.id}>
          <Link to={item.url} className="sp-match-link">
            <NavThumb image={item.image} fallback={icon} />
            <span className="sp-match-text">
              <span>{item.title}</span>
              {item.subtitle && <small>{item.subtitle}</small>}
            </span>
            <ChevronRight aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

/** The same matches as one row of chips, for phones and tablets. */
const MatchChips = ({ categories, places }) => (categories.length + places.length > 0 ? (
  <nav className="sp-chips is-compact-only" aria-label="Matching categories and places">
    {categories.map((item) => (
      <Link key={item.id} to={item.url} className="sp-chip"><Grid3x3 aria-hidden="true" />{item.title}</Link>
    ))}
    {places.map((item) => (
      <Link key={item.id} to={item.url} className="sp-chip"><Landmark aria-hidden="true" />{item.title}</Link>
    ))}
  </nav>
) : null);

const SearchForm = ({ initial, onSearch }) => {
  const [value, setValue] = useState(initial);
  useEffect(() => setValue(initial), [initial]);
  return (
    <form
      className="sp-search"
      role="search"
      onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSearch(value.trim()); }}
    >
      <Search aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search products, categories and Taxila experiences…"
        aria-label="Search"
        autoFocus={!initial}
      />
      <button type="submit">Search</button>
    </form>
  );
};

/**
 * Search results in the shop's marketplace layout: matching categories and
 * Taxila places in the sidebar (chips on phones) and the shared product grid.
 */
const SearchPage = () => {
  const [params, setParams] = useSearchParams();
  const activeQuery = (params.get('q') || '').trim();
  const query = useSearchResults(activeQuery);

  const pages = useMemo(() => query.data?.pages || [], [query.data]);
  const products = useMemo(() => pages.flatMap((page) => page.products || []), [pages]);
  const categories = pages[0]?.categories || [];
  const places = pages[0]?.places || [];
  const corrected = pages[0]?.correctedQuery;
  const shownQuery = corrected || activeQuery;
  const hasMatches = products.length + categories.length + places.length > 0;
  const hasSideMatches = categories.length + places.length > 0;

  const runSearch = (q) => setParams({ q });

  const subtitle = !activeQuery ? 'Stone crafts, categories and Taxila experiences'
    : corrected ? <>Showing results for <strong>{shownQuery}</strong> · no exact matches for “{activeQuery}”</>
      : <>Showing results for <strong>{shownQuery}</strong></>;

  let content;
  if (!activeQuery) {
    content = (
      <div className="sp-state">
        <p>Search our hand-carved stone crafts, categories and Taxila experiences.</p>
        <SearchForm initial="" onSearch={runSearch} />
      </div>
    );
  } else if (query.isError && products.length === 0) {
    content = <ShopState message="Search is unavailable right now." action="Try again" onAction={() => query.refetch()} />;
  } else if (!query.isPending && !hasMatches) {
    content = (
      <div className="sp-state">
        <p>Nothing found for “{activeQuery}”. Try another word, or browse the shop.</p>
        <SearchForm initial={activeQuery} onSearch={runSearch} />
        <Link to="/products" className="sp-retry sp-retry-link">Browse the shop</Link>
      </div>
    );
  } else {
    content = (
      <>
        <MatchChips categories={categories} places={places} />
        {(query.isPending || products.length > 0) && (
          <ProductGrid
            products={products}
            loading={query.isPending}
            loadingMore={query.isFetchingNextPage}
            hasMore={query.hasNextPage}
            failedMore={query.isError}
            onLoadMore={query.fetchNextPage}
          />
        )}
      </>
    );
  }

  return (
    <>
      <SEOHead
        title={activeQuery ? `“${activeQuery}” – Search | Gandhara Arts` : 'Search | Gandhara Arts'}
        description="Search hand-carved Gandhara sculptures, stone décor and Taxila heritage experiences."
        url={window.location.href}
      />
      <ShopLayout
        title={activeQuery ? 'Search results' : 'Search'}
        subtitle={subtitle}
        drawer={false}
        sidebar={hasSideMatches ? (
          <>
            <MatchList title="Categories" items={categories} icon={<Grid3x3 />} />
            <MatchList title="Visit Taxila" items={places} icon={<Landmark />} />
          </>
        ) : null}
      >
        {content}
      </ShopLayout>
    </>
  );
};

export default SearchPage;
