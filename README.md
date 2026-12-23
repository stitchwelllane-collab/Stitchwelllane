# StitchwellLane — Luxury Minimalist Indian Apparel Atelier

StitchwellLane is a contemporary Indian fashion e-commerce storefront and atelier management system for men and women. Built around enduring craftsmanship, natural fibers (Normandy flax linen, organic Supima cotton, mulberry silk, Merino wool blends), and tailored proportions for modern Indian living.

---

## Technical Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide React icons, Motion animations.
- **Backend**: Express 4 with `tsx`, RESTful architecture, typed contracts.
- **Payment Gateway**: Razorpay Checkout SDK for INR (₹) transactions with server-side HMAC-SHA256 signature verification and a safe sandbox test simulator.
- **AI Integration**: Google Gemini SDK (`@google/genai`) powering the Atelier Styling Concierge for fit, pairing, and occasion consultation.
- **Data Persistence**: Atomic JSON persistence under `.data/store.json` with safe temp-file swap to prevent corruption, with ready schema for PostgreSQL / MongoDB migration.
- **Typography & Aesthetics**: Warm ivory (`#FAF8F5`), deep charcoal (`#181818`), forest olive (`#344036`), editorial Cormorant Garamond headings, and Plus Jakarta Sans UI typography.

---

## Core System Features

### 1. Storefront & Editorial Shopping
- **Hero & Curated Collections**: Autumn / Winter atelier releases, Shop by Category, Best Sellers, New Arrivals, and Shop by Occasion (Casual, Office, Festive, Party, Everyday, Seasonal).
- **Product Details & PDP**:
  - Image galleries with high-definition zoom and natural lighting preview.
  - Indian Rupee (₹ INR) pricing, original MRP, and transparent discount percentages.
  - Detailed fabric composition, GSM specifications, and garment care instructions.
  - Interactive Size Guide modal with imperial (inches) and metric (cm) switch.
  - Dynamic 6-digit Indian PIN code delivery checker with transit estimates.
  - Verified customer reviews with rating distributions and submission workflow.
  - **Atelier Style Concierge**: Google Gemini-powered wardrobe consultant recommending shoe pairings, layers, and occasion fits.

### 2. Cart, Indian Checkout & Pricing Engine
- **Persistent Cart Drawer**: Stored in `localStorage` with real-time subtotal, free shipping progress bar (unlocked at ₹1,499+), and promo coupon input.
- **Multi-step Indian Checkout**:
  - Validated customer contact information (Name, Email, 10-digit Indian Mobile).
  - Indian shipping address validation (Street, City, State, 6-digit PIN code).
  - Delivery method selection: Complimentary Standard Delivery vs. Priority Express Air (₹149).
  - Transparent breakdown: Subtotal, Coupon Savings, Delivery, 5% Apparel GST, and Total.
  - Payment method selection: Razorpay (Prepaid UPI / Cards / Net Banking) or Cash on Delivery (COD).

### 3. Payment Gateway Security (Razorpay)
- **Zero Client Trust**: All order prices, discounts, delivery fees, and taxes are strictly recalculated on the backend using catalog data.
- **Order Pre-Creation**: Server issues unique Razorpay orders with paise conversion.
- **Cryptographic Signature Verification**: Uses constant-time HMAC-SHA256 comparison (`crypto.timingSafeEqual`) on `${order_id}|${payment_id}`.
- **Test vs. Live Modes**:
  - In production (`NODE_ENV=production`), live Razorpay credentials are mandatory.
  - In development, an integrated sandbox simulator allows end-to-end testing without real bank charges.
- **Replay Protection**: Verified payment sessions are atomically marked as redeemed upon order creation.

### Data storage
All products, orders, coupons, payments and uploaded product photos live in Postgres (`DATABASE_URL`).
Every API request reads the latest data, so admin edits show immediately on the website and in the
Flutter app (which uses the same `/api`). Without `DATABASE_URL` (local dev) data is kept in `.data/store.json`.

### 4. Admin Management Console (`/admin`)
- **Server-Side Token Authentication**: Protected by HMAC-signed session tokens (`requireAdmin` middleware) signed with a secret derived from the private admin password. Login = `ADMIN_USERNAME` + `ADMIN_PASSWORD` (Vercel env vars; login is disabled on Vercel until they are set).
- **Real-Time KPIs**: Gross paid INR revenue, total orders, average basket value, and catalog count.
- **Inventory Stock Control**: Low-stock alerts (&lt; 5 units), inline price and stock updates per size (S, M, L, XL), and garment deletion.
- **Fulfillment & Logistics**: Update status (`Placed`, `Confirmed`, `Processing`, `Shipped`, `Out for Delivery`, `Delivered`) and assign courier AWB tracking (Blue Dart, Delhivery, DTDC).
- **Coupon Management**: Create percentage or fixed discount coupons with minimum order constraints.
- **Customer Inquiry Review**: Inspect inquiries submitted via Customer Support.

### 5. Order Tracking & Returns
- **Logistics Status**: Real-time lookup by Order ID (`SWL-2026-XXXXX`) + Customer Contact (email or phone).
- **Interactive Timeline**: Visual status tracker with timestamps, courier partner, and expected delivery date.
- **7-Day Doorstep Returns / Exchanges**: One-click exchange requests with reason logging.

---

## Environment Configuration

Create a `.env` file in the project root (see [.env.example](.env.example)):

```bash
# Gemini AI API Key for styling advice
GEMINI_API_KEY="your_gemini_api_key"

# Application URL
APP_URL="http://localhost:3000"

# Server Port
PORT=3000

# Environment Mode: 'development' or 'production'
NODE_ENV="development"

# Database (required on Vercel) – Neon/Supabase Postgres connection string
DATABASE_URL=""

# Admin login
ADMIN_USERNAME="owner"
ADMIN_PASSWORD="choose-a-long-password"

# Razorpay Credentials (Optional for local testing; sandbox simulator is active by default)
RAZORPAY_KEY_ID=""
RAZORPAY_KEY_SECRET="your_secret_here"
```

---

## Development & Production Commands

```bash
# 1. Install dependencies
npm install

# 2. Typecheck with TypeScript
npm run lint

# 3. Build production bundle with Vite
npm run build

# 4. Start full-stack application (Express + Vite middleware)
npm run dev
# or in production:
npm start
```

Default application URL: `http://localhost:3000`  
Owner & Manager Portal: Click "Store Admin Portal" in the mobile navigation, or open `/admin` and sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`.

---

## Database Architecture & Scaling

For development and self-contained deployments, StitchwellLane uses an atomic JSON store (`.data/store.json`). Every write operation writes to a temporary file before renaming, eliminating file corruption risks.

For multi-instance or high-concurrency cloud production deployments:
1. **Relational (PostgreSQL)**: Map `products`, `orders`, `coupons`, and `contact_messages` to relational tables with foreign keys and row-level stock locks (`SELECT ... FOR UPDATE`).
2. **Document (MongoDB)**: The existing TypeScript data models in `src/types.ts` map 1:1 to MongoDB collections.

## Phone app (PWA)

The live site is now installable as a phone app (`public/manifest.webmanifest`, `public/sw.js`, `public/icons/`).
After deploying (HTTPS):
- **Android (Chrome):** open the site → ⋮ menu → *Install app*.
- **iPhone (Safari):** Share → *Add to Home Screen*.

`/api` calls and Razorpay are never cached. After changing the site, bump `VERSION` in `public/sw.js`.

## Changes in this version
- Prices are GST-inclusive: cart, checkout, server and invoices now show "Incl. GST (5%)" instead of adding 5% on top.
- Rating and review count come from the real reviews list; products with no reviews show "No reviews yet".
- Mobile header fits 360–375px screens (menu button no longer cut off).

## Before taking real orders
- Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (and `RAZORPAY_MODE`) in Vercel → Settings → Environment Variables.
  Only `RAZORPAY_WEBHOOK_SECRET` is set today, so online payment cannot start.
- Orders, products and payment sessions are saved to `/tmp` on Vercel, which is wiped on cold starts and not shared
  between server instances. Move the store to a database (e.g. Vercel Blob / Upstash Redis / Supabase) before launch.
- Replace the footer placeholders "[Studio / Atelier Address Line 1]" and "+91 [Phone / WhatsApp Number]".
