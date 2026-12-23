import React, { useState, useEffect } from 'react';
import { useShop } from '../context/ShopContext';
import { ShieldCheck, FileText, Truck, RefreshCw, CreditCard, Cookie, Info, Mail, Phone, MapPin } from 'lucide-react';
import { BRAND_CONFIG } from '../data/brandConfig';

export const PoliciesView: React.FC = () => {
  const { routeParams, navigate } = useShop();
  const [activeTab, setActiveTab] = useState<string>(routeParams.tab || 'shipping');

  useEffect(() => {
    if (routeParams.tab) {
      setActiveTab(routeParams.tab);
    }
  }, [routeParams.tab]);

  const tabs = [
    { id: 'shipping', label: 'Shipping & Delivery', icon: Truck },
    { id: 'returns', label: 'Returns & Size Exchanges', icon: RefreshCw },
    { id: 'refund', label: 'Cancellation & Refund', icon: FileText },
    { id: 'payment', label: 'Payment & Security', icon: CreditCard },
    { id: 'privacy', label: 'Privacy Policy (DPDP 2023)', icon: ShieldCheck },
    { id: 'terms', label: 'Terms & Conditions', icon: FileText },
    { id: 'cookies', label: 'Cookie Policy', icon: Cookie },
  ];

  return (
    <div className="bg-[#FAF8F5] min-h-screen py-12 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto">
      {/* Title */}
      <div className="text-center max-w-2xl mx-auto mb-10 space-y-2">
        <span className="text-xs font-semibold uppercase tracking-[0.25em] text-[#3D4E41]">
          Transparency & Legal Framework
        </span>
        <h1 className="text-3xl sm:text-4xl font-editorial font-bold text-[#181818]">
          Store Policies & Customer Rights
        </h1>
        <p className="text-xs sm:text-sm text-[#666056] leading-relaxed">
          Structured in compliance with the Indian Consumer Protection (E-Commerce) Rules and Digital Personal Data Protection (DPDP) Act.
        </p>

        {/* Notice for store owner */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#F3EFE8] border border-[#E0D8CB] rounded-full text-[11px] text-[#6E685C]">
          <Info className="w-3.5 h-3.5 text-[#3D4E41]" />
          <span>Placeholders marked in brackets are configurable via <code>brandConfig.ts</code>.</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Navigation Sidebar */}
        <aside className="space-y-1 bg-white p-3 rounded-xl border border-[#E8E2D6] h-fit shadow-xs">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-2.5 p-3 rounded text-xs font-semibold transition-colors text-left cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#181818] text-white shadow-xs'
                    : 'text-[#524E47] hover:bg-[#F3EFE8] hover:text-[#181818]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}

          <div className="pt-3 border-t border-[#F0ECE1] mt-2">
            <button
              onClick={() => navigate('contact')}
              className="w-full text-left p-3 rounded text-xs text-[#3D4E41] hover:underline font-semibold flex items-center gap-2"
            >
              <span>Need Policy Assistance?</span>
            </button>
          </div>
        </aside>

        {/* Content Box */}
        <main className="lg:col-span-3 bg-white p-6 sm:p-10 rounded-2xl border border-[#E8E2D6] shadow-xs text-xs text-[#524E47] leading-relaxed space-y-6">
          {/* TAB 1: SHIPPING & DELIVERY */}
          {activeTab === 'shipping' && (
            <div className="space-y-4 animate-in fade-in">
              <h2 className="font-editorial text-2xl font-bold text-[#181818]">
                Shipping & Delivery Policy
              </h2>
              <p>
                {BRAND_CONFIG.brandName} is committed to timely and secure order fulfillment across India. All orders are packed in protective garment sleeves and dispatched through reputed courier networks.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">1. Dispatch Timelines</h3>
              <p>
                All standard orders are processed, inspected, and dispatched within <strong>{BRAND_CONFIG.policies.dispatchWindow}</strong> of payment confirmation. If an order is placed on a Sunday or public holiday, dispatch is initiated on the following business day.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">2. Estimated Delivery Transit Times</h3>
              <p>
                • <strong>Metro Cities:</strong> {BRAND_CONFIG.policies.estimatedDeliveryMetro}.
                <br />
                • <strong>Rest of India:</strong> {BRAND_CONFIG.policies.estimatedDeliveryRestOfIndia}.
                <br />
                • <em>Note: Transit times may vary during peak festival seasons or remote pin-code deliveries. Live SMS & email tracking is provided upon handover to the courier.</em>
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">3. Shipping Fees</h3>
              <p>
                • <strong>Complimentary Shipping:</strong> Automatically applied to all domestic prepaid and COD orders of <strong>₹{BRAND_CONFIG.policies.freeShippingThreshold.toLocaleString('en-IN')}</strong> or higher.
                <br />
                • <strong>Standard Shipping:</strong> A flat handling fee of <strong>₹{BRAND_CONFIG.policies.standardShippingFee}</strong> applies to orders below ₹{BRAND_CONFIG.policies.freeShippingThreshold.toLocaleString('en-IN')}.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">4. Damaged or Tampered Parcels</h3>
              <p>
                If the outer shipping parcel arrives visibly damaged or tampered with, please record an unboxing video and notify our concierge within 24 hours at <a href={`mailto:${BRAND_CONFIG.contact.supportEmail}`} className="text-[#3D4E41] underline">{BRAND_CONFIG.contact.supportEmail}</a> or WhatsApp {BRAND_CONFIG.contact.phone}.
              </p>
            </div>
          )}

          {/* TAB 2: RETURNS & EXCHANGES */}
          {activeTab === 'returns' && (
            <div className="space-y-4 animate-in fade-in">
              <h2 className="font-editorial text-2xl font-bold text-[#181818]">
                Returns & Size Exchange Policy
              </h2>
              <p>
                We want you to feel completely poised in your celebratory attire. We provide a <strong>{BRAND_CONFIG.policies.returnWindowDays}-Day Size Exchange & Return Window</strong> from the date of confirmed delivery.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">1. Eligibility Criteria</h3>
              <p>
                To qualify for a size exchange or return:
                <br />
                • Garment must be unworn, unwashed, and in its original pristine condition.
                <br />
                • Brand swing tags, protective tissue, and garment dust bags must remain intact.
                <br />
                • Request must be submitted within {BRAND_CONFIG.policies.returnWindowDays} calendar days from delivery date.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">2. Return at Our Store</h3>
              <p>
                To exchange a garment, please bring it to our store yourself within {BRAND_CONFIG.policies.returnWindowDays} calendar days of delivery, along with your order ID or invoice. Once our team has checked that the garment meets the eligibility criteria above, we will replace it. Store address: {BRAND_CONFIG.store.address}. Store hours: {BRAND_CONFIG.store.hours}. Helpline / WhatsApp: {BRAND_CONFIG.store.phone}.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">3. Non-Returnable Items</h3>
              <p>
                Custom bespoke alterations, tailored-to-measurement orders, or items marked as Final Clearance are not eligible for standard returns unless received damaged or defective.
              </p>
            </div>
          )}

          {/* TAB 3: CANCELLATION & REFUNDS */}
          {activeTab === 'refund' && (
            <div className="space-y-4 animate-in fade-in">
              <h2 className="font-editorial text-2xl font-bold text-[#181818]">
                Cancellation & Refund Policy
              </h2>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">1. Order Cancellation</h3>
              <p>
                You may request an order cancellation at any time before dispatch by visiting the Order Details page or contacting our concierge at {BRAND_CONFIG.contact.supportEmail}. Once an order has been sealed and dispatched, it cannot be canceled mid-transit and must be processed via our standard {BRAND_CONFIG.policies.returnWindowDays}-day return flow.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">2. Refund Processing Timelines</h3>
              <p>
                Once your returned piece arrives at our studio and clears quality verification:
                <br />
                • <strong>Online Prepaid (Razorpay UPI / Cards):</strong> Refund is processed back to the original source account within <strong>{BRAND_CONFIG.policies.refundPrepaidDays}</strong>.
                <br />
                • <strong>Cash on Delivery (COD):</strong> Disbursed via <strong>{BRAND_CONFIG.policies.refundCodMethod}</strong> upon verification of customer account details.
              </p>
            </div>
          )}

          {/* TAB 4: PAYMENT & SECURITY */}
          {activeTab === 'payment' && (
            <div className="space-y-4 animate-in fade-in">
              <h2 className="font-editorial text-2xl font-bold text-[#181818]">
                Payment & Security Policy
              </h2>
              <p>
                {BRAND_CONFIG.brandName} utilizes <strong>Razorpay</strong>, India&apos;s trusted RBI-authorized payment gateway aggregator, to process all transactions in Indian Rupees (INR ₹).
              </p>
              <p>
                We do not store, log, or have access to raw card numbers, CVVs, or Net Banking credentials. All payment data is tokenized using 256-bit AES encryption compliant with global PCI-DSS Level 1 standards.
              </p>
              <p>
                Supported payment options:
                <br />
                • UPI (Google Pay, PhonePe, Paytm, BHIM, Cred)
                <br />
                • RuPay, Visa, Mastercard, and American Express cards
                <br />
                • Net Banking across 50+ commercial banks in India
                <br />
                • Cash on Delivery (COD) on eligible PIN codes
              </p>
            </div>
          )}

          {/* TAB 5: PRIVACY POLICY (DPDP ACT 2023) */}
          {activeTab === 'privacy' && (
            <div className="space-y-4 animate-in fade-in">
              <h2 className="font-editorial text-2xl font-bold text-[#181818]">
                Privacy Policy (DPDP Act 2023 Compliance)
              </h2>
              <p>
                {BRAND_CONFIG.legalEntityName} operates {BRAND_CONFIG.brandName} and is dedicated to protecting your personal data in full adherence with India&apos;s Digital Personal Data Protection Act (DPDP Act 2023).
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">1. Data We Collect & Purpose</h3>
              <p>
                We collect your name, shipping address, email address, and mobile number solely for order fulfillment, courier notifications, tax invoicing under GST guidelines, and customer service communication.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">2. Zero Third-Party Selling</h3>
              <p>
                We strictly never sell, rent, or trade your contact information with external data brokers or advertising third-parties.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">3. Data Subject Rights & Grievance Redressal</h3>
              <p>
                You hold the right to request a summary of personal information we maintain, request correction of inaccurate data, or request account erasure. For data protection inquiries or grievance redressal, contact:
              </p>
              <div className="p-3 bg-[#FAF8F5] rounded-lg border border-[#E0D8CB] space-y-1">
                <p><strong>Grievance Officer:</strong> {BRAND_CONFIG.policies.grievanceOfficer.name}</p>
                <p><strong>Designation:</strong> {BRAND_CONFIG.policies.grievanceOfficer.designation}</p>
                <p><strong>Email:</strong> <a href={`mailto:${BRAND_CONFIG.policies.grievanceOfficer.email}`} className="text-[#3D4E41] underline">{BRAND_CONFIG.policies.grievanceOfficer.email}</a></p>
                <p><strong>Address:</strong> {BRAND_CONFIG.contact.address.line1}, {BRAND_CONFIG.contact.address.cityStatePin}</p>
              </div>
            </div>
          )}

          {/* TAB 6: TERMS & CONDITIONS */}
          {activeTab === 'terms' && (
            <div className="space-y-4 animate-in fade-in">
              <h2 className="font-editorial text-2xl font-bold text-[#181818]">
                Terms & Conditions of Service
              </h2>
              <p>
                By accessing, browsing, or placing an order on the {BRAND_CONFIG.brandName} website, you agree to be bound by these Terms and Conditions.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">1. Pricing & Product Accuracy</h3>
              <p>
                All prices listed on the store are in Indian Rupees (INR ₹) excluding GST (applicable GST is calculated and added at checkout). We make every reasonable effort to accurately display the colors, needlework textures, and silhouettes of our garments. As our garments celebrate handcrafted techniques, minor variations in embroidery tension or handloom slubs are natural attributes of authentic textiles.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">2. Order Acceptance & Right to Cancel</h3>
              <p>
                Receipt of an order confirmation does not signify our final acceptance of your order. We reserve the right to cancel orders in instances of material pricing errors, inventory discrepancies, or suspected fraudulent payment activity. In any such circumstance, a full 100% refund will be issued immediately.
              </p>

              <h3 className="font-semibold text-sm text-[#181818] pt-2">3. Jurisdiction</h3>
              <p>
                Any legal disputes arising from transactions on this platform shall be subject to the exclusive jurisdiction of the competent courts in {BRAND_CONFIG.contact.address.cityStatePin || '[City Jurisdiction]'}, India.
              </p>
            </div>
          )}

          {/* TAB 7: COOKIE POLICY */}
          {activeTab === 'cookies' && (
            <div className="space-y-4 animate-in fade-in">
              <h2 className="font-editorial text-2xl font-bold text-[#181818]">
                Cookie & Storage Policy
              </h2>
              <p>
                {BRAND_CONFIG.brandName} uses essential cookies and local browser storage strictly to preserve your cart contents, coupon selections, and wishlist across page reloads. We do not use intrusive third-party cross-site behavioral tracking scripts.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
