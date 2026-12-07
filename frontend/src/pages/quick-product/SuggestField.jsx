import { useEffect, useId, useRef, useState } from 'react';

const DEBOUNCE_MS = 180;

/** Text with the matched part in bold. */
const Highlight = ({ text, query }) => {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <strong className="font-semibold text-stone-900">{text.slice(i, i + query.length)}</strong>
      {text.slice(i + query.length)}
    </>
  );
};

/**
 * Input (or textarea) that offers the 5 best matches while typing.
 * `load(query, signal)` returns a promise of strings; results are cached per
 * query and stale requests are cancelled. Keyboard: arrows, Enter, Escape.
 */
const SuggestField = ({
  id,
  label,
  hint,
  value,
  onChange,
  load,
  multiline = false,
  suggestOnFocus = false,
  minChars = 2,
  error,
  inputClassName,
  ...inputProps
}) => {
  const listId = useId();
  const cache = useRef(new Map());
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const query = value.trim();

  useEffect(() => {
    if (!focused || (query.length < minChars && !(suggestOnFocus && query === ''))) {
      setItems([]);
      return undefined;
    }
    const key = query.toLowerCase();
    if (cache.current.has(key)) {
      setItems(cache.current.get(key));
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      load(query, controller.signal)
        .then((list) => {
          const top = (list || []).slice(0, 5);
          cache.current.set(key, top);
          setItems(top);
        })
        .catch(() => {});
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, focused, load, minChars, suggestOnFocus]);

  // Nothing to offer when the only match is what is already typed
  const shown = items.filter((s) => s.toLowerCase() !== query.toLowerCase());
  const expanded = open && focused && shown.length > 0;

  useEffect(() => setActive(-1), [items]);

  const choose = (text) => {
    onChange(text);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (!expanded) {
      if (e.key === 'ArrowDown' && shown.length) setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => (a + 1) % shown.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => (a <= 0 ? shown.length - 1 : a - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      choose(shown[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const Field = multiline ? 'textarea' : 'input';
  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-stone-800">
        {label}
        {hint && <span className="ml-1 font-normal text-stone-500">{hint}</span>}
      </label>
      <Field
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setFocused(true);
          setOpen(true);
        }}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        className={inputClassName}
        {...inputProps}
      />
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      {expanded && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-stone-200 bg-white py-1 shadow-lg"
        >
          {shown.map((text, i) => (
            <li
              key={text}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(text)}
              className={`cursor-pointer px-3 py-2.5 text-sm text-stone-600 ${i === active ? 'bg-teal-50' : 'hover:bg-stone-50'} ${multiline ? 'line-clamp-2' : 'truncate'}`}
            >
              <Highlight text={text} query={query} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default SuggestField;
