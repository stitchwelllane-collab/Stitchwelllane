import React, { useState, useEffect } from 'react';
import { Building2, Upload, Check, Trash2, Loader2 } from 'lucide-react';
import { BusinessSettings } from '../../types';

interface Props {
  adminToken: string;
  initialSettings: BusinessSettings | null;
  onSaved: (settings: BusinessSettings) => void;
  onToast: (msg: string) => void;
}

const emptyAddr = { shopNo: '', building: '', area: '', city: '', state: '', pin: '' };

const fallbackSettings: BusinessSettings = {
  storeName: 'Stitchwell Lane',
  legalName: 'StitchwellLane Apparel Atelier',
  registeredAddress: {
    shopNo: 'Plot No. 84',
    building: 'Ashoknagar',
    area: 'Nr. Dhanmora Charrasta, Singanpore Road',
    city: 'Surat',
    state: 'Gujarat',
    pin: '395004',
  },
  gstin: '',
  state: 'Gujarat',
  stateCode: '24',
  returnSameAsRegistered: true,
  returnAddress: { ...emptyAddr },
  phone: '',
  email: 'care@stitchwelllane.com',
  signatureImage: '',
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

export const BusinessDetailsCard: React.FC<Props> = ({ adminToken, initialSettings, onSaved, onToast }) => {
  const [form, setForm] = useState<BusinessSettings>(initialSettings || fallbackSettings);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'logoImage' | 'signatureImage' | null>(null);

  useEffect(() => {
    if (initialSettings) setForm(initialSettings);
  }, [initialSettings]);

  const inputCls =
    'w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] focus:bg-white focus:outline-none text-xs text-[#181818]';
  const labelCls = 'block text-[11px] font-semibold text-[#524E47] mb-1';

  const handleImageUpload = async (field: 'logoImage' | 'signatureImage', file: File | undefined) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/admin/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'Upload failed');
      setForm((prev) => ({ ...prev, [field]: data.url }));
      onToast(field === 'logoImage' ? 'Store logo uploaded — click Save Business Details to apply.' : 'Signature uploaded — click Save Business Details to apply.');
    } catch (e: any) {
      alert(e.message || 'Image upload failed (use PNG/JPG/WEBP under 3.5MB)');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/business-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save business details');
      setForm(data);
      onSaved(data);
      onToast('Business details saved — applied to all future and reprinted labels & invoices.');
    } catch (e: any) {
      alert(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-white p-6 rounded-xl border border-[#E8E2D6] shadow-xs space-y-6 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F0ECE1]">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6]">
            <Building2 className="w-4 h-4 text-[#3D4E41]" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[#181818]">Business Details (Tax Invoices &amp; Shipping Labels)</h3>
            <p className="text-[11px] text-[#666056]">
              Used across every Tax Invoice and 100×150 mm Courier Shipping Label.
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 bg-[#181818] text-white font-semibold rounded-lg hover:bg-[#2C2C2C] flex items-center gap-1.5 disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          <span>{saving ? 'Saving...' : 'Save Business Details'}</span>
        </button>
      </div>

      {/* Store Identity & Tax Registration */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className={labelCls}>Store Name</label>
          <input
            value={form.storeName}
            onChange={(e) => setForm({ ...form, storeName: e.target.value })}
            placeholder="Stitchwell Lane"
            className={inputCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Legal / Registered Name</label>
          <input
            value={form.legalName}
            onChange={(e) => setForm({ ...form, legalName: e.target.value })}
            placeholder="StitchwellLane Apparel Atelier"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>GSTIN</label>
          <input
            value={form.gstin}
            onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
            placeholder="24XXXXXXXXXX1Z5"
            className={`${inputCls} font-mono uppercase`}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls}>Home State</label>
            <input
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              placeholder="Gujarat"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>State Code</label>
            <input
              value={form.stateCode}
              onChange={(e) => setForm({ ...form, stateCode: e.target.value })}
              placeholder="24"
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
      </div>

      {/* Contact */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Support / Business Phone</label>
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+91 98XXXXXXXX"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Support / Business Email</label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="care@stitchwelllane.com"
            className={inputCls}
          />
        </div>
      </div>

      {/* Registered Address */}
      <div className="pt-3 border-t border-[#F0ECE1] space-y-2.5">
        <h4 className="font-bold uppercase tracking-wider text-[11px] text-[#3D4E41]">Registered Address</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className={labelCls}>Shop / Plot No.</label>
            <input
              value={form.registeredAddress.shopNo}
              onChange={(e) =>
                setForm({ ...form, registeredAddress: { ...form.registeredAddress, shopNo: e.target.value } })
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Building / Society</label>
            <input
              value={form.registeredAddress.building}
              onChange={(e) =>
                setForm({ ...form, registeredAddress: { ...form.registeredAddress, building: e.target.value } })
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Area / Road / Landmark</label>
            <input
              value={form.registeredAddress.area}
              onChange={(e) =>
                setForm({ ...form, registeredAddress: { ...form.registeredAddress, area: e.target.value } })
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>City</label>
            <input
              value={form.registeredAddress.city}
              onChange={(e) =>
                setForm({ ...form, registeredAddress: { ...form.registeredAddress, city: e.target.value } })
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>State</label>
            <input
              value={form.registeredAddress.state}
              onChange={(e) =>
                setForm({ ...form, registeredAddress: { ...form.registeredAddress, state: e.target.value } })
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>PIN Code</label>
            <input
              value={form.registeredAddress.pin}
              onChange={(e) =>
                setForm({ ...form, registeredAddress: { ...form.registeredAddress, pin: e.target.value } })
              }
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
      </div>

      {/* Return Address */}
      <div className="pt-3 border-t border-[#F0ECE1] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold uppercase tracking-wider text-[11px] text-[#3D4E41]">Return Address (Labels)</h4>
          <label className="flex items-center gap-2 font-semibold text-[#181818] cursor-pointer">
            <input
              type="checkbox"
              checked={form.returnSameAsRegistered}
              onChange={(e) => setForm({ ...form, returnSameAsRegistered: e.target.checked })}
              className="w-4 h-4 accent-[#3D4E41]"
            />
            Same as Registered Address
          </label>
        </div>

        {!form.returnSameAsRegistered && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className={labelCls}>Return Shop / Plot No.</label>
              <input
                value={form.returnAddress.shopNo}
                onChange={(e) =>
                  setForm({ ...form, returnAddress: { ...form.returnAddress, shopNo: e.target.value } })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Return Building</label>
              <input
                value={form.returnAddress.building}
                onChange={(e) =>
                  setForm({ ...form, returnAddress: { ...form.returnAddress, building: e.target.value } })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Return Area / Road</label>
              <input
                value={form.returnAddress.area}
                onChange={(e) =>
                  setForm({ ...form, returnAddress: { ...form.returnAddress, area: e.target.value } })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Return City</label>
              <input
                value={form.returnAddress.city}
                onChange={(e) =>
                  setForm({ ...form, returnAddress: { ...form.returnAddress, city: e.target.value } })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Return State</label>
              <input
                value={form.returnAddress.state}
                onChange={(e) =>
                  setForm({ ...form, returnAddress: { ...form.returnAddress, state: e.target.value } })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Return PIN Code</label>
              <input
                value={form.returnAddress.pin}
                onChange={(e) =>
                  setForm({ ...form, returnAddress: { ...form.returnAddress, pin: e.target.value } })
                }
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Invoice Numbering & GST Defaults */}
      <div className="pt-3 border-t border-[#F0ECE1] space-y-2.5">
        <h4 className="font-bold uppercase tracking-wider text-[11px] text-[#3D4E41]">
          Sequential Invoice Numbering &amp; Default GST Rates
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className={labelCls}>Invoice Prefix</label>
            <input
              value={form.invoicePrefix}
              onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
              placeholder="SL/2026-27/"
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Next Number</label>
            <input
              type="number"
              min={1}
              value={form.nextInvoiceNumber}
              onChange={(e) => setForm({ ...form, nextInvoiceNumber: Math.max(1, Number(e.target.value) || 1) })}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Default GST % (&le; ₹{form.gstThreshold})</label>
            <input
              type="number"
              min={0}
              max={40}
              step="0.5"
              value={form.defaultGstRateLow}
              onChange={(e) => setForm({ ...form, defaultGstRateLow: Number(e.target.value) || 0 })}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Default GST % (&gt; ₹{form.gstThreshold})</label>
            <input
              type="number"
              min={0}
              max={40}
              step="0.5"
              value={form.defaultGstRateHigh}
              onChange={(e) => setForm({ ...form, defaultGstRateHigh: Number(e.target.value) || 0 })}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Slab Threshold (₹)</label>
            <input
              type="number"
              min={0}
              value={form.gstThreshold}
              onChange={(e) => setForm({ ...form, gstThreshold: Math.max(0, Number(e.target.value) || 0) })}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label className={labelCls}>Default Service</label>
            <select
              value={form.defaultServiceType}
              onChange={(e) =>
                setForm({ ...form, defaultServiceType: e.target.value === 'Express' ? 'Express' : 'Normal' })
              }
              className={inputCls}
            >
              <option value="Normal">Normal</option>
              <option value="Express">Express</option>
            </select>
          </div>
        </div>
        <p className="text-[11px] text-[#736E66]">
          Next generated invoice number preview:{' '}
          <strong className="font-mono text-[#181818]">
            {form.invoicePrefix}{String(form.nextInvoiceNumber).padStart(4, '0')}
          </strong>
          {' '}(existing invoices keep their original numbers forever).
        </p>
      </div>

      {/* Logo & Authorised Signature Uploads */}
      <div className="pt-3 border-t border-[#F0ECE1] grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#181818]">Store Logo (Optional)</span>
            {form.logoImage && (
              <button
                type="button"
                onClick={() => setForm({ ...form, logoImage: '/images/stitchwell_lane_logo.jpg' })}
                className="text-[11px] text-rose-700 hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" /> Reset
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {form.logoImage && (
              <img src={form.logoImage} alt="Store Logo" className="h-12 w-12 object-contain bg-white border border-[#E8E2D6] rounded p-1" />
            )}
            <label className="px-3 py-1.5 bg-white border border-[#D5CBB9] rounded-lg font-semibold cursor-pointer hover:bg-[#F0EAE1] inline-flex items-center gap-1.5">
              {uploadingField === 'logoImage' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{uploadingField === 'logoImage' ? 'Uploading...' : 'Upload Logo'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleImageUpload('logoImage', e.target.files?.[0])}
              />
            </label>
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-[#E8E2D6] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#181818]">Authorised Signature (Optional)</span>
            {form.signatureImage && (
              <button
                type="button"
                onClick={() => setForm({ ...form, signatureImage: '' })}
                className="text-[11px] text-rose-700 hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" /> Remove
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {form.signatureImage ? (
              <img src={form.signatureImage} alt="Signature" className="h-12 max-w-[130px] object-contain bg-white border border-[#E8E2D6] rounded p-1" />
            ) : (
              <span className="text-[11px] text-[#888073]">No signature uploaded</span>
            )}
            <label className="px-3 py-1.5 bg-white border border-[#D5CBB9] rounded-lg font-semibold cursor-pointer hover:bg-[#F0EAE1] inline-flex items-center gap-1.5">
              {uploadingField === 'signatureImage' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{uploadingField === 'signatureImage' ? 'Uploading...' : 'Upload Signature'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleImageUpload('signatureImage', e.target.files?.[0])}
              />
            </label>
          </div>
        </div>
      </div>
    </form>
  );
};
