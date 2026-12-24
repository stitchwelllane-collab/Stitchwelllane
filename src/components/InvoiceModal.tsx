import React, { useState, useEffect } from 'react';
import { X, Download, Printer, AlertCircle, Loader2 } from 'lucide-react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { Invoice } from '../types';
import { BRAND_CONFIG } from '../data/brandConfig';

interface InvoiceModalProps {
  orderId: string;
  customerEmail?: string;
  adminToken?: string;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  orderId,
  customerEmail,
  adminToken,
  onClose,
}) => {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [barcodeDataUrl, setBarcodeDataUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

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

  const handleDownloadPdf = async () => {
    if (!invoice) return;
    setDownloading(true);
    try {
      const url = `/api/orders/${encodeURIComponent(orderId)}/invoice/pdf${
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
        throw new Error('Failed to download invoice PDF.');
      }
      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `StitchwellLane-Invoice-${orderId}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      alert(err.message || 'Error downloading PDF');
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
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

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 print:p-0 print:bg-white print:fixed print:inset-0">
      <div className="bg-white w-full max-w-3xl rounded-xl shadow-2xl border border-[#E8E2D6] overflow-hidden flex flex-col max-h-[92vh] print:max-h-none print:shadow-none print:border-none print:w-full">
        {/* Modal Controls Bar */}
        <div className="bg-[#FAF8F5] border-b border-[#E8E2D6] px-5 py-3.5 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#8F774B]">
              StitchwellLane Atelier
            </span>
            <span className="text-xs text-[#888073]">· Official Tax Invoice</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={loading || !!error}
              className="px-3 py-1.5 text-xs font-medium text-[#524E47] hover:text-[#181818] hover:bg-[#F0ECE1] rounded border border-[#D5CBB9] transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>

            <button
              onClick={handleDownloadPdf}
              disabled={loading || downloading || !!error}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#181818] hover:bg-[#2C2C2C] rounded shadow-xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{downloading ? 'Generating PDF...' : 'Download Invoice (PDF)'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-[#888073] hover:text-[#181818] hover:bg-[#F0ECE1] rounded-full transition-colors ml-1"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body / Invoice Content */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6 print:p-0 print:overflow-visible text-xs text-[#181818]">
          {loading && (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#666056]">
              <Loader2 className="w-7 h-7 animate-spin text-[#8F774B]" />
              <p className="text-xs tracking-wider">Generating verified order invoice...</p>
            </div>
          )}

          {error && (
            <div className="py-16 text-center space-y-3">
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

          {invoice && !loading && !error && (() => {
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
            const totalGross = invoice.items.reduce((s, it) => s + Number(it.grossAmount || 0), 0) + (showShippingRow ? shipRow.grossAmount : 0);
            const totalDisc = invoice.items.reduce((s, it) => s + Number(it.discountAmount || 0), 0) + (showShippingRow ? shipRow.discountAmount : 0);
            const totalOther = invoice.items.reduce((s, it) => s + Number(it.otherCharges || 0), 0) + (showShippingRow ? shipRow.otherCharges : 0);
            const totalTaxable = invoice.items.reduce((s, it) => s + Number(it.taxableAmount || 0), 0) + (showShippingRow ? shipRow.taxableAmount : 0);
            const totalCgst = invoice.items.reduce((s, it) => s + Number(it.cgstAmount || 0), 0) + (showShippingRow ? shipRow.cgstAmount : 0);
            const totalSgst = invoice.items.reduce((s, it) => s + Number(it.sgstAmount || 0), 0) + (showShippingRow ? shipRow.sgstAmount : 0);
            const totalIgst = invoice.items.reduce((s, it) => s + Number(it.igstAmount || 0), 0) + (showShippingRow ? shipRow.igstAmount : 0);
            const totalCess = invoice.items.reduce((s, it) => s + Number(it.cessAmount || 0), 0) + (showShippingRow ? shipRow.cessAmount : 0);

            return (
              <div className="invoice-print-sheet bg-white text-black font-sans text-[11pt] leading-snug space-y-3 border border-neutral-300 p-4 sm:p-6 print:border-0 print:p-0">
                {/* Missing GSTIN warning for admin only */}
                {adminToken && !seller.gstin?.trim() && (
                  <div className="bg-amber-50 border border-amber-300 text-amber-900 px-3 py-2 text-[11px] print:hidden">
                    Invoices are missing GSTIN — set it in <strong>Admin Panel → Store Settings → Business Details</strong>.
                  </div>
                )}

                {/* 1. Title + Code128 Barcode */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-black">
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
                        className="h-[42px] w-auto max-w-[240px] object-contain"
                      />
                    )}
                    <span className="font-mono text-[10px] tracking-widest text-black mt-0.5">
                      {invoice.invoiceNumber}
                    </span>
                  </div>
                </div>

                {/* 2. Two-column metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pb-2.5 border-b border-neutral-400">
                  <div className="space-y-0.5">
                    <p><span className="font-semibold">Invoice Number:</span> <span className="font-mono">{invoice.invoiceNumber}</span></p>
                    <p><span className="font-semibold">Order Number:</span> <span className="font-mono">{invoice.orderId}</span></p>
                    <p><span className="font-semibold">Nature of Transaction:</span> {invoice.transactionType}</p>
                    <p><span className="font-semibold">Place of Supply:</span> {invoice.placeOfSupply}</p>
                  </div>
                  <div className="space-y-0.5 sm:text-right">
                    <p><span className="font-semibold">PacketID:</span> <span className="font-mono">{invoice.packetId || '—'}</span></p>
                    <p><span className="font-semibold">Invoice Date:</span> {formatDate(invoice.issueDate)}</p>
                    <p><span className="font-semibold">Order Date:</span> {formatDate(invoice.orderDate)}</p>
                    <p><span className="font-semibold">Nature of Supply:</span> Goods</p>
                  </div>
                </div>

                {/* 3. Bill to / Ship to & Customer Type */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-2.5 border-b border-neutral-400">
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
                <div className="space-y-1.5 pb-2.5 border-b border-black">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="font-bold text-black">Bill From:</p>
                      <p className="font-semibold text-black">{seller.legalName || seller.tradeName}</p>
                      <p className="text-neutral-900">{seller.addressLine1}</p>
                      <p className="text-neutral-900">{seller.addressLine2}</p>
                    </div>
                    <div>
                      <p className="font-bold text-black">Ship From:</p>
                      <p className="font-semibold text-black">{seller.legalName || seller.tradeName}</p>
                      <p className="text-neutral-900">{seller.addressLine1}</p>
                      <p className="text-neutral-900">{seller.addressLine2}</p>
                    </div>
                  </div>
                  <p className="font-semibold text-black">
                    GSTIN Number: <span className="font-mono">{seller.gstin?.trim() || '-'}</span>
                    {seller.stateCode ? ` | State Code: ${seller.stateCode}` : ''}
                  </p>
                </div>

                {/* 5. Line-items GST Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[10.5pt] text-black">
                    <thead>
                      <tr className="border-y border-black bg-neutral-100 text-left">
                        <th className="py-1.5 px-1.5 font-bold">Qty</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">Gross Amount</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">Discount</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">Other Charges</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">Taxable Amount</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">CGST</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">SGST/UGST</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">IGST</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">Cess</th>
                        <th className="py-1.5 px-1.5 font-bold text-right">Total Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoice.items.map((item, idx) => {
                        const rate = Number(item.taxRatePercent || invoice.taxRatePercent || 5);
                        const taxDesc =
                          invoice.transactionType === 'Intra-State'
                            ? `${rate / 2}% CGST + ${rate / 2}% SGST`
                            : `${rate}% IGST`;
                        return (
                          <React.Fragment key={idx}>
                            <tr>
                              <td colSpan={10} className="pt-2 pb-0.5 px-1.5 text-black">
                                <div className="font-bold text-[11pt]">
                                  {item.sku} ({[item.color, item.size].filter(Boolean).join(', ')}) - {item.productName}
                                </div>
                                <div className="text-[10pt] text-neutral-700">
                                  HSN: {item.hsnCode || '-'}, {taxDesc}
                                </div>
                              </td>
                            </tr>
                            <tr className="border-b border-neutral-300">
                              <td className="py-1 px-1.5 font-semibold">{item.quantity}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.grossAmount)}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.discountAmount)}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.otherCharges)}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.taxableAmount)}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.cgstAmount)}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.sgstAmount)}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.igstAmount)}</td>
                              <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(item.cessAmount)}</td>
                              <td className="py-1 px-1.5 text-right font-semibold tabular-nums">{formatRs(item.lineTotal)}</td>
                            </tr>
                          </React.Fragment>
                        );
                      })}

                      {showShippingRow && (
                        <>
                          <tr>
                            <td colSpan={10} className="pt-2 pb-0.5 px-1.5 font-semibold text-black">
                              Shipping Charges
                            </td>
                          </tr>
                          <tr className="border-b border-neutral-300">
                            <td className="py-1 px-1.5">1</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.grossAmount)}</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.discountAmount)}</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.otherCharges)}</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.taxableAmount)}</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.cgstAmount)}</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.sgstAmount)}</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.igstAmount)}</td>
                            <td className="py-1 px-1.5 text-right tabular-nums">{formatRs(shipRow.cessAmount)}</td>
                            <td className="py-1 px-1.5 text-right font-semibold tabular-nums">{formatRs(shipRow.totalAmount)}</td>
                          </tr>
                        </>
                      )}

                      <tr className="border-y-2 border-black bg-neutral-100 font-bold text-black">
                        <td className="py-1.5 px-1.5">TOTAL ({totalQty})</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalGross)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalDisc)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalOther)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalTaxable)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalCgst)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalSgst)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalIgst)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(totalCess)}</td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums">{formatRs(invoice.total)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between px-3 py-2 bg-neutral-100 border border-black text-[13.5pt] font-bold text-black">
                  <span>GRAND TOTAL</span>
                  <span className="tabular-nums">{formatRs(invoice.total)}</span>
                </div>

                {invoice.amountInWords && (
                  <p className="text-[11pt] font-semibold text-black pt-1">
                    Amount in Words: <span className="font-normal">{invoice.amountInWords}</span>
                  </p>
                )}

                {/* 6. Signatory & QR Code */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-3">
                  <div className="space-y-2">
                    <p className="font-bold text-black">{seller.legalName || seller.tradeName}</p>
                    <div className="h-12 flex items-end">
                      {seller.signatureImage ? (
                        <img
                          src={seller.signatureImage}
                          alt="Authorized Signatory"
                          className="max-h-11 w-auto object-contain"
                        />
                      ) : (
                        <div className="w-40 border-b border-neutral-500" />
                      )}
                    </div>
                    <p className="text-[10.5px] font-semibold text-black">Authorized Signatory</p>
                  </div>

                  <div className="flex flex-col items-start sm:items-end">
                    {qrDataUrl && (
                      <img
                        src={qrDataUrl}
                        alt={`QR ${invoice.invoiceNumber}`}
                        className="w-24 h-24 border border-neutral-300"
                      />
                    )}
                    <span className="font-mono text-[9px] text-neutral-600 mt-1">
                      {invoice.invoiceNumber} | {invoice.orderId}
                    </span>
                  </div>
                </div>

                {/* 7. Reg Address + Customer Care Footer & Logo */}
                <div className="pt-3 border-t border-black space-y-2 text-[9.5pt] text-neutral-800">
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
                      <span className="font-bold tracking-wider uppercase text-[9px] text-black">
                        {seller.tradeName}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Modal Footer */}
        <div className="bg-[#FAF8F5] border-t border-[#E8E2D6] px-6 py-3 flex items-center justify-between text-xs text-[#888073] print:hidden">
          <span>StitchwellLane {BRAND_CONFIG.seller.city} Atelier</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold bg-white border border-[#D5CBB9] rounded hover:bg-[#F3EFE8] text-[#181818]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
