/** Sort choices shared by the shop and category pages (keys match the API). */
export const SORTS = [
  ['newest', 'Newest arrivals'],
  ['rating', 'Top rated'],
  ['price-asc', 'Price: low to high'],
  ['price-desc', 'Price: high to low']
];

/** Reads a sort key from the URL, falling back to newest. */
export const readSort = (value) => (SORTS.some(([k]) => k === value) ? value : 'newest');
