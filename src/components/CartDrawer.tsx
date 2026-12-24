import React, { useState, useEffect, useMemo } from 'react';
import { calculateOrderSummary, FREE_SHIPPING_THRESHOLD, getEffectiveGstRate } from '../data/tax';
import {
  X,
  Trash2,
  ShoppingBag,
  ArrowRight,
  Tag,
  Check,
  Truck,
  Sparkles,
  ChevronRight,
  Clock,
  Lock,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { evaluateBagCoupons, formatISTDateTime } from '../utils/couponUtils';
import type { Coupon } from '../types';

export const CartDrawer: React.FC = () => {
  const {
    isCartOpen,
    setIsCartOpen,
    cart,
    removeFromCart,
    updateQuantity,
    cartSubtotal,
    appliedCoupon,
    discountAmount,
    applyCoupon,
    removeCoupon,
    coupons,
    refreshCoupons,
    navigate,
  } = useShop();

  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState<string | null>(null);
  const [couponFeedback, setCouponFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [showCouponsSheet, setShowCouponsSheet] = useState(false);

  // Refresh live coupons & IST statuses whenever the Shopping Bag opens
  useEffect(() => {
    if (isCartOpen) {
      refreshCoupons();
    } else {
      setShowCouponsSheet(false);
    }
  }, [isCartOpen]);

  const evaluated = useMemo(
    () => evaluateBagCoupons(coupons, cartSubtotal),
    [coupons, cartSubtotal]
  );

  if (!isCartOpen) return null;

  const isFreeShipping = cartSubtotal >= FREE_SHIPPING_THRESHOLD;
  const amountNeededForFree = Math.max(0, FREE_SHIPPING_THRESHOLD - cartSubtotal);
  const progressPercent = Math.min(100, Math.round((cartSubtotal / FREE_SHIPPING_THRESHOLD) * 100));

  const summary = calculateOrderSummary(
    cart.map((it) => ({
      price: it.product.price,
      quantity: it.quantity,
      gstRatePercent: it.product.gstRatePercent,
    })),
    discountAmount,
    'standard'
  );
  const shippingFee = summary.shippingFee;
  const estimatedTaxes = summary.taxes;
  const finalTotal = summary.total;

  const showFeedback = (res: { success: boolean; message: string }) => {
    setCouponFeedback(res);
    setTimeout(() => setCouponFeedback(null), 4500);
  };

  const applySelectedCode = async (code: string, closeSheetOnSuccess = false) => {
    const clean = code.trim();
    if (!clean) return;
    setCouponInput(clean.toUpperCase());
    setCouponLoading(clean.toUpperCase());
    const res = await applyCoupon(clean);
    setCouponLoading(null);
    showFeedback(res);
    if (res.success) {
      if (closeSheetOnSuccess) {
        setShowCouponsSheet(false);
      }
    }
  };

  const handleApplyCouponForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    await applySelectedCode(couponInput, true);
  };

  const handleApplyBestCoupon = async () => {
    if (!evaluated.best) return;
    await applySelectedCode(evaluated.best.coupon.code, true);
  };

  const handleRemoveCoupon = () => {
    removeCoupon();
    setCouponInput('');
    setCouponFeedback({ success: true, message: 'Coupon removed. Bag total updated.' });
    setTimeout(() => setCouponFeedback(null), 3000);
  };

  const handleProceedCheckout = () => {
    setShowCouponsSheet(false);
    setIsCartOpen(false);
    navigate('checkout');
  };

  const hasBetterOffer = Boolean(
    evaluated.best &&
      (!appliedCoupon ||
        (appliedCoupon.code.toUpperCase() !== evaluated.best.coupon.code.toUpperCase() &&
          evaluated.best.discountAmount > discountAmount))
  );

  const renderDiscountBadge = (c: Coupon) =>
    c.discountType === 'percentage'
      ? `${c.discountValue}% OFF`
      : `₹${Number(c.discountValue).toLocaleString('en-IN')} OFF`;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        onClick={() => setIsCartOpen(false)}
        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-0 sm:pl-10">
        <div className="relative w-screen max-w-md bg-[#FAF8F5] border-l border-[#E8E2D6] shadow-2xl flex flex-col justify-between">
          {/* Header */}
          <div className="p-5 border-b border-[#E8E2D6] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[#3D4E41]" />
              <h2 className="font-editorial text-xl font-bold text-[#181818]">Shopping Bag</h2>
              <span className="text-xs text-[#888073] font-sans tabular-nums">
                ({cart.reduce((a, b) => a + b.quantity, 0)} items)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsCartOpen(false)}
              className="p-1.5 text-[#524E47] hover:text-[#181818] rounded-full hover:bg-[#EFE9DF] transition-colors cursor-pointer"
              aria-label="Close shopping bag"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Free Shipping Progress Strip */}
          <div className="bg-[#F3EFE8] px-5 py-3 border-b border-[#E8E2D6]">
            <div className="flex items-center justify-between text-xs text-[#524E47] mb-1.5 font-medium">
              <span className="flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#3D4E41]" />
                {isFreeShipping ? (
                  <strong className="text-[#2F5233]">You have unlocked Free Shipping!</strong>
                ) : (
                  <span>
                    Add{' '}
                    <strong className="text-[#181818]">
                      ₹{amountNeededForFree.toLocaleString('en-IN')}
                    </strong>{' '}
                    for Free Shipping
                  </span>
                )}
              </span>
              <span className="tabular-nums font-semibold">{progressPercent}%</span>
            </div>
            <div className="w-full bg-[#E0D8CB] h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-[#3D4E41] h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-5 divide-y divide-[#EFE9DF]">
            {cart.length > 0 ? (
              cart.map((item) => (
                <div key={item.id} className="py-4 first:pt-0 flex gap-4">
                  {/* Thumbnail */}
                  <img
                    src={item.product.images[0]}
                    alt={item.product.name}
                    referrerPolicy="no-referrer"
                    className="w-18 h-22 object-cover rounded bg-[#F3EFE8] border border-[#E0D8CB] shrink-0"
                  />

                  {/* Info */}
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between items-start">
                        <h4 className="text-xs font-semibold text-[#181818] line-clamp-1 pr-2">
                          {item.product.name}
                        </h4>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          className="text-[#9E988D] hover:text-rose-600 transition-colors p-0.5 cursor-pointer"
                          title="Remove item"
                          aria-label={`Remove ${item.product.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p className="text-[11px] text-[#736E66] mt-0.5">
                        Size: <strong className="text-[#181818]">{item.size}</strong> · Color:{' '}
                        <strong className="text-[#181818]">{item.color}</strong>
                      </p>
                    </div>

                    <div className="flex items-center justify-between mt-3">
                      {/* Quantity Stepper */}
                      <div className="flex items-center border border-[#D5CBB9] rounded bg-white text-xs">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          className="px-2 py-0.5 text-[#524E47] hover:bg-[#F3EFE8] cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          -
                        </button>
                        <span className="px-2.5 py-0.5 font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          className="px-2 py-0.5 text-[#524E47] hover:bg-[#F3EFE8] cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      {/* Line Price in INR with Crossed Out Original */}
                      <div className="flex flex-col items-end">
                        <span className="text-xs font-bold text-[#181818] tabular-nums">
                          ₹{(item.product.price * item.quantity).toLocaleString('en-IN')}
                        </span>
                        {item.product.originalPrice > item.product.price && (
                          <span className="text-[10px] text-[#948D81] line-through tabular-nums">
                            ₹{(item.product.originalPrice * item.quantity).toLocaleString('en-IN')}
                          </span>
                        )}
                        <span className="text-[10px] text-[#736E66]">
                          + {getEffectiveGstRate(item.product.price, item.product.gstRatePercent)}% GST extra
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-20 text-center space-y-3">
                <ShoppingBag className="w-10 h-10 text-[#C5BBAA] mx-auto" />
                <p className="text-sm font-semibold text-[#181818]">Your shopping bag is empty</p>
                <p className="text-xs text-[#736E66] max-w-xs mx-auto">
                  Explore our modern linen shirts, tailored trousers, and draped festive wear.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    navigate('shop');
                  }}
                  className="px-5 py-2.5 bg-[#181818] text-white text-xs uppercase tracking-wider rounded font-medium cursor-pointer"
                >
                  Start Shopping
                </button>
              </div>
            )}
          </div>

          {/* Footer: Premium Coupon Section + Total Breakdown + Checkout CTA */}
          {cart.length > 0 && (
            <div className="p-5 bg-white border-t border-[#E8E2D6] space-y-3.5">
              {/* Apply Coupon Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-[#8F774B]" />
                    <span className="text-xs font-bold uppercase tracking-wider text-[#181818]">
                      Apply Coupon
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      refreshCoupons();
                      setShowCouponsSheet(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8F774B] hover:text-[#181818] transition-colors cursor-pointer"
                  >
                    <span>
                      View Available Coupons
                      {evaluated.active.length > 0 ? ` (${evaluated.active.length})` : ''}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Best Offer Quick Strip */}
                {hasBetterOffer && evaluated.best && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF5E9] border border-[#DFCCA3]">
                    <div className="min-w-0 flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-[#8F774B] shrink-0" />
                      <p className="text-[11px] text-[#3A3020] leading-tight truncate">
                        Save <strong className="text-[#181818]">₹{evaluated.best.discountAmount.toLocaleString('en-IN')}</strong> with{' '}
                        <span className="font-mono font-bold text-[#181818]">{evaluated.best.coupon.code}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!!couponLoading}
                      onClick={handleApplyBestCoupon}
                      className="shrink-0 px-2.5 py-1 rounded bg-[#181818] text-white text-[10px] font-bold uppercase tracking-wider hover:bg-[#2F2E2C] disabled:opacity-50 cursor-pointer"
                    >
                      {couponLoading === evaluated.best.coupon.code.toUpperCase() ? '...' : 'Apply Best'}
                    </button>
                  </div>
                )}

                {!appliedCoupon ? (
                  <form onSubmit={handleApplyCouponForm} className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 text-[#888073] absolute left-3 top-2.5" />
                      <input
                        type="text"
                        placeholder="Enter coupon code"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 text-xs border border-[#D5CBB9] rounded-lg uppercase placeholder:normal-case focus:outline-none focus:border-[#181818] bg-[#FAF8F5]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!!couponLoading || !couponInput.trim()}
                      className="px-4 py-2 bg-[#181818] text-xs font-semibold text-white rounded-lg hover:bg-[#2F2E2C] disabled:opacity-40 cursor-pointer"
                    >
                      {couponLoading && couponLoading === couponInput.trim().toUpperCase()
                        ? '...'
                        : 'Apply'}
                    </button>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-2 p-2.5 bg-emerald-50/90 border border-emerald-200 rounded-lg text-xs text-emerald-950">
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3 h-3" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold tracking-wide font-mono text-[11.5px] truncate">
                          {appliedCoupon.code} applied
                        </p>
                        <p className="text-[11px] text-emerald-800 font-medium">
                          You save ₹{discountAmount.toLocaleString('en-IN')} on this bag
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        className="text-rose-700 hover:underline text-[11px] font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                      {evaluated.active.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setShowCouponsSheet(true)}
                          className="text-[#8F774B] hover:underline text-[10px] font-semibold cursor-pointer"
                        >
                          Change
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {couponFeedback && (
                  <p
                    className={`text-[11px] font-medium px-2.5 py-1.5 rounded border ${
                      couponFeedback.success
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {couponFeedback.message}
                  </p>
                )}
              </div>

              {/* Price Breakdown */}
              <div className="space-y-1.5 text-xs text-[#524E47] pt-2.5 border-t border-[#F0ECE1]">
                <div className="flex justify-between">
                  <span>Bag Subtotal</span>
                  <span className="font-semibold text-[#181818] tabular-nums">
                    ₹{cartSubtotal.toLocaleString('en-IN')}
                  </span>
                </div>

                {discountAmount > 0 && appliedCoupon && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      Coupon Discount{' '}
                      <span className="font-mono text-[10.5px]">({appliedCoupon.code})</span>
                    </span>
                    <span className="font-semibold tabular-nums">
                      -₹{discountAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>Delivery Charges</span>
                  <span className="tabular-nums">
                    {shippingFee === 0 ? (
                      <strong className="text-emerald-700 font-semibold">FREE</strong>
                    ) : (
                      `₹${shippingFee}`
                    )}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span>GST ({summary.taxRateLabel})</span>
                  <span className="tabular-nums">₹{estimatedTaxes.toLocaleString('en-IN')}</span>
                </div>

                <div className="flex justify-between text-sm font-bold text-[#181818] pt-2 border-t border-[#E8E2D6]">
                  <span>Final Payable Amount</span>
                  <span className="text-base tabular-nums">
                    ₹{finalTotal.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* CTAs */}
              <div className="space-y-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleProceedCheckout}
                  className="w-full py-3.5 bg-[#181818] text-[#FAF8F5] text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-[#2F2E2C] transition-colors flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <span>Proceed to Checkout</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="w-full py-1.5 text-xs text-[#736E66] hover:text-[#181818] hover:underline text-center cursor-pointer"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          )}

          {/* Premium Slide-Up Available Coupons Sheet (stays neatly inside the Shopping Bag drawer) */}
          {showCouponsSheet && cart.length > 0 && (
            <div className="absolute inset-0 z-20 flex flex-col justify-end">
              <div
                onClick={() => setShowCouponsSheet(false)}
                className="absolute inset-0 bg-black/45 backdrop-blur-[1px] animate-in fade-in duration-150"
              />
              <div className="relative bg-[#FAF8F5] border-t-2 border-[#8F774B] rounded-t-2xl shadow-2xl max-h-[82%] flex flex-col animate-in slide-in-from-bottom-6 duration-200">
                {/* Sheet Header */}
                <div className="px-5 py-3.5 bg-white border-b border-[#E8E2D6] rounded-t-2xl flex items-center justify-between">
                  <div>
                    <h3 className="font-editorial text-lg font-bold text-[#181818] leading-tight">
                      Available Coupons
                    </h3>
                    <p className="text-[11px] text-[#736E66]">
                      Bag subtotal: <strong className="text-[#181818]">₹{cartSubtotal.toLocaleString('en-IN')}</strong> · Select one offer
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCouponsSheet(false)}
                    className="p-1.5 rounded-full text-[#524E47] hover:bg-[#F3EFE8] hover:text-[#181818] cursor-pointer"
                    aria-label="Close coupons list"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Manual Entry + Best Offer Banner */}
                <div className="px-5 py-3 bg-white border-b border-[#EFE9DF] space-y-2.5">
                  <form onSubmit={handleApplyCouponForm} className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 text-[#888073] absolute left-3 top-2.5" />
                      <input
                        type="text"
                        placeholder="Enter coupon code"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 text-xs border border-[#D5CBB9] rounded-lg uppercase placeholder:normal-case focus:outline-none focus:border-[#181818] bg-[#FAF8F5]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!!couponLoading || !couponInput.trim()}
                      className="px-4 py-2 bg-[#181818] text-xs font-semibold text-white rounded-lg hover:bg-[#2F2E2C] disabled:opacity-40 cursor-pointer"
                    >
                      {couponLoading && couponLoading === couponInput.trim().toUpperCase()
                        ? '...'
                        : 'Apply'}
                    </button>
                  </form>

                  {evaluated.best && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF5E9] border border-[#DFCCA3]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-4 h-4 text-[#8F774B] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-[#181818] truncate">
                            Best Offer: {evaluated.best.coupon.code}
                          </p>
                          <p className="text-[10.5px] text-[#6B5A37]">
                            Maximum savings of ₹{evaluated.best.discountAmount.toLocaleString('en-IN')}
                          </p>
                        </div>
                      </div>
                      {appliedCoupon?.code.toUpperCase() ===
                      evaluated.best.coupon.code.toUpperCase() ? (
                        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                          <Check className="w-3 h-3" />
                          Applied
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!!couponLoading}
                          onClick={handleApplyBestCoupon}
                          className="shrink-0 px-2.5 py-1.5 rounded bg-[#181818] text-white text-[10px] font-bold uppercase tracking-wider hover:bg-[#2F2E2C] cursor-pointer disabled:opacity-50"
                        >
                          {couponLoading === evaluated.best.coupon.code.toUpperCase()
                            ? 'Applying...'
                            : 'Apply Best'}
                        </button>
                      )}
                    </div>
                  )}

                  {couponFeedback && (
                    <p
                      className={`text-[11px] font-medium px-2.5 py-1.5 rounded border ${
                        couponFeedback.success
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {couponFeedback.message}
                    </p>
                  )}
                </div>

                {/* Scrollable Coupon Cards */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                  {evaluated.active.length === 0 ? (
                    <div className="py-10 text-center space-y-1.5">
                      <Tag className="w-8 h-8 text-[#C5BBAA] mx-auto" />
                      <p className="text-sm font-semibold text-[#181818]">No active offers right now</p>
                      <p className="text-xs text-[#736E66]">
                        You can still enter a promo code above if you have one.
                      </p>
                    </div>
                  ) : (
                    evaluated.active.map(({ coupon, eligible, discountAmount: offerSaving, amountNeeded, isBest }) => {
                      const isApplied =
                        appliedCoupon?.code.toUpperCase() === coupon.code.toUpperCase();
                      const maxCap = Number((coupon as Coupon & { maxDiscount?: number }).maxDiscount);
                      const isBusy = couponLoading === coupon.code.toUpperCase();

                      return (
                        <div
                          key={coupon.code}
                          className={`rounded-xl border transition-all overflow-hidden ${
                            isApplied
                              ? 'bg-emerald-50/70 border-emerald-400 shadow-xs'
                              : eligible
                              ? 'bg-white border-[#DFCCA3] hover:border-[#8F774B] shadow-xs'
                              : 'bg-[#F5F2EC] border-[#E0D8CB] opacity-90'
                          }`}
                        >
                          {/* Top Offer Band */}
                          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-dashed border-[#E0D8CB]">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold tracking-wider truncate border border-dashed ${
                                  eligible
                                    ? 'bg-[#FAF5E9] text-[#181818] border-[#C6AB6E]'
                                    : 'bg-[#EAE5DB] text-[#666056] border-[#C5BBAA]'
                                }`}
                              >
                                {coupon.code}
                              </span>
                              {isBest && eligible && (
                                <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#8F774B] text-white text-[9px] font-bold uppercase tracking-wider">
                                  Best Offer
                                </span>
                              )}
                            </div>

                            <span
                              className={`shrink-0 text-xs font-extrabold tracking-tight ${
                                eligible ? 'text-[#181818]' : 'text-[#736E66]'
                              }`}
                            >
                              {renderDiscountBadge(coupon)}
                            </span>
                          </div>

                          {/* Card Details */}
                          <div className="px-3.5 py-2.5 space-y-1.5">
                            {coupon.description && (
                              <p className="text-xs text-[#3F3B35] leading-snug">
                                {coupon.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#736E66]">
                              {coupon.minOrderValue > 0 && (
                                <span>
                                  Min. order:{' '}
                                  <strong className="text-[#181818]">
                                    ₹{Number(coupon.minOrderValue).toLocaleString('en-IN')}
                                  </strong>
                                </span>
                              )}
                              {Number.isFinite(maxCap) && maxCap > 0 && (
                                <span>
                                  Max. discount:{' '}
                                  <strong className="text-[#181818]">
                                    ₹{maxCap.toLocaleString('en-IN')}
                                  </strong>
                                </span>
                              )}
                            </div>

                            {coupon.expiryDate && (
                              <p className="flex items-center gap-1 text-[10px] text-[#7D766B]">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>Valid till {formatISTDateTime(coupon.expiryDate)}</span>
                              </p>
                            )}

                            {/* Action Row */}
                            <div className="pt-1.5 flex items-center justify-between gap-2">
                              {eligible ? (
                                <span className="text-[11px] font-semibold text-emerald-700">
                                  {isApplied
                                    ? `Saving ₹${offerSaving.toLocaleString('en-IN')}`
                                    : `You save ₹${offerSaving.toLocaleString('en-IN')}`}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                                  <Lock className="w-3 h-3 shrink-0" />
                                  Add ₹{amountNeeded.toLocaleString('en-IN')} more to unlock
                                </span>
                              )}

                              {isApplied ? (
                                <button
                                  type="button"
                                  onClick={handleRemoveCoupon}
                                  className="px-3 py-1 rounded-lg border border-rose-300 bg-white text-rose-700 text-[10.5px] font-bold uppercase tracking-wider hover:bg-rose-50 cursor-pointer"
                                >
                                  Remove
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!eligible || !!couponLoading}
                                  onClick={() => applySelectedCode(coupon.code, true)}
                                  className={`px-3 py-1.5 rounded-lg text-[10.5px] font-bold uppercase tracking-wider transition-colors ${
                                    eligible
                                      ? 'bg-[#181818] text-white hover:bg-[#2F2E2C] cursor-pointer disabled:opacity-50'
                                      : 'bg-[#E3DDD2] text-[#888073] cursor-not-allowed'
                                  }`}
                                >
                                  {isBusy ? 'Applying...' : 'Apply Coupon'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Sheet Note */}
                <div className="px-5 py-2.5 bg-white border-t border-[#E8E2D6] text-[10px] text-[#7D766B] text-center">
                  One coupon per order · Discounts validated in IST (Asia/Kolkata) before GST
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
