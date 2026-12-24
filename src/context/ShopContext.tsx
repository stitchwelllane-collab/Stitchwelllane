import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Product, CartItem, Order, Coupon, SaleAdvertisement, UserProfile, ShippingAddress } from '../types';
import { INITIAL_PRODUCTS, INITIAL_COUPONS } from '../data/initialProducts';

export type RouteType = 
  | 'home' 
  | 'shop' 
  | 'product' 
  | 'cart' 
  | 'checkout' 
  | 'account' 
  | 'tracking' 
  | 'about' 
  | 'our-work'
  | 'contact' 
  | 'policies' 
  | 'admin_login'
  | 'admin_dashboard';

export interface ShopFilterState {
  category?: string;
  gender?: string;
  occasion?: string;
  minPrice?: number;
  maxPrice?: number;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  searchQuery?: string;
  sort?: 'featured' | 'newest' | 'price_asc' | 'price_desc' | 'rating';
}

interface ShopContextType {
  products: Product[];
  loadingProducts: boolean;
  currentRoute: RouteType;
  routeParams: Record<string, any>;
  navigate: (route: RouteType, params?: Record<string, any>) => void;
  cart: CartItem[];
  addToCart: (product: Product, size: string, color: string, quantity?: number) => void;
  removeFromCart: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartSubtotal: number;
  appliedCoupon: Coupon | null;
  discountAmount: number;
  applyCoupon: (code: string) => Promise<{ success: boolean; message: string }>;
  syncValidatedCoupon: (coupon: Coupon, discountAmount: number) => void;
  removeCoupon: () => void;
  refreshCoupons: () => Promise<void>;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;
  activeUser: UserProfile;
  setActiveUser: React.Dispatch<React.SetStateAction<UserProfile>>;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  shopFilters: ShopFilterState;
  setShopFilters: React.Dispatch<React.SetStateAction<ShopFilterState>>;
  refreshProducts: () => Promise<void>;
  coupons: Coupon[];
  saleAds: SaleAdvertisement[];
  refreshSaleAds: () => Promise<void>;
  lastPlacedOrder: Order | null;
  setLastPlacedOrder: (order: Order | null) => void;
}

const ShopContext = createContext<ShopContextType | undefined>(undefined);

const DEMO_USER: UserProfile = {
  id: 'usr-demo-01',
  name: 'Aanya Sharma',
  email: 'aanya.sharma@example.com',
  phone: '+91 98765 43210',
  role: 'customer',
  savedAddresses: [
    {
      fullName: 'Aanya Sharma',
      email: 'aanya.sharma@example.com',
      phone: '+91 98765 43210',
      street: '42, Indiranagar, 100ft Road',
      apartment: 'Apt 304, Green Palms',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
      isDefault: true,
    },
  ],
  wishlist: ['prod-01', 'prod-02'],
};

const getInitialRoute = (): RouteType => {
  if (typeof window !== 'undefined') {
    const path = window.location.pathname.toLowerCase();
    if (path === '/admin/dashboard' || path.startsWith('/admin/dashboard/')) return 'admin_dashboard';
    if (path === '/admin' || path.startsWith('/admin/')) return 'admin_login';
    if (path.startsWith('/shop')) return 'shop';
    if (path.startsWith('/checkout')) return 'checkout';
    if (path.startsWith('/account')) return 'account';
    if (path.startsWith('/tracking')) return 'tracking';
    if (path.startsWith('/about')) return 'about';
    if (path.startsWith('/our-work') || path.startsWith('/process')) return 'our-work';
    if (path.startsWith('/contact')) return 'contact';
    if (path.startsWith('/policies')) return 'policies';
  }
  return 'home';
};

const DEFAULT_SHOP_FILTERS: ShopFilterState = {
  category: 'all',
  gender: 'all',
  occasion: 'all',
  sort: 'featured',
};

const parseShopFiltersFromLocation = (): ShopFilterState => {
  if (typeof window === 'undefined') return { ...DEFAULT_SHOP_FILTERS };
  const path = window.location.pathname.toLowerCase();
  if (!path.startsWith('/shop')) return { ...DEFAULT_SHOP_FILTERS };
  const sp = new URLSearchParams(window.location.search);
  return {
    category: sp.get('category') || 'all',
    gender: sp.get('gender') || 'all',
    occasion: sp.get('occasion') || 'all',
    sort: (sp.get('sort') || 'featured') as ShopFilterState['sort'],
    isBestSeller: sp.get('bestSeller') === 'true',
    isNewArrival: sp.get('newArrival') === 'true',
  };
};

const buildShopUrl = (filters: ShopFilterState): string => {
  const sp = new URLSearchParams();
  if (filters.gender && filters.gender !== 'all') sp.set('gender', filters.gender);
  if (filters.category && filters.category !== 'all') sp.set('category', filters.category);
  if (filters.occasion && filters.occasion !== 'all') sp.set('occasion', filters.occasion);
  if (filters.sort && filters.sort !== 'featured') sp.set('sort', filters.sort);
  if (filters.isBestSeller) sp.set('bestSeller', 'true');
  if (filters.isNewArrival) sp.set('newArrival', 'true');
  const qs = sp.toString();
  return qs ? `/shop?${qs}` : '/shop';
};

export const ShopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Start from the last list the server sent (never from the old built-in catalogue),
  // so a product deleted in the admin panel does not flash back on the page.
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const cached = localStorage.getItem('swl_products_cache');
      const list = cached ? JSON.parse(cached) : null;
      if (Array.isArray(list)) return list;
    } catch {
      /* ignore */
    }
    return [];
  });
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [currentRoute, setCurrentRoute] = useState<RouteType>(getInitialRoute);
  const [routeParams, setRouteParams] = useState<Record<string, any>>({});
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('swl_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('swl_wishlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeUser, setActiveUser] = useState<UserProfile>(DEMO_USER);
  const [coupons, setCoupons] = useState<Coupon[]>(INITIAL_COUPONS);
  const [saleAds, setSaleAds] = useState<SaleAdvertisement[]>([]);
  const [lastPlacedOrder, setLastPlacedOrderState] = useState<Order | null>(() => {
    try {
      if (typeof window !== 'undefined') {
        const stored = sessionStorage.getItem('swl_last_order');
        if (stored) return JSON.parse(stored);
      }
    } catch {}
    return null;
  });

  const setLastPlacedOrder = (order: Order | null) => {
    setLastPlacedOrderState(order);
    try {
      if (typeof window !== 'undefined') {
        if (order) {
          sessionStorage.setItem('swl_last_order', JSON.stringify(order));
        } else {
          sessionStorage.removeItem('swl_last_order');
        }
      }
    } catch {}
  };

  const [shopFilters, setShopFilters] = useState<ShopFilterState>(parseShopFiltersFromLocation);
  const skipNextShopUrlPushRef = useRef(false);

  // Fetch live products from backend
  const refreshProducts = async () => {
    try {
      setLoadingProducts(true);
      const res = await fetch('/api/products');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setProducts(data);
          try {
            localStorage.setItem('swl_products_cache', JSON.stringify(data));
          } catch {
            /* storage full or blocked */
          }
          // Keep bag and wishlist in step with the admin panel: fresh price/photos, deleted products removed
          setCart((prev) =>
            prev
              .map((it) => {
                const fresh = data.find((p: Product) => p.id === it.product.id);
                return fresh ? { ...it, product: fresh } : null;
              })
              .filter(Boolean) as CartItem[]
          );
          setWishlist((prev) => prev.filter((id) => data.some((p: Product) => p.id === id)));
        }
      }
    } catch {
      // Keep initial products fallback
    } finally {
      setLoadingProducts(false);
    }
  };

  // Pick up admin changes when the customer comes back to the tab / app
  const refreshSaleAds = async () => {
    try {
      const res = await fetch('/api/sale-ads', { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data)) setSaleAds(data);
    } catch {
      // Keep existing ads on transient network error
    }
  };

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshProducts();
        refreshSaleAds();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const refreshCoupons = async () => {
    try {
      const res = await fetch('/api/coupons');
      const data = await res.json();
      if (Array.isArray(data)) setCoupons(data);
    } catch {
      // Keep existing coupons on transient network error
    }
  };

  useEffect(() => {
    refreshProducts();
    refreshCoupons();
    refreshSaleAds();
    // Periodically refresh coupons & sale ads so Scheduled -> Active -> Expired transitions appear live without admin login
    const timer = setInterval(() => {
      refreshCoupons();
      refreshSaleAds();
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    localStorage.setItem('swl_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('swl_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  // Synchronize browser history and handle popstate (back/forward)
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window !== 'undefined') {
        const path = window.location.pathname.toLowerCase();
        if (path === '/admin/dashboard' || path.startsWith('/admin/dashboard/')) {
          setCurrentRoute('admin_dashboard');
        } else if (path === '/admin' || path.startsWith('/admin/')) {
          setCurrentRoute('admin_login');
        } else if (path.startsWith('/shop')) {
          skipNextShopUrlPushRef.current = true;
          setCurrentRoute('shop');
          setShopFilters(parseShopFiltersFromLocation());
        } else if (path.startsWith('/checkout')) {
          setCurrentRoute('checkout');
        } else if (path.startsWith('/account')) {
          setCurrentRoute('account');
        } else if (path.startsWith('/tracking')) {
          setCurrentRoute('tracking');
        } else if (path.startsWith('/about')) {
          setCurrentRoute('about');
        } else if (path.startsWith('/contact')) {
          setCurrentRoute('contact');
        } else if (path.startsWith('/policies')) {
          setCurrentRoute('policies');
        } else {
          setCurrentRoute('home');
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Keep /shop query params synchronized with shopFilters for refresh & Back/Forward support
  useEffect(() => {
    if (typeof window === 'undefined' || currentRoute !== 'shop') return;
    if (skipNextShopUrlPushRef.current) {
      skipNextShopUrlPushRef.current = false;
      return;
    }
    const targetUrl = buildShopUrl(shopFilters);
    const currentUrl = window.location.pathname + window.location.search;
    if (currentUrl !== targetUrl) {
      window.history.pushState({ route: 'shop', filters: shopFilters }, '', targetUrl);
    }
  }, [currentRoute, shopFilters]);

  // Handle route change and window scroll to top
  const navigate = (route: RouteType, params: Record<string, any> = {}) => {
    const prevRoute = currentRoute;
    setCurrentRoute(route);
    setRouteParams(params);
    if (typeof window !== 'undefined') {
      let targetPath: string;
      if (route === 'home') targetPath = '/';
      else if (route === 'admin_login') targetPath = '/admin';
      else if (route === 'admin_dashboard') targetPath = '/admin/dashboard';
      else if (route === 'shop') {
        targetPath = buildShopUrl(shopFilters);
        if (prevRoute !== 'shop') {
          skipNextShopUrlPushRef.current = true;
        }
      } else targetPath = `/${route}`;

      if (window.location.pathname + window.location.search !== targetPath) {
        window.history.pushState({ route, params }, '', targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Cart operations
  const addToCart = (product: Product, size: string, color: string, quantity = 1) => {
    const itemId = `${product.id}-${size}-${color}`;
    setCart((prev) => {
      const existing = prev.find((item) => item.id === itemId);
      if (existing) {
        return prev.map((item) =>
          item.id === itemId ? { ...item, quantity: item.quantity + quantity } : item
        );
      }
      return [...prev, { id: itemId, product, size, color, quantity }];
    });
    setIsCartOpen(true);
  };

  const removeFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== cartItemId));
  };

  const updateQuantity = (cartItemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(cartItemId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.id === cartItemId ? { ...item, quantity } : item))
    );
  };

  const clearCart = () => {
    setCart([]);
    setAppliedCoupon(null);
    setDiscountAmount(0);
  };

  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const cartSubtotal = cart.reduce((acc, item) => acc + item.product.price * item.quantity, 0);

  // Re-verify coupon discount when subtotal changes
  useEffect(() => {
    if (appliedCoupon) {
      if (cartSubtotal < appliedCoupon.minOrderValue) {
        setAppliedCoupon(null);
        setDiscountAmount(0);
      } else {
        const discount =
          appliedCoupon.discountType === 'percentage'
            ? Math.round((cartSubtotal * appliedCoupon.discountValue) / 100)
            : appliedCoupon.discountValue;
        setDiscountAmount(Math.min(discount, cartSubtotal));
      }
    } else {
      setDiscountAmount(0);
    }
  }, [cartSubtotal, appliedCoupon]);

  const applyCoupon = async (code: string) => {
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotal: cartSubtotal }),
      });
      const data = await res.json();
      if (res.ok && data.valid) {
        setAppliedCoupon(data.coupon);
        setDiscountAmount(data.discountAmount);
        return { success: true, message: `Coupon ${data.coupon.code} applied! Saved ₹${data.discountAmount.toLocaleString('en-IN')}` };
      }
      return { success: false, message: data.error || 'Failed to apply coupon' };
    } catch {
      return { success: false, message: 'Could not validate coupon at this time' };
    }
  };

  const syncValidatedCoupon = (coupon: Coupon, validatedDiscount: number) => {
    setAppliedCoupon(coupon);
    setDiscountAmount(Math.max(0, Math.min(validatedDiscount, cartSubtotal)));
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setDiscountAmount(0);
  };

  // Wishlist operations
  const toggleWishlist = (productId: string) => {
    setWishlist((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  return (
    <ShopContext.Provider
      value={{
        products,
        loadingProducts,
        currentRoute,
        routeParams,
        navigate,
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        cartCount,
        cartSubtotal,
        appliedCoupon,
        discountAmount,
        applyCoupon,
        syncValidatedCoupon,
        removeCoupon,
        refreshCoupons,
        isCartOpen,
        setIsCartOpen,
        quickViewProduct,
        setQuickViewProduct,
        wishlist,
        toggleWishlist,
        isInWishlist,
        activeUser,
        setActiveUser,
        isSearchOpen,
        setIsSearchOpen,
        shopFilters,
        setShopFilters,
        refreshProducts,
        coupons,
        saleAds,
        refreshSaleAds,
        lastPlacedOrder,
        setLastPlacedOrder,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
};

export const useShop = () => {
  const context = useContext(ShopContext);
  if (!context) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
};
