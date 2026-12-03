import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useCategoryTree } from '../../hooks/useApi';
import { categoryLabel } from './navLinks';

/**
 * Compact category dropdown, shared by both "All" triggers on every screen
 * size. Opens under its trigger; on phones it spans the screen in two columns.
 * Categories and subcategories come from the admin-managed tree.
 */
const CategoryMegaMenu = ({ panelProps, onNavigate }) => {
  const { data, isLoading, isError } = useCategoryTree();
  const tree = data?.tree || [];

  return (
    <div className="gnav-mega" role="region" aria-label="Shop by category" {...panelProps}>
      <div className="gnav-mega-head">
        <p className="gnav-mega-title">Shop by category</p>
        <Link to="/products" className="gnav-mega-all" onClick={onNavigate}>
          View all products <ArrowRight aria-hidden="true" />
        </Link>
      </div>

      {isLoading && <p className="gnav-mega-status">Loading categories…</p>}
      {isError && <p className="gnav-mega-status">Categories could not be loaded. Please try again shortly.</p>}

      <ul className="gnav-mega-columns">
        {tree.map((parent) => (
          <li key={parent.slug} className="gnav-mega-item">
            <Link to={`/category/${parent.slug}`} className="gnav-mega-parent" onClick={onNavigate}>
              {categoryLabel(parent.name)}
            </Link>
            {parent.children?.length > 0 && (
              <ul className="gnav-mega-children">
                {parent.children.map((child) => (
                  <li key={child._id || child.slug}>
                    <Link
                      to={`/category/${parent.slug}?sub=${child.slug}`}
                      className="gnav-mega-child"
                      onClick={onNavigate}
                    >
                      {child.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default CategoryMegaMenu;
