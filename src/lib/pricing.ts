import type { Product } from '@prisma/client';

// must mirror the frontend (assets/store.js)
const WEIGHTS: Record<string, number> = { '100g': 1, '250g': 2.3, '500g': 4.2 };
function mult(w: string): number {
  return WEIGHTS[w] ?? 1;
}

/** Server-authoritative unit price for a product at a chosen weight. */
export function unitPrice(product: Product, weight: string): number {
  if (weight === product.weight) return product.price;
  return Math.round((product.price * mult(weight)) / mult(product.weight) / 5) * 5;
}

export interface Promo {
  type: 'percent' | 'flat' | 'ship';
  value: number;
  min: number;
  label: string;
}
export const PROMOS: Record<string, Promo> = {
  WELCOME10: { type: 'percent', value: 10, min: 399, label: '10% off' },
  SAVE150: { type: 'flat', value: 150, min: 999, label: '₹150 off' },
  FREESHIP: { type: 'ship', value: 0, min: 0, label: 'Free shipping' },
};

export interface Totals {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  promoApplied: string | null;
}

/** Compute totals server-side. Never trust client-sent prices. */
export function computeTotals(subtotal: number, promoCodeRaw?: string): Totals {
  const code = (promoCodeRaw || '').trim().toUpperCase();
  const promo = code ? PROMOS[code] : undefined;

  let shipping = subtotal === 0 ? 0 : subtotal >= 599 ? 0 : 49;
  let discount = 0;
  let promoApplied: string | null = null;

  if (promo && subtotal >= promo.min) {
    promoApplied = code;
    if (promo.type === 'percent') discount = Math.round((subtotal * promo.value) / 100);
    else if (promo.type === 'flat') discount = promo.value;
    else if (promo.type === 'ship') shipping = 0;
  }
  discount = Math.min(discount, subtotal);

  return { subtotal, discount, shipping, total: Math.max(0, subtotal - discount + shipping), promoApplied };
}
