import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Product, PurchaseBatch, Supplier } from '../../types';
import { matchesAdminProductSearch, normalizeSupplierProductCode } from '../../utils/skuUtils';
import {
  Store,
  Plus,
  Phone,
  MapPin,
  Edit3,
  Trash2,
  X,
  Layers,
  MessageCircle,
  CheckCircle2,
  Pencil,
  Check,
  History,
} from 'lucide-react';

interface EnrichedSupplier extends Supplier {
  batchCount?: number;
  totalUnitsPurchased?: number;
  totalPurchaseSpend?: number;
  lastPurchaseDate?: string | null;
}

interface SuppliersTabProps {
  adminToken: string;
  products: Product[];
  suppliers: EnrichedSupplier[];
  batches: PurchaseBatch[];
  preselectedBatchProductId?: string;
  onDataChanged: () => Promise<void> | void;
  onClearPreselectedProduct?: () => void;
}

const EMPTY_SUPPLIER = {
  name: '',
  shopName: '',
  marketLocation: '',
  mobile: '',
  whatsapp: '',
  address: '',
  city: 'Surat',
  state: 'Gujarat',
  gstNumber: '',
  notes: '',
};

export const SuppliersTab: React.FC<SuppliersTabProps> = ({
  adminToken,
  products,
  suppliers,
  batches,
  preselectedBatchProductId,
  onDataChanged,
  onClearPreselectedProduct,
}) => {
  const [subView, setSubView] = useState<'suppliers' | 'batches'>('suppliers');
  const [search, setSearch] = useState('');
  const [batchSearch, setBatchSearch] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<EnrichedSupplier | null>(null);
  const [supplierForm, setSupplierForm] = useState(EMPTY_SUPPLIER);

  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchForm, setBatchForm] = useState({
    productId: '',
    supplierId: '',
    supplierProductCode: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    quantityPurchased: '10',
    purchasePrice: '',
    additionalCosts: '0',
    size: '',
    notes: '',
  });

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Optimistic local copy of batches + inline editor state for Buy/Pc and Extra
  const [localBatches, setLocalBatches] = useState<PurchaseBatch[]>(batches);
  useEffect(() => {
    setLocalBatches(batches);
  }, [batches]);

  type BatchEditField = 'purchasePrice' | 'additionalCosts';
  const [editingCell, setEditingCell] = useState<{ batchId: string; field: BatchEditField } | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [cellError, setCellError] = useState('');
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);
  const [savedCellKey, setSavedCellKey] = useState<string | null>(null);
  const [auditDrawerBatchId, setAuditDrawerBatchId] = useState<string | null>(null);
  const skipNextBlurRef = useRef(false);

  const auditDrawerBatch = useMemo(
    () => localBatches.find((b) => b.id === auditDrawerBatchId) || null,
    [localBatches, auditDrawerBatchId]
  );

  const batchSummary = useMemo(() => {
    const totalQty = localBatches.reduce((sum, b) => sum + (Number(b.quantityPurchased) || 0), 0);
    const totalRemaining = localBatches.reduce((sum, b) => sum + (Number(b.remainingQuantity) || 0), 0);
    const totalCost = localBatches.reduce((sum, b) => sum + (Number(b.totalLandedCost) || 0), 0);
    const avgLanded = totalQty > 0 ? totalCost / totalQty : 0;
    return { totalQty, totalRemaining, totalCost, avgLanded };
  }, [localBatches]);

  const startCellEdit = (batch: PurchaseBatch, field: BatchEditField) => {
    if (savingCellKey) return;
    skipNextBlurRef.current = false;
    setEditingCell({ batchId: batch.id, field });
    setDraftValue(String(batch[field] ?? 0));
    setCellError('');
  };

  const cancelCellEdit = () => {
    skipNextBlurRef.current = true;
    setEditingCell(null);
    setDraftValue('');
    setCellError('');
  };

  const validateCostInput = (raw: string): { ok: true; value: number } | { ok: false; error: string } => {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false, error: 'Value cannot be empty' };
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
      return { ok: false, error: 'Enter a number ≥ 0 with max 2 decimals' };
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) {
      return { ok: false, error: 'Must be 0 or greater' };
    }
    return { ok: true, value: Math.round(num * 100) / 100 };
  };

  const getAdjacentEditableCell = (
    batchId: string,
    field: BatchEditField,
    reverse: boolean
  ): { batch: PurchaseBatch; field: BatchEditField } | null => {
    const rowIdx = localBatches.findIndex((b) => b.id === batchId);
    if (rowIdx === -1) return null;
    if (!reverse) {
      if (field === 'purchasePrice') return { batch: localBatches[rowIdx], field: 'additionalCosts' };
      if (rowIdx + 1 < localBatches.length) return { batch: localBatches[rowIdx + 1], field: 'purchasePrice' };
      return null;
    } else {
      if (field === 'additionalCosts') return { batch: localBatches[rowIdx], field: 'purchasePrice' };
      if (rowIdx - 1 >= 0) return { batch: localBatches[rowIdx - 1], field: 'additionalCosts' };
      return null;
    }
  };

  const commitCellEdit = async (nextTarget?: { batch: PurchaseBatch; field: BatchEditField } | null) => {
    if (!editingCell) return;
    const { batchId, field } = editingCell;
    const targetBatch = localBatches.find((b) => b.id === batchId);
    if (!targetBatch) {
      setEditingCell(null);
      return;
    }

    const parsed = validateCostInput(draftValue);
    if (!parsed.ok) {
      setCellError(parsed.error);
      return;
    }

    const newVal = parsed.value;
    const oldVal = targetBatch[field];

    // If unchanged, just close (or advance if Tab)
    if (newVal === oldVal) {
      setCellError('');
      if (nextTarget) {
        startCellEdit(nextTarget.batch, nextTarget.field);
      } else {
        setEditingCell(null);
      }
      return;
    }

    const cellKey = `${batchId}:${field}`;
    const snapshot = { ...targetBatch };
    const nextBuy = field === 'purchasePrice' ? newVal : targetBatch.purchasePrice;
    const nextExtra = field === 'additionalCosts' ? newVal : targetBatch.additionalCosts;
    const qty = Math.max(1, targetBatch.quantityPurchased);
    const optimisticTotal = Math.round((nextBuy * qty + nextExtra) * 100) / 100;
    const optimisticLanded = Number((optimisticTotal / qty).toFixed(4));

    // Apply optimistic update immediately
    setLocalBatches((prev) =>
      prev.map((b) =>
        b.id === batchId
          ? {
              ...b,
              purchasePrice: nextBuy,
              additionalCosts: nextExtra,
              totalLandedCost: optimisticTotal,
              landedCostPerUnit: optimisticLanded,
            }
          : b
      )
    );

    setCellError('');
    if (nextTarget) {
      startCellEdit(nextTarget.batch, nextTarget.field);
    } else {
      setEditingCell(null);
    }
    setSavingCellKey(cellKey);
    setFeedback(null);

    try {
      const payload =
        field === 'purchasePrice'
          ? { buyPerPc: newVal, expectedVersion: snapshot.updatedAt || snapshot.createdAt }
          : { extra: newVal, expectedVersion: snapshot.updatedAt || snapshot.createdAt };

      const res = await fetch(`/api/admin/batches/${batchId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 409 && data.currentBatch) {
        setLocalBatches((prev) => prev.map((b) => (b.id === batchId ? data.currentBatch : b)));
        setFeedback({
          type: 'err',
          text: `Version conflict on ${batchId}: updated elsewhere. Reloaded latest server values.`,
        });
        await onDataChanged();
        return;
      }

      if (!res.ok || !data.batch) {
        throw new Error(data.error || `Failed to save ${batchId}`);
      }

      setLocalBatches((prev) => prev.map((b) => (b.id === batchId ? data.batch : b)));
      setSavedCellKey(cellKey);
      setTimeout(() => setSavedCellKey((cur) => (cur === cellKey ? null : cur)), 2200);
      await onDataChanged();
    } catch (err: any) {
      // Roll back to pre-edit snapshot on failure
      setLocalBatches((prev) => prev.map((b) => (b.id === batchId ? snapshot : b)));
      setFeedback({ type: 'err', text: err?.message || `Could not save ${batchId}. Reverted.` });
    } finally {
      setSavingCellKey(null);
    }
  };

  useEffect(() => {
    if (preselectedBatchProductId) {
      setBatchForm((prev) => ({
        ...prev,
        productId: preselectedBatchProductId,
        supplierId: prev.supplierId || suppliers[0]?.id || '',
      }));
      setShowBatchModal(true);
      onClearPreselectedProduct?.();
    }
  }, [preselectedBatchProductId, suppliers, onClearPreselectedProduct]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) => {
      const directMatch = [s.id, s.name, s.shopName, s.marketLocation, s.mobile, s.city, s.gstNumber || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
      if (directMatch) return true;
      // Also match suppliers whose linked products/batches match SKU, supplier code, name, category, or colour
      const linkedBatches = localBatches.filter((b) => b.supplierId === s.id);
      if (
        linkedBatches.some((b) => {
          const prod = products.find((p) => p.id === b.productId);
          return (
            [b.productCode, b.productName, b.supplierProductCode || ''].join(' ').toLowerCase().includes(q) ||
            (prod ? matchesAdminProductSearch(prod, q, suppliers, localBatches) : false)
          );
        })
      ) {
        return true;
      }
      return products.some((p) => p.supplierId === s.id && matchesAdminProductSearch(p, q, suppliers, localBatches));
    });
  }, [suppliers, search, localBatches, products]);

  const filteredBatches = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    if (!q) return localBatches;
    return localBatches.filter((b) => {
      const prod = products.find((p) => p.id === b.productId);
      const basicMatch = [
        b.id,
        b.productCode,
        b.productName,
        b.supplierName,
        b.supplierProductCode || '',
        b.shopName,
        b.marketLocation,
        b.supplierCity,
        b.notes || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
      if (basicMatch) return true;
      return prod ? matchesAdminProductSearch(prod, q, suppliers, localBatches) : false;
    });
  }, [localBatches, batchSearch, products, suppliers]);

  const activeSupplier = useMemo(
    () =>
      filteredSuppliers.find((s) => s.id === selectedSupplierId) ||
      filteredSuppliers[0] ||
      null,
    [filteredSuppliers, selectedSupplierId]
  );

  const activeSupplierBatches = useMemo(() => {
    if (!activeSupplier) return [];
    return localBatches.filter((b) => b.supplierId === activeSupplier.id);
  }, [localBatches, activeSupplier]);

  const openCreateSupplier = () => {
    setEditingSupplier(null);
    setSupplierForm(EMPTY_SUPPLIER);
    setShowSupplierModal(true);
  };

  const openEditSupplier = (s: EnrichedSupplier) => {
    setEditingSupplier(s);
    setSupplierForm({
      name: s.name,
      shopName: s.shopName,
      marketLocation: s.marketLocation,
      mobile: s.mobile,
      whatsapp: s.whatsapp || s.mobile,
      address: s.address || '',
      city: s.city || 'Surat',
      state: s.state || 'Gujarat',
      gstNumber: s.gstNumber || '',
      notes: s.notes || '',
    });
    setShowSupplierModal(true);
  };

  const saveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const url = editingSupplier
        ? `/api/admin/suppliers/${editingSupplier.id}`
        : '/api/admin/suppliers';
      const method = editingSupplier ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(supplierForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save supplier');
      setShowSupplierModal(false);
      setSelectedSupplierId(data.id);
      setFeedback({ type: 'ok', text: `Supplier ${data.name} saved (${data.id}).` });
      await onDataChanged();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const deleteSupplier = async (s: EnrichedSupplier) => {
    if (!window.confirm(`Delete supplier "${s.name}" (${s.id})? Existing purchase batch snapshots remain preserved.`)) {
      return;
    }
    const res = await fetch(`/api/admin/suppliers/${s.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Supplier ${s.name} deleted.` });
      await onDataChanged();
    }
  };

  const batchQty = Math.max(0, Number(batchForm.quantityPurchased) || 0);
  const batchPrice = Math.max(0, Number(batchForm.purchasePrice) || 0);
  const batchExtra = Math.max(0, Number(batchForm.additionalCosts) || 0);
  const previewTotalCost = Math.round(batchQty * batchPrice + batchExtra);
  const previewLandedPerUnit = batchQty > 0 ? Math.round(previewTotalCost / batchQty) : 0;

  const saveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/batches', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          productId: batchForm.productId,
          supplierId: batchForm.supplierId,
          supplierProductCode: normalizeSupplierProductCode(batchForm.supplierProductCode) || undefined,
          purchaseDate: batchForm.purchaseDate,
          quantityPurchased: Number(batchForm.quantityPurchased),
          purchasePrice: Number(batchForm.purchasePrice),
          additionalCosts: Number(batchForm.additionalCosts) || 0,
          size: batchForm.size || undefined,
          notes: batchForm.notes || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record purchase batch');
      setShowBatchModal(false);
      setFeedback({
        type: 'ok',
        text: `Batch ${data.id} added for ${data.productCode}: +${data.quantityPurchased} pcs @ ₹${data.landedCostPerUnit}/pc landed.`,
      });
      await onDataChanged();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Batch save failed' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-serif font-semibold text-[#2C2420]">
            Personal Suppliers & Purchase Batches
          </h2>
          <p className="text-xs text-[#6B645E]">
            Manage Surat/Gujarat shops, markets, and multi-supplier purchase batches per SKU without overwriting cost history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#D6C9C0] p-0.5 bg-[#FAF8F6]">
            <button
              type="button"
              onClick={() => setSubView('suppliers')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                subView === 'suppliers' ? 'bg-[#2C2420] text-white' : 'text-[#5C534E]'
              }`}
            >
              Suppliers ({suppliers.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('batches')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                subView === 'batches' ? 'bg-[#2C2420] text-white' : 'text-[#5C534E]'
              }`}
            >
              Purchase Batches ({localBatches.length})
            </button>
          </div>

          <button
            type="button"
            onClick={openCreateSupplier}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#2C2420] text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6]"
          >
            <Plus className="w-3.5 h-3.5" /> Add Supplier
          </button>

          <button
            type="button"
            onClick={() => {
              setBatchForm((prev) => ({
                ...prev,
                productId: prev.productId || products[0]?.id || '',
                supplierId: prev.supplierId || activeSupplier?.id || suppliers[0]?.id || '',
              }));
              setShowBatchModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7A3E36] text-white text-xs font-medium hover:bg-[#64322B]"
          >
            <Layers className="w-3.5 h-3.5" /> New Purchase Batch
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-red-50 border border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {subView === 'suppliers' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Supplier List */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6DED8] overflow-hidden shadow-xs">
            <div className="p-3 bg-[#FAF8F6] border-b border-[#E6DED8]">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search supplier, SKU, supplier code, product, colour..."
                className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs"
              />
            </div>

            {filteredSuppliers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#7D746D]">
                No suppliers found. Click <strong>Add Supplier</strong> to save your first Surat shop/market contact.
              </div>
            ) : (
              <div className="divide-y divide-[#EFE7E0] max-h-[600px] overflow-y-auto">
                {filteredSuppliers.map((sup) => {
                  const isSel = activeSupplier?.id === sup.id;
                  return (
                    <div
                      key={sup.id}
                      onClick={() => setSelectedSupplierId(sup.id)}
                      className={`p-4 cursor-pointer transition-colors ${
                        isSel ? 'bg-[#F8F1EC]' : 'hover:bg-[#FAF8F6]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#2C2420] text-white">
                              {sup.id}
                            </span>
                            <h3 className="text-sm font-semibold text-[#2C2420]">{sup.name}</h3>
                          </div>
                          <p className="text-xs text-[#7A3E36] font-medium mt-0.5">{sup.shopName}</p>
                          <p className="text-[11px] text-[#6B645E] flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3" /> {sup.marketLocation} · {sup.city}
                          </p>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditSupplier(sup);
                            }}
                            className="p-1.5 rounded-lg hover:bg-white text-[#5C534E]"
                            title="Edit supplier"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteSupplier(sup);
                            }}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"
                            title="Delete supplier"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#5C534E] mt-2 pt-2 border-t border-[#EFE7E0]">
                        <span>{sup.mobile}</span>
                        <span className="tabular-nums">
                          {sup.batchCount || 0} batches · ₹
                          {Number(sup.totalPurchaseSpend || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Active Supplier Dossier & Purchase History */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs space-y-4">
            {!activeSupplier ? (
              <div className="py-12 text-center text-xs text-[#7D746D]">
                Select or add a supplier to see contact numbers, GST details, and complete purchase history.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE7E0] pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-[#7A3E36]" />
                      <h3 className="text-base font-serif font-semibold text-[#2C2420]">
                        {activeSupplier.name} — {activeSupplier.shopName}
                      </h3>
                    </div>
                    <p className="text-xs text-[#6B645E] mt-1">
                      {activeSupplier.address || activeSupplier.marketLocation}, {activeSupplier.city}, {activeSupplier.state}
                    </p>
                    {activeSupplier.gstNumber && (
                      <p className="text-[11px] font-mono text-[#5C534E] mt-1">
                        GSTIN: {activeSupplier.gstNumber}
                      </p>
                    )}
                    {activeSupplier.notes && (
                      <p className="text-xs text-[#5C534E] bg-[#FAF8F6] rounded-lg px-3 py-2 mt-2">
                        {activeSupplier.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`tel:${activeSupplier.mobile}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6C9C0] text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6]"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#3D4E41]" /> {activeSupplier.mobile}
                    </a>
                    {(activeSupplier.whatsapp || activeSupplier.mobile) && (
                      <a
                        href={`https://wa.me/${(activeSupplier.whatsapp || activeSupplier.mobile).replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                  </div>
                </div>

                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5C534E]">
                  Supplier Purchase History ({activeSupplierBatches.length})
                </h4>

                {activeSupplierBatches.length === 0 ? (
                  <p className="text-xs text-[#7D746D] py-4">
                    No purchase batches recorded from this supplier yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FAF8F6] text-[#5C534E]">
                        <tr>
                          <th className="py-2 px-3 rounded-l-lg">Batch</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">SKU & Garment</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3 text-right">Buy/Pc</th>
                          <th className="py-2 px-3 text-right">Landed/Pc</th>
                          <th className="py-2 px-3 text-right rounded-r-lg">Total Spend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE7E0]">
                        {activeSupplierBatches.map((b) => (
                          <tr key={b.id}>
                            <td className="py-2.5 px-3 font-mono">{b.id}</td>
                            <td className="py-2.5 px-3">{b.purchaseDate}</td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono font-bold text-[#7A3E36]">{b.productCode}</span>{' '}
                              {b.supplierProductCode && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE2] text-[#6F5A32] mr-1">
                                  {b.supplierProductCode}
                                </span>
                              )}
                              <span className="text-[#2C2420]">{b.productName}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {b.quantityPurchased} ({b.remainingQuantity} rem)
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              ₹{b.purchasePrice.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              ₹{Math.round(b.landedCostPerUnit).toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                              ₹{Math.round(b.totalLandedCost).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        /* Full Purchase Batches Table */
        <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs space-y-4">
          {localBatches.length === 0 ? (
            <p className="text-xs text-[#7D746D] py-8 text-center">
              No purchase batches logged yet. Click <strong>New Purchase Batch</strong> to add stock from a supplier.
            </p>
          ) : (
            <>
              {/* Live Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0] text-xs">
                <span className="text-[#5C534E]">
                  Click <strong>Buy / Pc</strong> or <strong>Extra</strong> to edit inline ·{' '}
                  <span className="text-[#7A3E36]">Enter/Blur saves, Esc cancels, Tab moves next</span>
                </span>
                <div className="flex flex-wrap items-center gap-4 tabular-nums">
                  <span>
                    Units: <strong>{batchSummary.totalQty}</strong> ({batchSummary.totalRemaining} rem)
                  </span>
                  <span>
                    Avg Landed: <strong>₹{Math.round(batchSummary.avgLanded).toLocaleString('en-IN')}</strong>
                  </span>
                  <span>
                    Total Purchase Cost:{' '}
                    <strong className="text-[#3D4E41]">
                      ₹{Math.round(batchSummary.totalCost).toLocaleString('en-IN')}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Purchase Batches Search Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <input
                  type="text"
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  placeholder="Search batches by SKU, supplier code, product, supplier, category, colour..."
                  className="w-full sm:w-96 px-3.5 py-2 rounded-lg border border-[#D6C9C0] bg-[#FAF8F6] focus:bg-white text-xs"
                />
                <span className="text-[11px] text-[#6B645E]">
                  Showing {filteredBatches.length} of {localBatches.length} batches
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF8F6] text-[#5C534E]">
                    <tr>
                      <th className="py-2.5 px-3 rounded-l-lg">Batch</th>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Your SKU</th>
                      <th className="py-2.5 px-3">Supplier Code</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">Supplier & Shop</th>
                      <th className="py-2.5 px-3 text-right">Qty / Rem</th>
                      <th className="py-2.5 px-3 text-right">Buy / Pc</th>
                      <th className="py-2.5 px-3 text-right">Extra</th>
                      <th className="py-2.5 px-3 text-right">Landed / Pc</th>
                      <th className="py-2.5 px-3 text-right rounded-r-lg">Total Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE7E0]">
                    {filteredBatches.map((b) => {
                      const buyKey = `${b.id}:purchasePrice`;
                      const extraKey = `${b.id}:additionalCosts`;
                      const isEditingBuy = editingCell?.batchId === b.id && editingCell.field === 'purchasePrice';
                      const isEditingExtra = editingCell?.batchId === b.id && editingCell.field === 'additionalCosts';
                      const edits = b.costEditHistory || [];

                      const renderEditableCell = (field: BatchEditField, isEditing: boolean, cellKey: string) => {
                        const isSavingThis = savingCellKey === cellKey;
                        const isSavedThis = savedCellKey === cellKey;

                        if (isEditing) {
                          return (
                            <div className="flex flex-col items-end">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                value={draftValue}
                                aria-label={`Edit ${field === 'purchasePrice' ? 'Buy per piece' : 'Extra cost'} for ${b.id}`}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) => {
                                  setDraftValue(e.target.value);
                                  if (cellError) setCellError('');
                                }}
                                onBlur={() => {
                                  if (skipNextBlurRef.current) {
                                    skipNextBlurRef.current = false;
                                    return;
                                  }
                                  commitCellEdit(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    e.preventDefault();
                                    cancelCellEdit();
                                  } else if (e.key === 'Enter') {
                                    e.preventDefault();
                                    skipNextBlurRef.current = true;
                                    commitCellEdit(null);
                                  } else if (e.key === 'Tab') {
                                    e.preventDefault();
                                    skipNextBlurRef.current = true;
                                    const nextTarget = getAdjacentEditableCell(b.id, field, e.shiftKey);
                                    commitCellEdit(nextTarget);
                                  }
                                }}
                                className={`w-24 px-2 py-1 text-right text-xs font-mono rounded border bg-white focus:outline-none ${
                                  cellError ? 'border-red-500 ring-1 ring-red-300' : 'border-[#7A3E36] ring-1 ring-[#7A3E36]/30'
                                }`}
                              />
                              {cellError && (
                                <span className="text-[10px] text-red-600 mt-0.5 text-right whitespace-normal max-w-[140px]">
                                  {cellError}
                                </span>
                              )}
                            </div>
                          );
                        }

                        return (
                          <button
                            type="button"
                            onClick={() => startCellEdit(b, field)}
                            title="Click to edit inline"
                            className="group inline-flex items-center justify-end gap-1.5 px-2 py-1 -my-1 rounded hover:bg-[#EFE7E0]/70 transition-colors cursor-pointer tabular-nums"
                          >
                            {isSavingThis ? (
                              <span className="text-[10px] text-[#7A3E36] font-medium">Saving...</span>
                            ) : isSavedThis ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 font-semibold">
                                <Check className="w-3 h-3" /> Saved
                              </span>
                            ) : (
                              <Pencil className="w-3 h-3 text-[#8C827B] opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-75 transition-opacity shrink-0" />
                            )}
                            <span>₹{Number(b[field]).toLocaleString('en-IN')}</span>
                          </button>
                        );
                      };

                      return (
                        <tr key={b.id} className="hover:bg-[#FAF8F6]">
                          <td className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span>{b.id}</span>
                              {edits.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setAuditDrawerBatchId(b.id)}
                                  title={`Edited ${edits.length} time(s) — last: ${edits[0].field === 'purchasePrice' ? 'Buy/Pc' : 'Extra'} ₹${edits[0].oldValue} → ₹${edits[0].newValue} on ${edits[0].editedAt.slice(0, 16).replace('T', ' ')}`}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-sans font-semibold hover:bg-amber-200 cursor-pointer"
                                >
                                  <History className="w-2.5 h-2.5" /> edited
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{b.purchaseDate}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#7A3E36] whitespace-nowrap">
                            {b.productCode}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {b.supplierProductCode || products.find((p) => p.id === b.productId)?.supplierProductCode ? (
                              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F5EFE2] text-[#6F5A32]">
                                {b.supplierProductCode || products.find((p) => p.id === b.productId)?.supplierProductCode}
                              </span>
                            ) : (
                              <span className="text-[#B8B0A4]">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-[#2C2420]">{b.productName}</td>
                          <td className="py-2.5 px-3">
                            <div>{b.supplierName}</div>
                            <div className="text-[11px] text-[#6B645E]">
                              {b.shopName} · {b.supplierCity}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                            {b.quantityPurchased} / <strong>{b.remainingQuantity}</strong>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {renderEditableCell('purchasePrice', isEditingBuy, buyKey)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {renderEditableCell('additionalCosts', isEditingExtra, extraKey)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-[#3D4E41] tabular-nums whitespace-nowrap">
                            ₹{Math.round(b.landedCostPerUnit).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap">
                            ₹{Math.round(b.totalLandedCost).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Batch Cost Audit History Drawer */}
      {auditDrawerBatch && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-[#E6DED8] flex flex-col">
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-[#7A3E36]">{auditDrawerBatch.id}</span>
                <h3 className="text-sm font-semibold text-[#2C2420]">
                  Cost Edit History · {auditDrawerBatch.productName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuditDrawerBatchId(null)}
                className="p-1.5 rounded-full hover:bg-[#EFE7E0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex-1 overflow-y-auto space-y-3 text-xs">
              {(auditDrawerBatch.costEditHistory || []).length === 0 ? (
                <p className="text-[#7D746D]">No cost edits recorded for this batch.</p>
              ) : (
                (auditDrawerBatch.costEditHistory || []).map((ev) => (
                  <div key={ev.id} className="p-3 rounded-xl border border-[#EFE7E0] bg-[#FAF8F6] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#2C2420]">
                        {ev.field === 'purchasePrice' ? 'Buy / Pc' : 'Extra Cost'}
                      </span>
                      <span className="text-[11px] text-[#6B645E]">
                        {ev.editedAt.slice(0, 19).replace('T', ' ')}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums">
                      ₹{ev.oldValue.toLocaleString('en-IN')} →{' '}
                      <strong className="text-[#3D4E41]">₹{ev.newValue.toLocaleString('en-IN')}</strong>
                    </div>
                    <p className="text-[10px] text-[#8C827B]">By {ev.editedBy}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Supplier Add/Edit Modal */}
      {showSupplierModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={saveSupplier}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#E6DED8] overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#2C2420]">
                {editingSupplier ? `Edit Supplier (${editingSupplier.id})` : 'Add New Supplier / Surat Shop'}
              </h3>
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="p-1 rounded-full hover:bg-[#EFE7E0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[75vh] overflow-y-auto text-xs">
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Supplier / Owner Name *</label>
                <input
                  required
                  value={supplierForm.name}
                  onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                  placeholder="e.g. Rameshbhai Patel"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Shop / Firm Name *</label>
                <input
                  required
                  value={supplierForm.shopName}
                  onChange={(e) => setSupplierForm({ ...supplierForm, shopName: e.target.value })}
                  placeholder="e.g. Shree Laxmi Textiles"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Market / Location</label>
                <input
                  value={supplierForm.marketLocation}
                  onChange={(e) => setSupplierForm({ ...supplierForm, marketLocation: e.target.value })}
                  placeholder="e.g. Millennium Textile Market, Ring Road"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Mobile Number *</label>
                <input
                  required
                  value={supplierForm.mobile}
                  onChange={(e) => setSupplierForm({ ...supplierForm, mobile: e.target.value })}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">WhatsApp Number</label>
                <input
                  value={supplierForm.whatsapp}
                  onChange={(e) => setSupplierForm({ ...supplierForm, whatsapp: e.target.value })}
                  placeholder="Same as mobile if blank"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Full Address</label>
                <input
                  value={supplierForm.address}
                  onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
                  placeholder="Shop No, Floor, Market Street"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">City</label>
                <input
                  value={supplierForm.city}
                  onChange={(e) => setSupplierForm({ ...supplierForm, city: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">State</label>
                <input
                  value={supplierForm.state}
                  onChange={(e) => setSupplierForm({ ...supplierForm, state: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">GST Number (Optional)</label>
                <input
                  value={supplierForm.gstNumber}
                  onChange={(e) => setSupplierForm({ ...supplierForm, gstNumber: e.target.value })}
                  placeholder="24AAAAA0000A1Z5"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] uppercase font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={supplierForm.notes}
                  onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })}
                  placeholder="Payment terms, specialty fabrics, delivery timeline..."
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="px-4 py-2 rounded-lg border border-[#D6C9C0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#2C2420] text-white text-xs font-medium hover:bg-[#40342E] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Purchase Batch Modal */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={saveBatch}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#E6DED8] overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#2C2420]">Record New Purchase Batch</h3>
                <p className="text-[11px] text-[#6B645E]">
                  Adds a new purchase lot & increases product stock while preserving all older batches.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="p-1 rounded-full hover:bg-[#EFE7E0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[75vh] overflow-y-auto text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Product (SKU) *</label>
                <select
                  required
                  value={batchForm.productId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    const prod = products.find((p) => p.id === pid);
                    setBatchForm((prev) => ({
                      ...prev,
                      productId: pid,
                      supplierId: prod?.supplierId || prev.supplierId,
                      supplierProductCode: prod?.supplierProductCode || prev.supplierProductCode,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                >
                  <option value="">Select Product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} (Sell ₹{p.price})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Supplier *</label>
                <select
                  required
                  value={batchForm.supplierId}
                  onChange={(e) => setBatchForm({ ...batchForm, supplierId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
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
                    Add a supplier first before creating a batch.
                  </p>
                )}
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Purchase Date *</label>
                <input
                  type="date"
                  required
                  value={batchForm.purchaseDate}
                  onChange={(e) => setBatchForm({ ...batchForm, purchaseDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Quantity Purchased *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={batchForm.quantityPurchased}
                  onChange={(e) => setBatchForm({ ...batchForm, quantityPurchased: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Purchase Price / Piece (₹) *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={batchForm.purchasePrice}
                  onChange={(e) => setBatchForm({ ...batchForm, purchasePrice: e.target.value })}
                  placeholder="e.g. 950"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Additional Costs (Transport/Stitch/Pack ₹)</label>
                <input
                  type="number"
                  min={0}
                  value={batchForm.additionalCosts}
                  onChange={(e) => setBatchForm({ ...batchForm, additionalCosts: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Add To Size (Optional)</label>
                <input
                  value={batchForm.size}
                  onChange={(e) => setBatchForm({ ...batchForm, size: e.target.value })}
                  placeholder="Blank = primary size (S/M/L)"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Supplier Original Product Code</label>
                <input
                  value={batchForm.supplierProductCode}
                  onChange={(e) => setBatchForm({ ...batchForm, supplierProductCode: e.target.value.toUpperCase() })}
                  placeholder="e.g. DB-51, US-1831"
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] font-mono uppercase"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Notes</label>
                <input
                  value={batchForm.notes}
                  onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })}
                  placeholder="Bill #, lot reference..."
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div className="sm:col-span-2 p-3 rounded-xl bg-[#EEF3EF] flex items-center justify-between">
                <span className="text-[#253B2B]">Calculated Landed Cost</span>
                <span className="font-bold text-[#253B2B] tabular-nums">
                  Total ₹{previewTotalCost.toLocaleString('en-IN')} · ₹{previewLandedPerUnit.toLocaleString('en-IN')} / piece
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="px-4 py-2 rounded-lg border border-[#D6C9C0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || suppliers.length === 0}
                className="px-5 py-2 rounded-lg bg-[#7A3E36] text-white text-xs font-medium hover:bg-[#64322B] disabled:opacity-50"
              >
                {saving ? 'Saving Batch...' : 'Save Batch & Stock In'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
