import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, ImagePlus, Loader2, Plus, QrCode, RefreshCw, Sparkles, Star, Store, Trash2, X } from 'lucide-react';
import { Product, ProductVariantColor, ProductVariantSize, Supplier } from '../types';
import { BarcodeModal } from './admin/BarcodeModal';
import { CATEGORIES as CENTRAL_CATEGORIES, getDefaultGenderForCategory, normalizeProductCategories } from '../data/categories';
import { HsnClassificationResult } from '../data/hsnGst';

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
  const [sku, setSku] = useState(product?.sku || '');
  const [barcode, setBarcode] = useState(product?.barcode || product?.sku || '');
  const [hsnCode, setHsnCode] = useState(product?.hsnCode || '');
  const [gstRatePercent, setGstRatePercent] = useState(
    product?.gstRatePercent !== undefined && product?.gstRatePercent !== null ? String(product.gstRatePercent) : ''
  );
  const [hsnManualOverride, setHsnManualOverride] = useState(Boolean(product?.hsnCode && !product?.hsnAutoFilled));
  const [gstManualOverride, setGstManualOverride] = useState(
    Boolean(product?.gstRatePercent !== undefined && product?.gstRatePercent !== null && !product?.hsnAutoFilled)
  );
  const [hsnAutoFilled, setHsnAutoFilled] = useState(Boolean(product?.hsnAutoFilled));
  const [gstAutoFilled, setGstAutoFilled] = useState(Boolean(product?.hsnAutoFilled && product?.gstRatePercent !== undefined));
  const [hsnChecking, setHsnChecking] = useState(false);
  const [hsnMeta, setHsnMeta] = useState<HsnClassificationResult | null>(
    product?.hsnDescription
      ? {
          status: product?.hsnCode ? 'verified' : 'needs_details',
          hsnCode: product.hsnCode,
          hsnDescription: product.hsnDescription,
          gstRatePercent: product.gstRatePercent,
          construction: 'unknown',
          source: product.hsnSource || 'CBIC Notification No. 9/2025-Central Tax (Rate)',
          verifiedAt: product.hsnVerifiedAt || '',
          missingFields: [],
          message: product.hsnDescription,
        }
      : null
  );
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
  const classifySeqRef = useRef(0);
  const skipInitialClassifyRef = useRef(
    Boolean(isEdit && product?.hsnCode && product?.gstRatePercent !== undefined && product?.gstRatePercent !== null)
  );

  const runHsnClassify = async (forceResetOverrides = false) => {
    if (!token) return;
    if (forceResetOverrides) {
      setHsnManualOverride(false);
      setGstManualOverride(false);
    }
    const seq = ++classifySeqRef.current;
    setHsnChecking(true);
    try {
      const res = await fetch('/api/admin/hsn/classify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          category,
          categories,
          gender,
          fabricComposition: fabric,
          material,
          shortSummary,
          description,
          price,
        }),
      });
      const data: HsnClassificationResult = await res.json();
      if (seq !== classifySeqRef.current || !res.ok) return;
      setHsnMeta(data);

      const allowHsnAuto = forceResetOverrides || !hsnManualOverride;
      const allowGstAuto = forceResetOverrides || !gstManualOverride;

      if (data.status === 'verified') {
        if (allowHsnAuto && data.hsnCode) {
          setHsnCode(data.hsnCode);
          setHsnAutoFilled(true);
          setHsnManualOverride(false);
        }
        if (allowGstAuto && typeof data.gstRatePercent === 'number') {
          setGstRatePercent(String(data.gstRatePercent));
          setGstAutoFilled(true);
          setGstManualOverride(false);
        }
      } else {
        // Insufficient / unverified classification: never apply an unverified GST rate
        if (allowHsnAuto) {
          setHsnCode(data.hsnCode || '');
          setHsnAutoFilled(Boolean(data.hsnCode));
        }
        if (allowGstAuto) {
          setGstRatePercent('');
          setGstAutoFilled(false);
        }
      }
    } catch {
      // ignore network interruptions during typing
    } finally {
      if (seq === classifySeqRef.current) {
        setHsnChecking(false);
      }
    }
  };

  useEffect(() => {
    if (!token) return;
    if (skipInitialClassifyRef.current) {
      skipInitialClassifyRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      runHsnClassify(false);
    }, 350);
    return () => clearTimeout(timer);
  }, [token, category, categories, gender, name, fabric, material, shortSummary, description, price]);

  const fetchNextSku = async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/admin/sku/next', {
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
    if (!isEdit && !sku && token) {
      fetchNextSku();
    }
  }, [isEdit, token]);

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
      .map((s) => ({ size: s.size.trim(), stock: Math.max(0, Math.round(Number(s.stock) || 0)) }));
    if (!cleanSizes.length) return setError('Add at least one size.');
    if (!token) return setError('Your admin session expired. Please log in again.');
    if (skuStatus === 'taken') return setError(`Product code "${sku.trim().toUpperCase()}" is already used by "${skuConflictName}".`);
    if (recordBatch && (!batchSupplierId || !batchBuyPrice)) {
      return setError('Please select a supplier and enter Purchase Price to record the supplier batch.');
    }

    const finalSku = sku.trim().toUpperCase();
    const finalBarcode = barcode.trim().toUpperCase() || finalSku;

    const payload = {
      name: name.trim(),
      sku: finalSku,
      barcode: finalBarcode,
      hsnCode: hsnCode.trim() || undefined,
      gstRatePercent:
        gstRatePercent.trim() !== '' && Number.isFinite(Number(gstRatePercent))
          ? Math.max(0, Math.min(40, Math.round(Number(gstRatePercent) * 100) / 100))
          : undefined,
      hsnDescription: hsnMeta?.hsnDescription || product?.hsnDescription || undefined,
      hsnSource: hsnMeta?.source || product?.hsnSource || undefined,
      hsnVerifiedAt: hsnMeta?.verifiedAt || product?.hsnVerifiedAt || undefined,
      hsnAutoFilled: hsnAutoFilled || gstAutoFilled,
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
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-[#524E47]">Unique Product Code (SKU) *</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={fetchNextSku}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3D4E41] hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" /> Auto SWL
                  </button>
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
              <input
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="SWL-001"
                className={`${input} font-mono uppercase`}
              />
              {skuStatus === 'available' && (
                <p className="text-[11px] text-emerald-700 mt-1">Unique SKU available</p>
              )}
              {skuStatus === 'taken' && (
                <p className="text-[11px] text-red-600 mt-1 font-semibold">
                  Already assigned to "{skuConflictName}"
                </p>
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="font-semibold text-[#524E47]">Barcode, Slug, HSN Code &amp; GST Rate %</label>
                <div className="flex items-center gap-2 text-[11px]">
                  {hsnChecking && (
                    <span className="inline-flex items-center gap-1 text-[#736E66]">
                      <Loader2 className="w-3 h-3 animate-spin" /> Checking HSN &amp; GST...
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => runHsnClassify(true)}
                    disabled={hsnChecking}
                    className="inline-flex items-center gap-1 font-semibold text-[#3D4E41] hover:underline disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" /> Auto-detect HSN &amp; GST
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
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
                <div className="relative">
                  <input
                    value={hsnCode}
                    onChange={(e) => {
                      setHsnCode(e.target.value.replace(/\s+/g, ''));
                      setHsnManualOverride(true);
                      setHsnAutoFilled(false);
                    }}
                    placeholder="HSN Code"
                    className={`${input} font-mono pr-16`}
                    title="GST HSN Code — auto-filled from verified CBIC tariff, editable by admin"
                  />
                  {hsnAutoFilled && hsnCode.trim() ? (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                      Auto-filled
                    </span>
                  ) : hsnManualOverride && hsnCode.trim() ? (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-stone-200 text-stone-700 text-[9px] font-semibold">
                      Manual
                    </span>
                  ) : null}
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step="0.5"
                    value={gstRatePercent}
                    onChange={(e) => {
                      setGstRatePercent(e.target.value);
                      setGstManualOverride(true);
                      setGstAutoFilled(false);
                    }}
                    placeholder="GST %"
                    className={`${input} font-mono pr-16`}
                    title="Applicable GST % — auto-filled from CBIC Notification No. 9/2025, editable by admin"
                  />
                  {gstAutoFilled && gstRatePercent.trim() ? (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                      Auto-filled
                    </span>
                  ) : gstManualOverride && gstRatePercent.trim() ? (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-stone-200 text-stone-700 text-[9px] font-semibold">
                      Manual
                    </span>
                  ) : null}
                </div>
              </div>

              {hsnMeta?.status === 'verified' && (
                <div className="mt-2 p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-950 space-y-0.5">
                  <div className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">
                        HSN {hsnMeta.hsnCode}: {hsnMeta.hsnDescription}
                      </span>
                      {hsnMeta.slabRule && (
                        <p className="text-emerald-900 mt-0.5">
                          GST Rate: <strong>{hsnMeta.gstRatePercent}%</strong> — {hsnMeta.slabRule}
                        </p>
                      )}
                      <p className="text-[10px] text-emerald-800/80 mt-0.5">
                        Source: {hsnMeta.source}
                        {hsnMeta.verifiedAt ? ` · Last verified: ${hsnMeta.verifiedAt}` : ''}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {hsnMeta?.status === 'needs_details' && (
                <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-950 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Classification needs more product details</p>
                    <p className="mt-0.5">{hsnMeta.message}</p>
                    {hsnMeta.missingFields.length > 0 && (
                      <p className="text-[10px] text-amber-900 mt-0.5">
                        Missing: {hsnMeta.missingFields.join(', ')}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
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
