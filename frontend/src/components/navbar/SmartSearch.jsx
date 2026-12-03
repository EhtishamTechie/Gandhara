import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutGrid, Landmark, Loader2, Package, Search, X } from 'lucide-react';
import { useSearchSuggestions } from '../../hooks/useApi';
import NavThumb from './NavThumb';

const DEBOUNCE_MS = 220;
const MIN_CHARS = 1;

const TYPE_META = {
  product: { heading: 'Products', tag: 'Product', Icon: Package },
  category: { heading: 'Categories', tag: 'Category', Icon: LayoutGrid },
  visit: { heading: 'Visit Taxila', tag: 'Visit Taxila', Icon: Landmark }
};

const Highlight = ({ text, query }) => {
  const words = query.split(/\s+/).filter((w) => w.length >= MIN_CHARS);
  if (words.length === 0) return text;
  const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  // With one capture group, split() puts matches at the odd indexes.
  return text.split(new RegExp(`(${pattern})`, 'gi')).map((part, i) =>
    i % 2 ? <mark key={i}>{part}</mark> : part
  );
};

/**
 * Navbar search across products, categories and Visit Taxila, with an
 * autocomplete listbox (ARIA combobox pattern). `allTrigger` is the category
 * button rendered at the left edge of the bar.
 */
const SmartSearch = ({ allTrigger, onFocus }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const listId = useId();
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const query = text.trim();

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // Keep the bar in step with the results page; clear it elsewhere.
  useEffect(() => {
    const urlQuery = location.pathname === '/search'
      ? new URLSearchParams(location.search).get('q') || ''
      : '';
    setText(urlQuery);
    setIsOpen(false);
    setActiveIndex(-1);
  }, [location.pathname, location.search]);

  const { data, isError, isFetching } = useSearchSuggestions(isOpen ? debounced : '');
  const isLoading = isFetching || query !== debounced;
  const showPanel = isOpen && query.length >= MIN_CHARS;

  const results = useMemo(() => data?.results || [], [data]);
  const correctedQuery = results.length > 0 ? data.correctedQuery : null;
  // The API already sends results grouped by type, related items last.
  const groups = useMemo(() => {
    const list = [];
    results.forEach((item, index) => {
      const last = list[list.length - 1];
      const key = item.related ? 'related' : item.type;
      if (last?.key === key) last.items.push({ item, index });
      else list.push({ key, items: [{ item, index }] });
    });
    return list;
  }, [results]);

  useEffect(() => setActiveIndex(-1), [results]);

  useEffect(() => {
    if (activeIndex < 0) return;
    listRef.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [isOpen]);

  const finish = () => {
    setIsOpen(false);
    inputRef.current?.blur();
  };

  const goToResults = () => {
    navigate(`/search?q=${encodeURIComponent(query)}`);
    finish();
  };

  const submit = (e) => {
    e.preventDefault();
    if (showPanel && results[activeIndex]) {
      navigate(results[activeIndex].url);
      setText('');
      finish();
    } else if (query) {
      goToResults();
    } else {
      inputRef.current?.focus();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (showPanel) setIsOpen(false);
      else setText('');
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (query.length < MIN_CHARS) return;
    e.preventDefault();
    if (!isOpen) {
      setIsOpen(true);
    } else if (results.length > 0) {
      // One extra stop (-1) means "back in the input".
      const stops = results.length + 1;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((i) => ((i + 1 + step + stops) % stops) - 1);
    }
  };

  const clear = () => {
    setText('');
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const optionId = (index) => `${listId}-option-${index}`;
  const hasResults = results.length > 0;

  return (
    <div
      className={`gnav-search ${isOpen ? 'is-open' : ''}`}
      ref={rootRef}
      onBlur={(e) => {
        if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget)) setIsOpen(false);
      }}
    >
      <form
        className="gnav-search-bar"
        role="search"
        onSubmit={submit}
        onClick={(e) => {
          // Opening the category menu replaces the suggestions.
          if (e.target.closest('[data-category-trigger]')) setIsOpen(false);
        }}
      >
        {allTrigger}
        <input
          ref={inputRef}
          type="text"
          className="gnav-search-input"
          role="combobox"
          aria-label="Search products, categories and Taxila experiences"
          aria-autocomplete="list"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-activedescendant={showPanel && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          placeholder="Search products, categories and Taxila experiences..."
          autoComplete="off"
          spellCheck="false"
          enterKeyHint="search"
          maxLength={100}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActiveIndex(-1);
            setIsOpen(true);
          }}
          onFocus={() => {
            setIsOpen(true);
            onFocus?.();
          }}
          onKeyDown={onKeyDown}
        />
        {showPanel && isLoading && <Loader2 className="gnav-search-spinner" aria-hidden="true" />}
        {text && (
          <button type="button" className="gnav-search-clear" aria-label="Clear search" onClick={clear}>
            <X aria-hidden="true" />
          </button>
        )}
        <button type="submit" className="gnav-search-submit" aria-label="Search">
          <Search aria-hidden="true" />
        </button>
      </form>

      <p className="sr-only" role="status">
        {showPanel && !isLoading && (hasResults ? `${results.length} suggestions available` : 'No suggestions')}
      </p>

      {showPanel && (
        // preventDefault keeps focus in the input while the dropdown is used.
        <div className="gnav-suggest" onMouseDown={(e) => e.preventDefault()}>
          {correctedQuery && (
            <p className="gnav-suggest-corrected">
              Showing matches for <strong>{correctedQuery}</strong>
            </p>
          )}
          <div id={listId} ref={listRef} role="listbox" aria-label="Search suggestions" className="gnav-suggest-list">
            {groups.map(({ key, items }) => {
              const heading = key === 'related' ? 'Related' : TYPE_META[key].heading;
              return (
                <div key={key} role="group" aria-label={heading} className="gnav-suggest-group">
                  <p className="gnav-suggest-heading" aria-hidden="true">{heading}</p>
                  {items.map(({ item, index }) => {
                    const { tag, Icon } = TYPE_META[item.type];
                    return (
                    <Link
                      key={item.id}
                      id={optionId(index)}
                      data-index={index}
                      to={item.url}
                      role="option"
                      aria-selected={index === activeIndex}
                      tabIndex={-1}
                      className={`gnav-suggest-item ${index === activeIndex ? 'is-active' : ''}`}
                      onMouseMove={() => setActiveIndex(index)}
                      onClick={() => {
                        setText('');
                        finish();
                      }}
                    >
                      <NavThumb image={item.image} fallback={<Icon />} />
                      <span className="gnav-suggest-text">
                        <span className="gnav-suggest-title"><Highlight text={item.title} query={correctedQuery || debounced} /></span>
                        {item.subtitle && <span className="gnav-suggest-sub">{item.subtitle}</span>}
                      </span>
                      <span className={`gnav-suggest-tag is-${item.type}`}>{tag}</span>
                    </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {!hasResults && isLoading && <p className="gnav-suggest-message">Searching…</p>}
          {!hasResults && !isLoading && isError && (
            <p className="gnav-suggest-message">Suggestions are unavailable right now. Please try again shortly.</p>
          )}
          {!hasResults && !isLoading && !isError && (
            <div className="gnav-suggest-message">
              <strong>No matches for “{query}”</strong>
              <span>Try a shorter keyword such as “Buddha”, “marble” or “stupa”.</span>
            </div>
          )}
          {hasResults && (
            <button type="button" className="gnav-suggest-more" onClick={goToResults}>
              <Search aria-hidden="true" /> See all results for “{query}”
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default SmartSearch;
