/**
 * StitchwellLane — Centralized Brand & Business Configuration
 * 
 * EDITABLE BY STORE OWNER:
 * Update the fields below to customize your contact details, operational hours,
 * studio address, social channels, and business policy parameters.
 * All customer-facing pages import from this single source of truth.
 */

export interface BrandConfig {
  brandName: string;
  tagline: string;
  brandStoryHeadline: string;
  legalEntityName: string; // Placeholder for registered business entity
  
  // Contact & Concierge
  contact: {
    supportEmail: string;
    ordersEmail: string;
    pressEmail: string;
    phone: string;
    whatsappDisplay: string;
    whatsappUrl: string;
    address: {
      line1: string;
      line2: string;
      cityStatePin: string;
      country: string;
    };
    businessHours: string;
    responsePromise: string;
  };

  // Physical Store (for In-Store Exchanges & Returns)
  store: {
    address: string;
    hours: string;
    phone: string;
  };

  // Seller / Legal Entity Details (Invoices & Tax Documents)
  seller: {
    tradeName: string;
    legalName: string;
    pdfLegalName: string;
    addressLine1: string;
    addressLine2: string;
    addressShort: string;
    city: string;
    state: string;
    pincode: string;
    country: string;
    gstin: string;
    stateCode: string;
    stateName: string;
    stateAbbr: string;
    supportEmail: string;
    supportPhone: string;
    signatureImage: string;
    logoPath: string;
    showBuyerDeclaration: boolean;
  };

  // Social Links
  social: {
    instagram: string;
    facebook: string;
    pinterest: string;
    whatsapp: string;
  };

  // Policy & Service Parameters (Editable Placeholders)
  policies: {
    dispatchWindow: string;
    estimatedDeliveryMetro: string;
    estimatedDeliveryRestOfIndia: string;
    freeShippingThreshold: number; // in ₹ INR
    standardShippingFee: number; // in ₹ INR
    returnWindowDays: number; // e.g. 7 days
    refundPrepaidDays: string;
    refundCodMethod: string;
    grievanceOfficer: {
      name: string;
      email: string;
      designation: string;
    };
  };

  // Heritage & Craft Curation
  craftHighlights: Array<{
    title: string;
    subtitle: string;
    description: string;
  }>;
}

const SELLER_INFO = {
  tradeName: 'StitchwellLane',
  legalName: 'StitchwellLane Apparel Atelier',
  pdfLegalName: 'StitchwellLane Apparel Atelier',
  addressLine1: 'Plot No. 84, Ashoknagar, Nr. Dhanmora Charrasta, Singanpore Road',
  addressLine2: 'Surat, Gujarat - 395004, India',
  addressShort: 'Plot No. 84, Ashoknagar, Nr. Dhanmora Charrasta, Singanpore Road, Surat, GJ 395004 · India',
  city: 'Surat',
  state: 'Gujarat',
  pincode: '395004',
  country: 'India',
  gstin: '',
  stateCode: '24',
  stateName: 'Gujarat',
  stateAbbr: 'GJ',
  supportEmail: 'concierge@stitchwelllane.com',
  supportPhone: '+91 [TODO: Phone / WhatsApp Number]',
  signatureImage: '',
  logoPath: 'public/images/stitchwell_lane_logo.jpg',
  showBuyerDeclaration: false,
};

export const BRAND_CONFIG: BrandConfig = {
  brandName: 'StitchwellLane',
  tagline: 'Style That Feels Like You.',
  brandStoryHeadline: 'Where Authentic Indian Craftsmanship Meets Contemporary Poise.',
  legalEntityName: '[StitchwellLane Registered Business Entity Name]',

  contact: {
    supportEmail: 'care@stitchwelllane.com',
    ordersEmail: 'orders@stitchwelllane.com',
    pressEmail: 'press@stitchwelllane.com',
    phone: '+91 [Phone / WhatsApp Number]',
    whatsappDisplay: '+91 [WhatsApp Number]',
    whatsappUrl: 'https://wa.me/[YourWhatsAppNumber]',
    address: {
      line1: SELLER_INFO.addressLine1,
      line2: '',
      cityStatePin: `${SELLER_INFO.city}, ${SELLER_INFO.state} - ${SELLER_INFO.pincode}`,
      country: SELLER_INFO.country,
    },
    businessHours: 'Monday – Saturday: 10:00 AM – 7:00 PM IST',
    responsePromise: 'We typically respond to inquiries within 2 to 4 business hours.',
  },

  store: {
    address: `${SELLER_INFO.addressLine1}, ${SELLER_INFO.addressLine2}`,
    hours: 'Monday – Saturday: 10:00 AM – 7:00 PM IST',
    phone: '+91 [TODO: Phone / WhatsApp Number]',
  },

  seller: SELLER_INFO,

  social: {
    instagram: 'https://instagram.com/stitchwelllane',
    facebook: 'https://facebook.com/stitchwelllane',
    pinterest: 'https://pinterest.com/stitchwelllane',
    whatsapp: 'https://wa.me/[YourWhatsAppNumber]',
  },

  policies: {
    dispatchWindow: '24 to 48 business hours',
    estimatedDeliveryMetro: '2 to 3 business days',
    estimatedDeliveryRestOfIndia: '3 to 5 business days',
    freeShippingThreshold: 1499,
    standardShippingFee: 99,
    returnWindowDays: 7,
    refundPrepaidDays: '5 to 7 banking days to original payment method',
    refundCodMethod: 'Direct bank transfer (NEFT/UPI) upon return verification',
    grievanceOfficer: {
      name: '[Grievance Officer Name]',
      email: 'grievance@stitchwelllane.com',
      designation: 'Customer Grievance & Compliance Officer',
    },
  },

  craftHighlights: [
    {
      title: 'Zeenat Georgette Anarkalis',
      subtitle: 'Festive Tiered Silhouettes',
      description: 'Crafted from fluid georgette with delicate micro-sequin jaal work, coordinating cigarette trousers, and scalloped sheer dupattas.',
    },
    {
      title: 'Noor Silk Velvet & Brocade',
      subtitle: 'Heirloom Celebration Sets',
      description: 'Plush mulberry silk velvet kurtas embellished with antique gold tilla, paired with rich woven Banarasi brocade dupattas.',
    },
    {
      title: 'Riwaayat Zari Shararas',
      subtitle: 'Regal Multi-Tiered Flairs',
      description: 'Lavish festive sharara suits in crimson red, midnight navy, royal plum, and jet noir accented with metallic gold zari borders.',
    },
    {
      title: 'Adaa Handcrafted Chikankari',
      subtitle: 'Breathable Modal Needlework',
      description: 'Authentic shadow-work and fine lace border inserts executed on lightweight modal cotton in sage olive, noir black, and misty sky blue.',
    },
  ],
};
