// Keep predictable business logic independent from browsers and storage.
export const MAX_QUANTITY = 99;
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function money(cents) {
  return currency.format(cents / 100);
}

// Normalize keyboard-width variants and common typographic hyphens on both
// sides, without changing displayed product names or stripping script marks.
const searchableText = value => value.normalize('NFKC').toLowerCase().replace(/\p{Pd}/gu, ' ');

export function filterCatalog(products, { query = '', category = 'all', sort = 'featured', under25 = false } = {}) {
  const terms = searchableText(query).trim().split(/\s+/).filter(Boolean);
  if (query.trim() && !terms.length) return [];
  const results = products.filter(product => {
    const searchable = searchableText([product.name, product.category, product.detail].join(' '));
    return (category === 'all' || product.category === category)
      && (!under25 || product.price < 2500)
      && terms.every(term => searchable.includes(term));
  });
  const comparators = {
    'price-low': (a, b) => a.price - b.price,
    'price-high': (a, b) => b.price - a.price,
    rating: (a, b) => b.rating - a.rating,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  const compare = Object.hasOwn(comparators, sort) ? comparators[sort] : null;
  return compare ? results.sort(compare) : results;
}

export function normalizeCart(value, products) {
  const validIds = new Set(products.map(product => product.id));
  const result = new Map();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [id, quantity] of Object.entries(value)) {
    if (validIds.has(id) && Number.isSafeInteger(quantity) && quantity > 0) {
      result.set(id, Math.min(quantity, MAX_QUANTITY));
    }
  }
  return result;
}

export function setQuantity(cart, id, quantity) {
  if (!Number.isSafeInteger(quantity)) return false;
  if (quantity <= 0) cart.delete(id);
  else cart.set(id, Math.min(quantity, MAX_QUANTITY));
  return true;
}

export function summarizeCart(cart, products) {
  const items = products.filter(product => cart.has(product.id)).map(product => {
    const quantity = cart.get(product.id);
    return { product, quantity, total: product.price * quantity };
  });
  return {
    items,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: items.reduce((sum, item) => sum + item.total, 0),
  };
}
