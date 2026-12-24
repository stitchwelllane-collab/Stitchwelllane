import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, ImagePlus, Loader2, Plus, QrCode, RefreshCw, Sparkles, Star, Store, Trash2, X } from 'lucide-react';
import { Product, ProductVariantColor, ProductVariantSize, Supplier } from '../types';
import { BarcodeModal } from './admin/BarcodeModal';
import { CATEGORIES as CENTRAL_CATEGORIES, getDefaultGenderForCategory, normalizeProductCategories } from '../data/categories';
import type { HsnSuggestionResult } from '../data/hsnGst';
import { buildSkuPrefix, normalizeSupplierProductCode } from '../utils/skuUtils';

interface Props {
  product: Product | null; // null = new product
  token: string | null;
  suppliers?: Supplier[];
  onCancel: () => void;
  onSaved: (message: string) => void | Promise<void>;
}

const CATEGORIES: { value: Product['category']; label: string }[] = [...CENTRAL_CATEGORIES]
  .sort((a, b) => a.sortOrder - b.sortOrder)
  .map((c) => ({ value: c.key, label: c.label }));
const OCCASIONS: Product['occasion'][] = ['festive', 'party', 'casual', 'everyday', 'office', 'seasonal'];

const input =
  'w-full px-3.5 py-2.5 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] focus:bg-white focus:outline-none focus:border-[#3D4E41]';
const label = 'block mb-1 font-semibold text-[#524E47]';
const card = 'bg-white p-5 sm:p-6 rounded-xl border border-[#E8E2D6] shadow-xs space-y-4';
const h3 = 'text-sm font-bold uppercase tracking-wider text-[#3D4E41] border-b border-[#F0ECE1] pb-2';

/** Shrinks a photo in the browser (max 1600px, JPEG) so uploads are fast even on mobile data. */
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the photo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This file is not a photo'));
      img.onload = () => {
        const max = 1600;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Browser cannot process photos'));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export default function ProductEditor({ product, token, suppliers = [], onCancel, onSaved }: Props) {
  const isEdit = Boolean(product);
  const [name, setName] = useState(product?.name || '');
  const [skuMode, setSkuMode] = useState<'auto' | 'manual'>(
    product ? (product.skuGenerationMode || 'manual') : 'auto'
  );
  const [sku, setSku] = useState(product?.sku || '');
  const [barcode, setBarcode] = useState(product?.barcode || product?.sku || '');
  // Admin-private supplier linkage & original supplier code (always separate from internal SKU)
  const [supplierId, setSupplierId] = useState(product?.supplierId || '');
  const [supplierName, setSupplierName] = useState(product?.supplierName || '');
  const [customSupplierMode, setCustomSupplierMode] = useState(Boolean(!product?.supplierId && product?.supplierName));
  const [supplierProductCode, setSupplierProductCode] = useState(product?.supplierProductCode || '');
  const [gstRatePercent, setGstRatePercent] = useState(
    product?.gstRatePercent !== undefined && product?.gstRatePercent !== null ? String(product.gstRatePercent) : ''
  );
  // Independent HSN Code state (NEVER modifies gstRatePercent or saves unconfirmed suggestions)
  const [hsnCode, setHsnCode] = useState(product?.hsnCode || '');
  const [hsnMeta, setHsnMeta] = useState<{
    hsnDescription?: string;
    hsnSource?: string;
    hsnVerifiedAt?: string;
    hsnAutoFilled?: boolean;
  }>({
    hsnDescription: product?.hsnDescription,
    hsnSource: product?.hsnSource,
    hsnVerifiedAt: product?.hsnVerifiedAt,
    hsnAutoFilled: product?.hsnAutoFilled,
  });
  const [hsnDirty, setHsnDirty] = useState(false);
  const [hsnLoading, setHsnLoading] = useState(false);
  const [hsnError, setHsnError] = useState('');
  const [hsnSuggestion, setHsnSuggestion] = useState<HsnSuggestionResult | null>(null);
  const [hsnNotice, setHsnNotice] = useState('');
  const hsnInputRef = useRef<HTMLInputElement>(null);
  const [skuStatus, setSkuStatus] = useState<'idle' | 'available' | 'taken'>('idle');
  const [skuConflictName, setSkuConflictName] = useState('');
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);

  // Optional initial/restock supplier batch (admin-only, never stored on public Product)
  const [recordBatch, setRecordBatch] = useState(false);
  const [batchSupplierId, setBatchSupplierId] = useState('');
  const [batchDate, setBatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [batchBuyPrice, setBatchBuyPrice] = useState('');
  const [batchExtraCost, setBatchExtraCost] = useState('0');
  const [batchNotes, setBatchNotes] = useState('');

  const [slug, setSlug] = useState(product?.slug || '');
  const [category, setCategory] = useState<Product['category']>(product?.category || 'ethnic');
  const [categories, setCategories] = useState<Product['category'][]>(() =>
    normalizeProductCategories(product?.category || 'ethnic', product?.categories)
  );
  const [gender, setGender] = useState<Product['gender']>(product?.gender || 'women');
  const [occasion, setOccasion] = useState<Product['occasion']>(product?.occasion || 'festive');
  const [price, setPrice] = useState(String(product?.price ?? ''));
  const [originalPrice, setOriginalPrice] = useState(String(product?.originalPrice ?? ''));
  const [shortSummary, setShortSummary] = useState(product?.shortSummary || '');
  const [description, setDescription] = useState(product?.description || '');
  const [fitGuidance, setFitGuidance] = useState(product?.fitGuidance || '');
  const [inclusions, setInclusions] = useState((product?.packageInclusions || []).join('\n'));
  const [fabric, setFabric] = useState(product?.fabricComposition || '');
  const [material, setMaterial] = useState(product?.material || '');
  const [care, setCare] = useState((product?.careInstructions || ['Dry clean recommended', 'Store folded in a cloth bag']).join('\n'));
  const [images, setImages] = useState<string[]>(product?.images ? [...product.images] : []);
  const [imageUrl, setImageUrl] = useState('');
  const [colors, setColors] = useState<ProductVariantColor[]>(
    product?.colors?.length ? product.colors.map((c) => ({ ...c })) : [{ name: '', hex: '#7A1F2B', inStock: true }]
  );
  const [sizes, setSizes] = useState<ProductVariantSize[]>(
    product?.sizes?.length
      ? product.sizes.map((s) => ({ ...s }))
      : ['M (38)', 'L (40)', 'XL (42)', 'XXL (44)'].map((size) => ({ size, stock: 5 }))
  );
  const [isNewArrival, setIsNewArrival] = useState(product?.isNewArrival ?? true);
  const [isBestSeller, setIsBestSeller] = useState(product?.isBestSeller ?? false);
  const [isFeatured, setIsFeatured] = useState(product?.isFeatured ?? true);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const fetchNextSku = async (overrideGender?: string, overrideCategory?: string) => {
    if (!token) return;
    try {
      const params = new URLSearchParams({
        gender: overrideGender || gender,
        category: overrideCategory || category,
      });
      const res = await fetch(`/api/admin/sku/next?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.sku) {
        setSku(data.sku);
        setBarcode((prev) => (!prev || prev === sku ? data.sku : prev));
        setSkuStatus('available');
        setSkuConflictName('');
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!isEdit && skuMode === 'auto' && token) {
      fetchNextSku(gender, category);
    }
  }, [isEdit, skuMode, gender, category, token]);

  useEffect(() => {
    const clean = sku.trim().toUpperCase();
    if (!clean || !token) {
      setSkuStatus('idle');
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ sku: clean });
        if (product?.id) params.set('excludeId', product.id);
        const res = await fetch(`/api/admin/sku/check?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok) {
          setSkuStatus(data.available ? 'available' : 'taken');
          setSkuConflictName(data.conflictProduct?.name || '');
        }
      } catch {
        // ignore
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [sku, token, product?.id]);

  const uploadFiles = async (files: FileList | null) => {
    if (!files || !files.length || !token) return;
    setError('');
    const list = Array.from(files);
    setUploading((n) => n + list.length);
    for (const file of list) {
      try {
        const dataUrl = await compressImage(file);
        const res = await fetch('/api/admin/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ dataUrl }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.url) throw new Error(data.error || 'Upload failed');
        setImages((prev) => [...prev, data.url]);
      } catch (e: any) {
        setError(`${file.name}: ${e?.message || 'upload failed'}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const move = (i: number, dir: -1 | 1) =>
    setImages((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const priceNum = Math.round(Number(price));
    const origNum = Math.round(Number(originalPrice)) || priceNum;
    if (!name.trim()) return setError('Product name is required.');
    if (!priceNum || priceNum < 1) return setError('Enter a selling price in ₹.');
    if (origNum < priceNum) return setError('MRP (original price) cannot be lower than the selling price.');
    if (!images.length) return setError('Add at least one photo.');
    const cleanColors = colors.filter((c) => c.name.trim()).map((c) => ({ ...c, name: c.name.trim() }));
    if (!cleanColors.length) return setError('Add at least one colour name.');
    const cleanSizes = sizes
      .filter((s) => s.size.trim())
      .map((s) => ({
        size: s.size.trim(),
        stock: Math.max(0, Math.round(Number(s.stock) || 0)),
        ...(s.variantId ? { variantId: s.variantId } : {}),
      }));
    if (!cleanSizes.length) return setError('Add at least one size.');
    if (!token) return setError('Your admin session expired. Please log in again.');
    if (skuMode === 'manual' && !sku.trim()) return setError('Enter a unique manual SKU or switch to Automatic SKU generation.');
    if (skuStatus === 'taken' && (skuMode === 'manual' || isEdit)) return setError(`Product code "${sku.trim().toUpperCase()}" is already used by "${skuConflictName}".`);
    if (recordBatch && (!batchSupplierId || !batchBuyPrice)) {
      return setError('Please select a supplier and enter Purchase Price to record the supplier batch.');
    }

    const finalSku = sku.trim().toUpperCase();
    const finalBarcode = barcode.trim().toUpperCase() || finalSku;
    const cleanSupplierCode = normalizeSupplierProductCode(supplierProductCode);
    const cleanSupplierName = supplierName.trim();
    const cleanHsn = hsnCode.trim();
    if (cleanHsn && !/^\d{4,8}$/.test(cleanHsn)) {
      return setError('HSN Code must be 4 to 8 digits (or leave blank).');
    }

    const payload: Record<string, any> = {
      name: name.trim(),
      sku: finalSku,
      skuGenerationMode: skuMode,
      supplierId: supplierId || '',
      supplierName: cleanSupplierName,
      supplierProductCode: cleanSupplierCode,
      barcode: finalBarcode,
      gstRatePercent:
        gstRatePercent.trim() !== '' && Number.isFinite(Number(gstRatePercent))
          ? Math.max(0, Math.min(40, Math.round(Number(gstRatePercent) * 100) / 100))
          : undefined,
      slug: slug.trim() || slugify(name),
      category,
      categories: normalizeProductCategories(category, categories),
      gender,
      occasion,
      price: priceNum,
      originalPrice: origNum,
      discountPercent: origNum > priceNum ? Math.round(((origNum - priceNum) / origNum) * 100) : 0,
      images,
      shortSummary: shortSummary.trim(),
      description: description.trim() || shortSummary.trim() || name.trim(),
      fitGuidance: fitGuidance.trim(),
      packageInclusions: lines(inclusions),
      fabricComposition: fabric.trim(),
      material: material.trim() || fabric.trim(),
      careInstructions: lines(care),
      colors: cleanColors,
      sizes: recordBatch ? cleanSizes.map((s) => ({ ...s, stock: 0 })) : cleanSizes,
      isNewArrival,
      isBestSeller,
      isFeatured,
    };

    // Only send HSN fields when the admin explicitly entered, edited, or confirmed a suggestion.
    // Leaving HSN untouched on edit preserves stored DB values verbatim.
    if (hsnDirty || (!isEdit && cleanHsn)) {
      payload.hsnCode = cleanHsn || '';
      payload.hsnDescription = cleanHsn ? hsnMeta.hsnDescription || '' : '';
      payload.hsnSource = cleanHsn ? hsnMeta.hsnSource || 'Manual Admin Entry' : '';
      payload.hsnVerifiedAt = cleanHsn ? hsnMeta.hsnVerifiedAt || new Date().toISOString().slice(0, 10) : '';
      payload.hsnAutoFilled = false;
    }

    setSaving(true);
    try {
      const res = await fetch(isEdit ? `/api/products/${product!.id}` : '/api/products', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);

      if (recordBatch && batchSupplierId && data.id) {
        const totalBatchQty = cleanSizes.reduce((acc, s) => acc + s.stock, 0);
        const batchRes = await fetch('/api/admin/batches', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            productId: data.id,
            supplierId: batchSupplierId,
            supplierProductCode: cleanSupplierCode || undefined,
            purchaseDate: batchDate,
            quantityPurchased: Math.max(1, totalBatchQty),
            purchasePrice: Number(batchBuyPrice) || 0,
            additionalCosts: Number(batchExtraCost) || 0,
            sizeBreakdown: cleanSizes,
            notes: batchNotes || undefined,
          }),
        });
        const batchData = await batchRes.json().catch(() => ({}));
        if (!batchRes.ok) {
          throw new Error(`Product saved, but batch failed: ${batchData.error || batchRes.status}`);
        }
      }

      await onSaved(isEdit ? 'Product updated — website and app now show the change' : 'New product is live on website and app');
    } catch (err: any) {
      setError(err?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSuggestHsn = async () => {
    if (!token) {
      setHsnError('Your admin session expired. Please log in again.');
      return;
    }
    if (!name.trim() && !description.trim() && !category) {
      setHsnError('Enter a product name, category, or description first.');
      return;
    }
    setHsnError('');
    setHsnNotice('');
    setHsnLoading(true);
    try {
      const res = await fetch('/api/admin/hsn/suggest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          category,
          categories,
          gender,
          fabricComposition: fabric.trim(),
          material: material.trim(),
          shortSummary: shortSummary.trim(),
          description: description.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to suggest HSN code (${res.status})`);
      }
      setHsnSuggestion(data as HsnSuggestionResult);
    } catch (e: any) {
      setHsnError(e?.message || 'Could not fetch HSN suggestion.');
    } finally {
      setHsnLoading(false);
    }
  };

  const handleAcceptHsnSuggestion = () => {
    if (!hsnSuggestion?.hsnCode) return;
    // IMPORTANT: Updates ONLY HSN fields in editor state — NEVER touches gstRatePercent or auto-saves.
    setHsnCode(hsnSuggestion.hsnCode);
    setHsnMeta({
      hsnDescription: hsnSuggestion.hsnDescription,
      hsnSource: `${hsnSuggestion.source} (Admin Confirmed)`,
      hsnVerifiedAt: hsnSuggestion.verifiedAt,
      hsnAutoFilled: false,
    });
    setHsnDirty(true);
    setHsnError('');
    setHsnNotice(`HSN ${hsnSuggestion.hsnCode} placed in the field (not saved yet). Click "Save changes" to store. GST Rate % was not changed.`);
    setHsnSuggestion(null);
  };

  const handleRejectHsnSuggestion = () => {
    setHsnSuggestion(null);
    setHsnNotice('Suggestion dismissed. Existing HSN Code and GST Rate % remain unchanged.');
  };

  const handleManualHsnEditFocus = () => {
    setHsnSuggestion(null);
    hsnInputRef.current?.focus();
    hsnInputRef.current?.select();
  };

  const totalStock = sizes.reduce((a, s) => a + (Number(s.stock) || 0), 0);

  return (
    <div className="space-y-6 max-w-4xl text-xs">
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E8E2D6]">
        <div>
          <h2 className="text-xl sm:text-2xl font-editorial font-bold text-[#181818]">
            {isEdit ? `Edit: ${product!.name}` : 'Add New Product'}
          </h2>
          <p className="text-xs text-[#666056] mt-0.5">
            Saved changes appear on the website and in the mobile app right away.
          </p>
        </div>
        <button type="button" onClick={onCancel} className="px-3.5 py-1.5 border border-[#D5CBB9] rounded-lg text-xs font-semibold text-[#524E47] hover:bg-[#FAF8F5]">
          Cancel
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* PHOTOS */}
        <div className={card}>
          <h3 className={h3}>1. Photos ({images.length})</h3>
          <p className="text-[#666056]">The first photo is the main photo. Upload straight from your phone or computer.</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
            {images.map((src, i) => (
              <div key={`${src}-${i}`} className="relative group rounded-lg overflow-hidden border border-[#E8E2D6] bg-[#FAF8F5]">
                <img src={src} alt="" className="w-full aspect-[3/4] object-cover" />
                {i === 0 && (
                  <span className="absolute top-1 left-1 bg-[#3D4E41] text-white text-[9px] font-bold px-1.5 py-0.5 rounded">MAIN</span>
                )}
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 p-1">
                  <button type="button" title="Move left" onClick={() => move(i, -1)} className="p-1 text-white disabled:opacity-30" disabled={i === 0}>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  {i !== 0 && (
                    <button type="button" title="Make main photo" onClick={() => setImages((p) => [p[i], ...p.filter((_, k) => k !== i)])} className="p-1 text-white">
                      <Star className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button type="button" title="Remove" onClick={() => setImages((p) => p.filter((_, k) => k !== i))} className="p-1 text-red-200">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" title="Move right" onClick={() => move(i, 1)} className="p-1 text-white disabled:opacity-30" disabled={i === images.length - 1}>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="aspect-[3/4] rounded-lg border-2 border-dashed border-[#D5CBB9] flex flex-col items-center justify-center gap-1 text-[#3D4E41] hover:bg-[#FAF8F5]"
            >
              {uploading > 0 ? <Loader2 className="w-6 h-6 animate-spin" /> : <ImagePlus className="w-6 h-6" />}
              <span className="font-semibold">{uploading > 0 ? `Uploading ${uploading}…` : 'Add photos'}</span>
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => uploadFiles(e.target.files)} />
          <div className="flex gap-2">
            <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="…or paste a photo link (https://…)" className={input} />
            <button
              type="button"
              onClick={() => {
                const u = imageUrl.trim();
                if (u) setImages((p) => [...p, u]);
                setImageUrl('');
              }}
              className="px-4 rounded-lg border border-[#D5CBB9] font-semibold whitespace-nowrap hover:bg-[#FAF8F5]"
            >
              Add link
            </button>
          </div>
        </div>

        {/* BASIC */}
        <div className={card}>
          <h3 className={h3}>2. Name & price</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={label}>Product name *</label>
              <input
                value={name}
                required
                onChange={(e) => {
                  setName(e.target.value);
                  if (!isEdit) setSlug(slugify(e.target.value));
                }}
                placeholder="e.g. Pure Georgette Sharara Set with Dupatta"
                className={input}
              />
            </div>
            <div>
              <label className={label}>Selling price (₹, before GST) *</label>
              <input type="number" min={1} required value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>MRP / original price (₹) — shown crossed out</label>
              <input type="number" min={0} value={originalPrice} onChange={(e) => setOriginalPrice(e.target.value)} placeholder="Same as selling price" className={input} />
            </div>
            <div>
              <label className={label}>Primary Category</label>
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as Product['category'];
                  setCategory(nextCat);
                  setCategories((prev) => normalizeProductCategories(nextCat, prev));
                  const autoGender = getDefaultGenderForCategory(nextCat);
                  if (autoGender === 'women') {
                    setGender('women');
                  }
                }}
                className={input}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={label}>Also Show in Additional Categories (Optional — multi-category)</label>
              <div className="flex flex-wrap gap-1.5 p-2.5 bg-[#FAF8F5] border border-[#E8E2D6] rounded-lg">
                {CATEGORIES.map((c) => {
                  const isPrimary = c.value === category;
                  const checked = isPrimary || categories.includes(c.value);
                  return (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => {
                        if (isPrimary) return;
                        setCategories((prev) => {
                          const exists = prev.includes(c.value);
                          const next = exists ? prev.filter((x) => x !== c.value) : [...prev, c.value];
                          return normalizeProductCategories(category, next);
                        });
                        if (!checked && getDefaultGenderForCategory(c.value) === 'women' && gender === 'men') {
                          setGender('women');
                        }
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isPrimary
                          ? 'bg-[#181818] text-white border-[#181818]'
                          : checked
                          ? 'bg-[#3D4E41] text-white border-[#3D4E41]'
                          : 'bg-white text-[#524E47] border-[#D5CBB9] hover:border-[#181818]'
                      }`}
                      title={isPrimary ? 'Primary category (always included)' : 'Click to toggle additional category'}
                    >
                      {checked ? '✓ ' : '+ '}
                      {c.label}
                      {isPrimary ? ' (Primary)' : ''}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#736E66] mt-1">
                Product will appear in every checked category above and when customers search similar categories.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>For</label>
                <select value={gender} onChange={(e) => setGender(e.target.value as Product['gender'])} className={input}>
                  <option value="women">Women</option>
                  <option value="men">Men</option>
                  <option value="unisex">Unisex</option>
                </select>
              </div>
              <div>
                <label className={label}>Occasion</label>
                <select value={occasion} onChange={(e) => setOccasion(e.target.value as Product['occasion'])} className={input}>
                  {OCCASIONS.map((o) => (
                    <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="sm:col-span-2 rounded-xl border border-[#E8E2D6] bg-[#FAF8F5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="font-semibold text-[#181818] block">SKU Generation Method &amp; Your Unique Product SKU *</label>
                  <p className="text-[11px] text-[#736E66]">
                    Format: <span className="font-mono font-semibold text-[#8F774B]">SL-[GENDER]-[CATEGORY]-[SEQUENCE]</span> (next prefix:{' '}
                    <span className="font-mono">{buildSkuPrefix(gender, category)}####</span>). One parent SKU per product — size stock stays grouped below.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-lg border border-[#D5CBB9] bg-white p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setSkuMode('auto');
                        if (!isEdit) fetchNextSku(gender, category);
                      }}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        skuMode === 'auto' ? 'bg-[#181818] text-[#D5B778]' : 'text-[#524E47] hover:bg-[#FAF8F5]'
                      }`}
                    >
                      Automatic
                    </button>
                    <button
                      type="button"
                      onClick={() => setSkuMode('manual')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        skuMode === 'manual' ? 'bg-[#181818] text-[#D5B778]' : 'text-[#524E47] hover:bg-[#FAF8F5]'
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                  {sku.trim() && (
                    <button
                      type="button"
                      onClick={() => setShowBarcodeModal(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7A3E36] hover:underline"
                    >
                      <QrCode className="w-3 h-3" /> Barcode/QR
                    </button>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  value={sku}
                  onChange={(e) => {
                    if (skuMode === 'manual' || isEdit) {
                      setSku(e.target.value.toUpperCase());
                    }
                  }}
                  readOnly={skuMode === 'auto' && !isEdit}
                  placeholder={skuMode === 'auto' ? `${buildSkuPrefix(gender, category)}0001` : 'Enter custom SKU e.g. SL-W-KS-0001'}
                  className={`${input} font-mono uppercase ${skuMode === 'auto' && !isEdit ? 'bg-[#F3EFE8] text-[#181818] font-bold' : 'bg-white'}`}
                />
                {skuMode === 'auto' && (
                  <button
                    type="button"
                    onClick={() => fetchNextSku(gender, category)}
                    className="px-3.5 py-2 rounded-lg border border-[#D5CBB9] bg-white hover:bg-[#F3EFE8] inline-flex items-center gap-1.5 text-xs font-semibold text-[#3D4E41] whitespace-nowrap cursor-pointer"
                    title="Generate next available sequential SKU"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                )}
              </div>
              {isEdit && (
                <p className="text-[11px] text-[#736E66]">
                  Existing SKU is preserved automatically unless you manually change it.
                </p>
              )}
              {skuStatus === 'available' && (
                <p className="text-[11px] text-emerald-700 font-medium">Unique SKU available</p>
              )}
              {skuStatus === 'taken' && (
                <p className="text-[11px] text-red-600 font-semibold">
                  Already assigned to "{skuConflictName}"
                </p>
              )}

              {/* Separate Admin-Private Supplier Identification */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E8E2D6]">
                <div>
                  <label className="block mb-1 font-semibold text-[#524E47] text-xs">
                    Supplier Name <span className="font-normal text-[#736E66]">(Private · Admin Only)</span>
                  </label>
                  <select
                    value={customSupplierMode ? '__custom__' : supplierId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setCustomSupplierMode(false);
                        setSupplierId('');
                        setSupplierName('');
                      } else if (val === '__custom__') {
                        setCustomSupplierMode(true);
                        setSupplierId('');
                      } else {
                        const found = suppliers.find((s) => s.id === val);
                        setCustomSupplierMode(false);
                        setSupplierId(val);
                        setSupplierName(found?.name || '');
                        if (!batchSupplierId) setBatchSupplierId(val);
                      }
                    }}
                    className={`${input} bg-white`}
                  >
                    <option value="">Select supplier (optional)</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.shopName} ({s.city})
                      </option>
                    ))}
                    <option value="__custom__">+ Enter custom supplier name</option>
                  </select>
                  {(customSupplierMode || suppliers.length === 0) && (
                    <input
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      placeholder="Type supplier name (e.g. Supplier A)"
                      className={`${input} bg-white mt-2`}
                    />
                  )}
                </div>
                <div>
                  <label className="block mb-1 font-semibold text-[#524E47] text-xs">
                    Supplier Original Product Code <span className="font-normal text-[#736E66]">(Private · Admin Only)</span>
                  </label>
                  <input
                    value={supplierProductCode}
                    onChange={(e) => setSupplierProductCode(e.target.value.toUpperCase())}
                    placeholder="e.g. DB-51, US-1831, DY-3"
                    className={`${input} bg-white font-mono uppercase`}
                  />
                  <p className="text-[10px] text-[#736E66] mt-1">
                    Always stored separately from your internal SKU and hidden from customers.
                  </p>
                </div>
              </div>
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="font-semibold text-[#524E47]">Barcode, Slug &amp; GST Rate %</label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value.toUpperCase())}
                  placeholder="Barcode (default = SKU)"
                  className={`${input} font-mono uppercase`}
                />
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="url-slug"
                  className={`${input} font-mono`}
                />
                <input
                  type="number"
                  min={0}
                  max={40}
                  step="0.5"
                  value={gstRatePercent}
                  onChange={(e) => setGstRatePercent(e.target.value)}
                  placeholder="GST % (auto 5% / 18% slab)"
                  className={`${input} font-mono`}
                  title="Optional product-level GST %. Leave blank to use the standard slab (5% up to ₹2,500, 18% above)."
                />
              </div>
            </div>
          </div>

          {/* Independent HSN Code Field + Read-Only Suggestion Assistant */}
          <div className="rounded-xl border border-[#E8E2D6] bg-[#FAF8F5] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label htmlFor="product-hsn-input" className="font-semibold text-[#181818] block">
                  HSN Code <span className="text-[11px] font-normal text-[#736E66]">(Optional · Independent of GST Rate %)</span>
                </label>
                <p className="text-[11px] text-[#736E66] mt-0.5">
                  HSN Code and GST Rate % are completely separate. Suggesting an HSN never changes your GST calculation.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSuggestHsn}
                disabled={hsnLoading}
                className="px-3.5 py-2 rounded-lg bg-[#181818] text-white text-xs font-semibold hover:bg-[#2F2E2C] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {hsnLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#D5B778]" />
                )}
                <span>{hsnLoading ? 'Checking...' : 'Suggest HSN Code'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
              <div>
                <input
                  id="product-hsn-input"
                  ref={hsnInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={hsnCode}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 8);
                    setHsnCode(digitsOnly);
                    setHsnMeta({
                      hsnDescription: digitsOnly ? (digitsOnly === product?.hsnCode ? product?.hsnDescription : undefined) : undefined,
                      hsnSource: digitsOnly ? 'Manual Admin Entry' : undefined,
                      hsnVerifiedAt: digitsOnly ? new Date().toISOString().slice(0, 10) : undefined,
                      hsnAutoFilled: false,
                    });
                    setHsnDirty(true);
                    setHsnError('');
                    setHsnNotice('');
                  }}
                  placeholder="Enter 4–8 digit HSN code (e.g. 6204)"
                  className={`${input} bg-white font-mono tracking-wider`}
                />
                {hsnCode && !/^\d{4,8}$/.test(hsnCode) && (
                  <p className="text-[11px] text-rose-700 mt-1 font-medium">
                    HSN Code must be between 4 and 8 digits.
                  </p>
                )}
              </div>

              <div className="text-[11px] text-[#666056] space-y-0.5 pt-1">
                {hsnMeta.hsnDescription && (
                  <p className="text-[#181818] font-medium leading-snug">{hsnMeta.hsnDescription}</p>
                )}
                {hsnMeta.hsnSource && (
                  <p className="text-[10.5px] text-[#736E66]">
                    Source: {hsnMeta.hsnSource}
                    {hsnMeta.hsnVerifiedAt ? ` · ${hsnMeta.hsnVerifiedAt}` : ''}
                  </p>
                )}
                {!hsnCode && !hsnMeta.hsnDescription && (
                  <p className="text-[#736E66]">No HSN code saved for this product yet.</p>
                )}
              </div>
            </div>

            {hsnError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{hsnError}</span>
              </div>
            )}

            {hsnNotice && (
              <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-medium flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{hsnNotice}</span>
              </div>
            )}

            {hsnSuggestion && (
              <div
                className={`rounded-lg border p-3.5 space-y-2.5 ${
                  hsnSuggestion.requiresManualVerification
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-white border-[#C6AB6E] text-[#181818]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {hsnSuggestion.hsnCode ? (
                      <span className="font-mono text-sm font-bold px-2.5 py-0.5 rounded bg-[#181818] text-white tracking-wider">
                        {hsnSuggestion.hsnCode}
                      </span>
                    ) : (
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-200 text-amber-950">
                        No exact match
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                        hsnSuggestion.confidence === 'high'
                          ? 'bg-emerald-100 text-emerald-800'
                          : hsnSuggestion.confidence === 'medium'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      Confidence: {hsnSuggestion.confidence}
                    </span>
                    {hsnSuggestion.requiresManualVerification && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Manual Verification Required
                      </span>
                    )}
                  </div>
                </div>

                {hsnSuggestion.hsnDescription && (
                  <p className="text-xs font-medium leading-snug">{hsnSuggestion.hsnDescription}</p>
                )}
                <p className="text-[11px] opacity-90">{hsnSuggestion.message}</p>
                {hsnSuggestion.missingFields?.length > 0 && (
                  <p className="text-[10.5px] font-medium">
                    Missing details: {hsnSuggestion.missingFields.join(', ')}
                  </p>
                )}
                <p className="text-[10px] opacity-75">
                  Source: {hsnSuggestion.source} · Verified {hsnSuggestion.verifiedAt} · Does not alter GST Rate %
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {hsnSuggestion.hsnCode && (
                    <button
                      type="button"
                      onClick={handleAcceptHsnSuggestion}
                      className="px-3 py-1.5 rounded-lg bg-[#181818] text-white text-[11px] font-semibold hover:bg-[#2F2E2C] cursor-pointer"
                    >
                      Accept Suggestion
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleManualHsnEditFocus}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#D5CBB9] text-[#181818] text-[11px] font-semibold hover:bg-[#F3EFE8] cursor-pointer"
                  >
                    Manual Edit
                  </button>
                  <button
                    type="button"
                    onClick={handleRejectHsnSuggestion}
                    className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 text-[11px] font-semibold hover:bg-rose-50 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-4 pt-1">
            {[
              ['New arrival', isNewArrival, setIsNewArrival],
              ['Best seller', isBestSeller, setIsBestSeller],
              ['Show on home page', isFeatured, setIsFeatured],
            ].map(([text, val, set]: any) => (
              <label key={text} className="flex items-center gap-2 font-semibold text-[#181818] cursor-pointer">
                <input type="checkbox" checked={val} onChange={(e) => set(e.target.checked)} className="w-4 h-4 accent-[#3D4E41]" />
                {text}
              </label>
            ))}
          </div>
        </div>

        {/* SIZES & COLOURS */}
        <div className={card}>
          <h3 className={h3}>3. Sizes & stock ({totalStock} pieces)</h3>
          <div className="space-y-2">
            {sizes.map((s, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input value={s.size} onChange={(e) => setSizes((p) => p.map((x, k) => (k === i ? { ...x, size: e.target.value } : x)))} placeholder="Size e.g. L (40) or Free Size" className={input} />
                <input type="number" min={0} value={s.stock} onChange={(e) => setSizes((p) => p.map((x, k) => (k === i ? { ...x, stock: Number(e.target.value) } : x)))} className={`${input} max-w-[110px]`} />
                <span className="text-[#666056] w-8">pcs</span>
                <button type="button" onClick={() => setSizes((p) => p.filter((_, k) => k !== i))} className="p-2 text-red-600 hover:bg-red-50 rounded"><X className="w-4 h-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setSizes((p) => [...p, { size: '', stock: 1 }])} className="flex items-center gap-1 font-semibold text-[#3D4E41]">
              <Plus className="w-4 h-4" /> Add size
            </button>
          </div>

          <h3 className={`${h3} pt-3`}>Colours</h3>
          <div className="space-y-2">
            {colors.map((c, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input type="color" value={c.hex || '#000000'} onChange={(e) => setColors((p) => p.map((x, k) => (k === i ? { ...x, hex: e.target.value } : x)))} className="w-11 h-10 rounded border border-[#D5CBB9] bg-white p-0.5" />
                <input value={c.name} onChange={(e) => setColors((p) => p.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} placeholder="Colour name e.g. Royal Maroon" className={input} />
                <label className="flex items-center gap-1 whitespace-nowrap">
                  <input type="checkbox" checked={c.inStock} onChange={(e) => setColors((p) => p.map((x, k) => (k === i ? { ...x, inStock: e.target.checked } : x)))} className="accent-[#3D4E41]" />
                  In stock
                </label>
                <button type="button" onClick={() => setColors((p) => p.filter((_, k) => k !== i))} className="p-2 text-red-600 hover:bg-red-50 rounded"><X className="w-4 h-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setColors((p) => [...p, { name: '', hex: '#C9A24B', inStock: true }])} className="flex items-center gap-1 font-semibold text-[#3D4E41]">
              <Plus className="w-4 h-4" /> Add colour
            </button>
          </div>
        </div>

        {/* DETAILS */}
        <div className={card}>
          <h3 className={h3}>4. Details</h3>
          <div className="space-y-4">
            <div>
              <label className={label}>Short summary (1–2 lines, shown near the price)</label>
              <textarea rows={2} value={shortSummary} onChange={(e) => setShortSummary(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Full description</label>
              <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>What's in the set (one item per line)</label>
              <textarea rows={3} value={inclusions} onChange={(e) => setInclusions(e.target.value)} placeholder={'Top (Length 44")\nPalazzo (Length 39")\nDupatta (2.2 m)'} className={input} />
            </div>
            <div>
              <label className={label}>Fit & length guidance</label>
              <textarea rows={2} value={fitGuidance} onChange={(e) => setFitGuidance(e.target.value)} className={input} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={label}>Fabric</label>
                <input value={fabric} onChange={(e) => setFabric(e.target.value)} placeholder="e.g. Pure Faux Georgette with sequence work" className={input} />
              </div>
              <div>
                <label className={label}>Material (short)</label>
                <input value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="e.g. Georgette" className={input} />
              </div>
            </div>
            <div>
              <label className={label}>Care instructions (one per line)</label>
              <textarea rows={2} value={care} onChange={(e) => setCare(e.target.value)} className={input} />
            </div>
          </div>
        </div>

        {/* SUPPLIER & INITIAL PURCHASE BATCH (ADMIN ONLY) */}
        <div className={card}>
          <div className="flex items-center justify-between border-b border-[#F0ECE1] pb-2">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#3D4E41] flex items-center gap-2">
              <Store className="w-4 h-4" /> 5. Supplier & Purchase Batch (Private Admin Record)
            </h3>
            <label className="flex items-center gap-2 font-semibold text-[#7A3E36] cursor-pointer">
              <input
                type="checkbox"
                checked={recordBatch}
                onChange={(e) => setRecordBatch(e.target.checked)}
                className="w-4 h-4 accent-[#7A3E36]"
              />
              {isEdit ? 'Record New Purchase Lot' : 'Link Supplier Purchase Batch'}
            </label>
          </div>
          {recordBatch ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="sm:col-span-2">
                <label className={label}>Supplier *</label>
                <select
                  value={batchSupplierId}
                  onChange={(e) => setBatchSupplierId(e.target.value)}
                  className={input}
                >
                  <option value="">Select Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.shopName} ({s.city})
                    </option>
                  ))}
                </select>
                {suppliers.length === 0 && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Add a supplier under Suppliers & Batches first, then link batches anytime without overwriting history.
                  </p>
                )}
              </div>
              <div>
                <label className={label}>Purchase Date *</label>
                <input type="date" value={batchDate} onChange={(e) => setBatchDate(e.target.value)} className={input} />
              </div>
              <div>
                <label className={label}>Purchase Price / Piece (₹) *</label>
                <input
                  type="number"
                  min={0}
                  value={batchBuyPrice}
                  onChange={(e) => setBatchBuyPrice(e.target.value)}
                  placeholder="e.g. 950"
                  className={input}
                />
              </div>
              <div>
                <label className={label}>Additional Costs (Transport / Stitch / Pack ₹)</label>
                <input
                  type="number"
                  min={0}
                  value={batchExtraCost}
                  onChange={(e) => setBatchExtraCost(e.target.value)}
                  className={input}
                />
              </div>
              <div>
                <label className={label}>Batch Notes</label>
                <input
                  value={batchNotes}
                  onChange={(e) => setBatchNotes(e.target.value)}
                  placeholder="Uses size quantities above"
                  className={input}
                />
              </div>
            </div>
          ) : (
            <p className="text-[#666056]">
              Optional: Never exposed to customers. You can also record multiple supplier batches later in Suppliers & Batches.
            </p>
          )}
        </div>

        {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">{error}</div>}

        <div className="flex justify-end gap-3 sticky bottom-0 bg-[#FAF8F5]/95 py-3">
          <button type="button" onClick={onCancel} className="px-5 py-3 border border-[#D5CBB9] rounded-lg font-semibold">Cancel</button>
          <button
            type="submit"
            disabled={saving || uploading > 0}
            className="px-8 py-3 bg-[#181818] text-white font-semibold rounded-lg uppercase tracking-wider hover:bg-[#2C2C2C] disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {isEdit ? 'Save changes' : 'Publish product'}
          </button>
        </div>
      </form>

      {showBarcodeModal && (
        <BarcodeModal
          sku={sku || 'SWL-001'}
          barcodeValue={barcode || sku || 'SWL-001'}
          productName={name || 'StitchwellLane Garment'}
          price={Number(price) || undefined}
          category={category}
          onClose={() => setShowBarcodeModal(false)}
        />
      )}
    </div>
  );
}
