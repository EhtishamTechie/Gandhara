import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, Globe2, Menu } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import { useQueryClient } from '@tanstack/react-query';
import { prefetchVisitTaxila } from './pilgrims-walk/walkQuery';
import CategoryMegaMenu from './navbar/CategoryMegaMenu';
import SmartSearch from './navbar/SmartSearch';
import useCategoryMenu from './navbar/useCategoryMenu';
import { DELIVERY_INFO_PATH, NAV_LINKS, ORDER_URL, isLinkActive } from './navbar/navLinks';
import './navbar/Navbar.css';

/**
 * Two-row marketplace navbar, on every screen size.
 *
 *   Row 1: logo | delivery | smart search | WhatsApp ordering
 *   Row 2: Browse All (category menu) + site links, which scroll sideways
 *          on phones
 *
 * Row heights live in Navbar.css, which also publishes --site-header-height
 * for sticky page sections.
 */
const Navbar = () => {
  const { pathname, search } = useLocation();
  const [isScrolled, setIsScrolled] = useState(false);
  const menu = useCategoryMenu();
  const closeMenu = menu.close;
  const queryClient = useQueryClient();
  // Pointing at (or touching) Visit Taxila loads its code and places ahead of the click
  const warmVisitTaxila = useMemo(() => {
    const warm = () => prefetchVisitTaxila(queryClient);
    return { onPointerEnter: warm, onFocus: warm, onTouchStart: warm };
  }, [queryClient]);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => closeMenu(), [pathname, search, closeMenu]);

  return (
    <header className={`gnav ${isScrolled ? 'is-raised' : ''}`}>
      <div className="gnav-row gnav-row-primary">
        <Link to="/" className="gnav-logo" aria-label="Gandhara Arts, Taxila Stone Crafts: home">
          <img src="/GandharaImages/Gandharalogo.webp" alt="" width={50} height={50} />
          <span className="gnav-logo-text">
            <span className="gnav-logo-name">Gandhara Arts</span>
            <span className="gnav-logo-tag">Taxila Stone Crafts</span>
          </span>
        </Link>

        <Link to={DELIVERY_INFO_PATH} className="gnav-delivery">
          <Globe2 aria-hidden="true" />
          <span>
            <span className="gnav-delivery-label">Deliverance</span>
            <span className="gnav-delivery-place">All Over The World</span>
          </span>
        </Link>

        <SmartSearch
          onFocus={closeMenu}
          allTrigger={
            <button type="button" className="gnav-search-all" aria-label="All categories" {...menu.triggerProps}>
              All <ChevronDown aria-hidden="true" />
            </button>
          }
        />

        <a
          href={ORDER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="gnav-whatsapp"
          aria-label="Order on WhatsApp"
        >
          <FaWhatsapp aria-hidden="true" />
          <span className="gnav-whatsapp-full">Order on WhatsApp</span>
          <span className="gnav-whatsapp-short">Order</span>
        </a>
      </div>

      <div className="gnav-row-secondary">
        <nav className="gnav-row gnav-links" aria-label="Primary">
          <button type="button" className="gnav-all" aria-label="Browse All categories" {...menu.triggerProps}>
            <Menu aria-hidden="true" /> Browse All <ChevronDown className="gnav-all-chevron" aria-hidden="true" />
          </button>
          <div className="gnav-links-scroll">
            {NAV_LINKS.map((link) => link.href ? (
              <a key={link.name} href={link.href} target="_blank" rel="noopener noreferrer" className="gnav-link">
                <span>{link.name}</span>
              </a>
            ) : (
              <Link
                key={link.name}
                to={link.path}
                {...(link.path === '/visit-taxila' && warmVisitTaxila)}
                className={`gnav-link ${isLinkActive(link, pathname) ? 'is-active' : ''}`}
                aria-current={pathname === link.path ? 'page' : undefined}
              >
                <span>{link.name}</span>
              </Link>
            ))}
          </div>
        </nav>
      </div>

      {menu.isOpen && <CategoryMegaMenu panelProps={menu.panelProps} onNavigate={closeMenu} />}
    </header>
  );
};

export default Navbar;
