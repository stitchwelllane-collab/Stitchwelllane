import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ProductFinderRecord, Supplier } from '../../types';
import { CameraScannerModal } from './CameraScannerModal';
import { BarcodeModal } from './BarcodeModal';
import {
  Search,
  Camera,
  QrCode,
  Package,
  Store,
  Phone,
  TrendingUp,
  Layers,
  ShoppingBag,
  AlertTriangle,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  ExternalLink,
} from 'lucide-react';

interface ProductFinderTabProps {
  adminToken: string;
  suppliers: Supplier[];
  onViewOrder: (orderId: string) => void;
  onQuickBatchForProduct: (productId: string) => void;
  onQuickMovementForProduct: (productId: string) => void;
  refreshTrigger?: number;
}

export const ProductFinderTab: React.FC<ProductFinderTabProps> = ({
  adminToken,
  suppliers,
  onViewOrder,
  onQuickBatchForProduct,
  onQuickMovementForProduct,
  refreshTrigger = 0,
}) => {
  const [query, setQuery] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [stockStatus, setStockStatus] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [results, setResults] = useState<ProductFinderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [showScanner, setShowScanner] = useState(false);
  const [barcodeTarget, setBarcodeTarget] = useState<ProductFinderRecord | null>(null);

  const fetchFinder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (supplierId) params.set('supplierId', supplierId);
      if (city) params.set('city', city);
      if (category && category !== 'all') params.set('category', category);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (stockStatus !== 'all') params.set('stockStatus', stockStatus);

      const res = await fetch(`/api/admin/finder?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Product Finder');
      const list: ProductFinderRecord[] = Array.isArray(data.results) ? data.results : [];
      setResults(list);
      if (list.length > 0) {
        setSelectedProductId((prev) => (list.some((r) => r.product.id === prev) ? prev : list[0].product.id));
      } else {
        setSelectedProductId('');
      }
    } catch (e: any) {
      setError(e?.message || 'Error searching products');
    } finally {
      setLoading(false);
    }
  }, [adminToken, query, supplierId, city, category, dateFrom, dateTo, stockStatus]);

  useEffect(() => {
    const t = setTimeout(fetchFinder, 180);
    return () => clearTimeout(t);
  }, [fetchFinder, refreshTrigger]);

  const uniqueCities = useMemo(() => {
    const set = new Set<string>();
    suppliers.forEach((s) => s.city && set.add(s.city.trim()));
    results.forEach((r) => r.suppliers.forEach((s) => s.city && set.add(s.city.trim())));
    return [...set].sort();
  }, [suppliers, results]);

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    results.forEach((r) => r.product.category && set.add(r.product.category));
    return [...set].sort();
  }, [results]);

  const selected = useMemo(
    () => results.find((r) => r.product.id === selectedProductId) || results[0] || null,
    [results, selectedProductId]
  );

  const resetFilters = () => {
    setQuery('');
    setSupplierId('');
    setCity('');
    setCategory('all');
    setDateFrom('');
    setDateTo('');
    setStockStatus('all');
  };

  return (
    <div className="space-y-5">
      {/* Header & Search Bar */}
      <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-serif font-semibold text-[#2C2420]">
              Instant Product Code Finder
            </h2>
            <p className="text-xs text-[#6B645E]">
              Enter or scan SKU (e.g. <span className="font-mono font-semibold text-[#7A3E36]">SWL-001</span>),
              product name, supplier name, shop/market, or supplier mobile number.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7A3E36] text-white text-xs font-medium hover:bg-[#64322B]"
            >
              <Camera className="w-4 h-4" /> Scan Barcode / QR
            </button>
            <button
              type="button"
              onClick={fetchFinder}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D6C9C0] text-xs font-medium text-[#2C2420] hover:bg-[#FAF8F6]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* Instant Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#8C827B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search SWL-001, Kurta, Supplier Name, Surat Market, Mobile Number, Barcode..."
            className="w-full pl-10 pr-24 py-3 rounded-xl border border-[#D6C9C0] bg-[#FAF8F6] text-sm text-[#2C2420] focus:outline-none focus:bg-white focus:border-[#7A3E36]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#7A3E36] hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        {/* Filter Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs text-[#2C2420]"
          >
            <option value="">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.shopName})
              </option>
            ))}
          </select>

          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs text-[#2C2420]"
          >
            <option value="">All Cities</option>
            {uniqueCities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs text-[#2C2420]"
          >
            <option value="all">All Categories</option>
            {uniqueCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={stockStatus}
            onChange={(e) => setStockStatus(e.target.value as any)}
            className="px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs text-[#2C2420]"
          >
            <option value="all">All Stock Levels</option>
            <option value="in_stock">Healthy Stock (&gt;5)</option>
            <option value="low_stock">Low Stock (1-5)</option>
            <option value="out_of_stock">Out of Stock (0)</option>
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="Purchase Date From"
            className="px-2.5 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs text-[#2C2420]"
          />

          <div className="flex gap-1.5">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Purchase Date To"
              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-[#D6C9C0] bg-white text-xs text-[#2C2420]"
            />
            <button
              type="button"
              onClick={resetFilters}
              title="Reset filters"
              className="px-2.5 py-2 rounded-lg border border-[#D6C9C0] bg-[#FAF8F6] text-xs text-[#5C534E] hover:bg-[#EFE7E0]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Results Layout: Left List + Right Complete 13-Point Intelligence Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Matching Products List */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E6DED8] overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#5C534E]">
              Matches ({results.length})
            </span>
            {loading && <span className="text-[11px] text-[#7A3E36]">Searching...</span>}
          </div>

          {results.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#7D746D]">
              No products match your search/filters.
            </div>
          ) : (
            <div className="divide-y divide-[#EFE7E0] max-h-[680px] overflow-y-auto">
              {results.map((rec) => {
                const isSelected = selected?.product.id === rec.product.id;
                const stockBadge =
                  rec.availableStock <= 0
                    ? 'bg-red-100 text-red-700'
                    : rec.availableStock <= 5
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-800';
                return (
                  <button
                    key={rec.product.id}
                    type="button"
                    onClick={() => setSelectedProductId(rec.product.id)}
                    className={`w-full text-left p-3.5 flex gap-3 transition-colors ${
                      isSelected ? 'bg-[#F8F1EC]' : 'hover:bg-[#FAF8F6]'
                    }`}
                  >
                    <img
                      src={rec.product.images?.[0] || ''}
                      alt={rec.product.name}
                      className="w-14 h-16 rounded-lg object-cover bg-[#EFE7E0] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#2C2420] text-white">
                          {rec.productCode}
                        </span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${stockBadge}`}>
                          {rec.availableStock} pcs
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#2C2420] mt-1 line-clamp-1">
                        {rec.product.name}
                      </p>
                      <p className="text-[11px] text-[#6B645E] line-clamp-1">
                        {rec.primarySupplier
                          ? `${rec.primarySupplier.name} · ${rec.primarySupplier.shopName}`
                          : 'No supplier batch logged yet'}
                      </p>
                      <div className="flex items-center justify-between mt-1 text-[11px]">
                        <span className="font-semibold text-[#2C2420] tabular-nums">
                          Sell: ₹{rec.product.price.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[#7A3E36] tabular-nums">
                          {rec.latestLandedCostPerUnit !== null
                            ? `Cost: ₹${rec.latestLandedCostPerUnit.toLocaleString('en-IN')}`
                            : 'Cost: —'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Product Full Dossier */}
        <div className="lg:col-span-8 space-y-5">
          {!selected ? (
            <div className="bg-white rounded-2xl border border-[#E6DED8] p-10 text-center text-sm text-[#7D746D]">
              Select a product on the left or scan a barcode to inspect complete sourcing, stock, profit, and customer orders.
            </div>
          ) : (
            <>
              {/* 1 & 2: Product Details + Photo + Actions */}
              <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs">
                <div className="flex flex-col sm:flex-row gap-4">
                  <img
                    src={selected.product.images?.[0] || ''}
                    alt={selected.product.name}
                    className="w-28 h-36 rounded-xl object-cover border border-[#E6DED8] bg-[#FAF8F6] shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-[#2C2420] text-white">
                        {selected.productCode}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#F3ECE6] text-[#5C534E]">
                        {selected.product.category}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#F3ECE6] text-[#5C534E]">
                        GST {selected.gstRate}%
                      </span>
                      {selected.availableStock <= 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-red-100 text-red-700">
                          <AlertTriangle className="w-3 h-3" /> Out of Stock
                        </span>
                      ) : selected.availableStock <= 5 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          <AlertTriangle className="w-3 h-3" /> Low Stock
                        </span>
                      ) : null}
                    </div>
                    <h3 className="text-lg font-serif font-semibold text-[#2C2420]">
                      {selected.product.name}
                    </h3>
                    <p className="text-xs text-[#6B645E]">
                      Barcode: <span className="font-mono font-medium text-[#2C2420]">{selected.barcodeValue}</span> · Material: {selected.product.material}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setBarcodeTarget(selected)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D6C9C0] bg-[#FAF8F6] text-xs font-medium text-[#2C2420] hover:bg-[#EFE7E0]"
                      >
                        <QrCode className="w-3.5 h-3.5 text-[#7A3E36]" /> Barcode & QR
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickBatchForProduct(selected.product.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2C2420] text-white text-xs font-medium hover:bg-[#40342E]"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Purchase Batch
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickMovementForProduct(selected.product.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#7A3E36] text-xs font-medium text-[#7A3E36] hover:bg-[#FAF1EE]"
                      >
                        <Package className="w-3.5 h-3.5" /> Adjust / Return Stock
                      </button>
                    </div>
                  </div>
                </div>

                {/* 9, 10, 11, 12, 13: Stock & Profit KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-[#EFE7E0]">
                  <div className="p-3 rounded-xl bg-[#FAF8F6]">
                    <p className="text-[11px] text-[#6B645E]">Latest Buy / Landed</p>
                    <p className="text-sm font-bold text-[#2C2420] tabular-nums mt-0.5">
                      {selected.latestPurchasePrice !== null
                        ? `₹${selected.latestPurchasePrice.toLocaleString('en-IN')} / ₹${selected.latestLandedCostPerUnit?.toLocaleString('en-IN')}`
                        : 'Not Recorded'}
                    </p>
                    <p className="text-[10px] text-[#8C827B] mt-0.5">
                      Date: {selected.latestPurchaseDate || '—'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FAF8F6]">
                    <p className="text-[11px] text-[#6B645E]">Selling Price</p>
                    <p className="text-sm font-bold text-[#2C2420] tabular-nums mt-0.5">
                      ₹{selected.product.price.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[10px] text-[#8C827B] mt-0.5">
                      MRP: ₹{selected.product.originalPrice.toLocaleString('en-IN')}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FAF8F6]">
                    <p className="text-[11px] text-[#6B645E]">Stock (Purchased / Sold / Avail)</p>
                    <p className="text-sm font-bold text-[#2C2420] tabular-nums mt-0.5">
                      {selected.totalStockPurchased} / {selected.soldQuantity} /{' '}
                      <span className={selected.availableStock <= 5 ? 'text-[#7A3E36]' : 'text-emerald-700'}>
                        {selected.availableStock}
                      </span>
                    </p>
                    <p className="text-[10px] text-[#8C827B] mt-0.5">
                      Stock Value: ₹{selected.stockValuation.toLocaleString('en-IN')}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-[#EEF3EF]">
                    <p className="text-[11px] text-[#3D4E41] flex items-center gap-1">
                      <TrendingUp className="w-3 h-3" /> Profit & Margin
                    </p>
                    <p className="text-sm font-bold text-[#253B2B] tabular-nums mt-0.5">
                      {selected.profitPerUnit !== null
                        ? `₹${selected.profitPerUnit.toLocaleString('en-IN')}/pc (${selected.marginPercent}%)`
                        : 'Add batch to calculate'}
                    </p>
                    <p className="text-[10px] text-[#3D4E41] mt-0.5">
                      Realized Profit: ₹{selected.realizedProfit.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                {/* Size-wise stock chips */}
                <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-[#EFE7E0]">
                  <span className="text-[11px] font-medium text-[#6B645E]">Size Stock:</span>
                  {selected.product.sizes.map((sz) => (
                    <span
                      key={sz.size}
                      className={`text-xs px-2.5 py-0.5 rounded-full border ${
                        sz.stock <= 0
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : sz.stock <= 2
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-white border-[#D6C9C0] text-[#2C2420]'
                      }`}
                    >
                      {sz.size}: <strong className="tabular-nums">{sz.stock}</strong>
                    </span>
                  ))}
                </div>
              </div>

              {/* 3, 4, 5: Supplier(s) & Market Location Details */}
              <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-[#2C2420] flex items-center gap-2">
                    <Store className="w-4 h-4 text-[#7A3E36]" />
                    Supplier & Market Sources ({selected.suppliers.length})
                  </h4>
                </div>
                {selected.suppliers.length === 0 ? (
                  <p className="text-xs text-[#7D746D]">
                    No supplier linked yet. Click <strong>Add Purchase Batch</strong> above to link a Surat/Gujarat supplier without overwriting future suppliers.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {selected.suppliers.map((sup) => (
                      <div key={sup.id} className="p-3.5 rounded-xl border border-[#E6DED8] bg-[#FAF8F6] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs text-[#2C2420]">{sup.name}</span>
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-[#D6C9C0] text-[#5C534E]">
                            {sup.id}
                          </span>
                        </div>
                        <p className="text-xs text-[#7A3E36] font-medium">{sup.shopName}</p>
                        <p className="text-[11px] text-[#6B645E]">
                          {sup.marketLocation} · {sup.city}, {sup.state}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[#2C2420]">
                          <a href={`tel:${sup.mobile}`} className="inline-flex items-center gap-1 hover:underline">
                            <Phone className="w-3 h-3 text-[#3D4E41]" /> {sup.mobile}
                          </a>
                          {sup.gstNumber && <span className="text-[#6B645E]">GST: {sup.gstNumber}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 8: Purchase Batch History */}
              <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs space-y-3">
                <h4 className="text-sm font-semibold text-[#2C2420] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#7A3E36]" />
                  Purchase Batch History ({selected.batches.length})
                </h4>
                {selected.batches.length === 0 ? (
                  <p className="text-xs text-[#7D746D]">No purchase batches recorded yet for {selected.productCode}.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FAF8F6] text-[#5C534E]">
                        <tr>
                          <th className="py-2 px-3 rounded-l-lg">Batch</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Supplier / Shop</th>
                          <th className="py-2 px-3 text-right">Qty / Rem</th>
                          <th className="py-2 px-3 text-right">Buy Price</th>
                          <th className="py-2 px-3 text-right">Extra</th>
                          <th className="py-2 px-3 text-right rounded-r-lg">Landed/Pc</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE7E0]">
                        {selected.batches.map((b) => (
                          <tr key={b.id}>
                            <td className="py-2.5 px-3 font-mono font-medium">{b.id}</td>
                            <td className="py-2.5 px-3">{b.purchaseDate}</td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-[#2C2420]">{b.supplierName}</div>
                              <div className="text-[11px] text-[#6B645E]">{b.shopName}</div>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {b.quantityPurchased} / <strong>{b.remainingQuantity}</strong>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              ₹{b.purchasePrice.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              ₹{b.additionalCosts.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-[#3D4E41]">
                              ₹{Math.round(b.landedCostPerUnit).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Linked Customer Orders */}
              <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs space-y-3">
                <h4 className="text-sm font-semibold text-[#2C2420] flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#7A3E36]" />
                  Customer Orders for {selected.productCode} ({selected.orders.length})
                </h4>
                {selected.orders.length === 0 ? (
                  <p className="text-xs text-[#7D746D]">No customer orders include {selected.productCode} yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FAF8F6] text-[#5C534E]">
                        <tr>
                          <th className="py-2 px-3 rounded-l-lg">Order ID</th>
                          <th className="py-2 px-3">Customer</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3 text-right">Qty</th>
                          <th className="py-2 px-3">Payment</th>
                          <th className="py-2 px-3">Delivery</th>
                          <th className="py-2 px-3">Return</th>
                          <th className="py-2 px-3 text-right rounded-r-lg">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE7E0]">
                        {selected.orders.map((ord) => (
                          <tr key={ord.orderId}>
                            <td className="py-2.5 px-3 font-mono font-semibold text-[#2C2420]">{ord.orderId}</td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium">{ord.customerName}</div>
                              <div className="text-[11px] text-[#6B645E]">{ord.customerPhone}</div>
                            </td>
                            <td className="py-2.5 px-3">{ord.orderDate.slice(0, 10)}</td>
                            <td className="py-2.5 px-3 text-right font-semibold tabular-nums">{ord.quantity}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                  ord.paymentStatus === 'paid'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : ord.paymentStatus === 'failed'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {ord.paymentStatus}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">{ord.deliveryStatus}</td>
                            <td className="py-2.5 px-3 capitalize text-[11px]">{ord.returnStatus}</td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => onViewOrder(ord.orderId)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#7A3E36] hover:underline"
                              >
                                View <ExternalLink className="w-3 h-3" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {showScanner && (
        <CameraScannerModal
          onClose={() => setShowScanner(false)}
          onScan={(code) => {
            setShowScanner(false);
            setQuery(code);
          }}
        />
      )}

      {barcodeTarget && (
        <BarcodeModal
          sku={barcodeTarget.productCode}
          barcodeValue={barcodeTarget.barcodeValue}
          productName={barcodeTarget.product.name}
          price={barcodeTarget.product.price}
          category={barcodeTarget.product.category}
          onClose={() => setBarcodeTarget(null)}
        />
      )}
    </div>
  );
};
