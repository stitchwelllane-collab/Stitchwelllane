import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Sparkles,
  ShieldCheck,
  RefreshCw,
  Truck,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { BRAND_CONFIG } from '../data/brandConfig';
import { getEffectiveGstRate } from '../data/tax';
import type { Product } from '../types';

const SLIDE_INTERVAL_MS = 4000;
const MAX_VISIBLE_DOTS = 7;

function isProductVisibleForSlider(product: Product): boolean {
  if (!product || !product.id || !product.name) return false;
  const raw = product as Product & {
    deleted?: boolean;
    archivedAt?: string;
    isPublished?: boolean;
    published?: boolean;
    isActive?: boolean;
    status?: string;
  };
  if (raw.deleted || raw.archivedAt) return false;
  if (raw.isPublished === false || raw.published === false || raw.isActive === false) return false;
  if (
    raw.status &&
    ['draft', 'unpublished', 'archived', 'deleted', 'inactive'].includes(
      String(raw.status).toLowerCase()
    )
  ) {
    return false;
  }
  if (!(Number(product.price) > 0)) return false;
  // Exclude unavailable / completely out-of-stock products
  if (
    Array.isArray(product.sizes) &&
    product.sizes.length > 0 &&
    product.sizes.every((s) => (Number(s.stock) || 0) <= 0)
  ) {
    return false;
  }
  return true;
}

export const HeroBanner: React.FC = () => {
  const { navigate, setShopFilters, products, loadingProducts } = useShop();

  const sliderProducts = useMemo(
    () => products.filter(isProductVisibleForSlider),
    [products]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const touchStartXRef = useRef<number | null>(null);

  const totalSlides = sliderProducts.length;
  const safeIndex = totalSlides > 0 ? currentIndex % totalSlides : 0;
  const activeProduct = totalSlides > 0 ? sliderProducts[safeIndex] : null;

  // Keep index valid if catalogue shrinks dynamically
  useEffect(() => {
    if (totalSlides === 0) {
      setCurrentIndex(0);
    } else if (currentIndex >= totalSlides) {
      setCurrentIndex(0);
    }
  }, [totalSlides, currentIndex]);

  // Automatic 4-second product rotation (pauses on hover/focus, wraps back to first product)
  useEffect(() => {
    if (totalSlides <= 1 || isPaused) return;
    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % totalSlides);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [totalSlides, isPaused]);

  // Preload next product image for smooth transitions
  useEffect(() => {
    if (totalSlides <= 1) return;
    const nextProduct = sliderProducts[(safeIndex + 1) % totalSlides];
    const nextUrl = nextProduct?.images?.[0];
    if (nextUrl) {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = nextUrl;
    }
  }, [safeIndex, totalSlides, sliderProducts]);

  const handleShop = (gender?: string) => {
    if (gender) {
      setShopFilters((prev) => ({ ...prev, gender, category: 'all' }));
    }
    navigate('shop');
  };

  const goPrev = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (totalSlides <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  };

  const goNext = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (totalSlides <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % totalSlides);
  };

  const goToSlide = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (idx < 0 || idx >= totalSlides) return;
    setCurrentIndex(idx);
  };

  const openActiveProduct = () => {
    if (!activeProduct) return;
    navigate('product', { productId: activeProduct.id });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    setIsPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX !== null && endX !== null) {
      const delta = endX - startX;
      if (delta > 40) goPrev();
      else if (delta < -40) goNext();
    }
    setIsPaused(false);
  };

  // Compute compact sliding window of indicator dots so large catalogues never overflow on mobile
  const dotIndices = useMemo(() => {
    if (totalSlides <= MAX_VISIBLE_DOTS) {
      return Array.from({ length: totalSlides }, (_, i) => i);
    }
    const half = Math.floor(MAX_VISIBLE_DOTS / 2);
    let start = Math.max(0, safeIndex - half);
    let end = start + MAX_VISIBLE_DOTS;
    if (end > totalSlides) {
      end = totalSlides;
      start = end - MAX_VISIBLE_DOTS;
    }
    return Array.from({ length: end - start }, (_, i) => start + i);
  }, [totalSlides, safeIndex]);

  // Pricing for active product (GST-inclusive display using existing tax helper)
  const activePricing = useMemo(() => {
    if (!activeProduct) return null;
    const basePrice = Number(activeProduct.price) || 0;
    const originalBase = Number(activeProduct.originalPrice) || 0;
    const gstRate = getEffectiveGstRate(basePrice, activeProduct.gstRatePercent);
    const inclusivePrice = Math.round(basePrice * (1 + gstRate / 100));
    const hasValidDiscount = originalBase > basePrice;
    const origGstRate = hasValidDiscount
      ? getEffectiveGstRate(originalBase, activeProduct.gstRatePercent)
      : gstRate;
    const inclusiveOriginal = hasValidDiscount
      ? Math.round(originalBase * (1 + origGstRate / 100))
      : 0;
    const computedPct = hasValidDiscount
      ? Math.round(((originalBase - basePrice) / originalBase) * 100)
      : 0;
    const discountPercent =
      hasValidDiscount && Number(activeProduct.discountPercent) > 0
        ? Math.min(99, Math.round(Number(activeProduct.discountPercent)))
        : computedPct;
    return {
      gstRate,
      inclusivePrice,
      hasValidDiscount: hasValidDiscount && inclusiveOriginal > inclusivePrice,
      inclusiveOriginal,
      discountPercent,
    };
  }, [activeProduct]);

  const activeImgSrc =
    activeProduct && !failedImages[activeProduct.id] && activeProduct.images?.[0]
      ? activeProduct.images[0]
      : '/logo.jpg';

  return (
    <section className="relative w-full overflow-hidden border-b border-[#E8E2D6] bg-[#FAF8F5]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Text Column (UNCHANGED) */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="inline-flex items-center gap-2 self-start bg-[#EFE9DF] border border-[#D5CBB9] px-3 py-1 rounded-full text-xs font-semibold tracking-[0.12em] uppercase text-[#181818]">
              <span className="font-editorial font-bold text-[11px] px-1.5 py-0.5 rounded bg-[#181818] text-[#FAF8F5] tracking-wider">SL</span>
              <Sparkles className="w-3.5 h-3.5 text-[#3D4E41]" />
              <span>Stitchwelllane · Festive Atelier & Couture</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-editorial font-bold text-[#181818] tracking-tight leading-[1.08] [text-wrap:balance]">
              Stitchwelllane
              <span className="block text-2xl sm:text-3xl lg:text-4xl font-normal text-[#555047] mt-1.5">
                Style That Feels Like You.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-[#555047] font-normal leading-relaxed max-w-xl">
              Discover timeless celebratory silhouettes — handcrafted sequin anarkalis, mulberry silk velvet kurtas, and regal zari sharara sets. Thoughtfully tailored for celebrations and quiet modern poise.
            </p>

            {/* CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={() => handleShop('women')}
                className="px-6 py-3.5 bg-[#181818] text-[#FAF8F5] text-sm font-medium rounded hover:bg-[#2F2E2C] transition-colors whitespace-nowrap shadow-sm flex items-center gap-2 group cursor-pointer"
              >
                <span>Shop Festive Collection</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>

              <button
                onClick={() => navigate('our-work')}
                className="px-6 py-3.5 bg-white text-[#181818] border border-[#D5CBB9] text-sm font-medium rounded hover:bg-[#F3EFE8] transition-colors whitespace-nowrap shadow-xs cursor-pointer"
              >
                Our Craft & Process &rarr;
              </button>
            </div>

            {/* Subtle Brand Trust Micro-Strip */}
            <div className="pt-6 border-t border-[#E8E2D6] grid grid-cols-3 gap-4 text-xs text-[#635E54]">
              <div>
                <p className="font-semibold text-[#181818]">Authentic Craft</p>
                <p className="text-[11px] text-[#7A746B] mt-0.5">Zari, Brocade & Chikankari</p>
              </div>
              <div>
                <p className="font-semibold text-[#181818]">Tailored Grace</p>
                <p className="text-[11px] text-[#7A746B] mt-0.5">With seam margin ease</p>
              </div>
              <div>
                <p className="font-semibold text-[#181818]">Complimentary</p>
                <p className="text-[11px] text-[#7A746B] mt-0.5">Pan-India delivery ₹1,499+</p>
              </div>
            </div>
          </div>

          {/* Right Editorial Visual Column — Automatic All-Products Advertisement Slider */}
          <div className="lg:col-span-6 relative">
            <div
              role="region"
              aria-roledescription="carousel"
              aria-label="Featured Stitchwelllane products advertisement slider"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onFocus={() => setIsPaused(true)}
              onBlur={() => setIsPaused(false)}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="group relative aspect-[4/3] sm:aspect-[4/3] rounded-lg overflow-hidden bg-[#E2DACB] shadow-lg border border-[#DDD4C5] select-none"
            >
              {/* Loading state */}
              {loadingProducts && !activeProduct && (
                <div className="w-full h-full flex flex-col items-center justify-center bg-[#EFE9DF] animate-pulse">
                  <Sparkles className="w-7 h-7 text-[#8F774B] mb-2" />
                  <p className="text-xs font-medium text-[#6E685C] tracking-wide">
                    Loading collection showcase…
                  </p>
                </div>
              )}

              {/* Empty catalogue safe fallback */}
              {!loadingProducts && !activeProduct && (
                <div className="w-full h-full flex flex-col items-center justify-center bg-[#EFE9DF] px-6 text-center space-y-3">
                  <span className="font-editorial text-2xl font-bold text-[#181818]">
                    The Festive Atelier Collection
                  </span>
                  <p className="text-xs text-[#6E685C] max-w-xs">
                    Explore our curated Indian ethnic and celebratory silhouettes.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleShop()}
                    className="px-4 py-2 bg-[#181818] text-[#FAF8F5] text-xs font-semibold rounded hover:bg-[#2F2E2C] cursor-pointer"
                  >
                    Explore Shop
                  </button>
                </div>
              )}

              {/* Active Product Advertisement Slide */}
              {activeProduct && activePricing && (
                <>
                  <div
                    onClick={openActiveProduct}
                    role="link"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openActiveProduct();
                      }
                    }}
                    aria-label={`View ${activeProduct.name}`}
                    className="w-full h-full cursor-pointer"
                  >
                    <img
                      key={activeProduct.id}
                      src={activeImgSrc}
                      alt={activeProduct.name}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) =>
                          prev[activeProduct.id] ? prev : { ...prev, [activeProduct.id]: true }
                        )
                      }
                      className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.03] animate-in fade-in duration-500"
                    />
                  </div>

                  {/* Subtle top discount & slide count pills */}
                  <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
                    {activePricing.hasValidDiscount && activePricing.discountPercent > 0 ? (
                      <span className="px-2.5 py-1 rounded bg-[#B85338] text-white text-[10px] font-bold uppercase tracking-wider shadow-sm">
                        {activePricing.discountPercent}% Off
                      </span>
                    ) : (
                      <span />
                    )}

                    {totalSlides > 1 && (
                      <span className="px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-xs text-white/95 text-[10px] font-semibold tabular-nums">
                        {safeIndex + 1} / {totalSlides}
                      </span>
                    )}
                  </div>

                  {/* Previous / Next Navigation Arrows */}
                  {totalSlides > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={goPrev}
                        aria-label="Previous product advertisement"
                        className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#FAF8F5]/90 hover:bg-white text-[#181818] border border-[#D5CBB9]/80 shadow-md flex items-center justify-center transition-all opacity-90 sm:opacity-80 sm:group-hover:opacity-100 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>

                      <button
                        type="button"
                        onClick={goNext}
                        aria-label="Next product advertisement"
                        className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#FAF8F5]/90 hover:bg-white text-[#181818] border border-[#D5CBB9]/80 shadow-md flex items-center justify-center transition-all opacity-90 sm:opacity-80 sm:group-hover:opacity-100 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>
                    </>
                  )}

                  {/* Clean Compact Bottom Overlay (doesn't unnecessarily cover the product) */}
                  <div className="absolute bottom-0 inset-x-0 z-10 bg-gradient-to-t from-black/80 via-black/45 to-transparent pt-10 pb-3 px-3.5 sm:px-4">
                    <div
                      onClick={openActiveProduct}
                      className="bg-[#FAF8F5]/94 backdrop-blur-md border border-white/60 rounded-lg px-3 py-2.5 sm:px-3.5 sm:py-2.5 shadow-md flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-[13px] font-semibold text-[#181818] truncate leading-snug hover:text-[#3D4E41] transition-colors">
                          {activeProduct.name}
                        </p>
                        <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5">
                          <span className="text-xs sm:text-sm font-bold text-[#181818] tabular-nums">
                            ₹{activePricing.inclusivePrice.toLocaleString('en-IN')}
                          </span>
                          {activePricing.hasValidDiscount && (
                            <span className="text-[10.5px] sm:text-[11px] text-[#7D766B] line-through tabular-nums">
                              ₹{activePricing.inclusiveOriginal.toLocaleString('en-IN')}
                            </span>
                          )}
                          <span className="text-[9.5px] sm:text-[10px] text-[#6E685C] font-medium">
                            (incl. {activePricing.gstRate}% GST)
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openActiveProduct();
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#181818] hover:bg-[#2F2E2C] text-[#FAF8F5] text-[11px] font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Shop Now</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Compact Slider Indicator Dots */}
                    {totalSlides > 1 && (
                      <div
                        className="flex items-center justify-center gap-1.5 mt-2"
                        role="tablist"
                        aria-label="Product slide indicators"
                      >
                        {dotIndices.map((idx) => {
                          const isActive = idx === safeIndex;
                          const dist = Math.abs(idx - safeIndex);
                          return (
                            <button
                              key={sliderProducts[idx]?.id || idx}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              aria-label={`Show product ${idx + 1}: ${sliderProducts[idx]?.name || ''}`}
                              onClick={(e) => goToSlide(idx, e)}
                              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                                isActive
                                  ? 'w-5 bg-[#FAF8F5]'
                                  : dist >= 3
                                  ? 'w-1 bg-white/40 hover:bg-white/70'
                                  : 'w-1.5 bg-white/55 hover:bg-white/85'
                              }`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Feature Pillar Strip (UNCHANGED) */}
      <div className="bg-[#F3EFE8] border-t border-[#E8E2D6] py-3.5 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-around gap-4 text-xs text-[#524E47]">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#3D4E41]" />
            <span>Fast Shipping with Delhivery & Blue Dart</span>
          </div>
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-[#3D4E41]" />
            <span>{BRAND_CONFIG.policies.returnWindowDays}-Day Easy Store Exchange</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#3D4E41]" />
            <span>Safe INR Payments via Razorpay UPI & Cards</span>
          </div>
        </div>
      </div>
    </section>
  );
};
