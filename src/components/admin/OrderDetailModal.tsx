import React, { useState } from 'react';
import { X, Printer, FileText, Truck, Check, Loader2 } from 'lucide-react';
import { Order } from '../../types';

interface Props {
  order: Order;
  adminToken: string;
  onClose: () => void;
  onPrintLabel: (order: Order) => void;
  onPrintInvoice: (order: Order) => void;
  onViewInvoice: (order: Order) => void;
  onUpdated: () => Promise<void> | void;
  onToast: (msg: string) => void;
}

export const OrderDetailModal: React.FC<Props> = ({
  order,
  adminToken,
  onClose,
  onPrintLabel,
  onPrintInvoice,
  onViewInvoice,
  onUpdated,
  onToast,
}) => {
  const [courierName, setCourierName] = useState(order.courierName || '');
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || '');
  const [serviceType, setServiceType] = useState<'Normal' | 'Express'>(
    order.serviceType || (order.deliveryMethod === 'express' ? 'Express' : 'Normal')
  );
  const [weightGrams, setWeightGrams] = useState(order.packageWeightGrams ? String(order.packageWeightGrams) : '');
  const [saving, setSaving] = useState(false);

  const handleSaveLogistics = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const wt = weightGrams.trim() ? Math.round(Number(weightGrams)) : null;
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          courierName: courierName.trim(),
          trackingNumber: trackingNumber.trim(),
          serviceType,
          packageWeightGrams: wt !== null && Number.isFinite(wt) && wt > 0 ? wt : null,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Failed to save courier details');
      }
      onToast(`Dispatch details saved for ${order.id}`);
      await onUpdated();
    } catch (err: any) {
      alert(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border border-[#E8E2D6] w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-[#FAF8F5] px-5 py-4 border-b border-[#E8E2D6] flex items-center justify-between gap-3">
          <div>
            <h3 className="font-editorial text-lg font-bold text-[#181818]">Order Details · {order.id}</h3>
            <p className="text-[11px] text-[#736E66] font-mono">
              Invoice: {order.invoiceNumber || '-'} · {new Date(order.createdAt).toLocaleString('en-IN')}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-[#EFE9DF] text-[#181818]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto text-xs">
          {/* Print Actions */}
          <div className="flex flex-wrap items-center gap-2 bg-[#FAF8F5] p-3 rounded-xl border border-[#E8E2D6]">
            <button
              type="button"
              onClick={() => onPrintLabel({ ...order, courierName, trackingNumber, serviceType })}
              className="px-3.5 py-2 bg-[#181818] text-white font-semibold rounded-lg hover:bg-[#2C2C2C] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Print Shipping Label</span>
            </button>
            <button
              type="button"
              onClick={() => onPrintInvoice(order)}
              className="px-3.5 py-2 bg-[#8F774B] text-white font-semibold rounded-lg hover:bg-[#7D663E] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Tax Invoice</span>
            </button>
            <button
              type="button"
              onClick={() => onViewInvoice(order)}
              className="px-3 py-2 bg-white border border-[#D5CBB9] text-[#181818] font-semibold rounded-lg hover:bg-[#EFE9DF] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Preview Invoice</span>
            </button>
          </div>

          {/* Buyer & Shipping Address */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl border border-[#E8E2D6] space-y-1">
              <p className="text-[10px] uppercase tracking-wider font-bold text-[#8F774B]">Ship To</p>
              <p className="font-bold text-sm text-[#181818]">{order.shippingAddress?.fullName || order.customer?.name || '-'}</p>
              <p className="text-[#524E47]">{order.shippingAddress?.street || '-'}</p>
              {order.shippingAddress?.apartment && (
                <p className="text-[#524E47]">Landmark: {order.shippingAddress.apartment}</p>
              )}
              <p className="text-[#524E47]">
                {order.shippingAddress?.city || '-'}, {order.shippingAddress?.state || '-'} - {order.shippingAddress?.pincode || '-'}
              </p>
              <p className="text-[#181818] font-medium pt-0.5">
                Ph: {order.shippingAddress?.phone || order.customer?.phone || '-'}
              </p>
              <p className="text-[#736E66]">{order.customer?.email || '-'}</p>
            </div>

            <div className="p-3.5 rounded-xl border border-[#E8E2D6] space-y-1">
              <p className="text-[10px] uppercase tracking-wider font-bold text-[#8F774B]">Payment &amp; Totals</p>
              <p>
                Method: <strong className="uppercase">{order.paymentMethod}</strong> · Status:{' '}
                <strong className="capitalize">{order.paymentStatus}</strong>
              </p>
              <p>Subtotal: <strong>₹{(order.subtotal || 0).toLocaleString('en-IN')}</strong></p>
              {(order.discount || 0) > 0 && (
                <p className="text-emerald-800">Discount: -₹{order.discount.toLocaleString('en-IN')}</p>
              )}
              <p>Shipping: <strong>{order.shippingFee ? `₹${order.shippingFee}` : 'FREE'}</strong></p>
              <p>GST: <strong>₹{(order.taxes || 0).toLocaleString('en-IN')}</strong></p>
              <p className="text-sm font-bold text-[#181818] pt-1 border-t border-[#EFE9DF]">
                Total: ₹{(order.total || 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Line Items */}
          <div className="border border-[#E8E2D6] rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F5] text-[#524E47] border-b border-[#E8E2D6] text-[10px] uppercase">
                <tr>
                  <th className="py-2 px-3">Product &amp; SKU</th>
                  <th className="py-2 px-3">HSN</th>
                  <th className="py-2 px-3 text-center">Qty</th>
                  <th className="py-2 px-3 text-right">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DF]">
                {order.items.map((it, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      <p className="font-semibold text-[#181818]">{it.product?.name || '-'}</p>
                      <p className="text-[10px] font-mono text-[#736E66]">
                        {it.product?.sku || '-'} · {it.color || '-'} · Size {it.size || '-'}
                      </p>
                    </td>
                    <td className="py-2 px-3 font-mono text-[#524E47]">{it.product?.hsnCode || '-'}</td>
                    <td className="py-2 px-3 text-center font-bold">{it.quantity}</td>
                    <td className="py-2 px-3 text-right font-semibold">₹{(it.unitPrice || 0).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Optional Courier & Scan-Ready AWB Editor */}
          <form onSubmit={handleSaveLogistics} className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E8E2D6] space-y-3">
            <p className="font-bold text-[#181818]">Courier, Service &amp; AWB Details (Optional)</p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-[#524E47] mb-1">Courier Name</label>
                <input
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="Delhivery / Blue Dart"
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#524E47] mb-1">AWB (Type or Scan)</label>
                <input
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="Scan or type AWB"
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono uppercase text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#524E47] mb-1">Service Type</label>
                <select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value === 'Express' ? 'Express' : 'Normal')}
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-white text-xs"
                >
                  <option value="Normal">Normal</option>
                  <option value="Express">Express</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[#524E47] mb-1">Weight (grams)</label>
                <input
                  type="number"
                  min={1}
                  value={weightGrams}
                  onChange={(e) => setWeightGrams(e.target.value)}
                  placeholder="e.g. 450"
                  className="w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-white font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-[#181818] text-white font-semibold rounded-lg hover:bg-[#2C2C2C] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{saving ? 'Saving...' : 'Save Dispatch Info'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
