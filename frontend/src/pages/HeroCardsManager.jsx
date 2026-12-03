// src/pages/HeroCardsManager.jsx
//
// Admin UI for the home page hero cards. Each card is one finished design
// (5:8 image) plus a category picked from the existing category menu.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  ArrowUpTrayIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  EyeSlashIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon
} from '@heroicons/react/20/solid';
import HeroCards from '../components/hero/HeroCards';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  heroCardBackground,
  heroCardImage
} from '../components/hero/heroCardImage';

const API = `${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/admin/hero-cards`;
const MAX_FILE_MB = 15;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const RATIO = CARD_WIDTH / CARD_HEIGHT;

// Theme tokens only, matching the backend list.
const BACKGROUNDS = [
  { token: 'bg-card', name: 'Card navy' },
  { token: 'bg-secondary', name: 'Deep navy' },
  { token: 'bg-primary', name: 'Midnight' },
  { token: 'accent-gold', name: 'Gold' },
  { token: 'accent-gold-soft', name: 'Soft gold' },
  { token: 'accent-gold-dark', name: 'Dark gold' },
  { token: 'text-primary', name: 'Warm white' }
];

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('adminToken') || ''}` });
const errorText = (err, fallback) => {
  if (!err?.response) return 'The server could not be reached. Check that the backend is running.';
  if (err.response.status === 401) return 'Your session has expired. Please log in again.';
  if (err.response.status === 404) return 'The backend is running an older version. Restart it, then try again.';
  return err.response.data?.message || fallback;
};

// A <select> value that can name a category or one of its subcategories.
const toOption = (categoryName, subcategory) => JSON.stringify([categoryName, subcategory || '']);

const inputClass =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 ' +
  'focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20';

// ------------------------------------------------------------------
// Add / edit dialog
// ------------------------------------------------------------------
const CardForm = ({ card, categories, onClose, onSaved }) => {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [sizeNote, setSizeNote] = useState(null);
  const [category, setCategory] = useState(
    card?.url ? toOption(card.categoryName, card.subcategory) : ''
  );
  const [background, setBackground] = useState(card?.background || 'bg-card');
  const [alt, setAlt] = useState(card?.alt || '');
  const [isActive, setIsActive] = useState(card ? card.isActive : true);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const dialogRef = useRef(null);

  useEffect(() => { dialogRef.current?.showModal(); }, []);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const chooseFile = (chosen) => {
    if (!chosen) return;
    setSizeNote(null);
    if (!ACCEPT.includes(chosen.type)) return setError('Please choose a JPG, PNG, WebP or AVIF image.');
    if (chosen.size > MAX_FILE_MB * 1024 * 1024) return setError(`The image is larger than ${MAX_FILE_MB} MB.`);
    setError(null);
    setFile(chosen);
  };

  const checkSize = ({ currentTarget: { naturalWidth: w, naturalHeight: h } }) => {
    if (!file) return;
    if (Math.abs(w / h - RATIO) / RATIO > 0.02) {
      setSizeNote(`This image is ${w} × ${h} px. Cards are ${CARD_WIDTH} × ${CARD_HEIGHT} px (5:8), so its edges will be trimmed to fill the card.`);
    } else if (w < 600) {
      setSizeNote(`This image is only ${w} px wide and may look soft. ${CARD_WIDTH} × ${CARD_HEIGHT} px is recommended.`);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (!card && !file) return setError('Please upload the card artwork.');
    if (!category) return setError('Please choose a category from the menu.');

    const [categoryName, subcategory] = JSON.parse(category);
    const body = new FormData();
    Object.entries({ categoryName, subcategory, background, alt: alt.trim(), isActive })
      .forEach(([key, value]) => body.append(key, value));
    if (file) body.append('image', file);

    setSaving(true);
    setError(null);
    try {
      await (card
        ? axios.put(`${API}/${card._id}`, body, { headers: authHeaders() })
        : axios.post(API, body, { headers: authHeaders() }));
      onSaved(card ? 'Card updated' : 'Card added');
    } catch (err) {
      setError(errorText(err, 'The card could not be saved. Please try again.'));
      setSaving(false);
    }
  };

  const image = preview || (card && heroCardImage(card.image));

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => { if (saving) e.preventDefault(); }}
      onClose={onClose}
      className="m-auto w-[min(56rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-stone-900/60"
      aria-labelledby="hero-card-form-title"
    >
      <form onSubmit={save}>
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <h3 id="hero-card-form-title" className="text-lg font-semibold text-stone-900">
            {card ? 'Edit card' : 'Add card'}
          </h3>
          <button
            type="button"
            onClick={() => dialogRef.current.close()}
            disabled={saving}
            aria-label="Close"
            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-6 p-6 md:grid-cols-[15rem_1fr]">
          <label
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              chooseFile(e.dataTransfer.files[0]);
            }}
            className={`relative mx-auto block aspect-[5/8] w-full max-w-[15rem] cursor-pointer overflow-hidden rounded-xl border-2 focus-within:ring-2 focus-within:ring-teal-600 ${
              isDragging ? 'border-teal-600' : image ? 'border-transparent' : 'border-dashed border-stone-300 hover:border-teal-600'
            }`}
          >
            <input
              type="file"
              accept={ACCEPT.join(',')}
              className="sr-only"
              onChange={(e) => chooseFile(e.target.files[0])}
            />
            {image ? (
              <>
                <img src={image} alt="Card preview" onLoad={checkSize} className="h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-stone-900/75 py-2 text-center text-xs font-medium text-white">
                  Replace artwork
                </span>
              </>
            ) : (
              <span className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
                <ArrowUpTrayIcon className="h-7 w-7 text-teal-600" />
                <span className="text-sm font-medium text-stone-800">Upload card artwork</span>
                <span className="text-xs text-stone-500">
                  {CARD_WIDTH} × {CARD_HEIGHT} px (5:8)<br />JPG, PNG, WebP or AVIF, up to {MAX_FILE_MB} MB
                </span>
              </span>
            )}
          </label>

          <div className="space-y-5">
            {sizeNote && (
              <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <ExclamationTriangleIcon className="h-5 w-5 shrink-0 text-amber-600" />
                {sizeNote}
              </p>
            )}

            <div>
              <label htmlFor="hero-card-category" className="mb-1.5 block text-sm font-medium text-stone-800">
                Category
              </label>
              <select
                id="hero-card-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
                required
              >
                <option value="">Choose a category…</option>
                <optgroup label="Categories">
                  {categories.map((c) => (
                    <option key={c.name} value={toOption(c.name)}>{c.label}</option>
                  ))}
                </optgroup>
                {categories.filter((c) => c.children.length > 0).map((c) => (
                  <optgroup key={c.name} label={`Subcategories of ${c.label}`}>
                    {c.children.map((child) => (
                      <option key={child._id} value={toOption(c.name, child._id)}>{child.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-stone-500">
                Clicking the card opens this category. New categories are created under Category Order.
              </p>
            </div>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-stone-800">Hover border colour</legend>
              <div className="flex flex-wrap gap-2">
                {BACKGROUNDS.map(({ token, name }) => (
                  <label key={token} title={name} className="cursor-pointer">
                    <input
                      type="radio"
                      name="background"
                      value={token}
                      checked={background === token}
                      onChange={() => setBackground(token)}
                      className="peer sr-only"
                    />
                    <span
                      className="block h-9 w-9 rounded-full border border-stone-300 ring-offset-2 peer-checked:ring-2 peer-checked:ring-teal-600 peer-focus-visible:ring-2 peer-focus-visible:ring-stone-900"
                      style={{ background: heroCardBackground(token) }}
                    />
                    <span className="sr-only">{name}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
                A thin line in this colour outlines the card when a visitor hovers over it. Colours follow Theme Settings.
              </p>
            </fieldset>

            <div>
              <label htmlFor="hero-card-alt" className="mb-1.5 block text-sm font-medium text-stone-800">
                Image description <span className="font-normal text-stone-500">(optional)</span>
              </label>
              <input
                id="hero-card-alt"
                type="text"
                value={alt}
                maxLength={125}
                onChange={(e) => setAlt(e.target.value)}
                placeholder="Describes the artwork for search engines and screen readers"
                className={inputClass}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-3 text-sm text-stone-800">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
              Show this card on the home page
            </label>

            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-stone-200 px-6 py-4">
          <button
            type="button"
            onClick={() => dialogRef.current.close()}
            disabled={saving}
            className="rounded-lg px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {saving && <ArrowPathIcon className="h-4 w-4 animate-spin" />}
            {saving ? 'Saving…' : card ? 'Save changes' : 'Add card'}
          </button>
        </div>
      </form>
    </dialog>
  );
};

// ------------------------------------------------------------------
// Manager
// ------------------------------------------------------------------
const HeroCardsManager = () => {
  const queryClient = useQueryClient();
  const [cards, setCards] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [message, setMessage] = useState(null);
  const [form, setForm] = useState(null); // null | { card: null | card }
  const [dragId, setDragId] = useState(null);
  const messageTimer = useRef(null);

  const notify = useCallback((text, type = 'success') => {
    clearTimeout(messageTimer.current);
    setMessage({ text, type });
    messageTimer.current = setTimeout(() => setMessage(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(messageTimer.current), []);

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get(API, { headers: authHeaders() });
      setCards(data.cards);
      setCategories(data.categories);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err, 'Hero cards could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['heroCards'] });
    return load();
  };

  const run = async (request, success, failure) => {
    try {
      await request();
      if (success) notify(success);
    } catch (err) {
      notify(errorText(err, failure), 'error');
    }
    await refresh();
  };

  const saveOrder = (ordered) => {
    setCards(ordered);
    return run(
      () => axios.put(`${API}/reorder`, { orderedIds: ordered.map((c) => c._id) }, { headers: authHeaders() }),
      'Order saved',
      'The order could not be saved.'
    );
  };

  const moveCard = (from, to) => {
    if (from === to || from < 0 || to < 0 || to >= cards.length) return;
    const ordered = [...cards];
    ordered.splice(to, 0, ...ordered.splice(from, 1));
    saveOrder(ordered);
  };

  const toggle = (card) => run(
    () => axios.put(`${API}/${card._id}`, { isActive: !card.isActive }, { headers: authHeaders() }),
    card.isActive ? 'Card hidden' : 'Card is now on the home page',
    'The card could not be updated.'
  );

  const remove = (card) => {
    if (!window.confirm(`Delete the "${card.categoryLabel}" card? This cannot be undone.`)) return;
    run(() => axios.delete(`${API}/${card._id}`, { headers: authHeaders() }), 'Card deleted', 'The card could not be deleted.');
  };

  if (loading) {
    return (
      <div role="status" aria-label="Loading hero cards" className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="aspect-[5/8] animate-pulse rounded-xl bg-stone-200" />
        ))}
      </div>
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="mx-auto mt-10 max-w-md text-center">
        <ExclamationTriangleIcon className="mx-auto h-10 w-10 text-amber-600" />
        <p className="mt-3 text-base font-semibold text-stone-900">Hero cards could not be loaded</p>
        <p className="mt-1 text-sm text-stone-600">{loadError}</p>
        <button
          type="button"
          onClick={() => { setLoading(true); load(); }}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <ArrowPathIcon className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }

  const liveCards = cards.filter((c) => c.isActive && c.url);
  const addButton = (
    <button
      type="button"
      onClick={() => setForm({ card: null })}
      className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
    >
      <PlusIcon className="h-5 w-5" /> Add card
    </button>
  );
  const iconButton = 'rounded-lg p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-30 disabled:hover:bg-transparent';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="max-w-2xl text-sm text-stone-600">
            The vertical cards at the top of the home page. Upload finished artwork
            ({CARD_WIDTH} × {CARD_HEIGHT} px) and choose the category it opens.
          </p>
          <p className="mt-1 text-sm font-medium text-stone-800">
            {cards.length === 0
              ? 'No cards yet'
              : `${liveCards.length} of ${cards.length} ${cards.length === 1 ? 'card' : 'cards'} on the home page`}
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            to="/"
            target="_blank"
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            <ArrowTopRightOnSquareIcon className="h-4 w-4" /> View home page
          </Link>
          {cards.length > 0 && addButton}
        </div>
      </div>

      <div role="status">
        {message && (
          <p className={`rounded-lg p-3 text-sm ${message.type === 'error' ? 'bg-red-50 text-red-800' : 'bg-teal-50 text-teal-900'}`}>
            {message.text}
          </p>
        )}
      </div>

      {cards.length === 0 && (
        <div className="rounded-2xl border border-stone-200 bg-white px-6 py-12 text-center">
          <div className="mx-auto mb-6 flex max-w-sm items-end justify-center gap-3" aria-hidden="true">
            {['w-12', 'w-16', 'w-20', 'w-16', 'w-12'].map((width, i) => (
              <span
                key={i}
                className={`${width} aspect-[5/8] rounded-lg border-2 border-dashed ${i === 2 ? 'border-teal-600 bg-teal-50' : 'border-stone-300'}`}
              />
            ))}
          </div>
          <p className="text-lg font-semibold text-stone-900">Add your first hero card</p>
          <p className="mx-auto mb-6 mt-1 max-w-md text-sm text-stone-600">
            Upload the design your team made, then pick the category it should open.
            Until a card is added, the home page keeps showing the slideshow.
          </p>
          {addButton}
        </div>
      )}

      {liveCards.length > 0 && (
        <section aria-label="Home page preview">
          <h3 className="mb-2 text-sm font-semibold text-stone-900">Home page preview</h3>
          <div className="hero-cards-preview overflow-hidden rounded-xl" inert>
            <HeroCards
              cards={liveCards.map((c) => ({ ...c, label: c.categoryLabel, alt: c.alt || c.categoryLabel }))}
              isPreview
            />
          </div>
        </section>
      )}

      {cards.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4">
          {cards.map((card, index) => (
            <li
              key={card._id}
              draggable
              onDragStart={() => setDragId(card._id)}
              onDragEnd={() => setDragId(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                moveCard(cards.findIndex((c) => c._id === dragId), index);
              }}
              className={`cursor-grab overflow-hidden rounded-xl border border-stone-200 bg-white ${dragId === card._id ? 'opacity-40' : ''}`}
            >
              <div className="relative aspect-[5/8] bg-stone-200">
                <img
                  src={heroCardImage(card.imageSmall)}
                  alt={card.alt || card.categoryLabel}
                  loading="lazy"
                  draggable={false}
                  className={`h-full w-full object-cover ${card.isActive && card.url ? '' : 'opacity-40'}`}
                />
                <span className="absolute left-2 top-2 rounded-md bg-stone-900/80 px-2 py-1 text-xs font-semibold text-white">
                  {index + 1}
                </span>
                {(!card.isActive || !card.url) && (
                  <span className="absolute right-2 top-2 rounded-md bg-white px-2 py-1 text-xs font-semibold text-stone-800">
                    {card.url ? 'Hidden' : 'Not shown'}
                  </span>
                )}
              </div>

              <div className="p-3">
                <p className="truncate text-sm font-semibold text-stone-900" title={card.categoryLabel}>{card.categoryLabel}</p>
                {card.url ? (
                  <p className="truncate text-xs text-stone-500">{card.parentLabel ? `in ${card.parentLabel}` : 'Category'}</p>
                ) : (
                  <p className="text-xs font-medium text-amber-800">Category hidden or deleted. Edit to choose another.</p>
                )}

                <div className="-mx-1.5 mt-2 flex items-center justify-between">
                  <button type="button" className={iconButton} disabled={index === 0} onClick={() => moveCard(index, index - 1)} aria-label="Move earlier" title="Move earlier">
                    <ArrowLeftIcon className="h-4 w-4" />
                  </button>
                  <button type="button" className={iconButton} disabled={index === cards.length - 1} onClick={() => moveCard(index, index + 1)} aria-label="Move later" title="Move later">
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
                  <button type="button" className={iconButton} onClick={() => toggle(card)} aria-label={card.isActive ? 'Hide card' : 'Show card'} title={card.isActive ? 'Hide' : 'Show'}>
                    {card.isActive ? <EyeIcon className="h-4 w-4" /> : <EyeSlashIcon className="h-4 w-4" />}
                  </button>
                  <button type="button" className={iconButton} onClick={() => setForm({ card })} aria-label="Edit card" title="Edit">
                    <PencilSquareIcon className="h-4 w-4" />
                  </button>
                  <button type="button" className={`${iconButton} hover:text-red-700`} onClick={() => remove(card)} aria-label="Delete card" title="Delete">
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <CardForm
          card={form.card}
          categories={categories}
          onClose={() => setForm(null)}
          onSaved={(text) => {
            setForm(null);
            notify(text);
            refresh();
          }}
        />
      )}
    </div>
  );
};

export default HeroCardsManager;
