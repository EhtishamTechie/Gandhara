import { useEffect, useState } from 'react';
import { getImageUrl } from '../../utils/imageHelper';
import { ImageLoader } from '../../utils/imageLoader';

/**
 * Small image for the search dropdown and mega menu. Tries the generated
 * AVIF variant first, then the original upload, then shows `fallback` (an icon).
 */
const NavThumb = ({ image, fallback, size = 'small', className = '' }) => {
  const [attempt, setAttempt] = useState(0);
  useEffect(() => setAttempt(0), [image]);

  const original = image ? getImageUrl(image) : null;
  const sources = original
    ? [...new Set([ImageLoader.getOptimizedUrl(original, size, 'avif'), original])]
    : [];
  const src = sources[attempt];

  return (
    <span className={`gnav-thumb ${className}`} aria-hidden="true">
      {src
        ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setAttempt((n) => n + 1)} />
        : fallback}
    </span>
  );
};

export default NavThumb;
