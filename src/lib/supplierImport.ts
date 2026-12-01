import * as XLSX from 'xlsx';
import {
  computeEffectiveHalalStatus,
  normalizeHalalStatus,
  parseFlexibleDate,
  type HalalStatus,
} from './halalUtils';
import type { BulkImportRowInput } from './purchaseApi';

export interface ParsedSupplierSheet {
  fileName: string;
  rows: BulkImportRowInput[];
  uniqueSuppliers: string[];
  statusCounts: Record<HalalStatus, number>;
  warnings: string[];
}

function normalizeHeader(cell: unknown): string {
  return String(cell ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const idx = headers.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

export async function parseSupplierFile(file: File): Promise<ParsedSupplierSheet> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The uploaded file contains no sheets.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    throw new Error('The uploaded file is empty.');
  }

  // Locate header row (handles blank top rows like ",,,,,,")
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const normalizedRow = (matrix[i] || []).map(normalizeHeader);
    const hasSupplier = normalizedRow.some((h) => h.includes('SUPPLIER'));
    const hasMaterial = normalizedRow.some(
      (h) => h.includes('RAW MATERIAL') || h.includes('MATERIAL') || h.includes('ITEM'),
    );
    if (hasSupplier && hasMaterial) {
      headerRowIdx = i;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Could not find header columns ("SUPPLIER NAME" and "RAW MATERIAL"). Please check your CSV/Excel file.',
    );
  }

  const headers = (matrix[headerRowIdx] || []).map(normalizeHeader);

  const supplierCol = findColumnIndex(headers, ['SUPPLIER NAME', 'SUPPLIER']);
  const materialCol = findColumnIndex(headers, ['RAW MATERIAL', 'MATERIAL NAME', 'MATERIAL']);
  const certCol = findColumnIndex(headers, ['HALAL CERT', 'CERT BODY', 'MANUFACTURER']);
  const expiryCol = findColumnIndex(headers, ['REMARKS', 'EXPIRY', 'EXPIRY DATE', 'VALID UNTIL']);
  const statusCol = findColumnIndex(headers, ['STATUS HALAL', 'HALAL STATUS', 'STATUS']);
  const fileCol = findColumnIndex(headers, [
    'CERT FILE',
    'CERTIFICATE FILE',
    'PDF',
    'COLUMN 6',
  ]);
  const noteCol = findColumnIndex(headers, ['EXTRA NOTE', 'NOTES', 'NOTE', 'COLUMN 1']);
  const uomCol = findColumnIndex(headers, ['UOM', 'UNIT']);
  const priceCol = findColumnIndex(headers, ['UNIT PRICE', 'PRICE']);

  const rows: BulkImportRowInput[] = [];
  const supplierSet = new Set<string>();
  const warnings: string[] = [];
  const statusCounts: Record<HalalStatus, number> = {
    'DONE HALAL': 0,
    'GOING TO EXPIRED': 0,
    EXPIRED: 0,
    'NO HALAL CERTIFICATE': 0,
    'PENDING FROM SUPPLIER': 0,
  };

  let currentSupplier = '';

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r] || [];
    const rawSupplier = String(row[supplierCol] ?? '').trim();
    const rawMaterial = String(row[materialCol] ?? '').trim();

    // Fill-down supplier name from previous row (handles merged/grouped cells)
    if (rawSupplier) {
      currentSupplier = rawSupplier;
    }

    if (!rawMaterial) {
      continue;
    }

    if (!currentSupplier) {
      warnings.push(`Row ${r + 1}: Skipped "${rawMaterial}" because no supplier name was found above it.`);
      continue;
    }

    const certBodyRaw = certCol >= 0 ? String(row[certCol] ?? '').trim() : '';
    const certBody = certBodyRaw && certBodyRaw !== '-' ? certBodyRaw : null;

    const expiryCell = expiryCol >= 0 ? row[expiryCol] : '';
    const { iso: expiryIso, raw: expiryRaw } = parseFlexibleDate(expiryCell);
    if (
      expiryRaw &&
      expiryRaw !== '-' &&
      expiryRaw.toUpperCase() !== 'N/A' &&
      expiryRaw.toUpperCase() !== 'NA' &&
      !expiryIso
    ) {
      warnings.push(`Row ${r + 1} (${rawMaterial}): Could not parse expiry date "${expiryRaw}" — saved as raw text.`);
    }

    const rawStatus = statusCol >= 0 ? String(row[statusCol] ?? '').trim() : '';
    const baseStatus = normalizeHalalStatus(rawStatus);
    const effectiveStatus = computeEffectiveHalalStatus(baseStatus, expiryIso);

    const fileVal = fileCol >= 0 ? String(row[fileCol] ?? '').trim() : '';
    const noteVal = noteCol >= 0 ? String(row[noteCol] ?? '').trim() : '';
    const uomVal = uomCol >= 0 ? String(row[uomCol] ?? '').trim() : '';

    let unitPrice: number | null = null;
    if (priceCol >= 0) {
      const pNum = Number(String(row[priceCol] ?? '').replace(/[^0-9.-]/g, ''));
      if (Number.isFinite(pNum) && pNum > 0) {
        unitPrice = pNum;
      }
    }

    supplierSet.add(currentSupplier);
    statusCounts[effectiveStatus] = (statusCounts[effectiveStatus] || 0) + 1;

    rows.push({
      supplier_name: currentSupplier,
      material_name: rawMaterial,
      halal_cert_body: certBody,
      halal_expiry_date: expiryIso,
      halal_expiry_raw: expiryRaw || null,
      halal_status: effectiveStatus,
      cert_file_name: fileVal || null,
      extra_note: noteVal || null,
      uom: uomVal || null,
      unit_price: unitPrice,
    });
  }

  if (rows.length === 0) {
    throw new Error('No valid supplier / raw material rows were found in the uploaded file.');
  }

  return {
    fileName: file.name,
    rows,
    uniqueSuppliers: Array.from(supplierSet).sort((a, b) => a.localeCompare(b)),
    statusCounts,
    warnings,
  };
}
