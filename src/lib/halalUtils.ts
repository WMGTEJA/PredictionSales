export type HalalStatus =
  | 'DONE HALAL'
  | 'GOING TO EXPIRED'
  | 'EXPIRED'
  | 'NO HALAL CERTIFICATE'
  | 'PENDING FROM SUPPLIER';

export const HALAL_STATUS_OPTIONS: HalalStatus[] = [
  'DONE HALAL',
  'GOING TO EXPIRED',
  'EXPIRED',
  'NO HALAL CERTIFICATE',
  'PENDING FROM SUPPLIER',
];

/** Number of days before expiry when a valid cert turns yellow ("GOING TO EXPIRED"). */
export const EXPIRING_SOON_DAYS = 90;

export interface HalalBadgeMeta {
  status: HalalStatus;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
}

export const HALAL_BADGE_MAP: Record<HalalStatus, HalalBadgeMeta> = {
  'DONE HALAL': {
    status: 'DONE HALAL',
    label: 'Done Halal',
    shortLabel: 'Done',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  'GOING TO EXPIRED': {
    status: 'GOING TO EXPIRED',
    label: 'Going to Expire',
    shortLabel: 'Expiring',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    dotClass: 'bg-amber-500',
  },
  EXPIRED: {
    status: 'EXPIRED',
    label: 'Expired',
    shortLabel: 'Expired',
    badgeClass: 'bg-red-100 text-red-800 border-red-300',
    dotClass: 'bg-red-500',
  },
  'NO HALAL CERTIFICATE': {
    status: 'NO HALAL CERTIFICATE',
    label: 'No Halal Cert',
    shortLabel: 'No Cert',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-300',
    dotClass: 'bg-sky-500',
  },
  'PENDING FROM SUPPLIER': {
    status: 'PENDING FROM SUPPLIER',
    label: 'Pending Supplier',
    shortLabel: 'Pending',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-300',
    dotClass: 'bg-purple-500',
  },
};

export function normalizeHalalStatus(raw: string | null | undefined): HalalStatus {
  const cleaned = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

  if (!cleaned) return 'NO HALAL CERTIFICATE';
  if (cleaned.includes('PENDING')) return 'PENDING FROM SUPPLIER';
  if (cleaned.includes('NO HALAL') || cleaned === 'NONE' || cleaned === 'NO CERT') {
    return 'NO HALAL CERTIFICATE';
  }
  if (cleaned.includes('GOING TO EXPIRE') || cleaned.includes('EXPIRING')) {
    return 'GOING TO EXPIRED';
  }
  if (cleaned === 'EXPIRED' || cleaned.includes('EXPIRED')) {
    return 'EXPIRED';
  }
  if (cleaned.includes('DONE') || cleaned === 'VALID' || cleaned === 'HALAL') {
    return 'DONE HALAL';
  }
  return 'NO HALAL CERTIFICATE';
}

/**
 * Parses flexible date formats seen in real spreadsheets:
 * - YYYY-MM-DD (e.g. 2026-11-30)
 * - DD/MM/YYYY (e.g. 31/12/2026)
 * - M/D/YYYY or typos with double slashes (e.g. 5/20//2029)
 * - Excel serial numbers (e.g. 46356)
 * Returns ISO `YYYY-MM-DD` or `null` for `N/A`, `-`, blank, or unparseable values.
 */
export function parseFlexibleDate(value: unknown): { iso: string | null; raw: string } {
  if (value === null || value === undefined) {
    return { iso: null, raw: '' };
  }

  // Excel serial date number
  if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 90000) {
    const excelEpoch = Date.UTC(1899, 11, 30);
    const ms = excelEpoch + Math.round(value) * 86400000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      const iso = d.toISOString().slice(0, 10);
      return { iso, raw: iso };
    }
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const iso = value.toISOString().slice(0, 10);
    return { iso, raw: iso };
  }

  const raw = String(value).trim();
  if (!raw || raw === '-' || raw.toUpperCase() === 'N/A' || raw.toUpperCase() === 'NA') {
    return { iso: null, raw };
  }

  // Normalize repeated slashes/hyphens like "5/20//2029" -> "5/20/2029"
  const normalized = raw.replace(/\/+/g, '/').replace(/-+/g, '-').trim();

  // YYYY-MM-DD
  const isoMatch = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const [, yStr, mStr, dStr] = isoMatch;
    const y = Number(yStr);
    const m = Number(mStr);
    const d = Number(dStr);
    if (isValidCalendarDate(y, m, d)) {
      return { iso: formatIsoDate(y, m, d), raw };
    }
  }

  // Slash format: DD/MM/YYYY or MM/DD/YYYY
  const slashMatch = normalized.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;

    // If second > 12, it must be M/D/YYYY (e.g. 5/20/2029)
    // Otherwise prefer DD/MM/YYYY (Malaysian convention, e.g. 31/12/2026)
    let month: number;
    let day: number;
    if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else {
      day = first;
      month = second;
    }

    if (isValidCalendarDate(year, month, day)) {
      return { iso: formatIsoDate(year, month, day), raw };
    }
  }

  // Fallback JS Date.parse
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2000 && parsed.getFullYear() <= 2100) {
    return { iso: parsed.toISOString().slice(0, 10), raw };
  }

  return { iso: null, raw };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Computes the live Halal status based on expiry date when available.
 * Respects NO HALAL CERTIFICATE, PENDING FROM SUPPLIER, and N/A (permanent BPJH certs).
 */
export function computeEffectiveHalalStatus(
  storedStatus: string | null | undefined,
  expiryDate: string | null | undefined,
  now: Date = new Date(),
): HalalStatus {
  const normalized = normalizeHalalStatus(storedStatus);
  if (normalized === 'NO HALAL CERTIFICATE' || normalized === 'PENDING FROM SUPPLIER') {
    return normalized;
  }

  if (!expiryDate) {
    return normalized;
  }

  const parsed = new Date(`${expiryDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return normalized;
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.floor((parsed.getTime() - today.getTime()) / 86400000);

  if (diffDays < 0) return 'EXPIRED';
  if (diffDays <= EXPIRING_SOON_DAYS) return 'GOING TO EXPIRED';
  return 'DONE HALAL';
}

export function formatDisplayDate(isoDate: string | null | undefined, rawFallback?: string | null): string {
  if (!isoDate) {
    const raw = (rawFallback ?? '').trim();
    return raw || '—';
  }
  const dt = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getHalalBadgeMeta(status: HalalStatus): HalalBadgeMeta {
  return HALAL_BADGE_MAP[status] ?? HALAL_BADGE_MAP['NO HALAL CERTIFICATE'];
}
