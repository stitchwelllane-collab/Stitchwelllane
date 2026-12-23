import { useShop } from '../context/ShopContext';
import { Product } from '../types';

/**
 * Live products for the photo sections of the site (home tiles, hero, about, our work).
 * Uses only what is in the admin panel right now, so a deleted product disappears everywhere.
 * Featured products come first.
 */
export function useShowcase(count = 4): Product[] {
  const { products } = useShop();
  const withPhotos = products.filter((p) => Array.isArray(p.images) && p.images.length > 0);
  const ordered = [...withPhotos.filter((p) => p.isFeatured), ...withPhotos.filter((p) => !p.isFeatured)];
  return ordered.slice(0, count);
}

/** Main photo of the n-th showcase product (wraps around); empty string when there are none. */
export function showcaseImage(list: Product[], n: number): string {
  if (!list.length) return '';
  return list[n % list.length].images[0] || '';
}

export function shortTitle(p: Product): string {
  return p.name.replace(/^Pur(e)?\s+/i, '').split(',')[0].trim();
}
