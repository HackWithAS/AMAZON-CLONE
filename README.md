# Amazon Clone — learning storefront

A small, independent storefront demo made for practicing HTML, CSS and JavaScript. The familiar storefront-inspired layout uses the visual assets already present in this repository. Neither this project nor its sample inventory is affiliated with Amazon.

## Run locally

Use Python 3 and a static server because JavaScript modules cannot reliably load through the `file://` protocol. From the repository root:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://localhost:8000>. `npm run serve` is a convenience alias for Python's server (requires npm in addition to Python). No JavaScript dependencies, API keys or account are required. Node.js 20+ is needed for the unit tests.

## Try it

- Search the fictional sample catalog and filter by category or price. Full-width keyboard text and typographic hyphens match their common equivalents without changing the display names.
- Sort by price, sample rating or item name.
- Add items to the cart, adjust quantities, remove items and view the subtotal.
- Reload the page or open the same demo origin in a second tab. The cart only stores product IDs and quantities in browser local storage; valid remote-tab changes are reflected, including a cleared cart. If an initial or passive storage read fails, the app marks the displayed cart as potentially incomplete or stale until a successful read. If a storage read or write fails during a cart edit, it warns separately and retains the unsaved in-memory cart. Before the next deliberate cart edit, it uses the latest saved quantities for untouched products while preserving pending local edits/removals. A successful write keeps other products added in another tab. An explicit Clear cart still clears the entire saved cart; locally edited quantities win for those same products. This is not an atomic multi-tab transaction. Use the visible Retry saving cart button in either the header or the cart dialog to save pending quantities without making another edit; retrying an unsaved whole-cart clear reconfirms the effect on other saved items. Reload saved cart retries a failed read without writing. Closing the tab may lose changes that did not save.
- Try keyboard navigation and a narrow viewport.

The cart never processes an order. There is no login, payment form, customer account, server database, real product pricing or tracking. Product names and ratings are fictional samples.

## Project structure

- `index.html`, `styles.css` — semantic layout and responsive styling.
- `src/catalog.js` — sample inventory.
- `src/store.js` — pure filtering, cart and integer-currency logic.
- `src/storage.js` — defensive browser persistence.
- `src/view.js` — DOM rendering using safe text content.
- `src/app.js` — event handling and page orchestration.
- `tests/` — automated checks.

## Checks

Run `npm test` for the dependency-free [Node tests](tests/store.test.mjs). These exercise filtering, integer-currency totals, local-storage validation, cross-tab cart updates, stale cart controls and keyboard/dialog behavior with synthetic fixtures.

For the optional [browser test](tests/browser.py), install Python Playwright and Chromium:

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/browser.py
```

The test starts its own temporary loopback HTTP server and checks the actual storefront at 320, 390, 768 and 1440 pixels. It also sends browser touch gestures in 320×568, 390×780 and 640×360 viewports to check cart scrolling, touch actions and reload persistence. Set `CHROME` to an installed Chromium executable instead if available. These emulated touch checks are not a physical phone test.

Original repository images are for educational reference. Do not present this demonstration as an official service, collect personal information, or substitute sample ratings for real commercial information.
