import React from 'react';
import { BrandLogo } from './BrandLogo';
import { useShop } from '../context/ShopContext';
import { ShieldCheck, Mail, Phone, MapPin, ExternalLink, Scissors } from 'lucide-react';
import { BRAND_CONFIG } from '../data/brandConfig';

export const Footer: React.FC = () => {
  const { navigate, setShopFilters } = useShop();

  const handleCategoryClick = (category: string, gender?: string, occasion?: string) => {
    setShopFilters((prev) => ({
      ...prev,
      category,
      gender: gender || 'all',
      occasion: occasion || 'all',
      isBestSeller: false,
      isNewArrival: false,
    }));
    navigate('shop');
  };

  const handlePolicyClick = (tab: string) => {
    navigate('policies', { tab });
  };

  return (
    <footer className="bg-[#181818] text-[#FAF8F5] pt-16 pb-12 border-t border-[#2A2A2A]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Brand Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-[#2C2C2C]">
          {/* Col 1: Brand & Identity */}
          <div className="lg:col-span-2 space-y-4">
            <BrandLogo light size="lg" />
            <p className="text-xs text-[#A8A196] leading-relaxed max-w-sm mt-3">
              StitchwellLane is an Indian couture and festive apparel atelier. We craft enduring silhouettes with pure georgettes, mulberry silk velvets, and authentic handloom embroideries — designed for celebration and quiet confidence.
            </p>
            <div className="pt-2 text-xs text-[#C5BBAA] space-y-1.5">
              <p className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#889B8C] shrink-0 mt-0.5" />
                <span>{BRAND_CONFIG.contact.address.line1}, {BRAND_CONFIG.contact.address.cityStatePin}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#889B8C] shrink-0" />
                <a href={`mailto:${BRAND_CONFIG.contact.supportEmail}`} className="hover:text-white transition-colors">
                  {BRAND_CONFIG.contact.supportEmail}
                </a>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#889B8C] shrink-0" />
                <span>{BRAND_CONFIG.contact.phone} ({BRAND_CONFIG.contact.businessHours})</span>
              </p>
            </div>
          </div>

          {/* Col 2: Shopping Categories */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white mb-4">
              Collections
            </h4>
            <ul className="space-y-2.5 text-xs text-[#A8A196]">
              <li>
                <button
                  onClick={() => handleCategoryClick('saree', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Saree
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('choli', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Choli
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('western', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Western Wear
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('sharara-plazzo', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Sharara &amp; Plazzo
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('kurti', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Kurti
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('gown', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Gown
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('cord-set', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Cord Set
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('lehenga', 'women')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Lehenga
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('ethnic', 'women', 'festive')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Silk Velvet Kurta Sets
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('dresses', 'women', 'festive')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Sequin Georgette Anarkalis
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('ethnic', 'women', 'party')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Zari Embroidered Shararas
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('ethnic', 'women', 'casual')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Handcrafted Chikankari
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryClick('ethnic', 'women', 'festive')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Banarasi Brocade Ensembles
                </button>
              </li>
            </ul>
          </div>

          {/* Col 3: Customer Service & Help */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white mb-4">
              Customer Concierge
            </h4>
            <ul className="space-y-2.5 text-xs text-[#A8A196]">
              <li>
                <button
                  onClick={() => navigate('tracking')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Track Your Order
                </button>
              </li>
              <li>
                <button
                  onClick={() => handlePolicyClick('shipping')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Shipping & Delivery Info
                </button>
              </li>
              <li>
                <button
                  onClick={() => handlePolicyClick('returns')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Returns & Size Exchanges ({BRAND_CONFIG.policies.returnWindowDays}-Day)
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('contact')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Frequently Asked Questions
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('contact')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Contact Support & Inquiries
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('account')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  My Account & Orders
                </button>
              </li>
            </ul>
          </div>

          {/* Col 4: Legal & Policies */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-white mb-4">
              Atelier & Legal
            </h4>
            <ul className="space-y-2.5 text-xs text-[#A8A196]">
              <li>
                <button
                  onClick={() => navigate('about')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  About Our Brand Story
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('our-work')}
                  className="hover:text-white transition-colors cursor-pointer text-[#C5BBAA] font-medium"
                >
                  Our Craft & Process
                </button>
              </li>
              <li>
                <button
                  onClick={() => handlePolicyClick('privacy')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Privacy Policy (DPDP 2023)
                </button>
              </li>
              <li>
                <button
                  onClick={() => handlePolicyClick('terms')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Terms & Conditions
                </button>
              </li>
              <li>
                <button
                  onClick={() => handlePolicyClick('refund')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Refund & Cancellation Policy
                </button>
              </li>
              <li>
                <button
                  onClick={() => handlePolicyClick('payment')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Payment & Security Policy
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('admin_login')}
                  className="text-[#889B8C] hover:text-white font-medium transition-colors cursor-pointer"
                >
                  Admin Portal Login
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Payment Methods & Trust Badges */}
        <div className="py-8 flex flex-col md:flex-row items-center justify-between gap-6 border-b border-[#2C2C2C]">
          <div className="flex items-center gap-3 text-xs text-[#A8A196]">
            <ShieldCheck className="w-4 h-4 text-[#889B8C]" />
            <span>100% Secure INR Processing via Razorpay. All amounts in Indian Rupees (₹).</span>
          </div>

          {/* Payment Method Badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 bg-[#262626] border border-[#3A3A3A] rounded text-[11px] font-mono text-[#D5CEBF]">
              UPI / GPay / PhonePe
            </span>
            <span className="px-2.5 py-1 bg-[#262626] border border-[#3A3A3A] rounded text-[11px] font-mono text-[#D5CEBF]">
              RuPay
            </span>
            <span className="px-2.5 py-1 bg-[#262626] border border-[#3A3A3A] rounded text-[11px] font-mono text-[#D5CEBF]">
              Visa / Mastercard
            </span>
            <span className="px-2.5 py-1 bg-[#262626] border border-[#3A3A3A] rounded text-[11px] font-mono text-[#D5CEBF]">
              Net Banking (50+ Banks)
            </span>
            <span className="px-2.5 py-1 bg-[#262626] border border-[#3A3A3A] rounded text-[11px] font-mono text-[#D5CEBF]">
              Cash on Delivery (COD)
            </span>
          </div>
        </div>

        {/* Bottom Copyright & Tagline */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#7A746B]">
          <p>© 2026 {BRAND_CONFIG.brandName} · {BRAND_CONFIG.legalEntityName}. All rights reserved.</p>
          <p className="font-editorial text-sm italic text-[#C5BBAA]">
            &ldquo;{BRAND_CONFIG.tagline}&rdquo;
          </p>
        </div>
      </div>
    </footer>
  );
};
