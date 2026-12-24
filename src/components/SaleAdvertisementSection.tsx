import React, { useMemo } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { ProductCard } from './ProductCard';
import type { Product } from '../types';

/**
 * Configurable homepage sale advertisement settings.
 * The banner NEVER advertises a discount higher than what actually exists in live products.
 */
export const SALE_BANNER_CONFIG = {
  brandLabel: 'STITCHWELL LANE CLOTHING SL',
  announcementText: 'GRAND FESTIVE SALE  |  SPECIAL OFFERS ON PREMIUM FASHION',
  headline: 'THE GRAND SALE',
  subcopy: 'Discover timeless elegance with our premium collection for men and women.',
  /** Maximum percentage to advertise (capped at the real highest discount in the live catalog). */
  maxAdvertisedDiscountPercent: 50,
  /** Number of sale products displayed in "EXCLUSIVE SALE PICKS". */
  featuredSaleCount: 4,
};

function getRealDiscountPercent(product: Product): number {
  const orig = Number(product.originalPrice) || 0;
  const sell = Number(product.price) || 0;
  if (!(orig > sell && sell > 0)) return 0;
  return Math.round(((orig - sell) / orig) * 100);
}

function isAvailableSaleProduct(product: Product): boolean {
  if (!product || !product.id || !product.name) return false;
  if (getRealDiscountPercent(product) <= 0) return false;
  if (!product.images || product.images.length === 0 || !product.images[0]) return false;
  if (
    Array.isArray(product.sizes) &&
    product.sizes.length > 0 &&
    product.sizes.every((s) => (Number(s.stock) || 0) <= 0)
  ) {
    return false;
  }
  return true;
}

/** Shared helper returning eligible live sale products sorted by highest real discount first. */
function useLiveSaleData() {
  const { products } = useShop();
  return useMemo(() => {
    const saleProducts = products
      .filter(isAvailableSaleProduct)
      .sort((a, b) => getRealDiscountPercent(b) - getRealDiscountPercent(a));

    const actualMaxDiscount = saleProducts.length
      ? Math.max(...saleProducts.map(getRealDiscountPercent))
      : 0;

    // Never advertise a discount percentage above what is genuinely available
    const advertisedDiscount =
      actualMaxDiscount > 0
        ? Math.min(SALE_BANNER_CONFIG.maxAdvertisedDiscountPercent, actualMaxDiscount)
        : 0;

    return { saleProducts, actualMaxDiscount, advertisedDiscount };
  }, [products]);
}

/** 1. Slim Sale Announcement Bar placed directly below the navigation header on the homepage. */
export const SaleAnnouncementBar: React.FC = () => {
  const { navigate, setShopFilters } = useShop();
  const { saleProducts } = useLiveSaleData();

  if (saleProducts.length === 0) return null;

  const goToSale = () => {
    setShopFilters((prev) => ({
      ...prev,
      occasion: 'festive',
      category: 'all',
      gender: 'all',
      isBestSeller: false,
      isNewArrival: false,
    }));
    navigate('shop');
  };

  return (
    <div className="w-full bg-[#181818] border-b border-[#B89552]/40 py-2 px-4 overflow-hidden">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
        <Sparkles className="w-3.5 h-3.5 text-[#D5B778] shrink-0 hidden sm:inline" />
        <span className="sale-gold-shimmer text-[11px] sm:text-xs font-semibold tracking-[0.18em] uppercase">
          {SALE_BANNER_CONFIG.announcementText}
        </span>
        <button
          type="button"
          onClick={goToSale}
          className="inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-bold tracking-[0.14em] uppercase text-[#FAF8F5] border-b border-[#D5B778] hover:text-[#E7CE98] transition-colors cursor-pointer shrink-0"
        >
          <span>Shop Now</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

/** 2. Full-Width Luxury Champagne Beige, Metallic Gold & Obsidian Black Sale Hero Banner. */
export const SaleHeroBanner: React.FC = () => {
  const { navigate, setShopFilters } = useShop();
  const { saleProducts, advertisedDiscount } = useLiveSaleData();

  if (saleProducts.length === 0) return null;

  // Use real Stitchwelllane product photography (no fake/placeholder models)
  const primaryModel = saleProducts[0];
  const secondaryModel = saleProducts[1] || saleProducts[0];

  const handleShopSale = () => {
    setShopFilters((prev) => ({
      ...prev,
      occasion: 'festive',
      category: 'all',
      gender: 'all',
      isBestSeller: false,
      isNewArrival: false,
    }));
    navigate('shop');
  };

  return (
    <section
      aria-label="Stitchwell Lane Clothing SL Grand Sale"
      className="relative w-full overflow-hidden border-y border-[#D9C7A3] bg-gradient-to-br from-[#F4ECDC] via-[#EDE1CA] to-[#E5D5B7]"
    >
      {/* Subtle architectural gold corner accents */}
      <div className="pointer-events-none absolute inset-4 sm:inset-6 border border-[#B89552]/30 rounded-sm" />

      <div className="relative max-w-7xl mx-auto px-6 sm:px-10 lg:px-14 py-14 sm:py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Editorial Copy Column */}
          <div className="lg:col-span-6 text-center lg:text-left space-y-5 order-2 lg:order-1">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#181818] text-[#E7CE98] text-[10.5px] sm:text-[11px] font-bold tracking-[0.22em] uppercase shadow-xs">
              <Sparkles className="w-3 h-3 text-[#D5B778]" />
              <span>{SALE_BANNER_CONFIG.brandLabel}</span>
            </div>

            <div className="space-y-2">
              <h2 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#181818] leading-[1.04]">
                {SALE_BANNER_CONFIG.headline}
              </h2>

              {advertisedDiscount > 0 && (
                <p className="font-editorial text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[0.06em] bg-gradient-to-r from-[#8E6B2D] via-[#C9A45A] to-[#8E6B2D] bg-clip-text text-transparent">
                  UP TO {advertisedDiscount}% OFF
                </p>
              )}
            </div>

            <div className="w-20 h-[1.5px] bg-gradient-to-r from-[#8E6B2D] via-[#C9A45A] to-[#8E6B2D] mx-auto lg:mx-0" />

            <p className="text-sm sm:text-base text-[#4A4338] leading-relaxed max-w-lg mx-auto lg:mx-0 font-normal">
              {SALE_BANNER_CONFIG.subcopy}
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3">
              <button
                type="button"
                onClick={handleShopSale}
                className="group px-7 py-3.5 bg-[#181818] hover:bg-[#2C2A27] text-[#F4ECDC] border border-[#B89552]/60 text-xs sm:text-[13px] font-semibold tracking-[0.18em] uppercase rounded shadow-md transition-all duration-300 inline-flex items-center gap-2.5 cursor-pointer"
              >
                <span>Shop Sale Collection</span>
                <ArrowRight className="w-4 h-4 text-[#D5B778] group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </div>

          {/* Editorial Model Photography Column (Real Stitchwelllane Catalog Photography) */}
          <div className="lg:col-span-6 order-1 lg:order-2 flex justify-center lg:justify-end">
            <div className="relative w-full max-w-md lg:max-w-lg aspect-[5/4] flex items-center justify-center">
              {/* Secondary offset editorial frame */}
              {secondaryModel && (
                <div
                  onClick={() => navigate('product', { productId: secondaryModel.id })}
                  className="hidden sm:block absolute left-0 bottom-2 w-[48%] aspect-[3/4] rounded-md overflow-hidden border border-[#B89552]/60 shadow-lg bg-[#FAF8F5] cursor-pointer group transition-transform duration-500 hover:-translate-y-1"
                >
                  <img
                    src={secondaryModel.images[0]}
                    alt={secondaryModel.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-2.5 text-white">
                    <p className="text-[10px] font-semibold truncate">{secondaryModel.name}</p>
                  </div>
                </div>
              )}

              {/* Primary focal editorial frame */}
              {primaryModel && (
                <div
                  onClick={() => navigate('product', { productId: primaryModel.id })}
                  className="relative sm:ml-auto w-[78%] sm:w-[60%] aspect-[3/4] rounded-md overflow-hidden border-2 border-[#C9A45A] shadow-2xl bg-[#FAF8F5] cursor-pointer group transition-transform duration-500 hover:-translate-y-1"
                >
                  <img
                    src={primaryModel.images[0]}
                    alt={primaryModel.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-[#181818]/90 text-[#E7CE98] border border-[#C9A45A]/70 text-[10px] font-bold uppercase tracking-wider">
                    Sale Pick
                  </span>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 text-white">
                    <p className="text-xs font-semibold truncate">{primaryModel.name}</p>
                    <p className="text-[11px] text-[#E7CE98] font-bold tabular-nums mt-0.5">
                      ₹{primaryModel.price.toLocaleString('en-IN')}{' '}
                      <span className="text-white/70 line-through font-normal ml-1">
                        ₹{primaryModel.originalPrice.toLocaleString('en-IN')}
                      </span>
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

/** 3. Exclusive Sale Picks Grid — Reuses existing ProductCard (Quick View, Add to Cart, Wishlist, real prices). */
export const ExclusiveSalePicksSection: React.FC = () => {
  const { navigate, setShopFilters } = useShop();
  const { saleProducts } = useLiveSaleData();

  const picks = saleProducts.slice(0, SALE_BANNER_CONFIG.featuredSaleCount);
  if (picks.length === 0) return null;

  const handleViewAllSale = () => {
    setShopFilters((prev) => ({
      ...prev,
      occasion: 'festive',
      category: 'all',
      gender: 'all',
      isBestSeller: false,
      isNewArrival: false,
    }));
    navigate('shop');
  };

  return (
    <section className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-b border-[#E8E2D6]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 pb-4 border-b border-[#DFCCA3]">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[#9A7836]">
            Curated Markdowns · Live Catalogue
          </span>
          <h2 className="text-3xl sm:text-4xl font-editorial font-bold text-[#181818] mt-1 tracking-wide">
            EXCLUSIVE SALE PICKS
          </h2>
        </div>

        <button
          type="button"
          onClick={handleViewAllSale}
          className="text-xs font-semibold text-[#181818] hover:text-[#9A7836] hover:underline flex items-center gap-1 mt-3 sm:mt-0 cursor-pointer"
        >
          <span>View All Sale Picks ({saleProducts.length})</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {picks.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
};
