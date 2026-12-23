import React, { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, RefreshCw, RotateCcw, AlertTriangle } from 'lucide-react';
import { CATEGORIES, getCategoryLabel } from '../../data/categories';
import type { Product, RecategoriseLogEntry, RecategoriseProposal } from '../../types';

interface Props {
  adminToken: string;
  onApplied: (message: string) => Promise<void> | void;
}

const ORDERED_CATEGORIES = [...CATEGORIES].sort((a, b) => a.sortOrder - b.sortOrder);

export const RecategoriseTab: React.FC<Props> = ({ adminToken, onApplied }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [proposals, setProposals] = useState<RecategoriseProposal[]>([]);
  const [beforeCounts, setBeforeCounts] = useState<Record<string, number>>({});
  const [lastUndo, setLastUndo] = useState<RecategoriseLogEntry | null>(null);

  // Per-row chosen final category: '' means "Keep current"
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  // Table Filters
  const [filterCurrentCat, setFilterCurrentCat] = useState('all');
  const [filterSuggestedCat, setFilterSuggestedCat] = useState('all');
  const [filterConfidence, setFilterConfidence] = useState<'all' | 'high' | 'medium' | 'low' | 'needs_decision'>('all');
  const [filterGender, setFilterGender] = useState('all');
  const [changedOnly, setChangedOnly] = useState(false);

  // Apply Confirmation Dialog + Working States
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [applying, setApplying] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const loadPreview = async () => {
    if (!adminToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/recategorise/preview', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load re-categorisation preview');

      const rows: RecategoriseProposal[] = Array.isArray(data.proposals) ? data.proposals : [];
      setProposals(rows);
      setBeforeCounts(data.beforeCounts || {});
      setLastUndo(data.lastApplicableUndo || null);

      const initialChoices: Record<string, string> = {};
      const initialSelected: Record<string, boolean> = {};
      for (const r of rows) {
        if ((r.confidence === 'high' || r.confidence === 'medium') && r.suggestedCategory && r.eligible) {
          initialChoices[r.productId] = r.suggestedCategory;
          initialSelected[r.productId] = r.confidence === 'high';
        } else {
          initialChoices[r.productId] = '';
          initialSelected[r.productId] = false;
        }
      }
      setChoices(initialChoices);
      setSelectedIds(initialSelected);
    } catch (err: any) {
      setError(err?.message || 'Could not load preview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreview();
  }, [adminToken]);

  const effectiveChanges = useMemo(() => {
    return proposals
      .filter((r) => r.eligible && selectedIds[r.productId])
      .map((r) => {
        const target = choices[r.productId] || '';
        return target && target !== r.currentCategory
          ? { proposal: r, targetCategory: target as Product['category'] }
          : null;
      })
      .filter(Boolean) as { proposal: RecategoriseProposal; targetCategory: Product['category'] }[];
  }, [proposals, selectedIds, choices]);

  const afterCounts = useMemo(() => {
    const counts: Record<string, number> = { ...beforeCounts };
    for (const c of CATEGORIES) {
      if (counts[c.key] === undefined) counts[c.key] = 0;
    }
    const changeMap = new Map(effectiveChanges.map((x) => [x.proposal.productId, x.targetCategory]));
    for (const r of proposals) {
      const next = changeMap.get(r.productId);
      if (next && next !== r.currentCategory) {
        counts[r.currentCategory] = Math.max(0, (counts[r.currentCategory] || 0) - 1);
        counts[next] = (counts[next] || 0) + 1;
      }
    }
    return counts;
  }, [beforeCounts, proposals, effectiveChanges]);

  const transitionSummary = useMemo(() => {
    const map = new Map<string, { from: string; to: string; count: number }>();
    for (const ch of effectiveChanges) {
      const k = `${ch.proposal.currentCategory}->${ch.targetCategory}`;
      const existing = map.get(k);
      if (existing) existing.count++;
      else map.set(k, { from: ch.proposal.currentCategory, to: ch.targetCategory, count: 1 });
    }
    return Array.from(map.values());
  }, [effectiveChanges]);

  const filteredRows = useMemo(() => {
    return proposals.filter((r) => {
      if (filterCurrentCat !== 'all' && r.currentCategory !== filterCurrentCat) return false;
      if (filterSuggestedCat !== 'all') {
        if (filterSuggestedCat === 'keep') {
          if (r.suggestedCategory !== null) return false;
        } else if (r.suggestedCategory !== filterSuggestedCat) {
          return false;
        }
      }
      if (filterConfidence === 'needs_decision') {
        if (!r.needsDecision) return false;
      } else if (filterConfidence !== 'all' && r.confidence !== filterConfidence) {
        return false;
      }
      if (filterGender !== 'all' && r.gender !== filterGender) return false;
      if (changedOnly) {
        const chosen = choices[r.productId] || '';
        if (!chosen || chosen === r.currentCategory) return false;
      }
      return true;
    });
  }, [proposals, filterCurrentCat, filterSuggestedCat, filterConfidence, filterGender, changedOnly, choices]);

  const handleSelectAllHighConfidence = () => {
    const nextSel: Record<string, boolean> = { ...selectedIds };
    const nextChoices: Record<string, string> = { ...choices };
    for (const r of proposals) {
      if (r.eligible && r.confidence === 'high' && r.suggestedCategory && r.suggestedCategory !== r.currentCategory) {
        nextChoices[r.productId] = r.suggestedCategory;
        nextSel[r.productId] = true;
      }
    }
    setChoices(nextChoices);
    setSelectedIds(nextSel);
  };

  const handleChoiceChange = (productId: string, nextCategory: string) => {
    setChoices((prev) => ({ ...prev, [productId]: nextCategory }));
    const row = proposals.find((p) => p.productId === productId);
    const isEffective = Boolean(row?.eligible && nextCategory && nextCategory !== row.currentCategory);
    setSelectedIds((prev) => ({ ...prev, [productId]: isEffective }));
  };

  const handleApplyConfirmed = async () => {
    if (effectiveChanges.length === 0) return;
    setApplying(true);
    setError('');
    try {
      const res = await fetch('/api/admin/recategorise/apply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          changes: effectiveChanges.map((ch) => ({
            productId: ch.proposal.productId,
            category: ch.targetCategory,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to apply re-categorisation');
      setShowConfirmModal(false);
      await loadPreview();
      await onApplied(`Re-categorised ${data.appliedCount} product(s). Backup saved for undo.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to apply re-categorisation');
    } finally {
      setApplying(false);
    }
  };

  const handleUndo = async () => {
    if (!lastUndo) return;
    if (!confirm(`Restore previous categories & genders for all ${lastUndo.changes.length} product(s) from ${new Date(lastUndo.appliedAt).toLocaleString()}?`)) {
      return;
    }
    setUndoing(true);
    setError('');
    try {
      const res = await fetch('/api/admin/recategorise/undo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to undo last re-categorisation');
      await loadPreview();
      await onApplied(`Restored previous categories for ${data.restoredCount} product(s).`);
    } catch (err: any) {
      setError(err?.message || 'Failed to undo last re-categorisation');
    } finally {
      setUndoing(false);
    }
  };

  const summaryKeys = ['saree', 'choli', 'lehenga', 'western', 'ethnic', 'festive-kurtas', 'dresses', 'womens', 'mens', 'shirts', 'trousers', 'tshirts', 'jackets', 'accessories'].filter(
    (k) => (beforeCounts[k] || 0) > 0 || (afterCounts[k] || 0) > 0 || k === 'saree' || k === 'choli' || k === 'western'
  );

  const needsDecisionCount = proposals.filter((p) => p.needsDecision).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E8E2D6]">
        <div>
          <h2 className="text-2xl font-editorial font-bold text-[#181818]">Re-categorise Products</h2>
          <p className="text-xs text-[#666056] mt-0.5">
            Review automatic Women&apos;s category suggestions (Saree, Choli, Western Wear) before applying. Men&apos;s garments, prices, stock, SKUs, and orders never change.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadPreview}
            disabled={loading}
            className="px-3 py-2 bg-white border border-[#D5CBB9] rounded-lg text-xs font-semibold text-[#524E47] hover:bg-[#FAF8F5] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={!lastUndo || undoing}
            className="px-3.5 py-2 bg-white border border-amber-300 text-amber-900 rounded-lg text-xs font-semibold hover:bg-amber-50 disabled:opacity-40 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{undoing ? 'Undoing...' : `Undo last re-categorisation${lastUndo ? ` (${lastUndo.changes.length})` : ''}`}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Cards: BEFORE vs AFTER pending changes */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {summaryKeys.map((key) => {
          const before = beforeCounts[key] || 0;
          const after = afterCounts[key] || 0;
          const delta = after - before;
          return (
            <div key={key} className="bg-white p-3.5 rounded-xl border border-[#E8E2D6] shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#736E66] truncate">
                {getCategoryLabel(key)}
              </p>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <div>
                  <span className="text-[10px] text-[#888073] block">Before</span>
                  <span className="text-lg font-bold text-[#181818] tabular-nums">{before}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-[#888073] block">After</span>
                  <span className={`text-lg font-bold tabular-nums ${delta !== 0 ? 'text-[#3D4E41]' : 'text-[#524E47]'}`}>
                    {after}
                  </span>
                </div>
              </div>
              {delta !== 0 && (
                <p className={`text-[10px] font-semibold mt-1 ${delta > 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {delta > 0 ? `+${delta}` : delta} pending
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Filters & Bulk Action Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-[#E8E2D6] shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            aria-label="Filter by current category"
            value={filterCurrentCat}
            onChange={(e) => setFilterCurrentCat(e.target.value)}
            className="px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] font-medium"
          >
            <option value="all">Current: All Categories</option>
            {ORDERED_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>

          <select
            aria-label="Filter by suggested category"
            value={filterSuggestedCat}
            onChange={(e) => setFilterSuggestedCat(e.target.value)}
            className="px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] font-medium"
          >
            <option value="all">Suggested: All</option>
            <option value="keep">Keep Current (No Move)</option>
            {ORDERED_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>

          <select
            aria-label="Filter by confidence"
            value={filterConfidence}
            onChange={(e) => setFilterConfidence(e.target.value as any)}
            className="px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] font-medium"
          >
            <option value="all">Confidence: All</option>
            <option value="high">High Confidence</option>
            <option value="medium">Medium Confidence</option>
            <option value="low">Low Confidence</option>
            <option value="needs_decision">Needs My Decision ({needsDecisionCount})</option>
          </select>

          <select
            aria-label="Filter by gender"
            value={filterGender}
            onChange={(e) => setFilterGender(e.target.value)}
            className="px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] font-medium"
          >
            <option value="all">Gender: All</option>
            <option value="women">Women</option>
            <option value="unisex">Unisex</option>
            <option value="men">Men (Excluded)</option>
          </select>

          <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#D5CBB9] rounded-lg bg-[#FAF8F5] cursor-pointer font-medium text-[#524E47]">
            <input
              type="checkbox"
              checked={changedOnly}
              onChange={(e) => setChangedOnly(e.target.checked)}
              className="accent-[#3D4E41]"
            />
            <span>Changed only</span>
          </label>

          <button
            type="button"
            onClick={() => setFilterConfidence(filterConfidence === 'needs_decision' ? 'all' : 'needs_decision')}
            className={`px-3 py-2 rounded-lg font-semibold border transition-colors ${
              filterConfidence === 'needs_decision'
                ? 'bg-amber-900 text-white border-amber-900'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
            }`}
          >
            Needs my decision ({needsDecisionCount})
          </button>
        </div>

        <div className="pt-3 border-t border-[#F0ECE1] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSelectAllHighConfidence}
              className="px-3.5 py-2 bg-[#FAF8F5] border border-[#3D4E41] text-[#3D4E41] rounded-lg font-semibold hover:bg-[#3D4E41] hover:text-white transition-colors"
            >
              Select all High-confidence
            </button>
            <span className="text-[#666056]">
              <strong>{effectiveChanges.length}</strong> pending change{effectiveChanges.length === 1 ? '' : 's'} selected
            </span>
          </div>

          <button
            type="button"
            disabled={effectiveChanges.length === 0 || applying}
            onClick={() => setShowConfirmModal(true)}
            className="px-4 py-2 bg-[#181818] text-white rounded-lg font-semibold hover:bg-[#2C2C2C] disabled:opacity-40 flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply selected changes ({effectiveChanges.length})</span>
          </button>
        </div>
      </div>

      {/* Product Classification Table */}
      <div className="bg-white rounded-xl border border-[#E8E2D6] shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[#666056]">
            <Loader2 className="w-6 h-6 animate-spin text-[#3D4E41]" />
            <span>Analyzing products against category rules...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF8F5] text-[#524E47] uppercase tracking-wider border-b border-[#E8E2D6]">
                <tr>
                  <th className="py-3 px-3 w-8">Select</th>
                  <th className="py-3 px-3">Product</th>
                  <th className="py-3 px-3">Gender</th>
                  <th className="py-3 px-3">Current</th>
                  <th className="py-3 px-3">Suggested</th>
                  <th className="py-3 px-3">Confidence</th>
                  <th className="py-3 px-3">Matched Rule / Reason</th>
                  <th className="py-3 px-3">Final Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DF]">
                {filteredRows.map((r) => {
                  const chosen = choices[r.productId] || '';
                  const isChanged = Boolean(chosen && chosen !== r.currentCategory && r.eligible);
                  return (
                    <tr key={r.productId} className={`hover:bg-[#FAF8F5] ${!r.eligible ? 'opacity-65' : ''}`}>
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          disabled={!r.eligible || !chosen || chosen === r.currentCategory}
                          checked={Boolean(selectedIds[r.productId] && isChanged)}
                          onChange={(e) =>
                            setSelectedIds((prev) => ({ ...prev, [r.productId]: e.target.checked }))
                          }
                          aria-label={`Select ${r.name}`}
                          className="accent-[#3D4E41]"
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[230px]">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={r.image}
                            alt=""
                            className="w-9 h-11 object-cover rounded border border-[#E0D8CB] bg-[#FAF8F5] shrink-0"
                          />
                          <div>
                            <p className="font-semibold text-[#181818] line-clamp-2">{r.name}</p>
                            <span className="text-[10px] font-mono text-[#888073]">{r.sku}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 capitalize text-[#524E47]">{r.gender}</td>
                      <td className="py-3 px-3 text-[#524E47]">{getCategoryLabel(r.currentCategory)}</td>
                      <td className="py-3 px-3">
                        {r.suggestedCategory ? (
                          <span className="font-semibold text-[#3D4E41]">{getCategoryLabel(r.suggestedCategory)}</span>
                        ) : (
                          <span className="text-[#888073]">Keep current</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            r.confidence === 'high'
                              ? 'bg-emerald-100 text-emerald-800'
                              : r.confidence === 'medium'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {r.confidence}
                        </span>
                      </td>
                      <td className="py-3 px-3 max-w-[260px] text-[#524E47]">
                        <p className="font-medium text-[#181818]">{r.matchedRule}</p>
                        {r.reason && <p className="text-[11px] text-[#736E66] mt-0.5">{r.reason}</p>}
                      </td>
                      <td className="py-3 px-3">
                        <select
                          disabled={!r.eligible}
                          value={chosen}
                          onChange={(e) => handleChoiceChange(r.productId, e.target.value)}
                          aria-label={`Final category for ${r.name}`}
                          className="px-2.5 py-1.5 border border-[#D5CBB9] rounded-lg bg-white text-xs font-medium disabled:bg-[#F3EFE8]"
                        >
                          <option value="">Keep current ({getCategoryLabel(r.currentCategory)})</option>
                          {ORDERED_CATEGORIES.map((c) => (
                            <option key={c.key} value={c.key}>{c.label}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E8E2D6] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-editorial text-xl font-bold text-[#181818]">
              Confirm Re-categorisation ({effectiveChanges.length} products)
            </h3>
            <p className="text-xs text-[#666056]">
              Only product category (and gender to Women when moving into Saree, Choli, or Western Wear) will be updated. A complete backup will be saved so you can undo at any time.
            </p>
            <div className="bg-[#FAF8F5] border border-[#E8E2D6] rounded-lg p-3 space-y-1.5 text-xs">
              {transitionSummary.map((t) => (
                <div key={`${t.from}->${t.to}`} className="flex items-center justify-between">
                  <span>
                    <strong>{getCategoryLabel(t.from)}</strong> → <strong className="text-[#3D4E41]">{getCategoryLabel(t.to)}</strong>
                  </span>
                  <span className="font-mono font-bold text-[#181818]">{t.count} item{t.count === 1 ? '' : 's'}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={applying}
                className="px-4 py-2 border border-[#D5CBB9] rounded-lg text-xs font-semibold text-[#524E47] hover:bg-[#FAF8F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyConfirmed}
                disabled={applying}
                className="px-4 py-2 bg-[#181818] text-white rounded-lg text-xs font-semibold hover:bg-[#2C2C2C] flex items-center gap-1.5 disabled:opacity-50"
              >
                {applying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{applying ? 'Applying...' : 'Confirm & Apply'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
