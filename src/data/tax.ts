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
}

/** GST slab for one piece at this pre-GST price (or configurable rates). */
export const gstRateForPrice = (unitPrice: number, cfg?: GstRateConfig): number => {
  const low = cfg?.lowRate ?? GST_LOW_RATE;
  const high = cfg?.highRate ?? GST_HIGH_RATE;
  const thresh = cfg?.threshold ?? GST_THRESHOLD;
  return unitPrice <= thresh ? low : high;
};

/** GST already inside an inclusive amount at one rate (used only for legacy invoice inference). */
export const gstIncluded = (amount: number, ratePercent: number) =>
  Math.round((Math.max(0, amount) * ratePercent) / (100 + ratePercent));

export const gstLabel = (rates: number[]) =>
  rates.length ? rates.map((r) => `${r}%`).join(' + ') : `${GST_LOW_RATE}%`;

/**
 * GST added on top for a whole bag. Each item uses its custom gstRatePercent or the slab of its own piece price;
 * if a coupon discount applies, it is shared across items in proportion to their prices.
 */
export function gstForItems(
  items: { price: number; quantity: number; gstRatePercent?: number }[],
  discount = 0,
  cfg?: GstRateConfig
) {
  const subtotal = items.reduce((a, it) => a + it.price * it.quantity, 0);
  const factor = subtotal > 0 ? Math.max(0, subtotal - discount) / subtotal : 0;
  let taxes = 0;
  const rates = new Set<number>();
  for (const it of items) {
    const rate =
      it.gstRatePercent !== undefined && Number.isFinite(Number(it.gstRatePercent))
        ? Number(it.gstRatePercent)
        : gstRateForPrice(it.price, cfg);
    rates.add(rate);
    taxes += (it.price * it.quantity * factor * rate) / 100;
  }
  const list = [...rates].sort((a, b) => a - b);
  return { taxes: Math.round(taxes), rates: list, label: gstLabel(list) };
}

/**
 * Shared order totals helper used by Shopping Bag, Checkout, Razorpay order creation,
 * and server-side order verification so every surface computes identical numbers.
 * Free shipping threshold & coupon discounts operate on the pre-GST subtotal.
 */
export function calculateOrderSummary(
  items: { price: number; quantity: number; gstRatePercent?: number }[],
  discount = 0,
  deliveryMethod: 'standard' | 'express' | string = 'standard',
  cfg?: GstRateConfig
) {
  const subtotal = items.reduce((a, it) => a + it.price * it.quantity, 0);
  const appliedDiscount = Math.min(Math.max(0, discount), subtotal);
  const taxableAmount = Math.max(0, subtotal - appliedDiscount);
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
  const total = taxableAmount + shippingFee + taxes;
  return {
    subtotal,
    discount: appliedDiscount,
    taxableAmount,
    isFreeStandard,
    shippingFee,
    taxes,
    taxRateLabel: gst.label,
    taxRatePercent: gst.rates[gst.rates.length - 1] ?? GST_LOW_RATE,
    total,
  };
}
