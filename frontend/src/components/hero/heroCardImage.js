import { getMediaUrl } from '../../utils/imageHelper';

/** Design size handed to the team: every card is shown at this ratio. */
export const CARD_WIDTH = 1000;
export const CARD_HEIGHT = 1600;

/** The /uploads middleware shrinks images to 600px unless told otherwise. */
export const heroCardImage = (url) => `${getMediaUrl(url)}?size=original`;

/** A card's colour (its hover border) is a theme token, so Theme Settings applies. */
export const heroCardBackground = (token) => `var(--color-${token})`;
