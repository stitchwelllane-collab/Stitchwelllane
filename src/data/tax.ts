/**
 * GST on garments (listed prices are BEFORE GST; GST is added at checkout).
 * Per piece: taxable value up to ₹2,500 -> 5% GST, above ₹2,500 -> 18% GST.
 */
export const GST_LOW_RATE = 5;
export const GST_HIGH_RATE = 18;
export const GST_THRESHOLD = 2500;

export const FREE_SHIPPING_THRESHOLD = 1499;
export const STANDARD_SHIPPING_FEE = 99;
export const EXPRESS_SHIPPING_FEE = 149;

export interface GstRateConfig {
  lowRate?: number;
  highRate?: number;
  threshold?: number;
  /** When true, listed prices already include GST (extract tax instead of adding on top). */
  pricesIncludeGst?: boolean;
  /** Seller state for intra-state (CGST+SGST) vs inter-state (IGST) split. Defaults to 'Gujarat'. */
  sellerState?: string;
  /** Buyer shipping state for CGST+SGST vs IGST split. */
  buyerState?: string;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** GST slab for one piece at this pre-GST price (or configurable rates). */
export const gstRateForPrice = (unitPrice: number, cfg?: GstRateConfig): number => {
  const low = cfg?.lowRate ?? GST_LOW_RATE;
  const high = cfg?.highRate ?? GST_HIGH_RATE;
  const thresh = cfg?.threshold ?? GST_THRESHOLD;
  return unitPrice <= thresh ? low : high;
};

/**
 * Single source of truth for effective product GST rate:
 * uses product-level manual/HSN `gstRatePercent` when configured,
 * otherwise falls back to the CBIC ₹2,500 per-piece garment slab rule (5% <= ₹2,500, 18% > ₹2,500).
 */
export const getEffectiveGstRate = (
  unitPrice: number,
  customGstRatePercent?: number | null,
  cfg?: GstRateConfig
): number => {
  if (
    customGstRatePercent !== undefined &&
    customGstRatePercent !== null &&
    String(customGstRatePercent).trim() !== '' &&
    Number.isFinite(Number(customGstRatePercent)) &&
    Number(customGstRatePercent) >= 0
  ) {
    return round2(Number(customGstRatePercent));
  }
  return gstRateForPrice(unitPrice, cfg);
};

/** Determines whether a transaction is intra-state (CGST + SGST) vs inter-state (IGST). */
export const isIntraStateTransaction = (sellerState?: string, buyerState?: string): boolean => {
  const seller = (sellerState || 'Gujarat').trim().toLowerCase();
  const buyer = (buyerState || '').trim().toLowerCase();
  return Boolean(seller && buyer && seller === buyer);
};

/** Splits a GST amount into CGST + SGST (same-state) or IGST (inter-state). */
export const splitGstAmount = (taxAmount: number, isIntraState: boolean) => {
  const safeTax = Math.max(0, round2(taxAmount));
  if (isIntraState) {
    const cgst = round2(safeTax / 2);
    const sgst = round2(safeTax - cgst);
    return { cgst, sgst, igst: 0 };
  }
  return { cgst: 0, sgst: 0, igst: safeTax };
};

/** GST already inside an inclusive amount at one rate. */
export const gstIncluded = (amount: number, ratePercent: number) =>
  Math.round((Math.max(0, amount) * ratePercent) / (100 + ratePercent));

export const gstLabel = (rates: number[]) =>
  rates.length ? rates.map((r) => `${r}%`).join(' + ') : `${GST_LOW_RATE}%`;

/**
 * GST calculation for a whole bag.
 * - Uses product-level `gstRatePercent` when set; otherwise per-piece slab (<= ₹2,500 -> 5%, > ₹2,500 -> 18%).
 * - Pre-agreed coupon discounts reduce taxable value proportionally across items (GST Sec. 15(3)).
 * - Respects `cfg.pricesIncludeGst` so GST is NEVER double-added to GST-inclusive prices.
 */
export function gstForItems(
  items: { price: number; quantity: number; gstRatePercent?: number }[],
  discount = 0,
  cfg?: GstRateConfig
) {
  const subtotal = items.reduce((a, it) => a + it.price * it.quantity, 0);
  const factor = subtotal > 0 ? Math.max(0, subtotal - discount) / subtotal : 0;
  const inclusive = Boolean(cfg?.pricesIncludeGst);
  let taxes = 0;
  const rates = new Set<number>();
  for (const it of items) {
    const rate = getEffectiveGstRate(it.price, it.gstRatePercent, cfg);
    rates.add(rate);
    const lineValue = it.price * it.quantity * factor;
    taxes += inclusive ? (lineValue * rate) / (100 + rate) : (lineValue * rate) / 100;
  }
  const list = [...rates].sort((a, b) => a - b);
  return { taxes: Math.round(taxes), rates: list, label: gstLabel(list), taxInclusive: inclusive };
}

/**
 * Shared order totals helper used by Shopping Bag, Checkout, Razorpay order creation,
 * and server-side order verification so every surface computes identical numbers.
 * Free shipping threshold & coupon discounts operate on the item subtotal.
 */
export function calculateOrderSummary(
  items: { price: number; quantity: number; gstRatePercent?: number }[],
  discount = 0,
  deliveryMethod: 'standard' | 'express' | string = 'standard',
  cfg?: GstRateConfig
) {
  const subtotal = items.reduce((a, it) => a + it.price * it.quantity, 0);
  const appliedDiscount = Math.min(Math.max(0, discount), subtotal);
  const netItemsAmount = Math.max(0, subtotal - appliedDiscount);
  const isFreeStandard = subtotal >= FREE_SHIPPING_THRESHOLD;
  const shippingFee =
    subtotal === 0
      ? 0
      : deliveryMethod === 'express'
        ? EXPRESS_SHIPPING_FEE
        : isFreeStandard
          ? 0
          : STANDARD_SHIPPING_FEE;
  const gst = gstForItems(items, appliedDiscount, cfg);
  const taxes = gst.taxes;
  const taxableAmount = gst.taxInclusive ? Math.max(0, netItemsAmount - taxes) : netItemsAmount;
  const total = gst.taxInclusive ? netItemsAmount + shippingFee : netItemsAmount + shippingFee + taxes;
  const intraState = cfg?.buyerState
    ? isIntraStateTransaction(cfg.sellerState, cfg.buyerState)
    : undefined;
  const split = intraState !== undefined ? splitGstAmount(taxes, intraState) : undefined;
  return {
    subtotal,
    discount: appliedDiscount,
    taxableAmount,
    isFreeStandard,
    shippingFee,
    taxes,
    taxInclusive: gst.taxInclusive,
    taxRateLabel: gst.label,
    taxRatePercent: gst.rates[gst.rates.length - 1] ?? GST_LOW_RATE,
    taxRates: gst.rates,
    isIntraState: intraState,
    cgst: split?.cgst,
    sgst: split?.sgst,
    igst: split?.igst,
    total,
  };
}
