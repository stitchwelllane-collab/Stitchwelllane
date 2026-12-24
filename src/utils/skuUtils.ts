import { CATEGORY_SEARCH_SYNONYMS, getCategoryLabel, getProductCategories } from '../data/categories.ts';

export const GENDER_SKU_CODES: Record<string, string> = {
  women: 'W',
  womens: 'W',
  w: 'W',
  female: 'W',
  men: 'M',
  mens: 'M',
  m: 'M',
  male: 'M',
  unisex: 'U',
  u: 'U',
};

/** Maps every Stitchwell Lane category key and common alias to its short SKU code. */
export const CATEGORY_SKU_CODES: Record<string, string> = {
  'festive-kurtas': 'KS',
  'kurta-set': 'KS',
  'kurta-sets': 'KS',
  kurta: 'KS',
  ethnic: 'KS',
  womens: 'KS',
  kurti: 'KT',
  kurtis: 'KT',
  saree: 'SR',
  sarees: 'SR',
  lehenga: 'LH',
  lehengas: 'LH',
  choli: 'CH',
  gown: 'GW',
  gowns: 'GW',
  shirts: 'SH',
  shirt: 'SH',
  mens: 'SH',
  jeans: 'JN',
  tshirts: 'TS',
  't-shirt': 'TS',
  tshirt: 'TS',
  dupatta: 'DP',
  accessories: 'DP',
  'sharara-plazzo': 'PS',
  'palazzo-suit': 'PS',
  palazzo: 'PS',
  sharara: 'PS',
  'cord-set': 'CS',
  'co-ord': 'CS',
  trousers: 'TR',
  dresses: 'DR',
  dress: 'DR',
  jackets: 'JK',
  jacket: 'JK',
  western: 'WW',
};

export function normalizeSkuCode(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-');
}

export function normalizeSupplierProductCode(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

export function getGenderSkuCode(gender?: string | null): string {
  const key = String(gender || 'women').trim().toLowerCase();
  return GENDER_SKU_CODES[key] || 'W';
}

export function getCategorySkuCode(category?: string | null): string {
  const key = String(category || 'ethnic').trim().toLowerCase();
  if (CATEGORY_SKU_CODES[key]) return CATEGORY_SKU_CODES[key];
  const compact = key.replace(/[^a-z0-9]/g, '');
  if (compact.length >= 2) return compact.slice(0, 2).toUpperCase();
  return 'PR';
}

export function buildSkuPrefix(gender?: string | null, category?: string | null): string {
  return `SL-${getGenderSkuCode(gender)}-${getCategorySkuCode(category)}-`;
}

export interface SearchableAdminProduct {
  id?: string;
  name?: string;
  slug?: string;
  sku?: string;
  barcode?: string;
  supplierId?: string;
  supplierName?: string;
  supplierProductCode?: string;
  category?: string;
  categories?: string[];
  material?: string;
  fabricComposition?: string;
  occasion?: string;
  colors?: { name?: string }[];
}

export interface SearchableSupplierRef {
  id: string;
  name?: string;
  shopName?: string;
  marketLocation?: string;
  city?: string;
}

export interface SearchableBatchRef {
  productId?: string;
  productCode?: string;
  supplierId?: string;
  supplierName?: string;
  supplierProductCode?: string;
  shopName?: string;
  marketLocation?: string;
}

/**
 * Shared admin search matcher for Products & Catalog, Inventory & Stock, and Suppliers & Batches.
 * Matches: Internal SKU, Supplier Original Product Code, Product Name, Supplier Name, Category, Colour.
 */
export function matchesAdminProductSearch(
  product: SearchableAdminProduct,
  rawQuery?: string,
  suppliers: SearchableSupplierRef[] = [],
  batches: SearchableBatchRef[] = []
): boolean {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;

  const normSku = normalizeSkuCode(product.sku);
  const parts: string[] = [
    product.id || '',
    product.name || '',
    product.slug || '',
    product.sku || '',
    product.barcode || '',
    product.supplierId || '',
    product.supplierName || '',
    product.supplierProductCode || '',
    product.material || '',
    product.fabricComposition || '',
    product.occasion || '',
  ];

  if (Array.isArray(product.colors)) {
    for (const c of product.colors) {
      if (c?.name) parts.push(c.name);
    }
  }

  for (const catKey of getProductCategories(product)) {
    parts.push(catKey, getCategoryLabel(catKey));
    const syns = CATEGORY_SEARCH_SYNONYMS[catKey];
    if (syns) parts.push(...syns);
  }

  if (product.supplierId && suppliers.length > 0) {
    const sup = suppliers.find((s) => s.id === product.supplierId);
    if (sup) {
      parts.push(sup.name || '', sup.shopName || '', sup.marketLocation || '', sup.city || '');
    }
  }

  if (batches.length > 0) {
    for (const b of batches) {
      if (b.productId === product.id || (normSku && normalizeSkuCode(b.productCode) === normSku)) {
        parts.push(
          b.supplierName || '',
          b.supplierProductCode || '',
          b.shopName || '',
          b.marketLocation || ''
        );
      }
    }
  }

  const haystack = parts.join(' ').toLowerCase();
  if (haystack.includes(q)) return true;

  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  return tokens.length > 1 && tokens.every((tok) => haystack.includes(tok));
}
