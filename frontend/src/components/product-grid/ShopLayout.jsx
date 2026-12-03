import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { SORTS } from './sortOptions';
import './ShopLayout.css';

export const SortSelect = ({ value, onChange }) => (
  <label className="sp-sort">
    <span>Sort by</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  </label>
);

/** Shown in place of the grid when loading fails or nothing matches. */
export const ShopState = ({ message, action, onAction }) => (
  <div className="sp-state">
    <p>{message}</p>
    {action && <button type="button" className="sp-retry" onClick={onAction}>{action}</button>}
  </div>
);

/**
 * The marketplace page frame: a sticky filter sidebar on desktop that
 * becomes a slide-in drawer on phones and tablets, a slim results bar,
 * and the page content (usually a ProductGrid) beside it.
 * Without `sidebar` the content uses the full width; with `drawer={false}`
 * the sidebar shows on desktop only.
 */
const ShopLayout = ({ sidebar, sidebarLabel = 'Filters', drawer = true, title, subtitle, filterCount = 0, controls, above, children }) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef(null);

  useEffect(() => {
    if (drawerOpen) drawerRef.current?.showModal();
  }, [drawerOpen]);

  const closeDrawer = () => drawerRef.current?.close();

  return (
    <div className={`sp ${sidebar ? '' : 'is-full'}`}>
      {sidebar && <aside className="sp-side" aria-label={sidebarLabel}>{sidebar}</aside>}

      <div className="sp-main">
        <header className="sp-bar">
          <div className="sp-bar-text">
            <h1 className="sp-title">{title}</h1>
            {subtitle && <div className="sp-results">{subtitle}</div>}
          </div>
          {((sidebar && drawer) || controls) && (
            <div className="sp-bar-controls">
              {sidebar && drawer && (
                <button type="button" className="sp-filter-btn" onClick={() => setDrawerOpen(true)}>
                  <SlidersHorizontal aria-hidden="true" /> {sidebarLabel}
                  {filterCount > 0 && <span className="sp-filter-count">{filterCount}</span>}
                </button>
              )}
              {controls}
            </div>
          )}
        </header>
        {above}
        {children}
      </div>

      {sidebar && drawer && drawerOpen && (
        <dialog
          ref={drawerRef}
          className="sp-drawer"
          aria-label={sidebarLabel}
          onClose={() => setDrawerOpen(false)}
          onClick={(e) => {
            if (e.target === drawerRef.current) closeDrawer();
            // Following a link inside the drawer closes it
            else if (e.target.closest('a')) closeDrawer();
          }}
        >
          <div className="sp-drawer-head">
            <h2>{sidebarLabel}</h2>
            <button type="button" className="sp-drawer-close" aria-label={`Close ${sidebarLabel.toLowerCase()}`} onClick={closeDrawer}>
              <X aria-hidden="true" />
            </button>
          </div>
          <div className="sp-drawer-body">{sidebar}</div>
          <div className="sp-drawer-foot">
            <button type="button" className="sp-apply" onClick={closeDrawer}>Show results</button>
          </div>
        </dialog>
      )}
    </div>
  );
};

export default ShopLayout;
