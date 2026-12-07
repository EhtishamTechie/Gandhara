import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useHeritageBook } from '../../hooks/useApi';
import { ImageLoader } from '../../utils/imageLoader';
import { bookImage, createFlipSound, readMuted, saveMuted } from './bookMedia';
import './HeritageBook.css';

const EMPTY_BOOK = { frontCover: null, backCover: null, pages: [] };

// Page-turn motion
const TURN_MS = 1150;            // one paper page
const COVER_MS = 1000;           // a stiff hardcover
const RIFFLE_TOTAL_MS = 1600;    // "Back to cover": all pages together
const STRIPS = 8;                // a turning page is drawn as this many strips, so it can bend
const CURL_DEG = 58;             // how far the free edge leads the spine at mid-turn
const SWIPE_PX = 40;

const easeInOutSine = (t) => (1 - Math.cos(Math.PI * t)) / 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Leaves of the book. A leaf has a front (right-hand page) and a back (the
 * left-hand page once turned): cover | inside cover, then places in pairs.
 * A blank page follows an odd number of places so the back cover always
 * lands on the right.
 */
const buildLeaves = (pages) => {
  const faces = pages.map((page, i) => ({ kind: 'place', page, number: i + 1 }));
  if (faces.length % 2) faces.push({ kind: 'blank' });
  faces.push({ kind: 'back' });
  const leaves = [{ front: { kind: 'cover' }, back: { kind: 'inside' }, rigid: true }];
  for (let i = 0; i < faces.length; i += 2) {
    leaves.push({ front: faces[i], back: faces[i + 1] || { kind: 'paper' }, rigid: faces[i].kind === 'back' });
  }
  return leaves;
};

/** Optimised 800px AVIF first for place photos, then the original. */
const photoSources = (src) => {
  const original = bookImage(src);
  return src.startsWith('/uploads/heritage-book/')
    ? [original]
    : [ImageLoader.getOptimizedUrl(original.split('?')[0], 'medium', 'avif'), original];
};

const facePhoto = (face, book) => {
  if (face.kind === 'place') return photoSources(face.page.imageSmall || face.page.image)[0];
  const cover = face.kind === 'cover' ? book.frontCover : face.kind === 'back' ? book.backCover : null;
  return cover ? bookImage(cover.imageSmall || cover.image) : null;
};

const DefaultCover = ({ back = false }) => (
  <div className="hb-default-cover">
    <div className="hb-default-frame">
      <span className="hb-default-small">Gandhara Arts</span>
      {!back && <span className="hb-default-title">Heritage<br />of Taxila</span>}
      <span className="hb-default-rule" />
      <span className="hb-default-small">{back ? 'Taxila Stone Crafts' : 'A Visitor’s Book'}</span>
    </div>
  </div>
);

const PagePhoto = ({ src, instant }) => {
  const sources = photoSources(src);
  const [attempt, setAttempt] = useState(0);
  return (
    <img
      src={sources[attempt]}
      alt=""
      width={400}
      height={300}
      decoding={instant ? 'sync' : 'async'}
      draggable={false}
      onError={() => setAttempt((n) => Math.min(n + 1, sources.length - 1))}
    />
  );
};

/** One side of a leaf. `interactive`: a static page whose links can be used. */
const Face = ({ face, side, book, interactive }) => {
  const sideClass = side === 'back' ? 'is-left' : 'is-right';
  const focus = interactive ? undefined : -1;

  if (face.kind === 'cover' || face.kind === 'back') {
    const cover = face.kind === 'cover' ? book.frontCover : book.backCover;
    return (
      <div className={`hb-face hb-cover ${face.kind === 'back' ? 'is-back-cover' : ''}`}>
        {cover ? (
          <img
            src={bookImage(cover.image)}
            srcSet={`${bookImage(cover.imageSmall)} 700w, ${bookImage(cover.image)} 1400w`}
            sizes="(max-width: 767px) 50vw, 28rem"
            alt={interactive ? (face.kind === 'cover' ? 'Front cover: Heritage of Taxila' : 'Back cover') : ''}
            width={600}
            height={800}
            decoding={interactive ? 'async' : 'sync'}
            draggable={false}
          />
        ) : (
          <DefaultCover back={face.kind === 'back'} />
        )}
      </div>
    );
  }

  if (face.kind === 'inside') {
    return (
      <div className={`hb-face hb-endpaper ${sideClass}`}>
        <div className="hb-bookplate">
          <span className="hb-bookplate-small">Ex Libris</span>
          <span className="hb-bookplate-name">Gandhara Arts</span>
          <span className="hb-bookplate-small">Heritage of Taxila</span>
        </div>
      </div>
    );
  }

  if (face.kind !== 'place') return <div className={`hb-face hb-paper ${sideClass}`} />;

  const { page, number } = face;
  const photo = <PagePhoto src={page.imageSmall || page.image} instant={!interactive} />;
  return (
    <article className={`hb-face hb-paper hb-place ${sideClass}`}>
      <p className="hb-running">Heritage of Taxila</p>
      {page.url && interactive ? (
        <Link to={page.url} className="hb-photo" tabIndex={focus} aria-label={`Open ${page.name}`}>{photo}</Link>
      ) : (
        <div className="hb-photo">{photo}</div>
      )}
      <h3 className="hb-place-name">
        {page.url && interactive ? <Link to={page.url} tabIndex={focus}>{page.name}</Link> : page.name}
      </h3>
      {page.line && <p className="hb-place-line">{page.line}</p>}
      <p className="hb-folio">{number}</p>
    </article>
  );
};

/**
 * The page being turned, cut into vertical strips nested inside each other.
 * Each strip is hinged to the one before it, so rotating them by slightly
 * different angles bends the paper from the spine to the free edge. Each
 * strip shows its slice of the front and of the back of the leaf.
 */
const TurningLeaf = ({ leaf, book, register }) => {
  let strip = null;
  for (let k = STRIPS - 1; k >= 0; k -= 1) {
    strip = (
      <div className="hb-strip" ref={(el) => register(k, 'strip', el)}>
        <div className="hb-strip-side is-front">
          <div className="hb-strip-content" style={{ '--k': k }}>
            <Face face={leaf.front} side="front" book={book} interactive={false} />
          </div>
          <div className="hb-strip-shade" ref={(el) => register(k, 'frontSolid', el)} />
          <div className="hb-strip-ramp" ref={(el) => register(k, 'frontRamp', el)} />
        </div>
        <div className="hb-strip-side is-back">
          <div className="hb-strip-content" style={{ '--k': STRIPS - 1 - k }}>
            <Face face={leaf.back} side="back" book={book} interactive={false} />
          </div>
          <div className="hb-strip-shade" ref={(el) => register(k, 'backSolid', el)} />
          <div className="hb-strip-ramp" ref={(el) => register(k, 'backRamp', el)} />
        </div>
        {strip}
      </div>
    );
  }
  return <div className="hb-turning" aria-hidden="true">{strip}</div>;
};

/**
 * Taxila places as a hardcover book: spine on the left, pages turning from
 * the right edge, from the front cover through to the back cover.
 */
const HeritageBook = () => {
  const { data, isPending } = useHeritageBook();
  // If the book cannot be loaded, show it closed with the default cover.
  const book = data || EMPTY_BOOK;
  const pages = book.pages;
  const leaves = useMemo(() => buildLeaves(pages), [pages]);
  const last = leaves.length - 1;
  const hasPages = pages.length > 0;

  const [turned, setTurned] = useState(0);     // leaves turned; 0 = closed
  const [turning, setTurning] = useState(null); // { leaf, dir, ms }: the page in motion
  const [muted, setMuted] = useState(readMuted);

  const queue = useRef([]);
  const parts = useRef({ strip: [], frontSolid: [], frontRamp: [], backSolid: [], backRamp: [] });
  const castRef = useRef(null);
  const sound = useRef(null);
  const swipe = useRef(null);
  const sectionRef = useRef(null);
  const nextRef = useRef(null);
  const toCoverRef = useRef(null);

  useEffect(() => {
    queue.current = [];
    setTurning(null);
    setTurned(0);
  }, [pages.length]);

  const register = useCallback((k, kind, el) => { parts.current[kind][k] = el; }, []);

  // ---- sound ----
  const prepareSound = () => {
    if (!sound.current) sound.current = createFlipSound();
  };
  const playFlip = () => {
    prepareSound();
    if (!muted) sound.current?.play();
  };

  // ---- one frame of a turn: p = 0 lies on the right, p = 1 on the left ----
  const drawFrame = useCallback((p, dir, rigid) => {
    const { strip, frontSolid, frontRamp, backSolid, backRamp } = parts.current;
    const theta = p * 180;
    const curl = rigid ? 0 : Math.sin(p * Math.PI) * CURL_DEG;
    // Angle of each strip edge: the free edge leads in the direction of travel.
    const angles = Array.from({ length: STRIPS + 1 }, (_, k) => (
      clamp(theta + dir * curl * (Math.min(k, STRIPS - 1) / (STRIPS - 1)) ** 1.6, 0, 180)
    ));
    // Paper facing the light is bright; turned away it darkens. Each strip
    // blends into its neighbour's shade so the curve reads as one surface.
    const frontShade = (a) => clamp(0.04 + 0.42 * (a / 90) ** 1.4, 0, 1);
    const backShade = (a) => clamp(0.04 + 0.34 * ((180 - a) / 90) ** 1.4, 0, 1);
    // Shade running from `left` to `right` across a strip, drawn with
    // opacity and transform only, so the GPU applies it without repainting
    // the page: a solid layer at the lighter value, plus a fixed 0→1 ramp
    // (flipped when it darkens to the left) for the difference.
    const shade = (solid, ramp, left, right) => {
      if (!solid || !ramp) return;
      solid.style.opacity = Math.min(left, right).toFixed(3);
      ramp.style.opacity = Math.abs(right - left).toFixed(3);
      ramp.style.transform = right >= left ? '' : 'scaleX(-1)';
    };
    for (let k = 0; k < STRIPS; k += 1) {
      const angle = angles[k];
      if (strip[k]) strip[k].style.transform = `rotateY(${-(angle - (k ? angles[k - 1] : 0))}deg)`;
      shade(frontSolid[k], frontRamp[k], frontShade(angle), frontShade(angles[k + 1]));
      // The back is seen mirrored, so its shade runs the other way.
      shade(backSolid[k], backRamp[k], backShade(angles[k + 1]), backShade(angle));
    }
    const edge = angles[STRIPS - 1];
    // Shadow the turning page casts on the page beneath it
    const cast = castRef.current;
    if (cast) {
      const reach = Math.cos((edge * Math.PI) / 180);
      const width = Math.abs(reach) * 0.5; // share of the book's width
      const left = reach >= 0 ? 0.5 : 0.5 - width;
      cast.style.opacity = (Math.sin(p * Math.PI) * 0.95).toFixed(3);
      // transform, not width/left: no layout or repaint on each frame
      cast.style.transform = `translateX(${(left * 100).toFixed(2)}%) scaleX(${width.toFixed(4)})`;
      const side = reach >= 0 ? 'right' : 'left';
      if (cast.dataset.side !== side) cast.dataset.side = side;
    }
  }, []);

  // ---- run the turn that just mounted ----
  useLayoutEffect(() => {
    if (!turning) return undefined;
    const { leaf, dir, ms } = turning;
    const rigid = leaves[leaf].rigid;
    const from = dir === 1 ? 0 : 1;
    drawFrame(from, dir, rigid);

    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = easeInOutSine(t);
      drawFrame(dir === 1 ? eased : 1 - eased, dir, rigid);
      if (t < 1) {
        frame = requestAnimationFrame(tick);
        return;
      }
      const next = queue.current.shift();
      setTurned(dir === 1 ? leaf + 1 : leaf);
      setTurning(next || null);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [turning, leaves, drawFrame]);

  // ---- navigation ----
  const busy = () => Boolean(turning) || !hasPages;

  const turn = (dir) => {
    if (busy()) return;
    const leaf = dir === 1 ? turned : turned - 1;
    if (leaf < 0 || leaf >= last || (dir === -1 && turned <= 1)) return;
    playFlip();
    if (reducedMotion()) {
      setTurned(turned + dir);
      return;
    }
    setTurning({ leaf, dir, ms: leaves[leaf].rigid ? COVER_MS : TURN_MS });
  };
  const goNext = () => turn(1);
  const goPrev = () => turn(-1);

  const backToCover = () => {
    if (busy() || turned === 0) return;
    playFlip();
    if (reducedMotion()) {
      setTurned(0);
      return;
    }
    const ms = Math.max(220, Math.round(RIFFLE_TOTAL_MS / turned));
    const steps = Array.from({ length: turned }, (_, i) => ({ leaf: turned - 1 - i, dir: -1, ms }));
    queue.current = steps.slice(1);
    setTurning(steps[0]);
  };

  // ---- preload the next two spreads' photos while idle ----
  useEffect(() => {
    if (!hasPages) return undefined;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const id = idle(() => {
      leaves.slice(turned, turned + 3).forEach((leaf) => {
        [leaf.front, leaf.back].forEach((face) => {
          const url = facePhoto(face, book);
          if (!url) return;
          const img = new Image();
          img.decoding = 'async';
          img.src = url;
          img.decode?.().catch(() => {});
        });
      });
    });
    return () => cancel(id);
  }, [turned, leaves, book, hasPages]);

  // ---- keyboard, swipe, focus ----
  const onKeyDown = (e) => {
    sectionRef.current.dataset.keyboard = '1';
    if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
  };
  const onPointerDown = (e) => {
    prepareSound();
    swipe.current = { x: e.clientX, y: e.clientY, swiped: false };
  };
  const onPointerUp = (e) => {
    const s = swipe.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
      s.swiped = true;
      if (dx < 0) goNext();
      else goPrev();
    }
  };
  const onClickCapture = (e) => {
    if (swipe.current?.swiped) {
      e.preventDefault();
      e.stopPropagation();
    }
    swipe.current = null;
  };
  const toggleMute = () => setMuted((m) => { saveMuted(!m); return !m; });

  const isClosed = turned === 0 && !turning;
  const isEnd = turned === last && hasPages && !turning;

  // A button that disappears under keyboard focus hands focus on.
  useEffect(() => {
    const lost = !document.activeElement || document.activeElement === document.body;
    const target = isEnd ? toCoverRef.current : isClosed ? nextRef.current : null;
    if (target && lost && sectionRef.current?.dataset.keyboard === '1') target.focus();
  }, [isEnd, isClosed]);

  // ---- what lies flat on each side right now ----
  // While a leaf turns, the pages either side of it lie underneath.
  const leftFace = turning
    ? (turning.leaf > 0 ? leaves[turning.leaf - 1].back : null)
    : (turned > 0 ? leaves[turned - 1].back : null);
  const rightFace = turning ? leaves[turning.leaf + 1]?.front || null : leaves[turned]?.front || null;
  // The cover shifts to the centre while the book is (or is becoming) closed.
  const showClosed = isClosed || (turning?.dir === -1 && turning.leaf === 0);

  const status = !hasPages
    ? ''
    : isClosed
      ? 'Front cover'
      : isEnd
        ? 'Back cover'
        : turned === 1
          ? `Page 1 of ${pages.length}`
          : `Pages ${2 * turned - 2} and ${Math.min(2 * turned - 1, pages.length)} of ${pages.length}`;
  const edge = (count) => `${Math.min(10, 2 + count * 0.6)}px`;

  const arrows = hasPages && (
    <>
      {(isClosed || turned > 1) && (
        <button
          type="button"
          className="hb-arrow is-left"
          aria-label={isClosed ? 'Open the book' : 'Previous page'}
          onClick={isClosed ? goNext : goPrev}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
      )}
      {!isEnd && (
        <button
          ref={nextRef}
          type="button"
          className="hb-arrow is-right"
          aria-label={isClosed ? 'Open the book' : 'Next page'}
          onClick={goNext}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      )}
    </>
  );

  return (
    <section
      ref={sectionRef}
      className="hb"
      aria-labelledby="hb-title"
      aria-roledescription="book"
      onKeyDown={onKeyDown}
      onPointerDown={() => { sectionRef.current.dataset.keyboard = '0'; }}
      onPointerEnter={prepareSound}
      onFocus={prepareSound}
    >
      <header className="hb-head">
        <p className="hb-kicker">Visit Taxila</p>
        <h2 id="hb-title" className="hb-title">The Heritage Book</h2>
      </header>

      <div className={`hb-stage ${showClosed ? 'is-closed' : ''}`}>
        <div
          className={`hb-book ${isPending ? 'is-loading' : ''}`}
          style={{ '--hb-edge-right': edge(Math.max(0, last - turned)), '--hb-edge-left': edge(turned - 1) }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onClickCapture={onClickCapture}
        >
          <div className="hb-shadow" aria-hidden="true" />
          {!isPending && (
            <>
              {rightFace && <div className="hb-edges is-right" aria-hidden="true" />}
              {leftFace && turned > 1 && <div className="hb-edges is-left" aria-hidden="true" />}

              {leftFace && (
                <div className="hb-slot is-left">
                  <Face face={leftFace} side="back" book={book} interactive={!turning} />
                </div>
              )}
              {rightFace && (
                <div className="hb-slot is-right">
                  <Face face={rightFace} side="front" book={book} interactive={!turning} />
                </div>
              )}
              {leftFace && rightFace && <div className="hb-gutter" aria-hidden="true" />}

              {turning && (
                <>
                  <div className="hb-cast" ref={castRef} aria-hidden="true" />
                  <TurningLeaf
                    key={`${turning.leaf}-${turning.dir}`}
                    leaf={leaves[turning.leaf]}
                    book={book}
                    register={register}
                  />
                </>
              )}
            </>
          )}
        </div>

        {arrows}
      </div>

      <div className="hb-foot">
        {!isPending && !hasPages && (
          <p className="hb-empty">The heritage book is being prepared. Please check back soon.</p>
        )}
        {isEnd && (
          <button ref={toCoverRef} type="button" className="hb-to-cover" onClick={backToCover}>
            <RotateCcw aria-hidden="true" /> Back to cover
          </button>
        )}
        {hasPages && (
          <button
            type="button"
            className="hb-mute"
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Turn page sound on' : 'Turn page sound off'}
            title={muted ? 'Sound off' : 'Sound on'}
          >
            {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
          </button>
        )}
      </div>

      <p className="sr-only" role="status">{status}</p>
    </section>
  );
};

export default HeritageBook;
