import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDownIcon, MagnifyingGlassIcon, PlusIcon, XMarkIcon } from '@heroicons/react/20/solid';

const norm = (s) => s.toLowerCase().trim();

/** Top matches across categories and subcategories: starts-with first. */
const searchTree = (categories, query, limit = 5) => {
  const q = norm(query);
  if (!q) return [];
  const hits = [];
  categories.forEach((c) => {
    const name = norm(c.name);
    if (name.includes(q)) hits.push({ category: c.name, subcategory: '', score: name.startsWith(q) ? 0 : 1, count: c.count });
    c.subcategories.forEach((s) => {
      const sub = norm(s.name);
      if (sub.includes(q)) hits.push({ category: c.name, subcategory: s.name, score: sub.startsWith(q) ? 0.5 : 1.5, count: s.count });
    });
  });
  return hits.sort((a, b) => a.score - b.score || b.count - a.count).slice(0, limit);
};

/**
 * Category mega menu: every category with its subcategories, a search that
 * shows the 5 best matches, and "add new" for a category not in the list.
 * Opens as a full-screen sheet on phones.
 */
const CategoryPicker = ({ categories, value, onChange, error, loading }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef(null);
  const searchRef = useRef(null);

  const matches = useMemo(() => searchTree(categories, query), [categories, query]);
  const exact = categories.some((c) => norm(c.name) === norm(query));

  useEffect(() => {
    if (!open) return undefined;
    searchRef.current?.focus();
    const onDown = (e) => {
      if (!rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (category, subcategory = '') => {
    onChange({ category, subcategory });
    setQuery('');
    setOpen(false);
  };

  const onSearchKey = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (matches[0]) pick(matches[0].category, matches[0].subcategory);
    else if (query.trim()) pick(query.trim().replace(/\s+/g, ' '));
  };

  return (
    <div ref={rootRef} className="relative">
      <span className="mb-1 block text-sm font-medium text-stone-800">Category</span>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={Boolean(error)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 py-3 text-left text-sm ${error ? 'border-red-400' : 'border-stone-300'} focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20`}
      >
        <span className={value.category ? 'text-stone-900' : 'text-stone-400'}>
          {value.category || 'Choose a category'}
        </span>
        <ChevronDownIcon className={`h-5 w-5 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}

      {open && (
        <div
          role="dialog"
          aria-label="Choose a category"
          className="fixed inset-0 z-50 flex flex-col bg-white sm:absolute sm:inset-auto sm:left-0 sm:top-full sm:mt-1 sm:max-h-[28rem] sm:w-[min(52rem,calc(100vw-3rem))] sm:rounded-xl sm:border sm:border-stone-200 sm:shadow-2xl"
        >
          <div className="flex items-center gap-2 border-b border-stone-200 p-3">
            <MagnifyingGlassIcon className="h-5 w-5 shrink-0 text-stone-400" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Search, or type a new category"
              aria-label="Search categories"
              autoComplete="off"
              maxLength={80}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-base text-stone-900 outline-none placeholder:text-stone-400 sm:text-sm"
            />
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100" aria-label="Close">
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-3">
            {query.trim() ? (
              <ul className="space-y-1">
                {matches.map((m) => (
                  <li key={`${m.category}/${m.subcategory}`}>
                    <button type="button" onClick={() => pick(m.category, m.subcategory)} className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-teal-50">
                      <span className="font-medium text-stone-900">{m.subcategory || m.category}</span>
                      {m.subcategory && <span className="text-stone-500"> in {m.category}</span>}
                      <span className="ml-2 text-xs text-stone-400">{m.count}</span>
                    </button>
                  </li>
                ))}
                {!exact && (
                  <li>
                    <button type="button" onClick={() => pick(query.trim().replace(/\s+/g, ' '))} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-teal-700 hover:bg-teal-50">
                      <PlusIcon className="h-4 w-4" />
                      Add new category “{query.trim()}”
                    </button>
                  </li>
                )}
              </ul>
            ) : loading ? (
              <p className="p-3 text-sm text-stone-500">Loading categories…</p>
            ) : (
              <div className="columns-1 gap-6 sm:columns-2 lg:columns-3">
                {categories.map((c) => (
                  <div key={c.name} className="mb-3 break-inside-avoid">
                    <button
                      type="button"
                      onClick={() => pick(c.name)}
                      className={`w-full rounded-md px-2 py-1.5 text-left text-sm font-semibold hover:bg-teal-50 ${value.category === c.name && !value.subcategory ? 'bg-teal-50 text-teal-800' : 'text-stone-900'}`}
                    >
                      {c.name} <span className="text-xs font-normal text-stone-400">{c.count}</span>
                    </button>
                    {c.subcategories.map((s) => (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => pick(c.name, s.name)}
                        className={`block w-full rounded-md py-1 pl-5 pr-2 text-left text-sm hover:bg-teal-50 ${value.category === c.name && value.subcategory === s.name ? 'bg-teal-50 text-teal-800' : 'text-stone-600'}`}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CategoryPicker;
