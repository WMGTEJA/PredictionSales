import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Mail,
  Pencil,
  Phone,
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
  createSupplier,
  deleteAllSuppliersCascade,
  deleteSupplierCascade,
  listRawMaterials,
  listSuppliers,
  updateSupplier,
  type RawMaterialRecord,
  type SupplierInput,
  type SupplierRecord,
} from '../lib/purchaseApi';
import type { ParsedSupplierSheet } from '../lib/supplierImport';
import SupplierImportDropzone from '../components/SupplierImportDropzone';

const EMPTY_SUPPLIER_FORM: SupplierInput = {
  supplier_code: '',
  name: '',
  contact_person: '',
  phone: '',
  email: '',
  country: 'Malaysia',
  address: '',
  notes: '',
  status: 'Active',
};

function computeSupplierOverallStatus(materials: RawMaterialRecord[]): HalalStatus | null {
  if (materials.length === 0) return null;
  const statuses = materials.map((m) =>
    computeEffectiveHalalStatus(m.halal_status, m.halal_expiry_date),
  );
  if (statuses.includes('EXPIRED')) return 'EXPIRED';
  if (statuses.includes('GOING TO EXPIRED')) return 'GOING TO EXPIRED';
  if (statuses.includes('PENDING FROM SUPPLIER')) return 'PENDING FROM SUPPLIER';
  if (statuses.includes('DONE HALAL')) return 'DONE HALAL';
  return 'NO HALAL CERTIFICATE';
}

export default function SuppliersMaster() {
  const { user, canEdit } = useAuth();
  const editable = canEdit('suppliers_master');

  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [materials, setMaterials] = useState<RawMaterialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Filters & expandable rows
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | HalalStatus>('ALL');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Insert / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRecord | null>(null);
  const [form, setForm] = useState<SupplierInput>(EMPTY_SUPPLIER_FORM);
  const [saving, setSaving] = useState(false);

  // Delete / Clear All modals
  const [deleteTarget, setDeleteTarget] = useState<SupplierRecord | null>(null);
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
          : 'Failed to load suppliers. Please ensure supabase_purchase_schema.sql has been run.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const materialsBySupplier = useMemo(() => {
    const map = new Map<string, RawMaterialRecord[]>();
    for (const m of materials) {
      const list = map.get(m.supplier_id) || [];
      list.push(m);
      map.set(m.supplier_id, list);
    }
    return map;
  }, [materials]);

  const kpis = useMemo(() => {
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
    return {
      suppliers: suppliers.length,
      materials: materials.length,
      counts,
    };
  }, [suppliers, materials]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      const mats = materialsBySupplier.get(s.id) || [];
      if (statusFilter !== 'ALL') {
        const hasStatus = mats.some(
          (m) => computeEffectiveHalalStatus(m.halal_status, m.halal_expiry_date) === statusFilter,
        );
        if (!hasStatus) return false;
      }
      if (!q) return true;
      if (
        s.name.toLowerCase().includes(q) ||
        (s.supplier_code || '').toLowerCase().includes(q) ||
        (s.contact_person || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
      ) {
        return true;
      }
      return mats.some(
        (m) =>
          m.material_name.toLowerCase().includes(q) ||
          (m.halal_cert_body || '').toLowerCase().includes(q),
      );
    });
  }, [suppliers, materialsBySupplier, search, statusFilter]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openInsertModal = () => {
    setEditingSupplier(null);
    setForm(EMPTY_SUPPLIER_FORM);
    setFormOpen(true);
  };

  const openEditModal = (s: SupplierRecord) => {
    setEditingSupplier(s);
    setForm({
      supplier_code: s.supplier_code || '',
      name: s.name,
      contact_person: s.contact_person || '',
      phone: s.phone || '',
      email: s.email || '',
      country: s.country || '',
      address: s.address || '',
      notes: s.notes || '',
      status: s.status || 'Active',
    });
    setFormOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (editingSupplier) {
        await updateSupplier(editingSupplier.id, form, user.id);
        setFeedback({ type: 'success', text: `Updated supplier "${form.name.trim()}".` });
      } else {
        await createSupplier(form, user.id);
        setFeedback({ type: 'success', text: `Added new supplier "${form.name.trim()}".` });
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save supplier.',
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
        text: `Imported ${res.suppliersCreated} suppliers and ${res.materialsCreated} raw material & Halal records.`,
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

  const handleDeleteSupplier = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const linkedCount = (materialsBySupplier.get(deleteTarget.id) || []).length;
      await deleteSupplierCascade(deleteTarget.id);
      setFeedback({
        type: 'success',
        text: `Deleted "${deleteTarget.name}" and ${linkedCount} linked raw material record(s) cleanly.`,
      });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete supplier.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleClearAll = async () => {
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteAllSuppliersCascade();
      setFeedback({
        type: 'success',
        text: 'All suppliers and linked raw materials have been cleared with zero leftover records.',
      });
      setClearAllOpen(false);
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to clear data.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = () => {
    const rows = suppliers.map((s) => {
      const mats = materialsBySupplier.get(s.id) || [];
      const overall = computeSupplierOverallStatus(mats);
      return {
        'Supplier Code': s.supplier_code || '',
        'Supplier Name': s.name,
        'Contact Person': s.contact_person || '',
        Phone: s.phone || '',
        Email: s.email || '',
        Country: s.country || '',
        'Raw Materials Count': mats.length,
        'Overall Halal Status': overall || 'No Materials',
        Status: s.status,
        Notes: s.notes || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Master Suppliers');
    XLSX.writeFile(wb, `Master_Suppliers_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const initialLoading = loading && suppliers.length === 0;
  const isEmpty = !loading && suppliers.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 sm:gap-4">
      {/* Page Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#91171d] to-[#be3937] text-[#f5d275] shadow-sm">
            <Building2 className="size-5" />
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#37150f]">
            Master Suppliers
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
                title="Clear all suppliers & linked raw materials"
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
                <span>Insert Supplier</span>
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
              title="Upload Supplier Sheet"
              subtitle="Import CSV / Excel"
              importing={importing}
              onConfirmImport={handleConfirmImport}
              onManualInsert={openInsertModal}
              manualButtonLabel="Insert manually"
            />
          ) : (
            <div className="rounded-3xl border border-[#c79754]/30 bg-white/95 p-10 text-center shadow-sm">
              <Building2 className="mx-auto mb-2.5 size-9 text-[#c79754]" />
              <h2 className="text-sm font-extrabold text-[#37150f]">No Supplier Data</h2>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid shrink-0 grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">
            <div className="rounded-xl sm:rounded-2xl border border-[#c79754]/25 bg-white/95 p-2.5 sm:p-3.5 shadow-xs">
              <span className="block truncate text-xs font-extrabold uppercase tracking-wider text-[#37150f]/60">
                Suppliers
              </span>
              <p className="mt-0.5 text-lg sm:text-2xl font-black text-[#37150f]">
                {kpis.suppliers}
              </p>
            </div>
            <div className="rounded-xl sm:rounded-2xl border border-[#c79754]/25 bg-white/95 p-2.5 sm:p-3.5 shadow-xs">
              <span className="block truncate text-xs font-extrabold uppercase tracking-wider text-[#37150f]/60">
                Materials
              </span>
              <p className="mt-0.5 text-lg sm:text-2xl font-black text-[#37150f]">
                {kpis.materials}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) => (prev === 'DONE HALAL' ? 'ALL' : 'DONE HALAL'))
              }
              className={clsx(
                'rounded-xl sm:rounded-2xl border p-2.5 sm:p-3.5 text-left shadow-xs transition-all cursor-pointer',
                statusFilter === 'DONE HALAL'
                  ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-400/40'
                  : 'border-emerald-200 bg-white/95 hover:bg-emerald-50/50',
              )}
            >
              <span className="block truncate text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                Done Halal
              </span>
              <p className="mt-0.5 text-lg sm:text-2xl font-black text-emerald-800">
                {kpis.counts['DONE HALAL']}
              </p>
            </button>
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === 'GOING TO EXPIRED' ? 'ALL' : 'GOING TO EXPIRED',
                )
              }
              className={clsx(
                'rounded-xl sm:rounded-2xl border p-2.5 sm:p-3.5 text-left shadow-xs transition-all cursor-pointer',
                statusFilter === 'GOING TO EXPIRED'
                  ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-400/40'
                  : 'border-amber-200 bg-white/95 hover:bg-amber-50/50',
              )}
            >
              <span className="block truncate text-xs font-extrabold uppercase tracking-wider text-amber-800">
                Expiring
              </span>
              <p className="mt-0.5 text-lg sm:text-2xl font-black text-amber-800">
                {kpis.counts['GOING TO EXPIRED']}
              </p>
            </button>
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) => (prev === 'EXPIRED' ? 'ALL' : 'EXPIRED'))
              }
              className={clsx(
                'rounded-xl sm:rounded-2xl border p-2.5 sm:p-3.5 text-left shadow-xs transition-all cursor-pointer',
                statusFilter === 'EXPIRED'
                  ? 'border-red-500 bg-red-50 ring-2 ring-red-400/40'
                  : 'border-red-200 bg-white/95 hover:bg-red-50/50',
              )}
            >
              <span className="block truncate text-xs font-extrabold uppercase tracking-wider text-red-700">
                Expired
              </span>
              <p className="mt-0.5 text-lg sm:text-2xl font-black text-red-800">
                {kpis.counts.EXPIRED}
              </p>
            </button>
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === 'NO HALAL CERTIFICATE' ? 'ALL' : 'NO HALAL CERTIFICATE',
                )
              }
              className={clsx(
                'rounded-xl sm:rounded-2xl border p-2.5 sm:p-3.5 text-left shadow-xs transition-all cursor-pointer',
                statusFilter === 'NO HALAL CERTIFICATE'
                  ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-400/40'
                  : 'border-sky-200 bg-white/95 hover:bg-sky-50/50',
              )}
            >
              <span className="block truncate text-xs font-extrabold uppercase tracking-wider text-sky-700">
                No Cert
              </span>
              <p className="mt-0.5 text-lg sm:text-2xl font-black text-sky-800">
                {kpis.counts['NO HALAL CERTIFICATE']}
              </p>
            </button>
          </div>

          {/* Search & Filter Bar */}
          <div className="flex shrink-0 flex-col gap-2.5 rounded-2xl border border-[#c79754]/25 bg-white/95 p-3 sm:p-3.5 shadow-xs sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#37150f]/45" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search supplier, contact, raw material, or cert body…"
                className="w-full rounded-xl border border-[#c79754]/30 bg-[#faf8f0] py-2 pl-10 pr-4 text-sm font-medium text-[#37150f] placeholder:text-[#37150f]/45 focus:border-[#91171d] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | HalalStatus)}
                className="flex-1 sm:flex-initial rounded-xl border border-[#c79754]/30 bg-[#faf8f0] px-3.5 py-2 text-sm font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
              >
                <option value="ALL">All Halal Statuses</option>
                {HALAL_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {getHalalBadgeMeta(st).label}
                  </option>
                ))}
              </select>
              {statusFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  className="rounded-xl border border-[#c79754]/30 px-3 py-2 text-sm font-bold text-[#91171d] hover:bg-[#91171d]/5 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Master Supplier Table (fills remaining viewport & scrolls internally) */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-[#c79754]/30 bg-white/95 shadow-md shadow-[#37150f]/5">
            <div className="table-scroll min-h-0 flex-1 overflow-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-[#c79754]/25 bg-[#37150f] text-xs font-extrabold uppercase tracking-wider text-[#f5d275]">
                    <th className="w-11 px-3 py-4" />
                    <th className="px-4 py-4">Supplier Name</th>
                    <th className="px-4 py-4">Contact</th>
                    <th className="px-4 py-4 text-center">Materials</th>
                    <th className="px-4 py-4">Halal Status</th>
                    {editable && <th className="px-4 py-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c79754]/15">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={editable ? 6 : 5}
                        className="px-4 py-12 text-center text-sm font-bold text-[#37150f]/55"
                      >
                        Loading suppliers…
                      </td>
                    </tr>
                  ) : filteredSuppliers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={editable ? 6 : 5}
                        className="px-4 py-12 text-center text-sm font-bold text-[#37150f]/55"
                      >
                        No suppliers match your search or filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSuppliers.map((sup) => {
                      const supMats = materialsBySupplier.get(sup.id) || [];
                      const isExpanded = Boolean(expandedIds[sup.id]);
                      const overall = computeSupplierOverallStatus(supMats);
                      const overallMeta = overall ? getHalalBadgeMeta(overall) : null;

                      return (
                        <Fragment key={sup.id}>
                          <tr
                            className={clsx(
                              'transition-colors hover:bg-[#faf8f0]/90',
                              isExpanded && 'bg-[#f5d275]/10',
                            )}
                          >
                            <td className="px-3 py-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => toggleExpand(sup.id)}
                                className="rounded-lg p-1.5 text-[#37150f]/60 hover:bg-[#c79754]/20 hover:text-[#37150f] cursor-pointer"
                                title={isExpanded ? 'Collapse materials' : 'Expand raw materials'}
                              >
                                {isExpanded ? (
                                  <ChevronDown className="size-4" />
                                ) : (
                                  <ChevronRight className="size-4" />
                                )}
                              </button>
                            </td>

                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => toggleExpand(sup.id)}
                                className="text-left cursor-pointer"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-extrabold text-[#37150f] hover:text-[#91171d]">
                                    {sup.name}
                                  </span>
                                  {sup.supplier_code && (
                                    <span className="rounded bg-[#c79754]/20 px-2 py-0.5 font-mono text-xs font-bold text-[#37150f]/80">
                                      {sup.supplier_code}
                                    </span>
                                  )}
                                </div>
                                {sup.country && (
                                  <p className="mt-0.5 text-xs font-medium text-[#37150f]/60">
                                    {sup.country}
                                  </p>
                                )}
                              </button>
                            </td>

                            <td className="px-4 py-3.5 text-sm text-[#37150f]/85">
                              {sup.contact_person || sup.phone || sup.email ? (
                                <div className="space-y-0.5">
                                  {sup.contact_person && (
                                    <p className="font-bold text-[#37150f]">{sup.contact_person}</p>
                                  )}
                                  {sup.phone && (
                                    <p className="flex items-center gap-1.5 text-xs text-[#37150f]/70">
                                      <Phone className="size-3.5" /> {sup.phone}
                                    </p>
                                  )}
                                  {sup.email && (
                                    <p className="flex items-center gap-1.5 text-xs text-[#37150f]/70">
                                      <Mail className="size-3.5" /> {sup.email}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-sm text-[#37150f]/40">—</span>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => toggleExpand(sup.id)}
                                className="inline-flex min-w-[2.5rem] items-center justify-center rounded-full bg-[#37150f]/8 px-3 py-1 text-sm font-black text-[#37150f] hover:bg-[#91171d]/12 hover:text-[#91171d] cursor-pointer"
                              >
                                {supMats.length}
                              </button>
                            </td>

                            <td className="px-4 py-3.5">
                              {overallMeta ? (
                                <span
                                  className={clsx(
                                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold whitespace-nowrap',
                                    overallMeta.badgeClass,
                                  )}
                                >
                                  <span
                                    className={clsx('size-2 rounded-full', overallMeta.dotClass)}
                                  />
                                  {overallMeta.label}
                                </span>
                              ) : (
                                <span className="rounded-full border border-stone-200 bg-stone-100 px-3 py-1 text-xs font-bold text-stone-500 whitespace-nowrap">
                                  No Materials
                                </span>
                              )}
                            </td>

                            {editable && (
                              <td className="px-4 py-3.5 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(sup)}
                                    className="rounded-xl p-2 text-[#37150f]/70 hover:bg-[#c79754]/20 hover:text-[#37150f] cursor-pointer"
                                    title="Edit supplier"
                                  >
                                    <Pencil className="size-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(sup)}
                                    className="rounded-xl p-2 text-red-700/75 hover:bg-red-100 hover:text-red-800 cursor-pointer"
                                    title="Delete supplier"
                                  >
                                    <Trash2 className="size-4" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>

                          {/* Expanded Inline Raw Materials Sub-Table */}
                          {isExpanded && (
                            <tr className="bg-[#faf8f0]/80">
                              <td colSpan={editable ? 6 : 5} className="px-6 py-4">
                                <div className="overflow-hidden rounded-2xl border border-[#c79754]/25 bg-white">
                                  <div className="flex items-center justify-between border-b border-[#c79754]/20 bg-[#37150f]/5 px-4 py-2.5">
                                    <span className="text-xs font-black text-[#37150f]">
                                      Raw Materials ({supMats.length})
                                    </span>
                                    {sup.notes && (
                                      <span className="text-xs font-semibold text-[#37150f]/70">
                                        {sup.notes}
                                      </span>
                                    )}
                                  </div>
                                  {supMats.length === 0 ? (
                                    <p className="px-4 py-4 text-sm font-semibold text-[#37150f]/55">
                                      No raw materials linked.
                                    </p>
                                  ) : (
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left text-sm">
                                        <thead className="border-b border-[#c79754]/15 bg-[#faf8f0] text-xs font-extrabold text-[#37150f]/75">
                                          <tr>
                                            <th className="px-4 py-2.5">Raw Material</th>
                                            <th className="px-4 py-2.5">Halal Cert</th>
                                            <th className="px-4 py-2.5">Expiry</th>
                                            <th className="px-4 py-2.5">Status</th>
                                            <th className="px-4 py-2.5">Cert File</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#c79754]/10">
                                          {supMats.map((m) => {
                                            const effStatus = computeEffectiveHalalStatus(
                                              m.halal_status,
                                              m.halal_expiry_date,
                                            );
                                            const badge = getHalalBadgeMeta(effStatus);
                                            return (
                                              <tr key={m.id} className="hover:bg-[#faf8f0]/60">
                                                <td className="px-4 py-2.5 text-sm font-bold text-[#37150f]">
                                                  {m.material_name}
                                                </td>
                                                <td className="px-4 py-2.5 text-sm text-[#37150f]/80">
                                                  {m.halal_cert_body || '—'}
                                                </td>
                                                <td className="px-4 py-2.5 font-mono text-xs font-bold text-[#37150f]/80 whitespace-nowrap">
                                                  {formatDisplayDate(
                                                    m.halal_expiry_date,
                                                    m.halal_expiry_raw,
                                                  )}
                                                </td>
                                                <td className="px-4 py-2.5 whitespace-nowrap">
                                                  <span
                                                    className={clsx(
                                                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-extrabold',
                                                      badge.badgeClass,
                                                    )}
                                                  >
                                                    <span
                                                      className={clsx(
                                                        'size-2 rounded-full',
                                                        badge.dotClass,
                                                      )}
                                                    />
                                                    {badge.label}
                                                  </span>
                                                </td>
                                                <td className="px-4 py-2.5 text-xs text-[#37150f]/75">
                                                  {m.cert_file_name ? (
                                                    <span className="inline-flex items-center gap-1.5 font-mono">
                                                      <FileText className="size-3.5 shrink-0 text-[#91171d]" />
                                                      <span className="max-w-[220px] truncate">
                                                        {m.cert_file_name}
                                                      </span>
                                                    </span>
                                                  ) : (
                                                    '—'
                                                  )}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Insert / Edit Supplier Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#240d09]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={editingSupplier ? 'Edit Supplier' : 'Insert Supplier'}
        >
          <form
            onSubmit={(e) => void handleSaveSupplier(e)}
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#c79754]/40 bg-[#faf8f0] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#c79754]/25 bg-[#37150f] px-6 py-4 text-[#f5d275]">
              <h2 className="text-base font-black">
                {editingSupplier ? 'Edit Supplier Details' : 'Insert New Supplier'}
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
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Supplier Name <span className="text-[#91171d]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. BEHN MEYER SPECIALTIES (M) PLT"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Supplier Code (Optional)
                </label>
                <input
                  type="text"
                  value={form.supplier_code || ''}
                  onChange={(e) => setForm((p) => ({ ...p, supplier_code: e.target.value }))}
                  placeholder="e.g. SUP-001"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Status
                </label>
                <select
                  value={form.status || 'Active'}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value as 'Active' | 'Inactive' }))
                  }
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-bold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={form.contact_person || ''}
                  onChange={(e) => setForm((p) => ({ ...p, contact_person: e.target.value }))}
                  placeholder="Sales / QA contact name"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Phone
                </label>
                <input
                  type="text"
                  value={form.phone || ''}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+60 ..."
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Email
                </label>
                <input
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="supplier@company.com"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Country
                </label>
                <input
                  type="text"
                  value={form.country || ''}
                  onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                  placeholder="Malaysia"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Address
                </label>
                <input
                  type="text"
                  value={form.address || ''}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Optional street / city"
                  className="w-full rounded-xl border border-[#c79754]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#37150f] focus:border-[#91171d] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#37150f]/70">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={form.notes || ''}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Lead time, payment terms, or remarks…"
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
                {saving ? 'Saving…' : editingSupplier ? 'Save Changes' : 'Add Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cascade Delete Supplier Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#240d09]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-red-300 bg-white shadow-2xl">
            <div className="bg-red-700 px-6 py-4 text-white">
              <h3 className="text-base font-black">Delete Supplier & Linked Data?</h3>
            </div>
            <div className="space-y-3 p-6 text-xs text-[#37150f]">
              <p className="leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <span className="font-black text-red-700">{deleteTarget.name}</span>?
              </p>
              <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-red-900">
                <p className="font-extrabold">Cascade Cleanup Guaranteed:</p>
                <p className="mt-1">
                  This will also permanently remove{' '}
                  <span className="font-black">
                    {(materialsBySupplier.get(deleteTarget.id) || []).length}
                  </span>{' '}
                  linked raw material & Halal record(s) so no stale data remains anywhere.
                </p>
              </div>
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
                onClick={() => void handleDeleteSupplier()}
                disabled={deleting}
                className="bubbly-btn rounded-full bg-red-700 px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-red-800 cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Delete Everything Linked'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear All Data Confirmation Modal */}
      {clearAllOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#240d09]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-red-300 bg-white shadow-2xl">
            <div className="bg-red-700 px-6 py-4 text-white">
              <h3 className="text-base font-black">Clear All Supplier & Raw Material Data?</h3>
            </div>
            <div className="space-y-3 p-6 text-xs text-[#37150f]">
              <p className="leading-relaxed">
                This will delete all <span className="font-black">{suppliers.length}</span>{' '}
                suppliers and all <span className="font-black">{materials.length}</span> linked raw
                material & Halal records cleanly, returning both tabs to the upload screen so you
                can import an updated sheet.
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
                {deleting ? 'Clearing…' : 'Yes, Clear All Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
