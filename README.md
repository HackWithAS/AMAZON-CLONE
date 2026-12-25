# Amazon Clone — learning storefront

A small, independent storefront demo made for practicing HTML, CSS and JavaScript. The familiar storefront-inspired layout uses the visual assets already present in this repository. Neither this project nor its sample inventory is affiliated with Amazon.

## Run locally

Use a static server because JavaScript modules cannot reliably load through the `file://` protocol.

```sh
npm run serve
```

Open <http://localhost:8000>. No third-party JavaScript, API keys, installation or account are required. Node.js 20+ is needed only for unit tests.

## Try it

- Search the fictional sample catalog and filter by category or price.
- Sort by price, sample rating or item name.
- Add items to the cart, adjust quantities, remove items and view the subtotal.
- Reload the page to check cart persistence. The demo stores quantities in browser local storage; if storage is unavailable, the session continues with an in-memory cart.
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

Run `npm test` for the dependency-free Node tests. For the optional browser test, install Python Playwright and its Chromium build, then run `python3 tests/browser.py`. If using a system Chromium or compatible headless shell, set the `CHROME` environment variable.

Original repository images are for educational reference. Do not present this demonstration as an official service, collect personal information, or substitute sample ratings for real commercial information.
