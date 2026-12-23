import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  FileText,
  RefreshCw,
  SlidersHorizontal,
  ArrowUpDown,
  Info,
  X,
  Download,
} from 'lucide-react';
import { ProfitSettings } from '../../types';

type ReportKey =
  | 'supplierWisePurchase'
  | 'productWisePurchase'
  | 'purchaseCostReport'
  | 'salesReport'
  | 'productProfitReport'
  | 'stockValuation'
  | 'monthlyPurchaseSummary'
  | 'monthlySalesSummary';

const REPORT_TABS: Array<{ key: ReportKey; label: string; desc: string }> = [
  { key: 'productProfitReport', label: 'Product Profit', desc: 'Selling vs Landed Cost, Margin % & Net Profit' },
  { key: 'supplierWisePurchase', label: 'Supplier Purchase', desc: 'Spend & batches per Surat/Gujarat supplier' },
  { key: 'productWisePurchase', label: 'Product Purchase', desc: 'SKU sourcing summary & avg landed costs' },
  { key: 'purchaseCostReport', label: 'Purchase Cost Ledger', desc: 'Every batch with extra & landed cost' },
  { key: 'salesReport', label: 'Sales Report', desc: 'Active customer orders, SKUs & GST' },
  { key: 'stockValuation', label: 'Stock Valuation', desc: 'Inventory at cost vs retail price' },
  { key: 'monthlyPurchaseSummary', label: 'Monthly Purchases', desc: 'Monthly procurement totals' },
  { key: 'monthlySalesSummary', label: 'Monthly Sales', desc: 'Monthly sales & collections' },
];

const DEFAULT_PROFIT_FORM: ProfitSettings = {
  paymentFeePercent: 0,
  gstOnFeePercent: 0,
  shippingCostPerOrder: 0,
  packagingCostPerOrder: 0,
  returnAllowancePercent: 0,
  claimPurchaseGstInputCredit: false,
  purchaseGstRatePercent: 0,
};

const PROFIT_COLUMNS: Array<{
  key: string;
  label: string;
  tooltip?: string;
  align?: 'left' | 'right';
}> = [
  { key: 'productCode', label: 'Product Code' },
  { key: 'productName', label: 'Product Name' },
  { key: 'category', label: 'Category' },
  { key: 'sellingPrice', label: 'Selling Price', align: 'right' },
  { key: 'avgCostPerUnit', label: 'Avg Cost Per Unit', align: 'right' },
  { key: 'profitPerUnit', label: 'Profit Per Unit', align: 'right' },
  { key: 'marginPercent', label: 'Margin Percent', align: 'right' },
  {
    key: 'netProfitPerUnit',
    label: 'Net Profit Per Unit (Est.)',
    tooltip:
      'Estimate (1 pc/order): Taxable Value − Cost Basis − Payment Gateway Fee (incl. GST) − Shipping − Packaging − Return Allowance',
    align: 'right',
  },
  {
    key: 'netMarginPercent',
    label: 'Net Margin % (Est.)',
    tooltip: 'Estimate: (Net Profit Per Unit ÷ Selling Price excl. GST) × 100',
    align: 'right',
  },
  {
    key: 'netProfitSold',
    label: 'Net Profit (Sold)',
    tooltip: 'Actual total net profit across paid orders using real paid amounts, discounts & frozen order costs',
    align: 'right',
  },
  { key: 'unitsSold', label: 'Units Sold', align: 'right' },
  { key: 'salesRevenue', label: 'Sales Revenue', align: 'right' },
  { key: 'totalCostOfSold', label: 'Total Cost Of Sold', align: 'right' },
  { key: 'realizedProfit', label: 'Realized Profit', align: 'right' },
];

interface ReportsTabProps {
  adminToken: string;
  refreshTrigger?: number;
}

function fmtSignedRupees(val: number): string {
  const rounded = Math.round(val);
  const absStr = Math.abs(rounded).toLocaleString('en-IN');
  return rounded < 0 ? `-₹${absStr}` : `₹${absStr}`;
}

export const ReportsTab: React.FC<ReportsTabProps> = ({ adminToken, refreshTrigger = 0 }) => {
  const [activeReport, setActiveReport] = useState<ReportKey>('productProfitReport');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [bundle, setBundle] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Sorting state
  const [sortCol, setSortCol] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Profit settings modal state
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsForm, setSettingsForm] = useState<ProfitSettings>(DEFAULT_PROFIT_FORM);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string>('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await fetch(`/api/admin/reports?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load reports');
      setBundle(data);
      if (data.profitSettings) {
        setSettingsForm({ ...DEFAULT_PROFIT_FORM, ...data.profitSettings });
      }
    } catch (e: any) {
      setError(e?.message || 'Report fetch failed');
    } finally {
      setLoading(false);
    }
  }, [adminToken, dateFrom, dateTo]);

  useEffect(() => {
    loadReports();
  }, [loadReports, refreshTrigger]);

  const handleSort = (key: string) => {
    if (sortCol === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(key);
      setSortDir('desc');
    }
  };

  const rawRows: Record<string, any>[] = bundle?.[activeReport] || [];

  const sortedRows = useMemo(() => {
    if (!sortCol || !rawRows.length) return rawRows;
    return [...rawRows].sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va).localeCompare(String(vb))
        : String(vb).localeCompare(String(va));
    });
  }, [rawRows, sortCol, sortDir]);

  const buildExportRows = (key: ReportKey, list: Record<string, any>[]) => {
    if (key !== 'productProfitReport') return list;
    return list.map((r) => ({
      'Product Code': r.productCode,
      'Product Name': r.productName,
      Category: r.category,
      'Selling Price': r.sellingPrice,
      'Avg Cost Per Unit': r.avgCostPerUnit,
      'Profit Per Unit': r.profitPerUnit,
      'Margin Percent': r.marginPercent,
      'Net Profit Per Unit': r.netProfitPerUnit ?? '-',
      'Net Margin %': r.netMarginPercent ?? '-',
      'Net Profit (Sold)': r.netProfitSold ?? '-',
      'Units Sold': r.unitsSold,
      'Sales Revenue': r.salesRevenue,
      'Total Cost Of Sold': r.totalCostOfSold,
      'Realized Profit': r.realizedProfit,
    }));
  };

  const exportCsv = () => {
    if (!bundle) return;
    const rowsForSheet = buildExportRows(activeReport, sortedRows);
    const ws = XLSX.utils.json_to_sheet(
      rowsForSheet.length ? rowsForSheet : [{ Message: 'No records found' }]
    );
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Stitchwelllane-${activeReport}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportSingleExcel = () => {
    if (!bundle) return;
    const rowsForSheet = buildExportRows(activeReport, sortedRows);
    const ws = XLSX.utils.json_to_sheet(
      rowsForSheet.length ? rowsForSheet : [{ Message: 'No records found' }]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, activeReport.slice(0, 31));
    XLSX.writeFile(wb, `Stitchwelllane-${activeReport}.xlsx`);
  };

  const exportAllSheetsExcel = () => {
    if (!bundle) return;
    const wb = XLSX.utils.book_new();
    const summaryRows = Object.entries(bundle.summary || {}).map(([Metric, Value]) => ({ Metric, Value }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
    for (const tab of REPORT_TABS) {
      const rowsForSheet = buildExportRows(tab.key, bundle[tab.key] || []);
      const ws = XLSX.utils.json_to_sheet(rowsForSheet.length ? rowsForSheet : [{ Message: 'No data' }]);
      XLSX.utils.book_append_sheet(wb, ws, tab.label.slice(0, 31));
    }
    XLSX.writeFile(wb, `Stitchwelllane-All-Reports-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const exportPdf = async () => {
    setDownloadingPdf(true);
    try {
      const params = new URLSearchParams({ type: activeReport });
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await fetch(`/api/admin/reports/export/pdf?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Failed to generate PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Stitchwelllane-${activeReport}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'PDF export failed');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const saveProfitSettings = async (nextValues: ProfitSettings) => {
    setSavingSettings(true);
    setSettingsMessage('');
    setError('');
    try {
      const res = await fetch('/api/admin/profit-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(nextValues),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save profit settings');
      setSettingsForm({ ...DEFAULT_PROFIT_FORM, ...data });
      setShowSettingsModal(false);
      setSettingsMessage('Profit settings saved.');
      setTimeout(() => setSettingsMessage(''), 3000);
      await loadReports();
    } catch (e: any) {
      setError(e?.message || 'Failed to save profit settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const genericColumns = sortedRows.length > 0 ? Object.keys(sortedRows[0]) : [];
  const summary = bundle?.summary;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-lg font-serif font-semibold text-[#2C2420]">
              Purchase, Sales, Stock Valuation & Profit Reports
            </h2>
            <p className="text-xs text-[#6B645E]">
              8 business intelligence reports ready to export to CSV, Excel (.xlsx) or formatted PDF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#D6C9C0] text-xs"
            />
            <span className="text-xs text-[#6B645E]">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#D6C9C0] text-xs"
            />
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2C2420] bg-[#FAF8F6] text-xs font-semibold text-[#2C2420] hover:bg-[#EFE7E0]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Profit settings
            </button>
            <button
              type="button"
              onClick={loadReports}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D6C9C0] text-xs font-medium hover:bg-[#FAF8F6]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="p-3 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
              <p className="text-[11px] text-[#6B645E]">Purchase Spend</p>
              <p className="text-sm font-bold text-[#2C2420] tabular-nums">
                ₹{Number(summary.totalPurchaseSpend || 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
              <p className="text-[11px] text-[#6B645E]">Total Sales</p>
              <p className="text-sm font-bold text-[#2C2420] tabular-nums">
                ₹{Number(summary.totalSalesRevenue || 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#EEF3EF] border border-[#D8E5DA]">
              <p className="text-[11px] text-[#3D4E41]">Realized Profit</p>
              <p className="text-sm font-bold text-[#253B2B] tabular-nums">
                ₹{Number(summary.estimatedProfit || 0).toLocaleString('en-IN')}
              </p>
              {summary.totalNetProfitSold !== null && summary.totalNetProfitSold !== undefined && (
                <p className="text-[10px] text-[#3D4E41] mt-0.5 tabular-nums">
                  Net (Sold): {fmtSignedRupees(summary.totalNetProfitSold)}
                </p>
              )}
            </div>
            <div className="p-3 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
              <p className="text-[11px] text-[#6B645E]">Stock Cost Value</p>
              <p className="text-sm font-bold text-[#2C2420] tabular-nums">
                ₹{Number(summary.totalStockValuationCost || 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0]">
              <p className="text-[11px] text-[#6B645E]">Stock Retail Value</p>
              <p className="text-sm font-bold text-[#2C2420] tabular-nums">
                ₹{Number(summary.totalStockValuationRetail || 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
              <p className="text-[11px] text-amber-800">Low / Out Stock</p>
              <p className="text-sm font-bold text-amber-900 tabular-nums">
                {summary.lowStockCount} Low · {summary.outOfStockCount} Out
              </p>
            </div>
          </div>
        )}

        {/* 8 Report Selector Pills */}
        <div className="flex flex-wrap gap-2">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveReport(tab.key);
                setSortCol('');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                activeReport === tab.key
                  ? 'bg-[#2C2420] text-white'
                  : 'bg-[#FAF8F6] text-[#5C534E] border border-[#E6DED8] hover:bg-[#EFE7E0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Export Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE7E0]">
          <p className="text-xs text-[#6B645E]">
            {REPORT_TABS.find((t) => t.key === activeReport)?.desc} ({sortedRows.length} rows)
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportCsv}
              disabled={!bundle}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D6C9C0] text-[#2C2420] text-xs font-medium hover:bg-[#FAF8F6] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={exportSingleExcel}
              disabled={!bundle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-700 text-emerald-800 text-xs font-medium hover:bg-emerald-50 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export Sheet (.xlsx)
            </button>
            <button
              type="button"
              onClick={exportAllSheetsExcel}
              disabled={!bundle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Full 8-Sheet Workbook
            </button>
            <button
              type="button"
              onClick={exportPdf}
              disabled={!bundle || downloadingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#7A3E36] text-white text-xs font-medium hover:bg-[#64322B] disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" /> {downloadingPdf ? 'Generating PDF...' : 'Export PDF'}
            </button>
          </div>
        </div>
      </div>

      {settingsMessage && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {settingsMessage}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}

      {/* Unset Profit Settings Notice Banner on Product Profit tab */}
      {activeReport === 'productProfitReport' && bundle && !bundle.profitSettingsConfigured && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Net figures exclude payment fees, shipping and packaging until you fill in Profit settings.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="px-3 py-1 rounded-lg bg-amber-900 text-white text-[11px] font-semibold hover:bg-amber-950"
          >
            Open Profit settings
          </button>
        </div>
      )}

      {/* Report Table */}
      <div className="bg-white rounded-2xl border border-[#E6DED8] p-4 shadow-xs overflow-x-auto">
        {sortedRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#7D746D]">
            {loading ? 'Loading report data...' : 'No rows available for this report & date filter yet.'}
          </div>
        ) : activeReport === 'productProfitReport' ? (
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#FAF8F6] text-[#5C534E]">
              <tr>
                {PROFIT_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    title={col.tooltip}
                    className={`py-2.5 px-3 font-semibold ${col.align === 'right' ? 'text-right' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className={`inline-flex items-center gap-1 hover:text-[#2C2420] cursor-pointer ${
                        col.align === 'right' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{col.label}</span>
                      <ArrowUpDown
                        className={`w-3 h-3 ${
                          sortCol === col.key ? 'text-[#7A3E36]' : 'text-[#B5ACA4]'
                        }`}
                      />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7E0]">
              {sortedRows.map((row, i) => {
                const noCost = !row.hasCost;
                const netProfit: number | null = noCost ? null : row.netProfitPerUnit;
                const netMargin: number | null = noCost ? null : row.netMarginPercent;
                const netSold: number | null = row.netProfitSold ?? null;
                const isLoss = netProfit !== null && netProfit < 0;
                const isLowMargin = netMargin !== null && netMargin >= 0 && netMargin < 10;

                return (
                  <tr key={row.productCode || i} className="hover:bg-[#FAF8F6]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#7A3E36]">{row.productCode}</td>
                    <td className="py-2.5 px-3 font-medium text-[#2C2420]">{row.productName}</td>
                    <td className="py-2.5 px-3 capitalize text-[#5C534E]">{row.category}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      ₹{Number(row.sellingPrice || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      ₹{Number(row.avgCostPerUnit || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      ₹{Number(row.profitPerUnit || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{row.marginPercent}%</td>

                    {/* New Column 1: Net Profit Per Unit */}
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {netProfit === null ? (
                        <span className="text-[#8C827B]">-</span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${
                            isLoss ? 'text-red-700' : 'text-[#253B2B]'
                          }`}
                        >
                          <span>{fmtSignedRupees(netProfit)}</span>
                          {isLoss && (
                            <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                              Loss
                            </span>
                          )}
                        </span>
                      )}
                    </td>

                    {/* New Column 2: Net Margin % */}
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {netMargin === null ? (
                        <span className="text-[#8C827B]">-</span>
                      ) : (
                        <span
                          className={
                            netMargin < 0
                              ? 'text-red-700 font-bold'
                              : isLowMargin
                              ? 'bg-amber-100 text-amber-900 font-semibold px-1.5 py-0.5 rounded'
                              : 'text-[#253B2B] font-semibold'
                          }
                        >
                          {netMargin.toFixed(1)}%
                        </span>
                      )}
                    </td>

                    {/* Optional Column: Net Profit (Sold) from actual paid orders */}
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {netSold === null ? (
                        <span className="text-[#8C827B]">-</span>
                      ) : (
                        <span className={netSold < 0 ? 'text-red-700 font-semibold' : 'font-semibold text-[#2C2420]'}>
                          {fmtSignedRupees(netSold)}
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right tabular-nums">{row.unitsSold}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      ₹{Number(row.salesRevenue || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      ₹{Number(row.totalCostOfSold || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                      ₹{Number(row.realizedProfit || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-[#FAF8F6] text-[#5C534E]">
              <tr>
                {genericColumns.map((col) => (
                  <th key={col} className="py-2.5 px-3 font-semibold capitalize">
                    <button
                      type="button"
                      onClick={() => handleSort(col)}
                      className="inline-flex items-center gap-1 hover:text-[#2C2420] cursor-pointer"
                    >
                      <span>{col.replace(/([A-Z])/g, ' $1')}</span>
                      <ArrowUpDown
                        className={`w-3 h-3 ${sortCol === col ? 'text-[#7A3E36]' : 'text-[#B5ACA4]'}`}
                      />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7E0]">
              {sortedRows.map((row, i) => (
                <tr key={i} className="hover:bg-[#FAF8F6]">
                  {genericColumns.map((col) => {
                    const val = row[col];
                    const isMoney =
                      typeof val === 'number' &&
                      /(Price|Cost|Spend|Revenue|Profit|Subtotal|Discount|Taxes|Total|Valuation|Amount|Paid|Collected|Cogs)/i.test(
                        col
                      );
                    return (
                      <td key={col} className="py-2.5 px-3 tabular-nums">
                        {isMoney ? `₹${val.toLocaleString('en-IN')}` : String(val ?? '-')}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Profit Settings Modal (Admin Only) */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveProfitSettings(settingsForm);
            }}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E6DED8] overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#FAF8F6] border-b border-[#E6DED8] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#2C2420]">Profit settings</h3>
                <p className="text-[11px] text-[#6B645E]">
                  Admin-only costs used to calculate Net Profit & Net Margin % (defaults to 0).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-1.5 rounded-full hover:bg-[#EFE7E0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block font-medium text-[#5C534E] mb-1">
                  Payment fee % (blended avg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={settingsForm.paymentFeePercent}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, paymentFeePercent: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">GST on payment fee %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={settingsForm.gstOnFeePercent}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, gstOnFeePercent: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">
                  Shipping cost per order (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={settingsForm.shippingCostPerOrder}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, shippingCostPerOrder: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#5C534E] mb-1">
                  Packaging cost per order (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={settingsForm.packagingCostPerOrder}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, packagingCostPerOrder: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-[#5C534E] mb-1">Return allowance %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={settingsForm.returnAllowancePercent}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      returnAllowancePercent: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0]"
                />
              </div>

              <div className="sm:col-span-2 p-3 rounded-xl bg-[#FAF8F6] border border-[#EFE7E0] space-y-2.5">
                <label className="flex items-center gap-2 font-medium text-[#2C2420] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.claimPurchaseGstInputCredit}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        claimPurchaseGstInputCredit: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#7A3E36]"
                  />
                  Purchase GST is claimed as input credit
                </label>
                {settingsForm.claimPurchaseGstInputCredit && (
                  <div>
                    <label className="block text-[11px] text-[#5C534E] mb-1">
                      Purchase GST rate %
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={settingsForm.purchaseGstRatePercent}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          purchaseGstRatePercent: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-[#D6C9C0] bg-white"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAF8F6] border-t border-[#E6DED8] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSettingsForm(DEFAULT_PROFIT_FORM)}
                className="text-xs font-medium text-[#7A3E36] hover:underline"
              >
                Reset to 0
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2 rounded-lg border border-[#D6C9C0] text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2 rounded-lg bg-[#2C2420] text-white text-xs font-medium hover:bg-[#40342E] disabled:opacity-50"
                >
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
