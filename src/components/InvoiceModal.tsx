import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, Printer, AlertCircle, Loader2, FileText, Truck, Files } from 'lucide-react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { Invoice, Order } from '../types';
import { BRAND_CONFIG } from '../data/brandConfig';
import { CourierLabelSheet } from './CourierLabelSheet';

export type PrintDocumentMode = 'invoice' | 'label' | 'both';

interface InvoiceModalProps {
  orderId: string;
  order?: Order;
  customerEmail?: string;
  adminToken?: string;
  enableBothDocs?: boolean;
  initialDoc?: PrintDocumentMode;
  onDownloadLabel?: () => Promise<void> | void;
  onDownloadBoth?: () => Promise<void> | void;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  orderId,
  order,
  customerEmail,
  adminToken,
  enableBothDocs = false,
  initialDoc = 'invoice',
  onDownloadLabel,
  onDownloadBoth,
  onClose,
}) => {
  const canShowLabel = Boolean(order && (adminToken || enableBothDocs));
  const [activeDoc, setActiveDoc] = useState<PrintDocumentMode>(canShowLabel ? initialDoc : 'invoice');
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [barcodeDataUrl, setBarcodeDataUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    setActiveDoc(canShowLabel ? initialDoc : 'invoice');
  }, [initialDoc, canShowLabel]);

  // Keep body marked while preview is open so even Ctrl+P prints only the isolated active document(s)
  useEffect(() => {
    document.body.classList.add('swl-has-print-portal');
    return () => {
      document.body.classList.remove('swl-has-print-portal');
      const existing = document.getElementById('swl-dynamic-page-style');
      if (existing) existing.remove();
    };
  }, []);

  // Dynamically align @page rule to the active document so single-document print previews
  // always open in the exact physical paper size (A4 portrait vs 100×150mm portrait).
  const applyPageRule = useCallback((mode: PrintDocumentMode) => {
    let styleEl = document.getElementById('swl-dynamic-page-style') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'swl-dynamic-page-style';
      document.head.appendChild(styleEl);
    }
    if (mode === 'label') {
      styleEl.textContent = '@page { size: 100mm 150mm; margin: 0; }';
    } else if (mode === 'invoice') {
      styleEl.textContent = '@page { size: 210mm 297mm; margin: 0; }';
    } else {
      // Named pages let modern Chromium/Edge size Page 1 = A4 and Page 2 = 100×150mm
      styleEl.textContent = `
        @page invoice_a4 { size: 210mm 297mm; margin: 0; }
        @page label_4x6 { size: 100mm 150mm; margin: 0; }
      `;
    }
  }, []);

  useEffect(() => {
    applyPageRule(activeDoc);
  }, [activeDoc, applyPageRule]);

  useEffect(() => {
    let isMounted = true;
    const fetchInvoice = async () => {
      setLoading(true);
      setError(null);
      try {
        const url = `/api/orders/${encodeURIComponent(orderId)}/invoice${
          customerEmail && !adminToken ? `?email=${encodeURIComponent(customerEmail)}` : ''
        }`;
        const headers: Record<string, string> = {};
        if (adminToken) {
          headers['Authorization'] = `Bearer ${adminToken}`;
        }
        if (customerEmail) {
          headers['X-Customer-Email'] = customerEmail;
        }

        const res = await fetch(url, { headers });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Failed to fetch invoice (${res.status})`);
        }
        const data = await res.json();
        if (isMounted) setInvoice(data);
      } catch (err: any) {
        if (isMounted) setError(err.message || 'Unable to load invoice.');
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchInvoice();
    return () => {
      isMounted = false;
    };
  }, [orderId, customerEmail, adminToken]);

  useEffect(() => {
    const codeText = (invoice?.invoiceNumber || invoice?.orderId || '').trim();
    if (!codeText) {
      setBarcodeDataUrl('');
      setQrDataUrl('');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      JsBarcode(canvas, codeText, {
        format: 'CODE128',
        displayValue: false,
        margin: 4,
        height: 44,
        width: 1.8,
        lineColor: '#000000',
        background: '#ffffff',
      });
      setBarcodeDataUrl(canvas.toDataURL('image/png'));
    } catch {
      setBarcodeDataUrl('');
    }
    QRCode.toDataURL(`${invoice?.invoiceNumber || codeText} | ${invoice?.orderId || codeText}`, {
      width: 140,
      margin: 1,
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [invoice?.invoiceNumber, invoice?.orderId]);

  const handleDownloadInvoicePdf = async () => {
    if (!invoice) return;
    setDownloading('invoice');
    try {
      const url = `/api/orders/${encodeURIComponent(orderId)}/invoice/pdf${
        customerEmail && !adminToken
          ? `?email=${encodeURIComponent(customerEmail)}&_t=${Date.now()}`
          : `?_t=${Date.now()}`
      }`;
      const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };
      if (adminToken) {
        headers['Authorization'] = `Bearer ${adminToken}`;
      }
      if (customerEmail) {
        headers['X-Customer-Email'] = customerEmail;
      }

      const res = await fetch(url, { headers, cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Failed to download invoice PDF.');
      }
      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `StitchwellLane-Tax-Invoice-${invoice.invoiceNumber || orderId}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      alert(err.message || 'Error downloading invoice PDF');
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadLabelPdf = async () => {
    if (!canShowLabel || !order) return;
    if (onDownloadLabel) {
      setDownloading('label');
      try {
        await onDownloadLabel();
      } finally {
        setDownloading(null);
      }
      return;
    }
    setDownloading('label');
    try {
      const params = new URLSearchParams();
      if (adminToken) {
        if (order.courierName?.trim()) params.set('courierName', order.courierName.trim());
        if (order.trackingNumber?.trim()) params.set('awb', order.trackingNumber.trim());
        if (order.serviceType) params.set('serviceType', order.serviceType);
      } else if (customerEmail) {
        params.set('email', customerEmail);
      }
      params.set('_t', String(Date.now()));
      const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };
      if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
      if (customerEmail) headers['X-Customer-Email'] = customerEmail;
      const basePath = adminToken
        ? `/api/admin/orders/${encodeURIComponent(order.id)}/label.pdf`
        : `/api/orders/${encodeURIComponent(order.id)}/label.pdf`;
      const res = await fetch(`${basePath}?${params.toString()}`, {
        headers,
        cache: 'no-store',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Failed to download courier label PDF.');
      }
      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `StitchwellLane-Courier-Label-${order.trackingNumber || order.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      alert(err.message || 'Error downloading courier label PDF');
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadBothPdf = async () => {
    if (!canShowLabel || !order) return;
    if (onDownloadBoth) {
      setDownloading('both');
      try {
        await onDownloadBoth();
      } finally {
        setDownloading(null);
      }
      return;
    }
    setDownloading('both');
    try {
      const params = new URLSearchParams();
      if (adminToken) {
        if (order.courierName?.trim()) params.set('courierName', order.courierName.trim());
        if (order.trackingNumber?.trim()) params.set('awb', order.trackingNumber.trim());
        if (order.serviceType) params.set('serviceType', order.serviceType);
      } else if (customerEmail) {
        params.set('email', customerEmail);
      }
      params.set('_t', String(Date.now()));
      const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };
      if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
      if (customerEmail) headers['X-Customer-Email'] = customerEmail;
      const basePath = adminToken
        ? `/api/admin/orders/${encodeURIComponent(order.id)}/documents.pdf`
        : `/api/orders/${encodeURIComponent(order.id)}/documents.pdf`;
      const res = await fetch(`${basePath}?${params.toString()}`, {
        headers,
        cache: 'no-store',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Failed to download combined PDF.');
      }
      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `StitchwellLane-Invoice-And-Label-${order.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      alert(err.message || 'Error downloading combined PDF');
    } finally {
      setDownloading(null);
    }
  };

  const handlePrint = (mode: PrintDocumentMode = activeDoc) => {
    const safeMode: PrintDocumentMode = canShowLabel ? mode : 'invoice';
    setActiveDoc(safeMode);
    applyPageRule(safeMode);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
      });
    });
  };

  const formatRs = (val: number) => {
    const safe = Number.isFinite(val) ? val : 0;
    return `Rs ${safe.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return '—';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const renderInvoiceSheet = (forPrint = false) => {
    if (!invoice) return null;
    const seller = invoice.seller || BRAND_CONFIG.seller;
    const shipRow = invoice.shippingChargesRow || {
      grossAmount: 0,
      discountAmount: 0,
      otherCharges: invoice.shippingFee || 0,
      taxableAmount: invoice.shippingFee || 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      cessAmount: 0,
      totalAmount: invoice.shippingFee || 0,
    };
    const showShippingRow = shipRow.totalAmount > 0 || invoice.shippingFee > 0;
    const totalQty = invoice.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
    const totalGross =
      invoice.items.reduce((s, it) => s + Number(it.grossAmount || 0), 0) +
      (showShippingRow ? shipRow.grossAmount : 0);
    const totalDisc =
      invoice.items.reduce((s, it) => s + Number(it.discountAmount || 0), 0) +
      (showShippingRow ? shipRow.discountAmount : 0);
    const totalOther =
      invoice.items.reduce((s, it) => s + Number(it.otherCharges || 0), 0) +
      (showShippingRow ? shipRow.otherCharges : 0);
    const totalTaxable =
      invoice.items.reduce((s, it) => s + Number(it.taxableAmount || 0), 0) +
      (showShippingRow ? shipRow.taxableAmount : 0);
    const totalCgst =
      invoice.items.reduce((s, it) => s + Number(it.cgstAmount || 0), 0) +
      (showShippingRow ? shipRow.cgstAmount : 0);
    const totalSgst =
      invoice.items.reduce((s, it) => s + Number(it.sgstAmount || 0), 0) +
      (showShippingRow ? shipRow.sgstAmount : 0);
    const totalIgst =
      invoice.items.reduce((s, it) => s + Number(it.igstAmount || 0), 0) +
      (showShippingRow ? shipRow.igstAmount : 0);
    const totalCess =
      invoice.items.reduce((s, it) => s + Number(it.cessAmount || 0), 0) +
      (showShippingRow ? shipRow.cessAmount : 0);

    return (
      <div
        className={`invoice-print-sheet bg-white text-black font-sans text-[11pt] leading-snug space-y-2.5 ${
          forPrint ? 'border-0 p-0' : 'border border-neutral-300 p-4 sm:p-6'
        }`}
      >
        {/* Missing GSTIN warning for admin only */}
        {!forPrint && adminToken && !seller.gstin?.trim() && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 px-3 py-2 text-[11px] print:hidden">
            Invoices are missing GSTIN — set it in <strong>Admin Panel → Store Settings → Business Details</strong>.
          </div>
        )}

        {/* 1. Title + Code128 Barcode */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-2.5 border-b border-black">
          <div>
            <h2 className="text-[24pt] font-bold text-black tracking-tight leading-tight">Tax Invoice</h2>
            <p className="text-[10.5pt] text-neutral-800 mt-0.5">
              {invoice.paymentMethod === 'cod'
                ? `COD · ${invoice.paymentStatus === 'paid' ? 'Paid' : `Collect ${formatRs(invoice.outstandingAmount)}`}`
                : `Prepaid (${invoice.paymentStatus === 'paid' ? 'Paid' : invoice.paymentStatus})`}
              {invoice.paymentReference ? ` · Ref: ${invoice.paymentReference}` : ''}
            </p>
          </div>

          <div className="flex flex-col items-start sm:items-end">
            {barcodeDataUrl && (
              <img
                src={barcodeDataUrl}
                alt={`Barcode ${invoice.invoiceNumber}`}
                className="h-[40px] w-auto max-w-[230px] object-contain"
              />
            )}
            <span className="font-mono text-[9.5pt] tracking-widest text-black mt-0.5">
              {invoice.invoiceNumber}
            </span>
          </div>
        </div>

        {/* 2. Two-column metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pb-2 border-b border-neutral-400 text-[11pt]">
          <div className="space-y-0.5">
            <p>
              <span className="font-semibold">Invoice Number:</span>{' '}
              <span className="font-mono">{invoice.invoiceNumber}</span>
            </p>
            <p>
              <span className="font-semibold">Order Number:</span>{' '}
              <span className="font-mono">{invoice.orderId}</span>
            </p>
            <p>
              <span className="font-semibold">Nature of Transaction:</span> {invoice.transactionType}
            </p>
            <p>
              <span className="font-semibold">Place of Supply:</span> {invoice.placeOfSupply}
            </p>
          </div>
          <div className="space-y-0.5 sm:text-right">
            <p>
              <span className="font-semibold">PacketID:</span>{' '}
              <span className="font-mono">{invoice.packetId || '—'}</span>
            </p>
            <p>
              <span className="font-semibold">Invoice Date:</span> {formatDate(invoice.issueDate)}
            </p>
            <p>
              <span className="font-semibold">Order Date:</span> {formatDate(invoice.orderDate)}
            </p>
            <p>
              <span className="font-semibold">Nature of Supply:</span> Goods
            </p>
          </div>
        </div>

        {/* 3. Bill to / Ship to & Customer Type */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-2 border-b border-neutral-400 text-[11pt]">
          <div className="sm:col-span-2 space-y-0.5">
            <p className="font-bold text-black">Bill to / Ship to:</p>
            <p className="font-bold text-[12pt] text-black">{invoice.customer.name}</p>
            <p className="text-neutral-900">
              {[
                invoice.shippingAddress.street,
                invoice.shippingAddress.apartment,
                invoice.shippingAddress.city,
                invoice.shippingAddress.state,
                invoice.shippingAddress.pincode,
                'India',
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
            <p className="text-neutral-800">
              Phone: {invoice.shippingAddress.phone || invoice.customer.phone}
              {invoice.customer.email ? ` · Email: ${invoice.customer.email}` : ''}
            </p>
          </div>
          <div className="sm:text-right space-y-0.5">
            <p>
              <span className="font-semibold">Customer Type:</span>{' '}
              {invoice.buyerGstin ? 'Registered' : 'Unregistered'}
            </p>
            {invoice.buyerGstin && (
              <p>
                <span className="font-semibold">Customer GSTIN:</span>{' '}
                <span className="font-mono">{invoice.buyerGstin}</span>
              </p>
            )}
          </div>
        </div>

        {/* 4. Bill From & Ship From */}
        <div className="space-y-1 pb-2 border-b border-black text-[11pt]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="font-bold text-black">Bill From:</p>
              <p className="font-semibold text-black">{seller.legalName || seller.tradeName}</p>
              <p className="text-neutral-900 text-[10.5pt]">{seller.addressLine1}</p>
              <p className="text-neutral-900 text-[10.5pt]">{seller.addressLine2}</p>
            </div>
            <div>
              <p className="font-bold text-black">Ship From:</p>
              <p className="font-semibold text-black">{seller.legalName || seller.tradeName}</p>
              <p className="text-neutral-900 text-[10.5pt]">{seller.addressLine1}</p>
              <p className="text-neutral-900 text-[10.5pt]">{seller.addressLine2}</p>
            </div>
          </div>
          <p className="font-semibold text-black">
            GSTIN Number: <span className="font-mono">{seller.gstin?.trim() || '-'}</span>
            {seller.stateCode ? ` | State Code: ${seller.stateCode}` : ''}
          </p>
        </div>

        {/* 5. Line-items GST Table */}
        <div className={forPrint ? 'overflow-visible' : 'overflow-x-auto'}>
          <table className="w-full border-collapse text-[10.5pt] text-black">
            <thead>
              <tr className="border-y border-black bg-neutral-100 text-left">
                <th className="py-1.5 px-1 font-bold">Qty</th>
                <th className="py-1.5 px-1 font-bold text-right">Gross</th>
                <th className="py-1.5 px-1 font-bold text-right">Disc</th>
                <th className="py-1.5 px-1 font-bold text-right">Other</th>
                <th className="py-1.5 px-1 font-bold text-right">Taxable</th>
                <th className="py-1.5 px-1 font-bold text-right">CGST</th>
                <th className="py-1.5 px-1 font-bold text-right">SGST</th>
                <th className="py-1.5 px-1 font-bold text-right">IGST</th>
                <th className="py-1.5 px-1 font-bold text-right">Cess</th>
                <th className="py-1.5 px-1 font-bold text-right">Total (₹)</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, idx) => {
                const rate = Number(item.taxRatePercent || invoice.taxRatePercent || 5);
                const taxDesc =
                  invoice.transactionType === 'Intra-State'
                    ? `${rate / 2}% CGST + ${rate / 2}% SGST`
                    : `${rate}% IGST`;
                const fmtCell = (v: number) =>
                  (Number.isFinite(v) ? v : 0).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  });
                return (
                  <React.Fragment key={idx}>
                    <tr>
                      <td colSpan={10} className="pt-1.5 pb-0.5 px-1 text-black">
                        <div className="font-bold text-[11pt]">
                          {item.sku} ({[item.color, item.size].filter(Boolean).join(', ')}) - {item.productName}
                        </div>
                        <div className="text-[10pt] text-neutral-700">
                          HSN: {item.hsnCode || '-'}, {taxDesc}
                        </div>
                      </td>
                    </tr>
                    <tr className="border-b border-neutral-300">
                      <td className="py-1 px-1 font-semibold">{item.quantity}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.grossAmount)}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.discountAmount)}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.otherCharges)}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.taxableAmount)}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.cgstAmount)}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.sgstAmount)}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.igstAmount)}</td>
                      <td className="py-1 px-1 text-right tabular-nums">{fmtCell(item.cessAmount)}</td>
                      <td className="py-1 px-1 text-right font-semibold tabular-nums">{fmtCell(item.lineTotal)}</td>
                    </tr>
                  </React.Fragment>
                );
              })}

              {showShippingRow && (
                <>
                  <tr>
                    <td colSpan={10} className="pt-1.5 pb-0.5 px-1 font-semibold text-black text-[11pt]">
                      Shipping Charges
                    </td>
                  </tr>
                  <tr className="border-b border-neutral-300">
                    <td className="py-1 px-1">1</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.grossAmount.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.discountAmount.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.otherCharges.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.taxableAmount.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.cgstAmount.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.sgstAmount.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.igstAmount.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right tabular-nums">{shipRow.cessAmount.toFixed(2)}</td>
                    <td className="py-1 px-1 text-right font-semibold tabular-nums">{shipRow.totalAmount.toFixed(2)}</td>
                  </tr>
                </>
              )}

              <tr className="border-y-2 border-black bg-neutral-100 font-bold text-black">
                <td className="py-1.5 px-1">{totalQty}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalGross.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalDisc.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalOther.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalTaxable.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalCgst.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalSgst.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalIgst.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{totalCess.toFixed(2)}</td>
                <td className="py-1.5 px-1 text-right tabular-nums">{invoice.total.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-3 py-2 bg-neutral-100 border border-black text-[13.5pt] font-bold text-black">
          <span>GRAND TOTAL</span>
          <span className="tabular-nums">{formatRs(invoice.total)}</span>
        </div>

        {invoice.amountInWords && (
          <p className="text-[11pt] font-semibold text-black pt-0.5">
            Amount in Words: <span className="font-normal">{invoice.amountInWords}</span>
          </p>
        )}

        {/* 6. Signatory & QR Code */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
          <div className="space-y-1.5">
            <p className="text-[11pt] font-bold text-black">{seller.legalName || seller.tradeName}</p>
            <div className="h-11 flex items-end">
              {seller.signatureImage ? (
                <img
                  src={seller.signatureImage}
                  alt="Authorized Signatory"
                  className="max-h-10 w-auto object-contain"
                />
              ) : (
                <div className="w-40 border-b border-neutral-500" />
              )}
            </div>
            <p className="text-[10pt] font-semibold text-black">Authorized Signatory</p>
          </div>

          <div className="flex flex-col items-start sm:items-end">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt={`QR ${invoice.invoiceNumber}`}
                className="w-[76px] h-[76px] border border-neutral-300"
              />
            )}
            <span className="font-mono text-[8.5pt] text-neutral-600 mt-1">
              {invoice.invoiceNumber} | {invoice.orderId}
            </span>
          </div>
        </div>

        {/* 7. Reg Address + Customer Care Footer & Logo */}
        <div className="pt-2.5 border-t border-black space-y-1.5 text-[9.5pt] text-neutral-800">
          <p>
            <span className="font-bold text-black">Reg Address:</span>{' '}
            {seller.legalName || seller.tradeName}, {seller.addressLine1}, {seller.addressLine2}
          </p>
          <div className="flex items-center justify-between gap-4">
            <p>
              This is a computer-generated invoice. If you have any questions, call customer care at{' '}
              <span className="font-semibold text-black">{seller.supportPhone || '-'}</span> or use the Contact Us
              section on our website/app. Returns &amp; in-store exchanges available within{' '}
              {BRAND_CONFIG.policies.returnWindowDays} days of delivery.
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              <img
                src={seller.logoPath || '/images/stitchwell_lane_logo.jpg'}
                alt="StitchwellLane"
                className="h-7 w-auto object-contain grayscale"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
              <span className="font-bold tracking-wider uppercase text-[9pt] text-black">
                {seller.tradeName}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderLabelSheet = () => {
    if (!canShowLabel || !order) return null;
    return <CourierLabelSheet order={order} seller={invoice?.seller || order.seller} />;
  };

  const portalContent = (
    <div className="swl-print-portal">
      {(activeDoc === 'invoice' || activeDoc === 'both') && invoice && (
        <div className="print-doc-invoice">{renderInvoiceSheet(true)}</div>
      )}
      {(activeDoc === 'label' || activeDoc === 'both') && canShowLabel && order && (
        <div
          className={`print-doc-label ${
            activeDoc === 'both' ? 'print-doc-label--after-invoice' : ''
          }`}
        >
          {renderLabelSheet()}
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 print:hidden">
        <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl border border-[#E8E2D6] overflow-hidden flex flex-col max-h-[92vh]">
          {/* Modal Controls Bar */}
          <div className="bg-[#FAF8F5] border-b border-[#E8E2D6] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-widest text-[#8F774B]">
                StitchwellLane
              </span>
              <span className="text-xs text-[#888073]">
                ·{' '}
                {activeDoc === 'label'
                  ? 'Courier Shipping Label (4 × 6 in)'
                  : activeDoc === 'both'
                  ? 'Tax Invoice (A4) + Courier Label (4 × 6 in)'
                  : 'Official Tax Invoice (A4)'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeDoc === 'invoice' && (
                <>
                  <button
                    type="button"
                    onClick={() => handlePrint('invoice')}
                    disabled={loading || !!error}
                    className="px-3 py-1.5 text-xs font-semibold text-[#181818] bg-white hover:bg-[#F0ECE1] rounded border border-[#D5CBB9] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Tax Invoice (A4)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadInvoicePdf}
                    disabled={loading || !!downloading || !!error}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#181818] hover:bg-[#2C2C2C] rounded shadow-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {downloading === 'invoice' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{downloading === 'invoice' ? 'Generating...' : 'Download A4 PDF'}</span>
                  </button>
                </>
              )}

              {activeDoc === 'label' && canShowLabel && (
                <>
                  <button
                    type="button"
                    onClick={() => handlePrint('label')}
                    className="px-3 py-1.5 text-xs font-semibold text-[#181818] bg-white hover:bg-[#F0ECE1] rounded border border-[#181818] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Courier Label (4 × 6)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadLabelPdf}
                    disabled={!!downloading}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#181818] hover:bg-[#2C2C2C] rounded shadow-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {downloading === 'label' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{downloading === 'label' ? 'Generating...' : 'Download 4×6 PDF'}</span>
                  </button>
                </>
              )}

              {activeDoc === 'both' && canShowLabel && (
                <>
                  <button
                    type="button"
                    onClick={() => handlePrint('both')}
                    disabled={loading || !!error}
                    className="px-3 py-1.5 text-xs font-semibold text-[#181818] bg-white hover:bg-[#F0ECE1] rounded border border-[#8F774B] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Both Documents</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBothPdf}
                    disabled={loading || !!downloading || !!error}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#8F774B] hover:bg-[#7D663E] rounded shadow-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {downloading === 'both' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{downloading === 'both' ? 'Generating...' : 'Download Both (PDF)'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-[#888073] hover:text-[#181818] hover:bg-[#F0ECE1] rounded-full transition-colors ml-1 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Admin Document Selector Tabs (Strictly Separate A4 vs 4×6) */}
          {canShowLabel && (
            <div className="bg-white border-b border-[#E8E2D6] px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveDoc('invoice')}
                  className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    activeDoc === 'invoice'
                      ? 'bg-[#181818] text-white border-[#181818]'
                      : 'bg-[#FAF8F5] text-[#524E47] border-[#E8E2D6] hover:bg-[#EFE9DF]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Tax Invoice (A4)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDoc('label')}
                  className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    activeDoc === 'label'
                      ? 'bg-[#181818] text-white border-[#181818]'
                      : 'bg-[#FAF8F5] text-[#524E47] border-[#E8E2D6] hover:bg-[#EFE9DF]'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Courier Label (4 × 6)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDoc('both')}
                  className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    activeDoc === 'both'
                      ? 'bg-[#8F774B] text-white border-[#8F774B]'
                      : 'bg-[#FAF8F5] text-[#524E47] border-[#E8E2D6] hover:bg-[#EFE9DF]'
                  }`}
                >
                  <Files className="w-3.5 h-3.5" />
                  <span>Both Documents</span>
                </button>
              </div>
              <span className="text-[11px] text-[#736E66]">
                {activeDoc === 'invoice' && 'Page size: A4 Portrait (210 × 297 mm) · Tax Invoice only'}
                {activeDoc === 'label' && 'Page size: 4 × 6 in (100 × 150 mm) · Thermal Label only'}
                {activeDoc === 'both' && 'Doc 1: A4 Tax Invoice · Doc 2: 4 × 6 Courier Label (2 separate pages)'}
              </span>
            </div>
          )}

          {/* Modal Body / Document Preview */}
          <div className="flex-1 overflow-y-auto bg-[#F3EFE8] p-4 sm:p-6 space-y-6 text-xs text-[#181818]">
            {loading && activeDoc !== 'label' && (
              <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#666056] bg-white rounded-lg border border-[#E8E2D6]">
                <Loader2 className="w-7 h-7 animate-spin text-[#8F774B]" />
                <p className="text-xs tracking-wider">Generating verified order invoice...</p>
              </div>
            )}

            {error && activeDoc !== 'label' && (
              <div className="py-16 text-center space-y-3 bg-white rounded-lg border border-[#E8E2D6]">
                <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
                <p className="text-sm font-semibold text-rose-950">{error}</p>
                <p className="text-xs text-[#888073]">
                  Invoices are only accessible to verified order patrons and authenticated store managers.
                </p>
                <button
                  onClick={onClose}
                  className="mt-2 px-4 py-2 bg-[#181818] text-white rounded text-xs"
                >
                  Return to Store
                </button>
              </div>
            )}

            {/* Document 1: Tax Invoice (A4 ONLY) */}
            {(activeDoc === 'invoice' || activeDoc === 'both') && invoice && !loading && !error && (
              <div className="space-y-2 max-w-[210mm] mx-auto">
                {activeDoc === 'both' && (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded bg-[#181818] text-white text-[11px] font-semibold">
                    <span>DOCUMENT 1 — TAX INVOICE</span>
                    <span className="font-mono">A4 Portrait · 210 × 297 mm</span>
                  </div>
                )}
                <div className="shadow-sm">{renderInvoiceSheet(false)}</div>
              </div>
            )}

            {/* Document 2: Courier Shipping Label (4 × 6 in ONLY) */}
            {(activeDoc === 'label' || activeDoc === 'both') && canShowLabel && order && (
              <div className="space-y-2 max-w-[100mm] mx-auto">
                {activeDoc === 'both' && (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded bg-[#8F774B] text-white text-[11px] font-semibold">
                    <span>DOCUMENT 2 — COURIER LABEL</span>
                    <span className="font-mono">4 × 6 in · 100 × 150 mm</span>
                  </div>
                )}
                <div className="shadow-sm border border-neutral-300 bg-white overflow-hidden">
                  {renderLabelSheet()}
                </div>
                <p className="text-[11px] text-[#666056] text-center">
                  Print at <strong>100% scale</strong> on 4 × 6 in (100 × 150 mm) thermal paper. No Tax Invoice data is included.
                </p>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="bg-[#FAF8F5] border-t border-[#E8E2D6] px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#888073]">
            <span>
              StitchwellLane {BRAND_CONFIG.seller.city} Atelier ·{' '}
              {activeDoc === 'both'
                ? 'Two separate pages: A4 Invoice + 4×6 Label (print at 100% scale)'
                : activeDoc === 'label'
                ? '4 × 6 in thermal label (print at 100% scale)'
                : 'A4 portrait invoice (print at 100% scale)'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold bg-white border border-[#D5CBB9] rounded hover:bg-[#F3EFE8] text-[#181818] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Print Portal: mounted directly on document.body for 100%-clean single or named-page printing */}
      {typeof document !== 'undefined' && createPortal(portalContent, document.body)}
    </>
  );
};
