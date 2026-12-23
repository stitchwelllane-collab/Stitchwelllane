export type ProductCategoryKey =
  | 'saree'
  | 'choli'
  | 'lehenga'
  | 'western'
  | 'sharara-plazzo'
  | 'kurti'
  | 'gown'
  | 'cord-set'
  | 'shirts'
  | 'trousers'
  | 'dresses'
  | 'ethnic'
  | 'festive-kurtas'
  | 'tshirts'
  | 'jackets'
  | 'womens'
  | 'mens'
  | 'accessories';

export type ProductGenderKey = 'men' | 'women' | 'unisex';

export interface CategoryDefinition {
  key: ProductCategoryKey;
  label: string;
  genders: ProductGenderKey[];
  sortOrder: number;
  showInShopSidebar: boolean;
}

/** Single source of truth for all storefront, admin, and app categories. */
export const CATEGORIES: CategoryDefinition[] = [
  { key: 'saree', label: 'Saree', genders: ['women'], sortOrder: 1, showInShopSidebar: true },
  { key: 'choli', label: 'Choli', genders: ['women'], sortOrder: 2, showInShopSidebar: true },
  { key: 'western', label: 'Western Wear', genders: ['women'], sortOrder: 3, showInShopSidebar: true },
  { key: 'sharara-plazzo', label: 'Sharara & Plazzo', genders: ['women'], sortOrder: 4, showInShopSidebar: true },
  { key: 'kurti', label: 'Kurti', genders: ['women'], sortOrder: 5, showInShopSidebar: true },
  { key: 'gown', label: 'Gown', genders: ['women'], sortOrder: 6, showInShopSidebar: true },
  { key: 'cord-set', label: 'Cord Set', genders: ['women'], sortOrder: 7, showInShopSidebar: true },
  { key: 'lehenga', label: 'Lehenga', genders: ['women'], sortOrder: 8, showInShopSidebar: true },
  { key: 'shirts', label: 'Shirts & Overshirts', genders: ['men', 'women', 'unisex'], sortOrder: 9, showInShopSidebar: true },
  { key: 'trousers', label: 'Trousers & Pants', genders: ['men', 'women', 'unisex'], sortOrder: 10, showInShopSidebar: true },
  { key: 'dresses', label: 'Dresses & Midi', genders: ['women'], sortOrder: 11, showInShopSidebar: true },
  { key: 'ethnic', label: 'Ethnic Wear', genders: ['men', 'women', 'unisex'], sortOrder: 12, showInShopSidebar: true },
  { key: 'festive-kurtas', label: 'Festive Kurtas', genders: ['men', 'women', 'unisex'], sortOrder: 13, showInShopSidebar: true },
  { key: 'tshirts', label: 'Supima T-Shirts', genders: ['men', 'women', 'unisex'], sortOrder: 14, showInShopSidebar: true },
  { key: 'jackets', label: 'Blazers & Outerwear', genders: ['men', 'women', 'unisex'], sortOrder: 15, showInShopSidebar: true },
  { key: 'womens', label: "Women's Wear", genders: ['women'], sortOrder: 16, showInShopSidebar: false },
  { key: 'mens', label: "Men's Wear", genders: ['men'], sortOrder: 17, showInShopSidebar: false },
  { key: 'accessories', label: 'Accessories / Dupatta', genders: ['men', 'women', 'unisex'], sortOrder: 18, showInShopSidebar: false },
];

export const WOMEN_ONLY_NEW_CATEGORY_KEYS: ReadonlySet<string> = new Set([
  'saree',
  'choli',
  'lehenga',
  'western',
  'sharara-plazzo',
  'kurti',
  'gown',
  'cord-set',
]);

const CATEGORY_BY_KEY = new Map<string, CategoryDefinition>(CATEGORIES.map((c) => [c.key, c]));

export function isValidCategoryKey(key: unknown): key is ProductCategoryKey {
  return typeof key === 'string' && CATEGORY_BY_KEY.has(key);
}

export function getCategoryLabel(key?: string): string {
  if (!key) return 'Collection';
  const found = CATEGORY_BY_KEY.get(key);
  if (found) return found.label;
  return key
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function isCategoryVisibleForGender(key: string, gender: string): boolean {
  if (gender === 'men' && WOMEN_ONLY_NEW_CATEGORY_KEYS.has(key)) return false;
  return true;
}

export function getDefaultGenderForCategory(key: string): ProductGenderKey | null {
  const found = CATEGORY_BY_KEY.get(key);
  if (!found) return null;
  if (found.genders.length === 1 && found.genders[0] === 'women') return 'women';
  if (found.genders.length === 1 && found.genders[0] === 'men') return 'men';
  return null;
}

export function getShopSidebarCategories(gender: string): CategoryDefinition[] {
  return [...CATEGORIES]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((c) => c.showInShopSidebar && isCategoryVisibleForGender(c.key, gender));
}

export function normalizeProductCategories(
  primary: unknown,
  extras?: unknown
): ProductCategoryKey[] {
  const out: ProductCategoryKey[] = [];
  const pushValid = (v: unknown) => {
    if (isValidCategoryKey(v) && !out.includes(v)) out.push(v);
  };
  pushValid(primary);
  if (Array.isArray(extras)) {
    for (const item of extras) pushValid(item);
  }
  return out;
}

export function getProductCategories(product: {
  category?: unknown;
  categories?: unknown;
}): ProductCategoryKey[] {
  return normalizeProductCategories(product?.category, product?.categories);
}

export function productMatchesCategory(
  product: { category?: unknown; categories?: unknown },
  categoryKey?: string
): boolean {
  if (!categoryKey || categoryKey === 'all') return true;
  return getProductCategories(product).includes(categoryKey as ProductCategoryKey);
}

/** Synonyms and related-category terms matched when a customer searches by category or style. */
export const CATEGORY_SEARCH_SYNONYMS: Record<string, string[]> = {
  'sharara-plazzo': ['sharara', 'plazzo', 'palazzo', 'gharara', 'farshi', 'ethnic', 'kurti', 'kurta', 'suit'],
  kurti: ['kurti', 'kurta', 'kurtas', 'ethnic', 'festive', 'palazzo', 'plazzo', 'suit', 'anarkali'],
  gown: ['gown', 'gowns', 'anarkali', 'dress', 'dresses', 'midi', 'maxi', 'evening dress'],
  'cord-set': ['cord set', 'cord', 'co-ord', 'coord', 'co ord', 'matching set', 'two piece', 'western'],
  saree: ['saree', 'sarees', 'sari', 'saris', 'drape', 'ready to wear saree'],
  choli: ['choli', 'lehenga', 'lehanga', 'lehenga choli', 'ghagra', 'chaniya', 'bridal'],
  lehenga: ['lehenga', 'lehanga', 'lehenga choli', 'lehanga choli', 'ghagra', 'chaniya', 'bridal', 'choli'],
  western: ['western', 'western wear', 'top', 'tops', 'crop top', 'jumpsuit', 'cord set', 'co-ord', 'coord', 'dress', 'dresses'],
  ethnic: ['ethnic', 'ethnic wear', 'traditional', 'festive', 'kurta', 'kurtas', 'kurti', 'anarkali', 'palazzo', 'plazzo', 'sharara', 'suit', 'salwar', 'kaftan'],
  'festive-kurtas': ['festive kurtas', 'festive kurta', 'festive', 'kurta', 'kurtas', 'kurti', 'ethnic', 'ethnic wear', 'celebration'],
  dresses: ['dress', 'dresses', 'midi', 'gown', 'maxi', 'western'],
  shirts: ['shirt', 'shirts', 'overshirt', 'top'],
  trousers: ['trouser', 'trousers', 'pant', 'pants', 'palazzo', 'plazzo', 'bottom'],
  tshirts: ['tshirt', 't-shirt', 'tee', 'tees', 'supima'],
  jackets: ['jacket', 'jackets', 'blazer', 'blazers', 'outerwear', 'koti', 'shrug'],
  accessories: ['accessory', 'accessories', 'dupatta', 'stole', 'scarf'],
  womens: ['women', 'womens', 'ladies'],
  mens: ['men', 'mens'],
};

export function productMatchesSearchQuery(
  product: {
    name?: string;
    description?: string;
    shortSummary?: string;
    fabricComposition?: string;
    occasion?: string;
    category?: string;
    categories?: string[];
    sku?: string;
    barcode?: string;
  },
  rawQuery?: string
): boolean {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;

  const assignedCats = getProductCategories(product);
  const parts: string[] = [
    product.name || '',
    product.shortSummary || '',
    product.description || '',
    product.fabricComposition || '',
    product.occasion || '',
    product.sku || '',
    product.barcode || '',
  ];

  for (const catKey of assignedCats) {
    parts.push(catKey, getCategoryLabel(catKey));
    const syns = CATEGORY_SEARCH_SYNONYMS[catKey];
    if (syns) parts.push(...syns);
  }

  const haystack = parts.join(' ').toLowerCase();
  if (haystack.includes(q)) return true;

  // Multi-word queries (e.g., "sharara suit" or "kurti set") match if every word is present
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  return tokens.length > 1 && tokens.every((tok) => haystack.includes(tok));
}
