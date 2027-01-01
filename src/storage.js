import { normalizeCart } from './store.js';

export const STORAGE_KEY = 'amazon-clone-demo.cart.v1';

// Null means the saved state is inaccessible or malformed; a missing key
// or a valid empty object is instead a known empty cart.
export function readStoredCart(storage, products) {
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return new Map();
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizeCart(parsed, products);
  } catch {
    return null;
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
