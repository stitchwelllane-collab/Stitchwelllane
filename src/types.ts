import type { ProductCategoryKey } from './data/categories';

export interface Review {

  id: string;
  author: string;
  city: string;
  rating: number;
  date: string;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  sizePurchased?: string;
  colorPurchased?: string;
}

export interface ProductVariantColor {
  name: string;
  hex: string;
  inStock: boolean;
}

export interface ProductVariantSize {
  size: string;
  stock: number;
  variantId?: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  sku: string;
  skuGenerationMode?: 'auto' | 'manual';
  /** Admin-private supplier linkage — NEVER exposed on public /api/products. */
  supplierId?: string;
  supplierName?: string;
  supplierProductCode?: string;
  hsnCode?: string;
  gstRatePercent?: number;
  hsnDescription?: string;
  hsnSource?: string;
  hsnVerifiedAt?: string;
  hsnAutoFilled?: boolean;
  barcode?: string;
  category: ProductCategoryKey;
  categories?: ProductCategoryKey[];
  gender: 'men' | 'women' | 'unisex';
  occasion: 'casual' | 'office' | 'festive' | 'party' | 'everyday' | 'seasonal';
  price: number; // in INR ₹
  originalPrice: number; // in INR ₹
  discountPercent: number;
  images: string[];
  description: string;
  shortSummary?: string;
  fitGuidance?: string;
  packageInclusions?: string[];
  fabricComposition: string;
  careInstructions: string[];
  colors: ProductVariantColor[];
  sizes: ProductVariantSize[];
  isNewArrival: boolean;
  isBestSeller: boolean;
  isFeatured: boolean;
  rating: number;
  reviewCount: number;
  reviews: Review[];
  material: string;
}

export interface CartItem {
  id: string; // composite key: `${product.id}-${size}-${color}`
  product: Product;
  size: string;
  color: string;
  quantity: number;
}

export interface ShippingAddress {
  fullName: string;
  phone: string;
  email: string;
  street: string;
  apartment?: string;
  city: string;
  state: string;
  pincode: string;
  isDefault?: boolean;
}

export interface TrackingStep {
  status: 'Placed' | 'Confirmed' | 'Processing' | 'Shipped' | 'Out for Delivery' | 'Delivered' | 'Cancelled';
  date: string;
  description: string;
  completed: boolean;
}

export interface Order {
  id: string; // e.g. "SWL-2026-84912"
  customer: {
    name: string;
    email: string;
    phone: string;
  };
  shippingAddress: ShippingAddress;
  items: {
    product: Product;
    size: string;
    color: string;
    quantity: number;
    unitPrice: number;
  }[];
  subtotal: number;
  discount: number;
  couponApplied?: string;
  deliveryMethod: 'standard' | 'express';
  shippingFee: number;
  taxes: number; // GST added on top (or included on legacy orders)
  taxRatePercent?: number;
  taxRateLabel?: string;
  taxInclusive?: boolean;
  total: number;
  paymentMethod: 'razorpay' | 'cod';
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  status: 'Placed' | 'Confirmed' | 'Processing' | 'Shipped' | 'Out for Delivery' | 'Delivered' | 'Cancelled';
  trackingTimeline: TrackingStep[];
  estimatedDeliveryDate: string;
  courierName?: string;
  trackingNumber?: string;
  serviceType?: 'Normal' | 'Express';
  packageWeightGrams?: number;
  createdAt: string;
  returnRequested?: boolean;
  returnReason?: string;
  returnStatus?: 'none' | 'requested' | 'approved' | 'restocked' | 'rejected';
  stockDeducted?: boolean;
  stockRestored?: boolean;
  invoiceNumber?: string;
  invoiceGeneratedAt?: string;
  billingAddress?: ShippingAddress;
  seller?: SellerDetails;
  buyerGstin?: string;
  archivedAt?: string;
  archivedBy?: string;
}

export interface SellerDetails {
  tradeName: string;
  legalName: string;
  pdfLegalName?: string;
  addressLine1: string;
  addressLine2: string;
  addressShort?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  gstin: string;
  stateCode: string;
  stateName?: string;
  stateAbbr?: string;
  supportEmail: string;
  supportPhone: string;
  returnAddressLine1?: string;
  returnAddressLine2?: string;
  signatureImage?: string;
  logoPath?: string;
  showBuyerDeclaration?: boolean;
}

export interface BusinessAddressParts {
  shopNo: string;
  building: string;
  area: string;
  city: string;
  state: string;
  pin: string;
}

export interface BusinessSettings {
  storeName: string;
  legalName: string;
  registeredAddress: BusinessAddressParts;
  gstin: string;
  state: string;
  stateCode: string;
  returnSameAsRegistered: boolean;
  returnAddress: BusinessAddressParts;
  phone: string;
  email: string;
  signatureImage: string;
  logoImage: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  defaultGstRateLow: number;
  defaultGstRateHigh: number;
  gstThreshold: number;
  shippingGstRate: number;
  pricesIncludeGst: boolean;
  defaultServiceType: 'Normal' | 'Express';
  updatedAt?: string;
}

export interface OrderTaxRetentionRecord {
  orderId: string;
  invoiceNumber?: string;
  orderDate: string;
  subtotal: number;
  discount: number;
  taxes: number;
  total: number;
  paymentMethod: 'razorpay' | 'cod';
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded';
  razorpayPaymentId?: string;
  archivedAt?: string;
  permanentlyDeletedAt: string;
  deletedBy: string;
}

export type RecategoriseConfidence = 'high' | 'medium' | 'low';

export interface RecategoriseProposal {
  productId: string;
  sku: string;
  name: string;
  image: string;
  gender: Product['gender'];
  currentCategory: Product['category'];
  suggestedCategory: Product['category'] | null;
  suggestedGender: Product['gender'];
  confidence: RecategoriseConfidence;
  matchedRule: string;
  reason: string;
  needsDecision: boolean;
  eligible: boolean;
}

export interface RecategoriseChangeRecord {
  productId: string;
  sku: string;
  productName: string;
  previousCategory: Product['category'];
  previousGender: Product['gender'];
  newCategory: Product['category'];
  newGender: Product['gender'];
}

export interface RecategoriseLogEntry {
  id: string;
  appliedAt: string;
  appliedBy: string;
  changes: RecategoriseChangeRecord[];
  undoneAt?: string;
  undoneBy?: string;
}

export interface InvoiceItem {
  productName: string;
  sku: string;
  hsnCode?: string;
  size: string;
  color: string;
  quantity: number;
  originalPrice: number;
  unitPrice: number;
  discountPerItem: number;
  lineTotal: number;
  grossAmount: number;
  discountAmount: number;
  otherCharges: number;
  taxableAmount: number;
  taxRatePercent: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  imageUrl?: string;
}

export interface Invoice {
  invoiceNumber: string;
  issueDate: string;
  orderId: string;
  orderDate: string;
  orderStatus: string;
  packetId: string;
  transactionType: 'Intra-State' | 'Inter-State';
  placeOfSupply: string;
  buyerGstin?: string;
  seller: SellerDetails;
  courierName?: string;
  trackingNumber?: string;
  serviceType?: 'Normal' | 'Express';
  packageWeightGrams?: number;
  paymentMethod: 'razorpay' | 'cod';
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded';
  paymentReference?: string;
  customer: {
    name: string;
    email: string;
    phone: string;
  };
  shippingAddress: ShippingAddress;
  billingAddress?: ShippingAddress;
  items: InvoiceItem[];
  shippingChargesRow: {
    grossAmount: number;
    discountAmount: number;
    otherCharges: number;
    taxableAmount: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
    cessAmount: number;
    totalAmount: number;
  };
  subtotal: number;
  productDiscountTotal: number;
  couponCode?: string;
  couponDiscount: number;
  shippingFee: number;
  taxRatePercent: number;
  taxRateLabel?: string;
  taxInclusive?: boolean;
  taxes: number;
  total: number;
  amountInWords?: string;
  amountPaid: number;
  outstandingAmount: number;
  currency: string;
  currencySymbol: string;
}

export type CouponStatus = 'Scheduled' | 'Active' | 'Expired' | 'Disabled';

export interface Coupon {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderValue: number;
  description: string;
  active: boolean;
  startDate?: string; // ISO-8601 timestamp in IST (+05:30)
  expiryDate?: string; // ISO-8601 timestamp in IST (+05:30)
  status?: CouponStatus; // Computed dynamically in IST (Asia/Kolkata)
  createdAt?: string;
  updatedAt?: string;
}

export type SaleAdPosition = 'announcement_bar' | 'hero_sale_banner' | 'exclusive_sale_picks';
export type SaleAdStatus = 'Scheduled' | 'Active' | 'Expired' | 'Inactive';

export interface SaleAdvertisement {
  id: string;
  title: string;
  subtitle?: string;
  bannerImage?: string;
  discountPercentage?: number | null;
  description?: string;
  buttonText?: string;
  buttonUrl?: string;
  startDate: string; // ISO-8601 timestamp in IST (+05:30)
  expiryDate: string; // ISO-8601 timestamp in IST (+05:30)
  position: SaleAdPosition;
  priority: number; // Higher number = higher display priority
  active: boolean;
  status?: SaleAdStatus; // Computed dynamically in IST (Asia/Kolkata)
  createdAt?: string;
  updatedAt?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin';
  savedAddresses: ShippingAddress[];
  wishlist: string[]; // product IDs
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: 'new' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface RazorpayPublicConfig {
  enabled: boolean;
  mode: 'test' | 'live';
  keyId: string;
  hasKeySecret: boolean;
  hasWebhookSecret: boolean;
  isLiveConfigured: boolean;
  isConfigured?: boolean;
  isRealCredentials?: boolean;
  updatedAt?: string;
}

export interface PaymentRefund {
  id: string;
  amount: number;
  reason: string;
  createdAt: string;
  status: 'processed' | 'failed' | 'pending';
  initiatedBy?: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  razorpayOrderId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  amount: number;
  currency: string;
  paymentMethod: 'razorpay' | 'cod' | 'card' | 'upi' | 'netbanking';
  status: 'captured' | 'failed' | 'pending' | 'refunded';
  transactionDate: string;
  signatureVerified: boolean;
  refundStatus: 'none' | 'partial' | 'full';
  refundedAmount: number;
  refunds: PaymentRefund[];
  notes?: Record<string, string>;
  errorDescription?: string;
}

// =========================================================================
// ADMIN-ONLY: PERSONAL PRODUCT, SUPPLIER, BATCH, INVENTORY & REPORT TYPES
// Never exposed on public /api/products or customer-facing pages.
// =========================================================================

export interface Supplier {
  id: string; // e.g. SUP-001
  name: string;
  shopName: string;
  marketLocation: string;
  mobile: string;
  whatsapp?: string;
  address: string;
  city: string;
  state: string;
  gstNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type BatchEditFieldKey =
  | 'purchasePrice'
  | 'additionalCosts'
  | 'quantityPurchased'
  | 'gstRate'
  | 'gstAmount'
  | 'supplierId'
  | 'supplierProductCode'
  | 'purchaseDate'
  | 'invoiceNumber'
  | 'paymentStatus'
  | 'paidAmount'
  | 'status'
  | 'items'
  | 'notes';

export interface BatchCostEdit {
  id: string;
  batchId: string;
  field: BatchEditFieldKey;
  oldValue: number | string;
  newValue: number | string;
  editedAt: string;
  editedBy: string;
  note?: string;
}

export interface PurchaseBatchItem {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  supplierProductCode?: string;
  quantityPurchased: number;
  remainingQuantity: number;
  purchasePrice: number;
  additionalCosts: number;
  gstRate: number;
  gstAmount?: number;
  totalLandedCost: number;
  landedCostPerUnit: number;
  size?: string;
  addedAt: string;
}

export interface PurchaseBatch {
  id: string; // e.g. BATCH-001
  productId: string;
  productCode: string; // SKU e.g. SWL-001
  productName: string;
  supplierId: string;
  supplierName: string;
  supplierProductCode?: string;
  shopName: string;
  marketLocation: string;
  supplierCity: string;
  supplierMobile: string;
  invoiceNumber?: string;
  purchaseDate: string; // YYYY-MM-DD
  quantityPurchased: number;
  remainingQuantity: number;
  purchasePrice: number; // per piece INR
  additionalCosts: number; // total batch extra cost (transport, stitching, packaging)
  totalLandedCost: number; // (purchasePrice * quantityPurchased) + additionalCosts (+ extra item lines)
  landedCostPerUnit: number; // per-piece landed cost INR (full internal precision; UI renders whole rupees)
  sellingPriceSnapshot: number;
  gstRate: number;
  gstAmount?: number;
  paymentStatus?: 'paid' | 'partial' | 'unpaid';
  paidAmount?: number;
  status?: 'active' | 'cancelled';
  cancelledAt?: string;
  cancelledReason?: string;
  items?: PurchaseBatchItem[];
  idempotencyKey?: string;
  sizeBreakdown?: ProductVariantSize[];
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  costEditHistory?: BatchCostEdit[];
}

export type StockMovementType =
  | 'stock_in'
  | 'stock_out'
  | 'adjustment'
  | 'purchase_return'
  | 'customer_sale'
  | 'customer_return'
  | 'supplier_return'
  | 'order_cancel_restock';

export interface StockMovement {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  batchId?: string;
  supplierId?: string;
  orderId?: string;
  type: StockMovementType;
  quantityDelta: number; // positive = stock added, negative = stock removed
  size?: string;
  unitCost?: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface FinderOrderLink {
  orderId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  orderDate: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  paymentStatus: Order['paymentStatus'];
  deliveryStatus: Order['status'];
  returnStatus: string;
}

export interface ProductFinderRecord {
  product: Product;
  productCode: string;
  barcodeValue: string;
  gstRate: number;
  totalStockPurchased: number;
  soldQuantity: number;
  availableStock: number;
  batchRemainingStock: number;
  latestPurchasePrice: number | null;
  latestAdditionalCosts: number | null;
  latestLandedCostPerUnit: number | null;
  avgLandedCostPerUnit: number | null;
  latestPurchaseDate: string | null;
  profitPerUnit: number | null;
  marginPercent: number | null;
  totalPurchaseSpend: number;
  totalSalesRevenue: number;
  realizedProfit: number;
  stockValuation: number;
  suppliers: Supplier[];
  primarySupplier: Supplier | null;
  batches: PurchaseBatch[];
  movements: StockMovement[];
  orders: FinderOrderLink[];
}

export interface ProfitSettings {
  paymentFeePercent: number;
  gstOnFeePercent: number;
  shippingCostPerOrder: number;
  packagingCostPerOrder: number;
  returnAllowancePercent: number;
  claimPurchaseGstInputCredit: boolean;
  purchaseGstRatePercent: number;
  updatedAt?: string;
}
