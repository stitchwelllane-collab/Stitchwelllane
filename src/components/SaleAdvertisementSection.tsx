import React, { useMemo } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useShop, type RouteType, type ShopFilterState } from '../context/ShopContext';
import { ProductCard } from './ProductCard';
import { selectActiveSaleAd } from '../utils/saleAdUtils';
import type { Product } from '../types';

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
function useLiveSaleProducts() {
  const { products } = useShop();
  return useMemo(() => {
    const saleProducts = products
      .filter(isAvailableSaleProduct)
      .sort((a, b) => getRealDiscountPercent(b) - getRealDiscountPercent(a));
    const actualMaxDiscount = saleProducts.length
      ? Math.max(...saleProducts.map(getRealDiscountPercent))
      : 0;
    return { saleProducts, actualMaxDiscount };
  }, [products]);
}

/** Safely routes an admin-configured button URL inside the SPA or to an external https:// page. */
function navigateToAdDestination(
  rawUrl: string | undefined,
  navigate: (route: RouteType, params?: Record<string, any>) => void,
  setShopFilters: React.Dispatch<React.SetStateAction<ShopFilterState>>
) {
  const target = (rawUrl || '/shop?occasion=festive').trim();
  if (/^https?:\/\//i.test(target)) {
    window.open(target, '_blank', 'noopener,noreferrer');
    return;
  }
  const [pathname, search] = target.split('?');
  const path = (pathname || '/shop').toLowerCase();
  if (path.startsWith('/shop')) {
    const sp = new URLSearchParams(search || '');
    setShopFilters({
      category: sp.get('category') || 'all',
      gender: sp.get('gender') || 'all',
      occasion: sp.get('occasion') || 'all',
      sort: (sp.get('sort') || 'featured') as ShopFilterState['sort'],
      isBestSeller: sp.get('bestSeller') === 'true',
      isNewArrival: sp.get('newArrival') === 'true',
    });
    navigate('shop');
  } else if (path.startsWith('/about')) {
    navigate('about');
  } else if (path.startsWith('/our-work') || path.startsWith('/process')) {
    navigate('our-work');
  } else if (path.startsWith('/contact')) {
    navigate('contact');
  } else if (path.startsWith('/policies')) {
    navigate('policies');
  } else {
    setShopFilters((prev) => ({ ...prev, occasion: 'festive', category: 'all', gender: 'all' }));
    navigate('shop');
  }
}

/** 1. Dynamic Sale Announcement Bar (Database-backed; auto-hidden if inactive/expired). */
export const SaleAnnouncementBar: React.FC = () => {
  const { navigate, setShopFilters, saleAds } = useShop();
  const ad = useMemo(() => selectActiveSaleAd(saleAds, 'announcement_bar'), [saleAds]);

  if (!ad) return null;

  return (
    <div className="w-full bg-[#181818] border-b border-[#B89552]/40 py-2 px-4 overflow-hidden">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
        <Sparkles className="w-3.5 h-3.5 text-[#D5B778] shrink-0 hidden sm:inline" />
        <span className="sale-gold-shimmer text-[11px] sm:text-xs font-semibold tracking-[0.18em] uppercase">
          {ad.title}
        </span>
        {ad.buttonText && (
          <button
            type="button"
            onClick={() => navigateToAdDestination(ad.buttonUrl, navigate, setShopFilters)}
            className="inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-bold tracking-[0.14em] uppercase text-[#FAF8F5] border-b border-[#D5B778] hover:text-[#E7CE98] transition-colors cursor-pointer shrink-0"
          >
            <span>{ad.buttonText}</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
};

/** 2. Dynamic Luxury Hero Sale Banner (Database-backed; auto-hidden if inactive/expired). */
export const SaleHeroBanner: React.FC = () => {
  const { navigate, setShopFilters, saleAds } = useShop();
  const { saleProducts, actualMaxDiscount } = useLiveSaleProducts();
  const ad = useMemo(() => selectActiveSaleAd(saleAds, 'hero_sale_banner'), [saleAds]);

  if (!ad) return null;

  // Never advertise a discount percentage above what genuinely exists in live products
  const rawPct = Number(ad.discountPercentage) || 0;
  const advertisedDiscount =
    rawPct > 0 && actualMaxDiscount > 0 ? Math.min(rawPct, actualMaxDiscount) : 0;

  const primaryProduct = saleProducts[0];
  const secondaryProduct = saleProducts[1] || saleProducts[0];
  const hasUploadedBanner = Boolean(ad.bannerImage && ad.bannerImage.trim());

  return (
    <section
      aria-label={ad.title}
      className="relative w-full overflow-hidden border-y border-[#D9C7A3] bg-gradient-to-br from-[#F4ECDC] via-[#EDE1CA] to-[#E5D5B7]"
    >
      <div className="pointer-events-none absolute inset-4 sm:inset-6 border border-[#B89552]/30 rounded-sm" />

      <div className="relative max-w-7xl mx-auto px-6 sm:px-10 lg:px-14 py-14 sm:py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Editorial Copy Column */}
          <div className="lg:col-span-6 text-center lg:text-left space-y-5 order-2 lg:order-1">
            {ad.subtitle && (
              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#181818] text-[#E7CE98] text-[10.5px] sm:text-[11px] font-bold tracking-[0.22em] uppercase shadow-xs">
                <Sparkles className="w-3 h-3 text-[#D5B778]" />
                <span>{ad.subtitle}</span>
              </div>
            )}

            <div className="space-y-2">
              <h2 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#181818] leading-[1.04]">
                {ad.title}
              </h2>

              {advertisedDiscount > 0 && (
                <p className="font-editorial text-3xl sm:text-4xl lg:text-5xl font-bold tracking-[0.06em] bg-gradient-to-r from-[#8E6B2D] via-[#C9A45A] to-[#8E6B2D] bg-clip-text text-transparent">
                  UP TO {advertisedDiscount}% OFF
                </p>
              )}
            </div>

            <div className="w-20 h-[1.5px] bg-gradient-to-r from-[#8E6B2D] via-[#C9A45A] to-[#8E6B2D] mx-auto lg:mx-0" />

            {ad.description && (
              <p className="text-sm sm:text-base text-[#4A4338] leading-relaxed max-w-lg mx-auto lg:mx-0 font-normal">
                {ad.description}
              </p>
            )}

            {ad.buttonText && (
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3">
                <button
                  type="button"
                  onClick={() => navigateToAdDestination(ad.buttonUrl, navigate, setShopFilters)}
                  className="group px-7 py-3.5 bg-[#181818] hover:bg-[#2C2A27] text-[#F4ECDC] border border-[#B89552]/60 text-xs sm:text-[13px] font-semibold tracking-[0.18em] uppercase rounded shadow-md transition-all duration-300 inline-flex items-center gap-2.5 cursor-pointer"
                >
                  <span>{ad.buttonText}</span>
                  <ArrowRight className="w-4 h-4 text-[#D5B778] group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            )}
          </div>

          {/* Editorial Visual Column — Admin-uploaded Banner OR Real Top-Discount Product Photos */}
          <div className="lg:col-span-6 order-1 lg:order-2 flex justify-center lg:justify-end">
            {hasUploadedBanner ? (
              <div
                onClick={() => navigateToAdDestination(ad.buttonUrl, navigate, setShopFilters)}
                className="relative w-full max-w-md lg:max-w-lg aspect-[4/3] rounded-md overflow-hidden border-2 border-[#C9A45A] shadow-2xl bg-[#FAF8F5] cursor-pointer group"
              >
                <img
                  src={ad.bannerImage}
                  alt={ad.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                />
              </div>
            ) : (
              <div className="relative w-full max-w-md lg:max-w-lg aspect-[5/4] flex items-center justify-center">
                {secondaryProduct && (
                  <div
                    onClick={() => navigate('product', { productId: secondaryProduct.id })}
                    className="hidden sm:block absolute left-0 bottom-2 w-[48%] aspect-[3/4] rounded-md overflow-hidden border border-[#B89552]/60 shadow-lg bg-[#FAF8F5] cursor-pointer group transition-transform duration-500 hover:-translate-y-1"
                  >
                    <img
                      src={secondaryProduct.images[0]}
                      alt={secondaryProduct.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-2.5 text-white">
                      <p className="text-[10px] font-semibold truncate">{secondaryProduct.name}</p>
                    </div>
                  </div>
                )}

                {primaryProduct && (
                  <div
                    onClick={() => navigate('product', { productId: primaryProduct.id })}
                    className="relative sm:ml-auto w-[78%] sm:w-[60%] aspect-[3/4] rounded-md overflow-hidden border-2 border-[#C9A45A] shadow-2xl bg-[#FAF8F5] cursor-pointer group transition-transform duration-500 hover:-translate-y-1"
                  >
                    <img
                      src={primaryProduct.images[0]}
                      alt={primaryProduct.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-[#181818]/90 text-[#E7CE98] border border-[#C9A45A]/70 text-[10px] font-bold uppercase tracking-wider">
                      Sale Pick
                    </span>
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 text-white">
                      <p className="text-xs font-semibold truncate">{primaryProduct.name}</p>
                      <p className="text-[11px] text-[#E7CE98] font-bold tabular-nums mt-0.5">
                        ₹{primaryProduct.price.toLocaleString('en-IN')}{' '}
                        <span className="text-white/70 line-through font-normal ml-1">
                          ₹{primaryProduct.originalPrice.toLocaleString('en-IN')}
                        </span>
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

/** 3. Dynamic Exclusive Sale Picks Grid (Header controlled by DB ad; real live ProductCards). */
export const ExclusiveSalePicksSection: React.FC = () => {
  const { navigate, setShopFilters, saleAds } = useShop();
  const { saleProducts } = useLiveSaleProducts();
  const ad = useMemo(() => selectActiveSaleAd(saleAds, 'exclusive_sale_picks'), [saleAds]);

  const picks = saleProducts.slice(0, 4);
  if (!ad || picks.length === 0) return null;

  return (
    <section className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-b border-[#E8E2D6]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 pb-4 border-b border-[#DFCCA3]">
        <div>
          {ad.subtitle && (
            <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[#9A7836]">
              {ad.subtitle}
            </span>
          )}
          <h2 className="text-3xl sm:text-4xl font-editorial font-bold text-[#181818] mt-1 tracking-wide">
            {ad.title}
          </h2>
          {ad.description && <p className="text-xs text-[#666056] mt-1">{ad.description}</p>}
        </div>

        {ad.buttonText && (
          <button
            type="button"
            onClick={() => navigateToAdDestination(ad.buttonUrl, navigate, setShopFilters)}
            className="text-xs font-semibold text-[#181818] hover:text-[#9A7836] hover:underline flex items-center gap-1 mt-3 sm:mt-0 cursor-pointer"
          >
            <span>
              {ad.buttonText} ({saleProducts.length})
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {picks.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
};
