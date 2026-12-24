import {
  BatchCostEdit,
  BatchEditFieldKey,
  FinderOrderLink,
  Order,
  Product,
  ProductFinderRecord,
  ProductVariantSize,
  ProfitSettings,
  PurchaseBatch,
  PurchaseBatchItem,
  StockMovement,
  StockMovementType,
  Supplier,
} from '../types.ts';
import { getEffectiveGstRate } from '../data/tax.ts';
import {
  buildSkuPrefix,
  normalizeSkuCode,
  normalizeSupplierProductCode,
} from '../utils/skuUtils.ts';

export interface InventoryStoreLike {
  products: Product[];
  orders: Order[];
  suppliers?: Supplier[];
  purchaseBatches?: PurchaseBatch[];
  stockMovements?: StockMovement[];
  batchCostEdits?: BatchCostEdit[];
  profitSettings?: ProfitSettings;
}

export const DEFAULT_PROFIT_SETTINGS: ProfitSettings = {
  paymentFeePercent: 0,
  gstOnFeePercent: 0,
  shippingCostPerOrder: 0,
  packagingCostPerOrder: 0,
  returnAllowancePercent: 0,
  claimPurchaseGstInputCredit: false,
  purchaseGstRatePercent: 0,
};

export function sanitizeProfitSettings(raw: any): ProfitSettings {
  const clampPct = (v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(100, Math.round(n * 100) / 100);
  };
  const clampAmt = (v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.round(n * 100) / 100;
  };
  return {
    paymentFeePercent: clampPct(raw?.paymentFeePercent),
    gstOnFeePercent: clampPct(raw?.gstOnFeePercent),
    shippingCostPerOrder: clampAmt(raw?.shippingCostPerOrder),
    packagingCostPerOrder: clampAmt(raw?.packagingCostPerOrder),
    returnAllowancePercent: clampPct(raw?.returnAllowancePercent),
    claimPurchaseGstInputCredit: Boolean(raw?.claimPurchaseGstInputCredit),
    purchaseGstRatePercent: clampPct(raw?.purchaseGstRatePercent),
    updatedAt: raw?.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

export function isProfitSettingsEmpty(s: ProfitSettings): boolean {
  return (
    s.paymentFeePercent === 0 &&
    s.gstOnFeePercent === 0 &&
    s.shippingCostPerOrder === 0 &&
    s.packagingCostPerOrder === 0 &&
    s.returnAllowancePercent === 0 &&
    !s.claimPurchaseGstInputCredit
  );
}

export interface NetUnitProfitBreakdown {
  gstRatePercent: number;
  taxInclusiveMode: boolean;
  taxableValue: number;
  gstAmount: number;
  amountCustomerPays: number;
  costBasis: number;
  gatewayFee: number;
  shipping: number;
  packaging: number;
  returnAllow: number;
  netProfitExact: number;
  netProfitPerUnit: number;
  netMarginPercent: number;
}

/**
 * Estimates net profit & margin % per single piece using the store's active GST slab rules
 * (src/data/tax.ts: listed product prices are GST-exclusive, added at checkout unless gstInclusive=true).
 */
export function computeNetUnitProfitBreakdown(
  sellingPrice: number,
  avgCostPerUnit: number,
  settings: ProfitSettings,
  options?: { gstInclusive?: boolean; gstRatePercent?: number }
): NetUnitProfitBreakdown {
  const gstRatePercent = getEffectiveGstRate(sellingPrice, options?.gstRatePercent);
  const taxInclusiveMode = Boolean(options?.gstInclusive);

  const taxableValue = taxInclusiveMode
    ? sellingPrice / (1 + gstRatePercent / 100)
    : sellingPrice;
  const gstAmount = taxInclusiveMode
    ? sellingPrice - taxableValue
    : taxableValue * (gstRatePercent / 100);
  const amountCustomerPays = taxInclusiveMode
    ? sellingPrice
    : taxableValue + gstAmount;

  const costBasis =
    settings.claimPurchaseGstInputCredit && settings.purchaseGstRatePercent > 0
      ? avgCostPerUnit / (1 + settings.purchaseGstRatePercent / 100)
      : avgCostPerUnit;

  const gatewayFee =
    amountCustomerPays *
    (settings.paymentFeePercent / 100) *
    (1 + settings.gstOnFeePercent / 100);
  const shipping = settings.shippingCostPerOrder;
  const packaging = settings.packagingCostPerOrder;
  const returnAllow = taxableValue * (settings.returnAllowancePercent / 100);
  const netProfitExact = taxableValue - costBasis - gatewayFee - shipping - packaging - returnAllow;
  const netProfitPerUnit = Math.round(netProfitExact);
  const netMarginPercent =
    taxableValue > 0 ? Math.round((netProfitExact / taxableValue) * 1000) / 10 : 0;

  return {
    gstRatePercent,
    taxInclusiveMode,
    taxableValue,
    gstAmount,
    amountCustomerPays,
    costBasis,
    gatewayFee,
    shipping,
    packaging,
    returnAllow,
    netProfitExact,
    netProfitPerUnit,
    netMarginPercent,
  };
}

export const LOW_STOCK_THRESHOLD = 5;

const ADMIN_PRIVATE_PRODUCT_KEYS = [
  'supplier',
  'suppliers',
  'supplierId',
  'supplierName',
  'supplierProductCode',
  'skuGenerationMode',
  'shopName',
  'marketLocation',
  'supplierMobile',
  'purchasePrice',
  'additionalCosts',
  'totalLandedCost',
  'landedCostPerUnit',
  'purchaseDate',
  'purchaseBatches',
  'batches',
  'stockMovements',
  'movements',
  'profit',
  'profitPerUnit',
  'realizedProfit',
  'marginPercent',
  'stockValuation',
  'netProfitPerUnit',
  'netMarginPercent',
  'netProfitSold',
  'profitSettings',
];

export function ensureInventoryCollections(store: InventoryStoreLike): void {
  if (!Array.isArray(store.suppliers)) store.suppliers = [];
  if (!Array.isArray(store.purchaseBatches)) store.purchaseBatches = [];
  if (!Array.isArray(store.stockMovements)) store.stockMovements = [];
  if (!Array.isArray(store.batchCostEdits)) store.batchCostEdits = [];
  if (!Array.isArray(store.products)) store.products = [];
  if (!Array.isArray(store.orders)) store.orders = [];
}

export function parseValidatedBatchMoney(raw: unknown, label: string): number {
  if (raw === null || raw === undefined || raw === '') {
    throw new Error(`${label} is required`);
  }
  const str = String(raw).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new Error(`${label} must be a non-negative number with at most 2 decimals`);
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`${label} must be 0 or greater`);
  }
  return Math.round(num * 100) / 100;
}

export function computeBatchTotals(buyPerPc: number, extra: number, quantityPurchased: number) {
  const qty = Math.max(1, Math.round(Number(quantityPurchased) || 0));
  const totalLandedCost = Math.round((buyPerPc * qty + extra) * 100) / 100;
  const landedCostPerUnit = Number((totalLandedCost / qty).toFixed(4));
  return { totalLandedCost, landedCostPerUnit };
}

export class BatchVersionConflictError extends Error {
  currentBatch: PurchaseBatch;
  constructor(message: string, currentBatch: PurchaseBatch) {
    super(message);
    this.name = 'BatchVersionConflictError';
    this.currentBatch = currentBatch;
  }
}

export function normalizeSku(value: string | undefined | null): string {
  return normalizeSkuCode(value);
}

export function ensureVariantIds(productId: string, sizes: ProductVariantSize[]): ProductVariantSize[] {
  const shortId = String(productId || 'prod').replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase() || 'PROD';
  const seen = new Set<string>();
  return sizes.map((s, idx) => {
    const cleanSize = String(s.size || 'STD').trim();
    const stock = Math.max(0, Math.round(Number(s.stock) || 0));
    if (s.variantId && String(s.variantId).trim()) {
      const existing = String(s.variantId).trim();
      seen.add(existing);
      return { ...s, size: cleanSize, stock, variantId: existing };
    }
    const sizeSlug = cleanSize.toUpperCase().replace(/[^A-Z0-9]+/g, '') || `SZ${idx + 1}`;
    let candidate = `VAR-${shortId}-${sizeSlug}`;
    let suffix = 2;
    while (seen.has(candidate)) {
      candidate = `VAR-${shortId}-${sizeSlug}-${suffix}`;
      suffix += 1;
    }
    seen.add(candidate);
    return { ...s, size: cleanSize, stock, variantId: candidate };
  });
}

/**
 * Generates a unique, sequential structured SKU in format SL-[GENDER]-[CATEGORY]-[SEQUENCE]
 * e.g. SL-W-KS-0001, SL-W-KT-0002, SL-M-SH-0003, SL-W-SR-0004.
 * Guaranteed unique against all existing products (sku & barcode) and purchase batches.
 */
export function generateStructuredSku(
  products: Product[],
  gender?: string | null,
  category?: string | null,
  batches: PurchaseBatch[] = []
): string {
  const prefix = buildSkuPrefix(gender, category);
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`^${escaped}(\\d+)$`);
  let maxNum = 0;
  const existing = new Set<string>();

  const scan = (raw?: string) => {
    const code = normalizeSku(raw);
    if (!code) return;
    existing.add(code);
    const match = rx.exec(code);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  };

  for (const p of products) {
    scan(p.sku);
    scan(p.barcode);
  }
  for (const b of batches) {
    scan(b.productCode);
  }

  let next = maxNum + 1;
  while (existing.has(`${prefix}${String(next).padStart(4, '0')}`)) {
    next += 1;
  }
  return `${prefix}${String(next).padStart(4, '0')}`;
}

export function totalProductStock(product: Product): number {
  if (!Array.isArray(product.sizes) || product.sizes.length === 0) return 0;
  return product.sizes.reduce((sum, s) => sum + Math.max(0, Number(s.stock) || 0), 0);
}

export function generateNextSku(products: Product[], batches: PurchaseBatch[] = []): string {
  let maxNum = 0;
  const scan = (raw?: string) => {
    const sku = normalizeSku(raw);
    const match = /^SWL-(\d+)$/.exec(sku);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  };
  for (const p of products) {
    scan(p.sku);
    scan(p.barcode);
  }
  for (const b of batches) {
    scan(b.productCode);
  }
  let next = maxNum + 1;
  const existing = new Set<string>(
    products.flatMap((p) => [normalizeSku(p.sku), normalizeSku(p.barcode)]).filter(Boolean)
  );
  while (existing.has(`SWL-${String(next).padStart(3, '0')}`)) {
    next += 1;
  }
  return `SWL-${String(next).padStart(3, '0')}`;
}

export function findDuplicateSkuProduct(
  products: Product[],
  sku: string,
  excludeProductId?: string
): Product | undefined {
  const target = normalizeSku(sku);
  if (!target) return undefined;
  return products.find((p) => {
    if (excludeProductId && p.id === excludeProductId) return false;
    return normalizeSku(p.sku) === target || (p.barcode ? normalizeSku(p.barcode) === target : false);
  });
}

export function sanitizePublicProduct(p: Product): Product {
  const copy = { ...p } as Record<string, unknown>;
  for (const key of ADMIN_PRIVATE_PRODUCT_KEYS) {
    delete copy[key];
  }
  return copy as unknown as Product;
}

export function generateNextSupplierId(suppliers: Supplier[]): string {
  let maxNum = 0;
  for (const s of suppliers) {
    const m = /^SUP-(\d+)$/i.exec(s.id || '');
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `SUP-${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateNextBatchId(batches: PurchaseBatch[]): string {
  let maxNum = 0;
  for (const b of batches) {
    const m = /^BATCH-(\d+)$/i.exec(b.id || '');
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `BATCH-${String(maxNum + 1).padStart(4, '0')}`;
}

function adjustProductSizesStock(
  product: Product,
  delta: number,
  targetSize?: string,
  sizeBreakdown?: ProductVariantSize[]
): void {
  if (!Array.isArray(product.sizes) || product.sizes.length === 0) {
    product.sizes = [{ size: targetSize || 'Free Size', stock: Math.max(0, delta) }];
    return;
  }

  if (sizeBreakdown && sizeBreakdown.length > 0 && delta > 0) {
    for (const item of sizeBreakdown) {
      const qty = Math.max(0, Math.round(Number(item.stock) || 0));
      if (!qty) continue;
      const existing = product.sizes.find(
        (s) => s.size.toLowerCase() === String(item.size || '').trim().toLowerCase()
      );
      if (existing) {
        existing.stock = Math.max(0, (Number(existing.stock) || 0) + qty);
      } else {
        product.sizes.push({ size: item.size, stock: qty });
      }
    }
    return;
  }

  if (targetSize) {
    const found = product.sizes.find(
      (s) => s.size.toLowerCase() === targetSize.trim().toLowerCase()
    );
    if (found) {
      found.stock = Math.max(0, (Number(found.stock) || 0) + delta);
      return;
    }
    if (delta > 0) {
      product.sizes.push({ size: targetSize.trim(), stock: delta });
      return;
    }
  }

  if (delta >= 0) {
    // Spread or add to primary size
    product.sizes[0].stock = Math.max(0, (Number(product.sizes[0].stock) || 0) + delta);
  } else {
    let remainingToRemove = Math.abs(delta);
    // Deduct from sizes with largest stock first
    const ordered = [...product.sizes].sort((a, b) => (b.stock || 0) - (a.stock || 0));
    for (const s of ordered) {
      if (remainingToRemove <= 0) break;
      const take = Math.min(Math.max(0, Number(s.stock) || 0), remainingToRemove);
      s.stock = Math.max(0, (Number(s.stock) || 0) - take);
      remainingToRemove -= take;
    }
  }
}

export interface CreatePurchaseBatchInput {
  productId: string;
  supplierId: string;
  supplierProductCode?: string;
  invoiceNumber?: string;
  purchaseDate?: string;
  quantityPurchased: number;
  purchasePrice: number;
  additionalCosts?: number;
  gstRate?: number;
  gstAmount?: number;
  paymentStatus?: 'paid' | 'partial' | 'unpaid';
  paidAmount?: number;
  idempotencyKey?: string;
  sizeBreakdown?: ProductVariantSize[];
  size?: string;
  notes?: string;
}

export function computeBatchCombinedTotal(batch: PurchaseBatch): {
  totalLandedCost: number;
  landedCostPerUnit: number;
  totalUnits: number;
} {
  const baseTotal = Math.round((Number(batch.purchasePrice) * Math.max(0, Number(batch.quantityPurchased)) + Number(batch.additionalCosts || 0)) * 100) / 100;
  const extraItemsTotal = Array.isArray(batch.items)
    ? batch.items.reduce((acc, it) => acc + (Number(it.totalLandedCost) || 0), 0)
    : 0;
  const extraUnits = Array.isArray(batch.items)
    ? batch.items.reduce((acc, it) => acc + Math.max(0, Number(it.quantityPurchased) || 0), 0)
    : 0;
  const totalLandedCost = Math.round((baseTotal + extraItemsTotal) * 100) / 100;
  const totalUnits = Math.max(1, Math.round(Number(batch.quantityPurchased) || 0) + extraUnits);
  const landedCostPerUnit = Number((baseTotal / Math.max(1, Math.round(Number(batch.quantityPurchased) || 0))).toFixed(4));
  return { totalLandedCost, landedCostPerUnit, totalUnits };
}

export function getBatchPaidAndOutstanding(batch: PurchaseBatch): { paidAmount: number; outstanding: number; status: 'paid' | 'partial' | 'unpaid' } {
  if (batch.status === 'cancelled') {
    return { paidAmount: 0, outstanding: 0, status: 'paid' };
  }
  const total = Math.max(0, Number(batch.totalLandedCost) || 0);
  if (batch.paymentStatus === 'paid') {
    return { paidAmount: total, outstanding: 0, status: 'paid' };
  }
  if (batch.paymentStatus === 'unpaid') {
    const paid = Math.max(0, Math.min(total, Number(batch.paidAmount) || 0));
    return { paidAmount: paid, outstanding: Math.round((total - paid) * 100) / 100, status: paid > 0 ? 'partial' : 'unpaid' };
  }
  if (batch.paymentStatus === 'partial') {
    const paid = Math.max(0, Math.min(total, Number(batch.paidAmount) || 0));
    const rem = Math.round((total - paid) * 100) / 100;
    return { paidAmount: paid, outstanding: rem, status: rem <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid' };
  }
  // Legacy batches without explicit paymentStatus default to paid so existing 39 records do not show false dues
  return { paidAmount: total, outstanding: 0, status: 'paid' };
}

export function createPurchaseBatch(
  store: InventoryStoreLike,
  input: CreatePurchaseBatchInput,
  actor = 'admin'
): PurchaseBatch {
  ensureInventoryCollections(store);
  // Idempotency guard to prevent accidental duplicate inventory entries from double-clicks/retries
  const cleanKey = input.idempotencyKey ? String(input.idempotencyKey).trim() : '';
  if (cleanKey) {
    const existing = store.purchaseBatches!.find((b) => b.idempotencyKey === cleanKey);
    if (existing) {
      throw new Error(`Duplicate batch submission blocked (already recorded as ${existing.id}).`);
    }
  }

  const product = store.products.find((p) => p.id === input.productId);
  if (!product) throw new Error('Product not found');
  const supplier = store.suppliers!.find((s) => s.id === input.supplierId);
  if (!supplier) throw new Error('Supplier not found');

  const sizeSum = Array.isArray(input.sizeBreakdown)
    ? input.sizeBreakdown.reduce((acc, s) => acc + Math.max(0, Math.round(Number(s.stock) || 0)), 0)
    : 0;
  const qty = sizeSum > 0 ? sizeSum : Math.max(0, Math.round(Number(input.quantityPurchased) || 0));
  if (qty <= 0) throw new Error('Purchase quantity must be greater than 0');

  const purchasePrice = parseValidatedBatchMoney(input.purchasePrice ?? 0, 'Buy / Pc');
  const additionalCosts = parseValidatedBatchMoney(input.additionalCosts ?? 0, 'Extra');
  const { totalLandedCost, landedCostPerUnit } = computeBatchTotals(purchasePrice, additionalCosts, qty);
  const nowIso = new Date().toISOString();
  const purchaseDate = (input.purchaseDate || nowIso.slice(0, 10)).slice(0, 10);

  const gstRate =
    input.gstRate !== undefined && input.gstRate !== null && Number.isFinite(Number(input.gstRate))
      ? Math.max(0, Math.min(40, Math.round(Number(input.gstRate) * 100) / 100))
      : getEffectiveGstRate(product.price, product.gstRatePercent);
  const gstAmount =
    input.gstAmount !== undefined && input.gstAmount !== null && String(input.gstAmount) !== ''
      ? parseValidatedBatchMoney(input.gstAmount, 'GST Amount')
      : undefined;

  const paymentStatus: 'paid' | 'partial' | 'unpaid' | undefined =
    input.paymentStatus === 'paid' || input.paymentStatus === 'partial' || input.paymentStatus === 'unpaid'
      ? input.paymentStatus
      : undefined;
  const paidAmount =
    paymentStatus === 'paid'
      ? totalLandedCost
      : paymentStatus === 'unpaid'
      ? 0
      : input.paidAmount !== undefined && input.paidAmount !== null && String(input.paidAmount) !== ''
      ? Math.min(totalLandedCost, parseValidatedBatchMoney(input.paidAmount, 'Paid Amount'))
      : undefined;

  if (!product.sku) {
    product.sku = generateNextSku(store.products, store.purchaseBatches);
  }
  if (!product.barcode) {
    product.barcode = normalizeSku(product.sku);
  }

  const batch: PurchaseBatch = {
    id: generateNextBatchId(store.purchaseBatches!),
    productId: product.id,
    productCode: normalizeSku(product.sku),
    productName: product.name,
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierProductCode:
      normalizeSupplierProductCode(input.supplierProductCode || product.supplierProductCode) || undefined,
    shopName: supplier.shopName,
    marketLocation: supplier.marketLocation,
    supplierCity: supplier.city,
    supplierMobile: supplier.mobile,
    invoiceNumber: input.invoiceNumber ? String(input.invoiceNumber).trim().toUpperCase() : undefined,
    purchaseDate,
    quantityPurchased: qty,
    remainingQuantity: qty,
    purchasePrice,
    additionalCosts,
    totalLandedCost,
    landedCostPerUnit,
    sellingPriceSnapshot: product.price,
    gstRate,
    gstAmount,
    paymentStatus,
    paidAmount,
    status: 'active',
    items: [],
    idempotencyKey: cleanKey || undefined,
    sizeBreakdown: sizeSum > 0 ? input.sizeBreakdown!.filter((s) => (Number(s.stock) || 0) > 0) : undefined,
    notes: input.notes?.trim() || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
    costEditHistory: [],
  };

  store.purchaseBatches!.unshift(batch);
  adjustProductSizesStock(product, qty, input.size, batch.sizeBreakdown);

  const movement: StockMovement = {
    id: `MOV-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    productId: product.id,
    productCode: batch.productCode,
    productName: product.name,
    batchId: batch.id,
    supplierId: supplier.id,
    type: 'stock_in',
    quantityDelta: qty,
    size: input.size,
    unitCost: landedCostPerUnit,
    reason: `Purchase Batch ${batch.id} from ${supplier.name} (${supplier.shopName})`,
    createdBy: actor,
    createdAt: nowIso,
  };
  store.stockMovements!.unshift(movement);
  return batch;
}

export interface UpdateBatchCostsInput {
  buyPerPc?: unknown;
  extra?: unknown;
  expectedVersion?: string;
}

export function updatePurchaseBatchCosts(
  store: InventoryStoreLike,
  batchId: string,
  input: UpdateBatchCostsInput,
  actor = 'admin'
): { batch: PurchaseBatch; edits: BatchCostEdit[] } {
  ensureInventoryCollections(store);
  const batch = store.purchaseBatches!.find((b) => b.id === batchId);
  if (!batch) {
    throw new Error('Purchase batch not found');
  }

  const currentVersion = batch.updatedAt || batch.createdAt;
  if (input.expectedVersion !== undefined && input.expectedVersion !== currentVersion) {
    throw new BatchVersionConflictError(
      'This batch was modified in another session. Latest values have been loaded.',
      batch
    );
  }

  const hasBuy = input.buyPerPc !== undefined;
  const hasExtra = input.extra !== undefined;
  if (!hasBuy && !hasExtra) {
    throw new Error('Provide buyPerPc or extra to update');
  }

  const nextBuy = hasBuy ? parseValidatedBatchMoney(input.buyPerPc, 'Buy / Pc') : batch.purchasePrice;
  const nextExtra = hasExtra ? parseValidatedBatchMoney(input.extra, 'Extra') : batch.additionalCosts;
  const nowIso = new Date().toISOString();
  const edits: BatchCostEdit[] = [];

  if (nextBuy !== batch.purchasePrice) {
    edits.push({
      id: `EDIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      batchId: batch.id,
      field: 'purchasePrice',
      oldValue: batch.purchasePrice,
      newValue: nextBuy,
      editedAt: nowIso,
      editedBy: actor,
    });
  }
  if (nextExtra !== batch.additionalCosts) {
    edits.push({
      id: `EDIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      batchId: batch.id,
      field: 'additionalCosts',
      oldValue: batch.additionalCosts,
      newValue: nextExtra,
      editedAt: nowIso,
      editedBy: actor,
    });
  }

  if (edits.length > 0) {
    const { totalLandedCost, landedCostPerUnit } = computeBatchTotals(
      nextBuy,
      nextExtra,
      batch.quantityPurchased
    );
    batch.purchasePrice = nextBuy;
    batch.additionalCosts = nextExtra;
    batch.totalLandedCost = totalLandedCost;
    batch.landedCostPerUnit = landedCostPerUnit;
    batch.updatedAt = nowIso;
    if (!Array.isArray(batch.costEditHistory)) batch.costEditHistory = [];
    batch.costEditHistory.unshift(...edits);
    store.batchCostEdits!.unshift(...edits);
  }

  return { batch, edits };
}

export interface UpdatePurchaseBatchInput {
  purchasePrice?: unknown;
  buyPerPc?: unknown;
  additionalCosts?: unknown;
  extra?: unknown;
  quantityPurchased?: unknown;
  gstRate?: unknown;
  gstAmount?: unknown;
  supplierId?: unknown;
  supplierProductCode?: unknown;
  purchaseDate?: unknown;
  invoiceNumber?: unknown;
  paymentStatus?: unknown;
  paidAmount?: unknown;
  notes?: unknown;
  expectedVersion?: string;
}

/**
 * Full audited purchase batch editor. Never silently overwrites historical purchase data:
 * every changed field is appended to batch.costEditHistory and store.batchCostEdits.
 * Automatically adjusts product stock on quantity delta and recalculates landed cost.
 */
export function updatePurchaseBatch(
  store: InventoryStoreLike,
  batchId: string,
  input: UpdatePurchaseBatchInput,
  actor = 'admin'
): { batch: PurchaseBatch; edits: BatchCostEdit[] } {
  ensureInventoryCollections(store);
  const batch = store.purchaseBatches!.find((b) => b.id === batchId);
  if (!batch) throw new Error('Purchase batch not found');
  if (batch.status === 'cancelled') {
    throw new Error('Cancelled batches are locked to protect historical financial records.');
  }

  const currentVersion = batch.updatedAt || batch.createdAt;
  if (input.expectedVersion !== undefined && input.expectedVersion !== currentVersion) {
    throw new BatchVersionConflictError(
      'This batch was modified in another session. Latest values have been loaded.',
      batch
    );
  }

  const nowIso = new Date().toISOString();
  const edits: BatchCostEdit[] = [];
  const pushEdit = (field: BatchEditFieldKey, oldValue: number | string, newValue: number | string, note?: string) => {
    edits.push({
      id: `EDIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      batchId: batch.id,
      field,
      oldValue,
      newValue,
      editedAt: nowIso,
      editedBy: actor,
      note,
    });
  };

  let costChanged = false;
  const rawBuy = input.purchasePrice !== undefined ? input.purchasePrice : input.buyPerPc;
  if (rawBuy !== undefined) {
    const nextBuy = parseValidatedBatchMoney(rawBuy, 'Buy / Pc');
    if (nextBuy !== batch.purchasePrice) {
      pushEdit('purchasePrice', batch.purchasePrice, nextBuy);
      batch.purchasePrice = nextBuy;
      costChanged = true;
    }
  }

  const rawExtra = input.additionalCosts !== undefined ? input.additionalCosts : input.extra;
  if (rawExtra !== undefined) {
    const nextExtra = parseValidatedBatchMoney(rawExtra, 'Extra');
    if (nextExtra !== batch.additionalCosts) {
      pushEdit('additionalCosts', batch.additionalCosts, nextExtra);
      batch.additionalCosts = nextExtra;
      costChanged = true;
    }
  }

  if (input.quantityPurchased !== undefined) {
    const nextQty = Math.round(Number(input.quantityPurchased));
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      throw new Error('Quantity purchased must be a positive whole number');
    }
    const delta = nextQty - batch.quantityPurchased;
    if (delta !== 0) {
      const nextRemaining = batch.remainingQuantity + delta;
      if (nextRemaining < 0) {
        throw new Error(
          `Cannot reduce quantity below already-sold units (${batch.quantityPurchased - batch.remainingQuantity} sold).`
        );
      }
      pushEdit('quantityPurchased', batch.quantityPurchased, nextQty, `Stock adjusted by ${delta > 0 ? '+' : ''}${delta}`);
      batch.quantityPurchased = nextQty;
      batch.remainingQuantity = nextRemaining;
      costChanged = true;

      const product = store.products.find((p) => p.id === batch.productId);
      if (product) {
        adjustProductSizesStock(product, delta);
        store.stockMovements!.unshift({
          id: `MOV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          productId: product.id,
          productCode: batch.productCode,
          productName: product.name,
          batchId: batch.id,
          supplierId: batch.supplierId,
          type: 'adjustment',
          quantityDelta: delta,
          unitCost: batch.landedCostPerUnit,
          reason: `Batch ${batch.id} quantity updated (${nextQty - delta} → ${nextQty})`,
          createdBy: actor,
          createdAt: nowIso,
        });
      }
    }
  }

  if (input.gstRate !== undefined) {
    const nextGst = Number(input.gstRate);
    if (!Number.isFinite(nextGst) || nextGst < 0 || nextGst > 40) {
      throw new Error('GST rate must be between 0% and 40%');
    }
    const cleanGst = Math.round(nextGst * 100) / 100;
    if (cleanGst !== batch.gstRate) {
      pushEdit('gstRate', batch.gstRate, cleanGst);
      batch.gstRate = cleanGst;
    }
  }

  if (input.gstAmount !== undefined) {
    const nextGstAmt =
      input.gstAmount === '' || input.gstAmount === null
        ? undefined
        : parseValidatedBatchMoney(input.gstAmount, 'GST Amount');
    if ((nextGstAmt ?? 0) !== (batch.gstAmount ?? 0)) {
      pushEdit('gstAmount', batch.gstAmount ?? 0, nextGstAmt ?? 0);
      batch.gstAmount = nextGstAmt;
    }
  }

  if (input.supplierId !== undefined && String(input.supplierId).trim() && String(input.supplierId).trim() !== batch.supplierId) {
    const newSup = store.suppliers!.find((s) => s.id === String(input.supplierId).trim());
    if (!newSup) throw new Error('Selected supplier not found');
    pushEdit('supplierId', `${batch.supplierId} (${batch.supplierName})`, `${newSup.id} (${newSup.name})`);
    batch.supplierId = newSup.id;
    batch.supplierName = newSup.name;
    batch.shopName = newSup.shopName;
    batch.marketLocation = newSup.marketLocation;
    batch.supplierCity = newSup.city;
    batch.supplierMobile = newSup.mobile;
  }

  if (input.supplierProductCode !== undefined) {
    const nextCode = normalizeSupplierProductCode(String(input.supplierProductCode || '')) || undefined;
    if ((nextCode || '') !== (batch.supplierProductCode || '')) {
      pushEdit('supplierProductCode', batch.supplierProductCode || '-', nextCode || '-');
      batch.supplierProductCode = nextCode;
    }
  }

  if (input.purchaseDate !== undefined) {
    const nextDate = String(input.purchaseDate || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      throw new Error('Purchase date must be in YYYY-MM-DD format');
    }
    if (nextDate !== batch.purchaseDate) {
      pushEdit('purchaseDate', batch.purchaseDate, nextDate);
      batch.purchaseDate = nextDate;
    }
  }

  if (input.invoiceNumber !== undefined) {
    const nextInv = String(input.invoiceNumber || '').trim().toUpperCase() || undefined;
    if ((nextInv || '') !== (batch.invoiceNumber || '')) {
      pushEdit('invoiceNumber', batch.invoiceNumber || '-', nextInv || '-');
      batch.invoiceNumber = nextInv;
    }
  }

  if (input.notes !== undefined) {
    const nextNotes = String(input.notes || '').trim() || undefined;
    if ((nextNotes || '') !== (batch.notes || '')) {
      pushEdit('notes', batch.notes || '-', nextNotes || '-');
      batch.notes = nextNotes;
    }
  }

  if (costChanged) {
    const totals = computeBatchCombinedTotal(batch);
    batch.totalLandedCost = totals.totalLandedCost;
    batch.landedCostPerUnit = totals.landedCostPerUnit;
  }

  if (input.paymentStatus !== undefined) {
    const nextStatus = String(input.paymentStatus).toLowerCase();
    if (nextStatus === 'paid' || nextStatus === 'partial' || nextStatus === 'unpaid') {
      if (nextStatus !== batch.paymentStatus) {
        pushEdit('paymentStatus', batch.paymentStatus || 'paid', nextStatus);
        batch.paymentStatus = nextStatus;
      }
      if (nextStatus === 'paid') {
        batch.paidAmount = batch.totalLandedCost;
      } else if (nextStatus === 'unpaid') {
        batch.paidAmount = 0;
      }
    }
  }

  if (input.paidAmount !== undefined && batch.paymentStatus !== 'paid' && batch.paymentStatus !== 'unpaid') {
    const nextPaid =
      input.paidAmount === '' || input.paidAmount === null
        ? 0
        : Math.min(batch.totalLandedCost, parseValidatedBatchMoney(input.paidAmount, 'Paid Amount'));
    if (nextPaid !== (batch.paidAmount ?? 0)) {
      pushEdit('paidAmount', batch.paidAmount ?? 0, nextPaid);
      batch.paidAmount = nextPaid;
    }
  }

  if (edits.length > 0) {
    batch.updatedAt = nowIso;
    if (!Array.isArray(batch.costEditHistory)) batch.costEditHistory = [];
    batch.costEditHistory.unshift(...edits);
    store.batchCostEdits!.unshift(...edits);
  }

  return { batch, edits };
}

export interface AddBatchItemInput {
  productId: string;
  supplierProductCode?: string;
  quantityPurchased: number;
  purchasePrice: number;
  additionalCosts?: number;
  gstRate?: number;
  gstAmount?: number;
  size?: string;
}

/** Adds an extra product line to an existing purchase batch, adjusts inventory, and logs audit history. */
export function addProductToPurchaseBatch(
  store: InventoryStoreLike,
  batchId: string,
  input: AddBatchItemInput,
  actor = 'admin'
): { batch: PurchaseBatch; item: PurchaseBatchItem } {
  ensureInventoryCollections(store);
  const batch = store.purchaseBatches!.find((b) => b.id === batchId);
  if (!batch) throw new Error('Purchase batch not found');
  if (batch.status === 'cancelled') throw new Error('Cannot add products to a cancelled batch');

  const product = store.products.find((p) => p.id === input.productId);
  if (!product) throw new Error('Product not found');

  const qty = Math.round(Number(input.quantityPurchased) || 0);
  if (qty <= 0) throw new Error('Quantity must be greater than 0');

  const purchasePrice = parseValidatedBatchMoney(input.purchasePrice ?? 0, 'Buy / Pc');
  const additionalCosts = parseValidatedBatchMoney(input.additionalCosts ?? 0, 'Extra');
  const { totalLandedCost, landedCostPerUnit } = computeBatchTotals(purchasePrice, additionalCosts, qty);
  const gstRate =
    input.gstRate !== undefined && Number.isFinite(Number(input.gstRate))
      ? Math.max(0, Math.min(40, Math.round(Number(input.gstRate) * 100) / 100))
      : getEffectiveGstRate(product.price, product.gstRatePercent);
  const gstAmount =
    input.gstAmount !== undefined && String(input.gstAmount) !== ''
      ? parseValidatedBatchMoney(input.gstAmount, 'GST Amount')
      : undefined;
  const nowIso = new Date().toISOString();

  const item: PurchaseBatchItem = {
    id: `BITM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    productId: product.id,
    productCode: normalizeSku(product.sku),
    productName: product.name,
    supplierProductCode: normalizeSupplierProductCode(input.supplierProductCode || product.supplierProductCode) || undefined,
    quantityPurchased: qty,
    remainingQuantity: qty,
    purchasePrice,
    additionalCosts,
    gstRate,
    gstAmount,
    totalLandedCost,
    landedCostPerUnit,
    size: input.size || undefined,
    addedAt: nowIso,
  };

  if (!Array.isArray(batch.items)) batch.items = [];
  batch.items.push(item);

  const totals = computeBatchCombinedTotal(batch);
  const oldTotal = batch.totalLandedCost;
  batch.totalLandedCost = totals.totalLandedCost;
  batch.updatedAt = nowIso;

  adjustProductSizesStock(product, qty, input.size);
  store.stockMovements!.unshift({
    id: `MOV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    productId: product.id,
    productCode: item.productCode,
    productName: product.name,
    batchId: batch.id,
    supplierId: batch.supplierId,
    type: 'stock_in',
    quantityDelta: qty,
    size: input.size,
    unitCost: landedCostPerUnit,
    reason: `Added to Purchase Batch ${batch.id} (+${qty} pcs)`,
    createdBy: actor,
    createdAt: nowIso,
  });

  const edit: BatchCostEdit = {
    id: `EDIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    batchId: batch.id,
    field: 'items',
    oldValue: `₹${oldTotal}`,
    newValue: `₹${batch.totalLandedCost} (+${item.productCode} × ${qty})`,
    editedAt: nowIso,
    editedBy: actor,
    note: `Added product ${item.productName}`,
  };
  if (!Array.isArray(batch.costEditHistory)) batch.costEditHistory = [];
  batch.costEditHistory.unshift(edit);
  store.batchCostEdits!.unshift(edit);

  return { batch, item };
}

/** Soft-cancels a purchase batch while preserving its complete financial record and audit trail. */
export function cancelPurchaseBatch(
  store: InventoryStoreLike,
  batchId: string,
  reason: string,
  actor = 'admin'
): PurchaseBatch {
  ensureInventoryCollections(store);
  const batch = store.purchaseBatches!.find((b) => b.id === batchId);
  if (!batch) throw new Error('Purchase batch not found');
  if (batch.status === 'cancelled') throw new Error('This batch is already cancelled');

  const nowIso = new Date().toISOString();
  const cleanReason = String(reason || 'Cancelled by admin').trim();

  if (batch.remainingQuantity > 0) {
    const product = store.products.find((p) => p.id === batch.productId);
    if (product) {
      adjustProductSizesStock(product, -batch.remainingQuantity);
      store.stockMovements!.unshift({
        id: `MOV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        productId: product.id,
        productCode: batch.productCode,
        productName: product.name,
        batchId: batch.id,
        supplierId: batch.supplierId,
        type: 'purchase_return',
        quantityDelta: -batch.remainingQuantity,
        unitCost: batch.landedCostPerUnit,
        reason: `Batch ${batch.id} cancelled: ${cleanReason}`,
        createdBy: actor,
        createdAt: nowIso,
      });
    }
    batch.remainingQuantity = 0;
  }

  for (const item of batch.items || []) {
    if (item.remainingQuantity > 0) {
      const prod = store.products.find((p) => p.id === item.productId);
      if (prod) {
        adjustProductSizesStock(prod, -item.remainingQuantity, item.size);
        store.stockMovements!.unshift({
          id: `MOV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          productId: prod.id,
          productCode: item.productCode,
          productName: prod.name,
          batchId: batch.id,
          supplierId: batch.supplierId,
          type: 'purchase_return',
          quantityDelta: -item.remainingQuantity,
          unitCost: item.landedCostPerUnit,
          reason: `Batch ${batch.id} line cancelled: ${cleanReason}`,
          createdBy: actor,
          createdAt: nowIso,
        });
      }
      item.remainingQuantity = 0;
    }
  }

  batch.status = 'cancelled';
  batch.cancelledAt = nowIso;
  batch.cancelledReason = cleanReason;
  batch.updatedAt = nowIso;

  const edit: BatchCostEdit = {
    id: `EDIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    batchId: batch.id,
    field: 'status',
    oldValue: 'active',
    newValue: 'cancelled',
    editedAt: nowIso,
    editedBy: actor,
    note: cleanReason,
  };
  if (!Array.isArray(batch.costEditHistory)) batch.costEditHistory = [];
  batch.costEditHistory.unshift(edit);
  store.batchCostEdits!.unshift(edit);

  return batch;
}

export interface RecordMovementInput {
  productId: string;
  type: StockMovementType;
  quantity: number;
  size?: string;
  batchId?: string;
  supplierId?: string;
  orderId?: string;
  unitCost?: number;
  reason?: string;
}

export function recordInventoryMovement(
  store: InventoryStoreLike,
  input: RecordMovementInput,
  actor = 'admin'
): StockMovement {
  ensureInventoryCollections(store);
  const product = store.products.find((p) => p.id === input.productId);
  if (!product) throw new Error('Product not found');

  const rawQty = Number(input.quantity) || 0;
  if (rawQty === 0) throw new Error('Quantity cannot be zero');

  let signedDelta = rawQty;
  if (
    input.type === 'stock_out' ||
    input.type === 'purchase_return' ||
    input.type === 'supplier_return' ||
    input.type === 'customer_sale'
  ) {
    signedDelta = -Math.abs(rawQty);
  } else if (
    input.type === 'stock_in' ||
    input.type === 'customer_return' ||
    input.type === 'order_cancel_restock'
  ) {
    signedDelta = Math.abs(rawQty);
  }

  adjustProductSizesStock(product, signedDelta, input.size);

  // Sync batch remainingQuantity
  const productBatches = store
    .purchaseBatches!.filter((b) => b.productId === product.id)
    .sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));

  if (input.batchId) {
    const b = store.purchaseBatches!.find((x) => x.id === input.batchId);
    if (b) {
      b.remainingQuantity = Math.max(0, b.remainingQuantity + signedDelta);
    }
  } else if (signedDelta < 0 && productBatches.length > 0) {
    let rem = Math.abs(signedDelta);
    for (const b of productBatches) {
      if (rem <= 0) break;
      const take = Math.min(b.remainingQuantity, rem);
      b.remainingQuantity -= take;
      rem -= take;
    }
  } else if (signedDelta > 0 && productBatches.length > 0) {
    const latest = productBatches[productBatches.length - 1];
    latest.remainingQuantity = Math.min(latest.quantityPurchased, latest.remainingQuantity + signedDelta);
  }

  const movement: StockMovement = {
    id: `MOV-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    productId: product.id,
    productCode: normalizeSku(product.sku),
    productName: product.name,
    batchId: input.batchId,
    supplierId: input.supplierId,
    orderId: input.orderId,
    type: input.type,
    quantityDelta: signedDelta,
    size: input.size,
    unitCost: input.unitCost,
    reason: (input.reason || input.type.replace(/_/g, ' ')).trim(),
    createdBy: actor,
    createdAt: new Date().toISOString(),
  };

  store.stockMovements!.unshift(movement);
  return movement;
}

/**
 * Idempotently deduct batch remainingQuantity and write stock_movements when a new order is placed.
 * Note: product.sizes stock is already decremented during order creation checkout validation,
 * so this syncs purchase batches + ledger safely without double-deducting product.sizes.
 */
export function syncOrderPlacementToLedger(
  store: InventoryStoreLike,
  order: Order,
  actor = 'customer'
): void {
  ensureInventoryCollections(store);
  if (order.stockDeducted) {
    // Check if movement rows already exist
    const alreadyLogged = store.stockMovements!.some(
      (m) => m.orderId === order.id && m.type === 'customer_sale'
    );
    if (alreadyLogged) return;
  }

  const nowIso = new Date().toISOString();
  for (const item of order.items || []) {
    const itemProdId = item.product?.id || (item as any).productId || '';
    const itemSku = item.product?.sku || (item as any).sku || '';
    const itemName = item.product?.name || (item as any).name || 'Garment';
    const product = store.products.find(
      (p) => p.id === itemProdId || (itemSku && normalizeSku(p.sku) === normalizeSku(itemSku))
    );
    const productCode = normalizeSku(product?.sku || itemSku || itemProdId);
    const batches = store
      .purchaseBatches!.filter((b) => b.productId === (product?.id || itemProdId))
      .sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));

    let rem = Math.max(0, Number(item.quantity) || 0);
    let primaryBatchId: string | undefined;
    let avgCost: number | undefined;
    if (batches.length > 0) {
      let costSum = 0;
      let takenTotal = 0;
      for (const b of batches) {
        if (rem <= 0) break;
        const take = Math.min(b.remainingQuantity, rem);
        if (take > 0) {
          if (!primaryBatchId) primaryBatchId = b.id;
          b.remainingQuantity -= take;
          costSum += take * b.landedCostPerUnit;
          takenTotal += take;
          rem -= take;
        }
      }
      if (takenTotal > 0) avgCost = Math.round(costSum / takenTotal);
      else avgCost = batches[batches.length - 1].landedCostPerUnit;
    }

    store.stockMovements!.unshift({
      id: `MOV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      productId: product?.id || itemProdId,
      productCode,
      productName: product?.name || itemName,
      batchId: primaryBatchId,
      orderId: order.id,
      type: 'customer_sale',
      quantityDelta: -Math.max(1, Number(item.quantity) || 1),
      size: item.size,
      unitCost: avgCost,
      reason: `Customer Order ${order.id} (${order.customer?.name || 'Customer'})`,
      createdBy: actor,
      createdAt: nowIso,
    });
  }

  order.stockDeducted = true;
  order.stockRestored = false;
  if (!order.returnStatus) order.returnStatus = 'none';
}

/**
 * Idempotently restore stock when an order is Cancelled or Returned & Restocked.
 */
export function restoreStockForOrder(
  store: InventoryStoreLike,
  order: Order,
  movementType: 'order_cancel_restock' | 'customer_return',
  reason: string,
  actor = 'admin'
): boolean {
  ensureInventoryCollections(store);
  if (order.stockRestored) return false;

  const nowIso = new Date().toISOString();
  for (const item of order.items || []) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    if (!qty) continue;
    const itemProdId = item.product?.id || (item as any).productId || '';
    const itemSku = item.product?.sku || (item as any).sku || '';
    const itemName = item.product?.name || (item as any).name || 'Garment';
    const product = store.products.find(
      (p) => p.id === itemProdId || (itemSku && normalizeSku(p.sku) === normalizeSku(itemSku))
    );
    if (product) {
      adjustProductSizesStock(product, qty, item.size);
      const batches = store
        .purchaseBatches!.filter((b) => b.productId === product.id)
        .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
      if (batches.length > 0) {
        batches[0].remainingQuantity = Math.min(
          batches[0].quantityPurchased,
          batches[0].remainingQuantity + qty
        );
      }
    }

    store.stockMovements!.unshift({
      id: `MOV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      productId: product?.id || itemProdId,
      productCode: normalizeSku(product?.sku || itemSku || itemProdId),
      productName: product?.name || itemName,
      orderId: order.id,
      type: movementType,
      quantityDelta: qty,
      size: item.size,
      reason,
      createdBy: actor,
      createdAt: nowIso,
    });
  }

  order.stockRestored = true;
  order.stockDeducted = false;
  if (movementType === 'customer_return') {
    order.returnStatus = 'restocked';
  }
  return true;
}

/**
 * Re-deduct stock if an admin moves an order back out of Cancelled status.
 */
export function redeductStockForOrder(
  store: InventoryStoreLike,
  order: Order,
  reason: string,
  actor = 'admin'
): boolean {
  ensureInventoryCollections(store);
  if (!order.stockRestored || order.stockDeducted) return false;

  const nowIso = new Date().toISOString();
  for (const item of order.items || []) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    if (!qty) continue;
    const itemProdId = item.product?.id || (item as any).productId || '';
    const itemSku = item.product?.sku || (item as any).sku || '';
    const itemName = item.product?.name || (item as any).name || 'Garment';
    const product = store.products.find(
      (p) => p.id === itemProdId || (itemSku && normalizeSku(p.sku) === normalizeSku(itemSku))
    );
    if (product) {
      adjustProductSizesStock(product, -qty, item.size);
      const batches = store
        .purchaseBatches!.filter((b) => b.productId === product.id)
        .sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
      let rem = qty;
      for (const b of batches) {
        if (rem <= 0) break;
        const take = Math.min(b.remainingQuantity, rem);
        b.remainingQuantity -= take;
        rem -= take;
      }
    }

    store.stockMovements!.unshift({
      id: `MOV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      productId: product?.id || itemProdId,
      productCode: normalizeSku(product?.sku || itemSku || itemProdId),
      productName: product?.name || itemName,
      orderId: order.id,
      type: 'customer_sale',
      quantityDelta: -qty,
      size: item.size,
      reason,
      createdBy: actor,
      createdAt: nowIso,
    });
  }

  order.stockDeducted = true;
  order.stockRestored = false;
  return true;
}

export interface ProductFinderFilters {
  q?: string;
  supplierId?: string;
  city?: string;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  stockStatus?: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
}

export function buildProductFinderResults(
  store: InventoryStoreLike,
  filters: ProductFinderFilters = {}
): ProductFinderRecord[] {
  ensureInventoryCollections(store);

  const q = (filters.q || '').trim().toLowerCase();
  const supplierIdFilter = (filters.supplierId || '').trim();
  const cityFilter = (filters.city || '').trim().toLowerCase();
  const categoryFilter = (filters.category || '').trim().toLowerCase();
  const dateFrom = (filters.dateFrom || '').trim();
  const dateTo = (filters.dateTo || '').trim();
  const stockStatusFilter = filters.stockStatus || 'all';

  const supplierById = new Map<string, Supplier>();
  for (const s of store.suppliers!) supplierById.set(s.id, s);

  const records: ProductFinderRecord[] = [];

  for (const product of store.products) {
    const productCode = normalizeSku(product.sku);
    const barcodeValue = normalizeSku(product.barcode || product.sku);
    const gstRate = getEffectiveGstRate(product.price, product.gstRatePercent);
    const availableStock = totalProductStock(product);

    const allBatches = store
      .purchaseBatches!.filter(
        (b) => b.productId === product.id || normalizeSku(b.productCode) === productCode
      )
      .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt));

    const dateFilteredBatches = allBatches.filter((b) => {
      if (dateFrom && b.purchaseDate < dateFrom) return false;
      if (dateTo && b.purchaseDate > dateTo) return false;
      return true;
    });

    const movements = store
      .stockMovements!.filter(
        (m) => m.productId === product.id || normalizeSku(m.productCode) === productCode
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    // Unique suppliers from purchase batches
    const productSuppliers: Supplier[] = [];
    const seenSupplierIds = new Set<string>();
    for (const b of allBatches) {
      if (seenSupplierIds.has(b.supplierId)) continue;
      seenSupplierIds.add(b.supplierId);
      const found = supplierById.get(b.supplierId);
      if (found) {
        productSuppliers.push(found);
      } else {
        productSuppliers.push({
          id: b.supplierId,
          name: b.supplierName,
          shopName: b.shopName,
          marketLocation: b.marketLocation,
          mobile: b.supplierMobile,
          address: b.marketLocation,
          city: b.supplierCity || 'Surat',
          state: 'Gujarat',
          createdAt: b.createdAt,
          updatedAt: b.createdAt,
        });
      }
    }

    // Linked Customer Orders
    const orders: FinderOrderLink[] = [];
    let soldQuantity = 0;
    let totalSalesRevenue = 0;

    for (const order of store.orders) {
      if (order.archivedAt || !Array.isArray(order.items)) continue;
      const matchedItems = order.items.filter((it) => {
        const itProdId = it.product?.id || (it as any).productId;
        const itSku = it.product?.sku || (it as any).sku;
        return (
          itProdId === product.id ||
          (itSku && normalizeSku(itSku) === productCode)
        );
      });
      if (matchedItems.length === 0) continue;

      const qty = matchedItems.reduce((acc, it) => acc + Math.max(0, Number(it.quantity) || 0), 0);
      const lineTotal = matchedItems.reduce(
        (acc, it) => acc + Math.max(0, Number(it.unitPrice) || 0) * Math.max(0, Number(it.quantity) || 0),
        0
      );
      const unitPrice = qty > 0 ? Math.round(lineTotal / qty) : matchedItems[0].unitPrice;

      if (order.status !== 'Cancelled' && order.returnStatus !== 'restocked') {
        soldQuantity += qty;
        totalSalesRevenue += lineTotal;
      }

      orders.push({
        orderId: order.id,
        customerName: order.customer?.name || 'Customer',
        customerPhone: order.customer?.phone || '',
        customerEmail: order.customer?.email || '',
        orderDate: order.createdAt,
        quantity: qty,
        unitPrice,
        lineTotal,
        paymentStatus: order.paymentStatus,
        deliveryStatus: order.status,
        returnStatus: order.returnStatus || 'none',
      });
    }

    orders.sort((a, b) => b.orderDate.localeCompare(a.orderDate));

    const totalStockPurchased = allBatches.reduce((acc, b) => acc + b.quantityPurchased, 0);
    const batchRemainingStock = allBatches.reduce((acc, b) => acc + b.remainingQuantity, 0);
    const totalPurchaseSpend = Math.round(allBatches.reduce((acc, b) => acc + b.totalLandedCost, 0) * 100) / 100;
    const avgLandedCostPerUnit =
      totalStockPurchased > 0 ? Math.round(totalPurchaseSpend / totalStockPurchased) : null;
    const latestBatch = allBatches[0] || null;
    const latestPurchasePrice = latestBatch ? latestBatch.purchasePrice : null;
    const latestAdditionalCosts = latestBatch ? latestBatch.additionalCosts : null;
    const latestLandedCostExact = latestBatch ? latestBatch.landedCostPerUnit : null;
    const latestLandedCostPerUnit =
      latestLandedCostExact !== null ? Math.round(latestLandedCostExact) : null;
    const latestPurchaseDate = latestBatch ? latestBatch.purchaseDate : null;

    const unitCostBasisExact = latestLandedCostExact ?? (totalStockPurchased > 0 ? totalPurchaseSpend / totalStockPurchased : null);
    const unitCostBasis = unitCostBasisExact !== null ? Math.round(unitCostBasisExact) : null;
    const profitPerUnit = unitCostBasisExact !== null ? Math.round(product.price - unitCostBasisExact) : null;
    const marginPercent =
      unitCostBasisExact !== null && product.price > 0
        ? Math.round(((product.price - unitCostBasisExact) / product.price) * 1000) / 10
        : null;
    const avgCostBasis = avgLandedCostPerUnit ?? latestLandedCostPerUnit ?? 0;

    // Preserve frozen historical order costs recorded on customer_sale movements at order creation
    let frozenSoldCostTotal = 0;
    let frozenSoldQty = 0;
    for (const mov of movements) {
      if (mov.type === 'customer_sale' && mov.orderId && typeof mov.unitCost === 'number') {
        const linkedOrder = orders.find((o) => o.orderId === mov.orderId);
        if (linkedOrder && linkedOrder.deliveryStatus !== 'Cancelled' && linkedOrder.returnStatus !== 'restocked') {
          const mQty = Math.abs(mov.quantityDelta);
          frozenSoldQty += mQty;
          frozenSoldCostTotal += mQty * mov.unitCost;
        }
      }
    }
    const unfrozenQty = Math.max(0, soldQuantity - frozenSoldQty);
    const totalCostOfSold = frozenSoldCostTotal + unfrozenQty * avgCostBasis;
    const realizedProfit =
      unitCostBasis !== null || frozenSoldQty > 0
        ? Math.round(totalSalesRevenue - totalCostOfSold)
        : 0;
    const stockValuation =
      unitCostBasisExact !== null ? Math.round(availableStock * unitCostBasisExact) : 0;

    // Apply filters
    if (categoryFilter && categoryFilter !== 'all' && product.category.toLowerCase() !== categoryFilter) {
      continue;
    }
    if (supplierIdFilter && !seenSupplierIds.has(supplierIdFilter)) {
      continue;
    }
    if (
      cityFilter &&
      !productSuppliers.some((s) => (s.city || '').toLowerCase() === cityFilter) &&
      !allBatches.some((b) => (b.supplierCity || '').toLowerCase() === cityFilter)
    ) {
      continue;
    }
    if ((dateFrom || dateTo) && dateFilteredBatches.length === 0) {
      continue;
    }
    if (stockStatusFilter === 'out_of_stock' && availableStock > 0) continue;
    if (stockStatusFilter === 'low_stock' && (availableStock <= 0 || availableStock > LOW_STOCK_THRESHOLD)) continue;
    if (stockStatusFilter === 'in_stock' && availableStock <= LOW_STOCK_THRESHOLD) continue;

    if (q) {
      const colorNames = Array.isArray(product.colors)
        ? product.colors.map((c) => c?.name || '').filter(Boolean)
        : [];
      const haystacks = [
        product.id,
        productCode,
        barcodeValue,
        product.name,
        product.category,
        product.material,
        product.slug,
        product.supplierName || '',
        product.supplierProductCode || '',
        ...colorNames,
        ...productSuppliers.flatMap((s) => [s.id, s.name, s.shopName, s.marketLocation, s.mobile, s.whatsapp || '', s.city]),
        ...allBatches.flatMap((b) => [b.id, b.supplierName, b.supplierProductCode || '', b.shopName, b.marketLocation, b.supplierMobile]),
      ]
        .filter(Boolean)
        .map((x) => String(x).toLowerCase());

      if (!haystacks.some((h) => h.includes(q))) {
        continue;
      }
    }

    records.push({
      product,
      productCode,
      barcodeValue,
      gstRate,
      totalStockPurchased,
      soldQuantity,
      availableStock,
      batchRemainingStock,
      latestPurchasePrice,
      latestAdditionalCosts,
      latestLandedCostPerUnit,
      avgLandedCostPerUnit,
      latestPurchaseDate,
      profitPerUnit,
      marginPercent,
      totalPurchaseSpend,
      totalSalesRevenue,
      realizedProfit,
      stockValuation,
      suppliers: productSuppliers,
      primarySupplier: productSuppliers[0] || null,
      batches: dateFrom || dateTo ? dateFilteredBatches : allBatches,
      movements,
      orders,
    });
  }

  return records;
}

export interface ReportsBundle {
  generatedAt: string;
  profitSettings: ProfitSettings;
  profitSettingsConfigured: boolean;
  summary: {
    totalProducts: number;
    totalSuppliers: number;
    totalPurchaseBatches: number;
    totalPurchaseSpend: number;
    totalUnitsPurchased: number;
    totalUnitsSold: number;
    totalSalesRevenue: number;
    estimatedProfit: number;
    totalNetProfitSold: number | null;
    totalStockValuationCost: number;
    totalStockValuationRetail: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  supplierWisePurchase: Array<{
    supplierId: string;
    supplierName: string;
    shopName: string;
    city: string;
    mobile: string;
    batchCount: number;
    totalUnitsPurchased: number;
    totalPurchaseSpend: number;
    totalAdditionalCosts: number;
    lastPurchaseDate: string;
  }>;
  productWisePurchase: Array<{
    productCode: string;
    productName: string;
    category: string;
    batchCount: number;
    supplierCount: number;
    unitsPurchased: number;
    availableStock: number;
    avgLandedCost: number;
    latestLandedCost: number;
    totalSpend: number;
    lastPurchaseDate: string;
  }>;
  purchaseCostReport: Array<{
    batchId: string;
    purchaseDate: string;
    productCode: string;
    productName: string;
    supplierName: string;
    shopName: string;
    quantityPurchased: number;
    remainingQuantity: number;
    purchasePrice: number;
    additionalCosts: number;
    totalLandedCost: number;
    landedCostPerUnit: number;
  }>;
  salesReport: Array<{
    orderId: string;
    orderDate: string;
    customerName: string;
    customerPhone: string;
    skus: string;
    units: number;
    subtotal: number;
    discount: number;
    taxes: number;
    total: number;
    paymentMethod: string;
    paymentStatus: string;
    deliveryStatus: string;
  }>;
  productProfitReport: Array<{
    productCode: string;
    productName: string;
    category: string;
    sellingPrice: number;
    avgCostPerUnit: number;
    profitPerUnit: number;
    marginPercent: number;
    hasCost: boolean;
    netProfitPerUnit: number | null;
    netMarginPercent: number | null;
    netProfitSold: number | null;
    gstRatePercent: number;
    taxableValuePerUnit: number;
    unitsSold: number;
    salesRevenue: number;
    totalCostOfSold: number;
    realizedProfit: number;
  }>;
  stockValuation: Array<{
    productCode: string;
    productName: string;
    category: string;
    availableStock: number;
    unitCost: number;
    sellingPrice: number;
    costValuation: number;
    retailValuation: number;
    potentialProfit: number;
    stockStatus: 'In Stock' | 'Low Stock' | 'Out of Stock';
  }>;
  monthlyPurchaseSummary: Array<{
    month: string;
    batchCount: number;
    unitsPurchased: number;
    basePurchaseAmount: number;
    additionalCosts: number;
    totalLandedSpend: number;
  }>;
  monthlySalesSummary: Array<{
    month: string;
    orderCount: number;
    unitsSold: number;
    grossSubtotal: number;
    discounts: number;
    gstCollected: number;
    netSalesTotal: number;
    paidTotal: number;
  }>;
}

export function buildReportsBundle(
  store: InventoryStoreLike,
  dateFrom?: string,
  dateTo?: string
): ReportsBundle {
  ensureInventoryCollections(store);
  const finderRecords = buildProductFinderResults(store, {});

  const batches = store.purchaseBatches!.filter((b) => {
    if (b.status === 'cancelled') return false;
    if (dateFrom && b.purchaseDate < dateFrom) return false;
    if (dateTo && b.purchaseDate > dateTo) return false;
    return true;
  });

  const activeOrders = store.orders.filter((o) => {
    if (o.archivedAt) return false;
    const d = (o.createdAt || '').slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return o.status !== 'Cancelled';
  });

  // 1. Supplier-wise Purchase
  const supMap = new Map<string, ReportsBundle['supplierWisePurchase'][number]>();
  for (const s of store.suppliers!) {
    supMap.set(s.id, {
      supplierId: s.id,
      supplierName: s.name,
      shopName: s.shopName,
      city: s.city,
      mobile: s.mobile,
      batchCount: 0,
      totalUnitsPurchased: 0,
      totalPurchaseSpend: 0,
      totalAdditionalCosts: 0,
      lastPurchaseDate: '',
    });
  }
  for (const b of batches) {
    const row = supMap.get(b.supplierId) || {
      supplierId: b.supplierId,
      supplierName: b.supplierName,
      shopName: b.shopName,
      city: b.supplierCity || 'Surat',
      mobile: b.supplierMobile,
      batchCount: 0,
      totalUnitsPurchased: 0,
      totalPurchaseSpend: 0,
      totalAdditionalCosts: 0,
      lastPurchaseDate: '',
    };
    row.batchCount += 1;
    row.totalUnitsPurchased += b.quantityPurchased;
    row.totalPurchaseSpend += b.totalLandedCost;
    row.totalAdditionalCosts += b.additionalCosts;
    if (!row.lastPurchaseDate || b.purchaseDate > row.lastPurchaseDate) {
      row.lastPurchaseDate = b.purchaseDate;
    }
    supMap.set(b.supplierId, row);
  }
  const supplierWisePurchase = [...supMap.values()].sort((a, b) => b.totalPurchaseSpend - a.totalPurchaseSpend);

  // 2. Product-wise Purchase
  const productWisePurchase = finderRecords.map((r) => ({
    productCode: r.productCode,
    productName: r.product.name,
    category: r.product.category,
    batchCount: r.batches.length,
    supplierCount: r.suppliers.length,
    unitsPurchased: r.totalStockPurchased,
    availableStock: r.availableStock,
    avgLandedCost: r.avgLandedCostPerUnit || 0,
    latestLandedCost: r.latestLandedCostPerUnit || 0,
    totalSpend: r.totalPurchaseSpend,
    lastPurchaseDate: r.latestPurchaseDate || '-',
  }));

  // 3. Purchase Cost Report
  const purchaseCostReport = [...batches]
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))
    .map((b) => ({
      batchId: b.id,
      purchaseDate: b.purchaseDate,
      productCode: b.productCode,
      productName: b.productName,
      supplierName: b.supplierName,
      shopName: b.shopName,
      quantityPurchased: b.quantityPurchased,
      remainingQuantity: b.remainingQuantity,
      purchasePrice: b.purchasePrice,
      additionalCosts: b.additionalCosts,
      totalLandedCost: Math.round(b.totalLandedCost),
      landedCostPerUnit: Math.round(b.landedCostPerUnit),
    }));

  // 4. Sales Report
  const salesReport = [...activeOrders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((o) => {
      const skus = [
        ...new Set(
          (o.items || []).map((i) =>
            normalizeSku(i.product?.sku || (i as any).sku || i.product?.id || (i as any).productId)
          )
        ),
      ].join(', ');
      const units = (o.items || []).reduce((acc, i) => acc + Math.max(0, Number(i.quantity) || 0), 0);
      return {
        orderId: o.id,
        orderDate: (o.createdAt || '').slice(0, 10),
        customerName: o.customer?.name || 'Customer',
        customerPhone: o.customer?.phone || '',
        skus,
        units,
        subtotal: o.subtotal || 0,
        discount: o.discount || 0,
        taxes: o.taxes || 0,
        total: o.total || 0,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        deliveryStatus: o.status,
      };
    });

  // 5. Product Profit Report (preserves all existing columns + adds Net Profit/Unit, Net Margin %, Net Profit Sold)
  const profitSettings = sanitizeProfitSettings(store.profitSettings || DEFAULT_PROFIT_SETTINGS);
  const profitSettingsConfigured = !isProfitSettingsEmpty(profitSettings);

  // Compute Net Profit (Sold) per product across paid orders using real order total, discount, and order-time frozen cost
  const netProfitSoldByProductId = new Map<string, { totalNet: number; hasAnyCost: boolean }>();
  const paidActiveOrders = activeOrders.filter(
    (o) => o.paymentStatus === 'paid' && o.returnStatus !== 'restocked'
  );
  for (const order of paidActiveOrders) {
    const items = Array.isArray(order.items) ? order.items : [];
    const totalOrderUnits = items.reduce((a, it) => a + Math.max(0, Number(it.quantity) || 0), 0);
    if (totalOrderUnits <= 0) continue;
    const orderFactor =
      order.subtotal > 0 ? Math.max(0, order.subtotal - (order.discount || 0)) / order.subtotal : 1;
    const orderTotalPaid = Number(order.total) || 0;
    const orderGatewayFeeTotal =
      orderTotalPaid *
      (profitSettings.paymentFeePercent / 100) *
      (1 + profitSettings.gstOnFeePercent / 100);
    const orderFixedCost =
      profitSettings.shippingCostPerOrder + profitSettings.packagingCostPerOrder;

    for (const item of items) {
      const prodId = item.product?.id || (item as any).productId || '';
      const prodSku = normalizeSku(item.product?.sku || (item as any).sku || '');
      const matchedProduct = store.products.find(
        (p) => p.id === prodId || (prodSku && normalizeSku(p.sku) === prodSku)
      );
      const targetId = matchedProduct?.id || prodId;
      if (!targetId) continue;

      const qty = Math.max(0, Number(item.quantity) || 0);
      if (!qty) continue;
      const discountedGross = item.unitPrice * qty * orderFactor;
      const itemGstRate = getEffectiveGstRate(item.unitPrice, matchedProduct?.gstRatePercent);
      const taxableLine = order.taxInclusive
        ? discountedGross / (1 + itemGstRate / 100)
        : discountedGross;

      // Frozen cost recorded at order creation on customer_sale movement
      const mov = (store.stockMovements || []).find(
        (m) =>
          m.orderId === order.id &&
          m.type === 'customer_sale' &&
          (m.productId === targetId || (prodSku && normalizeSku(m.productCode) === prodSku))
      );
      const finderMatch = finderRecords.find((f) => f.product.id === targetId);
      const rawUnitCost =
        typeof mov?.unitCost === 'number'
          ? mov.unitCost
          : finderMatch?.avgLandedCostPerUnit ?? finderMatch?.latestLandedCostPerUnit ?? null;
      if (rawUnitCost === null || rawUnitCost <= 0) continue;

      const unitCostBasis =
        profitSettings.claimPurchaseGstInputCredit && profitSettings.purchaseGstRatePercent > 0
          ? rawUnitCost / (1 + profitSettings.purchaseGstRatePercent / 100)
          : rawUnitCost;
      const lineCost = unitCostBasis * qty;

      const revenueShare =
        order.subtotal > 0 ? (item.unitPrice * qty) / order.subtotal : qty / totalOrderUnits;
      const unitShare = qty / totalOrderUnits;
      const allocatedFee = orderGatewayFeeTotal * revenueShare;
      const allocatedOrderFixed = orderFixedCost * unitShare;
      const returnAllowLine = taxableLine * (profitSettings.returnAllowancePercent / 100);
      const lineNet = taxableLine - lineCost - allocatedFee - allocatedOrderFixed - returnAllowLine;

      const cur = netProfitSoldByProductId.get(targetId) || { totalNet: 0, hasAnyCost: false };
      cur.totalNet += lineNet;
      cur.hasAnyCost = true;
      netProfitSoldByProductId.set(targetId, cur);
    }
  }

  const productProfitReport = finderRecords.map((r) => {
    const unitCostBasis = r.latestLandedCostPerUnit ?? r.avgLandedCostPerUnit ?? 0;
    const avgCostPerUnit = r.avgLandedCostPerUnit ?? r.latestLandedCostPerUnit ?? 0;
    const profitPerUnit = r.profitPerUnit ?? (unitCostBasis > 0 ? Math.round(r.product.price - unitCostBasis) : 0);
    const marginPercent =
      r.marginPercent ??
      (unitCostBasis > 0 && r.product.price > 0
        ? Math.round((profitPerUnit / r.product.price) * 1000) / 10
        : 0);
    const realizedProfit = r.realizedProfit;
    const totalCostOfSold = Math.max(0, Math.round(r.totalSalesRevenue - realizedProfit));

    const hasCost = r.batches.length > 0 && avgCostPerUnit > 0;
    const netBreakdown = hasCost
      ? computeNetUnitProfitBreakdown(r.product.price, avgCostPerUnit, profitSettings, { gstInclusive: false })
      : null;
    const soldAgg = netProfitSoldByProductId.get(r.product.id);
    const netProfitSold =
      hasCost && soldAgg?.hasAnyCost
        ? Math.round(soldAgg.totalNet)
        : hasCost && r.soldQuantity === 0
        ? 0
        : null;

    return {
      productCode: r.productCode,
      productName: r.product.name,
      category: r.product.category,
      sellingPrice: r.product.price,
      avgCostPerUnit,
      profitPerUnit,
      marginPercent,
      hasCost,
      netProfitPerUnit: netBreakdown ? netBreakdown.netProfitPerUnit : null,
      netMarginPercent: netBreakdown ? netBreakdown.netMarginPercent : null,
      netProfitSold,
      gstRatePercent: getEffectiveGstRate(r.product.price, r.product.gstRatePercent),
      taxableValuePerUnit: Math.round((netBreakdown?.taxableValue ?? r.product.price) * 100) / 100,
      unitsSold: r.soldQuantity,
      salesRevenue: r.totalSalesRevenue,
      totalCostOfSold,
      realizedProfit,
    };
  });

  // 6. Stock Valuation
  const stockValuation = finderRecords.map((r) => {
    const unitCost = r.latestLandedCostPerUnit ?? r.avgLandedCostPerUnit ?? 0;
    const costValuation = Math.round(r.availableStock * unitCost);
    const retailValuation = Math.round(r.availableStock * r.product.price);
    const stockStatus: 'In Stock' | 'Low Stock' | 'Out of Stock' =
      r.availableStock <= 0
        ? 'Out of Stock'
        : r.availableStock <= LOW_STOCK_THRESHOLD
        ? 'Low Stock'
        : 'In Stock';
    return {
      productCode: r.productCode,
      productName: r.product.name,
      category: r.product.category,
      availableStock: r.availableStock,
      unitCost,
      sellingPrice: r.product.price,
      costValuation,
      retailValuation,
      potentialProfit: Math.max(0, retailValuation - costValuation),
      stockStatus,
    };
  });

  // 7. Monthly Purchase Summary
  const mPurchaseMap = new Map<string, ReportsBundle['monthlyPurchaseSummary'][number]>();
  for (const b of batches) {
    const month = (b.purchaseDate || b.createdAt).slice(0, 7) || 'Unknown';
    const cur = mPurchaseMap.get(month) || {
      month,
      batchCount: 0,
      unitsPurchased: 0,
      basePurchaseAmount: 0,
      additionalCosts: 0,
      totalLandedSpend: 0,
    };
    cur.batchCount += 1;
    cur.unitsPurchased += b.quantityPurchased;
    cur.basePurchaseAmount += Math.round(b.purchasePrice * b.quantityPurchased);
    cur.additionalCosts += b.additionalCosts;
    cur.totalLandedSpend += b.totalLandedCost;
    mPurchaseMap.set(month, cur);
  }
  const monthlyPurchaseSummary = [...mPurchaseMap.values()].sort((a, b) => b.month.localeCompare(a.month));

  // 8. Monthly Sales Summary
  const mSalesMap = new Map<string, ReportsBundle['monthlySalesSummary'][number]>();
  for (const o of activeOrders) {
    const month = (o.createdAt || '').slice(0, 7) || 'Unknown';
    const units = (o.items || []).reduce((acc, i) => acc + Math.max(0, Number(i.quantity) || 0), 0);
    const cur = mSalesMap.get(month) || {
      month,
      orderCount: 0,
      unitsSold: 0,
      grossSubtotal: 0,
      discounts: 0,
      gstCollected: 0,
      netSalesTotal: 0,
      paidTotal: 0,
    };
    cur.orderCount += 1;
    cur.unitsSold += units;
    cur.grossSubtotal += o.subtotal || 0;
    cur.discounts += o.discount || 0;
    cur.gstCollected += o.taxes || 0;
    cur.netSalesTotal += o.total || 0;
    if (o.paymentStatus === 'paid') cur.paidTotal += o.total || 0;
    mSalesMap.set(month, cur);
  }
  const monthlySalesSummary = [...mSalesMap.values()].sort((a, b) => b.month.localeCompare(a.month));

  const soldRowsWithCost = productProfitReport.filter((p) => p.netProfitSold !== null);
  const totalNetProfitSold = soldRowsWithCost.length
    ? soldRowsWithCost.reduce((acc, p) => acc + (p.netProfitSold || 0), 0)
    : null;

  const summary = {
    totalProducts: finderRecords.length,
    totalSuppliers: store.suppliers!.length,
    totalPurchaseBatches: batches.length,
    totalPurchaseSpend: batches.reduce((acc, b) => acc + b.totalLandedCost, 0),
    totalUnitsPurchased: batches.reduce((acc, b) => acc + b.quantityPurchased, 0),
    totalUnitsSold: finderRecords.reduce((acc, r) => acc + r.soldQuantity, 0),
    totalSalesRevenue: activeOrders.reduce((acc, o) => acc + (o.total || 0), 0),
    estimatedProfit: productProfitReport.reduce((acc, p) => acc + p.realizedProfit, 0),
    totalNetProfitSold,
    totalStockValuationCost: stockValuation.reduce((acc, s) => acc + s.costValuation, 0),
    totalStockValuationRetail: stockValuation.reduce((acc, s) => acc + s.retailValuation, 0),
    lowStockCount: stockValuation.filter((s) => s.stockStatus === 'Low Stock').length,
    outOfStockCount: stockValuation.filter((s) => s.stockStatus === 'Out of Stock').length,
  };

  return {
    generatedAt: new Date().toISOString(),
    profitSettings,
    profitSettingsConfigured,
    summary,
    supplierWisePurchase,
    productWisePurchase,
    purchaseCostReport,
    salesReport,
    productProfitReport,
    stockValuation,
    monthlyPurchaseSummary,
    monthlySalesSummary,
  };
}
