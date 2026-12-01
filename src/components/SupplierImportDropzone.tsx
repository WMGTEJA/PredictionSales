import { useRef, useState, type DragEvent } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { HALAL_STATUS_OPTIONS, getHalalBadgeMeta } from '../lib/halalUtils';
import { parseSupplierFile, type ParsedSupplierSheet } from '../lib/supplierImport';

interface SupplierImportDropzoneProps {
  title: string;
  subtitle: string;
  importing: boolean;
  onConfirmImport: (parsed: ParsedSupplierSheet) => Promise<void>;
  onManualInsert?: () => void;
  manualButtonLabel?: string;
}

export default function SupplierImportDropzone({
  title,
  subtitle,
  importing,
  onConfirmImport,
  onManualInsert,
  manualButtonLabel = 'Insert Manually Instead',
}: SupplierImportDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedSupplierSheet | null>(null);

  const handleFile = async (file: File) => {
    setParseError(null);
    try {
      const result = await parseSupplierFile(file);
      setParsed(result);
    } catch (err) {
      setParsed(null);
      setParseError(err instanceof Error ? err.message : 'Failed to parse file.');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleConfirm = async () => {
    if (!parsed) return;
    await onConfirmImport(parsed);
    setParsed(null);
  };

  return (
    <div className="rounded-3xl border border-[#c79754]/35 bg-white/95 p-6 sm:p-8 shadow-md shadow-[#37150f]/5">
      <div className="mx-auto max-w-2xl text-center">
        <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#91171d] to-[#be3937] text-[#f5d275] shadow-md shadow-[#91171d]/20">
          <FileSpreadsheet className="size-7" />
        </div>
        <h2 className="text-lg sm:text-xl font-black text-[#37150f]">{title}</h2>
        <p className="mt-1 text-xs sm:text-sm font-medium text-[#37150f]/65">{subtitle}</p>
      </div>

      {!parsed ? (
        <div className="mx-auto mt-6 max-w-2xl">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            className={clsx(
              'flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all',
              dragging
                ? 'border-[#91171d] bg-[#91171d]/5 scale-[1.01]'
                : 'border-[#c79754]/50 bg-[#faf8f0]/80 hover:border-[#91171d] hover:bg-[#f5d275]/10',
            )}
          >
            <Upload className="mb-2.5 size-7 text-[#91171d]" />
            <p className="text-sm font-extrabold text-[#37150f]">
              Drop CSV or Excel file here
            </p>
            <p className="mt-1 text-xs font-semibold text-[#37150f]/55">
              .csv, .xlsx, .xls
            </p>
            <span className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#37150f] px-4 py-2 text-xs font-extrabold text-[#f5d275] shadow-sm">
              Choose File
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
          </div>

          {parseError && (
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-bold text-red-900">
              <AlertTriangle className="size-4 shrink-0 text-red-600" />
              <span>{parseError}</span>
            </div>
          )}

          {onManualInsert && (
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={onManualInsert}
                className="text-xs font-extrabold text-[#91171d] underline decoration-[#91171d]/40 underline-offset-4 hover:text-[#be3937] cursor-pointer"
              >
                {manualButtonLabel}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mx-auto mt-6 max-w-3xl space-y-4">
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-xs font-extrabold text-emerald-950">
                    Ready to import: {parsed.fileName}
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-900/80">
                    Detected <span className="font-black">{parsed.uniqueSuppliers.length}</span> unique suppliers and{' '}
                    <span className="font-black">{parsed.rows.length}</span> raw material & Halal records.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setParsed(null)}
                className="rounded-lg p-1 text-emerald-900/60 hover:bg-emerald-100 hover:text-emerald-950 cursor-pointer"
                title="Cancel file selection"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* Halal status breakdown */}
            <div className="mt-3 flex flex-wrap gap-2">
              {HALAL_STATUS_OPTIONS.map((st) => {
                const count = parsed.statusCounts[st] || 0;
                if (count === 0) return null;
                const meta = getHalalBadgeMeta(st);
                return (
                  <span
                    key={st}
                    className={clsx(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold',
                      meta.badgeClass,
                    )}
                  >
                    <span className={clsx('size-1.5 rounded-full', meta.dotClass)} />
                    {meta.label}: {count}
                  </span>
                );
              })}
            </div>
          </div>

          {parsed.warnings.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p className="font-extrabold">
                Import notes ({parsed.warnings.length}):
              </p>
              <ul className="mt-1 max-h-24 list-disc space-y-0.5 overflow-y-auto pl-5 text-[11px]">
                {parsed.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Sample preview table */}
          <div className="overflow-hidden rounded-2xl border border-[#c79754]/25 bg-white">
            <div className="border-b border-[#c79754]/20 bg-[#faf8f0] px-4 py-2 text-[11px] font-extrabold text-[#37150f]/75">
              Preview (first {Math.min(parsed.rows.length, 6)} of {parsed.rows.length} rows)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-[#c79754]/20 bg-[#37150f]/5 font-extrabold text-[#37150f]">
                  <tr>
                    <th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2">Raw Material</th>
                    <th className="px-3 py-2">Expiry</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c79754]/15">
                  {parsed.rows.slice(0, 6).map((r, i) => {
                    const meta = getHalalBadgeMeta(r.halal_status);
                    return (
                      <tr key={i}>
                        <td className="px-3 py-2 font-bold text-[#37150f]">{r.supplier_name}</td>
                        <td className="px-3 py-2 text-[#37150f]/85">{r.material_name}</td>
                        <td className="px-3 py-2 font-mono text-[#37150f]/75">
                          {r.halal_expiry_date || r.halal_expiry_raw || '—'}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold',
                              meta.badgeClass,
                            )}
                          >
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setParsed(null)}
              disabled={importing}
              className="rounded-full border border-[#c79754]/40 px-4 py-2 text-xs font-extrabold text-[#37150f] hover:bg-[#faf8f0] cursor-pointer disabled:opacity-50"
            >
              Choose Different File
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={importing}
              className="bubbly-btn inline-flex items-center gap-2 rounded-full bg-[#91171d] px-5 py-2 text-xs font-extrabold text-[#f5d275] shadow-md hover:bg-[#be3937] cursor-pointer disabled:opacity-60"
            >
              <Upload className="size-3.5" />
              <span>
                {importing
                  ? 'Importing to Supabase…'
                  : `Confirm Import (${parsed.uniqueSuppliers.length} Suppliers · ${parsed.rows.length} Materials)`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
