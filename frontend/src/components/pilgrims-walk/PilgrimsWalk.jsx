import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import SEOHead from '../SEOHead';
import { getImageUrl } from '../../utils/imageHelper';
import { ImageLoader } from '../../utils/imageLoader';
import { buildWhatsAppUrl } from '../../utils/whatsappHelper';
import { walkQuery } from './walkQuery';
import './PilgrimsWalk.css';

/* How far the photos drift while a scene is covered or uncovered,
   as a share of the screen height. Kept in step with .pw-media in the CSS. */
const DRIFT_IN = 0.2;
const DRIFT_OUT = 0.1;
const SHADE = 0.6;

// ---------------------------------------------------------------------------
// Text: the admin's walk fields, else sensible parts of the name and description
// ---------------------------------------------------------------------------
const NAME_SPLIT = /\s+[-–—:|]\s+|:\s+/;

const firstSentence = (text, max = 140) => {
  const plain = String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const sentence = plain.match(/^.*?[.!?](\s|$)/)?.[0].trim() || plain;
  if (sentence.length <= max) return sentence;
  return `${sentence.slice(0, max).replace(/\s+\S*$/, '')}…`;
};

const toScene = (place) => {
  const [head, ...rest] = String(place.name || '').split(NAME_SPLIT);
  return {
    id: place._id,
    title: place.walkTitle || head || place.name,
    tagline: place.tagline || rest.join(' · '),
    teaser: place.teaser || firstSentence(place.description),
    image: place.image ? getImageUrl(place.image) : '',
    video: place.video ? getImageUrl(place.video) : '',
    alt: place.imageAlt || place.name,
    url: `/tour/${encodeURIComponent(place.slug || place._id)}`,
    whatsapp: buildWhatsAppUrl(`Hello! I'd like to plan a visit to ${place.name}. Could you help me?`)
  };
};

const byWalkOrder = (a, b) => {
  const oa = Number.isFinite(a.walkOrder) ? a.walkOrder : Infinity;
  const ob = Number.isFinite(b.walkOrder) ? b.walkOrder : Infinity;
  return oa - ob || new Date(b.createdAt) - new Date(a.createdAt);
};

// ---------------------------------------------------------------------------
// One full-screen place
// ---------------------------------------------------------------------------
/**
 * `load`: start downloading the photo. The first scene's photo gets the
 * connection to itself; later ones follow once it is in (see PilgrimsWalk).
 * `onReady`: the photo has loaded, or could not be loaded.
 */
const SceneMedia = ({ scene, first, near, load, onReady }) => {
  const videoRef = useRef(null);
  const sources = useMemo(() => {
    if (!scene.image) return [];
    const large = ImageLoader.getOptimizedUrl(scene.image, 'large', 'avif');
    const medium = ImageLoader.getOptimizedUrl(scene.image, 'medium', 'avif');
    return [...new Set([large, scene.image])].map((src, i) => ({
      src,
      srcSet: i === 0 && medium !== large ? `${medium} 800w, ${large} 1200w` : undefined
    }));
  }, [scene.image]);
  const [attempt, setAttempt] = useState(0);

  // Videos play only while their scene is on or next to the screen
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (near) v.play().catch(() => {});
    else v.pause();
  }, [near]);

  if (scene.video && !scene.image) {
    return (
      <video
        ref={videoRef}
        src={scene.video}
        muted
        loop
        playsInline
        preload={first ? 'auto' : 'none'}
        aria-label={scene.alt}
      />
    );
  }
  const current = sources[attempt];
  if (!current) return null;
  const isLast = attempt >= sources.length - 1;
  return (
    <img
      src={load ? current.src : undefined}
      srcSet={load ? current.srcSet : undefined}
      sizes="100vw"
      alt={scene.alt}
      fetchPriority={first ? 'high' : 'auto'}
      decoding="async"
      draggable={false}
      onLoad={onReady}
      onError={() => (isLast ? onReady?.() : setAttempt((n) => n + 1))}
    />
  );
};

const Scene = memo(({ scene, index, active, near, load, onReady, onNext, els }) => (
  <section
    ref={(el) => { els.scenes[index] = el; }}
    className={`pw-scene ${active ? 'is-active' : ''} ${near ? 'is-near' : ''}`}
    aria-labelledby={`pw-title-${index}`}
    style={{ zIndex: index + 1 }}
  >
    <div ref={(el) => { els.media[index] = el; }} className="pw-media">
      <SceneMedia scene={scene} first={index === 0} near={near} load={load} onReady={onReady} />
    </div>
    <div className="pw-veil" aria-hidden="true" />
    <div ref={(el) => { els.shade[index] = el; }} className="pw-shade" aria-hidden="true" />

    <div className="pw-copy">
      <h2 id={`pw-title-${index}`} className={`pw-title ${scene.title.length > 16 ? 'is-long' : ''}`}>
        <Link to={scene.url}>{scene.title}</Link>
      </h2>
      {scene.tagline && <p className="pw-tagline">{scene.tagline}</p>}
      <span className="pw-rule" aria-hidden="true" />
      {scene.teaser && <p className="pw-teaser">{scene.teaser}</p>}
      <div className="pw-actions">
        <Link to={scene.url} className="pw-link">
          Discover the site <ArrowRight aria-hidden="true" />
        </Link>
        <a href={scene.whatsapp} target="_blank" rel="noopener noreferrer" className="pw-link is-quiet">
          <FaWhatsapp aria-hidden="true" /> Plan a visit
        </a>
      </div>
    </div>

    {index === 0 && onNext && (
      <button type="button" className="pw-cue" onClick={onNext}>
        Explore the journey <ChevronDown aria-hidden="true" />
      </button>
    )}
  </section>
));
Scene.displayName = 'Scene';

// ---------------------------------------------------------------------------
// The walk
// ---------------------------------------------------------------------------
/**
 * The Pilgrim's Walk: every Taxila place as a full-screen photo, one at a
 * time. Each scene sticks under the navbar and the next one slides up over
 * it; the covered photo sinks and darkens while the new one rises with a
 * gentle parallax. A rail of dots on the left shows where you are.
 *
 * Performance: one passive scroll listener, at most one frame of work per
 * animation frame, and only transform / opacity writes on the two scenes
 * in transition. Sizes are measured on resize, never while scrolling.
 */
const PilgrimsWalk = () => {
  const { data, isPending, isError, refetch } = useQuery(walkQuery);
  // Places the admin has hidden stay off the walk (their own pages remain live)
  const scenes = useMemo(
    () => (data || []).filter((p) => p.showOnWalk !== false).sort(byWalkOrder).map(toScene),
    [data]
  );

  const rootRef = useRef(null);
  // Scene, photo and shade elements by index; a stable object so scenes stay memoised
  const els = useRef({ scenes: [], media: [], shade: [] }).current;
  const fillRef = useRef(null);
  const geometry = useRef({ top: 0, height: 1 });
  const [active, setActive] = useState(0);
  // Later photos wait for the first, so it is not sharing the connection
  const [firstLoaded, setFirstLoaded] = useState(false);
  const markFirstReady = useCallback(() => setFirstLoaded(true), []);
  const firstReady = firstLoaded || (scenes.length > 0 && !scenes[0].image);
  const activeRef = useRef(0);

  // Measure once, and again only when the size changes
  useEffect(() => {
    const root = rootRef.current;
    if (!root || scenes.length === 0) return undefined;
    const measure = () => {
      const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--site-header-height')) || 0;
      geometry.current = {
        top: root.getBoundingClientRect().top + window.scrollY - header,
        height: els.scenes[0]?.offsetHeight || window.innerHeight
      };
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    window.addEventListener('resize', measure, { passive: true });
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [scenes.length, els]);

  // Scroll: work out which scene is on screen and how far the next one has risen
  useEffect(() => {
    if (scenes.length === 0) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let touched = [];

    const paint = () => {
      frame = 0;
      const { top, height } = geometry.current;
      const count = scenes.length;
      const progress = Math.min(Math.max((window.scrollY - top) / height, 0), count - 1);
      const index = Math.min(Math.floor(progress), count - 1);
      const f = progress - index; // 0 → 1 as the next scene covers this one

      if (fillRef.current) fillRef.current.style.transform = `scaleY(${count > 1 ? progress / (count - 1) : 1})`;

      // Show the next scene's words once it has mostly arrived
      const shown = f > 0.6 ? Math.min(index + 1, count - 1) : index;
      if (shown !== activeRef.current) { activeRef.current = shown; setActive(shown); }

      if (reduce.matches) return;

      // Reset scenes that were moving last frame but are now at rest
      const moving = [index, index + 1];
      touched.forEach((i) => {
        if (moving.includes(i)) return;
        const m = els.media[i];
        const s = els.shade[i];
        if (m) m.style.transform = '';
        if (s) s.style.opacity = '';
      });
      touched = moving;

      const out = els.media[index];
      if (out) out.style.transform = `translate3d(0, ${(f * DRIFT_OUT * height).toFixed(1)}px, 0) scale(${(1 + f * 0.05).toFixed(4)})`;
      const shade = els.shade[index];
      if (shade) shade.style.opacity = (f * SHADE).toFixed(3);

      const incoming = els.media[index + 1];
      if (incoming) incoming.style.transform = `translate3d(0, ${(-(1 - f) * DRIFT_IN * height).toFixed(1)}px, 0)`;
    };

    const onScroll = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [scenes.length, els]);

  const goTo = useCallback((i) => {
    const { top, height } = geometry.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: top + i * height + 1, behavior: reduce ? 'auto' : 'smooth' });
  }, []);
  const goNext = useCallback(() => goTo(1), [goTo]);

  const seo = (
    <SEOHead
      title="Visit Taxila – The Pilgrim's Walk | Gandhara Arts"
      description="Walk through Taxila's heritage sites one by one: Sirkap, Dharmarajika, Jaulian and more. Plan a guided visit with Gandhara Arts."
      url={window.location.href}
    />
  );

  if (isPending || isError || scenes.length === 0) {
    return (
      <div className="pw">
        {seo}
        <h1 className="pw-sr">Visit Taxila</h1>
        <div className={`pw-scene pw-placeholder ${isPending ? 'is-loading' : ''}`}>
          {!isPending && (
            <div className="pw-state">
              <p>{isError ? 'The places could not be loaded.' : 'Places will appear here soon.'}</p>
              {isError && <button type="button" className="pw-link" onClick={() => refetch()}>Try again</button>}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="pw" ref={rootRef}>
      {seo}
      <h1 className="pw-sr">Visit Taxila: the heritage sites of the Gandhara valley</h1>

      {scenes.length > 1 && (
        <div className="pw-rail-track">
          <nav className="pw-rail" aria-label="Places on the walk">
            <div className="pw-rail-dots">
            <span className="pw-rail-line" aria-hidden="true"><span ref={fillRef} className="pw-rail-fill" /></span>
            <ol>
              {scenes.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`pw-dot ${i === active ? 'is-active' : ''} ${i < active ? 'is-past' : ''}`}
                    aria-label={s.title}
                    aria-current={i === active ? 'step' : undefined}
                    onClick={() => goTo(i)}
                  >
                    <span className="pw-dot-label" aria-hidden="true">{s.title}</span>
                  </button>
                </li>
              ))}
            </ol>
            </div>
          </nav>
        </div>
      )}

      {scenes.map((scene, i) => (
        <Scene
          key={scene.id}
          scene={scene}
          index={i}
          active={i === active}
          near={Math.abs(i - active) <= 1}
          load={i === 0 || ((firstReady || active > 0) && i <= active + 2)}
          onReady={i === 0 ? markFirstReady : undefined}
          onNext={scenes.length > 1 ? goNext : null}
          els={els}
        />
      ))}
    </div>
  );
};

export default PilgrimsWalk;
