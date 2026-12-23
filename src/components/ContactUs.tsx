import React, { useState } from 'react';
import {
  Mail,
  Phone,
  MapPin,
  Clock,
  MessageSquare,
  CheckCircle2,
  ChevronDown,
  Send,
  Sparkles,
  AlertCircle,
  HelpCircle,
  ExternalLink,
} from 'lucide-react';
import { BRAND_CONFIG } from '../data/brandConfig';

export const ContactUs: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('Fit & Sizing Consultation');
  const [message, setMessage] = useState('');
  
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessageId, setSubmittedMessageId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Interactive FAQs
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const faqs = [
    {
      q: 'How long does delivery take across India?',
      a: `All orders of ready-to-wear pieces are inspected and dispatched within ${BRAND_CONFIG.policies.dispatchWindow}. Standard delivery takes ${BRAND_CONFIG.policies.estimatedDeliveryMetro} in major metro cities and ${BRAND_CONFIG.policies.estimatedDeliveryRestOfIndia} across other Indian destinations. You will receive an SMS and email with a live tracking link once your shipment leaves our facility.`,
    },
    {
      q: 'What is your size exchange and return policy?',
      a: `We offer a ${BRAND_CONFIG.policies.returnWindowDays}-day in-store size exchange and return policy. Bring your unworn garment with your Order ID or invoice to our store (${BRAND_CONFIG.store.address}; Store hours: ${BRAND_CONFIG.store.hours}; Helpline / WhatsApp: ${BRAND_CONFIG.store.phone}) within ${BRAND_CONFIG.policies.returnWindowDays} calendar days of delivery, and once our team checks it against eligibility criteria, we will replace it.`,
    },
    {
      q: 'Can garments be altered or loosened locally?',
      a: 'Yes. Every StitchwellLane kurta, sharara, and anarkali includes generous side seam and hem allowances (typically 1.5 to 2 inches), enabling easy local tailoring adjustments if you prefer a customized contour.',
    },
    {
      q: 'How are online payments processed and secured?',
      a: 'All transactions on StitchwellLane are processed securely through Razorpay in Indian Rupees (INR ₹). We support UPI (Google Pay, PhonePe, Paytm, BHIM), RuPay, Visa, Mastercard, American Express, Net Banking across 50+ Indian banks, and Cash on Delivery (COD). We never store raw credit or debit card details.',
    },
    {
      q: 'Are the product colors and fabrics accurate to the photos?',
      a: 'Yes. 100% of the photos on our website are taken during genuine studio photoshoots with natural balanced lighting. We do not use digital color overlays or AI mockups. Because our garments utilize authentic handloom silks, velvets, and georgettes, subtle natural variations in weave and tone are hallmarks of genuine handcraft.',
    },
    {
      q: 'How do I care for my festive embroidered garments?',
      a: 'For silk velvets, zari embroidered shararas, and sequin anarkalis, specialist dry cleaning is recommended to preserve metallic thread luster and delicate beadwork. For modal cotton Chikankari sets, gentle cold hand washing with mild detergent is advised. Always steam iron garments from the inside out.',
    },
  ];

  const validateEmail = (val: string) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!name.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!email.trim() || !validateEmail(email)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!message.trim() || message.trim().length < 10) {
      setErrorMsg('Please write a message of at least 10 characters.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSubmittedMessageId(data.messageId || 'MSG-CONFIRMED');
        setName('');
        setEmail('');
        setPhone('');
        setMessage('');
      } else {
        setErrorMsg(data.error || 'Failed to submit your inquiry. Please try again.');
      }
    } catch {
      setErrorMsg('A network error occurred. Please check your connection or contact us via WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FAF8F5] min-h-screen py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* 1. Header Banner */}
      <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
        <span className="text-xs font-semibold uppercase tracking-[0.25em] text-[#3D4E41]">
          Atelier Concierge
        </span>
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-editorial font-bold text-[#181818]">
          Contact StitchwellLane
        </h1>
        <p className="text-xs sm:text-sm text-[#666056] leading-relaxed">
          Have questions regarding sizing, silhouettes, fabric handfeel, or custom delivery timelines? Our atelier team is here to assist you.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* 2. Left Column: Business Contact Details & Operating Hours */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#E8E2D6] space-y-6 shadow-xs">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3D4E41]">
                Direct Channels
              </span>
              <h2 className="font-editorial text-2xl font-bold text-[#181818] mt-0.5">
                Atelier Concierge Desk
              </h2>
              <p className="text-xs text-[#736D62] mt-1">
                {BRAND_CONFIG.contact.responsePromise}
              </p>
            </div>

            <div className="space-y-5 text-xs text-[#524E47]">
              {/* Email */}
              <div className="flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4 text-[#3D4E41]" />
                </div>
                <div>
                  <strong className="text-[#181818] block font-semibold">Email Inquiries</strong>
                  <a
                    href={`mailto:${BRAND_CONFIG.contact.supportEmail}`}
                    className="text-[#3D4E41] hover:underline font-medium"
                  >
                    {BRAND_CONFIG.contact.supportEmail}
                  </a>
                  <p className="text-[11px] text-[#888073] mt-0.5">
                    Orders: {BRAND_CONFIG.contact.ordersEmail}
                  </p>
                </div>
              </div>

              {/* Phone / WhatsApp */}
              <div className="flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6] flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4 text-[#3D4E41]" />
                </div>
                <div>
                  <strong className="text-[#181818] block font-semibold">Helpline & WhatsApp</strong>
                  <span className="text-[#181818] font-mono">{BRAND_CONFIG.contact.phone}</span>
                  <div className="mt-1">
                    <a
                      href={BRAND_CONFIG.contact.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                    >
                      <span>Chat on WhatsApp</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Business Hours */}
              <div className="flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6] flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-[#3D4E41]" />
                </div>
                <div>
                  <strong className="text-[#181818] block font-semibold">Operating Hours</strong>
                  <p>{BRAND_CONFIG.contact.businessHours}</p>
                  <p className="text-[11px] text-[#888073]">Sunday & National Holidays: Emergency WhatsApp Only</p>
                </div>
              </div>

              {/* Studio Address */}
              <div className="flex items-start gap-3.5">
                <div className="w-8 h-8 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4 text-[#3D4E41]" />
                </div>
                <div>
                  <strong className="text-[#181818] block font-semibold">Studio & Registered Address</strong>
                  <p className="text-[#666056]">{BRAND_CONFIG.contact.address.line1}</p>
                  <p className="text-[#666056]">{BRAND_CONFIG.contact.address.line2}</p>
                  <p className="text-[#666056]">{BRAND_CONFIG.contact.address.cityStatePin}, {BRAND_CONFIG.contact.address.country}</p>
                </div>
              </div>
            </div>

            {/* Merchant Editable Guidance Banner */}
            <div className="p-3 bg-[#FAF8F5] rounded-lg border border-[#E8E2D6] text-[11px] text-[#736D62] flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#3D4E41] shrink-0 mt-0.5" />
              <span>All contact info is synchronized via <code>brandConfig.ts</code>. Update once to change across the entire website.</span>
            </div>
          </div>

          {/* Social Channels Strip */}
          <div className="bg-white p-5 rounded-xl border border-[#E8E2D6] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#181818] block">
              Follow Our Atelier
            </span>
            <div className="flex flex-wrap gap-2 text-xs">
              <a
                href={BRAND_CONFIG.social.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE8] text-[#181818] border border-[#E0D8CB] rounded-md transition-colors"
              >
                Instagram
              </a>
              <a
                href={BRAND_CONFIG.social.facebook}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE8] text-[#181818] border border-[#E0D8CB] rounded-md transition-colors"
              >
                Facebook
              </a>
              <a
                href={BRAND_CONFIG.social.pinterest}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F3EFE8] text-[#181818] border border-[#E0D8CB] rounded-md transition-colors"
              >
                Pinterest
              </a>
            </div>
          </div>
        </div>

        {/* 3. Right Column: Working Contact Form */}
        <div className="lg:col-span-7 space-y-8">
          <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#E8E2D6] shadow-xs space-y-6">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#3D4E41]">
                Send a Message
              </span>
              <h2 className="font-editorial text-2xl font-bold text-[#181818] mt-0.5">
                We Would Love to Hear From You
              </h2>
              <p className="text-xs text-[#736D62] mt-1">
                Fill in your details below and our team will get in touch promptly.
              </p>
            </div>

            {/* Success Message Card */}
            {submittedMessageId ? (
              <div className="p-6 bg-[#F4F8F4] border border-[#C6DFC9] rounded-xl space-y-3 animate-in fade-in">
                <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>Thank you! Your message has been received.</span>
                </div>
                <p className="text-xs text-[#445E47] leading-relaxed">
                  We have logged your inquiry under reference ID <strong className="font-mono text-[#181818]">{submittedMessageId}</strong>. Our team will review your notes and respond via email within 2 to 4 business hours.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedMessageId(null)}
                  className="px-4 py-2 bg-[#181818] text-white text-xs font-semibold rounded hover:bg-[#2C2C2C] transition-colors"
                >
                  Send Another Inquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Error Banner */}
                {errorMsg && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-xs text-rose-800">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Name */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#181818] block">
                      Full Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ananya Deshmukh"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#D5CBB9] rounded text-xs text-[#181818] placeholder-[#948D81] focus:bg-white focus:outline-none focus:border-[#181818] transition-colors"
                    />
                  </div>

                  {/* Email */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#181818] block">
                      Email Address <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. ananya@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#D5CBB9] rounded text-xs text-[#181818] placeholder-[#948D81] focus:bg-white focus:outline-none focus:border-[#181818] transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Phone / WhatsApp */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#181818] block">
                      Phone / WhatsApp <span className="text-[#888073] font-normal text-[11px]">(Optional)</span>
                    </label>
                    <input
                      type="tel"
                      placeholder="e.g. +91 98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#D5CBB9] rounded text-xs text-[#181818] placeholder-[#948D81] focus:bg-white focus:outline-none focus:border-[#181818] transition-colors"
                    />
                  </div>

                  {/* Subject */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[#181818] block">
                      Inquiry Subject
                    </label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#D5CBB9] rounded text-xs text-[#181818] focus:bg-white focus:outline-none focus:border-[#181818] transition-colors"
                    >
                      <option value="Fit & Sizing Consultation">Fit & Sizing Consultation</option>
                      <option value="Order Status & Express Tracking">Order Status & Express Tracking</option>
                      <option value="Returns & Size Exchange Request">Returns & Size Exchange Request</option>
                      <option value="Fabric & Needlework Details">Fabric & Needlework Details</option>
                      <option value="Wedding / Bespoke Bulk Order">Wedding / Bespoke Bulk Order</option>
                      <option value="Other Assistance">Other Assistance</option>
                    </select>
                  </div>
                </div>

                {/* Message */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#181818] block">
                    Your Message <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    required
                    rows={5}
                    placeholder="Tell us about the garment, fit inquiry, or order details..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#D5CBB9] rounded text-xs text-[#181818] placeholder-[#948D81] focus:bg-white focus:outline-none focus:border-[#181818] transition-colors"
                  />
                  <span className="text-[10px] text-[#888073]">
                    Minimum 10 characters. Your inquiry is safely handled and never shared.
                  </span>
                </div>

                {/* Submit Button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3.5 bg-[#181818] hover:bg-[#2C2C2C] disabled:bg-slate-400 text-white text-xs font-semibold uppercase tracking-wider rounded transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    {submitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Submitting Your Inquiry...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Send Inquiry to Atelier</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* 4. Frequently Asked Questions Section */}
          <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#E8E2D6] space-y-5">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#3D4E41]" />
              <h3 className="font-editorial text-xl font-bold text-[#181818]">
                Common Customer Inquiries
              </h3>
            </div>

            <div className="divide-y divide-[#F0ECE1]">
              {faqs.map((faq, idx) => (
                <div key={idx} className="py-3.5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="w-full flex items-center justify-between text-left text-xs font-semibold text-[#181818] hover:text-[#3D4E41] transition-colors gap-3 cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#888073] shrink-0 transition-transform ${
                        openFaq === idx ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {openFaq === idx && (
                    <p className="mt-2 text-xs text-[#524E47] leading-relaxed animate-in fade-in">
                      {faq.a}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
