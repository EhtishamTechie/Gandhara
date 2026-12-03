import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowLeft, Clock, MapPin, Ticket } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import SEOHead from '../SEOHead';
import { getImageUrl } from '../../utils/imageHelper';
import { ImageLoader } from '../../utils/imageLoader';
import { buildWhatsAppUrl } from '../../utils/whatsappHelper';
import './PlaceDetail.css';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const SITE = 'https://gandhara-arts-and-taxila-stone-crafts.com';
const NAME_SPLIT = /\s+[-–—:|]\s+|:\s+/;

/** The photo in its frame: AVIF sized to the screen, the original as fallback. */
const FramedPhoto = ({ place }) => {
  const original = place.image ? getImageUrl(place.image) : '';
  const sources = useMemo(() => {
    if (!original) return [];
    const large = ImageLoader.getOptimizedUrl(original, 'large', 'avif');
    const medium = ImageLoader.getOptimizedUrl(original, 'medium', 'avif');
    return [...new Set([large, original])].map((src, i) => ({
      src,
      srcSet: i === 0 && medium !== large ? `${medium} 800w, ${large} 1200w` : undefined
    }));
  }, [original]);
  const [attempt, setAttempt] = useState(0);

  if (!original && place.video) {
    return <video src={getImageUrl(place.video)} muted loop autoPlay playsInline aria-label={place.imageAlt || place.name} />;
  }
  const current = sources[attempt];
  if (!current) return null;
  return (
    <img
      src={current.src}
      srcSet={current.srcSet}
      sizes="(min-width: 900px) 44vw, 92vw"
      alt={place.imageAlt || place.name}
      fetchPriority="high"
      decoding="async"
      draggable={false}
      onError={() => setAttempt((n) => Math.min(n + 1, sources.length - 1))}
    />
  );
};

/** A place already loaded by the Visit Taxila page shows instantly. */
const useCachedPlace = (id) => {
  const client = useQueryClient();
  return () => client.getQueryData(['visitPlaces', 'walk'])?.find((p) => p.slug === id || p._id === id);
};

/**
 * A Taxila place shown like a museum exhibit: the photo in a gilded frame
 * and a carved stone plaque on a spot-lit gallery wall, then the curator's
 * note and practical details. Effects are CSS only and run once.
 */
const PlaceDetail = () => {
  const { tourId } = useParams();
  const cached = useCachedPlace(tourId);
  const { data: place, isPending, isError, error, refetch } = useQuery({
    queryKey: ['visitPlace', tourId],
    queryFn: async () => (await axios.get(`${API_BASE_URL}/api/visit-places/${encodeURIComponent(tourId)}`)).data,
    initialData: cached,
    staleTime: 10 * 60 * 1000,
    retry: (count, err) => err?.response?.status !== 404 && count < 2
  });

  if (isPending) {
    return <div className="pd pd-loading" aria-busy="true"><div className="pd-wall" /></div>;
  }
  if (isError || !place) {
    const missing = error?.response?.status === 404;
    return (
      <div className="pd">
        <div className="pd-wall pd-state">
          <h1>{missing ? 'This place could not be found' : 'This place could not be loaded'}</h1>
          {missing
            ? <Link to="/visit-taxila" className="pd-plan">Visit Taxila</Link>
            : <button type="button" className="pd-plan" onClick={() => refetch()}>Try again</button>}
        </div>
      </div>
    );
  }

  const [head, ...rest] = String(place.name || '').split(NAME_SPLIT);
  const title = place.walkTitle || head || place.name;
  const line = place.tagline || place.teaser || rest.join(' · ');
  const where = place.location?.address || place.location?.district || 'Taxila';
  const facts = [
    place.visitHours && { icon: <Clock aria-hidden="true" />, label: 'Opening hours', value: place.visitHours },
    place.entryFee && { icon: <Ticket aria-hidden="true" />, label: 'Entry', value: place.entryFee },
    place.distance && { icon: <MapPin aria-hidden="true" />, label: 'Distance', value: place.distance }
  ].filter(Boolean);
  const pageUrl = `${SITE}/tour/${place.slug || place._id}`;
  const whatsapp = buildWhatsAppUrl(`Hello! I'd like to plan a visit to ${place.name}. Page: ${pageUrl}`);
  const image = place.image ? getImageUrl(place.image) : undefined;

  return (
    <div className="pd">
      <SEOHead
        title={place.seoTitle || `${title} – Visit Taxila | Gandhara Arts`}
        description={place.seoDescription || String(place.description || '').slice(0, 160)}
        keywords={place.metaKeywords || []}
        image={image}
        url={pageUrl}
        type="article"
        structuredData={{
          '@context': 'https://schema.org',
          '@type': 'TouristAttraction',
          name: place.name,
          description: place.seoDescription || place.description,
          image,
          url: pageUrl,
          address: { '@type': 'PostalAddress', addressLocality: 'Taxila', addressCountry: 'PK' }
        }}
      />
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
            { '@type': 'ListItem', position: 2, name: 'Visit Taxila', item: `${SITE}/visit-taxila` },
            { '@type': 'ListItem', position: 3, name: place.name }
          ]
        })}
      </script>

      <div className="pd-wall">
        <span className="pd-lights" aria-hidden="true">
          <span className="pd-beam" />
          <span className="pd-beam" />
        </span>
        <Link to="/visit-taxila" className="pd-back"><ArrowLeft aria-hidden="true" /> Visit Taxila</Link>

        <div className="pd-exhibit">
          <figure className="pd-frame">
            <div className="pd-mat"><FramedPhoto place={place} /></div>
          </figure>

          <header className="pd-plaque">
            <h1 className="pd-name">{title}</h1>
            {(place.era || where) && (
              <p className="pd-meta">
                {place.era && <span>{place.era}</span>}
                <span>{where}</span>
              </p>
            )}
            <span className="pd-rule" aria-hidden="true" />
            {line && <p className="pd-line">{line}</p>}
          </header>
        </div>

        <div className="pd-notes">
          <section className="pd-curator" aria-labelledby="pd-curator-title">
            <h2 id="pd-curator-title">Curator&apos;s Note</h2>
            <p>{place.description}</p>
          </section>

          <aside className="pd-know" aria-labelledby="pd-know-title">
            <h2 id="pd-know-title">Know Before You Go</h2>
            {facts.length > 0 ? (
              <ul>
                {facts.map(({ icon, label, value }) => (
                  <li key={label}>
                    {icon}
                    <span className="pd-sr">{label}: </span>{value}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pd-know-empty">Ask us about opening times, entry and a local guide.</p>
            )}
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="pd-plan">
              <FaWhatsapp aria-hidden="true" /> Plan a visit
            </a>
          </aside>
        </div>

        <span className="pd-floor" aria-hidden="true" />
      </div>
    </div>
  );
};

export default PlaceDetail;
