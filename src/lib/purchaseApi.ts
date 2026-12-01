import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';
import type { PermissionsMap, PurchaseUserRecord } from './permissions';
import type { HalalStatus } from './halalUtils';
import type { SsoUser } from './sso';

export interface SupplierRecord {
  id: string;
  supplier_code?: string | null;
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  address?: string | null;
  notes?: string | null;
  status: 'Active' | 'Inactive';
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SupplierInput {
  supplier_code?: string | null;
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  address?: string | null;
  notes?: string | null;
  status?: 'Active' | 'Inactive';
}

export interface RawMaterialRecord {
  id: string;
  supplier_id: string;
  material_code?: string | null;
  material_name: string;
  halal_cert_body?: string | null;
  halal_expiry_date?: string | null;
  halal_expiry_raw?: string | null;
  halal_status: HalalStatus;
  cert_file_name?: string | null;
  extra_note?: string | null;
  uom?: string | null;
  unit_price?: number | null;
  currency?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RawMaterialInput {
  supplier_id: string;
  material_code?: string | null;
  material_name: string;
  halal_cert_body?: string | null;
  halal_expiry_date?: string | null;
  halal_expiry_raw?: string | null;
  halal_status: HalalStatus;
  cert_file_name?: string | null;
  extra_note?: string | null;
  uom?: string | null;
  unit_price?: number | null;
  currency?: string | null;
}

export interface BulkImportRowInput {
  supplier_name: string;
  material_name: string;
  halal_cert_body: string | null;
  halal_expiry_date: string | null;
  halal_expiry_raw: string | null;
  halal_status: HalalStatus;
  cert_file_name: string | null;
  extra_note: string | null;
  uom?: string | null;
  unit_price?: number | null;
}

function getHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function parseError(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { message?: string; details?: string; hint?: string };
    return json.message || json.details || res.statusText || `HTTP ${res.status}`;
  } catch {
    const text = await res.text().catch(() => '');
    return text || res.statusText || `HTTP ${res.status}`;
  }
}

async function sbFetch<T>(path: string, init?: RequestInit): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Supabase environment variables are not configured.');
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: getHeaders(init?.headers as Record<string, string> | undefined),
  });
  if (!res.ok) {
    throw new Error(await parseError(res));
  }
  if (res.status === 204) {
    return undefined as unknown as T;
  }
  const text = await res.text();
  if (!text) return undefined as unknown as T;
  return JSON.parse(text) as T;
}

// =============================================================================
// USERS & PERMISSIONS (synced from MainApp)
// =============================================================================

export async function fetchPurchaseUser(
  id: string,
  email: string,
): Promise<PurchaseUserRecord | null> {
  const byId = await sbFetch<PurchaseUserRecord[]>(
    `users?id=eq.${encodeURIComponent(id)}&select=id,name,email,role,role_label,department,avatar_initials,phone,status,permissions,created_at,updated_at&limit=1`,
  );
  if (byId.length > 0) return byId[0];

  const byEmail = await sbFetch<PurchaseUserRecord[]>(
    `users?email=ilike.${encodeURIComponent(email)}&select=id,name,email,role,role_label,department,avatar_initials,phone,status,permissions,created_at,updated_at&limit=1`,
  );
  return byEmail[0] ?? null;
}

/**
 * Ensures the signed-in MainApp SSO user exists in Purchase's `users` table
 * (without overwriting any existing record or permissions).
 */
export async function ensurePurchaseUser(sso: SsoUser): Promise<PurchaseUserRecord | null> {
  const existing = await fetchPurchaseUser(sso.id, sso.email);
  if (existing) return existing;

  try {
    const rows = await sbFetch<PurchaseUserRecord[]>('users?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify({
        id: sso.id,
        name: sso.name,
        email: sso.email,
        role: sso.role,
        role_label: sso.roleLabel,
        department: sso.department,
        avatar_initials: sso.avatarInitials,
        phone: sso.phone || null,
        status: 'Active',
        updated_at: new Date().toISOString(),
      }),
    });
    if (rows && rows.length > 0) return rows[0];
  } catch (err) {
    console.warn('[Purchase] Could not auto-register SSO user in users table:', err);
  }

  return fetchPurchaseUser(sso.id, sso.email);
}

export async function listPurchaseUsers(): Promise<PurchaseUserRecord[]> {
  return sbFetch<PurchaseUserRecord[]>(
    'users?select=id,name,email,role,role_label,department,avatar_initials,phone,status,permissions,created_at,updated_at&order=name.asc',
  );
}

export async function saveUserPermissions(
  userId: string,
  permissions: PermissionsMap,
): Promise<PurchaseUserRecord> {
  const rows = await sbFetch<PurchaseUserRecord[]>(
    `users?id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        permissions,
        updated_at: new Date().toISOString(),
      }),
    },
  );
  if (!rows || rows.length === 0) {
    throw new Error('User not found when updating permissions.');
  }
  return rows[0];
}

// =============================================================================
// SUPPLIERS (Tab 1: Master Supplier Sheet)
// =============================================================================

export async function listSuppliers(): Promise<SupplierRecord[]> {
  return sbFetch<SupplierRecord[]>('suppliers?select=*&order=name.asc');
}

export async function createSupplier(
  input: SupplierInput,
  actorId?: string | null,
): Promise<SupplierRecord> {
  const payload = {
    supplier_code: input.supplier_code?.trim() || null,
    name: input.name.trim(),
    contact_person: input.contact_person?.trim() || null,
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    country: input.country?.trim() || null,
    address: input.address?.trim() || null,
    notes: input.notes?.trim() || null,
    status: input.status || 'Active',
    created_by: actorId || null,
    updated_by: actorId || null,
  };

  const rows = await sbFetch<SupplierRecord[]>('suppliers', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(payload),
  });
  return rows[0];
}

export async function updateSupplier(
  id: string,
  input: SupplierInput,
  actorId?: string | null,
): Promise<SupplierRecord> {
  const payload = {
    supplier_code: input.supplier_code?.trim() || null,
    name: input.name.trim(),
    contact_person: input.contact_person?.trim() || null,
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    country: input.country?.trim() || null,
    address: input.address?.trim() || null,
    notes: input.notes?.trim() || null,
    status: input.status || 'Active',
    updated_by: actorId || null,
  };

  const rows = await sbFetch<SupplierRecord[]>(
    `suppliers?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    },
  );
  if (!rows || rows.length === 0) {
    throw new Error('Supplier not found.');
  }
  return rows[0];
}

/**
 * Deletes a supplier. PostgreSQL `ON DELETE CASCADE` automatically deletes all
 * linked raw_materials (and any future child records) so zero stale data remains.
 */
export async function deleteSupplierCascade(id: string): Promise<void> {
  await sbFetch<void>(`suppliers?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/**
 * Deletes ALL suppliers (cascading to all raw_materials).
 * Used to reset non-finalized imported data cleanly with zero orphan rows.
 */
export async function deleteAllSuppliersCascade(): Promise<void> {
  await sbFetch<void>('suppliers?id=not.is.null', {
    method: 'DELETE',
  });
}

// =============================================================================
// RAW MATERIALS (Tab 2: Raw Materials & Halal Certs)
// =============================================================================

export async function listRawMaterials(): Promise<RawMaterialRecord[]> {
  const pageSize = 1000;
  const all: RawMaterialRecord[] = [];
  let offset = 0;

  while (true) {
    const page = await sbFetch<RawMaterialRecord[]>(
      `raw_materials?select=*&order=material_name.asc&limit=${pageSize}&offset=${offset}`,
    );
    all.push(...page);
    if (page.length < pageSize) break;
    offset += pageSize;
  }

  return all;
}

export async function createRawMaterial(
  input: RawMaterialInput,
  actorId?: string | null,
): Promise<RawMaterialRecord> {
  const payload = {
    supplier_id: input.supplier_id,
    material_code: input.material_code?.trim() || null,
    material_name: input.material_name.trim(),
    halal_cert_body: input.halal_cert_body?.trim() || null,
    halal_expiry_date: input.halal_expiry_date || null,
    halal_expiry_raw: input.halal_expiry_raw?.trim() || null,
    halal_status: input.halal_status,
    cert_file_name: input.cert_file_name?.trim() || null,
    extra_note: input.extra_note?.trim() || null,
    uom: input.uom?.trim() || null,
    unit_price:
      input.unit_price !== null && input.unit_price !== undefined && Number.isFinite(input.unit_price)
        ? input.unit_price
        : null,
    currency: input.currency?.trim() || 'MYR',
    created_by: actorId || null,
    updated_by: actorId || null,
  };

  const rows = await sbFetch<RawMaterialRecord[]>('raw_materials', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(payload),
  });
  return rows[0];
}

export async function updateRawMaterial(
  id: string,
  input: RawMaterialInput,
  actorId?: string | null,
): Promise<RawMaterialRecord> {
  const payload = {
    supplier_id: input.supplier_id,
    material_code: input.material_code?.trim() || null,
    material_name: input.material_name.trim(),
    halal_cert_body: input.halal_cert_body?.trim() || null,
    halal_expiry_date: input.halal_expiry_date || null,
    halal_expiry_raw: input.halal_expiry_raw?.trim() || null,
    halal_status: input.halal_status,
    cert_file_name: input.cert_file_name?.trim() || null,
    extra_note: input.extra_note?.trim() || null,
    uom: input.uom?.trim() || null,
    unit_price:
      input.unit_price !== null && input.unit_price !== undefined && Number.isFinite(input.unit_price)
        ? input.unit_price
        : null,
    currency: input.currency?.trim() || 'MYR',
    updated_by: actorId || null,
  };

  const rows = await sbFetch<RawMaterialRecord[]>(
    `raw_materials?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    },
  );
  if (!rows || rows.length === 0) {
    throw new Error('Raw material record not found.');
  }
  return rows[0];
}

export async function deleteRawMaterial(id: string): Promise<void> {
  await sbFetch<void>(`raw_materials?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function deleteAllRawMaterials(): Promise<void> {
  await sbFetch<void>('raw_materials?id=not.is.null', {
    method: 'DELETE',
  });
}

/**
 * Bulk-imports unique suppliers and all raw material records from a parsed CSV/Excel sheet.
 * Reuses existing suppliers matched case-insensitively by name to avoid duplicates.
 */
export async function bulkImportSuppliersAndMaterials(
  rows: BulkImportRowInput[],
  actorId?: string | null,
): Promise<{ suppliersCreated: number; materialsCreated: number }> {
  if (rows.length === 0) {
    return { suppliersCreated: 0, materialsCreated: 0 };
  }

  // 1. Load existing suppliers so we don't duplicate names
  const existingSuppliers = await listSuppliers();
  const supplierMap = new Map<string, SupplierRecord>();
  for (const s of existingSuppliers) {
    supplierMap.set(s.name.trim().toLowerCase(), s);
  }

  // 2. Collect new unique supplier names
  const newSupplierNames: string[] = [];
  const seenNew = new Set<string>();
  for (const r of rows) {
    const clean = r.supplier_name.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!supplierMap.has(key) && !seenNew.has(key)) {
      seenNew.add(key);
      newSupplierNames.push(clean);
    }
  }

  let suppliersCreated = 0;
  if (newSupplierNames.length > 0) {
    const supplierPayloads = newSupplierNames.map((name) => ({
      name,
      status: 'Active',
      created_by: actorId || null,
      updated_by: actorId || null,
    }));

    const insertedSuppliers = await sbFetch<SupplierRecord[]>('suppliers', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(supplierPayloads),
    });

    for (const s of insertedSuppliers) {
      supplierMap.set(s.name.trim().toLowerCase(), s);
    }
    suppliersCreated = insertedSuppliers.length;
  }

  // 3. Build raw material rows linked by supplier_id and insert in chunks
  const materialPayloads = rows
    .map((r) => {
      const supplier = supplierMap.get(r.supplier_name.trim().toLowerCase());
      if (!supplier) return null;
      return {
        supplier_id: supplier.id,
        material_name: r.material_name.trim(),
        halal_cert_body: r.halal_cert_body,
        halal_expiry_date: r.halal_expiry_date,
        halal_expiry_raw: r.halal_expiry_raw,
        halal_status: r.halal_status,
        cert_file_name: r.cert_file_name,
        extra_note: r.extra_note,
        uom: r.uom ?? null,
        unit_price: r.unit_price ?? null,
        currency: 'MYR',
        created_by: actorId || null,
        updated_by: actorId || null,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const chunkSize = 100;
  let materialsCreated = 0;
  for (let i = 0; i < materialPayloads.length; i += chunkSize) {
    const chunk = materialPayloads.slice(i, i + chunkSize);
    const inserted = await sbFetch<RawMaterialRecord[]>('raw_materials', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(chunk),
    });
    materialsCreated += inserted.length;
  }

  return { suppliersCreated, materialsCreated };
}
