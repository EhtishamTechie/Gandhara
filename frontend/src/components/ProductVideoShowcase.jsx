import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { useSiteMediaSlot } from '../hooks/useApi';
import useNearViewport from '../hooks/useNearViewport';
import { getMediaUrl } from '../utils/imageHelper';
import './ProductVideoShowcase.css';

// Used only while the admin-managed slot is empty or loading.
const FALLBACK_VIDEOS = [
  { id: '1', title: 'Gandhara Heritage Collection', src: '/ProductVideos/Gandhara Video 2.mp4' },
  { id: '2', title: 'Stone Art Craftsmanship', src: '/ProductVideos/Stone Art Video.mp4' },
  { id: '3', title: 'Stone Fountains Collection', src: '/ProductVideos/Stone Fountains Videos.mp4' },
  { id: '4', title: 'Featured Product Showcase', src: '/ProductVideos/Video 1.mp4' }
];

const blockMenu = (e) => e.preventDefault();

const PLAQUE_LINE = 'Where Gandhara’s chisel never stopped: Pakistan’s living heritage, reborn in stone.';
const MOTTO_BIG = ['Not souvenirs.', 'Heirlooms,'];
const MOTTO_SMALL = 'cut from Pakistan’s mountains and shaped by Taxila’s hands.';

/** A rough stone slab with the line carved into it, word by word. */
const Plaque = () => (
  <div className="video-wall-plaque">
    <p className="video-wall-plaque-stone">
      {PLAQUE_LINE.split(' ').map((word, i) => (
        <span key={i} className="video-wall-plaque-word" style={{ '--word': i }}>{word} </span>
      ))}
    </p>
  </div>
);

const mottoLines = (
  <>
    {MOTTO_BIG.map((line) => <span key={line} className="video-wall-motto-big">{line}</span>)}
    <span className="video-wall-motto-small">{MOTTO_SMALL}</span>
  </>
);

/**
 * Edge-to-edge video wall: 4 across on tablets and desktops, 2×2 on phones.
 * Videos play silently while on screen; clicking one opens it fullscreen
 * with sound. A carved stone plaque sits just above it, and a motto across
 * the top of the videos shows them playing through its letters. Videos come from Site Media →
 * "Home Product Video Showcase".
 */
const ProductVideoShowcase = () => {
  const { data: slot } = useSiteMediaSlot('home.productvideos');
  const [openVideo, setOpenVideo] = useState(null);
  const [isCarved, setIsCarved] = useState(false);
  const sectionRef = useRef(null);
  const tileRefs = useRef([]);
  const dialogRef = useRef(null);
  // No video data until the wall is close to the screen
  const near = useNearViewport(sectionRef, '600px');

  const videos = useMemo(() => {
    const items = slot?.items;
    if (!Array.isArray(items) || items.length === 0) return FALLBACK_VIDEOS;
    return items.map((item, i) => ({
      id: String(item._id || i),
      title: item.caption || 'Gandhara Arts craftsmanship',
      src: getMediaUrl(item.url),
      poster: item.poster ? getMediaUrl(item.poster) : undefined
    }));
  }, [slot]);

  // Play only while on screen; respect "reduce motion".
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return undefined;

    const observer = new IntersectionObserver(
      (entries) => entries.forEach(({ target, isIntersecting }) => {
        const video = target.querySelector('video');
        if (isIntersecting) video.play().catch(() => {});
        else video.pause();
      }),
      { threshold: 0.25 }
    );
    tileRefs.current.forEach((tile) => tile && observer.observe(tile));
    return () => observer.disconnect();
  }, [videos]);

  // Carve the plaque the first time the section scrolls into view.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setIsCarved(true);
      observer.disconnect();
    }, { threshold: 0.35 });
    observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (openVideo) dialogRef.current?.showModal();
  }, [openVideo]);

  return (
    <section
      id="craft-showcase"
      ref={sectionRef}
      className={`video-showcase ${isCarved ? 'is-carved' : ''}`}
      aria-labelledby="video-wall-title"
    >
      <div className="video-showcase-plaque-row">
        <Plaque />
      </div>

      <div className="video-wall">
        {/* Two copies with the same layout so they line up: the first is
            blended with the videos (its letters become windows onto them),
            the second draws the gold outline and the small line normally. */}
        <div className="video-wall-motto is-window">
          <h2 id="video-wall-title">{mottoLines}</h2>
        </div>
        <div className="video-wall-motto is-ink" aria-hidden="true">
          <p>{mottoLines}</p>
        </div>

        {videos.map((video, i) => (
          <button
            key={video.id}
            ref={(el) => { tileRefs.current[i] = el; }}
            type="button"
            className="video-wall-tile"
            aria-label={`Play "${video.title}" fullscreen with sound`}
            onClick={() => setOpenVideo(video)}
          >
            <video
              src={video.src}
              poster={video.poster}
              muted
              loop
              playsInline
              preload={near ? 'metadata' : 'none'}
              disablePictureInPicture
              controlsList="nodownload noremoteplayback"
              onContextMenu={blockMenu}
              aria-hidden="true"
              tabIndex={-1}
            />
            <span className="video-wall-expand" aria-hidden="true">
              <Maximize2 />
            </span>
          </button>
        ))}
      </div>

      {openVideo && (
        <dialog
          ref={dialogRef}
          className="video-wall-dialog"
          aria-label={openVideo.title}
          onClose={() => setOpenVideo(null)}
          onClick={(e) => { if (e.target === dialogRef.current) dialogRef.current.close(); }}
        >
          <button
            type="button"
            className="video-wall-close"
            aria-label="Close video"
            onClick={() => dialogRef.current.close()}
          >
            <X aria-hidden="true" />
          </button>
          <video
            key={openVideo.src}
            src={openVideo.src}
            poster={openVideo.poster}
            controls
            autoPlay
            playsInline
            disablePictureInPicture
            controlsList="nodownload noremoteplayback"
            onContextMenu={blockMenu}
          />
        </dialog>
      )}
    </section>
  );
};

export default ProductVideoShowcase;
