import { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  computeEffectiveHalalStatus,
  formatDisplayDate,
  getHalalBadgeMeta,
  HALAL_STATUS_OPTIONS,
  type HalalStatus,
} from '../lib/halalUtils';
import {
  bulkImportSuppliersAndMaterials,
  createRawMaterial,
  createSupplier,
  deleteAllRawMaterials,
  deleteRawMaterial,
  listRawMaterials,
  listSuppliers,
  updateRawMaterial,
  type RawMaterialInput,
  type RawMaterialRecord,
  type SupplierRecord,
} from '../lib/purchaseApi';
import type { ParsedSupplierSheet } from '../lib/supplierImport';
import SupplierImportDropzone from '../components/SupplierImportDropzone';

interface MaterialFormState {
  supplier_id: string;
  new_supplier_name: string;
  material_code: string;
  material_name: string;
  halal_cert_body: string;
  halal_expiry_date: string;
  is_na_expiry: boolean;
  halal_status: HalalStatus;
  cert_file_name: string;
  extra_note: string;
  uom: string;
  unit_price: string;
  currency: string;
}

const EMPTY_MATERIAL_FORM: MaterialFormState = {
  supplier_id: '',
  new_supplier_name: '',
  material_code: '',
  material_name: '',
  halal_cert_body: '',
  halal_expiry_date: '',
  is_na_expiry: false,
  halal_status: 'DONE HALAL',
  cert_file_name: '',
  extra_note: '',
  uom: '',
  unit_price: '',
  currency: 'MYR',
};

export default function RawMaterials() {
  const { user, canEdit } = useAuth();
  const editable = canEdit('suppliers_raw_materials');

  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [materials, setMaterials] = useState<RawMaterialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Filters
  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | HalalStatus>('ALL');

  // Insert / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<RawMaterialRecord | null>(null);
  const [form, setForm] = useState<MaterialFormState>(EMPTY_MATERIAL_FORM);
  const [saving, setSaving] = useState(false);

  // Delete modals
  const [deleteTarget, setDeleteTarget] = useState<RawMaterialRecord | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [supList, matList] = await Promise.all([listSuppliers(), listRawMaterials()]);
      setSuppliers(supList);
      setMaterials(matList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load raw materials. Ensure supabase_purchase_schema.sql has been applied.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const supplierMap = useMemo(() => {
    const map = new Map<string, SupplierRecord>();
    for (const s of suppliers) map.set(s.id, s);
    return map;
  }, [suppliers]);

  const statusCounts = useMemo(() => {
    const counts: Record<HalalStatus, number> = {
      'DONE HALAL': 0,
      'GOING TO EXPIRED': 0,
      EXPIRED: 0,
      'NO HALAL CERTIFICATE': 0,
      'PENDING FROM SUPPLIER': 0,
    };
    for (const m of materials) {
      const st = computeEffectiveHalalStatus(m.halal_status, m.halal_expiry_date);
      counts[st] += 1;
    }
    return counts;
  }, [materials]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (supplierFilter !== 'ALL' && m.supplier_id !== supplierFilter) return false;
      const effStatus = computeEffectiveHalalStatus(m.halal_status, m.halal_expiry_date);
      if (statusFilter !== 'ALL' && effStatus !== statusFilter) return false;
      if (!q) return true;

      const supName = supplierMap.get(m.supplier_id)?.name || '';
      return (
        m.material_name.toLowerCase().includes(q) ||
        supName.toLowerCase().includes(q) ||
        (m.material_code || '').toLowerCase().includes(q) ||
        (m.halal_cert_body || '').toLowerCase().includes(q) ||
        (m.cert_file_name || '').toLowerCase().includes(q)
      );
    });
  }, [materials, supplierMap, search, supplierFilter, statusFilter]);

  const openInsertModal = () => {
    setEditingMaterial(null);
    setForm({
      ...EMPTY_MATERIAL_FORM,
      supplier_id: suppliers[0]?.id || '__NEW__',
    });
    setFormOpen(true);
  };

  const openEditModal = (m: RawMaterialRecord) => {
    setEditingMaterial(m);
    const isNa =
      !m.halal_expiry_date &&
      (m.halal_expiry_raw || '').trim().toUpperCase() === 'N/A';
    setForm({
      supplier_id: m.supplier_id,
      new_supplier_name: '',
      material_code: m.material_code || '',
      material_name: m.material_name,
      halal_cert_body: m.halal_cert_body || '',
      halal_expiry_date: m.halal_expiry_date ? m.halal_expiry_date.slice(0, 10) : '',
      is_na_expiry: isNa,
      halal_status: computeEffectiveHalalStatus(m.halal_status, m.halal_expiry_date),
      cert_file_name: m.cert_file_name || '',
      extra_note: m.extra_note || '',
      uom: m.uom || '',
      unit_price: m.unit_price !== null && m.unit_price !== undefined ? String(m.unit_price) : '',
      currency: m.currency || 'MYR',
    });
    setFormOpen(true);
  };

  const handleExpiryDateChange = (nextDate: string) => {
    setForm((prev) => {
      const nextStatus = nextDate
        ? computeEffectiveHalalStatus('DONE HALAL', nextDate)
        : prev.halal_status;
      return {
        ...prev,
        halal_expiry_date: nextDate,
        is_na_expiry: false,
        halal_status: nextStatus,
      };
    });
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.material_name.trim()) return;
    setSaving(true);
    setFeedback(null);

    try {
      let targetSupplierId = form.supplier_id;
      if (targetSupplierId === '__NEW__') {
        const cleanName = form.new_supplier_name.trim();
        if (!cleanName) {
          throw new Error('Please enter a new supplier name.');
        }
        const existing = suppliers.find(
          (s) => s.name.trim().toLowerCase() === cleanName.toLowerCase(),
        );
        if (existing) {
          targetSupplierId = existing.id;
        } else {
          const created = await createSupplier({ name: cleanName, status: 'Active' }, user.id);
          targetSupplierId = created.id;
        }
      }

      if (!targetSupplierId) {
        throw new Error('Please select or create a supplier.');
      }

      const parsedPrice = form.unit_price.trim() ? Number(form.unit_price.trim()) : null;
      const expiryIso = form.is_na_expiry ? null : form.halal_expiry_date || null;
      const expiryRaw = form.is_na_expiry
        ? 'N/A'
        : form.halal_expiry_date || (form.halal_status === 'NO HALAL CERTIFICATE' ? '-' : null);

      const payload: RawMaterialInput = {
        supplier_id: targetSupplierId,
        material_code: form.material_code.trim() || null,
        material_name: form.material_name.trim(),
        halal_cert_body: form.halal_cert_body.trim() || null,
        halal_expiry_date: expiryIso,
        halal_expiry_raw: expiryRaw,
        halal_status: computeEffectiveHalalStatus(form.halal_status, expiryIso),
        cert_file_name: form.cert_file_name.trim() || null,
        extra_note: form.extra_note.trim() || null,
        uom: form.uom.trim() || null,
        unit_price: parsedPrice !== null && Number.isFinite(parsedPrice) ? parsedPrice : null,
        currency: form.currency || 'MYR',
      };

      if (editingMaterial) {
        await updateRawMaterial(editingMaterial.id, payload, user.id);
        setFeedback({ type: 'success', text: `Updated "${payload.material_name}".` });
      } else {
        await createRawMaterial(payload, user.id);
        setFeedback({ type: 'success', text: `Added "${payload.material_name}".` });
      }

      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save raw material.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmImport = async (parsed: ParsedSupplierSheet) => {
    setImporting(true);
    setFeedback(null);
    try {
      const res = await bulkImportSuppliersAndMaterials(parsed.rows, user.id);
      setFeedback({
        type: 'success',
        text: `Imported ${res.suppliersCreated} new supplier(s) and ${res.materialsCreated} raw material & Halal records.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Import failed.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteOne = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteRawMaterial(deleteTarget.id);
      setFeedback({
        type: 'success',
        text: `Deleted raw material "${deleteTarget.material_name}".`,
      });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete raw material.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleClearAll = async () => {
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteAllRawMaterials();
      setFeedback({
        type: 'success',
        text: 'All raw material records have been cleared cleanly.',
      });
      setClearAllOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to clear raw materials.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filteredMaterials.map((m) => {
      const supName = supplierMap.get(m.supplier_id)?.name || '';
      const eff = computeEffectiveHalalStatus(m.halal_status, m.halal_expiry_date);
      return {
        'SUPPLIER NAME': supName,
        'MATERIAL CODE': m.material_code || '',
        'RAW MATERIAL': m.material_name,
        'HALAL CERT': m.halal_cert_body || '',
        EXPIRY: m.halal_expiry_date || m.halal_expiry_raw || '',
        'STATUS HALAL': eff,
        'CERT FILE': m.cert_file_name || '',
        UOM: m.uom || '',
        'UNIT PRICE': m.unit_price ?? '',
        CURRENCY: m.currency || 'MYR',
        NOTES: m.extra_note || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Raw Materials');
    XLSX.writeFile(wb, `Raw_Materials_Halal_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const initialLoading = loading && materials.length === 0;
  const isEmpty = !loading && materials.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 sm:gap-4">
      {/* Page Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#91171d] to-[#be3937] text-[#f5d275] shadow-sm">
            <Package className="size-5" />
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#37150f]">
            Raw Materials
          </h1>
          {!editable && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
              <Eye className="size-3.5" />
              View Only
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!initialLoading && !isEmpty && (
            <>
              <button
                type="button"
                onClick={handleExportExcel}
                className="bubbly-btn inline-flex items-center gap-2 rounded-full border border-[#c79754]/40 bg-white px-4 py-2 text-sm font-bold text-[#37150f] shadow-xs hover:bg-[#faf8f0] cursor-pointer"
              >
                <Download className="size-4" />
                <span>Export</span>
              </button>
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="bubbly-btn inline-flex items-center gap-2 rounded-full border border-[#c79754]/40 bg-white px-4 py-2 text-sm font-bold text-[#37150f] shadow-xs hover:bg-[#faf8f0] cursor-pointer"
              >
                <RefreshCw className={clsx('size-4', loading && 'animate-spin')} />
                <span>Refresh</span>
              </button>
            </>
          )}

          {editable && !initialLoading && !isEmpty && (
            <>
              <button
                type="button"
                onClick={() => setClearAllOpen(true)}
                className="bubbly-btn inline-flex items-center gap-2 rounded-full border border-red-300 bg-red-50 px-4 py-2 text-sm font-bold text-red-800 hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="size-4" />
                <span>Clear All</span>
              </button>
              <button
                type="button"
                onClick={openInsertModal}
                className="bubbly-btn inline-flex items-center gap-2 rounded-full bg-[#91171d] px-5 py-2 text-sm font-extrabold text-[#f5d275] shadow-md shadow-[#91171d]/25 hover:bg-[#be3937] cursor-pointer"
              >
                <Plus className="size-4" />
                <span>Insert Raw Material</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={clsx(
            'flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-bold shadow-sm',
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900',
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="size-4 shrink-0 text-red-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-bold text-red-900">
          <AlertTriangle className="size-4 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* INITIAL LOADING / EMPTY STATE / POPULATED TABLE */}
      {initialLoading ? (
        <div className="flex min-h-[38vh] items-center justify-center">
          <div className="flex items-center gap-2.5 rounded-full border border-[#c79754]/30 bg-[#37150f] px-4 py-2 text-xs font-bold text-[#f5d275] shadow-sm">
            <span className="size-2.5 animate-pulse rounded-full bg-[#f5d275]" />
            <span>Loading…</span>
          </div>
        </div>
      ) : isEmpty ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {editable ? (
            <SupplierImportDropzone
              title="Upload Raw Materials Sheet"
              subtitle="Import CSV / Excel"
              importing={importing}
              onConfirmImport={handleConfirmImport}
              onManualInsert={openInsertModal}
              manualButtonLabel="Insert manually"
            />
          ) : (
            <div className="rounded-3xl border border-[#c79754]/30 bg-white/95 p-10 text-center shadow-sm">
              <Package className="mx-auto mb-2.5 size-9 text-[#c79754]" />
              <h2 className="text-sm font-extrabold text-[#37150f]">No Raw Material Data</h2>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Halal Status Filter Pills (single-line scrollable on mobile) */}
          <div className="flex shrink-0 items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={clsx(
                'bubbly-btn shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-extrabold cursor-pointer',
                statusFilter === 'ALL'
                  ? 'border-[#37150f] bg-[#37150f] text-[#f5d275] shadow-sm'
                  : 'border-[#c79754]/30 bg-white text-[#37150f] hover:bg-[#faf8f0]',
              )}
            >
              All ({materials.length})
            </button>
            {HALAL_STATUS_OPTIONS.map((st) => {
              const meta = getHalalBadgeMeta(st);
              const count = statusCounts[st] || 0;
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter((prev) => (prev === st ? 'ALL' : st))}
                  className={clsx(
                    'bubbly-btn inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold cursor-pointer transition-all',
                    meta.badgeClass,
                    active && 'ring-2 ring-[#37150f]/40 scale-[1.02]',
                  )}
                >
                  <span className={clsx('size-2 rounded-full', meta.dotClass)} />
                  <span>{meta.label}</span>
                  <span className="opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Search & Supplier Dropdown */}
          <div className="flex shrink-0 flex-col gap-2.5 rounded-2xl border border-[#c79754]/25 bg-white/95 p-3 sm:p-3.5 shadow-xs sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#37150f]/45" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search raw material, supplier, cert body, or PDF…"
                className="w-full rounded-xl border border-[#c79754]/30 bg-[#faf8f0] py-2 pl-10 pr-4 text-sm font-medium text-[#37150f] placeholder:text-[#37150f]/45 focus:border-[#91171d] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="flex-1 sm:max-w-xs rounded-xl border border-[#c79754]/30 bg-[#faf8f0] px-3.5 py-2 text-sm font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
              >
                <option value="ALL">All Suppliers ({suppliers.length})</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <span className="text-xs font-extrabold text-[#37150f]/60 whitespace-nowrap">
                {filteredMaterials.length} / {materials.length}
              </span>
            </div>
          </div>

          {/* Raw Materials Table (fills remaining viewport & scrolls internally) */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-[#c79754]/30 bg-white/95 shadow-md shadow-[#37150f]/5">
            <div className="table-scroll min-h-0 flex-1 overflow-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-[#c79754]/25 bg-[#37150f] text-xs font-extrabold uppercase tracking-wider text-[#f5d275]">
                    <th className="px-4 py-4">Supplier</th>
                    <th className="px-4 py-4">Raw Material</th>
                    <th className="px-4 py-4">Halal Cert</th>
                    <th className="px-4 py-4">Expiry</th>
                    <th className="px-4 py-4">Halal Status</th>
                    <th className="px-4 py-4">UOM / Price</th>
                    <th className="px-4 py-4">Cert File</th>
                    {editable && <th className="px-4 py-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c79754]/15">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={editable ? 8 : 7}
                        className="px-4 py-12 text-center font-bold text-[#37150f]/55"
                      >
                        Loading raw materials…
                      </td>
                    </tr>
                  ) : filteredMaterials.length === 0 ? (
                    <tr>
                      <td
                        colSpan={editable ? 8 : 7}
                        className="px-4 py-12 text-center font-bold text-[#37150f]/55"
                      >
                        No raw materials match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map((m) => {
                      const sup = supplierMap.get(m.supplier_id);
                      const effStatus = computeEffectiveHalalStatus(
                        m.halal_status,
                        m.halal_expiry_date,
                      );
                      const badge = getHalalBadgeMeta(effStatus);

                      return (
                        <tr key={m.id} className="transition-colors hover:bg-[#faf8f0]/90">
                          <td className="px-4 py-3.5 text-sm font-extrabold text-[#37150f]">
                            {sup?.name || 'Unknown Supplier'}
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="text-sm font-bold text-[#37150f]">
                              {m.material_name}
                            </div>
                            {m.material_code && (
                              <span className="font-mono text-xs font-semibold text-[#37150f]/60">
                                {m.material_code}
                              </span>
                            )}
                            {m.extra_note && (
                              <p className="mt-0.5 text-xs font-semibold text-[#91171d]/85">
                                {m.extra_note}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-sm text-[#37150f]/85">
                            {m.halal_cert_body || '—'}
                          </td>

                          <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#37150f]/85 whitespace-nowrap">
                            {formatDisplayDate(m.halal_expiry_date, m.halal_expiry_raw)}
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={clsx(
                                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold',
                                badge.badgeClass,
                              )}
                            >
                              <span className={clsx('size-2 rounded-full', badge.dotClass)} />
                              {badge.label}
                            </span>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap text-sm font-semibold text-[#37150f]/85">
                            {m.unit_price !== null && m.unit_price !== undefined ? (
                              <span>
                                {m.currency || 'MYR'} {Number(m.unit_price).toFixed(2)}
                                {m.uom ? ` / ${m.uom}` : ''}
                              </span>
                            ) : m.uom ? (
                              <span>{m.uom}</span>
                            ) : (
                              <span className="text-[#37150f]/35">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-xs text-[#37150f]/75">
                            {m.cert_file_name ? (
                              <span
                                className="inline-flex items-center gap-1.5 font-mono text-xs"
                                title={m.cert_file_name}
                              >
                                <FileText className="size-4 shrink-0 text-[#91171d]" />
                                <span className="max-w-[200px] truncate">{m.cert_file_name}</span>
                              </span>
                            ) : (
                              <span className="text-[#37150f]/35">—</span>
                            )}
                          </td>

                          {editable && (
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(m)}
                                  className="rounded-xl p-2 text-[#37150f]/70 hover:bg-[#c79754]/20 hover:text-[#37150f] cursor-pointer"
                                  title="Edit raw material"
                                >
                                  <Pencil className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(m)}
                                  className="rounded-xl p-2 text-red-700/75 hover:bg-red-100 hover:text-red-800 cursor-pointer"
                                  title="Delete raw material"
                                >
                                  <Trash2 className="size-4" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Insert / Edit Raw Material Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#240d09]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={editingMaterial ? 'Edit Raw Material' : 'Insert Raw Material'}
        >
          <form
            onSubmit={(e) => void handleSaveMaterial(e)}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#c79754]/40 bg-[#faf8f0] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#c79754]/25 bg-[#37150f] px-6 py-4 text-[#f5d275]">
              <h2 className="text-base font-black">
                {editingMaterial ? 'Edit Raw Material & Halal Record' : 'Insert New Raw Material'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-xl p-1.5 text-[#f5d275]/70 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto p-6 sm:grid-cols-2">
              {/* Supplier Selector */}
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Supplier <span className="text-[#91171d]">*</span>
                </label>
                <select
                  value={form.supplier_id}
                  onChange={(e) => setForm((p) => ({ ...p, supplier_id: e.target.value }))}
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="__NEW__">+ Add New Supplier…</option>
                </select>
              </div>

              {form.supplier_id === '__NEW__' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#91171d]">
                    New Supplier Name <span className="text-[#91171d]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.new_supplier_name}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, new_supplier_name: e.target.value }))
                    }
                    placeholder="Enter new supplier company name"
                    className="w-full rounded-xl border border-[#91171d]/40 bg-white px-3.5 py-2 text-xs font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Raw Material Name <span className="text-[#91171d]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.material_name}
                  onChange={(e) => setForm((p) => ({ ...p, material_name: e.target.value }))}
                  placeholder="e.g. SOLVITAR (FOOD PRESERVATIVE)"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Material Code (Optional)
                </label>
                <input
                  type="text"
                  value={form.material_code}
                  onChange={(e) => setForm((p) => ({ ...p, material_code: e.target.value }))}
                  placeholder="e.g. RM-001"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Halal Cert / Manufacturer
                </label>
                <input
                  type="text"
                  value={form.halal_cert_body}
                  onChange={(e) => setForm((p) => ({ ...p, halal_cert_body: e.target.value }))}
                  placeholder="e.g. V. MANE (THAILAND), JAKIM, BPJH"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                    Halal Expiry Date
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] font-bold text-[#37150f]/75 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.is_na_expiry}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          is_na_expiry: e.target.checked,
                          halal_expiry_date: e.target.checked ? '' : p.halal_expiry_date,
                        }))
                      }
                      className="accent-[#91171d]"
                    />
                    <span>N/A (Permanent / BPJH)</span>
                  </label>
                </div>
                <input
                  type="date"
                  disabled={form.is_na_expiry}
                  value={form.halal_expiry_date}
                  onChange={(e) => handleExpiryDateChange(e.target.value)}
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none disabled:bg-stone-100 disabled:text-stone-400"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Halal Status
                </label>
                <select
                  value={form.halal_status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, halal_status: e.target.value as HalalStatus }))
                  }
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                >
                  {HALAL_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {getHalalBadgeMeta(st).label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Unit of Measure (UOM)
                </label>
                <input
                  type="text"
                  value={form.uom}
                  onChange={(e) => setForm((p) => ({ ...p, uom: e.target.value }))}
                  placeholder="e.g. kg, g, L, drum, pcs"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Unit Price ({form.currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.unit_price}
                  onChange={(e) => setForm((p) => ({ ...p, unit_price: e.target.value }))}
                  placeholder="Optional — used later in Planning"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Certificate File Reference (PDF / Image Name)
                </label>
                <input
                  type="text"
                  value={form.cert_file_name}
                  onChange={(e) => setForm((p) => ({ ...p, cert_file_name: e.target.value }))}
                  placeholder="e.g. SOLVITAR- NOURYON (30112026).pdf"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 font-mono text-xs text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Remarks / Extra Note
                </label>
                <input
                  type="text"
                  value={form.extra_note}
                  onChange={(e) => setForm((p) => ({ ...p, extra_note: e.target.value }))}
                  placeholder="Optional notes"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#c79754]/25 bg-white px-6 py-3.5">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-full border border-[#c79754]/40 px-4 py-2 text-xs font-extrabold text-[#37150f] hover:bg-[#faf8f0] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="bubbly-btn rounded-full bg-[#91171d] px-5 py-2 text-xs font-extrabold text-[#f5d275] shadow-md hover:bg-[#be3937] cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving…' : editingMaterial ? 'Save Changes' : 'Add Raw Material'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Single Raw Material Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#240d09]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-red-300 bg-white shadow-2xl">
            <div className="bg-red-700 px-6 py-4 text-white">
              <h3 className="text-base font-black">Delete Raw Material?</h3>
            </div>
            <div className="p-6 text-xs text-[#37150f]">
              <p className="leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <span className="font-black text-red-700">{deleteTarget.material_name}</span>? This
                action removes the record cleanly with no stale references.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-full border border-stone-300 px-4 py-2 text-xs font-extrabold text-stone-700 hover:bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteOne()}
                disabled={deleting}
                className="bubbly-btn rounded-full bg-red-700 px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-red-800 cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear All Raw Materials Modal */}
      {clearAllOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#240d09]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-red-300 bg-white shadow-2xl">
            <div className="bg-red-700 px-6 py-4 text-white">
              <h3 className="text-base font-black">Clear All Raw Materials?</h3>
            </div>
            <div className="p-6 text-xs text-[#37150f]">
              <p className="leading-relaxed">
                This will permanently remove all{' '}
                <span className="font-black">{materials.length}</span> raw material & Halal records
                so you can re-upload an updated file cleanly. (Your Master Supplier list will remain
                unless you also clear it in the Master Supplier Sheet tab.)
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setClearAllOpen(false)}
                disabled={deleting}
                className="rounded-full border border-stone-300 px-4 py-2 text-xs font-extrabold text-stone-700 hover:bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleClearAll()}
                disabled={deleting}
                className="bubbly-btn rounded-full bg-red-700 px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-red-800 cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Clearing…' : 'Yes, Clear Raw Materials'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
