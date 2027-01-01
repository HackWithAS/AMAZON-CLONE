import { MAX_QUANTITY, money } from './store.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, className, action, id, label) {
  const node = element('button', className, text);
  node.type = 'button';
  node.dataset.action = action;
  if (id) node.dataset.id = id;
  if (label) node.setAttribute('aria-label', label);
  return node;
}

function productQuantityText(quantity) {
  if (quantity >= MAX_QUANTITY) return `${quantity} in cart · Limit reached`;
  return quantity ? `${quantity} in cart` : 'Not in cart';
}

// Keep cards and their focused add buttons mounted when the cart changes.
export function updateProductQuantities(cart) {
  for (const status of document.querySelectorAll('[data-product-quantity]')) {
    const id = status.dataset.productQuantity;
    status.textContent = productQuantityText(cart.get(id) ?? 0);
  }
}

export function renderProducts(container, products, cart = new Map()) {
  const fragment = document.createDocumentFragment();
  for (const product of products) {
    const card = element('article', 'product-card');
    const art = element('div', 'product-art', product.icon);
    art.setAttribute('aria-hidden', 'true');
    const body = element('div', 'product-body');
    const title = element('h3', '', product.name);
    const details = element('p', 'product-detail', product.detail);
    const rating = element('p', 'rating', `★ ${product.rating.toFixed(1)} / 5 · Sample rating`);
    const price = element('strong', 'price', money(product.price));
    const add = button('Add to cart', 'primary-button', 'add', product.id, `Add ${product.name} to cart`);
    const status = element('p', 'product-quantity', productQuantityText(cart.get(product.id) ?? 0));
    status.id = `cart-quantity-${product.id}`;
    status.dataset.productQuantity = product.id;
    add.setAttribute('aria-describedby', status.id);
    body.append(title, details, rating, price, add, status);
    card.append(art, body);
    fragment.append(card);
  }
  container.replaceChildren(fragment);
}

export function renderCart(container, summary) {
  const focused = container.contains(document.activeElement) ? document.activeElement.dataset : null;
  const fragment = document.createDocumentFragment();
  for (const { product, quantity, total } of summary.items) {
    const item = element('li', 'cart-item');
    const icon = element('span', 'cart-art', product.icon);
    icon.setAttribute('aria-hidden', 'true');
    const body = element('div', 'cart-item-body');
    body.append(element('h3', '', product.name), element('p', 'muted', `${money(product.price)} each`));
    const controls = element('div', 'quantity-controls');
    const decrease = button('−', 'quantity-button', 'decrease', product.id, `Decrease quantity of ${product.name}`);
    const amount = element('span', 'quantity-value', String(quantity));
    amount.setAttribute('aria-label', `Quantity: ${quantity}`);
    const increase = button('+', 'quantity-button', 'increase', product.id, `Increase quantity of ${product.name}`);
    increase.disabled = quantity >= MAX_QUANTITY;
    controls.append(decrease, amount, increase, button('Remove', 'text-button', 'remove', product.id, `Remove ${product.name}`));
    body.append(controls);
    item.append(icon, body, element('strong', 'cart-line-total', money(total)));
    fragment.append(item);
  }
  container.replaceChildren(fragment);
  if (focused) {
    // Restore keyboard focus after rebuilding rows; if a row disappears, use another control.
    const buttons = [...container.querySelectorAll('button:not(:disabled)')];
    const match = buttons.find(node => node.dataset.id === focused.id && node.dataset.action === focused.action);
    (match ?? buttons.find(node => node.dataset.id === focused.id) ?? buttons[0]
      ?? document.querySelector('#close-cart'))?.focus();
  }
}
