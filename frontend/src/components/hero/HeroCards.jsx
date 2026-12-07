import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { CARD_HEIGHT, CARD_SIZES, CARD_WIDTH, heroCardBackground, heroCardImage } from './heroCardImage';
import './HeroCards.css';

const AUTOPLAY_MS = 5000;
const COPIES = 3; // the middle copy is the real one; the others make the loop endless

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Amazon-style hero: a row of tall cards, each a finished design linking to
 * one category. When the cards overflow the screen the row loops endlessly,
 * with a part of the next card visible at both edges. `isPreview` leaves out
 * the page heading, for the admin panel.
 */
const HeroCards = ({ cards, isPreview = false }) => {
  const trackRef = useRef(null);
  const idleTimerRef = useRef(null);
  const [loops, setLoops] = useState(false);
  const [isPlaying, setIsPlaying] = useState(() => !prefersReducedMotion());
  const isHeldRef = useRef(false); // pointer over, or focus inside

  /** Distance from one card to the next, and the length of one full set. */
  const measure = useCallback(() => {
    const track = trackRef.current;
    const first = track?.querySelector('.hero-card');
    if (!first) return null;
    const step = first.offsetWidth + parseFloat(getComputedStyle(track).columnGap);
    return { track, step, setLength: step * cards.length };
  }, [cards.length]);

  // Loop only when one set does not fit on screen.
  useLayoutEffect(() => {
    const track = trackRef.current;
    const update = () => {
      const size = measure();
      if (size) setLoops(size.setLength > size.track.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(track);
    return () => observer.disconnect();
  }, [measure]);

  /** Jump, unnoticeably, to the same card in the middle copy. */
  const recenter = useCallback(() => {
    const size = measure();
    if (!size || !loops) return;
    const { track, setLength } = size;
    const middle = track.scrollLeft + track.clientWidth / 2;
    const copy = Math.floor(middle / setLength);
    if (copy !== 1) track.scrollLeft += (1 - copy) * setLength;
  }, [loops, measure]);

  // Start with the first card of the middle copy at the centre.
  useLayoutEffect(() => {
    const size = measure();
    if (!size) return;
    const { track, step, setLength } = size;
    track.scrollLeft = loops ? setLength - (track.clientWidth - step) / 2 : 0;
  }, [loops, measure]);

  const onScroll = () => {
    clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(recenter, 140);
  };
  useEffect(() => () => clearTimeout(idleTimerRef.current), []);

  const move = useCallback((direction, count) => {
    recenter();
    const size = measure();
    if (!size) return;
    const { track, step } = size;
    const cardsToMove = count || Math.max(1, Math.floor(track.clientWidth / step) - 1);
    track.scrollBy({
      left: direction * step * Math.min(cardsToMove, cards.length),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth'
    });
  }, [cards.length, measure, recenter]);

  useEffect(() => {
    if (!loops || !isPlaying) return;
    // Advance only while the row is on screen, so scrolling past it does
    // not keep scrolling (and loading) cards nobody sees.
    let onScreen = true;
    const observer = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
    observer.observe(trackRef.current);
    const timer = setInterval(() => {
      if (onScreen && !isHeldRef.current && !document.hidden) move(1, 1);
    }, AUTOPLAY_MS);
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  }, [loops, isPlaying, move]);

  const hold = () => { isHeldRef.current = true; };
  const release = () => { isHeldRef.current = false; };

  return (
    <section
      className="hero-cards"
      aria-label="Shop by category"
      aria-roledescription="carousel"
      onPointerEnter={hold}
      onPointerLeave={release}
      onFocus={hold}
      onBlur={release}
    >
      {!isPreview && <h1 className="sr-only">Gandhara Arts And Taxila Stone Crafts</h1>}

      <div
        ref={trackRef}
        className={`hero-cards-track ${loops ? 'is-looping' : ''}`}
        onScroll={onScroll}
      >
        {Array.from({ length: loops ? COPIES : 1 }, (_, copy) => cards.map((card, index) => {
          const isReal = !loops || copy === 1;
          return (
            <Link
              key={`${copy}-${card._id}`}
              to={card.url}
              className="hero-card"
              style={{ '--hero-card-border': heroCardBackground(card.background) }}
              aria-label={`Shop ${card.label}`}
              aria-hidden={!isReal || undefined}
              tabIndex={isReal ? undefined : -1}
              draggable={false}
            >
              <img
                src={heroCardImage(card.image)}
                srcSet={`${heroCardImage(card.imageSmall)} 500w, ${heroCardImage(card.image)} 1000w`}
                sizes={CARD_SIZES}
                alt={card.alt}
                width={CARD_WIDTH}
                height={CARD_HEIGHT}
                loading={isReal && index < 4 ? 'eager' : 'lazy'}
                fetchPriority={isReal && index === 0 ? 'high' : 'auto'}
                decoding="async"
                draggable={false}
              />
            </Link>
          );
        }))}
      </div>

      {loops && (
        <>
          <button type="button" className="hero-cards-arrow is-left" aria-label="Previous cards" onClick={() => move(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="hero-cards-arrow is-right" aria-label="Next cards" onClick={() => move(1)}>
            <ChevronRight aria-hidden="true" />
          </button>
          <button
            type="button"
            className="hero-cards-play"
            aria-label={isPlaying ? 'Pause automatic scrolling' : 'Start automatic scrolling'}
            onClick={() => setIsPlaying((v) => !v)}
          >
            {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
        </>
      )}
    </section>
  );
};

/** Same height as the carousel, so the page does not jump when cards arrive. */
HeroCards.Skeleton = function HeroCardsSkeleton() {
  return (
    <div className="hero-cards" aria-hidden="true">
      <div className="hero-cards-track">
        {Array.from({ length: 5 }, (_, i) => <span key={i} className="hero-card is-loading" />)}
      </div>
    </div>
  );
};

export default HeroCards;
