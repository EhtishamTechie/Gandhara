import { memo, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { getImageUrl } from '../../utils/imageHelper';
import { ImageLoader } from '../../utils/imageLoader';

const FALLBACK = '/GandharaImages/Gandharalogo.webp';
const ZOOM = 2.5;
const MAX_ZOOM = 4;
const SWIPE_PX = 60;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** AVIF sized to the screen first, then the original, then the logo. */
const sourcesFor = (path) => {
  const original = getImageUrl(path);
  const large = ImageLoader.getOptimizedUrl(original, 'large', 'avif');
  const medium = ImageLoader.getOptimizedUrl(original, 'medium', 'avif');
  const list = [
    { src: large, srcSet: medium && medium !== large ? `${medium} 800w, ${large} 1200w` : undefined },
    { src: original },
    { src: FALLBACK }
  ];
  return list.filter((s, i) => s.src && list.findIndex((x) => x.src === s.src) === i);
};

const Photo = ({ path, alt, priority }) => {
  const sources = useMemo(() => sourcesFor(path), [path]);
  const [attempt, setAttempt] = useState(0);
  const current = sources[attempt];
  return (
    <img
      src={current.src}
      srcSet={current.srcSet}
      sizes="(min-width: 1024px) 50vw, 100vw"
      alt={alt}
      width={1200}
      height={1200}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      draggable={false}
      onError={() => setAttempt((n) => Math.min(n + 1, sources.length - 1))}
    />
  );
};

/**
 * The piece on a spot-lit stage. Double-click (desktop) or double-tap /
 * pinch (touch) to zoom; move the pointer or a finger to look around.
 * A horizontal swipe while not zoomed calls `onSwipe(-1 | 1)`.
 * Zoom is written straight to the layer's style, so moving the pointer
 * never re-renders React.
 */
const ProductStage = ({ images, alt, onSwipe }) => {
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const frame = useRef(null);
  const layer = useRef(null);
  const z = useRef({ scale: 1, x: 50, y: 50, raf: 0, pinch: null, pan: null, swipe: null, tap: 0, touchAt: 0 }).current;

  const paint = (animate) => {
    const el = layer.current;
    if (!el) return;
    el.style.transition = animate ? 'transform 0.3s cubic-bezier(0.2, 0.7, 0.2, 1)' : 'none';
    el.style.transformOrigin = `${z.x}% ${z.y}%`;
    el.style.transform = z.scale > 1 ? `scale(${z.scale})` : '';
  };
  const schedule = () => {
    if (!z.raf) z.raf = requestAnimationFrame(() => { z.raf = 0; paint(false); });
  };
  const setScale = (scale, animate = true) => {
    z.scale = scale;
    paint(animate);
    setZoomed(scale > 1.05);
  };
  const pointAt = (cx, cy) => {
    const r = frame.current.getBoundingClientRect();
    z.x = clamp(((cx - r.left) / r.width) * 100, 0, 100);
    z.y = clamp(((cy - r.top) / r.height) * 100, 0, 100);
  };
  const toggleAt = (cx, cy) => {
    if (z.scale > 1.05) { setScale(1); return; }
    pointAt(cx, cy);
    setScale(ZOOM);
  };
  const show = (i) => {
    z.x = 50; z.y = 50;
    setScale(1, false);
    setIndex((i + images.length) % images.length);
  };

  // Browsers send mouse events after a tap; ignore them for a moment
  const fromTouch = () => Date.now() - z.touchAt < 800;

  const onDoubleClick = (e) => { if (!fromTouch()) toggleAt(e.clientX, e.clientY); };
  const onMouseMove = (e) => {
    if (z.scale <= 1 || fromTouch()) return;
    pointAt(e.clientX, e.clientY);
    schedule();
  };
  const onMouseLeave = () => { if (z.scale > 1 && !fromTouch()) setScale(1); };

  const onTouchStart = (e) => {
    z.touchAt = Date.now();
    const [a, b] = e.touches;
    if (b) {
      z.pinch = { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), scale: z.scale };
      if (z.scale <= 1) pointAt((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      z.pan = null; z.swipe = null;
      return;
    }
    if (z.scale > 1) z.pan = { x: a.clientX, y: a.clientY };
    else z.swipe = { x: a.clientX, y: a.clientY };
    const now = Date.now();
    if (now - z.tap < 300) { z.tap = 0; z.swipe = null; toggleAt(a.clientX, a.clientY); } else z.tap = now;
  };
  const onTouchMove = (e) => {
    const [a, b] = e.touches;
    if (b && z.pinch) {
      z.scale = clamp((z.pinch.scale * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) / z.pinch.dist, 1, MAX_ZOOM);
      schedule();
    } else if (a && z.pan && z.scale > 1) {
      const r = frame.current.getBoundingClientRect();
      const k = 100 / (z.scale - 1);
      z.x = clamp(z.x - ((a.clientX - z.pan.x) / r.width) * k, 0, 100);
      z.y = clamp(z.y - ((a.clientY - z.pan.y) / r.height) * k, 0, 100);
      z.pan = { x: a.clientX, y: a.clientY };
      schedule();
    }
  };
  const onTouchEnd = (e) => {
    z.touchAt = Date.now();
    if (z.pinch && e.touches.length < 2) {
      z.pinch = null;
      setScale(z.scale < 1.08 ? 1 : z.scale, z.scale < 1.08);
    }
    if (z.swipe && e.touches.length === 0) {
      const t = e.changedTouches[0];
      const dx = t.clientX - z.swipe.x;
      const dy = t.clientY - z.swipe.y;
      z.swipe = null;
      if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (images.length > 1) show(index + (dx < 0 ? 1 : -1));
        else onSwipe?.(dx < 0 ? 1 : -1);
      }
    }
  };

  const many = images.length > 1;

  return (
    <div className="pv-stage">
      <div
        ref={frame}
        className={`pv-frame ${zoomed ? 'is-zoomed' : ''}`}
        onDoubleClick={onDoubleClick}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div ref={layer} className="pv-layer">
          <Photo key={images[index]} path={images[index]} alt={many ? `${alt}, view ${index + 1} of ${images.length}` : alt} priority={index === 0} />
        </div>

        <button
          type="button"
          className="pv-zoom"
          onClick={() => (zoomed ? setScale(1) : (z.x = 50, z.y = 50, setScale(ZOOM)))}
          aria-label={zoomed ? 'Reset zoom' : 'Zoom in'}
        >
          {zoomed ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}
          <span className="pv-zoom-hint is-fine">{zoomed ? 'Reset' : 'Double-click to zoom'}</span>
          <span className="pv-zoom-hint is-coarse">{zoomed ? 'Reset' : 'Pinch to zoom'}</span>
        </button>

        {many && (
          <>
            <button type="button" className="pv-step is-prev" onClick={() => show(index - 1)} aria-label="Previous view"><ChevronLeft aria-hidden="true" /></button>
            <button type="button" className="pv-step is-next" onClick={() => show(index + 1)} aria-label="Next view"><ChevronRight aria-hidden="true" /></button>
          </>
        )}
      </div>

      {many && (
        <div className="pv-thumbs" role="group" aria-label="Views">
          {images.map((path, i) => (
            <button
              key={path}
              type="button"
              className={i === index ? 'is-on' : ''}
              aria-label={`View ${i + 1}`}
              aria-pressed={i === index}
              onClick={() => show(i)}
            >
              <img src={ImageLoader.getOptimizedUrl(getImageUrl(path), 'small', 'avif')} alt="" width={64} height={64} loading="lazy" decoding="async" onError={(e) => { const img = e.currentTarget; if (!img.dataset.fallback) { img.dataset.fallback = '1'; img.src = getImageUrl(path); } }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default memo(ProductStage);
