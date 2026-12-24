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
  FileDown,
  FileSpreadsheet,
  Eye,
  MoreVertical,
  Ban,
  PackagePlus,
  AlertTriangle,
  BarChart3,
  Calendar,
  IndianRupee,
  FileText,
} from 'lucide-react';

interface EnrichedSupplier extends Supplier {
  batchCount?: number;
  activeBatchCount?: number;
  totalUnitsPurchased?: number;
  totalPurchaseSpend?: number;
  totalPaid?: number;
  totalOutstanding?: number;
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

function batchPaySummary(b: PurchaseBatch): { paid: number; due: number; status: 'paid' | 'partial' | 'unpaid' } {
  if (b.status === 'cancelled') return { paid: 0, due: 0, status: 'paid' };
  const total = Math.max(0, Number(b.totalLandedCost) || 0);
  if (b.paymentStatus === 'unpaid') {
    const paid = Math.max(0, Math.min(total, Number(b.paidAmount) || 0));
    return { paid, due: Math.max(0, total - paid), status: paid > 0 ? 'partial' : 'unpaid' };
  }
  if (b.paymentStatus === 'partial') {
    const paid = Math.max(0, Math.min(total, Number(b.paidAmount) || 0));
    const due = Math.max(0, total - paid);
    return { paid, due, status: due <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid' };
  }
  return { paid: total, due: 0, status: 'paid' };
}

const FIELD_LABELS: Record<string, string> = {
  purchasePrice: 'Buy / Pc',
  additionalCosts: 'Extra Cost',
  quantityPurchased: 'Quantity Purchased',
  gstRate: 'GST Rate (%)',
  gstAmount: 'GST Amount (₹)',
  supplierId: 'Linked Supplier',
  supplierProductCode: 'Supplier Code',
  purchaseDate: 'Purchase Date',
  invoiceNumber: 'Invoice #',
  paymentStatus: 'Payment Status',
  paidAmount: 'Paid Amount (₹)',
  status: 'Batch Status',
  items: 'Added Product Line',
  notes: 'Notes',
};

function formatAuditVal(field: string, val: number | string): string {
  if (['purchasePrice', 'additionalCosts', 'gstAmount', 'paidAmount'].includes(field) && typeof val === 'number') {
    return `₹${val.toLocaleString('en-IN')}`;
  }
  if (field === 'gstRate' && typeof val === 'number') return `${val}%`;
  return String(val);
}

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
  const [showBreakdown, setShowBreakdown] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [supplierActivityFilter, setSupplierActivityFilter] = useState<'all' | 'active' | 'empty' | 'due'>('all');

  const [batchSearch, setBatchSearch] = useState('');
  const [batchSupplierFilter, setBatchSupplierFilter] = useState('all');
  const [batchStatusFilter, setBatchStatusFilter] = useState<'all' | 'active' | 'cancelled'>('all');
  const [batchPaymentFilter, setBatchPaymentFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<EnrichedSupplier | null>(null);
  const [supplierForm, setSupplierForm] = useState(EMPTY_SUPPLIER);

  // Create / Edit Purchase Batch modal
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [editingBatch, setEditingBatch] = useState<PurchaseBatch | null>(null);
  const [batchIdempotencyKey, setBatchIdempotencyKey] = useState('');
  const [batchForm, setBatchForm] = useState({
    productId: '',
    supplierId: '',
    supplierProductCode: '',
    invoiceNumber: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    quantityPurchased: '10',
    purchasePrice: '',
    additionalCosts: '0',
    gstRate: '5',
    gstAmount: '',
    paymentStatus: 'paid' as 'paid' | 'partial' | 'unpaid',
    paidAmount: '',
    size: '',
    notes: '',
  });

  // Add Product to Existing Batch modal
  const [addItemBatch, setAddItemBatch] = useState<PurchaseBatch | null>(null);
  const [addItemForm, setAddItemForm] = useState({
    productId: '',
    supplierProductCode: '',
    quantityPurchased: '5',
    purchasePrice: '',
    additionalCosts: '0',
    gstRate: '5',
    gstAmount: '',
    size: '',
  });

  // Invoice preview modal
  const [invoiceBatch, setInvoiceBatch] = useState<PurchaseBatch | null>(null);

  // Confirmation modal (destructive actions)
  const [confirmState, setConfirmState] = useState<
    | { kind: 'delete_supplier'; supplier: EnrichedSupplier }
    | { kind: 'cancel_batch'; batch: PurchaseBatch }
    | { kind: 'delete_batch'; batch: PurchaseBatch }
    | null
  >(null);
  const [cancelReason, setCancelReason] = useState('Supplier order cancelled / returned');

  // Row dropdown menu for More Actions
  const [openMenuBatchId, setOpenMenuBatchId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Optimistic local copy of batches + inline editor state
  const [localBatches, setLocalBatches] = useState<PurchaseBatch[]>(batches);
  useEffect(() => {
    setLocalBatches(batches);
  }, [batches]);

  // Close row dropdown when clicking outside
  useEffect(() => {
    if (!openMenuBatchId) return;
    const onClick = () => setOpenMenuBatchId(null);
    window.addEventListener('click', onClick);
    return () => window.removeEventListener('click', onClick);
  }, [openMenuBatchId]);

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

  // Dashboard KPIs
  const dashboardStats = useMemo(() => {
    const activeBatches = localBatches.filter((b) => b.status !== 'cancelled');
    const cancelledCount = localBatches.length - activeBatches.length;
    const totalSpend = activeBatches.reduce((sum, b) => sum + (Number(b.totalLandedCost) || 0), 0);
    const totalPaid = activeBatches.reduce((sum, b) => sum + batchPaySummary(b).paid, 0);
    const totalOutstanding = activeBatches.reduce((sum, b) => sum + batchPaySummary(b).due, 0);
    const totalQty = activeBatches.reduce((sum, b) => sum + (Number(b.quantityPurchased) || 0), 0);
    const totalRemaining = activeBatches.reduce((sum, b) => sum + (Number(b.remainingQuantity) || 0), 0);
    const latestDate = activeBatches.map((b) => b.purchaseDate).sort().reverse()[0] || null;
    const avgLanded = totalQty > 0 ? totalSpend / totalQty : 0;

    // Supplier-wise totals
    const bySupplier = suppliers
      .map((s) => {
        const sb = activeBatches.filter((b) => b.supplierId === s.id);
        const spend = sb.reduce((a, b) => a + (Number(b.totalLandedCost) || 0), 0);
        const due = sb.reduce((a, b) => a + batchPaySummary(b).due, 0);
        return { id: s.id, name: s.name, shopName: s.shopName, batches: sb.length, spend, due };
      })
      .sort((a, b) => b.spend - a.spend);

    return {
      totalSuppliers: suppliers.length,
      totalBatches: localBatches.length,
      activeCount: activeBatches.length,
      cancelledCount,
      totalSpend,
      totalPaid,
      totalOutstanding,
      totalQty,
      totalRemaining,
      latestDate,
      avgLanded,
      bySupplier,
    };
  }, [suppliers, localBatches]);

  const cities = useMemo(
    () => Array.from(new Set(suppliers.map((s) => (s.city || '').trim()).filter(Boolean))).sort(),
    [suppliers]
  );

  // Authorized file download helper
  const downloadWithAuth = async (url: string, filename: string, key: string) => {
    setExporting(key);
    setFeedback(null);
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${adminToken}` } });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      setFeedback({ type: 'ok', text: `Downloaded ${filename}` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Export failed' });
    } finally {
      setExporting(null);
    }
  };

  // Inline cost editing helpers
  const startCellEdit = (batch: PurchaseBatch, field: BatchEditField) => {
    if (savingCellKey || batch.status === 'cancelled') return;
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
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return { ok: false, error: 'Number ≥ 0, max 2 decimals' };
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return { ok: false, error: 'Must be ≥ 0' };
    return { ok: true, value: Math.round(num * 100) / 100 };
  };

  const getAdjacentEditableCell = (
    batchId: string,
    field: BatchEditField,
    reverse: boolean
  ): { batch: PurchaseBatch; field: BatchEditField } | null => {
    const active = localBatches.filter((b) => b.status !== 'cancelled');
    const rowIdx = active.findIndex((b) => b.id === batchId);
    if (rowIdx === -1) return null;
    if (!reverse) {
      if (field === 'purchasePrice') return { batch: active[rowIdx], field: 'additionalCosts' };
      if (rowIdx + 1 < active.length) return { batch: active[rowIdx + 1], field: 'purchasePrice' };
      return null;
    }
    if (field === 'additionalCosts') return { batch: active[rowIdx], field: 'purchasePrice' };
    if (rowIdx - 1 >= 0) return { batch: active[rowIdx - 1], field: 'additionalCosts' };
    return null;
  };

  const commitCellEdit = async (nextTarget?: { batch: PurchaseBatch; field: BatchEditField } | null) => {
    if (!editingCell) return;
    const { batchId, field } = editingCell;
    const targetBatch = localBatches.find((b) => b.id === batchId);
    if (!targetBatch) return setEditingCell(null);

    const parsed = validateCostInput(draftValue);
    if (!parsed.ok) return setCellError(parsed.error);

    const newVal = parsed.value;
    if (newVal === targetBatch[field]) {
      setCellError('');
      return nextTarget ? startCellEdit(nextTarget.batch, nextTarget.field) : setEditingCell(null);
    }

    const cellKey = `${batchId}:${field}`;
    const snapshot = { ...targetBatch };
    const nextBuy = field === 'purchasePrice' ? newVal : targetBatch.purchasePrice;
    const nextExtra = field === 'additionalCosts' ? newVal : targetBatch.additionalCosts;
    const qty = Math.max(1, targetBatch.quantityPurchased);
    const itemsTotal = (targetBatch.items || []).reduce((a, it) => a + (Number(it.totalLandedCost) || 0), 0);
    const optimisticBase = Math.round((nextBuy * qty + nextExtra) * 100) / 100;
    const optimisticTotal = Math.round((optimisticBase + itemsTotal) * 100) / 100;
    const optimisticLanded = Number((optimisticBase / qty).toFixed(4));

    setLocalBatches((prev) =>
      prev.map((b) =>
        b.id === batchId
          ? { ...b, purchasePrice: nextBuy, additionalCosts: nextExtra, totalLandedCost: optimisticTotal, landedCostPerUnit: optimisticLanded }
          : b
      )
    );
    setCellError('');
    if (nextTarget) startCellEdit(nextTarget.batch, nextTarget.field);
    else setEditingCell(null);
    setSavingCellKey(cellKey);
    setFeedback(null);

    try {
      const payload =
        field === 'purchasePrice'
          ? { buyPerPc: newVal, expectedVersion: snapshot.updatedAt || snapshot.createdAt }
          : { extra: newVal, expectedVersion: snapshot.updatedAt || snapshot.createdAt };
      const res = await fetch(`/api/admin/batches/${batchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.currentBatch) {
        setLocalBatches((prev) => prev.map((b) => (b.id === batchId ? data.currentBatch : b)));
        setFeedback({ type: 'err', text: `Version conflict on ${batchId}. Reloaded latest server values.` });
        await onDataChanged();
        return;
      }
      if (!res.ok || !data.batch) throw new Error(data.error || `Failed to save ${batchId}`);
      setLocalBatches((prev) => prev.map((b) => (b.id === batchId ? data.batch : b)));
      setSavedCellKey(cellKey);
      setTimeout(() => setSavedCellKey((cur) => (cur === cellKey ? null : cur)), 2200);
      await onDataChanged();
    } catch (err: any) {
      setLocalBatches((prev) => prev.map((b) => (b.id === batchId ? snapshot : b)));
      setFeedback({ type: 'err', text: err?.message || `Could not save ${batchId}. Reverted.` });
    } finally {
      setSavingCellKey(null);
    }
  };

  useEffect(() => {
    if (preselectedBatchProductId) {
      openCreateBatch(preselectedBatchProductId);
      onClearPreselectedProduct?.();
    }
  }, [preselectedBatchProductId]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (cityFilter !== 'all' && (s.city || '').toLowerCase() !== cityFilter.toLowerCase()) return false;
      const count = s.activeBatchCount ?? s.batchCount ?? 0;
      const due = Number(s.totalOutstanding || 0);
      if (supplierActivityFilter === 'active' && count === 0) return false;
      if (supplierActivityFilter === 'empty' && count > 0) return false;
      if (supplierActivityFilter === 'due' && due <= 0) return false;
      if (!q) return true;

      const direct = [s.id, s.name, s.shopName, s.marketLocation, s.mobile, s.city, s.gstNumber || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
      if (direct) return true;
      const linked = localBatches.filter((b) => b.supplierId === s.id);
      if (
        linked.some((b) => {
          const prod = products.find((p) => p.id === b.productId);
          return (
            [b.productCode, b.productName, b.supplierProductCode || '', b.invoiceNumber || ''].join(' ').toLowerCase().includes(q) ||
            (prod ? matchesAdminProductSearch(prod, q, suppliers, localBatches) : false)
          );
        })
      ) {
        return true;
      }
      return products.some((p) => p.supplierId === s.id && matchesAdminProductSearch(p, q, suppliers, localBatches));
    });
  }, [suppliers, search, cityFilter, supplierActivityFilter, localBatches, products]);

  const filteredBatches = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return localBatches.filter((b) => {
      if (batchSupplierFilter !== 'all' && b.supplierId !== batchSupplierFilter) return false;
      const st = b.status || 'active';
      if (batchStatusFilter !== 'all' && st !== batchStatusFilter) return false;
      if (batchPaymentFilter !== 'all' && batchPaySummary(b).status !== batchPaymentFilter) return false;
      if (!q) return true;
      const prod = products.find((p) => p.id === b.productId);
      const itemText = (b.items || []).map((it) => `${it.productCode} ${it.productName} ${it.supplierProductCode || ''}`).join(' ');
      const basic = [
        b.id,
        b.invoiceNumber || '',
        b.productCode,
        b.productName,
        b.supplierName,
        b.supplierProductCode || '',
        b.shopName,
        b.marketLocation,
        b.supplierCity,
        b.notes || '',
        itemText,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
      if (basic) return true;
      return prod ? matchesAdminProductSearch(prod, q, suppliers, localBatches) : false;
    });
  }, [localBatches, batchSearch, batchSupplierFilter, batchStatusFilter, batchPaymentFilter, products, suppliers]);

  const activeSupplier = useMemo(
    () => filteredSuppliers.find((s) => s.id === selectedSupplierId) || filteredSuppliers[0] || null,
    [filteredSuppliers, selectedSupplierId]
  );

  const activeSupplierBatches = useMemo(() => {
    if (!activeSupplier) return [];
    return localBatches.filter((b) => b.supplierId === activeSupplier.id);
  }, [localBatches, activeSupplier]);

  // Modal openers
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

  const openCreateBatch = (productId?: string, supplierId?: string) => {
    setEditingBatch(null);
    setBatchIdempotencyKey(`BAT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const prod = products.find((p) => p.id === (productId || products[0]?.id));
    setBatchForm({
      productId: prod?.id || '',
      supplierId: supplierId || prod?.supplierId || activeSupplier?.id || suppliers[0]?.id || '',
      supplierProductCode: prod?.supplierProductCode || '',
      invoiceNumber: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      quantityPurchased: '10',
      purchasePrice: '',
      additionalCosts: '0',
      gstRate: String(prod?.gstRatePercent ?? 5),
      gstAmount: '',
      paymentStatus: 'paid',
      paidAmount: '',
      size: '',
      notes: '',
    });
    setShowBatchModal(true);
  };

  const openEditBatch = (b: PurchaseBatch) => {
    setEditingBatch(b);
    const pay = batchPaySummary(b);
    setBatchForm({
      productId: b.productId,
      supplierId: b.supplierId,
      supplierProductCode: b.supplierProductCode || '',
      invoiceNumber: b.invoiceNumber || '',
      purchaseDate: b.purchaseDate,
      quantityPurchased: String(b.quantityPurchased),
      purchasePrice: String(b.purchasePrice),
      additionalCosts: String(b.additionalCosts || 0),
      gstRate: String(b.gstRate ?? 5),
      gstAmount: b.gstAmount !== undefined ? String(b.gstAmount) : '',
      paymentStatus: pay.status,
      paidAmount: b.paidAmount !== undefined ? String(b.paidAmount) : String(pay.paid),
      size: '',
      notes: b.notes || '',
    });
    setShowBatchModal(true);
  };

  const openAddItemModal = (b: PurchaseBatch) => {
    const prod = products[0];
    setAddItemBatch(b);
    setAddItemForm({
      productId: prod?.id || '',
      supplierProductCode: prod?.supplierProductCode || '',
      quantityPurchased: '5',
      purchasePrice: '',
      additionalCosts: '0',
      gstRate: String(prod?.gstRatePercent ?? 5),
      gstAmount: '',
      size: '',
    });
  };

  // Actions
  const saveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const cleanGst = supplierForm.gstNumber.trim().toUpperCase();
      if (cleanGst && !/^[0-9A-Z]{15}$/.test(cleanGst)) {
        throw new Error('GSTIN must be exactly 15 alphanumeric characters (or leave blank).');
      }
      const url = editingSupplier ? `/api/admin/suppliers/${editingSupplier.id}` : '/api/admin/suppliers';
      const method = editingSupplier ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ ...supplierForm, gstNumber: cleanGst }),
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

  const saveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      if (editingBatch) {
        const res = await fetch(`/api/admin/batches/${editingBatch.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            supplierId: batchForm.supplierId,
            supplierProductCode: normalizeSupplierProductCode(batchForm.supplierProductCode),
            invoiceNumber: batchForm.invoiceNumber,
            purchaseDate: batchForm.purchaseDate,
            quantityPurchased: Number(batchForm.quantityPurchased),
            purchasePrice: Number(batchForm.purchasePrice),
            additionalCosts: Number(batchForm.additionalCosts) || 0,
            gstRate: Number(batchForm.gstRate),
            gstAmount: batchForm.gstAmount.trim() === '' ? null : Number(batchForm.gstAmount),
            paymentStatus: batchForm.paymentStatus,
            paidAmount: batchForm.paymentStatus === 'partial' ? Number(batchForm.paidAmount || 0) : undefined,
            notes: batchForm.notes,
            expectedVersion: editingBatch.updatedAt || editingBatch.createdAt,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not update purchase batch');
        setShowBatchModal(false);
        setFeedback({
          type: 'ok',
          text: `Batch ${editingBatch.id} updated (${data.edits?.length || 0} audited change(s)).`,
        });
      } else {
        const res = await fetch('/api/admin/batches', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            productId: batchForm.productId,
            supplierId: batchForm.supplierId,
            supplierProductCode: normalizeSupplierProductCode(batchForm.supplierProductCode) || undefined,
            invoiceNumber: batchForm.invoiceNumber || undefined,
            purchaseDate: batchForm.purchaseDate,
            quantityPurchased: Number(batchForm.quantityPurchased),
            purchasePrice: Number(batchForm.purchasePrice),
            additionalCosts: Number(batchForm.additionalCosts) || 0,
            gstRate: Number(batchForm.gstRate),
            gstAmount: batchForm.gstAmount.trim() === '' ? undefined : Number(batchForm.gstAmount),
            paymentStatus: batchForm.paymentStatus,
            paidAmount: batchForm.paymentStatus === 'partial' ? Number(batchForm.paidAmount || 0) : undefined,
            idempotencyKey: batchIdempotencyKey || undefined,
            size: batchForm.size || undefined,
            notes: batchForm.notes || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not record purchase batch');
        setShowBatchModal(false);
        setFeedback({
          type: 'ok',
          text: `Batch ${data.id} created for ${data.productCode}: +${data.quantityPurchased} pcs @ ₹${Math.round(data.landedCostPerUnit)}/pc landed.`,
        });
      }
      await onDataChanged();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Batch save failed' });
    } finally {
      setSaving(false);
    }
  };

  const saveBatchItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addItemBatch) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/batches/${addItemBatch.id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          productId: addItemForm.productId,
          supplierProductCode: normalizeSupplierProductCode(addItemForm.supplierProductCode) || undefined,
          quantityPurchased: Number(addItemForm.quantityPurchased),
          purchasePrice: Number(addItemForm.purchasePrice),
          additionalCosts: Number(addItemForm.additionalCosts) || 0,
          gstRate: Number(addItemForm.gstRate),
          gstAmount: addItemForm.gstAmount.trim() === '' ? undefined : Number(addItemForm.gstAmount),
          size: addItemForm.size || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add product to batch');
      setAddItemBatch(null);
      setFeedback({
        type: 'ok',
        text: `Added ${data.item.productCode} × ${data.item.quantityPurchased} to batch ${addItemBatch.id}.`,
      });
      await onDataChanged();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to add product' });
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (confirmState.kind === 'delete_supplier') {
        const res = await fetch(`/api/admin/suppliers/${confirmState.supplier.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Delete failed');
        setFeedback({ type: 'ok', text: `Supplier ${confirmState.supplier.name} deleted (batch history preserved).` });
      } else if (confirmState.kind === 'cancel_batch') {
        const res = await fetch(`/api/admin/batches/${confirmState.batch.id}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ reason: cancelReason }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Cancel failed');
        setFeedback({ type: 'ok', text: `Batch ${confirmState.batch.id} cancelled & remaining stock reversed (record preserved).` });
      } else if (confirmState.kind === 'delete_batch') {
        const res = await fetch(`/api/admin/batches/${confirmState.batch.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Delete failed');
        setFeedback({ type: 'ok', text: `Batch ${confirmState.batch.id} deleted & remaining stock adjusted (audit logged).` });
      }
      setConfirmState(null);
      await onDataChanged();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Action failed' });
    } finally {
      setSaving(false);
    }
  };

  const batchQty = Math.max(0, Number(batchForm.quantityPurchased) || 0);
  const batchPrice = Math.max(0, Number(batchForm.purchasePrice) || 0);
  const batchExtra = Math.max(0, Number(batchForm.additionalCosts) || 0);
  const previewTotalCost = Math.round(batchQty * batchPrice + batchExtra);
  const previewLandedPerUnit = batchQty > 0 ? Math.round(previewTotalCost / batchQty) : 0;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-lg font-serif font-semibold text-[#2C2420]">
            Personal Suppliers &amp; Purchase Batches
          </h2>
          <p className="text-xs text-[#6B645E]">
            Manage suppliers, GST invoices, multi-product purchase batches, full cost audit logs &amp; exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#D6C9C0] p-0.5 bg-[#FAF8F6]">
            <button
              type="button"
              onClick={() => setSubView('suppliers')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                subView === 'suppliers' ? 'bg-[#2C2420] text-[#D5B778]' : 'text-[#5C534E]'
              }`}
            >
              Suppliers ({suppliers.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('batches')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                subView === 'batches' ? 'bg-[#2C2420] text-[#D5B778]' : 'text-[#5C534E]'
              }`}
            >
              Purchase Batches ({localBatches.length})
            </button>
          </div>

          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() =>
              downloadWithAuth(
                `/api/admin/purchases/export/pdf?type=${subView === 'suppliers' ? 'supplierWisePurchase' : 'purchaseCostReport'}`,
                `Stitchwelllane-${subView === 'suppliers' ? 'Suppliers' : 'Purchase-Batches'}.pdf`,
                'pdf'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D6C9C0] bg-white text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6] cursor-pointer disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5 text-[#7A3E36]" />
            {exporting === 'pdf' ? 'PDF...' : 'Export PDF'}
          </button>

          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() =>
              downloadWithAuth(
                '/api/admin/purchases/export/excel',
                'Stitchwelllane-Suppliers-Purchases.xlsx',
                'xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D6C9C0] bg-white text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6] cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            {exporting === 'xlsx' ? 'Excel...' : 'Export Excel'}
          </button>

          <button
            type="button"
            onClick={openCreateSupplier}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#2C2420] text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Supplier
          </button>

          <button
            type="button"
            onClick={() => openCreateBatch()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7A3E36] text-white text-xs font-medium hover:bg-[#64322B] cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" /> New Batch
          </button>
        </div>
      </div>

      {/* Supplier Dashboard KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-[#E6DED8] p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B645E]">
            <Store className="w-3.5 h-3.5 text-[#8F774B]" /> Total Suppliers
          </div>
          <div className="text-xl font-bold text-[#2C2420] mt-1 tabular-nums">{dashboardStats.totalSuppliers}</div>
          <div className="text-[10px] text-[#8C827B] mt-0.5">{cities.length} cities</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E6DED8] p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B645E]">
            <Layers className="w-3.5 h-3.5 text-[#7A3E36]" /> Purchase Batches
          </div>
          <div className="text-xl font-bold text-[#2C2420] mt-1 tabular-nums">{dashboardStats.activeCount}</div>
          <div className="text-[10px] text-[#8C827B] mt-0.5">
            {dashboardStats.totalQty} units ({dashboardStats.cancelledCount > 0 ? `${dashboardStats.cancelledCount} cancelled` : `${dashboardStats.totalRemaining} rem`})
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#E6DED8] p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B645E]">
            <IndianRupee className="w-3.5 h-3.5 text-[#3D4E41]" /> Total Purchases
          </div>
          <div className="text-xl font-bold text-[#3D4E41] mt-1 tabular-nums">
            ₹{Math.round(dashboardStats.totalSpend).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-[#8C827B] mt-0.5">Avg ₹{Math.round(dashboardStats.avgLanded).toLocaleString('en-IN')}/pc</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E6DED8] p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B645E]">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Outstanding Dues
          </div>
          <div className={`text-xl font-bold mt-1 tabular-nums ${dashboardStats.totalOutstanding > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
            ₹{Math.round(dashboardStats.totalOutstanding).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] text-[#8C827B] mt-0.5">
            Paid ₹{Math.round(dashboardStats.totalPaid).toLocaleString('en-IN')}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#E6DED8] p-3.5 shadow-xs col-span-2 md:col-span-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B645E]">
            <Calendar className="w-3.5 h-3.5 text-[#8F774B]" /> Latest Purchase
          </div>
          <div className="text-base font-bold text-[#2C2420] mt-1.5 font-mono">{dashboardStats.latestDate || '—'}</div>
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="text-[10px] font-semibold text-[#7A3E36] hover:underline mt-0.5 inline-flex items-center gap-1 cursor-pointer"
          >
            <BarChart3 className="w-3 h-3" /> {showBreakdown ? 'Hide' : 'Supplier-wise'} breakdown
          </button>
        </div>
      </div>

      {/* Expandable Supplier-wise Purchase Breakdown */}
      {showBreakdown && dashboardStats.bySupplier.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 shadow-xs space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C534E]">
            Supplier-wise Purchase Amount
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {dashboardStats.bySupplier.map((row) => {
              const pct = dashboardStats.totalSpend > 0 ? Math.round((row.spend / dashboardStats.totalSpend) * 100) : 0;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    setBatchSupplierFilter(row.id);
                    setSubView('batches');
                  }}
                  className="text-left p-3 rounded-xl border border-[#EFE7E0] bg-[#FAF8F6] hover:border-[#D5B778] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-[#2C2420] truncate">{row.name}</span>
                    <span className="font-bold text-[#3D4E41] tabular-nums">₹{Math.round(row.spend).toLocaleString('en-IN')}</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#E6DED8] rounded-full overflow-hidden mt-1.5">
                    <div className="h-full bg-[#8F774B] rounded-full" style={{ width: `${Math.max(row.spend > 0 ? 3 : 0, pct)}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#6B645E] mt-1">
                    <span>{row.batches} active batch(es) · {pct}%</span>
                    {row.due > 0 && <span className="text-rose-700 font-semibold">Due ₹{Math.round(row.due).toLocaleString('en-IN')}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-red-50 border border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-0.5 hover:opacity-70">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {subView === 'suppliers' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Supplier List */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E6DED8] overflow-hidden shadow-xs">
            <div className="p-3 bg-[#FAF8F6] border-b border-[#E6DED8] space-y-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search supplier, SKU, supplier code, product, colour..."
                className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs"
              />
              <div className="flex gap-2">
                <select
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#D6C9C0] bg-white text-[11px]"
                >
                  <option value="all">All Cities</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={supplierActivityFilter}
                  onChange={(e) => setSupplierActivityFilter(e.target.value as any)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#D6C9C0] bg-white text-[11px]"
                >
                  <option value="all">All Suppliers</option>
                  <option value="active">With Purchases</option>
                  <option value="empty">No Purchases Yet</option>
                  <option value="due">Balance Due</option>
                </select>
              </div>
            </div>

            {filteredSuppliers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#7D746D]">
                No suppliers match the current filter.
              </div>
            ) : (
              <div className="divide-y divide-[#EFE7E0] max-h-[620px] overflow-y-auto">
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
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#2C2420] text-[#D5B778]">
                              {sup.id}
                            </span>
                            <h3 className="text-sm font-semibold text-[#2C2420] truncate">{sup.name}</h3>
                          </div>
                          <p className="text-xs text-[#7A3E36] font-medium mt-0.5 truncate">{sup.shopName}</p>
                          <p className="text-[11px] text-[#6B645E] flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0" /> {sup.marketLocation} · {sup.city}
                          </p>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setSelectedSupplierId(sup.id); }}
                            className="p-1.5 rounded-lg hover:bg-white text-[#5C534E]"
                            title="View supplier details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openEditSupplier(sup); }}
                            className="p-1.5 rounded-lg hover:bg-white text-[#3D4E41]"
                            title="Edit supplier"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setConfirmState({ kind: 'delete_supplier', supplier: sup }); }}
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
                          {sup.activeBatchCount ?? sup.batchCount ?? 0} batches · ₹{Math.round(Number(sup.totalPurchaseSpend || 0)).toLocaleString('en-IN')}
                          {Number(sup.totalOutstanding || 0) > 0 && (
                            <span className="text-rose-700 font-semibold ml-1.5">
                              (Due ₹{Math.round(Number(sup.totalOutstanding)).toLocaleString('en-IN')})
                            </span>
                          )}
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
                Select or add a supplier to see contact numbers, GSTIN, dues, and complete purchase history.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE7E0] pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Store className="w-4 h-4 text-[#7A3E36]" />
                      <h3 className="text-base font-serif font-semibold text-[#2C2420]">
                        {activeSupplier.name} — {activeSupplier.shopName}
                      </h3>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#FAF8F6] border border-[#D6C9C0]">
                        {activeSupplier.id}
                      </span>
                    </div>
                    <p className="text-xs text-[#6B645E]">
                      {activeSupplier.address || activeSupplier.marketLocation}, {activeSupplier.city}, {activeSupplier.state}
                    </p>
                    {activeSupplier.gstNumber && (
                      <p className="text-[11px] font-mono text-[#5C534E]">GSTIN: {activeSupplier.gstNumber}</p>
                    )}
                    {activeSupplier.notes && (
                      <p className="text-xs text-[#5C534E] bg-[#FAF8F6] rounded-lg px-3 py-2 mt-1.5">{activeSupplier.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditSupplier(activeSupplier)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D6C9C0] text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateBatch(undefined, activeSupplier.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7A3E36] text-white text-xs font-medium hover:bg-[#64322B] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Batch
                    </button>
                    <a
                      href={`tel:${activeSupplier.mobile}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D6C9C0] text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6]"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#3D4E41]" /> Call
                    </a>
                    {(activeSupplier.whatsapp || activeSupplier.mobile) && (
                      <a
                        href={`https://wa.me/${(activeSupplier.whatsapp || activeSupplier.mobile).replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                  </div>
                </div>

                {/* Supplier mini-KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
                    <div className="text-[10px] text-[#6B645E]">Active Batches</div>
                    <div className="font-bold text-[#2C2420] tabular-nums">{activeSupplier.activeBatchCount ?? activeSupplierBatches.filter((b) => b.status !== 'cancelled').length}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
                    <div className="text-[10px] text-[#6B645E]">Total Spend</div>
                    <div className="font-bold text-[#3D4E41] tabular-nums">₹{Math.round(Number(activeSupplier.totalPurchaseSpend || 0)).toLocaleString('en-IN')}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
                    <div className="text-[10px] text-[#6B645E]">Outstanding</div>
                    <div className={`font-bold tabular-nums ${Number(activeSupplier.totalOutstanding || 0) > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      ₹{Math.round(Number(activeSupplier.totalOutstanding || 0)).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
                    <div className="text-[10px] text-[#6B645E]">Latest Date</div>
                    <div className="font-bold font-mono text-[#2C2420]">{activeSupplier.lastPurchaseDate || '—'}</div>
                  </div>
                </div>

                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5C534E]">
                  Supplier Purchase History ({activeSupplierBatches.length})
                </h4>

                {activeSupplierBatches.length === 0 ? (
                  <p className="text-xs text-[#7D746D] py-4">No purchase batches recorded from this supplier yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FAF8F6] text-[#5C534E]">
                        <tr>
                          <th className="py-2 px-3 rounded-l-lg">Batch</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">SKU &amp; Garment</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3 text-right">Landed/Pc</th>
                          <th className="py-2 px-3 text-right">Total</th>
                          <th className="py-2 px-3 text-right rounded-r-lg">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE7E0]">
                        {activeSupplierBatches.map((b) => (
                          <tr key={b.id} className={b.status === 'cancelled' ? 'opacity-60 bg-rose-50/30' : ''}>
                            <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                              <span className="font-semibold">{b.id}</span>
                              {b.status === 'cancelled' && (
                                <span className="ml-1 text-[9px] px-1 py-0.5 rounded bg-rose-100 text-rose-700 font-sans font-bold">CANCELLED</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">{b.purchaseDate}</td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono font-bold text-[#7A3E36]">{b.productCode}</span>{' '}
                              {b.supplierProductCode && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE2] text-[#6F5A32] mr-1">
                                  {b.supplierProductCode}
                                </span>
                              )}
                              <span className="text-[#2C2420]">{b.productName}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">{b.quantityPurchased} ({b.remainingQuantity})</td>
                            <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">₹{Math.round(b.landedCostPerUnit).toLocaleString('en-IN')}</td>
                            <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">₹{Math.round(b.totalLandedCost).toLocaleString('en-IN')}</td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => setInvoiceBatch(b)}
                                  className="p-1 rounded hover:bg-[#FAF8F6] text-[#7A3E36]"
                                  title="View Purchase Invoice"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                </button>
                                {b.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => openEditBatch(b)}
                                    className="p-1 rounded hover:bg-[#FAF8F6] text-[#3D4E41]"
                                    title="Edit Batch"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setAuditDrawerBatchId(b.id)}
                                  className="p-1 rounded hover:bg-[#FAF8F6] text-[#5C534E]"
                                  title="View Audit Log"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </button>
                              </div>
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
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-2 flex-1">
              <input
                type="text"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Search batch, invoice #, SKU, supplier code, product, colour..."
                className="flex-1 min-w-[220px] px-3.5 py-2 rounded-lg border border-[#D6C9C0] bg-[#FAF8F6] focus:bg-white text-xs"
              />
              <select
                value={batchSupplierFilter}
                onChange={(e) => setBatchSupplierFilter(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs"
              >
                <option value="all">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={batchStatusFilter}
                onChange={(e) => setBatchStatusFilter(e.target.value as any)}
                className="px-2.5 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <select
                value={batchPaymentFilter}
                onChange={(e) => setBatchPaymentFilter(e.target.value as any)}
                className="px-2.5 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs"
              >
                <option value="all">All Payments</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid</option>
              </select>
            </div>
            <span className="text-[11px] text-[#6B645E] whitespace-nowrap">
              Showing {filteredBatches.length} of {localBatches.length} batches
            </span>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0] text-[11px] text-[#5C534E]">
            Click <strong>Buy / Pc</strong> or <strong>Extra</strong> to inline-edit · <strong>Edit</strong> opens full batch editor · All changes are recorded in the permanent audit log.
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF8F6] text-[#5C534E]">
                <tr>
                  <th className="py-2.5 px-3 rounded-l-lg">Batch &amp; Status</th>
                  <th className="py-2.5 px-3">Date / Bill #</th>
                  <th className="py-2.5 px-3">SKU &amp; Sup. Code</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3 text-right">Qty / Rem</th>
                  <th className="py-2.5 px-3 text-right">Buy / Pc</th>
                  <th className="py-2.5 px-3 text-right">Extra</th>
                  <th className="py-2.5 px-3 text-right">GST</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-center">Payment</th>
                  <th className="py-2.5 px-3 text-right rounded-r-lg">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7E0]">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-10 text-center text-[#7D746D]">
                      No purchase batches match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredBatches.map((b) => {
                    const buyKey = `${b.id}:purchasePrice`;
                    const extraKey = `${b.id}:additionalCosts`;
                    const isEditingBuy = editingCell?.batchId === b.id && editingCell.field === 'purchasePrice';
                    const isEditingExtra = editingCell?.batchId === b.id && editingCell.field === 'additionalCosts';
                    const edits = b.costEditHistory || [];
                    const isCancelled = b.status === 'cancelled';
                    const pay = batchPaySummary(b);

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
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => { setDraftValue(e.target.value); if (cellError) setCellError(''); }}
                              onBlur={() => {
                                if (skipNextBlurRef.current) { skipNextBlurRef.current = false; return; }
                                commitCellEdit(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') { e.preventDefault(); cancelCellEdit(); }
                                else if (e.key === 'Enter') { e.preventDefault(); skipNextBlurRef.current = true; commitCellEdit(null); }
                                else if (e.key === 'Tab') {
                                  e.preventDefault();
                                  skipNextBlurRef.current = true;
                                  commitCellEdit(getAdjacentEditableCell(b.id, field, e.shiftKey));
                                }
                              }}
                              className={`w-20 px-1.5 py-1 text-right text-xs font-mono rounded border bg-white ${
                                cellError ? 'border-red-500' : 'border-[#7A3E36]'
                              }`}
                            />
                            {cellError && <span className="text-[10px] text-red-600 mt-0.5">{cellError}</span>}
                          </div>
                        );
                      }
                      return (
                        <button
                          type="button"
                          disabled={isCancelled}
                          onClick={() => startCellEdit(b, field)}
                          className={`group inline-flex items-center justify-end gap-1 px-1.5 py-1 rounded tabular-nums ${
                            isCancelled ? 'cursor-default' : 'hover:bg-[#EFE7E0]/70 cursor-pointer'
                          }`}
                        >
                          {isSavingThis ? (
                            <span className="text-[10px] text-[#7A3E36]">...</span>
                          ) : isSavedThis ? (
                            <Check className="w-3 h-3 text-emerald-700" />
                          ) : !isCancelled ? (
                            <Pencil className="w-2.5 h-2.5 text-[#8C827B] opacity-0 group-hover:opacity-100" />
                          ) : null}
                          <span>₹{Number(b[field]).toLocaleString('en-IN')}</span>
                        </button>
                      );
                    };

                    return (
                      <tr key={b.id} className={isCancelled ? 'bg-rose-50/30 opacity-70' : 'hover:bg-[#FAF8F6]'}>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold">{b.id}</span>
                            {isCancelled && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">CANCELLED</span>
                            )}
                            {edits.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setAuditDrawerBatchId(b.id)}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-semibold hover:bg-amber-200 cursor-pointer"
                                title={`${edits.length} audited change(s)`}
                              >
                                <History className="w-2.5 h-2.5" /> {edits.length}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div>{b.purchaseDate}</div>
                          {b.invoiceNumber && <div className="text-[10px] font-mono text-[#6B645E]">#{b.invoiceNumber}</div>}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-[#7A3E36]">{b.productCode}</div>
                          {(b.supplierProductCode || products.find((p) => p.id === b.productId)?.supplierProductCode) && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F5EFE2] text-[#6F5A32]">
                              {b.supplierProductCode || products.find((p) => p.id === b.productId)?.supplierProductCode}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#2C2420]">{b.productName}</div>
                          {(b.items || []).length > 0 && (
                            <div className="text-[10px] text-[#7A3E36] mt-0.5">
                              +{b.items!.length} extra product line(s): {b.items!.map((i) => `${i.productCode}×${i.quantityPurchased}`).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium">{b.supplierName}</div>
                          <div className="text-[10px] text-[#6B645E]">{b.shopName} · {b.supplierCity}</div>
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
                        <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                          <div>{b.gstRate}%</div>
                          {b.gstAmount !== undefined && (
                            <div className="text-[10px] text-[#6B645E]">₹{Math.round(b.gstAmount).toLocaleString('en-IN')}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                          <div className="font-bold text-[#2C2420]">₹{Math.round(b.totalLandedCost).toLocaleString('en-IN')}</div>
                          <div className="text-[10px] text-[#3D4E41]">₹{Math.round(b.landedCostPerUnit).toLocaleString('en-IN')}/pc</div>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {isCancelled ? (
                            <span className="text-[10px] text-[#8C827B]">—</span>
                          ) : (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                pay.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : pay.status === 'partial'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {pay.status}
                              {pay.due > 0 ? ` · ₹${Math.round(pay.due).toLocaleString('en-IN')}` : ''}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap relative">
                          <div className="inline-flex items-center gap-1">
                            {!isCancelled && (
                              <button
                                type="button"
                                onClick={() => openEditBatch(b)}
                                className="px-2 py-1 rounded border border-[#D6C9C0] hover:bg-white text-[11px] font-medium text-[#2C2420] cursor-pointer"
                                title="Edit batch details"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setInvoiceBatch(b)}
                              className="px-2 py-1 rounded border border-[#D6C9C0] hover:bg-white text-[11px] font-medium text-[#7A3E36] cursor-pointer"
                              title="View Purchase Invoice"
                            >
                              Invoice
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuBatchId((cur) => (cur === b.id ? null : b.id));
                              }}
                              className="p-1.5 rounded border border-[#D6C9C0] hover:bg-white cursor-pointer"
                              title="More actions"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {openMenuBatchId === b.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-3 top-10 z-30 w-48 bg-white rounded-xl border border-[#D6C9C0] shadow-xl py-1 text-left text-xs"
                            >
                              {!isCancelled && (
                                <button
                                  type="button"
                                  onClick={() => { setOpenMenuBatchId(null); openAddItemModal(b); }}
                                  className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#FAF8F6] text-[#2C2420] cursor-pointer"
                                >
                                  <PackagePlus className="w-3.5 h-3.5 text-[#3D4E41]" /> Add Product to Batch
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => { setOpenMenuBatchId(null); setAuditDrawerBatchId(b.id); }}
                                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#FAF8F6] text-[#2C2420] cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5 text-[#8F774B]" /> Audit History ({edits.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuBatchId(null);
                                  downloadWithAuth(`/api/admin/batches/${b.id}/invoice.pdf`, `Purchase-${b.id}.pdf`, b.id);
                                }}
                                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[#FAF8F6] text-[#2C2420] cursor-pointer"
                              >
                                <FileDown className="w-3.5 h-3.5 text-[#7A3E36]" /> Download Invoice PDF
                              </button>
                              {!isCancelled && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuBatchId(null);
                                    setCancelReason('Supplier order cancelled / returned');
                                    setConfirmState({ kind: 'cancel_batch', batch: b });
                                  }}
                                  className="w-full px-3 py-2 flex items-center gap-2 hover:bg-amber-50 text-amber-800 cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" /> Cancel Batch
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuBatchId(null);
                                  setConfirmState({ kind: 'delete_batch', batch: b });
                                }}
                                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-red-50 text-red-700 border-t border-[#EFE7E0] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete Batch
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit History Drawer */}
      {auditDrawerBatch && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-[#E6DED8] flex flex-col">
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-[#7A3E36]">{auditDrawerBatch.id}</span>
                <h3 className="text-sm font-semibold text-[#2C2420]">Audit Log · {auditDrawerBatch.productName}</h3>
              </div>
              <button type="button" onClick={() => setAuditDrawerBatchId(null)} className="p-1.5 rounded-full hover:bg-[#EFE7E0]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex-1 overflow-y-auto space-y-3 text-xs">
              {(auditDrawerBatch.costEditHistory || []).length === 0 ? (
                <p className="text-[#7D746D]">No edits recorded for this batch yet.</p>
              ) : (
                (auditDrawerBatch.costEditHistory || []).map((ev) => (
                  <div key={ev.id} className="p-3 rounded-xl border border-[#EFE7E0] bg-[#FAF8F6] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#2C2420]">{FIELD_LABELS[ev.field] || ev.field}</span>
                      <span className="text-[11px] font-mono text-[#6B645E]">{ev.editedAt.slice(0, 19).replace('T', ' ')}</span>
                    </div>
                    <div className="font-mono tabular-nums break-words">
                      <span className="text-[#7D746D]">{formatAuditVal(ev.field, ev.oldValue)}</span> →{' '}
                      <strong className="text-[#3D4E41]">{formatAuditVal(ev.field, ev.newValue)}</strong>
                    </div>
                    {ev.note && <p className="text-[11px] text-[#5C534E]">{ev.note}</p>}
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
          <form onSubmit={saveSupplier} className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#E6DED8] overflow-hidden">
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#2C2420]">
                {editingSupplier ? `Edit Supplier (${editingSupplier.id})` : 'Add New Supplier / Shop'}
              </h3>
              <button type="button" onClick={() => setShowSupplierModal(false)} className="p-1 rounded-full hover:bg-[#EFE7E0]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[75vh] overflow-y-auto text-xs">
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Supplier / Owner Name *</label>
                <input required value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Shop / Firm Name *</label>
                <input required value={supplierForm.shopName} onChange={(e) => setSupplierForm({ ...supplierForm, shopName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Market / Location</label>
                <input value={supplierForm.marketLocation} onChange={(e) => setSupplierForm({ ...supplierForm, marketLocation: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Mobile Number *</label>
                <input required value={supplierForm.mobile} onChange={(e) => setSupplierForm({ ...supplierForm, mobile: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">WhatsApp Number</label>
                <input value={supplierForm.whatsapp} onChange={(e) => setSupplierForm({ ...supplierForm, whatsapp: e.target.value })} placeholder="Same as mobile if blank" className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Full Address</label>
                <input value={supplierForm.address} onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">City</label>
                <input value={supplierForm.city} onChange={(e) => setSupplierForm({ ...supplierForm, city: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">State</label>
                <input value={supplierForm.state} onChange={(e) => setSupplierForm({ ...supplierForm, state: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">GSTIN (15 chars, optional)</label>
                <input maxLength={15} value={supplierForm.gstNumber} onChange={(e) => setSupplierForm({ ...supplierForm, gstNumber: e.target.value.toUpperCase() })} placeholder="24AAAAA0000A1Z5" className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] uppercase font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Notes</label>
                <textarea rows={2} value={supplierForm.notes} onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex justify-end gap-2">
              <button type="button" onClick={() => setShowSupplierModal(false)} className="px-4 py-2 rounded-lg border border-[#D6C9C0] text-xs font-medium">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#2C2420] text-[#D5B778] text-xs font-semibold hover:bg-[#40342E] disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Full Edit Purchase Batch Modal */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={saveBatch} className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-[#E6DED8] overflow-hidden">
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#2C2420]">
                  {editingBatch ? `Edit Purchase Batch (${editingBatch.id})` : 'Record New Purchase Batch'}
                </h3>
                <p className="text-[11px] text-[#6B645E]">
                  {editingBatch ? 'Every changed value is recorded permanently in the audit log.' : 'Increases product stock and preserves all older batches.'}
                </p>
              </div>
              <button type="button" onClick={() => setShowBatchModal(false)} className="p-1 rounded-full hover:bg-[#EFE7E0]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[75vh] overflow-y-auto text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Product (SKU) *</label>
                <select
                  required
                  disabled={Boolean(editingBatch)}
                  value={batchForm.productId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    const prod = products.find((p) => p.id === pid);
                    setBatchForm((prev) => ({
                      ...prev,
                      productId: pid,
                      supplierId: prod?.supplierId || prev.supplierId,
                      supplierProductCode: prod?.supplierProductCode || prev.supplierProductCode,
                      gstRate: prod?.gstRatePercent !== undefined ? String(prod.gstRatePercent) : prev.gstRate,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] disabled:bg-[#FAF8F6]"
                >
                  <option value="">Select Product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.sku} — {p.name} (Sell ₹{p.price})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Supplier *</label>
                <select required value={batchForm.supplierId} onChange={(e) => setBatchForm({ ...batchForm, supplierId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]">
                  <option value="">Select Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} — {s.shopName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Supplier Bill / Invoice #</label>
                <input value={batchForm.invoiceNumber} onChange={(e) => setBatchForm({ ...batchForm, invoiceNumber: e.target.value.toUpperCase() })} placeholder="e.g. INV-2026-44" className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] font-mono uppercase" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Purchase Date *</label>
                <input type="date" required value={batchForm.purchaseDate} onChange={(e) => setBatchForm({ ...batchForm, purchaseDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Quantity Purchased *</label>
                <input type="number" min={1} required value={batchForm.quantityPurchased} onChange={(e) => setBatchForm({ ...batchForm, quantityPurchased: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Buying Price / Piece (₹) *</label>
                <input type="number" min={0} step="0.01" required value={batchForm.purchasePrice} onChange={(e) => setBatchForm({ ...batchForm, purchasePrice: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Additional Expenses (₹)</label>
                <input type="number" min={0} step="0.01" value={batchForm.additionalCosts} onChange={(e) => setBatchForm({ ...batchForm, additionalCosts: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">GST Rate (%)</label>
                <input type="number" min={0} max={40} step="0.5" value={batchForm.gstRate} onChange={(e) => setBatchForm({ ...batchForm, gstRate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">GST Amount (₹, optional)</label>
                <input type="number" min={0} step="0.01" value={batchForm.gstAmount} onChange={(e) => setBatchForm({ ...batchForm, gstAmount: e.target.value })} placeholder="Auto / bill amount" className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Supplier Payment Status</label>
                <select value={batchForm.paymentStatus} onChange={(e) => setBatchForm({ ...batchForm, paymentStatus: e.target.value as any })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]">
                  <option value="paid">Paid</option>
                  <option value="partial">Partial Payment</option>
                  <option value="unpaid">Unpaid / Credit</option>
                </select>
              </div>
              {batchForm.paymentStatus === 'partial' ? (
                <div>
                  <label className="block font-medium text-[#5C534E] mb-1">Paid Amount (₹)</label>
                  <input type="number" min={0} step="0.01" value={batchForm.paidAmount} onChange={(e) => setBatchForm({ ...batchForm, paidAmount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                </div>
              ) : (
                <div>
                  <label className="block font-medium text-[#5C534E] mb-1">Supplier Original Code</label>
                  <input value={batchForm.supplierProductCode} onChange={(e) => setBatchForm({ ...batchForm, supplierProductCode: e.target.value.toUpperCase() })} placeholder="e.g. DB-51" className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] font-mono uppercase" />
                </div>
              )}
              {!editingBatch && (
                <div>
                  <label className="block font-medium text-[#5C534E] mb-1">Add To Size (Optional)</label>
                  <input value={batchForm.size} onChange={(e) => setBatchForm({ ...batchForm, size: e.target.value })} placeholder="Blank = default sizes" className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                </div>
              )}
              <div className={editingBatch ? 'sm:col-span-2' : ''}>
                <label className="block font-medium text-[#5C534E] mb-1">Notes</label>
                <input value={batchForm.notes} onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })} placeholder="Lot reference, transport..." className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
              </div>
              <div className="sm:col-span-2 p-3 rounded-xl bg-[#EEF3EF] flex items-center justify-between">
                <span className="text-[#253B2B]">Calculated Landed Cost (Primary)</span>
                <span className="font-bold text-[#253B2B] tabular-nums">
                  Total ₹{previewTotalCost.toLocaleString('en-IN')} · ₹{previewLandedPerUnit.toLocaleString('en-IN')} / pc
                </span>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex justify-end gap-2">
              <button type="button" onClick={() => setShowBatchModal(false)} className="px-4 py-2 rounded-lg border border-[#D6C9C0] text-xs font-medium">Cancel</button>
              <button type="submit" disabled={saving || suppliers.length === 0} className="px-5 py-2 rounded-lg bg-[#7A3E36] text-white text-xs font-semibold hover:bg-[#64322B] disabled:opacity-50">
                {saving ? 'Saving...' : editingBatch ? 'Save Changes & Audit' : 'Save Batch & Stock In'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Product to Existing Batch Modal */}
      {addItemBatch && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={saveBatchItem} className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E6DED8] overflow-hidden">
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#2C2420]">Add Product to {addItemBatch.id}</h3>
                <p className="text-[11px] text-[#6B645E]">Supplier: {addItemBatch.supplierName}</p>
              </div>
              <button type="button" onClick={() => setAddItemBatch(null)} className="p-1 rounded-full hover:bg-[#EFE7E0]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Product *</label>
                <select
                  required
                  value={addItemForm.productId}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setAddItemForm((prev) => ({
                      ...prev,
                      productId: e.target.value,
                      supplierProductCode: p?.supplierProductCode || '',
                      gstRate: String(p?.gstRatePercent ?? 5),
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#5C534E] mb-1">Qty *</label>
                  <input type="number" min={1} required value={addItemForm.quantityPurchased} onChange={(e) => setAddItemForm({ ...addItemForm, quantityPurchased: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                </div>
                <div>
                  <label className="block font-medium text-[#5C534E] mb-1">Buy / Pc (₹) *</label>
                  <input type="number" min={0} step="0.01" required value={addItemForm.purchasePrice} onChange={(e) => setAddItemForm({ ...addItemForm, purchasePrice: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                </div>
                <div>
                  <label className="block font-medium text-[#5C534E] mb-1">Extra (₹)</label>
                  <input type="number" min={0} step="0.01" value={addItemForm.additionalCosts} onChange={(e) => setAddItemForm({ ...addItemForm, additionalCosts: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                </div>
                <div>
                  <label className="block font-medium text-[#5C534E] mb-1">GST %</label>
                  <input type="number" min={0} max={40} step="0.5" value={addItemForm.gstRate} onChange={(e) => setAddItemForm({ ...addItemForm, gstRate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">Supplier Code / Size (Optional)</label>
                <div className="grid grid-cols-2 gap-2">
                  <input value={addItemForm.supplierProductCode} onChange={(e) => setAddItemForm({ ...addItemForm, supplierProductCode: e.target.value.toUpperCase() })} placeholder="Sup. code" className="px-3 py-2 rounded-lg border border-[#D6C9C0] font-mono uppercase" />
                  <input value={addItemForm.size} onChange={(e) => setAddItemForm({ ...addItemForm, size: e.target.value })} placeholder="Size (optional)" className="px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex justify-end gap-2">
              <button type="button" onClick={() => setAddItemBatch(null)} className="px-4 py-2 rounded-lg border border-[#D6C9C0] text-xs">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#3D4E41] text-white text-xs font-semibold">
                {saving ? 'Adding...' : 'Add Product & Stock In'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Purchase Invoice Preview Modal */}
      {invoiceBatch && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-[#E6DED8] overflow-hidden">
            <div className="px-5 py-4 bg-[#181818] text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] tracking-widest uppercase text-[#D5B778]">Purchase Invoice Voucher</div>
                <h3 className="text-sm font-semibold font-mono">{invoiceBatch.id} {invoiceBatch.invoiceNumber ? `· Bill #${invoiceBatch.invoiceNumber}` : ''}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadWithAuth(`/api/admin/batches/${invoiceBatch.id}/invoice.pdf`, `Purchase-${invoiceBatch.id}.pdf`, invoiceBatch.id)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D5B778] text-[#181818] text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button type="button" onClick={() => setInvoiceBatch(null)} className="p-1.5 rounded-full hover:bg-white/10">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
                <div>
                  <div className="text-[10px] uppercase font-bold text-[#6B645E]">Supplier</div>
                  <div className="font-semibold text-[#2C2420] mt-0.5">{invoiceBatch.supplierName}</div>
                  <div>{invoiceBatch.shopName}</div>
                  <div className="text-[#6B645E]">{invoiceBatch.marketLocation}, {invoiceBatch.supplierCity}</div>
                  <div className="font-mono mt-0.5">{invoiceBatch.supplierMobile}</div>
                </div>
                <div className="sm:text-right space-y-0.5">
                  <div>Date: <strong>{invoiceBatch.purchaseDate}</strong></div>
                  <div>Status: <strong className={invoiceBatch.status === 'cancelled' ? 'text-rose-700' : 'text-emerald-700'}>{(invoiceBatch.status || 'active').toUpperCase()}</strong></div>
                  <div>Payment: <strong className="uppercase">{batchPaySummary(invoiceBatch).status}</strong></div>
                  <div>Supplier Code: <strong className="font-mono">{invoiceBatch.supplierProductCode || '—'}</strong></div>
                </div>
              </div>
              <table className="w-full text-xs text-left border border-[#EFE7E0]">
                <thead className="bg-[#FAF8F6] text-[#5C534E]">
                  <tr>
                    <th className="p-2.5">SKU</th>
                    <th className="p-2.5">Product</th>
                    <th className="p-2.5 text-right">Qty</th>
                    <th className="p-2.5 text-right">Buy/Pc</th>
                    <th className="p-2.5 text-right">Extra</th>
                    <th className="p-2.5 text-right">GST</th>
                    <th className="p-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7E0]">
                  <tr>
                    <td className="p-2.5 font-mono font-bold text-[#7A3E36]">{invoiceBatch.productCode}</td>
                    <td className="p-2.5">{invoiceBatch.productName}</td>
                    <td className="p-2.5 text-right tabular-nums">{invoiceBatch.quantityPurchased}</td>
                    <td className="p-2.5 text-right tabular-nums">₹{invoiceBatch.purchasePrice.toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right tabular-nums">₹{invoiceBatch.additionalCosts.toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-right tabular-nums">{invoiceBatch.gstRate}%</td>
                    <td className="p-2.5 text-right font-semibold tabular-nums">
                      ₹{Math.round(invoiceBatch.purchasePrice * invoiceBatch.quantityPurchased + invoiceBatch.additionalCosts).toLocaleString('en-IN')}
                    </td>
                  </tr>
                  {(invoiceBatch.items || []).map((it) => (
                    <tr key={it.id}>
                      <td className="p-2.5 font-mono font-bold text-[#7A3E36]">{it.productCode}</td>
                      <td className="p-2.5">{it.productName}</td>
                      <td className="p-2.5 text-right tabular-nums">{it.quantityPurchased}</td>
                      <td className="p-2.5 text-right tabular-nums">₹{it.purchasePrice.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right tabular-nums">₹{it.additionalCosts.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right tabular-nums">{it.gstRate}%</td>
                      <td className="p-2.5 text-right font-semibold tabular-nums">₹{Math.round(it.totalLandedCost).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2 border-t border-[#EFE7E0]">
                <div className="text-[11px] text-[#6B645E] space-y-1">
                  {invoiceBatch.notes && <div>Notes: {invoiceBatch.notes}</div>}
                  {invoiceBatch.cancelledReason && <div className="text-rose-700 font-semibold">Cancelled: {invoiceBatch.cancelledReason}</div>}
                </div>
                <div className="p-3 rounded-xl bg-[#F5EFE2] border border-[#D5B778] text-right min-w-[200px] tabular-nums space-y-0.5">
                  <div className="text-sm font-bold text-[#181818]">Total: ₹{Math.round(invoiceBatch.totalLandedCost).toLocaleString('en-IN')}</div>
                  <div className="text-[11px] text-[#5C534E]">Paid: ₹{Math.round(batchPaySummary(invoiceBatch).paid).toLocaleString('en-IN')}</div>
                  <div className={`text-[11px] font-bold ${batchPaySummary(invoiceBatch).due > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    Balance Due: ₹{Math.round(batchPaySummary(invoiceBatch).due).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Destructive Action Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E6DED8] overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center gap-2 text-rose-800">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h3 className="text-sm font-semibold">
                {confirmState.kind === 'delete_supplier'
                  ? `Delete Supplier ${confirmState.supplier.name}?`
                  : confirmState.kind === 'cancel_batch'
                  ? `Cancel Batch ${confirmState.batch.id}?`
                  : `Permanently Delete Batch ${confirmState.batch.id}?`}
              </h3>
            </div>
            <div className="p-5 text-xs text-[#5C534E] space-y-3">
              {confirmState.kind === 'delete_supplier' && (
                <p>This removes <strong>{confirmState.supplier.name}</strong> ({confirmState.supplier.id}). All historical purchase batch snapshots remain preserved.</p>
              )}
              {confirmState.kind === 'cancel_batch' && (
                <>
                  <p>Marks this batch <strong>CANCELLED</strong> (preserves full financial history &amp; audit trail) and reverses <strong>{confirmState.batch.remainingQuantity}</strong> remaining unit(s) from stock.</p>
                  <div>
                    <label className="block font-medium text-[#2C2420] mb-1">Cancellation Reason *</label>
                    <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]" />
                  </div>
                </>
              )}
              {confirmState.kind === 'delete_batch' && (
                <p>Removes batch <strong>{confirmState.batch.id}</strong> and reverses remaining stock ({confirmState.batch.remainingQuantity} pcs). An entry is kept in the global audit log. Consider <strong>Cancel Batch</strong> instead to keep the financial voucher visible.</p>
              )}
            </div>
            <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmState(null)} className="px-4 py-2 rounded-lg border border-[#D6C9C0] text-xs font-medium">Keep Record</button>
              <button
                type="button"
                disabled={saving}
                onClick={executeConfirmedAction}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-50 ${
                  confirmState.kind === 'cancel_batch' ? 'bg-amber-700 hover:bg-amber-800' : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                {saving ? 'Processing...' : confirmState.kind === 'cancel_batch' ? 'Confirm Cancel' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
