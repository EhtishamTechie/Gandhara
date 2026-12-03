import { buildWhatsAppUrl } from '../../utils/whatsappHelper';

export const ORDER_URL = buildWhatsAppUrl(
  "Hello! I'd like to place an order with Gandhara Arts and Taxila Stone Crafts. Could you help me?"
);

const WHOLESALE_URL = buildWhatsAppUrl(
  "Hello! I'm interested in wholesale dealership opportunities with Gandhara Arts and Taxila Stone Crafts."
);

/** Shipping terms that back the "Worldwide Delivery" claim live on the FAQ page. */
export const DELIVERY_INFO_PATH = '/FAQsPage';

/** `alsoActive`: path prefixes that belong to the same section. */
export const NAV_LINKS = [
  { name: 'Shop', path: '/products', alsoActive: ['/category/', '/product/'] },
  { name: 'Visit Taxila', path: '/visit-taxila', alsoActive: ['/tour/'] },
  { name: 'Wholesale Enquiries', href: WHOLESALE_URL },
  { name: 'Contact Us', path: '/contact' },
  { name: 'About Gandhara Arts', path: '/about' }
];

export const isLinkActive = (link, pathname) =>
  Boolean(link.path) &&
  (pathname === link.path || (link.alsoActive || []).some((prefix) => pathname.startsWith(prefix)));

/** "featuredProducts" -> "Featured Products" (mirrors the search API). */
export const categoryLabel = (name) =>
  String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
