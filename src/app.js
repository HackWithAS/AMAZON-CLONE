import { catalog, categories } from './catalog.js';
import { filterCatalog, MAX_QUANTITY, money, setQuantity, summarizeCart } from './store.js';
import { readStoredCart, saveCart, STORAGE_KEY } from './storage.js';
import { renderProducts, renderCart, updateProductQuantities } from './view.js';

const $ = selector => document.querySelector(selector);
const filters = { category: 'all', query: '', sort: 'featured', under25: false };
// Storage access can change while a browser tab is suspended or restricted.
// Look it up for each operation rather than caching an inaccessible handle.
function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}
const initialCart = readStoredCart(browserStorage(), catalog);
let cart = initialCart ?? new Map();
// Keep the exact quantities this tab edited while persistence is unavailable.
// A later successful write merges those changes with the latest stored cart.
const pendingChanges = new Map();
let pendingClear = false;
const search = $('#search-input');
const category = $('#search-category');
const sort = $('#sort');
const under25 = $('#under-25');
const cartDialog = $('#cart-dialog');
const cartButton = $('#open-cart');
// A denied read is not proof that the saved cart is empty. Distinguish an
// uncertain read from pending edits that have not been persisted yet.
let storageWarningMode = '';
function updateClearControl() {
  const button = $('#clear-cart');
  const disabled = cart.size === 0 && !storageWarningMode;
  if (disabled && cartDialog.open && document.activeElement === button) $('#close-cart').focus();
  button.disabled = disabled;
}
function showStorageWarning(mode = '') {
  storageWarningMode = mode;
  const message = mode === 'pending'
    ? 'Cart not saved. Retry saving when browser storage works; closing this tab may lose changes.'
    : 'Saved cart is unavailable. Items shown may be incomplete or out of date.';
  for (const [id, retryId] of [['#cart-storage-warning', '#retry-cart-save'],
    ['#cart-modal-storage-warning', '#retry-modal-cart-save']]) {
    const warning = $(id), retry = $(retryId);
    if (mode) warning.textContent = message;
    warning.hidden = !mode;
    // Move keyboard focus before hiding the focused recovery control.
    if (!mode && document.activeElement === retry) {
      (cartDialog.open ? $('#close-cart') : cartButton).focus();
    }
    retry.textContent = mode === 'pending' ? 'Retry saving cart' : 'Reload saved cart';
    retry.hidden = !mode;
  }
  updateClearControl();
}
showStorageWarning(initialCart === null ? 'unavailable' : '');

// The modal makes the rest of the page inert, including its live region.
const announce = message => {
  $(cartDialog.open ? '#cart-announcement' : '#announcement').textContent = message;
};

function refreshCatalog() {
  const products = filterCatalog(catalog, filters);
  const grid = $('#product-grid');
  const active = document.activeElement;
  // Restored form controls can trigger a rebuild without a deliberate
  // click. A focused product button must not disappear under the keyboard.
  const focusedProduct = active?.dataset?.action === 'add' && grid.contains(active)
    ? active.dataset.id : null;
  renderProducts(grid, products, cart);
  if (focusedProduct) {
    const equivalent = [...grid.querySelectorAll('button[data-action="add"]')]
      .find(button => button.dataset.id === focusedProduct);
    if (equivalent) equivalent.focus({ preventScroll: true });
    else $('#catalog-heading').focus();
  }
  $('#result-count').textContent = `${products.length} ${products.length === 1 ? 'item' : 'items'}`;
  $('#empty-results').hidden = products.length !== 0;
  for (const tab of document.querySelectorAll('[data-category]')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.category === filters.category));
  }
}

// Browsers can restore native form controls without dispatching input/change.
function readCatalogControls() {
  const selectedCategory = category.value;
  const selectedSort = sort.value;
  return {
    category: categories.some(item => item.id === selectedCategory) ? selectedCategory : 'all',
    query: typeof search.value === 'string' ? search.value : '',
    sort: ['price-low', 'price-high', 'rating', 'name'].includes(selectedSort) ? selectedSort : 'featured',
    under25: under25.checked === true,
  };
}

function syncCatalogControls() {
  const restored = readCatalogControls();
  if (Object.keys(restored).every(key => restored[key] === filters[key])) return;
  Object.assign(filters, restored);
  refreshCatalog();
}

function selectCategory(id) {
  filters.category = id;
  category.value = id;
  refreshCatalog();
}

// Explicit navigation should move both the viewport and the keyboard/AT cursor.
function goToCatalog() {
  const heading = $('#catalog-heading');
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start' });
}

function resetFilters() {
  filters.query = search.value = '';
  filters.sort = sort.value = 'featured';
  filters.under25 = under25.checked = false;
  selectCategory('all');
}

function refreshCart() {
  const summary = summarizeCart(cart, catalog);
  $('#cart-count').textContent = String(summary.count);
  cartButton.setAttribute('aria-label', `Open cart, ${summary.count} items`);
  renderCart($('#cart-items'), summary);
  updateProductQuantities(cart);
  $('#cart-empty').hidden = summary.count > 0;
  $('#subtotal').textContent = money(summary.subtotal);
  updateClearControl();
  return summary;
}

function syncStoredCart(mergePending = false) {
  if (pendingClear || (pendingChanges.size && !mergePending)) return;
  const latest = readStoredCart(browserStorage(), catalog);
  if (latest === null) {
    showStorageWarning(pendingChanges.size ? 'pending' : 'unavailable');
    return;
  }
  // A successful read restores certainty even if quantities did not change.
  // It does not save pending edits or justify hiding that separate warning.
  // Before a deliberate edit, calculate from the latest untouched quantities
  // while retaining the quantities/removals this tab could not save yet.
  // Passive tab-resume/storage events still preserve the local session view.
  if (mergePending) {
    for (const [id, quantity] of pendingChanges) setQuantity(latest, id, quantity);
  }
  const unchanged = cart.size === latest.size && [...cart].every(([id, quantity]) => latest.get(id) === quantity);
  if (!unchanged) cart = latest;
  showStorageWarning(pendingChanges.size ? 'pending' : '');
  if (!unchanged) refreshCart();
}

function persistCart() {
  const storage = browserStorage();
  const latest = readStoredCart(storage, catalog);
  let saved = false;
  // A failed or corrupt read must not authorize replacing unknown items.
  // An explicit confirmed clear is the only exception.
  if (latest !== null || pendingClear) {
    const merged = pendingClear ? new Map() : latest;
    for (const [id, quantity] of pendingChanges) setQuantity(merged, id, quantity);
    saved = saveCart(storage, merged);
    if (saved) {
      cart = merged;
      pendingChanges.clear();
      pendingClear = false;
    }
  }
  // The live region is only spoken; also keep the unsaved state visible.
  showStorageWarning(saved ? '' : 'pending');
  return saved;
}

function changeQuantity(id, quantity) {
  const product = catalog.find(item => item.id === id);
  if (!product) return;
  if (quantity > MAX_QUANTITY) {
    announce(`Maximum quantity for ${product.name} is ${MAX_QUANTITY}.`);
    return;
  }
  if (!setQuantity(cart, id, quantity)) return;
  pendingChanges.set(id, cart.get(id) ?? 0);
  const saved = persistCart();
  refreshCart();
  announce(`${product.name}: ${cart.get(id) ?? 0} in cart.${saved ? '' : ' Cart storage is unavailable; changes last for this session.'}`);
}

$('#search-form').addEventListener('submit', event => {
  event.preventDefault();
  filters.query = search.value;
  selectCategory(category.value);
  goToCatalog();
});
search.addEventListener('input', () => {
  filters.query = search.value;
  refreshCatalog();
});
category.addEventListener('change', () => selectCategory(category.value));
sort.addEventListener('change', () => { filters.sort = sort.value; refreshCatalog(); });
under25.addEventListener('change', () => { filters.under25 = under25.checked; refreshCatalog(); });
$('#reset-filters').addEventListener('click', resetFilters);
$('#empty-reset').addEventListener('click', () => {
  resetFilters();
  // Reset hides the empty state (and its focused button).
  goToCatalog();
});

document.addEventListener('click', event => {
  const tab = event.target.closest('[data-category]');
  if (tab) selectCategory(tab.dataset.category);
  const link = event.target.closest('[data-browse]');
  if (link) {
    selectCategory(link.dataset.browse);
    goToCatalog();
  }
  const control = event.target.closest('button[data-action]');
  if (!control) return;
  const { action, id } = control.dataset;
  // Re-read before applying an action so a delayed storage event cannot lose changes.
  syncStoredCart(true);
  const quantity = cart.get(id) ?? 0;
  // A click can originate from a cart row another tab has already removed.
  // Its quantity controls edit an existing line, not add a new product.
  // Do not resurrect that row or persist an unnecessary whole-cart write.
  if (quantity === 0 && ['increase', 'decrease', 'remove'].includes(action)) {
    const product = catalog.find(item => item.id === id);
    if (product) announce(`${product.name} is no longer in the cart.`);
    return;
  }
  if (action === 'add' || action === 'increase') changeQuantity(id, quantity + 1);
  else if (action === 'decrease') changeQuantity(id, quantity - 1);
  else if (action === 'remove') changeQuantity(id, 0);
});

cartButton.addEventListener('click', () => {
  if (!cartDialog.open) {
    syncStoredCart();
    cartDialog.showModal();
  }
});
$('#close-cart').addEventListener('click', () => cartDialog.close());

// A modal retargets backdrop events to the dialog. A drag that starts or
// ends inside it can also produce a click on the dialog (the common ancestor).
const outsideCart = event => {
  const rect = cartDialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX >= rect.right
    || event.clientY < rect.top || event.clientY >= rect.bottom;
};
let backdropPointer = null;
let backdropReleased = false;
function resetBackdropPress() {
  backdropPointer = null;
  backdropReleased = false;
}
cartDialog.addEventListener('pointerdown', event => {
  if (!event.isPrimary) return;
  resetBackdropPress();
  if (event.button === 0 && event.target === cartDialog && outsideCart(event)) {
    backdropPointer = event.pointerId;
  }
});
cartDialog.addEventListener('pointerup', event => {
  if (backdropPointer === event.pointerId) {
    backdropReleased = event.target === cartDialog && outsideCart(event);
  }
});
cartDialog.addEventListener('pointercancel', event => {
  if (backdropPointer === event.pointerId) resetBackdropPress();
});
cartDialog.addEventListener('close', () => {
  resetBackdropPress();
  cartButton.focus();
});
cartDialog.addEventListener('click', event => {
  const dismiss = backdropReleased && event.detail > 0
    && event.target === cartDialog && outsideCart(event);
  resetBackdropPress();
  if (dismiss) cartDialog.close();
});
function retryCartStorage() {
  if (!storageWarningMode) return;
  if (pendingClear || pendingChanges.size) {
    // Retry a deliberate whole-cart clear only after reconfirming its
    // effect on items another tab may have saved during the outage.
    if (pendingClear && !window.confirm('Retry clearing all saved cart items, including changes from other tabs?')) return;
    const saved = persistCart();
    refreshCart();
    announce(saved ? 'Cart saved.' : 'Cart not saved. Retry when browser storage works.');
    return;
  }
  // A failed read without local edits needs only a read, never a write.
  syncStoredCart();
  announce(storageWarningMode ? 'Saved cart is still unavailable.' : 'Saved cart reloaded.');
}
for (const id of ['#retry-cart-save', '#retry-modal-cart-save']) {
  $(id).addEventListener('click', retryCartStorage);
}
$('#clear-cart').addEventListener('click', () => {
  if ((storageWarningMode || readStoredCart(browserStorage(), catalog) === null) &&
      !window.confirm('The saved cart may be unreadable or out of date. Clear all saved and local cart items?')) return;
  cart.clear();
  pendingChanges.clear();
  pendingClear = true;
  const saved = persistCart();
  refreshCart();
  announce(saved ? 'Cart cleared.' : 'Cart cleared for this session; storage is unavailable.');
  $('#close-cart').focus();
});

// Storage events only reach other tabs and may arrive late; use the latest value,
// not event.newValue, which may already be outdated.
window.addEventListener('storage', event => {
  const storage = browserStorage();
  if (storage && event.storageArea === storage && (event.key === STORAGE_KEY || event.key === null)) {
    syncStoredCart();
  }
});

// Mobile browsers can freeze/background a page or restore it from history.
// Refresh the cart and restored controls even if no input or storage event arrived.
function resumeStorefront() {
  syncStoredCart();
  syncCatalogControls();
}
window.addEventListener('pageshow', resumeStorefront);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resumeStorefront();
});

Object.assign(filters, readCatalogControls());
refreshCatalog();
refreshCart();
