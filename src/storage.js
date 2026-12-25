import { normalizeCart } from './store.js';

export const STORAGE_KEY = 'amazon-clone-demo.cart.v1';

export function loadCart(storage, products) {
  try {
    return normalizeCart(JSON.parse(storage.getItem(STORAGE_KEY)), products);
  } catch {
    return new Map();
  }
}

export function saveCart(storage, cart) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(cart)));
    return true;
  } catch {
    return false;
  }
}
