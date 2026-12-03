import { FaWhatsapp } from 'react-icons/fa';
import { buildWhatsAppUrl } from '../../utils/whatsappHelper';
import './CarvedStoneCta.css';

const CARVED = ['Gandhara Art And', 'Taxila Stone Crafts'];
const ORDER_URL = buildWhatsAppUrl(
  "Hello! I'd like to commission an heirloom piece from Gandhara Arts and Taxila Stone Crafts."
);

// A hand-broken slab outline (viewBox 1200 × 620)
const SLAB = 'M58 92 L120 54 L260 62 L330 44 L470 58 L560 40 L700 56 L790 42 L930 60 L1030 48 L1132 76 L1158 150 L1148 250 L1162 340 L1150 440 L1160 520 L1118 572 L990 562 L900 580 L760 566 L640 584 L520 568 L400 582 L280 564 L170 578 L84 556 L46 470 L58 380 L42 280 L56 190 Z';

/**
 * Closing call to action: the brand name carved into a stone slab, with an
 * invitation to commission a piece. The stone and the carving are drawn by
 * static SVG filters (relief lighting, groove shadows, grain), so nothing
 * animates and the browser renders it once.
 */
const CarvedStoneCta = () => (
  <section className="fc" aria-labelledby="fc-title">
    <div className="fc-slab">
      <svg className="fc-svg" viewBox="0 0 1200 620" role="img" aria-labelledby="fc-title">
        <title id="fc-title">{CARVED.join(' ')}</title>
        <defs>
          {/* Stone: lit relief from fractal noise, bevelled edges, fine grain, cast shadow */}
          <filter id="fc-stone" x="-6%" y="-6%" width="112%" height="120%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.009 0.014" numOctaves="5" seed="7" result="noise" />
            <feGaussianBlur in="SourceAlpha" stdDeviation="10" result="edge" />
            <feComposite in="noise" in2="edge" operator="arithmetic" k2="0.55" k3="0.45" result="height" />
            <feDiffuseLighting in="height" surfaceScale="9" diffuseConstant="1.15" lightingColor="#f1e5d0" result="lit">
              <feDistantLight azimuth="225" elevation="42" />
            </feDiffuseLighting>
            <feBlend in="SourceGraphic" in2="lit" mode="multiply" result="shaded" />
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" result="fine" />
            <feColorMatrix in="fine" type="matrix" values="0 0 0 0 0.18  0 0 0 0 0.14  0 0 0 0 0.1  0 0 0 -1.4 0.75" result="speckle" />
            <feComposite in="speckle" in2="shaded" operator="over" result="grained" />
            <feComposite in="grained" in2="SourceAlpha" operator="in" result="slab" />
            <feGaussianBlur in="SourceAlpha" stdDeviation="16" result="sb" />
            <feOffset in="sb" dy="20" result="so" />
            <feFlood floodColor="#000" floodOpacity="0.7" />
            <feComposite in2="so" operator="in" result="shadow" />
            <feMerge>
              <feMergeNode in="shadow" />
              <feMergeNode in="slab" />
            </feMerge>
          </filter>

          {/* Carving: textured groove, shadowed upper walls, lit lower walls, bright rim lip */}
          <filter id="fc-carve" x="-4%" y="-20%" width="108%" height="140%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="4" seed="4" result="tn" />
            <feDiffuseLighting in="tn" surfaceScale="2.2" lightingColor="#efe2cc" result="tl">
              <feDistantLight azimuth="225" elevation="50" />
            </feDiffuseLighting>
            <feBlend in="SourceGraphic" in2="tl" mode="multiply" result="tf" />
            <feComposite in="tf" in2="SourceAlpha" operator="in" result="groove" />

            <feOffset in="SourceAlpha" dx="4.5" dy="5.5" result="o1" />
            <feGaussianBlur in="o1" stdDeviation="1.8" result="b1" />
            <feComposite in="SourceAlpha" in2="b1" operator="out" result="wallA" />
            <feFlood floodColor="#120b05" floodOpacity="0.92" />
            <feComposite in2="wallA" operator="in" result="wallShadow" />

            <feOffset in="SourceAlpha" dx="-2.5" dy="-3" result="o2" />
            <feGaussianBlur in="o2" stdDeviation="1.2" result="b2" />
            <feComposite in="SourceAlpha" in2="b2" operator="out" result="wallB" />
            <feFlood floodColor="#fff1d8" floodOpacity="0.32" />
            <feComposite in2="wallB" operator="in" result="wallLight" />

            <feOffset in="SourceAlpha" dx="1.6" dy="2.2" result="o3" />
            <feGaussianBlur in="o3" stdDeviation="0.7" result="b3" />
            <feComposite in="b3" in2="SourceAlpha" operator="out" result="lipA" />
            <feFlood floodColor="#fff4e0" floodOpacity="0.38" />
            <feComposite in2="lipA" operator="in" result="lip" />

            <feOffset in="SourceAlpha" dx="-1.4" dy="-1.6" result="o4" />
            <feGaussianBlur in="o4" stdDeviation="0.8" result="b4" />
            <feComposite in="b4" in2="SourceAlpha" operator="out" result="rimA" />
            <feFlood floodColor="#1d140b" floodOpacity="0.35" />
            <feComposite in2="rimA" operator="in" result="rim" />

            <feMerge>
              <feMergeNode in="rim" />
              <feMergeNode in="lip" />
              <feMergeNode in="groove" />
              <feMergeNode in="wallShadow" />
              <feMergeNode in="wallLight" />
            </feMerge>
          </filter>
        </defs>

        <path d={SLAB} fill="#958671" filter="url(#fc-stone)" />
        <g filter="url(#fc-carve)" fill="#4f4438" className="fc-letters">
          <text x="600" y="218" textAnchor="middle">{CARVED[0]}</text>
          <text x="600" y="338" textAnchor="middle">{CARVED[1]}</text>
        </g>
      </svg>

      <div className="fc-message">
        <p className="fc-line">
          Stone remembers what time forgets.
          <br />
          Let it remember you.
        </p>
        <a className="fc-button" href={ORDER_URL} target="_blank" rel="noopener noreferrer">
          <FaWhatsapp aria-hidden="true" /> Commission your heirloom
        </a>
      </div>
    </div>
  </section>
);

export default CarvedStoneCta;
