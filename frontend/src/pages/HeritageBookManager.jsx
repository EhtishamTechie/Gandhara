// src/pages/HeritageBookManager.jsx
//
// Admin UI for the home page heritage book: front and back cover, and one
// page per Taxila place (photo, name, optional line), in reading order.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownIcon,
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  ArrowUpIcon,
  ArrowUpTrayIcon,
  ExclamationTriangleIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon
} from '@heroicons/react/20/solid';
import { bookImage } from '../components/heritage-book/bookMedia';

const API = `${import.meta.env.VITE_API_URL || 'http://localhost:5000'}/api/admin/heritage-book`;
const MAX_FILE_MB = 15;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const LINE_MAX = 140;

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('adminToken') || ''}` });
const errorText = (err, fallback) => {
  if (!err?.response) return 'The server could not be reached. Check that the backend is running.';
  if (err.response.status === 401) return 'Your session has expired. Please log in again.';
  if (err.response.status === 404) return 'The backend is running an older version. Restart it, then try again.';
  return err.response.data?.message || fallback;
};
const checkFile = (file) => {
  if (!ACCEPT.includes(file.type)) return 'Please choose a JPG, PNG, WebP or AVIF image.';
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `The image is larger than ${MAX_FILE_MB} MB.`;
  return null;
};

const inputClass =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 ' +
  'focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20';
const iconButton = 'rounded-lg p-2 text-stone-600 hover:bg-stone-100 disabled:opacity-30 disabled:hover:bg-transparent';

// ------------------------------------------------------------------
// Cover slot
// ------------------------------------------------------------------
const CoverSlot = ({ label, cover, busy, onUpload, onRemove }) => {
  const inputRef = useRef(null);
  return (
    <div className="flex gap-4 rounded-xl border border-stone-200 bg-white p-4">
      <div className="aspect-[3/4] w-28 shrink-0 overflow-hidden rounded-md border border-stone-200 bg-stone-100">
        {cover?.image ? (
          <img src={bookImage(cover.imageSmall || cover.image)} alt={`${label} preview`} className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center p-2 text-center text-xs text-stone-500">
            Using the default design
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col">
        <p className="font-semibold text-stone-900">{label}</p>
        <p className="mt-1 text-xs text-stone-500">Portrait 3:4, e.g. 1200 × 1600 px. JPG, PNG, WebP or AVIF, up to {MAX_FILE_MB} MB.</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT.join(',')}
            className="sr-only"
            onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onUpload(f); }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {busy ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <ArrowUpTrayIcon className="h-4 w-4" />}
            {cover?.image ? 'Replace' : 'Upload'}
          </button>
          {cover?.image && (
            <button
              type="button"
              disabled={busy}
              onClick={onRemove}
              className="rounded-lg px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------
// Add / edit page dialog
// ------------------------------------------------------------------
const PageForm = ({ page, places, onClose, onSaved }) => {
  const [placeId, setPlaceId] = useState(page ? String(page.place) : '');
  const [name, setName] = useState(page?.name || '');
  const [line, setLine] = useState(page?.line || '');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [usePlacePhoto, setUsePlacePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const dialogRef = useRef(null);
  const place = places.find((p) => String(p._id) === placeId);

  useEffect(() => { dialogRef.current?.showModal(); }, []);
  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choosePlace = (id) => {
    const next = places.find((p) => String(p._id) === id);
    // Fill the name from the place unless the admin already typed their own.
    if (next && (!name || name === place?.name)) setName(next.name);
    setPlaceId(id);
  };

  const chooseFile = (chosen) => {
    if (!chosen) return;
    const problem = checkFile(chosen);
    if (problem) return setError(problem);
    setError(null);
    setUsePlacePhoto(false);
    setFile(chosen);
  };

  const save = async (e) => {
    e.preventDefault();
    if (!placeId) return setError('Please choose a place from the menu.');
    if (!page && !file && !place?.image) return setError('This place has no photo of its own. Please upload one.');

    const body = new FormData();
    body.append('placeId', placeId);
    body.append('name', name.trim());
    body.append('line', line.trim());
    if (file) body.append('image', file);
    if (usePlacePhoto) body.append('usePlacePhoto', 'true');

    setSaving(true);
    setError(null);
    try {
      await (page
        ? axios.put(`${API}/pages/${page._id}`, body, { headers: authHeaders() })
        : axios.post(`${API}/pages`, body, { headers: authHeaders() }));
      onSaved(page ? 'Page updated' : 'Page added');
    } catch (err) {
      setError(errorText(err, 'The page could not be saved. Please try again.'));
      setSaving(false);
    }
  };

  const shownPhoto = preview
    || (usePlacePhoto && place?.image && bookImage(place.image))
    || (page && bookImage(page.imageSmall || page.image))
    || (place?.image && bookImage(place.image));

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => { if (saving) e.preventDefault(); }}
      onClose={onClose}
      className="m-auto w-[min(48rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-stone-900/60"
      aria-labelledby="hb-form-title"
    >
      <form onSubmit={save}>
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <h3 id="hb-form-title" className="text-lg font-semibold text-stone-900">{page ? 'Edit page' : 'Add page'}</h3>
          <button type="button" onClick={() => dialogRef.current.close()} disabled={saving} aria-label="Close" className="rounded-lg p-2 text-stone-500 hover:bg-stone-100">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div>
            <label htmlFor="hb-place" className="mb-1.5 block text-sm font-medium text-stone-800">Place</label>
            <select id="hb-place" value={placeId} onChange={(e) => choosePlace(e.target.value)} className={inputClass} required>
              <option value="">Choose a place…</option>
              {places.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-stone-500">Clicking the page opens this place’s detail page. Places are added under Add Tour/Place.</p>
          </div>

          <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
            <div>
              <p className="mb-1.5 text-sm font-medium text-stone-800">Photo</p>
              <label className="relative block aspect-[4/3] cursor-pointer overflow-hidden rounded-lg border-2 border-dashed border-stone-300 bg-stone-50 hover:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600">
                <input type="file" accept={ACCEPT.join(',')} className="sr-only" onChange={(e) => chooseFile(e.target.files[0])} />
                {shownPhoto ? (
                  <>
                    <img src={shownPhoto} alt="Page photo preview" className="h-full w-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-stone-900/75 py-1.5 text-center text-xs font-medium text-white">Upload a different photo</span>
                  </>
                ) : (
                  <span className="flex h-full flex-col items-center justify-center gap-1 p-3 text-center text-xs text-stone-600">
                    <ArrowUpTrayIcon className="h-6 w-6 text-teal-600" /> Upload a photo
                  </span>
                )}
              </label>
              <p className="mt-1.5 text-xs text-stone-500">
                {file ? 'New photo selected.' : page && !usePlacePhoto ? 'Current photo.' : 'Without an upload, the place’s own photo is used.'}
              </p>
              {page && place?.image && !file && !usePlacePhoto && (
                <button type="button" onClick={() => setUsePlacePhoto(true)} className="mt-1 text-xs font-medium text-teal-700 hover:underline">
                  Use the place’s own photo instead
                </button>
              )}
            </div>

            <div className="space-y-5">
              <div>
                <label htmlFor="hb-name" className="mb-1.5 block text-sm font-medium text-stone-800">Name on the page</label>
                <input id="hb-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Defaults to the place name" />
              </div>
              <div>
                <label htmlFor="hb-line" className="mb-1.5 block text-sm font-medium text-stone-800">
                  Short line <span className="font-normal text-stone-500">(optional)</span>
                </label>
                <input id="hb-line" value={line} maxLength={LINE_MAX} onChange={(e) => setLine(e.target.value)} className={inputClass} placeholder="e.g. A 2nd-century monastery high above the valley" />
                <p className="mt-1.5 text-xs text-stone-500">{line.length}/{LINE_MAX}. Left empty, nothing is shown.</p>
              </div>
            </div>
          </div>

          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        </div>

        <div className="flex justify-end gap-3 border-t border-stone-200 px-6 py-4">
          <button type="button" onClick={() => dialogRef.current.close()} disabled={saving} className="rounded-lg px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-100">Cancel</button>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
            {saving && <ArrowPathIcon className="h-4 w-4 animate-spin" />}
            {saving ? 'Saving…' : page ? 'Save changes' : 'Add page'}
          </button>
        </div>
      </form>
    </dialog>
  );
};

// ------------------------------------------------------------------
// Manager
// ------------------------------------------------------------------
const HeritageBookManager = () => {
  const queryClient = useQueryClient();
  const [book, setBook] = useState(null);
  const [places, setPlaces] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [message, setMessage] = useState(null);
  const [busyCover, setBusyCover] = useState(null);
  const [form, setForm] = useState(null); // null | { page }
  const [dragId, setDragId] = useState(null);
  const timer = useRef(null);

  const notify = useCallback((text, type = 'success') => {
    clearTimeout(timer.current);
    setMessage({ text, type });
    timer.current = setTimeout(() => setMessage(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const apply = (data) => {
    setBook(data.book);
    setPlaces(data.places);
    queryClient.invalidateQueries({ queryKey: ['heritageBook'] });
  };

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get(API, { headers: authHeaders() });
      setBook(data.book);
      setPlaces(data.places);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorText(err, 'The heritage book could not be loaded.'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (request, success, failure) => {
    try {
      const { data } = await request();
      apply(data);
      if (success) notify(success);
    } catch (err) {
      notify(errorText(err, failure), 'error');
      load();
    }
  };

  const uploadCover = async (which, file) => {
    const problem = checkFile(file);
    if (problem) return notify(problem, 'error');
    const body = new FormData();
    body.append('image', file);
    setBusyCover(which);
    await run(() => axios.put(`${API}/cover/${which}`, body, { headers: authHeaders() }), 'Cover saved', 'The cover could not be saved.');
    setBusyCover(null);
  };
  const removeCover = (which) => run(
    () => axios.delete(`${API}/cover/${which}`, { headers: authHeaders() }),
    'Cover removed; the default design is shown',
    'The cover could not be removed.'
  );

  const movePage = (from, to) => {
    const pages = book.pages;
    if (from === to || from < 0 || to < 0 || to >= pages.length) return;
    const ordered = [...pages];
    ordered.splice(to, 0, ...ordered.splice(from, 1));
    setBook({ ...book, pages: ordered });
    run(() => axios.put(`${API}/pages/reorder`, { orderedIds: ordered.map((p) => p._id) }, { headers: authHeaders() }), 'Order saved', 'The order could not be saved.');
  };

  const removePage = (page) => {
    if (!window.confirm(`Remove the "${page.name}" page from the book?`)) return;
    run(() => axios.delete(`${API}/pages/${page._id}`, { headers: authHeaders() }), 'Page removed', 'The page could not be removed.');
  };

  if (loadError) {
    return (
      <div role="alert" className="mx-auto mt-10 max-w-md text-center">
        <ExclamationTriangleIcon className="mx-auto h-10 w-10 text-amber-600" />
        <p className="mt-3 font-semibold text-stone-900">The heritage book could not be loaded</p>
        <p className="mt-1 text-sm text-stone-600">{loadError}</p>
        <button type="button" onClick={load} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700">
          <ArrowPathIcon className="h-4 w-4" /> Try again
        </button>
      </div>
    );
  }
  if (!book) {
    return <p className="flex items-center gap-3 text-stone-600"><ArrowPathIcon className="h-5 w-5 animate-spin" /> Loading the heritage book…</p>;
  }

  const pages = book.pages;
  const odd = pages.length % 2 === 1;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-2xl text-sm text-stone-600">
          The book of Taxila places on the home page. Visitors open the cover and turn one page per place,
          ending on the back cover. Changes appear on the site straight away.
        </p>
        <Link to="/" target="_blank" className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50">
          <ArrowTopRightOnSquareIcon className="h-4 w-4" /> View home page
        </Link>
      </div>

      <div role="status">
        {message && (
          <p className={`rounded-lg p-3 text-sm ${message.type === 'error' ? 'bg-red-50 text-red-800' : 'bg-teal-50 text-teal-900'}`}>{message.text}</p>
        )}
      </div>

      <section>
        <h3 className="mb-3 text-base font-semibold text-stone-900">Covers</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <CoverSlot label="Front cover" cover={book.frontCover} busy={busyCover === 'front'} onUpload={(f) => uploadCover('front', f)} onRemove={() => removeCover('front')} />
          <CoverSlot label="Back cover" cover={book.backCover} busy={busyCover === 'back'} onUpload={(f) => uploadCover('back', f)} onRemove={() => removeCover('back')} />
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-stone-900">Pages</h3>
            <p className="text-sm text-stone-600">
              {pages.length === 0
                ? 'No pages yet. The home page shows the closed book with a short message.'
                : `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}, in reading order. Drag or use the arrows to reorder.${odd ? ' A blank page is added after the last one so the back cover sits on the right.' : ''}`}
            </p>
          </div>
          <button type="button" onClick={() => setForm({ page: null })} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700">
            <PlusIcon className="h-5 w-5" /> Add page
          </button>
        </div>

        {pages.length > 0 && (
          <ol className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {pages.map((page, index) => (
              <li
                key={page._id}
                draggable
                onDragStart={() => setDragId(page._id)}
                onDragEnd={() => setDragId(null)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); movePage(pages.findIndex((p) => p._id === dragId), index); }}
                className={`flex cursor-grab items-center gap-4 p-3 ${dragId === page._id ? 'opacity-40' : ''}`}
              >
                <span className="w-6 text-center text-sm font-semibold text-stone-500">{index + 1}</span>
                <img src={bookImage(page.imageSmall || page.image)} alt="" draggable={false} className="aspect-[4/3] w-20 shrink-0 rounded object-cover bg-stone-100" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-stone-900">{page.name}</p>
                  {page.line && <p className="truncate text-sm italic text-stone-600">{page.line}</p>}
                  {!page.url && <p className="text-xs font-medium text-amber-800">This place was deleted. Edit the page to choose another.</p>}
                </div>
                <div className="flex shrink-0 items-center">
                  <button type="button" className={iconButton} disabled={index === 0} onClick={() => movePage(index, index - 1)} aria-label="Move up" title="Move up"><ArrowUpIcon className="h-4 w-4" /></button>
                  <button type="button" className={iconButton} disabled={index === pages.length - 1} onClick={() => movePage(index, index + 1)} aria-label="Move down" title="Move down"><ArrowDownIcon className="h-4 w-4" /></button>
                  <button type="button" className={iconButton} onClick={() => setForm({ page })} aria-label="Edit page" title="Edit"><PencilSquareIcon className="h-4 w-4" /></button>
                  <button type="button" className={`${iconButton} hover:text-red-700`} onClick={() => removePage(page)} aria-label="Remove page" title="Remove"><TrashIcon className="h-4 w-4" /></button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {form && (
        <PageForm
          page={form.page}
          places={places}
          onClose={() => setForm(null)}
          onSaved={(text) => { setForm(null); notify(text); load(); queryClient.invalidateQueries({ queryKey: ['heritageBook'] }); }}
        />
      )}
    </div>
  );
};

export default HeritageBookManager;
