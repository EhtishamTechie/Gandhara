import { getMediaUrl } from '../../utils/imageHelper';

/** Design size handed to the team: every card is shown at this ratio. */
export const CARD_WIDTH = 1000;
export const CARD_HEIGHT = 1600;

/**
 * Rendered width of a card. vite.config.js (early-data plugin) preloads the
 * first cards with the same value, so the browser picks the same file:
 * change both together.
 */
export const CARD_SIZES = '(max-width: 767px) 46vw, (max-width: 1023px) 29vw, 24rem';

/** The /uploads middleware shrinks images to 600px unless told otherwise. */
export const heroCardImage = (url) => `${getMediaUrl(url)}?size=original`;

/** A card's colour (its hover border) is a theme token, so Theme Settings applies. */
export const heroCardBackground = (token) => `var(--color-${token})`;
