// Prepares a picked photo for upload, in memory only.
// Very large phone photos are scaled down in the browser first (same
// proportions, so a crop chosen on the preview stays exact): a 12MB camera
// file becomes ~1MB and uploads in seconds on mobile data. The server does
// the final crop and compression.

const MAX_EDGE = 2560;
const SHRINK_ABOVE_BYTES = 2.5 * 1024 * 1024;
export const MAX_UPLOAD_MB = 15;

const toBlob = (canvas, quality) => new Promise((resolve) => {
  if (canvas.convertToBlob) canvas.convertToBlob({ type: 'image/jpeg', quality }).then(resolve, () => resolve(null));
  else canvas.toBlob(resolve, 'image/jpeg', quality);
});

/** Returns { blob, url, width, height } or throws an Error with a readable message. */
export const preparePhoto = async (file) => {
  if (!file || !file.type.startsWith('image/')) throw new Error('Please choose a photo.');

  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = null; // e.g. HEIC on a browser that cannot show it: the server decides
  }

  let blob = file;
  let width = bitmap?.width || 0;
  let height = bitmap?.height || 0;
  if (bitmap && (file.size > SHRINK_ABOVE_BYTES || Math.max(width, height) > MAX_EDGE)) {
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
    const shrunk = await toBlob(canvas, 0.9);
    if (shrunk && shrunk.size < file.size) {
      blob = shrunk;
      width = w;
      height = h;
    }
  }
  bitmap?.close();

  if (blob.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`This photo is larger than ${MAX_UPLOAD_MB}MB. Please choose a smaller one.`);
  return { blob, url: URL.createObjectURL(blob), width, height };
};
