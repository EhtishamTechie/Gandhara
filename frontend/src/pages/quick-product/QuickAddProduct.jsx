// Simple product posting for the admin: photo, name, description, optional
// stone type and price, category and subcategory. The server crops the photo
// to the site's square standard, compresses it to ~45–50KB and fills in
// keywords and SEO. The full form stays available as "Advanced".

import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  CameraIcon,
  CheckCircleIcon,
  PhotoIcon
} from '@heroicons/react/20/solid';
import SquareCropper from './SquareCropper';
import SuggestField from './SuggestField';
import CategoryPicker from './CategoryPicker';
import { preparePhoto } from './photo';
import { getImageUrl } from '../../utils/imageHelper';

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const API = `${BASE}/api/admin/quick-product`;
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('adminToken') || ''}` });
const errorText = (err, fallback) => {
  if (!err?.response) return 'The server could not be reached. Check your connection and try again.';
  if (err.response.status === 401) return 'Your session has expired. Please log in again.';
  return err.response.data?.message || fallback;
};

const inputClass =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-base text-stone-900 placeholder:text-stone-400 sm:text-sm ' +
  'focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 aria-[invalid=true]:border-red-400';

const EMPTY = { title: '', description: '', stoneType: '', price: '', category: '', subcategory: '' };

const fetchSuggestions = (field) => (q, signal) => axios
  .get(`${API}/suggest`, { params: { field, q }, headers: authHeaders(), signal })
  .then((r) => r.data.suggestions);
const suggestTitle = fetchSuggestions('title');
const suggestDescription = fetchSuggestions('description');
const suggestStone = fetchSuggestions('stoneType');

const validate = (form, photo) => {
  const errors = {};
  if (!photo) errors.photo = 'Please add a photo.';
  if (form.title.trim().length < 3) errors.title = 'Please enter the product name.';
  if (form.description.trim().length < 10) errors.description = 'Please write a short description (at least 10 characters).';
  if (!form.category) errors.category = 'Please choose a category.';
  if (form.price.trim() && !(Number(form.price) >= 0)) errors.price = 'Enter a number, or leave it empty.';
  return errors;
};

const QuickAddProduct = ({ onOpenAdvanced }) => {
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);          // { blob, url, width, height }
  const [photoBusy, setPhotoBusy] = useState(false);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ state: 'idle' }); // idle | uploading | processing | done | error
  const cropRef = useRef(null);
  const fileRef = useRef(null);
  const formRef = useRef(null);
  const photoUrl = photo?.url;

  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const loadCategories = useCallback(() => {
    axios.get(`${API}/categories`, { headers: authHeaders() })
      .then((r) => setCategories(r.data.categories))
      .catch(() => setCategories([]))
      .finally(() => setCategoriesLoading(false));
  }, []);
  useEffect(loadCategories, [loadCategories]);

  // The preview lives in memory only; release it when replaced or on leaving
  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  const onPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setErrors((x) => ({ ...x, photo: undefined }));
    try {
      cropRef.current = null;
      setPhoto(await preparePhoto(file));
    } catch (err) {
      setErrors((x) => ({ ...x, photo: err.message }));
    } finally {
      setPhotoBusy(false);
    }
  };

  const onCrop = useCallback((crop) => { cropRef.current = crop; }, []);

  const subcategoriesOf = useCallback((name) => categories.find((c) => c.name === name)?.subcategories || [], [categories]);
  const suggestSub = useCallback(async (q) => {
    const subs = subcategoriesOf(form.category).map((s) => s.name);
    const query = q.toLowerCase();
    return subs
      .filter((s) => s.toLowerCase().includes(query))
      .sort((a, b) => Number(!a.toLowerCase().startsWith(query)) - Number(!b.toLowerCase().startsWith(query)))
      .slice(0, 5);
  }, [form.category, subcategoriesOf]);

  const submit = async (e) => {
    e.preventDefault();
    const found = validate(form, photo);
    setErrors(found);
    if (Object.keys(found).length) {
      document.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    const body = new FormData();
    body.append('image', photo.blob, 'photo.jpg');
    Object.entries(form).forEach(([k, v]) => body.append(k, v.trim()));
    if (cropRef.current) body.append('crop', JSON.stringify(cropRef.current));

    setStatus({ state: 'uploading', progress: 0 });
    try {
      const { data } = await axios.post(API, body, {
        headers: authHeaders(),
        onUploadProgress: (p) => {
          const progress = p.total ? Math.round((p.loaded / p.total) * 100) : 0;
          setStatus(progress >= 100 ? { state: 'processing' } : { state: 'uploading', progress });
        }
      });
      setStatus({ state: 'done', product: data.product, photo: data.photo });
      if (data.newCategory || form.subcategory) loadCategories();
    } catch (err) {
      setStatus({ state: 'error', message: errorText(err, 'The product could not be saved. Please try again.') });
    }
  };

  const postAnother = () => {
    setForm(EMPTY);
    setPhoto(null);
    setErrors({});
    setStatus({ state: 'idle' });
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };

  const busy = status.state === 'uploading' || status.state === 'processing';

  if (status.state === 'done') {
    return (
      <div className="mx-auto max-w-lg rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200">
        <CheckCircleIcon className="mx-auto h-12 w-12 text-teal-600" />
        <h2 className="mt-3 text-xl font-semibold text-stone-900">Product posted</h2>
        <img src={getImageUrl(status.product.image)} alt="" className="mx-auto mt-4 aspect-square w-40 rounded-xl bg-stone-100 object-cover" />
        <p className="mt-3 font-medium text-stone-900">{status.product.title}</p>
        <p className="mt-1 text-xs text-stone-500">Photo saved as {status.photo.side}×{status.photo.side}px, {status.photo.kb}KB</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button type="button" onClick={postAnother} className="rounded-lg bg-teal-600 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-700">
            Post another product
          </button>
          <a
            href={`/product/${status.product.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-stone-100 px-5 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-200"
          >
            View on site <ArrowTopRightOnSquareIcon className="h-4 w-4" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="mx-auto max-w-5xl scroll-mt-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-stone-600">Add a photo and a few details. The rest is done for you.</p>
        {onOpenAdvanced && (
          <button type="button" onClick={onOpenAdvanced} className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
            <AdjustmentsHorizontalIcon className="h-4 w-4" /> Advanced form
          </button>
        )}
      </div>

      <div className="grid gap-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 sm:p-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-8">
        {/* Photo */}
        <div>
          <input ref={fileRef} type="file" accept="image/*" onChange={onPick} className="sr-only" tabIndex={-1} aria-hidden="true" />
          {photo?.width ? (
            <>
              <SquareCropper key={photo.url} src={photo.url} width={photo.width} height={photo.height} onChange={onCrop} />
              <button type="button" onClick={() => fileRef.current.click()} disabled={busy} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
                <ArrowPathIcon className="h-4 w-4" /> Change photo
              </button>
            </>
          ) : photo ? (
            <div className="flex aspect-square w-full flex-col items-center justify-center rounded-xl bg-stone-100 p-6 text-center text-sm text-stone-600">
              <PhotoIcon className="h-10 w-10 text-stone-400" />
              <p className="mt-2">This browser can’t preview the photo. It will be centred and cropped to a square.</p>
              <button type="button" onClick={() => fileRef.current.click()} className="mt-3 font-medium text-teal-700">Change photo</button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current.click()}
              disabled={photoBusy}
              aria-invalid={Boolean(errors.photo)}
              className={`flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-stone-600 transition-colors hover:border-teal-500 hover:bg-teal-50/40 ${errors.photo ? 'border-red-400' : 'border-stone-300'}`}
            >
              <CameraIcon className="h-12 w-12 text-teal-600" />
              <span className="text-base font-semibold text-stone-800">{photoBusy ? 'Preparing photo…' : 'Add photo'}</span>
              <span className="text-xs text-stone-500">From your gallery or camera</span>
            </button>
          )}
          {errors.photo && <p className="mt-1 text-xs text-red-700">{errors.photo}</p>}
        </div>

        {/* Details */}
        <div className="space-y-4">
          <SuggestField
            id="qp-title"
            label="Product name"
            value={form.title}
            onChange={set('title')}
            load={suggestTitle}
            error={errors.title}
            maxLength={120}
            placeholder="e.g. Hand-carved marble fruit bowl"
            inputClassName={inputClass}
          />
          <SuggestField
            id="qp-description"
            label="Description"
            value={form.description}
            onChange={set('description')}
            load={suggestDescription}
            minChars={3}
            multiline
            rows={4}
            error={errors.description}
            maxLength={5000}
            placeholder="A few lines about the piece: what it is, size, finish…"
            inputClassName={`${inputClass} resize-y`}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <CategoryPicker
              categories={categories}
              loading={categoriesLoading}
              value={{ category: form.category, subcategory: form.subcategory }}
              onChange={({ category, subcategory }) => {
                setForm((f) => ({ ...f, category, subcategory }));
                setErrors((x) => ({ ...x, category: undefined }));
              }}
              error={errors.category}
            />
            <SuggestField
              key={form.category}
              id="qp-subcategory"
              label="Subcategory"
              hint="(optional)"
              value={form.subcategory}
              onChange={set('subcategory')}
              load={suggestSub}
              minChars={0}
              suggestOnFocus
              disabled={!form.category}
              maxLength={80}
              placeholder={form.category ? 'Choose or type a new one' : 'Choose a category first'}
              inputClassName={`${inputClass} disabled:bg-stone-50`}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SuggestField
              id="qp-stone"
              label="Stone type"
              hint="(optional)"
              value={form.stoneType}
              onChange={set('stoneType')}
              load={suggestStone}
              minChars={1}
              suggestOnFocus
              maxLength={60}
              placeholder="e.g. Marble"
              inputClassName={inputClass}
            />
            <div>
              <label htmlFor="qp-price" className="mb-1 block text-sm font-medium text-stone-800">
                Price <span className="font-normal text-stone-500">(US$, optional)</span>
              </label>
              <input
                id="qp-price"
                type="text"
                inputMode="decimal"
                value={form.price}
                onChange={(e) => set('price')(e.target.value.replace(/[^\d.]/g, ''))}
                aria-invalid={Boolean(errors.price)}
                placeholder="Empty = Price on request"
                maxLength={12}
                className={inputClass}
              />
              {errors.price && <p className="mt-1 text-xs text-red-700">{errors.price}</p>}
            </div>
          </div>

          {status.state === 'error' && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{status.message}</p>
          )}

          <button
            type="submit"
            disabled={busy || photoBusy}
            className="relative w-full overflow-hidden rounded-lg bg-teal-600 px-5 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-teal-700 disabled:cursor-wait disabled:opacity-90"
          >
            {status.state === 'uploading' && (
              <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-teal-800/40 transition-[width] duration-200" style={{ width: `${status.progress}%` }} />
            )}
            <span className="relative">
              {status.state === 'uploading' ? `Uploading… ${status.progress}%` : status.state === 'processing' ? 'Preparing photo…' : 'Post product'}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
};

export default QuickAddProduct;
