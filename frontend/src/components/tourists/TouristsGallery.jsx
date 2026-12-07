import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { useSiteMediaSlot } from '../../hooks/useApi';
import useNearViewport from '../../hooks/useNearViewport';
import { getMediaUrl } from '../../utils/imageHelper';
import './TouristsGallery.css';

const SMOOTHING = 0.14;   // 0..1: how quickly the strips catch up with the scroll
const SCROLL_RATIO = 1.1; // page scroll (px) per pixel a strip travels

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * A frame's photo. The site's own tour photos have a 600px WebP beside the
 * JPG (frames are at most ~280px wide); a missing file falls back to the
 * JPG. `load`: the gallery is near the screen, so start downloading.
 */
const FramePhoto = ({ url, alt, load }) => {
  const sources = useMemo(() => {
    const src = getMediaUrl(url);
    if (/\/TourImages\/[^/]+\.jpe?g$/i.test(src)) return [src.replace(/\.jpe?g$/i, '-600w.webp'), src];
    return /\.webp$/i.test(src) ? [src, src.replace(/\.webp$/i, '.jpg')] : [src];
  }, [url]);
  const [attempt, setAttempt] = useState(0);
  return (
    <img
      src={load ? sources[attempt] : undefined}
      alt={alt}
      width={640}
      height={480}
      decoding="async"
      draggable={false}
      onError={() => setAttempt((n) => Math.min(n + 1, sources.length - 1))}
    />
  );
};

/**
 * Tourists' gallery as two film strips. While the section is pinned,
 * scrolling down slides the first strip from left to right through all of
 * its photos, then the second. Photos come from Site Media →
 * "Home — Tourists Gallery"; the first half fills the top strip.
 */
const TouristsGallery = () => {
  const { data: slot } = useSiteMediaSlot('home.tourgallery');
  const photos = useMemo(() => (slot?.items || []).filter((i) => i.type !== 'video'), [slot]);
  const half = Math.ceil(photos.length / 2);
  // Reversed, so each strip starts on its first photo and the rest
  // arrive from the left as it slides to the right.
  const strips = useMemo(
    () => [photos.slice(0, half).reverse(), photos.slice(half).reverse()].filter((s) => s.length),
    [photos, half]
  );

  const sectionRef = useRef(null);
  const stripRefs = useRef([]);
  const trackRefs = useRef([]);
  const motion = useRef({ travel: [0, 0], current: 0, target: 0, frame: 0 });
  const [scrollLength, setScrollLength] = useState(0);
  // About two screens ahead; its photos used to download with the page
  const near = useNearViewport(sectionRef, '1600px', strips.length > 0);
  // Times each strip's photos are repeated so it is at least twice as long
  // as the screen is wide; otherwise a short strip would have nowhere to go.
  const [repeats, setRepeats] = useState([1, 1]);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(null);
  const dialogRef = useRef(null);

  // ---- how far each strip can travel, and so how tall the section is ----
  const measure = useCallback(() => {
    const needed = strips.map((_, i) => {
      const track = trackRefs.current[i];
      const strip = stripRefs.current[i];
      if (!track || !strip) return 1;
      const oneSet = track.scrollWidth / (repeats[i] || 1);
      return Math.max(1, Math.ceil((strip.clientWidth * 2) / Math.max(1, oneSet)));
    });
    if (needed.some((r, i) => r !== (repeats[i] || 1))) {
      setRepeats(needed);
      return; // measure again once the extra frames are drawn
    }
    const travel = strips.map((_, i) => {
      const track = trackRefs.current[i];
      const strip = stripRefs.current[i];
      return track && strip ? Math.max(0, track.scrollWidth - strip.clientWidth) : 0;
    });
    motion.current.travel = travel;
    setScrollLength(Math.round((travel[0] + (travel[1] || 0)) * SCROLL_RATIO));
  }, [strips, repeats]);

  // ---- place the strips for a distance travelled (px, both strips together) ----
  const draw = useCallback((distance) => {
    const [t0, t1 = 0] = motion.current.travel;
    const offsets = [clamp(distance, 0, t0), clamp(distance - t0, 0, t1)];
    trackRefs.current.forEach((track, i) => {
      if (track) track.style.transform = `translate3d(${-(motion.current.travel[i] - offsets[i])}px, 0, 0)`;
    });
    const next = distance <= t0 || !t1 ? 0 : 1;
    setActive((a) => (a === next ? a : next));
  }, []);

  useLayoutEffect(() => {
    if (!strips.length) return undefined;
    measure();
    const observer = new ResizeObserver(measure);
    stripRefs.current.forEach((el) => el && observer.observe(el));
    trackRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [strips, measure]);

  // ---- scroll drives the strips, eased towards the scroll position ----
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || !strips.length) return undefined;
    const m = motion.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const sticky = section.querySelector('.tg-sticky');
    // Progress runs from the moment the stage pins under the navbar
    // until the section's end reaches it.
    const read = () => {
      const travel = m.travel[0] + (m.travel[1] || 0);
      const pinnedAt = parseFloat(getComputedStyle(sticky).top) || 0;
      const scrollable = section.offsetHeight - sticky.offsetHeight;
      const scrolled = pinnedAt - section.getBoundingClientRect().top;
      m.target = scrollable > 0 ? clamp(scrolled / scrollable, 0, 1) * travel : 0;
    };
    const tick = () => {
      m.current += (m.target - m.current) * (reduce ? 1 : SMOOTHING);
      if (Math.abs(m.target - m.current) < 0.5) m.current = m.target;
      draw(m.current);
      m.frame = m.current === m.target ? 0 : requestAnimationFrame(tick);
    };
    const onScroll = () => {
      read();
      if (!m.frame) m.frame = requestAnimationFrame(tick);
    };

    let listening = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !listening) {
        window.addEventListener('scroll', onScroll, { passive: true });
        listening = true;
        onScroll();
      } else if (!entry.isIntersecting && listening) {
        window.removeEventListener('scroll', onScroll);
        listening = false;
      }
    }, { rootMargin: '300px 0px' });
    observer.observe(section);
    read();
    m.current = m.target;
    draw(m.current);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(m.frame);
      m.frame = 0;
    };
  }, [strips, scrollLength, draw]);

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
  }, [open]);

  if (!strips.length) return null;

  return (
    <section
      ref={sectionRef}
      className="tg"
      aria-labelledby="tg-title"
      style={{ '--tg-scroll': `${scrollLength}px` }}
    >
      <div className="tg-sticky">
        <header className="tg-head">
          <p className="tg-kicker">Tourists’ Gallery</p>
          <h2 id="tg-title" className="tg-title">Moments from Taxila</h2>
        </header>

        <div className="tg-strips">
          {strips.map((items, s) => (
            <div
              key={s}
              ref={(el) => { stripRefs.current[s] = el; }}
              className={`tg-strip is-${s ? 'lower' : 'upper'} ${active === s ? 'is-active' : ''}`}
            >
              <ul ref={(el) => { trackRefs.current[s] = el; }} className="tg-track">
                {Array.from({ length: repeats[s] || 1 }, (_, copy) => items.map((item) => (
                  <li key={`${copy}-${item._id || item.url}`} className="tg-frame" aria-hidden={copy > 0 || undefined}>
                    <button
                      type="button"
                      tabIndex={copy > 0 ? -1 : undefined}
                      className="tg-frame-button"
                      aria-label={`Open photo: ${item.caption || item.alt || 'Visitors at Taxila'}`}
                      onClick={() => setOpen(item)}
                    >
                      <FramePhoto url={item.url} alt="" load={near} />
                    </button>
                  </li>
                )))}
              </ul>
            </div>
          ))}
        </div>

        <div className="tg-foot">
          <Link to="/visit-taxila" className="tg-cta">
            Plan your own visit <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>

      {open && (
        <dialog
          ref={dialogRef}
          className="tg-dialog"
          aria-label={open.caption || 'Photo'}
          onClose={() => setOpen(null)}
          onClick={(e) => { if (e.target === dialogRef.current) dialogRef.current.close(); }}
        >
          <button type="button" className="tg-close" aria-label="Close photo" onClick={() => dialogRef.current.close()}>
            <X aria-hidden="true" />
          </button>
          <figure className="tg-figure">
            <FramePhoto url={open.url} alt={open.alt || open.caption || 'Visitors at Taxila'} />
            {open.caption && <figcaption>{open.caption}</figcaption>}
          </figure>
        </dialog>
      )}
    </section>
  );
};

export default TouristsGallery;
