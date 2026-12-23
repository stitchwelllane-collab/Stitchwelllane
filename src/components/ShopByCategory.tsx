import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useShowcase, shortTitle } from '../hooks/useShowcase';
import { CATEGORIES } from '../data/categories';

export const ShopByCategory: React.FC = () => {
  const { navigate, setShopFilters } = useShop();

  const handleBrowseCategory = (key: string, gender: string = 'women') => {
    setShopFilters({
      gender,
      category: key,
      occasion: 'all',
      isBestSeller: false,
      isNewArrival: false,
    });
    navigate('shop');
  };

  const showcase = useShowcase(4);
  const categories = showcase.map((p) => ({
    id: p.id,
    title: shortTitle(p),
    subtitle: `${(p.shortSummary || p.material || '').slice(0, 70)}${p.sku ? ` (${p.sku})` : ''}`,
    image: p.images[0],
  }));

  const handleSelect = (cat: { id: string }) => {
    navigate('product', { productId: cat.id });
  };

  return (
    <section className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 pb-4 border-b border-[#E8E2D6]">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#3D4E41]">
            Curated Wardrobes
          </span>
          <h2 className="text-3xl sm:text-4xl font-editorial font-bold text-[#181818] mt-1">
            Shop by Category
          </h2>
        </div>
        <p className="text-sm text-[#666056] max-w-md mt-2 md:mt-0">
          Engineered for everyday versatility with natural breathable textiles tailored for Indian weather.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
        {categories.map((cat) => (
          <div
            key={cat.id}
            onClick={() => handleSelect(cat)}
            className="group relative cursor-pointer overflow-hidden rounded-lg bg-[#EFE9DF] border border-[#E0D8CB] transition-all duration-300 hover:shadow-md"
          >
            <div className="aspect-[4/5] overflow-hidden">
              <img
                src={cat.image}
                alt={cat.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
              />
            </div>
            {/* Subtle Gradient & Category Label */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex flex-col justify-end p-4 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base sm:text-lg font-editorial font-bold text-white group-hover:text-[#F3EFE8] transition-colors leading-tight">
                    {cat.title}
                  </h3>
                  <p className="text-[11px] text-[#D5CEBF] line-clamp-1 mt-0.5 font-sans">
                    {cat.subtitle}
                  </p>
                </div>
                <div className="w-7 h-7 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0 group-hover:bg-white group-hover:text-[#181818] text-white transition-colors">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Women & Core Category Filter Pills */}
      <div className="mt-8 pt-6 border-t border-[#E8E2D6] flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66] mr-2">
          Browse Categories:
        </span>
        {CATEGORIES.filter((c) => c.showInShopSidebar).map((cat) => (
          <button
            key={cat.key}
            onClick={() =>
              handleBrowseCategory(
                cat.key,
                cat.genders.length === 1 ? cat.genders[0] : 'all'
              )
            }
            className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-white border border-[#D5CBB9] text-[#2C2B29] hover:border-[#3D4E41] hover:bg-[#3D4E41] hover:text-white transition-colors cursor-pointer"
          >
            {cat.label}
          </button>
        ))}
      </div>
    </section>
  );
};
