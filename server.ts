import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import os from 'os';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { INITIAL_PRODUCTS, INITIAL_COUPONS } from './src/data/initialProducts.ts';
import { BRAND_CONFIG } from './src/data/brandConfig.ts';
import { isValidCategoryKey, normalizeProductCategories, productMatchesCategory, productMatchesSearchQuery } from './src/data/categories.ts';
import { buildRecategorisePreview } from './src/data/recategorise.ts';
import { Product, Order, Coupon, SaleAdvertisement, ContactMessage, Invoice, InvoiceItem, RazorpayPublicConfig, PaymentRecord, PaymentRefund, Supplier, PurchaseBatch, StockMovement, BatchCostEdit, ProfitSettings, OrderTaxRetentionRecord, RecategoriseLogEntry, BusinessSettings, BusinessAddressParts, SellerDetails } from './src/types.ts';
import { getSaleAdStatus, validateSaleAdPayload, withSaleAdStatus } from './src/utils/saleAdUtils.ts';
import { generateInvoicePdfBuffer } from './src/server/invoicePdf.ts';
import { generateCourierLabelPdfBuffer, mergePdfBuffers, MissingAwbError, tileLabelsOnA4Pdf } from './src/server/labelPdf.ts';
import { numberToIndianRupeesWords } from './src/server/pdfAssets.ts';
import { calculateOrderSummary, gstIncluded, gstLabel, gstRateForPrice, GST_HIGH_RATE } from './src/data/tax.ts';
import { suggestHsnCode } from './src/data/hsnGst.ts';
import {
  LEGACY_DEFAULT_START_DATE,
  LEGACY_DEFAULT_EXPIRY_DATE,
  getCouponStatus,
  toISTIsoString,
  validateCouponForUse,
  validateCouponSchedule,
  withCouponStatus,
} from './src/utils/couponUtils.ts';
import { dbEnabled, loadFromDb, saveToDb, flushWrites, acquireLock, saveImage, readImage } from './src/server/db.ts';
import {
  addProductToPurchaseBatch,
  BatchVersionConflictError,
  buildProductFinderResults,
  buildReportsBundle,
  cancelPurchaseBatch,
  createPurchaseBatch,
  DEFAULT_PROFIT_SETTINGS,
  ensureInventoryCollections,
  ensureVariantIds,
  findDuplicateSkuProduct,
  generateNextSku,
  generateNextSupplierId,
  generateStructuredSku,
  getBatchPaidAndOutstanding,
  LOW_STOCK_THRESHOLD,
  normalizeSku,
  recordInventoryMovement,
  redeductStockForOrder,
  restoreStockForOrder,
  sanitizeProfitSettings,
  sanitizePublicProduct,
  syncOrderPlacementToLedger,
  totalProductStock,
  updatePurchaseBatch,
  updatePurchaseBatchCosts,
} from './src/server/inventoryService.ts';
import { normalizeSupplierProductCode } from './src/utils/skuUtils.ts';
import {
  generateAdminReportPdfBuffer,
  generatePurchaseBatchInvoicePdfBuffer,
  generateSuppliersExcelBuffer,
  ReportTypeKey,
} from './src/server/reportExport.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = parseInt(process.env.PORT || '3000', 10);
// Hosted = running on Vercel or in production mode.
const IS_HOSTED = Boolean(process.env.VERCEL) || isProduction;
const ADMIN_PASSWORD_CONFIGURED =
  (process.env.ADMIN_PASSWORD_HASH || '').includes(':') || Boolean((process.env.ADMIN_PASSWORD || '').trim());
// Secret used to sign admin session tokens. Derived from private values so it can never be guessed
// from the source code. Set ADMIN_SESSION_SECRET to rotate all sessions.
const ADMIN_SECRET_KEY =
  (process.env.ADMIN_SESSION_SECRET || '').trim() ||
  crypto
    .createHash('sha256')
    .update(
      [
        'swl-admin-session',
        process.env.ADMIN_PASSWORD_HASH || '',
        process.env.ADMIN_PASSWORD || '',
        process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
        process.env.RAZORPAY_KEY_SECRET || '',
        IS_HOSTED ? '' : 'local-dev',
      ].join('|')
    )
    .digest('hex');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN USERNAME + PASSWORD AUTHENTICATION
// Credentials are NEVER logged, exposed in API responses, or shipped to the browser.
// ─────────────────────────────────────────────────────────────────────────────
const ADMIN_USERNAME_CFG = (process.env.ADMIN_USERNAME || 'admin.stichwell').trim();

// Build a scrypt hash from a plaintext password at startup (synchronous, runs once).
// If ADMIN_PASSWORD_HASH is pre-set as "salt:hash" use that; otherwise hash ADMIN_PASSWORD.
let _adminPassSalt: string;
let _adminPassHash: string;

(function initAdminCredentials() {
  const envHash = process.env.ADMIN_PASSWORD_HASH || '';
  if (envHash.includes(':')) {
    const idx = envHash.indexOf(':');
    _adminPassSalt = envHash.slice(0, idx);
    _adminPassHash = envHash.slice(idx + 1);
  } else {
    // Default development password — set ADMIN_PASSWORD + ADMIN_PASSWORD_HASH in production
    const raw = (process.env.ADMIN_PASSWORD || '1982').trim();
    _adminPassSalt = crypto.randomBytes(16).toString('hex');
    _adminPassHash = crypto.scryptSync(raw, _adminPassSalt, 64).toString('hex');
    if (isProduction) {
      console.warn('[SECURITY] ADMIN_PASSWORD_HASH is not set. Set it in production via environment variable.');
    }
  }
})();

function verifyAdminPassword(provided: string): boolean {
  try {
    const givenHash = crypto.scryptSync(provided.trim(), _adminPassSalt, 64).toString('hex');
    const stored = Buffer.from(_adminPassHash, 'hex');
    const given  = Buffer.from(givenHash, 'hex');
    if (stored.length !== given.length) return false;
    return crypto.timingSafeEqual(stored, given);
  } catch { return false; }
}

// ─────────────────────────────────────────────────────────────────────────────
// IN-MEMORY RATE LIMITING (per IP, resets on restart — use Redis in production)
// Max 5 failed login attempts per 15-minute window, then 15-minute lockout.
// ─────────────────────────────────────────────────────────────────────────────
interface RateLimitEntry { attempts: number; firstAt: number; lockedUntil?: number; }
const _loginRateLimit = new Map<string, RateLimitEntry>();
const RL_MAX = 5;
const RL_WINDOW = 15 * 60 * 1000;
const RL_LOCKOUT = 15 * 60 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const [ip, e] of _loginRateLimit) {
    if ((e.lockedUntil && e.lockedUntil < now) || (!e.lockedUntil && now - e.firstAt > RL_WINDOW))
      _loginRateLimit.delete(ip);
  }
}, 30 * 60 * 1000);

function rlCheck(ip: string): { ok: boolean; retryAfter?: number } {
  const now = Date.now();
  const e = _loginRateLimit.get(ip);
  if (!e) return { ok: true };
  if (e.lockedUntil) {
    if (e.lockedUntil > now) return { ok: false, retryAfter: Math.ceil((e.lockedUntil - now) / 1000) };
    _loginRateLimit.delete(ip);
    return { ok: true };
  }
  if (now - e.firstAt > RL_WINDOW) { _loginRateLimit.delete(ip); return { ok: true }; }
  if (e.attempts >= RL_MAX) { e.lockedUntil = now + RL_LOCKOUT; return { ok: false, retryAfter: Math.ceil(RL_LOCKOUT / 1000) }; }
  return { ok: true };
}
function rlFail(ip: string) {
  const now = Date.now();
  const e = _loginRateLimit.get(ip);
  if (!e) { _loginRateLimit.set(ip, { attempts: 1, firstAt: now }); return; }
  e.attempts += 1;
  if (e.attempts >= RL_MAX) e.lockedUntil = now + RL_LOCKOUT;
}
function rlClear(ip: string) { _loginRateLimit.delete(ip); }

// Data directory & persistent store
const BUNDLED_DATA_DIR = path.join(__dirname, '.data');
const BUNDLED_DATA_FILE = path.join(BUNDLED_DATA_DIR, 'store.json');

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', '.data')
  : BUNDLED_DATA_DIR;
const DATA_FILE = path.join(DATA_DIR, 'store.json');

try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch {
  // Read-only filesystem fallback
}

interface ServerRazorpayConfig {
  enabled: boolean;
  mode: 'test' | 'live';
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  updatedAt: string;
}

interface AppStore {
  products: Product[];
  orders: Order[];
  coupons: Coupon[];
  contacts: ContactMessage[];
  newsletterSubscribers: string[];
  suppliers?: Supplier[];
  purchaseBatches?: PurchaseBatch[];
  stockMovements?: StockMovement[];
  batchCostEdits?: BatchCostEdit[];
  profitSettings?: ProfitSettings;
  orderTaxRetention?: OrderTaxRetentionRecord[];
  razorpayConfig?: ServerRazorpayConfig;
  payments?: PaymentRecord[];
  processedWebhookEvents?: string[];
  paymentSessions?: PaymentSession[];
  recategoriseLog?: RecategoriseLogEntry[];
  businessSettings?: BusinessSettings;
  saleAds?: SaleAdvertisement[];
  saleAdsSeeded?: boolean;
}

const DEFAULT_REGISTERED_ADDRESS: BusinessAddressParts = {
  shopNo: 'Plot No. 84',
  building: 'Ashoknagar',
  area: 'Nr. Dhanmora Charrasta, Singanpore Road',
  city: BRAND_CONFIG.seller.city || 'Surat',
  state: BRAND_CONFIG.seller.state || 'Gujarat',
  pin: BRAND_CONFIG.seller.pincode || '395004',
};

const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  storeName: 'Stitchwell Lane',
  legalName: BRAND_CONFIG.seller.legalName || 'StitchwellLane Apparel Atelier',
  registeredAddress: { ...DEFAULT_REGISTERED_ADDRESS },
  gstin: BRAND_CONFIG.seller.gstin || '',
  state: BRAND_CONFIG.seller.stateName || 'Gujarat',
  stateCode: BRAND_CONFIG.seller.stateCode || '24',
  returnSameAsRegistered: true,
  returnAddress: { ...DEFAULT_REGISTERED_ADDRESS },
  phone: BRAND_CONFIG.seller.supportPhone || '',
  email: BRAND_CONFIG.seller.supportEmail || 'care@stitchwelllane.com',
  signatureImage: BRAND_CONFIG.seller.signatureImage || '',
  logoImage: '/images/stitchwell_lane_logo.jpg',
  invoicePrefix: 'SL/2026-27/',
  nextInvoiceNumber: 1,
  defaultGstRateLow: 5,
  defaultGstRateHigh: 18,
  gstThreshold: 2500,
  shippingGstRate: 0,
  pricesIncludeGst: false,
  defaultServiceType: 'Normal',
};

function sanitizeAddressParts(raw: any, fallback: BusinessAddressParts): BusinessAddressParts {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    shopNo: String(src.shopNo ?? fallback.shopNo).trim(),
    building: String(src.building ?? fallback.building).trim(),
    area: String(src.area ?? fallback.area).trim(),
    city: String(src.city ?? fallback.city).trim(),
    state: String(src.state ?? fallback.state).trim(),
    pin: String(src.pin ?? fallback.pin).trim(),
  };
}

function formatAddressLines(addr: BusinessAddressParts): { line1: string; line2: string } {
  const line1 = [addr.shopNo, addr.building, addr.area].filter(Boolean).join(', ') || BRAND_CONFIG.seller.addressLine1;
  const line2 = `${[addr.city, addr.state].filter(Boolean).join(', ')}${addr.pin ? ` - ${addr.pin}` : ''}, India`;
  return { line1, line2 };
}

function sanitizeBusinessSettings(raw: any, prev?: BusinessSettings): BusinessSettings {
  const base = prev || DEFAULT_BUSINESS_SETTINGS;
  const src = raw && typeof raw === 'object' ? raw : {};
  const regAddr = sanitizeAddressParts(src.registeredAddress, base.registeredAddress);
  const returnSame = src.returnSameAsRegistered !== undefined ? Boolean(src.returnSameAsRegistered) : base.returnSameAsRegistered;
  const retAddr = returnSame ? { ...regAddr } : sanitizeAddressParts(src.returnAddress, base.returnAddress);
  const clampRate = (v: unknown, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 40 ? Math.round(n * 100) / 100 : fb;
  };
  const nextNumRaw = Number(src.nextInvoiceNumber ?? base.nextInvoiceNumber);
  const nextInvoiceNumber = Number.isFinite(nextNumRaw) && nextNumRaw >= 1 ? Math.floor(nextNumRaw) : base.nextInvoiceNumber;
  const threshRaw = Number(src.gstThreshold ?? base.gstThreshold);
  const gstThreshold = Number.isFinite(threshRaw) && threshRaw >= 0 ? Math.round(threshRaw) : base.gstThreshold;

  return {
    storeName: String(src.storeName ?? base.storeName).trim() || 'Stitchwell Lane',
    legalName: String(src.legalName ?? base.legalName).trim() || String(src.storeName ?? base.storeName).trim() || 'Stitchwell Lane',
    registeredAddress: regAddr,
    gstin: String(src.gstin ?? base.gstin).trim().toUpperCase(),
    state: String(src.state ?? regAddr.state ?? base.state).trim() || 'Gujarat',
    stateCode: String(src.stateCode ?? base.stateCode).trim() || '24',
    returnSameAsRegistered: returnSame,
    returnAddress: retAddr,
    phone: String(src.phone ?? base.phone).trim(),
    email: String(src.email ?? base.email).trim(),
    signatureImage: String(src.signatureImage ?? base.signatureImage).trim(),
    logoImage: String(src.logoImage ?? base.logoImage).trim() || '/images/stitchwell_lane_logo.jpg',
    invoicePrefix: String(src.invoicePrefix ?? base.invoicePrefix).trim() || 'SL/2026-27/',
    nextInvoiceNumber,
    defaultGstRateLow: clampRate(src.defaultGstRateLow, base.defaultGstRateLow),
    defaultGstRateHigh: clampRate(src.defaultGstRateHigh, base.defaultGstRateHigh),
    gstThreshold,
    shippingGstRate: clampRate(src.shippingGstRate, base.shippingGstRate),
    pricesIncludeGst: src.pricesIncludeGst !== undefined ? Boolean(src.pricesIncludeGst) : base.pricesIncludeGst,
    defaultServiceType: src.defaultServiceType === 'Express' ? 'Express' : 'Normal',
    updatedAt: new Date().toISOString(),
  };
}

function getBusinessSettings(): BusinessSettings {
  if (!store.businessSettings) {
    store.businessSettings = sanitizeBusinessSettings(DEFAULT_BUSINESS_SETTINGS);
  }
  return store.businessSettings;
}

function sellerDetailsFromSettings(bs: BusinessSettings): SellerDetails {
  const reg = formatAddressLines(bs.registeredAddress);
  const ret = bs.returnSameAsRegistered ? reg : formatAddressLines(bs.returnAddress);
  return {
    tradeName: bs.storeName,
    legalName: bs.legalName || bs.storeName,
    pdfLegalName: bs.legalName || bs.storeName,
    addressLine1: reg.line1,
    addressLine2: reg.line2,
    addressShort: `${reg.line1}, ${reg.line2}`,
    city: bs.registeredAddress.city || 'Surat',
    state: bs.state || bs.registeredAddress.state || 'Gujarat',
    pincode: bs.registeredAddress.pin || '395004',
    country: 'India',
    gstin: bs.gstin,
    stateCode: bs.stateCode || '24',
    stateName: bs.state || bs.registeredAddress.state || 'Gujarat',
    supportEmail: bs.email,
    supportPhone: bs.phone,
    returnAddressLine1: ret.line1,
    returnAddressLine2: ret.line2,
    signatureImage: bs.signatureImage || undefined,
    logoPath: bs.logoImage || BRAND_CONFIG.seller.logoPath,
    showBuyerDeclaration: BRAND_CONFIG.seller.showBuyerDeclaration,
  };
}

function allocateSequentialInvoiceNumber(): string {
  const bs = getBusinessSettings();
  const used = new Set<string>();
  for (const o of store.orders) {
    if (o.invoiceNumber) used.add(o.invoiceNumber.toUpperCase());
  }
  for (const r of store.orderTaxRetention || []) {
    if (r.invoiceNumber) used.add(r.invoiceNumber.toUpperCase());
  }
  let seq = Math.max(1, Math.floor(Number(bs.nextInvoiceNumber) || 1));
  const prefix = bs.invoicePrefix || 'SL/2026-27/';
  let candidate = `${prefix}${String(seq).padStart(4, '0')}`;
  while (used.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `${prefix}${String(seq).padStart(4, '0')}`;
  }
  bs.nextInvoiceNumber = seq + 1;
  bs.updatedAt = new Date().toISOString();
  store.businessSettings = bs;
  return candidate;
}

function generateAdminPrintTicket(scope = 'pdf'): string {
  const exp = (Date.now() + 90 * 1000).toString();
  const nonce = crypto.randomBytes(8).toString('hex');
  const payload = `ticket:${scope}:${exp}:${nonce}`;
  const sig = crypto.createHmac('sha256', ADMIN_SECRET_KEY).update(payload).digest('hex');
  return `${payload}:${sig}`;
}

function verifyAdminPrintTicket(ticket: string): boolean {
  if (!ticket || typeof ticket !== 'string') return false;
  const parts = ticket.split(':');
  if (parts.length !== 5 || parts[0] !== 'ticket') return false;
  const exp = parseInt(parts[2], 10);
  if (isNaN(exp) || Date.now() > exp) return false;
  const payload = parts.slice(0, 4).join(':');
  const expectedSig = crypto.createHmac('sha256', ADMIN_SECRET_KEY).update(payload).digest('hex');
  const receivedSig = parts[4];
  if (Buffer.byteLength(expectedSig) !== Buffer.byteLength(receivedSig)) return false;
  return crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(receivedSig));
}

// Payment session interface for Razorpay tracking
interface PaymentSession {
  id: string; // razorpay order id (e.g. order_xxx)
  amount: number; // in paise
  currency: string;
  status: 'created' | 'verified' | 'redeemed';
  verifiedPaymentId?: string;
  verifiedSignature?: string;
  createdAt: number;
}

const activePaymentSessions = new Map<string, PaymentSession>();

// Periodic cleanup of stale payment sessions older than 2 hours
setInterval(() => {
  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  for (const [id, session] of activePaymentSessions.entries()) {
    if (session.createdAt < twoHoursAgo) {
      activePaymentSessions.delete(id);
    }
  }
}, 15 * 60 * 1000);

// Admin Auth Token helpers (HMAC-SHA256 signed tokens)
function generateAdminToken(): string {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${timestamp}:${nonce}`;
  const signature = crypto.createHmac('sha256', ADMIN_SECRET_KEY).update(payload).digest('hex');
  return `${payload}:${signature}`;
}

function verifyAdminToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split(':');
  if (parts.length !== 3) return false;
  const [timestampStr, nonce, receivedSig] = parts;
  const timestamp = parseInt(timestampStr, 10);
  // Token validity: 24 hours
  if (isNaN(timestamp) || Date.now() - timestamp > 24 * 60 * 60 * 1000) return false;
  const payload = `${timestampStr}:${nonce}`;
  const expectedSig = crypto.createHmac('sha256', ADMIN_SECRET_KEY).update(payload).digest('hex');
  if (Buffer.byteLength(expectedSig) !== Buffer.byteLength(receivedSig)) return false;
  return crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(receivedSig));
}

// Middleware: Require Admin Authentication (also accepts short-lived signed print ticket for app/browser PDF download)
function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (verifyAdminToken(token)) return next();
    return res.status(403).json({ error: 'Invalid or expired admin session. Please re-authenticate.' });
  }
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
  if (ticket && verifyAdminPrintTicket(ticket)) {
    return next();
  }
  return res.status(401).json({ error: 'Admin authentication required. Please provide a valid Bearer token.' });
}

function loadStore(): AppStore {
  // If running on Vercel and /tmp store doesn't exist yet, seed from bundled file
  if (process.env.VERCEL && !fs.existsSync(DATA_FILE) && fs.existsSync(BUNDLED_DATA_FILE)) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.copyFileSync(BUNDLED_DATA_FILE, DATA_FILE);
    } catch {
      // ignore
    }
  }

  const fileToRead = fs.existsSync(DATA_FILE) ? DATA_FILE : (fs.existsSync(BUNDLED_DATA_FILE) ? BUNDLED_DATA_FILE : null);
  if (fileToRead) {
    try {
      const content = fs.readFileSync(fileToRead, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed.products) && Array.isArray(parsed.orders) && Array.isArray(parsed.coupons)) {
        // Guarantee all loaded orders have an immutable invoice number
        let storeModified = false;
        parsed.orders.forEach((o: Order) => {
          if (!o.invoiceNumber) {
            o.invoiceNumber = `INV-2026-${o.id.replace(/^SWL-2026-/, '')}`;
            o.invoiceGeneratedAt = o.createdAt || new Date().toISOString();
            storeModified = true;
          }
        });

        // Initialize Razorpay Configuration if not present or sync with env vars
        if (!parsed.razorpayConfig) {
          parsed.razorpayConfig = {
            enabled: true,
            mode: (process.env.RAZORPAY_MODE === 'live' ? 'live' : 'test') as 'test' | 'live',
            keyId: process.env.RAZORPAY_KEY_ID || '',
            keySecret: process.env.RAZORPAY_KEY_SECRET || '',
            webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
            updatedAt: new Date().toISOString(),
          };
          storeModified = true;
        } else {
          // Clean up old mock placeholders if present
          if (parsed.razorpayConfig.keyId === 'rzp_test_StitchwellLane') {
            parsed.razorpayConfig.keyId = process.env.RAZORPAY_KEY_ID || '';
            storeModified = true;
          }
          if (parsed.razorpayConfig.keySecret === 'secret_test_mock_123') {
            parsed.razorpayConfig.keySecret = process.env.RAZORPAY_KEY_SECRET || '';
            storeModified = true;
          }
          if (parsed.razorpayConfig.webhookSecret === 'whsec_test_mock_456') {
            parsed.razorpayConfig.webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
            storeModified = true;
          }
          // If environment variables are set, prioritize them
          if (process.env.RAZORPAY_KEY_ID && parsed.razorpayConfig.keyId !== process.env.RAZORPAY_KEY_ID) {
            parsed.razorpayConfig.keyId = process.env.RAZORPAY_KEY_ID;
            storeModified = true;
          }
          if (process.env.RAZORPAY_KEY_SECRET && parsed.razorpayConfig.keySecret !== process.env.RAZORPAY_KEY_SECRET) {
            parsed.razorpayConfig.keySecret = process.env.RAZORPAY_KEY_SECRET;
            storeModified = true;
          }
          if (process.env.RAZORPAY_WEBHOOK_SECRET && parsed.razorpayConfig.webhookSecret !== process.env.RAZORPAY_WEBHOOK_SECRET) {
            parsed.razorpayConfig.webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
            storeModified = true;
          }
        }

        // Initialize Payments list
        if (!Array.isArray(parsed.payments)) {
          parsed.payments = [];
          storeModified = true;
        }

        // Initialize Processed Webhook Events set
        if (!Array.isArray(parsed.processedWebhookEvents)) {
          parsed.processedWebhookEvents = [];
          storeModified = true;
        }

        // Initialize Payment Sessions list for serverless cold-start persistence
        if (!Array.isArray(parsed.paymentSessions)) {
          parsed.paymentSessions = [];
          storeModified = true;
        }

        ensureInventoryCollections(parsed);
        if (!Array.isArray(parsed.orderTaxRetention)) {
          parsed.orderTaxRetention = [];
          storeModified = true;
        }
        if (!Array.isArray(parsed.recategoriseLog)) {
          parsed.recategoriseLog = [];
          storeModified = true;
        }
        parsed.profitSettings = sanitizeProfitSettings(parsed.profitSettings || DEFAULT_PROFIT_SETTINGS);
        if (!parsed.businessSettings) {
          parsed.businessSettings = sanitizeBusinessSettings(DEFAULT_BUSINESS_SETTINGS);
          storeModified = true;
        } else {
          parsed.businessSettings = sanitizeBusinessSettings(parsed.businessSettings);
        }

        // Backfill payments from existing orders if payments array is empty
        if (parsed.payments.length === 0 && parsed.orders.length > 0) {
          parsed.orders.forEach((o: Order) => {
            const isPaid = o.paymentStatus === 'paid';
            const paymentId = o.razorpayPaymentId || `pay_cod_${o.id.replace(/^SWL-2026-/, '')}`;
            parsed.payments.push({
              id: paymentId,
              orderId: o.id,
              razorpayOrderId: o.razorpayOrderId,
              customerName: o.customer.name,
              customerEmail: o.customer.email,
              customerPhone: o.customer.phone,
              amount: o.total,
              currency: 'INR',
              paymentMethod: o.paymentMethod || 'razorpay',
              status: isPaid ? 'captured' : 'pending',
              transactionDate: o.createdAt || new Date().toISOString(),
              signatureVerified: isPaid,
              refundStatus: 'none',
              refundedAmount: 0,
              refunds: [],
              notes: {
                orderId: o.id,
                invoiceNumber: o.invoiceNumber || '',
              },
            });
          });
          storeModified = true;
        }

        if (storeModified) {
          saveStore(parsed);
        }
        return parsed;
      }
    } catch {
      // Fallback to initial
    }
  }

  const initialStore: AppStore = {
    products: INITIAL_PRODUCTS,
    orders: [
      {
        id: 'SWL-2026-98124',
        customer: {
          name: 'Aarav Mehta',
          email: 'aarav.m@example.com',
          phone: '+91 98000 54321',
        },
        shippingAddress: {
          fullName: 'Aarav Mehta',
          email: 'aarav.m@example.com',
          phone: '+91 98000 54321',
          street: '14, Bandra West, Perry Cross Road',
          apartment: 'Flat 402, Sea Breeze Apts',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400050',
        },
        items: [
          {
            product: INITIAL_PRODUCTS[0],
            size: 'M (38)',
            color: 'Champagne Taupe',
            quantity: 1,
            unitPrice: 1300,
          },
        ],
        subtotal: 1300,
        discount: 0,
        couponApplied: undefined,
        deliveryMethod: 'standard',
        shippingFee: 99,
        taxes: 65,
        total: 1464,
        paymentMethod: 'razorpay',
        paymentStatus: 'paid',
        razorpayPaymentId: 'pay_MockStitchwell98124',
        status: 'Shipped',
        trackingTimeline: [
          { status: 'Placed', date: '14 Oct 2026, 11:20 AM', description: 'Order received and logged in system', completed: true },
          { status: 'Confirmed', date: '14 Oct 2026, 11:25 AM', description: 'Payment verified via Razorpay ₹3,306', completed: true },
          { status: 'Processing', date: '14 Oct 2026, 04:15 PM', description: 'Garment steamed, inspected and packaged in signature cloth bag', completed: true },
          { status: 'Shipped', date: '15 Oct 2026, 09:30 AM', description: 'Handed over to Blue Dart Express (AWB: BD83910283)', completed: true },
          { status: 'Out for Delivery', date: 'Expected 17 Oct 2026', description: 'Dispatched with Mumbai delivery courier', completed: false },
          { status: 'Delivered', date: 'Expected 17 Oct 2026', description: 'Delivered to recipient address', completed: false },
        ],
        estimatedDeliveryDate: '17 Oct 2026',
        courierName: 'Blue Dart Express',
        trackingNumber: 'BD83910283',
        createdAt: '2026-10-14T05:50:00.000Z',
      },
    ],
    coupons: INITIAL_COUPONS,
    contacts: [],
    newsletterSubscribers: ['patron.style@example.com'],
    razorpayConfig: {
      enabled: true,
      mode: (process.env.RAZORPAY_MODE === 'live' ? 'live' : 'test') as 'test' | 'live',
      keyId: process.env.RAZORPAY_KEY_ID || '',
      keySecret: process.env.RAZORPAY_KEY_SECRET || '',
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
      updatedAt: new Date().toISOString(),
    },
    payments: [
      {
        id: 'pay_MockStitchwell98124',
        orderId: 'SWL-2026-98124',
        razorpayOrderId: 'order_MockStitchwell98124',
        customerName: 'Aarav Mehta',
        customerEmail: 'aarav.m@example.com',
        customerPhone: '+91 98000 54321',
        amount: 1464,
        currency: 'INR',
        paymentMethod: 'razorpay',
        status: 'captured',
        transactionDate: '2026-10-14T05:50:00.000Z',
        signatureVerified: true,
        refundStatus: 'none',
        refundedAmount: 0,
        refunds: [],
        notes: {
          orderId: 'SWL-2026-98124',
          invoiceNumber: 'INV-2026-98124',
        },
      },
    ],
    processedWebhookEvents: [],
  };

  saveStore(initialStore);
  return initialStore;
}

// Atomic file saving with temp file rename to prevent store corruption
let dbReady = false;

function saveStore(storeData: AppStore) {
  if (dbEnabled()) {
    // Before the first database read we must not write the bundled demo file into the database.
    if (dbReady) saveToDb(storeData as any).catch(() => undefined);
    return;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempPath = path.join(DATA_DIR, `store.tmp.${Date.now()}.${Math.random().toString(36).substring(2, 8)}`);
    fs.writeFileSync(tempPath, JSON.stringify(storeData, null, 2), 'utf-8');
    fs.renameSync(tempPath, DATA_FILE);
  } catch (err) {
    console.warn('Failed to write store atomically (non-fatal):', err);
  }
}

let store = loadStore();

// ---------------------------------------------------------------------------
// Database mode: reload the latest data before every API request so the website,
// the admin panel and the mobile app always see the same products and orders.
// ---------------------------------------------------------------------------
function buildSeedStore(base: AppStore): AppStore {
  return {
    products: base.products,
    coupons: base.coupons,
    orders: [],
    contacts: [],
    newsletterSubscribers: [],
    suppliers: [],
    purchaseBatches: [],
    stockMovements: [],
    batchCostEdits: [],
    orderTaxRetention: [],
    profitSettings: { ...DEFAULT_PROFIT_SETTINGS },
    businessSettings: sanitizeBusinessSettings(DEFAULT_BUSINESS_SETTINGS),
    payments: [],
    processedWebhookEvents: [],
    paymentSessions: [],
    recategoriseLog: [],
    saleAds: buildInitialSaleAds(),
    saleAdsSeeded: true,
    razorpayConfig: {
      enabled: true,
      mode: (process.env.RAZORPAY_MODE === 'live' ? 'live' : 'test') as 'test' | 'live',
      keyId: '',
      keySecret: '',
      webhookSecret: '',
      updatedAt: new Date().toISOString(),
    },
  };
}

function buildInitialSaleAds(): SaleAdvertisement[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'ad-default-announcement',
      title: 'GRAND FESTIVE SALE  |  SPECIAL OFFERS ON PREMIUM FASHION',
      subtitle: 'Festive Edition',
      description: 'Seasonal sale offers live across handcrafted Indian ethnic wear.',
      buttonText: 'SHOP NOW',
      buttonUrl: '/shop?occasion=festive',
      discountPercentage: 50,
      startDate: '2026-01-01T00:00:00+05:30',
      expiryDate: '2030-12-31T23:59:59+05:30',
      position: 'announcement_bar',
      priority: 100,
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'ad-default-hero-sale',
      title: 'THE GRAND SALE',
      subtitle: 'STITCHWELL LANE CLOTHING SL',
      description: 'Discover timeless elegance with our premium collection for men and women.',
      buttonText: 'SHOP SALE COLLECTION',
      buttonUrl: '/shop?occasion=festive',
      discountPercentage: 50,
      startDate: '2026-01-01T00:00:00+05:30',
      expiryDate: '2030-12-31T23:59:59+05:30',
      position: 'hero_sale_banner',
      priority: 100,
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'ad-default-exclusive-picks',
      title: 'EXCLUSIVE SALE PICKS',
      subtitle: 'Curated Markdowns · Live Catalogue',
      description: 'Real-time best-value selections from our available sale collection.',
      buttonText: 'View All Sale Picks',
      buttonUrl: '/shop?occasion=festive',
      discountPercentage: null,
      startDate: '2026-01-01T00:00:00+05:30',
      expiryDate: '2030-12-31T23:59:59+05:30',
      position: 'exclusive_sale_picks',
      priority: 100,
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

async function refreshStoreFromDb(): Promise<void> {
  const loaded = (await loadFromDb()) as AppStore | null;
  if (!loaded || !Array.isArray(loaded.products)) {
    // First start with an empty database: copy the catalogue (products + coupons + initial sale ads) in, no demo orders.
    const seed = buildSeedStore(store);
    store = seed;
    dbReady = true;
    await saveToDb(seed as any);
    return;
  }
  const lists: (keyof AppStore)[] = ['products', 'orders', 'coupons', 'contacts', 'payments', 'paymentSessions', 'newsletterSubscribers', 'processedWebhookEvents', 'suppliers', 'purchaseBatches', 'stockMovements', 'batchCostEdits', 'orderTaxRetention', 'recategoriseLog', 'saleAds'];
  for (const k of lists) if (!Array.isArray((loaded as any)[k])) (loaded as any)[k] = [];
  // One-time migration seed: populate initial live DB sale ads ONLY if never seeded before.
  // Once seeded, deleting or deactivating ads persists permanently and never re-seeds.
  if (!loaded.saleAdsSeeded && (!loaded.saleAds || loaded.saleAds.length === 0)) {
    loaded.saleAds = buildInitialSaleAds();
    loaded.saleAdsSeeded = true;
    await saveToDb(loaded as any);
  }
  if (!loaded.razorpayConfig) {
    loaded.razorpayConfig = buildSeedStore(loaded).razorpayConfig;
  }
  loaded.profitSettings = sanitizeProfitSettings(loaded.profitSettings || DEFAULT_PROFIT_SETTINGS);
  loaded.businessSettings = sanitizeBusinessSettings(loaded.businessSettings || DEFAULT_BUSINESS_SETTINGS);
  loaded.orders.forEach((o: Order) => {
    if (!o.invoiceNumber) {
      o.invoiceNumber = `INV-${o.id.replace(/^SWL-/, '')}`;
      o.invoiceGeneratedAt = o.createdAt || new Date().toISOString();
    }
  });
  store = loaded;
  dbReady = true;
}

// Keep the shown rating and review count honest: derive them from the real reviews list
function syncReviewStats(p: Product) {
  const list = Array.isArray(p.reviews) ? p.reviews : [];
  p.reviewCount = list.length;
  if (list.length > 0) {
    const avg = list.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / list.length;
    p.rating = Math.round(avg * 10) / 10;
  }
}
store.products.forEach(syncReviewStats);

// Server-side calculation engine for orders
interface OrderCalculationResult {
  subtotal: number;
  discount: number;
  couponApplied?: string;
  shippingFee: number;
  taxes: number;
  taxRatePercent: number;
  taxRateLabel: string;
  total: number;
  validatedItems: {
    product: Product;
    size: string;
    color: string;
    quantity: number;
    unitPrice: number;
    sizeObj: { size: string; stock: number };
  }[];
}

function calculateOrderTotals(
  rawItems: any[],
  couponCode?: string,
  deliveryMethod: string = 'standard'
): OrderCalculationResult {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Order must include at least one item');
  }

  const validatedItems: OrderCalculationResult['validatedItems'] = [];
  let subtotal = 0;

  for (const rawItem of rawItems) {
    const prodId = rawItem.product?.id || rawItem.productId;
    const requestedSize = String(rawItem.size || '').trim();
    const requestedColor = String(rawItem.color || 'Standard').trim();
    const quantity = parseInt(String(rawItem.quantity), 10);

    if (!prodId) throw new Error('Each item must specify a valid product id');
    if (!requestedSize) throw new Error('Each item must specify a garment size');
    if (isNaN(quantity) || quantity <= 0) throw new Error('Quantity must be an integer greater than zero');

    const product = store.products.find((p) => p.id === prodId || p.slug === prodId);
    if (!product) throw new Error(`Product with ID "${prodId}" not found in catalog`);

    const sizeObj = product.sizes.find((s) => s.size === requestedSize);
    if (!sizeObj) throw new Error(`Size "${requestedSize}" is not available for ${product.name}`);

    if (sizeObj.stock < quantity) {
      throw new Error(`Insufficient inventory for ${product.name} (Size: ${requestedSize}). Available: ${sizeObj.stock}, requested: ${quantity}`);
    }

    const unitPrice = product.price;
    subtotal += unitPrice * quantity;

    validatedItems.push({
      product,
      size: requestedSize,
      color: requestedColor,
      quantity,
      unitPrice,
      sizeObj,
    });
  }

  // Normalize a coupon in-memory without mutating database rows on read.
  // Legacy coupons lacking startDate/expiryDate use documented IST compatibility bounds.
  function normalizeCouponForRead(raw: Coupon, nowMs = Date.now()): Coupon {
    const startDate = toISTIsoString(raw.startDate) || LEGACY_DEFAULT_START_DATE;
    const expiryDate = toISTIsoString(raw.expiryDate) || LEGACY_DEFAULT_EXPIRY_DATE;
    const normalized: Coupon = {
      ...raw,
      code: String(raw.code || '').trim().toUpperCase(),
      discountType: raw.discountType === 'fixed' ? 'fixed' : 'percentage',
      discountValue: Number(raw.discountValue) || 0,
      minOrderValue: Number(raw.minOrderValue) || 0,
      description: raw.description || '',
      active: typeof raw.active === 'boolean' ? raw.active : true,
      startDate,
      expiryDate,
    };
    return withCouponStatus(normalized, nowMs);
  }

  // Calculate Coupon Discount (enforces live IST schedule & active flag)
  let discount = 0;
  let appliedCouponCode: string | undefined;

  if (couponCode && typeof couponCode === 'string' && couponCode.trim()) {
    const codeClean = couponCode.trim().toUpperCase();
    const rawCoupon = store.coupons.find((c) => c.code.toUpperCase() === codeClean);
    const coupon = rawCoupon ? normalizeCouponForRead(rawCoupon) : undefined;
    const validation = validateCouponForUse(coupon, subtotal, Date.now());
    if (!validation.valid) {
      throw new Error(validation.error || `Coupon ${codeClean} is not valid`);
    }
    discount = validation.discountAmount ?? 0;
    appliedCouponCode = validation.coupon?.code || codeClean;
  }

  const bs = getBusinessSettings();
  const summary = calculateOrderSummary(
    validatedItems.map((it) => ({
      price: it.unitPrice,
      quantity: it.quantity,
      gstRatePercent: it.product.gstRatePercent,
    })),
    discount,
    deliveryMethod,
    {
      lowRate: bs.defaultGstRateLow,
      highRate: bs.defaultGstRateHigh,
      threshold: bs.gstThreshold,
      pricesIncludeGst: Boolean(bs.pricesIncludeGst),
    }
  );

  return {
    subtotal: summary.subtotal,
    discount: summary.discount,
    couponApplied: appliedCouponCode,
    shippingFee: summary.shippingFee,
    taxes: summary.taxes,
    taxRateLabel: summary.taxRateLabel,
    taxRatePercent: summary.taxRatePercent,
    total: summary.total,
    validatedItems,
  };
}

function getProductGstRate(product: Product | undefined, unitPrice: number, bs: BusinessSettings): number {
  const custom = product?.gstRatePercent;
  if (custom !== undefined && custom !== null && Number.isFinite(Number(custom)) && Number(custom) >= 0) {
    return Math.round(Number(custom) * 100) / 100;
  }
  return unitPrice <= (bs.gstThreshold ?? 2500) ? (bs.defaultGstRateLow ?? 5) : (bs.defaultGstRateHigh ?? 18);
}

function mergeSellerWithBusinessSettings(orderSeller: SellerDetails | undefined, bs: BusinessSettings): SellerDetails {
  const live = sellerDetailsFromSettings(bs);
  if (!orderSeller) return live;
  return {
    ...orderSeller,
    tradeName: bs.storeName || orderSeller.tradeName,
    legalName: bs.legalName || orderSeller.legalName || bs.storeName,
    pdfLegalName: bs.legalName || orderSeller.pdfLegalName || bs.storeName,
    addressLine1: live.addressLine1,
    addressLine2: live.addressLine2,
    addressShort: live.addressShort,
    city: live.city,
    state: live.state,
    pincode: live.pincode,
    gstin: bs.gstin !== undefined ? bs.gstin : (orderSeller.gstin || ''),
    stateCode: bs.stateCode || orderSeller.stateCode || '24',
    stateName: bs.state || orderSeller.stateName || 'Gujarat',
    supportEmail: bs.email || orderSeller.supportEmail,
    supportPhone: bs.phone || orderSeller.supportPhone,
    returnAddressLine1: live.returnAddressLine1,
    returnAddressLine2: live.returnAddressLine2,
    signatureImage: bs.signatureImage || orderSeller.signatureImage,
    logoPath: bs.logoImage || orderSeller.logoPath,
  };
}

/**
 * Constructs an immutable, complete invoice object from an order
 */
function buildInvoiceFromOrder(order: Order): Invoice {
  // Ensure order has permanent sequential invoice number and generation timestamp
  if (!order.invoiceNumber) {
    order.invoiceNumber = allocateSequentialInvoiceNumber();
    order.invoiceGeneratedAt = order.createdAt || new Date().toISOString();
    saveStore(store);
  }

  const bs = getBusinessSettings();
  const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const seller = mergeSellerWithBusinessSettings(order.seller, bs);
  const sellerState = (seller.stateName || seller.state || 'Gujarat').trim().toLowerCase();
  const buyerState = (order.shippingAddress?.state || '').trim().toLowerCase();
  const isIntraState = Boolean(sellerState && buyerState && sellerState === buyerState);
  const transactionType: 'Intra-State' | 'Inter-State' = isIntraState ? 'Intra-State' : 'Inter-State';
  const placeOfSupply = (order.shippingAddress?.state || seller.stateName || seller.state || '').trim().toUpperCase();

  const taxInclusive =
    (order as any).taxInclusive ??
    (bs.pricesIncludeGst || Math.abs((order.total || 0) - ((order.subtotal || 0) - (order.discount || 0) + (order.shippingFee || 0))) <= 1);

  const taxRatePercentResolved =
    (order as any).taxRatePercent ??
    (Math.abs((order.taxes || 0) - gstIncluded(Math.max(0, (order.subtotal || 0) - (order.discount || 0)), 5)) <= 1 ? 5 : GST_HIGH_RATE);

  const rawItems = order.items || [];
  const orderSubtotal = order.subtotal || rawItems.reduce((acc, it) => acc + it.unitPrice * it.quantity, 0);
  const factor = orderSubtotal > 0 ? Math.max(0, orderSubtotal - (order.discount || 0)) / orderSubtotal : 1;
  const shippingFee = round2(order.shippingFee || 0);
  const orderTotal = round2(order.total || 0);
  const targetTaxes = round2(order.taxes || 0);

  const shipRate = shippingFee > 0 ? (bs.shippingGstRate || 0) : 0;
  const shipTaxable = shipRate > 0 ? round2((shippingFee * 100) / (100 + shipRate)) : shippingFee;
  const shipTax = round2(shippingFee - shipTaxable);
  const shipCgst = isIntraState ? round2(shipTax / 2) : 0;
  const shipSgst = isIntraState ? round2(shipTax - shipCgst) : 0;
  const shipIgst = isIntraState ? 0 : shipTax;

  const items: InvoiceItem[] = rawItems.map((it) => {
    const qty = Math.max(1, Number(it.quantity) || 1);
    const unitPrice = Number(it.unitPrice) || 0;
    const origUnit = it.product?.originalPrice && it.product.originalPrice > unitPrice ? it.product.originalPrice : unitPrice;
    const grossAmount = round2(origUnit * qty);
    const liveMatch = store.products.find((sp) => sp.id === it.product?.id);
    const hsnCode = (it.product?.hsnCode || liveMatch?.hsnCode || '').trim() || undefined;
    const itemRate = unitPrice > 0 ? getProductGstRate(liveMatch || it.product, unitPrice, bs) : taxRatePercentResolved;
    const discountPer = Math.max(0, origUnit - unitPrice);

    if (taxInclusive) {
      const linePayable = round2(unitPrice * qty * factor);
      const taxableAmount = round2((linePayable * 100) / (100 + itemRate));
      const lineTax = round2(linePayable - taxableAmount);
      const cgstAmount = isIntraState ? round2(lineTax / 2) : 0;
      const sgstAmount = isIntraState ? round2(lineTax - cgstAmount) : 0;
      const igstAmount = isIntraState ? 0 : lineTax;
      return {
        productName: it.product?.name || 'Tailored Garment',
        sku: it.product?.sku || 'SWL-CAT',
        hsnCode,
        size: it.size,
        color: it.color,
        quantity: qty,
        originalPrice: origUnit,
        unitPrice,
        discountPerItem: discountPer,
        grossAmount,
        discountAmount: round2(Math.max(0, grossAmount - linePayable)),
        otherCharges: 0,
        taxableAmount,
        taxRatePercent: itemRate,
        cgstAmount,
        sgstAmount,
        igstAmount,
        cessAmount: 0,
        lineTotal: linePayable,
        imageUrl: it.product?.images?.[0],
      };
    } else {
      const taxableAmount = round2(unitPrice * qty * factor);
      const lineTax = round2((taxableAmount * itemRate) / 100);
      const cgstAmount = isIntraState ? round2(lineTax / 2) : 0;
      const sgstAmount = isIntraState ? round2(lineTax - cgstAmount) : 0;
      const igstAmount = isIntraState ? 0 : lineTax;
      const lineTotal = round2(taxableAmount + lineTax);
      return {
        productName: it.product?.name || 'Tailored Garment',
        sku: it.product?.sku || 'SWL-CAT',
        hsnCode,
        size: it.size,
        color: it.color,
        quantity: qty,
        originalPrice: origUnit,
        unitPrice,
        discountPerItem: discountPer,
        grossAmount,
        discountAmount: round2(Math.max(0, grossAmount - taxableAmount)),
        otherCharges: 0,
        taxableAmount,
        taxRatePercent: itemRate,
        cgstAmount,
        sgstAmount,
        igstAmount,
        cessAmount: 0,
        lineTotal,
        imageUrl: it.product?.images?.[0],
      };
    }
  });

  // Reconcile any paisa rounding variance on the last line so sums equal order.total & order.taxes exactly
  if (items.length > 0) {
    const last = items[items.length - 1];
    if (!taxInclusive) {
      const targetTaxableSum = round2(Math.max(0, orderSubtotal - (order.discount || 0)));
      const currentTaxableSum = round2(items.reduce((a, it) => a + it.taxableAmount, 0));
      const taxableDiff = round2(targetTaxableSum - currentTaxableSum);
      if (taxableDiff !== 0) {
        last.taxableAmount = round2(last.taxableAmount + taxableDiff);
        last.discountAmount = round2(Math.max(0, last.grossAmount - last.taxableAmount));
      }
    }

    const currentTaxSum = round2(items.reduce((a, it) => a + it.cgstAmount + it.sgstAmount + it.igstAmount, 0) + shipTax);
    const taxDiff = round2(targetTaxes - currentTaxSum);
    if (taxDiff !== 0 && Math.abs(taxDiff) <= Math.max(1, targetTaxes)) {
      const lastTax = round2(last.cgstAmount + last.sgstAmount + last.igstAmount + taxDiff);
      if (lastTax >= 0) {
        if (isIntraState) {
          last.cgstAmount = round2(lastTax / 2);
          last.sgstAmount = round2(lastTax - last.cgstAmount);
          last.igstAmount = 0;
        } else {
          last.cgstAmount = 0;
          last.sgstAmount = 0;
          last.igstAmount = round2(lastTax);
        }
      }
    }

    const targetItemsTotal = round2(orderTotal - shippingFee);
    const recalculatedItemsTotal = round2(
      items.slice(0, -1).reduce((a, it) => {
        it.lineTotal = taxInclusive
          ? round2(it.lineTotal)
          : round2(it.taxableAmount + it.cgstAmount + it.sgstAmount + it.igstAmount + it.cessAmount);
        return a + it.lineTotal;
      }, 0)
    );
    last.lineTotal = round2(targetItemsTotal - recalculatedItemsTotal);
  }

  const productDiscountTotal = items.reduce(
    (acc, it) => acc + it.discountPerItem * it.quantity,
    0
  );

  const isPaid = order.paymentStatus === 'paid';
  const amountPaid = isPaid ? order.total : 0;
  const outstandingAmount = isPaid ? 0 : order.total;

  return {
    invoiceNumber: order.invoiceNumber,
    issueDate: order.invoiceGeneratedAt || order.createdAt || new Date().toISOString(),
    orderId: order.id,
    orderDate: order.createdAt,
    orderStatus: order.status,
    packetId: order.trackingNumber || 'Pending',
    transactionType,
    placeOfSupply,
    buyerGstin: order.buyerGstin,
    seller,
    courierName: order.courierName,
    trackingNumber: order.trackingNumber,
    serviceType: order.serviceType || (order.deliveryMethod === 'express' ? 'Express' : bs.defaultServiceType),
    packageWeightGrams: order.packageWeightGrams,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentReference: order.paymentMethod === 'razorpay' ? order.razorpayPaymentId : undefined,
    customer: {
      name: order.customer.name,
      email: order.customer.email,
      phone: order.customer.phone,
    },
    shippingAddress: order.shippingAddress,
    billingAddress: order.billingAddress || order.shippingAddress,
    items,
    shippingChargesRow: {
      grossAmount: shippingFee,
      discountAmount: 0,
      otherCharges: 0,
      taxableAmount: shipTaxable,
      cgstAmount: shipCgst,
      sgstAmount: shipSgst,
      igstAmount: shipIgst,
      cessAmount: 0,
      totalAmount: shippingFee,
    },
    subtotal: order.subtotal,
    productDiscountTotal,
    couponCode: order.couponApplied,
    couponDiscount: order.discount || 0,
    shippingFee: order.shippingFee || 0,
    taxRatePercent: taxRatePercentResolved,
    taxRateLabel:
      (order as any).taxRateLabel ??
      gstLabel([taxRatePercentResolved]),
    taxInclusive,
    taxes: order.taxes || 0,
    total: order.total,
    amountInWords: numberToIndianRupeesWords(orderTotal),
    amountPaid,
    outstandingAmount,
    currency: 'INR',
    currencySymbol: '₹',
  };
}

/**
 * Validates whether the incoming request is authorized to view or download
 * the given order's invoice.
 * Authorized if:
 * 1. Admin with valid Bearer token, OR
 * 2. Customer providing matching email or phone.
 */
function authorizeOrderAccess(req: express.Request, order: Order): boolean {
  // 1. Admin authorization
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ') && verifyAdminToken(authHeader.substring(7).trim())) {
    return true;
  }
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
  if (ticket && verifyAdminPrintTicket(ticket)) {
    return true;
  }

  // 2. Customer authorization
  const reqEmail = String(req.query.email || req.headers['x-customer-email'] || '').trim().toLowerCase();
  const reqContact = String(req.query.contact || '').trim().toLowerCase().replace(/[\s-]/g, '');

  if (reqEmail && order.customer.email.toLowerCase() === reqEmail) {
    return true;
  }

  if (reqContact) {
    const orderPhone = order.customer.phone.replace(/[\s-]/g, '');
    const orderEmail = order.customer.email.toLowerCase();
    if (orderPhone.includes(reqContact) || reqContact.includes(orderPhone) || orderEmail === reqContact) {
      return true;
    }
  }

  return false;
}

export async function createApp(): Promise<express.Express> {
  const app = express();
  app.use(
    express.json({
      limit: '8mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Request logger for API calls
  app.use((req, _res, next) => {
    if (req.path.startsWith('/api')) {
      const timestamp = new Date().toISOString();
      console.log(`[${timestamp}] ${req.method} ${req.path}`);
    }
    next();
  });

  // Never let a browser, the app or Vercel's CDN keep an old copy of API data.
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') return res.status(204).end();
    }
    next();
  });

  // Database mode: one request at a time per server instance, fresh data for every request,
  // and the response is only sent once the database write has finished.
  app.use(async (req, res, next) => {
    if (!dbEnabled() || !req.path.startsWith('/api') || req.path.startsWith('/api/images/')) return next();
    const release = await acquireLock();
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      release();
    };
    const timer = setTimeout(finish, 30000);
    res.on('finish', finish);
    res.on('close', finish);
    const originalEnd = res.end.bind(res) as (...a: any[]) => any;
    (res as any).end = (...args: any[]) => {
      flushWrites().finally(() => originalEnd(...args));
      return res;
    };
    try {
      await refreshStoreFromDb();
    } catch (err: any) {
      console.error('[db] load failed:', err?.message || err);
      (res as any).end = originalEnd;
      finish();
      return res.status(503).json({ error: 'Store database is not reachable right now. Please try again in a minute.' });
    }
    next();
  });

  // =========================================================================
  // PRODUCT PHOTOS (uploaded from the admin panel, kept in the database)
  // =========================================================================
  const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
  app.post('/api/admin/upload-image', requireAdmin, async (req, res) => {
    try {
      const match = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.dataUrl || ''));
      if (!match) return res.status(400).json({ error: 'Please choose a JPG, PNG or WEBP photo.' });
      const buf = Buffer.from(match[3], 'base64');
      if (buf.length > 3.5 * 1024 * 1024) return res.status(413).json({ error: 'Photo is too large (max 3.5 MB after compression).' });
      const id = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24);
      const ext = match[2] === 'jpeg' ? 'jpg' : match[2];
      if (dbEnabled()) {
        await saveImage(id, match[1], buf);
      } else {
        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
        fs.writeFileSync(path.join(UPLOAD_DIR, `${id}.${ext}`), buf);
      }
      res.json({ url: `/api/images/${id}.${ext}` });
    } catch (err: any) {
      console.error('[upload] failed:', err?.message || err);
      res.status(500).json({ error: 'Photo upload failed. Please try again.' });
    }
  });

  app.get('/api/images/:file', async (req, res) => {
    const m = /^([a-f0-9]{24})\.(jpg|png|webp)$/.exec(req.params.file || '');
    if (!m) return res.status(404).end();
    try {
      let img: { mime: string; data: Buffer } | null = null;
      if (dbEnabled()) {
        img = await readImage(m[1]);
      } else {
        const f = path.join(UPLOAD_DIR, `${m[1]}.${m[2]}`);
        if (fs.existsSync(f)) img = { mime: m[2] === 'jpg' ? 'image/jpeg' : `image/${m[2]}`, data: fs.readFileSync(f) };
      }
      if (!img) return res.status(404).end();
      res.setHeader('Content-Type', img.mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(img.data);
    } catch {
      res.status(500).end();
    }
  });

  // =========================================================================
  // STORE BUSINESS DETAILS & PRINT TICKET (Admin-only)
  // =========================================================================
  app.get('/api/admin/business-settings', requireAdmin, (_req, res) => {
    res.json(getBusinessSettings());
  });

  app.put('/api/admin/business-settings', requireAdmin, (req, res) => {
    try {
      const updated = sanitizeBusinessSettings(req.body, getBusinessSettings());
      store.businessSettings = updated;
      saveStore(store);
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to save business settings' });
    }
  });

  app.post('/api/admin/print-ticket', requireAdmin, (_req, res) => {
    res.json({ ticket: generateAdminPrintTicket('pdf'), expiresInSeconds: 90 });
  });

  // =========================================================================
  // ADMIN AUTHENTICATION
  // =========================================================================
  app.post('/api/admin/login', (req, res) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');

    // Rate-limit guard
    const rl = rlCheck(ip);
    if (!rl.ok) {
      res.setHeader('Retry-After', String(rl.retryAfter || 900));
      return res.status(429).json({
        error: `Too many failed login attempts. Please try again in ${Math.ceil((rl.retryAfter || 900) / 60)} minute(s).`,
      });
    }

    const { username, password } = req.body;

    if (IS_HOSTED && !ADMIN_PASSWORD_CONFIGURED) {
      return res.status(503).json({
        error: 'Admin password is not set yet. Add ADMIN_USERNAME and ADMIN_PASSWORD in Vercel → Settings → Environment Variables, then redeploy.',
      });
    }

    // ── PRIMARY: Username + Password (new flow from AdminLoginPage) ──────────
    if (username !== undefined) {
      const u = String(username || '').trim();
      const p = String(password || '').trim();

      if (!u || !p) {
        return res.status(400).json({ error: 'Username and password are required.' });
      }

      // Constant-time username comparison
      let userOk = false;
      try {
        const aBuf = Buffer.from(ADMIN_USERNAME_CFG);
        const bBuf = Buffer.from(u);
        userOk = aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
      } catch { userOk = false; }

      const passOk = verifyAdminPassword(p);

      if (!userOk || !passOk) {
        rlFail(ip);
        // Generic message — never reveal which field failed
        return res.status(401).json({ error: 'Invalid credentials. Check your username and password.' });
      }

      rlClear(ip);
      const token = generateAdminToken();
      return res.json({ success: true, token, role: 'admin', expiresIn: 86400, message: 'Authenticated' });
    }

    return res.status(400).json({ error: 'Username and password are required.' });
  });

  // Verify currently held token
  app.get('/api/admin/verify-session', (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ valid: false });
    }
    const token = authHeader.substring(7).trim();
    const isValid = verifyAdminToken(token);
    res.json({ valid: isValid });
  });

  // =========================================================================
  // 1. PRODUCTS API
  // =========================================================================
  app.get('/api/products', (req, res) => {
    let list = [...store.products];
    const { category, gender, occasion, sort, search, isBestSeller, isNewArrival } = req.query;

    if (category && category !== 'all') {
      list = list.filter((p) => productMatchesCategory(p, String(category)));
    }
    if (gender && gender !== 'all') {
      list = list.filter((p) => p.gender === gender || p.gender === 'unisex');
    }
    if (occasion && occasion !== 'all') {
      list = list.filter((p) => p.occasion === occasion);
    }
    if (isBestSeller === 'true') {
      list = list.filter((p) => p.isBestSeller);
    }
    if (isNewArrival === 'true') {
      list = list.filter((p) => p.isNewArrival);
    }
    if (search && typeof search === 'string' && search.trim()) {
      list = list.filter((p) => productMatchesSearchQuery(p, search));
    }

    if (sort === 'price_asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sort === 'price_desc') {
      list.sort((a, b) => b.price - a.price);
    } else if (sort === 'rating') {
      list.sort((a, b) => b.rating - a.rating);
    } else if (sort === 'newest') {
      list.sort((a, b) => (b.isNewArrival ? 1 : 0) - (a.isNewArrival ? 1 : 0));
    }

    res.json(list.map(sanitizePublicProduct));
  });

  app.get('/api/products/:id', (req, res) => {
    const product = store.products.find(
      (p) => p.id === req.params.id || p.slug === req.params.id || normalizeSku(p.sku) === normalizeSku(req.params.id)
    );
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(sanitizePublicProduct(product));
  });

  // Admin-protected: Full products list INCLUDING private supplier linkage & supplier original codes.
  // Never exposed on public /api/products.
  app.get('/api/admin/products', requireAdmin, (_req, res) => {
    ensureInventoryCollections(store);
    const supplierById = new Map((store.suppliers || []).map((s) => [s.id, s]));
    const latestBatchByProduct = new Map<string, PurchaseBatch>();
    for (const b of store.purchaseBatches || []) {
      const existing = latestBatchByProduct.get(b.productId);
      if (!existing || b.purchaseDate > existing.purchaseDate || (b.purchaseDate === existing.purchaseDate && b.createdAt > existing.createdAt)) {
        latestBatchByProduct.set(b.productId, b);
      }
    }
    const adminList = store.products.map((p) => {
      const latestBatch = latestBatchByProduct.get(p.id);
      const linkedSup = p.supplierId ? supplierById.get(p.supplierId) : undefined;
      return {
        ...p,
        supplierId: p.supplierId || latestBatch?.supplierId || undefined,
        supplierName: p.supplierName || linkedSup?.name || latestBatch?.supplierName || undefined,
        supplierProductCode: p.supplierProductCode || latestBatch?.supplierProductCode || undefined,
        skuGenerationMode: p.skuGenerationMode || undefined,
        totalStock: totalProductStock(p),
      };
    });
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.json(adminList);
  });

  // Admin-protected: Create Product
  app.post('/api/products', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const { name, category, price, sizes } = req.body;
    if (!name || !price || !category) {
      return res.status(400).json({ error: 'Product name, category, and price are required' });
    }
    if (!isValidCategoryKey(category)) {
      return res.status(400).json({ error: `Invalid category "${category}"` });
    }

    const genderVal = (req.body.gender === 'men' || req.body.gender === 'unisex' ? req.body.gender : 'women') as Product['gender'];
    const rawSkuMode = String(req.body.skuGenerationMode || req.body.skuMode || '').trim().toLowerCase();
    const requestedSku = normalizeSku(req.body.sku);
    const skuGenerationMode: 'auto' | 'manual' =
      rawSkuMode === 'manual' ? 'manual' : rawSkuMode === 'auto' ? 'auto' : requestedSku ? 'manual' : 'auto';

    if (skuGenerationMode === 'manual' && !requestedSku) {
      return res.status(400).json({ error: 'Manual SKU is required when SKU Generation Method is set to Manual.' });
    }

    // In auto mode, always generate a transaction-safe structured SKU server-side (SL-[GENDER]-[CATEGORY]-[SEQUENCE])
    const finalSku =
      skuGenerationMode === 'auto'
        ? generateStructuredSku(store.products, genderVal, category, store.purchaseBatches)
        : requestedSku;

    const duplicate = findDuplicateSkuProduct(store.products, finalSku);
    if (duplicate) {
      return res.status(409).json({
        error: `Product code "${finalSku}" is already assigned to "${duplicate.name}". Product codes must be unique.`,
      });
    }
    const requestedBarcode = normalizeSku(req.body.barcode || finalSku);
    if (requestedBarcode !== finalSku) {
      const dupBar = findDuplicateSkuProduct(store.products, requestedBarcode);
      if (dupBar) {
        return res.status(409).json({
          error: `Barcode "${requestedBarcode}" is already used by "${dupBar.name}".`,
        });
      }
    }

    // Admin-private supplier linkage (kept separate from internal SKU, stripped from public /api/products)
    const cleanSupplierId = req.body.supplierId ? String(req.body.supplierId).trim() : '';
    const linkedSupplier = cleanSupplierId ? store.suppliers!.find((s) => s.id === cleanSupplierId) : undefined;
    const cleanSupplierName = String(req.body.supplierName || linkedSupplier?.name || '').trim() || undefined;
    const cleanSupplierCode = normalizeSupplierProductCode(req.body.supplierProductCode) || undefined;

    const priceNum = Number(price);
    const origPriceNum = Number(req.body.originalPrice) || priceNum;
    const hsnClean = req.body.hsnCode !== undefined ? String(req.body.hsnCode).trim() : '';
    if (hsnClean && !/^\d{4,8}$/.test(hsnClean)) {
      return res.status(400).json({ error: 'HSN Code must be 4 to 8 digits (or leave blank).' });
    }
    const gstRateRaw = req.body.gstRatePercent;
    const gstRateVal =
      gstRateRaw !== undefined && gstRateRaw !== null && gstRateRaw !== '' && Number.isFinite(Number(gstRateRaw))
        ? Math.max(0, Math.min(40, Math.round(Number(gstRateRaw) * 100) / 100))
        : undefined;

    let newId = `prod-${Date.now()}`;
    while (store.products.some((p) => p.id === newId)) {
      newId = `prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    }

    const baseSizes = Array.isArray(sizes) && sizes.length > 0 ? sizes : [
      { size: 'S', stock: 10 },
      { size: 'M', stock: 15 },
      { size: 'L', stock: 10 },
    ];
    const safeSizes = ensureVariantIds(newId, baseSizes);

    const publicBase = sanitizePublicProduct({
      ...req.body,
      id: newId,
      slug: req.body.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      category,
      categories: normalizeProductCategories(category, req.body.categories),
      gender: genderVal,
      sku: finalSku,
      barcode: requestedBarcode || finalSku,
      hsnCode: hsnClean || undefined,
      gstRatePercent: gstRateVal,
      hsnDescription: req.body.hsnDescription ? String(req.body.hsnDescription).trim() : undefined,
      hsnSource: req.body.hsnSource ? String(req.body.hsnSource).trim() : undefined,
      hsnVerifiedAt: req.body.hsnVerifiedAt ? String(req.body.hsnVerifiedAt).trim() : undefined,
      hsnAutoFilled: req.body.hsnAutoFilled === true,
      price: priceNum,
      originalPrice: origPriceNum,
      discountPercent: origPriceNum > priceNum ? Math.round(((origPriceNum - priceNum) / origPriceNum) * 100) : 0,
      sizes: safeSizes,
      colors: req.body.colors || [{ name: 'Atelier Classic', hex: '#D7CCBC', inStock: true }],
      rating: req.body.rating || 5.0,
      reviewCount: req.body.reviewCount || 0,
      reviews: req.body.reviews || [],
      material: req.body.material || 'Natural Fiber',
    });

    // Explicitly re-attach validated admin-private supplier & SKU mode metadata after sanitizing unknown keys.
    // Public GET /api/products always strips these via sanitizePublicProduct().
    const newProduct: Product = {
      ...publicBase,
      skuGenerationMode,
      supplierId: cleanSupplierId || undefined,
      supplierName: cleanSupplierName,
      supplierProductCode: cleanSupplierCode,
    };

    store.products.unshift(newProduct);
    saveStore(store);
    res.status(201).json(newProduct);
  });

  // Admin-protected: Read-only HSN Code suggestion (NEVER modifies DB or GST rate)
  app.post('/api/admin/hsn/suggest', requireAdmin, (req, res) => {
    const body = req.body || {};
    const suggestion = suggestHsnCode({
      name: body.name,
      category: body.category,
      categories: Array.isArray(body.categories) ? body.categories : undefined,
      gender: body.gender,
      fabricComposition: body.fabricComposition,
      material: body.material,
      shortSummary: body.shortSummary,
      description: body.description,
    });
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.json(suggestion);
  });

  // Admin-protected: Update Product
  app.put('/api/products/:id', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const index = store.products.findIndex((p) => p.id === req.params.id);
    if (index === -1) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const existing = store.products[index];
    if (req.body.category !== undefined && !isValidCategoryKey(req.body.category)) {
      return res.status(400).json({ error: `Invalid category "${req.body.category}"` });
    }
    const nextSku = req.body.sku !== undefined ? normalizeSku(req.body.sku) : normalizeSku(existing.sku);
    if (!nextSku) {
      return res.status(400).json({ error: 'Product code (SKU) cannot be empty' });
    }
    const dup = findDuplicateSkuProduct(store.products, nextSku, existing.id);
    if (dup) {
      return res.status(409).json({
        error: `Product code "${nextSku}" is already assigned to "${dup.name}".`,
      });
    }

    const nextBarcode =
      req.body.barcode !== undefined ? normalizeSku(req.body.barcode) || nextSku : existing.barcode || nextSku;
    if (nextBarcode !== nextSku) {
      const dupBar = findDuplicateSkuProduct(store.products, nextBarcode, existing.id);
      if (dupBar) {
        return res.status(409).json({
          error: `Barcode "${nextBarcode}" is already used by "${dupBar.name}".`,
        });
      }
    }

    // Preserve existing admin-private supplier metadata unless explicitly updated
    const nextSupplierId =
      req.body.supplierId !== undefined
        ? String(req.body.supplierId || '').trim() || undefined
        : existing.supplierId;
    const linkedSup = nextSupplierId ? store.suppliers!.find((s) => s.id === nextSupplierId) : undefined;
    const nextSupplierName =
      req.body.supplierName !== undefined
        ? String(req.body.supplierName || '').trim() || linkedSup?.name || undefined
        : existing.supplierName || linkedSup?.name || undefined;
    const nextSupplierProductCode =
      req.body.supplierProductCode !== undefined
        ? normalizeSupplierProductCode(req.body.supplierProductCode) || undefined
        : existing.supplierProductCode;
    const nextSkuGenerationMode: 'auto' | 'manual' | undefined =
      req.body.skuGenerationMode === 'auto' || req.body.skuGenerationMode === 'manual'
        ? req.body.skuGenerationMode
        : existing.skuGenerationMode;

    const nextGstRate =
      req.body.gstRatePercent !== undefined
        ? req.body.gstRatePercent === '' || req.body.gstRatePercent === null
          ? undefined
          : Number.isFinite(Number(req.body.gstRatePercent))
          ? Math.max(0, Math.min(40, Math.round(Number(req.body.gstRatePercent) * 100) / 100))
          : existing.gstRatePercent
        : existing.gstRatePercent;

    const nextPrimaryCat = (req.body.category !== undefined ? req.body.category : existing.category) as Product['category'];
    if (req.body.hsnCode !== undefined) {
      const incomingHsn = String(req.body.hsnCode).trim();
      if (incomingHsn && !/^\d{4,8}$/.test(incomingHsn)) {
        return res.status(400).json({ error: 'HSN Code must be 4 to 8 digits (or leave blank).' });
      }
    }
    const nextCategories = normalizeProductCategories(
      nextPrimaryCat,
      req.body.categories !== undefined ? req.body.categories : existing.categories
    );

    const nextSizesRaw = Array.isArray(req.body.sizes) ? req.body.sizes : existing.sizes;
    const nextSizes = ensureVariantIds(existing.id, nextSizesRaw);

    const publicUpdated = sanitizePublicProduct({
      ...existing,
      ...req.body,
      category: nextPrimaryCat,
      categories: nextCategories,
      sizes: nextSizes,
      hsnCode: req.body.hsnCode !== undefined ? String(req.body.hsnCode).trim() || undefined : existing.hsnCode,
      gstRatePercent: nextGstRate,
      hsnDescription: req.body.hsnDescription !== undefined ? String(req.body.hsnDescription).trim() || undefined : existing.hsnDescription,
      hsnSource: req.body.hsnSource !== undefined ? String(req.body.hsnSource).trim() || undefined : existing.hsnSource,
      hsnVerifiedAt: req.body.hsnVerifiedAt !== undefined ? String(req.body.hsnVerifiedAt).trim() || undefined : existing.hsnVerifiedAt,
      hsnAutoFilled: req.body.hsnAutoFilled !== undefined ? Boolean(req.body.hsnAutoFilled) : existing.hsnAutoFilled,
      sku: nextSku,
      barcode: nextBarcode,
      id: existing.id, // Immutable ID
    });

    const updated: Product = {
      ...publicUpdated,
      skuGenerationMode: nextSkuGenerationMode,
      supplierId: nextSupplierId,
      supplierName: nextSupplierName,
      supplierProductCode: nextSupplierProductCode,
    };

    if (updated.originalPrice && updated.price && updated.originalPrice > updated.price) {
      updated.discountPercent = Math.round(((updated.originalPrice - updated.price) / updated.originalPrice) * 100);
    }

    store.products[index] = updated;
    saveStore(store);
    res.json(store.products[index]);
  });

  // Admin-protected: Bulk Change Category for Selected Products
  app.patch('/api/admin/products/bulk-category', requireAdmin, (req, res) => {
    const { ids, category, mode } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Select at least one product to update' });
    }
    if (!isValidCategoryKey(category)) {
      return res.status(400).json({ error: `Invalid category "${category}"` });
    }
    const idSet = new Set(ids.map((x: unknown) => String(x)));
    let updatedCount = 0;
    store.products = store.products.map((p) => {
      if (!idSet.has(p.id)) return p;
      updatedCount++;
      if (mode === 'add') {
        const merged = normalizeProductCategories(p.category, [...(p.categories || []), category]);
        return { ...p, categories: merged };
      }
      const nextCats = normalizeProductCategories(category, p.categories);
      return { ...p, category, categories: nextCats };
    });
    saveStore(store);
    res.json({ success: true, updatedCount, category });
  });

  // Admin-protected: Re-categorise Products Preview (read-only proposal from live DB products)
  app.get('/api/admin/recategorise/preview', requireAdmin, (_req, res) => {
    const preview = buildRecategorisePreview(store.products);
    const log = Array.isArray(store.recategoriseLog) ? store.recategoriseLog : [];
    res.json({
      ...preview,
      log,
      lastApplicableUndo: log.find((e) => !e.undoneAt) || null,
    });
  });

  // Admin-protected: Apply Approved Re-categorisation (atomic + backed up in recategoriseLog)
  app.post('/api/admin/recategorise/apply', requireAdmin, async (req, res) => {
    const { changes } = req.body || {};
    if (!Array.isArray(changes) || changes.length === 0) {
      return res.status(400).json({ error: 'Select at least one product change to apply.' });
    }

    // Phase 1: Validate every row before touching store (all-or-nothing)
    const validated: {
      index: number;
      product: Product;
      newCategory: Product['category'];
      newGender: Product['gender'];
    }[] = [];
    const seenIds = new Set<string>();

    for (const row of changes) {
      const productId = String(row?.productId || '').trim();
      const targetCategory = row?.category;
      if (!productId || !isValidCategoryKey(targetCategory)) {
        return res.status(400).json({ error: `Invalid category change payload for product "${productId || 'unknown'}".` });
      }
      if (seenIds.has(productId)) {
        return res.status(400).json({ error: `Duplicate productId "${productId}" in apply request.` });
      }
      seenIds.add(productId);

      const idx = store.products.findIndex((p) => p.id === productId);
      if (idx === -1) {
        return res.status(404).json({ error: `Product "${productId}" not found; no changes were applied.` });
      }
      const prod = store.products[idx];
      if (prod.gender === 'men') {
        return res.status(400).json({
          error: `Product "${prod.name}" has gender 'men' and cannot be modified by Women's re-categorisation.`,
        });
      }

      const nextGender: Product['gender'] =
        targetCategory === 'saree' || targetCategory === 'choli' || targetCategory === 'western'
          ? 'women'
          : prod.gender;

      if (prod.category !== targetCategory || prod.gender !== nextGender) {
        validated.push({ index: idx, product: prod, newCategory: targetCategory, newGender: nextGender });
      }
    }

    if (validated.length === 0) {
      return res.status(400).json({ error: 'No effective category or gender changes to apply.' });
    }

    // Phase 2: Save admin-only backup log & apply atomically
    const adminActor = (process.env.ADMIN_USERNAME || 'admin').trim() || 'admin';
    const backupEntry: RecategoriseLogEntry = {
      id: `RECAT-${Date.now()}`,
      appliedAt: new Date().toISOString(),
      appliedBy: adminActor,
      changes: validated.map((v) => ({
        productId: v.product.id,
        sku: v.product.sku,
        productName: v.product.name,
        previousCategory: v.product.category,
        previousGender: v.product.gender,
        newCategory: v.newCategory,
        newGender: v.newGender,
      })),
    };

    const nextProducts = [...store.products];
    for (const v of validated) {
      nextProducts[v.index] = {
        ...nextProducts[v.index],
        category: v.newCategory,
        gender: v.newGender,
      };
    }

    store.products = nextProducts;
    if (!Array.isArray(store.recategoriseLog)) store.recategoriseLog = [];
    store.recategoriseLog.unshift(backupEntry);
    saveStore(store);
    await flushWrites();

    res.json({
      success: true,
      appliedCount: validated.length,
      entry: backupEntry,
    });
  });

  // Admin-protected: Undo Last Re-categorisation (exact rollback of previous category & gender)
  app.post('/api/admin/recategorise/undo', requireAdmin, async (_req, res) => {
    const log = Array.isArray(store.recategoriseLog) ? store.recategoriseLog : [];
    const targetEntry = log.find((e) => !e.undoneAt);
    if (!targetEntry) {
      return res.status(400).json({ error: 'No applied re-categorisation available to undo.' });
    }

    const nextProducts = [...store.products];
    let restoredCount = 0;
    for (const rec of targetEntry.changes) {
      const idx = nextProducts.findIndex((p) => p.id === rec.productId);
      if (idx !== -1) {
        nextProducts[idx] = {
          ...nextProducts[idx],
          category: rec.previousCategory,
          gender: rec.previousGender,
        };
        restoredCount++;
      }
    }

    targetEntry.undoneAt = new Date().toISOString();
    targetEntry.undoneBy = (process.env.ADMIN_USERNAME || 'admin').trim() || 'admin';
    store.products = nextProducts;
    saveStore(store);
    await flushWrites();

    res.json({
      success: true,
      restoredCount,
      entry: targetEntry,
    });
  });

  // Admin-protected: Delete Product
  app.delete('/api/products/:id', requireAdmin, (req, res) => {
    const index = store.products.findIndex((p) => p.id === req.params.id);
    if (index === -1) {
      return res.status(404).json({ error: 'Product not found' });
    }
    store.products.splice(index, 1);
    saveStore(store);
    res.json({ success: true, message: 'Garment successfully removed from store catalog' });
  });

  // Customer Product Reviews
  app.post('/api/products/:id/reviews', (req, res) => {
    const product = store.products.find((p) => p.id === req.params.id || p.slug === req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const { author, city, rating, title, comment, sizePurchased, colorPurchased } = req.body;
    if (!author || !rating || !comment) {
      return res.status(400).json({ error: 'Author, rating, and review comment are required' });
    }

    const numRating = Math.min(5, Math.max(1, Number(rating)));
    const newReview = {
      id: `rev-${Date.now()}`,
      author: String(author).trim().slice(0, 80),
      city: String(city || 'India').trim().slice(0, 50),
      rating: numRating,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      title: String(title || 'Verified Purchase Feedback').trim().slice(0, 100),
      comment: String(comment).trim().slice(0, 1000),
      verifiedPurchase: true,
      sizePurchased: sizePurchased ? String(sizePurchased).slice(0, 20) : undefined,
      colorPurchased: colorPurchased ? String(colorPurchased).slice(0, 40) : undefined,
    };

    product.reviews.unshift(newReview);
    syncReviewStats(product);
    const avg = product.reviews.reduce((acc, r) => acc + r.rating, 0) / product.reviews.length;
    product.rating = Number(avg.toFixed(1));

    saveStore(store);
    res.status(201).json(newReview);
  });

  // =========================================================================
  // 2.5 DYNAMIC SALE ADVERTISEMENT MANAGEMENT SYSTEM (DB-BACKED + IST SCHEDULED)
  // =========================================================================
  app.get('/api/sale-ads', (_req, res) => {
    const nowMs = Date.now();
    const list = Array.isArray(store.saleAds) ? store.saleAds : [];
    const activeOnly = list
      .filter((ad) => ad && getSaleAdStatus(ad, nowMs) === 'Active')
      .map((ad) => withSaleAdStatus(ad, nowMs))
      .sort((a, b) => {
        const pDiff = (Number(b.priority) || 0) - (Number(a.priority) || 0);
        if (pDiff !== 0) return pDiff;
        return (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0);
      });
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json(activeOnly);
  });

  app.get('/api/admin/sale-ads', requireAdmin, (_req, res) => {
    const nowMs = Date.now();
    const list = Array.isArray(store.saleAds) ? store.saleAds : [];
    const withStatus = list
      .map((ad) => withSaleAdStatus(ad, nowMs))
      .sort((a, b) => {
        if (a.position !== b.position) return a.position.localeCompare(b.position);
        return (Number(b.priority) || 0) - (Number(a.priority) || 0);
      });
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.json(withStatus);
  });

  app.post('/api/admin/sale-ads', requireAdmin, (req, res) => {
    const check = validateSaleAdPayload(req.body);
    if (!check.valid || !check.normalized) {
      return res.status(400).json({ error: check.error || 'Invalid advertisement data.' });
    }
    if (!Array.isArray(store.saleAds)) store.saleAds = [];
    const nowIso = new Date().toISOString();
    const newAd: SaleAdvertisement = {
      id: `ad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...check.normalized,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.saleAds.unshift(newAd);
    store.saleAdsSeeded = true;
    saveStore(store);
    res.status(201).json(withSaleAdStatus(newAd));
  });

  app.put('/api/admin/sale-ads/:id', requireAdmin, (req, res) => {
    if (!Array.isArray(store.saleAds)) store.saleAds = [];
    const idx = store.saleAds.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Sale advertisement not found.' });
    }
    const check = validateSaleAdPayload(req.body);
    if (!check.valid || !check.normalized) {
      return res.status(400).json({ error: check.error || 'Invalid advertisement data.' });
    }
    const existing = store.saleAds[idx];
    const updated: SaleAdvertisement = {
      ...existing,
      ...check.normalized,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    store.saleAds[idx] = updated;
    store.saleAdsSeeded = true;
    saveStore(store);
    res.json(withSaleAdStatus(updated));
  });

  app.patch('/api/admin/sale-ads/:id/toggle', requireAdmin, (req, res) => {
    if (!Array.isArray(store.saleAds)) store.saleAds = [];
    const idx = store.saleAds.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Sale advertisement not found.' });
    }
    const existing = store.saleAds[idx];
    const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : !existing.active;
    const updated: SaleAdvertisement = {
      ...existing,
      active: nextActive,
      updatedAt: new Date().toISOString(),
    };
    store.saleAds[idx] = updated;
    store.saleAdsSeeded = true;
    saveStore(store);
    res.json(withSaleAdStatus(updated));
  });

  app.delete('/api/admin/sale-ads/:id', requireAdmin, (req, res) => {
    if (!Array.isArray(store.saleAds)) store.saleAds = [];
    const idx = store.saleAds.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Sale advertisement not found.' });
    }
    const [removed] = store.saleAds.splice(idx, 1);
    store.saleAdsSeeded = true;
    saveStore(store);
    res.json({ deleted: true, id: removed.id });
  });

  // =========================================================================
  // 2. COUPONS API (IST Asia/Kolkata Scheduling)
  // =========================================================================
  function getNormalizedCouponForRead(raw: Coupon, nowMs = Date.now()): Coupon {
    const startDate = toISTIsoString(raw.startDate) || LEGACY_DEFAULT_START_DATE;
    const expiryDate = toISTIsoString(raw.expiryDate) || LEGACY_DEFAULT_EXPIRY_DATE;
    return withCouponStatus(
      {
        ...raw,
        code: String(raw.code || '').trim().toUpperCase(),
        discountType: raw.discountType === 'fixed' ? 'fixed' : 'percentage',
        discountValue: Number(raw.discountValue) || 0,
        minOrderValue: Number(raw.minOrderValue) || 0,
        description: raw.description || '',
        active: typeof raw.active === 'boolean' ? raw.active : true,
        startDate,
        expiryDate,
      },
      nowMs
    );
  }

  app.get('/api/coupons', (_req, res) => {
    const nowMs = Date.now();
    res.json(store.coupons.map((c) => getNormalizedCouponForRead(c, nowMs)));
  });

  app.post('/api/coupons/validate', (req, res) => {
    const { code, subtotal } = req.body;
    if (!code || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ valid: false, error: 'Please enter a coupon code' });
    }

    const nowMs = Date.now();
    const numericSubtotal = Number(subtotal) || 0;
    const normalizedCode = code.trim().toUpperCase();
    const rawCoupon = store.coupons.find((c) => c.code.toUpperCase() === normalizedCode);

    if (!rawCoupon) {
      return res.status(404).json({ valid: false, error: 'Invalid coupon code' });
    }

    const coupon = getNormalizedCouponForRead(rawCoupon, nowMs);
    const result = validateCouponForUse(coupon, numericSubtotal, nowMs);
    if (!result.valid) {
      return res.status(400).json({
        valid: false,
        status: result.status,
        error: result.error,
      });
    }

    res.json({
      valid: true,
      status: result.status,
      coupon: result.coupon,
      discountAmount: result.discountAmount,
    });
  });

  // Admin-protected: Create Coupon (mandatory IST Start & Expiry dates)
  app.post('/api/coupons', requireAdmin, (req, res) => {
    const {
      code,
      discountType,
      discountValue,
      minOrderValue,
      description,
      startDate,
      expiryDate,
    } = req.body;

    if (!code || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Coupon code is required.' });
    }

    const cleanCode = code.trim().toUpperCase();
    if (store.coupons.some((c) => c.code.toUpperCase() === cleanCode)) {
      return res.status(409).json({ error: `Coupon code ${cleanCode} already exists.` });
    }

    const resolvedType: 'percentage' | 'fixed' = discountType === 'fixed' ? 'fixed' : 'percentage';
    if (discountType !== 'percentage' && discountType !== 'fixed') {
      return res.status(400).json({ error: 'Discount type must be either percentage or fixed.' });
    }

    const numericDiscount = Number(discountValue);
    if (!Number.isFinite(numericDiscount) || numericDiscount <= 0) {
      return res.status(400).json({ error: 'Discount value must be greater than 0.' });
    }
    if (resolvedType === 'percentage' && numericDiscount > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    }

    if (minOrderValue === undefined || minOrderValue === null || String(minOrderValue).trim() === '') {
      return res.status(400).json({ error: 'Minimum order value is required.' });
    }
    const numericMinOrder = Number(minOrderValue);
    if (!Number.isFinite(numericMinOrder) || numericMinOrder < 0) {
      return res.status(400).json({ error: 'Minimum order value must be 0 or greater.' });
    }

    const scheduleCheck = validateCouponSchedule(startDate, expiryDate);
    if (!scheduleCheck.valid || !scheduleCheck.startIso || !scheduleCheck.expiryIso) {
      return res.status(400).json({ error: scheduleCheck.error || 'Invalid coupon dates.' });
    }

    const nowMs = Date.now();
    const nowIso = toISTIsoString(new Date(nowMs)) || new Date(nowMs).toISOString();
    const newCoupon: Coupon = withCouponStatus(
      {
        code: cleanCode,
        discountType: resolvedType,
        discountValue: numericDiscount,
        minOrderValue: numericMinOrder,
        description:
          typeof description === 'string' && description.trim()
            ? description.trim()
            : `${numericDiscount}${resolvedType === 'percentage' ? '%' : '₹'} off on orders above ₹${numericMinOrder.toLocaleString('en-IN')}`,
        active: true,
        startDate: scheduleCheck.startIso,
        expiryDate: scheduleCheck.expiryIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      nowMs
    );

    store.coupons.push(newCoupon);
    saveStore(store);
    res.status(201).json(newCoupon);
  });

  // Admin-protected: Enable / Disable Coupon
  app.patch('/api/coupons/:code/status', requireAdmin, (req, res) => {
    const cleanCode = req.params.code.trim().toUpperCase();
    const coupon = store.coupons.find((c) => c.code.toUpperCase() === cleanCode);
    if (!coupon) {
      return res.status(404).json({ error: 'Coupon not found' });
    }
    if (typeof req.body.active !== 'boolean') {
      return res.status(400).json({ error: 'active boolean field is required' });
    }

    const nowMs = Date.now();
    coupon.active = req.body.active;
    coupon.startDate = toISTIsoString(coupon.startDate) || LEGACY_DEFAULT_START_DATE;
    coupon.expiryDate = toISTIsoString(coupon.expiryDate) || LEGACY_DEFAULT_EXPIRY_DATE;
    coupon.updatedAt = toISTIsoString(new Date(nowMs)) || new Date(nowMs).toISOString();
    coupon.status = getCouponStatus(coupon, nowMs);
    saveStore(store);
    res.json(getNormalizedCouponForRead(coupon, nowMs));
  });

  // Admin-protected: Delete Coupon
  app.delete('/api/coupons/:code', requireAdmin, (req, res) => {
    const cleanCode = req.params.code.trim().toUpperCase();
    const idx = store.coupons.findIndex((c) => c.code.toUpperCase() === cleanCode);
    if (idx !== -1) {
      store.coupons.splice(idx, 1);
      saveStore(store);
    }
    res.json({ success: true, message: `Coupon ${cleanCode} deleted` });
  });

  // =========================================================================
  // 3. SECURE RAZORPAY PAYMENT GATEWAY & ADMIN CONFIGURATION
  // =========================================================================

  function getRazorpayCredentials() {
    const cfg = store.razorpayConfig;
    const envKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
    const envKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    const envWebhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
    const envMode = (process.env.RAZORPAY_MODE || '').trim() as 'test' | 'live' | '';

    // Prioritize environment variables from Vercel / .env, fallback to saved dashboard config
    const keyId = envKeyId || cfg?.keyId || '';
    const keySecret = envKeySecret || cfg?.keySecret || '';
    const webhookSecret = envWebhookSecret || cfg?.webhookSecret || '';
    const mode: 'test' | 'live' = envMode || cfg?.mode || (keyId.startsWith('rzp_live_') ? 'live' : 'test');
    const enabled = cfg ? cfg.enabled : true;

    // Detect if official Razorpay API credentials are configured
    const isRealCredentials = Boolean(
      keyId &&
      keySecret &&
      (keyId.startsWith('rzp_test_') || keyId.startsWith('rzp_live_')) &&
      keyId !== 'rzp_test_StitchwellLane' &&
      !keySecret.startsWith('secret_test_mock') &&
      keySecret.length >= 10
    );

    return {
      keyId,
      keySecret,
      webhookSecret,
      mode,
      enabled,
      isRealCredentials,
    };
  }

  // 3.1 Customer: Initialize Razorpay Order
  app.post('/api/razorpay/create-order', async (req, res) => {
    try {
      const { keyId, keySecret, mode, enabled, isRealCredentials } = getRazorpayCredentials();

      if (!enabled) {
        return res.status(503).json({
          error: 'Razorpay online checkout is temporarily disabled by the store administrator. Please select Cash on Delivery or contact concierge.',
        });
      }

      if (!isRealCredentials) {
        return res.status(400).json({
          error: 'Razorpay Test API credentials (Key ID & Key Secret) are not configured. To process genuine transactions that appear in your Razorpay Dashboard, please enter your Razorpay Key ID and Key Secret in Admin > Razorpay Settings or Vercel Environment Variables.',
          code: 'RAZORPAY_NOT_CONFIGURED',
        });
      }

      const { items, couponCode, deliveryMethod, amount: clientAmount, receipt, notes } = req.body;

      let verifiedTotal = 0;

      // If cart items are provided, calculate trusted server-side total
      if (Array.isArray(items) && items.length > 0) {
        const calculation = calculateOrderTotals(items, couponCode, deliveryMethod);
        verifiedTotal = calculation.total;
      } else if (clientAmount && Number(clientAmount) > 0) {
        // Fallback for single-item payments
        verifiedTotal = Number(clientAmount);
      } else {
        return res.status(400).json({ error: 'Valid items array or order amount is required' });
      }

      const amountInPaise = Math.round(verifiedTotal * 100);
      const receiptId = receipt || `rcpt_${Date.now()}`;
      let razorpayOrderId: string | null = null;

      // Create official order via Razorpay API (POST https://api.razorpay.com/v1/orders)
      try {
        const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify({
            amount: amountInPaise,
            currency: 'INR',
            receipt: receiptId,
            notes: {
              brand: 'StitchwellLane',
              customer_name: notes?.customer_name || 'Guest',
              customer_email: notes?.customer_email || '',
            },
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (rzpRes.ok) {
          const rzpData = await rzpRes.json();
          if (rzpData && rzpData.id) {
            razorpayOrderId = rzpData.id;
          } else {
            return res.status(502).json({ error: 'Razorpay API returned an invalid order payload.' });
          }
        } else {
          const errData = await rzpRes.json().catch(() => ({}));
          console.error('[RAZORPAY API ORDER CREATION FAILED]', rzpRes.status, errData);
          const errDesc = errData?.error?.description || `Razorpay API error (${rzpRes.status})`;
          return res.status(400).json({
            error: `Razorpay Order Creation Failed: ${errDesc}. Please check your Key ID and Key Secret in Admin > Razorpay Settings or Vercel Environment Variables.`,
            code: errData?.error?.code || 'RAZORPAY_API_ERROR',
            details: errData,
          });
        }
      } catch (err: any) {
        console.error('[RAZORPAY API FETCH ERROR]', err?.message);
        return res.status(502).json({
          error: 'Unable to connect to Razorpay payment gateway servers. Please check your internet connection or try again.',
        });
      }

      if (!razorpayOrderId) {
        return res.status(500).json({ error: 'Failed to receive official Razorpay order ID.' });
      }

      // Register session in memory and persist in store for serverless survivability
      const session: PaymentSession = {
        id: razorpayOrderId,
        amount: amountInPaise,
        currency: 'INR',
        status: 'created',
        createdAt: Date.now(),
      };
      activePaymentSessions.set(razorpayOrderId, session);

      store.paymentSessions = store.paymentSessions || [];
      const existingIdx = store.paymentSessions.findIndex((s) => s.id === razorpayOrderId);
      if (existingIdx !== -1) {
        store.paymentSessions[existingIdx] = session;
      } else {
        store.paymentSessions.unshift(session);
        if (store.paymentSessions.length > 500) {
          store.paymentSessions = store.paymentSessions.slice(0, 500);
        }
      }
      saveStore(store);

      res.json({
        success: true,
        id: razorpayOrderId,
        amount: amountInPaise,
        currency: 'INR',
        receipt: receiptId,
        keyId,
        mode,
        isOfficialCheckout: true,
        notes: notes || { brand: 'StitchwellLane', currency: 'INR' },
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to initialize payment gateway order' });
    }
  });

  // 3.1b Customer / Gateway: Record Failed or Cancelled Payment Attempt
  app.post('/api/razorpay/payment-failed', (req, res) => {
    try {
      const {
        razorpay_order_id,
        razorpay_payment_id,
        error_code,
        error_description,
        error_source,
        error_step,
        error_reason,
        customer,
        amount,
      } = req.body;

      const failedId = razorpay_payment_id || `fail_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const failReason = error_description || error_reason || `Transaction failed (${error_code || 'CANCELLED'})`;

      store.payments = store.payments || [];
      let existingPayment = store.payments.find(
        (p) => p.id === failedId || (razorpay_order_id && p.razorpayOrderId === razorpay_order_id && p.status === 'failed')
      );

      if (existingPayment) {
        existingPayment.status = 'failed';
        existingPayment.errorDescription = failReason;
      } else {
        const failedRecord: PaymentRecord = {
          id: failedId,
          orderId: razorpay_order_id || `unplaced_${Date.now()}`,
          razorpayOrderId: razorpay_order_id,
          customerName: customer?.name || 'Customer',
          customerEmail: customer?.email || '',
          customerPhone: customer?.phone || '',
          amount: amount ? Number(amount) : 0,
          currency: 'INR',
          paymentMethod: 'razorpay',
          status: 'failed',
          transactionDate: new Date().toISOString(),
          signatureVerified: false,
          refundStatus: 'none',
          refundedAmount: 0,
          refunds: [],
          errorDescription: failReason,
          notes: {
            errorSource: error_source || 'checkout',
            errorStep: error_step || 'payment_authorization',
            errorCode: error_code || 'PAYMENT_FAILED',
          },
        };
        store.payments.unshift(failedRecord);
      }

      saveStore(store);
      res.json({ success: true, recorded: true, paymentId: failedId });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to record payment failure' });
    }
  });

  // 3.2 Customer: Verify Razorpay Payment Signature
  app.post('/api/razorpay/verify', async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        verified: false,
        error: 'Order ID, Payment ID, and cryptographic signature are all required for verification.',
      });
    }

    // Lookup session from memory or persistent store for serverless cold-start resilience
    let session = activePaymentSessions.get(razorpay_order_id) || store.paymentSessions?.find((s) => s.id === razorpay_order_id);
    if (!session) {
      return res.status(400).json({
        verified: false,
        error: 'Payment session not found or expired. Please re-initiate checkout.',
      });
    }

    // If already verified with same payment ID (idempotency check)
    if (session.status === 'verified' && session.verifiedPaymentId === razorpay_payment_id) {
      return res.json({
        verified: true,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        message: 'Payment previously verified successfully.',
      });
    }

    const { keyId, keySecret, isRealCredentials } = getRazorpayCredentials();

    if (!isRealCredentials || !keySecret) {
      return res.status(400).json({
        verified: false,
        error: 'Razorpay credentials are not configured on the server. Genuine verification cannot be completed.',
      });
    }

    // 1. Strict Cryptographic HMAC SHA-256 verification using official Razorpay formula:
    // HMAC_SHA256(order_id + "|" + payment_id, keySecret)
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const isLengthMatch = Buffer.byteLength(expectedSignature) === Buffer.byteLength(razorpay_signature);
    const isSignatureMatch = isLengthMatch && crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'utf-8'),
      Buffer.from(razorpay_signature, 'utf-8')
    );

    if (!isSignatureMatch) {
      return res.status(400).json({
        verified: false,
        error: 'Razorpay payment signature mismatch. Transaction cannot be validated.',
      });
    }

    // 2. Direct API verification with Razorpay servers to confirm the transaction exists
    try {
      const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const pRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`, {
        headers: { Authorization: authHeader },
      });
      if (pRes.ok) {
        const pData = await pRes.json();
        if (pData.order_id && pData.order_id !== razorpay_order_id) {
          return res.status(400).json({
            verified: false,
            error: 'Razorpay Payment does not correspond to the requested Order ID.',
          });
        }
        if (pData.status !== 'captured' && pData.status !== 'authorized') {
          return res.status(400).json({
            verified: false,
            error: `Razorpay Payment is in "${pData.status}" status, not authorized or captured.`,
          });
        }
      }
    } catch (apiErr) {
      console.warn('[RAZORPAY VERIFY API CHECK NON-FATAL]', apiErr);
      // HMAC match already verified above
    }

    // Mark payment session as verified on server
    session.status = 'verified';
    session.verifiedPaymentId = razorpay_payment_id;
    session.verifiedSignature = razorpay_signature;

    activePaymentSessions.set(razorpay_order_id, session);
    const storedSession = store.paymentSessions?.find((s) => s.id === razorpay_order_id);
    if (storedSession) {
      storedSession.status = 'verified';
      storedSession.verifiedPaymentId = razorpay_payment_id;
      storedSession.verifiedSignature = razorpay_signature;
    }
    saveStore(store);

    res.json({
      verified: true,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      message: 'Payment verified successfully and recorded on StitchwellLane payment system',
    });
  });

  // ─── Razorpay Webhook Core Handler ───────────────────────────────
  // Shared webhook logic used by both legacy and canonical endpoints.
  function handleRazorpayWebhook(req: express.Request, res: express.Response): void {
    try {
      // 1. Retrieve webhook secret from env (primary) or store (fallback)
      const webhookSecret =
        (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim() ||
        (store.razorpayConfig && store.razorpayConfig.webhookSecret) ||
        '';

      const signature = req.headers['x-razorpay-signature'] as string;

      // 2. HMAC-SHA256 signature verification
      if (webhookSecret) {
        if (!signature) {
          console.error('[Webhook] Missing x-razorpay-signature header');
          res.status(400).json({ error: 'Missing x-razorpay-signature header' });
          return;
        }
        // Use raw body buffer for accurate HMAC — falls back to serialized JSON
        const rawBody: Buffer | string = (req as any).rawBody || JSON.stringify(req.body);
        const expectedSignature = crypto
          .createHmac('sha256', webhookSecret)
          .update(rawBody)
          .digest('hex');

        // Constant-time comparison to prevent timing attacks
        if (
          Buffer.byteLength(expectedSignature) !== Buffer.byteLength(signature) ||
          !crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(signature))
        ) {
          console.error('[Webhook] Signature verification FAILED');
          res.status(400).json({ error: 'Razorpay webhook signature verification failed' });
          return;
        }
        console.log('[Webhook] Signature verified ✓');
      } else {
        // In production, webhook secret MUST be configured
        if (isProduction) {
          console.error('[Webhook] RAZORPAY_WEBHOOK_SECRET not configured in production');
          res.status(503).json({
            error: 'Razorpay Webhook Secret is not configured on production server. Set RAZORPAY_WEBHOOK_SECRET env var.',
          });
          return;
        }
        console.warn('[Webhook] No webhook secret configured — skipping signature verification (dev only)');
      }

      // 3. Idempotency: prevent duplicate event processing
      const eventId: string | null =
        req.body.id ||
        req.body.event_id ||
        (req.body.event
          ? `${req.body.event}_${req.body.payload?.payment?.entity?.id || req.body.payload?.order?.entity?.id || Date.now()}`
          : null);

      store.processedWebhookEvents = store.processedWebhookEvents || [];

      if (eventId && store.processedWebhookEvents.includes(eventId)) {
        console.log(`[Webhook] Event ${eventId} already processed — skipping`);
        res.json({ status: 'already_processed', eventId });
        return;
      }

      // 4. Route to event-specific handler
      const event: string = req.body.event || '';
      const paymentEntity = req.body.payload?.payment?.entity;
      const orderEntity = req.body.payload?.order?.entity;
      const refundEntity = req.body.payload?.refund?.entity;

      store.payments = store.payments || [];

      console.log(`[Webhook] Processing event: ${event}`);

      if (event === 'payment.captured' && paymentEntity) {
        // ── payment.captured ─────────────────────────────────────
        const paymentId: string = paymentEntity.id;
        const razorpayOrderId: string | undefined = paymentEntity.order_id;
        const amountInRupees = paymentEntity.amount ? Math.round(paymentEntity.amount / 100) : 0;

        // Update payment record
        const payment = store.payments.find(
          (p) => p.id === paymentId || (razorpayOrderId && p.razorpayOrderId === razorpayOrderId)
        );
        if (payment) {
          payment.status = 'captured';
          payment.signatureVerified = true;
          if (amountInRupees > 0) payment.amount = amountInRupees;
          console.log(`[Webhook] Payment ${paymentId} marked captured`);
        }

        // Update matching order
        const order = store.orders.find(
          (o) =>
            (razorpayOrderId && o.razorpayOrderId === razorpayOrderId) ||
            o.razorpayPaymentId === paymentId
        );
        if (order) {
          order.paymentStatus = 'paid';
          order.status = 'Confirmed';
          order.razorpayPaymentId = paymentId;
          const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
          order.trackingTimeline.push({
            status: 'Confirmed',
            date: `${dateStr}, ${timeStr}`,
            description: `Payment captured via Razorpay Webhook (ID: ${paymentId})`,
            completed: true,
          });
          console.log(`[Webhook] Order ${order.id} confirmed via payment.captured`);
        }

      } else if (event === 'payment.failed' && paymentEntity) {
        // ── payment.failed ───────────────────────────────────────
        const paymentId: string = paymentEntity.id;
        const razorpayOrderId: string | undefined = paymentEntity.order_id;
        const payment = store.payments.find(
          (p) => p.id === paymentId || (razorpayOrderId && p.razorpayOrderId === razorpayOrderId)
        );
        if (payment) {
          payment.status = 'failed';
          payment.errorDescription =
            paymentEntity.error_description || 'Payment transaction failed or cancelled';
          console.log(`[Webhook] Payment ${paymentId} marked failed`);
        }

        // Also update matching order status
        const order = store.orders.find(
          (o) =>
            (razorpayOrderId && o.razorpayOrderId === razorpayOrderId) ||
            o.razorpayPaymentId === paymentId
        );
        if (order && order.paymentStatus !== 'paid') {
          order.paymentStatus = 'failed';
          console.log(`[Webhook] Order ${order.id} marked payment failed`);
        }

      } else if (event === 'order.paid' && orderEntity) {
        // ── order.paid ───────────────────────────────────────────
        // Fires when all payments for a Razorpay order are captured
        const razorpayOrderId: string = orderEntity.id;
        const amountInRupees = orderEntity.amount_paid
          ? Math.round(orderEntity.amount_paid / 100)
          : orderEntity.amount
            ? Math.round(orderEntity.amount / 100)
            : 0;

        // Find the matching order
        const order = store.orders.find((o) => o.razorpayOrderId === razorpayOrderId);
        if (order) {
          order.paymentStatus = 'paid';
          order.status = 'Confirmed';
          const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
          order.trackingTimeline.push({
            status: 'Confirmed',
            date: `${dateStr}, ${timeStr}`,
            description: `Order fully paid via Razorpay Webhook (Order: ${razorpayOrderId}, ₹${amountInRupees})`,
            completed: true,
          });
          console.log(`[Webhook] Order ${order.id} confirmed via order.paid`);
        }

        // Also update corresponding payment record
        const payment = store.payments.find((p) => p.razorpayOrderId === razorpayOrderId);
        if (payment) {
          payment.status = 'captured';
          payment.signatureVerified = true;
          if (amountInRupees > 0) payment.amount = amountInRupees;
        }

      } else if (event === 'refund.processed' && refundEntity) {
        // ── refund.processed ─────────────────────────────────────
        const paymentId: string = refundEntity.payment_id;
        const payment = store.payments.find((p) => p.id === paymentId);
        if (payment) {
          const refundAmount = refundEntity.amount ? Math.round(refundEntity.amount / 100) : 0;
          payment.refundedAmount = Math.max(payment.refundedAmount || 0, refundAmount);
          if (payment.refundedAmount >= payment.amount) {
            payment.status = 'refunded';
            payment.refundStatus = 'full';
          } else {
            payment.refundStatus = 'partial';
          }
          console.log(`[Webhook] Refund processed for payment ${paymentId}: ₹${refundAmount}`);
        }
      } else {
        console.log(`[Webhook] Unhandled event type: ${event}`);
      }

      // 5. Record processed event ID for idempotency
      if (eventId) {
        store.processedWebhookEvents.push(eventId);
        // Keep the dedup list bounded
        if (store.processedWebhookEvents.length > 500) {
          store.processedWebhookEvents = store.processedWebhookEvents.slice(-500);
        }
      }

      saveStore(store);
      res.json({ status: 'ok', received: true, event, eventId });
    } catch (err: any) {
      console.error('[Webhook] Processing error:', err.message || err);
      res.status(400).json({ error: err.message || 'Webhook processing failed' });
    }
  }

  // 3.3a Canonical Webhook Endpoint (recommended — configure this in Razorpay Dashboard)
  app.post('/api/webhooks/razorpay', (req, res) => handleRazorpayWebhook(req, res));

  // 3.3b Legacy Webhook Endpoint (backward compatibility)
  app.post('/api/razorpay/webhook', (req, res) => handleRazorpayWebhook(req, res));

  // 3.4 Admin: Get Razorpay Public Config (Masked Secrets)
  app.get('/api/admin/razorpay/config', requireAdmin, (req, res) => {
    const creds = getRazorpayCredentials();

    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
    const webhookUrl = `${proto}://${host}/api/webhooks/razorpay`;

    // Strictly sanitize: NEVER return raw secrets to the frontend
    const publicConfig: RazorpayPublicConfig & { webhookUrl: string } = {
      enabled: creds.enabled,
      mode: creds.mode,
      keyId: creds.keyId,
      hasKeySecret: Boolean(creds.keySecret),
      hasWebhookSecret: Boolean(creds.webhookSecret),
      isLiveConfigured: creds.mode === 'live' && creds.isRealCredentials,
      isConfigured: creds.isRealCredentials,
      isRealCredentials: creds.isRealCredentials,
      updatedAt: store.razorpayConfig?.updatedAt || new Date().toISOString(),
      webhookUrl,
    };

    res.json(publicConfig);
  });

  // 3.5 Admin: Save Razorpay Config
  app.post('/api/admin/razorpay/config', requireAdmin, (req, res) => {
    if (!store.razorpayConfig) {
      store.razorpayConfig = {
        enabled: true,
        mode: 'test',
        keyId: process.env.RAZORPAY_KEY_ID || '',
        keySecret: process.env.RAZORPAY_KEY_SECRET || '',
        webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
        updatedAt: new Date().toISOString(),
      };
    }

    const { enabled, mode, keyId, keySecret, webhookSecret } = req.body;

    if (typeof enabled === 'boolean') {
      store.razorpayConfig.enabled = enabled;
    }
    if (mode === 'test' || mode === 'live') {
      store.razorpayConfig.mode = mode;
    }
    if (typeof keyId === 'string' && keyId.trim()) {
      store.razorpayConfig.keyId = keyId.trim();
    }
    // Only update key secret if non-empty and not masked placeholder
    if (typeof keySecret === 'string' && keySecret.trim()) {
      const cleanSecret = keySecret.trim();
      if (!cleanSecret.includes('•') && !cleanSecret.includes('*')) {
        store.razorpayConfig.keySecret = cleanSecret;
      }
    }
    // Only update webhook secret if non-empty and not masked placeholder
    if (typeof webhookSecret === 'string' && webhookSecret.trim()) {
      const cleanWh = webhookSecret.trim();
      if (!cleanWh.includes('•') && !cleanWh.includes('*')) {
        store.razorpayConfig.webhookSecret = cleanWh;
      }
    }

    store.razorpayConfig.updatedAt = new Date().toISOString();
    saveStore(store);

    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
    const webhookUrl = `${proto}://${host}/api/webhooks/razorpay`;
    const creds = getRazorpayCredentials();

    res.json({
      success: true,
      message: 'Razorpay configuration updated and saved securely on server.',
      config: {
        enabled: store.razorpayConfig.enabled,
        mode: store.razorpayConfig.mode,
        keyId: store.razorpayConfig.keyId,
        hasKeySecret: Boolean(store.razorpayConfig.keySecret || process.env.RAZORPAY_KEY_SECRET),
        hasWebhookSecret: Boolean(store.razorpayConfig.webhookSecret || process.env.RAZORPAY_WEBHOOK_SECRET),
        isLiveConfigured: store.razorpayConfig.mode === 'live' && creds.isRealCredentials,
        isConfigured: creds.isRealCredentials,
        isRealCredentials: creds.isRealCredentials,
        updatedAt: store.razorpayConfig.updatedAt,
        webhookUrl,
      },
    });
  });

  // 3.6 Admin: Test Razorpay Gateway Connection
  app.post('/api/admin/razorpay/test-connection', requireAdmin, async (req, res) => {
    try {
      const creds = getRazorpayCredentials();
      const { keyId, keySecret, mode, isRealCredentials } = creds;

      if (!keyId) {
        return res.status(400).json({
          success: false,
          error: 'Razorpay Key ID is not configured. Please enter a valid Key ID.',
        });
      }

      if (mode === 'live' && !keyId.startsWith('rzp_live_')) {
        return res.status(400).json({
          success: false,
          error: `Live Mode requires a Key ID starting with "rzp_live_". (Current: "${keyId.slice(0, 8)}...")`,
        });
      }

      if (mode === 'test' && !keyId.startsWith('rzp_test_')) {
        return res.status(400).json({
          success: false,
          error: `Test Mode requires a Key ID starting with "rzp_test_". (Current: "${keyId.slice(0, 8)}...")`,
        });
      }

      // If keySecret is provided, test authentication with official Razorpay API
      if (keySecret) {
        try {
          const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8000);
          const rzpRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
            headers: { Authorization: authHeader },
            signal: controller.signal,
          });
          clearTimeout(timeout);

          if (rzpRes.status === 200) {
            return res.json({
              success: true,
              mode,
              message: `Razorpay ${mode.toUpperCase()} credentials successfully authenticated with official Razorpay API server. Genuine transactions will appear in your Razorpay Dashboard.`,
              details: {
                mode,
                keyId: `${keyId.slice(0, 10)}...${keyId.slice(-4)}`,
                status: 'Authenticated with Razorpay',
              },
            });
          } else if (rzpRes.status === 401) {
            return res.status(401).json({
              success: false,
              error: 'Razorpay API rejected credentials (401 Unauthorized). Please verify that your Key ID and matching Key Secret are copied correctly from your Razorpay Dashboard.',
            });
          } else {
            const errJson = await rzpRes.json().catch(() => ({}));
            return res.status(rzpRes.status).json({
              success: false,
              error: `Razorpay API returned status ${rzpRes.status}: ${errJson?.error?.description || 'Authentication error'}`,
            });
          }
        } catch (connErr: any) {
          return res.status(502).json({
            success: false,
            error: `Could not connect to Razorpay API: ${connErr.message || 'Connection timeout'}. Please verify server network connectivity.`,
          });
        }
      }

      else {
        return res.status(400).json({
          success: false,
          error: 'Razorpay Key Secret is required to test gateway authentication.',
        });
      }
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || 'Connection test failed' });
    }
  });

  // 3.7 Admin: Get Payments List with Search, Filter & Aggregated Metrics
  app.get('/api/admin/payments', requireAdmin, (req, res) => {
    store.payments = store.payments || [];
    const { status, search } = req.query;

    let filtered = [...store.payments];

    // Filter by payment status
    if (status && typeof status === 'string' && status !== 'all') {
      if (status === 'refunded') {
        filtered = filtered.filter((p) => p.status === 'refunded' || p.refundStatus !== 'none');
      } else {
        filtered = filtered.filter((p) => p.status === status);
      }
    }

    // Filter by search query
    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          p.orderId.toLowerCase().includes(q) ||
          (p.razorpayOrderId && p.razorpayOrderId.toLowerCase().includes(q)) ||
          p.customerName.toLowerCase().includes(q) ||
          p.customerEmail.toLowerCase().includes(q) ||
          p.customerPhone.includes(q)
      );
    }

    // Calculate aggregated metrics over all payments in store
    let totalVolume = 0;
    let totalRefunded = 0;
    let capturedCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let refundedCount = 0;

    for (const p of store.payments) {
      if (p.status === 'captured') {
        totalVolume += p.amount;
        capturedCount++;
      } else if (p.status === 'pending') {
        pendingCount++;
      } else if (p.status === 'failed') {
        failedCount++;
      }
      if (p.status === 'refunded' || p.refundStatus !== 'none') {
        refundedCount++;
        totalRefunded += p.refundedAmount || 0;
      }
    }

    const limit = parseInt(req.query.limit as string, 10) || 100;
    const offset = parseInt(req.query.offset as string, 10) || 0;
    const paginated = filtered.slice(offset, offset + limit);

    res.json({
      payments: paginated,
      total: filtered.length,
      limit,
      offset,
      metrics: {
        totalVolume,
        totalRefunded,
        totalTransactions: store.payments.length,
        capturedCount,
        pendingCount,
        failedCount,
        refundedCount,
      },
    });
  });

  // 3.8 Admin: Get Single Payment Details with Linked Order
  app.get('/api/admin/payments/:id', requireAdmin, (req, res) => {
    store.payments = store.payments || [];
    const targetId = req.params.id;
    const payment = store.payments.find(
      (p) => p.id === targetId || p.orderId === targetId || p.razorpayOrderId === targetId
    );

    if (!payment) {
      return res.status(404).json({ error: 'Payment record not found' });
    }

    const order = store.orders.find((o) => o.id === payment.orderId);
    res.json({ payment, order });
  });

  // 3.9 Admin: Process Payment Refund (with Idempotency & Eligibility Checks)
  app.post('/api/admin/payments/:id/refund', requireAdmin, (req, res) => {
    store.payments = store.payments || [];
    const targetId = req.params.id;
    const payment = store.payments.find(
      (p) => p.id === targetId || p.orderId === targetId
    );

    if (!payment) {
      return res.status(404).json({ error: 'Payment record not found for refund.' });
    }

    // Eligibility check
    if (payment.status !== 'captured' && payment.status !== 'refunded') {
      return res.status(400).json({
        error: `Payment is in "${payment.status}" status. Only captured payments can be refunded.`,
      });
    }

    const alreadyRefunded = payment.refundedAmount || 0;
    const maxRefundable = payment.amount - alreadyRefunded;

    if (maxRefundable <= 0) {
      return res.status(400).json({
        error: `Payment has already been fully refunded (₹${alreadyRefunded} of ₹${payment.amount}).`,
      });
    }

    const requestedAmount = req.body.amount !== undefined ? Number(req.body.amount) : maxRefundable;

    if (isNaN(requestedAmount) || requestedAmount <= 0) {
      return res.status(400).json({ error: 'A valid positive refund amount in INR is required.' });
    }

    if (requestedAmount > maxRefundable) {
      return res.status(400).json({
        error: `Requested refund of ₹${requestedAmount} exceeds maximum refundable balance of ₹${maxRefundable}.`,
      });
    }

    // Idempotency check: avoid duplicate refund processing
    const idempotencyKey = req.body.idempotencyKey;
    if (idempotencyKey && payment.refunds) {
      const existing = payment.refunds.find((r) => (r as any).idempotencyKey === idempotencyKey);
      if (existing) {
        return res.json({
          success: true,
          message: 'Duplicate refund request detected. Returning existing refund receipt.',
          refund: existing,
          payment,
        });
      }
    }

    const refundId = `rfnd_${crypto.randomBytes(8).toString('hex')}`;
    const refundReason = String(req.body.reason || 'Customer return / order cancellation').trim();
    const refundRecord: PaymentRefund & { idempotencyKey?: string } = {
      id: refundId,
      amount: requestedAmount,
      reason: refundReason,
      createdAt: new Date().toISOString(),
      status: 'processed',
      initiatedBy: 'Admin (StitchwellLane)',
      idempotencyKey: idempotencyKey || undefined,
    };

    payment.refunds = payment.refunds || [];
    payment.refunds.unshift(refundRecord);
    payment.refundedAmount = alreadyRefunded + requestedAmount;

    if (payment.refundedAmount >= payment.amount) {
      payment.status = 'refunded';
      payment.refundStatus = 'full';
    } else {
      payment.refundStatus = 'partial';
    }

    // Update linked order in database
    const order = store.orders.find((o) => o.id === payment.orderId);
    if (order) {
      if (payment.refundStatus === 'full') {
        order.paymentStatus = 'refunded';
        order.status = 'Cancelled';
      }
      const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      order.trackingTimeline.push({
        status: 'Cancelled',
        date: `${dateStr}, ${timeStr}`,
        description: `Refund of ₹${requestedAmount.toLocaleString('en-IN')} processed successfully. Reason: ${refundReason}`,
        completed: true,
      });
    }

    saveStore(store);

    res.json({
      success: true,
      message: `Successfully processed refund of ₹${requestedAmount.toLocaleString('en-IN')}`,
      refund: refundRecord,
      payment,
      order,
    });
  });

  // =========================================================================
  // 4. ORDERS & FULFILLMENT
  // =========================================================================
  app.post('/api/orders', (req, res) => {
    try {
      const orderPayload = req.body;
      const { customer, shippingAddress, items, deliveryMethod, paymentMethod, razorpayOrderId, razorpayPaymentId } = orderPayload;

      // Validate Customer Details
      if (!customer || !customer.name || !customer.email || !customer.phone) {
        return res.status(400).json({ error: 'Customer full name, email address, and phone number are required' });
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(customer.email)) {
        return res.status(400).json({ error: 'A valid email address is required for order tracking' });
      }

      // Validate Shipping Address
      if (!shippingAddress || !shippingAddress.street || !shippingAddress.city || !shippingAddress.state || !shippingAddress.pincode) {
        return res.status(400).json({ error: 'Complete Indian shipping address (street, city, state, 6-digit PIN) is required' });
      }
      const pincodeClean = String(shippingAddress.pincode).trim();
      if (!/^\d{6}$/.test(pincodeClean)) {
        return res.status(400).json({ error: 'Please enter a valid 6-digit Indian PIN code' });
      }

      // Server-side calculation & stock check
      const calculation = calculateOrderTotals(items, orderPayload.couponApplied, deliveryMethod);

      // Check if order with this razorpayPaymentId was already placed (idempotency check)
      if (razorpayPaymentId) {
        const existingOrder = store.orders.find((o) => o.razorpayPaymentId === razorpayPaymentId);
        if (existingOrder) {
          return res.status(200).json(existingOrder);
        }
      }

      // Verify payment integrity if paid via Razorpay
      let isPaid = false;
      if (paymentMethod === 'razorpay') {
        if (!razorpayOrderId || !razorpayPaymentId) {
          return res.status(400).json({ error: 'Razorpay order and payment identifiers are required for prepaid orders' });
        }

        let session = activePaymentSessions.get(razorpayOrderId) || store.paymentSessions?.find((s) => s.id === razorpayOrderId);
        if (!session) {
          return res.status(400).json({ error: 'No matching payment session found on server. Please complete checkout again.' });
        }

        if (session.status !== 'verified' && session.status !== 'redeemed') {
          return res.status(400).json({ error: 'Payment session has not been verified. Cannot place order.' });
        }

        if (session.verifiedPaymentId && session.verifiedPaymentId !== razorpayPaymentId) {
          return res.status(400).json({ error: 'Payment ID mismatch between gateway and order request.' });
        }

        const expectedPaise = Math.round(calculation.total * 100);
        if (session.amount !== expectedPaise) {
          return res.status(400).json({
            error: `Payment amount ₹${(session.amount / 100).toFixed(2)} does not match server recalculated total ₹${calculation.total}.`,
          });
        }

        // Mark session redeemed to prevent replay attacks
        session.status = 'redeemed';
        activePaymentSessions.set(razorpayOrderId, session);
        const storedSession = store.paymentSessions?.find((s) => s.id === razorpayOrderId);
        if (storedSession) storedSession.status = 'redeemed';
        isPaid = true;
      } else if (paymentMethod === 'cod') {
        isPaid = false;
      } else {
        return res.status(400).json({ error: 'Invalid payment method. Only "razorpay" or "cod" are supported.' });
      }

      // Decrement stock atomically
      for (const item of calculation.validatedItems) {
        item.sizeObj.stock = Math.max(0, item.sizeObj.stock - item.quantity);
      }

      // Generate Order ID & Sequential Immutable Invoice Number
      const randomSuffix = Math.floor(10000 + Math.random() * 90000);
      const orderId = `SWL-2026-${randomSuffix}`;
      const invoiceNumber = allocateSequentialInvoiceNumber();
      const bsSnapshot = getBusinessSettings();

      const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

      const isExpress = deliveryMethod === 'express';
      const deliveryDays = isExpress ? 2 : 4;
      const estDate = new Date(Date.now() + deliveryDays * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      const newOrder: Order = {
        id: orderId,
        customer: {
          name: String(customer.name).trim(),
          email: String(customer.email).trim().toLowerCase(),
          phone: String(customer.phone).trim(),
        },
        shippingAddress: {
          fullName: String(shippingAddress.fullName || customer.name).trim(),
          email: String(shippingAddress.email || customer.email).trim().toLowerCase(),
          phone: String(shippingAddress.phone || customer.phone).trim(),
          street: String(shippingAddress.street).trim(),
          apartment: shippingAddress.apartment ? String(shippingAddress.apartment).trim() : '',
          city: String(shippingAddress.city).trim(),
          state: String(shippingAddress.state).trim(),
          pincode: pincodeClean,
        },
        items: calculation.validatedItems.map((vi) => ({
          product: vi.product,
          size: vi.size,
          color: vi.color,
          quantity: vi.quantity,
          unitPrice: vi.unitPrice,
        })),
        subtotal: calculation.subtotal,
        discount: calculation.discount,
        couponApplied: calculation.couponApplied,
        deliveryMethod: isExpress ? 'express' : 'standard',
        shippingFee: calculation.shippingFee,
        taxes: calculation.taxes,
        taxRatePercent: calculation.taxRatePercent,
        taxRateLabel: calculation.taxRateLabel,
        taxInclusive: false,
        total: calculation.total,
        paymentMethod: paymentMethod === 'razorpay' ? 'razorpay' : 'cod',
        paymentStatus: isPaid ? 'paid' : 'pending',
        razorpayOrderId: isPaid ? razorpayOrderId : undefined,
        razorpayPaymentId: isPaid ? razorpayPaymentId : undefined,
        status: isPaid ? 'Confirmed' : 'Placed',
        estimatedDeliveryDate: estDate,
        courierName: 'Delhivery Express',
        trackingNumber: `DL${randomSuffix}IN`,
        serviceType: isExpress ? 'Express' : bsSnapshot.defaultServiceType,
        createdAt: new Date().toISOString(),
        invoiceNumber,
        invoiceGeneratedAt: new Date().toISOString(),
        seller: sellerDetailsFromSettings(bsSnapshot),
        buyerGstin: orderPayload.buyerGstin ? String(orderPayload.buyerGstin).trim().toUpperCase() : undefined,
        packageWeightGrams: orderPayload.packageWeightGrams ? Number(orderPayload.packageWeightGrams) : undefined,
        trackingTimeline: [
          {
            status: 'Placed',
            date: `${dateStr}, ${timeStr}`,
            description: 'Order placed securely on StitchwellLane',
            completed: true,
          },
          {
            status: 'Confirmed',
            date: isPaid ? `${dateStr}, ${timeStr}` : 'Pending verification',
            description: isPaid
              ? `Online INR payment confirmed via Razorpay (ID: ${razorpayPaymentId})`
              : 'Cash on Delivery selected — phone verification may apply prior to dispatch',
            completed: isPaid,
          },
          {
            status: 'Processing',
            date: 'Expected within 24 hours',
            description: 'Garments carefully tailored, ironed, and packaged in organic cotton pouches',
            completed: false,
          },
          {
            status: 'Shipped',
            date: 'Pending dispatch',
            description: 'Handed over to courier hub',
            completed: false,
          },
          {
            status: 'Out for Delivery',
            date: `Expected ${estDate}`,
            description: 'Assigned to local delivery associate for doorstep drop',
            completed: false,
          },
          {
            status: 'Delivered',
            date: `Expected ${estDate}`,
            description: 'Delivered with proof of delivery',
            completed: false,
          },
        ],
      };

      store.orders.unshift(newOrder);
      syncOrderPlacementToLedger(store, newOrder, 'customer');

      const paymentRecordId = isPaid ? razorpayPaymentId! : `pay_cod_${randomSuffix}`;
      store.payments = store.payments || [];
      let paymentRecord = store.payments.find(
        (p) => p.id === paymentRecordId || (razorpayOrderId && p.razorpayOrderId === razorpayOrderId)
      );

      if (paymentRecord) {
        paymentRecord.status = isPaid ? 'captured' : 'pending';
        paymentRecord.orderId = newOrder.id;
        paymentRecord.signatureVerified = isPaid;
        paymentRecord.amount = newOrder.total;
        paymentRecord.customerName = newOrder.customer.name;
        paymentRecord.customerEmail = newOrder.customer.email;
        paymentRecord.customerPhone = newOrder.customer.phone;
        paymentRecord.notes = {
          orderId: newOrder.id,
          invoiceNumber: newOrder.invoiceNumber || invoiceNumber,
          deliveryMethod: newOrder.deliveryMethod,
        };
      } else {
        paymentRecord = {
          id: paymentRecordId,
          orderId: newOrder.id,
          razorpayOrderId: isPaid ? razorpayOrderId : undefined,
          customerName: newOrder.customer.name,
          customerEmail: newOrder.customer.email,
          customerPhone: newOrder.customer.phone,
          amount: newOrder.total,
          currency: 'INR',
          paymentMethod: newOrder.paymentMethod,
          status: isPaid ? 'captured' : 'pending',
          transactionDate: newOrder.createdAt,
          signatureVerified: isPaid,
          refundStatus: 'none',
          refundedAmount: 0,
          refunds: [],
          notes: {
            orderId: newOrder.id,
            invoiceNumber: newOrder.invoiceNumber || invoiceNumber,
            deliveryMethod: newOrder.deliveryMethod,
          },
        };
        store.payments.unshift(paymentRecord);
      }

      saveStore(store);

      res.status(201).json(newOrder);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Order placement failed' });
    }
  });

  // Orders Lookup: Filtered by email for customers (active only), or requires Admin auth for all/archived orders
  app.get('/api/orders', (req, res) => {
    const { email, view } = req.query;

    if (email && typeof email === 'string' && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      const filtered = store.orders.filter(
        (o) => !o.archivedAt && o.customer.email.toLowerCase() === cleanEmail
      );
      return res.json(filtered);
    }

    // If no email query, protect endpoint: only admin can view all customer orders
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ') || !verifyAdminToken(authHeader.substring(7).trim())) {
      return res.status(401).json({ error: 'Unauthorized: Provide your customer email address or admin credentials.' });
    }

    if (view === 'active') {
      return res.json(store.orders.filter((o) => !o.archivedAt));
    }
    if (view === 'archived') {
      return res.json(store.orders.filter((o) => Boolean(o.archivedAt)));
    }
    res.json(store.orders);
  });

  app.get('/api/orders/:id', (req, res) => {
    const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json(order);
  });

  // ── 4.1 AUTOMATIC INVOICE & PDF DOWNLOAD SYSTEM ─────────────────────────
  // Customer access is authorized via matching email or contact phone number.
  // Admin access is authorized via valid Bearer session token.
  app.get('/api/orders/:id/invoice', (req, res) => {
    const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (!authorizeOrderAccess(req, order)) {
      return res.status(401).json({
        error: 'Unauthorized: You do not have permission to access this order invoice.',
      });
    }

    const invoice = buildInvoiceFromOrder(order);
    res.json(invoice);
  });

  app.get('/api/orders/:id/invoice/pdf', async (req, res) => {
    try {
      const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }

      if (!authorizeOrderAccess(req, order)) {
        return res.status(401).json({
          error: 'Unauthorized: You do not have permission to download this order invoice PDF.',
        });
      }

      const invoice = buildInvoiceFromOrder(order);
      const pdfBuffer = await generateInvoicePdfBuffer(invoice);

      const filename = `StitchwellLane-Invoice-${order.id}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(pdfBuffer);
    } catch (err: any) {
      console.error('Invoice PDF Generation Error:', err);
      res.status(500).json({ error: 'Failed to generate invoice PDF', details: err.message });
    }
  });

  const orderForLabel = (o: Order): Order => ({
    ...o,
    seller: mergeSellerWithBusinessSettings(o.seller, getBusinessSettings()),
  });

  // Admin-only: Single Courier Shipping Label PDF (100 x 150 mm)
  app.get('/api/admin/orders/:id/label.pdf', requireAdmin, async (req, res) => {
    try {
      const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }
      const overrides = {
        courierName: typeof req.query.courierName === 'string' ? req.query.courierName : undefined,
        trackingNumber: typeof req.query.awb === 'string' ? req.query.awb : undefined,
        serviceType: req.query.serviceType === 'Express' ? ('Express' as const) : req.query.serviceType === 'Normal' ? ('Normal' as const) : undefined,
      };
      const pdfBuffer = await generateCourierLabelPdfBuffer(orderForLabel(order), overrides);
      const filename = `StitchwellLane-Label-${overrides.trackingNumber || order.trackingNumber || order.id}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(pdfBuffer);
    } catch (err: any) {
      if (err instanceof MissingAwbError) {
        return res.status(400).json({ error: err.message });
      }
      console.error('Label PDF Generation Error:', err);
      res.status(500).json({ error: 'Failed to generate courier label PDF', details: err.message });
    }
  });

  // Admin-only: Bulk Courier Labels PDF (single 100x150 mm pages OR 2x2 A4 sheet; supports POST body or GET ?ids=...)
  const handleBulkLabelsPdf = async (req: express.Request, res: express.Response) => {
    try {
      const rawIds = req.body?.ids ?? (typeof req.query.ids === 'string' ? req.query.ids.split(',') : []);
      const layout = req.body?.layout ?? (typeof req.query.layout === 'string' ? req.query.layout : 'single');
      if (!Array.isArray(rawIds) || rawIds.length === 0) {
        return res.status(400).json({ error: 'Select at least one order to print labels' });
      }
      const orders = rawIds
        .map((id: unknown) => store.orders.find((o) => o.id.toUpperCase() === String(id).trim().toUpperCase()))
        .filter(Boolean) as Order[];
      if (orders.length === 0) {
        return res.status(404).json({ error: 'No matching orders found' });
      }

      const labelBuffers = await Promise.all(orders.map((o) => generateCourierLabelPdfBuffer(orderForLabel(o))));
      const outBuf = layout === 'a4x4' ? await tileLabelsOnA4Pdf(labelBuffers) : await mergePdfBuffers(labelBuffers);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="StitchwellLane-Labels-${layout === 'a4x4' ? 'A4-2x2' : '100x150'}.pdf"`);
      res.setHeader('Content-Length', outBuf.length);
      res.setHeader('Cache-Control', 'private, no-cache');
      res.send(outBuf);
    } catch (err: any) {
      if (err instanceof MissingAwbError) {
        return res.status(400).json({ error: err.message });
      }
      console.error('Bulk Labels PDF Error:', err);
      res.status(500).json({ error: 'Failed to generate bulk labels PDF', details: err.message });
    }
  };
  app.post('/api/admin/orders/labels.pdf', requireAdmin, handleBulkLabelsPdf);
  app.get('/api/admin/orders/labels.pdf', requireAdmin, handleBulkLabelsPdf);

  // Admin-only: Bulk Tax Invoices PDF (supports POST body or GET ?ids=...)
  const handleBulkInvoicesPdf = async (req: express.Request, res: express.Response) => {
    try {
      const rawIds = req.body?.ids ?? (typeof req.query.ids === 'string' ? req.query.ids.split(',') : []);
      if (!Array.isArray(rawIds) || rawIds.length === 0) {
        return res.status(400).json({ error: 'Select at least one order to print invoices' });
      }
      const orders = rawIds
        .map((id: unknown) => store.orders.find((o) => o.id.toUpperCase() === String(id).trim().toUpperCase()))
        .filter(Boolean) as Order[];
      if (orders.length === 0) {
        return res.status(404).json({ error: 'No matching orders found' });
      }
      const invoiceBuffers = await Promise.all(orders.map((o) => generateInvoicePdfBuffer(buildInvoiceFromOrder(o))));
      const outBuf = await mergePdfBuffers(invoiceBuffers);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="StitchwellLane-Tax-Invoices.pdf"');
      res.setHeader('Content-Length', outBuf.length);
      res.setHeader('Cache-Control', 'private, no-cache');
      res.send(outBuf);
    } catch (err: any) {
      console.error('Bulk Invoices PDF Error:', err);
      res.status(500).json({ error: 'Failed to generate bulk invoices PDF', details: err.message });
    }
  };
  app.post('/api/admin/orders/invoices.pdf', requireAdmin, handleBulkInvoicesPdf);
  app.get('/api/admin/orders/invoices.pdf', requireAdmin, handleBulkInvoicesPdf);

  // Admin-only: Combined Documents PDF — Document 1: A4 Tax Invoice (210×297 mm), Document 2: 4×6 Courier Label (100×150 mm)
  app.post('/api/admin/orders/documents.pdf', requireAdmin, async (req, res) => {
    try {
      const { ids } = req.body || {};
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'Select at least one order to print documents' });
      }
      const orders = ids
        .map((id: unknown) => store.orders.find((o) => o.id.toUpperCase() === String(id).trim().toUpperCase()))
        .filter(Boolean) as Order[];
      if (orders.length === 0) {
        return res.status(404).json({ error: 'No matching orders found' });
      }

      const orderedBuffers: Buffer[] = [];
      for (const o of orders) {
        const [invBuf, labelBuf] = await Promise.all([
          generateInvoicePdfBuffer(buildInvoiceFromOrder(o)),
          generateCourierLabelPdfBuffer(orderForLabel(o)),
        ]);
        orderedBuffers.push(invBuf, labelBuf);
      }
      const outBuf = await mergePdfBuffers(orderedBuffers);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="StitchwellLane-Invoice-And-Label.pdf"');
      res.setHeader('Content-Length', outBuf.length);
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(outBuf);
    } catch (err: any) {
      if (err instanceof MissingAwbError) {
        return res.status(400).json({ error: err.message });
      }
      console.error('Merged Documents PDF Error:', err);
      res.status(500).json({ error: 'Failed to generate merged documents PDF', details: err.message });
    }
  });

  // Admin-only: Single-order combined PDF (Page 1: A4 Tax Invoice, Page 2: 4×6 Courier Label) with optional courier/AWB overrides
  app.get('/api/admin/orders/:id/documents.pdf', requireAdmin, async (req, res) => {
    try {
      const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }
      const overrides = {
        courierName: typeof req.query.courierName === 'string' ? req.query.courierName : undefined,
        trackingNumber: typeof req.query.awb === 'string' ? req.query.awb : undefined,
        serviceType:
          req.query.serviceType === 'Express'
            ? ('Express' as const)
            : req.query.serviceType === 'Normal'
            ? ('Normal' as const)
            : undefined,
      };
      const [invBuf, labelBuf] = await Promise.all([
        generateInvoicePdfBuffer(buildInvoiceFromOrder(order)),
        generateCourierLabelPdfBuffer(orderForLabel(order), overrides),
      ]);
      const outBuf = await mergePdfBuffers([invBuf, labelBuf]);

      const filename = `StitchwellLane-Invoice-And-Label-${order.id}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', outBuf.length);
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(outBuf);
    } catch (err: any) {
      if (err instanceof MissingAwbError) {
        return res.status(400).json({ error: err.message });
      }
      console.error('Single Order Combined PDF Error:', err);
      res.status(500).json({ error: 'Failed to generate combined documents PDF', details: err.message });
    }
  });

  // Order-owner or Admin authorized: Single-order 4 × 6 in Courier Shipping Label PDF
  app.get('/api/orders/:id/label.pdf', async (req, res) => {
    try {
      const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }
      if (!authorizeOrderAccess(req, order)) {
        return res.status(401).json({
          error: 'Unauthorized: You do not have permission to download this courier label PDF.',
        });
      }
      const pdfBuffer = await generateCourierLabelPdfBuffer(orderForLabel(order));
      const filename = `StitchwellLane-Courier-Label-${order.trackingNumber || order.id}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(pdfBuffer);
    } catch (err: any) {
      if (err instanceof MissingAwbError) {
        return res.status(400).json({ error: err.message });
      }
      console.error('Order Label PDF Error:', err);
      res.status(500).json({ error: 'Failed to generate courier label PDF', details: err.message });
    }
  });

  // Order-owner or Admin authorized: 2-Page Combined PDF (Page 1: A4 Tax Invoice, Page 2: 4 × 6 Courier Label)
  app.get('/api/orders/:id/documents.pdf', async (req, res) => {
    try {
      const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }
      if (!authorizeOrderAccess(req, order)) {
        return res.status(401).json({
          error: 'Unauthorized: You do not have permission to download this order documents PDF.',
        });
      }
      const [invBuf, labelBuf] = await Promise.all([
        generateInvoicePdfBuffer(buildInvoiceFromOrder(order)),
        generateCourierLabelPdfBuffer(orderForLabel(order)),
      ]);
      const outBuf = await mergePdfBuffers([invBuf, labelBuf]);

      const filename = `StitchwellLane-Invoice-And-Label-${order.id}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', outBuf.length);
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(outBuf);
    } catch (err: any) {
      if (err instanceof MissingAwbError) {
        return res.status(400).json({ error: err.message });
      }
      console.error('Order Combined PDF Error:', err);
      res.status(500).json({ error: 'Failed to generate combined documents PDF', details: err.message });
    }
  });

  // Secure Order Tracking by Order ID + Contact (Email or Mobile Phone)
  app.post('/api/orders/track', (req, res) => {
    const { orderId, contact } = req.body;
    if (!orderId || !contact) {
      return res.status(400).json({ error: 'Order ID and email or mobile number are required' });
    }

    const cleanId = String(orderId).trim().toUpperCase();
    const cleanContact = String(contact).trim().toLowerCase().replace(/[\s-]/g, '');

    const order = store.orders.find((o) => {
      const matchId = o.id.toUpperCase() === cleanId;
      const orderEmail = o.customer.email.toLowerCase();
      const orderPhone = o.customer.phone.replace(/[\s-]/g, '');
      const matchContact =
        orderEmail === cleanContact ||
        orderPhone.includes(cleanContact) ||
        cleanContact.includes(orderPhone);
      return matchId && matchContact;
    });

    if (!order) {
      return res.status(404).json({
        error: 'No order matched that Order ID and contact detail. Please check the spelling or format.',
      });
    }

    res.json(order);
  });

  // Admin-protected: Update Order Status & Courier Logistics & Payment Status
  app.patch('/api/orders/:id/status', requireAdmin, (req, res) => {
    const { status, trackingNumber, courierName, serviceType, paymentStatus, packageWeightGrams } = req.body;
    const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const previousStatus = order.status;
    if (status) order.status = status;
    if (trackingNumber !== undefined) order.trackingNumber = String(trackingNumber).trim();
    if (courierName !== undefined) order.courierName = String(courierName).trim();
    if (serviceType === 'Normal' || serviceType === 'Express') order.serviceType = serviceType;
    if (packageWeightGrams !== undefined && packageWeightGrams !== '') {
      const wt = Number(packageWeightGrams);
      if (Number.isFinite(wt) && wt >= 0) order.packageWeightGrams = Math.round(wt);
    }
    if (paymentStatus && ['paid', 'pending', 'failed', 'refunded'].includes(paymentStatus)) {
      order.paymentStatus = paymentStatus;
    }

    // Idempotent inventory sync on Cancel / Un-cancel
    if (status === 'Cancelled' && previousStatus !== 'Cancelled') {
      restoreStockForOrder(
        store,
        order,
        'order_cancel_restock',
        `Order ${order.id} cancelled by admin`,
        'admin'
      );
    } else if (status && status !== 'Cancelled' && previousStatus === 'Cancelled') {
      redeductStockForOrder(
        store,
        order,
        `Order ${order.id} restored from Cancelled to ${status}`,
        'admin'
      );
    }

    // Update tracking steps
    const orderStatusSeq = ['Placed', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Delivered'];
    const targetIdx = orderStatusSeq.indexOf(status);

    if (targetIdx !== -1) {
      const nowStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
        ', ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

      order.trackingTimeline.forEach((step, idx) => {
        if (idx <= targetIdx) {
          step.completed = true;
          if (!step.date.includes('AM') && !step.date.includes('PM')) {
            step.date = nowStr;
          }
        } else {
          step.completed = false;
        }
      });
    }

    if (status === 'Delivered' && order.paymentMethod === 'cod') {
      order.paymentStatus = 'paid';
    }

    saveStore(store);
    res.json(order);
  });

  // Customer Return / Size Exchange Request
  app.post('/api/orders/:id/return', (req, res) => {
    const { reason } = req.body;
    const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    order.returnRequested = true;
    order.returnStatus = 'requested';
    order.returnReason = reason ? String(reason).trim() : 'Customer requested in-store return / size exchange';
    saveStore(store);
    res.json({
      success: true,
      order,
      message: `Exchange request registered. Please bring the garment with your Order ID or invoice to our store within ${BRAND_CONFIG.policies.returnWindowDays} calendar days (${BRAND_CONFIG.store.address}; Store hours: ${BRAND_CONFIG.store.hours}; Helpline / WhatsApp: ${BRAND_CONFIG.store.phone}).`,
    });
  });

  // Admin-protected: Delete (Archive) Single Order from active orders list
  app.delete('/api/orders/:id', requireAdmin, (req, res) => {
    const cleanId = String(req.params.id || '').trim().toUpperCase();
    if (!cleanId) {
      return res.status(400).json({ error: 'Valid Order ID is required' });
    }
    const order = store.orders.find((o) => o.id.toUpperCase() === cleanId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (!order.archivedAt) {
      order.archivedAt = new Date().toISOString();
      order.archivedBy = 'admin';
      saveStore(store);
    }
    res.json({
      success: true,
      order,
      message: `Order ${order.id} archived and removed from active orders list`,
    });
  });

  // Admin-protected: Restore an Archived/Deleted Order back to Active Orders
  app.post('/api/orders/:id/restore', requireAdmin, (req, res) => {
    const cleanId = String(req.params.id || '').trim().toUpperCase();
    const order = store.orders.find((o) => o.id.toUpperCase() === cleanId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (!order.archivedAt) {
      return res.status(400).json({ error: 'Order is already active' });
    }
    delete order.archivedAt;
    delete order.archivedBy;
    saveStore(store);
    res.json({
      success: true,
      order,
      message: `Order ${order.id} restored to active orders`,
    });
  });

  // Admin-protected: Permanently Delete an Archived Order while retaining tax & payment audit records
  app.delete('/api/orders/:id/permanent', requireAdmin, (req, res) => {
    const cleanId = String(req.params.id || '').trim().toUpperCase();
    const idx = store.orders.findIndex((o) => o.id.toUpperCase() === cleanId);
    if (idx === -1) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const target = store.orders[idx];
    if (!target.archivedAt) {
      return res.status(400).json({
        error: 'Only archived orders can be permanently deleted. Archive the order first.',
      });
    }

    if (!Array.isArray(store.orderTaxRetention)) store.orderTaxRetention = [];
    if (!store.orderTaxRetention.some((r) => r.orderId.toUpperCase() === target.id.toUpperCase())) {
      store.orderTaxRetention.unshift({
        orderId: target.id,
        invoiceNumber: target.invoiceNumber,
        orderDate: target.createdAt,
        subtotal: target.subtotal || 0,
        discount: target.discount || 0,
        taxes: target.taxes || 0,
        total: target.total || 0,
        paymentMethod: target.paymentMethod,
        paymentStatus: target.paymentStatus,
        razorpayPaymentId: target.razorpayPaymentId,
        archivedAt: target.archivedAt,
        permanentlyDeletedAt: new Date().toISOString(),
        deletedBy: 'admin',
      });
    }

    store.orders.splice(idx, 1);
    saveStore(store);
    res.json({
      success: true,
      deletedId: target.id,
      taxRetentionRecorded: true,
      message: `Order ${target.id} permanently deleted. Financial and tax records retained.`,
    });
  });

  // =========================================================================
  // 5. CONTACT & CUSTOMER SUPPORT
  // =========================================================================
  app.post('/api/contact', (req, res) => {
    const { name, email, phone, subject, message } = req.body;
    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Name, email, and message are required' });
    }
    const newMessage: ContactMessage = {
      id: `msg-${Date.now()}`,
      name: String(name).trim().slice(0, 100),
      email: String(email).trim().toLowerCase().slice(0, 100),
      phone: phone ? String(phone).trim().slice(0, 30) : undefined,
      subject: subject ? String(subject).trim().slice(0, 150) : 'General Styling Inquiry',
      message: String(message).trim().slice(0, 2000),
      status: 'new',
      createdAt: new Date().toISOString(),
    };
    store.contacts.unshift(newMessage);
    saveStore(store);
    res.status(201).json({ success: true, messageId: newMessage.id });
  });

  // Admin-protected: Review Contact Messages
  app.get('/api/contact', requireAdmin, (_req, res) => {
    res.json(store.contacts);
  });

  // Admin-protected: Update Contact Message Status
  app.patch('/api/contact/:id', requireAdmin, (req, res) => {
    const { status } = req.body;
    const msg = store.contacts.find((c) => c.id === req.params.id);
    if (!msg) {
      return res.status(404).json({ error: 'Inquiry not found' });
    }
    if (status && ['new', 'in_progress', 'resolved'].includes(status)) {
      msg.status = status;
      saveStore(store);
    }
    res.json({ success: true, message: msg });
  });

  // Admin-protected: Quick Product Stock Update
  app.patch('/api/products/:id/stock', requireAdmin, (req, res) => {
    const { sizes } = req.body;
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    if (Array.isArray(sizes)) {
      product.sizes = sizes;
      saveStore(store);
    }
    res.json({ success: true, product });
  });

  // Admin-protected: Customer Intelligence & Directory
  app.get('/api/admin/customers', requireAdmin, (_req, res) => {
    const customerMap = new Map<string, {
      name: string;
      email: string;
      phone: string;
      city: string;
      state: string;
      totalOrders: number;
      totalSpent: number;
      lastOrderDate: string;
      isSubscriber: boolean;
    }>();

    // Aggregate from orders
    for (const order of store.orders) {
      const email = order.customer.email.toLowerCase().trim();
      if (!customerMap.has(email)) {
        customerMap.set(email, {
          name: order.customer.name,
          email,
          phone: order.customer.phone,
          city: order.shippingAddress.city,
          state: order.shippingAddress.state,
          totalOrders: 1,
          totalSpent: order.paymentStatus === 'paid' ? order.total : 0,
          lastOrderDate: order.createdAt,
          isSubscriber: store.newsletterSubscribers.includes(email),
        });
      } else {
        const existing = customerMap.get(email)!;
        existing.totalOrders += 1;
        if (order.paymentStatus === 'paid') {
          existing.totalSpent += order.total;
        }
        if (new Date(order.createdAt) > new Date(existing.lastOrderDate)) {
          existing.lastOrderDate = order.createdAt;
        }
      }
    }

    // Add newsletter-only subscribers who haven't ordered yet
    for (const subEmail of store.newsletterSubscribers) {
      const email = subEmail.toLowerCase().trim();
      if (!customerMap.has(email)) {
        customerMap.set(email, {
          name: email.split('@')[0],
          email,
          phone: 'N/A',
          city: 'India',
          state: 'India',
          totalOrders: 0,
          totalSpent: 0,
          lastOrderDate: 'Newsletter Member',
          isSubscriber: true,
        });
      }
    }

    const customers = Array.from(customerMap.values()).sort((a, b) => b.totalSpent - a.totalSpent);
    res.json(customers);
  });

  // =========================================================================
  // 6. NEWSLETTER
  // =========================================================================
  app.post('/api/newsletter', (req, res) => {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!store.newsletterSubscribers.includes(cleanEmail)) {
      store.newsletterSubscribers.push(cleanEmail);
      saveStore(store);
    }
    res.json({ success: true, message: 'Welcome to StitchwellLane style privileges and atelier releases.' });
  });

  // =========================================================================
  // 7. ADMIN DASHBOARD STATS
  // =========================================================================
  app.get('/api/admin/stats', requireAdmin, (_req, res) => {
    const activeOrders = store.orders.filter((o) => !o.archivedAt);
    const totalOrders = activeOrders.length;
    const paidOrders = activeOrders.filter((o) => o.paymentStatus === 'paid');
    const pendingOrders = activeOrders.filter((o) => o.paymentStatus !== 'paid');
    const totalRevenue = paidOrders.reduce((acc, o) => acc + o.total, 0);
    const avgOrderValue = paidOrders.length > 0 ? Math.round(totalRevenue / paidOrders.length) : 0;
    const lowStockProducts = store.products.filter((p) =>
      p.sizes.some((s) => s.stock < 5)
    );

    // Calculate unique customer count
    const uniqueEmails = new Set<string>();
    store.orders.forEach((o) => uniqueEmails.add(o.customer.email.toLowerCase()));

    // Top selling products calculation
    const salesCountMap = new Map<string, { product: Product; unitsSold: number; revenue: number }>();
    for (const order of activeOrders) {
      if (order.paymentStatus === 'paid') {
        for (const item of order.items) {
          const pid = item.product.id;
          if (!salesCountMap.has(pid)) {
            salesCountMap.set(pid, { product: item.product, unitsSold: item.quantity, revenue: item.unitPrice * item.quantity });
          } else {
            const entry = salesCountMap.get(pid)!;
            entry.unitsSold += item.quantity;
            entry.revenue += item.unitPrice * item.quantity;
          }
        }
      }
    }
    const topSelling = Array.from(salesCountMap.values())
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 5);

    // Sales aggregated by last 7 days
    const last7Days: { date: string; revenue: number; orders: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateKey = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      const dayOrders = activeOrders.filter((o) => {
        try {
          const od = new Date(o.createdAt);
          return od.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) === dateKey;
        } catch {
          return false;
        }
      });
      const dayRev = dayOrders
        .filter((o) => o.paymentStatus === 'paid')
        .reduce((sum, o) => sum + o.total, 0);
      last7Days.push({ date: dateKey, revenue: dayRev, orders: dayOrders.length });
    }

    res.json({
      totalOrders,
      paidOrdersCount: paidOrders.length,
      pendingOrdersCount: pendingOrders.length,
      totalRevenue,
      avgOrderValue,
      totalProducts: store.products.length,
      lowStockCount: lowStockProducts.length,
      lowStockProducts: lowStockProducts.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        sizes: p.sizes,
      })),
      recentOrders: activeOrders.slice(0, 8),
      totalCustomers: uniqueEmails.size,
      totalSubscribers: store.newsletterSubscribers.length,
      pendingInquiries: store.contacts.filter((c) => c.status === 'new').length,
      topSelling,
      salesByDay: last7Days,
    });
  });

  // =========================================================================
  // 8. GEMINI AI ATELIER STYLING CONCIERGE
  // =========================================================================
  app.post('/api/ai/style-advisor', async (req, res) => {
    const { prompt, productId } = req.body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Please share your styling, occasion, or fit question.' });
    }

    const cleanPrompt = prompt.trim().slice(0, 500);

    // Optional context from catalog
    let garmentContext = '';
    if (productId) {
      const prod = store.products.find((p) => p.id === productId || p.slug === productId);
      if (prod) {
        garmentContext = `
Featured Garment: "${prod.name}"
Category: ${prod.category} (${prod.gender})
Fabric: ${prod.fabricComposition}
Occasion: ${prod.occasion}
Available Colors: ${prod.colors.map((c) => c.name).join(', ')}
Price: ₹${prod.price.toLocaleString('en-IN')}
Description: ${prod.description}
`;
      }
    }

    // If Gemini API Key is configured in environment
    if (GEMINI_API_KEY) {
      try {
        const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
        const systemInstruction = `You are the master tailoring and wardrobe consultant at StitchwellLane, an Indian luxury minimalist apparel atelier.
Your expertise is in natural fabrics (Normandy flax linen, organic Supima cotton, mulberry silk, Merino wool), tailored silhouettes, and understated Indian styling for contemporary life, festive occasions, and tropical weather.
Guidelines:
1. Provide concise, sophisticated, and practical styling advice (2-3 brief paragraphs).
2. Recommend appropriate shoe choices (e.g. leather loafers, Kolhapuris, minimalist white sneakers, strappy mules), accessories, and layer pairings.
3. Keep the tone warm, refined, editorial, and poised. Always use Indian Rupee (₹ INR) when mentioning monetary values.`;

        const fullPrompt = `${systemInstruction}\n\n${garmentContext ? `Customer is viewing this garment:\n${garmentContext}\n\n` : ''}Customer Question: "${cleanPrompt}"\n\nAtelier Stylist Advice:`;

        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: fullPrompt,
        });

        const replyText = response.text;
        if (replyText) {
          return res.json({
            success: true,
            advice: replyText.trim(),
            source: 'gemini',
          });
        }
      } catch (err: any) {
        console.warn('Gemini API call failed, falling back to curated atelier advice:', err.message);
      }
    }

    // Curated high-fashion fallback intelligence when Gemini API key is unset or rate limited
    const curatedReplies: Record<string, string> = {
      linen: `For our Normandy flax linen, we recommend pairing with relaxed single-pleated charcoal or ivory trousers. In the warmer Indian months, roll the cuffs once and ground the look with Belgian suede loafers or handcrafted leather Peshawari sandals. Avoid over-ironing — linen's natural relaxed texture is its greatest hallmark of quiet luxury.`,
      festive: `For celebration and festive occasions, pair raw silk with antique gold accents and tailored tapered trousers in ecru or deep olive. An unstructured silk or linen Nehru jacket layered over top creates refined ceremony poise without stiffness.`,
      dress: `Our draped dresses are designed for graceful movement. For evening galas or gallery dinners, style with sculptural brass earrings, an unadorned leather clutch, and understated strappy heels. For daytime affairs, slip into woven slides and a wide-brim sunhat.`,
      office: `For sharp boardroom or studio dressing, tuck our crisp button-down into high-waist pleated wool trousers. Finish with a slim Italian leather belt and minimal silver timepiece for effortless executive poise.`,
      default: `At StitchwellLane, our wardrobe philosophy centers on timeless proportion and pure natural handfeel. Pair this piece with neutral earth tones — ivory, stone beige, or muted forest olive. For tailored fit advice, our ${BRAND_CONFIG.seller.city} atelier team is always pleased to offer personalized sizing assistance.`,
    };

    let selectedAdvice = curatedReplies.default;
    const lowerPrompt = cleanPrompt.toLowerCase();
    if (lowerPrompt.includes('linen') || garmentContext.toLowerCase().includes('linen')) {
      selectedAdvice = curatedReplies.linen;
    } else if (lowerPrompt.includes('festive') || lowerPrompt.includes('kurta') || garmentContext.toLowerCase().includes('festive') || garmentContext.toLowerCase().includes('ethnic')) {
      selectedAdvice = curatedReplies.festive;
    } else if (lowerPrompt.includes('dress') || garmentContext.toLowerCase().includes('dress')) {
      selectedAdvice = curatedReplies.dress;
    } else if (lowerPrompt.includes('office') || lowerPrompt.includes('work') || garmentContext.toLowerCase().includes('office')) {
      selectedAdvice = curatedReplies.office;
    }

    res.json({
      success: true,
      advice: selectedAdvice,
      source: 'atelier_curated',
    });
  });

  // =========================================================================
  // PERSONAL PRODUCT CODE, SUPPLIER, BATCH, INVENTORY & REPORTS (ADMIN ONLY)
  // =========================================================================

  // Next auto-generated unique SKU (structured: SL-[GENDER]-[CATEGORY]-[SEQUENCE], e.g. SL-W-KS-0001)
  app.get('/api/admin/sku/next', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const gender = req.query.gender ? String(req.query.gender) : 'women';
    const category = req.query.category ? String(req.query.category) : 'festive-kurtas';
    const sku = generateStructuredSku(store.products, gender, category, store.purchaseBatches);
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.json({
      sku,
      legacySku: generateNextSku(store.products, store.purchaseBatches),
      mode: 'auto',
      format: 'SL-[GENDER]-[CATEGORY]-[SEQUENCE]',
      gender,
      category,
    });
  });

  // Check if SKU or barcode is already taken
  app.get('/api/admin/sku/check', requireAdmin, (req, res) => {
    const code = normalizeSku(String(req.query.sku || ''));
    const excludeId = req.query.excludeId ? String(req.query.excludeId) : undefined;
    if (!code) return res.status(400).json({ error: 'sku query param required' });
    const dup = findDuplicateSkuProduct(store.products, code, excludeId);
    res.json({
      sku: code,
      available: !dup,
      conflictProduct: dup ? { id: dup.id, name: dup.name, sku: dup.sku } : null,
    });
  });

  // Suppliers CRUD
  app.get('/api/admin/suppliers', requireAdmin, (_req, res) => {
    ensureInventoryCollections(store);
    const enriched = store.suppliers!.map((s) => {
      const allBatches = store.purchaseBatches!.filter((b) => b.supplierId === s.id);
      const activeBatches = allBatches.filter((b) => b.status !== 'cancelled');
      const totalUnits = activeBatches.reduce((acc, b) => acc + b.quantityPurchased, 0);
      const totalSpend = Math.round(activeBatches.reduce((acc, b) => acc + b.totalLandedCost, 0) * 100) / 100;
      const totalPaid = Math.round(
        activeBatches.reduce((acc, b) => acc + getBatchPaidAndOutstanding(b).paidAmount, 0) * 100
      ) / 100;
      const totalOutstanding = Math.round(
        activeBatches.reduce((acc, b) => acc + getBatchPaidAndOutstanding(b).outstanding, 0) * 100
      ) / 100;
      const lastPurchaseDate = activeBatches
        .map((b) => b.purchaseDate)
        .sort()
        .reverse()[0] || null;
      return {
        ...s,
        batchCount: allBatches.length,
        activeBatchCount: activeBatches.length,
        totalUnitsPurchased: totalUnits,
        totalPurchaseSpend: totalSpend,
        totalPaid,
        totalOutstanding,
        lastPurchaseDate,
      };
    });
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.json(enriched);
  });

  app.post('/api/admin/suppliers', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const { name, shopName, marketLocation, mobile, whatsapp, address, city, state, gstNumber, notes } = req.body;
    if (!name || !shopName || !mobile) {
      return res.status(400).json({ error: 'Supplier name, shop/market name, and mobile number are required' });
    }
    const cleanGst = gstNumber ? String(gstNumber).trim().toUpperCase() : '';
    if (cleanGst && !/^[0-9A-Z]{15}$/.test(cleanGst)) {
      return res.status(400).json({ error: 'GSTIN must be 15 alphanumeric characters (or leave blank).' });
    }
    const nowIso = new Date().toISOString();
    const supplier: Supplier = {
      id: generateNextSupplierId(store.suppliers!),
      name: String(name).trim(),
      shopName: String(shopName).trim(),
      marketLocation: String(marketLocation || address || shopName).trim(),
      mobile: String(mobile).trim(),
      whatsapp: whatsapp ? String(whatsapp).trim() : String(mobile).trim(),
      address: String(address || marketLocation || '').trim(),
      city: String(city || 'Surat').trim(),
      state: String(state || 'Gujarat').trim(),
      gstNumber: cleanGst || undefined,
      notes: notes ? String(notes).trim() : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.suppliers!.unshift(supplier);
    saveStore(store);
    res.status(201).json(supplier);
  });

  app.put('/api/admin/suppliers/:id', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const idx = store.suppliers!.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Supplier not found' });
    const existing = store.suppliers![idx];
    const nextName = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
    const nextShop = req.body.shopName !== undefined ? String(req.body.shopName).trim() : existing.shopName;
    const nextMobile = req.body.mobile !== undefined ? String(req.body.mobile).trim() : existing.mobile;
    if (!nextName || !nextShop || !nextMobile) {
      return res.status(400).json({ error: 'Supplier name, shop/market name, and mobile number are required' });
    }
    const nextGst = req.body.gstNumber !== undefined ? String(req.body.gstNumber || '').trim().toUpperCase() : existing.gstNumber || '';
    if (nextGst && !/^[0-9A-Z]{15}$/.test(nextGst)) {
      return res.status(400).json({ error: 'GSTIN must be 15 alphanumeric characters (or leave blank).' });
    }
    const updated: Supplier = {
      ...existing,
      name: nextName,
      shopName: nextShop,
      marketLocation: req.body.marketLocation !== undefined ? String(req.body.marketLocation || '').trim() : existing.marketLocation,
      mobile: nextMobile,
      whatsapp: req.body.whatsapp !== undefined ? String(req.body.whatsapp || nextMobile).trim() : existing.whatsapp,
      address: req.body.address !== undefined ? String(req.body.address || '').trim() : existing.address,
      city: req.body.city !== undefined ? String(req.body.city || 'Surat').trim() : existing.city,
      state: req.body.state !== undefined ? String(req.body.state || 'Gujarat').trim() : existing.state,
      gstNumber: nextGst || undefined,
      notes: req.body.notes !== undefined ? String(req.body.notes || '').trim() || undefined : existing.notes,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    store.suppliers![idx] = updated;
    saveStore(store);
    res.json(updated);
  });

  app.delete('/api/admin/suppliers/:id', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const idx = store.suppliers!.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Supplier not found' });
    store.suppliers!.splice(idx, 1);
    saveStore(store);
    res.json({ success: true });
  });

  // Purchase Batches (preserves full multi-supplier/multi-price history per SKU)
  app.get('/api/admin/batches', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    let list = [...store.purchaseBatches!].sort(
      (a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt)
    );
    if (req.query.productId) {
      list = list.filter((b) => b.productId === req.query.productId);
    }
    if (req.query.supplierId) {
      list = list.filter((b) => b.supplierId === req.query.supplierId);
    }
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.json(list);
  });

  app.post('/api/admin/batches', requireAdmin, (req, res) => {
    try {
      const batch = createPurchaseBatch(store, req.body, 'admin');
      saveStore(store);
      res.status(201).json(batch);
    } catch (err: any) {
      const msg = err?.message || 'Failed to record purchase batch';
      res.status(msg.includes('Duplicate batch') ? 409 : 400).json({ error: msg });
    }
  });

  const handleBatchUpdate = (req: express.Request, res: express.Response) => {
    try {
      const body = req.body || {};
      const isCostOnly =
        (body.buyPerPc !== undefined || body.extra !== undefined) &&
        body.quantityPurchased === undefined &&
        body.gstRate === undefined &&
        body.gstAmount === undefined &&
        body.supplierId === undefined &&
        body.supplierProductCode === undefined &&
        body.purchaseDate === undefined &&
        body.invoiceNumber === undefined &&
        body.paymentStatus === undefined &&
        body.paidAmount === undefined &&
        body.notes === undefined;

      const result = isCostOnly
        ? updatePurchaseBatchCosts(
            store,
            req.params.id,
            {
              buyPerPc: body.buyPerPc,
              extra: body.extra,
              expectedVersion: body.expectedVersion,
            },
            'admin'
          )
        : updatePurchaseBatch(store, req.params.id, body, 'admin');

      if (result.edits.length > 0) {
        saveStore(store);
      }
      res.json(result);
    } catch (err: any) {
      if (err instanceof BatchVersionConflictError) {
        return res.status(409).json({
          error: err.message,
          code: 'VERSION_CONFLICT',
          currentBatch: err.currentBatch,
        });
      }
      const msg = err?.message || 'Failed to update batch';
      res.status(msg === 'Purchase batch not found' ? 404 : 400).json({ error: msg });
    }
  };

  app.patch('/api/admin/batches/:id', requireAdmin, handleBatchUpdate);
  app.put('/api/admin/batches/:id', requireAdmin, handleBatchUpdate);

  app.post('/api/admin/batches/:id/items', requireAdmin, (req, res) => {
    try {
      const result = addProductToPurchaseBatch(store, req.params.id, req.body || {}, 'admin');
      saveStore(store);
      res.status(201).json(result);
    } catch (err: any) {
      const msg = err?.message || 'Failed to add product to batch';
      res.status(msg === 'Purchase batch not found' ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/admin/batches/:id/cancel', requireAdmin, (req, res) => {
    try {
      const batch = cancelPurchaseBatch(store, req.params.id, req.body?.reason || 'Cancelled by admin', 'admin');
      saveStore(store);
      res.json({ success: true, batch });
    } catch (err: any) {
      const msg = err?.message || 'Failed to cancel batch';
      res.status(msg === 'Purchase batch not found' ? 404 : 400).json({ error: msg });
    }
  });

  app.get('/api/admin/batches/:id/invoice.pdf', requireAdmin, async (req, res) => {
    try {
      ensureInventoryCollections(store);
      const batch = store.purchaseBatches!.find((b) => b.id === req.params.id);
      if (!batch) return res.status(404).json({ error: 'Purchase batch not found' });
      const supplier = store.suppliers!.find((s) => s.id === batch.supplierId) || null;
      const pdfBuf = await generatePurchaseBatchInvoicePdfBuffer(batch, supplier);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Content-Disposition', `inline; filename="Purchase-${batch.id}.pdf"`);
      res.send(pdfBuf);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to generate purchase invoice PDF' });
    }
  });

  app.get('/api/admin/purchases/export/excel', requireAdmin, (_req, res) => {
    try {
      ensureInventoryCollections(store);
      const buf = generateSuppliersExcelBuffer(store.suppliers!, store.purchaseBatches!, store.batchCostEdits || []);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Content-Disposition', 'attachment; filename="Stitchwelllane-Suppliers-Purchases.xlsx"');
      res.send(buf);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to export Excel report' });
    }
  });

  app.get('/api/admin/purchases/export/pdf', requireAdmin, async (req, res) => {
    try {
      const type = (String(req.query.type || 'purchaseCostReport') === 'supplierWisePurchase'
        ? 'supplierWisePurchase'
        : 'purchaseCostReport') as ReportTypeKey;
      const bundle = buildReportsBundle(store);
      const pdfBuf = await generateAdminReportPdfBuffer(type, bundle);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
      res.setHeader('Content-Disposition', `attachment; filename="Stitchwelllane-${type}.pdf"`);
      res.send(pdfBuf);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to export PDF report' });
    }
  });

  app.get('/api/admin/batches/audit', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    let edits = [...(store.batchCostEdits || [])];
    if (req.query.batchId) {
      edits = edits.filter((e) => e.batchId === req.query.batchId);
    }
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.json(edits);
  });

  app.delete('/api/admin/batches/:id', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const idx = store.purchaseBatches!.findIndex((b) => b.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Purchase batch not found' });
    const [removed] = store.purchaseBatches!.splice(idx, 1);
    if (removed.status !== 'cancelled' && removed.remainingQuantity > 0) {
      try {
        recordInventoryMovement(
          store,
          {
            productId: removed.productId,
            type: 'adjustment',
            quantity: -removed.remainingQuantity,
            reason: `Removed batch ${removed.id}`,
          },
          'admin'
        );
      } catch {
        // Product may already be deleted
      }
    }
    // Reverse any extra item line stock if still remaining & active
    if (removed.status !== 'cancelled') {
      for (const item of removed.items || []) {
        if (item.remainingQuantity > 0) {
          try {
            recordInventoryMovement(
              store,
              {
                productId: item.productId,
                type: 'adjustment',
                quantity: -item.remainingQuantity,
                size: item.size,
                reason: `Removed batch ${removed.id} line ${item.productCode}`,
              },
              'admin'
            );
          } catch {
            // ignore
          }
        }
      }
    }
    store.batchCostEdits!.unshift({
      id: `EDIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      batchId: removed.id,
      field: 'status',
      oldValue: removed.status || 'active',
      newValue: 'deleted',
      editedAt: new Date().toISOString(),
      editedBy: 'admin',
      note: `Deleted batch ${removed.id} (${removed.productCode}, ₹${removed.totalLandedCost})`,
    });
    saveStore(store);
    res.json({ success: true });
  });

  // Instant Product Finder (search by SKU, Name, Supplier, Shop, Mobile, Barcode + filters)
  app.get('/api/admin/finder', requireAdmin, (req, res) => {
    ensureInventoryCollections(store);
    const results = buildProductFinderResults(store, {
      q: req.query.q ? String(req.query.q) : undefined,
      supplierId: req.query.supplierId ? String(req.query.supplierId) : undefined,
      city: req.query.city ? String(req.query.city) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
      dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
      dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
      stockStatus: (req.query.stockStatus as any) || 'all',
    });
    res.json({
      count: results.length,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      results,
    });
  });

  // Inventory Management Summary & Movement Ledger
  app.get('/api/admin/inventory/summary', requireAdmin, (_req, res) => {
    ensureInventoryCollections(store);
    const items = store.products.map((p) => {
      const avail = totalProductStock(p);
      const batches = store.purchaseBatches!.filter((b) => b.productId === p.id);
      return {
        product: p,
        availableStock: avail,
        lowStock: avail > 0 && avail <= LOW_STOCK_THRESHOLD,
        outOfStock: avail <= 0,
        batchCount: batches.length,
        batches,
      };
    });
    res.json({
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      lowStockCount: items.filter((i) => i.lowStock).length,
      outOfStockCount: items.filter((i) => i.outOfStock).length,
      totalUnitsInStock: items.reduce((acc, i) => acc + i.availableStock, 0),
      items,
      movements: [...store.stockMovements!].slice(0, 200),
    });
  });

  app.post('/api/admin/inventory/movement', requireAdmin, (req, res) => {
    try {
      const mov = recordInventoryMovement(store, req.body, 'admin');
      saveStore(store);
      res.status(201).json(mov);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to record stock movement' });
    }
  });

  // Admin Return Decision (Approve / Restock / Reject) with idempotent stock restock
  app.post('/api/admin/orders/:id/return-decision', requireAdmin, (req, res) => {
    const order = store.orders.find((o) => o.id.toUpperCase() === req.params.id.toUpperCase());
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const decision = String(req.body.decision || '').toLowerCase();
    const note = req.body.note ? String(req.body.note).trim() : '';
    if (!['approved', 'restocked', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be approved, restocked, or rejected' });
    }
    order.returnRequested = true;
    order.returnStatus = decision as Order['returnStatus'];
    if (decision === 'restocked') {
      restoreStockForOrder(
        store,
        order,
        'customer_return',
        note || `Customer return restocked for Order ${order.id}`,
        'admin'
      );
    }
    saveStore(store);
    res.json({ success: true, order });
  });

  // Profit Settings (Admin Only)
  app.get('/api/admin/profit-settings', requireAdmin, (_req, res) => {
    res.json(sanitizeProfitSettings(store.profitSettings || DEFAULT_PROFIT_SETTINGS));
  });

  app.put('/api/admin/profit-settings', requireAdmin, (req, res) => {
    const next = sanitizeProfitSettings({
      ...req.body,
      updatedAt: new Date().toISOString(),
    });
    store.profitSettings = next;
    saveStore(store);
    res.json(next);
  });

  // Purchase & Profit Reports JSON + PDF Export
  app.get('/api/admin/reports', requireAdmin, (req, res) => {
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : undefined;
    const dateTo = req.query.dateTo ? String(req.query.dateTo) : undefined;
    const bundle = buildReportsBundle(store, dateFrom, dateTo);
    res.json(bundle);
  });

  app.get('/api/admin/reports/export/pdf', requireAdmin, async (req, res) => {
    try {
      const reportType = (String(req.query.type || 'productProfitReport') as ReportTypeKey);
      const validTypes: ReportTypeKey[] = [
        'supplierWisePurchase',
        'productWisePurchase',
        'purchaseCostReport',
        'salesReport',
        'productProfitReport',
        'stockValuation',
        'monthlyPurchaseSummary',
        'monthlySalesSummary',
      ];
      if (!validTypes.includes(reportType)) {
        return res.status(400).json({ error: 'Invalid report type' });
      }
      const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : undefined;
      const dateTo = req.query.dateTo ? String(req.query.dateTo) : undefined;
      const bundle = buildReportsBundle(store, dateFrom, dateTo);
      const pdfBuffer = await generateAdminReportPdfBuffer(reportType, bundle);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Stitchwelllane-${reportType}.pdf"`);
      res.send(pdfBuffer);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to generate report PDF' });
    }
  });

  // =========================================================================
  // STATIC ASSETS (/images)
  // =========================================================================
  app.use('/images', express.static(path.join(__dirname, 'public', 'images')));

  return app;
}

export async function startServer() {
  const app = await createApp();

  // =========================================================================
  // VITE DEV MIDDLEWARE / STATIC ASSETS
  // =========================================================================
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const tailwindcss = (await import('@tailwindcss/vite')).default;
    const vite = await createViteServer({
      configFile: false,
      cacheDir: path.resolve(process.env.TEMP || os.tmpdir(), 'swl-vite'),
      plugins: [react(), tailwindcss()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        },
      },
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StitchwellLane backend running on http://0.0.0.0:${PORT}`);
  });

  return app;
}

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    console.error('Failed to start StitchwellLane server:', err);
    process.exit(1);
  });
}
