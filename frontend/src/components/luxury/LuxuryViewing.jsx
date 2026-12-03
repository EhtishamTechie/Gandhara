import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { FaWhatsapp } from 'react-icons/fa';
import { getImageUrl } from '../../utils/imageHelper';
import { ImageLoader } from '../../utils/imageLoader';
import { buildProductWhatsAppUrl } from '../../utils/whatsappHelper';
import './LuxuryViewing.css';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
// The admin category has been spelt both ways; pieces in either are shown.
const CATEGORIES = ['Luxury Collection', 'Luxary Collection'];
const MAX_PIECES = 10;
const SMOOTHING = 0.14;          // 0..1: how quickly the ring catches up with the scroll

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const productUrl = (p) => `/product/${p.slug || p._id}`;

const useLuxuryPieces = () => useQuery({
  queryKey: ['products', 'luxury-viewing'],
  queryFn: async () => {
    const lists = await Promise.all(CATEGORIES.map((c) => (
      axios.get(`${API_BASE_URL}/api/products/category/${encodeURIComponent(c)}`, { params: { limit: MAX_PIECES } })
        .then(({ data }) => data.products || [])
        .catch(() => [])
    )));
    const seen = new Set();
    return lists.flat()
      .filter((p) => !p.isSoldOut && !seen.has(p._id) && seen.add(p._id))
      .slice(0, MAX_PIECES);
  },
  staleTime: 5 * 60 * 1000
});

/**
 * A piece's photo twice: sharp, and a pre-blurred copy behind it. The ring
 * only cross-fades the two, which is far cheaper than animating a blur.
 */
const PieceImage = ({ src, eager }) => {
  const original = getImageUrl(src);
  const sources = [...new Set([ImageLoader.getOptimizedUrl(original, 'medium', 'avif'), original])];
  const [attempt, setAttempt] = useState(0);
  const props = {
    src: sources[attempt],
    alt: '',
    width: 600,
    height: 800,
    decoding: 'async',
    loading: eager ? 'eager' : 'lazy',
    draggable: false,
    onError: () => setAttempt((n) => Math.min(n + 1, sources.length - 1))
  };
  return (
    <>
      <img className="lv-img is-soft" {...props} />
      <img className="lv-img is-sharp" {...props} />
    </>
  );
};

/**
 * "Private Viewing": luxury pieces stand in a ring, like a rotunda. Scrolling
 * through the section turns the ring; the piece at the front comes into focus
 * under the spotlight while the others stay soft and dim behind it.
 */
const LuxuryViewing = () => {
  const { data: pieces = [] } = useLuxuryPieces();
  const n = pieces.length;
  const step = n > 1 ? clamp(360 / n, 34, 52) : 0; // degrees between pieces

  const trackRef = useRef(null);
  const ringRef = useRef(null);
  const cardRefs = useRef([]);
  const state = useRef({ current: 0, target: 0, frame: 0 });
  const [front, setFront] = useState(0);

  // ---- place the ring for a given position (0 = first piece in front) ----
  const draw = useCallback((position) => {
    const ring = ringRef.current;
    if (!ring) return;
    // As wide as the ring's column allows, so side pieces never reach the caption
    const column = ring.parentElement.offsetWidth * (window.innerWidth < 768 ? 1 : 0.47);
    const radius = Math.min(ring.offsetWidth * 1.25, Math.max(ring.offsetWidth * 0.8, (column / 2 - ring.offsetWidth * 0.5) / 0.78));
    cardRefs.current.forEach((card, i) => {
      if (!card) return;
      const angle = (i - position) * step;                   // degrees from the front
      const rad = (angle * Math.PI) / 180;
      const facing = Math.cos(rad);                          // 1 front, -1 back
      const visible = Math.abs(angle) < 130;
      const focus = clamp(1 - Math.abs(angle) / (step * 0.75 || 1), 0, 1);
      // Pieces further round the ring sit a little higher, so the circle reads
      card.style.transform = `translate3d(${Math.sin(rad) * radius}px, ${(facing - 1) * radius * 0.08}px, ${(facing - 1) * radius}px)`;
      card.style.opacity = visible ? clamp(0.25 + facing * 0.75, 0, 1).toFixed(3) : '0';
      card.style.zIndex = String(Math.round(facing * 100) + 100);
      card.style.setProperty('--focus', focus.toFixed(3));
      card.style.visibility = visible ? 'visible' : 'hidden';
    });
    const nearest = clamp(Math.round(position), 0, Math.max(0, n - 1));
    setFront((f) => (f === nearest ? f : nearest));
  }, [n, step]);

  // ---- scroll drives the ring; it eases towards the scroll position ----
  useEffect(() => {
    const track = trackRef.current;
    if (!track || !n) return undefined;
    const s = state.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const readScroll = () => {
      const rect = track.getBoundingClientRect();
      const travel = track.offsetHeight - window.innerHeight;
      const progress = travel > 0 ? clamp(-rect.top / travel, 0, 1) : 0;
      s.target = progress * (n - 1);
    };
    const tick = () => {
      s.current += (s.target - s.current) * (reduce ? 1 : SMOOTHING);
      if (Math.abs(s.target - s.current) < 0.001) s.current = s.target;
      draw(s.current);
      s.frame = s.current === s.target ? 0 : requestAnimationFrame(tick);
    };
    const onScroll = () => {
      readScroll();
      if (!s.frame) s.frame = requestAnimationFrame(tick);
    };

    let listening = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !listening) {
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        listening = true;
        onScroll();
      } else if (!entry.isIntersecting && listening) {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onScroll);
        listening = false;
      }
    }, { rootMargin: '200px 0px' });
    observer.observe(track);
    readScroll();
    s.current = s.target;
    draw(s.current);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(s.frame);
      s.frame = 0;
    };
  }, [n, draw]);

  // Clicking a piece at the side scrolls the page until it is at the front.
  const bringToFront = (i) => {
    const track = trackRef.current;
    const travel = track.offsetHeight - window.innerHeight;
    const top = track.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (n > 1 ? (i / (n - 1)) * travel : 0), behavior: 'smooth' });
  };

  const trackStyle = useMemo(() => ({ '--lv-pieces': n }), [n]);
  if (!n) return null; // nothing to show until the collection has pieces

  const piece = pieces[front];

  return (
    <section id="luxury" className="lv" aria-labelledby="lv-title" style={trackStyle} ref={trackRef}>
      <div className="lv-sticky">
        <header className="lv-head">
          <p className="lv-kicker">Private Viewing</p>
          <h2 id="lv-title" className="lv-title">The Luxury Collection</h2>
        </header>

        <div className="lv-stage">
          <ul className="lv-ring" ref={ringRef} aria-label="Pieces in the collection">
            {pieces.map((p, i) => (
              <li key={p._id} className="lv-card" ref={(el) => { cardRefs.current[i] = el; }}>
                <Link
                  to={productUrl(p)}
                  className="lv-niche"
                  aria-label={p.title}
                  tabIndex={i === front ? 0 : -1}
                  onClick={(e) => {
                    if (i === front) return;
                    e.preventDefault();
                    bringToFront(i);
                  }}
                >
                  <PieceImage src={p.image} eager={Math.abs(i - front) <= 1} />
                </Link>
              </li>
            ))}
          </ul>

          <div className="lv-caption" key={piece._id} aria-live="polite">
            <h3 className="lv-name">
              <Link to={productUrl(piece)}>{piece.title}</Link>
            </h3>
            <p className="lv-appointment">By appointment</p>
            <span className="lv-rule" aria-hidden="true" />
            <div className="lv-actions">
              <a className="lv-enquire" href={buildProductWhatsAppUrl(piece)} target="_blank" rel="noopener noreferrer">
                <FaWhatsapp aria-hidden="true" /> Enquire privately
              </a>
              <Link className="lv-view" to={productUrl(piece)}>View piece</Link>
            </div>
            <p className="lv-count" aria-hidden="true">{String(front + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</p>
          </div>
        </div>
      </div>
    </section>
  );
};

export default LuxuryViewing;
