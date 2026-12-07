import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import { getImageUrl } from '../utils/imageHelper';
import { ImageLoader } from '../utils/imageLoader';
import { buildProductWhatsAppUrl } from '../utils/whatsappHelper';
import useNearViewport from '../hooks/useNearViewport';
import './FeaturedGallery.css';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
// Motion timing. The wall drifts continuously; every change of speed or
// direction is eased, so it never jumps or stops abruptly.
const DRIFT_SECONDS_PER_PIECE = 3.2; // cruising speed: one piece every 3.2 s
const HOVER_SPEED = 0.3;             // slows (never stops) while the pointer is over it
const EASE_SECONDS = 0.7;            // time to settle into a new speed or direction
const GLIDE_MS = 900;                // arrow / dot / swipe moves
const VISIBLE = 2.6;    // pieces fully shown on each side of the centre

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const wrap = (value, n) => ((value % n) + n) % n;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Admin order: live featured window first, newest next, sold out last. */
const orderProducts = (products) => {
  const now = Date.now();
  const until = (p) => (p.featuredUntil ? new Date(p.featuredUntil).getTime() : 0);
  return [...products].sort((a, b) => (
    Number(a.isSoldOut) - Number(b.isSoldOut)
    || Number(until(b) > now) - Number(until(a) > now)
    || until(b) - until(a)
    || new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  ));
};

const categoryOf = (p) => (p.categories || []).find((c) => c !== 'featuredProducts') || 'Featured';
const priceOf = (p) => (Number(p.price) > 0 ? `US$ ${Number(p.price).toLocaleString()}` : 'Price on request');
const productUrl = (p) => `/product/${p.slug || p._id}`;

/**
 * Optimised AVIF first, then the original upload. All cards load together
 * once the wall is near the screen (`load`): browser lazy-loading does not
 * notice cards moved into view by 3D transforms.
 */
const ProductImage = ({ src, alt, isNear, load }) => {
  const original = getImageUrl(src);
  const sources = [...new Set([ImageLoader.getOptimizedUrl(original, 'medium', 'avif'), original])];
  const [attempt, setAttempt] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  return (
    <img
      className={isLoaded ? 'is-loaded' : undefined}
      onLoad={() => setIsLoaded(true)}
      src={load ? sources[attempt] || '/GandharaImages/Gandharalogo.webp' : undefined}
      alt={alt}
      fetchPriority={isNear ? 'high' : 'low'}
      decoding="async"
      draggable={false}
      onError={() => setAttempt((n) => n + 1)}
    />
  );
};

/**
 * Featured products on a rotating 3D gallery wall. The row glides one piece
 * continuously either way; arrows, swiping and the keyboard move it, and the
 * direction button reverses it.
 */
const FeaturedGallery = () => {
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ['products', 'featured-gallery'],
    queryFn: async () => {
      const { data: res } = await axios.get(`${API_BASE_URL}/api/products/category/featuredProducts?limit=40`);
      return Array.isArray(res) ? res : res.products || [];
    },
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000
  });
  const products = useMemo(() => orderProducts(data || []), [data]);
  const n = products.length;

  const [center, setCenter] = useState(0);
  const [direction, setDirection] = useState(1);        // 1: pieces travel right → left
  const [isPlaying, setIsPlaying] = useState(() => !reducedMotion());

  const stageRef = useRef(null);
  const near = useNearViewport(stageRef, '1200px', n > 0);
  const cardRefs = useRef([]);
  const motion = useRef({ offset: 0, velocity: 0, anim: null, last: 0, spacing: 200, depth: 160, held: false, visible: false, drag: null, draggedLast: false });
  const settings = useRef({ direction, isPlaying });
  settings.current = { direction, isPlaying };

  // ---- layout: place every card from the current offset ----
  const render = useCallback(() => {
    const m = motion.current;
    cardRefs.current.forEach((el, i) => {
      if (!el) return;
      let rel = wrap(i - m.offset, n);
      if (rel > n / 2) rel -= n;
      const abs = Math.abs(rel);
      const x = rel * m.spacing * (1 - Math.min(abs, 3) * 0.07);
      const rotate = Math.max(-58, Math.min(58, -rel * 34));
      const opacity = abs <= VISIBLE ? 1 - Math.max(0, abs - 1.7) * 0.6 : 0;
      el.style.transform = `translate3d(${x}px, 0, ${-abs * m.depth}px) rotateY(${rotate}deg)`;
      el.style.opacity = opacity;
      // The rest only when it changes: each write costs a style recalculation
      const z = String(100 - Math.round(abs * 10));
      if (el.style.zIndex !== z) el.style.zIndex = z;
      const events = opacity > 0.05 ? 'auto' : 'none';
      if (el.style.pointerEvents !== events) el.style.pointerEvents = events;
      const dim = (Math.round(Math.min(abs, 1.2) * 50) / 100).toFixed(2);
      if (el.style.getPropertyValue('--dim') !== dim) el.style.setProperty('--dim', dim);
    });
    const nearest = wrap(Math.round(m.offset), n);
    setCenter((c) => (c === nearest ? c : nearest));
  }, [n]);

  const go = useCallback((steps) => {
    if (!n) return;
    const m = motion.current;
    const now = performance.now();
    const base = m.anim ? m.anim.to : Math.round(m.offset);
    m.anim = { from: m.offset, to: base + steps, start: now, dur: reducedMotion() ? 1 : GLIDE_MS };
  }, [n]);

  const goTo = (index) => {
    let delta = wrap(index - Math.round(motion.current.offset), n);
    if (delta > n / 2) delta -= n;
    if (delta) go(delta);
  };

  const step = (dir) => {
    setDirection(dir);
    go(dir);
  };

  // ---- measure: spacing follows the card size ----
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const measure = () => {
      const card = cardRefs.current.find(Boolean);
      if (!card) return;
      const width = card.offsetWidth;
      const narrow = stage.clientWidth < 640;
      motion.current.spacing = width * (narrow ? 0.66 : 0.8);
      motion.current.depth = width * (narrow ? 0.55 : 0.6);
      render();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [render, n]);

  // ---- animation loop: runs only while the gallery is on screen ----
  useEffect(() => {
    if (!n) return undefined;
    const m = motion.current;
    let frame;
    const cruise = 1 / DRIFT_SECONDS_PER_PIECE;
    const tick = (now) => {
      // Clamp the frame time so a background tab does not cause a jump.
      const dt = Math.min(0.05, (now - (m.last || now)) / 1000);
      m.last = now;

      if (m.anim) {
        const p = Math.min(1, (now - m.anim.start) / m.anim.dur);
        m.offset = m.anim.from + (m.anim.to - m.anim.from) * easeInOut(p);
        if (p === 1) {
          m.offset = m.anim.to;
          m.anim = null;
        }
        m.velocity = 0; // the drift eases back in after a manual move
      } else if (!m.drag) {
        const { isPlaying: playing, direction: dir } = settings.current;
        const target = !playing || reducedMotion() ? 0 : dir * cruise * (m.held ? HOVER_SPEED : 1);
        // Exponential easing towards the target speed: smooth starts,
        // smooth slow-downs and a gentle turn when the direction reverses.
        m.velocity += (target - m.velocity) * (1 - Math.exp(-dt / (EASE_SECONDS / 3)));
        m.offset += m.velocity * dt;
      }
      render();
      frame = requestAnimationFrame(tick);
    };

    // Drifts only while most of the wall is in view: a sliver at the screen
    // edge would keep the GPU busy next to the book.
    const stage = stageRef.current;
    const observer = new IntersectionObserver(([entry]) => {
      const visible = entry.intersectionRatio >= 0.5;
      if (visible === m.visible) return;
      m.visible = visible;
      cancelAnimationFrame(frame);
      if (visible) {
        m.last = 0;
        frame = requestAnimationFrame(tick);
      }
    }, { threshold: [0, 0.5] });
    // Fully scrolled away, the 3D cards are hidden: their layers otherwise
    // still cost the compositor on every frame something else animates.
    const away = new IntersectionObserver(([entry]) => {
      stage.classList.toggle('is-away', !entry.isIntersecting);
    }, { rootMargin: '40px 0px' });
    observer.observe(stage);
    away.observe(stage);
    render();
    return () => {
      observer.disconnect();
      away.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [n, go, render]);

  // ---- dragging / swiping ----
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    const m = motion.current;
    m.draggedLast = false;
    m.drag = { x: e.clientX, t: e.timeStamp, start: m.offset, moved: false, vx: 0, lastX: e.clientX, lastT: e.timeStamp };
  };
  const onPointerMove = (e) => {
    const m = motion.current;
    const d = m.drag;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 6) return;
    if (!d.moved) {
      d.moved = true;
      m.anim = null;
      stageRef.current.setPointerCapture(e.pointerId);
    }
    d.vx = (e.clientX - d.lastX) / Math.max(1, e.timeStamp - d.lastT);
    d.lastX = e.clientX;
    d.lastT = e.timeStamp;
    m.offset = d.start - dx / m.spacing;
    render();
  };
  const onPointerUp = (e) => {
    const m = motion.current;
    const d = m.drag;
    m.drag = null;
    if (!d?.moved) return;
    m.draggedLast = true;
    const projected = m.offset - (d.vx * 180) / m.spacing;
    const target = Math.round(projected);
    if (e.clientX !== d.x) setDirection(e.clientX < d.x ? 1 : -1);
    m.anim = { from: m.offset, to: target, start: performance.now(), dur: reducedMotion() ? 1 : 650 };
  };
  // A drag must not also count as a click on the card under the pointer.
  const swallowClickAfterDrag = (e) => {
    if (!motion.current.draggedLast) return;
    e.preventDefault();
    e.stopPropagation();
  };

  // A side card turns the wall to it; the centre card opens the product.
  const onCardClick = (e, index) => {
    if (index !== center) {
      e.preventDefault();
      goTo(index);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  };

  if (!n) return null;
  const current = products[center];

  return (
    <section
      className="fg"
      aria-labelledby="fg-title"
      aria-roledescription="carousel"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') motion.current.held = true; }}
      onPointerLeave={() => { motion.current.held = false; }}
      onFocus={() => { motion.current.held = true; }}
      onBlur={() => { motion.current.held = false; }}
      onKeyDown={onKeyDown}
    >
      <header className="fg-head">
        <p className="fg-kicker">Limited spotlight</p>
        <h2 id="fg-title" className="fg-title">Featured Masterpieces</h2>
      </header>

      <div className="fg-viewport">
        <div
          ref={stageRef}
          className="fg-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClickCapture={swallowClickAfterDrag}
        >
          <div className="fg-floor" aria-hidden="true" />
          {products.map((p, i) => {
            const isCenter = i === center;
            return (
              <Link
                key={p._id}
                ref={(el) => { cardRefs.current[i] = el; }}
                to={productUrl(p)}
                className={`fg-card ${isCenter ? 'is-center' : ''} ${p.isSoldOut ? 'is-sold' : ''}`}
                aria-label={isCenter ? `View ${p.title}` : `Show ${p.title}`}
                tabIndex={isCenter ? 0 : -1}
                aria-hidden={!isCenter || undefined}
                draggable={false}
                onClick={(e) => onCardClick(e, i)}
              >
                <ProductImage src={p.image} alt="" isNear={i === center} load={near} />
                {p.isSoldOut && <span className="fg-sold">Sold out</span>}
              </Link>
            );
          })}
        </div>

        <button type="button" className="fg-arrow is-prev" aria-label="Previous piece" onClick={() => step(-1)}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <button type="button" className="fg-arrow is-next" aria-label="Next piece" onClick={() => step(1)}>
          <ChevronRight aria-hidden="true" />
        </button>

        <div className="fg-modes">
          <button
            type="button"
            className="fg-mode"
            onClick={() => setDirection((d) => -d)}
            aria-label={direction === 1 ? 'Moving right to left. Switch to left to right' : 'Moving left to right. Switch to right to left'}
            title="Reverse direction"
          >
            <ArrowLeftRight aria-hidden="true" className={direction === 1 ? '' : 'is-flipped'} />
          </button>
          <button
            type="button"
            className="fg-mode"
            onClick={() => setIsPlaying((v) => !v)}
            aria-label={isPlaying ? 'Pause the gallery' : 'Play the gallery'}
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="fg-info" key={current._id} aria-live={isPlaying ? 'off' : 'polite'}>
        <p className="fg-category">{categoryOf(current)}</p>
        <h3 className="fg-name">
          <Link to={productUrl(current)}>{current.title}</Link>
        </h3>
        <p className="fg-price">{current.isSoldOut ? 'Sold out' : priceOf(current)}</p>
        <div className="fg-actions">
          {current.isSoldOut ? (
            <span className="fg-whatsapp is-disabled" aria-disabled="true">
              <FaWhatsapp aria-hidden="true" /> Sold out
            </span>
          ) : (
            <a
              className="fg-whatsapp"
              href={buildProductWhatsAppUrl(current)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaWhatsapp aria-hidden="true" /> Chat on WhatsApp
            </a>
          )}
          <button type="button" className="fg-details" onClick={() => navigate(productUrl(current))}>
            View details
          </button>
        </div>
      </div>
    </section>
  );
};

export default FeaturedGallery;
