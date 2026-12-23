import React from 'react';
import {
  Sparkles,
  Heart,
  ShieldCheck,
  Compass,
  ArrowRight,
  Scissors,
  CheckCircle2,
  Info,
  Layers,
  MapPin,
  Calendar,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useShowcase, showcaseImage, shortTitle } from '../hooks/useShowcase';
import { BRAND_CONFIG } from '../data/brandConfig';

export const AboutUs: React.FC = () => {
  const { navigate } = useShop();
  const showcase = useShowcase(4);
  const pic = (n: number) => showcaseImage(showcase, n);
  const picAlt = (n: number) => (showcase.length ? shortTitle(showcase[n % showcase.length]) : 'Stitchwelllane');

  return (
    <div className="bg-[#FAF8F5] min-h-screen">
      {/* 1. Hero Banner */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto text-center space-y-4">
        <span className="text-xs font-semibold uppercase tracking-[0.25em] text-[#3D4E41]">
          Our Brand Story
        </span>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-editorial font-bold text-[#181818] leading-tight">
          {BRAND_CONFIG.brandStoryHeadline}
        </h1>
        <p className="text-base sm:text-lg text-[#555047] font-normal leading-relaxed max-w-3xl mx-auto">
          StitchwellLane is born from a reverence for heritage Indian textiles and a desire for contemporary silhouette clarity. We design celebratory apparel for patrons who seek quiet luxury, impeccable drape, and enduring artisanal needlework.
        </p>

        {/* Navigation Switcher */}
        <div className="flex items-center justify-center gap-3 pt-4">
          <span className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#181818] text-white">
            Brand Story
          </span>
          <button
            onClick={() => navigate('our-work')}
            className="px-5 py-2.5 rounded-full text-xs font-medium border border-[#D5CBB9] text-[#555047] hover:bg-[#F3EFE8] transition-colors"
          >
            Our Work & Process &rarr;
          </button>
          <button
            onClick={() => navigate('contact')}
            className="px-5 py-2.5 rounded-full text-xs font-medium border border-[#D5CBB9] text-[#555047] hover:bg-[#F3EFE8] transition-colors"
          >
            Contact Concierge &rarr;
          </button>
        </div>
      </section>

      {/* 2. Main Editorial Narrative with Real Photoshoot Image */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-3">
            <div className="aspect-[4/5] sm:aspect-[4/3] rounded-2xl overflow-hidden shadow-lg border border-[#E0D8CB] bg-[#EFE9DF] relative">
              <img
                src={pic(0)}
                alt={picAlt(0)}
                className="w-full h-full object-cover object-top hover:scale-[1.02] transition-transform duration-700"
              />
              <div className="absolute bottom-3 left-3 right-3 bg-[#FAF8F5]/90 backdrop-blur-md px-3.5 py-2 rounded-lg border border-white/60 text-[11px] text-[#524E47] flex items-center justify-between">
                <span>Velvet Atelier: Pure Viscous Velvet with Sequence Work</span>
                <span className="font-semibold text-[#3D4E41]">Original Photoshoot</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6 text-sm text-[#524E47] leading-relaxed">
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3D4E41]">
                Who We Are & What We Represent
              </span>
              <h2 className="text-3xl sm:text-4xl font-editorial font-bold text-[#181818] leading-tight">
                An Antidote to Fleeting Trends
              </h2>
            </div>

            <p>
              In a fashion landscape overwhelmed by mass synthetic production and disposable micro-seasons, StitchwellLane represents thoughtful, intentional dressing. We create garments meant to be treasured, worn, and remembered across milestones.
            </p>

            <p>
              Our collections center on timeless Indian festive and celebratory silhouettes — flowing georgette anarkalis, dramatic multi-tiered sharara suits, rich silk velvet kurtas, and delicate Lucknowi Chikankari coordinates. Each design pairs historic textile artistry with comfortable, unrestrictive cuts.
            </p>

            {/* Editable Business Information Callout Card */}
            <div className="p-4 bg-[#F3EFE8] rounded-xl border border-[#E0D8CB] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#181818]">
                <Info className="w-4 h-4 text-[#3D4E41]" />
                <span>Atelier Heritage Profile (Merchant Editable)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#666056]">
                <p className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#3D4E41] shrink-0" />
                  <span><strong>Founded:</strong> [Year / Season Founded]</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[#3D4E41] shrink-0" />
                  <span><strong>Creative Direction:</strong> [Founder / Design Team Name]</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#3D4E41] shrink-0" />
                  <span><strong>Design Studio:</strong> {BRAND_CONFIG.seller.city}, {BRAND_CONFIG.seller.state}</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#3D4E41] shrink-0" />
                  <span><strong>Textile Partners:</strong> [Artisan Clusters & Weaving Regions]</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Our Approach to Fashion & Attention to Detail */}
      <section className="bg-[#F3EFE8] py-16 sm:py-20 border-y border-[#E8E2D6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="text-center max-w-xl mx-auto">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#3D4E41]">
              The Atelier Standard
            </span>
            <h2 className="text-3xl font-editorial font-bold text-[#181818] mt-1">
              Our Approach to Fashion & Quality
            </h2>
            <p className="text-xs sm:text-sm text-[#666056] mt-2">
              We judge the worth of our garments not by what is added, but by the integrity of every seam and stitch.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-white p-7 rounded-xl border border-[#E8E2D6] space-y-3">
              <Scissors className="w-6 h-6 text-[#3D4E41]" />
              <h3 className="font-editorial text-xl font-bold text-[#181818]">
                Meticulous Attention to Detail
              </h3>
              <p className="text-xs text-[#524E47] leading-relaxed">
                From hand-guided pitthan needlework on velvet collars to scalloped borders and handcrafted lace insets, every detail is placed with intention. We provide generous hem and seam margins to allow personal tailoring adjustments.
              </p>
            </div>

            <div className="bg-white p-7 rounded-xl border border-[#E8E2D6] space-y-3">
              <Sparkles className="w-6 h-6 text-[#3D4E41]" />
              <h3 className="font-editorial text-xl font-bold text-[#181818]">
                Curated Product Selection
              </h3>
              <p className="text-xs text-[#524E47] leading-relaxed">
                Rather than flooding catalogs with repetitive variations, we curate small, focused edits. Each piece is designed for distinct celebration moments — from wedding sangeets and festivals to elegant family soirees.
              </p>
            </div>

            <div className="bg-white p-7 rounded-xl border border-[#E8E2D6] space-y-3">
              <ShieldCheck className="w-6 h-6 text-[#3D4E41]" />
              <h3 className="font-editorial text-xl font-bold text-[#181818]">
                Uncompromising Quality
              </h3>
              <p className="text-xs text-[#524E47] leading-relaxed">
                Every finished garment undergoes pre-dispatch checks for thread tension, embroidery security, and dimensional accuracy against Indian sizing standards. We never ship pieces that fail our strict benchmark.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. The Customer Experience We Promise */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 text-sm text-[#524E47] leading-relaxed order-2 lg:order-1">
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3D4E41]">
                Patron Care & Peace of Mind
              </span>
              <h2 className="text-3xl sm:text-4xl font-editorial font-bold text-[#181818] leading-tight">
                The Experience We Want You to Have
              </h2>
            </div>

            <p>
              Ordering celebratory clothing online should feel as reassuring as visiting a trusted boutique. We believe transparency and attentive service are fundamental to luxury:
            </p>

            <ul className="space-y-3 text-xs text-[#524E47]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#3D4E41] shrink-0 mt-0.5" />
                <span><strong>Radical Visual Honesty:</strong> Our product photos are genuine photoshoot images. No digitally rendered colors or deceptive fabric mockups.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#3D4E41] shrink-0 mt-0.5" />
                <span><strong>Concierge Fit Consultation:</strong> Have a question about bust, waist, or sharara flare length? Our stylists are reachable via WhatsApp and email.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#3D4E41] shrink-0 mt-0.5" />
                <span><strong>{BRAND_CONFIG.policies.returnWindowDays}-Day Store Exchange:</strong> Bring any unworn garment with original tags and your invoice to our store within {BRAND_CONFIG.policies.returnWindowDays} days, and our team will inspect and replace it.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#3D4E41] shrink-0 mt-0.5" />
                <span><strong>Safe & Transparent Payments:</strong> Certified 256-bit encrypted checkout with full support for UPI, Cards, Net Banking, and Cash on Delivery.</span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap gap-3">
              <button
                onClick={() => navigate('our-work')}
                className="px-6 py-3 bg-[#181818] text-white text-xs font-semibold uppercase tracking-wider rounded hover:bg-[#2C2C2C] transition-colors inline-flex items-center gap-2"
              >
                <span>Read About Our Process</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => navigate('contact')}
                className="px-6 py-3 bg-white text-[#181818] border border-[#D5CBB9] text-xs font-semibold uppercase tracking-wider rounded hover:bg-[#F3EFE8] transition-colors"
              >
                Reach Out to Concierge
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 order-1 lg:order-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="aspect-[4/5] rounded-xl overflow-hidden border border-[#E0D8CB] bg-[#F0ECE1]">
                <img
                  src={pic(1)}
                  alt={picAlt(1)}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="aspect-[4/5] rounded-xl overflow-hidden border border-[#E0D8CB] bg-[#F0ECE1] mt-6">
                <img
                  src={pic(2)}
                  alt={picAlt(2)}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Bottom Wardrobe Invitation */}
      <section className="bg-[#FAF8F5] py-20 text-center px-4 max-w-xl mx-auto space-y-4 border-t border-[#E8E2D6]">
        <h2 className="text-3xl font-editorial font-bold text-[#181818]">
          Find Your Fit. Define Your Style.
        </h2>
        <p className="text-xs sm:text-sm text-[#5C574F]">
          Discover our curated collection of celebratory anarkalis, velvet kurtas, and shararas.
        </p>
        <button
          onClick={() => navigate('shop')}
          className="px-8 py-3.5 bg-[#181818] text-[#FAF8F5] text-xs font-semibold uppercase tracking-wider rounded hover:bg-[#2C2C2C] transition-colors shadow-sm inline-flex items-center gap-2"
        >
          <span>Explore The Collection</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
};
