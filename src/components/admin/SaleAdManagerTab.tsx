import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  Upload,
  Loader2,
  Sparkles,
  Power,
  X,
  ArrowRight,
  Clock,
  ImagePlus,
  AlertTriangle,
  CheckCircle2,
  Megaphone,
} from 'lucide-react';
import type { Product, SaleAdPosition, SaleAdvertisement } from '../../types';
import {
  SALE_AD_POSITIONS,
  formatISTDateTime,
  getSaleAdPositionLabel,
  getSaleAdStatus,
  toSaleAdDateTimeInput,
} from '../../utils/saleAdUtils';
import { getISTDateTimeInputValue } from '../../utils/couponUtils';

interface Props {
  adminToken: string;
  products: Product[];
  onRefreshStorefront: () => Promise<void> | void;
  onToast: (msg: string) => void;
}

interface FormState {
  title: string;
  subtitle: string;
  bannerImage: string;
  discountPercentage: string;
  description: string;
  buttonText: string;
  buttonUrl: string;
  startDate: string;
  expiryDate: string;
  position: SaleAdPosition;
  priority: string;
  active: boolean;
}

const inputCls =
  'w-full px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] focus:bg-white focus:outline-none focus:border-[#181818] text-xs';
const labelCls = 'block text-[11px] font-semibold text-[#524E47] mb-1';

/** Compresses uploaded banner images in browser (max 1600px, JPEG) for fast storage & loading. */
function compressBannerImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image'));
      img.onload = () => {
        const max = 1600;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Browser cannot process images'));
        ctx.fillStyle = '#FAF8F5';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function emptyForm(): FormState {
  return {
    title: '',
    subtitle: 'STITCHWELL LANE CLOTHING SL',
    bannerImage: '',
    discountPercentage: '',
    description: '',
    buttonText: 'SHOP SALE COLLECTION',
    buttonUrl: '/shop?occasion=festive',
    startDate: getISTDateTimeInputValue(0),
    expiryDate: getISTDateTimeInputValue(14 * 24 * 60),
    position: 'hero_sale_banner',
    priority: '100',
    active: true,
  };
}

export const SaleAdManagerTab: React.FC<Props> = ({
  adminToken,
  products,
  onRefreshStorefront,
  onToast,
}) => {
  const [ads, setAds] = useState<SaleAdvertisement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [posFilter, setPosFilter] = useState<'all' | SaleAdPosition>('all');
  const [nowTick, setNowTick] = useState(Date.now());

  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewMode, setPreviewMode] = useState<'form' | 'preview'>('form');

  const [deleteTarget, setDeleteTarget] = useState<SaleAdvertisement | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [standalonePreview, setStandalonePreview] = useState<SaleAdvertisement | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const actualMaxProductDiscount = useMemo(() => {
    let max = 0;
    for (const p of products) {
      const orig = Number(p.originalPrice) || 0;
      const sell = Number(p.price) || 0;
      if (orig > sell && sell > 0) {
        const pct = Math.round(((orig - sell) / orig) * 100);
        if (pct > max) max = pct;
      }
    }
    return max;
  }, [products]);

  const fetchAds = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/sale-ads', {
        headers: { Authorization: `Bearer ${adminToken}`, 'Cache-Control': 'no-cache' },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to load advertisements (${res.status})`);
      setAds(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e?.message || 'Unable to load sale advertisements.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    fetchAds();
  }, [fetchAds]);

  // Refresh live IST statuses every 30s without requiring admin reload
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const enrichedAds = useMemo(
    () =>
      ads.map((ad) => ({
        ...ad,
        liveStatus: getSaleAdStatus(ad, nowTick),
      })),
    [ads, nowTick]
  );

  const filteredAds = useMemo(
    () => (posFilter === 'all' ? enrichedAds : enrichedAds.filter((a) => a.position === posFilter)),
    [enrichedAds, posFilter]
  );

  const stats = useMemo(() => {
    const active = enrichedAds.filter((a) => a.liveStatus === 'Active').length;
    const scheduled = enrichedAds.filter((a) => a.liveStatus === 'Scheduled').length;
    const inactiveOrExpired = enrichedAds.filter(
      (a) => a.liveStatus === 'Inactive' || a.liveStatus === 'Expired'
    ).length;
    return { total: enrichedAds.length, active, scheduled, inactiveOrExpired };
  }, [enrichedAds]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setFormError('');
    setPreviewMode('form');
    setShowEditor(true);
  };

  const openEdit = (ad: SaleAdvertisement) => {
    setEditingId(ad.id);
    setForm({
      title: ad.title || '',
      subtitle: ad.subtitle || '',
      bannerImage: ad.bannerImage || '',
      discountPercentage:
        ad.discountPercentage !== undefined && ad.discountPercentage !== null
          ? String(ad.discountPercentage)
          : '',
      description: ad.description || '',
      buttonText: ad.buttonText || '',
      buttonUrl: ad.buttonUrl || '/shop?occasion=festive',
      startDate: toSaleAdDateTimeInput(ad.startDate) || getISTDateTimeInputValue(0),
      expiryDate: toSaleAdDateTimeInput(ad.expiryDate) || getISTDateTimeInputValue(14 * 24 * 60),
      position: ad.position,
      priority: String(ad.priority ?? 10),
      active: Boolean(ad.active),
    });
    setFormError('');
    setPreviewMode('form');
    setShowEditor(true);
  };

  const handleBannerUpload = async (file: File | null) => {
    if (!file || !adminToken) return;
    setFormError('');
    setUploading(true);
    try {
      const dataUrl = await compressBannerImage(file);
      const res = await fetch('/api/admin/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || 'Banner image upload failed');
      setForm((prev) => ({ ...prev, bannerImage: data.url }));
      onToast('Banner image uploaded and ready to save.');
    } catch (e: any) {
      setFormError(e?.message || 'Could not upload banner image.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.title.trim()) return setFormError('Advertisement Title is required.');
    if (!form.startDate || !form.expiryDate) {
      return setFormError('Both Start Date & Time (IST) and End Date & Time (IST) are required.');
    }
    const payload = {
      title: form.title.trim(),
      subtitle: form.subtitle.trim(),
      bannerImage: form.bannerImage.trim(),
      discountPercentage:
        form.discountPercentage.trim() !== '' ? Number(form.discountPercentage) : null,
      description: form.description.trim(),
      buttonText: form.buttonText.trim(),
      buttonUrl: form.buttonUrl.trim() || '/shop?occasion=festive',
      startDate: form.startDate,
      expiryDate: form.expiryDate,
      position: form.position,
      priority: Number(form.priority) || 0,
      active: form.active,
    };

    setSaving(true);
    try {
      const url = editingId
        ? `/api/admin/sale-ads/${encodeURIComponent(editingId)}`
        : '/api/admin/sale-ads';
      const res = await fetch(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);
      setShowEditor(false);
      await fetchAds();
      await onRefreshStorefront();
      onToast(
        editingId
          ? 'Sale advertisement updated — homepage updated automatically.'
          : 'New sale advertisement saved to database.'
      );
    } catch (e: any) {
      setFormError(e?.message || 'Failed to save advertisement.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (ad: SaleAdvertisement) => {
    setTogglingId(ad.id);
    try {
      const res = await fetch(`/api/admin/sale-ads/${encodeURIComponent(ad.id)}/toggle`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ active: !ad.active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update status.');
      await fetchAds();
      await onRefreshStorefront();
      onToast(
        !ad.active
          ? `"${ad.title}" activated.`
          : `"${ad.title}" deactivated and hidden from homepage.`
      );
    } catch (e: any) {
      alert(e?.message || 'Could not update advertisement status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/sale-ads/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete advertisement.');
      const deletedTitle = deleteTarget.title;
      setDeleteTarget(null);
      await fetchAds();
      await onRefreshStorefront();
      onToast(`Deleted "${deletedTitle}" from database.`);
    } catch (e: any) {
      alert(e?.message || 'Could not delete advertisement.');
    } finally {
      setDeleting(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'Active':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Scheduled':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Expired':
        return 'bg-amber-100 text-amber-900 border-amber-200';
      default:
        return 'bg-neutral-200 text-neutral-700 border-neutral-300';
    }
  };

  const renderAdPreview = (ad: {
    title: string;
    subtitle?: string;
    bannerImage?: string;
    discountPercentage?: number | null;
    description?: string;
    buttonText?: string;
    position: SaleAdPosition;
  }) => {
    const rawDisc = Number(ad.discountPercentage) || 0;
    const cappedDisc =
      rawDisc > 0 && actualMaxProductDiscount > 0
        ? Math.min(rawDisc, actualMaxProductDiscount)
        : 0;

    if (ad.position === 'announcement_bar') {
      return (
        <div className="w-full bg-[#181818] border border-[#B89552]/50 py-2.5 px-4 rounded-lg flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
          <Sparkles className="w-3.5 h-3.5 text-[#D5B778]" />
          <span className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#E7CE98]">
            {ad.title || 'Advertisement Title'}
          </span>
          {ad.buttonText && (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold tracking-[0.12em] uppercase text-white border-b border-[#D5B778]">
              {ad.buttonText} <ArrowRight className="w-3 h-3" />
            </span>
          )}
        </div>
      );
    }

    if (ad.position === 'exclusive_sale_picks') {
      return (
        <div className="rounded-lg border border-[#DFCCA3] bg-[#FAF8F5] p-5">
          <div className="flex flex-wrap items-end justify-between gap-2 pb-3 border-b border-[#DFCCA3]">
            <div>
              {ad.subtitle && (
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#9A7836]">
                  {ad.subtitle}
                </p>
              )}
              <h4 className="font-editorial text-2xl font-bold text-[#181818]">
                {ad.title || 'EXCLUSIVE SALE PICKS'}
              </h4>
              {ad.description && <p className="text-xs text-[#666056] mt-0.5">{ad.description}</p>}
            </div>
            {ad.buttonText && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#181818]">
                {ad.buttonText} <ArrowRight className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#736E66] mt-3 italic">
            Live discounted products from your catalogue automatically appear below this header.
          </p>
        </div>
      );
    }

    return (
      <div className="rounded-lg border border-[#D9C7A3] bg-gradient-to-br from-[#F4ECDC] via-[#EDE1CA] to-[#E5D5B7] p-5 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
          <div className="sm:col-span-7 space-y-2.5">
            {ad.subtitle && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#181818] text-[#E7CE98] text-[10px] font-bold tracking-[0.18em] uppercase">
                <Sparkles className="w-3 h-3" /> {ad.subtitle}
              </span>
            )}
            <h4 className="font-editorial text-3xl font-bold text-[#181818] leading-tight">
              {ad.title || 'THE GRAND SALE'}
            </h4>
            {cappedDisc > 0 && (
              <p className="font-editorial text-2xl font-bold text-[#8E6B2D]">
                UP TO {cappedDisc}% OFF
              </p>
            )}
            {ad.description && <p className="text-xs text-[#4A4338] leading-relaxed">{ad.description}</p>}
            {ad.buttonText && (
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded bg-[#181818] text-[#F4ECDC] border border-[#B89552]/60 text-[11px] font-semibold uppercase tracking-[0.14em]">
                {ad.buttonText} <ArrowRight className="w-3.5 h-3.5 text-[#D5B778]" />
              </span>
            )}
          </div>
          <div className="sm:col-span-5 flex justify-center">
            {ad.bannerImage ? (
              <img
                src={ad.bannerImage}
                alt={ad.title}
                className="w-40 aspect-[3/4] object-cover object-top rounded-md border-2 border-[#C9A45A] shadow-lg"
              />
            ) : (
              <div className="w-40 aspect-[3/4] rounded-md border-2 border-dashed border-[#C9A45A] bg-white/60 flex flex-col items-center justify-center text-center p-3 text-[10px] text-[#7A6B4A]">
                <ImagePlus className="w-5 h-5 mb-1" />
                Uses live top-discount product photo
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E8E2D6]">
        <div>
          <h2 className="text-2xl font-editorial font-bold text-[#181818] flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#8F774B]" />
            Sale Advertisement Manager
          </h2>
          <p className="text-xs text-[#666056] mt-0.5">
            Manage database-backed homepage Announcement Bars, Hero Sale Banners, and Exclusive Sale Picks with IST scheduling.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2.5 bg-[#181818] text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-[#2F2E2C] inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Sale Advertisement</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white p-4 rounded-xl border border-[#E8E2D6]">
          <p className="text-[11px] text-[#736E66] uppercase tracking-wider font-semibold">Total Ads</p>
          <p className="text-2xl font-bold text-[#181818] mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-emerald-200">
          <p className="text-[11px] text-emerald-800 uppercase tracking-wider font-semibold">Active Live</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.active}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-blue-200">
          <p className="text-[11px] text-blue-800 uppercase tracking-wider font-semibold">Scheduled</p>
          <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">{stats.scheduled}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#E8E2D6]">
          <p className="text-[11px] text-[#736E66] uppercase tracking-wider font-semibold">Inactive / Expired</p>
          <p className="text-2xl font-bold text-[#524E47] mt-1 tabular-nums">{stats.inactiveOrExpired}</p>
        </div>
      </div>

      {/* Honest Discount Cap Info */}
      <div className="px-4 py-2.5 rounded-lg bg-[#FAF5E9] border border-[#DFCCA3] text-[11.5px] text-[#4E4124] flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-[#8F774B] shrink-0" />
        <span>
          Real live max product discount is currently <strong>{actualMaxProductDiscount}%</strong>. Editing advertisements never changes product prices or GST, and advertised discounts are automatically capped at real live product markdowns.
        </span>
      </div>

      {/* Position Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { value: 'all', label: 'All Positions' },
          ...SALE_AD_POSITIONS.map((p) => ({ value: p.value, label: p.label })),
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setPosFilter(tab.value as 'all' | SaleAdPosition)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              posFilter === tab.value
                ? 'bg-[#181818] text-white border-[#181818]'
                : 'bg-white text-[#524E47] border-[#D5CBB9] hover:bg-[#FAF8F5]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Ads List */}
      {loading ? (
        <div className="py-16 bg-white rounded-xl border border-[#E8E2D6] flex flex-col items-center justify-center gap-2 text-xs text-[#736E66]">
          <Loader2 className="w-6 h-6 animate-spin text-[#8F774B]" />
          <span>Loading advertisements from database...</span>
        </div>
      ) : filteredAds.length === 0 ? (
        <div className="py-14 bg-white rounded-xl border border-[#E8E2D6] text-center space-y-2.5 px-4">
          <Megaphone className="w-8 h-8 text-[#C5BBAA] mx-auto" />
          <p className="text-sm font-semibold text-[#181818]">No sale advertisements found</p>
          <p className="text-xs text-[#736E66]">
            Create a new advertisement to promote live Stitchwelllane offers on the homepage.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-2 px-4 py-2 bg-[#181818] text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            + Add Sale Advertisement
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredAds.map((ad) => (
            <div
              key={ad.id}
              className="bg-white rounded-xl border border-[#E8E2D6] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4 justify-between shadow-2xs"
            >
              <div className="flex items-start gap-4 min-w-0">
                {ad.bannerImage ? (
                  <img
                    src={ad.bannerImage}
                    alt={ad.title}
                    className="w-16 h-20 rounded-lg object-cover object-top border border-[#E8E2D6] shrink-0"
                  />
                ) : (
                  <div className="w-16 h-20 rounded-lg bg-[#F3EFE8] border border-[#E8E2D6] flex items-center justify-center text-[#8F774B] shrink-0">
                    <Megaphone className="w-5 h-5" />
                  </div>
                )}

                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-[#FAF5E9] border border-[#DFCCA3] text-[#6B5426] text-[10px] font-bold uppercase tracking-wider">
                      {getSaleAdPositionLabel(ad.position)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wider ${renderStatusBadge(
                        ad.liveStatus
                      )}`}
                    >
                      {ad.liveStatus}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#F3EFE8] text-[#524E47] text-[10px] font-mono font-bold">
                      Priority {ad.priority}
                    </span>
                    {ad.discountPercentage ? (
                      <span className="px-2 py-0.5 rounded bg-[#181818] text-[#E7CE98] text-[10px] font-bold">
                        Up to {ad.discountPercentage}% Off
                      </span>
                    ) : null}
                  </div>

                  <h3 className="text-sm font-bold text-[#181818] truncate">{ad.title}</h3>
                  {ad.subtitle && <p className="text-[11px] font-medium text-[#8F774B]">{ad.subtitle}</p>}
                  {ad.description && <p className="text-xs text-[#666056] line-clamp-2">{ad.description}</p>}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-[#736E66] pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatISTDateTime(ad.startDate)} → {formatISTDateTime(ad.expiryDate)}
                    </span>
                    {ad.buttonUrl && (
                      <span className="font-mono text-[10px] bg-[#FAF8F5] px-1.5 py-0.5 rounded border border-[#E8E2D6]">
                        {ad.buttonText || 'CTA'} → {ad.buttonUrl}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
                <button
                  type="button"
                  onClick={() => setStandalonePreview(ad)}
                  className="px-3 py-1.5 rounded-lg border border-[#D5CBB9] bg-white hover:bg-[#FAF8F5] text-xs font-semibold text-[#181818] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(ad)}
                  className="px-3 py-1.5 rounded-lg border border-[#D5CBB9] bg-white hover:bg-[#FAF8F5] text-xs font-semibold text-[#181818] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={togglingId === ad.id}
                  onClick={() => handleToggleActive(ad)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 border cursor-pointer disabled:opacity-50 ${
                    ad.active
                      ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {togglingId === ad.id ? '...' : ad.active ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(ad)}
                  className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
                  title="Delete advertisement"
                  aria-label={`Delete ${ad.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Advertisement Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#E8E2D6] shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#FAF8F5] border-b border-[#E8E2D6] flex items-center justify-between gap-2">
              <div>
                <h3 className="font-editorial text-xl font-bold text-[#181818]">
                  {editingId ? 'Edit Sale Advertisement' : 'Create Sale Advertisement'}
                </h3>
                <p className="text-[11px] text-[#736E66]">
                  All changes save directly to the database and reflect automatically on the homepage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="p-1.5 rounded-full hover:bg-[#EFE9DF] text-[#524E47] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form vs Live Preview Toggle */}
            <div className="px-5 py-2 bg-white border-b border-[#EFE9DF] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode('form')}
                className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                  previewMode === 'form' ? 'bg-[#181818] text-white' : 'text-[#524E47] hover:bg-[#FAF8F5]'
                }`}
              >
                Edit Details
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('preview')}
                className={`px-3 py-1 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  previewMode === 'preview' ? 'bg-[#8F774B] text-white' : 'text-[#524E47] hover:bg-[#FAF8F5]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Live Preview
              </button>
            </div>

            {previewMode === 'preview' ? (
              <div className="flex-1 overflow-y-auto p-5 bg-[#FAF8F5] space-y-3">
                <p className="text-xs font-semibold text-[#524E47]">
                  Preview for position: <strong>{getSaleAdPositionLabel(form.position)}</strong>
                </p>
                {renderAdPreview({
                  title: form.title,
                  subtitle: form.subtitle,
                  bannerImage: form.bannerImage,
                  discountPercentage: form.discountPercentage ? Number(form.discountPercentage) : null,
                  description: form.description,
                  buttonText: form.buttonText,
                  position: form.position,
                })}
                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('form')}
                    className="px-4 py-2 border border-[#D5CBB9] bg-white rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Back to Edit
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Advertisement Title *</label>
                    <input
                      value={form.title}
                      onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder="e.g. THE GRAND SALE"
                      className={inputCls}
                      required
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Subtitle / Brand Label</label>
                    <input
                      value={form.subtitle}
                      onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
                      placeholder="e.g. STITCHWELL LANE CLOTHING SL"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Discount Percentage (optional, capped at {actualMaxProductDiscount}%)</label>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={form.discountPercentage}
                      onChange={(e) => setForm((p) => ({ ...p, discountPercentage: e.target.value }))}
                      placeholder="e.g. 50"
                      className={`${inputCls} font-mono`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={labelCls}>Description</label>
                    <textarea
                      rows={2}
                      value={form.description}
                      onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                      placeholder="Discover timeless elegance with our premium collection for men and women."
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Button Text</label>
                    <input
                      value={form.buttonText}
                      onChange={(e) => setForm((p) => ({ ...p, buttonText: e.target.value }))}
                      placeholder="e.g. SHOP SALE COLLECTION"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Button Destination URL</label>
                    <input
                      value={form.buttonUrl}
                      onChange={(e) => setForm((p) => ({ ...p, buttonUrl: e.target.value }))}
                      placeholder="/shop?occasion=festive"
                      className={`${inputCls} font-mono`}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Display Position *</label>
                    <select
                      value={form.position}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, position: e.target.value as SaleAdPosition }))
                      }
                      className={inputCls}
                    >
                      {SALE_AD_POSITIONS.map((pos) => (
                        <option key={pos.value} value={pos.value}>
                          {pos.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={labelCls}>Display Priority (higher = shown first)</label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={form.priority}
                      onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                      className={`${inputCls} font-mono`}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Start Date &amp; Time (IST) *</label>
                    <input
                      type="datetime-local"
                      value={form.startDate}
                      onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))}
                      className={`${inputCls} min-h-[40px] [color-scheme:light]`}
                      required
                    />
                  </div>

                  <div>
                    <label className={labelCls}>End Date &amp; Time (IST) *</label>
                    <input
                      type="datetime-local"
                      value={form.expiryDate}
                      onChange={(e) => setForm((p) => ({ ...p, expiryDate: e.target.value }))}
                      className={`${inputCls} min-h-[40px] [color-scheme:light]`}
                      required
                    />
                  </div>

                  {/* Banner Image Upload */}
                  <div className="sm:col-span-2 space-y-2 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E8E2D6]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-[#181818]">
                        Banner Image <span className="font-normal text-[#736E66]">(optional — uses live top-discount product photo if empty)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleBannerUpload(e.target.files?.[0] || null)}
                        />
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg bg-[#181818] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#2F2E2C] cursor-pointer disabled:opacity-50"
                        >
                          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                        </button>
                        {form.bannerImage && (
                          <button
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, bannerImage: '' }))}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-700 text-[11px] font-semibold hover:bg-rose-50 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      value={form.bannerImage}
                      onChange={(e) => setForm((p) => ({ ...p, bannerImage: e.target.value }))}
                      placeholder="Or paste /api/images/... or https:// image URL"
                      className={`${inputCls} bg-white font-mono`}
                    />
                    {form.bannerImage && (
                      <img
                        src={form.bannerImage}
                        alt="Banner preview"
                        className="h-24 w-auto rounded-lg border border-[#D5CBB9] object-cover"
                      />
                    )}
                  </div>

                  {/* Active / Inactive */}
                  <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                    <input
                      id="sale-ad-active"
                      type="checkbox"
                      checked={form.active}
                      onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
                      className="w-4 h-4 accent-[#181818]"
                    />
                    <label htmlFor="sale-ad-active" className="font-semibold text-[#181818] cursor-pointer">
                      Active (automatically shown on homepage during IST Start → End window)
                    </label>
                  </div>
                </div>

                {formError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                    {formError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E8E2D6]">
                  <button
                    type="button"
                    onClick={() => setShowEditor(false)}
                    className="px-4 py-2 border border-[#D5CBB9] rounded-lg font-semibold text-[#524E47] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('preview')}
                    className="px-4 py-2 border border-[#8F774B] text-[#8F774B] rounded-lg font-semibold hover:bg-[#FAF5E9] cursor-pointer"
                  >
                    Preview
                  </button>
                  <button
                    type="submit"
                    disabled={saving || uploading}
                    className="px-5 py-2 bg-[#181818] text-white rounded-lg font-semibold uppercase tracking-wider hover:bg-[#2F2E2C] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{editingId ? 'Save Changes' : 'Publish Advertisement'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Standalone Preview Modal */}
      {standalonePreview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8E2D6] max-w-3xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8E2D6] pb-3">
              <h3 className="font-editorial text-lg font-bold text-[#181818]">
                Preview · {getSaleAdPositionLabel(standalonePreview.position)}
              </h3>
              <button
                type="button"
                onClick={() => setStandalonePreview(null)}
                className="p-1.5 rounded-full hover:bg-[#FAF8F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderAdPreview(standalonePreview)}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8E2D6] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-editorial text-xl font-bold text-[#181818]">
              Delete Sale Advertisement?
            </h3>
            <p className="text-xs text-[#524E47] leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong>&ldquo;{deleteTarget.title}&rdquo;</strong> from{' '}
              <strong>{getSaleAdPositionLabel(deleteTarget.position)}</strong>? This action cannot be undone. Existing products, prices, and orders will not be affected.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 border border-[#D5CBB9] rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-rose-700 text-white rounded-lg text-xs font-semibold hover:bg-rose-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
