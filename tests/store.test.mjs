import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog, categories } from '../src/catalog.js';
import { filterCatalog, MAX_QUANTITY, money, normalizeCart, setQuantity, summarizeCart } from '../src/store.js';
import { loadCart, readStoredCart, saveCart, STORAGE_KEY } from '../src/storage.js';

test('both storage warnings are initially hidden, visible text rather than live-region-only', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of ['cart-storage-warning', 'cart-modal-storage-warning']) {
    assert.match(html, new RegExp('<p id="' + id + '" class="storage-warning" hidden>Cart not saved\.'));
  }
});

test('both retry controls start hidden and reference the corresponding warning', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [id, warning] of [['retry-cart-save', 'cart-storage-warning'],
    ['retry-modal-cart-save', 'cart-modal-storage-warning']]) {
    assert.match(html, new RegExp('<button id="' + id + '" type="button" class="storage-retry" aria-describedby="' + warning + '" hidden>'));
  }
});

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

test('search tolerates full-width keyboard letters and typographic dashes', () => {
  assert.deepEqual(filterCatalog(catalog, { query: 'ＴＷＯ‑ＳＬＩＣＥ toaster' }).map(p => p.id), ['toaster']);
  assert.deepEqual(filterCatalog(catalog, { query: 'push–along' }).map(p => p.id), ['car']);
  assert.deepEqual(filterCatalog(catalog, { query: 'ＧＡＭＩＮＧ', category: 'gaming', under25: true }).map(p => p.id), ['mouse']);
  assert.equal(filterCatalog(catalog, { query: '—' }).length, 0);
  assert.deepEqual(filterCatalog([{...catalog[0], name:'Micro‑USB cable'}], { query:'micro-usb' }).map(p=>p.id), ['controller']);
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


test('stored empty state differs from unavailable storage', () => {
  assert.equal(readStoredCart({ getItem() { throw Error('unavailable'); } }, catalog), null);
  assert.deepEqual([...readStoredCart({ getItem: () => null }, catalog)], []);
  for(const raw of ['{bad','null','[]','5']) assert.equal(readStoredCart({ getItem:()=>raw },catalog),null);
});

test('storefront reflects other tabs, applies actions to the latest cart, and keeps unsaved changes', async () => {
  const nodes = new Map();
  function node() {
    const listeners = new Map();
    return {
      dataset: {}, children: [],
      setAttribute() {},
      contains() { return false; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      addEventListener(type, handler) { listeners.set(type, handler); },
      dispatch(type, event = {}) { listeners.get(type)?.(event); },
      focus() {},
    };
  }
  const mockDocument = {
    ...node(),
    querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
    querySelectorAll() { return []; },
    createElement: node,
    createDocumentFragment: node,
  };
  let stored = '{"car":1}', failWrite = false, failRead = false;
  const storage = {
    getItem() {
      if (failRead) throw Error('read failed');
      return stored;
    },
    setItem(_key, value) {
      if (failWrite) throw Error('write failed');
      stored = value;
    },
  };
  const mockWindow = { ...node(), localStorage: storage };
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = mockDocument;
  globalThis.window = mockWindow;
  const count = () => mockDocument.querySelector('#cart-count').textContent;
  const subtotal = () => mockDocument.querySelector('#subtotal').textContent;
  const storageEvent = (key = STORAGE_KEY, storageArea = storage) =>
    mockWindow.dispatch('storage', { key, storageArea, newValue: '{"car":1}' });
  const action = (action, id) => mockDocument.dispatch('click', {
    target: { closest(selector) { return selector === 'button[data-action]' ? { dataset: { action, id } } : null; } },
  });
  try {
    await import('../src/app.js?cart-sync');
    assert.equal(count(), '1');

    // A stale event payload cannot replace the storage's newer value.
    stored = '{"car":2,"puzzle":1}';
    storageEvent();
    assert.equal(count(), '3');
    assert.equal(subtotal(), '$52.97');

    // Another tab writes, but its event hasn't arrived yet. Preserve its added item.
    stored = '{"car":2,"puzzle":1,"teddy":1}';
    action('add', 'car');
    assert.deepEqual(JSON.parse(stored), { car: 3, puzzle: 1, teddy: 1 });
    assert.equal(count(), '5');

    stored = '{"car":1}';
    storageEvent('different.key');
    storageEvent(STORAGE_KEY, {});
    assert.equal(count(), '5', 'irrelevant storage events must not update the cart');
    storageEvent();
    assert.equal(count(), '1');

    failRead = true;
    storageEvent();
    assert.equal(count(), '1', 'unavailable storage must not erase a visible cart');
    failRead = false;

    failWrite = true;
    action('increase', 'car');
    assert.equal(count(), '2');
    stored = '{"puzzle":1}';
    storageEvent();
    assert.equal(count(), '2', 'unsaved changes must remain in the session');
    action('increase', 'car');
    assert.equal(count(), '4', 'a deliberate edit refreshes the remote untouched puzzle while retaining the pending car edit');

    failWrite = false;
    action('increase', 'car');
    assert.deepEqual(JSON.parse(stored), { puzzle: 1, car: 4 }, 'recover touched quantity without discarding another tab’s untouched item');
    assert.equal(count(), '5');
    stored = null;
    storageEvent(null);
    assert.equal(count(), '0');
    assert.equal(subtotal(), '$0.00');

    stored = '{"puzzle":2}';
    storageEvent();
    assert.equal(count(), '2');
    mockDocument.querySelector('#clear-cart').dispatch('click');
    assert.deepEqual(JSON.parse(stored), {});
    assert.equal(count(), '0');
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});


test('catalog navigation moves focus only on explicit actions', async t => {
  const nodes = new Map();
  let mockDocument;
  function node() {
    const listeners = new Map();
    return {
      value: '', dataset: {}, children: [],
      setAttribute() {},
      contains() { return false; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      addEventListener(type, handler) { listeners.set(type, handler); },
      dispatch(type, event = {}) { listeners.get(type)?.(event); },
      focus(options) { mockDocument.activeElement = this; this.focusOptions = options; },
      scrollIntoView(options) { this.scrollOptions = options; },
    };
  }
  mockDocument = {
    ...node(),
    querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
    querySelectorAll() { return []; },
    createElement: node,
    createDocumentFragment: node,
  };
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = mockDocument;
  globalThis.window = { ...node(), localStorage: { getItem: () => null, setItem() {} } };
  const $ = selector => mockDocument.querySelector(selector);
  const search = $('#search-input');
  const heading = $('#catalog-heading');
  function assertHeadingFocus() {
    assert.ok(mockDocument.activeElement === heading, 'focus should move to the catalog heading');
    assert.deepEqual(heading.focusOptions, { preventScroll: true });
    assert.deepEqual(heading.scrollOptions, { block: 'start' });
  }
  try {
    await import('../src/app.js?catalog-focus');
    await t.test('live search and toolbar reset preserve the current control', () => {
      search.focus();
      search.value = 'nonexistent product';
      search.dispatch('input');
      assert.equal(mockDocument.activeElement, search);
      assert.equal($('#result-count').textContent, '0 items');
      assert.equal($('#empty-results').hidden, false);
      const sort = $('#sort');
      sort.focus();
      sort.value = 'price-low';
      sort.dispatch('change');
      assert.equal(mockDocument.activeElement, sort);
      const reset = $('#reset-filters');
      reset.focus();
      reset.dispatch('click');
      assert.equal(mockDocument.activeElement, reset);
      assert.equal($('#result-count').textContent, '12 items');
    });
    await t.test('empty-results reset returns focus to visible results', () => {
      search.value = 'nonexistent product';
      search.dispatch('input');
      const emptyReset = $('#empty-reset');
      emptyReset.focus();
      emptyReset.dispatch('click');
      assert.equal($('#empty-results').hidden, true);
      assert.equal($('#result-count').textContent, '12 items');
      assertHeadingFocus();
    });
    await t.test('explicit search submit navigates to results', () => {
      search.focus();
      search.value = 'controller';
      $('#search-category').value = 'all';
      let prevented = false;
      $('#search-form').dispatch('submit', { preventDefault() { prevented = true; } });
      assert.equal(prevented, true);
      assert.equal($('#result-count').textContent, '1 item');
      assertHeadingFocus();
    });
    await t.test('browse card navigates keyboard focus to the chosen category', () => {
      search.value = '';
      search.dispatch('input');
      const card = node();
      card.dataset.browse = 'toys';
      card.focus();
      card.closest = selector => selector === '[data-browse]' ? card : null;
      mockDocument.dispatch('click', { target: card });
      assert.equal($('#search-category').value, 'toys');
      assert.equal($('#result-count').textContent, '4 items');
      assertHeadingFocus();
    });
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});


test('cart backdrop dismisses only a deliberate outside press and release', async t => {
  const nodes = new Map();
  let mockDocument;
  function node() {
    const listeners = new Map();
    return {
      dataset: {}, open: false,
      setAttribute() {},
      contains() { return false; },
      append() {},
      replaceChildren() {},
      addEventListener(type, handler) { listeners.set(type, handler); },
      dispatch(type, event = {}) { listeners.get(type)?.(event); },
      showModal() { this.open = true; },
      close() { this.open = false; this.dispatch('close'); },
      focus() { mockDocument.activeElement = this; },
      getBoundingClientRect() { return { left: 500, right: 1000, top: 0, bottom: 800 }; },
    };
  }
  mockDocument = {
    ...node(),
    querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
    querySelectorAll() { return []; },
    createElement: node,
    createDocumentFragment: node,
  };
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = mockDocument;
  globalThis.window = { ...node(), localStorage: { getItem: () => null, setItem() {} } };
  const cart = mockDocument.querySelector('#cart-dialog');
  const open = mockDocument.querySelector('#open-cart');
  const child = node();
  const pointer = (target, clientX, pointerId = 1) =>
    ({ target, clientX, clientY: 300, pointerId, isPrimary: true, button: 0, detail: 1 });
  const inside = pointer(child, 750);
  const outside = pointer(cart, 300);
  const insideDialog = pointer(cart, 750);
  const gesture = (down, up, click) => {
    cart.dispatch('pointerdown', down);
    cart.dispatch('pointerup', up);
    cart.dispatch('click', click);
  };
  try {
    await import('../src/app.js?cart-backdrop');
    await t.test('dragging from a cart child to the backdrop stays open', () => {
      open.dispatch('click');
      gesture(inside, outside, outside);
      assert.equal(cart.open, true);
    });
    await t.test('dragging from backdrop to inside also stays open', () => {
      open.dispatch('click');
      gesture(outside, inside, insideDialog);
      assert.equal(cart.open, true);
    });
    await t.test('clicks inside the dialog itself never dismiss it', () => {
      open.dispatch('click');
      gesture(insideDialog, insideDialog, insideDialog);
      assert.equal(cart.open, true);
    });
    await t.test('cancelled pointer sequence does not dismiss', () => {
      open.dispatch('click');
      cart.dispatch('pointerdown', outside);
      cart.dispatch('pointercancel', outside);
      cart.dispatch('click', outside);
      assert.equal(cart.open, true);
    });
    await t.test('a deliberate backdrop click closes and restores focus', () => {
      open.dispatch('click');
      gesture(outside, outside, outside);
      assert.equal(cart.open, false);
      assert.equal(mockDocument.activeElement, open);
    });
    await t.test('the explicit close button still closes the cart', () => {
      open.dispatch('click');
      mockDocument.querySelector('#close-cart').dispatch('click');
      assert.equal(cart.open, false);
      assert.equal(mockDocument.activeElement, open);
    });
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});


test('cart refreshes at session boundaries and keeps modal feedback accessible', async t => {
  const nodes = new Map();
  let mockDocument;
  function node() {
    const listeners = new Map();
    let disabled = false;
    return {
      dataset: {}, open: false, children: [], textContent: '',
      get disabled() { return disabled; },
      set disabled(value) {
        disabled = value;
        // Model the browser dropping focus when the active control is disabled.
        if (value && mockDocument.activeElement === this) mockDocument.activeElement = mockDocument.body;
      },
      setAttribute() {},
      contains() { return false; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      addEventListener(type, handler) { listeners.set(type, handler); },
      dispatch(type, event = {}) { listeners.get(type)?.(event); },
      showModal() { this.open = true; },
      close() { this.open = false; this.dispatch('close'); },
      focus() { mockDocument.activeElement = this; },
    };
  }
  mockDocument = {
    ...node(), body: {}, visibilityState: 'visible',
    querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
    querySelectorAll() { return []; },
    createElement: node,
    createDocumentFragment: node,
  };
  let stored = '{"car":1}', failWrite = false, failRead = false, writes = 0;
  const storage = {
    getItem() { if (failRead) throw Error('read failed'); return stored; },
    setItem(_key, value) {
      if (failWrite) throw Error('write failed');
      writes++;
      stored = value;
    },
  };
  let clearApproved=false,confirmCount=0;
  const mockWindow = { ...node(), localStorage: storage,confirm(){confirmCount++;return clearApproved;} };
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = mockDocument;
  globalThis.window = mockWindow;
  const $ = selector => mockDocument.querySelector(selector);
  const count = () => $('#cart-count').textContent;
  const action = (action, id) => mockDocument.dispatch('click', {
    target: { closest(selector) { return selector === 'button[data-action]' ? { dataset: { action, id } } : null; } },
  });
  const notifyStorage = () => mockWindow.dispatch('storage', { key: STORAGE_KEY, storageArea: storage });
  const open = () => $('#open-cart').dispatch('click');
  const close = () => $('#cart-dialog').close();
  try {
    await import('../src/app.js?cart-session-boundaries');
    await t.test('opening cart reads storage before showing the dialog', () => {
      stored = '{"car":3}';
      open();
      assert.equal($('#cart-dialog').open, true);
      assert.equal(count(), '3');
      assert.equal($('#subtotal').textContent, '$59.97');
      close();
    });
    await t.test('page restore and return to visible refresh even without a storage event', () => {
      close();
      stored = '{"puzzle":2}';
      mockWindow.dispatch('pageshow', { persisted: true });
      assert.equal(count(), '2');
      stored = '{"teddy":4}';
      mockDocument.visibilityState = 'hidden';
      mockDocument.dispatch('visibilitychange');
      assert.equal(count(), '2', 'hide is not a refresh boundary');
      mockDocument.visibilityState = 'visible';
      mockDocument.dispatch('visibilitychange');
      assert.equal(count(), '4');
    });
    await t.test('remote clearing moves focus off the newly disabled clear button', () => {
      stored = '{"car":1}';
      notifyStorage();
      open();
      $('#clear-cart').focus();
      stored = '{}';
      notifyStorage();
      assert.equal($('#clear-cart').disabled, true);
      assert.equal(mockDocument.activeElement, $('#close-cart'));
      close();
    });
    await t.test('cart announcements target the currently active modal region', () => {
      close();
      stored = '{}';
      notifyStorage();
      action('add', 'car');
      assert.equal($('#announcement').textContent, 'Mini racing car set: 1 in cart.');
      const outsideMessage = $('#announcement').textContent;
      open();
      action('increase', 'car');
      assert.equal($('#cart-announcement').textContent, 'Mini racing car set: 2 in cart.');
      assert.equal($('#announcement').textContent, outsideMessage);
      $('#clear-cart').dispatch('click');
      assert.equal($('#cart-announcement').textContent, 'Cart cleared.');
      close();
    });
    for (const staleAction of ['increase', 'decrease', 'remove']) {
      await t.test(`stale ${staleAction} does not resurrect or write a remotely removed item`, () => {
        close();
        stored = '{"car":1,"puzzle":1}';
        notifyStorage();
        open();
        stored = '{"puzzle":2}'; // another tab removed car, event still pending
        const writesBefore = writes;
        action(staleAction, 'car');
        assert.deepEqual(JSON.parse(stored), { puzzle: 2 });
        assert.equal(writes, writesBefore, 'a stale cart control must not perform a write');
        assert.equal(count(), '2');
        assert.equal($('#subtotal').textContent, '$25.98');
        assert.match($('#cart-announcement').textContent, /no longer in the cart/);
        close();
      });
    }
    await t.test('a deliberate catalog add can still re-add a removed item', () => {
      close();
      stored = '{"puzzle":2}';
      notifyStorage();
      action('add', 'car');
      assert.deepEqual(JSON.parse(stored), { puzzle: 2, car: 1 });
      assert.equal(count(), '3');
      assert.equal($('#announcement').textContent, 'Mini racing car set: 1 in cart.');
    });
    await t.test('storage failure visibly warns until a later successful write', () => {
      close();
      stored = '{}';
      notifyStorage();
      failWrite = true;
      action('add', 'car');
      assert.equal($('#cart-storage-warning').hidden, false);
      open();
      assert.equal($('#cart-modal-storage-warning').hidden, false);
      action('increase', 'car');
      assert.equal($('#cart-modal-storage-warning').hidden, false);
      failWrite = false;
      action('increase', 'car');
      assert.deepEqual(JSON.parse(stored), { car: 3 });
      assert.equal($('#cart-storage-warning').hidden, true);
      assert.equal($('#cart-modal-storage-warning').hidden, true);
      $('#clear-cart').dispatch('click');
      close();
    });
    await t.test('failed reads do not allow an unsafe whole-cart write', () => {
      close();
      stored = '{"car":1}';
      notifyStorage();
      stored = '{"car":1,"puzzle":4}'; // remote write not yet observed
      failRead = true;
      try {
        const before = writes;
        action('add', 'teddy');
        assert.equal(writes, before);
        assert.deepEqual(JSON.parse(stored), { car: 1, puzzle: 4 });
        assert.equal(count(), '2', 'new item remains visible in this tab');
        assert.equal($('#cart-storage-warning').hidden, false);
      } finally {
        failRead = false;
      }
      action('add', 'teddy');
      assert.deepEqual(JSON.parse(stored), { car: 1, puzzle: 4, teddy: 2 });
      assert.equal(count(), '7');
      assert.equal($('#cart-storage-warning').hidden, true);
    });
    await t.test('failed removal is remembered without discarding untouched remote changes', () => {
      close();
      stored = '{"car":1,"puzzle":1}';
      notifyStorage();
      open();
      failWrite = true;
      action('remove', 'car');
      assert.equal(count(), '1');
      stored = '{"car":3,"puzzle":4,"teddy":2}';
      notifyStorage();
      assert.equal(count(), '1');
      failWrite = false;
      action('add', 'controller');
      assert.deepEqual(JSON.parse(stored), { puzzle: 4, teddy: 2, controller: 1 });
      assert.equal(count(), '7');
      close();
    });
    await t.test('first recovery edit uses the latest untouched product quantity', () => {
      close();
      stored = '{"car":1,"puzzle":1}';
      notifyStorage();
      failWrite = true;
      action('increase', 'car');
      assert.equal(count(), '3');
      stored = '{"car":4,"puzzle":7,"teddy":2}';
      notifyStorage();
      // Passive updates do not erase an unsaved local edit.
      assert.equal(count(), '3');
      failWrite = false;
      action('add', 'puzzle');
      assert.deepEqual(JSON.parse(stored), { car: 2, puzzle: 8, teddy: 2 });
      assert.equal(count(), '12');
      assert.equal($('#cart-storage-warning').hidden, true);
    });
    await t.test('pending unrelated edit does not revive a remotely removed cart row', () => {
      close();
      stored = '{"car":1,"puzzle":1}';
      notifyStorage();
      open();
      failWrite = true;
      action('increase', 'puzzle');
      stored = '{"puzzle":4,"teddy":2}';
      failWrite = false;
      const before = writes;
      action('increase', 'car');
      assert.equal(writes, before);
      assert.deepEqual(JSON.parse(stored), { puzzle: 4, teddy: 2 });
      assert.equal(count(), '4');
      assert.match($('#cart-announcement').textContent, /no longer in the cart/);
      assert.equal($('#cart-modal-storage-warning').hidden, false);
      close();
      action('add', 'controller');
      assert.deepEqual(JSON.parse(stored), { puzzle: 2, teddy: 2, controller: 1 });
      assert.equal($('#cart-storage-warning').hidden, true);
    });
    await t.test('a failed explicit clear remains a whole-cart clear on recovery', () => {
      close();
      stored = '{"car":2,"puzzle":1}';
      notifyStorage();
      open();
      failWrite = true;
      $('#clear-cart').dispatch('click');
      assert.equal(count(), '0');
      assert.equal($('#cart-modal-storage-warning').hidden, false);
      stored = '{"car":4,"puzzle":3}';
      notifyStorage();
      assert.equal(count(), '0');
      close();
      failWrite = false;
      action('add', 'teddy');
      assert.deepEqual(JSON.parse(stored), { teddy: 1 });
      assert.equal(count(), '1');
      assert.equal($('#cart-storage-warning').hidden, true);
    });
    await t.test('corrupt persisted cart is not treated as empty or silently replaced', () => {
      close();
      stored = '{}'; notifyStorage();
      stored = '{incomplete'; notifyStorage();
      assert.equal($('#cart-storage-warning').hidden,false);
      assert.equal($('#clear-cart').disabled,false,'explicit recovery available even with no visible items');
      const before=writes;
      action('add','car');
      assert.equal(writes,before,'ordinary add never overwrites malformed saved data');
      assert.equal(stored,'{incomplete');
      assert.equal(count(),'1');
      open();
      clearApproved=false;$('#clear-cart').dispatch('click');
      assert.equal(confirmCount,1);
      assert.equal(count(),'1');assert.equal(stored,'{incomplete');
      clearApproved=true;$('#clear-cart').dispatch('click');
      assert.equal(confirmCount,2);
      assert.equal(stored,'{}');assert.equal(count(),'0');
      assert.equal($('#cart-storage-warning').hidden,true);
      close();
    });
    await t.test('session resume and dialog opening preserve unsaved changes', () => {
      close();
      stored = '{"car":1}';
      notifyStorage();
      failWrite = true;
      action('increase', 'car');
      assert.equal(count(), '2');
      stored = '{"puzzle":3}';
      mockWindow.dispatch('pageshow', { persisted: true });
      mockDocument.dispatch('visibilitychange');
      open();
      assert.equal(count(), '2');
      assert.equal($('#subtotal').textContent, '$39.98');
      close();
      failWrite = false;
    });
    await t.test('retry saves pending edits without changing quantities or losing remote products', () => {
      assert.equal($('#retry-cart-save').hidden,false);
      open();
      assert.equal($('#retry-modal-cart-save').hidden,false);
      const before=writes;
      failWrite=true;
      $('#retry-modal-cart-save').dispatch('click');
      assert.equal(writes,before);
      assert.equal(count(),'2');
      assert.equal($('#retry-modal-cart-save').hidden,false);
      failWrite=false;
      $('#retry-modal-cart-save').focus();
      $('#retry-modal-cart-save').dispatch('click');
      assert.deepEqual(JSON.parse(stored),{puzzle:3,car:2});
      assert.equal(count(),'5');
      assert.equal(writes,before+1);
      assert.equal($('#retry-cart-save').hidden,true);
      assert.equal($('#retry-modal-cart-save').hidden,true);
      assert.equal(mockDocument.activeElement,$('#close-cart'));
      close();
    });
    await t.test('unavailable saved cart can be reloaded with no write', () => {
      failRead=true;notifyStorage();
      assert.equal($('#retry-cart-save').hidden,false);
      assert.match($('#retry-cart-save').textContent,/reload saved cart/i);
      failRead=false;stored='{"teddy":3}';
      const before=writes;
      $('#retry-cart-save').focus();
      $('#retry-cart-save').dispatch('click');
      assert.equal(count(),'3');
      assert.equal(writes,before);
      assert.equal($('#retry-cart-save').hidden,true);
      assert.equal(mockDocument.activeElement,$('#open-cart'));
    });
    await t.test('retry never overwrites corrupt saved data without deliberate clear', () => {
      stored='{broken';notifyStorage();action('add','car');
      const before=writes;$('#retry-cart-save').dispatch('click');
      assert.equal(stored,'{broken');assert.equal(writes,before);
      assert.equal($('#retry-cart-save').hidden,false);
      stored='{"puzzle":2}';$('#retry-cart-save').dispatch('click');
      assert.deepEqual(JSON.parse(stored),{puzzle:2,car:1});
    });
    await t.test('retrying an unsaved whole-cart clear asks before clearing newly saved items', () => {
      open();failWrite=true;$('#clear-cart').dispatch('click');
      assert.equal(count(),'0');
      stored='{"teddy":4}';failWrite=false;
      const before=writes,confirmBefore=confirmCount;
      clearApproved=false;$('#retry-modal-cart-save').dispatch('click');
      assert.equal(writes,before);assert.equal(stored,'{"teddy":4}');
      assert.equal(confirmCount,confirmBefore+1);
      clearApproved=true;$('#retry-modal-cart-save').dispatch('click');
      assert.deepEqual(JSON.parse(stored),{});
      assert.equal(confirmCount,confirmBefore+2);
      close();
    });
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});


test('cart rechecks browser storage access after initial denial or later revocation', async t => {
  const nodes = new Map();
  let documentMock;
  function node() {
    const listeners = new Map();
    return {
      dataset: {}, children: [], open: false,
      setAttribute() {},
      contains() { return false; },
      append(...items) { this.children.push(...items); },
      replaceChildren(...items) { this.children = items; },
      addEventListener(type, handler) { listeners.set(type, handler); },
      dispatch(type, event = {}) { listeners.get(type)?.(event); },
      focus() { documentMock.activeElement = this; },
    };
  }
  documentMock = {
    ...node(), visibilityState: 'visible',
    querySelector(id) {
      if (!nodes.has(id)) {
        const element = node();
        if (id.endsWith('storage-warning')) element.hidden = true;
        nodes.set(id, element);
      }
      return nodes.get(id);
    },
    querySelectorAll() { return []; },
    createElement: node,
    createDocumentFragment: node,
  };
  let restricted = true, stored = '{"puzzle":1}', writes = 0;
  const storage = {
    getItem() { return stored; },
    setItem(_key, value) { stored = value; writes++; },
  };
  const windowMock = {
    ...node(),
    get localStorage() {
      if (restricted) throw Error('localStorage getter unavailable');
      return storage;
    },
  };
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = documentMock;
  globalThis.window = windowMock;
  const $ = selector => documentMock.querySelector(selector);
  const add = id => documentMock.dispatch('click', {
    target: { closest(selector) { return selector === 'button[data-action]' ? { dataset: { action: 'add', id } } : null; } },
  });
  try {
    await t.test('resume can restore existing storage after a restricted initial load', async () => {
      await import('../src/app.js?storage-access-recovery');
      assert.equal($('#cart-count').textContent, '0');
      for (const id of ['#cart-storage-warning', '#cart-modal-storage-warning']) {
        assert.equal($(id).hidden, false);
        assert.match($(id).textContent, /saved cart.*unavailable/i);
      }
      restricted = false;
      windowMock.dispatch('pageshow');
      assert.equal($('#cart-count').textContent, '1');
      assert.equal($('#cart-storage-warning').hidden, true);
      assert.equal($('#cart-modal-storage-warning').hidden, true);
      assert.equal(writes, 0, 'restoring the cart needs no write');
    });
    await t.test('passive read failure marks last known quantities and clears on unchanged recovery', async () => {
      nodes.clear();
      restricted = false;
      stored = '{"puzzle":1}';
      writes = 0;
      await import('../src/app.js?storage-passive-recovery');
      assert.equal($('#cart-count').textContent, '1');
      assert.equal($('#cart-storage-warning').hidden, true);
      restricted = true;
      windowMock.dispatch('pageshow');
      assert.equal($('#cart-count').textContent, '1');
      assert.equal($('#cart-storage-warning').hidden, false);
      assert.match($('#cart-storage-warning').textContent, /saved cart.*unavailable/i);
      assert.equal($('#cart-modal-storage-warning').hidden, false);
      restricted = false;
      windowMock.dispatch('pageshow');
      assert.equal($('#cart-count').textContent, '1');
      assert.equal($('#cart-storage-warning').hidden, true);
      assert.equal($('#cart-modal-storage-warning').hidden, true);
      assert.equal(writes, 0);
    });
    await t.test('revocation retains local edits and recovery preserves later remote items', async () => {
      // Independent app load so a failure in the initial-denial reproduction
      // does not hide revocation while an accessible handle was cached.
      nodes.clear();
      restricted = false;
      stored = '{"puzzle":1}';
      writes = 0;
      await import('../src/app.js?storage-access-revocation');
      assert.equal($('#cart-count').textContent, '1');
      restricted = true;
      add('car');
      assert.equal($('#cart-count').textContent, '2');
      assert.equal($('#cart-storage-warning').hidden, false);
      assert.match($('#cart-storage-warning').textContent, /cart not saved/i);
      assert.equal(writes, 0, 'do not use the previously cached storage handle');
      stored = '{"puzzle":2,"teddy":1}';
      restricted = false;
      windowMock.dispatch('pageshow');
      assert.equal($('#cart-count').textContent, '2');
      assert.equal($('#cart-storage-warning').hidden, false);
      assert.match($('#cart-modal-storage-warning').textContent, /cart not saved/i);
      assert.equal(writes, 0, 'passive recovery must not write unsaved edits');
      add('car');
      assert.equal($('#cart-count').textContent, '5');
      assert.deepEqual(JSON.parse(stored), { puzzle: 2, teddy: 1, car: 2 });
      assert.equal(writes, 1);
      assert.equal($('#cart-storage-warning').hidden, true);
    });
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

test('product cards give visible, current cart feedback without moving keyboard focus', async t => {
  const nodes = new Map();
  let mockDocument;
  function node() {
    const listeners = new Map();
    const attributes = new Map();
    return {
      value: '', dataset: {}, children: [], attributes,
      setAttribute(name, value) { attributes.set(name, value); },
      contains() { return false; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      addEventListener(type, handler) { listeners.set(type, handler); },
      dispatch(type, event = {}) { listeners.get(type)?.(event); },
      focus() { mockDocument.activeElement = this; },
    };
  }
  const walk = root => [root, ...root.children.flatMap(walk)];
  mockDocument = {
    ...node(),
    querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
    querySelectorAll(selector) {
      return selector === '[data-product-quantity]'
        ? walk(this.querySelector('#product-grid')).filter(child => child.dataset.productQuantity)
        : [];
    },
    createElement: node,
    createDocumentFragment: node,
  };
  let stored = '{"car":1}';
  const storage = { getItem: () => stored, setItem(_key, value) { stored = value; } };
  const mockWindow = { ...node(), localStorage: storage };
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = mockDocument;
  globalThis.window = mockWindow;
  const $ = id => mockDocument.querySelector(id);
  const status = id => mockDocument.querySelectorAll('[data-product-quantity]').find(n => n.dataset.productQuantity === id);
  const addButton = id => walk($('#product-grid')).find(n => n.dataset.action === 'add' && n.dataset.id === id);
  const action = (action, id) => mockDocument.dispatch('click', {
    target: { closest(selector) { return selector === 'button[data-action]' ? { dataset: { action, id } } : null; } },
  });
  try {
    await import('../src/app.js?product-cart-feedback');
    await t.test('restored items and absent items are visible and describe their add buttons', () => {
      assert.equal(status('car')?.textContent, '1 in cart');
      assert.equal(status('puzzle')?.textContent, 'Not in cart');
      assert.equal(addButton('car').attributes.get('aria-describedby'), status('car').id);
    });
    await t.test('an add updates the same card and focused button', () => {
      const button = addButton('car'), before = status('car');
      button.focus();
      action('add', 'car');
      assert.equal(status('car')?.textContent, '2 in cart');
      assert.equal(status('car'), before);
      assert.equal(addButton('car'), button);
      assert.equal(mockDocument.activeElement, button);
    });
    await t.test('storage updates and filtered cards reflect the current limit', () => {
      stored = '{"car":99,"puzzle":3}';
      mockWindow.dispatch('storage', { key: STORAGE_KEY, storageArea: storage });
      assert.equal(status('car')?.textContent, '99 in cart · Limit reached');
      action('add', 'car');
      assert.equal(JSON.parse(stored).car, MAX_QUANTITY);
      $('#search-input').value = 'puzzle';
      $('#search-input').dispatch('input');
      assert.equal(status('car'), undefined);
      assert.equal(status('puzzle')?.textContent, '3 in cart');
    });
    await t.test('clear updates the visible product immediately', () => {
      $('#clear-cart').dispatch('click');
      assert.equal(status('puzzle')?.textContent, 'Not in cart');
      assert.equal($('#cart-count').textContent, '0');
    });
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

test('restored native filter controls stay synchronized with the storefront on resume', async t => {
  const nodes = new Map();
  let mockDocument;
  const walk = root => [root, ...root.children.flatMap(walk)];
  function node() {
    const listeners = new Map();
    const attributes = new Map();
    return {
      value: '', checked: false, dataset: {}, children: [], attributes,
      setAttribute(name, value) { attributes.set(name, value); },
      contains(target) { return walk(this).includes(target); },
      querySelectorAll(selector) {
        return selector === 'button[data-action="add"]'
          ? walk(this).filter(n => n.dataset.action === 'add') : [];
      },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) {
        if (mockDocument?.activeElement && this.contains(mockDocument.activeElement)) {
          mockDocument.activeElement = null; // Browser drops focus when a focused child is removed.
        }
        this.children = children;
      },
      addEventListener(type, handler) { listeners.set(type, handler); },
      dispatch(type, event = {}) { listeners.get(type)?.(event); },
      focus() { mockDocument.activeElement = this; },
    };
  }
  const categoryButtons = categories.map(({ id }) => Object.assign(node(), { dataset: { category: id } }));
  mockDocument = {
    ...node(),
    visibilityState: 'visible',
    querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
    querySelectorAll(selector) { return selector === '[data-category]' ? categoryButtons : []; },
    createElement: node,
    createDocumentFragment: node,
  };
  const mockWindow = { ...node(), localStorage: { getItem: () => null, setItem() {} } };
  const previousDocument = globalThis.document, previousWindow = globalThis.window;
  globalThis.document = mockDocument;
  globalThis.window = mockWindow;
  const $ = id => mockDocument.querySelector(id);
  const restored = ({ query='', category='all', sort='featured', under25=false }) => {
    $('#search-input').value = query;
    $('#search-category').value = category;
    $('#sort').value = sort;
    $('#under-25').checked = under25;
  };
  restored({ category: 'kitchen', sort: 'price-low', under25: true });
  try {
    await import('../src/app.js?restored-catalog-controls');
    await t.test('startup reads restored controls instead of overwriting the view with defaults', () => {
      assert.equal($('#result-count').textContent, '2 items');
      assert.equal(categoryButtons.find(button => button.dataset.category === 'kitchen').attributes.get('aria-pressed'), 'true');
      const firstCard = $('#product-grid').children[0].children[0];
      assert.equal(firstCard.children[1].children[0].textContent, 'Mixing bowl set');
    });
    await t.test('pageshow reconciles restored controls without moving current focus', () => {
      const search = $('#search-input');
      search.focus();
      restored({ category: 'toys', query: 'puzzle' });
      mockWindow.dispatch('pageshow', { persisted: true });
      assert.equal($('#result-count').textContent, '1 item');
      assert.equal(categoryButtons.find(button => button.dataset.category === 'toys').attributes.get('aria-pressed'), 'true');
      assert.equal(mockDocument.activeElement, search);
    });
    await t.test('restored sort keeps focus on the same available product', () => {
      const add = id => walk($('#product-grid')).find(n => n.dataset.action === 'add' && n.dataset.id === id);
      restored({category:'all'});mockWindow.dispatch('pageshow');
      const before = add('puzzle');
      before.focus();
      restored({category:'all',sort:'price-low'});
      mockWindow.dispatch('pageshow',{persisted:true});
      const after=add('puzzle');
      assert.notEqual(after,before,'sort should rebuild the reordered results');
      assert.equal(mockDocument.activeElement,after,'restore focus to equivalent visible product');
    });
    await t.test('removed focused product moves focus to the catalog heading', () => {
      const add = walk($('#product-grid')).find(n => n.dataset.action==='add' && n.dataset.id==='puzzle');
      add.focus();
      restored({category:'kitchen'});
      mockWindow.dispatch('pageshow',{persisted:true});
      assert.equal(mockDocument.activeElement,$('#catalog-heading'),'removed product must not strand keyboard focus');
    });
    await t.test('returning to the visible tab also updates empty-results state', () => {
      restored({ query: 'nonexistent product' });
      mockDocument.dispatch('visibilitychange');
      assert.equal($('#result-count').textContent, '0 items');
      assert.equal($('#empty-results').hidden, false);
    });
    await t.test('an unchanged resume retains the same catalog nodes', () => {
      const fragment = $('#product-grid').children[0];
      mockWindow.dispatch('pageshow', { persisted: true });
      assert.equal($('#product-grid').children[0], fragment);
    });
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});
