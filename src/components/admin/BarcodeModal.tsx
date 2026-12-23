import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { X, Printer, Download, QrCode, Barcode } from 'lucide-react';

interface BarcodeModalProps {
  sku: string;
  barcodeValue?: string;
  productName: string;
  price?: number;
  category?: string;
  onClose: () => void;
}

export const BarcodeModal: React.FC<BarcodeModalProps> = ({
  sku,
  barcodeValue,
  productName,
  price,
  category,
  onClose,
}) => {
  const code = (barcodeValue || sku || 'SWL-001').trim().toUpperCase();
  const barcodeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [barcodeError, setBarcodeError] = useState<string>('');

  useEffect(() => {
    if (barcodeCanvasRef.current) {
      try {
        JsBarcode(barcodeCanvasRef.current, code, {
          format: 'CODE128',
          width: 2.2,
          height: 76,
          displayValue: true,
          fontSize: 15,
          margin: 12,
          background: '#FFFFFF',
          lineColor: '#2C2420',
        });
        setBarcodeError('');
      } catch (e: any) {
        setBarcodeError(e?.message || 'Could not render Code-128 barcode for this value.');
      }
    }

    const qrPayload = JSON.stringify({
      sku: sku.trim().toUpperCase(),
      code,
      name: productName,
      brand: 'StitchwellLane',
    });
    QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 2,
      color: { dark: '#2C2420', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {
        QRCode.toDataURL(code, { width: 240, margin: 2 }).then(setQrDataUrl).catch(() => undefined);
      });
  }, [code, sku, productName]);

  const downloadBarcode = () => {
    if (!barcodeCanvasRef.current) return;
    const link = document.createElement('a');
    link.href = barcodeCanvasRef.current.toDataURL('image/png');
    link.download = `${code}-barcode.png`;
    link.click();
  };

  const downloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${code}-qrcode.png`;
    link.click();
  };

  const handlePrintLabel = () => {
    const barcodeUrl = barcodeCanvasRef.current?.toDataURL('image/png') || '';
    const win = window.open('', '_blank', 'width=520,height=640');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Label ${code}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 18px; color: #222; text-align: center; }
            .tag { border: 1.5px solid #222; padding: 16px; border-radius: 8px; max-width: 340px; margin: 0 auto; }
            .brand { font-size: 11px; letter-spacing: 2px; text-transform: uppercase; font-weight: bold; color: #666; }
            .title { font-size: 15px; font-weight: bold; margin: 6px 0 4px; }
            .sku { font-size: 13px; font-weight: bold; letter-spacing: 1px; color: #7A3E36; margin-bottom: 10px; }
            .price { font-size: 16px; font-weight: bold; margin: 8px 0; }
            img { max-width: 100%; height: auto; display: block; margin: 6px auto; }
            .qr { width: 120px; height: 120px; }
            @media print { body { padding: 0; } }
          </style>
        </head>
        <body>
          <div class="tag">
            <div class="brand">STITCHWELLLANE · SURAT</div>
            <div class="title">${productName.replace(/</g, '&lt;')}</div>
            <div class="sku">CODE: ${code}${category ? ` · ${category}` : ''}</div>
            ${price !== undefined ? `<div class="price">MRP ₹${Number(price).toLocaleString('en-IN')}</div>` : ''}
            ${barcodeUrl ? `<img src="${barcodeUrl}" alt="Barcode" />` : ''}
            ${qrDataUrl ? `<img class="qr" src="${qrDataUrl}" alt="QR Code" />` : ''}
          </div>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#E6DED8] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8]">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-[#7A3E36] font-semibold">
              Barcode & QR Label
            </p>
            <h3 className="text-base font-semibold text-[#2C2420] line-clamp-1">{productName}</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#EFE7E0] text-[#5C534E]"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#FAF8F6] rounded-xl border border-[#E6DED8]">
            <div>
              <span className="text-xs text-[#6B645E]">Product Code / SKU</span>
              <p className="font-mono font-bold text-sm text-[#2C2420]">{code}</p>
            </div>
            {price !== undefined && (
              <div className="text-right">
                <span className="text-xs text-[#6B645E]">Selling Price</span>
                <p className="font-semibold text-sm text-[#2C2420] tabular-nums">
                  ₹{Number(price).toLocaleString('en-IN')}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E6DED8] p-4 bg-white text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#6B645E] mb-2">
              <Barcode className="w-4 h-4 text-[#7A3E36]" />
              <span>Code-128 Barcode</span>
            </div>
            {barcodeError ? (
              <p className="text-xs text-red-600 py-4">{barcodeError}</p>
            ) : (
              <canvas ref={barcodeCanvasRef} className="mx-auto max-w-full" />
            )}
          </div>

          <div className="rounded-xl border border-[#E6DED8] p-4 bg-white text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#6B645E] mb-2">
              <QrCode className="w-4 h-4 text-[#7A3E36]" />
              <span>QR Code (Mobile Scanner Ready)</span>
            </div>
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR ${code}`} className="w-40 h-40 mx-auto border border-[#EFE7E0] rounded-lg" />
            ) : (
              <p className="text-xs text-[#8C827B] py-8">Generating QR Code...</p>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex flex-wrap gap-2 justify-end">
          <button
            type="button"
            onClick={downloadBarcode}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs font-medium text-[#2C2420] hover:bg-[#F3ECE6]"
          >
            <Download className="w-3.5 h-3.5" /> Barcode PNG
          </button>
          <button
            type="button"
            onClick={downloadQr}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs font-medium text-[#2C2420] hover:bg-[#F3ECE6]"
          >
            <Download className="w-3.5 h-3.5" /> QR PNG
          </button>
          <button
            type="button"
            onClick={handlePrintLabel}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2C2420] text-white text-xs font-medium hover:bg-[#40342E]"
          >
            <Printer className="w-3.5 h-3.5" /> Print Label
          </button>
        </div>
      </div>
    </div>
  );
};
