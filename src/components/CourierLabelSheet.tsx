import React, { useEffect, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { Order, SellerDetails } from '../types';
import { BRAND_CONFIG } from '../data/brandConfig';

interface CourierLabelSheetProps {
  order: Order;
  seller?: SellerDetails;
  className?: string;
}

const formatRs = (val: number) => {
  const safe = Number.isFinite(val) ? val : 0;
  return `Rs ${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatDocDate = (isoString?: string) => {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

/**
 * Exact 4 × 6 in (100 × 150 mm) portrait black-and-white thermal Courier Shipping Label sheet.
 * Mirrors src/server/labelPdf.ts typography and layout without any Tax Invoice table or GST breakdown.
 */
export const CourierLabelSheet: React.FC<CourierLabelSheetProps> = ({
  order,
  seller: sellerProp,
  className = '',
}) => {
  const seller = (sellerProp || order.seller || BRAND_CONFIG.seller) as SellerDetails;
  const sellerName = seller.legalName || seller.tradeName || BRAND_CONFIG.brandName;
  const tradeName = seller.tradeName || BRAND_CONFIG.brandName;
  const addr = order.shippingAddress;
  const awb = String(order.trackingNumber || '').trim();
  const courierName = String(order.courierName || '').trim() || tradeName;
  const serviceType: 'Normal' | 'Express' =
    order.serviceType || (order.deliveryMethod === 'express' ? 'Express' : 'Normal');
  const isCodCollect = order.paymentMethod === 'cod' && order.paymentStatus !== 'paid';

  const barcodeValue = awb || order.id;
  const qrPayload = awb
    ? `${order.id} | ${awb} | ${addr?.pincode || '-'}`
    : `${order.id} | ${addr?.pincode || '-'}`;

  const [barcodeDataUrl, setBarcodeDataUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!barcodeValue) {
      setBarcodeDataUrl('');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      JsBarcode(canvas, barcodeValue, {
        format: 'CODE128',
        displayValue: false,
        margin: 2,
        height: 52,
        width: 2,
        lineColor: '#000000',
        background: '#ffffff',
      });
      setBarcodeDataUrl(canvas.toDataURL('image/png'));
    } catch {
      setBarcodeDataUrl('');
    }
  }, [barcodeValue]);

  useEffect(() => {
    QRCode.toDataURL(qrPayload, {
      width: 160,
      margin: 1,
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [qrPayload]);

  const retLine1 = seller.returnAddressLine1 || seller.addressLine1;
  const retLine2 = seller.returnAddressLine2 || seller.addressLine2;
  const fullRetAddr = [retLine1, retLine2].filter(Boolean).join(', ') || '-';

  const cityState = [addr?.city, addr?.state].filter(Boolean).join(', ') || '-';
  const buyerCityLine = `${cityState}${addr?.pincode ? ` - ${addr.pincode}` : ''}`;
  const itemsSummary =
    (order.items || [])
      .map((it) => `${it.product?.sku || it.product?.name || '-'} (${it.size || '-'}) × ${it.quantity || 1}`)
      .join(', ') || '-';

  return (
    <div
      className={`label-print-sheet bg-white text-black font-sans box-border w-[100mm] h-[150mm] p-[2.2mm] mx-auto overflow-hidden ${className}`}
    >
      <div className="w-full h-full border-[1pt] border-black box-border p-[1.8mm] flex flex-col justify-between overflow-hidden">
        <div className="space-y-[1.8mm]">
          {/* 1. Courier + Destination PIN/City | COD/Prepaid Box */}
          <div className="flex items-start justify-between gap-[2mm]">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[12.5pt] font-bold text-black break-words">{courierName}</p>
              <p className="text-[9pt] text-neutral-900 mt-[0.5mm]">{serviceType} · Forward</p>
              <p className="text-[12pt] font-bold text-black mt-[0.8mm] break-words">
                {addr?.pincode || '-'} · {(addr?.city || '-').toUpperCase()}
              </p>
            </div>

            <div className="w-[36mm] shrink-0 border-[1.3pt] border-black px-[1.5mm] py-[1.4mm] text-center leading-tight">
              {isCodCollect ? (
                <>
                  <p className="text-[12pt] font-bold text-black">COD</p>
                  <p className="text-[9.5pt] font-bold text-black mt-[0.5mm] break-words">
                    Collect {formatRs(order.total)}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[11pt] font-bold text-black">PREPAID</p>
                  <p className="text-[9.5pt] font-bold text-black mt-[0.4mm]">Rs 0.00</p>
                  <p className="text-[7.5pt] text-neutral-900 mt-[0.2mm]">Do not collect</p>
                </>
              )}
            </div>
          </div>

          {/* 2. Code128 Barcode + AWB & Order ID */}
          <div className="text-center pt-[0.5mm]">
            {barcodeDataUrl && (
              <img
                src={barcodeDataUrl}
                alt={`Barcode ${barcodeValue}`}
                className="w-full h-[13.5mm] object-contain mx-auto"
              />
            )}
            <p className="text-[13pt] font-bold text-black leading-tight mt-[0.8mm] tracking-tight break-all">
              {awb ? `AWB: ${awb}` : `ORDER: ${order.id}`}
            </p>
            {awb && (
              <p className="text-[12pt] font-bold text-neutral-900 leading-tight mt-[0.4mm] break-all">
                Order: {order.id}
              </p>
            )}
          </div>

          <hr className="border-t-[0.8pt] border-neutral-800" />

          {/* 3. SHIP TO (Customer Name 16pt bold, Address 11pt) + QR Code */}
          <div className="flex items-start justify-between gap-[2mm]">
            <div className="min-w-0 flex-1 leading-[1.2]">
              <p className="text-[9pt] font-bold text-neutral-900 uppercase tracking-wide">SHIP TO:</p>
              <p className="text-[16pt] font-bold text-black mt-[0.5mm] break-words leading-[1.12]">
                {addr?.fullName || order.customer?.name || '-'}
              </p>
              <p className="text-[11pt] font-bold text-black mt-[0.8mm]">
                Ph: {addr?.phone || order.customer?.phone || '-'}
              </p>
              <p className="text-[11pt] text-neutral-900 mt-[0.6mm] break-words">
                {String(addr?.street || '').trim() || '-'}
              </p>
              {addr?.apartment?.trim() && (
                <p className="text-[11pt] text-neutral-900 break-words">{addr.apartment.trim()}</p>
              )}
              <p className="text-[11pt] font-bold text-black mt-[0.6mm] break-words">
                {buyerCityLine}
              </p>
            </div>

            <div className="w-[24mm] h-[24mm] shrink-0 pt-[0.5mm]">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR ${barcodeValue}`}
                  className="w-[24mm] h-[24mm] object-contain"
                />
              )}
            </div>
          </div>

          <hr className="border-t-[0.8pt] border-neutral-800" />

          {/* 4. Return Address & Seller Details */}
          <div className="grid grid-cols-[1fr_40mm] gap-[2.5mm] leading-[1.22]">
            <div className="min-w-0">
              <p className="text-[9pt] text-neutral-900">Return if undelivered:</p>
              <p className="text-[9.5pt] font-bold text-black break-words">{tradeName}</p>
              <p className="text-[9pt] text-neutral-900 break-words">{fullRetAddr}</p>
            </div>
            <div className="min-w-0">
              <p className="text-[9pt] text-neutral-900">Seller:</p>
              <p className="text-[9.5pt] font-bold text-black break-words">{sellerName}</p>
              <p className="text-[9pt] font-bold text-black break-all mt-[0.4mm]">
                GSTIN: {seller.gstin?.trim() || '-'}
              </p>
            </div>
          </div>

          <hr className="border-t-[0.7pt] border-neutral-800" />

          {/* 5. Compact Dispatch Reference & Items */}
          <div className="leading-[1.22] overflow-hidden">
            <p className="text-[9pt] font-bold text-black break-words">
              Inv: {order.invoiceNumber || '-'} · {formatDocDate(order.createdAt)}
              {order.packageWeightGrams ? ` · ${order.packageWeightGrams}g` : ''}
            </p>
            <p className="text-[9pt] text-neutral-900 mt-[0.6mm] line-clamp-3 break-words">
              Items: {itemsSummary}
            </p>
          </div>
        </div>

        {/* 6. Bottom Store Branding & Monochrome Logo */}
        <div className="border-t-[0.6pt] border-neutral-400 pt-[1.2mm] flex items-center justify-between gap-2 shrink-0">
          <span className="text-[9.5pt] font-bold uppercase tracking-wide text-black truncate">
            {tradeName}
          </span>
          <img
            src={seller.logoPath || '/images/stitchwell_lane_logo.jpg'}
            alt={tradeName}
            className="h-[6.5mm] w-auto object-contain grayscale shrink-0"
            onError={(e) => {
              (e.currentTarget as HTMLElement).style.display = 'none';
            }}
          />
        </div>
      </div>
    </div>
  );
};
