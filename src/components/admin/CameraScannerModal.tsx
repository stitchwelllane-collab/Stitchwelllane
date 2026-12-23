import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Upload, X, Keyboard } from 'lucide-react';

interface CameraScannerModalProps {
  onScan: (decodedText: string) => void;
  onClose: () => void;
}

function extractSkuFromScan(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.sku) return String(parsed.sku).trim();
      if (parsed.code) return String(parsed.code).trim();
    } catch {
      // fall through to raw
    }
  }
  return trimmed;
}

export const CameraScannerModal: React.FC<CameraScannerModalProps> = ({ onScan, onClose }) => {
  const elementId = `swl-scanner-${useId().replace(/:/g, '')}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    let active = true;
    const html5Qr = new Html5Qrcode(elementId);
    scannerRef.current = html5Qr;

    html5Qr
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 180 } },
        (decodedText) => {
          if (!active) return;
          active = false;
          const code = extractSkuFromScan(decodedText);
          html5Qr
            .stop()
            .catch(() => undefined)
            .finally(() => {
              onScan(code);
            });
        },
        () => {
          // Ignore per-frame decode misses
        }
      )
      .then(() => {
        if (active) setStatus('active');
      })
      .catch((err: any) => {
        if (!active) return;
        setStatus('error');
        setErrorMsg(
          err?.message ||
            'Camera unavailable or permission blocked. You can upload a barcode photo or enter the SKU below.'
        );
      });

    return () => {
      active = false;
      try {
        if (html5Qr.isScanning) {
          html5Qr.stop().catch(() => undefined);
        }
        html5Qr.clear();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [elementId, onScan]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !scannerRef.current) return;
    try {
      if (scannerRef.current.isScanning) {
        await scannerRef.current.stop().catch(() => undefined);
      }
      const decoded = await scannerRef.current.scanFile(file, true);
      onScan(extractSkuFromScan(decoded));
    } catch {
      setStatus('error');
      setErrorMsg('No barcode or QR code could be read from that image. Please try a clearer photo.');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onScan(manualCode.trim());
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E6DED8] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#FAF8F6] border-b border-[#E6DED8]">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-[#7A3E36]" />
            <div>
              <h3 className="text-sm font-semibold text-[#2C2420]">Scan Barcode / QR Code</h3>
              <p className="text-[11px] text-[#6B645E]">Point your mobile camera at any SWL label</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#EFE7E0] text-[#5C534E]"
            aria-label="Close scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative rounded-xl overflow-hidden bg-[#1D1917] min-h-[240px] flex items-center justify-center">
            <div id={elementId} className="w-full" />
            {status === 'starting' && (
              <p className="absolute text-xs text-white/80">Opening camera...</p>
            )}
          </div>

          {errorMsg && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleImageUpload}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#D6C9C0] text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6]"
            >
              <Upload className="w-4 h-4 text-[#7A3E36]" />
              Scan from Photo / Gallery
            </button>
          </div>

          <form onSubmit={handleManualSubmit} className="flex gap-2 pt-2 border-t border-[#EFE7E0]">
            <div className="relative flex-1">
              <Keyboard className="w-4 h-4 text-[#8C827B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Or type / USB-scan code (e.g. SWL-001)"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#D6C9C0] focus:outline-none focus:border-[#7A3E36]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#2C2420] text-white text-xs font-medium hover:bg-[#40342E]"
            >
              Find
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
