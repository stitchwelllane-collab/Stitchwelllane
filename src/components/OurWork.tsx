import React from 'react';
import {
  Sparkles,
  Scissors,
  CheckCircle2,
  Package,
  HeartHandshake,
  Camera,
  Layers,
  ArrowRight,
  Info,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useShowcase, showcaseImage, shortTitle } from '../hooks/useShowcase';
import { BRAND_CONFIG } from '../data/brandConfig';

export const OurWork: React.FC = () => {
  const { navigate } = useShop();
  const showcase = useShowcase(4);
  const pic = (n: number) => showcaseImage(showcase, n);
  const picAlt = (n: number) => (showcase.length ? shortTitle(showcase[n % showcase.length]) : 'Stitchwelllane');

  const processSteps = [
    {
      step: '01',
      title: 'Curated Silhouette Selection',
      subtitle: 'Designing for Ease, Poise & Celebration',
      icon: Scissors,
      summary:
        'Every StitchwellLane garment begins with an intentional study of timeless Indian silhouettes — tiered shararas with cascading flairs, empire-waist flared anarkalis, straight-cut silk velvet kurtas, and airy chikankari ensembles.',
      details: [
        'Curated cuts engineered for graceful drape on varied Indian body proportions',
        'Balanced flare circumference to ensure ease of movement at celebrations',
        'Generous side seams and hem allowances for effortless custom alteration',
      ],
      placeholderNote:
        '[Optional Note: Add specific pattern master or design studio team details here]',
    },
    {
      step: '02',
      title: 'Design Inspiration & Heritage Motifs',
      subtitle: 'Reinterpreting Centuries of Needlework Tradition',
      icon: Layers,
      summary:
        'Our design philosophy draws deep inspiration from historic artisanal embroidery traditions — from the rhythmic shadow-work of Lucknowi Chikankari to the gilded luxury of Banarasi zari brocades and antique pitthan needlework.',
      details: [
        'Fine botanical jaal motifs and delicate tone-on-tone threadwork',
        'Scalloped borders, gota patti trims, and handcrafted lace insets',
        'Harmonious color palettes: champagne taupe, royal emerald, festive crimson, midnight navy, and soothing sage',
      ],
      placeholderNote:
        '[Optional Note: Mention specific artisan clusters or family weaving communities you partner with]',
    },
    {
      step: '03',
      title: 'Fabric Selection & Finishing Precision',
      subtitle: 'Rich Handfeel, Zero Harsh Synthetics',
      icon: Sparkles,
      summary:
        'We prioritize natural, breathable textiles that feel soft against the skin across long festive gatherings. Every batch is evaluated for texture, color depth, and drape before tailoring begins.',
      details: [
        'Mulberry silk velvet with deep plush pile for ceremonial warmth and luster',
        'Featherweight viscose georgettes and pure modal-cotton for breathable comfort',
        'Clean single-needle lockstitching, smooth inner lining, and durable concealed fastenings',
      ],
      placeholderNote:
        '[Optional Note: Insert textile mill certifications or fabric GSM specifications if available]',
    },
    {
      step: '04',
      title: 'True-to-Life Product Presentation',
      subtitle: 'Authentic Photography, Zero Deceptive Editing',
      icon: Camera,
      summary:
        'We believe in radical visual honesty. Every photo in our catalog is taken during genuine garment photoshoots under balanced natural lighting — showing true fabric colors, drape, and texture.',
      details: [
        'Multiple gallery angles: full-length model poses, movement shots, and flat-lays',
        'Macro close-ups of embroidery stitches, sequin work, lace trims, and linings',
        'True-to-shade color calibration so what arrives at your door matches what you ordered',
      ],
      placeholderNote:
        '[Verified: 100% of the active product catalog features authentic photoshoot photos]',
    },
    {
      step: '05',
      title: 'Multi-Point Quality Inspection',
      subtitle: 'Pre-Dispatch Perfection on Every Stitch',
      icon: CheckCircle2,
      summary:
        'Before any garment leaves our packing table, it undergoes a meticulous manual inspection against our quality checklist to ensure immaculate craftsmanship.',
      details: [
        'Thorough trim check for loose threads, sequin anchors, and zari border integrity',
        'Measurement verification against our standardized Indian sizing benchmarks',
        'Gentle garment steaming to release transit creases and restore natural fabric bounce',
      ],
      placeholderNote:
        '[Standard QA Protocol: Inspected prior to sealed courier dispatch]',
    },
    {
      step: '06',
      title: 'Thoughtful Atelier Packaging',
      subtitle: 'Protective, Elegant & Travel-Ready',
      icon: Package,
      summary:
        'Opening your StitchwellLane parcel should feel like receiving a bespoke gift. Garments are carefully folded with protective tissue and breathable garment dust bags.',
      details: [
        'Breathable storage sleeves that safeguard delicate embroidery and prevent crushing',
        'Coordinating juttis packed in protective footwear pouches',
        'Clear care cards included with each garment with tailored maintenance instructions',
      ],
      placeholderNote:
        '[Optional Note: Customize packaging box materials or add personalized gift notes here]',
    },
    {
      step: '07',
      title: 'Attentive Patron Concierge',
      subtitle: 'From Order Placement to Your Celebration',
      icon: HeartHandshake,
      summary:
        'Our relationship does not end at checkout. We provide responsive guidance on sizing, occasion pairing, express delivery timelines, and post-purchase care.',
      details: [
        'Dedicated WhatsApp and email support for fit queries and styling advice',
        'Live tracking links provided via SMS/email upon courier dispatch',
        `Easy ${BRAND_CONFIG.policies.returnWindowDays}-day store exchanges — bring your garment and invoice for inspection and replacement`,
      ],
      placeholderNote:
        `[Support Hours: ${BRAND_CONFIG.contact.businessHours}]`,
    },
  ];

  return (
    <div className="bg-[#FAF8F5] min-h-screen">
      {/* 1. Header Editorial Banner */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto text-center space-y-4">
        <span className="text-xs font-semibold uppercase tracking-[0.25em] text-[#3D4E41]">
          Our Craft & Process
        </span>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-editorial font-bold text-[#181818] leading-tight">
          How Every StitchwellLane Garment Comes to Life
        </h1>
        <p className="text-base sm:text-lg text-[#555047] font-normal leading-relaxed max-w-2xl mx-auto">
          From curated silhouette sketches to hand-embroidered finishing and doorstep delivery — a transparent look inside our atelier workflow.
        </p>

        {/* Navigation Switcher Pills */}
        <div className="flex items-center justify-center gap-3 pt-4">
          <button
            onClick={() => navigate('about')}
            className="px-5 py-2.5 rounded-full text-xs font-medium border border-[#D5CBB9] text-[#555047] hover:bg-[#F3EFE8] transition-colors"
          >
            &larr; Brand Story
          </button>
          <span className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#181818] text-white">
            Our Work & Process
          </span>
          <button
            onClick={() => navigate('contact')}
            className="px-5 py-2.5 rounded-full text-xs font-medium border border-[#D5CBB9] text-[#555047] hover:bg-[#F3EFE8] transition-colors"
          >
            Contact Concierge &rarr;
          </button>
        </div>
      </section>

      {/* 2. Visual Showcase Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="aspect-[4/5] rounded-xl overflow-hidden border border-[#E0D8CB] bg-[#F0ECE1]">
            <img
              src={pic(0)}
              alt={picAlt(0)}
              className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
            />
          </div>
          <div className="aspect-[4/5] rounded-xl overflow-hidden border border-[#E0D8CB] bg-[#F0ECE1]">
            <img
              src={pic(1)}
              alt={picAlt(1)}
              className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
            />
          </div>
          <div className="aspect-[4/5] rounded-xl overflow-hidden border border-[#E0D8CB] bg-[#F0ECE1]">
            <img
              src={pic(2)}
              alt={picAlt(2)}
              className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
            />
          </div>
          <div className="aspect-[4/5] rounded-xl overflow-hidden border border-[#E0D8CB] bg-[#F0ECE1]">
            <img
              src={pic(3)}
              alt={picAlt(3)}
              className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
            />
          </div>
        </div>
        <p className="text-center text-[11px] text-[#888073] mt-3 font-mono">
          Authentic atelier captures — 100% original garments, untouched by synthetic filters.
        </p>
      </section>

      {/* 3. Detailed Process Timeline */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-24 space-y-12">
        <div className="text-center max-w-xl mx-auto">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#3D4E41]">
            The Atelier Workflow
          </span>
          <h2 className="text-3xl font-editorial font-bold text-[#181818] mt-1">
            Seven Pillars of Craftsmanship
          </h2>
          <p className="text-xs sm:text-sm text-[#666056] mt-2">
            Every step is designed to bring you enduring garments you will reach for across festive seasons.
          </p>
        </div>

        <div className="space-y-8">
          {processSteps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.step}
                className="bg-white rounded-2xl border border-[#E8E2D6] p-6 sm:p-8 shadow-xs hover:border-[#D5CBB9] transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start gap-5">
                  {/* Step Badge & Icon */}
                  <div className="flex items-center sm:flex-col gap-3 shrink-0">
                    <span className="font-editorial text-2xl font-bold text-[#3D4E41] tracking-tight">
                      {step.step}
                    </span>
                    <div className="w-11 h-11 rounded-xl bg-[#FAF8F5] border border-[#E8E2D6] flex items-center justify-center text-[#181818]">
                      <Icon className="w-5 h-5 text-[#3D4E41]" />
                    </div>
                  </div>

                  {/* Main Content */}
                  <div className="flex-1 space-y-3">
                    <div>
                      <h3 className="font-editorial text-2xl font-bold text-[#181818]">
                        {step.title}
                      </h3>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#3D4E41] mt-0.5">
                        {step.subtitle}
                      </p>
                    </div>

                    <p className="text-sm text-[#524E47] leading-relaxed">
                      {step.summary}
                    </p>

                    {/* Bullet Points */}
                    <ul className="space-y-2 pt-1 text-xs text-[#666056]">
                      {step.details.map((detail, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#3D4E41] shrink-0 mt-1.5" />
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Editable / Verified Callout Pill */}
                    <div className="pt-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#FAF8F5] border border-[#E0D8CB] rounded-full text-[11px] text-[#6E685C] font-mono">
                        <Info className="w-3 h-3 text-[#3D4E41]" />
                        <span>{step.placeholderNote}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Atelier Assurances Strip */}
      <section className="bg-[#F3EFE8] py-16 border-y border-[#E8E2D6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-center sm:text-left">
            <div className="bg-white p-6 rounded-xl border border-[#E8E2D6] space-y-2">
              <ShieldCheck className="w-6 h-6 text-[#3D4E41]" />
              <h4 className="font-editorial text-lg font-bold text-[#181818]">
                Authentic Needlework
              </h4>
              <p className="text-xs text-[#666056] leading-relaxed">
                Handcrafted embroidery stitches and pure woven brocades without synthetic shortcut prints.
              </p>
            </div>

            <div className="bg-white p-6 rounded-xl border border-[#E8E2D6] space-y-2">
              <Clock className="w-6 h-6 text-[#3D4E41]" />
              <h4 className="font-editorial text-lg font-bold text-[#181818]">
                Prompt Dispatch
              </h4>
              <p className="text-xs text-[#666056] leading-relaxed">
                Ready garments inspected, hand-steamed, and handed to trusted couriers within {BRAND_CONFIG.policies.dispatchWindow}.
              </p>
            </div>

            <div className="bg-white p-6 rounded-xl border border-[#E8E2D6] space-y-2">
              <HeartHandshake className="w-6 h-6 text-[#3D4E41]" />
              <h4 className="font-editorial text-lg font-bold text-[#181818]">
                {BRAND_CONFIG.policies.returnWindowDays}-Day Size Exchange
              </h4>
              <p className="text-xs text-[#666056] leading-relaxed">
                Bring your garment and invoice to our store within {BRAND_CONFIG.policies.returnWindowDays} days for inspection and replacement.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Bottom CTA */}
      <section className="py-20 text-center px-4 max-w-xl mx-auto space-y-4">
        <h2 className="text-3xl font-editorial font-bold text-[#181818]">
          Experience The Difference
        </h2>
        <p className="text-xs sm:text-sm text-[#5C574F]">
          Explore our collection of festive anarkalis, silk velvet kurtas, and shararas.
        </p>
        <button
          onClick={() => navigate('shop')}
          className="px-8 py-3.5 bg-[#181818] text-[#FAF8F5] text-xs font-semibold uppercase tracking-wider rounded hover:bg-[#2C2C2C] transition-colors shadow-sm inline-flex items-center gap-2"
        >
          <span>Shop The Collection</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
};
