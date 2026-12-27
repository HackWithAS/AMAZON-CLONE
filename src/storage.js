import { normalizeCart } from './store.js';

export const STORAGE_KEY = 'amazon-clone-demo.cart.v1';

// Null means storage could not be accessed; an empty map is a valid stored state.
export function readStoredCart(storage, products) {
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  try {
    return normalizeCart(JSON.parse(raw), products);
  } catch {
    return new Map();
  }
}

export function loadCart(storage, products) {
  return readStoredCart(storage, products) ?? new Map();
}

export function saveCart(storage, cart) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(cart)));
    return true;
  } catch {
    return false;
  }
}
