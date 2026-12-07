import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from '@heroicons/react/20/solid';

const MAX_ZOOM = 4;
const SOFT_BELOW_PX = 600;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Square crop frame, like posting a photo: drag to move, pinch / wheel /
 * slider to zoom, arrow keys too. Starts centred. Reports the crop as
 * fractions of the photo ({ x, y, size }, size relative to the shorter edge)
 * through onChange; only transforms change while dragging.
 */
const SquareCropper = ({ src, width, height, onChange }) => {
  const frameRef = useRef(null);
  const pointers = useRef(new Map());
  const [frame, setFrame] = useState(0);
  const [dragging, setDragging] = useState(false);
  const short = Math.min(width, height);
  const [crop, setCrop] = useState(() => ({ zoom: 1, x: (width - short) / 2, y: (height - short) / 2 }));

  useLayoutEffect(() => {
    const el = frameRef.current;
    const observer = new ResizeObserver(([entry]) => setFrame(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const size = short / crop.zoom;
    onChange({ x: crop.x / width, y: crop.y / height, size: size / short });
  }, [crop, width, height, short, onChange]);

  /** New zoom kept around a point of the frame (px, py), photo kept covering the frame. */
  const zoomAt = useCallback((nextZoom, px, py) => {
    setCrop((c) => {
      const zoom = clamp(nextZoom, 1, MAX_ZOOM);
      const k = (frame * c.zoom) / short;        // screen px per photo px, now
      const k2 = (frame * zoom) / short;         // after zooming
      const size = short / zoom;
      const nx = c.x + px / k;
      const ny = c.y + py / k;
      return { zoom, x: clamp(nx - px / k2, 0, width - size), y: clamp(ny - py / k2, 0, height - size) };
    });
  }, [frame, short, width, height]);

  const moveBy = useCallback((dx, dy) => {
    setCrop((c) => {
      const k = (frame * c.zoom) / short;
      const size = short / c.zoom;
      return { ...c, x: clamp(c.x - dx / k, 0, width - size), y: clamp(c.y - dy / k, 0, height - size) };
    });
  }, [frame, short, width, height]);

  const local = (e) => {
    const r = frameRef.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const onPointerDown = (e) => {
    frameRef.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    setDragging(true);
  };
  const onPointerMove = (e) => {
    const map = pointers.current;
    if (!map.has(e.pointerId)) return;
    const prev = [...map.values()];
    const point = local(e);
    map.set(e.pointerId, point);
    if (map.size === 1) {
      moveBy(point[0] - prev[0][0], point[1] - prev[0][1]);
    } else if (map.size === 2) {
      const next = [...map.values()];
      const dist = (p) => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
      const before = dist(prev);
      if (before > 0) {
        const mid = [(next[0][0] + next[1][0]) / 2, (next[0][1] + next[1][1]) / 2];
        zoomAt(crop.zoom * (dist(next) / before), mid[0], mid[1]);
      }
    }
  };
  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setDragging(false);
  };

  // Wheel zoom needs a non-passive listener to stop the page scrolling
  useEffect(() => {
    const el = frameRef.current;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(crop.zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, crop.zoom]);

  const onKeyDown = (e) => {
    const step = e.shiftKey ? 40 : 10;
    const keys = {
      ArrowLeft: () => moveBy(step, 0),
      ArrowRight: () => moveBy(-step, 0),
      ArrowUp: () => moveBy(0, step),
      ArrowDown: () => moveBy(0, -step),
      '+': () => zoomAt(crop.zoom * 1.15, frame / 2, frame / 2),
      '=': () => zoomAt(crop.zoom * 1.15, frame / 2, frame / 2),
      '-': () => zoomAt(crop.zoom / 1.15, frame / 2, frame / 2)
    };
    if (keys[e.key]) {
      e.preventDefault();
      keys[e.key]();
    }
  };

  const base = frame / short;                  // photo covers the frame at zoom 1
  const k = base * crop.zoom;
  const cropPx = Math.round(short / crop.zoom);

  return (
    <div>
      <div
        ref={frameRef}
        role="application"
        tabIndex={0}
        aria-label="Photo crop. Drag or use arrow keys to move, pinch or plus and minus keys to zoom."
        className="relative aspect-square w-full touch-none select-none overflow-hidden rounded-xl bg-stone-900 outline-none focus-visible:ring-4 focus-visible:ring-teal-600/40"
        style={{ cursor: dragging ? 'grabbing' : 'grab' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        {frame > 0 && (
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left will-change-transform"
            style={{
              width: width * base,
              height: height * base,
              transform: `translate3d(${-crop.x * k}px, ${-crop.y * k}px, 0) scale(${crop.zoom})`
            }}
          />
        )}
        {/* Rule-of-thirds guide while adjusting */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${dragging ? 'opacity-100' : 'opacity-0'}`}
          style={{
            backgroundImage: 'linear-gradient(to right, rgba(255,255,255,.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.45) 1px, transparent 1px)',
            backgroundSize: '33.333% 33.333%',
            backgroundPosition: '-1px -1px'
          }}
        />
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={() => zoomAt(crop.zoom / 1.25, frame / 2, frame / 2)} className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800" aria-label="Zoom out">
          <MagnifyingGlassMinusIcon className="h-5 w-5" />
        </button>
        <input
          type="range"
          min="1"
          max={MAX_ZOOM}
          step="0.01"
          value={crop.zoom}
          onChange={(e) => zoomAt(Number(e.target.value), frame / 2, frame / 2)}
          className="h-1.5 flex-1 cursor-pointer accent-teal-600"
          aria-label="Zoom"
        />
        <button type="button" onClick={() => zoomAt(crop.zoom * 1.25, frame / 2, frame / 2)} className="rounded-full p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800" aria-label="Zoom in">
          <MagnifyingGlassPlusIcon className="h-5 w-5" />
        </button>
      </div>
      <p className={`mt-1 text-xs ${cropPx < SOFT_BELOW_PX ? 'text-amber-700' : 'text-stone-500'}`}>
        {cropPx < SOFT_BELOW_PX
          ? `This crop is only ${cropPx}px wide, so it may look soft. Zoom out or use a larger photo.`
          : 'Drag to move · pinch, scroll or slide to zoom'}
      </p>
    </div>
  );
};

export default SquareCropper;
