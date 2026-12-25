import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, categories } from '../src/catalog.js';
import { filterCatalog, MAX_QUANTITY, money, normalizeCart, setQuantity, summarizeCart } from '../src/store.js';
import { loadCart, saveCart, STORAGE_KEY } from '../src/storage.js';

test('catalog contains unique IDs and integer cent prices', () => {
  assert.equal(new Set(catalog.map(product => product.id)).size, catalog.length);
  for (const item of catalog) {
    assert.ok(item.price > 0 && Number.isSafeInteger(item.price));
    assert.ok(categories.some(category => category.id === item.category));
    assert.ok(item.rating >= 0 && item.rating <= 5);
  }
});

test('search matches words regardless of case, including product details', () => {
  assert.deepEqual(filterCatalog(catalog, { query: 'RECHARGEABLE game' }).map(p => p.id), ['controller']);
  assert.equal(filterCatalog(catalog, { query: 'does not exist' }).length, 0);
});

test('filters combine categories and under-$25 threshold', () => {
  assert.deepEqual(filterCatalog(catalog, { category: 'kitchen', under25: true }).map(p => p.id), ['kettle', 'mixing-bowl']);
});

test('sort is stable and does not mutate inventory', () => {
  const first = catalog[0].id;
  const ascending = filterCatalog(catalog, { sort: 'price-low' }).map(p => p.price);
  assert.deepEqual(ascending, [...ascending].sort((a, b) => a - b));
  const descending = filterCatalog(catalog, { sort: 'rating' }).map(p => p.rating);
  assert.deepEqual(descending, [...descending].sort((a, b) => b - a));
  assert.equal(catalog[0].id, first);
});

test('invalid sort falls back to featured order', () => {
  assert.deepEqual(filterCatalog(catalog, { sort: 'toString' }), catalog);
});

test('cart restores only validated inventory IDs and quantities', () => {
  const parsed = normalizeCart({ controller: 400, kettle: -1, mouse: 1.1, car: '5', bogus: 1, teddy: 2 }, catalog);
  assert.deepEqual([...parsed], [['controller', MAX_QUANTITY], ['teddy', 2]]);
  for (const value of [null, 'controller', [], 0]) assert.equal(normalizeCart(value, catalog).size, 0);
});

test('quantity change respects upper bound and removes zero entries', () => {
  const cart = new Map();
  assert.equal(setQuantity(cart, 'mouse', NaN), false);
  assert.equal(setQuantity(cart, 'mouse', 120), true);
  assert.equal(cart.get('mouse'), MAX_QUANTITY);
  setQuantity(cart, 'mouse', 0);
  assert.equal(cart.has('mouse'), false);
});

test('cart total uses exact integer amounts', () => {
  const summary = summarizeCart(new Map([['controller', 2], ['puzzle', 3]]), catalog);
  assert.equal(summary.count, 5);
  assert.equal(summary.subtotal, 11895);
  assert.equal(money(summary.subtotal), '$118.95');
  assert.equal(summarizeCart(new Map(), catalog).subtotal, 0);
});

test('storage round trip restores a cart', () => {
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  assert.equal(saveCart(storage, new Map([['car', 3]])), true);
  assert.deepEqual([...loadCart(storage, catalog)], [['car', 3]]);
  assert.equal(memory.has(STORAGE_KEY), true);
});

test('storage failures and malformed data never stop the storefront', () => {
  const broken = { getItem() { throw Error('unavailable'); }, setItem() { throw Error('unavailable'); } };
  assert.equal(loadCart(broken, catalog).size, 0);
  assert.equal(saveCart(broken, new Map()), false);
  assert.equal(loadCart({ getItem: () => '{oops' }, catalog).size, 0);
  assert.equal(loadCart(undefined, catalog).size, 0);
});
