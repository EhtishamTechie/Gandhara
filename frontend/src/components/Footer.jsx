// src/components/Footer.jsx
//
// A clean, centred footer in the spirit of large marketplaces:
//   Back to top  ·  main pages  ·  categories  ·  contact + social  ·  ©
// Every page link from the previous footer is kept; colours come from
// the theme tokens.

import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FaFacebookF, FaInstagram, FaPinterestP, FaWhatsapp, FaYoutube } from 'react-icons/fa';
import { useCategoryTree } from '../hooks/useApi';
import { categoryLabel } from './navbar/navLinks';
import './Footer.css';

const CONTACT = {
  email: 'info@gandharataxila.com',
  phone: '+92 300 556 7507',
  phoneTel: '+923005567507',
  whatsapp: '923005567507',
  address: 'Heritage Gallery, Taxila, Punjab, Pakistan'
};

const SOCIAL_LINKS = [
  { name: 'Facebook', href: 'https://facebook.com/yourgandharaarts', icon: <FaFacebookF aria-hidden="true" /> },
  { name: 'Instagram', href: 'https://instagram.com/yourgandharaarts', icon: <FaInstagram aria-hidden="true" /> },
  { name: 'Pinterest', href: 'https://pinterest.com/yourgandharaarts', icon: <FaPinterestP aria-hidden="true" /> },
  { name: 'YouTube', href: 'https://youtube.com/yourgandharaarts', icon: <FaYoutube aria-hidden="true" /> },
  { name: 'WhatsApp', href: `https://wa.me/${CONTACT.whatsapp}`, icon: <FaWhatsapp aria-hidden="true" /> }
];

const PAGE_LINKS = [
  { name: 'Home', path: '/' },
  { name: 'Shop', path: '/products' },
  { name: 'Visit Taxila', path: '/visit-taxila' },
  { name: 'Our Masters', path: '/our-masters' },
  { name: 'About Gandhara Arts', path: '/about' },
  { name: 'Contact Us', path: '/contact' },
  {
    name: 'Wholesale Enquiries',
    href: `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent('Hello! I would like to inquire about wholesale pricing.')}`
  },
  { name: 'FAQs', path: '/FAQsPage' },
  { name: 'Privacy Policy', path: '/PrivacyPolicyPage' }
];

// Used if the category list cannot be loaded
const FALLBACK_CATEGORIES = [
  { name: 'Gandhara Art', slug: 'gandhara-art' },
  { name: 'Home Decor', slug: 'home-decor' },
  { name: 'Garden Decor', slug: 'garden-decor' },
  { name: 'Stone Calligraphy', slug: 'stone-calligraphy' },
  { name: 'Fountains', slug: 'fountains' },
  { name: 'Antique Jewellery', slug: 'antique-jewellery' }
];

const FooterLink = ({ link, className }) => (link.href ? (
  <a href={link.href} target="_blank" rel="noopener noreferrer" className={className}>{link.name}</a>
) : (
  <Link to={link.path} className={className}>{link.name}</Link>
));

const Footer = () => {
  const year = new Date().getFullYear();
  const { data } = useCategoryTree();
  const categories = useMemo(() => {
    const tree = (data?.tree || []).filter((c) => c?.name && c?.slug);
    return (tree.length ? tree : FALLBACK_CATEGORIES).slice(0, 8);
  }, [data]);

  const backToTop = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <footer className="ft">
      <div className="ft-top">
        <button type="button" className="ft-top-btn" onClick={backToTop}>Back to top</button>
      </div>

      <div className="ft-inner">
        <nav aria-label="Footer">
          <ul className="ft-row ft-pages">
            {PAGE_LINKS.map((link) => (
              <li key={link.name}><FooterLink link={link} className="ft-link" /></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Shop by category">
          <ul className="ft-row ft-cats">
            {categories.map((c) => (
              <li key={c.slug}><Link to={`/category/${c.slug}`} className="ft-link is-small">{categoryLabel(c.name)}</Link></li>
            ))}
          </ul>
        </nav>

        <div className="ft-row ft-contact">
          <span>{CONTACT.address}</span>
          <a href={`tel:${CONTACT.phoneTel}`} className="ft-link is-small">{CONTACT.phone}</a>
          <a href={`mailto:${CONTACT.email}`} className="ft-link is-small">{CONTACT.email}</a>
          <span className="ft-social">
            {SOCIAL_LINKS.map(({ name, href, icon }) => (
              <a key={name} href={href} target="_blank" rel="noopener noreferrer" aria-label={name} title={name}>
                {icon}
              </a>
            ))}
          </span>
        </div>

        <p className="ft-copy">© 2015–{year} Gandhara Arts &amp; Taxila Stone Crafts. All rights reserved.</p>
      </div>
    </footer>
  );
};

export default Footer;
